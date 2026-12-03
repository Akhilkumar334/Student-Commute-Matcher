import { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import AuthScreen from "./components/AuthScreen";
import {
  ProviderDashboardSection,
  RideRequestsPage,
} from "./components/ProviderRequests";
import { Button, Icon, MatchRing, type IconName } from "./components/ui";
import { getStoredToken, logoutSession } from "./lib/firebase";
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
  INITIAL_OFFERED_RIDES,
  INITIAL_RIDE_REQUESTS,
  type OfferedRide,
  type RequestStatus,
  type RideRequest,
} from "./types/commute";

function Logo() {
  return (
    <div className="logo" aria-label="CommuteX home">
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

function RouteVisual({
  compact = false,
  origin = "Palampur",
  destination = "RBU Campus",
  overlapPct = 96,
  seats = 2,
}: {
  compact?: boolean;
  origin?: string;
  destination?: string;
  overlapPct?: number;
  seats?: number;
}) {
  return (
    <div
      className={`route-visual ${compact ? "compact" : ""}`}
      aria-label={`Route map from ${origin} to ${destination}`}
    >
      <svg viewBox="0 0 700 330" preserveAspectRatio="none" aria-hidden="true">
        <path className="road" d="M-20 250C95 235 105 102 220 126s142 135 252 75S563 59 728 92" />
        <path className="road thin" d="M76 355c40-103 114-94 175-155S350 60 413-30" />
        <path className="road thin" d="M252 350c12-82 75-96 155-106s171 39 318-15" />
        <path className="route-shadow" d="M56 252C119 231 133 126 220 137s141 116 238 70S550 93 644 92" />
        <path className="route-line" d="M56 252C119 231 133 126 220 137s141 116 238 70S550 93 644 92" />
        <path className="overlap-line" d="M220 137c74 13 141 116 238 70" />
      </svg>
      <div className="map-label origin">
        <span className="marker home-marker">
          <Icon name="home" size={14} />
        </span>
        <span>
          <b>{origin}</b>
          <small>Your pickup</small>
        </span>
      </div>
      <div className="map-label campus">
        <span className="marker campus-marker">
          <Icon name="pin" size={14} />
        </span>
        <span>
          <b>{destination}</b>
          <small>08:42 arrival</small>
        </span>
      </div>
      <div className="car-marker">
        <Icon name="car" size={16} />
        <span>{seats} {seats === 1 ? "seat" : "seats"}</span>
      </div>
      {!compact && (
        <>
          <span className="student-dot one"></span>
          <span className="student-dot two"></span>
          <div className="map-key">
            <span><i></i>Your route</span>
            <span><i></i>{overlapPct}% overlap</span>
          </div>
        </>
      )}
    </div>
  );
}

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
      dateLabel: dt.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }),
      departureTime: dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }),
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
        <Logo />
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

