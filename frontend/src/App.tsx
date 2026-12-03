import { useState, type ReactNode } from "react";
import AuthScreen from "./components/AuthScreen";

type IconName =
  | "home"
  | "search"
  | "calendar"
  | "leaf"
  | "user"
  | "bell"
  | "arrow"
  | "car"
  | "clock"
  | "pin"
  | "users"
  | "route"
  | "shield"
  | "spark"
  | "chevron"
  | "plus"
  | "close";

const paths: Record<IconName, ReactNode> = {
  home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  leaf: <><path d="M20 4c-8 0-14 4-14 10 0 3 2 5 5 5 6 0 9-7 9-15Z"/><path d="M4 21c3-6 7-9 12-12"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21c.6-5 3.3-7 8-7s7.4 2 8 7"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/></>,
  arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
  car: <><path d="m5 11 2-5h10l2 5"/><rect x="3" y="10" width="18" height="8" rx="2"/><path d="M7 18v2M17 18v2M7 14h.01M17 14h.01"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
  route: <><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M6 17c0-5 12-5 12-10"/></>,
  shield: <><path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10Z"/><path d="m9 12 2 2 4-5"/></>,
  spark: <><path d="m12 3 1.4 4.1L17 9l-3.6 1.9L12 15l-1.4-4.1L7 9l3.6-1.9L12 3ZM5 15l.8 2.2L8 18l-2.2.8L5 21l-.8-2.2L2 18l2.2-.8L5 15ZM19 13l.6 1.4L21 15l-1.4.6L19 17l-.6-1.4L17 15l1.4-.6L19 13Z"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
};

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Logo() {
  return <div className="logo" aria-label="CommuteX home">
    <span className="logo-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 8c4 0 4 5 8 5s4-5 8-5M7 24c4 0 4-5 8-5s4 5 8 5"/><circle cx="7" cy="8" r="2"/><circle cx="23" cy="24" r="2"/></svg></span>
    <span>Commute<span>X</span></span>
  </div>;
}

const navItems = [
  { id: "home", label: "Home", icon: "home" as IconName },
  { id: "find", label: "Find a Ride", short: "Find", icon: "search" as IconName },
  { id: "offer", label: "Offer a Ride", short: "Offer", icon: "plus" as IconName },
  { id: "trips", label: "My Trips", short: "Trips", icon: "calendar" as IconName },
  { id: "impact", label: "Impact", icon: "leaf" as IconName },
];

function Button({ children, variant = "primary", icon, onClick, disabled = false }: { children: ReactNode; variant?: "primary" | "secondary" | "text"; icon?: IconName; onClick?: () => void; disabled?: boolean }) {
  return <button className={`btn btn-${variant}`} onClick={onClick} disabled={disabled}>{children}{icon && <Icon name={icon} size={18}/>}</button>;
}

function MatchRing({ value, small = false }: { value: number; small?: boolean }) {
  return <div className={`match-ring ${small ? "small" : ""}`} style={{ "--score": `${value * 3.6}deg` } as React.CSSProperties}>
    <div><strong>{value}%</strong><span>MATCH</span></div>
  </div>;
}

function RouteVisual({ compact = false }: { compact?: boolean }) {
  return <div className={`route-visual ${compact ? "compact" : ""}`} aria-label="Route map from Palampur to RBU">
    <svg viewBox="0 0 700 330" preserveAspectRatio="none" aria-hidden="true">
      <path className="road" d="M-20 250C95 235 105 102 220 126s142 135 252 75S563 59 728 92"/>
      <path className="road thin" d="M76 355c40-103 114-94 175-155S350 60 413-30"/>
      <path className="road thin" d="M252 350c12-82 75-96 155-106s171 39 318-15"/>
      <path className="route-shadow" d="M56 252C119 231 133 126 220 137s141 116 238 70S550 93 644 92"/>
      <path className="route-line" d="M56 252C119 231 133 126 220 137s141 116 238 70S550 93 644 92"/>
      <path className="overlap-line" d="M220 137c74 13 141 116 238 70"/>
    </svg>
    <div className="map-label origin"><span className="marker home-marker"><Icon name="home" size={14}/></span><span><b>Palampur</b><small>Your pickup</small></span></div>
    <div className="map-label campus"><span className="marker campus-marker"><Icon name="pin" size={14}/></span><span><b>RBU Campus</b><small>08:42 arrival</small></span></div>
    <div className="car-marker"><Icon name="car" size={16}/><span>2 seats</span></div>
    {!compact && <><span className="student-dot one"></span><span className="student-dot two"></span><div className="map-key"><span><i></i>Your route</span><span><i></i>96% overlap</span></div></>}
  </div>;
}

