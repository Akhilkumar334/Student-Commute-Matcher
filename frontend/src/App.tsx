import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api/client";
import AdminDashboard from "./components/AdminDashboard";
import AuthScreen from "./components/AuthScreen";
import CampusMap, {
  PRESET_STOPS,
  haversineRoadKm,
  type MapLocation,
} from "./components/CampusMap";
import FeedbackModal from "./components/FeedbackModal";
import LocationSearchInput from "./components/LocationSearchInput";
import ProfileAndVerification from "./components/ProfileAndVerification";
import { RideRequestsPage } from "./components/ProviderRequests";
import { Button, Icon, MatchRing, type IconName } from "./components/ui";
import {
  completeRedirectSignIn,
  getFreshAuthToken,
  getStoredToken,
  logoutSession,
  stripOuterQuotes,
} from "./lib/firebase";
import type {
  CommunityImpactOut,
  HomeDashboardOut,
  ImpactSummaryOut,
  IncomingRequestsResponse,
  MatchCardOut,
  RebalanceEventOut,
  TripsListResponse,
  TripTimelineItem,
  UserOut,
} from "./types/api";
import {
  getFilledSeats,
  INITIAL_OFFERED_RIDES,
  INITIAL_RIDE_REQUESTS,
  type OfferedRide,
  type RequestStatus,
  type RideRequest,
} from "./types/commute";

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <div
      className="logo"
      aria-label="CommuteX home"
      onClick={onClick}
      style={onClick ? { cursor: "pointer" } : undefined}
    >
      <span className="logo-mark">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M7 8c4 0 4 5 8 5s4-5 8-5M7 24c4 0 4-5 8-5s4 5 8 5" />
          <circle cx="7" cy="8" r="2" />
          <circle cx="23" cy="24" r="2" />
        </svg>
      </span>
      <span>
        Commute<span>X</span>
      </span>
    </div>
  );
}

const navItems = [
  { id: "home", label: "Home", icon: "home" as IconName },
  { id: "find", label: "Find a Ride", short: "Find", icon: "search" as IconName },
  { id: "offer", label: "Offer a Ride", short: "Offer", icon: "plus" as IconName },
  {
    id: "requests",
    label: "Ride Requests",
    short: "Requests",
    icon: "inbox" as IconName,
  },
  { id: "trips", label: "My Trips", short: "Trips", icon: "calendar" as IconName },
  { id: "impact", label: "Impact", icon: "leaf" as IconName },
];

const ADMIN_IDENTIFIERS = new Set(
  [
    stripOuterQuotes(import.meta.env.VITE_ADMIN_IDS),
    stripOuterQuotes(import.meta.env.VITE_ADMIN_EMAILS),
  ]
    .join(",")
    .split(",")
    .map((v) => stripOuterQuotes(v).toLowerCase())
    .filter(Boolean)
);

function isAdminUser(account: UserOut | null): boolean {
  if (!account) return false;
  if (ADMIN_IDENTIFIERS.size > 0) {
    const candidates = [account.id, account.firebase_uid, account.email];
    return candidates.some(
      (val) => typeof val === "string" && ADMIN_IDENTIFIERS.has(val.trim().toLowerCase())
    );
  }
  return account.role === "admin";
}

function isAdminPath(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.replace(/\/+$/, "") === "/admin";
}

const DEPARTURE_SLOTS = ["07:45", "08:00", "08:15", "08:30", "09:00"];

const PREVIEW_USER: UserOut = {
  id: "preview-user",
  firebase_uid: null,
  full_name: "Aditya Sharma",
  initials: "AS",
  email: "aditya.sharma@rbu.ac.in",
  phone: null,
  campus_name: "RBU Campus",
  home_area: "Palampur",
  is_verified: true,
  auth_provider: "preview",
  avatar_tone: "green",
  shared_trips_count: 18,
  department: "B.Tech CSE",
  academic_year: "3rd Year",
  bio: "Daily morning commuter along Palampur - RBU corridor.",
  role: "user",
  student_id_number: "RBU2023CS014",
  student_verification_status: "verified",
  driving_license_number: "HP37-20230014821",
  driver_verification_status: "verified",
  is_suspended: false,
  is_banned: false,
  negative_report_count: 0,
  rating_avg: 4.8,
  rating_count: 6,
  commute_preference: null,
  vehicles: [],
};

const PREVIEW_MATCHES: MatchCardOut[] = [
  {
    trip_id: "m-1",
    driver: {
      id: "drv-1",
      full_name: "Aman Sharma",
      initials: "AS",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "green",
      shared_trips_count: 24,
    },
    origin_name: "Palampur",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "08:05 AM",
    match_score: 94,
    route_overlap_pct: 96,
    time_compatibility_pct: 91,
    time_diff_minutes: 5,
    detour_km: 1.2,
    available_seats: 2,
    total_seats: 3,
    has_ac: true,
    vehicle_type: "car",
    estimated_saving_inr: 42,
    explanation: "96% route overlap along the Palampur–RBU corridor.",
  },
  {
    trip_id: "m-2",
    driver: {
      id: "drv-2",
      full_name: "Neha Kapoor",
      initials: "NK",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "sand",
      shared_trips_count: 19,
    },
    origin_name: "Palampur",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "08:10 AM",
    match_score: 89,
    route_overlap_pct: 92,
    time_compatibility_pct: 86,
    time_diff_minutes: 10,
    detour_km: 0.8,
    available_seats: 1,
    total_seats: 2,
    has_ac: true,
    vehicle_type: "car",
    estimated_saving_inr: 38,
    explanation: "Minimal 0.8 km detour with matching morning schedule.",
  },
  {
    trip_id: "m-3",
    driver: {
      id: "drv-3",
      full_name: "Arjun Mehta",
      initials: "AM",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "blue",
      shared_trips_count: 15,
    },
    origin_name: "Palampur",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "07:50 AM",
    match_score: 84,
    route_overlap_pct: 88,
    time_compatibility_pct: 82,
    time_diff_minutes: 10,
    detour_km: 1.6,
    available_seats: 3,
    total_seats: 3,
    has_ac: false,
    vehicle_type: "car",
    estimated_saving_inr: 35,
    explanation: "3 open seats along the same highway corridor.",
  },
];

const PREVIEW_REBALANCE_EVENTS: RebalanceEventOut[] = [
  {
    id: "reb-preview-1",
    cancelled_trip_id: "tr-preview-cancelled",
    passenger_id: "preview-user",
    selected_trip_id: null,
    candidates: [
      {
        trip_id: "m-2",
        driver_name: "Neha Kapoor",
        driver_initials: "NK",
        avatar_tone: "green",
        vehicle_type: "car",
        departure_at: new Date().toISOString(),
        departure_label: "08:05 AM",
        available_seats: 2,
        match_score: 92,
        detour_km: 1.0,
      },
      {
        trip_id: "m-3",
        driver_name: "Arjun Mehta",
        driver_initials: "AM",
        avatar_tone: "blue",
        vehicle_type: "car",
        departure_at: new Date().toISOString(),
        departure_label: "08:15 AM",
        available_seats: 1,
        match_score: 87,
        detour_km: 1.6,
      },
    ],
    total_affected_passengers: 3,
    reassigned_passengers: 1,
    status: "pending",
    created_at: new Date().toISOString(),
  },
];

const PREVIEW_TRIPS: TripsListResponse = {
  upcoming: [
    {
      id: "tr-1",
      role: "passenger",
      driver: PREVIEW_MATCHES[0].driver,
      origin_name: "Palampur",
      origin_landmark: "Neugal Café pickup",
      destination_name: "RBU Campus",
      destination_gate: "Main Gate",
      departure_at: new Date(Date.now() + 42 * 60000).toISOString(),
      total_seats: 3,
      available_seats: 1,
      vehicle_type: "car",
      has_ac: true,
      status: "upcoming",
      request_id: null,
      request_status: "confirmed",
      match_score: 94,
      estimated_saving_inr: 42,
      estimated_co2_kg: 2.4,
      passengers: [
        { id: "p-1", full_name: "Aditya Sharma", initials: "AS", status: "confirmed" },
        { id: "p-2", full_name: "Rohan Kapoor", initials: "RK", status: "confirmed" },
      ],
    },
  ],
  active: [],
  completed: [
    {
      id: "tr-completed-1",
      role: "passenger",
      driver: PREVIEW_MATCHES[1].driver,
      origin_name: "Palampur",
      origin_landmark: "Near Neugal Café",
      destination_name: "RBU Campus",
      destination_gate: "Main Gate",
      departure_at: new Date(Date.now() - 4 * 86400000).toISOString(),
      total_seats: 3,
      available_seats: 1,
      vehicle_type: "car",
      has_ac: true,
      status: "completed",
      request_id: null,
      request_status: "confirmed",
      match_score: 92,
      estimated_saving_inr: 42,
      estimated_co2_kg: 2.4,
      passengers: [
        { id: "p-1", full_name: "Aditya Sharma", initials: "AS", status: "confirmed" },
        { id: "p-2", full_name: "Neha Kapoor", initials: "NK", status: "confirmed" },
      ],
    },
  ],
  cancelled: [],
};

function formatTime24To12(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr ?? 8);
  const m = Number(mStr ?? 0);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function formatInr(val: string | number): string {
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return Math.round(num).toLocaleString("en-IN");
}

