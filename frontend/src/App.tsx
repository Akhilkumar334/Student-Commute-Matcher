import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api/client";
import AuthScreen from "./components/AuthScreen";
import CampusMap, {
  PRESET_STOPS,
  haversineRoadKm,
  type MapLocation,
} from "./components/CampusMap";
import LocationSearchInput from "./components/LocationSearchInput";
import {
  ProviderDashboardSection,
  RideRequestsPage,
} from "./components/ProviderRequests";
import { Button, Icon, MatchRing, type IconName } from "./components/ui";
import { getStoredToken, logoutSession } from "./lib/firebase";
import type {
  HomeDashboardOut,
  IncomingRequestsResponse,
  MatchCardOut,
  RebalanceEventOut,
  TripsListResponse,
  TripTimelineItem,
  UserOut,
} from "./types/api";
import {
  INITIAL_OFFERED_RIDES,
  INITIAL_RIDE_REQUESTS,
  type OfferedRide,
  type RequestStatus,
  type RideRequest,
} from "./types/commute";

const DEMO_USER: UserOut = {
  id: "demo-user-1",
  firebase_uid: null,
  full_name: "Aditya Sharma",
  initials: "AS",
  email: "aditya@rbu.edu.in",
  phone: null,
  campus_name: "RBU Campus",
  home_area: "Palampur",
  is_verified: true,
  auth_provider: "preview",
  avatar_tone: "green",
  shared_trips_count: 18,
  commute_preference: null,
  vehicles: [],
};

const FALLBACK_MATCHES: MatchCardOut[] = [
  {
    trip_id: "demo-match-1",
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
    detour_km: 1.2,
    available_seats: 2,
    total_seats: 3,
    time_diff_minutes: 5,
    estimated_saving_inr: 42,
    explanation: "Routes overlap by 96% and departure times are 5 minutes apart.",
    vehicle_type: "car",
    has_ac: true,
  },
  {
    trip_id: "demo-match-2",
    driver: {
      id: "drv-2",
      full_name: "Neha Kapoor",
      initials: "NK",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "sand",
      shared_trips_count: 19,
    },
    origin_name: "Bus Stand",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "08:10 AM",
    match_score: 89,
    route_overlap_pct: 92,
    time_compatibility_pct: 86,
    detour_km: 0.8,
    available_seats: 1,
    total_seats: 3,
    time_diff_minutes: 10,
    estimated_saving_inr: 38,
    explanation: "Minimal 0.8 km detour along your morning corridor.",
    vehicle_type: "car",
    has_ac: true,
  },
  {
    trip_id: "demo-match-3",
    driver: {
      id: "drv-3",
      full_name: "Arjun Mehta",
      initials: "AM",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "blue",
      shared_trips_count: 31,
    },
    origin_name: "Bundla Tea Estate",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "07:50 AM",
    match_score: 84,
    route_overlap_pct: 88,
    time_compatibility_pct: 82,
    detour_km: 1.6,
    available_seats: 3,
    total_seats: 4,
    time_diff_minutes: 10,
    estimated_saving_inr: 35,
    explanation: "3 spare seats available along the RBU highway corridor.",
    vehicle_type: "car",
    has_ac: false,
  },
];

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
];

const DEPARTURE_SLOTS = ["07:45", "08:00", "08:15", "08:30", "09:00"];

