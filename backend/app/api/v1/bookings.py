import secrets
from datetime import date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.permissions import UserRole, get_current_user, require_roles
from app.database.models import (
    AgreementRecord,
    Booking,
    Enquiry,
    PaymentSchedule,
    Property,
    User,
)
from app.database.session import get_db
from app.optimization.scoring import get_effective_price, is_available_for_dates
from app.schemas.dto import (
    BookingCreateRequest,
    BookingStatusUpdate,
    BookingUpdateRequest,
    EnquiryReplyRequest,
    PaymentScheduleCreateRequest,
    TenantAlertRequest,
)
from app.services.alert_monitor import ensure_recurring_bills_for_booking
from app.services.helpers import create_notification_idempotent

router = APIRouter(prefix="/bookings", tags=["Enquiries, Bookings & Payments"])


@router.get("/enquiries")
def list_enquiries(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role in (UserRole.LANDLORD.value, UserRole.PROPERTY_MANAGER.value):
        owned_ids = [
            p.id for p in db.query(Property.id).filter(Property.owner_id == current_user.id).all()
        ]
        rows = (
            db.query(Enquiry)
            .filter(Enquiry.property_id.in_(owned_ids) if owned_ids else False)
            .order_by(Enquiry.created_at.desc())
            .all()
        )
    elif current_user.role == UserRole.ADMIN.value:
        rows = db.query(Enquiry).order_by(Enquiry.created_at.desc()).all()
    else:
        rows = (
            db.query(Enquiry)
            .filter(Enquiry.user_id == current_user.id)
            .order_by(Enquiry.created_at.desc())
            .all()
        )

    items = []
    for e in rows:
        prop = db.get(Property, e.property_id)
        sender = db.get(User, e.user_id)
        items.append(
            {
                "id": e.id,
                "property_id": e.property_id,
                "property_title": prop.title if prop else "Property",
                "sender_name": sender.name if sender else "User",
                "message": e.message,
                "proposed_move_in": e.proposed_move_in.isoformat() if e.proposed_move_in else None,
                "proposed_duration_days": e.proposed_duration_days,
                "proposed_price": e.proposed_price,
                "is_negotiation": e.is_negotiation,
                "status": e.status,
                "landlord_reply": e.landlord_reply,
                "created_at": e.created_at.isoformat(),
            }
        )
    return {"items": items}


@router.patch("/enquiries/{enquiry_id}/reply")
def reply_to_enquiry(
    enquiry_id: int,
    payload: EnquiryReplyRequest,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise HTTPException(status_code=404, detail="Enquiry not found.")
    prop = db.get(Property, enq.property_id)
    if not prop or (prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value):
        raise HTTPException(status_code=403, detail="Not authorized to reply to this enquiry.")

    enq.landlord_reply = payload.reply_text.strip()
    enq.status = payload.status

    create_notification_idempotent(
        db=db,
        user_id=enq.user_id,
        event_type="booking_reminder",
        title=f"Reply from {current_user.name} on {prop.title}",
        message=f"Status: {enq.status}. {enq.landlord_reply}",
        idempotency_key=f"enquiry_reply:{enq.id}:{enq.status}",
        payload={"enquiry_id": enq.id, "property_id": prop.id},
    )
    db.commit()
    return {"id": enq.id, "status": enq.status, "landlord_reply": enq.landlord_reply}


def _calculate_booking_quote(
    prop: Property,
    billing_period: str,
    duration_days: int,
    guests_count: int,
) -> dict | None:
    """Compute itemized booking quote scaled dynamically by stay days and guest count."""
    unit_amount = get_effective_price(prop, billing_period)
    if unit_amount is None or not prop.prices:
        return None

    matched_price = next(
        (p for p in prop.prices if p.billing_period == billing_period),
        prop.prices[0],
    )
    period_days = {"nightly": 1.0, "weekly": 7.0, "monthly": 30.0}.get(billing_period, 30.0)
    duration_factor = max(1, duration_days) / period_days
    guest_factor = max(1, guests_count)

    stay_base = round(float(unit_amount) * duration_factor * guest_factor, 2)
    taxes = round(stay_base * (float(matched_price.tax_percent or 0.0) / 100.0), 2)
    utilities = round(
        float((matched_price.utility_charges or 0.0) + (matched_price.mandatory_charges or 0.0))
        * duration_factor,
        2,
    )
    deposit = round(float(matched_price.deposit_amount or 0.0) * guest_factor, 2)
    quoted_price = round(stay_base + taxes + utilities, 2)
    return {
        "unit_amount": float(unit_amount),
        "billing_period": billing_period,
        "duration_days": max(1, duration_days),
        "guests_count": guest_factor,
        "stay_base": stay_base,
        "taxes": taxes,
        "utilities": utilities,
        "deposit": deposit,
        "quoted_price": quoted_price,
    }


def _find_conflicting_booking(
    db: Session,
    property_id: int,
    start_date: date,
    end_date: date,
    actor_user_id: int,
    exclude_booking_id: Optional[int] = None,
) -> Optional[Booking]:
    """
    Prevent double booking of a property/room:
    - Any active/pending/confirmed booking held by ANOTHER user blocks all other users.
    - Any overlapping booking held by the SAME user also blocks duplicate overlapping stays.
    """
    q = db.query(Booking).filter(
        Booking.property_id == property_id,
        Booking.status.in_(["pending", "confirmed", "active"]),
        Booking.end_date >= date.today(),
    )
    if exclude_booking_id is not None:
        q = q.filter(Booking.id != exclude_booking_id)

    for existing in q.all():
        if existing.user_id != actor_user_id:
            return existing
        if existing.start_date < end_date and existing.end_date > start_date:
            return existing
    return None


@router.get("/tenants")
def list_tenant_contacts(
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(User)
        .filter(User.role.in_([UserRole.TENANT.value, UserRole.GUEST.value]), User.status == "active")
        .order_by(User.name.asc())
        .all()
    )
    return {
        "items": [
            {"id": u.id, "name": u.name, "email": u.email, "phone": u.phone, "role": u.role}
            for u in rows
        ]
    }


@router.post("/send-tenant-alert")
def send_alert_to_tenant(
    payload: TenantAlertRequest,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, payload.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only the property manager/owner can send alerts for this property.")

    target_tenant_id = payload.tenant_id
    if target_tenant_id is None and payload.booking_id is not None:
        linked_booking = db.get(Booking, payload.booking_id)
        if linked_booking and linked_booking.property_id == prop.id:
            target_tenant_id = linked_booking.user_id

    if target_tenant_id is None:
        active_booking = (
            db.query(Booking)
            .filter(
                Booking.property_id == prop.id,
                Booking.status.in_(["pending", "confirmed", "active"]),
            )
            .order_by(Booking.created_at.desc())
            .first()
        )
        if active_booking:
            target_tenant_id = active_booking.user_id

    if target_tenant_id is None:
        raise HTTPException(status_code=400, detail="Please select a tenant to send this alert.")

    tenant = db.get(User, target_tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant account not found.")

    alert_title = (payload.title or f"Property Alert from {current_user.name}: {prop.title}").strip()
    create_notification_idempotent(
        db=db,
        user_id=tenant.id,
        event_type="availability_change",
        title=alert_title,
        message=payload.message.strip(),
        idempotency_key=f"mgr_alert:{prop.id}:{tenant.id}:{secrets.token_hex(6)}",
        payload={"property_id": prop.id, "booking_id": payload.booking_id, "sender_id": current_user.id},
    )
    db.commit()
    return {
        "sent": True,
        "tenant_id": tenant.id,
        "tenant_name": tenant.name,
        "property_title": prop.title,
        "title": alert_title,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreateRequest,
    current_user: User = Depends(
        require_roles(UserRole.TENANT, UserRole.GUEST, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    if payload.end_date <= payload.start_date:
        raise HTTPException(status_code=400, detail="End date must be after start date.")

    prop = db.get(Property, payload.property_id)
    if not prop or prop.status != "published":
        raise HTTPException(status_code=404, detail="Published property not found.")
    if payload.guests_count > prop.capacity:
        raise HTTPException(status_code=400, detail=f"Capacity exceeded (max {prop.capacity}).")

    duration = (payload.end_date - payload.start_date).days
    avail_ok, reason = is_available_for_dates(prop, payload.start_date, duration)
    if not avail_ok:
        raise HTTPException(status_code=409, detail=f"Property unavailable: {reason}")

    conflict = _find_conflicting_booking(
        db=db,
        property_id=prop.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        actor_user_id=current_user.id,
    )
    if conflict:
        owner = db.get(User, prop.owner_id)
        owner_name = owner.name if owner else "Property Manager"
        if conflict.user_id != current_user.id:
            create_notification_idempotent(
                db=db,
                user_id=current_user.id,
                event_type="availability_change",
                title=f"Already Booked Alert from {owner_name}: {prop.title}",
                message=(
                    f"{owner_name} notifies you that {prop.title} is already booked "
                    f"({conflict.start_date} to {conflict.end_date}) and cannot be booked by another guest right now."
                ),
                idempotency_key=f"booking_conflict:{prop.id}:{current_user.id}:{conflict.id}:{secrets.token_hex(4)}",
                payload={"property_id": prop.id, "conflicting_booking_id": conflict.id},
            )
            db.commit()
            raise HTTPException(
                status_code=409,
                detail=(
                    f"This property/room is already booked through {conflict.end_date}. "
                    f"Property Manager {owner_name} has sent an alert message to your Smart Alerts."
                ),
            )
        raise HTTPException(
            status_code=409,
            detail=f"You already have an active booking for {prop.title} overlapping {conflict.start_date} to {conflict.end_date}.",
        )

    quote = _calculate_booking_quote(prop, payload.billing_period, duration, payload.guests_count)
    if quote is None:
        raise HTTPException(status_code=400, detail="Property has no pricing configured.")

    booking = Booking(
        user_id=current_user.id,
        property_id=prop.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        status="pending",
        quoted_price=quote["quoted_price"],
        billing_period=payload.billing_period,
        guests_count=payload.guests_count,
    )
    db.add(booking)
    db.flush()

    create_notification_idempotent(
        db=db,
        user_id=prop.owner_id,
        event_type="booking_reminder",
        title=f"New booking request for {prop.title}",
        message=(
            f"{current_user.name} requested {payload.start_date} to {payload.end_date} "
            f"({duration} days, {payload.guests_count} guest(s)) — {quote['quoted_price']}."
        ),
        idempotency_key=f"booking_new:{booking.id}:owner:{prop.owner_id}",
        payload={"booking_id": booking.id, "property_id": prop.id},
    )
    db.commit()
    db.refresh(booking)
    return {
        "id": booking.id,
        "status": booking.status,
        "quoted_price": booking.quoted_price,
        "breakdown": quote,
    }


@router.get("")
def list_bookings(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    if current_user.role in (UserRole.LANDLORD.value, UserRole.PROPERTY_MANAGER.value):
        owned_ids = [
            p.id for p in db.query(Property.id).filter(Property.owner_id == current_user.id).all()
        ]
        rows = (
            db.query(Booking)
            .filter(Booking.property_id.in_(owned_ids) if owned_ids else False)
            .order_by(Booking.created_at.desc())
            .all()
        )
    elif current_user.role == UserRole.ADMIN.value:
        rows = db.query(Booking).order_by(Booking.created_at.desc()).all()
    else:
        rows = (
            db.query(Booking)
            .filter(Booking.user_id == current_user.id)
            .order_by(Booking.created_at.desc())
            .all()
        )

    items = []
    for b in rows:
        prop = db.get(Property, b.property_id)
        tenant = db.get(User, b.user_id)
        owner = db.get(User, prop.owner_id) if prop else None
        duration_days = max(1, (b.end_date - b.start_date).days)
        items.append(
            {
                "id": b.id,
                "property_id": b.property_id,
                "property_title": prop.title if prop else "Property",
                "property_type": prop.property_type if prop else None,
                "property_city": prop.city if prop else "",
                "property_locality": prop.locality if prop else "",
                "property_address": prop.address if prop else "",
                "property_capacity": prop.capacity if prop else 10,
                "available_billing_periods": (
                    [p.billing_period for p in prop.prices] if prop and prop.prices else [b.billing_period]
                ),
                "owner_name": owner.name if owner else "Property Manager",
                "owner_email": owner.email if owner else None,
                "tenant_id": b.user_id,
                "tenant_name": tenant.name if tenant else "Tenant",
                "tenant_email": tenant.email if tenant else None,
                "tenant_phone": tenant.phone if tenant else None,
                "start_date": b.start_date.isoformat(),
                "end_date": b.end_date.isoformat(),
                "duration_days": duration_days,
                "booked_date": b.created_at.date().isoformat(),
                "status": b.status,
                "quoted_price": b.quoted_price,
                "billing_period": b.billing_period,
                "guests_count": b.guests_count,
                "created_at": b.created_at.isoformat(),
            }
        )
    return {"items": items}


@router.patch("/{booking_id}")
def update_booking(
    booking_id: int,
    payload: BookingUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    is_admin = current_user.role == UserRole.ADMIN.value
    if booking.user_id != current_user.id and not is_admin:
        raise HTTPException(status_code=403, detail="Only the booking owner or admin can edit this booking.")
    if booking.status in ("completed", "cancelled"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot modify a booking that is already {booking.status}.",
        )

    prop = db.get(Property, booking.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Associated property not found.")

    new_start = payload.start_date or booking.start_date
    new_end = payload.end_date or booking.end_date
    new_period = payload.billing_period or booking.billing_period
    new_guests = payload.guests_count if payload.guests_count is not None else booking.guests_count

    if new_end <= new_start:
        raise HTTPException(status_code=400, detail="Check-out date must be after Check-in date.")
    if new_guests > prop.capacity:
        raise HTTPException(status_code=400, detail=f"Capacity exceeded (max {prop.capacity} guests).")

    duration = (new_end - new_start).days
    avail_ok, reason = is_available_for_dates(prop, new_start, duration)
    if not avail_ok:
        raise HTTPException(status_code=409, detail=f"Property unavailable: {reason}")

    conflict = _find_conflicting_booking(
        db=db,
        property_id=prop.id,
        start_date=new_start,
        end_date=new_end,
        actor_user_id=booking.user_id,
        exclude_booking_id=booking.id,
    )
    if conflict:
        raise HTTPException(
            status_code=409,
            detail="This property is already booked during those dates.",
        )

    quote = _calculate_booking_quote(prop, new_period, duration, new_guests)
    if quote is None:
        raise HTTPException(status_code=400, detail="Property has no pricing configured for this period.")

    booking.start_date = new_start
    booking.end_date = new_end
    booking.billing_period = new_period
    booking.guests_count = new_guests
    booking.quoted_price = quote["quoted_price"]

    # If the booking was already accepted/active, return to pending so landlord can review changes
    if booking.status in ("confirmed", "active"):
        booking.status = "pending"
        db.query(AgreementRecord).filter(AgreementRecord.booking_id == booking.id).delete()
        db.query(PaymentSchedule).filter(PaymentSchedule.booking_id == booking.id).delete()

    create_notification_idempotent(
        db=db,
        user_id=prop.owner_id,
        event_type="booking_reminder",
        title=f"Booking #{booking.id} modified for {prop.title}",
        message=(
            f"{current_user.name} updated booking to {new_start} → {new_end} "
            f"({duration} days, {new_guests} guest(s)) — {quote['quoted_price']} {new_period}."
        ),
        idempotency_key=(
            f"booking_edit:{booking.id}:{new_start}:{new_end}:{new_guests}:{new_period}:{quote['quoted_price']}"
        ),
        payload={"booking_id": booking.id, "property_id": prop.id},
    )
    db.commit()
    db.refresh(booking)
    return {
        "id": booking.id,
        "status": booking.status,
        "start_date": booking.start_date.isoformat(),
        "end_date": booking.end_date.isoformat(),
        "duration_days": duration,
        "guests_count": booking.guests_count,
        "billing_period": booking.billing_period,
        "quoted_price": booking.quoted_price,
        "breakdown": quote,
    }


@router.delete("/{booking_id}")
def delete_booking(
    booking_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    prop = db.get(Property, booking.property_id)

    is_owner = prop and prop.owner_id == current_user.id
    is_tenant = booking.user_id == current_user.id
    is_admin = current_user.role == UserRole.ADMIN.value
    if not (is_tenant or is_owner or is_admin):
        raise HTTPException(status_code=403, detail="Not authorized to delete this booking.")

    prop_title = prop.title if prop else f"Property #{booking.property_id}"
    date_summary = f"{booking.start_date} to {booking.end_date}"

    if prop and is_tenant:
        create_notification_idempotent(
            db=db,
            user_id=prop.owner_id,
            event_type="booking_reminder",
            title=f"Booking deleted for {prop_title}",
            message=f"{current_user.name} cancelled and removed booking #{booking.id} ({date_summary}).",
            idempotency_key=f"booking_deleted:{booking.id}:tenant:{current_user.id}",
            payload={"booking_id": booking.id, "property_id": prop.id},
        )
    elif is_owner and booking.user_id != current_user.id:
        create_notification_idempotent(
            db=db,
            user_id=booking.user_id,
            event_type="booking_reminder",
            title=f"Booking removed for {prop_title}",
            message=f"Landlord {current_user.name} removed booking #{booking.id} ({date_summary}).",
            idempotency_key=f"booking_deleted:{booking.id}:owner:{current_user.id}",
            payload={"booking_id": booking.id, "property_id": booking.property_id},
        )

    db.query(AgreementRecord).filter(AgreementRecord.booking_id == booking.id).delete()
    db.query(PaymentSchedule).filter(PaymentSchedule.booking_id == booking.id).delete()
    db.delete(booking)
    db.commit()
    return {"deleted": True, "id": booking_id}


@router.patch("/{booking_id}/status")
def update_booking_status(
    booking_id: int,
    payload: BookingStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    prop = db.get(Property, booking.property_id)

    is_owner = prop and prop.owner_id == current_user.id
    is_tenant = booking.user_id == current_user.id
    is_admin = current_user.role == UserRole.ADMIN.value

    if payload.status == "cancelled":
        if not (is_tenant or is_owner or is_admin):
            raise HTTPException(status_code=403, detail="Not authorized.")
    elif not (is_owner or is_admin):
        raise HTTPException(status_code=403, detail="Only owner or admin can confirm/complete bookings.")

    booking.status = payload.status

    # Create agreement and recurring payment schedules when accepted/confirmed or active
    if payload.status in ("confirmed", "active"):
        existing_agr = db.query(AgreementRecord).filter(AgreementRecord.booking_id == booking.id).first()
        if not existing_agr and prop:
            deposit = prop.prices[0].deposit_amount if prop.prices else 0.0
            db.add(
                AgreementRecord(
                    booking_id=booking.id,
                    user_id=booking.user_id,
                    property_id=prop.id,
                    start_date=booking.start_date,
                    expiry_date=booking.end_date,
                    monthly_rent=booking.quoted_price,
                    deposit_held=deposit,
                    status="active",
                )
            )
        ensure_recurring_bills_for_booking(db, booking, prop)

    prop_title = prop.title if prop else "property"
    if booking.status == "confirmed":
        notif_title = f"Booking Accepted for {prop_title}"
        notif_msg = (
            f"Landlord {current_user.name} accepted your booking for {prop_title} "
            f"({booking.start_date} to {booking.end_date}, {booking.quoted_price} {booking.billing_period}). "
            "You can now stay in this booked room!"
        )
    elif booking.status == "cancelled":
        notif_title = f"Booking Rejected for {prop_title}"
        notif_msg = (
            f"Landlord {current_user.name} rejected your booking request for {prop_title} "
            f"({booking.start_date} to {booking.end_date})."
        )
    elif booking.status == "active":
        notif_title = f"Tenant stay active at {prop_title}"
        notif_msg = (
            f"Your stay at {prop_title} ({booking.start_date} to {booking.end_date}) is now active."
        )
    else:
        notif_title = f"Booking #{booking.id} updated to {booking.status}"
        notif_msg = f"Your booking for {prop_title} is now {booking.status}."

    create_notification_idempotent(
        db=db,
        user_id=booking.user_id,
        event_type="booking_reminder",
        title=notif_title,
        message=notif_msg,
        idempotency_key=f"booking_status:{booking.id}:{booking.status}",
        payload={"booking_id": booking.id, "status": booking.status},
    )
    db.commit()
    return {"id": booking.id, "status": booking.status}


@router.get("/payments")
def list_my_payments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PaymentSchedule)
        .filter(PaymentSchedule.user_id == current_user.id)
        .order_by(PaymentSchedule.due_date.asc())
        .all()
    )
    today = date.today()
    items = []
    for p in rows:
        prop = db.get(Property, p.property_id)
        days_until_due = (p.due_date - today).days
        items.append(
            {
                "id": p.id,
                "booking_id": p.booking_id,
                "property_id": p.property_id,
                "property_title": prop.title if prop else "Property",
                "charge_type": p.charge_type,
                "amount": p.amount,
                "currency": p.currency,
                "due_date": p.due_date.isoformat(),
                "days_until_due": days_until_due,
                "status": p.status,
            }
        )
    return {"items": items}


@router.post("/payments", status_code=status.HTTP_201_CREATED)
def create_recurring_payment_bill(
    payload: PaymentScheduleCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, payload.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")

    target_user_id = current_user.id
    if payload.booking_id is not None:
        linked_b = db.get(Booking, payload.booking_id)
        if linked_b and (
            linked_b.user_id == current_user.id
            or prop.owner_id == current_user.id
            or current_user.role == UserRole.ADMIN.value
        ):
            target_user_id = linked_b.user_id

    today = date.today()
    days_left = (payload.due_date - today).days
    bill_status = "overdue" if days_left < 0 else ("due" if days_left <= 2 else "upcoming")
    bill = PaymentSchedule(
        user_id=target_user_id,
        property_id=prop.id,
        booking_id=payload.booking_id,
        charge_type=payload.charge_type,
        amount=round(float(payload.amount), 2),
        currency=payload.currency,
        due_date=payload.due_date,
        status=bill_status,
    )
    db.add(bill)
    db.flush()

    if days_left <= 7:
        from app.agents.workflows import compose_personalized_payment_reminder

        target_user = db.get(User, target_user_id)
        title, msg = compose_personalized_payment_reminder(
            tenant_name=target_user.name if target_user else "Tenant",
            property_title=prop.title,
            charge_type=bill.charge_type,
            amount=bill.amount,
            currency=bill.currency,
            due_date_str=bill.due_date.isoformat(),
            days_left=days_left,
        )
        create_notification_idempotent(
            db=db,
            user_id=target_user_id,
            event_type="rent_bill_reminder",
            title=title,
            message=msg,
            idempotency_key=f"ai_pay_rem:{bill.id}:{bill.due_date.isoformat()}:{bill.status}",
            payload={"payment_id": bill.id, "charge_type": bill.charge_type, "amount": bill.amount},
        )

    db.commit()
    db.refresh(bill)
    return {
        "id": bill.id,
        "property_id": bill.property_id,
        "property_title": prop.title,
        "charge_type": bill.charge_type,
        "amount": bill.amount,
        "currency": bill.currency,
        "due_date": bill.due_date.isoformat(),
        "days_until_due": days_left,
        "status": bill.status,
    }


@router.patch("/payments/{payment_id}/pay")
def mark_payment_paid(
    payment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    bill = db.get(PaymentSchedule, payment_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Payment record not found.")
    prop = db.get(Property, bill.property_id)
    is_owner = prop and prop.owner_id == current_user.id
    if bill.user_id != current_user.id and not is_owner and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Not authorized to update this payment.")
    bill.status = "paid"
    db.commit()
    return {"id": bill.id, "status": "paid"}


@router.get("/agreements")
def list_my_agreements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AgreementRecord)
        .filter(AgreementRecord.user_id == current_user.id)
        .order_by(AgreementRecord.expiry_date.asc())
        .all()
    )
    items = []
    for a in rows:
        prop = db.get(Property, a.property_id)
        items.append(
            {
                "id": a.id,
                "property_id": a.property_id,
                "property_title": prop.title if prop else "Property",
                "start_date": a.start_date.isoformat(),
                "expiry_date": a.expiry_date.isoformat(),
                "monthly_rent": a.monthly_rent,
                "deposit_held": a.deposit_held,
                "status": a.status,
            }
        )
    return {"items": items}
