import re
from datetime import date
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.agents.graphs.recommendation_graph import run_recommendation_comparison
from app.agents.llm_client import invoke_llm_text
from app.agents.prompts import sanitize_untrusted_text
from app.agents.schemas import (
    ComparisonReport,
    ExtractedProfilePreferences,
    ExtractedSearchCriteria,
    ListingQualityReport,
    MaintenanceTriageOutput,
    NegotiationDraft,
    ReviewSummaryOutput,
)
from app.agents.tools import get_fee_breakdown, get_property_evidence
from app.core.logging import get_logger, safe_log_agent_event
from app.database.geo import haversine_km
from app.database.models import Property, Review

logger = get_logger("agents.workflows")

KNOWN_CITIES = [
    "bengaluru", "bangalore", "pune", "mumbai", "hyderabad", "delhi", "noida", "gurgaon", "chennai", "goa"
]
KNOWN_LOCALITIES = [
    "koramangala", "indiranagar", "whitefield", "hsr layout", "electronic city",
    "hinjewadi", "baner", "kothrud", "bandra", "andheri", "powai",
    "gachibowli", "madhapur", "hitech city", "hauz khas", "connaught place", "calangute",
]
KNOWN_TYPES = {
    "house": ["house", "home", "apartment", "flat", "villa", "bhk"],
    "hotel": ["hotel", "suite", "inn"],
    "resort": ["resort", "retreat", "spa"],
    "pg": ["pg", "paying guest", "shared room"],
    "hostel": ["hostel", "dorm", "dormitory", "bunk"],
}
KNOWN_AMENITIES = [
    "wi-fi", "wifi", "ac", "air conditioning", "parking", "laundry", "meals", "gym",
    "power backup", "kitchen", "security", "workspace", "pool", "breakfast", "cctv",
]
LIFESTYLE_KEYWORDS = [
    "quiet", "student", "remote work", "family", "pet friendly", "near metro",
    "near college", "near hospital", "vegetarian", "non-smoking", "luxury", "budget",
]

EMERGENCY_KEYWORDS = [
    "fire", "smoke", "burning", "gas leak", "gas smell", "sparking", "short circuit",
    "electrocution", "flooding", "burst pipe", "break-in", "intruder", "locked out",
    "medical", "unconscious", "collapse", "structural crack",
]


def _extract_budget(text: str) -> Optional[float]:
    # Matches patterns like "under 25000", "25k", "max 15,000", "budget 3000"
    m_k = re.search(r"(?:under|below|max|budget|upto|up to|rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*k\b", text, re.I)
    if m_k:
        return float(m_k.group(1)) * 1000.0
    m_num = re.search(r"(?:under|below|max|budget|upto|up to|rs\.?|inr|₹)\s*([\d,]{3,7})", text, re.I)
    if m_num:
        return float(m_num.group(1).replace(",", ""))
    return None


def _extract_types(text: str) -> List[str]:
    lower = text.lower()
    found = []
    for ptype, keywords in KNOWN_TYPES.items():
        if any(re.search(rf"\b{re.escape(kw)}s?\b", lower) for kw in keywords):
            found.append(ptype)
    return found


def _extract_location(text: str) -> Optional[str]:
    lower = text.lower()
    for loc in KNOWN_LOCALITIES:
        if loc in lower:
            return loc.title()
    for city in KNOWN_CITIES:
        if city in lower:
            return "Bengaluru" if city == "bangalore" else city.title()
    return None


def _extract_amenities(text: str) -> List[str]:
    lower = text.lower()
    found = []
    for am in KNOWN_AMENITIES:
        if re.search(rf"\b{re.escape(am)}\b", lower):
            canonical = "AC" if am in ("ac", "air conditioning") else am.title()
            if canonical in ("Wifi", "Wi-Fi"):
                canonical = "Wi-Fi"
            if canonical == "Cctv":
                canonical = "CCTV"
            if canonical not in found:
                found.append(canonical)
    return found


def _extract_lifestyle(text: str) -> List[str]:
    lower = text.lower()
    return [tag for tag in LIFESTYLE_KEYWORDS if tag in lower]


