from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class ExtractedProfilePreferences(BaseModel):
    preferred_location: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    preferred_types: List[str] = Field(default_factory=list)
    preferred_amenities: List[str] = Field(default_factory=list)
    lifestyle_preferences: Dict[str, str] = Field(default_factory=dict)
    confidence_note: str = ""


class ListingQualityReport(BaseModel):
    property_id: int
    quality_score: int
    ready_for_review: bool
    warnings: List[str] = Field(default_factory=list)
    missing_fields: List[str] = Field(default_factory=list)
    possible_duplicates: List[int] = Field(default_factory=list)


class ExtractedSearchCriteria(BaseModel):
    location_query: Optional[str] = None
    budget_max: Optional[float] = None
    budget_min: Optional[float] = None
    billing_period: str = "monthly"
    property_types: List[str] = Field(default_factory=list)
    guests_count: int = 1
    duration_days: Optional[int] = None
    required_amenities: List[str] = Field(default_factory=list)
    preferred_amenities: List[str] = Field(default_factory=list)
    lifestyle_tags: List[str] = Field(default_factory=list)
    needs_confirmation: bool = False
    clarification_questions: List[str] = Field(default_factory=list)


class GroundedRecommendation(BaseModel):
    property_id: int
    title: str
    why_it_fits: List[str]
    compromises: List[str]
    extra_charges_notice: str
    questions_for_owner: List[str]
    availability_timestamp: str
    validated_facts_only: bool = True


class ComparisonReport(BaseModel):
    recommendations: List[GroundedRecommendation]
    comparison_summary: str
    prompt_injection_sanitized: bool = True


class NegotiationDraft(BaseModel):
    property_id: int
    recipient_name: str
    subject: str
    draft_message: str
    facts_used: List[str]
    requires_user_approval: bool = True


class ReviewSummaryOutput(BaseModel):
    property_id: int
    eligible_for_summary: bool
    review_count: int
    period_label: str
    summary_text: str
    positive_themes: List[str]
    negative_themes: List[str]
    model_version: str


class MaintenanceTriageOutput(BaseModel):
    suggested_category: str
    suggested_priority: str
    emergency_flag: bool
    emergency_guidance: Optional[str] = None
    suggested_assignee_role: str
    triage_rationale: str
