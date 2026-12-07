# KotaSiaga mobile (Expo)

The citizen app: one Google-Maps-style map screen with a search bar, filter chips, map buttons,
an extended "Lapor" button and one bottom sheet whose content changes. Built from
[docs/mobile-ui-spec.md](../docs/mobile-ui-spec.md) (§0, §12, §12b, §13, §14 are final) and the
prototype in [docs/design/prototype.dc.html](../docs/design/prototype.dc.html). Rules:
[AGENTS.md](../AGENTS.md).

Every request goes through one `ApiService` with one of two backends:

| Mode | `EXPO_PUBLIC_API_MODE` | Backend | Used by |
|---|---|---|---|
| **HTTP** | `http` | The off-STB **Layanan Integrasi** (`services/integration-service`, contract [`services/integration-service/openapi.yaml`](../services/integration-service/openapi.yaml)) at `EXPO_PUBLIC_API_BASE_URL`, default `https://kotasiaga-int.arkk.dev/api` | The APK (`eas.json` preview and production profiles) |
| **MOCK** | `mock` (default) | In-app mock that answers in the same contract | `npx expo start`, demos without network |

In HTTP mode the app needs one base URL and one user JWT. The Layanan Integrasi joins three APIs:
KotaSiaga (risk, weather, reports, safe routes, accounts; passed through to the STB at
`https://2bintang1hati.stei.site/api`), **JelajahLokal** destinations as `GET /monitor-points`
(TitikPantau) and **DonorKita** donation events as `GET /destination-points` (TitikTujuan).
**No `X-API-Key` is in the app or the APK**: app users send their own JWT from `/auth/login`.

## Run

```sh
cd mobile
npm install
cp .env.example .env      # optional; defaults work. Never commit .env
npx expo start            # MOCK mode. Press a (Android) or i (iOS), or scan with Expo Go
```

HTTP mode from a dev machine:

```sh
EXPO_PUBLIC_API_MODE=http npx expo start                                   # https://kotasiaga-int.arkk.dev/api
EXPO_PUBLIC_API_MODE=http EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8090/api npx expo start   # local service, Android emulator
```

Release builds accept `https://` only (`src/config.ts` `checkBaseUrl`); a plain `http://` base
URL in a release build blocks every call instead of sending it in the clear. Dev builds may use
`http://` for a local Layanan Integrasi.

## Test account and demo flow

| Mode | Account |
|---|---|
| MOCK | `warga.uji@example.com` (prefilled in the sign-in sheet) with any password, or "Daftar" to make another. "Masuk dengan Google (demo)" signs in the same way |
| HTTP | Register in the app ("Belum punya akun? Daftar"; email, password min 8 characters, name) or use the KotaSiaga test account from the team's `.env` (`TEST_ACCOUNT_EMAIL`, never committed). Test data only |

Demo (about 3 minutes, works in both modes):

1. Open the app. In HTTP mode the home sheet asks to sign in first ("Masuk untuk melihat risiko…"),
   because the Layanan Integrasi answers reads only for a signed-in user. Sign in.
2. The map loads risk zones, citizen reports and disaster signals. The status strip shows
   "Diperbarui HH:MM:SS" and a **MOCK** chip when `meta.source` is `mock`.
3. Layers button → turn on **Destinasi wisata (JelajahLokal)** and **Kegiatan donor darah
   (DonorKita)**. Points in Waspada/Bahaya cells get an orange/red ring.
4. Tap a donation point: risk badge for its cell, day and hours (WIB), "12 dari 40 slot
   tersisa", blood types needed, organizer. Free slots change while you watch (polling).
5. "Rute": the app calls `POST /routes/safe` with `destination_id: "dnr_…"`, and the Layanan
   Integrasi routes to its own copy of the DonorKita event. The recommended route avoids risk.
6. Search "Gedung Sate" or "donor": results include JelajahLokal and DonorKita points.
7. MOCK only, menu ≡ → "Mode demo": rain storm, verified flood, road closure, disaster signal,
   upstream down, **JelajahLokal mati / DonorKita mati** (that layer shows its last copy as
   stale), offline, recover, reset. In HTTP mode the same is done on the server with the
   Layanan Integrasi's `POST /_mock/scenario` (admin key, see the root README).

Partner down with no copy at all: the layer row reads "· Data belum tersedia" and is disabled;
risk missing reads "Data risiko belum tersedia". Nothing crashes.

## Checks

```sh
npm run typecheck        # tsc --noEmit
npm test                 # Jest (jest-expo preset)
npm run check            # both, as CI runs them
npx expo export --platform android   # the release JS bundle builds
```

Jest suites (`src/**/__tests__`):