function ImpactStrip({ dashboard }: { dashboard: HomeDashboardOut | null }) {
  const saved = dashboard ? formatInr(dashboard.quick_impact.saved_today_inr) : "42";
  const co2 = dashboard ? dashboard.quick_impact.co2_avoided_kg : 2.4;
  const seats = dashboard ? dashboard.quick_impact.shared_seats : 1;
  const topPct = dashboard ? dashboard.quick_impact.top_percentile : 18;

  return (
    <section className="impact-strip">
      <div className="impact-intro">
        <span><Icon name="leaf" size={18} /></span>
        <div>
          <small>QUICK IMPACT</small>
          <strong>Today’s shared commute</strong>
        </div>
      </div>
      <div className="impact-stat"><strong>₹{saved}</strong><span>saved today</span></div>
      <div className="impact-stat"><strong>{co2} kg</strong><span>CO₂ avoided</span></div>
      <div className="impact-stat"><strong>{seats}</strong><span>shared seat{seats === 1 ? "" : "s"}</span></div>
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
  offeredRides,
  rideRequests,
  onAcceptRequest,
  onRejectRequest,
}: {
  setActive: (id: string) => void;
  openOffer: () => void;
  dashboard: HomeDashboardOut | null;
  user: UserOut;
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  onAcceptRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
}) {
  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).toUpperCase();

  const origin = dashboard?.origin_name ?? user.home_area;
  const landmark = dashboard?.origin_landmark ?? "Near Neugal Café";
  const destination = dashboard?.destination_name ?? user.campus_name;
  const gate = dashboard?.destination_gate ?? "Main Gate";
  const depTime = dashboard ? formatTime24To12(dashboard.departure_time) : "08:00 AM";
  const topMatch = dashboard?.top_match;

  return (
    <main className="page home-page">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{todayLabel}</p>
          <h1>Good morning, {dashboard?.greeting_name ?? user.full_name.split(" ")[0]}.</h1>
          <p>Where are you heading today?</p>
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
          <div className="section-label"><span></span>TODAY’S COMMUTE</div>
          <div className="route-points">
            <div>
              <span className="point start"></span>
              <p><small>FROM</small><strong>{origin}</strong><span>{landmark}</span></p>
            </div>
            <div className="route-stem"></div>
            <div>
              <span className="point end"></span>
              <p><small>TO</small><strong>{destination}</strong><span>{gate}</span></p>
            </div>
          </div>
          <div className="departure">
            <Icon name="clock" size={18} />
            <span><small>DEPARTURE</small><strong>{depTime}</strong></span>
            <button type="button" onClick={() => setActive("find")}>Change</button>
          </div>
          <div className="planner-actions">
            <Button onClick={() => setActive("find")} icon="arrow">Find My Ride</Button>
            <Button variant="secondary" onClick={openOffer}>Offer a Ride</Button>
          </div>
        </div>
        <div className="planner-map">
          <RouteVisual
            origin={origin}
            destination={destination}
            overlapPct={topMatch?.route_overlap_pct ?? 96}
            seats={topMatch?.available_seats ?? 2}
          />
          {topMatch && (
            <div
              className="match-float"
              style={{ cursor: "pointer" }}
              onClick={() => setActive("find")}
            >
              <MatchRing value={topMatch.match_score} small />
              <div>
                <strong>Excellent match available</strong>
                <span>
                  <b>{topMatch.available_seats} seat{topMatch.available_seats === 1 ? "" : "s"}</b> · ₹{formatInr(topMatch.estimated_saving_inr)} estimated saving
                </span>
              </div>
              <Icon name="chevron" />
            </div>
          )}
        </div>
      </section>

      <ImpactStrip dashboard={dashboard} />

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
            ["01", "Plan", "Register your commute"],
            ["02", "Match", "Routes, time & capacity"],
            ["03", "Share", "Travel with verified students"],
            ["04", "Save", "Track cost and CO₂ impact"],
          ].map((item, i) => (
            <div className="process-step" key={item[1]}>
              <span>{item[0]}</span>
              <div><strong>{item[1]}</strong><small>{item[2]}</small></div>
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
  onRequest,
  requesting,
  requested,
}: {
  match: MatchCardOut;
  onRequest: () => void;
  requesting: boolean;
  requested: boolean;
}) {
  return (
    <article className="match-card">
      <div className="match-head">
        <div className={`avatar ${match.driver.avatar_tone}`}>
          {match.driver.initials}
          <span><Icon name="shield" size={10} /></span>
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
        <strong>{match.origin_name}</strong>
        <i></i>
        <Icon name="car" size={17} />
        <i></i>
        <span></span>
        <strong>{match.destination_name.replace(" Campus", "")}</strong>
        <b>{match.departure_label}</b>
      </div>
      <div className="match-metrics">
        <div>
          <span>Route overlap</span>
          <strong>{match.route_overlap_pct}%</strong>
          <i><em style={{ width: `${match.route_overlap_pct}%` }}></em></i>
        </div>
        <div>
          <span>Time compatibility</span>
          <strong>{match.time_compatibility_pct}%</strong>
          <i><em style={{ width: `${match.time_compatibility_pct}%` }}></em></i>
        </div>
        <div><span>Detour</span><strong>{match.detour_km} km</strong></div>
        <div><span>Seats</span><strong>{match.available_seats} available</strong></div>
      </div>
      <p className="why-match">
        <Icon name="spark" size={16} />
        <span>
          Recommended because your routes overlap by <b>{match.route_overlap_pct}%</b> and departure times are only{" "}
          {match.time_diff_minutes} minute{match.time_diff_minutes === 1 ? "" : "s"} apart.
        </span>
      </p>
      <div className="match-footer">
        <span><small>YOU SAVE</small><strong>₹{formatInr(match.estimated_saving_inr)}</strong></span>
        <div>
          <Button variant="text" onClick={onRequest} disabled={requested || requesting}>
            {match.has_ac ? "AC Ride" : "Standard"}
          </Button>
          <Button onClick={onRequest} disabled={requested || requesting}>
            {requested ? "Requested" : requesting ? "Sending..." : "Request Ride"}
          </Button>
        </div>
      </div>
    </article>
  );
}

