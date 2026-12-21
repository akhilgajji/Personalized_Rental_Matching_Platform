from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import run_listing_quality_assistant
from app.core.permissions import (
    UserRole,
    get_current_user,
    get_optional_user,
    require_roles,
)
from app.database.models import (
    Amenity,
    AvailabilityPeriod,
    Property,
    PropertyAmenity,
    PropertyImage,
    PropertyPrice,
    User,
)
from app.database.session import get_db
from app.schemas.dto import PropertyCreateRequest, PropertyUpdateRequest
from app.services.alert_monitor import notify_price_and_availability_changes
from app.services.helpers import (
    record_audit_log,
    save_validated_image,
    serialize_property,
)

router = APIRouter(prefix="/properties", tags=["Properties & Listings"])


def _sync_amenities(db: Session, prop: Property, amenity_names: List[str]) -> None:
    db.query(PropertyAmenity).filter(PropertyAmenity.property_id == prop.id).delete()
    seen = set()
    for raw_name in amenity_names:
        clean = raw_name.strip()
        if not clean or clean.lower() in seen:
            continue
        seen.add(clean.lower())
        am = db.query(Amenity).filter(Amenity.name.ilike(clean)).first()
        if not am:
            am = Amenity(name=clean, category="general")
            db.add(am)
            db.flush()
        db.add(PropertyAmenity(property_id=prop.id, amenity_id=am.id))


@router.get("")
def list_properties(
    property_type: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    max_price: Optional[float] = Query(default=None, gt=0),
    billing_period: str = Query(default="monthly"),
    min_capacity: int = Query(default=1, ge=1),
    amenity: Optional[str] = Query(default=None),
    mine: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    query = (
        db.query(Property)
        .options(
            joinedload(Property.prices),
            joinedload(Property.images),
            joinedload(Property.property_amenities).joinedload(PropertyAmenity.amenity),
            joinedload(Property.availability_periods),
            joinedload(Property.owner),
        )
    )

    if mine:
        if not current_user:
            raise HTTPException(status_code=401, detail="Login required to view your listings.")
        query = query.filter(Property.owner_id == current_user.id)
    elif current_user and current_user.role == UserRole.ADMIN.value:
        pass
    else:
        query = query.filter(Property.status == "published")

    if property_type:
        query = query.filter(Property.property_type == property_type)
    if city:
        query = query.filter(Property.city.ilike(f"%{city.strip()}%"))
    if min_capacity > 1:
        query = query.filter(Property.capacity >= min_capacity)
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            (Property.title.ilike(term))
            | (Property.locality.ilike(term))
            | (Property.city.ilike(term))
            | (Property.description.ilike(term))
        )

    props = query.order_by(Property.avg_rating.desc(), Property.id.desc()).all()

    filtered = []
    for prop in props:
        if max_price is not None:
            matching_price = next(
                (p.amount for p in prop.prices if p.billing_period == billing_period),
                prop.prices[0].amount if prop.prices else None,
            )
            if matching_price is None or matching_price > max_price:
                continue
        if amenity:
            prop_am = {pa.amenity.name.lower() for pa in prop.property_amenities if pa.amenity}
            if amenity.lower().strip() not in prop_am:
                continue
        filtered.append(serialize_property(prop, viewer_user_id=current_user.id if current_user else None))

    return {"items": filtered, "total": len(filtered)}


