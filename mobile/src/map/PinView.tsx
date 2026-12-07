import { riskColors, theme } from '../theme/theme';
import type { RiskLevel } from '../api/types';
import { glyphFor, type Mark } from './bridge';

const c = theme.colors;

export type PinVariant = 'waiting' | 'verified' | 'mine';

export function reportPin(p: { id: string; lat: number; lon: number; icon: string; variant: PinVariant; selected: boolean; label: string; isNew: boolean }): Mark {
  const look =
    p.variant === 'mine'
      ? { bg: c.primaryContainer, border: c.primary, dashed: true }
      : p.variant === 'verified'
        ? { bg: c.inverseSurface, border: '#FFFFFF', dashed: false }
        : { bg: '#FFFFFF', border: c.onSurfaceVariant, dashed: true };
  return {
    kind: 'report',
    id: p.id,
    lat: p.lat,
    lon: p.lon,
    z: p.selected ? 30 : 20,
    label: p.label,
    glyph: glyphFor(p.icon),
    size: p.selected ? 48 : 40,
    selected: p.selected,
    pop: p.isNew,
    ...look,
  };
}

export function clusterBubble(p: { id: string; lat: number; lon: number; count: number }): Mark {
  return { kind: 'cluster', id: p.id, lat: p.lat, lon: p.lon, count: p.count, z: 25, label: `${p.count} laporan di sini. Ketuk untuk memperbesar.` };
}

export function pointMarker(p: { id: string; lat: number; lon: number; icon: string; label: string; risk?: RiskLevel | null }): Mark {
  const ring = p.risk && p.risk !== 'safe' ? riskColors[p.risk].line : null;
  return { kind: 'point', id: p.id, lat: p.lat, lon: p.lon, glyph: glyphFor(p.icon), ring, z: 15, label: p.label };
}
