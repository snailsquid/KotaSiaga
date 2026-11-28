/// <reference types="node" />
/**
 * @jest-environment node
 */

// Optional smoke test of HTTP mode against a running Layanan Integrasi, with the app's real
// ApiService + HttpTransport. Skipped unless KS_SMOKE_URL is set, e.g.
//   KS_SMOKE_URL=http://localhost:8090/api KS_SMOKE_EMAIL=... KS_SMOKE_PASSWORD=... npx jest http.smoke
// Uses test accounts only (AGENTS.md rule 8). Registers the account first if it does not exist.

import { ApiError, ApiServiceImpl } from '../ApiService';
import { HttpTransport, type FetchLike } from '../transport';
import * as http from 'node:http';
import * as https from 'node:https';

// The Expo jest preset replaces global fetch with a stub, so this test brings a tiny Node one.
const nodeFetch: FetchLike = (url, init) =>
  new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.request(url, { method: init.method, headers: init.headers, signal: init.signal }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, text: async () => body, headers: { get: (n) => (res.headers[n.toLowerCase()] as string | undefined) ?? null } });
      });
    });
    req.on('error', reject);
    if (init.body) req.write(init.body);
    req.end();
  });

const url = process.env.KS_SMOKE_URL;
const email = process.env.KS_SMOKE_EMAIL ?? 'mobile.smoke@example.com';
const password = process.env.KS_SMOKE_PASSWORD ?? '';
const run = url && password ? describe : describe.skip;

run('HTTP mode against a live Layanan Integrasi', () => {
  const lines: string[] = [];
  const api = new ApiServiceImpl(new HttpTransport(url ?? '', nodeFetch), { log: (l) => lines.push(l) });
  const ME = { lat: -6.893, lon: 107.604 };
  jest.setTimeout(60000);

  afterAll(() => {
    // The call log is the "bukti" (AGENTS.md §6).
    process.stdout.write(lines.join('\n') + '\n');
  });

  it('refuses reads without a user JWT', async () => {
    await expect(api.monitorPoints()).rejects.toMatchObject({ status: 401 });
  });

  it('signs in (registering the test account if needed)', async () => {
    try {
      await api.login({ email, password });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'invalid_credentials') throw e;
      await api.register({ email, password, display_name: 'Uji Mobile' });
      await api.login({ email, password });
    }
    expect(api.token).toBeTruthy();
    expect((await api.me()).email).toBe(email);
  });

  it('reads JelajahLokal monitor points and DonorKita destination points', async () => {
    const m = await api.monitorPoints();
    const d = await api.destinationPoints();
    process.stdout.write(`monitor-points: ${m.data.length} (source=${m.meta.source} stale=${m.meta.stale}) first=${JSON.stringify(m.data[0])}\n`);
    process.stdout.write(`destination-points: ${d.data.length} (source=${d.meta.source} stale=${d.meta.stale}) first=${JSON.stringify(d.data[0])}\n`);
    expect(m.data.length).toBeGreaterThan(0);
    expect(d.data.length).toBeGreaterThan(0);
  });

  it('routes to a donation event by destination_id', async () => {
    const d = await api.destinationPoints();
    const target = d.data.find((p) => p.lat > -6.98 && p.lat < -6.84) ?? d.data[0];
    const r = await api.safeRoute(ME, { id: target.id, lat: target.lat, lon: target.lon });
    process.stdout.write(`routes/safe -> ${target.id}: ${r.routes.length} routes, recommended=${r.recommended_id}, destination=${r.destination?.id}\n`);
    expect(r.destination?.id).toBe(target.id);
  });

  it('reads KotaSiaga pass-through: status, risk box, changes', async () => {
    const st = await api.status(ME);
    const risk = await api.riskInBox({ minLon: 107.54, minLat: -6.98, maxLon: 107.72, maxLat: -6.84 });
    const ch = await api.changes(0, 5);
    process.stdout.write(`status: ${st.data.risk_level} ${st.data.cell_id} (source=${st.meta.source}); risk cells: ${risk.data.length}; changes seq=${ch.meta.seq}\n`);
    expect(risk.data.length).toBeGreaterThan(0);
  });
});
