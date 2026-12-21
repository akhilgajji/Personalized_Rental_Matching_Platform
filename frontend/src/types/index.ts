export type UserRole = 'guest' | 'tenant' | 'landlord' | 'property_manager' | 'admin';

export type PropertyType = 'house' | 'hotel' | 'resort' | 'pg' | 'hostel';

export interface User {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  profile_photo?: string | null;
  role: UserRole;
  status: string;
  created_at?: string;
}

export interface PropertyPrice {
  id?: number;
  amount: number;
  currency: string;
  billing_period: 'nightly' | 'weekly' | 'monthly';
  deposit_amount: number;
  tax_percent: number;
  utility_charges: number;
  mandatory_charges: number;
  charge_notes?: string | null;
}

export interface PropertyImage {
  id: number;
  url: string;
  image_type: string;
  caption?: string | null;
}

export interface AvailabilityPeriod {
  id?: number;
  start_date: string;
  end_date: string;
  availability_status: 'available' | 'booked' | 'maintenance_hold';
}

export interface Property {
  id: number;
  owner_id: number;
  owner_name?: string | null;
  is_booked?: boolean;
  booking_status?: string | null;
  booked_until?: string | null;
  booked_by_me?: boolean;
  booked_by_other?: boolean;
  title: string;
  description: string;
  property_type: PropertyType;
  address: string;
  city: string;
  locality: string;
  latitude: number;
  longitude: number;
  capacity: number;
  bedrooms: number;
  bathrooms: number;
  house_rules: string[];
  lifestyle_tags: string[];
  status: 'draft' | 'pending_review' | 'published' | 'unavailable' | 'archived';
  moderation_note?: string | null;
  avg_rating: number;
  review_count: number;
  amenities: string[];
  prices: PropertyPrice[];
  images: PropertyImage[];
  availability_periods: AvailabilityPeriod[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface MatchItem {
  rank: number;
  total_score: number;
  score_breakdown: Record<string, number>;
  effective_price: number;
  distance_km?: number | null;
  explanation: string;
  property: Property;
}

export interface MatchRunResponse {
  run_id: number;
  algorithm_version: string;
  selected_strategy: string;
  generations_run: number;
  execution_ms: number;
  baseline_top_score: number;
  ga_top_score: number;
  weights: Record<string, number>;
  extracted_criteria?: {
    location_query?: string | null;
    budget_max?: number | null;
    billing_period: string;
    property_types: string[];
    guests_count: number;
    preferred_amenities: string[];
    lifestyle_tags: string[];
    needs_confirmation: boolean;
    clarification_questions: string[];
  } | null;
  matches: MatchItem[];
  excluded_count: number;
  excluded_samples: { property_id: number; title: string; failed_constraints: string[] }[];
}

export interface GroundedRecommendation {
  property_id: number;
  title: string;
  why_it_fits: string[];
  compromises: string[];
  extra_charges_notice: string;
  questions_for_owner: string[];
  availability_timestamp: string;
  validated_facts_only: boolean;
}

export interface NearbyPlace {
  name: string;
  category: 'college' | 'hospital' | 'transit' | 'restaurant' | 'workplace';
  latitude: number;
  longitude: number;
  distance_km: number;
  estimated_walk_min: number;
  estimated_drive_min: number;
  source: string;
}

export interface ReviewItem {
  id: number;
  property_id: number;
  booking_id: number | null;
  author_name: string;
  owner_id?: number | null;
  owner_name?: string | null;
  overall_rating: number;
  manager_rating?: number | null;
  manager_feedback?: string | null;
  preference_fit?: number | null;
  preference_tags?: string[];
  preference_snapshot?: {
    preferred_location?: string | null;
    budget_max?: number | null;
    preferred_types?: string[];
    preferred_amenities?: string[];
  };
  property_title?: string;
  property_city?: string;
  property_locality?: string;
  property_type?: string;
  review_text: string;
  dimensions?: {
    cleanliness: number;
    maintenance: number;
    amenities: number;
    communication: number;
    location: number;
  } | null;
  responses: { id: number; response_text: string; created_at: string }[];
  created_at: string;
}

export interface MaintenanceTicket {
  id: number;
  property_id: number;
  property_title: string;
  reporter_id: number;
  reporter_name: string;
  room_unit?: string | null;
  category: string;
  priority: string;
  ai_suggested_category?: string | null;
  ai_suggested_priority?: string | null;
  emergency_flag: boolean;
  title: string;
  description: string;
  contact_preference: string;
  status: string;
  resolution_notes?: string | null;
  attachments: { id: number; url: string }[];
  assignments: { id: number; assignee_name: string; assignee_role: string; assigned_at: string }[];
  comments: { id: number; author_id: number; comment_text: string; created_at: string }[];
  history: { id: number; old_status?: string | null; new_status: string; note?: string | null; created_at: string }[];
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: number;
  event_type: string;
  channel: string;
  title: string;
  message: string;
  payload: Record<string, unknown>;
  is_read: boolean;
  delivery_status: string;
  sent_at: string;
}