| Suite | Covers |
|---|---|
| `api/ApiService.test.ts` | 5 s timeout (fake timers), one retry on timeout / network / 5xx, no retry on 4xx, no retry on `POST /reports`, last good answer served with `meta.stale: true`, offline signal, partner down with and without a copy, `limit=200` paging to `meta.total` (max 5 pages), `destination_id` for `dnr_`/`tour_` targets, login, refresh on 401, refused refresh ends the session, call log has no query or token |
| `api/sanitize.test.ts` | `MonitorPoint`, `DestinationPoint`, `SafeRouteResult` (with `destination`), meta, token: unknown fields dropped, control / zero-width / bidi characters stripped, bad items dropped from lists, slot and blood type checks |
| `api/mockBackend.test.ts` | The in-app mock speaks the Layanan Integrasi contract: points, `destination_id` routing, partner down / recover, register / login / logout, `meta.seq` advances |
| `domain/grid.test.ts` | The app's cell grid equals the Rust one (cell ids read from a local core-service) |
| `auth/validation.test.ts` | Sign-in and register form rules (openapi `RegisterRequest`), error messages |
| `api/http.smoke.test.ts` | Skipped by default (CI does not run it). Real `HttpTransport` against a running Layanan Integrasi, for example `KS_SMOKE_URL=https://kotasiaga-int.arkk.dev/api KS_SMOKE_EMAIL=<test account> KS_SMOKE_PASSWORD=<its password> npx jest http.smoke`. It registers the account if it does not exist and prints the call log |

CI: the `mobile` job in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (Gitea Actions on
volta) runs `npm ci`, `npm run typecheck` and `npm test -- --ci`.

## Build the APK (PWAM deliverable 6)

`eas.json` has two APK profiles, both HTTP mode against `https://kotasiaga-int.arkk.dev/api`:
`preview` and `production` (`android.buildType: apk`, internal distribution). App id:
`id.kotasiaga.mobile` (`app.json`).

The map is **Leaflet in `react-native-webview`** with OpenStreetMap data (CARTO Voyager raster
tiles, falling back to `tile.openstreetmap.org`; attribution "© OpenStreetMap contributors © CARTO").
**No Google Maps API key is needed.** Leaflet JS/CSS is inlined from the `leaflet` npm package into
`src/map/leafletAsset.ts` (`npm run gen:leaflet`), so the map never depends on a JS CDN. All map
code lives in `src/map/`: `KsMap.tsx` builds a plain-data scene, `bridge.ts` holds the message
protocol and zoom/delta conversion, `mapHtml.ts` is the page running inside the WebView.

To go back to Google Maps later: `npx expo install react-native-maps`, restore `src/map/KsMap.tsx`
and `src/map/PinView.tsx` from git history before the Leaflet commit, re-add the `react-native-maps`
config plugin with `GOOGLE_MAPS_ANDROID_API_KEY` (an `app.config.js` reading it from env), and set
that key with `eas env:create`. Screens only use `<KsMap sheetHalfPx />`, `s.mapApi.current` and
`DISASTER_LABEL`, so nothing outside `src/map/` changes.

One-time setup (needs an Expo account):

```sh
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init                       # links the project, writes extra.eas.projectId
```

Build:

```sh
npx eas-cli@latest build -p android --profile preview      # APK download link at the end
```

Local build without EAS (needs Android SDK + JDK 17): `npx expo prebuild -p android` then
`cd android && ./gradlew assembleRelease` with the same env as the profile
(`EXPO_PUBLIC_API_MODE=http`).

## Stack

Expo SDK 58, React Native Paper (Material Design 3, scheme from seed `#0061A4`; risk colors are
the only MD3 custom colors), MaterialCommunityIcons via `@expo/vector-icons`, Leaflet + react-native-webview (OSM tiles),
@gorhom/bottom-sheet (+ reanimated, gesture-handler, worklets), expo-auth-session,
expo-web-browser, expo-secure-store, expo-location. Tests: Jest + jest-expo.

## Layout

