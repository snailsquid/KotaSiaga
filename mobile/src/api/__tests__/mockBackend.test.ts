import { ApiServiceImpl } from '../ApiService';
import { BOUNDS, MockBackend } from '../mock/MockBackend';
import { mockDestinationPoints, mockMonitorPoints } from '../mock/partners';
import { inBbox } from '../../domain/geo';
import { HttpTransport, MockTransport } from '../transport';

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
  const pw = 'q'.repeat(12);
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

it('mockOsrm toggle uses OSRM road geometry, validates URL, caches, and ranks alternatives by risk', async () => {
  const dest = { lat: -6.9097, lon: 107.6175 };
  const routeA = [
    [107.604, -6.893],
    [107.608, -6.896],
    [107.612, -6.901],
    [107.6175, -6.9097],
  ];
  const routeB = [
    [107.604, -6.893],
    [107.601, -6.902],
    [107.61, -6.912],
    [107.6175, -6.9097],
  ];
  const osrmFetch = jest.fn(async (_url: string) => ({
    ok: true,
    json: async () => ({
      code: 'Ok',
      routes: [
        { distance: 2450, duration: 320, geometry: { type: 'LineString', coordinates: routeA } },
        { distance: 2600, duration: 360, geometry: { type: 'LineString', coordinates: routeB } },
      ],
    }),
  }));
  const osrmBackend = new MockBackend(42, osrmFetch);
  const osrmApi = new ApiServiceImpl(new MockTransport(osrmBackend), { log: () => undefined, retryDelayMs: () => 0 });

  expect(osrmApi.mockOsrm).toBe(false);
  await osrmApi.safeRoute(ME, dest);
  expect(osrmFetch).not.toHaveBeenCalled();

  osrmApi.setMockOsrm(true);
  expect(osrmApi.mockOsrm).toBe(true);
  osrmBackend.runScenario('flood_verified', -6.896, 107.608);
  const real = await osrmApi.safeRoute(ME, dest);
  expect(osrmFetch).toHaveBeenCalledTimes(1);
  expect(osrmFetch.mock.calls[0][0]).toContain(
    `/route/v1/driving/${ME.lon.toFixed(6)},${ME.lat.toFixed(6)};${dest.lon.toFixed(6)},${dest.lat.toFixed(6)}?alternatives=3`,
  );
  expect(real.routes).toHaveLength(2);
  expect(real.routes.map((r) => r.distance_m).sort((a, b) => a - b)).toEqual([2450, 2600]);
  expect(real.routes[0].geometry.coordinates[0]).toEqual([107.604, -6.893]);
  expect(real.routes[0].geometry.coordinates[real.routes[0].geometry.coordinates.length - 1]).toEqual([107.6175, -6.9097]);

  await osrmApi.safeRoute(ME, dest);
  expect(osrmFetch).toHaveBeenCalledTimes(1);
});

it('falls back to synthetic routes when OSRM hangs past timeout or returns bad payloads', async () => {
  const dest = { lat: -6.9097, lon: 107.6175 };
  const hangingFetch = jest.fn(
    (_url: string, init: { signal?: AbortSignal }) =>
      new Promise<{ ok: boolean; json(): Promise<any> }>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
  );
  const hangBackend = new MockBackend(42, hangingFetch);
  const hangApi = new ApiServiceImpl(new MockTransport(hangBackend), { log: () => undefined, retryDelayMs: () => 0 });
  hangApi.setMockOsrm(true);
  const res = await hangApi.safeRoute(ME, dest);
  expect(hangingFetch).toHaveBeenCalledTimes(1);
  expect(res.routes.length).toBeGreaterThan(0);

  for (const badResponse of [
    { ok: false, json: async () => ({}) },
    { ok: true, json: async () => ({ code: 'NoRoute', routes: [] }) },
    { ok: true, json: async () => ({ code: 'Ok', routes: [{ distance: NaN, duration: Infinity, geometry: { coordinates: [[107.6, -6.9]] } }] }) },
  ]) {
    const b = new MockBackend(42, jest.fn(async () => badResponse));
    const a = new ApiServiceImpl(new MockTransport(b), { log: () => undefined, retryDelayMs: () => 0 });
    a.setMockOsrm(true);
    const fb = await a.safeRoute(ME, dest);
    expect(fb.routes.length).toBeGreaterThan(0);
  }
});

