# CommuteX — Student Commute Matcher

**CommuteX** is a smart campus carpooling and ride-matching web application designed for university students. It helps verified students match daily commute routes, share spare vehicle seats, handle last-minute trip cancellations through dynamic trip rebalancing, and track personal and campus-wide savings on travel cost, fuel, and CO₂ emissions.

> **Current Status:** Interactive frontend prototype (`frontend/`) featuring the campus corridor preview (modeled around the **Palampur → RBU Campus** route). External OAuth, SMS verification, and live backend matching/persistence are staged for production integration.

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

1. **Campus-Verified Access (`AuthScreen`)**
   - Clean sign-in flow supporting **Google** and **Phone Number (`+91`)** preview authentication, designed around a verified student-only network.
   - Features an animated **Live Campus Corridor** transit visualization demonstrating route overlap and reduced gate vehicle count.

2. **Smart Route & Compatibility Matching (`Home` & `Find a Ride`)**
   - Ranks available student rides using an overall **Match Score** computed around:
     - **Route overlap (%)** along the corridor
     - **Departure time compatibility (%)**
     - **Maximum detour distance** (e.g., `0.8 km – 1.6 km`)
     - **Available seat capacity**
   - Displays visual route overlays, per-ride cost savings (₹), and clear match explanations so students know *why* a ride was recommended.

3. **4-Step Ride Offering Flow (`Offer a Ride` Drawer)**
   - Drivers can publish a commute in four guided steps:
     1. **Route:** Pickup point, campus destination, date, and departure time.
     2. **Vehicle:** Choose Car (up to 4 seats) or Bike (1 passenger) and set available seats.
     3. **Preferences:** Configure maximum detour (`0–5 km`), pickup wait flexibility (`0–30 min`), and air-conditioning availability.
     4. **Review:** Preview route summary, potential passenger savings, and estimated CO₂ avoided before publishing.

4. **Dynamic Trip Rebalancing (`Rebalance Modal`)**
   - Accessible from the notification bell when a trip disruption occurs (e.g., driver cancellation).
   - Walks through a 4-stage recovery flow (**Cancelled trip → Recalculate → Find capacity → Reassign**), presenting alternate matched drivers along the same corridor and transferring payment/preferences automatically.

5. **Commute Timeline & Sustainability Impact (`My Trips` & `Impact`)**
   - **My Trips:** Organizes *Upcoming*, *Active*, and *Completed* rides with driver/passenger info, match scores, and trip-level savings.
   - **Impact Dashboard:** Visualizes total money saved (₹), weekly savings trends, CO₂ avoided (kg), shared seats, unnecessary vehicle kilometers avoided, and overall campus community stats.

---

## How CommuteX Works

1. **Plan:** Register your daily pickup, campus destination, and departure window.
2. **Match:** Compare overlapping routes, time compatibility, detour bounds, and open seats.
3. **Share:** Ride with verified students from your campus network.
4. **Save:** Track reduced travel costs, fewer vehicles at campus gates, and lower CO₂ emissions.

---

## Tech Stack

- **Framework:** React 19 + TypeScript
- **Build Tool:** Vite (`vite`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`) + custom design-system CSS (`frontend/src/index.css`)
- **Formatting:** `oxfmt`

---

## Project Structure

```text
Student Commute Matcher/
├── README.md
└── frontend/
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── public/
    │   └── favicon.png
    └── src/
        ├── App.tsx                 # Main app shell, Home, FindRide, Trips, Impact, OfferDrawer & RebalanceModal
        ├── main.tsx                # React entry point
        ├── index.css               # Design tokens, layout & component styles
        └── components/
            └── AuthScreen.tsx      # Sign-in screen & animated campus corridor transit scene
```

---

## Getting Started (Run Locally)

### Prerequisites
- **Node.js** (v18+ recommended; tested with v22)
- **npm** (or **pnpm**)

### Installation & Running

```bash
# 1. Navigate to the frontend directory
cd frontend

# 2. Install dependencies
npm install

# 3. Start the Vite development server
npm run dev
```

By default, Vite serves the app on `http://localhost:8443/` (configured in `frontend/vite.config.ts`).

### Available Scripts (inside `frontend/`)

- `npm run dev` — Start the development server
- `npm run build` — Build for production
- `npm run preview` — Preview the production build locally
- `npm run format` — Format source files with `oxfmt`
