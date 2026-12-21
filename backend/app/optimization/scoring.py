from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Dict, List, Optional, Tuple

from app.database.geo import haversine_km
from app.database.models import Property


DEFAULT_WEIGHTS: Dict[str, float] = {
    "budget": 0.25,
    "location": 0.25,
    "amenities": 0.20,
    "availability": 0.15,
    "rating": 0.10,
    "preferences": 0.05,
}


def normalize_weights(weights: Optional[Dict[str, float]]) -> Dict[str, float]:
    """Ensure weights contain all six dimensions and sum strictly to 1.0."""
    merged = {**DEFAULT_WEIGHTS, **(weights or {})}
    cleaned = {k: max(0.0, float(v)) for k, v in merged.items() if k in DEFAULT_WEIGHTS}
    total = sum(cleaned.values())
    if total <= 0:
        return dict(DEFAULT_WEIGHTS)
    return {k: round(v / total, 4) for k, v in cleaned.items()}


@dataclass
class SearchCriteria:
    location_query: Optional[str] = None
    target_lat: Optional[float] = None
    target_lon: Optional[float] = None
    radius_km: float = 15.0
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    billing_period: str = "monthly"  # nightly | weekly | monthly
    property_types: List[str] = field(default_factory=list)
    move_in_date: Optional[date] = None
    duration_days: Optional[int] = None
    guests_count: int = 1
    required_amenities: List[str] = field(default_factory=list)
    preferred_amenities: List[str] = field(default_factory=list)
    lifestyle_tags: List[str] = field(default_factory=list)
    weights: Dict[str, float] = field(default_factory=lambda: dict(DEFAULT_WEIGHTS))


@dataclass
class CandidateEvaluation:
    property_obj: Property
    passed_hard_filters: bool
    failed_constraints: List[str]
    effective_price: float
    distance_km: Optional[float]
    score_breakdown: Dict[str, float]
    total_score: float
    explanation: str


def _convert_price_to_period(amount: float, from_period: str, target_period: str) -> float:
    """Normalize nightly/weekly/monthly rates into the requested billing period."""
    to_daily = {
        "nightly": amount,
        "weekly": amount / 7.0,
        "monthly": amount / 30.0,
    }
    daily = to_daily.get(from_period, amount / 30.0)
    multiplier = {"nightly": 1.0, "weekly": 7.0, "monthly": 30.0}.get(target_period, 30.0)
    return round(daily * multiplier, 2)


def get_effective_price(prop: Property, billing_period: str) -> Optional[float]:
    """Select exact period price if listed, otherwise convert the primary price."""
    if not prop.prices:
        return None
    for price in prop.prices:
        if price.billing_period == billing_period:
            return float(price.amount)
    primary = prop.prices[0]
    return _convert_price_to_period(float(primary.amount), primary.billing_period, billing_period)


def is_available_for_dates(
    prop: Property,
    move_in_date: Optional[date],
    duration_days: Optional[int],
) -> Tuple[bool, str]:
    """Check whether property is available for the requested window."""
    if prop.status != "published":
        return False, f"listing status is '{prop.status}'"

    if not prop.availability_periods:
        return False, "no availability windows defined"

    if move_in_date is None:
        has_open = any(p.availability_status == "available" for p in prop.availability_periods)
        return (True, "open availability") if has_open else (False, "no available periods")

    days = max(1, duration_days or 30)
    end_date = move_in_date + timedelta(days=days)

    for period in prop.availability_periods:
        if period.availability_status != "available":
            # Any overlapping non-available window blocks the stay
            if period.start_date <= end_date and period.end_date >= move_in_date:
                return False, f"unavailable ({period.availability_status}) during requested dates"

    for period in prop.availability_periods:
        if (
            period.availability_status == "available"
            and period.start_date <= move_in_date
            and period.end_date >= end_date
        ):
            return True, "available for full requested dates"

    return False, "requested dates fall outside available windows"


