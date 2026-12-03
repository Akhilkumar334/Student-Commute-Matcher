import { useState } from "react";
import { api } from "../api/client";
import type { UserOut } from "../types/api";
import { Button, Icon } from "./ui";

type Profession = "student" | "faculty" | "local_driver" | "driver";

const PROFESSIONS: { id: Profession; title: string; desc: string }[] = [
  {
    id: "student",
    title: "College Student",
    desc: "Requires Student ID card verification first, then driver licence.",
  },
  {
    id: "faculty",
    title: "Faculty / Staff",
    desc: "Campus faculty or staff offering seats along their commute.",
  },
  {
    id: "local_driver",
    title: "Local Driver",
    desc: "Local carpool or cab-pool driver serving campus corridors.",
  },
  {
    id: "driver",
    title: "Regular Driver",
    desc: "Verified private vehicle driver commuting near campus.",
  },
];

interface OfferVerificationPopupProps {
  user: UserOut;
  backendConnected: boolean;
  onClose: () => void;
  onUserUpdated: (user: UserOut) => void;
  onNotify: (msg: string) => void;
  onOpenProfile: () => void;
}

export default function OfferVerificationPopup({
  user,
  backendConnected,
  onClose,
  onUserUpdated,
  onNotify,
  onOpenProfile,
}: OfferVerificationPopupProps) {
  const [profession, setProfession] = useState<Profession>(
    user.profession || "student"
  );
  const needsStudentStep =
    profession === "student" && user.student_verification_status !== "verified";

  const hasSubmittedAllDocs =
    user.driver_verification_status === "pending" &&
    (profession !== "student" ||
      user.student_verification_status === "pending" ||
      user.student_verification_status === "verified");

  const [showPendingSummary, setShowPendingSummary] = useState(hasSubmittedAllDocs);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Student verification form
  const [studentIdNumber, setStudentIdNumber] = useState(
    user.student_id_number ?? ""
  );
  const [studentFile, setStudentFile] = useState<File | null>(null);
  const [studentPreview, setStudentPreview] = useState<string | null>(null);

  // Driver verification form
  const defaultVehicle =
    user.vehicles.find((v) => v.is_default) ?? user.vehicles[0];
  const [licenseNumber, setLicenseNumber] = useState(
    user.driving_license_number ?? ""
  );
  const [vehicleType, setVehicleType] = useState<"car" | "bike">(
    defaultVehicle?.vehicle_type === "bike" ? "bike" : "car"
  );
  const [vehicleLabel, setVehicleLabel] = useState(defaultVehicle?.label ?? "");
  const [registrationNumber, setRegistrationNumber] = useState(
    defaultVehicle?.registration_number ?? ""
  );
  const [capacity, setCapacity] = useState(
    defaultVehicle?.total_passenger_capacity ?? 3
  );
  const [hasAc, setHasAc] = useState(defaultVehicle?.has_ac ?? true);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [rcFile, setRcFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user.is_banned || user.is_suspended) {
    return (
      <div className="overlay rebalance-overlay" onMouseDown={onClose}>
        <section className="rebalance-modal" onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" className="icon-btn close-modal" onClick={onClose}>
            <Icon name="close" />
          </button>
          <p className="eyebrow">ACCOUNT RESTRICTED</p>
          <h2>
            {user.is_banned
              ? "Driver privileges permanently banned"
              : "Driver privileges suspended"}
          </h2>
          <p className="modal-sub">
            {user.suspension_reason ||
              "Your account is restricted due to negative feedback reports. Contact an administrator."}
          </p>
          <div style={{ marginTop: "20px", display: "flex", justifyContent: "flex-end" }}>
            <Button onClick={onClose}>Close</Button>
          </div>
        </section>
      </div>
    );
  }

  const handleSaveProfession = async () => {
    setSubmitting(true);
    try {
      if (backendConnected) {
        const updated = await api.updateProfile({ profession });
        onUserUpdated(updated);
      } else {
        onUserUpdated({ ...user, profession });
      }
      if (profession === "student" && user.student_verification_status !== "verified") {
        setStep(2);
      } else {
        setStep(3);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not save profession");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentIdNumber.trim()) {
      onNotify("Enter your Student ID number");
      return;
    }
    if (!studentFile && !user.student_id_image_path) {
      onNotify("Please upload an image of your college ID card");
      return;
    }
    setSubmitting(true);
    try {
      if (backendConnected) {
        const fd = new FormData();
        fd.append("student_id_number", studentIdNumber.trim());
        if (studentFile) {
          fd.append("id_card_image", studentFile);
        }
        const updated = await api.submitStudentVerification(fd);
        onUserUpdated(updated);
      } else {
        onUserUpdated({
          ...user,
          profession: "student",
          student_id_number: studentIdNumber.trim(),
          student_id_image_path:
            studentPreview || user.student_id_image_path || "/uploads/student_ids/preview.png",
          student_verification_status: "pending",
        });
      }
      if (user.driver_verification_status !== "verified") {
        onNotify("Student ID submitted for admin review — now complete Driver Verification");
        setStep(3);
      } else {
        onNotify("Student ID submitted for admin review. Once approved, you can offer rides.");
        setShowPendingSummary(true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Student ID upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseNumber.trim() || !vehicleLabel.trim() || !registrationNumber.trim()) {
      onNotify("Complete driving licence, vehicle model, and registration number");
      return;
    }
    if (!licenseFile && !user.driver_license_image_path) {
      onNotify("Please upload your driving licence document");
      return;
    }
    setSubmitting(true);
    try {
      if (backendConnected) {
        const fd = new FormData();
        fd.append("driving_license_number", licenseNumber.trim());
        fd.append("vehicle_type", vehicleType);
        fd.append("vehicle_label", vehicleLabel.trim());
        fd.append("registration_number", registrationNumber.trim());
        fd.append("total_passenger_capacity", String(capacity));
        fd.append("has_ac", String(hasAc));
        if (licenseFile) {
          fd.append("license_image", licenseFile);
        }
        if (rcFile) fd.append("rc_image", rcFile);
        const updated = await api.submitDriverVerification(fd);
        onUserUpdated(updated);
      } else {
        onUserUpdated({
          ...user,
          profession,
          driving_license_number: licenseNumber.trim().toUpperCase(),
          driver_license_image_path:
            user.driver_license_image_path || "/uploads/driver_docs/license.png",
          driver_verification_status: "pending",
        });
      }
      onNotify("Verification documents submitted for admin review");
      setShowPendingSummary(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Driver verification upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="overlay rebalance-overlay" onMouseDown={onClose}>
      <section
        className="rebalance-modal verify-popup-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="icon-btn close-modal" onClick={onClose}>
          <Icon name="close" />
        </button>

        <p className="eyebrow">DRIVER VERIFICATION REQUIRED</p>
        <h2>Verify before offering a ride</h2>
        <p className="modal-sub">
          Tell us your profession and complete verification. Students must verify their
          college ID card first.
        </p>

        {showPendingSummary ? (
          <div className="verify-popup-body">
            <div
              className="pv-alert-banner"
              style={{ background: "#f9eedb", color: "#9b6a22", marginBottom: "16px" }}
            >
              <strong>Verification pending admin review</strong>
              <p>
                Your documents have been submitted. Please allow an administrator time to
                review your ID. Once approved, you will automatically gain access to offer
                rides.
              </p>
            </div>

            <div className="pv-form-grid" style={{ marginBottom: "18px" }}>
              {profession === "student" && (
                <div>
                  <span style={{ fontSize: "12px", fontWeight: 600, opacity: 0.7 }}>
                    STUDENT ID STATUS
                  </span>
                  <div style={{ marginTop: "6px" }}>
                    <span className={`verify-pill ${user.student_verification_status}`}>
                      {user.student_verification_status}
                    </span>
                  </div>
                </div>
              )}
              <div>
                <span style={{ fontSize: "12px", fontWeight: 600, opacity: 0.7 }}>
                  DRIVER &amp; VEHICLE STATUS
                </span>
                <div style={{ marginTop: "6px" }}>
                  <span className={`verify-pill ${user.driver_verification_status}`}>
                    {user.driver_verification_status}
                  </span>
                </div>
              </div>
            </div>

            <div className="fb-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setShowPendingSummary(false);
                  setStep(needsStudentStep ? 2 : 3);
                }}
              >
                Update Documents
              </Button>
              <Button
                disabled={refreshingStatus}
                onClick={async () => {
                  if (!backendConnected) {
                    onClose();
                    return;
                  }
                  setRefreshingStatus(true);
                  try {
                    const fresh = await api.getMe(true);
                    onUserUpdated(fresh);
                    const nowVerified =
                      fresh.driver_verification_status === "verified" &&
                      (fresh.profession !== "student" ||
                        fresh.student_verification_status === "verified");
                    if (nowVerified) {
                      onNotify("Your verification is approved! You can now offer rides.");
                      onClose();
                    } else {
                      onNotify("Still pending admin review — please check back shortly.");
                    }
                  } catch (err) {
                    onNotify(
                      err instanceof Error ? err.message : "Could not refresh status"
                    );
                  } finally {
                    setRefreshingStatus(false);
                  }
                }}
              >
                {refreshingStatus ? "Checking..." : "Refresh Status"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Step Indicator */}
        <div className="verify-popup-steps">
          <span className={step === 1 ? "active" : "done"}>1. Profession</span>
          {profession === "student" && (
            <span
              className={
                step === 2
                  ? "active"
                  : user.student_verification_status === "verified" || step === 3
                    ? "done"
                    : ""
              }
            >
              2. Student ID
            </span>
          )}
          <span className={step === 3 ? "active" : ""}>
            {profession === "student" ? "3." : "2."} Driver &amp; Vehicle
          </span>
        </div>

        {/* Step 1: Profession Selection */}
        {step === 1 && (
          <div className="verify-popup-body">
            <div className="profession-grid">
              {PROFESSIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`profession-card ${profession === item.id ? "active" : ""}`}
                  onClick={() => setProfession(item.id)}
                >
                  <strong>{item.title}</strong>
                  <small>{item.desc}</small>
                </button>
              ))}
            </div>
            <div className="fb-actions" style={{ marginTop: "18px" }}>
              <Button variant="secondary" onClick={onOpenProfile}>
                Open Full Profile
              </Button>
              <Button disabled={submitting} onClick={() => void handleSaveProfession()}>
                {submitting ? "Saving..." : "Continue"}
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Student ID Verification */}
        {step === 2 && (
          <form className="verify-popup-body" onSubmit={handleSubmitStudent}>
            {user.student_verification_status === "pending" && (
              <div className="pv-alert-banner" style={{ background: "#f9eedb", color: "#9b6a22" }}>
                <strong>Student ID pending admin approval</strong>
                <p>You can update your college ID below or proceed to driver verification.</p>
              </div>
            )}
            <div className="pv-form-grid">
              <label>
                <span>STUDENT ID NUMBER</span>
                <input
                  required
                  value={studentIdNumber}
                  onChange={(e) => setStudentIdNumber(e.target.value)}
                  placeholder="e.g. RBU2023CS014"
                />
              </label>
              <label>
                <span>COLLEGE ID CARD IMAGE</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setStudentFile(f);
                    if (f && f.type.startsWith("image/")) {
                      setStudentPreview(URL.createObjectURL(f));
                    }
                  }}
                />
              </label>
            </div>
            {studentPreview && (
              <div className="pv-doc-preview" style={{ marginTop: "12px" }}>
                <small>COLLEGE ID PREVIEW</small>
                <img src={studentPreview} alt="College ID preview" />
              </div>
            )}
            <div className="fb-actions" style={{ marginTop: "18px" }}>
              <Button variant="secondary" onClick={() => setStep(1)}>
                Back
              </Button>
              {user.student_verification_status === "pending" && (
                <Button variant="secondary" onClick={() => setStep(3)}>
                  Skip to Driver Docs
                </Button>
              )}
              <Button type="submit" disabled={submitting}>
                {submitting ? "Uploading..." : "Upload Student ID & Next"}
              </Button>
            </div>
          </form>
        )}

        {/* Step 3: Driver & Vehicle Verification */}
        {step === 3 && (
          <form className="verify-popup-body" onSubmit={handleSubmitDriver}>
            {user.driver_verification_status === "pending" && (
              <div className="pv-alert-banner" style={{ background: "#f9eedb", color: "#9b6a22" }}>
                <strong>Driver verification pending admin review</strong>
                <p>
                  Once an administrator approves your documents, you will be able to
                  publish rides.
                </p>
              </div>
            )}
            <div className="pv-form-grid">
              <label>
                <span>DRIVING LICENCE NUMBER</span>
                <input
                  required
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="e.g. HP37-20230014821"
                />
              </label>
              <label>
                <span>VEHICLE TYPE</span>
                <select
                  value={vehicleType}
                  onChange={(e) => {
                    const next = e.target.value as "car" | "bike";
                    setVehicleType(next);
                    if (next === "bike") {
                      setCapacity(1);
                      setHasAc(false);
                    }
                  }}
                >
                  <option value="car">Car</option>
                  <option value="bike">Bike</option>
                </select>
              </label>
              <label>
                <span>VEHICLE MODEL</span>
                <input
                  required
                  value={vehicleLabel}
                  onChange={(e) => setVehicleLabel(e.target.value)}
                  placeholder="e.g. Maruti Swift White"
                />
              </label>
              <label>
                <span>REGISTRATION NUMBER</span>
                <input
                  required
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="e.g. HP 37 D 4821"
                />
              </label>
              <label>
                <span>DRIVING LICENCE DOCUMENT</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setLicenseFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <label>
                <span>VEHICLE RC (OPTIONAL)</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setRcFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <div className="fb-actions" style={{ marginTop: "18px" }}>
              <Button
                variant="secondary"
                onClick={() => setStep(profession === "student" && user.student_verification_status !== "verified" ? 2 : 1)}
              >
                Back
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Driver Verification"}
              </Button>
            </div>
          </form>
        )}
          </>
        )}
      </section>
    </div>
  );
}
