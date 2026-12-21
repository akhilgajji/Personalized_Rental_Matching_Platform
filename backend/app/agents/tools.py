from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session, joinedload

from app.agents.prompts import sanitize_untrusted_text
from app.database.models import Property, PropertyAmenity


def get_property_evidence(db: Session, property_id: int) -> Optional[Dict[str, Any]]:
    """Allowlisted read tool returning verified property facts and fee breakdown."""
    prop = (
        db.query(Property)
        .options(
            joinedload(Property.prices),
            joinedload(Property.property_amenities).joinedload(PropertyAmenity.amenity),
            joinedload(Property.availability_periods),
            joinedload(Property.owner),
        )
        .filter(Property.id == property_id)
        .first()
    )
    if not prop:
        return None

    clean_desc, flagged = sanitize_untrusted_text(prop.description)
    amenities = [pa.amenity.name for pa in prop.property_amenities if pa.amenity]
    prices = [
        {
            "billing_period": p.billing_period,
            "amount": float(p.amount),
            "currency": p.currency,
            "deposit_amount": float(p.deposit_amount),
            "tax_percent": float(p.tax_percent),
            "utility_charges": float(p.utility_charges),
            "mandatory_charges": float(p.mandatory_charges),
            "charge_notes": p.charge_notes or "",
        }
        for p in prop.prices
    ]
    open_windows = [
        {
            "start_date": a.start_date.isoformat(),
            "end_date": a.end_date.isoformat(),
            "status": a.availability_status,
        }
        for a in prop.availability_periods
        if a.availability_status == "available"
    ]
    return {
        "property_id": prop.id,
        "title": prop.title,
        "property_type": prop.property_type,
        "city": prop.city,
        "locality": prop.locality,
        "address": prop.address,
        "capacity": prop.capacity,
        "bedrooms": prop.bedrooms,
        "bathrooms": prop.bathrooms,
        "amenities": amenities,
        "house_rules": prop.house_rules or [],
        "lifestyle_tags": prop.lifestyle_tags or [],
        "prices": prices,
        "available_windows": open_windows,
        "avg_rating": prop.avg_rating,
        "review_count": prop.review_count,
        "owner_name": prop.owner.name if prop.owner else "Property Host",
        "updated_at": prop.updated_at.isoformat() if prop.updated_at else "",
        "sanitized_description": clean_desc,
        "prompt_injection_detected": flagged,
    }


def get_fee_breakdown(evidence: Dict[str, Any], billing_period: str = "monthly") -> Dict[str, Any]:
    """Extract deterministic fee breakdown for a property."""
    prices: List[Dict[str, Any]] = evidence.get("prices", [])
    if not prices:
        return {"base_amount": 0.0, "total_move_in_estimate": 0.0, "currency": "INR"}
    chosen = next((p for p in prices if p["billing_period"] == billing_period), prices[0])
    tax_amt = round(chosen["amount"] * (chosen["tax_percent"] / 100.0), 2)
    recurring = round(
        chosen["amount"] + tax_amt + chosen["utility_charges"] + chosen["mandatory_charges"], 2
    )
    move_in = round(recurring + chosen["deposit_amount"], 2)
    return {
        "billing_period": chosen["billing_period"],
        "currency": chosen["currency"],
        "base_amount": chosen["amount"],
        "deposit_amount": chosen["deposit_amount"],
        "tax_percent": chosen["tax_percent"],
        "tax_amount": tax_amt,
        "utility_charges": chosen["utility_charges"],
        "mandatory_charges": chosen["mandatory_charges"],
        "recurring_total": recurring,
        "total_move_in_estimate": move_in,
        "charge_notes": chosen["charge_notes"],
    }