def evaluate_property(prop: Property, criteria: SearchCriteria) -> CandidateEvaluation:
    """Apply hard filters first, then compute 0-1 normalized feature scores."""
    weights = normalize_weights(criteria.weights)
    failed: List[str] = []

    # 1. Published & Availability Hard Filter
    avail_ok, avail_reason = is_available_for_dates(
        prop, criteria.move_in_date, criteria.duration_days
    )
    if not avail_ok:
        failed.append(avail_reason)

    # 2. Property Type Hard Filter
    if criteria.property_types and prop.property_type not in criteria.property_types:
        failed.append(f"type '{prop.property_type}' not in {criteria.property_types}")

    # 3. Capacity Hard Filter
    if prop.capacity < criteria.guests_count:
        failed.append(f"capacity {prop.capacity} < required {criteria.guests_count}")

    # 4. Budget Hard Filter
    effective_price = get_effective_price(prop, criteria.billing_period)
    if effective_price is None:
        failed.append("no pricing configured")
        effective_price = 0.0
    elif criteria.budget_max is not None and effective_price > criteria.budget_max:
        failed.append(
            f"price {effective_price:.0f} exceeds max budget {criteria.budget_max:.0f}"
        )

    # 5. Required Amenities Hard Filter
    prop_amenities = {
        pa.amenity.name.lower() for pa in prop.property_amenities if pa.amenity
    }
    missing_req = [
        a for a in criteria.required_amenities if a.lower() not in prop_amenities
    ]
    if missing_req:
        failed.append(f"missing required amenities: {', '.join(missing_req)}")

    # 6. Distance / Location Hard Filter
    distance_km: Optional[float] = None
    if criteria.target_lat is not None and criteria.target_lon is not None:
        distance_km = haversine_km(
            criteria.target_lat, criteria.target_lon, prop.latitude, prop.longitude
        )
        if distance_km > criteria.radius_km:
            failed.append(f"distance {distance_km:.1f} km > radius {criteria.radius_km:.1f} km")
    elif criteria.location_query:
        q = criteria.location_query.lower().strip()
        haystack = f"{prop.city} {prop.locality} {prop.address}".lower()
        if q not in haystack and not any(tok in haystack for tok in q.split() if len(tok) > 2):
            failed.append(f"outside requested location '{criteria.location_query}'")

    passed = len(failed) == 0

    # --- Normalized 0..1 Feature Scores ---
    # BudgetFit
    if criteria.budget_max and criteria.budget_max > 0 and effective_price > 0:
        bmin = criteria.budget_min or 0.0
        if effective_price <= criteria.budget_max:
            span = max(criteria.budget_max - bmin, 1.0)
            # Sweet spot near middle/lower end of budget
            budget_fit = max(0.35, min(1.0, 1.0 - 0.45 * ((effective_price - bmin) / span)))
        else:
            budget_fit = 0.0
    else:
        budget_fit = 0.75 if effective_price > 0 else 0.0

    # LocationFit
    if distance_km is not None:
        location_fit = max(0.0, min(1.0, 1.0 - (distance_km / max(criteria.radius_km, 1.0))))
    elif criteria.location_query:
        q = criteria.location_query.lower().strip()
        if q in prop.locality.lower():
            location_fit = 1.0
        elif q in prop.city.lower():
            location_fit = 0.85
        else:
            location_fit = 0.55
    else:
        location_fit = 0.75

    # AmenityFit
    wanted = {a.lower() for a in (criteria.required_amenities + criteria.preferred_amenities)}
    if wanted:
        matched_count = len(wanted.intersection(prop_amenities))
        amenity_fit = round(matched_count / len(wanted), 4)
    else:
        amenity_fit = min(1.0, 0.5 + 0.08 * len(prop_amenities))

    # AvailabilityFit
    availability_fit = 1.0 if avail_ok and criteria.move_in_date else (0.8 if avail_ok else 0.0)

    # RatingFit (Bayesian smoothed so 1 review doesn't outrank 20 great reviews)
    prior_mean = 3.8
    prior_weight = 2.0
    smoothed_rating = (
        (prop.avg_rating * prop.review_count + prior_mean * prior_weight)
        / (prop.review_count + prior_weight)
    )
    rating_fit = round(min(1.0, max(0.0, smoothed_rating / 5.0)), 4)

    # PreferenceFit (lifestyle tags + text overlap)
    if criteria.lifestyle_tags:
        prop_tags = {t.lower() for t in (prop.lifestyle_tags or [])}
        desc_lower = f"{prop.title} {prop.description}".lower()
        hits = sum(
            1 for t in criteria.lifestyle_tags
            if t.lower() in prop_tags or t.lower() in desc_lower
        )
        preference_fit = round(hits / len(criteria.lifestyle_tags), 4)
    else:
        preference_fit = 0.7

    breakdown = {
        "budget": round(budget_fit, 4),
        "location": round(location_fit, 4),
        "amenities": round(amenity_fit, 4),
        "availability": round(availability_fit, 4),
        "rating": round(rating_fit, 4),
        "preferences": round(preference_fit, 4),
    }

    total_score = round(
        sum(weights[k] * breakdown[k] for k in weights),
        4,
    ) if passed else 0.0

    # Grounded explanation
    reasons = []
    if passed:
        if breakdown["budget"] >= 0.75:
            reasons.append(f"fits your {criteria.billing_period} budget ({effective_price:.0f})")
        if distance_km is not None:
            reasons.append(f"{distance_km:.1f} km from target")
        elif criteria.location_query:
            reasons.append(f"located in {prop.locality}, {prop.city}")
        if wanted and breakdown["amenities"] > 0:
            matched = sorted(wanted.intersection(prop_amenities))
            reasons.append(f"includes {', '.join(matched[:4])}")
        if prop.review_count > 0:
            reasons.append(f"rated {prop.avg_rating:.1f}/5 across {prop.review_count} verified stays")
        explanation = "; ".join(reasons).capitalize() + "." if reasons else "Meets all hard requirements."
    else:
        explanation = "Excluded by hard filters: " + "; ".join(failed) + "."

    return CandidateEvaluation(
        property_obj=prop,
        passed_hard_filters=passed,
        failed_constraints=failed,
        effective_price=effective_price,
        distance_km=distance_km,
        score_breakdown=breakdown,
        total_score=total_score,
        explanation=explanation,
    )


def weighted_sort_baseline(
    evaluations: List[CandidateEvaluation],
) -> List[CandidateEvaluation]:
    """Deterministic weighted-sort baseline over valid candidates."""
    valid = [e for e in evaluations if e.passed_hard_filters]
    return sorted(valid, key=lambda e: (-e.total_score, e.effective_price, e.property_obj.id))