function FindRide({
  matches,
  origin,
  setOrigin,
  destination,
  setDestination,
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
  origin: string;
  setOrigin: (v: string) => void;
  destination: string;
  setDestination: (v: string) => void;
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

  return (
    <main className="find-page">
      <section className="search-header page">
        <div>
          <p className="eyebrow">SMART ROUTE MATCHING</p>
          <h1>Find your best commute.</h1>
          <p>We compare route overlap, departure time, detour and available capacity.</p>
        </div>
        <div className="search-bar">
          <label>
            <span>FROM</span>
            <div>
              <Icon name="pin" size={17} />
              <input value={origin} onChange={(e) => setOrigin(e.target.value)} />
            </div>
          </label>
          <label>
            <span>TO</span>
            <div>
              <Icon name="pin" size={17} />
              <input value={destination} onChange={(e) => setDestination(e.target.value)} />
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
          <div style={{ display: "flex", gap: "16px", marginTop: "12px", flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px" }}>
              <span>Max detour: <strong>{maxDetour} km</strong></span>
              <input
                type="range"
                min="1"
                max="10"
                step="0.5"
                value={maxDetour}
                onChange={(e) => setMaxDetour(Number(e.target.value))}
              />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px" }}>
              <input
                type="checkbox"
                checked={acOnly}
                onChange={(e) => setAcOnly(e.target.checked)}
              />
              <span>AC vehicles only</span>
            </label>
            <Button variant="secondary" onClick={onSearch}>Apply</Button>
          </div>
        )}
      </section>

      <section className="results-layout">
        <div className="results-list">
          <div className="results-title">
            <div>
              <h2>{matches.length} strong {matches.length === 1 ? "match" : "matches"}</h2>
              <p>Sorted by best overall compatibility</p>
            </div>
            <button type="button" className="filter-btn" onClick={() => setShowFilters((s) => !s)}>
              Filters <span>{(acOnly ? 1 : 0) + (maxDetour < 5 ? 1 : 0)}</span>
            </button>
          </div>
          {matches.length === 0 ? (
            <div className="empty-state" style={{ marginTop: "16px" }}>
              <p>No active rides matched those filters. Try increasing max detour or clearing AC filter.</p>
            </div>
          ) : (
            matches.map((match) => (
              <MatchCard
                key={match.trip_id}
                match={match}
                onRequest={() => onRequestRide(match)}
                requesting={requestingTripId === match.trip_id}
                requested={requestedTripIds.has(match.trip_id)}
              />
            ))
          )}
        </div>
        <aside className="sticky-map">
          <div className="map-top">
            <span><i></i>Your route</span>
            <span><i></i>Matched trips</span>
            <button type="button" onClick={onSearch}>Refresh</button>
          </div>
          <RouteVisual
            origin={origin}
            destination={destination}
            overlapPct={matches[0]?.route_overlap_pct ?? 96}
            seats={matches[0]?.available_seats ?? 2}
          />
          <div className="map-insight">
            <Icon name="route" />
            <div>
              <strong>High route density</strong>
              <span>{matches.length} active vehicle{matches.length === 1 ? "" : "s"} along this corridor</span>
            </div>
          </div>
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

  const upcomingList = trips?.upcoming ?? [];
  const activeList = trips?.active ?? [];
  const completedList = trips?.completed ?? [];
  const visible = tab === "upcoming" ? upcomingList : tab === "active" ? activeList : completedList;

  const renderTripRow = (item: TripTimelineItem, idx: number) => {
    const dt = new Date(item.departure_at);
    const timeStr = dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
    const [clockPart, ampmPart] = timeStr.split(" ");
    const statusLabel = (item.request_status ?? item.status).toUpperCase();
    const isCompleted = item.status === "completed";
    const isRequested = item.request_status === "requested";

    return (
      <div key={item.id}>
        <div className="timeline-day">
          <span>
            {dt.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }).toUpperCase()}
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
            <div><span></span><i></i><span></span></div>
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
              <span><Icon name="leaf" size={16} />₹{formatInr(item.estimated_saving_inr)} saved</span>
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
                  {item.passengers.length} passenger{item.passengers.length === 1 ? "" : "s"} ·{" "}
                  {item.available_seats} seat{item.available_seats === 1 ? "" : "s"} left
                </small>
              </p>
            </div>
          )}

          <div className={`trip-status ${isRequested ? "muted" : ""} ${isCompleted ? "done" : ""}`}>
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
              <Button variant="text" onClick={onManageRequests}>Requests</Button>
              <Button variant="text" onClick={() => onCompleteTrip(item.id)}>Done</Button>
              <Button variant="secondary" onClick={() => onCancelTrip(item.id)}>Cancel</Button>
            </div>
          ) : (
            <button type="button" className="round-arrow" aria-label="Trip details">
              <Icon name="chevron" />
            </button>
          )}
        </article>
      </div>
    );
  };

  return (
    <main className="page trips-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MY TRIPS</p>
          <h1>Your commute timeline.</h1>
          <p>Every planned, active and completed shared journey.</p>
        </div>
        <Button icon="plus" onClick={openOffer}>Plan a Trip</Button>
      </div>
      <div className="tabs">
        <button type="button" className={tab === "upcoming" ? "active" : ""} onClick={() => setTab("upcoming")}>
          Upcoming <span>{upcomingList.length}</span>
        </button>
        <button type="button" className={tab === "active" ? "active" : ""} onClick={() => setTab("active")}>
          Active {activeList.length > 0 && <span>{activeList.length}</span>}
        </button>
        <button type="button" className={tab === "completed" ? "active" : ""} onClick={() => setTab("completed")}>
          Completed <span>{completedList.length}</span>
        </button>
      </div>
      <section className="timeline">
        {visible.length === 0 ? (
          <div className="empty-state" style={{ marginTop: "16px" }}>
            <p>No {tab} trips right now. Offer or request a ride to fill your timeline.</p>
          </div>
        ) : (
          visible.map((item, idx) => renderTripRow(item, idx))
        )}
      </section>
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
          <h1>Your commute is making<br />a difference.</h1>
          <p>Every shared route reduces cost, traffic and unnecessary emissions.</p>
        </div>
        <div className="big-saving">
          <small>TOTAL SAVED</small>
          <strong><sup>₹</sup>{totalSaved}</strong>
          <span><i>+{monthDelta}%</i> from last month</span>
        </div>
      </div>

      <section className="impact-grid">
        <div className="chart-panel">
          <div className="panel-heading">
            <div>
              <span>WEEKLY SAVINGS</span>
              <strong>₹{thisWeek} <small>this week</small></strong>
            </div>
            <button type="button">Last {series.length} weeks <Icon name="chevron" size={14} /></button>
          </div>
          <div className="bar-chart">
            {series.map((pt, i) => (
              <div key={pt.label}>
                <span
                  style={{ height: `${pt.height_pct}%` }}
                  className={i === series.length - 1 ? "active" : ""}
                >
                  {i === series.length - 1 && <b>₹{formatInr(pt.amount_inr)}</b>}
                </span>
                <small>{pt.label}</small>
              </div>
            ))}
          </div>
        </div>

        <div className="impact-totals">
          <div>
            <span className="metric-icon"><Icon name="route" /></span>
            <strong>{impact?.shared_trips_total ?? 18}</strong>
            <p>shared trips</p>
            <small>{impact?.shared_trips_month ?? 6} this month</small>
          </div>
          <div>
            <span className="metric-icon"><Icon name="leaf" /></span>
            <strong>{impact?.co2_avoided_kg ?? 42} kg</strong>
            <p>CO₂ avoided</p>
            <small>≈ {impact?.planted_trees_equiv ?? 2} planted trees</small>
          </div>
          <div>
            <span className="metric-icon"><Icon name="users" /></span>
            <strong>{impact?.shared_seats_total ?? 27}</strong>
            <p>shared seats</p>
            <small>{impact?.seat_utilization_pct ?? 72}% utilization</small>
          </div>
        </div>

        <div className="distance-story">
          <div className="orbit">
            <span>{Math.round(impact?.distance_avoided_km ?? 86)}<small>KM</small></span>
            <i></i><i></i><i></i>
          </div>
          <div>
            <p className="eyebrow">THIS MONTH</p>
            <h2>
              You avoided approximately {Math.round(impact?.distance_avoided_km ?? 86)} km of unnecessary vehicle travel.
            </h2>
            <p>
              That’s roughly the distance from Palampur to Mandi—removed from the road through better seat sharing.
            </p>
          </div>
        </div>

        <div className="community-panel">
          <div>
            <p className="eyebrow">{(community?.campus_name ?? "RBU").replace(" Campus", "").toUpperCase()} COMMUNITY</p>
            <h2>Together, students are travelling smarter.</h2>
          </div>
          <div className="community-stats">
            <span><strong>₹{formatInr(community?.total_saved_inr ?? 1240)}</strong><small>total saved</small></span>
            <span><strong>{community?.shared_trips ?? 8}</strong><small>shared trips</small></span>
            <span><strong>{community?.co2_avoided_kg ?? 42} kg</strong><small>CO₂ avoided</small></span>
          </div>
        </div>
      </section>
    </main>
  );
}

