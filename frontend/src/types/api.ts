export interface VehicleOut {
  id: string;
  vehicle_type: "car" | "bike";
  label: string;
  total_passenger_capacity: number;
  has_ac: boolean;
  is_default: boolean;
}

export interface CommutePreferenceOut {
  default_origin: string;
  origin_landmark: string;
  origin_lat: number;
  origin_lng: number;
  default_destination: string;
  dest_gate: string;
  dest_lat: number;
  dest_lng: number;
  default_departure_time: string;
  max_detour_km: number;
  pickup_flexibility_min: number;
}

export interface UserOut {
  id: string;
  firebase_uid: string | null;
  full_name: string;
  initials: string;
  email: string | null;
  phone: string | null;
  campus_name: string;
  home_area: string;
  is_verified: boolean;
  auth_provider: string;
  avatar_tone: string;
  shared_trips_count: number;
  commute_preference: CommutePreferenceOut | null;
  vehicles: VehicleOut[];
}

export interface DriverSummary {
  id: string;
  full_name: string;
  initials: string;
  campus_name: string;
  is_verified: boolean;
  avatar_tone: string;
  shared_trips_count: number;
}

export interface MatchCardOut {
  trip_id: string;
  driver: DriverSummary;
  origin_name: string;
  destination_name: string;
  departure_at: string;
  departure_label: string;
  match_score: number;
  route_overlap_pct: number;
  time_compatibility_pct: number;
  time_diff_minutes: number;
  detour_km: number;
  available_seats: number;
  total_seats: number;
  has_ac: boolean;
  vehicle_type: "car" | "bike";
  estimated_saving_inr: string | number;
  explanation: string;
}

export interface QuickImpactOut {
  saved_today_inr: string | number;
  co2_avoided_kg: number;
  shared_seats: number;
  top_percentile: number;
}

export interface HomeDashboardOut {
  greeting_name: string;
  origin_name: string;
  origin_landmark: string;
  destination_name: string;
  destination_gate: string;
  departure_time: string;
  top_match: MatchCardOut | null;
  quick_impact: QuickImpactOut;
  unread_notifications: number;
}

export interface PassengerChip {
  id: string;
  full_name: string;
  initials: string;
  status: string;
}

export interface TripTimelineItem {
  id: string;
  role: "driver" | "passenger";
  driver: DriverSummary;
  origin_name: string;
  origin_landmark: string;
  destination_name: string;
  destination_gate: string;
  departure_at: string;
  total_seats: number;
  available_seats: number;
  vehicle_type: string;
  has_ac: boolean;
  status: string;
  request_id: string | null;
  request_status: string | null;
  match_score: number | null;
  estimated_saving_inr: string | number;
  estimated_co2_kg: number;
  passengers: PassengerChip[];
}

export interface TripsListResponse {
  upcoming: TripTimelineItem[];
  active: TripTimelineItem[];
  completed: TripTimelineItem[];
  cancelled: TripTimelineItem[];
}

export interface IncomingRideRequestItem {
  id: string;
  trip_id: string;
  requester_name: string;
  requester_initials: string;
  requester_tone: "green" | "sand" | "blue";
  campus_name: string;
  shared_trips_count: number;
  pickup_name: string;
  detour_km: number;
  route_overlap_pct: number;
  match_score: number;
  seats_requested: number;
  status: string;
  estimated_saving_inr: string | number;
  created_at: string;
}

export interface IncomingRequestsResponse {
  offered_rides: TripTimelineItem[];
  requests: IncomingRideRequestItem[];
}

export interface RebalanceCandidate {
  trip_id: string;
  driver_name: string;
  driver_initials: string;
  avatar_tone: string;
  vehicle_type: string;
  departure_at: string;
  departure_label: string;
  available_seats: number;
  match_score: number;
  detour_km: number;
}

export interface RebalanceEventOut {
  id: string;
  cancelled_trip_id: string;
  passenger_id: string;
  selected_trip_id: string | null;
  candidates: RebalanceCandidate[];
  total_affected_passengers: number;
  reassigned_passengers: number;
  status: string;
  created_at: string;
}

export interface WeeklySavingPoint {
  label: string;
  amount_inr: string | number;
  height_pct: number;
}

export interface ImpactSummaryOut {
  total_saved_inr: string | number;
  month_delta_pct: number;
  this_week_saved_inr: string | number;
  shared_trips_total: number;
  shared_trips_month: number;
  co2_avoided_kg: number;
  planted_trees_equiv: number;
  shared_seats_total: number;
  seat_utilization_pct: number;
  distance_avoided_km: number;
  weekly_series: WeeklySavingPoint[];
}

export interface CommunityImpactOut {
  campus_name: string;
  total_saved_inr: string | number;
  shared_trips: number;
  co2_avoided_kg: number;
}

export interface TripCreatePayload {
  origin_name: string;
  origin_landmark: string;
  destination_name: string;
  destination_gate: string;
  departure_at: string;
  vehicle_type: "car" | "bike";
  total_seats: number;
  max_detour_km: number;
  pickup_flexibility_min: number;
  has_ac: boolean;
}