| Path | What |
|---|---|
| `src/api/ApiService.ts` | The only HTTP entry. 5 s timeout, one retry with jitter on idempotent calls, last good response per endpoint served with `meta.stale: true` on failure, refresh token on 401, one log line per call (time, service, method, path, status, ms) |
| `src/api/sanitize.ts` | Validates responses against the contracts, drops unknown fields, cleans partner text |
| `src/api/transport.ts` | `HttpTransport` (fetch), `MockTransport` (in-app mock), `BlockedTransport` (http:// in a release build) |
| `src/api/mock/MockBackend.ts` | Mock of the core service and the Layanan Integrasi: randomizes inputs (weather, reports, votes, disaster signals, faults) and runs real verification, risk and routing rules. Logs its seed at start |
| `src/api/mock/partners.ts` | JelajahLokal / DonorKita mock data, same places as `services/partner-contracts` |
| `src/api/mock/gazetteer.ts` | Local street and place names for Bandung (no search or geocoding endpoint exists) |
| `src/domain/grid.ts` | Copy of the Rust 500 m grid (`c_<row>_<col>`) |
| `src/domain/partners.ts` | Tourism category and blood type labels, event hours in WIB, slots |
| `src/auth/` | Sign-in (email + password; Google in mock mode), form validation |
| `src/state/` | Sheet history (last 5), filters, layers, partner points, gated actions that continue after sign-in, live polling |
| `src/map/` | Map: soft risk zones + colored road stretches (Waspada/Bahaya only), neutral pins, clusters, partner points, routes |
| `src/sheets/` | Every sheet content from spec §3.2 |
| `src/components/` | Search bar, filter chips + status strip, map FABs + layers card, drawer |

## Grid

`CellRisk` has only an opaque-looking `cell_id`, so the app draws a cell from the same math as
the Rust core (`services/core-service/src/risk/grid.rs`, `rules.rs`): 500 m cells from the
south-west corner of Bandung Raya (-7.10, 107.45), 111 320 m per degree of latitude, longitude
scaled at -6.9°, 78 × 78 cells. Checked against a local core-service: `(-6.89, 107.61)` →
`c_46_35`, `(-6.9097, 107.6175)` → `c_42_37`, `(-6.8935, 107.599)` → `c_45_32` (also in
`grid.test.ts`), and the live STB answered `c_46_34` for `(-6.893, 107.604)` as the app computes.
If `rules.rs` changes, change `grid.ts` too.

## Live updates (AGENTS.md §7 mobile)

- Polls `GET /changes?since=<seq>` every 5 s (`EXPO_PUBLIC_POLL_SECONDS`, 5 to 10) while the app is
  in the foreground and stops in the background (`AppState`; the app has one screen, so leaving the
  screen means backgrounding). On `meta.reset` it refetches everything. Partner points reload every
  6th poll and on every `risk.changed`.
- The `/changes` cursor follows only KotaSiaga's `meta.seq`; the Layanan Integrasi lists have their
  own `seq` and never move it.
- Status strip: "Diperbarui HH:MM:SS", a **MOCK** chip when `meta.source === "mock"`, the stale line
  "Sebagian data mungkin tidak terbaru" when `meta.stale`, and the offline line (offline wins).
- Updates never move the camera or close the open sheet.

## What is stubbed

| Item | State |
|---|---|
| Google sign-in | Mock mode only (no backend has `POST /auth/sso`). HTTP mode uses email + password |
| Photo ("Tambah foto") | Shows "Kirim foto belum tersedia di versi ini". No upload endpoint, no camera dependency |
| Severity after sending | Selectable on the "terkirim" sheet but not sent (no update endpoint) |
| Street search, reverse geocoding | Local gazetteer through `ApiService` (tourism and donation points are real) |
| Push notifications | Not implemented (in-app alerts list only) |
| Follow mode with map rotation (◎ twice) | Recenters only; no heading rotation |
| Remembered layers, recent searches, map position, first-launch flag | In memory only (no storage dependency approved). The session (tokens) is kept in SecureStore in HTTP mode |

## Contract gaps

Found while building. None of these were changed in any `openapi.yaml`; each needs a human
decision and, if it touches a contract, the change protocol in AGENTS.md §10.

1. **Reads need an account.** The Layanan Integrasi accepts a user JWT or a server `X-API-Key`
   on every read, so the HTTP app cannot show the map before sign-in (spec §8 wanted browsing
   without an account). Option: public, rate-limited reads for `/status`, `/risk`, `/reports`,
   `/disasters`, `/changes`, `/monitor-points`, `/destination-points` (additive).
2. **Partner point risk needs `KOTASIAGA_API_KEY`** on the Layanan Integrasi. Without it the
   points come back with `risk_level: null` and `meta.stale: true` (seen on a local run without
   the key); the app then shows "Data risiko belum tersedia" for the point. The deployed service
   has it (risk filled in on 2026-11-29).
3. **Base URL.** The app uses `https://kotasiaga-int.arkk.dev/api`, which is live, but AGENTS.md
   §1 and the integration `openapi.yaml` `servers` still name `kotasiaga.arkk.dev`, which
   serves the core stack. One of them must be updated.
4. **Risk cells have no geometry.** Solved by mirroring the Rust grid (above); an additive
   `lat`/`lon` on `CellRisk` would remove the copy.
5. **`POST /auth/sso`** (Google `id_token` → our JWT) exists in no contract (decided 2026-11-22).
6. **Reports lack display fields**: no street/place name, no reporter level ("Warga · Pelapor
   Aktif", spec §12.8), no "is mine" and no "my vote". The app derives place names from a local
   gazetteer and keeps own reports and votes in memory for the session.
7. **"Dipastikan n dari 3 warga"** shows `confirm_count` against 3, but verification is by weight
   (sum of reputations 0.2 to 1.0 ≥ 3.0). The count and the real threshold can disagree.
8. **500 m confirm rule** is checked only on the phone. The vote body has no location.
9. **Alerts carry only risk changes.** Spec §12.10 also wants "Laporanmu sudah dipastikan",
   "Bantu pastikan" requests, read/unread state and a weekly summary.
10. **No street search / geocoding endpoint.** Places other than partner points are local.
11. **No photo upload** and **no report update** (severity, description after sending).
12. **Road stretches** need road geometry. The app clips a small local street list to the risk zones.
13. **Disaster "Rute menghindari area ini"** (spec §7.4) has no destination; it opens search.
14. Prototype vs spec: when a filter is on, the prototype replaces the status strip with
    "Menampilkan N dari M"; the app does that but keeps the stale/offline line visible.
