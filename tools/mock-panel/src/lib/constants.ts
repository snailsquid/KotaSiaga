import type { TopologyNodeId } from "./types";

export const PRESET_URLS = {
  local: {
    core: "http://localhost:8080/api",
    integration: "http://localhost:8090/api",
  },
  live: {
    core: "https://2bintang1hati.stei.site/api",
    integration: "https://kotasiaga-int.arkk.dev/api",
  },
} as const;

export const STORE_KEYS = {
  coreUrl: "ks_mock_core_url",
  coreKey: "ks_mock_core_key",
  intUrl: "ks_mock_int_url",
  intKey: "ks_mock_int_key",
} as const;

export interface BandungPoint {
  name: string;
  lat: number;
  lon: number;
}

export const BANDUNG_POINTS: BandungPoint[] = [
  { name: "Gedung Sate", lat: -6.9025, lon: 107.6188 },
  { name: "Jl. Pasteur", lat: -6.8942, lon: 107.588 },
  { name: "Alun-Alun / Jl. Braga", lat: -6.9175, lon: 107.6191 },
  { name: "ITB Ganesha", lat: -6.8915, lon: 107.6107 },
  { name: "Dago (Ir. H. Juanda)", lat: -6.885, lon: 107.6135 },
  { name: "Cihampelas", lat: -6.8935, lon: 107.605 },
];

export interface DemoBeat {
  id: string;
  label: string;
  title: string;
  subtitle: string;
  variant?: "default" | "danger" | "recover" | "reset";
}

export const DEMO_BEATS: DemoBeat[] = [
  {
    id: "0",
    label: "Beat 0",
    title: "Calm Baseline",
    subtitle: "Reset, pause auto-tick, recover partners",
  },
  {
    id: "1",
    label: "Beat 1",
    title: "Heavy Rain / Risk",
    subtitle: "50 mm/h + storm at Gedung Sate",
  },
  {
    id: "2",
    label: "Beat 2",
    title: "Citizen Report",
    subtitle: "Inject waiting flood at Jl. Pasteur",
  },
  {
    id: "3",
    label: "Beat 3",
    title: "Road Closure & Disaster",
    subtitle: "Block Jl. Braga for safe rerouting",
  },
  {
    id: "4",
    label: "Beat 4",
    title: "Partner Outage",
    subtitle: "Tourism + Health DOWN (stale cache)",
    variant: "danger",
  },
  {
    id: "4b",
    label: "Beat 4b",
    title: "Recover Partners",
    subtitle: "Restore Tourism, Health & Core",
    variant: "recover",
  },
  {
    id: "5",
    label: "Beat 5",
    title: "Reset All",
    subtitle: "Return to calm baseline",
    variant: "reset",
  },
];

export const CORE_SCENARIOS = [
  "rain_storm",
  "flood_verified",
  "road_closure",
  "event_crowd",
  "disaster_signal",
  "upstream_down",
  "recover",
  "reset",
] as const;

export const INT_PARTNERS = [
  { id: "tourism", label: "Tourism (JelajahLokal)" },
  { id: "health", label: "Health (DonorKita)" },
  { id: "kotasiaga", label: "KotaSiaga Core" },
] as const;

export const CORE_ADAPTERS = [
  { id: "open_meteo", label: "Open-Meteo", sub: "Weather API" },
  { id: "petabencana", label: "PetaBencana", sub: "Disaster signals" },
  { id: "osrm", label: "OSRM", sub: "Routing engine" },
  { id: "tourism", label: "Tourism", sub: "JelajahLokal feed" },
  { id: "health", label: "Health", sub: "DonorKita events" },
] as const;

export const REPORT_CATEGORIES = [
  { value: "flood", label: "flood" },
  { value: "accident", label: "accident" },
  { value: "road_damage", label: "road_damage" },
  { value: "road_closure", label: "road_closure" },
  { value: "event_crowd", label: "event_crowd" },
] as const;

export const HAZARD_KINDS = [
  { value: "flood", label: "flood (disaster signal)" },
  { value: "road_closure", label: "road_closure (verified hazard)" },
  { value: "event_crowd", label: "event_crowd (verified hazard)" },
  { value: "fire", label: "fire (disaster signal)" },
  { value: "wind", label: "wind (disaster signal)" },
  { value: "earthquake", label: "earthquake (disaster signal)" },
  { value: "haze", label: "haze (disaster signal)" },
  { value: "volcano", label: "volcano (disaster signal)" },
] as const;

export const NODE_LABELS: Record<TopologyNodeId, string> = {
  client: "Client (Mobile App)",
  integration: "Integration",
  core: "Core STB",
  tourism: "Tourism (JelajahLokal)",
  health: "Health (DonorKita)",
  open_meteo: "Open-Meteo",
  petabencana: "PetaBencana",
  osrm: "OSRM",
};