@router.get("/{property_id}")
def get_property(
    property_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    prop = (
        db.query(Property)
        .options(
            joinedload(Property.prices),
            joinedload(Property.images),
            joinedload(Property.property_amenities).joinedload(PropertyAmenity.amenity),
            joinedload(Property.availability_periods),
            joinedload(Property.owner),
        )
        .filter(Property.id == property_id)
        .first()
    )
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.status != "published":
        is_owner = current_user and current_user.id == prop.owner_id
        is_admin = current_user and current_user.role == UserRole.ADMIN.value
        if not (is_owner or is_admin):
            raise HTTPException(status_code=404, detail="Property not published.")
    return serialize_property(prop, viewer_user_id=current_user.id if current_user else None)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_property(
    payload: PropertyCreateRequest,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = Property(
        owner_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        property_type=payload.property_type,
        address=payload.address.strip(),
        city=payload.city.strip(),
        locality=payload.locality.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        capacity=payload.capacity,
        bedrooms=payload.bedrooms,
        bathrooms=payload.bathrooms,
        house_rules=payload.house_rules,
        lifestyle_tags=payload.lifestyle_tags,
        status="draft",
    )
    db.add(prop)
    db.flush()

    for price in payload.prices:
        db.add(PropertyPrice(property_id=prop.id, **price.model_dump()))
    for avail in payload.availability_periods:
        db.add(AvailabilityPeriod(property_id=prop.id, **avail.model_dump()))
    for raw_url in payload.image_urls[:12]:
        clean_url = raw_url.strip()
        if clean_url.startswith(("http://", "https://", "/uploads/")):
            db.add(PropertyImage(property_id=prop.id, storage_key=clean_url, image_type="gallery"))
    _sync_amenities(db, prop, payload.amenities)

    record_audit_log(db, current_user.id, "property_created", "property", prop.id)
    db.commit()
    db.refresh(prop)
    return serialize_property(prop, viewer_user_id=current_user.id if current_user else None)


@router.patch("/{property_id}")
def update_property(
    property_id: int,
    payload: PropertyUpdateRequest,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only the property owner or admin can edit this listing.")

    old_primary_amount = prop.prices[0].amount if prop.prices else None
    old_status = prop.status
    scalar_fields = (
        "title", "description", "property_type", "address", "city", "locality",
        "latitude", "longitude", "capacity", "bedrooms", "bathrooms",
        "house_rules", "lifestyle_tags", "status",
    )
    for field in scalar_fields:
        val = getattr(payload, field)
        if val is not None:
            setattr(prop, field, val)

    new_primary_amount = old_primary_amount
    if payload.prices is not None:
        db.query(PropertyPrice).filter(PropertyPrice.property_id == prop.id).delete()
        for price in payload.prices:
            db.add(PropertyPrice(property_id=prop.id, **price.model_dump()))
        if payload.prices:
            new_primary_amount = payload.prices[0].amount

    availability_changed = payload.availability_periods is not None or (
        payload.status is not None and payload.status != old_status
    )
    if payload.availability_periods is not None:
        db.query(AvailabilityPeriod).filter(AvailabilityPeriod.property_id == prop.id).delete()
        for avail in payload.availability_periods:
            db.add(AvailabilityPeriod(property_id=prop.id, **avail.model_dump()))

    if payload.amenities is not None:
        _sync_amenities(db, prop, payload.amenities)

    notify_price_and_availability_changes(
        db=db,
        prop=prop,
        old_amount=old_primary_amount,
        new_amount=new_primary_amount,
        availability_changed=availability_changed,
    )
    record_audit_log(db, current_user.id, "property_updated", "property", prop.id)
    db.commit()
    db.refresh(prop)
    return serialize_property(prop, viewer_user_id=current_user.id if current_user else None)


@router.delete("/{property_id}")
def delete_property(
    property_id: int,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    from app.database.models import (
        AgreementRecord,
        Booking,
        Enquiry,
        MaintenanceTicket,
        MatchResult,
        PaymentSchedule,
        SavedProperty,
    )

    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only the owner or admin can delete this listing.")

    db.query(SavedProperty).filter(SavedProperty.property_id == property_id).delete()
    db.query(MatchResult).filter(MatchResult.property_id == property_id).delete()
    db.query(Enquiry).filter(Enquiry.property_id == property_id).delete()
    db.query(PaymentSchedule).filter(PaymentSchedule.property_id == property_id).delete()
    db.query(AgreementRecord).filter(AgreementRecord.property_id == property_id).delete()
    db.query(Booking).filter(Booking.property_id == property_id).delete()
    db.query(MaintenanceTicket).filter(MaintenanceTicket.property_id == property_id).delete()

    db.delete(prop)
    record_audit_log(db, current_user.id, "property_deleted", "property", property_id)
    db.commit()
    return {"message": "Listing deleted."}


@router.post("/{property_id}/submit")
def submit_for_review(
    property_id: int,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Ownership required.")

    quality = run_listing_quality_assistant(db, prop)
    prop.status = "pending_review"
    record_audit_log(
        db,
        current_user.id,
        "property_submitted_for_review",
        "property",
        prop.id,
        {"quality_score": quality.quality_score},
    )
    db.commit()
    return {
        "status": prop.status,
        "quality_report": quality.model_dump(),
    }


@router.post("/{property_id}/quality-check")
def check_listing_quality(
    property_id: int,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Ownership required.")
    return run_listing_quality_assistant(db, prop).model_dump()


@router.post("/{property_id}/images")
async def upload_property_image(
    property_id: int,
    file: UploadFile = File(...),
    image_type: str = Query(default="gallery"),
    caption: Optional[str] = Query(default=None),
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Ownership required.")
    if len(prop.images) >= 12:
        raise HTTPException(status_code=400, detail="Maximum 12 images allowed per property.")

    saved_key = await save_validated_image(file, prefix=f"prop_{property_id}")
    img = PropertyImage(
        property_id=property_id,
        storage_key=saved_key,
        image_type=image_type,
        caption=caption,
    )
    db.add(img)
    db.commit()
    db.refresh(img)
    return {
        "id": img.id,
        "url": f"/uploads/{saved_key}",
        "image_type": img.image_type,
        "caption": img.caption,
    }


@router.delete("/{property_id}/images/{image_id}")
def delete_property_image(
    property_id: int,
    image_id: int,
    current_user: User = Depends(
        require_roles(UserRole.LANDLORD, UserRole.PROPERTY_MANAGER, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")
    if prop.owner_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Ownership required.")
    img = (
        db.query(PropertyImage)
        .filter(PropertyImage.id == image_id, PropertyImage.property_id == property_id)
        .first()
    )
    if not img:
        raise HTTPException(status_code=404, detail="Image not found.")
    db.delete(img)
    db.commit()
    return {"message": "Image removed."}
