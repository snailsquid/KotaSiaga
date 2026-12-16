import { GRID_COLS, GRID_ROWS, cellCenter, cellOf, cellsIn, coveredCells } from '../grid';
import { subscriptionRiskLevel } from '../risk';
import { BOUNDS } from '../../api/mock/MockBackend';
import type { CellRisk, RiskLevel } from '../../api/types';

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

  it('coveredCells covers a disc of cells matching core-service alerts::covered_cells', () => {
    const cells = coveredCells({ lat: -6.9, lon: 107.6 }, 1000);
    expect(cells.length).toBeGreaterThanOrEqual(15);
    expect(cells.length).toBeLessThanOrEqual(40);
    expect(cells.some((c) => c.id === cellOf({ lat: -6.9, lon: 107.6 })?.id)).toBe(true);
    expect(coveredCells({ lat: -6.2, lon: 106.8 }, 1000)).toEqual([]);
  });
});

function cellRisk(id: string, level: RiskLevel): CellRisk {
  return { cell_id: id, risk_level: level, score: level === 'danger' ? 0.8 : level === 'caution' ? 0.5 : 0, factors: [] };
}

describe('subscriptionRiskLevel', () => {
  const center = { lat: -6.9, lon: 107.6 };

  it('returns the worst risk level across all cells inside radius_m, not just the center cell', () => {
    const covered = coveredCells(center, 1000);
    const centerId = cellOf(center)!.id;
    const edgeCell = covered.find((c) => c.id !== centerId)!;
    const cells = new Map<string, CellRisk>(covered.map((c) => [c.id, cellRisk(c.id, 'safe')]));
    cells.set(edgeCell.id, cellRisk(edgeCell.id, 'danger'));

    expect(subscriptionRiskLevel({ ...center, radius_m: 1000 }, cells)).toBe('danger');
  });

  it('ignores risky cells outside the subscription radius', () => {
    const covered = coveredCells(center, 500);
    const cells = new Map<string, CellRisk>(covered.map((c) => [c.id, cellRisk(c.id, 'safe')]));
    const farId = cellOf({ lat: -6.86, lon: 107.66 })!.id;
    cells.set(farId, cellRisk(farId, 'danger'));

    expect(subscriptionRiskLevel({ ...center, radius_m: 500 }, cells)).toBe('safe');
  });

  it('uses server risk_level when the subscription extends outside loaded map cells', () => {
    const outer = { lat: -6.78, lon: 107.62 }; // inside Bandung Raya, outside BOUNDS
    expect(subscriptionRiskLevel({ ...outer, radius_m: 1000, risk_level: 'caution' }, new Map())).toBe('caution');
  });
});
