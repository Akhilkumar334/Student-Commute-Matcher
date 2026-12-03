# Student Commute Matcher (CommuteX) — Repository & Frontend Review

**Repository:** `https://github.com/Hanserq/Student-Commute-Matcher` (forked from `adityasha56365/Student-Commute-Matcher`)  
**Reviewed Commit:** `79fb61a` (`Merge pull request #1 from Akhilkumar334/feat/frontend-signin`)  
**Scope:** Existing `frontend/` application, project configuration, UX/code findings, and Firebase/Vercel/FastAPI/PostgreSQL readiness.

---

## 1. Current Repository Inventory

| Path | Purpose | Status |
| :--- | :--- | :--- |
| `README.md` | Single-line title (`# Student-Commute-Matcher`) | Minimal |
| `.gitignore` | Standard Node/Vite/Figma ignores (`node_modules/`, `.env*`, `dist/`) | Present |
| `frontend/package.json` | React 19, TypeScript 5.7, Vite 8.1.7, Tailwind CSS v4, `oxfmt` | Present (both `package-lock.json` & `pnpm-lock.yaml` committed) |
| `frontend/vite.config.ts` | Vite + Tailwind v4 + Figma Make plugins; binds port `8443` (`strictPort: true`) | Needs `/api` proxy for local dev |
| `frontend/src/components/AuthScreen.tsx` | Responsive sign-in landing page with animated SVG corridor & Google/Phone options | Preview-only (ready for Firebase Auth) |
| `frontend/src/App.tsx` | All authenticated views (`Home`, `FindRide`, `Trips`, `Impact`, `OfferDrawer`, `RebalanceModal`, `Profile`) | Static hardcoded data |
| `frontend/src/index.css` | Complete custom styling + Tailwind v4 import (~50 KB) | Complete visual design |

---

## 2. Frontend Feature & Data Contract Audit

### 2.1 Authentication (`frontend/src/components/AuthScreen.tsx`)
- **Implemented UI:**
  - `Continue with Google` button (`onAuthenticate("google")`).
  - `Continue with Phone Number` form (`+91` prefix, checks `digits.length >= 10`, calls `onAuthenticate("phone", phoneInput)`).
- **Gaps Fixed / Needed for Backend Integration:**
  - Wire Google Sign-In (`GoogleAuthProvider`) and Phone Number OTP (`RecaptchaVerifier` + `signInWithPhoneNumber`) via Firebase Auth, with a local `VITE_AUTH_DEV_MODE` fallback when Firebase config is unset.
  - Verify Firebase ID tokens server-side in FastAPI using `firebase-admin` (`auth.verify_id_token`) and persist users in PostgreSQL (`firebase_uid`).

### 2.2 Home Dashboard (`Home` & `ImpactStrip` in `frontend/src/App.tsx`)
- **Implemented UI:**
  - Displays student greeting (`Good morning, Aditya`), verified network badge (`RBU students only`), today's commute (`Palampur, Near Neugal Café` → `RBU Campus, Main Gate`, `08:00 AM`), floating top match (`94%`, `2 seats`, `₹42 estimated saving`), and `ImpactStrip` (`₹42 saved today`, `2.4 kg CO₂ avoided`, `1 shared seat`, `top 18%`).
- **Gaps:**
  - `Change` button on departure time (`App.tsx:131`) had no click handler.
  - Commute origin/destination, top match card, and daily impact stats were hardcoded.

### 2.3 Find a Ride (`FindRide` & `MatchCard` in `frontend/src/App.tsx`)
- **Implemented UI:**
  - Search bar (`FROM`, `TO`, `DATE`, `DEPARTURE`, `Find Matches`, `Filters 2`).
  - Match cards showing driver profile, verified badge, shared trip count, overall `MatchRing` score (`94%`, `89%`, `84%`), `Route overlap %`, `Time compatibility %`, `Detour (km)`, `Available seats`, `You save (₹)`, explanation text, `View Route`, and `Request Ride`.
- **Bugs & Gaps Found in Original Fork:**
  1. **Time-difference calculation bug (`App.tsx:174`):**
     ```tsx
     Math.abs(480 - Number(match.time.split(":")[1].split(" ")[0])) || 5
     ```
     Subtracting only the minute component (`5`, `10`, `50`) from `480` produced `475`, `470`, or `430` minutes apart instead of `5`, `10`, or `10` minutes apart.
  2. **Hardcoded toast target (`App.tsx:337`):** Clicking `Request Ride` on *any* driver card always notified `"Ride request sent to Aman"`.
  3. **Read-only search inputs (`App.tsx:184-187`):** `FROM`, `TO`, `DATE`, and `DEPARTURE` were `readOnly`, and `Find Matches` / `Filters` had no state or handlers.

### 2.4 Offer a Ride (`OfferDrawer` in `frontend/src/App.tsx`)
- **Implemented UI:** 4-step drawer wizard (`Route`, `Vehicle`, `Preferences`, `Review`).
- **Gaps:** Step 1 inputs were `readOnly`; Step 2 vehicle choice (`Car` / `Bike`) and seat `−`/`+` controls, plus Step 3 sliders (`max_detour_km`, `pickup_flexibility_min`) and AC toggle were uncontrolled and submitted no payload.

### 2.5 My Trips (`Trips` in `frontend/src/App.tsx`)
- **Implemented UI:** Tabs (`Upcoming`, `Active`, `Completed`) and timeline rows (`CONFIRMED`, `REQUESTED`, `COMPLETED`).
- **Gaps:** Tab buttons and row actions were static; no driver accept/decline or trip cancel/complete actions were wired.

### 2.6 Impact Analytics (`Impact` in `frontend/src/App.tsx`)
- **Implemented UI:** Monthly hero (`₹1,240`, `+18%`), 8-week bar chart (`W1–W8`), summary metrics, distance orbit (`86 km`), and `RBU COMMUNITY` panel.
- **Gaps:** Needed PostgreSQL aggregation queries over `impact_records`.

### 2.7 Trip Disruption & Rebalancing (`RebalanceModal` in `frontend/src/App.tsx`)
- **Implemented UI:** Notification-bell modal (`Cancelled trip → Recalculate → Find capacity → Reassign`) with alternate driver cards and one-click `Accept`.
- **Gaps:** Needed backend disruption trigger on driver cancellation, automatic candidate scoring, notification persistence, and transactional seat transfer.

### 2.8 Profile (`Profile` in `frontend/src/App.tsx`)
- **Implemented UI:** Student summary, `Manage Profile`, and `Sign Out`.
- **Gaps:** `Manage Profile` had no modal/form or API persistence.

---

## 3. Target Architecture (Firebase + Vercel + FastAPI + PostgreSQL)

1. **Monorepo Layout:** `frontend/` (React + Vite + Vercel + Firebase Auth) + `backend/` (FastAPI + SQLAlchemy 2.0 async + Alembic + `firebase-admin`) + `docker-compose.yml` (PostgreSQL 16).
2. **Firebase Authentication:** Google Sign-In and `+91` Phone OTP handled by Firebase Auth on the client, verified by `firebase-admin` on FastAPI, and linked to PostgreSQL `users.firebase_uid` (with `AUTH_DEV_MODE=true` support for local preview/testing).
3. **PostgreSQL Persistence & Transactional Safety:** Atomic seat booking and disruption reassignment via `SELECT ... FOR UPDATE` in SQLAlchemy async sessions.
4. **Vercel Deployment:** SPA hosting via `vercel.json` / `frontend/vercel.json`, using `VITE_API_BASE_URL` (or `/api/*` rewrites) to communicate with the FastAPI backend.