# 1. Profile Assistant
def run_profile_assistant(natural_text: str) -> ExtractedProfilePreferences:
    clean_text, _ = sanitize_untrusted_text(natural_text)
    loc = _extract_location(clean_text)
    budget_max = _extract_budget(clean_text)
    types = _extract_types(clean_text)
    amenities = _extract_amenities(clean_text)
    tags = _extract_lifestyle(clean_text)
    lifestyle = {t: "preferred" for t in tags}

    safe_log_agent_event(
        logger,
        "ProfileAssistant",
        "deterministic-nlp-v1",
        {"location": loc, "types": types, "budget_max": budget_max},
    )
    return ExtractedProfilePreferences(
        preferred_location=loc,
        budget_max=budget_max,
        preferred_types=types,
        preferred_amenities=amenities,
        lifestyle_preferences=lifestyle,
        confidence_note="Extracted from your description. Review and save to update your profile.",
    )


# 2. Listing Quality Assistant
def run_listing_quality_assistant(db: Session, prop: Property) -> ListingQualityReport:
    warnings: List[str] = []
    missing: List[str] = []
    score = 100

    if len(prop.description.strip()) < 40:
        warnings.append("Description is too short (< 40 characters); add neighborhood & room details.")
        score -= 15
    if not prop.prices:
        missing.append("pricing")
        score -= 30
    else:
        for p in prop.prices:
            if p.deposit_amount == 0 and prop.property_type in ("house", "pg"):
                warnings.append("Deposit amount is 0; confirm if zero-deposit is intentional.")
    if not prop.images:
        missing.append("photos")
        score -= 20
    if not prop.property_amenities:
        missing.append("amenities")
        score -= 15
    if not prop.availability_periods:
        missing.append("availability_periods")
        score -= 20

    # Check possible duplicate nearby properties with similar title
    others = db.query(Property).filter(Property.id != prop.id).all()
    duplicates = []
    for other in others:
        dist = haversine_km(prop.latitude, prop.longitude, other.latitude, other.longitude)
        if dist < 0.08 and other.title.lower().strip() == prop.title.lower().strip():
            duplicates.append(other.id)
    if duplicates:
        warnings.append(f"Possible duplicate listing detected near same coordinates (IDs: {duplicates}).")
        score -= 15

    score = max(0, score)
    ready = len(missing) == 0 and score >= 70
    return ListingQualityReport(
        property_id=prop.id,
        quality_score=score,
        ready_for_review=ready,
        warnings=warnings,
        missing_fields=missing,
        possible_duplicates=duplicates,
    )


# 3. Property Matching Agent (NL -> SearchRequest extraction)
def extract_search_criteria_from_nl(natural_query: str) -> ExtractedSearchCriteria:
    clean_query, _ = sanitize_untrusted_text(natural_query)
    lower = clean_query.lower()

    location = _extract_location(clean_query)
    budget_max = _extract_budget(clean_query)
    types = _extract_types(clean_query)
    amenities = _extract_amenities(clean_query)
    lifestyle = _extract_lifestyle(clean_query)

    billing = "monthly"
    if any(w in lower for w in ("per night", "nightly", "night", "weekend", "hotel", "resort")):
        billing = "nightly"
    elif any(w in lower for w in ("per week", "weekly", "week")):
        billing = "weekly"

    guests = 1
    m_guests = re.search(r"(\d+)\s*(?:guests?|people|persons?|beds?|adults?)", lower)
    if m_guests:
        guests = max(1, int(m_guests.group(1)))

    questions: List[str] = []
    if not location:
        questions.append("Which city or neighborhood are you targeting?")
    if budget_max is None:
        questions.append(f"What is your maximum {billing} budget?")

    return ExtractedSearchCriteria(
        location_query=location,
        budget_max=budget_max,
        billing_period=billing,
        property_types=types,
        guests_count=guests,
        preferred_amenities=amenities,
        lifestyle_tags=lifestyle,
        needs_confirmation=len(questions) > 0,
        clarification_questions=questions,
    )


