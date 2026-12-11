# KotaSiaga Controllable Demo Mock Panel

Off-STB React + TypeScript + Tailwind CSS + shadcn/ui ops console for driving KotaSiaga `core-service` and `integration-service` during live demos, with a live incoming/outgoing traffic inspector and interactive topology status graph.

- **Principle (`AGENTS.md` §7):** Mocks raw inputs only (weather, citizen reports, confirm/dispute votes, disaster signals, upstream faults). Verification, risk scoring, alerts, change feed, and safe routing all run the real code.
- **Security:** Admin keys are entered at runtime and stored only in `sessionStorage` (cleared when the browser tab closes). Query strings, `Authorization`, and `X-API-Key` headers are stripped on the backend before entering the `/_mock/requests` ring buffer. Never commit keys.
- **STB-safe:** Never deployed on the STB (`docker-compose.yml` stays strictly API-only). Embedded only in off-STB `integration-service` (`/_demo/`).

## Development

```sh
cd tools/mock-panel
npm install
npm run dev
```

Vite starts a local dev server (default `http://localhost:5173`). Configure `MOCK_PANEL_CORS_ORIGIN=http://localhost:5173` on `core-service` and `integration-service` (with `MOCK_MODE=true`).

## Typecheck & Build (Embedded Assets)

`integration-service` embeds the compiled single-entry bundle from `tools/mock-panel/dist/{index.html,app.js,styles.css}` using `include_str!`. Commit updated `dist/` artifacts whenever you change the panel so `cargo test` builds without requiring Node first.

```sh
cd tools/mock-panel
npm run typecheck
npm run build
```

## Serve from `integration-service` (off-STB)

Set these environment variables on `integration-service`:

```sh
MOCK_MODE=true
MOCK_PANEL_ENABLED=true
MOCK_PANEL_CORS_ORIGIN=http://localhost:8090
```

Then open `http://localhost:8090/_demo/` (or `https://kotasiaga-int.arkk.dev/_demo/` when enabled on Coolify). For cross-origin calls to `core-service`, set `MOCK_PANEL_CORS_ORIGIN` on `core-service` to match the panel's origin (e.g. `https://kotasiaga-int.arkk.dev` or `http://localhost:8090`).
