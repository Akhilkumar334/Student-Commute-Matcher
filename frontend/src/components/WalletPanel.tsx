import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import type { UserOut, WalletSummaryOut } from "../types/api";
import { Button, Icon } from "./ui";

interface WalletPanelProps {
  user: UserOut;
  backendConnected: boolean;
  onUserUpdated: (user: UserOut) => void;
  onNotify: (msg: string) => void;
}

export default function WalletPanel({
  user,
  backendConnected,
  onUserUpdated,
  onNotify,
}: WalletPanelProps) {
  const [wallet, setWallet] = useState<WalletSummaryOut | null>(null);
  const [loading, setLoading] = useState(backendConnected);
  const [amount, setAmount] = useState(250);
  const [method, setMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [submitting, setSubmitting] = useState(false);

  const loadWallet = useCallback(async () => {
    if (!backendConnected) {
      const bal = Number(user.wallet_balance_inr ?? 0);
      setWallet({
        user_id: user.id,
        wallet_balance_inr: bal,
        minimum_security_inr: 200,
        is_security_met: bal >= 200,
        pending_dues_inr: Number(user.pending_dues_inr ?? 0),
        total_fees_deducted_inr: 0,
        total_compensation_earned_inr: 0,
        transactions: [],
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.getMyWallet();
      setWallet(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not load wallet");
    } finally {
      setLoading(false);
    }
  }, [backendConnected, user.id, user.wallet_balance_inr, user.pending_dues_inr, onNotify]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount < 50) {
      onNotify("Minimum top-up is Rs 50");
      return;
    }
    setSubmitting(true);
    try {
      if (!backendConnected) {
        const nextBal = Number(user.wallet_balance_inr ?? 0) + amount;
        onUserUpdated({ ...user, wallet_balance_inr: nextBal });
        onNotify(`Added Rs ${amount} to your Driver Security Wallet`);
        return;
      }
      const updated = await api.topupWallet(amount, method);
      setWallet(updated);
      onUserUpdated({
        ...user,
        wallet_balance_inr: updated.wallet_balance_inr,
        pending_dues_inr: updated.pending_dues_inr,
      });
      onNotify(`Added Rs ${amount} to your Security Wallet via ${method.toUpperCase()}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Top-up failed");
    } finally {
      setSubmitting(false);
    }
  };

  const balance = Number(wallet?.wallet_balance_inr ?? user.wallet_balance_inr ?? 0);
  const minSecurity = Number(wallet?.minimum_security_inr ?? 200);
  const dues = Number(wallet?.pending_dues_inr ?? user.pending_dues_inr ?? 0);
  const isSecurityMet = balance >= minSecurity;

  return (
    <section className="pv-card">
      <div className="pv-card-head">
        <div>
          <p className="eyebrow">DRIVER SECURITY WALLET</p>
          <h2>Security Deposit &amp; Fee Ledger</h2>
        </div>
        <span className={`verify-badge ${isSecurityMet ? "driver" : "danger"}`}>
          <Icon name="shield" size={12} />{" "}
          {isSecurityMet ? "Active Security Met" : `Minimum Rs ${minSecurity} Required`}
        </span>
      </div>

      <div className="wallet-summary-grid">
        <div className="wallet-stat-box">
          <span>WALLET BALANCE</span>
          <strong>Rs {balance.toFixed(2)}</strong>
          <small>Minimum Rs {minSecurity.toFixed(0)} required to offer rides</small>
        </div>
        <div className="wallet-stat-box">
          <span>FEES DEDUCTED</span>
          <strong>Rs {Number(wallet?.total_fees_deducted_inr ?? 0).toFixed(2)}</strong>
          <small>Late / post-distance convenience penalties</small>
        </div>
        <div className="wallet-stat-box">
          <span>COMPENSATION CREDITED</span>
          <strong>Rs {Number(wallet?.total_compensation_earned_inr ?? 0).toFixed(2)}</strong>
          <small>Paid when passengers cancel late</small>
        </div>
        {dues > 0 && (
          <div className="wallet-stat-box danger">
            <span>PENDING DUES</span>
            <strong>Rs {dues.toFixed(2)}</strong>
            <small>Settled automatically on next top-up</small>
          </div>
        )}
      </div>

      <div className="wallet-policy-note">
        <strong>Platform Protection Policy:</strong> Drivers hold at least{" "}
        <strong>Rs {minSecurity}</strong> as security against trip fraud or late drop-offs.
        Cancelling a confirmed booking within <strong>15 minutes</strong> of departure or after
        traveling <strong>2.5+ km</strong> incurs a convenience fee (<strong>Rs 25</strong> or{" "}
        <strong>20% of fare</strong>, whichever is higher) deducted from the cancelling party.
      </div>

      <form className="wallet-topup-form" onSubmit={handleTopup}>
        <div className="wallet-preset-row">
          {[200, 300, 500, 1000].map((preset) => (
            <button
              key={preset}
              type="button"
              className={`chip ${amount === preset ? "active" : ""}`}
              onClick={() => setAmount(preset)}
            >
              +Rs {preset}
            </button>
          ))}
        </div>
        <div className="pv-form-grid">
          <label>
            <span>TOP-UP AMOUNT (RS)</span>
            <input
              type="number"
              min={50}
              max={10000}
              step={10}
              value={amount}
              onChange={(e) => setAmount(Math.max(50, Number(e.target.value)))}
            />
          </label>
          <label>
            <span>PAYMENT METHOD (SANDBOX)</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as "upi" | "card" | "netbanking")}
            >
              <option value="upi">UPI Instant</option>
              <option value="card">Debit / Credit Card</option>
              <option value="netbanking">NetBanking</option>
            </select>
          </label>
        </div>
        <div className="pv-actions">
          <Button type="submit" disabled={submitting}>
            {submitting ? "Processing..." : `Add Rs ${amount} Security Deposit`}
          </Button>
        </div>
      </form>

      <div className="wallet-ledger">
        <h3>Transaction Ledger</h3>
        {loading ? (
          <p className="pv-subcopy">Loading wallet transactions...</p>
        ) : !wallet || wallet.transactions.length === 0 ? (
          <p className="pv-subcopy">No wallet transactions recorded yet.</p>
        ) : (
          <div className="wallet-ledger-list">
            {wallet.transactions.map((tx) => {
              const val = Number(tx.amount_inr);
              return (
                <article key={tx.id} className="wallet-ledger-item">
                  <div>
                    <strong>{tx.type.replace(/_/g, " ").toUpperCase()}</strong>
                    <p>{tx.reason}</p>
                    <small>{new Date(tx.created_at).toLocaleString()}</small>
                  </div>
                  <div className={`wallet-ledger-amt ${val >= 0 ? "credit" : "debit"}`}>
                    <strong>
                      {val >= 0 ? "+" : "-"}Rs {Math.abs(val).toFixed(2)}
                    </strong>
                    <small>Bal: Rs {Number(tx.balance_after_inr).toFixed(2)}</small>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