function formatTime24To12(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = parseInt(hStr || "8", 10);
  const m = mStr || "00";
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${m} ${ampm}`;
}

function formatInr(val: string | number): string {
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num).toLocaleString("en-IN") : String(val);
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
  offeredRides,
  rideRequests,
  onAcceptRequest,
  onRejectRequest,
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
  onChangeDepartureTime: (time24: string) => void;
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  onAcceptRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
}) {
  const [editingTime, setEditingTime] = useState(false);

  const todayLabel = new Date()
    .toLocaleDateString("en-US", {
      weekday: "long",
      day: "numeric",
      month: "long",
    })
    .toUpperCase();

  return (
    <main className="page home-page">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{todayLabel}</p>
          <h1>Good morning, {dashboard?.greeting_name ?? user.full_name.split(" ")[0]}.</h1>
          <p>Type or select your pickup and drop-off on the map or below.</p>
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
                <strong>{formatTime24To12(departureTime)}</strong>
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

      <div style={{ marginTop: "32px" }}>
        <ProviderDashboardSection
          offeredRides={offeredRides}
          requests={rideRequests}
          onAccept={onAcceptRequest}
          onReject={onRejectRequest}
          onManageAll={() => setActive("requests")}
          onOpenOffer={openOffer}
        />
      </div>

      <section className="next-section">
        <div>
          <p className="eyebrow">HOW COMMUTEX WORKS</p>
          <h2>One route, shared intelligently.</h2>
        </div>
        <div className="process-line">
          {[
            ["01", "Plan", "Register your commute"],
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
  pickup,
  dropoff,
  onRequest,
  onViewRoute,
  requesting,
  requested,
}: {
  match: MatchCardOut;
  pickup: MapLocation;
  dropoff: MapLocation;
  onRequest: () => void;
  onViewRoute: () => void;
  requesting: boolean;
  requested: boolean;
}) {
  return (
    <article className="match-card">
      <div className="match-head">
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
            Verified {match.driver.campus_name.replace(" Campus", "")} Student{" "}
            <span>• {match.driver.shared_trips_count} shared trips</span>
          </p>
        </div>
        <MatchRing value={match.match_score} small />
      </div>
      <div className="mini-route">
        <span></span>
        <strong>{pickup.name}</strong>
        <i></i>
        <Icon name="car" size={17} />
        <i></i>
        <span></span>
        <strong>{dropoff.name}</strong>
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
          <strong>{match.detour_km.toFixed(1)} km</strong>
        </div>
        <div>
          <span>Seats</span>
          <strong>{match.available_seats} available</strong>
        </div>
      </div>
      <p className="why-match">
        <Icon name="spark" size={16} />
        <span>{match.explanation}</span>
      </p>
      <div className="match-footer">
        <span>
          <small>YOU SAVE</small>
          <strong>₹{formatInr(match.estimated_saving_inr)}</strong>
        </span>
        <div>
          <Button variant="text" onClick={onViewRoute}>
            View Route
          </Button>
          <Button
            onClick={onRequest}
            disabled={requesting || requested}
            variant={requested ? "secondary" : "primary"}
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
  onViewRoute,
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
  onViewRoute: (match: MatchCardOut) => void;
  requestingTripId: string | null;
  requestedTripIds: Set<string>;
  loading: boolean;
}) {
  const [showFilters, setShowFilters] = useState(false);

  const visibleMatches = useMemo(() => {
    return matches.filter(
      (m) => m.detour_km <= maxDetour && (!acOnly || m.has_ac)
    );
  }, [matches, maxDetour, acOnly]);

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
        {showFilters && (
          <div className="cx-filter-panel" style={{ marginTop: "14px" }}>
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
              <span>VEHICLE AIR CONDITIONING</span>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  checked={acOnly}
                  onChange={(e) => setAcOnly(e.target.checked)}
                />
                <span style={{ fontSize: "12px", color: "var(--ink)" }}>
                  AC vehicles only
                </span>
              </div>
            </label>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <Button variant="secondary" onClick={onSearch}>
                Apply
              </Button>
            </div>
          </div>
        )}
      </section>
      <section className="results-layout">
        <div className="results-list">
          <div className="results-title">
            <div>
              <h2>
                {visibleMatches.length} strong match
                {visibleMatches.length === 1 ? "" : "es"}
              </h2>
              <p>Sorted by best overall compatibility</p>
            </div>
            <button
              type="button"
              className="filter-btn"
              onClick={() => setShowFilters((s) => !s)}
            >
              Filters <span>{(acOnly ? 1 : 0) + (maxDetour < 5 ? 1 : 0)}</span>
            </button>
          </div>
          {visibleMatches.length === 0 ? (
            <div className="cx-empty-matches">
              <p>No matching rides found for these criteria yet.</p>
              <Button
                variant="secondary"
                onClick={() => {
                  setMaxDetour(5.0);
                  setAcOnly(false);
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            visibleMatches.map((match) => (
              <MatchCard
                key={match.trip_id}
                match={match}
                pickup={pickup}
                dropoff={dropoff}
                onRequest={() => onRequestRide(match)}
                onViewRoute={() => onViewRoute(match)}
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
  openOffer,
  onManageRequests,
  onCancelTrip,
  onCompleteTrip,
}: {
  trips: TripsListResponse | null;
  openOffer: () => void;
  onManageRequests: () => void;
  onCancelTrip: (tripId: string) => void;
  onCompleteTrip: (tripId: string) => void;
}) {
  const [tab, setTab] = useState<"upcoming" | "active" | "completed">("upcoming");

  const list: TripTimelineItem[] =
    tab === "upcoming"
      ? trips?.upcoming ?? []
      : tab === "active"
      ? trips?.active ?? []
      : trips?.completed ?? [];

  const formatTimeParts = (iso: string) => {
    const dt = new Date(iso);
    const str = dt.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const [hm, ampm] = str.split(" ");
    return { hm, ampm: ampm || "" };
  };

  return (
    <main className="page trips-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MY TRIPS</p>
          <h1>Your commute timeline.</h1>
          <p>Every planned, active and completed shared journey.</p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <Button variant="secondary" onClick={onManageRequests}>
            Manage Requests
          </Button>
          <Button icon="plus" onClick={openOffer}>
            Plan a Trip
          </Button>
        </div>
      </div>
      <div className="tabs">
        <button
          type="button"
          className={tab === "upcoming" ? "active" : ""}
          onClick={() => setTab("upcoming")}
        >
          Upcoming <span>{trips?.upcoming.length ?? 0}</span>
        </button>
        <button
          type="button"
          className={tab === "active" ? "active" : ""}
          onClick={() => setTab("active")}
        >
          Active <span>{trips?.active.length ?? 0}</span>
        </button>
        <button
          type="button"
          className={tab === "completed" ? "active" : ""}
          onClick={() => setTab("completed")}
        >
          Completed <span>{trips?.completed.length ?? 0}</span>
        </button>
      </div>
      <section className="timeline">
        {list.length === 0 ? (
          <div className="cx-empty-matches">
            <p>No {tab} trips right now.</p>
            <Button onClick={openOffer}>Offer a Ride</Button>
          </div>
        ) : (
          list.map((t) => {
            const { hm, ampm } = formatTimeParts(t.departure_at);
            const dayLabel = new Date(t.departure_at)
              .toLocaleDateString("en-US", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })
              .toUpperCase();
            const roleLabel =
              t.role === "driver"
                ? "Driving"
                : t.request_status === "requested"
                ? "Requested"
                : `${t.match_score ?? 94}% matched`;
            const statusClass =
              t.status === "completed"
                ? "done"
                : t.status === "cancelled" || t.request_status === "requested"
                ? "muted"
                : "";

            return (
              <div key={t.id}>
                <div className="timeline-day">
                  <span>{dayLabel}</span>
                  <i></i>
                </div>
                <article
                  className={`trip-row ${t.status === "scheduled" ? "featured" : ""} ${
                    t.status === "completed" ? "completed" : ""
                  }`}
                >
                  <div className="trip-time">
                    <strong>{hm}</strong>
                    <span>{ampm}</span>
                    <small>{roleLabel}</small>
                  </div>
                  <div className="trip-route">
                    <div>
                      <span></span>
                      <i></i>
                      <span></span>
                    </div>
                    <p>
                      <strong>{t.origin_name}</strong>
                      <small>{t.origin_landmark || "Pickup"}</small>
                    </p>
                    <Icon name="arrow" />
                    <p>
                      <strong>{t.destination_name}</strong>
                      <small>{t.destination_gate || "Dropoff"}</small>
                    </p>
                  </div>
                  {t.status === "completed" ? (
                    <div className="completed-impact">
                      <span>
                        <Icon name="leaf" size={16} />₹{formatInr(t.estimated_saving_inr)} saved
                      </span>
                      <span>{Number(t.estimated_co2_kg).toFixed(1)} kg CO₂ avoided</span>
                    </div>
                  ) : (
                    <div className="trip-people">
                      <div className="avatar-stack">
                        {[t.driver.initials, ...t.passengers.map((p) => p.initials)]
                          .slice(0, 3)
                          .map((ini, idx) => (
                            <span key={idx}>{ini}</span>
                          ))}
                      </div>
                      <p>
                        <strong>{t.driver.full_name}</strong>
                        <small>{t.available_seats} of {t.total_seats} seats left</small>
                      </p>
                    </div>
                  )}
                  <div className={`trip-status ${statusClass}`}>
                    <span>{t.status.toUpperCase()}</span>
                    <strong>{roleLabel}</strong>
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    {t.role === "driver" && (t.status === "scheduled" || t.status === "active") && (
                      <>
                        <button
                          type="button"
                          className="round-arrow"
                          title="Complete trip"
                          onClick={() => onCompleteTrip(t.id)}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          className="round-arrow"
                          title="Cancel trip"
                          onClick={() => onCancelTrip(t.id)}
                        >
                          ×
                        </button>
                      </>
                    )}
                    {t.role !== "driver" && (
                      <button type="button" className="round-arrow">
                        <Icon name="chevron" />
                      </button>
                    )}
                  </div>
                </article>
              </div>
            );
          })
        )}
      </section>
    </main>
  );
}

function OfferDrawer({
  close,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  onChangeDepartureTime,
  onPublish,
}: {
  close: () => void;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  onChangeDepartureTime: (time24: string) => void;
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
  const [dateStr, setDateStr] = useState(() => new Date().toISOString().slice(0, 10));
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
      const departureIso = new Date(`${dateStr}T${departureTime}:00`).toISOString();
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

  return (
    <div className="overlay" onMouseDown={close}>
      <aside className="drawer" onMouseDown={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span>OFFER A RIDE</span>
            <strong>Register your commute</strong>
          </div>
          <button type="button" className="icon-btn" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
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
                  <span>PICKUP AREA</span>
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
                      value={departureTime}
                      onChange={(e) => onChangeDepartureTime(e.target.value)}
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
                  >
                    −
                  </button>
                  <strong>{seats}</strong>
                  <button
                    type="button"
                    onClick={() => setSeats((s) => Math.min(maxAllowedSeats, s + 1))}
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
                    {idx < seats ? "Passenger" : "Unavailable"}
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
                <div>
                  <span>
                    <b>Air conditioning</b>
                    <small>Available during the ride</small>
                  </span>
                  <button
                    type="button"
                    className={`toggle ${hasAc ? "active" : ""}`}
                    onClick={() => setHasAc((a) => !a)}
                  >
                    <i></i>
                  </button>
                </div>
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
                      {dateStr} · {formatTime24To12(departureTime)}
                    </strong>
                  </span>
                  <span>
                    <small>CAPACITY</small>
                    <strong>
                      {seats} available seat{seats > 1 ? "s" : ""}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="review-impact">
                <Icon name="leaf" />
                <span>
                  <strong>₹{seats * 42} potential passenger savings</strong>
                  <small>
                    This trip could avoid an estimated {(seats * 2.4).toFixed(1)} kg CO₂.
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
            onClick={() => (step < 4 ? setStep(step + 1) : void handlePublish())}
          >
            {step < 4 ? "Continue" : submitting ? "Publishing..." : "Publish Trip"}
          </Button>
        </div>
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
  const [acceptedDriver, setAcceptedDriver] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pendingEvent = events.find((e) => e.status === "pending") ?? events[0];
  const candidates = pendingEvent?.candidates ?? [];

  const handleAcceptCandidate = async (tripId: string, driverName: string) => {
    if (!pendingEvent) {
      setAcceptedDriver(driverName);
      return;
    }
    setSubmitting(true);
    try {
      await onAccept(pendingEvent.id, tripId);
      setAcceptedDriver(driverName);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="overlay rebalance-overlay" onMouseDown={close}>
      <section className="rebalance-modal" onMouseDown={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn close-modal" onClick={close}>
          <Icon name="close" />
        </button>
        {!acceptedDriver ? (
          <>
            <div className="disruption-label">
              <span>
                <Icon name="route" />
              </span>
              <div>
                <small>TRIP DISRUPTION</small>
                <strong>
                  {pendingEvent ? "Your driver cancelled" : "No active disruptions"}
                </strong>
              </div>
            </div>
            <h2>
              {pendingEvent
                ? "We’re rebalancing your commute."
                : "All your trips are on track."}
            </h2>
            <p className="modal-sub">
              {pendingEvent
                ? `CommuteX found ${candidates.length} active trip${
                    candidates.length === 1 ? "" : "s"
                  } with available capacity along your route.`
                : "If a driver cancels a ride you booked, alternate verified rides will appear here automatically."}
            </p>
            {pendingEvent && (
              <>
                <div className="rebalance-flow">
                  {["Cancelled trip", "Recalculate", "Find capacity", "Reassign"].map(
                    (x, i) => (
                      <div
                        className={i === 0 ? "warning" : i < 3 ? "active" : ""}
                        key={x}
                      >
                        <span>{i === 0 ? "!" : i + 1}</span>
                        <small>{x}</small>
                        {i < 3 && <Icon name="arrow" size={15} />}
                      </div>
                    )
                  )}
                </div>
                <div className="alternate-list">
                  {candidates.map((cand, idx) => (
                    <article key={cand.trip_id}>
                      <div className={`avatar ${idx === 0 ? "green" : "blue"}`}>
                        {cand.driver_initials}
                      </div>
                      <div>
                        <strong>{cand.driver_name}</strong>
                        <span>
                          {cand.departure_label} · {cand.available_seats} seat
                          {cand.available_seats > 1 ? "s" : ""}
                        </span>
                      </div>
                      <MatchRing value={cand.match_score} small />
                      <span className="detour">
                        {cand.detour_km.toFixed(1)} km<small>detour</small>
                      </span>
                      <Button
                        variant={idx === 0 ? "primary" : "secondary"}
                        disabled={submitting}
                        onClick={() =>
                          void handleAcceptCandidate(cand.trip_id, cand.driver_name)
                        }
                      >
                        Accept
                      </Button>
                    </article>
                  ))}
                  {candidates.length === 0 && (
                    <p style={{ fontSize: "13px", color: "#5f7067" }}>
                      No alternate rides available right now. Try searching again on Find a Ride.
                    </p>
                  )}
                </div>
              </>
            )}
            <p className="safe-note">
              <Icon name="shield" size={17} /> Your original preferences will transfer automatically.
            </p>
          </>
        ) : (
          <div className="success-state">
            <span className="success-icon">
              <Icon name="shield" size={34} />
            </span>
            <p className="eyebrow">TRIP SUCCESSFULLY REBALANCED</p>
            <h2>You’re riding with {acceptedDriver}.</h2>
            <p>Your trip has been reassigned with minimal detour.</p>
            <Button onClick={close}>View Updated Trip</Button>
          </div>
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
          Verified {user.campus_name.replace(" Campus", "")} student · {user.home_area}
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
  const [authChecking, setAuthChecking] = useState(() => Boolean(getStoredToken()));
  const [active, setActive] = useState("home");
  const [offerOpen, setOfferOpen] = useState(false);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [toast, setToast] = useState("");

  const [dashboard, setDashboard] = useState<HomeDashboardOut | null>(null);
  const [matches, setMatches] = useState<MatchCardOut[]>(FALLBACK_MATCHES);
  const [trips, setTrips] = useState<TripsListResponse | null>(null);
  const [rebalanceEvents, setRebalanceEvents] = useState<RebalanceEventOut[]>([]);

  const [offeredRides, setOfferedRides] = useState<OfferedRide[]>(INITIAL_OFFERED_RIDES);
  const [rideRequests, setRideRequests] = useState<RideRequest[]>(INITIAL_RIDE_REQUESTS);
  const [pausedRideIds, setPausedRideIds] = useState<Set<string>>(new Set());

  const [pickup, setPickup] = useState<MapLocation>(PRESET_STOPS[0]);
  const [dropoff, setDropoff] = useState<MapLocation>(PRESET_STOPS[4]);
  const [searchTime, setSearchTime] = useState("08:00");
  const [acOnly, setAcOnly] = useState(false);
  const [maxDetour, setMaxDetour] = useState(5.0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [requestingTripId, setRequestingTripId] = useState<string | null>(null);
  const [requestedTripIds, setRequestedTripIds] = useState<Set<string>>(new Set());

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
        if (data.length > 0) {
          setMatches(data);
        } else {
          notify(`Updated matches for ${originVal} → ${destVal}`);
        }
      } catch {
        notify(`Showing matches for ${originVal} → ${destVal}`);
      } finally {
        setSearchLoading(false);
      }
    },
    [pickup.name, dropoff.name, searchTime, maxDetour, acOnly]
  );

  const hydrateWorkspace = useCallback(
    async (loggedInUser: UserOut) => {
      const origin =
        loggedInUser.commute_preference?.default_origin ?? loggedInUser.home_area;
      const dest =
        loggedInUser.commute_preference?.default_destination ?? loggedInUser.campus_name;

      const matchedPickup = PRESET_STOPS.find((s) => s.name === origin);
      if (matchedPickup) setPickup(matchedPickup);
      const matchedDropoff = PRESET_STOPS.find((s) => s.name === dest);
      if (matchedDropoff) setDropoff(matchedDropoff);

      const [dashRes, matchesRes, tripsRes, incRes, rebRes] = await Promise.allSettled([
        api.getHomeDashboard(),
        api.searchMatches({ origin, destination: dest, maxDetourKm: 5.0 }),
        api.getMyTrips(),
        api.getIncomingRequests(),
        api.getRebalanceEvents(),
      ]);

      if (dashRes.status === "fulfilled") setDashboard(dashRes.value);
      if (matchesRes.status === "fulfilled" && matchesRes.value.length > 0) {
        setMatches(matchesRes.value);
      }
      if (tripsRes.status === "fulfilled") setTrips(tripsRes.value);
      if (incRes.status === "fulfilled" && incRes.value.offered_rides.length > 0) {
        const mapped = mapIncomingToUi(incRes.value, pausedRideIds);
        setOfferedRides(mapped.rides);
        setRideRequests(mapped.requests);
      }
      if (rebRes.status === "fulfilled") setRebalanceEvents(rebRes.value);
    },
    [pausedRideIds]
  );

  useEffect(() => {
    const existingToken = getStoredToken();
    if (!existingToken) {
      setAuthChecking(false);
      return;
    }
    api
      .getMe()
      .then(async (u) => {
        setUser(u);
        await hydrateWorkspace(u);
      })
      .catch(() => {
        void logoutSession();
      })
      .finally(() => setAuthChecking(false));
  }, [hydrateWorkspace]);

  const handleAuthenticate = async (method: "google" | "phone") => {
    try {
      const syncedUser = await api.syncSession();
      setUser(syncedUser);
      await hydrateWorkspace(syncedUser);
      notify(
        method === "google"
          ? `Signed in as ${syncedUser.full_name}`
          : `Signed in via Phone (${syncedUser.full_name})`
      );
    } catch {
      setUser(DEMO_USER);
      notify(
        method === "google"
          ? "Signed in with Google (Preview)"
          : "Signed in with Phone Number (Preview)"
      );
    }
  };

  const handleSignOut = async () => {
    await logoutSession();
    setUser(null);
    setDashboard(null);
    setTrips(null);
    setMatches(FALLBACK_MATCHES);
    setRebalanceEvents([]);
  };

  const handleRequestRide = async (match: MatchCardOut) => {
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
    } catch {
      setRequestedTripIds((prev) => new Set(prev).add(match.trip_id));
      notify(`Ride request sent to ${match.driver.full_name}`);
    } finally {
      setRequestingTripId(null);
    }
  };

  const handlePublishTrip = async (
    payload: Parameters<typeof api.createTrip>[0]
  ) => {
    try {
      await api.createTrip(payload);
      if (user) await hydrateWorkspace(user);
    } catch {
      setOfferedRides((prev) => [
        {
          id: `offer-${Date.now()}`,
          origin: payload.origin_name,
          originDetail: payload.origin_landmark,
          destination: payload.destination_name,
          destinationDetail: payload.destination_gate,
          dateLabel: "Today",
          departureTime: formatTime24To12(searchTime),
          vehicleType: payload.vehicle_type === "bike" ? "Bike" : "Car",
          totalSeats: payload.total_seats,
          maxDetourKm: payload.max_detour_km,
          pickupFlexibilityMin: payload.pickup_flexibility_min,
          airConditioned: payload.has_ac,
          paused: false,
        },
        ...prev,
      ]);
    }
    setOfferOpen(false);
    notify("Trip published — matching students now");
  };

  const handleAcceptRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    try {
      await api.acceptRideRequest(requestId);
    } catch {
      // Allow local preview fallback
    }
    setRideRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: "accepted" } : r))
    );
    notify(`Accepted ${target?.requesterName ?? "student"}`);
  };

  const handleRejectRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    try {
      await api.declineRideRequest(requestId);
    } catch {
      // Allow local preview fallback
    }
    setRideRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: "rejected" } : r))
    );
    notify(`Declined ${target?.requesterName ?? "student"}'s request`);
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
    try {
      const events = await api.cancelTrip(tripId);
      notify(
        events.length > 0
          ? `Trip cancelled — ${events.length} passenger(s) queued for rebalancing`
          : "Trip cancelled"
      );
      if (user) await hydrateWorkspace(user);
    } catch {
      notify("Trip cancelled");
    }
  };

  const handleCompleteTrip = async (tripId: string) => {
    try {
      await api.completeTrip(tripId);
      notify("Trip marked completed");
      if (user) await hydrateWorkspace(user);
    } catch {
      notify("Trip marked completed");
    }
  };

  const handleAcceptRebalance = async (eventId: string, selectedTripId: string) => {
    try {
      await api.acceptRebalanceEvent(eventId, selectedTripId);
      if (user) await hydrateWorkspace(user);
    } catch {
      // Allow local preview fallback
    }
    notify("Reassigned to alternate ride");
  };

  const handleUpdateProfile = async (payload: {
    full_name: string;
    home_area: string;
    campus_name: string;
  }) => {
    try {
      const updated = await api.updateProfile(payload);
      setUser(updated);
    } catch {
      setUser((prev) =>
        prev
          ? {
              ...prev,
              full_name: payload.full_name,
              home_area: payload.home_area,
              campus_name: payload.campus_name,
            }
          : prev
      );
    }
    notify("Profile updated");
  };

  const navigate = (id: string) => {
    if (id === "offer") setOfferOpen(true);
    else setActive(id);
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
          setActive={setActive}
          openOffer={() => setOfferOpen(true)}
          dashboard={dashboard}
          user={user}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={searchTime}
          onChangeDepartureTime={setSearchTime}
          offeredRides={offeredRides}
          rideRequests={rideRequests}
          onAcceptRequest={(id) => void handleAcceptRequest(id)}
          onRejectRequest={(id) => void handleRejectRequest(id)}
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
          onViewRoute={(m) =>
            notify(
              `${m.driver.full_name}: ${pickup.name} → ${dropoff.name} (${m.detour_km.toFixed(1)} km detour)`
            )
          }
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
          openOffer={() => setOfferOpen(true)}
          onManageRequests={() => setActive("requests")}
          onCancelTrip={(id) => void handleCancelTrip(id)}
          onCompleteTrip={(id) => void handleCompleteTrip(id)}
        />
      )}
      {active === "profile" && (
        <Profile
          user={user}
          onUpdate={handleUpdateProfile}
          onSignOut={() => void handleSignOut()}
        />
      )}
      {offerOpen && (
        <OfferDrawer
          close={() => setOfferOpen(false)}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={searchTime}
          onChangeDepartureTime={setSearchTime}
          onPublish={handlePublishTrip}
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
