import io
import os
import secrets
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError
from sqlalchemy.orm import Session, object_session

from app.core.config import get_settings
from app.database.models import (
    AuditLog,
    Booking,
    Notification,
    NotificationDelivery,
    NotificationPreference,
    Property,
)

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def serialize_property(prop: Property, viewer_user_id: Optional[int] = None) -> Dict[str, Any]:
    """Serialize a Property ORM object with full pricing breakdown, amenities, images, availability, and occupancy."""
    amenities = [pa.amenity.name for pa in prop.property_amenities if pa.amenity]
    active_booking = None
    sess = object_session(prop)
    if sess is not None:
        active_booking = (
            sess.query(Booking)
            .filter(
                Booking.property_id == prop.id,
                Booking.status.in_(["pending", "confirmed", "active"]),
                Booking.end_date >= date.today(),
            )
            .order_by(Booking.created_at.desc())
            .first()
        )
    is_booked = active_booking is not None
    booked_by_me = bool(viewer_user_id and active_booking and active_booking.user_id == viewer_user_id)
    booked_by_other = bool(active_booking and (viewer_user_id is None or active_booking.user_id != viewer_user_id))
    return {
        "id": prop.id,
        "owner_id": prop.owner_id,
        "owner_name": prop.owner.name if prop.owner else None,
        "is_booked": is_booked,
        "booking_status": active_booking.status if active_booking else None,
        "booked_until": active_booking.end_date.isoformat() if active_booking else None,
        "booked_by_me": booked_by_me,
        "booked_by_other": booked_by_other,
        "title": prop.title,
        "description": prop.description,
        "property_type": prop.property_type,
        "address": prop.address,
        "city": prop.city,
        "locality": prop.locality,
        "latitude": prop.latitude,
        "longitude": prop.longitude,
        "geocode_confidence": prop.geocode_confidence,
        "capacity": prop.capacity,
        "bedrooms": prop.bedrooms,
        "bathrooms": prop.bathrooms,
        "house_rules": prop.house_rules or [],
        "lifestyle_tags": prop.lifestyle_tags or [],
        "status": prop.status,
        "moderation_note": prop.moderation_note,
        "avg_rating": round(prop.avg_rating, 2),
        "review_count": prop.review_count,
        "amenities": amenities,
        "prices": [
            {
                "id": p.id,
                "amount": p.amount,
                "currency": p.currency,
                "billing_period": p.billing_period,
                "deposit_amount": p.deposit_amount,
                "tax_percent": p.tax_percent,
                "utility_charges": p.utility_charges,
                "mandatory_charges": p.mandatory_charges,
                "charge_notes": p.charge_notes,
            }
            for p in prop.prices
        ],
        "images": [
            {
                "id": img.id,
                "url": img.storage_key if img.storage_key.startswith("http") else f"/uploads/{Path(img.storage_key).name}",
                "image_type": img.image_type,
                "caption": img.caption,
            }
            for img in prop.images
        ],
        "availability_periods": [
            {
                "id": a.id,
                "start_date": a.start_date.isoformat(),
                "end_date": a.end_date.isoformat(),
                "availability_status": a.availability_status,
            }
            for a in prop.availability_periods
        ],
        "created_at": prop.created_at.isoformat() if prop.created_at else None,
        "updated_at": prop.updated_at.isoformat() if prop.updated_at else None,
    }


async def save_validated_image(file: UploadFile, prefix: str = "prop") -> str:
    """Validate uploaded image size, extension, and Pillow integrity, then save locally."""
    settings = get_settings()
    filename = file.filename or "upload.jpg"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))}",
        )

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB.",
        )

    try:
        img = Image.open(io.BytesIO(content))
        img.verify()
    except (UnidentifiedImageError, Exception) as exc:
        raise HTTPException(status_code=400, detail="Invalid or corrupted image file.") from exc

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{prefix}_{secrets.token_hex(12)}{ext}"
    dest = upload_dir / safe_name
    dest.write_bytes(content)
    return safe_name


def create_notification_idempotent(
    db: Session,
    user_id: int,
    event_type: str,
    title: str,
    message: str,
    idempotency_key: str,
    payload: Optional[Dict[str, Any]] = None,
    channel: str = "in_app",
) -> Optional[Notification]:
    """
    Create a notification with idempotency deduplication and user preference enforcement.
    """
    existing = (
        db.query(NotificationDelivery)
        .filter(NotificationDelivery.idempotency_key == idempotency_key)
        .first()
    )
    if existing:
        return None

    prefs = (
        db.query(NotificationPreference)
        .filter(NotificationPreference.user_id == user_id)
        .first()
    )
    if prefs:
        if event_type in (prefs.unsubscribed_types or []):
            return None
        if channel == "in_app" and not prefs.in_app_enabled:
            return None
        if channel == "email" and not prefs.email_enabled:
            return None
        if channel == "sms" and not prefs.sms_enabled:
            return None

    notif = Notification(
        user_id=user_id,
        event_type=event_type,
        channel=channel,
        title=title,
        message=message,
        payload=payload or {},
        delivery_status="delivered" if channel == "in_app" else "queued",
    )
    db.add(notif)
    db.flush()

    delivery = NotificationDelivery(
        notification_id=notif.id,
        channel=channel,
        idempotency_key=idempotency_key,
        provider_status="delivered" if channel == "in_app" else "queued",
        attempts=1,
    )
    db.add(delivery)
    return notif


def record_audit_log(
    db: Session,
    actor_id: Optional[int],
    action: str,
    entity_type: str,
    entity_id: Optional[int],
    details: Optional[Dict[str, Any]] = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details or {},
        )
    )
