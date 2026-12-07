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

export interface LiveCircle {
  c: LatLon;
  r: number;
  fill: string;
  stroke: string;
  sw: number;
}

export type MapCommand =
  | { type: 'scene'; scene: Scene }
  | { type: 'circle'; circle: LiveCircle | null }
  | { type: 'view'; lat: number; lon: number; zoom: number; animate: boolean }
  | { type: 'fit'; pts: LatLon[]; pad: [number, number, number, number]; animate: boolean };

export type MapEvent =
  | { type: 'ready'; region?: Region }
  | { type: 'move'; lat: number; lon: number }
  | { type: 'moveend'; region: Region }
  | { type: 'tap'; id: string }
  | { type: 'mapTap' }
  | { type: 'longPress'; lat: number; lon: number };

const TILE = 256;
const MAX_ZOOM = 19;
const DEFAULT_ZOOM = 13;
const MAX_LAT = 85.0511;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mercY = (latDeg: number) => Math.log(Math.tan(Math.PI / 4 + (clamp(latDeg, -MAX_LAT, MAX_LAT) * Math.PI) / 360));

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const lat = (v: unknown): v is number => num(v) && v >= -90 && v <= 90;
const lon = (v: unknown): v is number => num(v) && v >= -180 && v <= 180;

export function zoomForRegion(r: Region, widthPx: number, heightPx: number): number {
  if (
    !num(r.latitude) ||
    !num(r.longitude) ||
    !num(r.latitudeDelta) ||
    !num(r.longitudeDelta) ||
    !num(widthPx) ||
    !num(heightPx) ||
    r.latitudeDelta <= 0 ||
    r.longitudeDelta <= 0 ||
    widthPx <= 0 ||
    heightPx <= 0
  ) {
    return DEFAULT_ZOOM;
  }
  const zLon = Math.log2((360 * widthPx) / (TILE * r.longitudeDelta));
  const sLat = clamp(r.latitude - r.latitudeDelta / 2, -MAX_LAT, MAX_LAT);
  const nLat = clamp(r.latitude + r.latitudeDelta / 2, -MAX_LAT, MAX_LAT);
  const dy = mercY(nLat) - mercY(sLat);
  if (!Number.isFinite(dy) || dy <= 0) {
    return Number.isFinite(zLon) ? clamp(zLon, 0, MAX_ZOOM) : DEFAULT_ZOOM;
  }
  const zLat = Math.log2((2 * Math.PI * heightPx) / (TILE * dy));
  const z = Math.min(zLon, zLat);
  return Number.isFinite(z) ? clamp(z, 0, MAX_ZOOM) : DEFAULT_ZOOM;
}

export function regionFromBounds(s: number, w: number, n: number, e: number): Region {
  return { latitude: (s + n) / 2, longitude: (w + e) / 2, latitudeDelta: n - s, longitudeDelta: e - w };
}

const hasValidBounds = (m: any): boolean => lat(m.s) && lat(m.n) && lon(m.w) && lon(m.e) && m.n > m.s && m.e > m.w;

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
      if (m.s !== undefined || m.w !== undefined || m.n !== undefined || m.e !== undefined) {
        return hasValidBounds(m) ? { type: 'ready', region: regionFromBounds(m.s, m.w, m.n, m.e) } : null;
      }
      return { type: 'ready' };
    case 'mapTap':
      return { type: 'mapTap' };
    case 'move':
    case 'longPress':
      return lat(m.lat) && lon(m.lon) ? { type: m.type, lat: m.lat, lon: m.lon } : null;
    case 'moveend':
      return hasValidBounds(m) ? { type: 'moveend', region: regionFromBounds(m.s, m.w, m.n, m.e) } : null;
    case 'tap':
      return typeof m.id === 'string' && m.id.length > 0 && m.id.length <= 256 ? { type: 'tap', id: m.id } : null;
    default:
      return null;
  }
}

export function toInjection(cmd: MapCommand): string {
  const lit = JSON.stringify(JSON.stringify(cmd)).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `window.ksRecv && window.ksRecv(${lit});true;`;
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
