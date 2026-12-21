from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.permissions import get_current_user
from app.database.models import (
    Notification,
    NotificationPreference,
    User,
)
from app.database.session import get_db
from app.schemas.dto import NotificationPreferencesUpdate
from app.services.alert_monitor import run_tenant_smart_alert_monitor

router = APIRouter(prefix="/notifications", tags=["Smart Alerts & Notifications"])


@router.get("")
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.sent_at.desc())
        .limit(50)
        .all()
    )
    unread_count = sum(1 for r in rows if not r.is_read)
    return {
        "unread_count": unread_count,
        "items": [
            {
                "id": n.id,
                "event_type": n.event_type,
                "channel": n.channel,
                "title": n.title,
                "message": n.message,
                "payload": n.payload,
                "is_read": n.is_read,
                "delivery_status": n.delivery_status,
                "sent_at": n.sent_at.isoformat(),
            }
            for n in rows
        ],
    }


@router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"id": notif.id, "is_read": True}


@router.get("/preferences")
def get_notification_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = (
        db.query(NotificationPreference)
        .filter(NotificationPreference.user_id == current_user.id)
        .first()
    )
    if not prefs:
        prefs = NotificationPreference(user_id=current_user.id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return {
        "in_app_enabled": prefs.in_app_enabled,
        "email_enabled": prefs.email_enabled,
        "sms_enabled": prefs.sms_enabled,
        "quiet_hours_start": prefs.quiet_hours_start,
        "quiet_hours_end": prefs.quiet_hours_end,
        "timezone": prefs.timezone,
        "unsubscribed_types": prefs.unsubscribed_types or [],
    }


@router.patch("/preferences")
def update_notification_preferences(
    payload: NotificationPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = (
        db.query(NotificationPreference)
        .filter(NotificationPreference.user_id == current_user.id)
        .first()
    )
    if not prefs:
        prefs = NotificationPreference(user_id=current_user.id)
        db.add(prefs)

    for field in (
        "in_app_enabled", "email_enabled", "sms_enabled",
        "quiet_hours_start", "quiet_hours_end", "timezone", "unsubscribed_types",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(prefs, field, val)
    db.commit()
    return {"message": "Notification preferences updated."}


@router.post("/run-reminders")
def trigger_deterministic_reminders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Run Agentic AI Smart Alerts & Payment Monitor for upcoming recurring bills, agreements, and matches."""
    return run_tenant_smart_alert_monitor(db, current_user)