function OfferDrawer({
  close,
  onPublish,
}: {
  close: () => void;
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
  const [origin, setOrigin] = useState("Palampur");
  const [landmark, setLandmark] = useState("Neugal Café");
  const [destination, setDestination] = useState("RBU Campus");
  const [gate, setGate] = useState("Main Gate");
  const [dateStr, setDateStr] = useState(() => new Date().toISOString().slice(0, 10));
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
        origin_name: origin,
        origin_landmark: landmark,
        destination_name: destination,
        destination_gate: gate,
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
          <button type="button" className="icon-btn" onClick={close}><Icon name="close" /></button>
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
                    <input value={origin} onChange={(e) => setOrigin(e.target.value)} />
                  </div>
                </label>
                <label>
                  <span>LANDMARK</span>
                  <div>
                    <Icon name="pin" />
                    <input value={landmark} onChange={(e) => setLandmark(e.target.value)} />
                  </div>
                </label>
                <label>
                  <span>DESTINATION</span>
                  <div>
                    <Icon name="pin" />
                    <input value={destination} onChange={(e) => setDestination(e.target.value)} />
                  </div>
                </label>
                <label>
                  <span>GATE</span>
                  <div>
                    <Icon name="pin" />
                    <input value={gate} onChange={(e) => setGate(e.target.value)} />
                  </div>
                </label>
                <label>
                  <span>DATE</span>
                  <div>
                    <Icon name="calendar" />
                    <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
                  </div>
                </label>
                <label>
                  <span>DEPARTURE</span>
                  <div>
                    <Icon name="clock" />
                    <input type="time" value={timeStr} onChange={(e) => setTimeStr(e.target.value)} />
                  </div>
                </label>
              </div>
              <RouteVisual compact origin={origin} destination={destination} seats={seats} />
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
                  <button type="button" onClick={() => setSeats((s) => Math.max(1, s - 1))}>−</button>
                  <strong>{seats}</strong>
                  <button type="button" onClick={() => setSeats((s) => Math.min(maxAllowedSeats, s + 1))}>+</button>
                </div>
              </div>
              <div className="seat-map">
                <span><i>D</i>Driver</span>
                {Array.from({ length: maxAllowedSeats }).map((_, idx) => (
                  <span key={idx} className={idx < seats ? "filled" : ""}>
                    <i></i>{idx < seats ? "Open Seat" : "Reserved"}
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
                  <span><b>Maximum detour</b><small>How far can you divert for pickup?</small></span>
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
                  <span><b>Pickup flexibility</b><small>Wait time around departure</small></span>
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
                    <span><b>Air conditioning</b><small>Available during the ride</small></span>
                    <button
                      type="button"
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
                <RouteVisual compact origin={origin} destination={destination} seats={seats} />
                <div>
                  <span><small>ROUTE</small><strong>{origin} → {destination}</strong></span>
                  <span><small>DEPARTURE</small><strong>{dateStr} · {formatTime24To12(timeStr)}</strong></span>
                  <span><small>CAPACITY</small><strong>{seats} available {seats === 1 ? "seat" : "seats"}</strong></span>
                </div>
              </div>
              <div className="review-impact">
                <Icon name="leaf" />
                <span>
                  <strong>₹{seats * 42} potential passenger savings</strong>
                  <small>This trip could avoid an estimated {(seats * 2.4).toFixed(1)} kg CO₂.</small>
                </span>
              </div>
            </>
          )}
        </div>

        <div className="drawer-footer">
          {step > 1 ? (
            <Button variant="text" onClick={() => setStep(step - 1)}>Back</Button>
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
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [completedEvent, setCompletedEvent] = useState<RebalanceEventOut | null>(null);

  const pendingEvent = events.find((e) => e.status === "pending") ?? events[0] ?? null;

  const handleSelect = async (tripId: string) => {
    if (!pendingEvent) return;
    setAcceptingId(tripId);
    try {
      await onAccept(pendingEvent.id, tripId);
      const selected = pendingEvent.candidates.find((c) => c.trip_id === tripId);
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
      <section className="rebalance-modal" onMouseDown={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn close-modal" onClick={close}><Icon name="close" /></button>

        {!pendingEvent ? (
          <div className="success-state">
            <span className="success-icon"><Icon name="shield" size={34} /></span>
            <p className="eyebrow">ALL CAUGHT UP</p>
            <h2>No active trip disruptions.</h2>
            <p>If a driver cancels an upcoming commute, CommuteX will automatically find alternate seats here.</p>
            <Button onClick={close}>Back to Dashboard</Button>
          </div>
        ) : completedEvent || pendingEvent.status === "reassigned" ? (
          (() => {
            const shown = completedEvent ?? pendingEvent;
            const chosen =
              shown.candidates.find((c) => c.trip_id === shown.selected_trip_id) ??
              shown.candidates[0];
            return (
              <div className="success-state">
                <span className="success-icon"><Icon name="shield" size={34} /></span>
                <p className="eyebrow">TRIP SUCCESSFULLY REBALANCED</p>
                <h2>You’re riding with {chosen?.driver_name.split(" ")[0] ?? "your new driver"}.</h2>
                <p>
                  Your new trip departs at {chosen?.departure_label ?? "08:05 AM"} with only a{" "}
                  {chosen?.detour_km ?? 1.0} km detour.
                </p>
                <div>
                  <span>
                    <strong>{shown.reassigned_passengers} / {shown.total_affected_passengers}</strong>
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
              <span><Icon name="route" /></span>
              <div><small>TRIP DISRUPTION</small><strong>Your driver cancelled</strong></div>
            </div>
            <h2>We’re rebalancing your commute.</h2>
            <p className="modal-sub">
              CommuteX found {pendingEvent.candidates.length} active trip{pendingEvent.candidates.length === 1 ? "" : "s"} with available capacity along your route.
            </p>
            <div className="rebalance-flow">
              {["Cancelled trip", "Recalculate", "Find capacity", "Reassign"].map((x, i) => (
                <div className={i === 0 ? "warning" : i < 3 ? "active" : ""} key={x}>
                  <span>{i === 0 ? "!" : i + 1}</span>
                  <small>{x}</small>
                  {i < 3 && <Icon name="arrow" size={15} />}
                </div>
              ))}
            </div>
            <div className="alternate-list">
              {pendingEvent.candidates.map((cand, idx) => (
                <article key={cand.trip_id}>
                  <div className={`avatar ${cand.avatar_tone}`}>{cand.driver_initials}</div>
                  <div>
                    <strong>{cand.driver_name.split(" ")[0]}’s Car</strong>
                    <span>{cand.departure_label} · {cand.available_seats} seat{cand.available_seats === 1 ? "" : "s"}</span>
                  </div>
                  <MatchRing value={cand.match_score} small />
                  <span className="detour">{cand.detour_km} km<small>detour</small></span>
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
              <Icon name="shield" size={17} /> Your original payment and preferences will transfer automatically.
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
  onUpdate: (payload: { full_name: string; home_area: string; campus_name: string }) => Promise<void>;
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
      await onUpdate({ full_name: fullName, home_area: homeArea, campus_name: campusName });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="page profile-page">
      <div className="empty-state">
        <span><Icon name="user" size={32} /></span>
        <h1>{user.full_name}</h1>
        <p>Verified {user.campus_name.replace(" Campus", "")} student · {user.home_area}</p>

        {editing ? (
          <form onSubmit={handleSave} style={{ display: "grid", gap: "10px", maxWidth: "320px", margin: "16px auto 0", textAlign: "left" }}>
            <label style={{ fontSize: "12px" }}>
              FULL NAME
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={{ width: "100%", padding: "8px", border: "1px solid #d4ddd7", borderRadius: "8px", marginTop: "4px" }}
              />
            </label>
            <label style={{ fontSize: "12px" }}>
              HOME AREA
              <input
                value={homeArea}
                onChange={(e) => setHomeArea(e.target.value)}
                style={{ width: "100%", padding: "8px", border: "1px solid #d4ddd7", borderRadius: "8px", marginTop: "4px" }}
              />
            </label>
            <label style={{ fontSize: "12px" }}>
              CAMPUS
              <input
                value={campusName}
                onChange={(e) => setCampusName(e.target.value)}
                style={{ width: "100%", padding: "8px", border: "1px solid #d4ddd7", borderRadius: "8px", marginTop: "4px" }}
              />
            </label>
            <div style={{ display: "flex", gap: "8px", justifyContent: "center", marginTop: "6px" }}>
              <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Profile"}</Button>
              <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
            <Button onClick={() => setEditing(true)}>Manage Profile</Button>
            <Button variant="secondary" onClick={onSignOut}>Sign Out</Button>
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
  const [matches, setMatches] = useState<MatchCardOut[]>([]);
  const [trips, setTrips] = useState<TripsListResponse | null>(null);
  const [rebalanceEvents, setRebalanceEvents] = useState<RebalanceEventOut[]>([]);
  const [impact, setImpact] = useState<ImpactSummaryOut | null>(null);
  const [community, setCommunity] = useState<CommunityImpactOut | null>(null);

  const [offeredRides, setOfferedRides] = useState<OfferedRide[]>(INITIAL_OFFERED_RIDES);
  const [rideRequests, setRideRequests] = useState<RideRequest[]>(INITIAL_RIDE_REQUESTS);
  const [pausedRideIds, setPausedRideIds] = useState<Set<string>>(new Set());

  const [searchOrigin, setSearchOrigin] = useState("Palampur");
  const [searchDest, setSearchDest] = useState("RBU Campus");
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
      originVal = searchOrigin,
      destVal = searchDest,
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
        setMatches(data);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not load matches");
      } finally {
        setSearchLoading(false);
      }
    },
    [searchOrigin, searchDest, searchTime, maxDetour, acOnly]
  );

  const hydrateWorkspace = useCallback(
    async (loggedInUser: UserOut) => {
      const origin = loggedInUser.commute_preference?.default_origin ?? loggedInUser.home_area;
      const dest = loggedInUser.commute_preference?.default_destination ?? loggedInUser.campus_name;
      setSearchOrigin(origin);
      setSearchDest(dest);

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
      if (incRes.status === "fulfilled" && incRes.value.offered_rides.length > 0) {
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
    const syncedUser = await api.syncSession();
    setUser(syncedUser);
    await hydrateWorkspace(syncedUser);
    notify(
      method === "google"
        ? `Signed in as ${syncedUser.full_name}`
        : `Signed in via Phone (${syncedUser.full_name})`
    );
  };

  const handleSignOut = async () => {
    await logoutSession();
    setUser(null);
    setDashboard(null);
    setTrips(null);
    setMatches([]);
    setRebalanceEvents([]);
  };

  const handleRequestRide = async (match: MatchCardOut) => {
    setRequestingTripId(match.trip_id);
    try {
      await api.requestRide({
        trip_id: match.trip_id,
        pickup_name: searchOrigin,
        dropoff_name: searchDest,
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

  const handlePublishTrip = async (payload: Parameters<typeof api.createTrip>[0]) => {
    await api.createTrip(payload);
    setOfferOpen(false);
    notify("Trip published — matching students now");
    if (user) {
      await hydrateWorkspace(user);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    try {
      await api.acceptRideRequest(requestId);
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "accepted" } : r))
      );
      notify(`Accepted ${target?.requesterName ?? "student"}`);
      if (user) {
        const [tripsRes, incRes] = await Promise.allSettled([
          api.getMyTrips(),
          api.getIncomingRequests(),
        ]);
        if (tripsRes.status === "fulfilled") setTrips(tripsRes.value);
        if (incRes.status === "fulfilled" && incRes.value.offered_rides.length > 0) {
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
    try {
      await api.declineRideRequest(requestId);
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "rejected" } : r))
      );
      notify(`Declined ${target?.requesterName ?? "student"}'s request`);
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
    try {
      await api.completeTrip(tripId);
      notify("Trip marked completed — impact updated");
      if (user) await hydrateWorkspace(user);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to complete trip");
    }
  };

  const handleAcceptRebalance = async (eventId: string, selectedTripId: string) => {
    await api.acceptRebalanceEvent(eventId, selectedTripId);
    notify("Reassigned to alternate ride");
    if (user) {
      await hydrateWorkspace(user);
    }
  };

  const handleUpdateProfile = async (payload: {
    full_name: string;
    home_area: string;
    campus_name: string;
  }) => {
    const updated = await api.updateProfile(payload);
    setUser(updated);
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

  const pendingRequestsCount = rideRequests.filter((r) => r.status === "pending").length;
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
          offeredRides={offeredRides}
          rideRequests={rideRequests}
          onAcceptRequest={(id) => void handleAcceptRequest(id)}
          onRejectRequest={(id) => void handleRejectRequest(id)}
        />
      )}
      {active === "find" && (
        <FindRide
          matches={matches}
          origin={searchOrigin}
          setOrigin={setSearchOrigin}
          destination={searchDest}
          setDestination={setSearchDest}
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
          openOffer={() => setOfferOpen(true)}
          onManageRequests={() => setActive("requests")}
          onCancelTrip={(id) => void handleCancelTrip(id)}
          onCompleteTrip={(id) => void handleCompleteTrip(id)}
        />
      )}
      {active === "impact" && <Impact impact={impact} community={community} />}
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
          <span><Icon name="shield" size={18} /></span>
          <div>
            <strong>{toast}</strong>
            <small>We’ll notify you when there’s an update.</small>
          </div>
        </div>
      )}
    </div>
  );
}