function mapIncomingToUi(
  data: IncomingRequestsResponse,
  pausedIds: Set<string>
): { rides: OfferedRide[]; requests: RideRequest[] } {
  const rides: OfferedRide[] = data.offered_rides.map((t) => {
    const dt = new Date(t.departure_at);
    return {
      id: t.id,
      origin: t.origin_name,
      originDetail: t.origin_landmark || "Pickup Stop",
      destination: t.destination_name,
      destinationDetail: t.destination_gate || "Main Gate",
      dateLabel: dt.toLocaleDateString("en-US", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
      departureTime: dt.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }),
      vehicleType: t.vehicle_type === "bike" ? "Bike" : "Car",
      totalSeats: t.total_seats,
      maxDetourKm: 2,
      pickupFlexibilityMin: 15,
      airConditioned: t.has_ac,
      paused: pausedIds.has(t.id),
    };
  });

  const statusMap: Record<string, RequestStatus> = {
    requested: "pending",
    confirmed: "accepted",
    declined: "rejected",
  };

  const requests: RideRequest[] = data.requests.map((r) => ({
    id: r.id,
    rideId: r.trip_id,
    requesterName: r.requester_name,
    requesterInitials: r.requester_initials,
    requesterTone: r.requester_tone,
    department: `${r.campus_name.replace(" Campus", "")} Student`,
    sharedTripsCount: r.shared_trips_count,
    pickupPoint: r.pickup_name,
    detourKm: r.detour_km,
    overlapPercent: r.route_overlap_pct,
    matchScore: r.match_score,
    seatsRequested: r.seats_requested,
    requestedAt: new Date(r.created_at).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    note: `Pickup near ${r.pickup_name}`,
    status: statusMap[r.status] ?? "pending",
    estimatedShareSaving: Math.round(Number(r.estimated_saving_inr) || 42),
  }));

  return { rides, requests };
}

