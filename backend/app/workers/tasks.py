from datetime import date, timedelta

from app.agents.workflows import format_notification_message
from app.database.models import (
    AgreementRecord,
    PaymentSchedule,
    Property,
    PropertyAmenity,
    SavedSearch,
)
from app.database.session import SessionLocal
from app.optimization.scoring import SearchCriteria, evaluate_property
from app.services.helpers import create_notification_idempotent
from app.workers.celery_app import celery_app
from sqlalchemy.orm import joinedload


@celery_app.task(name="app.workers.tasks.dispatch_due_reminders")
def dispatch_due_reminders() -> dict:
    """Periodic task sending idempotent payment and agreement expiry reminders."""
    db = SessionLocal()
    sent = 0
    try:
        today = date.today()
        payments = (
            db.query(PaymentSchedule)
            .filter(
                PaymentSchedule.status.in_(["upcoming", "due", "overdue"]),
                PaymentSchedule.due_date <= today + timedelta(days=5),
            )
            .all()
        )
        for pay in payments:
            title, msg = format_notification_message(
                "rent_bill_reminder",
                f"{pay.charge_type.title()} Payment Due",
                {
                    "amount": pay.amount,
                    "currency": pay.currency,
                    "charge_type": pay.charge_type,
                    "due_date": pay.due_date.isoformat(),
                },
            )
            if create_notification_idempotent(
                db=db,
                user_id=pay.user_id,
                event_type="rent_bill_reminder",
                title=title,
                message=msg,
                idempotency_key=f"celery_pay:{pay.id}:{pay.due_date.isoformat()}",
                payload={"payment_id": pay.id},
            ):
                sent += 1

        agreements = (
            db.query(AgreementRecord)
            .filter(
                AgreementRecord.status == "active",
                AgreementRecord.expiry_date <= today + timedelta(days=30),
            )
            .all()
        )
        for agr in agreements:
            prop = db.get(Property, agr.property_id)
            title, msg = format_notification_message(
                "agreement_expiry",
                "Agreement Expiry Notice",
                {
                    "expiry_date": agr.expiry_date.isoformat(),
                    "property_title": prop.title if prop else "Property",
                },
            )
            if create_notification_idempotent(
                db=db,
                user_id=agr.user_id,
                event_type="agreement_expiry",
                title=title,
                message=msg,
                idempotency_key=f"celery_agr:{agr.id}:{agr.expiry_date.isoformat()}",
                payload={"agreement_id": agr.id},
            ):
                sent += 1

        db.commit()
        return {"reminders_dispatched": sent}
    finally:
        db.close()


@celery_app.task(name="app.workers.tasks.check_saved_search_matches")
def check_saved_search_matches() -> dict:
    """Periodic task alerting users when published listings match their saved searches."""
    db = SessionLocal()
    alerts = 0
    try:
        searches = db.query(SavedSearch).filter(SavedSearch.alert_enabled.is_(True)).all()
        props = (
            db.query(Property)
            .options(
                joinedload(Property.prices),
                joinedload(Property.property_amenities).joinedload(PropertyAmenity.amenity),
                joinedload(Property.availability_periods),
            )
            .filter(Property.status == "published")
            .all()
        )
        for s in searches:
            sj = s.search_json or {}
            criteria = SearchCriteria(
                location_query=sj.get("location_query"),
                budget_max=sj.get("budget_max"),
                billing_period=sj.get("billing_period", "monthly"),
                property_types=sj.get("property_types", []),
            )
            for p in props:
                ev = evaluate_property(p, criteria)
                if ev.passed_hard_filters and ev.total_score >= 0.72:
                    if create_notification_idempotent(
                        db=db,
                        user_id=s.user_id,
                        event_type="new_match",
                        title=f"New match for '{s.name}': {p.title}",
                        message=ev.explanation,
                        idempotency_key=f"saved_match:{s.id}:prop:{p.id}",
                        payload={"property_id": p.id, "saved_search_id": s.id},
                    ):
                        alerts += 1
        db.commit()
        return {"match_alerts_sent": alerts}
    finally:
        db.close()
