from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.agents.workflows import (
    draft_negotiation_message,
    generate_grounded_comparison,
)
from app.core.permissions import get_current_user, get_optional_user
from app.database.models import Enquiry, Property, User
from app.database.session import get_db
from app.schemas.dto import (
    NegotiationDraftRequest,
    NegotiationSendRequest,
    RecommendationRequest,
)
from app.services.helpers import create_notification_idempotent

router = APIRouter(prefix="/recommendations", tags=["GenAI Recommendations & Negotiation"])


@router.post("/compare")
@router.post("/explain")
def explain_and_compare(
    payload: RecommendationRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    report = generate_grounded_comparison(
        db=db,
        property_ids=payload.property_ids,
        billing_period=payload.billing_period,
        budget_max=payload.budget_max,
        preferred_amenities=payload.preferred_amenities,
    )
    return report.model_dump()


@router.post("/negotiations/draft")
def create_negotiation_draft(
    payload: NegotiationDraftRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    draft = draft_negotiation_message(
        db=db,
        property_id=payload.property_id,
        tenant_name=current_user.name,
        move_in_date=payload.move_in_date,
        duration_days=payload.duration_days,
        proposed_price=payload.proposed_price,
        billing_period=payload.billing_period,
        custom_notes=payload.custom_notes,
    )
    if not draft:
        raise HTTPException(status_code=404, detail="Property not found.")
    return draft.model_dump()


@router.post("/negotiations/send", status_code=201)
def send_negotiation_message(
    payload: NegotiationSendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, payload.property_id)
    if not prop or prop.status != "published":
        raise HTTPException(status_code=404, detail="Published property not found.")

    enquiry = Enquiry(
        user_id=current_user.id,
        property_id=prop.id,
        message=payload.message.strip(),
        proposed_move_in=payload.proposed_move_in,
        proposed_duration_days=payload.proposed_duration_days,
        proposed_price=payload.proposed_price,
        is_negotiation=True,
        status="sent",
    )
    db.add(enquiry)
    db.flush()

    create_notification_idempotent(
        db=db,
        user_id=prop.owner_id,
        event_type="booking_reminder",
        title=f"New negotiation enquiry for {prop.title}",
        message=f"{current_user.name} sent a stay enquiry/negotiation message.",
        idempotency_key=f"enquiry:{enquiry.id}:owner:{prop.owner_id}",
        payload={"enquiry_id": enquiry.id, "property_id": prop.id},
    )
    db.commit()
    db.refresh(enquiry)
    return {
        "id": enquiry.id,
        "status": enquiry.status,
        "message": "Negotiation enquiry sent to the property owner.",
    }
