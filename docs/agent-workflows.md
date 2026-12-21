# AI Agent Architecture & LangGraph Workflows

All 8 agents are implemented under `backend/app/agents/` with strict typed schemas, tool allowlists, and deterministic fallbacks:

1. **Profile Assistant:** Converts natural-language lifestyle text into structured `preferred_types`, `budget_min/max`, `preferred_location`, and lifestyle tags. Never touches roles or security settings.
2. **Listing Quality Assistant:** Inspects draft/pending properties for missing pricing breakdowns, low photo count, vague descriptions, or potential duplicate coordinates/titles. Flags issues for human review.
3. **Property Matching Agent:** Extracts a structured `SearchRequest` from natural language, flags ambiguous/missing essential constraints for confirmation, invokes hard filters + Genetic Algorithm (`app/optimization/`), and returns ranked IDs with feature score breakdowns.
4. **Recommendation & Negotiation Agent:** LangGraph pipeline (`retrieve_shortlist -> gather_evidence -> generate_comparison -> validate_claims -> draft_message`). Every numeric claim is validated against DB records. Negotiation drafts require explicit user edit/send confirmation.
5. **Location Intelligence Agent:** Combines PostGIS/Haversine distance calculations with nearby facility retrieval (`college`, `hospital`, `transit`, `restaurant`, `workplace`) and generates grounded area summaries mentioning incomplete coverage where applicable.
6. **Review Analysis Agent:** Aggregates verified completed-stay reviews once the minimum threshold (`>= 2` reviews) is reached, outputting positive/negative themes, sample size, and date range.
7. **Maintenance Triage Agent:** Classifies complaint category and urgency (`low`, `medium`, `high`, `critical`), checks emergency keyword rules first so safety-critical incidents are never suppressed, and suggests staff assignment.
8. **Notification Orchestrator:** Uses deterministic event rules for triggers, due dates, and itemized amounts; optionally personalizes message phrasing without changing stored numbers.
