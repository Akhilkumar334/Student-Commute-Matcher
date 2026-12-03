"""Driver Virtual Security Wallet service and time/distance cancellation convenience fee rules."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Literal

from fastapi import HTTPException, status

from app.core.store import StoreProtocol, parse_dt, ttl_expires_at, utc_now_iso
from app.schemas.wallet import (
    AdminWalletAdjustRequest,
    AdminWalletOverviewOut,
    AdminWalletUserOut,
    CancellationPreviewOut,
    WalletSummaryOut,
    WalletTopupRequest,
    WalletTransactionOut,
)

MIN_DRIVER_SECURITY_INR = Decimal("200.00")
LATE_CANCEL_WINDOW_MINUTES = 15
DISTANCE_PENALTY_THRESHOLD_KM = 2.5
MIN_CONVENIENCE_FEE_INR = Decimal("25.00")
CONVENIENCE_FEE_RATE = Decimal("0.20")
PASSENGER_TO_DRIVER_COMPENSATION_SHARE = Decimal("0.80")


def _q(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def get_wallet_balance(user: dict[str, Any]) -> Decimal:
    return _q(Decimal(str(user.get("wallet_balance_inr", "0.00"))))


def get_pending_dues(user: dict[str, Any]) -> Decimal:
    return _q(Decimal(str(user.get("pending_dues_inr", "0.00"))))


def is_driver_security_met(user: dict[str, Any]) -> bool:
    return get_wallet_balance(user) >= MIN_DRIVER_SECURITY_INR


def _tx_doc_to_out(doc: dict[str, Any]) -> WalletTransactionOut:
    return WalletTransactionOut(
        id=doc["id"],
        user_id=doc["user_id"],
        type=doc["type"],
        amount_inr=Decimal(str(doc["amount_inr"])),
        balance_after_inr=Decimal(str(doc["balance_after_inr"])),
        trip_id=doc.get("trip_id"),
        ride_request_id=doc.get("ride_request_id"),
        reason=doc.get("reason", ""),
        created_at=parse_dt(doc["created_at"]),
    )


def evaluate_cancellation_policy(
    trip: dict[str, Any],
    *,
    booking_total_fare: Decimal,
    rejector_role: Literal["driver", "passenger"],
    has_confirmed_commitment: bool = True,
) -> CancellationPreviewOut:
    """Determine if a cancellation triggers the late-window or >2.5 km convenience fee."""
    dep_dt = parse_dt(trip["departure_at"])
    minutes_until = int((dep_dt - datetime.now(UTC)).total_seconds() // 60)
    dist_traveled = round(float(trip.get("distance_traveled_km", 0.0)), 2)

    is_late = minutes_until <= LATE_CANCEL_WINDOW_MINUTES
    is_over_distance = dist_traveled >= DISTANCE_PENALTY_THRESHOLD_KM
    will_charge = has_confirmed_commitment and (is_late or is_over_distance)

    raw_fee = max(MIN_CONVENIENCE_FEE_INR, _q(booking_total_fare * CONVENIENCE_FEE_RATE))
    fee_inr = _q(raw_fee) if will_charge else Decimal("0.00")

    trigger_reason: str | None = None
    if will_charge:
        reasons: list[str] = []
        if is_over_distance:
            reasons.append(f"driver traveled {dist_traveled:.1f} km (>= {DISTANCE_PENALTY_THRESHOLD_KM} km threshold)")
        if is_late:
            reasons.append(
                f"cancelled within {LATE_CANCEL_WINDOW_MINUTES} min of departure ({minutes_until} min remaining)"
            )
        trigger_reason = " and ".join(reasons).capitalize()

    policy_summary = (
        f"Confirmed rides cancelled within {LATE_CANCEL_WINDOW_MINUTES} min of departure or after "
        f"{DISTANCE_PENALTY_THRESHOLD_KM} km traveled incur a convenience fee of Rs {MIN_CONVENIENCE_FEE_INR} "
        f"or 20% of fare (whichever is higher), deducted from the cancelling party."
    )

    return CancellationPreviewOut(
        will_charge_fee=will_charge,
        fee_inr=fee_inr,
        trigger_reason=trigger_reason,
        minutes_until_departure=minutes_until,
        distance_traveled_km=dist_traveled,
        rejector_role=rejector_role,
        policy_summary=policy_summary,
    )


async def get_wallet_summary(store: StoreProtocol, user: dict[str, Any]) -> WalletSummaryOut:
    """Return user's virtual security wallet balance, dues, and sorted ledger entries."""
    fresh_user = await store.get_doc("users", user["id"]) or user
    balance = get_wallet_balance(fresh_user)
    dues = get_pending_dues(fresh_user)
    raw_txs = await store.query_eq("wallet_transactions", "user_id", user["id"])
    raw_txs.sort(key=lambda t: parse_dt(t["created_at"]), reverse=True)

    fees_deducted = sum(
        (abs(Decimal(str(t["amount_inr"]))) for t in raw_txs if t.get("type") in ("cancellation_fee_debit", "passenger_due")),
        Decimal("0.00"),
    )
    comp_earned = sum(
        (Decimal(str(t["amount_inr"])) for t in raw_txs if t.get("type") == "cancellation_compensation_credit"),
        Decimal("0.00"),
    )

    return WalletSummaryOut(
        user_id=user["id"],
        wallet_balance_inr=balance,
        minimum_security_inr=MIN_DRIVER_SECURITY_INR,
        is_security_met=balance >= MIN_DRIVER_SECURITY_INR,
        pending_dues_inr=dues,
        total_fees_deducted_inr=_q(fees_deducted),
        total_compensation_earned_inr=_q(comp_earned),
        transactions=[_tx_doc_to_out(t) for t in raw_txs[:50]],
    )


