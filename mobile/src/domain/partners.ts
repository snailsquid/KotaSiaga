// Display helpers for partner points (JelajahLokal destinations, DonorKita donation events).

import type { DestinationPoint } from '../api/types';

/** JelajahLokal `category` enum (their feed.py), in Indonesian. */
export const TOURISM_CATEGORY: Record<string, string> = {
  nature: 'Alam',
  culture_history: 'Budaya dan sejarah',
  local_culinary: 'Kuliner lokal',
  tourism_village: 'Desa wisata',
  craft: 'Kerajinan',
};

export function tourismCategory(c: string): string {
  return TOURISM_CATEGORY[c] ?? 'Destinasi wisata';
}

/** DonorKita `needed_blood_types` value, e.g. `o_negative` -> `O−`. */
export function bloodType(t: string): string {
  const [g, rh] = t.split('_');
  return `${g.toUpperCase()}${rh === 'positive' ? '+' : '−'}`;
}

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const pad = (n: number) => String(n).padStart(2, '0');
/** Bandung is WIB (UTC+7, no DST). Computed by hand: Hermes Intl time zones vary by build. */
const WIB_MS = 7 * 3600 * 1000;

function wib(iso: string): Date | null {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t + WIB_MS);
}

/** "Sab 29 Nov, 08.00–13.00 WIB" (the end day is added when it differs). */
export function eventWindow(opens: string | null, closes: string | null): string | null {
  const a = opens ? wib(opens) : null;
  if (!a) return null;
  const day = (d: Date) => `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  const hm = (d: Date) => `${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())}`;
  const b = closes ? wib(closes) : null;
  if (!b) return `${day(a)}, mulai ${hm(a)} WIB`;
  const sameDay = day(a) === day(b);
  return `${day(a)}, ${hm(a)}–${sameDay ? '' : day(b) + ' '}${hm(b)} WIB`;
}

/** "12 dari 40 slot tersisa", "Penuh", or null when DonorKita sent no slot data. */
export function slotsLabel(p: Pick<DestinationPoint, 'slots_available' | 'slots_total'>): string | null {
  if (p.slots_available === null) return null;
  if (p.slots_available === 0) return 'Slot penuh';
  return p.slots_total !== null ? `${p.slots_available} dari ${p.slots_total} slot tersisa` : `${p.slots_available} slot tersisa`;
}
