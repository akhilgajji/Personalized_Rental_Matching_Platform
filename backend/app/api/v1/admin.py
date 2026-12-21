from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import run_listing_quality_assistant
from app.core.permissions import UserRole, require_roles
from app.core.security import hash_password
from app.database.models import (
    AuditLog,
    Booking,
    MaintenanceTicket,
    NotificationPreference,
    Property,
    PropertyAmenity,
    ReviewReport,
    SavedPreference,
    User,
    UserProfile,
)
from app.database.session import get_db
from app.schemas.dto import AdminUserCreateRequest, ModerationActionRequest
from app.services.alert_monitor import notify_new_property_matches
from app.services.helpers import (
    create_notification_idempotent,
    record_audit_log,
    serialize_property,
)

router = APIRouter(prefix="/admin", tags=["Admin Moderation & Governance"])


@router.get("/properties/pending")
def list_pending_properties(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    props = (
        db.query(Property)
        .options(
            joinedload(Property.prices),
            joinedload(Property.images),
            joinedload(Property.property_amenities).joinedload(PropertyAmenity.amenity),
            joinedload(Property.availability_periods),
            joinedload(Property.owner),
        )
        .filter(Property.status.in_(["pending_review", "draft"]))
        .order_by(Property.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                **serialize_property(p),
                "quality_report": run_listing_quality_assistant(db, p).model_dump(),
            }
            for p in props
        ]
    }


@router.post("/properties/{property_id}/moderate")
def moderate_property(
    property_id: int,
    payload: ModerationActionRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    old_status = prop.status
    prop.status = payload.decision
    prop.moderation_note = payload.note.strip() or None

    record_audit_log(
        db=db,
        actor_id=current_user.id,
        action="property_moderated",
        entity_type="property",
        entity_id=prop.id,
        details={"old_status": old_status, "new_status": payload.decision, "note": payload.note},
    )
    create_notification_idempotent(
        db=db,
        user_id=prop.owner_id,
        event_type="availability_change",
        title=f"Listing '{prop.title}' status: {payload.decision}",
        message=payload.note or f"Admin updated your listing status to {payload.decision}.",
        idempotency_key=f"moderation:{prop.id}:{payload.decision}:{prop.updated_at}",
        payload={"property_id": prop.id, "decision": payload.decision},
    )
    if payload.decision == "published" and old_status != "published":
        notify_new_property_matches(db, prop)
    db.commit()
    return {"id": prop.id, "status": prop.status, "moderation_note": prop.moderation_note}


@router.get("/users")
def list_users(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    users = (
        db.query(User)
        .options(joinedload(User.profile), joinedload(User.saved_preferences))
        .order_by(User.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": u.id,
                "name": u.name,
                "email": u.email,
                "phone": u.phone,
                "role": u.role,
                "status": u.status,
                "city": u.profile.city if u.profile else None,
                "occupation": u.profile.occupation if u.profile else None,
                "bio": u.profile.bio if u.profile else None,
                "preferred_location": u.saved_preferences.preferred_location if u.saved_preferences else None,
                "budget_max": u.saved_preferences.budget_max if u.saved_preferences else None,
                "preferred_types": u.saved_preferences.preferred_types if u.saved_preferences else [],
                "preferred_amenities": u.saved_preferences.preferred_amenities if u.saved_preferences else [],
                "created_at": u.created_at.isoformat(),
            }
            for u in users
        ]
    }


@router.post("/users", status_code=201)
def create_user_profile(
    payload: AdminUserCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.lower().strip()
    if db.query(User).filter(User.email == email_clean).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    phone_clean = payload.phone.strip() if payload.phone else None
    if phone_clean and db.query(User).filter(User.phone == phone_clean).first():
        raise HTTPException(status_code=409, detail="An account with this phone number already exists.")

    user = User(
        name=payload.name.strip(),
        email=email_clean,
        phone=phone_clean,
        password_hash=hash_password(payload.password),
        role=payload.role,
        status="active",
    )
    db.add(user)
    db.flush()

    db.add(
        UserProfile(
            user_id=user.id,
            city=payload.city.strip() if payload.city else None,
            occupation=payload.occupation.strip() if payload.occupation else None,
        )
    )
    db.add(SavedPreference(user_id=user.id))
    db.add(NotificationPreference(user_id=user.id))
    record_audit_log(
        db,
        current_user.id,
        "user_created_by_admin",
        "user",
        user.id,
        {"role": user.role, "email": user.email},
    )
    db.commit()
    db.refresh(user)
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "status": user.status,
        "city": payload.city,
        "occupation": payload.occupation,
        "created_at": user.created_at.isoformat(),
    }


@router.patch("/users/{user_id}/status")
def update_user_status(
    user_id: int,
    status_value: str,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    if status_value not in ("active", "suspended"):
        raise HTTPException(status_code=400, detail="Status must be 'active' or 'suspended'.")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.status = status_value
    record_audit_log(
        db, current_user.id, "user_status_changed", "user", user_id, {"status": status_value}
    )
    db.commit()
    return {"id": user.id, "status": user.status}


@router.get("/reports")
def get_admin_reports(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    review_reports = db.query(ReviewReport).order_by(ReviewReport.created_at.desc()).all()
    return {
        "stats": {
            "total_users": db.query(User).count(),
            "total_properties": db.query(Property).count(),
            "published_properties": db.query(Property).filter(Property.status == "published").count(),
            "pending_properties": db.query(Property).filter(Property.status == "pending_review").count(),
            "total_bookings": db.query(Booking).count(),
            "open_maintenance": db.query(MaintenanceTicket).filter(MaintenanceTicket.status != "closed").count(),
        },
        "review_reports": [
            {
                "id": rr.id,
                "review_id": rr.review_id,
                "reporter_id": rr.reporter_id,
                "reason": rr.reason,
                "status": rr.status,
                "created_at": rr.created_at.isoformat(),
            }
            for rr in review_reports
        ],
    }


@router.get("/audit-logs")
def get_audit_logs(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()
    return {
        "items": [
            {
                "id": log.id,
                "actor_id": log.actor_id,
                "action": log.action,
                "entity_type": log.entity_type,
                "entity_id": log.entity_id,
                "details": log.details,
                "created_at": log.created_at.isoformat(),
            }
            for log in logs
        ]
    }
