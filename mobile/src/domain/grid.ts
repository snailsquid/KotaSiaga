import type { Point } from '../api/types';
import { distanceM } from './geo';

export const SERVICE_AREA = { minLat: -7.1, maxLat: -6.75, minLon: 107.45, maxLon: 107.8 };
export const CELL_SIZE_M = 500;
/** Half the diagonal of a 500 m cell (matches core-service `CELL_HALF_DIAGONAL_M`). */
export const CELL_HALF_DIAGONAL_M = 354;
export const GRID_REF_LAT = -6.9;
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((GRID_REF_LAT * Math.PI) / 180);

export const GRID_ROWS = Math.ceil(((SERVICE_AREA.maxLat - SERVICE_AREA.minLat) * M_PER_DEG_LAT) / CELL_SIZE_M);
export const GRID_COLS = Math.ceil(((SERVICE_AREA.maxLon - SERVICE_AREA.minLon) * M_PER_DEG_LON) / CELL_SIZE_M);

export interface Cell {
  row: number;
  col: number;
  id: string;
}

export function inServiceArea(p: Point): boolean {
  const a = SERVICE_AREA;
  return p.lat >= a.minLat && p.lat <= a.maxLat && p.lon >= a.minLon && p.lon <= a.maxLon;
}

export function cellId(row: number, col: number): string {
  return `c_${row}_${col}`;
}

export function cellOf(p: Point): Cell | null {
  if (!inServiceArea(p)) return null;
  const row = Math.min(GRID_ROWS - 1, Math.floor(((p.lat - SERVICE_AREA.minLat) * M_PER_DEG_LAT) / CELL_SIZE_M));
  const col = Math.min(GRID_COLS - 1, Math.floor(((p.lon - SERVICE_AREA.minLon) * M_PER_DEG_LON) / CELL_SIZE_M));
  return { row, col, id: cellId(row, col) };
}

export function cellCenter(id: string): Point | null {
  const m = /^c_(\d+)_(\d+)$/.exec(id);
  if (!m) return null;
  const row = Number(m[1]);
  const col = Number(m[2]);
  if (row >= GRID_ROWS || col >= GRID_COLS) return null;
  return {
    lat: SERVICE_AREA.minLat + ((row + 0.5) * CELL_SIZE_M) / M_PER_DEG_LAT,
    lon: SERVICE_AREA.minLon + ((col + 0.5) * CELL_SIZE_M) / M_PER_DEG_LON,
  };
}

export function cellsIn(b: { minLat: number; maxLat: number; minLon: number; maxLon: number }): Cell[] {
  const a = SERVICE_AREA;
  const clampLat = (v: number) => Math.min(a.maxLat, Math.max(a.minLat, v));
  const clampLon = (v: number) => Math.min(a.maxLon, Math.max(a.minLon, v));
  if (b.maxLat < a.minLat || b.minLat > a.maxLat || b.maxLon < a.minLon || b.minLon > a.maxLon) return [];
  const lo = cellOf({ lat: clampLat(b.minLat), lon: clampLon(b.minLon) })!;
  const hi = cellOf({ lat: clampLat(b.maxLat), lon: clampLon(b.maxLon) })!;
  const out: Cell[] = [];
  for (let row = lo.row; row <= hi.row; row++) for (let col = lo.col; col <= hi.col; col++) out.push({ row, col, id: cellId(row, col) });
  return out;
}

/** Cells whose area touches the circle around `center` (mirrors core-service `alerts::covered_cells`). */
export function coveredCells(center: Point, radiusM: number): Cell[] {
  const c = cellOf(center);
  if (!c) return [];
  const reach = Math.ceil(radiusM / CELL_SIZE_M) + 1;
  const maxDist = radiusM + CELL_HALF_DIAGONAL_M;
  const out: Cell[] = [];
  for (let dr = -reach; dr <= reach; dr++) {
    for (let dc = -reach; dc <= reach; dc++) {
      const row = c.row + dr;
      const col = c.col + dc;
      if (row < 0 || col < 0 || row >= GRID_ROWS || col >= GRID_COLS) continue;
      const id = cellId(row, col);
      const mid = cellCenter(id);
      if (mid && distanceM(center, mid) <= maxDist) out.push({ row, col, id });
    }
  }
  return out;
}