# 4. Recommendation & Negotiation Agent
def generate_grounded_comparison(
    db: Session,
    property_ids: List[int],
    billing_period: str = "monthly",
    budget_max: Optional[float] = None,
    preferred_amenities: Optional[List[str]] = None,
) -> ComparisonReport:
    return run_recommendation_comparison(
        db=db,
        property_ids=property_ids,
        billing_period=billing_period,
        budget_max=budget_max,
        preferred_amenities=preferred_amenities,
    )


def draft_negotiation_message(
    db: Session,
    property_id: int,
    tenant_name: str,
    move_in_date: Optional[date],
    duration_days: int,
    proposed_price: Optional[float],
    billing_period: str = "monthly",
    custom_notes: str = "",
) -> Optional[NegotiationDraft]:
    ev = get_property_evidence(db, property_id)
    if not ev:
        return None
    fee = get_fee_breakdown(ev, billing_period)
    curr = fee.get("currency", "INR")
    listed_amt = fee.get("base_amount", 0.0)
    move_in_str = move_in_date.isoformat() if move_in_date else "my planned move-in date"

    facts_used = [
        f"Listed {fee.get('billing_period', billing_period)} base price: {curr} {listed_amt:,.0f}",
        f"Deposit listed: {curr} {fee.get('deposit_amount', 0.0):,.0f}",
        f"Confirmed move-in date: {move_in_str}",
        f"Planned stay duration: {duration_days} days",
    ]

    offer_line = (
        f"Given a committed stay of {duration_days} days starting {move_in_str}, "
        f"would you consider a {billing_period} rate of {curr} {proposed_price:,.0f} (listed at {curr} {listed_amt:,.0f})?"
        if proposed_price and proposed_price < listed_amt
        else f"I would like to confirm availability starting {move_in_str} for {duration_days} days at the listed {billing_period} rate of {curr} {listed_amt:,.0f}."
    )
    extra_line = f"\nAdditional note: {custom_notes.strip()}" if custom_notes.strip() else ""

    draft = (
        f"Hello {ev['owner_name']},\n\n"
        f"I am interested in your {ev['property_type']} listing \"{ev['title']}\" in {ev['locality']}, {ev['city']}.\n"
        f"{offer_line}\n"
        f"Could you also confirm whether utilities ({curr} {fee.get('utility_charges', 0):,.0f} listed) and deposit terms ({curr} {fee.get('deposit_amount', 0):,.0f}) remain as stated?{extra_line}\n\n"
        f"Best regards,\n{tenant_name}"
    )

    return NegotiationDraft(
        property_id=property_id,
        recipient_name=ev["owner_name"],
        subject=f"Enquiry & Stay Terms for {ev['title']}",
        draft_message=draft,
        facts_used=facts_used,
        requires_user_approval=True,
    )


# 5. Location Intelligence Agent
def summarize_locality_records(
    prop: Property,
    nearby_places: List[Dict[str, Any]],
) -> str:
    if not nearby_places:
        return (
            f"{prop.title} is located in {prop.locality}, {prop.city}. "
            "No verified nearby facility records were returned in this search radius; coverage may be incomplete."
        )
    by_cat: Dict[str, List[Dict[str, Any]]] = {}
    for place in nearby_places:
        by_cat.setdefault(place["category"], []).append(place)

    parts = []
    for cat, items in by_cat.items():
        nearest = min(items, key=lambda x: x["distance_km"])
        parts.append(
            f"{len(items)} {cat}(s) nearby (closest: {nearest['name']} at {nearest['distance_km']:.2f} km)"
        )
    return (
        f"In {prop.locality}, {prop.city}, retrieved records show "
        + "; ".join(parts)
        + ". Operating hours are not live-verified; confirm directly before visiting."
    )