function Header({ active, setActive, showRebalance }: { active: string; setActive: (id: string) => void; showRebalance: () => void }) {
  return <><header className="topbar">
    <Logo/>
    <nav className="desktop-nav" aria-label="Primary navigation">
      {navItems.map(item => <button key={item.id} className={active === item.id ? "active" : ""} onClick={() => setActive(item.id)}>{item.label}</button>)}
    </nav>
    <div className="header-actions">
      <button className="icon-btn notification" onClick={showRebalance} aria-label="Notifications"><Icon name="bell"/><span></span></button>
      <button className="profile-btn" aria-label="Profile"><span>AS</span><div><b>Aditya</b><small>RBU Student</small></div><Icon name="chevron" size={15}/></button>
    </div>
  </header>
  <nav className="mobile-nav" aria-label="Mobile navigation">
    {navItems.filter(i => i.id !== "offer").map(item => <button key={item.id} className={active === item.id ? "active" : ""} onClick={() => setActive(item.id)}><Icon name={item.icon}/><span>{item.short || item.label}</span></button>)}
    <button className={active === "profile" ? "active" : ""} onClick={() => setActive("profile")}><Icon name="user"/><span>Profile</span></button>
  </nav></>;
}

function ImpactStrip() {
  return <section className="impact-strip">
    <div className="impact-intro"><span><Icon name="leaf" size={18}/></span><div><small>QUICK IMPACT</small><strong>Today’s shared commute</strong></div></div>
    <div className="impact-stat"><strong>₹42</strong><span>saved today</span></div>
    <div className="impact-stat"><strong>2.4 kg</strong><span>CO₂ avoided</span></div>
    <div className="impact-stat"><strong>1</strong><span>shared seat</span></div>
    <div className="impact-note"><Icon name="spark" size={18}/><span>You’re in the top 18% of campus commuters this month</span></div>
  </section>;
}

function Home({ setActive, openOffer }: { setActive: (id: string) => void; openOffer: () => void }) {
  return <main className="page home-page">
    <section className="welcome-row">
      <div><p className="eyebrow">MONDAY, 18 MARCH</p><h1>Good morning, Aditya.</h1><p>Where are you heading today?</p></div>
      <div className="trust-note"><Icon name="shield" size={18}/><span><b>Verified network</b><small>RBU students only</small></span></div>
    </section>

    <section className="commute-planner">
      <div className="planner-copy">
        <div className="section-label"><span></span>TODAY’S COMMUTE</div>
        <div className="route-points">
          <div><span className="point start"></span><p><small>FROM</small><strong>Palampur</strong><span>Near Neugal Café</span></p></div>
          <div className="route-stem"></div>
          <div><span className="point end"></span><p><small>TO</small><strong>RBU Campus</strong><span>Main Gate</span></p></div>
        </div>
        <div className="departure"><Icon name="clock" size={18}/><span><small>DEPARTURE</small><strong>08:00 AM</strong></span><button>Change</button></div>
        <div className="planner-actions"><Button onClick={() => setActive("find")} icon="arrow">Find My Ride</Button><Button variant="secondary" onClick={openOffer}>Offer a Ride</Button></div>
      </div>
      <div className="planner-map">
        <RouteVisual/>
        <div className="match-float"><MatchRing value={94} small/><div><strong>Excellent match available</strong><span><b>2 seats</b> · ₹42 estimated saving</span></div><Icon name="chevron"/></div>
      </div>
    </section>
    <ImpactStrip/>
    <section className="next-section">
      <div><p className="eyebrow">HOW COMMUTEX WORKS</p><h2>One route, shared intelligently.</h2></div>
      <div className="process-line">
        {[
          ["01", "Plan", "Register your commute"],
          ["02", "Match", "Routes, time & capacity"],
          ["03", "Share", "Travel with verified students"],
          ["04", "Save", "Track cost and CO₂ impact"],
        ].map((item, i) => <div className="process-step" key={item[1]}><span>{item[0]}</span><div><strong>{item[1]}</strong><small>{item[2]}</small></div>{i < 3 && <Icon name="arrow" size={18}/>}</div>)}
      </div>
    </section>
  </main>;
}

