import { useState } from "react";
import type { TripTimelineItem } from "../types/api";
import { Button, Icon } from "./ui";

interface FeedbackModalProps {
  trip: TripTimelineItem;
  onClose: () => void;
  onSubmit: (payload: {
    trip_id: string;
    rating: number;
    comment: string;
    is_negative_report: boolean;
    report_reason?: string;
  }) => Promise<void>;
}

export default function FeedbackModal({
  trip,
  onClose,
  onSubmit,
}: FeedbackModalProps) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [isNegativeReport, setIsNegativeReport] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        trip_id: trip.id,
        rating,
        comment: comment.trim(),
        is_negative_report: isNegativeReport || rating <= 2,
        report_reason:
          isNegativeReport || rating <= 2 ? reportReason.trim() || "Poor ride experience" : undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="overlay rebalance-overlay" onMouseDown={onClose}>
      <section className="rebalance-modal" onMouseDown={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn close-modal" onClick={onClose}>
          <Icon name="close" />
        </button>

        <p className="eyebrow">COMPLETED RIDE FEEDBACK</p>
        <h2>Rate your ride with {trip.driver.full_name}</h2>
        <p className="modal-sub">
          {trip.origin_name} to {trip.destination_name}
        </p>

        <form className="fb-form" onSubmit={handleSubmit}>
          <div className="fb-rating-row">
            <span>OVERALL RATING</span>
            <div className="fb-stars" role="radiogroup" aria-label="Rating out of 5">
              {[1, 2, 3, 4, 5].map((num) => (
                <button
                  key={num}
                  type="button"
                  className={`fb-star-btn ${rating >= num ? "active" : ""}`}
                  onClick={() => {
                    setRating(num);
                    if (num <= 2) setIsNegativeReport(true);
                  }}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          <label className="fb-field">
            <span>WRITTEN FEEDBACK</span>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share punctuality, driving safety, or communication feedback..."
            />
          </label>

          <label className="fb-checkbox">
            <input
              type="checkbox"
              checked={isNegativeReport}
              onChange={(e) => setIsNegativeReport(e.target.checked)}
            />
            <span>Flag as a negative safety or conduct report for admin review</span>
          </label>

          {(isNegativeReport || rating <= 2) && (
            <label className="fb-field">
              <span>REPORT REASON</span>
              <input
                type="text"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="e.g. Late arrival, unsafe driving, route deviation"
              />
            </label>
          )}

          <div className="fb-actions">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Feedback"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
