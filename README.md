# Personalized Rental Matching Platform

A full-stack, AI-powered rental discovery, optimization, and stay-management platform supporting **Houses**, **Hotels**, **Resorts**, **PG Accommodations**, and **Hostels**.

Instead of returning an unexplained list of properties, the platform extracts your requirements from natural language, applies strict deterministic hard filters, optimizes candidate rankings using a **Genetic Algorithm (GA)**, and uses **LangGraph AI workflows** grounded strictly in database facts to explain *why* each property fits, highlight trade-offs, summarize nearby facilities and reviews, triage maintenance tickets, and draft user-editable negotiation messages.

---

## Core Architecture at a Glance

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS + React Router + TanStack Query + Axios + Leaflet Maps
- **Backend:** Python + FastAPI + Pydantic v2 + SQLAlchemy 2.0 + Alembic
- **Database & Geo:** PostgreSQL 16 + PostGIS 3.4 (with Haversine fallback for unit tests)
- **Optimization:** Weighted scoring baseline + DEAP/custom Genetic Algorithm (`app/optimization/`)
- **AI Orchestration:** LangGraph + LangChain + Sentence Transformers / deterministic fallbacks when no LLM key is configured
- **Background Jobs:** Redis + Celery (reminders, saved-search alerts, idempotent delivery logs)

---

## Project Folder Structure

```text
personalized-rental-platform/
├── frontend/               # React + TypeScript + Vite web app
│   └── src/
│       ├── app/            # Router, query client, auth context
│       ├── components/     # Shared UI, layout, map, property cards
│       ├── features/       # Feature modules (auth, matching, listings, etc.)
│       ├── pages/          # Route pages & role dashboards
│       ├── services/       # Axios API clients
│       ├── hooks/          # Custom React hooks
│       ├── types/          # TypeScript interfaces
│       └── utils/          # Formatters & helpers
├── backend/                # FastAPI + SQLAlchemy + LangGraph + GA backend
│   ├── alembic/            # Database schema migrations
│   └── app/
│       ├── core/           # Config, JWT/Argon2 security, RBAC, logging
│       ├── database/       # Models, DB session, PostGIS helpers
│       ├── optimization/   # Hard filters, feature scoring, Genetic Algorithm
│       ├── agents/         # LangGraph workflows, nodes, tools, prompts, schemas
│       ├── modules/        # Domain services (auth, listings, reviews, etc.)
│       ├── api/v1/         # Versioned REST API routers
│       ├── workers/        # Celery background alert & reminder tasks
│       ├── scripts/        # Database seed scripts
│       └── tests/          # Pytest automated test suite
├── data/                   # Sample properties, reviews, and seed datasets
├── docs/                   # Requirements, architecture, DB, API, agent, test docs
└── docker-compose.yml      # Full stack orchestration (PostGIS, Redis, API, Worker, UI)
```

---

## Step-by-Step Beginner Setup Guide

### Option A: Run Everything with Docker (Recommended)

1. Install **Docker Desktop** and start it.
2. Open a terminal in the project root folder and run:
   ```bash
   docker compose up --build
   ```
3. Wait for the database, backend migrations, seed script, and frontend to start:
   - **Frontend Web App:** http://localhost:5173
   - **Backend API:** http://localhost:8000
   - **Interactive API Docs (Swagger):** http://localhost:8000/docs

### Option B: Run Manually on Windows / macOS / Linux

#### Prerequisites
- **Node.js 20+** (already installed if `node --version` works)
- **Python 3.11 or 3.12** (download from python.org; check *"Add Python to PATH"* on Windows)
- **PostgreSQL 16 + PostGIS** (or run PostgreSQL + Redis via Docker: `docker compose up -d db redis`)

#### 1. Start the Backend (FastAPI)

```powershell
cd backend
python -m venv .venv

# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` if your PostgreSQL credentials differ, then run migrations and seed sample data:

```powershell
alembic upgrade head
python -m app.scripts.seed
uvicorn app.main:app --reload --port 8000
```

#### 2. Start the Frontend (React + Vite)

Open a **second terminal** in the project root:

```powershell
cd frontend
copy .env.example .env.local
npm install
npm run dev
```

Visit **http://localhost:5173** in your browser.

---

## Demo Accounts (Seeded Automatically)

After running `python -m app.scripts.seed`, you can sign in with:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Tenant** | `tenant@rentmatch.dev` | `TenantPass123!` |
| **Landlord** | `landlord@rentmatch.dev` | `LandlordPass123!` |
| **Property Manager** | `manager@rentmatch.dev` | `ManagerPass123!` |
| **Admin** | `admin@rentmatch.dev` | `AdminPass123!` |

> **Note on AI Keys:** All 8 AI agents work **out of the box** using deterministic, grounded NLP/rule fallbacks even without an external LLM key. To enable live LLM generation with OpenAI or Google Gemini, add `OPENAI_API_KEY` or `GOOGLE_API_KEY` to `backend/.env`.

---

## Running Tests

```powershell
cd backend
pytest -v
```

```powershell
cd frontend
npm run build
```

---

## Documentation Index

- [Requirements](docs/requirements.md)
- [System Architecture](docs/architecture.md)
- [Database Design](docs/database-design.md)
- [API Specification](docs/api-specification.md)
- [AI Agent Workflows](docs/agent-workflows.md)
- [Test Plan](docs/test-plan.md)