const matches = [
  { name: "Aman Sharma", initials: "AS", score: 94, time: "8:05 AM", overlap: 96, compatibility: 91, detour: "1.2 km", seats: 2, saving: 42, tone: "green" },
  { name: "Neha Kapoor", initials: "NK", score: 89, time: "8:10 AM", overlap: 92, compatibility: 86, detour: "0.8 km", seats: 1, saving: 38, tone: "sand" },
  { name: "Arjun Mehta", initials: "AM", score: 84, time: "7:50 AM", overlap: 88, compatibility: 82, detour: "1.6 km", seats: 3, saving: 35, tone: "blue" },
];

function MatchCard({ match, onRequest }: { match: typeof matches[0]; onRequest: () => void }) {
  return <article className="match-card">
    <div className="match-head">
      <div className={`avatar ${match.tone}`}>{match.initials}<span><Icon name="shield" size={10}/></span></div>
      <div className="person"><h3>{match.name}</h3><p>Verified RBU Student <span>• 24 shared trips</span></p></div>
      <MatchRing value={match.score} small/>
    </div>
    <div className="mini-route"><span></span><strong>Palampur</strong><i></i><Icon name="car" size={17}/><i></i><span></span><strong>RBU</strong><b>{match.time}</b></div>
    <div className="match-metrics">
      <div><span>Route overlap</span><strong>{match.overlap}%</strong><i><em style={{ width: `${match.overlap}%` }}></em></i></div>
      <div><span>Time compatibility</span><strong>{match.compatibility}%</strong><i><em style={{ width: `${match.compatibility}%` }}></em></i></div>
      <div><span>Detour</span><strong>{match.detour}</strong></div>
      <div><span>Seats</span><strong>{match.seats} available</strong></div>
    </div>
    <p className="why-match"><Icon name="spark" size={16}/><span>Recommended because your routes overlap by <b>{match.overlap}%</b> and departure times are only {Math.abs(480 - Number(match.time.split(":")[1].split(" ")[0])) || 5} minutes apart.</span></p>
    <div className="match-footer"><span><small>YOU SAVE</small><strong>₹{match.saving}</strong></span><div><Button variant="text">View Route</Button><Button onClick={onRequest}>Request Ride</Button></div></div>
  </article>;
}

function FindRide({ showToast }: { showToast: () => void }) {
  return <main className="find-page">
    <section className="search-header page">
      <div><p className="eyebrow">SMART ROUTE MATCHING</p><h1>Find your best commute.</h1><p>We compare route overlap, departure time, detour and available capacity.</p></div>
      <div className="search-bar">
        <label><span>FROM</span><div><Icon name="pin" size={17}/><input value="Palampur" readOnly/></div></label>
        <label><span>TO</span><div><Icon name="pin" size={17}/><input value="RBU Campus" readOnly/></div></label>
        <label><span>DATE</span><div><Icon name="calendar" size={17}/><input value="Today" readOnly/></div></label>
        <label><span>DEPARTURE</span><div><Icon name="clock" size={17}/><input value="08:00 AM" readOnly/></div></label>
        <Button>Find Matches</Button>
      </div>
    </section>
    <section className="results-layout">
      <div className="results-list">
        <div className="results-title"><div><h2>3 strong matches</h2><p>Sorted by best overall compatibility</p></div><button className="filter-btn">Filters <span>2</span></button></div>
        {matches.map(match => <MatchCard key={match.name} match={match} onRequest={showToast}/>)}
      </div>
      <aside className="sticky-map">
        <div className="map-top"><span><i></i>Your route</span><span><i></i>Matched trips</span><button>Expand map</button></div>
        <RouteVisual/>
        <div className="map-insight"><Icon name="route"/><div><strong>High route density</strong><span>12 students commute along this corridor</span></div></div>
      </aside>
    </section>
  </main>;
}

