from datetime import date, timedelta
import secrets
from typing import Optional

from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import (
    compose_personalized_payment_reminder,
    format_notification_message,
)
from app.core.permissions import UserRole
from app.database.models import (
    AgreementRecord,
    Booking,
    Enquiry,
    PaymentSchedule,
    Property,
    PropertyAmenity,
    SavedPreference,
    SavedProperty,
    SavedSearch,
    User,
)
from app.optimization.scoring import SearchCriteria, evaluate_property
from app.services.helpers import create_notification_idempotent


def ensure_recurring_bills_for_booking(
    db: Session,
    booking: Booking,
    prop: Optional[Property],
) -> int:
    """
    Ensure recurring rent and utility/maintenance bills exist for a confirmed or active stay.
    Never overwrites existing bills; only adds missing schedules derived from property pricing.
    """
    if not prop:
        return 0
    created = 0
    existing_types = {
        row.charge_type
        for row in db.query(PaymentSchedule)
        .filter(PaymentSchedule.booking_id == booking.id)
        .all()
    }
    due_base = max(date.today() + timedelta(days=3), booking.start_date + timedelta(days=5))
    primary_price = prop.prices[0] if prop.prices else None
    currency = primary_price.currency if primary_price else "INR"

    if "rent" not in existing_types:
        db.add(
            PaymentSchedule(
                user_id=booking.user_id,
                property_id=prop.id,
                booking_id=booking.id,
                charge_type="rent",
                amount=booking.quoted_price,
                currency=currency,
                due_date=due_base,
                status="upcoming",
            )
        )
        created += 1

    if primary_price:
        if primary_price.utility_charges and primary_price.utility_charges > 0:
            if "electricity" not in existing_types:
                db.add(
                    PaymentSchedule(
                        user_id=booking.user_id,
                        property_id=prop.id,
                        booking_id=booking.id,
                        charge_type="electricity",
                        amount=round(float(primary_price.utility_charges), 2),
                        currency=currency,
                        due_date=due_base + timedelta(days=1),
                        status="upcoming",
                    )
                )
                created += 1
        if primary_price.mandatory_charges and primary_price.mandatory_charges > 0:
            if "maintenance" not in existing_types:
                db.add(
                    PaymentSchedule(
                        user_id=booking.user_id,
                        property_id=prop.id,
                        booking_id=booking.id,
                        charge_type="maintenance",
                        amount=round(float(primary_price.mandatory_charges), 2),
                        currency=currency,
                        due_date=due_base + timedelta(days=2),
                        status="upcoming",
                    )
                )
                created += 1
    return created


def ensure_recurring_bills_for_tenant(db: Session, user_id: int) -> int:
    bookings = (
        db.query(Booking)
        .filter(
            Booking.user_id == user_id,
            Booking.status.in_(["confirmed", "active"]),
        )
        .all()
    )
    created = 0
    for b in bookings:
        prop = db.get(Property, b.property_id)
        created += ensure_recurring_bills_for_booking(db, b, prop)
    return created


