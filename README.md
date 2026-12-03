# Student Commute Matcher (CommuteX)

Full-stack student carpooling and commute-matching platform featuring a **React 19 + Vite + Tailwind v4** frontend (`frontend/`), **Firebase Authentication** (Google + Phone OTP), **Vercel** deployment config, **FastAPI** backend (`backend/`), and **PostgreSQL 16** persistence.

See [REVIEW.md](REVIEW.md) for the repository audit and architecture notes.

## Quick Start (Local Development)

### 1. Environment Variables
```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```
By default, `AUTH_DEV_MODE=true` and `VITE_AUTH_DEV_MODE=true` let you test sign-in locally before adding Firebase credentials. Fill in `VITE_FIREBASE_*` and `FIREBASE_CREDENTIALS_JSON` when connecting your Firebase project.

### 2. PostgreSQL 16 (Docker)
```bash
docker compose up -d db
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
The Vite dev server runs on `http://localhost:8443` and proxies `/api` requests to `http://127.0.0.1:8000`.

## Deployment (Vercel + Managed PostgreSQL)
- **Frontend:** Deploy `frontend/` (or the repo root using `vercel.json`) to **Vercel** and set `VITE_API_BASE_URL` plus `VITE_FIREBASE_*` environment variables.
- **Backend & DB:** Host `backend/` (via `backend/Dockerfile` or ASGI) against a managed PostgreSQL instance (e.g., Neon, Supabase, or RDS) with `AUTH_DEV_MODE=false`. An optional Vercel ASGI entrypoint is also provided at `backend/api/index.py`.
