"""Idempotent demo data seeder matching the CommuteX frontend scenarios."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.models import (
    CommutePreference,
    ImpactRecord,
    Notification,
    RebalanceEvent,
    RequestStatus,
    RideRequest,
    Trip,
    TripStatus,
    User,
    Vehicle,
)


async def seed_demo_data(db: AsyncSession) -> None:
    """Populate realistic RBU Palampur demo users, trips, requests, rebalance, and impact."""
    existing = (
        await db.execute(select(User).where(User.email == "aditya.sharma@rbu.ac.in"))
    ).scalar_one_or_none()
    if existing is not None:
        return

    now = datetime.now(UTC)
    today_8am = datetime.combine(now.date(), time(8, 0), tzinfo=UTC)
    if today_8am < now:
        today_8am = today_8am + timedelta(days=1)

    aditya = User(
        firebase_uid="dev-google-aditya.sharma@rbu.ac.in",
        full_name="Aditya Sharma",
        initials="AS",
        email="aditya.sharma@rbu.ac.in",
        phone="+919876543210",
        campus_name="RBU Campus",
        home_area="Palampur",
        department="B.Tech CSE",
        academic_year="3rd Year",
        is_verified=True,
        role="admin",
        student_id_number="RBU2023CS014",
        student_verification_status="verified",
        driving_license_number="HP37-20230014821",
        driver_verification_status="verified",
        rating_avg=4.8,
        rating_count=6,
        auth_provider="google",
        avatar_tone="green",
        shared_trips_count=18,
    )
    aman = User(
        firebase_uid="seed-aman-sharma",
        full_name="Aman Sharma",
        initials="AS",
        email="aman.sharma@rbu.ac.in",
        campus_name="RBU Campus",
        home_area="Palampur",
        department="B.Tech ECE",
        academic_year="4th Year",
        is_verified=True,
        student_id_number="RBU2022EC008",
        student_verification_status="verified",
        driving_license_number="HP37-20210099312",
        driver_verification_status="verified",
        rating_avg=4.9,
        rating_count=14,
        auth_provider="google",
        avatar_tone="green",
        shared_trips_count=24,
    )
    neha = User(
        firebase_uid="seed-neha-kapoor",
        full_name="Neha Kapoor",
        initials="NK",
        email="neha.kapoor@rbu.ac.in",
        campus_name="RBU Campus",
        home_area="Palampur",
        department="MBA",
        academic_year="2nd Year",
        is_verified=True,
        student_id_number="RBU2024MB022",
        student_verification_status="verified",
        driving_license_number="HP37-20220045110",
        driver_verification_status="verified",
        rating_avg=4.8,
        rating_count=11,
        auth_provider="google",
        avatar_tone="sand",
        shared_trips_count=19,
    )
    arjun = User(
        firebase_uid="seed-arjun-mehta",
        full_name="Arjun Mehta",
        initials="AM",
        email="arjun.mehta@rbu.ac.in",
        campus_name="RBU Campus",
        home_area="Palampur",
        department="B.Tech ME",
        academic_year="3rd Year",
        is_verified=True,
        student_id_number="RBU2023ME041",
        student_verification_status="verified",
        driving_license_number="HP37-20220077845",
        driver_verification_status="verified",
        rating_avg=4.7,
        rating_count=9,
        auth_provider="google",
        avatar_tone="blue",
        shared_trips_count=15,
    )
    rohan = User(
        firebase_uid="seed-rohan-kapoor",
        full_name="Rohan Kapoor",
        initials="RK",
        email="rohan.kapoor@rbu.ac.in",
        campus_name="RBU Campus",
        home_area="Palampur",
        department="B.Sc IT",
        academic_year="2nd Year",
        is_verified=True,
        student_id_number="RBU2024IT019",
        student_verification_status="verified",
        auth_provider="phone",
        avatar_tone="sand",
        shared_trips_count=12,
    )

    db.add_all([aditya, aman, neha, arjun, rohan])
    await db.flush()

    db.add_all(
        [
            CommutePreference(
                user_id=aditya.id,
                default_origin="Palampur",
                origin_landmark="Near Neugal Café",
                default_destination="RBU Campus",
                dest_gate="Main Gate",
                default_departure_time=time(8, 0),
                max_detour_km=2.0,
                pickup_flexibility_min=10,
            ),
            Vehicle(
                owner_id=aman.id,
                vehicle_type="car",
                label="Swift Dzire",
                total_passenger_capacity=3,
                has_ac=True,
                is_default=True,
            ),
            Vehicle(
                owner_id=neha.id,
                vehicle_type="car",
                label="Hyundai i20",
                total_passenger_capacity=3,
                has_ac=True,
                is_default=True,
            ),
            Vehicle(
                owner_id=arjun.id,
                vehicle_type="car",
                label="Tata Nexon",
                total_passenger_capacity=4,
                has_ac=True,
                is_default=True,
            ),
        ]
    )

    aman_trip = Trip(
        driver_id=aman.id,
        origin_name="Palampur",
        origin_landmark="Neugal Café pickup",
        origin_lat=32.1109,
        origin_lng=76.5363,
        destination_name="RBU Campus",
        destination_gate="Main Gate",
        dest_lat=32.1850,
        dest_lng=76.3950,
        departure_at=today_8am + timedelta(minutes=5),
        total_seats=3,
        available_seats=2,
        max_detour_km=2.0,
        pickup_flexibility_min=15,
        has_ac=True,
        vehicle_type="car",
        estimated_distance_km=16.5,
        estimated_saving_inr=Decimal("42.00"),
        estimated_co2_kg=2.4,
        status=TripStatus.UPCOMING.value,
    )
    neha_trip = Trip(
        driver_id=neha.id,
        origin_name="Palampur",
        origin_landmark="Bus Stand",
        origin_lat=32.1140,
        origin_lng=76.5320,
        destination_name="RBU Campus",
        destination_gate="North Gate",
        dest_lat=32.1850,
        dest_lng=76.3950,
        departure_at=today_8am + timedelta(minutes=10),
        total_seats=3,
        available_seats=2,
        max_detour_km=2.5,
        pickup_flexibility_min=15,
        has_ac=True,
        vehicle_type="car",
        estimated_distance_km=16.0,
        estimated_saving_inr=Decimal("38.00"),
        estimated_co2_kg=2.2,
        status=TripStatus.UPCOMING.value,
    )
    arjun_trip = Trip(
        driver_id=arjun.id,
        origin_name="Palampur",
        origin_landmark="Holta Chowk",
        origin_lat=32.1050,
        origin_lng=76.5440,
        destination_name="RBU Campus",
        destination_gate="Main Gate",
        dest_lat=32.1850,
        dest_lng=76.3950,
        departure_at=today_8am - timedelta(minutes=10),
        total_seats=4,
        available_seats=3,
        max_detour_km=3.0,
        pickup_flexibility_min=20,
        has_ac=True,
        vehicle_type="car",
        estimated_distance_km=17.2,
        estimated_saving_inr=Decimal("35.00"),
        estimated_co2_kg=2.1,
        status=TripStatus.UPCOMING.value,
    )
    completed_trip = Trip(
        driver_id=aman.id,
        origin_name="Palampur",
        origin_landmark="Neugal Café",
        destination_name="RBU Campus",
        destination_gate="Main Gate",
        departure_at=now - timedelta(days=4),
        total_seats=3,
        available_seats=1,
        has_ac=True,
        vehicle_type="car",
        estimated_distance_km=16.5,
        estimated_saving_inr=Decimal("42.00"),
        estimated_co2_kg=2.4,
        status=TripStatus.COMPLETED.value,
    )
    cancelled_trip = Trip(
        driver_id=rohan.id,
        origin_name="Palampur",
        origin_landmark="Civil Lines",
        destination_name="RBU Campus",
        destination_gate="Main Gate",
        departure_at=today_8am,
        total_seats=3,
        available_seats=2,
        has_ac=True,
        vehicle_type="car",
        estimated_distance_km=16.0,
        estimated_saving_inr=Decimal("40.00"),
        estimated_co2_kg=2.3,
        status=TripStatus.CANCELLED.value,
    )

    aditya_evening_trip = Trip(
        driver_id=aditya.id,
        origin_name="RBU Campus",
        origin_landmark="North Gate",
        origin_lat=32.1850,
        origin_lng=76.3950,
        destination_name="Palampur",
        destination_gate="Bus Stand",
        dest_lat=32.1140,
        dest_lng=76.5320,
        departure_at=today_8am + timedelta(hours=9, minutes=15),
        total_seats=3,
        available_seats=2,
        max_detour_km=2.0,
        pickup_flexibility_min=15,
        has_ac=True,
        vehicle_type="car",
        estimated_distance_km=16.0,
        estimated_saving_inr=Decimal("42.00"),
        estimated_co2_kg=2.4,
        status=TripStatus.UPCOMING.value,
    )

    db.add_all([aman_trip, neha_trip, arjun_trip, completed_trip, cancelled_trip, aditya_evening_trip])
    await db.flush()

    db.add_all(
        [
            RideRequest(
                trip_id=aditya_evening_trip.id,
                passenger_id=rohan.id,
                pickup_name="Holta Camp Gate",
                dropoff_name="Palampur",
                match_score=92,
                route_overlap_pct=94,
                time_compatibility_pct=90,
                detour_km=0.7,
                estimated_saving_inr=Decimal("42.00"),
                status=RequestStatus.REQUESTED.value,
            ),
            RideRequest(
                trip_id=aditya_evening_trip.id,
                passenger_id=neha.id,
                pickup_name="Maranda Chowk",
                dropoff_name="Palampur",
                match_score=93,
                route_overlap_pct=95,
                time_compatibility_pct=91,
                detour_km=0.5,
                estimated_saving_inr=Decimal("45.00"),
                status=RequestStatus.CONFIRMED.value,
            ),
            RideRequest(
                trip_id=aman_trip.id,
                passenger_id=aditya.id,
                pickup_name="Palampur",
                dropoff_name="RBU Campus",
                match_score=94,
                route_overlap_pct=96,
                time_compatibility_pct=91,
                detour_km=1.2,
                estimated_saving_inr=Decimal("42.00"),
                status=RequestStatus.CONFIRMED.value,
            ),
            RideRequest(
                trip_id=neha_trip.id,
                passenger_id=aditya.id,
                pickup_name="Palampur",
                dropoff_name="RBU Campus",
                match_score=89,
                route_overlap_pct=92,
                time_compatibility_pct=86,
                detour_km=0.8,
                estimated_saving_inr=Decimal("38.00"),
                status=RequestStatus.REQUESTED.value,
            ),
            RideRequest(
                trip_id=completed_trip.id,
                passenger_id=aditya.id,
                pickup_name="Palampur",
                dropoff_name="RBU Campus",
                match_score=95,
                route_overlap_pct=96,
                time_compatibility_pct=94,
                detour_km=0.9,
                estimated_saving_inr=Decimal("42.00"),
                status=RequestStatus.COMPLETED.value,
            ),
        ]
    )

    # Seed 8 weeks of impact records for Aditya + community baseline
    weekly_amounts = [
        Decimal("95.00"),
        Decimal("135.00"),
        Decimal("118.00"),
        Decimal("175.00"),
        Decimal("148.00"),
        Decimal("192.00"),
        Decimal("168.00"),
        Decimal("209.00"),
    ]
    for idx, amount in enumerate(weekly_amounts):
        weeks_ago = (len(weekly_amounts) - 1) - idx
        recorded_at = now - timedelta(days=weeks_ago * 7 + 1)
        if idx == len(weekly_amounts) - 1:
            recorded_at = now
        db.add(
            ImpactRecord(
                user_id=aditya.id,
                trip_id=completed_trip.id,
                amount_saved_inr=amount,
                co2_avoided_kg=5.25,
                distance_avoided_km=10.75,
                seats_shared=3 if idx % 2 == 0 else 4,
                recorded_at=recorded_at,
            )
        )

    # Seed an active rebalance event for the notification bell demo
    rebalance_event = RebalanceEvent(
        cancelled_trip_id=cancelled_trip.id,
        passenger_id=aditya.id,
        candidate_snapshots=[
            {
                "trip_id": str(neha_trip.id),
                "driver_name": "Neha Kapoor",
                "driver_initials": "NK",
                "avatar_tone": "sand",
                "vehicle_type": "car",
                "departure_at": neha_trip.departure_at.isoformat(),
                "departure_label": "8:10 AM",
                "available_seats": neha_trip.available_seats,
                "match_score": 92,
                "detour_km": 1.0,
            },
            {
                "trip_id": str(arjun_trip.id),
                "driver_name": "Arjun Mehta",
                "driver_initials": "AM",
                "avatar_tone": "blue",
                "vehicle_type": "car",
                "departure_at": arjun_trip.departure_at.isoformat(),
                "departure_label": "7:50 AM",
                "available_seats": arjun_trip.available_seats,
                "match_score": 87,
                "detour_km": 1.6,
            },
        ],
        total_affected_passengers=3,
        reassigned_passengers=1,
        status="pending",
    )
    db.add(rebalance_event)
    await db.flush()

    db.add(
        Notification(
            user_id=aditya.id,
            kind="rebalance",
            title="Your driver cancelled",
            body="CommuteX found 2 alternate trips with available capacity along your route.",
            payload={
                "rebalance_event_id": str(rebalance_event.id),
                "cancelled_trip_id": str(cancelled_trip.id),
            },
            is_read=False,
        )
    )

    await db.commit()


async def main() -> None:
    async with async_session_maker() as session:
        await seed_demo_data(session)
    print("Seeded CommuteX demo data.")


if __name__ == "__main__":
    asyncio.run(main())