def run_tenant_smart_alert_monitor(db: Session, user: User) -> dict:
    """
    Agentic AI Smart Alerts & Payment Monitor executed on tenant login and dashboard refresh.
    Monitors upcoming rent, electricity, water, maintenance, and other recurring bills,
    agreement expiries, booking reminders, and matching published properties.
    """
    today = date.today()
    horizon = today + timedelta(days=7)

    if user.role in (UserRole.TENANT.value, UserRole.GUEST.value):
        ensure_recurring_bills_for_tenant(db, user.id)
        db.flush()

    reminders_generated = 0
    upcoming_bills_count = 0
    matches_alerted = 0

    payments = (
        db.query(PaymentSchedule)
        .filter(
            PaymentSchedule.user_id == user.id,
            PaymentSchedule.status.in_(["upcoming", "due", "overdue"]),
        )
        .all()
    )
    for pay in payments:
        days_left = (pay.due_date - today).days
        if days_left < 0 and pay.status != "overdue":
            pay.status = "overdue"
        elif 0 <= days_left <= 2 and pay.status == "upcoming":
            pay.status = "due"

        if pay.due_date <= horizon:
            upcoming_bills_count += 1
            prop = db.get(Property, pay.property_id)
            prop_title = prop.title if prop else f"Property #{pay.property_id}"
            title, msg = compose_personalized_payment_reminder(
                tenant_name=user.name,
                property_title=prop_title,
                charge_type=pay.charge_type,
                amount=pay.amount,
                currency=pay.currency,
                due_date_str=pay.due_date.isoformat(),
                days_left=days_left,
            )
            if create_notification_idempotent(
                db=db,
                user_id=user.id,
                event_type="rent_bill_reminder",
                title=title,
                message=msg,
                idempotency_key=f"ai_pay_rem:{pay.id}:{pay.due_date.isoformat()}:{pay.status}",
                payload={
                    "payment_id": pay.id,
                    "charge_type": pay.charge_type,
                    "amount": pay.amount,
                    "due_date": pay.due_date.isoformat(),
                },
            ):
                reminders_generated += 1

    agreements = (
        db.query(AgreementRecord)
        .filter(
            AgreementRecord.user_id == user.id,
            AgreementRecord.status == "active",
            AgreementRecord.expiry_date <= today + timedelta(days=30),
        )
        .all()
    )
    for agr in agreements:
        prop = db.get(Property, agr.property_id)
        title, msg = format_notification_message(
            "agreement_expiry",
            "Agreement expiry notice",
            {
                "expiry_date": agr.expiry_date.isoformat(),
                "property_title": prop.title if prop else "your rental",
            },
        )
        if create_notification_idempotent(
            db=db,
            user_id=user.id,
            event_type="agreement_expiry",
            title=title,
            message=msg,
            idempotency_key=f"agreement_expiry:{agr.id}:{agr.expiry_date.isoformat()}",
            payload={"agreement_id": agr.id},
        ):
            reminders_generated += 1

    # Upcoming check-in booking reminders within 3 days
    upcoming_bookings = (
        db.query(Booking)
        .filter(
            Booking.user_id == user.id,
            Booking.status.in_(["confirmed", "active"]),
            Booking.start_date >= today,
            Booking.start_date <= today + timedelta(days=3),
        )
        .all()
    )
    for b in upcoming_bookings:
        prop = db.get(Property, b.property_id)
        prop_title = prop.title if prop else f"Property #{b.property_id}"
        if create_notification_idempotent(
            db=db,
            user_id=user.id,
            event_type="booking_reminder",
            title=f"Upcoming Stay Reminder: {prop_title}",
            message=(
                f"Hi {user.name.split()[0]}, your booked stay at {prop_title} starts on "
                f"{b.start_date.isoformat()} ({b.guests_count} member(s))."
            ),
            idempotency_key=f"booking_checkin_rem:{b.id}:{b.start_date.isoformat()}",
            payload={"booking_id": b.id, "property_id": b.property_id},
        ):
            reminders_generated += 1

    # Evaluate SavedPreferences & SavedSearches for matching published listings
    if user.role in (UserRole.TENANT.value, UserRole.GUEST.value):
        pref = db.query(SavedPreference).filter(SavedPreference.user_id == user.id).first()
        searches = (
            db.query(SavedSearch)
            .filter(SavedSearch.user_id == user.id, SavedSearch.alert_enabled.is_(True))
            .all()
        )
        criteria_list = []
        if pref and (pref.preferred_location or pref.budget_max or pref.preferred_types):
            criteria_list.append(
                SearchCriteria(
                    location_query=pref.preferred_location,
                    budget_max=pref.budget_max,
                    property_types=pref.preferred_types or [],
                    preferred_amenities=pref.preferred_amenities or [],
                )
            )
        for s in searches:
            sj = s.search_json or {}
            criteria_list.append(
                SearchCriteria(
                    location_query=sj.get("location_query"),
                    budget_max=sj.get("budget_max"),
                    billing_period=sj.get("billing_period", "monthly"),
                    property_types=sj.get("property_types", []),
                )
            )
        if criteria_list:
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
            for crit in criteria_list:
                for p in props:
                    ev = evaluate_property(p, crit)
                    if ev.passed_hard_filters and ev.total_score >= 0.72:
                        if create_notification_idempotent(
                            db=db,
                            user_id=user.id,
                            event_type="new_match",
                            title=f"New Property Match: {p.title}",
                            message=(
                                f"{p.title} in {p.locality}, {p.city} fits your saved preferences "
                                f"(Match Score: {int(round(ev.total_score * 100))}%)."
                            ),
                            idempotency_key=f"pref_match:{user.id}:{p.id}",
                            payload={"property_id": p.id, "score": ev.total_score},
                        ):
                            matches_alerted += 1
                            reminders_generated += 1
                            if matches_alerted >= 2:
                                break
                if matches_alerted >= 2:
                    break

    db.commit()
    return {
        "reminders_generated": reminders_generated,
        "upcoming_bills_count": upcoming_bills_count,
        "matches_alerted": matches_alerted,
        "summary": (
            f"AI Monitor checked {upcoming_bills_count} upcoming bill(s) and generated "
            f"{reminders_generated} personalized reminder(s)."
        ),
    }


