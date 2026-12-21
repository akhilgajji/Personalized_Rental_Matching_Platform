from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, EmailStr, Field


# --- Auth & Users ---
class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=30)
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(default="tenant", pattern="^(guest|tenant|landlord|property_manager)$")


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: "UserOut"


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    phone: Optional[str] = None
    role: str
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    bio: Optional[str] = None
    occupation: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = Field(default=None, max_length=255)
    profile_photo: Optional[str] = Field(default=None, max_length=500)
    emergency_contact: Optional[str] = None
    preferred_language: Optional[str] = None


class PreferencesUpdateRequest(BaseModel):
    preferred_location: Optional[str] = None
    target_lat: Optional[float] = None
    target_lon: Optional[float] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    preferred_types: List[str] = Field(default_factory=list)
    preferred_amenities: List[str] = Field(default_factory=list)
    move_in_date: Optional[date] = None
    duration_days: Optional[int] = None
    lifestyle_preferences: Dict[str, Any] = Field(default_factory=dict)


class ProfileExtractRequest(BaseModel):
    description: str = Field(min_length=5, max_length=1000)


class AdminUserCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=30)
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(
        default="tenant",
        pattern="^(guest|tenant|landlord|property_manager|admin)$",
    )
    city: Optional[str] = Field(default=None, max_length=120)
    occupation: Optional[str] = Field(default=None, max_length=120)


# --- Listings ---
class PriceInput(BaseModel):
    amount: float = Field(gt=0)
    currency: str = "INR"
    billing_period: str = Field(pattern="^(nightly|weekly|monthly)$")
    deposit_amount: float = Field(default=0.0, ge=0)
    tax_percent: float = Field(default=0.0, ge=0, le=50)
    utility_charges: float = Field(default=0.0, ge=0)
    mandatory_charges: float = Field(default=0.0, ge=0)
    charge_notes: Optional[str] = None


class AvailabilityInput(BaseModel):
    start_date: date
    end_date: date
    availability_status: str = Field(default="available", pattern="^(available|booked|maintenance_hold)$")


class PropertyCreateRequest(BaseModel):
    title: str = Field(min_length=5, max_length=200)
    description: str = Field(min_length=15, max_length=4000)
    property_type: str = Field(pattern="^(house|hotel|resort|pg|hostel)$")
    address: str = Field(min_length=5, max_length=255)
    city: str = Field(min_length=2, max_length=120)
    locality: str = Field(min_length=2, max_length=120)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    capacity: int = Field(default=1, ge=1, le=50)
    bedrooms: int = Field(default=1, ge=0, le=30)
    bathrooms: int = Field(default=1, ge=1, le=30)
    house_rules: List[str] = Field(default_factory=list)
    lifestyle_tags: List[str] = Field(default_factory=list)
    amenities: List[str] = Field(default_factory=list)
    prices: List[PriceInput] = Field(min_length=1)
    availability_periods: List[AvailabilityInput] = Field(default_factory=list)
    image_urls: List[str] = Field(default_factory=list)


class PropertyUpdateRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    property_type: Optional[str] = Field(default=None, pattern="^(house|hotel|resort|pg|hostel)$")
    address: Optional[str] = None
    city: Optional[str] = None
    locality: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    capacity: Optional[int] = None
    bedrooms: Optional[int] = None
    bathrooms: Optional[int] = None
    house_rules: Optional[List[str]] = None
    lifestyle_tags: Optional[List[str]] = None
    amenities: Optional[List[str]] = None
    prices: Optional[List[PriceInput]] = None
    availability_periods: Optional[List[AvailabilityInput]] = None
    status: Optional[str] = Field(default=None, pattern="^(draft|unavailable|archived)$")


class ModerationActionRequest(BaseModel):
    decision: str = Field(pattern="^(published|draft|archived)$")
    note: str = Field(default="", max_length=500)


# --- Matching ---
class MatchRequest(BaseModel):
    natural_query: Optional[str] = None
    location_query: Optional[str] = None
    target_lat: Optional[float] = None
    target_lon: Optional[float] = None
    radius_km: float = Field(default=15.0, ge=1.0, le=100.0)
    budget_min: Optional[float] = Field(default=None, ge=0)
    budget_max: Optional[float] = Field(default=None, gt=0)
    billing_period: str = Field(default="monthly", pattern="^(nightly|weekly|monthly)$")
    property_types: List[str] = Field(default_factory=list)
    move_in_date: Optional[date] = None
    duration_days: Optional[int] = Field(default=None, ge=1)
    guests_count: int = Field(default=1, ge=1)
    required_amenities: List[str] = Field(default_factory=list)
    preferred_amenities: List[str] = Field(default_factory=list)
    lifestyle_tags: List[str] = Field(default_factory=list)
    weights: Optional[Dict[str, float]] = None
    top_k: int = Field(default=5, ge=1, le=20)
    use_ga: bool = True


class SavedSearchCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    search_json: Dict[str, Any]
    alert_enabled: bool = True


# --- Recommendations & Negotiation ---
class RecommendationRequest(BaseModel):
    property_ids: List[int] = Field(min_length=1, max_length=5)
    billing_period: str = Field(default="monthly", pattern="^(nightly|weekly|monthly)$")
    budget_max: Optional[float] = None
    preferred_amenities: List[str] = Field(default_factory=list)


class NegotiationDraftRequest(BaseModel):
    property_id: int
    move_in_date: Optional[date] = None
    duration_days: int = Field(default=180, ge=1)
    proposed_price: Optional[float] = Field(default=None, gt=0)
    billing_period: str = Field(default="monthly", pattern="^(nightly|weekly|monthly)$")
    custom_notes: str = Field(default="", max_length=500)


class NegotiationSendRequest(BaseModel):
    property_id: int
    message: str = Field(min_length=10, max_length=3000)
    proposed_move_in: Optional[date] = None
    proposed_duration_days: Optional[int] = None
    proposed_price: Optional[float] = None


# --- Bookings & Enquiries ---
class BookingCreateRequest(BaseModel):
    property_id: int
    start_date: date
    end_date: date
    billing_period: str = Field(default="monthly", pattern="^(nightly|weekly|monthly)$")
    guests_count: int = Field(default=1, ge=1)


class BookingUpdateRequest(BaseModel):
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    billing_period: Optional[str] = Field(default=None, pattern="^(nightly|weekly|monthly)$")
    guests_count: Optional[int] = Field(default=None, ge=1)


class BookingStatusUpdate(BaseModel):
    status: str = Field(pattern="^(confirmed|active|completed|cancelled)$")


class TenantAlertRequest(BaseModel):
    property_id: int
    tenant_id: Optional[int] = None
    booking_id: Optional[int] = None
    title: Optional[str] = Field(default=None, max_length=180)
    message: str = Field(min_length=5, max_length=1500)


class PaymentScheduleCreateRequest(BaseModel):
    property_id: int
    booking_id: Optional[int] = None
    charge_type: str = Field(pattern="^(rent|electricity|water|maintenance|other)$")
    amount: float = Field(gt=0)
    due_date: date
    currency: str = Field(default="INR", max_length=10)


class EnquiryReplyRequest(BaseModel):
    reply_text: str = Field(min_length=3, max_length=2000)
    status: str = Field(default="replied", pattern="^(replied|accepted|declined)$")


# --- Reviews ---
class ReviewCreateRequest(BaseModel):
    booking_id: Optional[int] = None
    cleanliness: float = Field(ge=1, le=5)
    maintenance: float = Field(ge=1, le=5)
    amenities: float = Field(ge=1, le=5)
    communication: float = Field(ge=1, le=5)
    location: float = Field(ge=1, le=5)
    overall_rating: float = Field(ge=1, le=5)
    manager_rating: Optional[float] = Field(default=None, ge=1, le=5)
    manager_feedback: Optional[str] = Field(default=None, max_length=1500)
    preference_fit: Optional[float] = Field(default=None, ge=1, le=5)
    preference_tags: List[str] = Field(default_factory=list)
    review_text: str = Field(min_length=10, max_length=2500)


class ReviewResponseRequest(BaseModel):
    response_text: str = Field(min_length=5, max_length=1500)


class ReviewReportRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=255)


# --- Maintenance ---
class TicketCreateRequest(BaseModel):
    property_id: int
    room_unit: Optional[str] = Field(default=None, max_length=60)
    category: str = Field(
        default="other",
        pattern="^(plumbing|electrical|appliance|cleanliness|internet|security|other)$",
    )
    title: str = Field(min_length=4, max_length=180)
    description: str = Field(min_length=10, max_length=2500)
    contact_preference: str = Field(default="in_app", pattern="^(in_app|email|phone)$")


class TicketUpdateRequest(BaseModel):
    status: Optional[str] = Field(
        default=None,
        pattern="^(acknowledged|assigned|in_progress|resolved|closed|submitted)$",
    )
    priority: Optional[str] = Field(default=None, pattern="^(low|medium|high|critical)$")
    assignee_name: Optional[str] = None
    resolution_notes: Optional[str] = None
    note: Optional[str] = None


class TicketCommentRequest(BaseModel):
    comment_text: str = Field(min_length=2, max_length=1500)


# --- Notifications ---
class NotificationPreferencesUpdate(BaseModel):
    in_app_enabled: Optional[bool] = None
    email_enabled: Optional[bool] = None
    sms_enabled: Optional[bool] = None
    quiet_hours_start: Optional[str] = None
    quiet_hours_end: Optional[str] = None
    timezone: Optional[str] = None
    unsubscribed_types: Optional[List[str]] = None
