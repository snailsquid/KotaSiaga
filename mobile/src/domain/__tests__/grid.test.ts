// The app draws risk cells from `cell_id` alone, so its grid must equal the Rust one
// (services/core-service/src/risk/grid.rs). Expected values below were read from the Rust
// service (`GET /risk?lat&lon` on a local core-service), see README "Grid".

import { GRID_COLS, GRID_ROWS, cellCenter, cellOf, cellsIn } from '../grid';
import { BOUNDS } from '../../api/mock/MockBackend';

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('risk grid matches the Rust core', () => {
  it('is 78 x 78 cells of 500 m over Bandung Raya (grid.rs test)', () => {
    expect([GRID_ROWS, GRID_COLS]).toEqual([78, 78]);
  });

  it.each([
    [-6.89, 107.61, 'c_46_35'],
    [-6.9097, 107.6175, 'c_42_37'],
    [-6.8935, 107.599, 'c_45_32'],
    [-7.1, 107.45, 'c_0_0'],
    [-6.75, 107.8, 'c_77_77'],
  ])('(%f, %f) is %s', (lat, lon, id) => {
    expect(cellOf({ lat, lon })?.id).toBe(id);
  });

  it('a center maps back to its own cell, within half a diagonal', () => {
    const c = cellOf({ lat: -6.89, lon: 107.61 })!;
    const center = cellCenter(c.id)!;
    expect(cellOf(center)?.id).toBe(c.id);
    expect(Math.abs(center.lat + 6.89) * 111320).toBeLessThan(260);
  });

  it('outside the service area has no cell', () => {
    expect(cellOf({ lat: -6.2, lon: 106.8 })).toBeNull();
    expect(cellCenter('c_78_0')).toBeNull();
    expect(cellCenter('cell-1')).toBeNull();
  });

  it('the city box the app asks /risk?bbox for stays under the 2500 cell cap', () => {
    const n = cellsIn(BOUNDS).length;
    expect(n).toBeGreaterThan(500);
    expect(n).toBeLessThanOrEqual(2500);
  });
});
