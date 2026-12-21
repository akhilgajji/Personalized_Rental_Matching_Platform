# Test Plan & Quality Gates

Automated tests live in `backend/app/tests/` and run with `pytest -v`.

## Coverage Areas
1. **Authentication & RBAC (`test_auth_rbac.py`):** Password hashing, JWT expiry, refresh token rotation, duplicate email rejection, cross-role permission enforcement (tenant cannot moderate or edit another landlord's property).
2. **Listings & Moderation (`test_listings.py`):** All 5 accommodation types, separate deposit/tax/utility breakdown, owner-only editing, admin moderation audit trail.
3. **Matching & Genetic Algorithm (`test_matching_ga.py`):** Hard-filter guarantees (unavailable or over-budget properties never rank), GA vs weighted-sort baseline comparison across random seeds, deterministic weight normalization.
4. **AI Guardrails (`test_agents_guardrails.py`):** Prompt injection resilience in listing descriptions, grounded fee breakdowns, emergency keyword preservation in Maintenance Triage, one-review-per-stay enforcement.
5. **Notifications (`test_notifications.py`):** Idempotency key deduplication, quiet-hours respect, opt-out channel filtering.