function Trips() {
  return <main className="page trips-page">
    <div className="page-heading"><div><p className="eyebrow">MY TRIPS</p><h1>Your commute timeline.</h1><p>Every planned, active and completed shared journey.</p></div><Button icon="plus">Plan a Trip</Button></div>
    <div className="tabs"><button className="active">Upcoming <span>2</span></button><button>Active</button><button>Completed <span>18</span></button></div>
    <section className="timeline">
      <div className="timeline-day"><span>TODAY</span><i></i></div>
      <article className="trip-row featured">
        <div className="trip-time"><strong>08:00</strong><span>AM</span><small>in 42 min</small></div>
        <div className="trip-route"><div><span></span><i></i><span></span></div><p><strong>Palampur</strong><small>Neugal Café pickup</small></p><Icon name="arrow"/><p><strong>RBU Campus</strong><small>Main Gate</small></p></div>
        <div className="trip-people"><div className="avatar-stack"><span>AS</span><span>RK</span><span>+1</span></div><p><strong>Aman is driving</strong><small>2 passengers · 1 seat left</small></p></div>
        <div className="trip-status"><span>CONFIRMED</span><strong>94% matched</strong></div>
        <button className="round-arrow"><Icon name="chevron"/></button>
      </article>
      <div className="timeline-day"><span>WED, 20 MAR</span><i></i></div>
      <article className="trip-row">
        <div className="trip-time"><strong>08:10</strong><span>AM</span></div>
        <div className="trip-route"><div><span></span><i></i><span></span></div><p><strong>Palampur</strong><small>Bus Stand</small></p><Icon name="arrow"/><p><strong>RBU Campus</strong><small>North Gate</small></p></div>
        <div className="trip-people"><div className="avatar-stack"><span>NK</span></div><p><strong>Neha is driving</strong><small>1 passenger · 2 seats left</small></p></div>
        <div className="trip-status muted"><span>REQUESTED</span><strong>Awaiting response</strong></div>
        <button className="round-arrow"><Icon name="chevron"/></button>
      </article>
      <div className="timeline-day"><span>LAST WEEK</span><i></i></div>
      <article className="trip-row completed">
        <div className="trip-time"><strong>07:55</strong><span>AM</span><small>14 Mar</small></div>
        <div className="trip-route"><div><span></span><i></i><span></span></div><p><strong>Palampur</strong></p><Icon name="arrow"/><p><strong>RBU Campus</strong></p></div>
        <div className="completed-impact"><span><Icon name="leaf" size={16}/>₹42 saved</span><span>2.4 kg CO₂ avoided</span></div>
        <div className="trip-status done"><span>COMPLETED</span><strong>Shared with 2 students</strong></div>
        <button className="round-arrow"><Icon name="chevron"/></button>
      </article>
    </section>
  </main>;
}

function Impact() {
  return <main className="page impact-page">
    <div className="impact-hero">
      <div><p className="eyebrow">YOUR IMPACT · MARCH</p><h1>Your commute is making<br/>a difference.</h1><p>Every shared route reduces cost, traffic and unnecessary emissions.</p></div>
      <div className="big-saving"><small>TOTAL SAVED</small><strong><sup>₹</sup>1,240</strong><span><i>+18%</i> from last month</span></div>
    </div>
    <section className="impact-grid">
      <div className="chart-panel">
        <div className="panel-heading"><div><span>WEEKLY SAVINGS</span><strong>₹326 <small>this week</small></strong></div><button>Last 8 weeks <Icon name="chevron" size={14}/></button></div>
        <div className="bar-chart">
          {[38,55,48,71,60,78,68,92].map((h, i) => <div key={i}><span style={{ height: `${h}%` }} className={i === 7 ? "active" : ""}>{i === 7 && <b>₹326</b>}</span><small>W{i+1}</small></div>)}
        </div>
      </div>
      <div className="impact-totals">
        <div><span className="metric-icon"><Icon name="route"/></span><strong>18</strong><p>shared trips</p><small>6 this month</small></div>
        <div><span className="metric-icon"><Icon name="leaf"/></span><strong>42 kg</strong><p>CO₂ avoided</p><small>≈ 2 planted trees</small></div>
        <div><span className="metric-icon"><Icon name="users"/></span><strong>27</strong><p>shared seats</p><small>72% utilization</small></div>
      </div>
      <div className="distance-story">
        <div className="orbit"><span>86<small>KM</small></span><i></i><i></i><i></i></div>
        <div><p className="eyebrow">THIS MONTH</p><h2>You avoided approximately 86 km of unnecessary vehicle travel.</h2><p>That’s roughly the distance from Palampur to Mandi—removed from the road through better seat sharing.</p></div>
      </div>
      <div className="community-panel">
        <div><p className="eyebrow">RBU COMMUNITY</p><h2>Together, students are travelling smarter.</h2></div>
        <div className="community-stats"><span><strong>₹52.4K</strong><small>total saved</small></span><span><strong>432</strong><small>shared trips</small></span><span><strong>680 kg</strong><small>CO₂ avoided</small></span></div>
      </div>
    </section>
  </main>;
}

