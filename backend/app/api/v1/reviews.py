import re
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import summarize_property_reviews
from app.core.permissions import UserRole, get_current_user, require_roles
from app.database.models import (
    Booking,
    Property,
    Review,
    ReviewDimension,
    ReviewReport,
    ReviewResponse,
    ReviewSummaryVersion,
    SavedPreference,
    User,
)
from app.database.session import get_db
from app.schemas.dto import (
    ReviewCreateRequest,
    ReviewReportRequest,
    ReviewResponseRequest,
)
from app.services.helpers import create_notification_idempotent

router = APIRouter(prefix="/properties", tags=["Move-Out Feedback & Reviews"])
my_router = APIRouter(tags=["Move-Out Feedback & Reviews"])

PII_PHONE_PATTERN = re.compile(r"\b\d{10}\b")


def _refresh_property_rating_and_summary(db: Session, property_id: int) -> None:
    prop = db.get(Property, property_id)
    if not prop:
        return
    published_reviews = (
        db.query(Review)
        .options(joinedload(Review.dimensions))
        .filter(Review.property_id == property_id, Review.status == "published")
        .all()
    )
    prop.review_count = len(published_reviews)
    prop.avg_rating = (
        round(sum(r.overall_rating for r in published_reviews) / len(published_reviews), 2)
        if published_reviews
        else 0.0
    )

    summary_out = summarize_property_reviews(property_id, published_reviews)
    if summary_out.eligible_for_summary:
        db.add(
            ReviewSummaryVersion(
                property_id=property_id,
                summary_text=summary_out.summary_text,
                positive_themes=summary_out.positive_themes,
                negative_themes=summary_out.negative_themes,
                review_count=summary_out.review_count,
                source_review_ids=[r.id for r in published_reviews],
                period_label=summary_out.period_label,
                model_version=summary_out.model_version,
            )
        )


def _serialize_review(db: Session, r: Review, include_property: bool = False) -> dict:
    author = db.get(User, r.user_id)
    prop = db.get(Property, r.property_id)
    owner = db.get(User, prop.owner_id) if prop else None
    item = {
        "id": r.id,
        "property_id": r.property_id,
        "booking_id": r.booking_id,
        "author_name": author.name if author else "Verified Resident",
        "owner_id": prop.owner_id if prop else None,
        "owner_name": owner.name if owner else "Property Manager",
        "overall_rating": r.overall_rating,
        "manager_rating": r.manager_rating,
        "manager_feedback": r.manager_feedback,
        "preference_fit": r.preference_fit,
        "preference_tags": r.preference_tags or [],
        "preference_snapshot": r.preference_snapshot or {},
        "review_text": r.review_text,
        "dimensions": {
            "cleanliness": r.dimensions.cleanliness,
            "maintenance": r.dimensions.maintenance,
            "amenities": r.dimensions.amenities,
            "communication": r.dimensions.communication,
            "location": r.dimensions.location,
        }
        if r.dimensions
        else None,
        "responses": [
            {
                "id": resp.id,
                "response_text": resp.response_text,
                "created_at": resp.created_at.isoformat(),
            }
            for resp in r.responses
        ],
        "created_at": r.created_at.isoformat(),
    }
    if include_property:
        item["property_title"] = prop.title if prop else f"Property #{r.property_id}"
        item["property_city"] = prop.city if prop else ""
        item["property_locality"] = prop.locality if prop else ""
        item["property_type"] = prop.property_type if prop else ""
    return item


