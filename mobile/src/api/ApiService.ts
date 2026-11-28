// The one place the app talks to backends (AGENTS.md §7 mobile). Base URL comes from env.
// In HTTP mode that is the off-STB Layanan Integrasi (services/integration-service/openapi.yaml),
// which serves the combined partner endpoints and passes KotaSiaga calls through, so the app
// needs one base URL and one user JWT. No X-API-Key ever ships in the app.
// Resilience per AGENTS.md §6: 5 s timeout, one retry with jitter on timeout, network error or
// 5xx, never on 4xx, last good response per endpoint, served with meta.stale=true on failure.

import * as S from './sanitize';
import type {
  Alert,
  Bbox,
  CellRisk,
  Change,
  DestinationPoint,
  DisasterSignal,
  ListMeta,
  LoginRequest,
  Meta,
  MockScenario,
  MonitorPoint,
  Point,
  RegisterRequest,
  Report,
  ReportCategory,
  ReportCreate,
  ReportStatus,
  RiskLevel,
  RouteTarget,
  SafeRouteResult,
  Status,
  Subscription,
  SubscriptionCreate,
  Token,
  User,
  Vote,
  Weather,
} from './types';
import { NetworkError, makeTransport, MockTransport, type Transport, type TransportRequest } from './transport';
import { bboxParam, distanceM } from '../domain/geo';
import { cellCenter, cellOf } from '../domain/grid';
import { PLACES, nearestDistrict, nearestStreet, type PlaceEntry } from './mock/gazetteer';

export const TIMEOUT_MS = 5000;
/** Both partner feeds and the Layanan Integrasi cap `limit` at 200; at most 5 pages (AGENTS.md §5). */
const PAGE = 200;
const MAX_PAGES = 5;

export type ApiErrorCode =
  | 'invalid_api_key'
  | 'invalid_token'
  | 'invalid_credentials'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'validation_error'
  | 'rate_limited'
  | 'upstream_unavailable'
  | 'network'
  | 'timeout'
  | 'contract';

const RECOVERABLE: ApiErrorCode[] = ['network', 'timeout', 'upstream_unavailable', 'rate_limited', 'contract'];
const RETRYABLE: ApiErrorCode[] = ['timeout', 'network', 'upstream_unavailable'];

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status = 0,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export interface Result<T, M extends Meta = Meta> {
  data: T;
  meta: M;
}

interface CacheEntry {
  at: number;
  value: Result<any, any>;
}

type Listener = (s: { online: boolean }) => void;

export interface Session {
  access_token: string;
  refresh_token?: string;
}

export interface ApiServiceOptions {
  timeoutMs?: number;
  /** Delay before the one retry; default 300 to 1000 ms (jitter). */
  retryDelayMs?: () => number;
  log?: (line: string) => void;
}

export class ApiServiceImpl {
  private cache = new Map<string, CacheEntry>();
  private session: Session | null = null;
  private refreshing: Promise<boolean> | null = null;
  private listeners = new Set<Listener>();
  private sessionListeners = new Set<(s: Session | null) => void>();
  private timeoutMs: number;
  private retryDelayMs: () => number;
  private logLine: (line: string) => void;
  online = true;

  constructor(
    private transport: Transport,
    opts: ApiServiceOptions = {},
  ) {
    this.timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
    this.retryDelayMs = opts.retryDelayMs ?? (() => 300 + Math.random() * 700);
    this.logLine = opts.log ?? ((l) => console.log(l));
  }

  /** Set or clear the user session (access + refresh token). */
  setSession(s: Session | null) {
    this.session = s;
  }

  /** Backwards-compatible: set only the access token. */
  setToken(t: string | null) {
    this.session = t ? { ...(this.session ?? {}), access_token: t } : null;
  }

  get token() {
    return this.session?.access_token ?? null;
  }

  get isMock() {
    return this.transport instanceof MockTransport;
  }

  /**
   * The Layanan Integrasi answers every data read only with a user JWT (or a server key, which
   * the app never has), so in HTTP mode the map needs a signed-in user. The in-app mock is open.
   */
  get readsNeedSignIn() {
    return !this.isMock;
  }

