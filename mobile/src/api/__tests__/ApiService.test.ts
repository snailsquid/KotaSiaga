import { ApiError, ApiServiceImpl, TIMEOUT_MS } from '../ApiService';
import { NetworkError, type Transport, type TransportRequest, type TransportResponse } from '../transport';

type Handler = (req: TransportRequest) => Promise<TransportResponse> | TransportResponse;

class ScriptedTransport implements Transport {
  readonly name = 'test';
  calls: TransportRequest[] = [];
  constructor(private handlers: Handler[], private fallback?: Handler) {}
  async send(req: TransportRequest): Promise<TransportResponse> {
    this.calls.push(req);
    const h = this.handlers.shift() ?? this.fallback;
    if (!h) throw new Error(`unexpected call ${req.method} ${req.path}`);
    return h(req);
  }
}

const meta = (over: object = {}) => ({ seq: 7, updated_at: '2026-11-28T10:00:00Z', source: 'live', stale: false, ...over });
const ok = (data: unknown, m: object = {}): Handler => () => ({ status: 200, body: { data, meta: meta(m) } });
const fail = (status: number, code: string): Handler => () => ({ status, body: { error: { code, message: code, request_id: 'r1' } } });
const netDown: Handler = () => {
  throw new NetworkError('connection refused');
};
const never: Handler = (req) =>
  new Promise((_, rej) => req.signal?.addEventListener('abort', () => rej(new NetworkError('aborted'))));

const weather = { observed_at: '2026-11-28T10:00:00Z', temperature_c: 27.4, rain_mm_h: 18, condition: 'heavy_rain', forecast_6h: [] };
const P = { lat: -6.89, lon: 107.61 };

function make(handlers: Handler[], opts: { timeoutMs?: number; fallback?: Handler } = {}) {
  const t = new ScriptedTransport(handlers, opts.fallback);
  const lines: string[] = [];
  const api = new ApiServiceImpl(t, { timeoutMs: opts.timeoutMs ?? 50, retryDelayMs: () => 0, log: (l) => lines.push(l) });
  return { api, t, lines };
}

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('timeout and retry', () => {
  it('uses a 5 s timeout by default', async () => {
    expect(TIMEOUT_MS).toBe(5000);
    jest.useFakeTimers();
    try {
      const t = new ScriptedTransport([never, never]);
      const api = new ApiServiceImpl(t, { retryDelayMs: () => 0, log: () => undefined });
      let settled: unknown = 'pending';
      const p = api.weather(P).then(
        (v) => (settled = v),
        (e) => (settled = e),
      );
      await jest.advanceTimersByTimeAsync(4999);
      expect(settled).toBe('pending');
      expect(t.calls).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(1);
      await jest.advanceTimersByTimeAsync(1);
      expect(t.calls).toHaveLength(2);
      await jest.advanceTimersByTimeAsync(4990);
      expect(settled).toBe('pending');
      await jest.advanceTimersByTimeAsync(20);
      await p;
      expect(settled).toBeInstanceOf(ApiError);
      expect((settled as ApiError).code).toBe('timeout');
    } finally {
      jest.useRealTimers();
    }
  });

  it('retries a timed-out GET once and returns the second answer', async () => {
    const { api, t } = make([never, ok(weather)]);
    const r = await api.weather(P);
    expect(t.calls).toHaveLength(2);
    expect(r.data.condition).toBe('heavy_rain');
  });

  it('retries once on 5xx, then gives up', async () => {
    const { api, t } = make([fail(503, 'upstream_unavailable'), fail(502, 'upstream_unavailable')]);
    await expect(api.weather(P)).rejects.toMatchObject({ code: 'upstream_unavailable', status: 502 });
    expect(t.calls).toHaveLength(2);
  });

  it('retries once on a network error', async () => {
    const { api, t } = make([netDown, ok(weather)]);
    await expect(api.weather(P)).resolves.toBeDefined();
    expect(t.calls).toHaveLength(2);
  });

  it.each([
    [400, 'validation_error'],
    [401, 'invalid_token'],
    [404, 'not_found'],
    [422, 'validation_error'],
    [429, 'rate_limited'],
  ])('never retries a %i', async (status, code) => {
    const { api, t } = make([fail(status, code)]);
    await expect(api.weather(P)).rejects.toMatchObject({ code, status });
    expect(t.calls).toHaveLength(1);
  });

  it('does not retry a non-idempotent POST /reports on 5xx', async () => {
    const { api, t } = make([fail(503, 'upstream_unavailable')]);
    api.setSession({ access_token: 'jwt' });
    await expect(api.createReport({ category: 'flood', lat: P.lat, lon: P.lon })).rejects.toMatchObject({ code: 'upstream_unavailable' });
    expect(t.calls).toHaveLength(1);
  });

  it('retries POST /routes/safe (idempotent) once', async () => {
    const route = { recommended_id: 'r1', routes: [] };
    const { api, t } = make([fail(503, 'upstream_unavailable'), ok(route)]);
    await expect(api.safeRoute(P, { lat: -6.91, lon: 107.62 })).resolves.toEqual(route);
    expect(t.calls).toHaveLength(2);
  });
});

