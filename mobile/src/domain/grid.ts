// SelWilayah grid, a copy of services/core-service/src/risk/grid.rs and rules.rs.
// `cell_id` is `c_<row>_<col>` over a fixed 500 m grid that starts at the south-west corner of
// the service area. CellRisk has no geometry in the contract, so the app needs the same math as
// the Rust backend to draw a cell. Keep these constants equal to rules.rs.

import type { Point } from '../api/types';

/** rules.rs SERVICE_AREA (Bandung Raya). */
export const SERVICE_AREA = { minLat: -7.1, maxLat: -6.75, minLon: 107.45, maxLon: 107.8 };
/** rules.rs CELL_SIZE_M */
export const CELL_SIZE_M = 500;
/** rules.rs GRID_REF_LAT: reference latitude for the longitude scale. */
export const GRID_REF_LAT = -6.9;
/** grid.rs M_PER_DEG_LAT */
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

/** grid.rs CellId::of. Null outside the service area (the backend answers 422 there). */
export function cellOf(p: Point): Cell | null {
  if (!inServiceArea(p)) return null;
  const row = Math.min(GRID_ROWS - 1, Math.floor(((p.lat - SERVICE_AREA.minLat) * M_PER_DEG_LAT) / CELL_SIZE_M));
  const col = Math.min(GRID_COLS - 1, Math.floor(((p.lon - SERVICE_AREA.minLon) * M_PER_DEG_LON) / CELL_SIZE_M));
  return { row, col, id: cellId(row, col) };
}

/** grid.rs CellId::center. Null for an id that is not `c_<row>_<col>` inside the grid. */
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

/** Cells overlapping a box, clipped to the service area (grid.rs Bbox::cells without the cap). */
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
