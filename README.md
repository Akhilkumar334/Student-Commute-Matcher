# CommuteX — Student Commute Matcher

**CommuteX** is a smart campus carpooling and ride-matching web application designed for university students. It helps verified students match daily commute routes, share spare vehicle seats, manage incoming ride requests, handle last-minute trip cancellations through dynamic trip rebalancing, and track personal and campus-wide savings on travel cost, fuel, and CO₂ emissions.

> **Full-Stack Architecture:** React 19 + TypeScript + Vite frontend (`frontend/`), **Firebase Authentication** (Google + Phone OTP), **Vercel** deployment config, **FastAPI** backend (`backend/`), and **PostgreSQL 16** persistence (with local `AUTH_DEV_MODE` preview support). See [REVIEW.md](REVIEW.md) for the frontend audit and architecture notes.

---

## The Problem

Daily student commuting around university campuses suffers from several recurring issues:

1. **High Solo Commute Costs:** Students traveling along the same routes every day often commute individually, paying full fuel or transit costs instead of splitting expenses.
2. **Campus Gate Congestion & Emissions:** Multiple single-occupancy cars and bikes heading to the same campus gates at peak hours create unnecessary traffic, parking strain, and avoidable CO₂ emissions.
3. **Chaotic Informal Coordination:** Relying on ad-hoc WhatsApp or group chats makes it difficult to verify whether riders belong to the same campus, check real seat availability, or evaluate pickup detours and timing overlap.
4. **No Fallback for Cancellations:** When a driver cancels at the last minute, students are left stranded without an automated way to find alternative capacity along their route.

---

## Our Solution

CommuteX replaces scattered group-chat coordination with a structured, verified student commute network:

1. **Campus-Verified Access (`AuthScreen` + Firebase Auth)**
   - Sign-in flow supporting **Google** and **Phone Number (`+91` SMS OTP)** via Firebase Authentication (with `AUTH_DEV_MODE` local preview fallback), verified server-side via `firebase-admin` and synced to PostgreSQL.
   - Features an animated **Live Campus Corridor** transit visualization demonstrating route overlap and reduced gate vehicle count.

2. **Smart Route & Compatibility Matching (`Home` & `Find a Ride`)**
   - Ranks available student rides using a weighted **Match Score** computed from:
     - **Route overlap (%)** along the corridor
     - **Departure time compatibility (%)**
     - **Maximum detour distance** (e.g., `0.8 km – 1.6 km`)
     - **Available seat capacity**
   - Displays visual route overlays, per-ride cost savings (₹), and clear match explanations.

3. **4-Step Ride Offering & Provider Request Management (`Offer a Ride` & `Ride Requests`)**
   - Drivers publish commutes in four guided steps (**Route → Vehicle → Preferences → Review**) and review incoming student requests with atomic seat reservation (`SELECT ... FOR UPDATE`).

4. **Dynamic Trip Rebalancing (`Rebalance Modal`)**
   - When a driver cancels an upcoming trip, CommuteX scores alternate corridor trips, creates a `RebalanceEvent` + `Notification`, and lets affected passengers accept one-click reassignment (`Cancelled trip → Recalculate → Find capacity → Reassign`).

5. **Commute Timeline & Sustainability Impact (`My Trips` & `Impact`)**
   - **My Trips:** Organizes *Upcoming*, *Active*, and *Completed* rides with driver/passenger info, match scores, and trip actions.
   - **Impact Dashboard:** Aggregates total money saved (₹), 8-week savings trends, CO₂ avoided (kg), shared seats, vehicle kilometers avoided, and campus community stats.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.7, Vite 8, Tailwind CSS v4, Firebase Web SDK (`firebase/auth`)
- **Backend:** FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), `asyncpg`, Alembic, `firebase-admin`
- **Database:** PostgreSQL 16 (Docker Compose locally; SSL-ready for Neon/Supabase in production)
- **Hosting:** Vercel (`vercel.json` / `frontend/vercel.json`) + ASGI container (`backend/Dockerfile`)

---

## Project Structure

```text
Student-Commute-Matcher/
├── README.md
├── REVIEW.md
├── docker-compose.yml              # PostgreSQL 16 service
├── vercel.json                     # Vercel SPA config
├── .env.example                    # Backend environment template
├── backend/
│   ├── pyproject.toml
│   ├── Dockerfile
│   ├── alembic.ini & alembic/      # PostgreSQL migrations
│   ├── api/index.py                # Optional Vercel Python ASGI entrypoint
│   ├── app/
│   │   ├── main.py                 # FastAPI app & CORS
│   │   ├── core/                   # Config, async DB session, Firebase Admin
│   │   ├── models/                 # SQLAlchemy 2.0 ORM models
│   │   ├── schemas/                # Pydantic v2 schemas
│   │   ├── services/               # Auth, matching, trip, rebalance, impact logic
│   │   ├── api/v1/                 # Versioned REST endpoints
│   │   └── seeds/seed_demo.py      # Idempotent Palampur -> RBU demo seed
│   └── tests/                      # Pytest async integration tests
└── frontend/
    ├── .env.example
    ├── vercel.json
    ├── vite.config.ts              # Includes /api proxy to FastAPI :8000
    └── src/
        ├── App.tsx                 # Main app shell & wired screens
        ├── api/client.ts           # Typed FastAPI HTTP client
        ├── lib/firebase.ts         # Firebase Google & Phone OTP auth
        ├── types/                  # API & UI TypeScript models
        └── components/
            ├── AuthScreen.tsx      # Sign-in screen & transit scene
            ├── ProviderRequests.tsx# Ride provider request dashboard & management
            └── ui.tsx              # Shared UI primitives
```

---

## Getting Started (Run Locally)

### 1. Environment Variables
```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```
By default, `AUTH_DEV_MODE=true` and `VITE_AUTH_DEV_MODE=true` allow local sign-in testing before adding Firebase credentials.

### 2. PostgreSQL 16 (Docker)
```bash
docker-compose up -d db
```

### 3. FastAPI Backend (`backend/`)
```bash
cd backend
uv sync --python 3.12
uv run alembic upgrade head
uv run python -m app.seeds.seed_demo
uv run uvicorn app.main:app --reload --port 8000
```
API docs are available at `http://127.0.0.1:8000/docs`.

### 4. Frontend (`frontend/`)
```bash
cd frontend
npm install
npm run dev
```
By default, Vite serves the app on `http://localhost:8443/` and proxies `/api` requests to `http://127.0.0.1:8000`.
