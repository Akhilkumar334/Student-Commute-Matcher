import { useCallback, useEffect, useState } from "react";
import { API_ORIGIN, api } from "../api/client";
import type { FeedbackOut, UserOut } from "../types/api";
import { Button, Icon } from "./ui";

interface AdminDashboardProps {
  backendConnected: boolean;
  currentUser: UserOut;
  onUserUpdated: (user: UserOut) => void;
  onNotify: (msg: string) => void;
}

function resolveDocUrl(path?: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http") || path.startsWith("blob:") || path.startsWith("data:")) {
    return path;
  }
  return `${API_ORIGIN}${path}`;
}

export default function AdminDashboard({
  backendConnected,
  currentUser,
  onUserUpdated,
  onNotify,
}: AdminDashboardProps) {
  const [filterBy, setFilterBy] = useState<
    "all" | "pending" | "flagged" | "verified" | "suspended"
  >("all");
  const [users, setUsers] = useState<UserOut[]>([currentUser]);
  const [loading, setLoading] = useState(false);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [selectedFeedbackUser, setSelectedFeedbackUser] = useState<UserOut | null>(null);
  const [feedbackHistory, setFeedbackHistory] = useState<FeedbackOut[]>([]);
  const [zoomImage, setZoomImage] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!backendConnected) {
      setUsers([currentUser]);
      return;
    }
    setLoading(true);
    try {
      const list = await api.adminListUsers(filterBy);
      setUsers(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not load admin queue");
    } finally {
      setLoading(false);
    }
  }, [backendConnected, currentUser, filterBy, onNotify]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleVerifyStudent = async (userId: string, decision: "verified" | "rejected") => {
    const reason = rejectReasons[`stu-${userId}`];
    if (backendConnected) {
      const updated = await api.adminVerifyStudent(userId, decision, reason);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      if (updated.id === currentUser.id) onUserUpdated(updated);
    } else if (userId === currentUser.id) {
      onUserUpdated({
        ...currentUser,
        student_verification_status: decision,
        student_rejection_reason: decision === "rejected" ? reason || "Rejected by admin" : null,
      });
    }
    onNotify(`Student verification marked ${decision}`);
  };

  const handleVerifyDriver = async (userId: string, decision: "verified" | "rejected") => {
    const reason = rejectReasons[`drv-${userId}`];
    if (backendConnected) {
      const updated = await api.adminVerifyDriver(userId, decision, reason);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      if (updated.id === currentUser.id) onUserUpdated(updated);
    } else if (userId === currentUser.id) {
      onUserUpdated({
        ...currentUser,
        driver_verification_status: decision,
        driver_rejection_reason: decision === "rejected" ? reason || "Rejected by admin" : null,
      });
    }
    onNotify(`Driver verification marked ${decision}`);
  };

  const handleModerate = async (
    userId: string,
    action: "suspend" | "ban" | "reinstate"
  ) => {
    const reason = rejectReasons[`mod-${userId}`];
    if (backendConnected) {
      const updated = await api.adminModerateDriver(userId, action, reason);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      if (updated.id === currentUser.id) onUserUpdated(updated);
    }
    onNotify(`Driver account ${action === "reinstate" ? "reinstated" : `${action}ed`}`);
  };

  const openFeedbackHistory = async (target: UserOut) => {
    setSelectedFeedbackUser(target);
    if (!backendConnected) {
      setFeedbackHistory([]);
      return;
    }
    try {
      const list = await api.adminGetUserFeedback(target.id);
      setFeedbackHistory(list);
    } catch {
      setFeedbackHistory([]);
    }
  };

  const pendingCount = users.filter(
    (u) =>
      u.student_verification_status === "pending" ||
      u.driver_verification_status === "pending"
  ).length;
  const verifiedDrivers = users.filter(
    (u) => u.driver_verification_status === "verified" && !u.is_suspended && !u.is_banned
  ).length;
  const flaggedCount = users.filter((u) => u.negative_report_count >= 10).length;
  const suspendedCount = users.filter((u) => u.is_suspended || u.is_banned).length;

  return (
    <main className="page admin-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ADMINISTRATION &amp; TRUST</p>
          <h1>Verification &amp; Safety Console</h1>
          <p>
            Review uploaded student IDs, driving licences, and negative feedback reports.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadUsers()}>
          Refresh Queue
        </Button>
      </div>

      {/* KPI Cards */}
      <section className="provider-kpis">
        <div className="kpi-card highlight">
          <span>PENDING VERIFICATIONS</span>
          <strong>{pendingCount}</strong>
          <small>Awaiting document review</small>
        </div>
        <div className="kpi-card">
          <span>VERIFIED DRIVERS</span>
          <strong>{verifiedDrivers}</strong>
          <small>Approved to offer rides</small>
        </div>
        <div className="kpi-card">
          <span>FLAGGED (10+ REPORTS)</span>
          <strong style={{ color: flaggedCount > 0 ? "var(--danger)" : undefined }}>
            {flaggedCount}
          </strong>
          <small>Require suspension review</small>
        </div>
        <div className="kpi-card">
          <span>SUSPENDED / BANNED</span>
          <strong>{suspendedCount}</strong>
          <small>Blocked from offering rides</small>
        </div>
      </section>

      {/* Filter Tabs */}
      <div className="tabs">
        {(
          [
            ["all", "All Users"],
            ["pending", "Pending Review"],
            ["flagged", "Flagged (10+ Reports)"],
            ["verified", "Verified Drivers"],
            ["suspended", "Suspended / Banned"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={filterBy === key ? "active" : ""}
            onClick={() => setFilterBy(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* User Review Cards */}
      <section className="admin-list">
        {loading ? (
          <div className="cx-empty-matches">
            <p>Loading verification queue...</p>
          </div>
        ) : users.length === 0 ? (
          <div className="cx-empty-matches">
            <p>No users match the selected filter.</p>
          </div>
        ) : (
          users.map((u) => {
            const stuImg = resolveDocUrl(u.student_id_image_path);
            const licImg = resolveDocUrl(u.driver_license_image_path);
            const rcImg = resolveDocUrl(u.vehicle_rc_image_path);
            const defaultVeh = u.vehicles.find((v) => v.is_default) ?? u.vehicles[0];

            return (
              <article
                key={u.id}
                className={`admin-user-card ${
                  u.negative_report_count >= 10 ? "flagged" : ""
                }`}
              >
                <div className="admin-card-header">
                  <div className={`avatar ${u.avatar_tone}`}>{u.initials}</div>
                  <div className="admin-user-info">
                    <div className="pv-name-row">
                      <h3>{u.full_name}</h3>
                      <span className="verify-badge student" style={{ textTransform: "capitalize" }}>
                        {u.profession.replace("_", " ")}
                      </span>
                      {u.driver_verification_status === "verified" && (
                        <span className="verify-badge driver">Verified Driver</span>
                      )}
                      {u.negative_report_count >= 10 && (
                        <span className="verify-badge danger">
                          {u.negative_report_count} Negative Reports
                        </span>
                      )}
                      {u.is_banned && <span className="verify-badge danger">Banned</span>}
                      {u.is_suspended && !u.is_banned && (
                        <span className="verify-badge danger">Suspended</span>
                      )}
                    </div>
                    <p>
                      {u.email || "No email"} · {u.phone || "No phone"} · {u.campus_name}
                    </p>
                  </div>
                  <div className="admin-rating-box">
                    <strong>
                      {u.rating_count > 0 ? `${u.rating_avg.toFixed(1)} / 5` : "—"}
                    </strong>
                    <small>{u.rating_count} reviews</small>
                  </div>
                </div>

                <div className="admin-panels-grid">
                  {/* Student Verification Column */}
                  <div className="admin-subpanel">
                    <div className="admin-subhead">
                      <span>STUDENT VERIFICATION</span>
                      <span className={`verify-pill ${u.student_verification_status}`}>
                        {u.student_verification_status}
                      </span>
                    </div>
                    <p className="admin-detail-line">
                      Student ID: <strong>{u.student_id_number || "Not submitted"}</strong>
                    </p>
                    {stuImg && (
                      <button
                        type="button"
                        className="admin-thumb-btn"
                        onClick={() => setZoomImage(stuImg)}
                      >
                        <img src={stuImg} alt={`${u.full_name} college ID`} />
                        <span>Inspect College ID</span>
                      </button>
                    )}
                    <div className="admin-action-row">
                      <input
                        type="text"
                        placeholder="Rejection reason (if rejecting)"
                        value={rejectReasons[`stu-${u.id}`] ?? ""}
                        onChange={(e) =>
                          setRejectReasons((p) => ({ ...p, [`stu-${u.id}`]: e.target.value }))
                        }
                      />
                      <div className="admin-btn-pair">
                        <Button
                          variant="secondary"
                          onClick={() => void handleVerifyStudent(u.id, "rejected")}
                        >
                          Reject
                        </Button>
                        <Button onClick={() => void handleVerifyStudent(u.id, "verified")}>
                          Verify Student
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Driver Verification Column */}
                  <div className="admin-subpanel">
                    <div className="admin-subhead">
                      <span>DRIVER &amp; VEHICLE VERIFICATION</span>
                      <span className={`verify-pill ${u.driver_verification_status}`}>
                        {u.driver_verification_status}
                      </span>
                    </div>
                    <p className="admin-detail-line">
                      Licence: <strong>{u.driving_license_number || "Not submitted"}</strong>
                      {defaultVeh && (
                        <>
                          {" "}
                          · Vehicle:{" "}
                          <strong>
                            {defaultVeh.label} ({defaultVeh.vehicle_type.toUpperCase()})
                            {defaultVeh.registration_number
                              ? ` · ${defaultVeh.registration_number}`
                              : ""}
                          </strong>
                        </>
                      )}
                    </p>
                    <div className="admin-thumbs">
                      {licImg && (
                        <button
                          type="button"
                          className="admin-thumb-btn"
                          onClick={() => setZoomImage(licImg)}
                        >
                          <img src={licImg} alt={`${u.full_name} licence`} />
                          <span>Driving Licence</span>
                        </button>
                      )}
                      {rcImg && (
                        <button
                          type="button"
                          className="admin-thumb-btn"
                          onClick={() => setZoomImage(rcImg)}
                        >
                          <img src={rcImg} alt={`${u.full_name} vehicle RC`} />
                          <span>Vehicle RC</span>
                        </button>
                      )}
                    </div>
                    <div className="admin-action-row">
                      <input
                        type="text"
                        placeholder="Rejection reason (if rejecting)"
                        value={rejectReasons[`drv-${u.id}`] ?? ""}
                        onChange={(e) =>
                          setRejectReasons((p) => ({ ...p, [`drv-${u.id}`]: e.target.value }))
                        }
                      />
                      <div className="admin-btn-pair">
                        <Button
                          variant="secondary"
                          onClick={() => void handleVerifyDriver(u.id, "rejected")}
                        >
                          Reject
                        </Button>
                        <Button onClick={() => void handleVerifyDriver(u.id, "verified")}>
                          Verify Driver
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Moderation & Feedback Footer */}
                <div className="admin-mod-bar">
                  <div className="admin-mod-info">
                    <span>
                      Negative reports: <strong>{u.negative_report_count}</strong> / 10 threshold
                    </span>
                    <button
                      type="button"
                      className="reset-filter-link"
                      onClick={() => void openFeedbackHistory(u)}
                    >
                      Review Feedback History
                    </button>
                  </div>
                  <div className="admin-btn-pair">
                    {!u.is_suspended && !u.is_banned ? (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => void handleModerate(u.id, "suspend")}
                        >
                          Suspend Driver
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => void handleModerate(u.id, "ban")}
                        >
                          Ban Driver
                        </Button>
                      </>
                    ) : (
                      <Button onClick={() => void handleModerate(u.id, "reinstate")}>
                        Reinstate Driver
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Feedback History Drawer / Modal */}
      {selectedFeedbackUser && (
        <div
          className="overlay rebalance-overlay"
          onMouseDown={() => setSelectedFeedbackUser(null)}
        >
          <section className="rebalance-modal" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="icon-btn close-modal"
              onClick={() => setSelectedFeedbackUser(null)}
            >
              <Icon name="close" />
            </button>
            <p className="eyebrow">FEEDBACK HISTORY</p>
            <h2>{selectedFeedbackUser.full_name}</h2>
            <p className="modal-sub">
              {selectedFeedbackUser.negative_report_count} negative reports ·{" "}
              {selectedFeedbackUser.rating_count} total reviews
            </p>
            <div className="pv-feedback-list" style={{ marginTop: "16px", maxHeight: "340px", overflowY: "auto" }}>
              {feedbackHistory.length === 0 ? (
                <p className="pv-subcopy">No feedback records found for this driver.</p>
              ) : (
                feedbackHistory.map((fb) => (
                  <article
                    key={fb.id}
                    className={`pv-feedback-item ${fb.is_negative_report ? "flagged" : ""}`}
                  >
                    <div className="pv-feedback-head">
                      <div className="avatar green">{fb.passenger_initials}</div>
                      <div>
                        <strong>{fb.passenger_name}</strong>
                        <small>
                          Rating: {fb.rating}/5 · {new Date(fb.created_at).toLocaleDateString()}
                        </small>
                      </div>
                      {fb.is_negative_report && (
                        <span className="verify-badge danger">Negative Report</span>
                      )}
                    </div>
                    {fb.comment && <p className="pv-feedback-comment">{fb.comment}</p>}
                    {fb.report_reason && (
                      <p className="pv-feedback-reason">Reason: {fb.report_reason}</p>
                    )}
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Document Lightbox */}
      {zoomImage && (
        <div className="overlay rebalance-overlay" onMouseDown={() => setZoomImage(null)}>
          <div className="admin-lightbox" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="icon-btn close-modal"
              onClick={() => setZoomImage(null)}
            >
              <Icon name="close" />
            </button>
            <img src={zoomImage} alt="Uploaded verification document" />
          </div>
        </div>
      )}
    </main>
  );
}
