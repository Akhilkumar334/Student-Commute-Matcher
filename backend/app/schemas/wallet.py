"""Pydantic schemas for Driver Virtual Security Wallet & convenience fee deductions."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

WalletTransactionType = Literal[
    "topup",
    "security_hold",
    "cancellation_fee_debit",
    "cancellation_compensation_credit",
    "admin_adjustment",
    "passenger_due",
    "dues_settlement",
]


class WalletTransactionOut(BaseModel):
    id: str
    user_id: str
    type: WalletTransactionType
    amount_inr: Decimal
    balance_after_inr: Decimal
    trip_id: str | None = None
    ride_request_id: str | None = None
    reason: str
    created_at: datetime


class WalletSummaryOut(BaseModel):
    user_id: str
    wallet_balance_inr: Decimal
    minimum_security_inr: Decimal
    is_security_met: bool
    pending_dues_inr: Decimal
    total_fees_deducted_inr: Decimal
    total_compensation_earned_inr: Decimal
    transactions: list[WalletTransactionOut] = Field(default_factory=list)


class WalletTopupRequest(BaseModel):
    amount_inr: Decimal = Field(ge=Decimal("50"), le=Decimal("10000"))
    payment_method: Literal["upi", "card", "netbanking"] = "upi"


class CancellationPreviewOut(BaseModel):
    will_charge_fee: bool
    fee_inr: Decimal
    trigger_reason: str | None = None
    minutes_until_departure: int
    distance_traveled_km: float
    rejector_role: Literal["driver", "passenger"]
    policy_summary: str


class AdminWalletUserOut(BaseModel):
    user_id: str
    full_name: str
    email: str | None = None
    profession: str = "student"
    driver_verification_status: str = "unverified"
    wallet_balance_inr: Decimal
    is_security_met: bool
    pending_dues_inr: Decimal


class AdminWalletOverviewOut(BaseModel):
    minimum_security_inr: Decimal
    total_security_held_inr: Decimal
    total_convenience_fees_inr: Decimal
    total_pending_dues_inr: Decimal
    wallets: list[AdminWalletUserOut] = Field(default_factory=list)
    recent_transactions: list[WalletTransactionOut] = Field(default_factory=list)


class AdminWalletAdjustRequest(BaseModel):
    amount_inr: Decimal = Field(ge=Decimal("-5000"), le=Decimal("10000"))
    reason: str = Field(min_length=3, max_length=240)
