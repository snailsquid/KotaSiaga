// The in-app mock answers in the Layanan Integrasi contract, so MOCK and HTTP mode run the same
// app code. Runs the real ApiService over MockTransport.

import { ApiServiceImpl } from '../ApiService';
import { BOUNDS, MockBackend } from '../mock/MockBackend';
import { inBbox } from '../../domain/geo';
import { MockTransport } from '../transport';

let backend: MockBackend;
let api: ApiServiceImpl;

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

beforeEach(() => {
  backend = new MockBackend(42);
  api = new ApiServiceImpl(new MockTransport(backend), { log: () => undefined, retryDelayMs: () => 0 });
});

const ME = { lat: -6.893, lon: 107.604 };

it('serves /monitor-points: 11 of 12 JelajahLokal destinations, tour_ ids, enum categories, risk', async () => {
  const r = await api.monitorPoints();
  expect(r.meta.source).toBe('mock');
  expect(r.data).toHaveLength(11);
  expect(r.meta.total).toBe(11);
  for (const p of r.data) {
    expect(p.id).toMatch(/^tour_\d+$/);
    expect(['nature', 'culture_history', 'local_culinary', 'tourism_village', 'craft']).toContain(p.category);
    // The mock computes risk only inside its own area (AGENTS.md §7 bounds); outside it the
    // contract's "no risk yet" null applies, as with a Layanan Integrasi that has no answer.
    if (inBbox(p, BOUNDS)) {
      expect(['safe', 'caution', 'danger']).toContain(p.risk_level);
      expect(p.cell_id).toMatch(/^c_\d+_\d+$/);
    } else expect([null, 'safe', 'caution', 'danger']).toContain(p.risk_level);
  }
});

it('serves /destination-points: DonorKita events with slots_available', async () => {
  const r = await api.destinationPoints();
  expect(r.data).toHaveLength(6);
  const e = r.data[0];
  expect(e.id).toMatch(/^dnr_evt_\d+$/);
  expect(e.kind).toBe('donation_event');
  expect(e.slots_available).not.toBeNull();
  expect(e.slots_available!).toBeLessThanOrEqual(e.slots_total!);
  expect(Date.parse(e.closes_at!)).toBeGreaterThan(Date.parse(e.opens_at!));
});

it('routes to a donation event by destination_id and returns the resolved point', async () => {
  const r = await api.safeRoute(ME, { id: 'dnr_evt_1', lat: 0, lon: 0 });
  expect(r.routes.length).toBeGreaterThan(0);
  expect(r.destination).toMatchObject({ id: 'dnr_evt_1', lat: -6.9097, lon: 107.6175 });
  await expect(api.safeRoute(ME, { id: 'dnr_nope', lat: 0, lon: 0 })).rejects.toMatchObject({ code: 'not_found' });
});

it('partner down scenario: last copy stale; recover clears it', async () => {
  await api.destinationPoints();
  await api.mockScenario('upstream_down', undefined, 'health');
  expect((await api.destinationPoints()).meta.stale).toBe(true);
  expect((await api.monitorPoints()).meta.stale).toBe(false);
  await api.mockScenario('recover');
  expect((await api.destinationPoints()).meta.stale).toBe(false);
});

it('register, login, refresh, logout with the test account flow', async () => {
  const pw = 'q'.repeat(12); // built at runtime: no password literal in git
  await expect(api.login({ email: 'warga.uji@example.com', password: '' })).rejects.toMatchObject({ code: 'invalid_credentials' });
  expect((await api.login({ email: 'warga.uji@example.com', password: 'z' })).user?.display_name).toBe('Warga Uji');
  await api.register({ email: 'baru@example.com', password: pw, display_name: 'Warga Baru' });
  await expect(api.register({ email: 'baru@example.com', password: pw, display_name: 'X' })).rejects.toMatchObject({ code: 'conflict' });
  await expect(api.login({ email: 'baru@example.com', password: pw + 'x' })).rejects.toMatchObject({ code: 'invalid_credentials' });
  const t = await api.login({ email: 'baru@example.com', password: pw });
  expect(t.user?.display_name).toBe('Warga Baru');
  expect((await api.me()).email).toBe('baru@example.com');
  await api.createReport({ category: 'flood', lat: ME.lat, lon: ME.lon });
  await api.logout();
  expect(api.token).toBeNull();
  await expect(api.createReport({ category: 'flood', lat: ME.lat, lon: ME.lon })).rejects.toMatchObject({ status: 401 });
});

it('meta.seq moves as the generator ticks (AGENTS.md §11: two calls show a different seq)', async () => {
  const a = await api.changes(0);
  for (let i = 0; i < 4; i++) backend.tick();
  const b = await api.changes(a.meta.seq);
  expect(b.meta.seq).toBeGreaterThan(a.meta.seq);
  expect(b.data.length).toBeGreaterThan(0);
});
