# Database Design

The schema is managed via SQLAlchemy 2.0 (`backend/app/database/models.py`) and Alembic migrations (`backend/alembic/`).

## Core Tables (20+ Normalized Entities)
1. **Identity & Preferences:** `users`, `roles`, `user_profiles`, `saved_preferences`, `refresh_tokens`
2. **Listings & Pricing:** `properties`, `property_prices`, `amenities`, `property_amenities`, `property_images`, `availability_periods`
3. **Search & Optimization:** `saved_searches`, `match_runs`, `match_results`
4. **Enquiries & Bookings:** `enquiries`, `bookings`, `agreement_records`, `payment_schedules`
5. **Feedback & Reviews:** `reviews`, `review_dimensions`, `review_responses`, `review_reports`, `review_summary_versions`
6. **Maintenance:** `maintenance_tickets`, `ticket_attachments`, `ticket_comments`, `ticket_assignments`, `ticket_history`
7. **Notifications & Audit:** `notification_preferences`, `notification_events`, `notification_deliveries`, `notifications`, `audit_logs`

## Key Integrity Constraints
- Unique email and phone (when provided) on `users`.
- `property_prices` explicitly separates `base_amount`, `billing_period` (`nightly | weekly | monthly`), `deposit_amount`, `tax_percent`, `utility_charges`, and `mandatory_charges`.
- `reviews` enforces one-review-per-booking (`UNIQUE (booking_id)`) and requires `booking.status == 'completed'`.
- `notification_deliveries` enforces `UNIQUE (idempotency_key)` to prevent duplicate alerts on worker retries.
