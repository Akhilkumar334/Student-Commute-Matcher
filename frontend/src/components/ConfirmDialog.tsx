import { Button, Icon } from "./ui";

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="overlay rebalance-overlay" onMouseDown={onCancel}>
      <section
        className="rebalance-modal confirm-dialog-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="icon-btn close-modal" onClick={onCancel}>
          <Icon name="close" />
        </button>
        <p className="eyebrow">{danger ? "CONFIRM ACTION" : "PLEASE CONFIRM"}</p>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p className="modal-sub">{message}</p>
        <div className="fb-actions" style={{ marginTop: "20px" }}>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button onClick={() => void onConfirm()} disabled={busy}>
            {busy ? "Processing..." : confirmLabel}
          </Button>
        </div>
      </section>
    </div>
  );
}
