// Shapes from openapi.yaml (AGENTS.md §4). Do not add fields here that the contract lacks.

export type RiskLevel = 'safe' | 'caution' | 'danger';
export type ReportCategory = 'flood' | 'accident' | 'road_damage' | 'road_closure' | 'event_crowd';
export type ReportStatus = 'waiting' | 'verified' | 'expired';
export type WeatherCondition = 'clear' | 'cloudy' | 'rain' | 'heavy_rain' | 'storm';
export type Vote = 'confirm' | 'dispute';

export interface Point {
  lat: number;
  lon: number;
}

export interface Meta {
  seq: number;
  updated_at: string;
  source: 'live' | 'mock';
  stale: boolean;
  reset?: boolean;
}

export interface Envelope<T> {
  data: T;
  meta: Meta;
}

export type ErrorCode =
  | 'invalid_api_key'
  | 'invalid_token'
  | 'invalid_credentials'
  | 'conflict'
  | 'forbidden'
  | 'not_found'
  | 'validation_error'
  | 'rate_limited'
  | 'upstream_unavailable';

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; request_id: string };
}

export interface RiskFactor {
  type: 'rain' | 'verified_report' | 'disaster_signal';
  value?: number;
  count?: number;
}

export interface CellRisk {
  cell_id: string;
  risk_level: RiskLevel;
  score: number;
  factors: RiskFactor[];
}

export interface ForecastPoint {
  at: string;
  rain_mm_h: number;
  temperature_c: number;
}

export interface Weather {
  observed_at: string;
  temperature_c: number;
  rain_mm_h: number;
  condition: WeatherCondition;
  forecast_6h: ForecastPoint[];
}

export interface Status {
  cell_id: string;
  risk_level: RiskLevel;
  weather: Weather;
  active_reports: number;
  disaster_signals: number;
}

export type DisasterType = 'flood' | 'earthquake' | 'fire' | 'haze' | 'wind' | 'volcano';

export interface DisasterSignal {
  id: string;
  type: DisasterType;
  lat: number;
  lon: number;
  reported_at: string;
  status: 'active' | 'resolved';
  resolved_at?: string | null;
}

export interface Report {
  id: string;
  category: ReportCategory;
  status: ReportStatus;
  lat: number;
  lon: number;
  description?: string;
  severity: number;
  confirm_count?: number;
  dispute_count?: number;
  created_at: string;
  verified_at?: string | null;
  expires_at: string;
}

export interface ReportCreate {
  category: ReportCategory;
  lat: number;
  lon: number;
  description?: string;
  severity?: number;
}

/**
 * Layanan Integrasi POST /routes/safe: `destination` (coordinates) or `destination_id`
 * (`dnr_…` from /destination-points or `tour_…` from /monitor-points), exactly one.
 */
export type SafeRouteRequest = { origin: Point; alternatives?: number } & ({ destination: Point; destination_id?: never } | { destination_id: string; destination?: never });

/** Where a route goes: coordinates, or a partner point the Layanan Integrasi resolves by id. */
export type RouteTarget = Point & { id?: string };

export interface LineString {
  type: 'LineString';
  /** GeoJSON order: [lon, lat] */
  coordinates: [number, number][];
}

export interface Route {
  id: string;
  distance_m: number;
  duration_s: number;
  risk_penalty: number;
  max_risk_level: RiskLevel;
  geometry: LineString;
  reasons: string[];
}

export interface SafeRouteResult {
  recommended_id: string;
  routes: Route[];
  /** Layanan Integrasi: the resolved partner point for a `destination_id` request, else null. */
  destination?: { id: string; name: string; lat: number; lon: number } | null;
}

export type ChangeType =
  | 'report.created'
  | 'report.verified'
  | 'report.expired'
  | 'risk.changed'
  | 'weather.updated'
  | 'disaster.created'
  | 'disaster.resolved';

export interface Change {
  seq: number;
  at: string;
  type: ChangeType;
  entity_id: string;
  summary: string;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
}

/** POST /auth/login and /auth/refresh (root openapi.yaml Token). */
export interface Token {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  refresh_token?: string;
  refresh_expires_in?: number;
  user?: User;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest extends LoginRequest {
  display_name: string;
}

// ---- Layanan Integrasi combined endpoints (services/integration-service/openapi.yaml)

/** Risk added by the Layanan Integrasi; null until KotaSiaga answered once. */
export interface PointRisk {
  cell_id: string | null;
  risk_level: RiskLevel | null;
  rain_mm_h: number | null;
}

export type TourismCategory = 'nature' | 'culture_history' | 'local_culinary' | 'tourism_village' | 'craft';

/** TitikPantau: a JelajahLokal destination (`tour_<id>`). */
export interface MonitorPoint extends PointRisk {
  id: string;
  source_id: string;
  name: string;
  /** One of TourismCategory, or `other` for a value JelajahLokal adds later. */
  category: string;
  lat: number;
  lon: number;
  updated_at: string | null;
}

/** TitikTujuan: a DonorKita donation event (`dnr_<id>`). */
export interface DestinationPoint extends PointRisk {
  id: string;
  source_id: string;
  name: string;
  kind: 'donation_event';
  organizer: string | null;
  facility_id: string | null;
  address: string | null;
  lat: number;
  lon: number;
  opens_at: string | null;
  closes_at: string | null;
  slots_total: number | null;
  slots_available: number | null;
  capacity_per_hour: number | null;
  status: string | null;
  needed_blood_types: string[];
  updated_at: string | null;
}

export interface ListMeta extends Meta {
  total: number;
}

export interface Subscription {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radius_m: number;
  created_at: string;
}

export interface SubscriptionCreate {
  name: string;
  lat: number;
  lon: number;
  radius_m?: number;
}

export interface Alert {
  id: string;
  subscription_id: string;
  cell_id: string;
  risk_level: RiskLevel;
  at: string;
  message: string;
}

export type MockScenario =
  | 'rain_storm'
  | 'flood_verified'
  | 'road_closure'
  | 'event_crowd'
  | 'disaster_signal'
  | 'upstream_down'
  | 'recover'
  | 'reset';

export interface Bbox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}
