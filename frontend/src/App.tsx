import { useMemo, useState } from "react";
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
import {
  getFilledSeats,
  INITIAL_OFFERED_RIDES,
  INITIAL_RIDE_REQUESTS,
  type OfferedRide,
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

const DEPARTURE_SLOTS = [
  "07:45 AM",
  "08:00 AM",
  "08:15 AM",
  "08:30 AM",
  "09:00 AM",
];
const DATE_OPTIONS = ["Today", "Tomorrow", "Wed, 20 Mar"];

interface TripItem {
  id: string;
  dayLabel: string;
  time: string;
  ampm: string;
  subTime: string;
  from: string;
  fromSub: string;
  to: string;
  toSub: string;
  driver: string;
  avatars: string[];
  meta: string;
  status: "CONFIRMED" | "REQUESTED" | "COMPLETED" | "OFFERED";
  statusNote: string;
  tab: "upcoming" | "active" | "completed";
  featured?: boolean;
  savedText?: string;
  co2Text?: string;
}

const INITIAL_TRIPS: TripItem[] = [
  {
    id: "tr-1",
    dayLabel: "TODAY",
    time: "08:00",
    ampm: "AM",
    subTime: "in 42 min",
    from: "Palampur",
    fromSub: "Neugal Cafe pickup",
    to: "RBU Campus",
    toSub: "Main Gate",
    driver: "Aman is driving",
    avatars: ["AS", "RK", "+1"],
    meta: "2 passengers · 1 seat left",
    status: "CONFIRMED",
    statusNote: "94% matched",
    tab: "upcoming",
    featured: true,
  },
  {
    id: "tr-2",
    dayLabel: "WED, 20 MAR",
    time: "08:10",
    ampm: "AM",
    subTime: "Scheduled",
    from: "Bus Stand",
    fromSub: "Palampur Central",
    to: "RBU North Gate",
    toSub: "Academic Block",
    driver: "Neha is driving",
    avatars: ["NK"],
    meta: "1 passenger · 2 seats left",
    status: "REQUESTED",
    statusNote: "Awaiting response",
    tab: "upcoming",
  },
  {
    id: "tr-3",
    dayLabel: "IN PROGRESS",
    time: "08:05",
    ampm: "AM",
    subTime: "En route",
    from: "Bundla Tea Estate",
    fromSub: "Mid-route Stop",
    to: "RBU Campus",
    toSub: "Main Gate",
    driver: "Arjun is driving",
    avatars: ["AM", "AS"],
    meta: "Arriving in 14 min",
    status: "CONFIRMED",
    statusNote: "Live tracking",
    tab: "active",
    featured: true,
  },
  {
    id: "tr-4",
    dayLabel: "LAST WEEK",
    time: "07:55",
    ampm: "AM",
    subTime: "14 Mar",
    from: "Palampur",
    fromSub: "Near Neugal Cafe",
    to: "RBU Campus",
    toSub: "Main Gate",
    driver: "Shared with 2 students",
    avatars: ["AS", "NK"],
    meta: "Completed on time",
    status: "COMPLETED",
    statusNote: "Shared with 2 students",
    tab: "completed",
    savedText: "₹42 saved",
    co2Text: "2.4 kg CO₂ avoided",
  },
];

function Header({
  active,
  setActive,
  showRebalance,
  userName,
  pendingCount,
}: {
  active: string;
  setActive: (id: string) => void;
  showRebalance: () => void;
  userName: string;
  pendingCount: number;
}) {
  const initials = userName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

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
            title="View trip disruption rebalance demo"
          >
            <Icon name="bell" />
            <span></span>
          </button>
          <button
            type="button"
            className="profile-btn"
            onClick={() => setActive("profile")}
            aria-label="Profile"
          >
            <span>{initials}</span>
            <div>
              <b>{userName.split(" ")[0]}</b>
              <small>RBU Student</small>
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

function ImpactStrip() {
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
        <strong>₹42</strong>
        <span>saved today</span>
      </div>
      <div className="impact-stat">
        <strong>2.4 kg</strong>
        <span>CO₂ avoided</span>
      </div>
      <div className="impact-stat">
        <strong>1</strong>
        <span>shared seat</span>
      </div>
      <div className="impact-note">
        <Icon name="spark" size={18} />
        <span>You’re in the top 18% of campus commuters this month</span>
      </div>
    </section>
  );
}

function Home({
  setActive,
  openOffer,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  onChangeDepartureTime,
  userName,
  offeredRides,
  rideRequests,
  onAcceptRequest,
  onRejectRequest,
}: {
  setActive: (id: string) => void;
  openOffer: () => void;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  onChangeDepartureTime: (t: string) => void;
  userName: string;
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  onAcceptRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
}) {
  const [editingTime, setEditingTime] = useState(false);

  return (
    <main className="page home-page">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">MONDAY, 18 MARCH</p>
          <h1>Good morning, {userName.split(" ")[0]}.</h1>
          <p>Select your pickup and drop-off on the map or below.</p>
        </div>
        <div className="trust-note">
          <Icon name="shield" size={18} />
          <span>
            <b>Verified network</b>
            <small>RBU students only</small>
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
                <strong>{departureTime}</strong>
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
                      {slot}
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

      <ImpactStrip />

      <ProviderDashboardSection
        offeredRides={offeredRides}
        requests={rideRequests}
        onAccept={onAcceptRequest}
        onReject={onRejectRequest}
        onManageAll={() => setActive("requests")}
        onOpenOffer={openOffer}
      />

      <section className="next-section">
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

const BASE_MATCHES = [
  {
    id: "m-1",
    name: "Aman Sharma",
    initials: "AS",
    score: 94,
    time: "08:05 AM",
    overlap: 96,
    compatibility: 91,
    detourKm: 1.2,
    seats: 2,
    saving: 42,
    tone: "green",
  },
  {
    id: "m-2",
    name: "Neha Kapoor",
    initials: "NK",
    score: 89,
    time: "08:10 AM",
    overlap: 92,
    compatibility: 86,
    detourKm: 0.8,
    seats: 1,
    saving: 38,
    tone: "sand",
  },
  {
    id: "m-3",
    name: "Arjun Mehta",
    initials: "AM",
    score: 84,
    time: "07:50 AM",
    overlap: 88,
    compatibility: 82,
    detourKm: 1.6,
    seats: 3,
    saving: 35,
    tone: "blue",
  },
];

function MatchCard({
  match,
  pickup,
  dropoff,
  requested,
  onRequest,
  onViewRoute,
}: {
  match: (typeof BASE_MATCHES)[0];
  pickup: MapLocation;
  dropoff: MapLocation;
  requested: boolean;
  onRequest: () => void;
  onViewRoute: () => void;
}) {
  return (
    <article className="match-card">
      <div className="match-head">
        <div className={`avatar ${match.tone}`}>
          {match.initials}
          <span>
            <Icon name="shield" size={10} />
          </span>
        </div>
        <div className="person">
          <h3>{match.name}</h3>
          <p>
            Verified RBU Student <span>• 24 shared trips</span>
          </p>
        </div>
        <MatchRing value={match.score} small />
      </div>
      <div className="mini-route">
        <span></span>
        <strong>{pickup.name}</strong>
        <i></i>
        <Icon name="car" size={17} />
        <i></i>
        <span></span>
        <strong>{dropoff.name}</strong>
        <b>{match.time}</b>
      </div>
      <div className="match-metrics">
        <div>
          <span>Route overlap</span>
          <strong>{match.overlap}%</strong>
          <i>
            <em style={{ width: `${match.overlap}%` }}></em>
          </i>
        </div>
        <div>
          <span>Time compatibility</span>
          <strong>{match.compatibility}%</strong>
          <i>
            <em style={{ width: `${match.compatibility}%` }}></em>
          </i>
        </div>
        <div>
          <span>Detour</span>
          <strong>{match.detourKm} km</strong>
        </div>
        <div>
          <span>Seats</span>
          <strong>{match.seats} available</strong>
        </div>
      </div>
      <p className="why-match">
        <Icon name="spark" size={16} />
        <span>
          Recommended because your routes overlap by <b>{match.overlap}%</b>{" "}
          with only {match.detourKm} km detour.
        </span>
      </p>
      <div className="match-footer">
        <span>
          <small>YOU SAVE</small>
          <strong>₹{match.saving}</strong>
        </span>
        <div>
          <Button variant="text" onClick={onViewRoute}>
            View Route
          </Button>
          <Button
            variant={requested ? "secondary" : "primary"}
            icon={requested ? "check" : undefined}
            onClick={onRequest}
            disabled={requested}
          >
            {requested ? "Requested" : "Request Ride"}
          </Button>
        </div>
      </div>
    </article>
  );
}

function FindRide({
  showToast,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  onChangeDepartureTime,
  requestedIds,
  onRequestMatch,
}: {
  showToast: (msg: string) => void;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  onChangeDepartureTime: (t: string) => void;
  requestedIds: string[];
  onRequestMatch: (match: (typeof BASE_MATCHES)[0]) => void;
}) {
  const [dateValue, setDateValue] = useState(DATE_OPTIONS[0]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [maxDetourFilter, setMaxDetourFilter] = useState(2.0);
  const [minSeatsFilter, setMinSeatsFilter] = useState(1);
  const [sortBy, setSortBy] = useState<"score" | "detour" | "saving">("score");

  const filteredMatches = useMemo(() => {
    return BASE_MATCHES.filter(
      (m) => m.detourKm <= maxDetourFilter && m.seats >= minSeatsFilter
    ).sort((a, b) => {
      if (sortBy === "detour") return a.detourKm - b.detourKm;
      if (sortBy === "saving") return b.saving - a.saving;
      return b.score - a.score;
    });
  }, [maxDetourFilter, minSeatsFilter, sortBy]);

  const activeFilterCount =
    (maxDetourFilter < 2.0 ? 1 : 0) +
    (minSeatsFilter > 1 ? 1 : 0) +
    (sortBy !== "score" ? 1 : 0);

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
              <select
                aria-label="Date"
                className="cx-inline-select small"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
              >
                {DATE_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </label>
          <label>
            <span>DEPARTURE</span>
            <div>
              <Icon name="clock" size={17} />
              <select
                aria-label="Departure time"
                className="cx-inline-select small"
                value={departureTime}
                onChange={(e) => onChangeDepartureTime(e.target.value)}
              >
                {DEPARTURE_SLOTS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </label>
          <Button
            onClick={() =>
              showToast(
                `Found ${filteredMatches.length} matches for ${pickup.name} to ${dropoff.name}`
              )
            }
          >
            Find Matches
          </Button>
        </div>
      </section>
      <section className="results-layout">
        <div className="results-list">
          <div className="results-title">
            <div>
              <h2>
                {filteredMatches.length} strong{" "}
                {filteredMatches.length === 1 ? "match" : "matches"}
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
              onClick={() => setFiltersOpen((v) => !v)}
            >
              Filters{" "}
              {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
            </button>
          </div>

          {filtersOpen && (
            <div className="cx-filter-panel">
              <label>
                <span>MAX DETOUR ({maxDetourFilter.toFixed(1)} km)</span>
                <input
                  type="range"
                  min="0.8"
                  max="2.5"
                  step="0.2"
                  value={maxDetourFilter}
                  onChange={(e) => setMaxDetourFilter(Number(e.target.value))}
                />
              </label>
              <label>
                <span>MIN SEATS</span>
                <select
                  value={minSeatsFilter}
                  onChange={(e) => setMinSeatsFilter(Number(e.target.value))}
                >
                  <option value={1}>1+ seat</option>
                  <option value={2}>2+ seats</option>
                  <option value={3}>3+ seats</option>
                </select>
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
            </div>
          )}

          {filteredMatches.length === 0 ? (
            <div className="cx-empty-matches">
              <p>No drivers match your current detour/seat filters.</p>
              <Button
                variant="secondary"
                onClick={() => {
                  setMaxDetourFilter(2.5);
                  setMinSeatsFilter(1);
                  setSortBy("score");
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            filteredMatches.map((match) => (
              <MatchCard
                key={match.id}
                match={match}
                pickup={pickup}
                dropoff={dropoff}
                requested={requestedIds.includes(match.id)}
                onRequest={() => onRequestMatch(match)}
                onViewRoute={() =>
                  showToast(
                    `${match.name}: ${pickup.name} -> ${dropoff.name} (${match.detourKm} km detour)`
                  )
                }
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
}: {
  trips: TripItem[];
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  openOffer: () => void;
  onManageRequests: () => void;
  onCancelTrip: (trip: TripItem) => void;
}) {
  const [tab, setTab] = useState<"upcoming" | "active" | "offered" | "completed">(
    "upcoming"
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const upcomingCount = trips.filter((t) => t.tab === "upcoming").length;
  const activeCount = trips.filter((t) => t.tab === "active").length;
  const completedCount = trips.filter((t) => t.tab === "completed").length;

  const visibleTrips = trips.filter((t) => t.tab === tab);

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
          Upcoming <span>{upcomingCount}</span>
        </button>
        <button
          type="button"
          className={tab === "active" ? "active" : ""}
          onClick={() => setTab("active")}
        >
          Active {activeCount > 0 && <span>{activeCount}</span>}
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
          Completed <span>{completedCount}</span>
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
                  title="Manage incoming ride requests"
                >
                  <Icon name="chevron" />
                </button>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="timeline">
          {visibleTrips.length === 0 ? (
            <div className="cx-empty-matches">
              <p>No trips in this tab yet.</p>
              <Button onClick={openOffer}>Offer or Plan a Trip</Button>
            </div>
          ) : (
            visibleTrips.map((trip) => (
              <div key={trip.id}>
                <div className="timeline-day">
                  <span>{trip.dayLabel}</span>
                  <i></i>
                </div>
                <article
                  className={`trip-row ${trip.featured ? "featured" : ""} ${
                    trip.tab === "completed" ? "completed" : ""
                  }`}
                >
                  <div className="trip-time">
                    <strong>{trip.time}</strong>
                    <span>{trip.ampm}</span>
                    <small>{trip.subTime}</small>
                  </div>
                  <div className="trip-route">
                    <div>
                      <span></span>
                      <i></i>
                      <span></span>
                    </div>
                    <p>
                      <strong>{trip.from}</strong>
                      <small>{trip.fromSub}</small>
                    </p>
                    <Icon name="arrow" />
                    <p>
                      <strong>{trip.to}</strong>
                      <small>{trip.toSub}</small>
                    </p>
                  </div>
                  {trip.tab === "completed" ? (
                    <div className="completed-impact">
                      <span>
                        <Icon name="leaf" size={16} />
                        {trip.savedText}
                      </span>
                      <span>{trip.co2Text}</span>
                    </div>
                  ) : (
                    <div className="trip-people">
                      <div className="avatar-stack">
                        {trip.avatars.map((a, idx) => (
                          <span key={idx}>{a}</span>
                        ))}
                      </div>
                      <p>
                        <strong>{trip.driver}</strong>
                        <small>{trip.meta}</small>
                      </p>
                    </div>
                  )}
                  <div
                    className={`trip-status ${
                      trip.status === "REQUESTED"
                        ? "muted"
                        : trip.status === "COMPLETED"
                          ? "done"
                          : ""
                    }`}
                  >
                    <span>{trip.status}</span>
                    <strong>{trip.statusNote}</strong>
                  </div>
                  <button
                    type="button"
                    className="round-arrow"
                    aria-label="Trip details"
                    onClick={() =>
                      setExpandedId((curr) =>
                        curr === trip.id ? null : trip.id
                      )
                    }
                  >
                    <Icon name="chevron" />
                  </button>
                </article>
                {expandedId === trip.id && trip.tab !== "completed" && (
                  <div className="cx-trip-drawer-bar">
                    <span>
                      Route: <strong>{trip.from}</strong> to{" "}
                      <strong>{trip.to}</strong> · {trip.meta}
                    </span>
                    <button
                      type="button"
                      className="cx-cancel-trip-btn"
                      onClick={() => onCancelTrip(trip)}
                    >
                      Cancel Trip
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}
    </main>
  );
}

function Impact() {
  return (
    <main className="page impact-page">
      <div className="impact-hero">
        <div>
          <p className="eyebrow">YOUR IMPACT · MARCH</p>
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
            <sup>₹</sup>1,240
          </strong>
          <span>
            <i>+18%</i> from last month
          </span>
        </div>
      </div>
      <section className="impact-grid">
        <div className="chart-panel">
          <div className="panel-heading">
            <div>
              <span>WEEKLY SAVINGS</span>
              <strong>
                ₹326 <small>this week</small>
              </strong>
            </div>
            <button type="button">
              Last 8 weeks <Icon name="chevron" size={14} />
            </button>
          </div>
          <div className="bar-chart">
            {[38, 55, 48, 71, 60, 78, 68, 92].map((h, i) => (
              <div key={i}>
                <span
                  style={{ height: `${h}%` }}
                  className={i === 7 ? "active" : ""}
                >
                  {i === 7 && <b>₹326</b>}
                </span>
                <small>W{i + 1}</small>
              </div>
            ))}
          </div>
        </div>
        <div className="impact-totals">
          <div>
            <span className="metric-icon">
              <Icon name="route" />
            </span>
            <strong>18</strong>
            <p>shared trips</p>
            <small>6 this month</small>
          </div>
          <div>
            <span className="metric-icon">
              <Icon name="leaf" />
            </span>
            <strong>42 kg</strong>
            <p>CO₂ avoided</p>
            <small>≈ 2 planted trees</small>
          </div>
          <div>
            <span className="metric-icon">
              <Icon name="users" />
            </span>
            <strong>27</strong>
            <p>shared seats</p>
            <small>72% utilization</small>
          </div>
        </div>
        <div className="distance-story">
          <div className="orbit">
            <span>
              86<small>KM</small>
            </span>
            <i></i>
            <i></i>
            <i></i>
          </div>
          <div>
            <p className="eyebrow">THIS MONTH</p>
            <h2>
              You avoided approximately 86 km of unnecessary vehicle travel.
            </h2>
            <p>
              That’s roughly the distance from Palampur to Mandi—removed from
              the road through better seat sharing.
            </p>
          </div>
        </div>
        <div className="community-panel">
          <div>
            <p className="eyebrow">RBU COMMUNITY</p>
            <h2>Together, students are travelling smarter.</h2>
          </div>
          <div className="community-stats">
            <span>
              <strong>₹52.4K</strong>
              <small>total saved</small>
            </span>
            <span>
              <strong>432</strong>
              <small>shared trips</small>
            </span>
            <span>
              <strong>680 kg</strong>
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
  publish,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  onChangeDepartureTime,
}: {
  close: () => void;
  publish: (details: {
    pickup: MapLocation;
    dropoff: MapLocation;
    date: string;
    departureTime: string;
    vehicle: "car" | "bike";
    seats: number;
    maxDetour: number;
    flexibility: number;
    acAvailable: boolean;
  }) => void;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  onChangeDepartureTime: (t: string) => void;
}) {
  const [step, setStep] = useState(1);
  const [date, setDate] = useState("Monday, 18 March");
  const [vehicle, setVehicle] = useState<"car" | "bike">("car");
  const [seats, setSeats] = useState(2);
  const [maxDetour, setMaxDetour] = useState(2);
  const [flexibility, setFlexibility] = useState(10);
  const [acAvailable, setAcAvailable] = useState(true);

  const maxSeats = vehicle === "car" ? 3 : 1;

  const handleVehicleChange = (next: "car" | "bike") => {
    setVehicle(next);
    if (next === "bike") setSeats(1);
  };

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
                    <select
                      className="cx-inline-select small"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    >
                      <option value="Monday, 18 March">Monday, 18 March</option>
                      <option value="Tuesday, 19 March">
                        Tuesday, 19 March
                      </option>
                      <option value="Wednesday, 20 March">
                        Wednesday, 20 March
                      </option>
                    </select>
                  </div>
                </label>
                <label>
                  <span>DEPARTURE</span>
                  <div>
                    <Icon name="clock" />
                    <select
                      className="cx-inline-select small"
                      value={departureTime}
                      onChange={(e) => onChangeDepartureTime(e.target.value)}
                    >
                      {DEPARTURE_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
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
                  className={vehicle === "car" ? "active" : ""}
                  onClick={() => handleVehicleChange("car")}
                >
                  <Icon name="car" size={28} />
                  <strong>Car</strong>
                  <span>Up to 3 passenger seats</span>
                </button>
                <button
                  type="button"
                  className={vehicle === "bike" ? "active" : ""}
                  onClick={() => handleVehicleChange("bike")}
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
                    onClick={() => setSeats((s) => Math.min(maxSeats, s + 1))}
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
                {Array.from({ length: maxSeats }).map((_, idx) => (
                  <span key={idx} className={idx < seats ? "filled" : ""}>
                    <i></i>
                    {idx < seats ? "Passenger" : "Closed"}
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
                    aria-label="Toggle air conditioning"
                    className={`toggle ${acAvailable ? "active" : ""}`}
                    onClick={() => setAcAvailable((v) => !v)}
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
                      {date.split(",")[0]} · {departureTime}
                    </strong>
                  </span>
                  <span>
                    <small>CAPACITY</small>
                    <strong>
                      {seats} {seats === 1 ? "seat" : "seats"} ({vehicle})
                    </strong>
                  </span>
                </div>
              </div>
              <div className="review-impact">
                <Icon name="leaf" />
                <span>
                  <strong>
                    ₹{seats * 42} potential passenger savings
                  </strong>
                  <small>
                    Max detour bounded at {maxDetour} km · {flexibility} min
                    window.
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
            onClick={() =>
              step < 4
                ? setStep(step + 1)
                : publish({
                    pickup,
                    dropoff,
                    date,
                    departureTime,
                    vehicle,
                    seats,
                    maxDetour,
                    flexibility,
                    acAvailable,
                  })
            }
          >
            {step < 4 ? "Continue" : "Publish Trip"}
          </Button>
        </div>
      </aside>
    </div>
  );
}

function RebalanceModal({
  close,
  onAcceptRebalance,
}: {
  close: () => void;
  onAcceptRebalance: (driverName: string, time: string) => void;
}) {
  const [chosen, setChosen] = useState<{
    driver: string;
    time: string;
    detour: string;
    score: number;
  } | null>(null);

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
          aria-label="Close"
        >
          <Icon name="close" />
        </button>
        {!chosen ? (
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
              CommuteX found two active trips with available capacity along your
              route.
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
              <article>
                <div className="avatar green">NK</div>
                <div>
                  <strong>Neha’s Car</strong>
                  <span>08:05 AM · 2 seats</span>
                </div>
                <MatchRing value={92} small />
                <span className="detour">
                  1.0 km<small>detour</small>
                </span>
                <Button
                  onClick={() =>
                    setChosen({
                      driver: "Neha Kapoor",
                      time: "08:05 AM",
                      detour: "1.0 km",
                      score: 92,
                    })
                  }
                >
                  Accept
                </Button>
              </article>
              <article>
                <div className="avatar blue">AM</div>
                <div>
                  <strong>Arjun’s Car</strong>
                  <span>08:15 AM · 1 seat</span>
                </div>
                <MatchRing value={87} small />
                <span className="detour">
                  1.6 km<small>detour</small>
                </span>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setChosen({
                      driver: "Arjun Mehta",
                      time: "08:15 AM",
                      detour: "1.6 km",
                      score: 87,
                    })
                  }
                >
                  Accept
                </Button>
              </article>
            </div>
            <p className="safe-note">
              <Icon name="shield" size={17} /> Your original payment and
              preferences will transfer automatically.
            </p>
          </>
        ) : (
          <div className="success-state">
            <span className="success-icon">
              <Icon name="shield" size={34} />
            </span>
            <p className="eyebrow">TRIP SUCCESSFULLY REBALANCED</p>
            <h2>You’re riding with {chosen.driver.split(" ")[0]}.</h2>
            <p>
              Your new trip departs at {chosen.time} with only a {chosen.detour}{" "}
              detour.
            </p>
            <div>
              <span>
                <strong>2 / 3</strong>
                <small>passengers reassigned</small>
              </span>
              <span>
                <strong>{chosen.score}%</strong>
                <small>new match score</small>
              </span>
            </div>
            <Button
              onClick={() => {
                onAcceptRebalance(chosen.driver, chosen.time);
                close();
              }}
            >
              View Updated Trip
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function Profile({
  userName,
  homeLabel,
  onSaveProfile,
  onSignOut,
}: {
  userName: string;
  homeLabel: string;
  onSaveProfile: (name: string) => void;
  onSignOut: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(userName);

  return (
    <main className="page profile-page">
      <div className="empty-state">
        <span>
          <Icon name="user" size={32} />
        </span>
        <h1>{userName}</h1>
        <p>Verified RBU student · {homeLabel}</p>

        {editing ? (
          <form
            className="cx-profile-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (draftName.trim()) {
                onSaveProfile(draftName.trim());
              }
              setEditing(false);
            }}
          >
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Your full name"
              aria-label="Full name"
            />
            <div
              style={{ display: "flex", gap: "10px", justifyContent: "center" }}
            >
              <Button type="submit">Save</Button>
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
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [active, setActive] = useState("home");
  const [offerOpen, setOfferOpen] = useState(false);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [userName, setUserName] = useState("Aditya Sharma");
  const [pickup, setPickup] = useState<MapLocation>(PRESET_STOPS[0]);
  const [dropoff, setDropoff] = useState<MapLocation>(PRESET_STOPS[4]);
  const [departureTime, setDepartureTime] = useState("08:00 AM");
  const [requestedIds, setRequestedIds] = useState<string[]>([]);
  const [trips, setTrips] = useState<TripItem[]>(INITIAL_TRIPS);
  const [offeredRides, setOfferedRides] = useState<OfferedRide[]>(
    INITIAL_OFFERED_RIDES
  );
  const [rideRequests, setRideRequests] = useState<RideRequest[]>(
    INITIAL_RIDE_REQUESTS
  );

  const pendingRequestsCount = rideRequests.filter(
    (req) => req.status === "pending"
  ).length;

  const navigate = (id: string) => {
    if (id === "offer") setOfferOpen(true);
    else setActive(id);
  };

  const notify = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(""), 3200);
  };

  const handleRequestMatch = (match: (typeof BASE_MATCHES)[0]) => {
    if (requestedIds.includes(match.id)) return;
    setRequestedIds((prev) => [...prev, match.id]);
    const [timePart, ampm] = match.time.split(" ");
    setTrips((prev) => [
      {
        id: `tr-${Date.now()}`,
        dayLabel: "TODAY",
        time: timePart,
        ampm: ampm || "AM",
        subTime: "Requested",
        from: pickup.name,
        fromSub: pickup.subtitle,
        to: dropoff.name,
        toSub: dropoff.subtitle,
        driver: `${match.name.split(" ")[0]} is driving`,
        avatars: [match.initials],
        meta: `${match.seats} seats available`,
        status: "REQUESTED",
        statusNote: `${match.score}% matched`,
        tab: "upcoming",
      },
      ...prev,
    ]);
    notify(`Ride request sent to ${match.name}`);
  };

  const handlePublishTrip = (details: {
    pickup: MapLocation;
    dropoff: MapLocation;
    date: string;
    departureTime: string;
    vehicle: "car" | "bike";
    seats: number;
    maxDetour: number;
    flexibility: number;
    acAvailable: boolean;
  }) => {
    const [timePart, ampm] = details.departureTime.split(" ");
    const newOfferedRide: OfferedRide = {
      id: `ride-${Date.now()}`,
      origin: details.pickup.name,
      originDetail: details.pickup.subtitle,
      destination: details.dropoff.name,
      destinationDetail: details.dropoff.subtitle,
      dateLabel: details.date.split(",")[0] || details.date,
      departureTime: details.departureTime,
      vehicleType: details.vehicle === "car" ? "Car" : "Bike",
      totalSeats: details.seats,
      maxDetourKm: details.maxDetour,
      pickupFlexibilityMin: details.flexibility,
      airConditioned: details.acAvailable,
      paused: false,
    };

    setOfferedRides((prev) => [newOfferedRide, ...prev]);
    setTrips((prev) => [
      {
        id: `tr-${Date.now()}`,
        dayLabel: details.date.toUpperCase(),
        time: timePart,
        ampm: ampm || "AM",
        subTime: `${details.maxDetour} km max detour`,
        from: details.pickup.name,
        fromSub: details.pickup.subtitle,
        to: details.dropoff.name,
        toSub: details.dropoff.subtitle,
        driver: "You are driving",
        avatars: ["AS"],
        meta: `${details.seats} ${details.seats === 1 ? "seat" : "seats"} open (${details.vehicle})`,
        status: "OFFERED",
        statusNote: "Matching students",
        tab: "upcoming",
        featured: true,
      },
      ...prev,
    ]);
    setOfferOpen(false);
    if (active !== "requests") setActive("requests");
    notify("Trip published — ready for student requests");
  };

  const handleCancelTrip = (trip: TripItem) => {
    setTrips((prev) => prev.filter((t) => t.id !== trip.id));
    if (trip.featured) {
      setRebalanceOpen(true);
    } else {
      notify(`Cancelled trip from ${trip.from} to ${trip.to}`);
    }
  };

  const handleAcceptRequest = (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;
    const ride = offeredRides.find((r) => r.id === target.rideId);
    if (!ride) return;

    if (ride.paused) {
      notify("Reopen bookings on this ride before accepting passengers");
      return;
    }

    const filled = getFilledSeats(ride.id, rideRequests);
    const remainingAfter = ride.totalSeats - filled - target.seatsRequested;
    if (remainingAfter < 0) {
      notify("No seats left on this ride");
      return;
    }

    setRideRequests((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status: "accepted" } : r
      )
    );
    notify(
      `Accepted ${target.requesterName} · ${remainingAfter} ${
        remainingAfter === 1 ? "seat" : "seats"
      } left`
    );
  };

  const handleRejectRequest = (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;

    setRideRequests((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status: "rejected" } : r
      )
    );
    notify(
      target.status === "accepted"
        ? `Removed ${target.requesterName} from this ride`
        : `Declined ${target.requesterName}'s request`
    );
  };

  const handleResetRequestStatus = (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;

    setRideRequests((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status: "pending" } : r
      )
    );
    notify(`Moved ${target.requesterName}'s request back to pending`);
  };

  const handleToggleRidePaused = (rideId: string) => {
    const target = offeredRides.find((r) => r.id === rideId);
    if (!target) return;

    setOfferedRides((prev) =>
      prev.map((r) => (r.id === rideId ? { ...r, paused: !r.paused } : r))
    );
    notify(
      target.paused
        ? `Reopened bookings for ${target.origin} → ${target.destination}`
        : `Paused bookings for ${target.origin} → ${target.destination}`
    );
  };

  if (!isAuthenticated) {
    return (
      <AuthScreen
        onAuthenticate={(method) => {
          setIsAuthenticated(true);
          notify(
            method === "google"
              ? "Signed in with Google (Preview)"
              : "Signed in with Phone Number (Preview)"
          );
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <Header
        active={active}
        setActive={navigate}
        showRebalance={() => setRebalanceOpen(true)}
        userName={userName}
        pendingCount={pendingRequestsCount}
      />
      {active === "home" && (
        <Home
          setActive={setActive}
          openOffer={() => setOfferOpen(true)}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={departureTime}
          onChangeDepartureTime={setDepartureTime}
          userName={userName}
          offeredRides={offeredRides}
          rideRequests={rideRequests}
          onAcceptRequest={handleAcceptRequest}
          onRejectRequest={handleRejectRequest}
        />
      )}
      {active === "find" && (
        <FindRide
          showToast={notify}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={departureTime}
          onChangeDepartureTime={setDepartureTime}
          requestedIds={requestedIds}
          onRequestMatch={handleRequestMatch}
        />
      )}
      {active === "requests" && (
        <RideRequestsPage
          offeredRides={offeredRides}
          requests={rideRequests}
          onAccept={handleAcceptRequest}
          onReject={handleRejectRequest}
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
          onManageRequests={() => setActive("requests")}
          onCancelTrip={handleCancelTrip}
        />
      )}
      {active === "impact" && <Impact />}
      {active === "profile" && (
        <Profile
          userName={userName}
          homeLabel={pickup.name}
          onSaveProfile={(name) => {
            setUserName(name);
            notify("Profile updated");
          }}
          onSignOut={() => setIsAuthenticated(false)}
        />
      )}
      {offerOpen && (
        <OfferDrawer
          close={() => setOfferOpen(false)}
          publish={handlePublishTrip}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={departureTime}
          onChangeDepartureTime={setDepartureTime}
        />
      )}
      {rebalanceOpen && (
        <RebalanceModal
          close={() => setRebalanceOpen(false)}
          onAcceptRebalance={(driverName, time) => {
            setActive("trips");
            notify(`Reassigned to ${driverName} at ${time}`);
          }}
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