async def topup_wallet(
    store: StoreProtocol,
    user: dict[str, Any],
    payload: WalletTopupRequest,
) -> WalletSummaryOut:
    """Credit a simulated payment to the user's virtual security wallet, settling pending dues first."""
    fresh_user = await store.get_doc("users", user["id"]) or user
    dues = get_pending_dues(fresh_user)
    amount = _q(payload.amount_inr)
    settle = min(amount, dues)
    net_credit = _q(amount - settle)
    now_iso = utc_now_iso()

    if settle > 0:
        await store.adjust_wallet_tx(
            user_id=user["id"],
            delta_balance_inr=0.0,
            delta_pending_dues_inr=float(-settle),
            tx_doc={
                "id": str(uuid.uuid4()),
                "user_id": user["id"],
                "type": "dues_settlement",
                "amount_inr": str(_q(-settle)),
                "trip_id": None,
                "ride_request_id": None,
                "reason": f"Settled pending convenience dues via {payload.payment_method.upper()} top-up",
                "created_at": now_iso,
            },
        )

    if net_credit > 0 or settle == Decimal("0.00"):
        await store.adjust_wallet_tx(
            user_id=user["id"],
            delta_balance_inr=float(net_credit),
            delta_pending_dues_inr=0.0,
            tx_doc={
                "id": str(uuid.uuid4()),
                "user_id": user["id"],
                "type": "topup",
                "amount_inr": str(net_credit),
                "trip_id": None,
                "ride_request_id": None,
                "reason": f"Virtual security deposit top-up via {payload.payment_method.upper()}",
                "created_at": now_iso,
            },
        )

    return await get_wallet_summary(store, user)


async def apply_driver_cancellation_fee(
    store: StoreProtocol,
    *,
    driver_id: str,
    trip: dict[str, Any],
    affected_requests: list[dict[str, Any]],
) -> Decimal:
    """Deduct convenience fee per confirmed booking from driver's wallet if late or >= 2.5 km."""
    confirmed = [r for r in affected_requests if r.get("status") == "confirmed"]
    if not confirmed:
        return Decimal("0.00")

    total_deducted = Decimal("0.00")
    now_iso = utc_now_iso()
    expires_at = ttl_expires_at()

    for req in confirmed:
        booking_fare = Decimal(
            str(req.get("total_fare_inr") or trip.get("fare_inr", "50.00"))
        )
        preview = evaluate_cancellation_policy(
            trip,
            booking_total_fare=booking_fare,
            rejector_role="driver",
            has_confirmed_commitment=True,
        )
        if not preview.will_charge_fee:
            continue

        fee = preview.fee_inr
        total_deducted = _q(total_deducted + fee)
        await store.adjust_wallet_tx(
            user_id=driver_id,
            delta_balance_inr=float(-fee),
            tx_doc={
                "id": str(uuid.uuid4()),
                "user_id": driver_id,
                "type": "cancellation_fee_debit",
                "amount_inr": str(-fee),
                "trip_id": trip["id"],
                "ride_request_id": req["id"],
                "reason": (
                    f"Driver cancellation convenience fee ({preview.trigger_reason}) "
                    f"for {trip.get('origin_name')} -> {trip.get('destination_name')}"
                ),
                "created_at": now_iso,
            },
        )
        notif_id = str(uuid.uuid4())
        await store.set_doc(
            "notifications",
            notif_id,
            {
                "id": notif_id,
                "user_id": driver_id,
                "kind": "wallet_fee_deducted",
                "title": "Convenience Fee Deducted from Security Wallet",
                "body": f"Rs {fee} deducted because {preview.trigger_reason}.",
                "payload": {"trip_id": trip["id"], "fee_inr": str(fee)},
                "is_read": False,
                "expires_at": expires_at,
                "created_at": now_iso,
            },
        )

    return total_deducted


