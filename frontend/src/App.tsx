import { useState } from "react";
import AuthScreen from "./components/AuthScreen";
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

function RouteVisual({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`route-visual ${compact ? "compact" : ""}`}
      aria-label="Route map from Palampur to RBU"
    >
      <svg viewBox="0 0 700 330" preserveAspectRatio="none" aria-hidden="true">
        <path
          className="road"
          d="M-20 250C95 235 105 102 220 126s142 135 252 75S563 59 728 92"
        />
        <path
          className="road thin"
          d="M76 355c40-103 114-94 175-155S350 60 413-30"
        />
        <path
          className="road thin"
          d="M252 350c12-82 75-96 155-106s171 39 318-15"
        />
        <path
          className="route-shadow"
          d="M56 252C119 231 133 126 220 137s141 116 238 70S550 93 644 92"
        />
        <path
          className="route-line"
          d="M56 252C119 231 133 126 220 137s141 116 238 70S550 93 644 92"
        />
        <path
          className="overlap-line"
          d="M220 137c74 13 141 116 238 70"
        />
      </svg>
      <div className="map-label origin">
        <span className="marker home-marker">
          <Icon name="home" size={14} />
        </span>
        <span>
          <b>Palampur</b>
          <small>Your pickup</small>
        </span>
      </div>
      <div className="map-label campus">
        <span className="marker campus-marker">
          <Icon name="pin" size={14} />
        </span>
        <span>
          <b>RBU Campus</b>
          <small>08:42 arrival</small>
        </span>
      </div>
      <div className="car-marker">
        <Icon name="car" size={16} />
        <span>2 seats</span>
      </div>
      {!compact && (
        <>
          <span className="student-dot one"></span>
          <span className="student-dot two"></span>
          <div className="map-key">
            <span>
              <i></i>Your route
            </span>
            <span>
              <i></i>96% overlap
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Header({
  active,
  setActive,
  showRebalance,
  pendingCount,
}: {
  active: string;
  setActive: (id: string) => void;
  showRebalance: () => void;
  pendingCount: number;
}) {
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
            <span></span>
          </button>
          <button
            type="button"
            className="profile-btn"
            aria-label="Profile"
            onClick={() => setActive("profile")}
          >
            <span>AS</span>
            <div>
              <b>Aditya</b>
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
  offeredRides,
  rideRequests,
  onAcceptRequest,
  onRejectRequest,
}: {
  setActive: (id: string) => void;
  openOffer: () => void;
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  onAcceptRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
}) {
  return (
    <main className="page home-page">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">MONDAY, 18 MARCH</p>
          <h1>Good morning, Aditya.</h1>
          <p>Where are you heading today?</p>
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
              <p>
                <small>FROM</small>
                <strong>Palampur</strong>
                <span>Near Neugal Café</span>
              </p>
            </div>
            <div className="route-stem"></div>
            <div>
              <span className="point end"></span>
              <p>
                <small>TO</small>
                <strong>RBU Campus</strong>
                <span>Main Gate</span>
              </p>
            </div>
          </div>
          <div className="departure">
            <Icon name="clock" size={18} />
            <span>
              <small>DEPARTURE</small>
              <strong>08:00 AM</strong>
            </span>
            <button type="button" onClick={openOffer}>
              Change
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
          <RouteVisual />
          <div className="match-float">
            <MatchRing value={94} small />
            <div>
              <strong>Excellent match available</strong>
              <span>
                <b>2 seats</b> · ₹42 estimated saving
              </span>
            </div>
            <Icon name="chevron" />
          </div>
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
            ["01", "Plan", "Register your commute"],
            ["02", "Match", "Routes, time & capacity"],
            ["03", "Share", "Travel with verified students"],
            ["04", "Save", "Track cost and CO₂ impact"],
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

const matches = [
  {
    name: "Aman Sharma",
    initials: "AS",
    score: 94,
    time: "8:05 AM",
    overlap: 96,
    compatibility: 91,
    detour: "1.2 km",
    seats: 2,
    saving: 42,
    tone: "green",
  },
  {
    name: "Neha Kapoor",
    initials: "NK",
    score: 89,
    time: "8:10 AM",
    overlap: 92,
    compatibility: 86,
    detour: "0.8 km",
    seats: 1,
    saving: 38,
    tone: "sand",
  },
  {
    name: "Arjun Mehta",
    initials: "AM",
    score: 84,
    time: "7:50 AM",
    overlap: 88,
    compatibility: 82,
    detour: "1.6 km",
    seats: 3,
    saving: 35,
    tone: "blue",
  },
];

function MatchCard({
  match,
  requested,
  onRequest,
}: {
  match: (typeof matches)[0];
  requested: boolean;
  onRequest: () => void;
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
        <strong>Palampur</strong>
        <i></i>
        <Icon name="car" size={17} />
        <i></i>
        <span></span>
        <strong>RBU</strong>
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
          <strong>{match.detour}</strong>
        </div>
        <div>
          <span>Seats</span>
          <strong>{match.seats} available</strong>
        </div>
      </div>
      <p className="why-match">
        <Icon name="spark" size={16} />
        <span>
          Recommended because your routes overlap by <b>{match.overlap}%</b> and
          departure times are only{" "}
          {Math.abs(480 - Number(match.time.split(":")[1].split(" ")[0])) || 5}{" "}
          minutes apart.
        </span>
      </p>
      <div className="match-footer">
        <span>
          <small>YOU SAVE</small>
          <strong>₹{match.saving}</strong>
        </span>
        <div>
          <Button variant="text">View Route</Button>
          <Button
            variant={requested ? "secondary" : "primary"}
            icon={requested ? "check" : undefined}
            disabled={requested}
            onClick={onRequest}
          >
            {requested ? "Requested" : "Request Ride"}
          </Button>
        </div>
      </div>
    </article>
  );
}

function FindRide({
  requestedDrivers,
  onRequestDriver,
}: {
  requestedDrivers: string[];
  onRequestDriver: (name: string) => void;
}) {
  return (
    <main className="find-page">
      <section className="search-header page">
        <div>
          <p className="eyebrow">SMART ROUTE MATCHING</p>
          <h1>Find your best commute.</h1>
          <p>
            We compare route overlap, departure time, detour and available
            capacity.
          </p>
        </div>
        <div className="search-bar">
          <label>
            <span>FROM</span>
            <div>
              <Icon name="pin" size={17} />
              <input value="Palampur" readOnly />
            </div>
          </label>
          <label>
            <span>TO</span>
            <div>
              <Icon name="pin" size={17} />
              <input value="RBU Campus" readOnly />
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
              <input value="08:00 AM" readOnly />
            </div>
          </label>
          <Button>Find Matches</Button>
        </div>
      </section>
      <section className="results-layout">
        <div className="results-list">
          <div className="results-title">
            <div>
              <h2>3 strong matches</h2>
              <p>Sorted by best overall compatibility</p>
            </div>
            <button type="button" className="filter-btn">
              Filters <span>2</span>
            </button>
          </div>
          {matches.map((match) => (
            <MatchCard
              key={match.name}
              match={match}
              requested={requestedDrivers.includes(match.name)}
              onRequest={() => onRequestDriver(match.name)}
            />
          ))}
        </div>
        <aside className="sticky-map">
          <div className="map-top">
            <span>
              <i></i>Your route
            </span>
            <span>
              <i></i>Matched trips
            </span>
            <button type="button">Expand map</button>
          </div>
          <RouteVisual />
          <div className="map-insight">
            <Icon name="route" />
            <div>
              <strong>High route density</strong>
              <span>12 students commute along this corridor</span>
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}

function Trips({
  offeredRides,
  rideRequests,
  onManageRequests,
  onOpenOffer,
}: {
  offeredRides: OfferedRide[];
  rideRequests: RideRequest[];
  onManageRequests: () => void;
  onOpenOffer: () => void;
}) {
  const [tab, setTab] = useState<"upcoming" | "offered" | "completed">("upcoming");

  return (
    <main className="page trips-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MY TRIPS</p>
          <h1>Your commute timeline.</h1>
          <p>Every planned, offered, active and completed shared journey.</p>
        </div>
        <Button icon="plus" onClick={onOpenOffer}>
          Offer a Ride
        </Button>
      </div>
      <div className="tabs">
        <button
          type="button"
          className={tab === "upcoming" ? "active" : ""}
          onClick={() => setTab("upcoming")}
        >
          Upcoming <span>2</span>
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
          Completed <span>18</span>
        </button>
      </div>

      {tab === "upcoming" && (
        <section className="timeline">
          <div className="timeline-day">
            <span>TODAY</span>
            <i></i>
          </div>
          <article className="trip-row featured">
            <div className="trip-time">
              <strong>08:00</strong>
              <span>AM</span>
              <small>in 42 min</small>
            </div>
            <div className="trip-route">
              <div>
                <span></span>
                <i></i>
                <span></span>
              </div>
              <p>
                <strong>Palampur</strong>
                <small>Neugal Café pickup</small>
              </p>
              <Icon name="arrow" />
              <p>
                <strong>RBU Campus</strong>
                <small>Main Gate</small>
              </p>
            </div>
            <div className="trip-people">
              <div className="avatar-stack">
                <span>AS</span>
                <span>RK</span>
                <span>+1</span>
              </div>
              <p>
                <strong>Aman is driving</strong>
                <small>2 passengers · 1 seat left</small>
              </p>
            </div>
            <div className="trip-status">
              <span>CONFIRMED</span>
              <strong>94% matched</strong>
            </div>
            <button type="button" className="round-arrow" aria-label="View trip">
              <Icon name="chevron" />
            </button>
          </article>
          <div className="timeline-day">
            <span>WED, 20 MAR</span>
            <i></i>
          </div>
          <article className="trip-row">
            <div className="trip-time">
              <strong>08:10</strong>
              <span>AM</span>
            </div>
            <div className="trip-route">
              <div>
                <span></span>
                <i></i>
                <span></span>
              </div>
              <p>
                <strong>Palampur</strong>
                <small>Bus Stand</small>
              </p>
              <Icon name="arrow" />
              <p>
                <strong>RBU Campus</strong>
                <small>North Gate</small>
              </p>
            </div>
            <div className="trip-people">
              <div className="avatar-stack">
                <span>NK</span>
              </div>
              <p>
                <strong>Neha is driving</strong>
                <small>1 passenger · 2 seats left</small>
              </p>
            </div>
            <div className="trip-status muted">
              <span>REQUESTED</span>
              <strong>Awaiting response</strong>
            </div>
            <button type="button" className="round-arrow" aria-label="View trip">
              <Icon name="chevron" />
            </button>
          </article>
        </section>
      )}

      {tab === "offered" && (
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
      )}

      {tab === "completed" && (
        <section className="timeline">
          <div className="timeline-day">
            <span>LAST WEEK</span>
            <i></i>
          </div>
          <article className="trip-row completed">
            <div className="trip-time">
              <strong>07:55</strong>
              <span>AM</span>
              <small>14 Mar</small>
            </div>
            <div className="trip-route">
              <div>
                <span></span>
                <i></i>
                <span></span>
              </div>
              <p>
                <strong>Palampur</strong>
              </p>
              <Icon name="arrow" />
              <p>
                <strong>RBU Campus</strong>
              </p>
            </div>
            <div className="completed-impact">
              <span>
                <Icon name="leaf" size={16} />
                ₹42 saved
              </span>
              <span>2.4 kg CO₂ avoided</span>
            </div>
            <div className="trip-status done">
              <span>COMPLETED</span>
              <strong>Shared with 2 students</strong>
            </div>
            <button type="button" className="round-arrow" aria-label="View trip">
              <Icon name="chevron" />
            </button>
          </article>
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
                <span style={{ height: `${h}%` }} className={i === 7 ? "active" : ""}>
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
}: {
  close: () => void;
  publish: (ride: Omit<OfferedRide, "id" | "paused">) => void;
}) {
  const [step, setStep] = useState(1);
  const [pickup, setPickup] = useState("Palampur, Neugal Café");
  const [destination, setDestination] = useState("RBU Campus, Main Gate");
  const [dateLabel, setDateLabel] = useState("Thu · 21 Mar");
  const [departureTime, setDepartureTime] = useState("08:30 AM");
  const [vehicleType, setVehicleType] = useState<"Car" | "Bike">("Car");
  const [seats, setSeats] = useState(2);
  const [maxDetourKm, setMaxDetourKm] = useState(2);
  const [pickupFlexibilityMin, setPickupFlexibilityMin] = useState(10);
  const [airConditioned, setAirConditioned] = useState(true);

  const handleVehicleChange = (type: "Car" | "Bike") => {
    setVehicleType(type);
    if (type === "Bike") setSeats(1);
    else if (seats < 1) setSeats(2);
  };

  const handlePublish = () => {
    const [originCity, ...originRest] = pickup.split(",");
    const [destCity, ...destRest] = destination.split(",");
    publish({
      origin: originCity.trim() || "Palampur",
      originDetail: originRest.join(",").trim() || "Custom Pickup",
      destination: destCity.trim() || "RBU Campus",
      destinationDetail: destRest.join(",").trim() || "Main Gate",
      dateLabel: dateLabel.trim() || "Today",
      departureTime: departureTime.trim() || "08:30 AM",
      vehicleType,
      totalSeats: seats,
      maxDetourKm,
      pickupFlexibilityMin,
      airConditioned,
    });
  };

  return (
    <div className="overlay" onMouseDown={close}>
      <aside className="drawer" onMouseDown={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span>OFFER A RIDE</span>
            <strong>Register your commute</strong>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close drawer">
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
                    <input
                      value={pickup}
                      onChange={(e) => setPickup(e.target.value)}
                    />
                  </div>
                </label>
                <label>
                  <span>DESTINATION</span>
                  <div>
                    <Icon name="pin" />
                    <input
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                    />
                  </div>
                </label>
                <label>
                  <span>DATE</span>
                  <div>
                    <Icon name="calendar" />
                    <input
                      value={dateLabel}
                      onChange={(e) => setDateLabel(e.target.value)}
                    />
                  </div>
                </label>
                <label>
                  <span>DEPARTURE</span>
                  <div>
                    <Icon name="clock" />
                    <input
                      value={departureTime}
                      onChange={(e) => setDepartureTime(e.target.value)}
                    />
                  </div>
                </label>
              </div>
              <RouteVisual compact />
            </>
          )}
          {step === 2 && (
            <>
              <p className="eyebrow">STEP 2 — VEHICLE</p>
              <h2>Tell us about your capacity.</h2>
              <div className="vehicle-choice">
                <button
                  type="button"
                  className={vehicleType === "Car" ? "active" : ""}
                  onClick={() => handleVehicleChange("Car")}
                >
                  <Icon name="car" size={28} />
                  <strong>Car</strong>
                  <span>Up to 4 seats</span>
                </button>
                <button
                  type="button"
                  className={vehicleType === "Bike" ? "active" : ""}
                  onClick={() => handleVehicleChange("Bike")}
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
                      setSeats((s) =>
                        Math.min(vehicleType === "Bike" ? 1 : 4, s + 1)
                      )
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
                {Array.from({ length: vehicleType === "Bike" ? 1 : 3 }).map(
                  (_, idx) => (
                    <span
                      key={idx}
                      className={idx < seats ? "filled" : ""}
                    >
                      <i></i>
                      {idx < seats ? "Open Seat" : "Reserved"}
                    </span>
                  )
                )}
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
                  <strong>{maxDetourKm} km</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="5"
                  value={maxDetourKm}
                  onChange={(e) => setMaxDetourKm(Number(e.target.value))}
                />
                <div>
                  <span>
                    <b>Pickup flexibility</b>
                    <small>Wait time around departure</small>
                  </span>
                  <strong>{pickupFlexibilityMin} min</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="30"
                  step="5"
                  value={pickupFlexibilityMin}
                  onChange={(e) =>
                    setPickupFlexibilityMin(Number(e.target.value))
                  }
                />
                <div>
                  <span>
                    <b>Air conditioning</b>
                    <small>Available during the ride</small>
                  </span>
                  <button
                    type="button"
                    className={`toggle ${airConditioned ? "active" : ""}`}
                    onClick={() => setAirConditioned((v) => !v)}
                    aria-label="Toggle air conditioning"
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
                <RouteVisual compact />
                <div>
                  <span>
                    <small>ROUTE</small>
                    <strong>
                      {pickup.split(",")[0]} → {destination.split(",")[0]}
                    </strong>
                  </span>
                  <span>
                    <small>DEPARTURE</small>
                    <strong>
                      {dateLabel} · {departureTime}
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
                  <strong>
                    ₹{seats * 42} potential passenger savings
                  </strong>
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
            onClick={() => (step < 4 ? setStep(step + 1) : handlePublish())}
          >
            {step < 4 ? "Continue" : "Publish Trip"}
          </Button>
        </div>
      </aside>
    </div>
  );
}

function RebalanceModal({ close }: { close: () => void }) {
  const [accepted, setAccepted] = useState(false);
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
        {!accepted ? (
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
                <Button onClick={() => setAccepted(true)}>Accept</Button>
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
                <Button variant="secondary" onClick={() => setAccepted(true)}>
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
            <h2>You’re riding with Neha.</h2>
            <p>
              Your new trip departs at 08:05 AM with only a 1.0 km detour.
            </p>
            <div>
              <span>
                <strong>2 / 3</strong>
                <small>passengers reassigned</small>
              </span>
              <span>
                <strong>92%</strong>
                <small>new match score</small>
              </span>
            </div>
            <Button onClick={close}>View Updated Trip</Button>
          </div>
        )}
      </section>
    </div>
  );
}

function Profile({ onSignOut }: { onSignOut: () => void }) {
  return (
    <main className="page profile-page">
      <div className="empty-state">
        <span>
          <Icon name="user" size={32} />
        </span>
        <h1>Aditya Sharma</h1>
        <p>Verified RBU student · Palampur</p>
        <div
          style={{
            display: "flex",
            gap: "10px",
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <Button>Manage Profile</Button>
          <Button variant="secondary" onClick={onSignOut}>
            Sign Out
          </Button>
        </div>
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
  const [offeredRides, setOfferedRides] = useState<OfferedRide[]>(
    INITIAL_OFFERED_RIDES
  );
  const [rideRequests, setRideRequests] = useState<RideRequest[]>(
    INITIAL_RIDE_REQUESTS
  );
  const [requestedDrivers, setRequestedDrivers] = useState<string[]>([]);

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

  const handlePublishRide = (rideInput: Omit<OfferedRide, "id" | "paused">) => {
    const newRide: OfferedRide = {
      ...rideInput,
      id: `ride-${Date.now()}`,
      paused: false,
    };
    setOfferedRides((prev) => [newRide, ...prev]);
    setOfferOpen(false);
    notify("Trip published — ready for student requests");
  };

  const handleRequestDriver = (driverName: string) => {
    setRequestedDrivers((prev) =>
      prev.includes(driverName) ? prev : [...prev, driverName]
    );
    notify(`Ride request sent to ${driverName}`);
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
        pendingCount={pendingRequestsCount}
      />
      {active === "home" && (
        <Home
          setActive={setActive}
          openOffer={() => setOfferOpen(true)}
          offeredRides={offeredRides}
          rideRequests={rideRequests}
          onAcceptRequest={handleAcceptRequest}
          onRejectRequest={handleRejectRequest}
        />
      )}
      {active === "find" && (
        <FindRide
          requestedDrivers={requestedDrivers}
          onRequestDriver={handleRequestDriver}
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
          offeredRides={offeredRides}
          rideRequests={rideRequests}
          onManageRequests={() => setActive("requests")}
          onOpenOffer={() => setOfferOpen(true)}
        />
      )}
      {active === "impact" && <Impact />}
      {active === "profile" && (
        <Profile onSignOut={() => setIsAuthenticated(false)} />
      )}
      {offerOpen && (
        <OfferDrawer
          close={() => setOfferOpen(false)}
          publish={handlePublishRide}
        />
      )}
      {rebalanceOpen && (
        <RebalanceModal close={() => setRebalanceOpen(false)} />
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