function Header({
  active,
  setActive,
  showRebalance,
  user,
  hasUnread,
  pendingCount,
}: {
  active: string;
  setActive: (id: string) => void;
  showRebalance: () => void;
  user: UserOut;
  hasUnread: boolean;
  pendingCount: number;
}) {
  const firstName = user.full_name.split(" ")[0] || user.full_name;
  return (
    <>
      <header className="topbar">
        <Logo onClick={() => setActive("home")} />
        <nav className="desktop-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={active === item.id ? "active" : ""}
              onClick={() => setActive(item.id)}
            >
              {item.label}
              {item.id === "requests" && pendingCount > 0 && (
                <span className="nav-badge">{pendingCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <button
            type="button"
            className="icon-btn notification"
            onClick={showRebalance}
            aria-label="Notifications"
            title="View trip disruption rebalance"
          >
            <Icon name="bell" />
            {hasUnread && <span />}
          </button>
          <button
            type="button"
            className="profile-btn"
            aria-label="Profile"
            onClick={() => setActive("profile")}
          >
            <span>{user.initials}</span>
            <div>
              <b>{firstName}</b>
              <small>{user.campus_name.replace(" Campus", "")} Student</small>
            </div>
            <Icon name="chevron" size={15} />
          </button>
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems
          .filter((i) => i.id !== "offer")
          .map((item) => (
            <button
              key={item.id}
              type="button"
              className={active === item.id ? "active" : ""}
              onClick={() => setActive(item.id)}
            >
              <span className="mobile-nav-icon">
                <Icon name={item.icon} />
                {item.id === "requests" && pendingCount > 0 && (
                  <b className="mobile-nav-badge">{pendingCount}</b>
                )}
              </span>
              <span>{item.short || item.label}</span>
            </button>
          ))}
        <button
          type="button"
          className={active === "profile" ? "active" : ""}
          onClick={() => setActive("profile")}
        >
          <Icon name="user" />
          <span>Profile</span>
        </button>
      </nav>
    </>
  );
}

function ImpactStrip({ dashboard }: { dashboard: HomeDashboardOut | null }) {
  const saved = dashboard ? formatInr(dashboard.quick_impact.saved_today_inr) : "42";
  const co2 = dashboard ? dashboard.quick_impact.co2_avoided_kg : 2.4;
  const seats = dashboard ? dashboard.quick_impact.shared_seats : 1;
  const topPct = dashboard ? dashboard.quick_impact.top_percentile : 18;

  return (
    <section className="impact-strip">
      <div className="impact-intro">
        <span>
          <Icon name="leaf" size={18} />
        </span>
        <div>
          <small>QUICK IMPACT</small>
          <strong>Today’s shared commute</strong>
        </div>
      </div>
      <div className="impact-stat">
        <strong>₹{saved}</strong>
        <span>saved today</span>
      </div>
      <div className="impact-stat">
        <strong>{co2} kg</strong>
        <span>CO₂ avoided</span>
      </div>
      <div className="impact-stat">
        <strong>{seats}</strong>
        <span>shared seat{seats === 1 ? "" : "s"}</span>
      </div>
      <div className="impact-note">
        <Icon name="spark" size={18} />
        <span>You’re in the top {topPct}% of campus commuters this month</span>
      </div>
    </section>
  );
}

function Home({
  setActive,
  openOffer,
  dashboard,
  user,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  onChangeDepartureTime,
  matches,
  onRequestRide,
  requestingTripId,
  requestedTripIds,
}: {
  setActive: (id: string) => void;
  openOffer: () => void;
  dashboard: HomeDashboardOut | null;
  user: UserOut;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  onChangeDepartureTime: (t: string) => void;
  matches: MatchCardOut[];
  onRequestRide: (match: MatchCardOut) => void;
  requestingTripId: string | null;
  requestedTripIds: Set<string>;
}) {
  const [editingTime, setEditingTime] = useState(false);

  const todayLabel = new Date()
    .toLocaleDateString("en-US", {
      weekday: "long",
      day: "numeric",
      month: "long",
    })
    .toUpperCase();

  const depTime = formatTime24To12(departureTime);

  return (
    <main className="page home-page">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{todayLabel}</p>
          <h1>
            Good morning,{" "}
            {dashboard?.greeting_name ?? user.full_name.split(" ")[0]}.
          </h1>
          <p>Select your pickup and drop-off on the map or below.</p>
        </div>
        <div className="trust-note">
          <Icon name="shield" size={18} />
          <span>
            <b>Verified network</b>
            <small>{user.campus_name.replace(" Campus", "")} students only</small>
          </span>
        </div>
      </section>

      <section className="commute-planner">
        <div className="planner-copy">
          <div className="section-label">
            <span></span>TODAY’S COMMUTE
          </div>
          <div className="route-points">
            <div>
              <span className="point start"></span>
              <p className="cx-stop-picker">
                <small>FROM</small>
                <LocationSearchInput
                  value={pickup}
                  onChange={onChangePickup}
                  placeholder="Type starting location..."
                  ariaLabel="Search starting point"
                />
                <span>{pickup.subtitle}</span>
              </p>
            </div>
            <div className="route-stem"></div>
            <div>
              <span className="point end"></span>
              <p className="cx-stop-picker">
                <small>TO</small>
                <LocationSearchInput
                  value={dropoff}
                  onChange={onChangeDropoff}
                  placeholder="Type destination..."
                  ariaLabel="Search drop-off point"
                />
                <span>{dropoff.subtitle}</span>
              </p>
            </div>
          </div>
          <div className="departure">
            <Icon name="clock" size={18} />
            <span>
              <small>DEPARTURE</small>
              {!editingTime ? (
                <strong>{depTime}</strong>
              ) : (
                <select
                  aria-label="Select departure time"
                  className="cx-time-select"
                  value={departureTime}
                  onChange={(e) => {
                    onChangeDepartureTime(e.target.value);
                    setEditingTime(false);
                  }}
                >
                  {DEPARTURE_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {formatTime24To12(slot)}
                    </option>
                  ))}
                </select>
              )}
            </span>
            <button type="button" onClick={() => setEditingTime((v) => !v)}>
              {editingTime ? "Done" : "Change"}
            </button>
          </div>
          <div className="planner-actions">
            <Button onClick={() => setActive("find")} icon="arrow">
              Find My Ride
            </Button>
            <Button variant="secondary" onClick={openOffer}>
              Offer a Ride
            </Button>
          </div>
        </div>
        <div className="planner-map">
          <CampusMap
            pickup={pickup}
            dropoff={dropoff}
            onChangePickup={onChangePickup}
            onChangeDropoff={onChangeDropoff}
            interactive
            showFloatingMatch
          />
        </div>
      </section>

      <section className="recommended-section" aria-label="Recommended rides">
        <div className="recommended-head">
          <div>
            <p className="eyebrow">RECOMMENDED FOR YOUR ROUTE</p>
            <h2>
              Available rides from {pickup.name} to {dropoff.name}
            </h2>
          </div>
          <Button variant="secondary" icon="arrow" onClick={() => setActive("find")}>
            View all ({matches.length})
          </Button>
        </div>
        <div className="recommended-grid">
          {matches.slice(0, 3).map((match) => {
            const isRequested = requestedTripIds.has(match.trip_id);
            const isRequesting = requestingTripId === match.trip_id;
            return (
              <article className="rec-card" key={match.trip_id}>
                <div className="rec-card-top">
                  <div className={`avatar ${match.driver.avatar_tone}`}>
                    {match.driver.initials}
                    {match.driver.is_verified && (
                      <span>
                        <Icon name="shield" size={10} />
                      </span>
                    )}
                  </div>
                  <div className="person">
                    <h3>{match.driver.full_name}</h3>
                    <p>
                      {match.departure_label} <span>• {match.available_seats} seats left</span>
                    </p>
                  </div>
                  <MatchRing value={match.match_score} small />
                </div>
                <div className="mini-route">
                  <span></span>
                  <strong>{pickup.name}</strong>
                  <i></i>
                  <Icon name="car" size={16} />
                  <i></i>
                  <span></span>
                  <strong>{dropoff.name}</strong>
                </div>
                <div className="rec-card-meta">
                  <span>
                    <small>DETOUR</small>
                    <strong>+{match.detour_km.toFixed(1)} km</strong>
                  </span>
                  <span>
                    <small>OVERLAP</small>
                    <strong>{match.route_overlap_pct}%</strong>
                  </span>
                  <span>
                    <small>YOU SAVE</small>
                    <strong className="rec-save">₹{formatInr(match.estimated_saving_inr)}</strong>
                  </span>
                </div>
                <div className="rec-card-actions">
                  <Button
                    variant={isRequested ? "secondary" : "primary"}
                    disabled={isRequested || isRequesting}
                    onClick={() => onRequestRide(match)}
                  >
                    {isRequested
                      ? "Requested"
                      : isRequesting
                      ? "Sending..."
                      : "Request Ride"}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <ImpactStrip dashboard={dashboard} />

      <section className="next-section next-section-spaced">
        <div>
          <p className="eyebrow">HOW COMMUTEX WORKS</p>
          <h2>One route, shared intelligently.</h2>
        </div>
        <div className="process-line">
          {[
            ["01", "Plan", "Select pickup & drop-off"],
            ["02", "Match", "Routes, time & capacity"],
            ["03", "Share", "Travel with verified students"],
            ["04", "Rebalance", "Automatic rescue on cancel"],
          ].map((item, i) => (
            <div className="process-step" key={item[1]}>
              <span>{item[0]}</span>
              <div>
                <strong>{item[1]}</strong>
                <small>{item[2]}</small>
              </div>
              {i < 3 && <Icon name="arrow" size={18} />}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function MatchCard({
  match,
  pickupName,
  dropoffName,
  onRequest,
  requesting,
  requested,
}: {
  match: MatchCardOut;
  pickupName: string;
  dropoffName: string;
  onRequest: () => void;
  requesting: boolean;
  requested: boolean;
}) {
  return (
    <article className="match-card">
      <div className="match-head">
        <div className={`avatar ${match.driver.avatar_tone}`}>
          {match.driver.initials}
          <span>
            <Icon name="shield" size={10} />
          </span>
        </div>
        <div className="person">
          <h3>{match.driver.full_name}</h3>
          <p>
            Verified {match.driver.campus_name.replace(" Campus", "")} Student{" "}
            <span>• {match.driver.shared_trips_count} shared trips</span>
          </p>
        </div>
        <MatchRing value={match.match_score} small />
      </div>
      <div className="mini-route">
        <span></span>
        <strong>{pickupName || match.origin_name}</strong>
        <i></i>
        <Icon name="car" size={17} />
        <i></i>
        <span></span>
        <strong>{(dropoffName || match.destination_name).replace(" Campus", "")}</strong>
        <b>{match.departure_label}</b>
      </div>
      <div className="match-metrics">
        <div>
          <span>Route overlap</span>
          <strong>{match.route_overlap_pct}%</strong>
          <i>
            <em style={{ width: `${match.route_overlap_pct}%` }}></em>
          </i>
        </div>
        <div>
          <span>Time compatibility</span>
          <strong>{match.time_compatibility_pct}%</strong>
          <i>
            <em style={{ width: `${match.time_compatibility_pct}%` }}></em>
          </i>
        </div>
        <div>
          <span>Detour</span>
          <strong>{match.detour_km} km</strong>
        </div>
        <div>
          <span>Seats</span>
          <strong>{match.available_seats} available</strong>
        </div>
      </div>
      <p className="why-match">
        <Icon name="spark" size={16} />
        <span>
          Recommended because your routes overlap by{" "}
          <b>{match.route_overlap_pct}%</b> and departure times are only{" "}
          {match.time_diff_minutes} minute
          {match.time_diff_minutes === 1 ? "" : "s"} apart.
        </span>
      </p>
      <div className="match-footer">
        <span>
          <small>YOU SAVE</small>
          <strong>₹{formatInr(match.estimated_saving_inr)}</strong>
        </span>
        <div>
          <Button
            variant="text"
            onClick={onRequest}
            disabled={requested || requesting}
          >
            {match.has_ac ? "AC Ride" : "Standard"}
          </Button>
          <Button
            variant={requested ? "secondary" : "primary"}
            icon={requested ? "check" : undefined}
            onClick={onRequest}
            disabled={requested || requesting}
          >
            {requested ? "Requested" : requesting ? "Sending..." : "Request Ride"}
          </Button>
        </div>
      </div>
    </article>
  );
}

function FindRide({
  matches,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  setDepartureTime,
  acOnly,
  setAcOnly,
  maxDetour,
  setMaxDetour,
  onSearch,
  onRequestRide,
  requestingTripId,
  requestedTripIds,
  loading,
}: {
  matches: MatchCardOut[];
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  setDepartureTime: (v: string) => void;
  acOnly: boolean;
  setAcOnly: (v: boolean) => void;
  maxDetour: number;
  setMaxDetour: (v: number) => void;
  onSearch: () => void;
  onRequestRide: (match: MatchCardOut) => void;
  requestingTripId: string | null;
  requestedTripIds: Set<string>;
  loading: boolean;
}) {
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<"score" | "detour" | "saving">("score");

  const sortedMatches = useMemo(() => {
    return [...matches]
      .filter(
        (m) => m.detour_km <= maxDetour && (!acOnly || m.has_ac)
      )
      .sort((a, b) => {
        if (sortBy === "detour") return a.detour_km - b.detour_km;
        if (sortBy === "saving") {
          return Number(b.estimated_saving_inr) - Number(a.estimated_saving_inr);
        }
        return b.match_score - a.match_score;
      });
  }, [matches, maxDetour, acOnly, sortBy]);

  return (
    <main className="find-page">
      <section className="search-header page">
        <div>
          <p className="eyebrow">SMART ROUTE MATCHING</p>
          <h1>Find your best commute.</h1>
          <p>
            Comparing {haversineRoadKm(pickup, dropoff)} km corridor from{" "}
            {pickup.name} to {dropoff.name}.
          </p>
        </div>
        <div className="search-bar">
          <label>
            <span>FROM</span>
            <div>
              <Icon name="pin" size={17} />
              <LocationSearchInput
                value={pickup}
                onChange={onChangePickup}
                placeholder="Type origin..."
                ariaLabel="From location"
                compact
              />
            </div>
          </label>
          <label>
            <span>TO</span>
            <div>
              <Icon name="pin" size={17} />
              <LocationSearchInput
                value={dropoff}
                onChange={onChangeDropoff}
                placeholder="Type destination..."
                ariaLabel="To location"
                compact
              />
            </div>
          </label>
          <label>
            <span>DATE</span>
            <div>
              <Icon name="calendar" size={17} />
              <input value="Today" readOnly />
            </div>
          </label>
          <label>
            <span>DEPARTURE</span>
            <div>
              <Icon name="clock" size={17} />
              <input
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
              />
            </div>
          </label>
          <Button onClick={onSearch} disabled={loading}>
            {loading ? "Searching..." : "Find Matches"}
          </Button>
        </div>
      </section>

      <section className="results-layout">
        <div className="results-list">
          <div className="results-title">
            <div>
              <h2>
                {sortedMatches.length} strong{" "}
                {sortedMatches.length === 1 ? "match" : "matches"}
              </h2>
              <p>
                Sorted by{" "}
                {sortBy === "score"
                  ? "best overall compatibility"
                  : sortBy === "detour"
                    ? "lowest detour"
                    : "highest savings"}
              </p>
            </div>
            <button
              type="button"
              className="filter-btn"
              onClick={() => setShowFilters((s) => !s)}
            >
              Filters{" "}
              <span>
                {(acOnly ? 1 : 0) + (maxDetour < 5 ? 1 : 0) + (sortBy !== "score" ? 1 : 0)}
              </span>
            </button>
          </div>

          {showFilters && (
            <div className="cx-filter-panel">
              <label>
                <span>MAX DETOUR ({maxDetour.toFixed(1)} km)</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  step="0.5"
                  value={maxDetour}
                  onChange={(e) => setMaxDetour(Number(e.target.value))}
                />
              </label>
              <label>
                <span>SORT BY</span>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as "score" | "detour" | "saving")
                  }
                >
                  <option value="score">Best Match</option>
                  <option value="detour">Lowest Detour</option>
                  <option value="saving">Highest Saving</option>
                </select>
              </label>
              <label>
                <span>CABIN PREFERENCE</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingTop: "6px" }}>
                  <input
                    type="checkbox"
                    checked={acOnly}
                    onChange={(e) => setAcOnly(e.target.checked)}
                  />
                  <small style={{ fontSize: "12px", fontWeight: 600 }}>AC vehicles only</small>
                </div>
              </label>
            </div>
          )}

          {sortedMatches.length === 0 ? (
            <div className="cx-empty-matches">
              <p>
                No active rides matched those filters. Try increasing max detour
                or clearing the AC filter.
              </p>
              <Button
                variant="secondary"
                onClick={() => {
                  setMaxDetour(5.0);
                  setAcOnly(false);
                  setSortBy("score");
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            sortedMatches.map((match) => (
              <MatchCard
                key={match.trip_id}
                match={match}
                pickupName={pickup.name}
                dropoffName={dropoff.name}
                onRequest={() => onRequestRide(match)}
                requesting={requestingTripId === match.trip_id}
                requested={requestedTripIds.has(match.trip_id)}
              />
            ))
          )}
        </div>
        <aside className="sticky-map">
          <CampusMap
            pickup={pickup}
            dropoff={dropoff}
            onChangePickup={onChangePickup}
            onChangeDropoff={onChangeDropoff}
            interactive
          />
        </aside>
      </section>
    </main>
  );
}

function Trips({
  trips,
  offeredRides,
  rideRequests,
  openOffer,
  onManageRequests,
  onCancelTrip,
  onCompleteTrip,
  onRateTrip,
}: {
  trips: TripsListResponse | null;
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  openOffer: () => void;
  onManageRequests: () => void;
  onCancelTrip: (tripId: string) => void;
  onCompleteTrip: (tripId: string) => void;
  onRateTrip: (trip: TripTimelineItem) => void;
}) {
  const [tab, setTab] = useState<"upcoming" | "active" | "offered" | "completed">(
    "upcoming"
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const upcomingList = trips?.upcoming ?? [];
  const activeList = trips?.active ?? [];
  const completedList = trips?.completed ?? [];
  const visible =
    tab === "upcoming"
      ? upcomingList
      : tab === "active"
        ? activeList
        : completedList;

  const renderTripRow = (item: TripTimelineItem, idx: number) => {
    const dt = new Date(item.departure_at);
    const timeStr = dt.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const [clockPart, ampmPart] = timeStr.split(" ");
    const statusLabel = (item.request_status ?? item.status).toUpperCase();
    const isCompleted = item.status === "completed";
    const isRequested = item.request_status === "requested";

    return (
      <div key={item.id}>
        <div className="timeline-day">
          <span>
            {dt
              .toLocaleDateString("en-US", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })
              .toUpperCase()}
          </span>
          <i></i>
        </div>
        <article
          className={`trip-row ${idx === 0 && tab === "upcoming" ? "featured" : ""} ${
            isCompleted ? "completed" : ""
          }`}
        >
          <div className="trip-time">
            <strong>{clockPart}</strong>
            <span>{ampmPart}</span>
            <small>{item.role === "driver" ? "Driving" : "Riding"}</small>
          </div>
          <div className="trip-route">
            <div>
              <span></span>
              <i></i>
              <span></span>
            </div>
            <p>
              <strong>{item.origin_name}</strong>
              {item.origin_landmark && <small>{item.origin_landmark}</small>}
            </p>
            <Icon name="arrow" />
            <p>
              <strong>{item.destination_name}</strong>
              {item.destination_gate && <small>{item.destination_gate}</small>}
            </p>
          </div>

          {isCompleted ? (
            <div className="completed-impact">
              <span>
                <Icon name="leaf" size={16} />₹
                {formatInr(item.estimated_saving_inr)} saved
              </span>
              <span>{item.estimated_co2_kg} kg CO₂ avoided</span>
            </div>
          ) : (
            <div className="trip-people">
              <div className="avatar-stack">
                <span>{item.driver.initials}</span>
                {item.passengers.slice(0, 2).map((p) => (
                  <span key={p.id}>{p.initials}</span>
                ))}
              </div>
              <p>
                <strong>{item.driver.full_name.split(" ")[0]} is driving</strong>
                <small>
                  {item.passengers.length} passenger
                  {item.passengers.length === 1 ? "" : "s"} ·{" "}
                  {item.available_seats} seat
                  {item.available_seats === 1 ? "" : "s"} left
                </small>
              </p>
            </div>
          )}

          <div
            className={`trip-status ${isRequested ? "muted" : ""} ${
              isCompleted ? "done" : ""
            }`}
          >
            <span>{statusLabel}</span>
            <strong>
              {isCompleted
                ? `Shared with ${Math.max(1, item.passengers.length)} student(s)`
                : item.match_score
                  ? `${item.match_score}% matched`
                  : isRequested
                    ? "Awaiting response"
                    : `${item.available_seats} seats open`}
            </strong>
          </div>

          {item.role === "driver" && item.status === "upcoming" ? (
            <div style={{ display: "flex", gap: "6px" }}>
              <Button variant="text" onClick={onManageRequests}>
                Requests
              </Button>
              <Button variant="text" onClick={() => onCompleteTrip(item.id)}>
                Done
              </Button>
              <Button variant="secondary" onClick={() => onCancelTrip(item.id)}>
                Cancel
              </Button>
            </div>
          ) : isCompleted && item.role !== "driver" ? (
            <Button variant="secondary" onClick={() => onRateTrip(item)}>
              Rate Driver
            </Button>
          ) : (
            <button
              type="button"
              className="round-arrow"
              aria-label="Trip details"
              onClick={() =>
                setExpandedId((curr) => (curr === item.id ? null : item.id))
              }
            >
              <Icon name="chevron" />
            </button>
          )}
        </article>
        {expandedId === item.id && !isCompleted && (
          <div className="cx-trip-drawer-bar">
            <span>
              Route: <strong>{item.origin_name}</strong> to{" "}
              <strong>{item.destination_name}</strong> · {item.available_seats}{" "}
              seat(s) left
            </span>
            <button
              type="button"
              className="cx-cancel-trip-btn"
              onClick={() => onCancelTrip(item.id)}
            >
              Cancel Trip
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="page trips-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MY TRIPS</p>
          <h1>Your commute timeline.</h1>
          <p>Every planned, offered, active and completed shared journey.</p>
        </div>
        <Button icon="plus" onClick={openOffer}>
          Plan a Trip
        </Button>
      </div>
      <div className="tabs">
        <button
          type="button"
          className={tab === "upcoming" ? "active" : ""}
          onClick={() => setTab("upcoming")}
        >
          Upcoming <span>{upcomingList.length}</span>
        </button>
        <button
          type="button"
          className={tab === "active" ? "active" : ""}
          onClick={() => setTab("active")}
        >
          Active {activeList.length > 0 && <span>{activeList.length}</span>}
        </button>
        <button
          type="button"
          className={tab === "offered" ? "active" : ""}
          onClick={() => setTab("offered")}
        >
          Offered Rides <span>{offeredRides.length}</span>
        </button>
        <button
          type="button"
          className={tab === "completed" ? "active" : ""}
          onClick={() => setTab("completed")}
        >
          Completed <span>{completedList.length}</span>
        </button>
      </div>

      {tab === "offered" ? (
        <section className="timeline">
          <div className="timeline-day">
            <span>HOSTED BY YOU</span>
            <i></i>
          </div>
          {offeredRides.map((ride) => {
            const filled = getFilledSeats(ride.id, rideRequests);
            const open = Math.max(0, ride.totalSeats - filled);
            const pendingCount = rideRequests.filter(
              (r) => r.rideId === ride.id && r.status === "pending"
            ).length;
            const acceptedRiders = rideRequests.filter(
              (r) => r.rideId === ride.id && r.status === "accepted"
            );

            return (
              <article key={ride.id} className="trip-row featured">
                <div className="trip-time">
                  <strong>{ride.departureTime.split(" ")[0]}</strong>
                  <span>{ride.departureTime.split(" ")[1] ?? "AM"}</span>
                  <small>{ride.dateLabel}</small>
                </div>
                <div className="trip-route">
                  <div>
                    <span></span>
                    <i></i>
                    <span></span>
                  </div>
                  <p>
                    <strong>{ride.origin}</strong>
                    <small>{ride.originDetail}</small>
                  </p>
                  <Icon name="arrow" />
                  <p>
                    <strong>{ride.destination}</strong>
                    <small>{ride.destinationDetail}</small>
                  </p>
                </div>
                <div className="trip-people">
                  <div className="avatar-stack">
                    {acceptedRiders.length > 0 ? (
                      acceptedRiders.map((rider) => (
                        <span key={rider.id}>{rider.requesterInitials}</span>
                      ))
                    ) : (
                      <span>0</span>
                    )}
                  </div>
                  <p>
                    <strong>You are driving ({ride.vehicleType})</strong>
                    <small>
                      {filled} confirmed · {open} seats left
                    </small>
                  </p>
                </div>
                <div className={`trip-status ${pendingCount > 0 ? "muted" : ""}`}>
                  <span>
                    {ride.paused
                      ? "PAUSED"
                      : pendingCount > 0
                        ? `${pendingCount} PENDING`
                        : "ACTIVE"}
                  </span>
                  <strong>
                    {pendingCount > 0
                      ? "Needs review"
                      : `${open} seats open`}
                  </strong>
                </div>
                <button
                  type="button"
                  className="round-arrow"
                  onClick={onManageRequests}
                  aria-label="Manage ride requests"
                >
                  <Icon name="chevron" />
                </button>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="timeline">
          {visible.length === 0 ? (
            <div className="cx-empty-matches">
              <p>
                No {tab} trips right now. Offer or request a ride to fill your
                timeline.
              </p>
              <Button onClick={openOffer}>Offer or Plan a Trip</Button>
            </div>
          ) : (
            visible.map((item, idx) => renderTripRow(item, idx))
          )}
        </section>
      )}
    </main>
  );
}

function Impact({
  impact,
  community,
}: {
  impact: ImpactSummaryOut | null;
  community: CommunityImpactOut | null;
}) {
  const totalSaved = impact ? formatInr(impact.total_saved_inr) : "1,240";
  const monthDelta = impact?.month_delta_pct ?? 18;
  const thisWeek = impact ? formatInr(impact.this_week_saved_inr) : "326";
  const series = impact?.weekly_series ?? [
    { label: "W1", amount_inr: 95, height_pct: 38 },
    { label: "W2", amount_inr: 135, height_pct: 55 },
    { label: "W3", amount_inr: 118, height_pct: 48 },
    { label: "W4", amount_inr: 175, height_pct: 71 },
    { label: "W5", amount_inr: 148, height_pct: 60 },
    { label: "W6", amount_inr: 192, height_pct: 78 },
    { label: "W7", amount_inr: 168, height_pct: 68 },
    { label: "W8", amount_inr: 209, height_pct: 92 },
  ];

  return (
    <main className="page impact-page">
      <div className="impact-hero">
        <div>
          <p className="eyebrow">YOUR IMPACT · THIS MONTH</p>
          <h1>
            Your commute is making
            <br />a difference.
          </h1>
          <p>
            Every shared route reduces cost, traffic and unnecessary emissions.
          </p>
        </div>
        <div className="big-saving">
          <small>TOTAL SAVED</small>
          <strong>
            <sup>₹</sup>
            {totalSaved}
          </strong>
          <span>
            <i>+{monthDelta}%</i> from last month
          </span>
        </div>
      </div>

      <section className="impact-grid">
        <div className="chart-panel">
          <div className="panel-heading">
            <div>
              <span>WEEKLY SAVINGS</span>
              <strong>
                ₹{thisWeek} <small>this week</small>
              </strong>
            </div>
            <button type="button">
              Last {series.length} weeks <Icon name="chevron" size={14} />
            </button>
          </div>
          <div className="bar-chart">
            {series.map((pt, i) => (
              <div key={pt.label}>
                <span
                  style={{ height: `${pt.height_pct}%` }}
                  className={i === series.length - 1 ? "active" : ""}
                >
                  {i === series.length - 1 && (
                    <b>₹{formatInr(pt.amount_inr)}</b>
                  )}
                </span>
                <small>{pt.label}</small>
              </div>
            ))}
          </div>
        </div>

        <div className="impact-totals">
          <div>
            <span className="metric-icon">
              <Icon name="route" />
            </span>
            <strong>{impact?.shared_trips_total ?? 18}</strong>
            <p>shared trips</p>
            <small>{impact?.shared_trips_month ?? 6} this month</small>
          </div>
          <div>
            <span className="metric-icon">
              <Icon name="leaf" />
            </span>
            <strong>{impact?.co2_avoided_kg ?? 42} kg</strong>
            <p>CO₂ avoided</p>
            <small>≈ {impact?.planted_trees_equiv ?? 2} planted trees</small>
          </div>
          <div>
            <span className="metric-icon">
              <Icon name="users" />
            </span>
            <strong>{impact?.shared_seats_total ?? 27}</strong>
            <p>shared seats</p>
            <small>{impact?.seat_utilization_pct ?? 72}% utilization</small>
          </div>
        </div>

        <div className="distance-story">
          <div className="orbit">
            <span>
              {Math.round(impact?.distance_avoided_km ?? 86)}
              <small>KM</small>
            </span>
            <i></i>
            <i></i>
            <i></i>
          </div>
          <div>
            <p className="eyebrow">THIS MONTH</p>
            <h2>
              You avoided approximately{" "}
              {Math.round(impact?.distance_avoided_km ?? 86)} km of unnecessary
              vehicle travel.
            </h2>
            <p>
              That’s roughly the distance from Palampur to Mandi—removed from
              the road through better seat sharing.
            </p>
          </div>
        </div>

        <div className="community-panel">
          <div>
            <p className="eyebrow">
              {(community?.campus_name ?? "RBU")
                .replace(" Campus", "")
                .toUpperCase()}{" "}
              COMMUNITY
            </p>
            <h2>Together, students are travelling smarter.</h2>
          </div>
          <div className="community-stats">
            <span>
              <strong>₹{formatInr(community?.total_saved_inr ?? 1240)}</strong>
              <small>total saved</small>
            </span>
            <span>
              <strong>{community?.shared_trips ?? 8}</strong>
              <small>shared trips</small>
            </span>
            <span>
              <strong>{community?.co2_avoided_kg ?? 42} kg</strong>
              <small>CO₂ avoided</small>
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}

function OfferDrawer({
  close,
  user,
  onGoVerify,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  onPublish,
}: {
  close: () => void;
  user: UserOut;
  onGoVerify: () => void;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  onPublish: (payload: {
    origin_name: string;
    origin_landmark: string;
    destination_name: string;
    destination_gate: string;
    departure_at: string;
    vehicle_type: "car" | "bike";
    total_seats: number;
    max_detour_km: number;
    pickup_flexibility_min: number;
    has_ac: boolean;
  }) => Promise<void>;
}) {
  const [step, setStep] = useState(1);
  const [dateStr, setDateStr] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [timeStr, setTimeStr] = useState("08:00");
  const [vehicleType, setVehicleType] = useState<"car" | "bike">("car");
  const [seats, setSeats] = useState(2);
  const [maxDetour, setMaxDetour] = useState(2);
  const [flexibility, setFlexibility] = useState(10);
  const [hasAc, setHasAc] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const handleVehicleSelect = (type: "car" | "bike") => {
    setVehicleType(type);
    if (type === "bike") {
      setSeats(1);
      setHasAc(false);
    } else if (seats < 1 || seats > 4) {
      setSeats(2);
    }
  };

  const handlePublish = async () => {
    setSubmitting(true);
    try {
      const departureIso = new Date(`${dateStr}T${timeStr}:00`).toISOString();
      await onPublish({
        origin_name: pickup.name,
        origin_landmark: pickup.subtitle,
        destination_name: dropoff.name,
        destination_gate: dropoff.subtitle,
        departure_at: departureIso,
        vehicle_type: vehicleType,
        total_seats: seats,
        max_detour_km: maxDetour,
        pickup_flexibility_min: flexibility,
        has_ac: hasAc,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const maxAllowedSeats = vehicleType === "bike" ? 1 : 4;
  const driverBlockedReason = user.is_banned
    ? "Your driver account has been permanently banned by an administrator."
    : user.is_suspended
      ? "Your driver account is currently suspended pending admin review."
      : user.driver_verification_status !== "verified"
        ? "Only verified drivers can offer rides. Submit your driving licence and vehicle details for admin verification."
        : null;

  return (
    <div className="overlay" onMouseDown={close}>
      <aside className="drawer" onMouseDown={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span>OFFER A RIDE</span>
            <strong>Register your commute</strong>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={close}
            aria-label="Close drawer"
          >
            <Icon name="close" />
          </button>
        </div>
        {driverBlockedReason ? (
          <div className="drawer-body" style={{ display: "grid", placeItems: "center" }}>
            <div className="cx-empty-matches" style={{ maxWidth: "420px" }}>
              <p className="eyebrow">DRIVER VERIFICATION REQUIRED</p>
              <h2 style={{ marginBottom: "10px" }}>Verification needed to offer rides</h2>
              <p>{driverBlockedReason}</p>
              <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                <Button variant="secondary" onClick={close}>
                  Close
                </Button>
                {!user.is_banned && (
                  <Button
                    onClick={() => {
                      close();
                      onGoVerify();
                    }}
                  >
                    Go to Driver Verification
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
        <div className="stepper">
          {["Route", "Vehicle", "Preferences", "Review"].map((label, i) => (
            <div className={step >= i + 1 ? "active" : ""} key={label}>
              <span>{step > i + 1 ? "✓" : i + 1}</span>
              <small>{label}</small>
            </div>
          ))}
        </div>

        <div className="drawer-body">
          {step === 1 && (
            <>
              <p className="eyebrow">STEP 1 — ROUTE</p>
              <h2>Where are you driving?</h2>
              <div className="form-grid">
                <label>
                  <span>PICKUP</span>
                  <div>
                    <Icon name="pin" />
                    <LocationSearchInput
                      value={pickup}
                      onChange={onChangePickup}
                      placeholder="Type pickup..."
                      ariaLabel="Offer pickup"
                      compact
                    />
                  </div>
                </label>
                <label>
                  <span>DESTINATION</span>
                  <div>
                    <Icon name="pin" />
                    <LocationSearchInput
                      value={dropoff}
                      onChange={onChangeDropoff}
                      placeholder="Type destination..."
                      ariaLabel="Offer destination"
                      compact
                    />
                  </div>
                </label>
                <label>
                  <span>DATE</span>
                  <div>
                    <Icon name="calendar" />
                    <input
                      type="date"
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                    />
                  </div>
                </label>
                <label>
                  <span>DEPARTURE</span>
                  <div>
                    <Icon name="clock" />
                    <input
                      type="time"
                      value={timeStr}
                      onChange={(e) => setTimeStr(e.target.value)}
                    />
                  </div>
                </label>
              </div>
              <div className="drawer-map-box">
                <CampusMap
                  pickup={pickup}
                  dropoff={dropoff}
                  onChangePickup={onChangePickup}
                  onChangeDropoff={onChangeDropoff}
                  interactive
                  compact
                />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <p className="eyebrow">STEP 2 — VEHICLE</p>
              <h2>Tell us about your capacity.</h2>
              <div className="vehicle-choice">
                <button
                  type="button"
                  className={vehicleType === "car" ? "active" : ""}
                  onClick={() => handleVehicleSelect("car")}
                >
                  <Icon name="car" size={28} />
                  <strong>Car</strong>
                  <span>Up to 4 seats</span>
                </button>
                <button
                  type="button"
                  className={vehicleType === "bike" ? "active" : ""}
                  onClick={() => handleVehicleSelect("bike")}
                >
                  <Icon name="route" size={28} />
                  <strong>Bike</strong>
                  <span>1 passenger</span>
                </button>
              </div>
              <div className="seat-control">
                <div>
                  <span>AVAILABLE SEATS</span>
                  <strong>How many students can join?</strong>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setSeats((s) => Math.max(1, s - 1))}
                    aria-label="Decrease seats"
                  >
                    −
                  </button>
                  <strong>{seats}</strong>
                  <button
                    type="button"
                    onClick={() =>
                      setSeats((s) => Math.min(maxAllowedSeats, s + 1))
                    }
                    aria-label="Increase seats"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="seat-map">
                <span>
                  <i>D</i>Driver
                </span>
                {Array.from({ length: maxAllowedSeats }).map((_, idx) => (
                  <span key={idx} className={idx < seats ? "filled" : ""}>
                    <i></i>
                    {idx < seats ? "Open Seat" : "Reserved"}
                  </span>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <p className="eyebrow">STEP 3 — PREFERENCES</p>
              <h2>Set your ride preferences.</h2>
              <div className="preference-list">
                <div>
                  <span>
                    <b>Maximum detour</b>
                    <small>How far can you divert for pickup?</small>
                  </span>
                  <strong>{maxDetour} km</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.5"
                  value={maxDetour}
                  onChange={(e) => setMaxDetour(Number(e.target.value))}
                />
                <div>
                  <span>
                    <b>Pickup flexibility</b>
                    <small>Wait time around departure</small>
                  </span>
                  <strong>{flexibility} min</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="30"
                  step="5"
                  value={flexibility}
                  onChange={(e) => setFlexibility(Number(e.target.value))}
                />
                {vehicleType === "car" && (
                  <div>
                    <span>
                      <b>Air conditioning</b>
                      <small>Available during the ride</small>
                    </span>
                    <button
                      type="button"
                      aria-label="Toggle air conditioning"
                      className={`toggle ${hasAc ? "active" : ""}`}
                      onClick={() => setHasAc((v) => !v)}
                    >
                      <i></i>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <p className="eyebrow">STEP 4 — REVIEW</p>
              <h2>Your trip is ready to share.</h2>
              <div className="review-route">
                <div className="drawer-map-box flush">
                  <CampusMap
                    pickup={pickup}
                    dropoff={dropoff}
                    interactive={false}
                    compact
                  />
                </div>
                <div>
                  <span>
                    <small>ROUTE</small>
                    <strong>
                      {pickup.name} → {dropoff.name}
                    </strong>
                  </span>
                  <span>
                    <small>DEPARTURE</small>
                    <strong>
                      {dateStr} · {formatTime24To12(timeStr)}
                    </strong>
                  </span>
                  <span>
                    <small>CAPACITY</small>
                    <strong>
                      {seats} available {seats === 1 ? "seat" : "seats"}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="review-impact">
                <Icon name="leaf" />
                <span>
                  <strong>₹{seats * 42} potential passenger savings</strong>
                  <small>
                    This trip could avoid an estimated {(seats * 2.4).toFixed(1)}{" "}
                    kg CO₂.
                  </small>
                </span>
              </div>
            </>
          )}
        </div>

        <div className="drawer-footer">
          {step > 1 ? (
            <Button variant="text" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : (
            <span></span>
          )}
          <Button
            icon={step < 4 ? "arrow" : undefined}
            disabled={submitting}
            onClick={() =>
              step < 4 ? setStep(step + 1) : void handlePublish()
            }
          >
            {step < 4 ? "Continue" : submitting ? "Publishing..." : "Publish Trip"}
          </Button>
        </div>
          </>
        )}
      </aside>
    </div>
  );
}

function RebalanceModal({
  close,
  events,
  onAccept,
}: {
  close: () => void;
  events: RebalanceEventOut[];
  onAccept: (eventId: string, selectedTripId: string) => Promise<void>;
}) {
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [completedEvent, setCompletedEvent] =
    useState<RebalanceEventOut | null>(null);

  const pendingEvent =
    events.find((e) => e.status === "pending") ?? events[0] ?? null;

  const handleSelect = async (tripId: string) => {
    if (!pendingEvent) return;
    setAcceptingId(tripId);
    try {
      await onAccept(pendingEvent.id, tripId);
      const selected = pendingEvent.candidates.find(
        (c) => c.trip_id === tripId
      );
      setCompletedEvent({
        ...pendingEvent,
        selected_trip_id: tripId,
        reassigned_passengers: pendingEvent.reassigned_passengers + 1,
        status: "reassigned",
        candidates: selected ? [selected] : pendingEvent.candidates,
      });
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="overlay rebalance-overlay" onMouseDown={close}>
      <section
        className="rebalance-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn close-modal"
          onClick={close}
          aria-label="Close modal"
        >
          <Icon name="close" />
        </button>

        {!pendingEvent ? (
          <div className="success-state">
            <span className="success-icon">
              <Icon name="shield" size={34} />
            </span>
            <p className="eyebrow">ALL CAUGHT UP</p>
            <h2>No active trip disruptions.</h2>
            <p>
              If a driver cancels an upcoming commute, CommuteX will
              automatically find alternate seats here.
            </p>
            <Button onClick={close}>Back to Dashboard</Button>
          </div>
        ) : completedEvent || pendingEvent.status === "reassigned" ? (
          (() => {
            const shown = completedEvent ?? pendingEvent;
            const chosen =
              shown.candidates.find(
                (c) => c.trip_id === shown.selected_trip_id
              ) ?? shown.candidates[0];
            return (
              <div className="success-state">
                <span className="success-icon">
                  <Icon name="shield" size={34} />
                </span>
                <p className="eyebrow">TRIP SUCCESSFULLY REBALANCED</p>
                <h2>
                  You’re riding with{" "}
                  {chosen?.driver_name.split(" ")[0] ?? "your new driver"}.
                </h2>
                <p>
                  Your new trip departs at{" "}
                  {chosen?.departure_label ?? "08:05 AM"} with only a{" "}
                  {chosen?.detour_km ?? 1.0} km detour.
                </p>
                <div>
                  <span>
                    <strong>
                      {shown.reassigned_passengers} /{" "}
                      {shown.total_affected_passengers}
                    </strong>
                    <small>passengers reassigned</small>
                  </span>
                  <span>
                    <strong>{chosen?.match_score ?? 92}%</strong>
                    <small>new match score</small>
                  </span>
                </div>
                <Button onClick={close}>View Updated Trip</Button>
              </div>
            );
          })()
        ) : (
          <>
            <div className="disruption-label">
              <span>
                <Icon name="route" />
              </span>
              <div>
                <small>TRIP DISRUPTION</small>
                <strong>Your driver cancelled</strong>
              </div>
            </div>
            <h2>We’re rebalancing your commute.</h2>
            <p className="modal-sub">
              CommuteX found {pendingEvent.candidates.length} active trip
              {pendingEvent.candidates.length === 1 ? "" : "s"} with available
              capacity along your route.
            </p>
            <div className="rebalance-flow">
              {[
                "Cancelled trip",
                "Recalculate",
                "Find capacity",
                "Reassign",
              ].map((x, i) => (
                <div
                  className={i === 0 ? "warning" : i < 3 ? "active" : ""}
                  key={x}
                >
                  <span>{i === 0 ? "!" : i + 1}</span>
                  <small>{x}</small>
                  {i < 3 && <Icon name="arrow" size={15} />}
                </div>
              ))}
            </div>
            <div className="alternate-list">
              {pendingEvent.candidates.map((cand, idx) => (
                <article key={cand.trip_id}>
                  <div className={`avatar ${cand.avatar_tone}`}>
                    {cand.driver_initials}
                  </div>
                  <div>
                    <strong>{cand.driver_name.split(" ")[0]}’s Car</strong>
                    <span>
                      {cand.departure_label} · {cand.available_seats} seat
                      {cand.available_seats === 1 ? "" : "s"}
                    </span>
                  </div>
                  <MatchRing value={cand.match_score} small />
                  <span className="detour">
                    {cand.detour_km} km<small>detour</small>
                  </span>
                  <Button
                    variant={idx === 0 ? "primary" : "secondary"}
                    disabled={acceptingId === cand.trip_id}
                    onClick={() => void handleSelect(cand.trip_id)}
                  >
                    {acceptingId === cand.trip_id ? "Assigning..." : "Accept"}
                  </Button>
                </article>
              ))}
            </div>
            <p className="safe-note">
              <Icon name="shield" size={17} /> Your original payment and
              preferences will transfer automatically.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function Profile({
  user,
  onUpdate,
  onSignOut,
}: {
  user: UserOut;
  onUpdate: (payload: {
    full_name: string;
    home_area: string;
    campus_name: string;
  }) => Promise<void>;
  onSignOut: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(user.full_name);
  const [homeArea, setHomeArea] = useState(user.home_area);
  const [campusName, setCampusName] = useState(user.campus_name);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdate({
        full_name: fullName,
        home_area: homeArea,
        campus_name: campusName,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="page profile-page">
      <div className="empty-state">
        <span>
          <Icon name="user" size={32} />
        </span>
        <h1>{user.full_name}</h1>
        <p>
          Verified {user.campus_name.replace(" Campus", "")} student ·{" "}
          {user.home_area}
        </p>

        {editing ? (
          <form
            onSubmit={handleSave}
            style={{
              display: "grid",
              gap: "10px",
              maxWidth: "320px",
              margin: "16px auto 0",
              textAlign: "left",
            }}
          >
            <label style={{ fontSize: "12px" }}>
              FULL NAME
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #d4ddd7",
                  borderRadius: "8px",
                  marginTop: "4px",
                }}
              />
            </label>
            <label style={{ fontSize: "12px" }}>
              HOME AREA
              <input
                value={homeArea}
                onChange={(e) => setHomeArea(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #d4ddd7",
                  borderRadius: "8px",
                  marginTop: "4px",
                }}
              />
            </label>
            <label style={{ fontSize: "12px" }}>
              CAMPUS
              <input
                value={campusName}
                onChange={(e) => setCampusName(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #d4ddd7",
                  borderRadius: "8px",
                  marginTop: "4px",
                }}
              />
            </label>
            <div
              style={{
                display: "flex",
                gap: "8px",
                justifyContent: "center",
                marginTop: "6px",
              }}
            >
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Profile"}
              </Button>
              <Button variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div
            style={{
              display: "flex",
              gap: "10px",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <Button onClick={() => setEditing(true)}>Manage Profile</Button>
            <Button variant="secondary" onClick={onSignOut}>
              Sign Out
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState<UserOut | null>(null);
  const [backendConnected, setBackendConnected] = useState(true);
  const [authChecking, setAuthChecking] = useState(() =>
    Boolean(getStoredToken())
  );
  const [active, setActive] = useState(() => (isAdminPath() ? "admin" : "home"));
  const [offerOpen, setOfferOpen] = useState(false);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [feedbackTrip, setFeedbackTrip] = useState<TripTimelineItem | null>(null);
  const [toast, setToast] = useState("");
  const isAdmin = isAdminUser(user);

  const [dashboard, setDashboard] = useState<HomeDashboardOut | null>(null);
  const [matches, setMatches] = useState<MatchCardOut[]>(PREVIEW_MATCHES);
  const [trips, setTrips] = useState<TripsListResponse | null>(PREVIEW_TRIPS);
  const [rebalanceEvents, setRebalanceEvents] = useState<RebalanceEventOut[]>(
    PREVIEW_REBALANCE_EVENTS
  );
  const [impact, setImpact] = useState<ImpactSummaryOut | null>(null);
  const [community, setCommunity] = useState<CommunityImpactOut | null>(null);

  const [offeredRides, setOfferedRides] = useState<OfferedRide[]>(
    INITIAL_OFFERED_RIDES
  );
  const [rideRequests, setRideRequests] = useState<RideRequest[]>(
    INITIAL_RIDE_REQUESTS
  );
  const [pausedRideIds, setPausedRideIds] = useState<Set<string>>(new Set());

  const [pickup, setPickup] = useState<MapLocation>(PRESET_STOPS[0]);
  const [dropoff, setDropoff] = useState<MapLocation>(PRESET_STOPS[4]);
  const [searchTime, setSearchTime] = useState("08:00");
  const [acOnly, setAcOnly] = useState(false);
  const [maxDetour, setMaxDetour] = useState(5.0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [requestingTripId, setRequestingTripId] = useState<string | null>(null);
  const [requestedTripIds, setRequestedTripIds] = useState<Set<string>>(
    new Set()
  );

  const notify = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(""), 3200);
  };

  const refreshMatches = useCallback(
    async (
      originVal = pickup.name,
      destVal = dropoff.name,
      timeVal = searchTime,
      detourVal = maxDetour,
      acVal = acOnly
    ) => {
      if (!backendConnected) {
        notify(`Updated matches for ${originVal} → ${destVal}`);
        return;
      }
      setSearchLoading(true);
      try {
        const today = new Date().toISOString().slice(0, 10);
        const departureAt = new Date(`${today}T${timeVal}:00`).toISOString();
        const data = await api.searchMatches({
          origin: originVal,
          destination: destVal,
          departureAt,
          maxDetourKm: detourVal,
          acOnly: acVal,
        });
        setMatches(data);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not load matches");
      } finally {
        setSearchLoading(false);
      }
    },
    [backendConnected, pickup.name, dropoff.name, searchTime, maxDetour, acOnly]
  );

  const hydrateWorkspace = useCallback(
    async (loggedInUser: UserOut) => {
      const origin =
        loggedInUser.commute_preference?.default_origin ??
        loggedInUser.home_area;
      const dest =
        loggedInUser.commute_preference?.default_destination ??
        loggedInUser.campus_name;

      const [dashRes, matchesRes, tripsRes, incRes, rebRes, impRes, commRes] =
        await Promise.allSettled([
          api.getHomeDashboard(),
          api.searchMatches({ origin, destination: dest, maxDetourKm: 5.0 }),
          api.getMyTrips(),
          api.getIncomingRequests(),
          api.getRebalanceEvents(),
          api.getImpactSummary(8),
          api.getCommunityImpact(),
        ]);

      if (dashRes.status === "fulfilled") setDashboard(dashRes.value);
      if (matchesRes.status === "fulfilled") setMatches(matchesRes.value);
      if (tripsRes.status === "fulfilled") setTrips(tripsRes.value);
      if (
        incRes.status === "fulfilled" &&
        incRes.value.offered_rides.length > 0
      ) {
        const mapped = mapIncomingToUi(incRes.value, pausedRideIds);
        setOfferedRides(mapped.rides);
        setRideRequests(mapped.requests);
      }
      if (rebRes.status === "fulfilled") setRebalanceEvents(rebRes.value);
      if (impRes.status === "fulfilled") setImpact(impRes.value);
      if (commRes.status === "fulfilled") setCommunity(commRes.value);
    },
    [pausedRideIds]
  );

  useEffect(() => {
    let activeMount = true;
    (async () => {
      try {
        const redirectMethod = await completeRedirectSignIn().catch(() => null);
        if (redirectMethod && activeMount) {
          try {
            const synced = await api.syncSession();
            if (!activeMount) return;
            setBackendConnected(true);
            setUser(synced);
            await hydrateWorkspace(synced);
            notify(
              redirectMethod === "google"
                ? `Signed in as ${synced.full_name}`
                : `Signed in via Phone (${synced.full_name})`
            );
          } catch {
            if (!activeMount) return;
            setBackendConnected(false);
            setUser(PREVIEW_USER);
          }
          return;
        }

        const existingToken = await getFreshAuthToken();
        if (!existingToken) return;

        try {
          const u = await api.getMe();
          if (!activeMount) return;
          setBackendConnected(true);
          setUser(u);
          await hydrateWorkspace(u);
        } catch {
          if (!activeMount) return;
          if (existingToken.startsWith("dev:")) {
            setBackendConnected(false);
            setUser(PREVIEW_USER);
          } else {
            void logoutSession();
          }
        }
      } finally {
        if (activeMount) setAuthChecking(false);
      }
    })();

    return () => {
      activeMount = false;
    };
  }, [hydrateWorkspace]);

  const handleAuthenticate = async (method: "google" | "phone") => {
    try {
      const syncedUser = await api.syncSession();
      setBackendConnected(true);
      setUser(syncedUser);
      await hydrateWorkspace(syncedUser);
      notify(
        method === "google"
          ? `Signed in as ${syncedUser.full_name}`
          : `Signed in via Phone (${syncedUser.full_name})`
      );
    } catch {
      setBackendConnected(false);
      setUser(PREVIEW_USER);
      notify(
        method === "google"
          ? "Signed in with Google (Preview Mode)"
          : "Signed in with Phone Number (Preview Mode)"
      );
    }
  };

  const handleSignOut = async () => {
    await logoutSession();
    setUser(null);
    setDashboard(null);
    setTrips(PREVIEW_TRIPS);
    setMatches(PREVIEW_MATCHES);
    setRebalanceEvents(PREVIEW_REBALANCE_EVENTS);
  };

  const handleRequestRide = async (match: MatchCardOut) => {
    if (!backendConnected) {
      setRequestedTripIds((prev) => new Set(prev).add(match.trip_id));
      notify(`Ride request sent to ${match.driver.full_name}`);
      return;
    }
    setRequestingTripId(match.trip_id);
    try {
      await api.requestRide({
        trip_id: match.trip_id,
        pickup_name: pickup.name,
        dropoff_name: dropoff.name,
      });
      setRequestedTripIds((prev) => new Set(prev).add(match.trip_id));
      notify(`Ride request sent to ${match.driver.full_name}`);
      const updatedTrips = await api.getMyTrips();
      setTrips(updatedTrips);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not send ride request");
    } finally {
      setRequestingTripId(null);
    }
  };

  const handlePublishTrip = async (
    payload: Parameters<typeof api.createTrip>[0]
  ) => {
    if (!backendConnected) {
      const dt = new Date(payload.departure_at);
      const newRide: OfferedRide = {
        id: `ride-${Date.now()}`,
        origin: payload.origin_name,
        originDetail: payload.origin_landmark || "Custom Pickup",
        destination: payload.destination_name,
        destinationDetail: payload.destination_gate || "Main Gate",
        dateLabel: dt.toLocaleDateString("en-US", {
          weekday: "short",
          day: "numeric",
          month: "short",
        }),
        departureTime: dt.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }),
        vehicleType: payload.vehicle_type === "bike" ? "Bike" : "Car",
        totalSeats: payload.total_seats,
        maxDetourKm: payload.max_detour_km,
        pickupFlexibilityMin: payload.pickup_flexibility_min,
        airConditioned: payload.has_ac,
        paused: false,
      };
      setOfferedRides((prev) => [newRide, ...prev]);
      setOfferOpen(false);
      notify("Trip published — ready for student requests");
      return;
    }

    await api.createTrip(payload);
    setOfferOpen(false);
    notify("Trip published — matching students now");
    if (user) {
      await hydrateWorkspace(user);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;
    const ride = offeredRides.find((r) => r.id === target.rideId);
    if (ride?.paused) {
      notify("Reopen bookings on this ride before accepting passengers");
      return;
    }
    if (ride) {
      const remainingAfter =
        ride.totalSeats -
        getFilledSeats(ride.id, rideRequests) -
        target.seatsRequested;
      if (remainingAfter < 0) {
        notify("No seats left on this ride");
        return;
      }
    }

    if (!backendConnected) {
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "accepted" } : r))
      );
      notify(`Accepted ${target.requesterName}`);
      return;
    }

    try {
      await api.acceptRideRequest(requestId);
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "accepted" } : r))
      );
      notify(`Accepted ${target.requesterName}`);
      if (user) {
        const [tripsRes, incRes] = await Promise.allSettled([
          api.getMyTrips(),
          api.getIncomingRequests(),
        ]);
        if (tripsRes.status === "fulfilled") setTrips(tripsRes.value);
        if (
          incRes.status === "fulfilled" &&
          incRes.value.offered_rides.length > 0
        ) {
          const mapped = mapIncomingToUi(incRes.value, pausedRideIds);
          setOfferedRides(mapped.rides);
          setRideRequests(mapped.requests);
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not accept request");
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;

    if (!backendConnected) {
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "rejected" } : r))
      );
      notify(
        target.status === "accepted"
          ? `Removed ${target.requesterName} from this ride`
          : `Declined ${target.requesterName}'s request`
      );
      return;
    }

    try {
      await api.declineRideRequest(requestId);
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "rejected" } : r))
      );
      notify(`Declined ${target.requesterName}'s request`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not decline request");
    }
  };

  const handleResetRequestStatus = (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;
    setRideRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: "pending" } : r))
    );
    notify(`Moved ${target.requesterName}'s request back to pending`);
  };

  const handleToggleRidePaused = (rideId: string) => {
    const target = offeredRides.find((r) => r.id === rideId);
    if (!target) return;
    setPausedRideIds((prev) => {
      const next = new Set(prev);
      if (next.has(rideId)) next.delete(rideId);
      else next.add(rideId);
      return next;
    });
    setOfferedRides((prev) =>
      prev.map((r) => (r.id === rideId ? { ...r, paused: !r.paused } : r))
    );
    notify(
      target.paused
        ? `Reopened bookings for ${target.origin} → ${target.destination}`
        : `Paused bookings for ${target.origin} → ${target.destination}`
    );
  };

  const handleCancelTrip = async (tripId: string) => {
    if (!backendConnected) {
      setTrips((prev) =>
        prev
          ? {
              ...prev,
              upcoming: prev.upcoming.filter((t) => t.id !== tripId),
              active: prev.active.filter((t) => t.id !== tripId),
            }
          : prev
      );
      setRebalanceOpen(true);
      return;
    }
    try {
      const events = await api.cancelTrip(tripId);
      notify(
        events.length > 0
          ? `Trip cancelled — ${events.length} passenger(s) queued for rebalancing`
          : "Trip cancelled"
      );
      if (user) await hydrateWorkspace(user);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to cancel trip");
    }
  };

  const handleCompleteTrip = async (tripId: string) => {
    if (!backendConnected) {
      notify("Trip marked completed");
      return;
    }
    try {
      await api.completeTrip(tripId);
      notify("Trip marked completed — impact updated");
      if (user) await hydrateWorkspace(user);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to complete trip");
    }
  };

  const handleAcceptRebalance = async (
    eventId: string,
    selectedTripId: string
  ) => {
    if (!backendConnected) {
      setRebalanceEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                selected_trip_id: selectedTripId,
                reassigned_passengers: ev.reassigned_passengers + 1,
                status: "reassigned",
              }
            : ev
        )
      );
      notify("Reassigned to alternate ride");
      return;
    }
    await api.acceptRebalanceEvent(eventId, selectedTripId);
    notify("Reassigned to alternate ride");
    if (user) {
      await hydrateWorkspace(user);
    }
  };

  const handleUpdateProfile = async (payload: {
    full_name: string;
    email: string;
    phone: string;
    campus_name: string;
    home_area: string;
    department: string;
    academic_year: string;
    bio: string;
  }) => {
    if (!backendConnected) {
      const initials = payload.full_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
      setUser((prev) =>
        prev ? { ...prev, ...payload, initials: initials || prev.initials } : prev
      );
      notify("Profile updated");
      return;
    }
    const updated = await api.updateProfile(payload);
    setUser(updated);
    notify("Profile updated");
  };

  const handleSubmitFeedback = async (payload: {
    trip_id: string;
    rating: number;
    comment: string;
    is_negative_report: boolean;
    report_reason?: string;
  }) => {
    if (backendConnected) {
      await api.submitFeedback(payload);
    }
    notify("Feedback submitted — thank you for rating your ride");
  };

  useEffect(() => {
    const onPopState = () => {
      setActive(isAdminPath() ? "admin" : "home");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (authChecking || !user) return;
    if (active === "admin" && !isAdmin) {
      if (isAdminPath()) {
        window.history.replaceState(null, "", "/");
      }
      setActive("home");
      notify("Admin access is restricted to authorized accounts.");
    }
  }, [active, authChecking, isAdmin, user]);

  const navigateTo = useCallback((id: string) => {
    if (id === "admin") {
      if (!isAdmin) {
        if (isAdminPath()) {
          window.history.replaceState(null, "", "/");
        }
        setActive("home");
        return;
      }
      if (!isAdminPath()) {
        window.history.pushState(null, "", "/admin");
      }
      setActive("admin");
      return;
    }
    if (isAdminPath()) {
      window.history.pushState(null, "", "/");
    }
    setActive(id);
  }, [isAdmin]);

  const navigate = (id: string) => {
    if (id === "offer") setOfferOpen(true);
    else navigateTo(id);
  };

  if (authChecking) {
    return (
      <div className="app-shell">
        <main className="page profile-page">
          <div className="empty-state">
            <p>Connecting to CommuteX...</p>
          </div>
        </main>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticate={handleAuthenticate} />;
  }

  const pendingRequestsCount = rideRequests.filter(
    (r) => r.status === "pending"
  ).length;
  const hasUnread =
    (dashboard?.unread_notifications ?? 0) > 0 ||
    rebalanceEvents.some((e) => e.status === "pending");

  return (
    <div className="app-shell">
      <Header
        active={active}
        setActive={navigate}
        showRebalance={() => setRebalanceOpen(true)}
        user={user}
        hasUnread={hasUnread}
        pendingCount={pendingRequestsCount}
      />
      {active === "home" && (
        <Home
          setActive={navigateTo}
          openOffer={() => setOfferOpen(true)}
          dashboard={dashboard}
          user={user}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={searchTime}
          onChangeDepartureTime={setSearchTime}
          matches={matches}
          onRequestRide={(m) => void handleRequestRide(m)}
          requestingTripId={requestingTripId}
          requestedTripIds={requestedTripIds}
        />
      )}
      {active === "find" && (
        <FindRide
          matches={matches}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={searchTime}
          setDepartureTime={setSearchTime}
          acOnly={acOnly}
          setAcOnly={setAcOnly}
          maxDetour={maxDetour}
          setMaxDetour={setMaxDetour}
          onSearch={() => void refreshMatches()}
          onRequestRide={(m) => void handleRequestRide(m)}
          requestingTripId={requestingTripId}
          requestedTripIds={requestedTripIds}
          loading={searchLoading}
        />
      )}
      {active === "requests" && (
        <RideRequestsPage
          offeredRides={offeredRides}
          requests={rideRequests}
          onAccept={(id) => void handleAcceptRequest(id)}
          onReject={(id) => void handleRejectRequest(id)}
          onResetStatus={handleResetRequestStatus}
          onToggleRidePaused={handleToggleRidePaused}
          onOpenOffer={() => setOfferOpen(true)}
        />
      )}
      {active === "trips" && (
        <Trips
          trips={trips}
          offeredRides={offeredRides}
          rideRequests={rideRequests}
          openOffer={() => setOfferOpen(true)}
          onManageRequests={() => navigateTo("requests")}
          onCancelTrip={(id) => void handleCancelTrip(id)}
          onCompleteTrip={(id) => void handleCompleteTrip(id)}
          onRateTrip={(trip) => setFeedbackTrip(trip)}
        />
      )}
      {active === "impact" && <Impact impact={impact} community={community} />}
      {active === "admin" && isAdmin && (
        <AdminDashboard
          backendConnected={backendConnected}
          currentUser={user}
          onUserUpdated={setUser}
          onNotify={notify}
        />
      )}
      {active === "profile" && (
        <ProfileAndVerification
          user={user}
          backendConnected={backendConnected}
          onUpdateProfile={handleUpdateProfile}
          onUserUpdated={setUser}
          onNotify={notify}
          onSignOut={() => void handleSignOut()}
        />
      )}
      {offerOpen && (
        <OfferDrawer
          close={() => setOfferOpen(false)}
          user={user}
          onGoVerify={() => navigateTo("profile")}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          onPublish={handlePublishTrip}
        />
      )}
      {feedbackTrip && (
        <FeedbackModal
          trip={feedbackTrip}
          onClose={() => setFeedbackTrip(null)}
          onSubmit={handleSubmitFeedback}
        />
      )}
      {rebalanceOpen && (
        <RebalanceModal
          close={() => setRebalanceOpen(false)}
          events={rebalanceEvents}
          onAccept={handleAcceptRebalance}
        />
      )}
      {toast && (
        <div className="toast">
          <span>
            <Icon name="shield" size={18} />
          </span>
          <div>
            <strong>{toast}</strong>
            <small>We’ll notify you when there’s an update.</small>
          </div>
        </div>
      )}
    </div>
  );
}