function OfferDrawer({ close, publish }: { close: () => void; publish: () => void }) {
  const [step, setStep] = useState(1);
  return <div className="overlay" onMouseDown={close}><aside className="drawer" onMouseDown={e => e.stopPropagation()}>
    <div className="drawer-head"><div><span>OFFER A RIDE</span><strong>Register your commute</strong></div><button className="icon-btn" onClick={close}><Icon name="close"/></button></div>
    <div className="stepper">{["Route","Vehicle","Preferences","Review"].map((label, i) => <div className={step >= i+1 ? "active" : ""} key={label}><span>{step > i+1 ? "✓" : i+1}</span><small>{label}</small></div>)}</div>
    <div className="drawer-body">
      {step === 1 && <><p className="eyebrow">STEP 1 — ROUTE</p><h2>Where are you driving?</h2><div className="form-grid"><label><span>PICKUP</span><div><Icon name="pin"/><input value="Palampur, Neugal Café" readOnly/></div></label><label><span>DESTINATION</span><div><Icon name="pin"/><input value="RBU Campus, Main Gate" readOnly/></div></label><label><span>DATE</span><div><Icon name="calendar"/><input value="Monday, 18 March" readOnly/></div></label><label><span>DEPARTURE</span><div><Icon name="clock"/><input value="08:00 AM" readOnly/></div></label></div><RouteVisual compact/></>}
      {step === 2 && <><p className="eyebrow">STEP 2 — VEHICLE</p><h2>Tell us about your capacity.</h2><div className="vehicle-choice"><button className="active"><Icon name="car" size={28}/><strong>Car</strong><span>Up to 4 seats</span></button><button><Icon name="route" size={28}/><strong>Bike</strong><span>1 passenger</span></button></div><div className="seat-control"><div><span>AVAILABLE SEATS</span><strong>How many students can join?</strong></div><div><button>−</button><strong>2</strong><button>+</button></div></div><div className="seat-map"><span><i>D</i>Driver</span><span className="filled"><i></i>Passenger</span><span className="filled"><i></i>Passenger</span><span><i></i>Available</span></div></>}
      {step === 3 && <><p className="eyebrow">STEP 3 — PREFERENCES</p><h2>Set your ride preferences.</h2><div className="preference-list"><div><span><b>Maximum detour</b><small>How far can you divert for pickup?</small></span><strong>2 km</strong></div><input type="range" min="0" max="5" defaultValue="2"/><div><span><b>Pickup flexibility</b><small>Wait time around departure</small></span><strong>10 min</strong></div><input type="range" min="0" max="30" defaultValue="10"/><div><span><b>Air conditioning</b><small>Available during the ride</small></span><button className="toggle active"><i></i></button></div></div></>}
      {step === 4 && <><p className="eyebrow">STEP 4 — REVIEW</p><h2>Your trip is ready to share.</h2><div className="review-route"><RouteVisual compact/><div><span><small>ROUTE</small><strong>Palampur → RBU Campus</strong></span><span><small>DEPARTURE</small><strong>18 Mar · 08:00 AM</strong></span><span><small>CAPACITY</small><strong>2 available seats</strong></span></div></div><div className="review-impact"><Icon name="leaf"/><span><strong>₹84 potential passenger savings</strong><small>This trip could avoid an estimated 4.8 kg CO₂.</small></span></div></>}
    </div>
    <div className="drawer-footer">{step > 1 ? <Button variant="text" onClick={() => setStep(step-1)}>Back</Button> : <span></span>}<Button icon={step < 4 ? "arrow" : undefined} onClick={() => step < 4 ? setStep(step+1) : publish()}>{step < 4 ? "Continue" : "Publish Trip"}</Button></div>
  </aside></div>;
}

