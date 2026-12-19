export type ServiceTarget = "core" | "integration";

export type TopologyNodeId =
  | "client"
  | "integration"
  | "core"
  | "tourism"
  | "health"
  | "open_meteo"
  | "petabencana"
  | "osrm";

export interface Meta {
  seq: number;
  updated_at: string;
  source: "live" | "mock";
  stale: boolean;
}

export interface Envelope<T> {
  data: T;
  meta: Meta;
}

export interface MockStormSummary {
  lat: number;
  lon: number;
  radius_m: number;
  peak_mm_h: number;
  ends_at: string;
}

export interface MockWeatherSummary {
  rain_mm_h: number;
  temperature_offset_c: number;
  storm: MockStormSummary | null;
}

export interface InjectedReportSummary {
  id: string;
  category: string;
  status: "waiting" | "verified" | "expired";
  lat: number;
  lon: number;
  severity: number;
  confirm_count: number;
  dispute_count: number;
}

export interface DisasterSignal {
  id: string;
  type: string;
  lat: number;
  lon: number;
  reported_at: string;
  status: "active" | "resolved";
  resolved_at?: string | null;
}

export interface CorePartnerMode {
  mode: "live" | "mock";
  live_configured: boolean;
}

export interface CoreMockState {
  seed: number;
  tick_seconds: number;
  time_scale: number;
  tick: number;
  tick_count?: number;
  tick_interval_ms?: number;
  paused?: boolean;
  auto_faults?: boolean;
  auto_rain?: boolean;
  active_scenario?: string | null;
  live_reports?: number;
  active_disasters?: number;
  upstreams_down?: string[];
  weather?: MockWeatherSummary;
  active_disaster_signals?: DisasterSignal[];
  recent_injected_reports?: InjectedReportSummary[];
  partners?: {
    tourism: CorePartnerMode;
    health: CorePartnerMode;
  };
}

export interface PartnerMockState {
  mode: "live" | "mock";
  live_configured?: boolean;
  down: boolean;
  stale: boolean;
  latency_ms: number;
  status_code: number | null;
  last_error: string | null;
}

export interface IntegrationMockState {
  seed: number;
  auto_faults: boolean;
  upstreams_down: string[];
  tourism: "mock" | "live";
  health: "mock" | "live";
  partners: {
    tourism: PartnerMockState;
    health: PartnerMockState;
    kotasiaga: PartnerMockState;
  };
}

export interface UpstreamStatusInfo {
  mode: "live" | "mock";
  stale: boolean;
  fetched_at: string | null;
  items: number;
  last_error: string | null;
}

export interface IntegrationStatusData {
  kotasiaga: {
    risk_stale: boolean;
    risk_points: number;
  };
  tourism: UpstreamStatusInfo;
  health: UpstreamStatusInfo;
  mock_mode: boolean;
  upstreams_down: string[];
}

export interface MockRequestEntry {
  id: number;
  at: string;
  direction: "in" | "out";
  service: "core" | "integration";
  peer: string;
  method: string;
  path: string;
  status: string;
  ms: number;
  mode: "live" | "mock";
  attempt: number;
}

export interface MockRequestsData {
  items: MockRequestEntry[];
  latest_id: number;
}

export interface UnifiedRequestItem extends MockRequestEntry {
  uid: string;
  seenAtMs: number;
}

export interface SessionConfig {
  coreUrl: string;
  coreKey: string;
  intUrl: string;
  intKey: string;
}

export interface ActionLogEntry {
  id: string;
  ts: string;
  level: "ok" | "err" | "info";
  message: string;
}