@my_router.get("/my-reviews")
def list_my_reviews(
    current_user: User = Depends(require_roles(UserRole.TENANT, UserRole.GUEST, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    reviews = (
        db.query(Review)
        .options(joinedload(Review.dimensions), joinedload(Review.responses))
        .filter(Review.user_id == current_user.id)
        .order_by(Review.created_at.desc())
        .all()
    )
    items = [_serialize_review(db, r, include_property=True) for r in reviews]
    return {"items": items, "total": len(items)}


@my_router.get("/manager-reviews")
def list_manager_reviews(
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    query = db.query(Review).options(joinedload(Review.dimensions), joinedload(Review.responses))
    if current_user.role != UserRole.ADMIN.value:
        owned_ids = [
            p.id for p in db.query(Property.id).filter(Property.owner_id == current_user.id).all()
        ]
        if not owned_ids:
            return {"items": [], "total": 0}
        query = query.filter(Review.property_id.in_(owned_ids))
    reviews = query.order_by(Review.created_at.desc()).all()
    items = [_serialize_review(db, r, include_property=True) for r in reviews]
    return {"items": items, "total": len(items)}


@my_router.get("/admin/reviews")
def list_all_reviews_for_admin(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    reviews = (
        db.query(Review)
        .options(joinedload(Review.dimensions), joinedload(Review.responses))
        .order_by(Review.created_at.desc())
        .all()
    )
    items = [_serialize_review(db, r, include_property=True) for r in reviews]
    return {"items": items, "total": len(items)}


@router.get("/{property_id}/reviews")
def list_property_reviews(property_id: int, db: Session = Depends(get_db)):
    reviews = (
        db.query(Review)
        .options(joinedload(Review.dimensions), joinedload(Review.responses))
        .filter(Review.property_id == property_id, Review.status == "published")
        .order_by(Review.created_at.desc())
        .all()
    )
    items = [_serialize_review(db, r) for r in reviews]
    return {"items": items, "total": len(items)}


@router.post("/{property_id}/reviews", status_code=status.HTTP_201_CREATED)
def submit_review(
    property_id: int,
    payload: ReviewCreateRequest,
    current_user: User = Depends(require_roles(UserRole.TENANT, UserRole.GUEST, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    booking_id = None
    if payload.booking_id is not None:
        booking = db.get(Booking, payload.booking_id)
        if not booking or booking.property_id != property_id:
            raise HTTPException(status_code=404, detail="Matching stay booking not found.")
        if booking.user_id != current_user.id and current_user.role != UserRole.ADMIN.value:
            raise HTTPException(status_code=403, detail="You can only review your own completed stay.")
        if booking.status != "completed":
            raise HTTPException(
                status_code=400,
                detail="Reviews are only permitted after a stay is marked 'completed'.",
            )

        duplicate = db.query(Review).filter(Review.booking_id == booking.id).first()
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A review has already been submitted for this stay.",
            )
        booking_id = booking.id
    else:
        prop = db.get(Property, property_id)
        if not prop or (prop.status != "published" and current_user.role != UserRole.ADMIN.value):
            raise HTTPException(status_code=404, detail="Published property not found.")
        duplicate_pref = (
            db.query(Review)
            .filter(
                Review.property_id == property_id,
                Review.user_id == current_user.id,
                Review.booking_id.is_(None),
            )
            .first()
        )
        if duplicate_pref:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You have already submitted preference-based feedback for this property.",
            )

    pref = db.query(SavedPreference).filter(SavedPreference.user_id == current_user.id).first()
    pref_snapshot = (
        {
            "preferred_location": pref.preferred_location,
            "budget_max": pref.budget_max,
            "preferred_types": pref.preferred_types or [],
            "preferred_amenities": pref.preferred_amenities or [],
        }
        if pref
        else {}
    )
    cleaned_tags = [tag.strip() for tag in payload.preference_tags if tag and tag.strip()][:10]
    cleaned_text = PII_PHONE_PATTERN.sub("[redacted-phone]", payload.review_text.strip())
    cleaned_mgr_feedback = (
        PII_PHONE_PATTERN.sub("[redacted-phone]", payload.manager_feedback.strip())
        if payload.manager_feedback and payload.manager_feedback.strip()
        else None
    )

    review = Review(
        property_id=property_id,
        user_id=current_user.id,
        booking_id=booking_id,
        overall_rating=payload.overall_rating,
        manager_rating=payload.manager_rating,
        manager_feedback=cleaned_mgr_feedback,
        preference_fit=payload.preference_fit,
        preference_tags=cleaned_tags,
        preference_snapshot=pref_snapshot,
        review_text=cleaned_text,
        status="published",
    )
    db.add(review)
    db.flush()

    db.add(
        ReviewDimension(
            review_id=review.id,
            cleanliness=payload.cleanliness,
            maintenance=payload.maintenance,
            amenities=payload.amenities,
            communication=payload.communication,
            location=payload.location,
        )
    )
    db.flush()
    _refresh_property_rating_and_summary(db, property_id)

    target_prop = db.get(Property, property_id)
    if target_prop and target_prop.owner_id != current_user.id:
        mgr_note = (
            f" Manager rating: {payload.manager_rating:.1f}/5."
            if payload.manager_rating is not None
            else ""
        )
        create_notification_idempotent(
            db=db,
            user_id=target_prop.owner_id,
            event_type="booking_reminder",
            title=f"New feedback & rating on {target_prop.title}",
            message=f"{current_user.name} rated {payload.overall_rating:.1f}/5.{mgr_note}",
            idempotency_key=f"review_new:{review.id}:owner:{target_prop.owner_id}",
            payload={"review_id": review.id, "property_id": property_id},
        )

    db.commit()
    return {
        "id": review.id,
        "message": (
            "Verified stay review published."
            if booking_id is not None
            else "Preference-based property feedback published."
        ),
    }


@router.get("/{property_id}/review-summary")
def get_review_summary(property_id: int, db: Session = Depends(get_db)):
    latest = (
        db.query(ReviewSummaryVersion)
        .filter(ReviewSummaryVersion.property_id == property_id)
        .order_by(ReviewSummaryVersion.created_at.desc())
        .first()
    )
    if latest:
        return {
            "property_id": property_id,
            "eligible_for_summary": True,
            "review_count": latest.review_count,
            "period_label": latest.period_label,
            "summary_text": latest.summary_text,
            "positive_themes": latest.positive_themes,
            "negative_themes": latest.negative_themes,
            "model_version": latest.model_version,
        }

    reviews = (
        db.query(Review)
        .options(joinedload(Review.dimensions))
        .filter(Review.property_id == property_id, Review.status == "published")
        .all()
    )
    return summarize_property_reviews(property_id, reviews).model_dump()


@router.post("/reviews/{review_id}/response", status_code=201)
def respond_to_review(
    review_id: int,
    payload: ReviewResponseRequest,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    review = db.get(Review, review_id)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found.")
    prop = db.get(Property, review.property_id)
    if not prop or (prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value):
        raise HTTPException(status_code=403, detail="Only the property owner can respond.")

    resp = ReviewResponse(
        review_id=review.id,
        responder_id=current_user.id,
        response_text=payload.response_text.strip(),
    )
    db.add(resp)
    db.commit()
    return {"id": resp.id, "message": "Owner response posted."}


@router.post("/reviews/{review_id}/report", status_code=201)
def report_review(
    review_id: int,
    payload: ReviewReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    review = db.get(Review, review_id)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found.")
    rep = ReviewReport(
        review_id=review.id,
        reporter_id=current_user.id,
        reason=payload.reason.strip(),
        status="open",
    )
    db.add(rep)
    db.commit()
    return {"id": rep.id, "message": "Report submitted for admin moderation."}