function RebalanceModal({ close }: { close: () => void }) {
  const [accepted, setAccepted] = useState(false);
  return <div className="overlay rebalance-overlay" onMouseDown={close}><section className="rebalance-modal" onMouseDown={e => e.stopPropagation()}>
    <button className="icon-btn close-modal" onClick={close}><Icon name="close"/></button>
    {!accepted ? <><div className="disruption-label"><span><Icon name="route"/></span><div><small>TRIP DISRUPTION</small><strong>Your driver cancelled</strong></div></div>
      <h2>We’re rebalancing your commute.</h2><p className="modal-sub">CommuteX found two active trips with available capacity along your route.</p>
      <div className="rebalance-flow">{["Cancelled trip","Recalculate","Find capacity","Reassign"].map((x,i)=><div className={i === 0 ? "warning" : i < 3 ? "active" : ""} key={x}><span>{i === 0 ? "!" : i+1}</span><small>{x}</small>{i<3 && <Icon name="arrow" size={15}/>}</div>)}</div>
      <div className="alternate-list">
        <article><div className="avatar green">NK</div><div><strong>Neha’s Car</strong><span>08:05 AM · 2 seats</span></div><MatchRing value={92} small/><span className="detour">1.0 km<small>detour</small></span><Button onClick={()=>setAccepted(true)}>Accept</Button></article>
        <article><div className="avatar blue">AM</div><div><strong>Arjun’s Car</strong><span>08:15 AM · 1 seat</span></div><MatchRing value={87} small/><span className="detour">1.6 km<small>detour</small></span><Button variant="secondary" onClick={()=>setAccepted(true)}>Accept</Button></article>
      </div>
      <p className="safe-note"><Icon name="shield" size={17}/> Your original payment and preferences will transfer automatically.</p>
    </> : <div className="success-state"><span className="success-icon"><Icon name="shield" size={34}/></span><p className="eyebrow">TRIP SUCCESSFULLY REBALANCED</p><h2>You’re riding with Neha.</h2><p>Your new trip departs at 08:05 AM with only a 1.0 km detour.</p><div><span><strong>2 / 3</strong><small>passengers reassigned</small></span><span><strong>92%</strong><small>new match score</small></span></div><Button onClick={close}>View Updated Trip</Button></div>}
  </section></div>;
}

function Profile({ onSignOut }: { onSignOut: () => void }) {
  return <main className="page profile-page"><div className="empty-state"><span><Icon name="user" size={32}/></span><h1>Aditya Sharma</h1><p>Verified RBU student · Palampur</p><div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}><Button>Manage Profile</Button><Button variant="secondary" onClick={onSignOut}>Sign Out</Button></div></div></main>;
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [active, setActive] = useState("home");
  const [offerOpen, setOfferOpen] = useState(false);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [toast, setToast] = useState("");

  const navigate = (id: string) => {
    if (id === "offer") setOfferOpen(true);
    else setActive(id);
  };
  const notify = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(""), 3200);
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

  return <div className="app-shell">
    <Header active={active} setActive={navigate} showRebalance={() => setRebalanceOpen(true)}/>
    {active === "home" && <Home setActive={setActive} openOffer={() => setOfferOpen(true)}/>}
    {active === "find" && <FindRide showToast={() => notify("Ride request sent to Aman")}/>}
    {active === "trips" && <Trips/>}
    {active === "impact" && <Impact/>}
    {active === "profile" && <Profile onSignOut={() => setIsAuthenticated(false)}/>}
    {offerOpen && <OfferDrawer close={() => setOfferOpen(false)} publish={() => {setOfferOpen(false); notify("Trip published — matching students now");}}/>}
    {rebalanceOpen && <RebalanceModal close={() => setRebalanceOpen(false)}/>}
    {toast && <div className="toast"><span><Icon name="shield" size={18}/></span><div><strong>{toast}</strong><small>We’ll notify you when there’s an update.</small></div></div>}
  </div>;
}
