# Technical Architecture

## 1. High-Level Request Flow
1. **React + TypeScript SPA (`frontend/`)** sends REST requests via Axios + TanStack Query to FastAPI (`/api/v1/*`).
2. **FastAPI (`backend/app/api/v1/`)** authenticates JWT bearer tokens, checks role permissions, validates Pydantic schemas, and delegates to deterministic domain services (`backend/app/modules/`).
3. **PostgreSQL + PostGIS (`backend/app/database/`)** stores relational entities and geographic coordinates for radius filtering and distance calculations.
4. **Optimization Engine (`backend/app/optimization/`)** runs deterministic hard filters first, computes normalized 0–1 feature scores, executes a Genetic Algorithm over candidate shortlists, and compares against a weighted-sort baseline.
5. **LangGraph Agents (`backend/app/agents/`)** run stateful multi-step workflows with typed schemas, tool allowlists, claim validation, and deterministic fallbacks when no external LLM provider key is configured.
6. **Celery + Redis (`backend/app/workers/`)** processes asynchronous notifications, saved-search alerts, and scheduled rent/booking/agreement reminders with idempotency keys.

## 2. Security & Boundary Rules
- Private LLM keys, database URLs, and JWT secrets live exclusively in backend environment variables.
- Uploaded files are validated by extension, MIME type, image integrity (Pillow), and maximum byte size.
- Listing descriptions and user reviews are treated as untrusted text inside AI prompts to mitigate prompt injection.