# 6. Review Analysis Agent
def summarize_property_reviews(
    property_id: int,
    reviews: List[Review],
    min_threshold: int = 2,
) -> ReviewSummaryOutput:
    published = [r for r in reviews if r.status == "published"]
    count = len(published)
    if count < min_threshold:
        return ReviewSummaryOutput(
            property_id=property_id,
            eligible_for_summary=False,
            review_count=count,
            period_label="Insufficient sample",
            summary_text=f"AI summary unlocks after at least {min_threshold} verified stay reviews (currently {count}).",
            positive_themes=[],
            negative_themes=[],
            model_version="review-analyzer-v1",
        )

    dates = sorted(r.created_at.date() for r in published)
    period_label = f"{dates[0].isoformat()} to {dates[-1].isoformat()}"

    dims = [r.dimensions for r in published if r.dimensions is not None]
    pos_themes: List[str] = []
    neg_themes: List[str] = []

    if dims:
        averages = {
            "cleanliness": sum(d.cleanliness for d in dims) / len(dims),
            "maintenance": sum(d.maintenance for d in dims) / len(dims),
            "amenities": sum(d.amenities for d in dims) / len(dims),
            "communication": sum(d.communication for d in dims) / len(dims),
            "location": sum(d.location for d in dims) / len(dims),
        }
        for dim_name, avg in averages.items():
            if avg >= 4.0:
                pos_themes.append(f"Strong {dim_name} ({avg:.1f}/5)")
            elif avg < 3.4:
                neg_themes.append(f"Mixed feedback on {dim_name} ({avg:.1f}/5)")

    avg_overall = sum(r.overall_rating for r in published) / count
    summary = (
        f"Based on {count} verified stays ({period_label}), guests rated this property {avg_overall:.1f}/5 overall. "
        + (f"Highlights: {', '.join(pos_themes)}. " if pos_themes else "")
        + (f"Watch-outs: {', '.join(neg_themes)}." if neg_themes else "No recurring negative dimension averages flagged.")
    )

    return ReviewSummaryOutput(
        property_id=property_id,
        eligible_for_summary=True,
        review_count=count,
        period_label=period_label,
        summary_text=summary.strip(),
        positive_themes=pos_themes,
        negative_themes=neg_themes,
        model_version="review-analyzer-v1",
    )


# 7. Maintenance Triage Agent
def triage_maintenance_ticket(title: str, description: str, user_category: str) -> MaintenanceTriageOutput:
    combined = f"{title} {description}".lower()

    # Deterministic safety rule runs FIRST and cannot be overridden by AI
    emergency_hit = any(kw in combined for kw in EMERGENCY_KEYWORDS)

    category_rules = {
        "plumbing": ["leak", "pipe", "water", "tap", "drain", "toilet", "bathroom", "clog", "seepage"],
        "electrical": ["power", "wire", "spark", "switch", "socket", "light", "fan", "short circuit", "breaker"],
        "appliance": ["fridge", "ac", "air conditioner", "washing machine", "geyser", "heater", "microwave", "tv"],
        "internet": ["wifi", "wi-fi", "internet", "router", "slow network", "broadband"],
        "security": ["lock", "door", "cctv", "gate", "key", "intruder", "window latch"],
        "cleanliness": ["pest", "cockroach", "dirty", "trash", "garbage", "mold", "cleaning"],
    }
    suggested_cat = user_category or "other"
    for cat, kws in category_rules.items():
        if any(kw in combined for kw in kws):
            suggested_cat = cat
            break

    if emergency_hit:
        priority = "critical"
        guidance = (
            "EMERGENCY NOTICE: If you smell gas, see fire/smoke, face electrical sparking, or have a medical/security threat, "
            "evacuate immediately and contact local emergency services (112 / 100 / 101 / 108) before waiting for ticket assignment."
        )
    elif any(w in combined for w in ["no water", "no power", "broken lock", "urgent", "cannot sleep", "flood"]):
        priority = "high"
        guidance = None
    elif any(w in combined for w in ["slow", "minor", "cosmetic", "paint", "bulb"]):
        priority = "low"
        guidance = None
    else:
        priority = "medium"
        guidance = None

    role_map = {
        "plumbing": "plumber",
        "electrical": "electrician",
        "appliance": "appliance_technician",
        "internet": "network_support",
        "security": "security_supervisor",
        "cleanliness": "housekeeping",
        "other": "property_manager",
    }

    return MaintenanceTriageOutput(
        suggested_category=suggested_cat,
        suggested_priority=priority,
        emergency_flag=emergency_hit,
        emergency_guidance=guidance,
        suggested_assignee_role=role_map.get(suggested_cat, "property_manager"),
        triage_rationale=(
            "Urgent safety keyword rule triggered; escalated to critical priority."
            if emergency_hit
            else f"Classified as '{suggested_cat}' ({priority} priority) based on issue keywords."
        ),
    )


