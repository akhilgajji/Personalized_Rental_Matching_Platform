from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import run_profile_assistant
from app.core.permissions import get_current_user
from app.database.models import (
    Property,
    PropertyAmenity,
    SavedPreference,
    SavedProperty,
    User,
    UserProfile,
)
from app.database.session import get_db
from app.schemas.dto import (
    PreferencesUpdateRequest,
    ProfileExtractRequest,
    ProfileUpdateRequest,
)
from app.services.helpers import save_validated_image, serialize_property

router = APIRouter(prefix="/users", tags=["Profiles & Preferences"])


@router.get("/me")
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    prefs = db.query(SavedPreference).filter(SavedPreference.user_id == current_user.id).first()
    return {
        "user": {
            "id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "phone": current_user.phone,
            "role": current_user.role,
            "status": current_user.status,
        },
        "profile": {
            "bio": profile.bio if profile else None,
            "occupation": profile.occupation if profile else None,
            "city": profile.city if profile else None,
            "address": profile.address if profile else None,
            "profile_photo": profile.profile_photo if profile else None,
            "emergency_contact": profile.emergency_contact if profile else None,
            "preferred_language": profile.preferred_language if profile else "en",
        },
        "preferences": {
            "preferred_location": prefs.preferred_location if prefs else None,
            "target_lat": prefs.target_lat if prefs else None,
            "target_lon": prefs.target_lon if prefs else None,
            "budget_min": prefs.budget_min if prefs else None,
            "budget_max": prefs.budget_max if prefs else None,
            "preferred_types": prefs.preferred_types if prefs else [],
            "preferred_amenities": prefs.preferred_amenities if prefs else [],
            "move_in_date": prefs.move_in_date.isoformat() if prefs and prefs.move_in_date else None,
            "duration_days": prefs.duration_days if prefs else None,
            "lifestyle_preferences": prefs.lifestyle_preferences if prefs else {},
        },
    }


@router.patch("/me")
def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.name:
        current_user.name = payload.name.strip()
    if payload.email is not None:
        normalized_email = str(payload.email).strip().lower()
        if normalized_email != current_user.email.lower():
            existing_user = (
                db.query(User)
                .filter(User.email == normalized_email, User.id != current_user.id)
                .first()
            )
            if existing_user:
                raise HTTPException(
                    status_code=409,
                    detail="An account with this email already exists.",
                )
            current_user.email = normalized_email
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None

    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not profile:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)

    for field in ("bio", "occupation", "city", "address", "profile_photo", "emergency_contact", "preferred_language"):
        val = getattr(payload, field)
        if val is not None:
            cleaned = val.strip() if isinstance(val, str) else val
            setattr(profile, field, cleaned or None if field in ("address", "profile_photo", "city", "occupation", "bio") else cleaned)

    db.commit()
    db.refresh(current_user)
    db.refresh(profile)
    return {
        "message": "Profile updated successfully.",
        "user": {
            "id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "phone": current_user.phone,
            "role": current_user.role,
        },
        "profile": {
            "address": profile.address,
            "profile_photo": profile.profile_photo,
        },
    }


@router.post("/me/photo")
async def upload_profile_photo(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    saved_key = await save_validated_image(file, prefix=f"avatar_{current_user.id}")
    photo_url = f"/uploads/{saved_key}"

    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not profile:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)
    profile.profile_photo = photo_url
    db.commit()
    return {"profile_photo": photo_url}


@router.put("/me/preferences")
def update_my_preferences(
    payload: PreferencesUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = db.query(SavedPreference).filter(SavedPreference.user_id == current_user.id).first()
    if not prefs:
        prefs = SavedPreference(user_id=current_user.id)
        db.add(prefs)

    prefs.preferred_location = payload.preferred_location
    prefs.target_lat = payload.target_lat
    prefs.target_lon = payload.target_lon
    prefs.budget_min = payload.budget_min
    prefs.budget_max = payload.budget_max
    prefs.preferred_types = payload.preferred_types
    prefs.preferred_amenities = payload.preferred_amenities
    prefs.move_in_date = payload.move_in_date
    prefs.duration_days = payload.duration_days
    prefs.lifestyle_preferences = payload.lifestyle_preferences
    db.commit()
    return {"message": "Preferences saved successfully."}


@router.post("/me/preferences/extract")
def extract_preferences_from_text(
    payload: ProfileExtractRequest,
    current_user: User = Depends(get_current_user),
):
    """Profile Assistant: converts natural-language lifestyle text into structured fields."""
    return run_profile_assistant(payload.description).model_dump()


@router.get("/me/saved-properties")
def list_saved_properties(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    saved_rows = (
        db.query(SavedProperty)
        .options(
            joinedload(SavedProperty.property).joinedload(Property.prices),
            joinedload(SavedProperty.property).joinedload(Property.images),
            joinedload(SavedProperty.property)
            .joinedload(Property.property_amenities)
            .joinedload(PropertyAmenity.amenity),
            joinedload(SavedProperty.property).joinedload(Property.availability_periods),
            joinedload(SavedProperty.property).joinedload(Property.owner),
        )
        .filter(SavedProperty.user_id == current_user.id)
        .order_by(SavedProperty.created_at.desc())
        .all()
    )
    items = [
        serialize_property(row.property, viewer_user_id=current_user.id)
        for row in saved_rows
        if row.property and row.property.status == "published"
    ]
    return {"items": items, "saved_ids": [item["id"] for item in items]}


@router.post("/me/saved-properties/{property_id}", status_code=201)
def save_property_for_user(
    property_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, property_id)
    if not prop or prop.status != "published":
        raise HTTPException(status_code=404, detail="Published property not found.")
    existing = (
        db.query(SavedProperty)
        .filter(
            SavedProperty.user_id == current_user.id,
            SavedProperty.property_id == property_id,
        )
        .first()
    )
    if not existing:
        db.add(SavedProperty(user_id=current_user.id, property_id=property_id))
        db.commit()
    return {"property_id": property_id, "saved": True}


@router.delete("/me/saved-properties/{property_id}")
def unsave_property_for_user(
    property_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(SavedProperty)
        .filter(
            SavedProperty.user_id == current_user.id,
            SavedProperty.property_id == property_id,
        )
        .first()
    )
    if row:
        db.delete(row)
        db.commit()
    return {"property_id": property_id, "saved": False}