  onConnectivity(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Called when tokens change by themselves (refresh) or end (refresh refused). */
  onSession(fn: (s: Session | null) => void) {
    this.sessionListeners.add(fn);
    return () => this.sessionListeners.delete(fn);
  }

  private setOnline(v: boolean) {
    if (this.online === v) return;
    this.online = v;
    this.listeners.forEach((l) => l({ online: v }));
  }

  private log(req: TransportRequest, status: number | string, ms: number) {
    // One line per call: timestamp, service, path, status, ms (AGENTS.md §6 "bukti"). No query
    // string and no token in the line.
    this.logLine(`${new Date().toISOString()} ${this.transport.name} ${req.method} ${req.path} ${status} ${ms}ms`);
  }

  private async once(req: TransportRequest) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const t0 = Date.now();
    try {
      // Race the abort too, so a transport that ignores the signal still times out.
      const aborted = new Promise<never>((_, rej) => ctrl.signal.addEventListener('abort', () => rej(new NetworkError('aborted'))));
      const res = await Promise.race([this.transport.send({ ...req, signal: ctrl.signal }), aborted]);
      this.log(req, res.status, Date.now() - t0);
      return res;
    } catch (e) {
      const timedOut = ctrl.signal.aborted;
      this.log(req, timedOut ? 'timeout' : 'network', Date.now() - t0);
      throw timedOut ? new ApiError('timeout', 'Waktu habis') : e instanceof NetworkError ? new ApiError('network', 'Tidak ada koneksi') : e;
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendOnce(req: TransportRequest) {
    try {
      let res;
      try {
        res = await this.once(req);
        if (res.status >= 500) throw new ApiError('upstream_unavailable', 'Server bermasalah', res.status);
      } catch (e) {
        if (!(e instanceof ApiError) || !RETRYABLE.includes(e.code)) throw e;
        // One retry with jitter. Only for idempotent calls: a retried POST /reports could create a duplicate.
        const idempotent = req.method === 'GET' || req.path === '/routes/safe';
        if (!idempotent) throw e;
        await new Promise((r) => setTimeout(r, this.retryDelayMs()));
        res = await this.once(req);
      }
      this.setOnline(true);
      if (res.status >= 200 && res.status < 300) return res;
      const code = res.body?.error?.code as ApiErrorCode | undefined;
      const msg = typeof res.body?.error?.message === 'string' ? res.body.error.message.slice(0, 200) : `HTTP ${res.status}`;
      throw new ApiError(code ?? (res.status >= 500 ? 'upstream_unavailable' : 'validation_error'), msg, res.status, res.retryAfter);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'network') this.setOnline(false);
      throw e;
    }
  }

  /** Sends with the session token; on 401 swaps the refresh token once and tries again. */
  private async send(req: Omit<TransportRequest, 'token'>, auth: boolean) {
    const token = auth ? this.session?.access_token : undefined;
    try {
      return await this.sendOnce({ ...req, token });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401 || !token || !(await this.refresh(token))) throw e;
      return this.sendOnce({ ...req, token: this.session?.access_token });
    }
  }

  private refresh(usedToken: string): Promise<boolean> {
    // Another call already refreshed since this one started.
    if (this.session && this.session.access_token !== usedToken) return Promise.resolve(true);
    const rt = this.session?.refresh_token;
    if (!rt) return Promise.resolve(false);
    if (!this.refreshing) {
      this.refreshing = (async () => {
        try {
          const res = await this.sendOnce({ method: 'POST', path: '/auth/refresh', body: { refresh_token: rt } });
          const t = S.token(res.body?.data);
          this.session = { access_token: t.access_token, refresh_token: t.refresh_token ?? rt };
          this.sessionListeners.forEach((l) => l(this.session));
          return true;
        } catch (e) {
          if (e instanceof ApiError && (e.status === 401 || e.status === 422)) {
            this.session = null;
            this.sessionListeners.forEach((l) => l(null));
          }
          return false;
        } finally {
          this.refreshing = null;
        }
      })();
    }
    return this.refreshing;
  }