def notify_price_and_availability_changes(
    db: Session,
    prop: Property,
    old_amount: Optional[float],
    new_amount: Optional[float],
    availability_changed: bool,
) -> int:
    """Alert saved/interested tenants when property price or availability changes."""
    interested_ids = {
        row.user_id
        for row in db.query(SavedProperty).filter(SavedProperty.property_id == prop.id).all()
    }
    interested_ids.update(
        row.user_id
        for row in db.query(Booking)
        .filter(Booking.property_id == prop.id, Booking.status.in_(["pending", "confirmed", "active"]))
        .all()
    )
    interested_ids.update(
        row.user_id
        for row in db.query(Enquiry).filter(Enquiry.property_id == prop.id).all()
    )
    interested_ids.discard(prop.owner_id)

    sent = 0
    for uid in interested_ids:
        if old_amount is not None and new_amount is not None and old_amount != new_amount:
            if create_notification_idempotent(
                db=db,
                user_id=uid,
                event_type="price_change",
                title=f"Price Change Alert: {prop.title}",
                message=f"Rent for {prop.title} changed from INR {old_amount:,.0f} to INR {new_amount:,.0f}.",
                idempotency_key=f"price_change:{prop.id}:{uid}:{new_amount}:{secrets.token_hex(4)}",
                payload={"property_id": prop.id, "old_amount": old_amount, "new_amount": new_amount},
            ):
                sent += 1
        if availability_changed:
            if create_notification_idempotent(
                db=db,
                user_id=uid,
                event_type="availability_change",
                title=f"Availability Update: {prop.title}",
                message=f"Availability schedule for {prop.title} ({prop.locality}, {prop.city}) has been updated.",
                idempotency_key=f"avail_change:{prop.id}:{uid}:{secrets.token_hex(4)}",
                payload={"property_id": prop.id},
            ):
                sent += 1
    return sent


def notify_new_property_matches(db: Session, prop: Property) -> int:
    """When a listing is published, notify tenants whose saved preferences match."""
    if prop.status != "published":
        return 0
    prefs = db.query(SavedPreference).all()
    sent = 0
    for pref in prefs:
        if not (pref.preferred_location or pref.budget_max or pref.preferred_types):
            continue
        crit = SearchCriteria(
            location_query=pref.preferred_location,
            budget_max=pref.budget_max,
            property_types=pref.preferred_types or [],
            preferred_amenities=pref.preferred_amenities or [],
        )
        ev = evaluate_property(prop, crit)
        if ev.passed_hard_filters and ev.total_score >= 0.70:
            if create_notification_idempotent(
                db=db,
                user_id=pref.user_id,
                event_type="new_match",
                title=f"New Property Match: {prop.title}",
                message=(
                    f"New listing {prop.title} in {prop.locality}, {prop.city} matches your preferences "
                    f"({int(round(ev.total_score * 100))}% match)."
                ),
                idempotency_key=f"new_prop_match:{prop.id}:{pref.user_id}",
                payload={"property_id": prop.id, "score": ev.total_score},
            ):
                sent += 1
    return sent