describe('last good answer and stale', () => {
  it('serves the cached answer with meta.stale=true when the upstream fails', async () => {
    const { api } = make([ok(weather, { seq: 3 }), fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    const first = await api.weather(P);
    expect(first.meta.stale).toBe(false);
    const second = await api.weather(P);
    expect(second.meta.stale).toBe(true);
    expect(second.meta.seq).toBe(3);
    expect(second.data).toEqual(first.data);
  });

  it('serves stale on timeout and network errors and reports offline', async () => {
    const { api } = make([ok(weather), netDown, netDown]);
    const events: boolean[] = [];
    api.onConnectivity((s) => events.push(s.online));
    await api.weather(P);
    const r = await api.weather(P);
    expect(r.meta.stale).toBe(true);
    expect(api.online).toBe(false);
    expect(events).toEqual([false]);
  });

  it('serves stale when an answer breaks the contract', async () => {
    const { api } = make([ok(weather), ok({ temperature_c: 'hot' })]);
    await api.weather(P);
    const r = await api.weather(P);
    expect(r.meta.stale).toBe(true);
  });

  it('does not hide a 4xx behind the cache', async () => {
    const { api } = make([ok(weather), fail(422, 'validation_error')]);
    await api.weather(P);
    await expect(api.weather(P)).rejects.toMatchObject({ code: 'validation_error' });
  });

  it('keeps caches per query', async () => {
    const { api } = make([ok(weather), fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    await api.weather(P);
    await expect(api.weather({ lat: -6.95, lon: 107.6 })).rejects.toBeInstanceOf(ApiError);
  });
});

const tour = { id: 'tour_1', source_id: '1', name: 'Gedung Sate', category: 'culture_history', lat: -6.9025, lon: 107.6188, updated_at: null, cell_id: 'c_44_37', risk_level: 'caution', rain_mm_h: 12 };

describe('partner points (Layanan Integrasi)', () => {
  it('asks /monitor-points with limit=200 and pages until meta.total', async () => {
    const page1 = Array.from({ length: 200 }, (_, i) => ({ ...tour, id: `tour_${i + 1}`, source_id: String(i + 1) }));
    const page2 = Array.from({ length: 50 }, (_, i) => ({ ...tour, id: `tour_${i + 201}`, source_id: String(i + 201) }));
    const { api, t } = make([ok(page1, { total: 250 }), ok(page2, { total: 250 })]);
    const r = await api.monitorPoints();
    expect(r.data).toHaveLength(250);
    expect(r.meta.total).toBe(250);
    expect(t.calls.map((c) => [c.path, c.query?.limit, c.query?.offset])).toEqual([
      ['/monitor-points', 200, 0],
      ['/monitor-points', 200, 200],
    ]);
  });

  it('stops after 5 pages', async () => {
    const page = Array.from({ length: 200 }, (_, i) => ({ ...tour, id: `tour_${i}` }));
    const { api, t } = make([], { fallback: ok(page, { total: 5000 }) });
    await api.monitorPoints();
    expect(t.calls).toHaveLength(5);
  });

  it('a later page failing keeps the first page, marked stale', async () => {
    const page1 = Array.from({ length: 200 }, (_, i) => ({ ...tour, id: `tour_${i}` }));
    const { api } = make([ok(page1, { total: 300 }), fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    const r = await api.monitorPoints();
    expect(r.data).toHaveLength(200);
    expect(r.meta.stale).toBe(true);
  });

  it('partner down with no copy yet: throws upstream_unavailable so the layer is disabled', async () => {
    const { api } = make([fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    await expect(api.destinationPoints()).rejects.toMatchObject({ code: 'upstream_unavailable' });
  });

  it('partner down after a good answer: last copy marked stale', async () => {
    const ev = { id: 'dnr_evt_1', source_id: 'evt_1', name: 'Donor PMI', kind: 'donation_event', lat: -6.91, lon: 107.61, slots_total: 40, slots_available: 12, needed_blood_types: [] };
    const { api } = make([ok([ev], { total: 1 }), fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    await api.destinationPoints();
    const r = await api.destinationPoints();
    expect(r.meta.stale).toBe(true);
    expect(r.data[0].slots_available).toBe(12);
  });

  it('stale from the Layanan Integrasi itself (meta.stale) passes through', async () => {
    const { api } = make([ok([tour], { total: 1, stale: true, source: 'mock' })]);
    const r = await api.monitorPoints();
    expect(r.meta).toMatchObject({ stale: true, source: 'mock', total: 1 });
  });
});

describe('safeRoute', () => {
  const route = { recommended_id: 'r1', routes: [] };
  it('sends destination_id for a DonorKita event', async () => {
    const { api, t } = make([ok(route)]);
    await api.safeRoute(P, { id: 'dnr_evt_1', lat: -6.91, lon: 107.61 }, 2);
    expect(t.calls[0].body).toEqual({ origin: P, destination_id: 'dnr_evt_1', alternatives: 2 });
  });

  it('sends destination_id for a JelajahLokal destination', async () => {
    const { api, t } = make([ok(route)]);
    await api.safeRoute(P, { id: 'tour_7', lat: -6.91, lon: 107.61 });
    expect(t.calls[0].body).toEqual({ origin: P, destination_id: 'tour_7', alternatives: 3 });
  });

  it('sends coordinates for a plain place', async () => {
    const { api, t } = make([ok(route)]);
    await api.safeRoute(P, { id: 'pl_itb', lat: -6.8915, lon: 107.6107 });
    expect(t.calls[0].body).toEqual({ origin: P, destination: { lat: -6.8915, lon: 107.6107 }, alternatives: 3 });
  });

  it('surfaces 404 for an unknown destination_id without retry', async () => {
    const { api, t } = make([fail(404, 'not_found')]);
    await expect(api.safeRoute(P, { id: 'dnr_gone', lat: 0, lon: 0 })).rejects.toMatchObject({ code: 'not_found' });
    expect(t.calls).toHaveLength(1);
  });
});

describe('auth', () => {
  const token = (n: number) => ({ access_token: `a${n}`, token_type: 'bearer', expires_in: 3600, refresh_token: `r${n}`, refresh_expires_in: 86400, user: { id: 'u1', email: 'warga.uji@example.com', display_name: 'Warga Uji' } });

  it('login stores the session and reads send the JWT', async () => {
    const { api, t } = make([ok(token(1)), ok(weather)]);
    const tk = await api.login({ email: 'warga.uji@example.com', password: 'x' });
    expect(tk.user?.display_name).toBe('Warga Uji');
    await api.weather(P);
    expect(t.calls[0].token).toBeUndefined();
    expect(t.calls[1].token).toBe('a1');
  });

  it('on 401 swaps the refresh token once and repeats the call', async () => {
    const { api, t } = make([fail(401, 'invalid_token'), ok(token(2)), ok(weather)]);
    api.setSession({ access_token: 'a1', refresh_token: 'r1' });
    const seen: unknown[] = [];
    api.onSession((s) => seen.push(s));
    await api.weather(P);
    expect(t.calls.map((c) => c.path)).toEqual(['/weather', '/auth/refresh', '/weather']);
    expect(t.calls[1].body).toEqual({ refresh_token: 'r1' });
    expect(t.calls[2].token).toBe('a2');
    expect(seen).toEqual([{ access_token: 'a2', refresh_token: 'r2' }]);
  });

  it('a refused refresh ends the session and the 401 reaches the caller', async () => {
    const { api } = make([fail(401, 'invalid_token'), fail(401, 'invalid_token')]);
    api.setSession({ access_token: 'a1', refresh_token: 'r1' });
    const seen: unknown[] = [];
    api.onSession((s) => seen.push(s));
    await expect(api.weather(P)).rejects.toMatchObject({ status: 401 });
    expect(api.token).toBeNull();
    expect(seen).toEqual([null]);
  });

  it('a refresh lost to the network keeps the session and does not surface a 401', async () => {
    const { api, t } = make([fail(401, 'invalid_token'), netDown]);
    api.setSession({ access_token: 'a1', refresh_token: 'r1' });
    const seen: unknown[] = [];
    api.onSession((s) => seen.push(s));
    const err = await api.weather(P).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).not.toBe(401);
    expect(err.code).toBe('upstream_unavailable');
    expect(api.token).toBe('a1');
    expect(seen).toEqual([]);
    expect(t.calls.map((c) => c.path)).toEqual(['/weather', '/auth/refresh']);
  });

  it('a refresh lost to the network still serves the cached read as stale', async () => {
    const { api } = make([ok(weather), fail(401, 'invalid_token'), fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    api.setSession({ access_token: 'a1', refresh_token: 'r1' });
    await api.weather(P);
    const r = await api.weather(P);
    expect(r.meta.stale).toBe(true);
    expect(api.token).toBe('a1');
  });

  it('signing out or switching accounts drops cached per-user reads', async () => {
    const sub = { id: 's1', name: 'Rumah A', lat: -6.9, lon: 107.6, radius_m: 1000, created_at: '2026-11-28T10:00:00Z' };
    const { api } = make([ok(token(1)), ok([sub]), () => ({ status: 204, body: null }), fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')]);
    await api.login({ email: 'a@example.com', password: 'x' });
    await api.subscriptions();
    await api.logout();
    api.setSession({ access_token: 'b1' });
    await expect(api.subscriptions()).rejects.toMatchObject({ code: 'upstream_unavailable' });
  });

  it('a read that lands after a sign-out is not cached for the next user', async () => {
    let release: () => void = () => undefined;
    const slow: Handler = () => new Promise((r) => (release = () => r({ status: 200, body: { data: [], meta: meta() } })));
    const { api } = make([slow, fail(503, 'upstream_unavailable'), fail(503, 'upstream_unavailable')], { timeoutMs: 1000 });
    api.setSession({ access_token: 'a1' });
    const p = api.subscriptions();
    await new Promise((r) => setTimeout(r, 0));
    api.setSession({ access_token: 'b1' });
    release();
    await p;
    await expect(api.subscriptions()).rejects.toMatchObject({ code: 'upstream_unavailable' });
  });

  it('wrong password is invalid_credentials', async () => {
    const { api } = make([fail(401, 'invalid_credentials')]);
    await expect(api.login({ email: 'a@b.co', password: 'bad' })).rejects.toMatchObject({ code: 'invalid_credentials' });
  });
});

describe('call log (bukti)', () => {
  it('logs one line per attempt with service, method, path, status and ms, never the query or token', async () => {
    const { api, lines } = make([fail(503, 'upstream_unavailable'), ok(weather)]);
    api.setSession({ access_token: 'secret-jwt' });
    await api.weather(P);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z test GET \/weather 503 \d+ms$/);
    expect(lines[1]).toMatch(/ test GET \/weather 200 \d+ms$/);
    expect(lines.join('\n')).not.toMatch(/secret-jwt|lat=|-6\.89/);
  });
});
