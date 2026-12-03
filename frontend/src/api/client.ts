import { getFreshAuthToken } from "../lib/firebase";
import type {
  CommunityImpactOut,
  HomeDashboardOut,
  ImpactSummaryOut,
  IncomingRequestsResponse,
  MatchCardOut,
  RebalanceEventOut,
  TripCreatePayload,
  TripsListResponse,
  TripTimelineItem,
  UserOut,
} from "../types/api";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getFreshAuthToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.detail) {
        message = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // Ignore JSON parse failure
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export const api = {
  syncSession: (payload?: { full_name?: string; campus_name?: string; home_area?: string }) =>
    apiFetch<UserOut>("/auth/session", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  getMe: () => apiFetch<UserOut>("/auth/me"),

  updateProfile: (payload: { full_name?: string; campus_name?: string; home_area?: string }) =>
    apiFetch<UserOut>("/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getHomeDashboard: () => apiFetch<HomeDashboardOut>("/dashboard/home"),

  searchMatches: (params: {
    origin: string;
    destination: string;
    departureAt?: string;
    maxDetourKm?: number;
    acOnly?: boolean;
  }) => {
    const query = new URLSearchParams({
      origin: params.origin,
      destination: params.destination,
    });
    if (params.departureAt) query.set("departure_at", params.departureAt);
    if (params.maxDetourKm !== undefined) query.set("max_detour_km", String(params.maxDetourKm));
    if (params.acOnly) query.set("ac_only", "true");
    return apiFetch<MatchCardOut[]>(`/matches/search?${query.toString()}`);
  },

  createTrip: (payload: TripCreatePayload) =>
    apiFetch<TripTimelineItem>("/trips", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getMyTrips: () => apiFetch<TripsListResponse>("/trips/my"),

  cancelTrip: (tripId: string) =>
    apiFetch<RebalanceEventOut[]>(`/trips/${tripId}/cancel`, { method: "POST" }),

  completeTrip: (tripId: string) =>
    apiFetch<{ id: string; status: string }>(`/trips/${tripId}/complete`, { method: "POST" }),

  requestRide: (payload: { trip_id: string; pickup_name: string; dropoff_name: string }) =>
    apiFetch<{ id: string; status: string }>("/ride-requests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getIncomingRequests: () => apiFetch<IncomingRequestsResponse>("/ride-requests/incoming"),

  acceptRideRequest: (requestId: string) =>
    apiFetch<{ id: string; status: string }>(`/ride-requests/${requestId}/accept`, {
      method: "POST",
    }),

  declineRideRequest: (requestId: string) =>
    apiFetch<{ id: string; status: string }>(`/ride-requests/${requestId}/decline`, {
      method: "POST",
    }),

  getRebalanceEvents: () => apiFetch<RebalanceEventOut[]>("/rebalance/events"),

  acceptRebalanceEvent: (eventId: string, selectedTripId: string) =>
    apiFetch<RebalanceEventOut>(`/rebalance/events/${eventId}/accept`, {
      method: "POST",
      body: JSON.stringify({ selected_trip_id: selectedTripId }),
    }),

  getImpactSummary: (weeks = 8) => apiFetch<ImpactSummaryOut>(`/impact/summary?weeks=${weeks}`),

  getCommunityImpact: () => apiFetch<CommunityImpactOut>("/impact/community"),
};