it('serves stale OSRM cache on HTTP error after TTL expiry and downsamples >2000 points preserving endpoints', async () => {
  const dest = { lat: -6.9097, lon: 107.6175 };
  const longCoords = Array.from({ length: 2500 }, (_, i) => [
    107.604 + ((107.6175 - 107.604) * i) / 2499,
    -6.893 + ((-6.9097 - -6.893) * i) / 2499,
  ]);
  let failNext = false;
  const osrmFetch = jest.fn(async () => {
    if (failNext) return { ok: false, json: async () => ({}) };
    return {
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [{ distance: 2500, duration: 310, geometry: { type: 'LineString', coordinates: longCoords } }],
      }),
    };
  });
  const nowSpy = jest.spyOn(Date, 'now');
  const t0 = 1_700_000_000_000;
  nowSpy.mockReturnValue(t0);
  try {
    const b = new MockBackend(42, osrmFetch);
    const a = new ApiServiceImpl(new MockTransport(b), { log: () => undefined, retryDelayMs: () => 0 });
    a.setMockOsrm(true);
    const first = await a.safeRoute(ME, dest);
    expect(first.routes[0].geometry.coordinates.length).toBeLessThanOrEqual(2000);
    expect(first.routes[0].geometry.coordinates[0]).toEqual([107.604, -6.893]);
    expect(first.routes[0].geometry.coordinates[first.routes[0].geometry.coordinates.length - 1]).toEqual([107.6175, -6.9097]);

    nowSpy.mockReturnValue(t0 + 11 * 60 * 1000);
    failNext = true;
    const stale = await a.safeRoute(ME, dest);
    expect(osrmFetch).toHaveBeenCalledTimes(2);
    expect(stale.routes[0].distance_m).toBe(2500);
  } finally {
    nowSpy.mockRestore();
  }
});

it('mockOsrm is false and setMockOsrm is a safe no-op on HttpTransport', () => {
  const httpApi = new ApiServiceImpl(new HttpTransport('https://example.test/api'), { log: () => undefined });
  expect(httpApi.mockOsrm).toBe(false);
  httpApi.setMockOsrm(true);
  expect(httpApi.mockOsrm).toBe(false);
});

it('partner mocks mirror live JelajahLokal catalog and DonorKita schedule profile', () => {
  const t0 = Date.parse('2026-12-12T14:34:00Z');
  const combined = new Map(
    [...mockMonitorPoints(t0), ...mockMonitorPoints(t0 + 30000)].map((p) => [p.id, p]),
  );
  expect(combined.has('tour_2')).toBe(false);
  for (const [id, source_id, name, category, lat, lon] of [
    ['tour_1', '1', 'Kampung Adat Cireundeu', 'culture_history', -6.9497, 107.5375],
    ['tour_3', '3', 'Curug Cimahi', 'nature', -6.811, 107.556],
    ['tour_4', '4', 'Gedung Sate', 'culture_history', -6.9025, 107.6188],
    ['tour_5', '5', 'Museum Konferensi Asia Afrika', 'culture_history', -6.9211, 107.6098],
    ['tour_6', '6', 'Alun-Alun Bandung dan Masjid Raya', 'culture_history', -6.9218, 107.6071],
    ['tour_7', '7', 'Jalan Braga', 'local_culinary', -6.9175, 107.6091],
    ['tour_8', '8', 'Museum Geologi Bandung', 'culture_history', -6.9005, 107.6215],
    ['tour_9', '9', 'Taman Vanda dan Taman Balai Kota', 'nature', -6.9094, 107.6091],
  ] as const) {
    expect(combined.get(id)).toMatchObject({ id, source_id, name, category, lat, lon });
  }
  for (let step = 0; step < 12; step++) {
    const win = mockMonitorPoints(t0 + step * 30000);
    expect(win).toHaveLength(11);
    for (const cat of ['nature', 'culture_history', 'local_culinary', 'tourism_village', 'craft']) {
      expect(win.some((p) => p.category === cat)).toBe(true);
    }
  }

  const events = mockDestinationPoints(t0);
  expect(events).toHaveLength(6);
  const expectedHours = [5, 4, 5, 3, 4, 3];
  const baseHour = Date.parse('2026-12-12T14:00:00Z');
  events.forEach((ev, i) => {
    const opens = Date.parse(ev.opens_at);
    const closes = Date.parse(ev.closes_at);
    expect(opens).toBe(baseHour + Math.floor(i / 2) * 3600000);
    expect(closes - opens).toBe(expectedHours[i] * 3600000);
  });
  expect(Date.parse(events[0].opens_at)).toBeLessThanOrEqual(t0);
  expect(Date.parse(events[0].closes_at)).toBeGreaterThan(t0);
  expect(Date.parse(events[2].opens_at)).toBeGreaterThan(t0);
  expect(events[5].facility_id).toBeNull();
  expect(events.some((e) => e.capacity_per_hour === 4 && e.slots_total === 12)).toBe(true);
  expect(events.some((e) => e.capacity_per_hour === 10 && e.slots_total === 50)).toBe(true);

  const at5m = mockDestinationPoints(t0 + 5 * 60000);
  const isEmpty = (list: typeof events, id: string) => list.find((e) => e.id === id)!.needed_blood_types.length === 0;
  expect(isEmpty(events, 'dnr_evt_4')).not.toBe(isEmpty(events, 'dnr_evt_6'));
  expect(isEmpty(events, 'dnr_evt_4')).not.toBe(isEmpty(at5m, 'dnr_evt_4'));
  expect(isEmpty(events, 'dnr_evt_6')).not.toBe(isEmpty(at5m, 'dnr_evt_6'));

  const exactTop = Date.parse('2026-12-12T14:00:00Z');
  const boundaryEvents = mockDestinationPoints(exactTop);
  expect(boundaryEvents[0].opens_at).toBe('2026-12-12T14:00:00Z');
  expect(boundaryEvents[2].opens_at).toBe('2026-12-12T15:00:00Z');
  expect(boundaryEvents[4].opens_at).toBe('2026-12-12T16:00:00Z');
});
