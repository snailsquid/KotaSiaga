export interface Region {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export type LatLon = [number, number];

export type Shape =
  | { t: 'poly'; id?: string; pts: LatLon[]; fill: string }
  | { t: 'line'; id?: string; pts: LatLon[]; color: string; width: number }
  | { t: 'circle'; id?: string; c: LatLon; r: number; fill: string; stroke: string; sw: number };

interface MarkBase {
  id?: string;
  lat: number;
  lon: number;
  z: number;
  label: string;
}

export type Mark =
  | (MarkBase & { kind: 'report'; glyph: string; size: number; bg: string; border: string; dashed: boolean; selected: boolean; pop: boolean })
  | (MarkBase & { kind: 'cluster'; count: number })
  | (MarkBase & { kind: 'point'; glyph: string; ring: string | null })
  | (MarkBase & { kind: 'chip'; text: string; bg: string; fg: string })
  | (MarkBase & { kind: 'disaster' | 'dest' | 'me' });

export interface Scene {
  shapes: Shape[];
  marks: Mark[];
  reduceMotion: boolean;
}

export type MapCommand =
  | { type: 'scene'; scene: Scene }
  | { type: 'view'; lat: number; lon: number; zoom: number; animate: boolean }
  | { type: 'fit'; pts: LatLon[]; pad: [number, number, number, number]; animate: boolean };

export type MapEvent =
  | { type: 'ready' }
  | { type: 'move'; lat: number; lon: number }
  | { type: 'moveend'; region: Region }
  | { type: 'tap'; id: string }
  | { type: 'mapTap' }
  | { type: 'longPress'; lat: number; lon: number };

const TILE = 256;
const MAX_ZOOM = 19;

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

export function zoomForRegion(r: Region, widthPx: number, heightPx: number): number {
  const zLon = Math.log2((360 * widthPx) / (TILE * r.longitudeDelta));
  const dy = mercY(r.latitude + r.latitudeDelta / 2) - mercY(r.latitude - r.latitudeDelta / 2);
  const zLat = Math.log2((2 * Math.PI * heightPx) / (TILE * dy));
  return Math.max(0, Math.min(MAX_ZOOM, zLon, zLat));
}

export function lonDeltaForZoom(zoom: number, widthPx: number): number {
  return (360 * widthPx) / (TILE * 2 ** zoom);
}

export function regionFromBounds(s: number, w: number, n: number, e: number): Region {
  return { latitude: (s + n) / 2, longitude: (w + e) / 2, latitudeDelta: n - s, longitudeDelta: e - w };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const lat = (v: unknown): v is number => num(v) && v >= -90 && v <= 90;
const lon = (v: unknown): v is number => num(v) && v >= -180 && v <= 180;

export function parseMapEvent(raw: unknown): MapEvent | null {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  let m: any;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  switch (m.type) {
    case 'ready':
    case 'mapTap':
      return { type: m.type };
    case 'move':
    case 'longPress':
      return lat(m.lat) && lon(m.lon) ? { type: m.type, lat: m.lat, lon: m.lon } : null;
    case 'moveend':
      return lat(m.s) && lat(m.n) && lon(m.w) && lon(m.e) && m.n >= m.s ? { type: 'moveend', region: regionFromBounds(m.s, m.w, m.n, m.e) } : null;
    case 'tap':
      return typeof m.id === 'string' && m.id.length > 0 && m.id.length <= 256 ? { type: 'tap', id: m.id } : null;
    default:
      return null;
  }
}

export function toInjection(cmd: MapCommand): string {
  return `window.ksRecv && window.ksRecv(${JSON.stringify(JSON.stringify(cmd))});true;`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function inlineScript(js: string): string {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

export function inlineStyle(css: string): string {
  return css.replace(/<\/(style)/gi, '<\\/$1');
}

const GLYPH: Record<string, string> = {
  'home-flood': '🌊',
  'car-emergency': '🚑',
  'traffic-cone': '🚧',
  cancel: '⛔',
  'account-group': '👥',
  'camera-outline': '📷',
  water: '🩸',
};

export const glyphFor = (icon: string) => GLYPH[icon] ?? '•';

export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