async def apply_passenger_cancellation_fee(
    store: StoreProtocol,
    *,
    passenger_id: str,
    trip: dict[str, Any],
    request_doc: dict[str, Any],
) -> Decimal:
    """Charge convenience fee as passenger dues and compensate driver wallet if confirmed."""
    if request_doc.get("status") != "confirmed":
        return Decimal("0.00")

    booking_fare = Decimal(
        str(request_doc.get("total_fare_inr") or trip.get("fare_inr", "50.00"))
    )
    preview = evaluate_cancellation_policy(
        trip,
        booking_total_fare=booking_fare,
        rejector_role="passenger",
        has_confirmed_commitment=True,
    )
    if not preview.will_charge_fee:
        return Decimal("0.00")

    fee = preview.fee_inr
    driver_comp = _q(fee * PASSENGER_TO_DRIVER_COMPENSATION_SHARE)
    now_iso = utc_now_iso()
    expires_at = ttl_expires_at()

    await store.adjust_wallet_tx(
        user_id=passenger_id,
        delta_balance_inr=0.0,
        delta_pending_dues_inr=float(fee),
        tx_doc={
            "id": str(uuid.uuid4()),
            "user_id": passenger_id,
            "type": "passenger_due",
            "amount_inr": str(-fee),
            "trip_id": trip["id"],
            "ride_request_id": request_doc["id"],
            "reason": f"Passenger late cancellation convenience fee ({preview.trigger_reason})",
            "created_at": now_iso,
        },
    )

    driver_id = trip.get("driver_id")
    if driver_id and driver_comp > 0:
        await store.adjust_wallet_tx(
            user_id=driver_id,
            delta_balance_inr=float(driver_comp),
            tx_doc={
                "id": str(uuid.uuid4()),
                "user_id": driver_id,
                "type": "cancellation_compensation_credit",
                "amount_inr": str(driver_comp),
                "trip_id": trip["id"],
                "ride_request_id": request_doc["id"],
                "reason": (
                    f"Driver compensation from passenger late cancellation "
                    f"({preview.trigger_reason})"
                ),
                "created_at": now_iso,
            },
        )
        notif_id = str(uuid.uuid4())
        await store.set_doc(
            "notifications",
            notif_id,
            {
                "id": notif_id,
                "user_id": driver_id,
                "kind": "wallet_compensation",
                "title": "Cancellation Compensation Credited",
                "body": f"Rs {driver_comp} credited to your security wallet after passenger cancellation.",
                "payload": {"trip_id": trip["id"], "amount_inr": str(driver_comp)},
                "is_read": False,
                "expires_at": expires_at,
                "created_at": now_iso,
            },
        )

    return fee


async def admin_wallet_overview(store: StoreProtocol) -> AdminWalletOverviewOut:
    """Aggregate security wallet balances, dues, and ledger transactions for admins."""
    users = await store.list_all("users")
    txs = await store.list_all("wallet_transactions")
    txs.sort(key=lambda t: parse_dt(t["created_at"]), reverse=True)

    wallets: list[AdminWalletUserOut] = []
    total_security = Decimal("0.00")
    total_dues = Decimal("0.00")

    for u in users:
        bal = get_wallet_balance(u)
        dues = get_pending_dues(u)
        total_security = _q(total_security + max(Decimal("0.00"), bal))
        total_dues = _q(total_dues + dues)
        wallets.append(
            AdminWalletUserOut(
                user_id=u["id"],
                full_name=u.get("full_name", "Commuter"),
                email=u.get("email"),
                profession=u.get("profession", "student"),
                driver_verification_status=u.get("driver_verification_status", "unverified"),
                wallet_balance_inr=bal,
                is_security_met=bal >= MIN_DRIVER_SECURITY_INR,
                pending_dues_inr=dues,
            )
        )

    wallets.sort(key=lambda w: (-float(w.wallet_balance_inr), -float(w.pending_dues_inr)))
    total_fees = sum(
        (abs(Decimal(str(t["amount_inr"]))) for t in txs if t.get("type") in ("cancellation_fee_debit", "passenger_due")),
        Decimal("0.00"),
    )

    return AdminWalletOverviewOut(
        minimum_security_inr=MIN_DRIVER_SECURITY_INR,
        total_security_held_inr=_q(total_security),
        total_convenience_fees_inr=_q(total_fees),
        total_pending_dues_inr=_q(total_dues),
        wallets=wallets,
        recent_transactions=[_tx_doc_to_out(t) for t in txs[:100]],
    )


async def admin_adjust_user_wallet(
    store: StoreProtocol,
    user_id: str,
    payload: AdminWalletAdjustRequest,
) -> AdminWalletUserOut:
    """Allow admins to credit or debit a user's virtual wallet with audit logging."""
    amount = _q(payload.amount_inr)
    if amount == Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Adjustment amount cannot be zero",
        )
    updated = await store.adjust_wallet_tx(
        user_id=user_id,
        delta_balance_inr=float(amount),
        require_non_negative=False,
        tx_doc={
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "type": "admin_adjustment",
            "amount_inr": str(amount),
            "trip_id": None,
            "ride_request_id": None,
            "reason": f"Admin adjustment: {payload.reason.strip()}",
            "created_at": utc_now_iso(),
        },
    )
    bal = get_wallet_balance(updated)
    return AdminWalletUserOut(
        user_id=updated["id"],
        full_name=updated.get("full_name", "Commuter"),
        email=updated.get("email"),
        profession=updated.get("profession", "student"),
        driver_verification_status=updated.get("driver_verification_status", "unverified"),
        wallet_balance_inr=bal,
        is_security_met=bal >= MIN_DRIVER_SECURITY_INR,
        pending_dues_inr=get_pending_dues(updated),
    )