  /** GET with last-good cache; on failure returns cached data marked stale. */
  private async get<T, M extends Meta = Meta>(
    path: string,
    query: TransportRequest['query'],
    parse: (d: any) => T,
    opts: { auth?: boolean; meta?: (m: any) => M } = {},
  ): Promise<Result<T, M>> {
    const key = path + JSON.stringify(query ?? {});
    const parseMeta = (opts.meta ?? S.meta) as (m: any) => M;
    try {
      const res = await this.send({ method: 'GET', path, query }, opts.auth ?? true);
      let value: Result<T, M>;
      try {
        value = { data: parse(res.body?.data), meta: parseMeta(res.body?.meta) };
      } catch (e) {
        throw new ApiError('contract', String((e as Error).message));
      }
      this.cache.delete(key);
      this.cache.set(key, { at: Date.now(), value });
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value!);
      return value;
    } catch (e) {
      const hit = this.cache.get(key);
      if (hit && e instanceof ApiError && RECOVERABLE.includes(e.code)) return { data: hit.value.data, meta: { ...hit.value.meta, stale: true } };
      throw e;
    }
  }

  private async write<T>(method: 'POST' | 'DELETE', path: string, body: unknown, parse: (d: any) => T, auth = true): Promise<T> {
    const res = await this.send({ method, path, body }, auth);
    if (res.status === 204) return undefined as T;
    try {
      return parse(res.body?.data);
    } catch (e) {
      throw new ApiError('contract', String((e as Error).message));
    }
  }

  /** Pages a Layanan Integrasi list with limit=200 until meta.total (at most 5 pages). */
  private async list<T>(path: string, query: TransportRequest['query'], parse: (d: any) => T): Promise<Result<T[], ListMeta>> {
    const first = await this.get<T[], ListMeta>(path, { ...query, limit: PAGE, offset: 0 }, S.list(parse), { meta: S.listMeta });
    let items = first.data;
    let meta = first.meta;
    for (let page = 1; page < MAX_PAGES && items.length < meta.total; page++) {
      const next = await this.get<T[], ListMeta>(path, { ...query, limit: PAGE, offset: page * PAGE }, S.list(parse), { meta: S.listMeta });
      if (next.data.length === 0) break;
      items = items.concat(next.data);
      meta = { ...meta, stale: meta.stale || next.meta.stale };
    }
    return { data: items, meta };
  }

  // ---------------------------------------------------------------- KotaSiaga reads (pass-through, root openapi.yaml)
  status(p: Point, radius_m = 1000) {
    return this.get<Status>('/status', { lat: p.lat, lon: p.lon, radius_m }, S.status);
  }
  riskAt(p: Point) {
    return this.get<CellRisk>('/risk', { lat: p.lat, lon: p.lon }, S.cellRisk);
  }
  riskInBox(b: Bbox) {
    return this.get<CellRisk[]>('/risk', { bbox: bboxParam(b) }, S.list(S.cellRisk));
  }
  weather(p: Point) {
    return this.get<Weather>('/weather', { lat: p.lat, lon: p.lon }, S.weather);
  }
  disasters(b: Bbox) {
    return this.get<DisasterSignal[]>('/disasters', { bbox: bboxParam(b) }, S.list(S.disaster));
  }
  reports(q: { bbox?: Bbox; category?: ReportCategory; status?: ReportStatus; since?: string; limit?: number; offset?: number }) {
    return this.get<Report[]>(
      '/reports',
      { bbox: q.bbox ? bboxParam(q.bbox) : undefined, category: q.category, status: q.status, since: q.since, limit: q.limit ?? 200, offset: q.offset },
      S.list(S.report),
    );
  }
  changes(since: number, limit = 200) {
    return this.get<Change[]>('/changes', { since, limit }, S.list(S.change));
  }

  // ---------------------------------------------------------------- Layanan Integrasi combined endpoints
  /** GET /monitor-points: JelajahLokal destinations (TitikPantau) with KotaSiaga risk. */
  monitorPoints(q: { bbox?: Bbox; risk_level?: RiskLevel; category?: string } = {}) {
    return this.list<MonitorPoint>('/monitor-points', { bbox: q.bbox ? bboxParam(q.bbox) : undefined, risk_level: q.risk_level, category: q.category }, S.monitorPoint);
  }
  /** GET /destination-points: DonorKita donation events (TitikTujuan) with KotaSiaga risk. */
  destinationPoints(q: { bbox?: Bbox; risk_level?: RiskLevel } = {}) {
    return this.list<DestinationPoint>('/destination-points', { bbox: q.bbox ? bboxParam(q.bbox) : undefined, risk_level: q.risk_level }, S.destinationPoint);
  }
  /**
   * POST /routes/safe. A target with a partner id (`dnr_…` donation event or `tour_…`
   * destination) is sent as `destination_id`, so the Layanan Integrasi routes to its own copy of
   * the partner point; anything else is sent as coordinates.
   */
  safeRoute(origin: Point, target: RouteTarget, alternatives = 3) {
    const o = { lat: origin.lat, lon: origin.lon };
    const body = target.id && /^(dnr|tour)_/.test(target.id)
      ? { origin: o, destination_id: target.id, alternatives }
      : { origin: o, destination: { lat: target.lat, lon: target.lon }, alternatives };
    return this.write<SafeRouteResult>('POST', '/routes/safe', body, S.safeRoute);
  }

  // ---------------------------------------------------------------- user calls (JWT)
  createReport(body: ReportCreate) {
    return this.write<Report>('POST', '/reports', body, S.report);
  }
  vote(id: string, vote: Vote) {
    return this.write<Report>('POST', `/reports/${encodeURIComponent(id)}/votes`, { vote }, S.report);
  }
  subscriptions() {
    return this.get<Subscription[]>('/subscriptions', { limit: 200 }, S.list(S.subscription));
  }
  createSubscription(body: SubscriptionCreate) {
    return this.write<Subscription>('POST', '/subscriptions', body, S.subscription);
  }
  deleteSubscription(id: string) {
    return this.write<void>('DELETE', `/subscriptions/${encodeURIComponent(id)}`, undefined, () => undefined);
  }
  alerts() {
    return this.get<Alert[]>('/alerts', { limit: 100 }, S.list(S.alert));
  }

  // ---------------------------------------------------------------- accounts (public)
  async login(body: LoginRequest): Promise<Token> {
    const t = await this.write<Token>('POST', '/auth/login', body, S.token, false);
    this.session = { access_token: t.access_token, refresh_token: t.refresh_token };
    return t;
  }
  register(body: RegisterRequest) {
    return this.write<User>('POST', '/auth/register', body, S.user, false);
  }
  /** GET /auth/me (answer has no meta, so it skips the read cache). */
  async me(): Promise<User> {
    const res = await this.send({ method: 'GET', path: '/auth/me' }, true);
    try {
      return S.user(res.body?.data);
    } catch (e) {
      throw new ApiError('contract', String((e as Error).message));
    }
  }
  /** Revokes the refresh token (best effort) and forgets the session. */
  async logout() {
    const rt = this.session?.refresh_token;
    this.session = null;
    if (rt) await this.write('POST', '/auth/logout', { refresh_token: rt }, () => undefined, false).catch(() => undefined);
  }
  /** Not in any contract: Google id_token in, our JWT out. Only the in-app mock answers it. */
  authSso(id_token: string) {
    return this.write<Token>('POST', '/auth/sso', { id_token }, S.token, false);
  }

  // ---------------------------------------------------------------- mock only (demo controls, AGENTS.md §7)
  async mockScenario(name: MockScenario | 'offline', at?: Point, upstream?: 'tourism' | 'health' | 'kotasiaga') {
    if (!(this.transport instanceof MockTransport)) throw new ApiError('not_found', 'Hanya tersedia di mode MOCK');
    if (name === 'offline') {
      this.transport.offline = !this.transport.offline;
      return;
    }
    if (name === 'recover') this.transport.offline = false;
    // The real endpoint needs an admin X-API-Key; the in-app mock does not.
    await this.write('POST', '/_mock/scenario', { name, lat: at?.lat, lon: at?.lon, upstream }, (d) => d, false);
  }

  // ---------------------------------------------------------------- local, no HTTP (no contract endpoint)
  /** Street-level place search. No search endpoint exists; uses the local gazetteer. */
  searchPlaces(q: string, from: Point | null): (PlaceEntry & { distance_m: number | null })[] {
    const needle = q.trim().toLowerCase();
    return PLACES.filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.address.toLowerCase().includes(needle))
      .map((p) => ({ ...p, distance_m: from ? distanceM(from, p) : null }))
      .sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0));
  }
  /** Where a risk cell is: the Rust grid (domain/grid.ts), since CellRisk has no geometry. */
  cellCenter(cellId: string): Point | null {
    return cellCenter(cellId);
  }
  cellAt(p: Point): string {
    return cellOf(p)?.id ?? '';
  }
  /** Reverse geocoding: street and district names for a point. */
  describe(p: Point): { street: string | null; district: string } {
    return { street: nearestStreet(p), district: nearestDistrict(p) };
  }
}

export const ApiService = new ApiServiceImpl(makeTransport());
export type { PlaceEntry };
