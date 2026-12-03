"""Driver Virtual Security Wallet and cancellation policy preview endpoints."""

from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.store import StoreProtocol, get_store
from app.schemas.wallet import CancellationPreviewOut, WalletSummaryOut, WalletTopupRequest
from app.services.auth_service import get_current_user
from app.services.wallet_service import evaluate_cancellation_policy, get_wallet_summary, topup_wallet

router = APIRouter(prefix="/wallet", tags=["wallet"])


@router.get("/me", response_model=WalletSummaryOut)
async def read_my_wallet(
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> WalletSummaryOut:
    """Return signed-in user's security wallet balance, pending dues, and transaction ledger."""
    return await get_wallet_summary(store, current_user)


@router.post("/topup", response_model=WalletSummaryOut)
async def topup_my_wallet(
    payload: WalletTopupRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> WalletSummaryOut:
    """Add security deposit funds to the user's virtual wallet."""
    return await topup_wallet(store, current_user, payload)


@router.get("/cancellation-preview", response_model=CancellationPreviewOut)
async def preview_cancellation_fee(
    trip_id: str = Query(...),
    request_id: str | None = Query(default=None),
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> CancellationPreviewOut:
    """Preview whether cancelling a trip or booking triggers a convenience fee deduction."""
    trip = await store.get_doc("trips", trip_id)
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")

    if request_id:
        req = await store.get_doc("ride_requests", request_id)
        if req is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found")
        rejector_role = "driver" if trip.get("driver_id") == current_user["id"] else "passenger"
        booking_fare = Decimal(str(req.get("total_fare_inr") or trip.get("fare_inr", "50.00")))
        return evaluate_cancellation_policy(
            trip,
            booking_total_fare=booking_fare,
            rejector_role=rejector_role,
            has_confirmed_commitment=(req.get("status") == "confirmed"),
        )

    reqs = await store.query_eq("ride_requests", "trip_id", trip_id)
    confirmed = [r for r in reqs if r.get("status") == "confirmed"]
    total_fare = sum(
        (Decimal(str(r.get("total_fare_inr") or trip.get("fare_inr", "50.00"))) for r in confirmed),
        Decimal("0.00"),
    )
    single_preview = evaluate_cancellation_policy(
        trip,
        booking_total_fare=Decimal(str(trip.get("fare_inr", "50.00"))),
        rejector_role="driver",
        has_confirmed_commitment=len(confirmed) > 0,
    )
    if confirmed and single_preview.will_charge_fee:
        single_preview.fee_inr = total_fare if total_fare == Decimal("0.00") else sum(
            (
                evaluate_cancellation_policy(
                    trip,
                    booking_total_fare=Decimal(str(r.get("total_fare_inr") or trip.get("fare_inr", "50.00"))),
                    rejector_role="driver",
                    has_confirmed_commitment=True,
                ).fee_inr
                for r in confirmed
            ),
            Decimal("0.00"),
        )
    return single_preview
