import { useMemo, useState } from "react";
import {
  getFilledSeats,
  type OfferedRide,
  type RequestStatus,
  type RideRequest,
} from "../types/commute";
import { Button, Icon, MatchRing } from "./ui";

interface ProviderActionsProps {
  offeredRides: OfferedRide[];
  requests: RideRequest[];
  onAccept: (requestId: string) => void;
  onReject: (requestId: string) => void;
  onResetStatus?: (requestId: string) => void;
}

interface ProviderDashboardProps extends ProviderActionsProps {
  onManageAll: () => void;
  onOpenOffer: () => void;
}

interface RideRequestsPageProps extends ProviderActionsProps {
  onToggleRidePaused: (rideId: string) => void;
  onOpenOffer: () => void;
}

const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "PENDING REVIEW",
  accepted: "ACCEPTED",
  rejected: "DECLINED",
};

function RideRequestCard({
  request,
  ride,
  seatsRemaining,
  compact = false,
  onAccept,
  onReject,
  onResetStatus,
}: {
  request: RideRequest;
  ride?: OfferedRide;
  seatsRemaining: number;
  compact?: boolean;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onResetStatus?: (id: string) => void;
}) {
  const hasCapacity = seatsRemaining >= request.seatsRequested;
  const ridePaused = Boolean(ride?.paused);
  const canAccept = hasCapacity && !ridePaused;

  return (
    <article className={`request-card status-${request.status} ${compact ? "compact" : ""}`}>
      <div className="request-card-top">
        <div className={`avatar ${request.requesterTone}`}>
          {request.requesterProfilePicture ? (
            <img
              src={request.requesterProfilePicture}
              alt={request.requesterName}
              style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
            />
          ) : (
            request.requesterInitials
          )}
          <span>
            <Icon name="shield" size={10} />
          </span>
        </div>

        <div className="request-person">
          <div className="request-name-row">
            <h3>{request.requesterName}</h3>
            <span className={`status-pill ${request.status}`}>
              {STATUS_LABELS[request.status]}
            </span>
          </div>
          <p>
            {request.department} · {request.sharedTripsCount} shared trips ·{" "}
            <span>{request.requestedAt}</span>
          </p>
        </div>

        <MatchRing value={request.matchScore} small />
      </div>

      {ride && (
        <div className="request-ride-strip">
          <span className="request-ride-route">
            <Icon name="car" size={14} />
            <strong>
              {ride.origin} → {ride.destination}
            </strong>
          </span>
          <span>
            {ride.dateLabel} · {ride.departureTime}
          </span>
          <span className="request-seats-left">
            {seatsRemaining} {seatsRemaining === 1 ? "seat" : "seats"} left
          </span>
        </div>
      )}

      <div className="request-metrics">
        <div>
          <span>Pickup stop</span>
          <strong>{request.pickupPoint}</strong>
        </div>
        <div>
          <span>Added detour</span>
          <strong>+{request.detourKm.toFixed(1)} km</strong>
        </div>
        <div>
          <span>Route overlap</span>
          <strong>{request.overlapPercent}%</strong>
        </div>
        <div>
          <span>Seats needed</span>
          <strong>
            {request.seatsRequested} {request.seatsRequested === 1 ? "seat" : "seats"}
          </strong>
        </div>
      </div>

      {request.note && (
        <p className="request-note">
          <Icon name="spark" size={15} />
          <span>“{request.note}”</span>
        </p>
      )}

      {(request.requesterPhone || request.requesterEmail) && (
        <div
          className="booking-contact-row"
          style={{
            padding: "8px 12px",
            borderRadius: "10px",
            background: request.status === "accepted" ? "rgba(22, 163, 74, 0.08)" : "rgba(15, 23, 42, 0.04)",
            marginBottom: "10px",
            fontSize: "12px",
            display: "flex",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <span>
            <strong>Passenger Contact:</strong>
          </span>
          {request.requesterPhone && (
            <span>
              Phone: <strong>{request.requesterPhone}</strong>
            </span>
          )}
          {request.requesterEmail && (
            <span>
              Email: <strong>{request.requesterEmail}</strong>
            </span>
          )}
        </div>
      )}

      <div className="request-footer">
        <span className="request-saving">
          <small>SHARED COST OFFSET</small>
          <strong>+₹{request.estimatedShareSaving}</strong>
        </span>

        <div className="request-actions">
          {request.status === "pending" && (
            <>
              <Button
                variant="danger"
                icon="close"
                onClick={() => onReject(request.id)}
              >
                Reject
              </Button>
              <Button
                variant="primary"
                icon="check"
                disabled={!canAccept}
                onClick={() => onAccept(request.id)}
              >
                {ridePaused
                  ? "Ride paused"
                  : !hasCapacity
                    ? "Ride full"
                    : "Accept"}
              </Button>
            </>
          )}

          {request.status === "accepted" && (
            <>
              {onResetStatus && (
                <Button
                  variant="secondary"
                  onClick={() => onResetStatus(request.id)}
                >
                  Move to Pending
                </Button>
              )}
              <Button
                variant="danger"
                icon="close"
                onClick={() => onReject(request.id)}
              >
                Remove Rider
              </Button>
            </>
          )}

          {request.status === "rejected" && (
            <>
              {onResetStatus && (
                <Button
                  variant="text"
                  onClick={() => onResetStatus(request.id)}
                >
                  Reopen
                </Button>
              )}
              <Button
                variant="primary"
                icon="check"
                disabled={!canAccept}
                onClick={() => onAccept(request.id)}
              >
                {ridePaused
                  ? "Ride paused"
                  : !hasCapacity
                    ? "No seats left"
                    : "Accept Instead"}
              </Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export function ProviderDashboardSection({
  offeredRides,
  requests,
  onAccept,
  onReject,
  onManageAll,
  onOpenOffer,
}: ProviderDashboardProps) {
  const pendingRequests = useMemo(
    () => requests.filter((req) => req.status === "pending"),
    [requests]
  );
  const acceptedCount = useMemo(
    () => requests.filter((req) => req.status === "accepted").length,
    [requests]
  );
  const totalOpenSeats = useMemo(
    () =>
      offeredRides.reduce((sum, ride) => {
        if (ride.paused) return sum;
        const filled = getFilledSeats(ride.id, requests);
        return sum + Math.max(0, ride.totalSeats - filled);
      }, 0),
    [offeredRides, requests]
  );

  const rideMap = useMemo(
    () => new Map(offeredRides.map((ride) => [ride.id, ride])),
    [offeredRides]
  );

  const featuredPending = pendingRequests.slice(0, 2);

  return (
    <section className="provider-dashboard" aria-label="Ride provider dashboard">
      <div className="provider-dash-head">
        <div>
          <p className="eyebrow">YOUR OFFERED RIDES · PROVIDER DASHBOARD</p>
          <h2>Manage incoming ride requests.</h2>
          <p className="provider-dash-sub">
            Review students requesting to join your offered commute and accept or
            reject them right here.
          </p>
        </div>

        <div className="provider-dash-cta">
          <div className="provider-summary-pills">
            <span>
              <b>{pendingRequests.length}</b> pending
            </span>
            <span>
              <b>{acceptedCount}</b> accepted
            </span>
            <span>
              <b>{totalOpenSeats}</b> seats open
            </span>
          </div>
          <Button variant="secondary" icon="arrow" onClick={onManageAll}>
            View All Requests ({requests.length})
          </Button>
        </div>
      </div>

      <div className="provider-dash-grid">
        <div className="provider-rides-column">
          <div className="column-label">
            <span>ACTIVE OFFERED RIDES</span>
            <button type="button" onClick={onOpenOffer}>
              + Offer new ride
            </button>
          </div>

          {offeredRides.map((ride) => {
            const filled = getFilledSeats(ride.id, requests);
            const open = Math.max(0, ride.totalSeats - filled);
            const ridePending = requests.filter(
              (r) => r.rideId === ride.id && r.status === "pending"
            ).length;
            const confirmedRiders = requests.filter(
              (r) => r.rideId === ride.id && r.status === "accepted"
            );

            return (
              <div
                key={ride.id}
                className={`offered-mini-card ${ride.paused ? "paused" : ""}`}
              >
                <div className="offered-mini-top">
                  <div>
                    <small>
                      {ride.dateLabel} · {ride.departureTime}
                    </small>
                    <strong>
                      {ride.origin} → {ride.destination}
                    </strong>
                  </div>
                  <span
                    className={`seat-badge ${
                      ride.paused ? "paused" : open === 0 ? "full" : ""
                    }`}
                  >
                    {ride.paused
                      ? "Paused"
                      : open === 0
                        ? "Full"
                        : `${open} of ${ride.totalSeats} seats left`}
                  </span>
                </div>

                <div className="offered-mini-meta">
                  <span>
                    <Icon name="car" size={14} /> {ride.vehicleType} · Max{" "}
                    {ride.maxDetourKm} km detour
                  </span>
                  {ridePending > 0 && (
                    <span className="pending-dot-tag">
                      {ridePending} awaiting review
                    </span>
                  )}
                </div>

                <div className="offered-mini-riders">
                  {confirmedRiders.length > 0 ? (
                    <>
                      <div className="avatar-stack">
                        {confirmedRiders.map((rider) => (
                          <span key={rider.id}>{rider.requesterInitials}</span>
                        ))}
                      </div>
                      <small>
                        {confirmedRiders.map((r) => r.requesterName).join(", ")}{" "}
                        confirmed
                      </small>
                    </>
                  ) : (
                    <small>No confirmed passengers yet</small>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="provider-requests-column">
          <div className="column-label">
            <span>PENDING PASSENGER REQUESTS</span>
            {pendingRequests.length > 2 && (
              <button type="button" onClick={onManageAll}>
                See all {pendingRequests.length} pending →
              </button>
            )}
          </div>

          {featuredPending.length > 0 ? (
            <div className="provider-cards-stack">
              {featuredPending.map((req) => {
                const ride = rideMap.get(req.rideId);
                const filled = ride ? getFilledSeats(ride.id, requests) : 0;
                const remaining = ride ? Math.max(0, ride.totalSeats - filled) : 0;
                return (
                  <RideRequestCard
                    key={req.id}
                    request={req}
                    ride={ride}
                    seatsRemaining={remaining}
                    compact
                    onAccept={onAccept}
                    onReject={onReject}
                  />
                );
              })}
            </div>
          ) : (
            <div className="provider-empty-card">
              <span>
                <Icon name="check" size={22} />
              </span>
              <h3>All pending requests reviewed</h3>
              <p>
                You’ve handled every incoming request. Open the full requests
                manager to review accepted riders or reconsider declined ones.
              </p>
              <Button variant="secondary" icon="arrow" onClick={onManageAll}>
                Open Ride Requests Manager
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function RideRequestsPage({
  offeredRides,
  requests,
  onAccept,
  onReject,
  onResetStatus,
  onToggleRidePaused,
  onOpenOffer,
}: RideRequestsPageProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | RequestStatus>("all");
  const [selectedRideId, setSelectedRideId] = useState<string>("all");

  const rideMap = useMemo(
    () => new Map(offeredRides.map((ride) => [ride.id, ride])),
    [offeredRides]
  );

  const counts = useMemo(() => {
    const scoped =
      selectedRideId === "all"
        ? requests
        : requests.filter((req) => req.rideId === selectedRideId);

    return {
      all: scoped.length,
      pending: scoped.filter((r) => r.status === "pending").length,
      accepted: scoped.filter((r) => r.status === "accepted").length,
      rejected: scoped.filter((r) => r.status === "rejected").length,
    };
  }, [requests, selectedRideId]);

  const totalOpenSeats = useMemo(
    () =>
      offeredRides.reduce((sum, ride) => {
        if (ride.paused) return sum;
        return sum + Math.max(0, ride.totalSeats - getFilledSeats(ride.id, requests));
      }, 0),
    [offeredRides, requests]
  );

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (selectedRideId !== "all" && req.rideId !== selectedRideId) return false;
      if (statusFilter !== "all" && req.status !== statusFilter) return false;
      return true;
    });
  }, [requests, selectedRideId, statusFilter]);

  return (
    <main className="page requests-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">RIDE PROVIDER HUB</p>
          <h1>Manage ride requests.</h1>
          <p>
            View every student requesting to join your rides, inspect pickup
            detours, and manage seat confirmations.
          </p>
        </div>
        <Button icon="plus" onClick={onOpenOffer}>
          Offer a Ride
        </Button>
      </div>

      <section className="provider-kpis" aria-label="Provider summary metrics">
        <div className="kpi-card highlight">
          <span>PENDING REQUESTS</span>
          <strong>{requests.filter((r) => r.status === "pending").length}</strong>
          <small>Awaiting your response</small>
        </div>
        <div className="kpi-card">
          <span>ACCEPTED RIDERS</span>
          <strong>{requests.filter((r) => r.status === "accepted").length}</strong>
          <small>Confirmed seats filled</small>
        </div>
        <div className="kpi-card">
          <span>AVAILABLE SEATS</span>
          <strong>{totalOpenSeats}</strong>
          <small>Open across active rides</small>
        </div>
        <div className="kpi-card">
          <span>OFFERED RIDES</span>
          <strong>{offeredRides.length}</strong>
          <small>Published commutes</small>
        </div>
      </section>

      <section className="offered-rides-strip" aria-label="Filter by offered ride">
        <div className="strip-header">
          <div>
            <h2>Your offered rides</h2>
            <p>Select a ride to filter its requests, or pause new bookings.</p>
          </div>
          {selectedRideId !== "all" && (
            <button
              type="button"
              className="reset-filter-link"
              onClick={() => setSelectedRideId("all")}
            >
              Show all rides
            </button>
          )}
        </div>

        <div className="offered-rides-grid">
          {offeredRides.map((ride) => {
            const filled = getFilledSeats(ride.id, requests);
            const remaining = Math.max(0, ride.totalSeats - filled);
            const rideRequestsCount = requests.filter(
              (r) => r.rideId === ride.id
            ).length;
            const ridePendingCount = requests.filter(
              (r) => r.rideId === ride.id && r.status === "pending"
            ).length;
            const isSelected = selectedRideId === ride.id;

            return (
              <div
                key={ride.id}
                className={`offered-ride-card ${isSelected ? "selected" : ""} ${
                  ride.paused ? "paused" : ""
                }`}
              >
                <button
                  type="button"
                  className="offered-ride-select"
                  onClick={() =>
                    setSelectedRideId(isSelected ? "all" : ride.id)
                  }
                >
                  <div className="offered-ride-meta">
                    <span>
                      {ride.dateLabel} · {ride.departureTime}
                    </span>
                    {ridePendingCount > 0 && (
                      <span className="pending-pill">
                        {ridePendingCount} pending
                      </span>
                    )}
                  </div>
                  <strong>
                    {ride.origin} → {ride.destination}
                  </strong>
                  <div className="offered-ride-seats">
                    <div className="seat-dots" aria-hidden="true">
                      {Array.from({ length: ride.totalSeats }).map((_, idx) => (
                        <i
                          key={idx}
                          className={idx < filled ? "filled" : ""}
                        />
                      ))}
                    </div>
                    <span>
                      {filled}/{ride.totalSeats} seats filled ·{" "}
                      {rideRequestsCount} total requests
                    </span>
                  </div>
                </button>

                <div className="offered-ride-controls">
                  <span
                    className={`seat-badge ${
                      ride.paused ? "paused" : remaining === 0 ? "full" : ""
                    }`}
                  >
                    {ride.paused
                      ? "Bookings paused"
                      : remaining === 0
                        ? "Full"
                        : `${remaining} open`}
                  </span>
                  <button
                    type="button"
                    className="pause-toggle-btn"
                    onClick={() => onToggleRidePaused(ride.id)}
                  >
                    {ride.paused ? "Reopen Ride" : "Pause Bookings"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="tabs requests-tabs" role="tablist" aria-label="Filter ride requests">
        {(
          [
            ["all", "All Requests"],
            ["pending", "Pending"],
            ["accepted", "Accepted"],
            ["rejected", "Declined"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={statusFilter === key}
            className={statusFilter === key ? "active" : ""}
            onClick={() => setStatusFilter(key)}
          >
            {label} <span>{counts[key]}</span>
          </button>
        ))}
      </div>

      <section className="requests-list-section">
        {filteredRequests.length > 0 ? (
          <div className="requests-grid">
            {filteredRequests.map((req) => {
              const ride = rideMap.get(req.rideId);
              const filled = ride ? getFilledSeats(ride.id, requests) : 0;
              const remaining = ride ? Math.max(0, ride.totalSeats - filled) : 0;

              return (
                <RideRequestCard
                  key={req.id}
                  request={req}
                  ride={ride}
                  seatsRemaining={remaining}
                  onAccept={onAccept}
                  onReject={onReject}
                  onResetStatus={onResetStatus}
                />
              );
            })}
          </div>
        ) : (
          <div className="provider-empty-card large">
            <span>
              <Icon name="inbox" size={24} />
            </span>
            <h3>No ride requests match this filter</h3>
            <p>
              Try switching to another status tab or clearing the selected ride
              filter to view all incoming student requests.
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setStatusFilter("all");
                setSelectedRideId("all");
              }}
            >
              Reset Filters
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