def compose_personalized_payment_reminder(
    tenant_name: str,
    property_title: str,
    charge_type: str,
    amount: float,
    currency: str,
    due_date_str: str,
    days_left: int,
) -> tuple[str, str]:
    """
    Agentic AI Notification Orchestrator for upcoming/overdue recurring bills.
    Uses the configured LLM for personalized wording when available, strictly grounded in stored DB amounts and dates.
    """
    charge_label = charge_type.replace("_", " ").title()
    amt_str = f"{currency} {amount:,.0f}"
    first_name = (tenant_name or "Tenant").split()[0]

    if days_left < 0:
        urgency = f"Overdue by {abs(days_left)} day(s)"
        title = f"Overdue {charge_label} Alert: {property_title}"
        fallback_msg = (
            f"Hi {first_name}, your {charge_label.lower()} bill of {amt_str} for {property_title} "
            f"was due on {due_date_str} ({abs(days_left)} day(s) ago). Please settle it promptly."
        )
    elif days_left == 0:
        urgency = "Due today"
        title = f"{charge_label} Payment Due Today: {property_title}"
        fallback_msg = (
            f"Hi {first_name}, your {charge_label.lower()} payment of {amt_str} for {property_title} "
            f"is due today ({due_date_str})."
        )
    else:
        urgency = f"Due in {days_left} day(s)"
        title = f"Upcoming {charge_label} Reminder ({days_left}d): {property_title}"
        fallback_msg = (
            f"Hi {first_name}, your upcoming {charge_label.lower()} bill of {amt_str} for {property_title} "
            f"is due in {days_left} day(s) on {due_date_str}."
        )

    prompt = (
        f"Write a concise, helpful 1-2 sentence rental payment reminder for {first_name}.\n"
        f"Strict Facts (MUST preserve verbatim numbers and date):\n"
        f"- Property: {property_title}\n"
        f"- Bill Category: {charge_label}\n"
        f"- Amount: {amt_str}\n"
        f"- Due Date: {due_date_str} ({urgency})\n"
        f"Do not add or invent any extra fees, discounts, or dates."
    )
    ai_text = invoke_llm_text(prompt, system_prompt="You are RentMatch Notification Orchestrator.")
    numeric_check = f"{int(round(amount))}"
    if ai_text and due_date_str in ai_text and (numeric_check in ai_text.replace(",", "")):
        return title, ai_text.strip()
    return title, fallback_msg


# 8. Notification Orchestrator
def format_notification_message(
    event_type: str,
    title: str,
    stored_details: Dict[str, Any],
) -> tuple[str, str]:
    """
    Deterministic notification composer. Never invents or modifies stored amounts or due dates.
    """
    if event_type == "rent_bill_reminder":
        amt = stored_details.get("amount", 0)
        curr = stored_details.get("currency", "INR")
        charge = stored_details.get("charge_type", "rent")
        due = stored_details.get("due_date", "")
        return (
            title or f"Upcoming {charge} reminder",
            f"Reminder: {charge.title()} payment of {curr} {amt:,.0f} is due on {due}.",
        )
    if event_type == "agreement_expiry":
        expiry = stored_details.get("expiry_date", "")
        prop_title = stored_details.get("property_title", "your property")
        return (
            title or "Rental agreement expiry reminder",
            f"Your rental agreement for {prop_title} expires on {expiry}. Please review renewal options.",
        )
    return title, stored_details.get("message", "You have a new platform update.")
