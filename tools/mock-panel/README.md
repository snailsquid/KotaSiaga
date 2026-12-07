# KotaSiaga Controllable Demo Mock Panel

Off-STB static web UI for driving KotaSiaga `core-service` and `integration-service` during live demos.

- **Principle (`AGENTS.md` §7):** Mocks raw inputs only (weather, citizen reports, confirm/dispute votes, disaster signals, upstream faults). Verification, risk scoring, alerts, change feed, and safe routing all run the real code.
- **Security:** Admin keys are entered at runtime and stored only in `sessionStorage` (cleared when the browser tab closes). Never commit keys.
- **STB-safe:** Never deployed on the STB (`docker-compose.yml` stays strictly API-only).

## Option 1: Run locally with any static file server

```sh
python3 -m http.server 8000 --directory tools/mock-panel
```

Open `http://localhost:8000`. Configure `MOCK_PANEL_CORS_ORIGIN=http://localhost:8000` on `core-service` and `integration-service` (with `MOCK_MODE=true`).

## Option 2: Serve from `integration-service` (off-STB)

Set these environment variables on `integration-service`:

```sh
MOCK_MODE=true
MOCK_PANEL_ENABLED=true
MOCK_PANEL_CORS_ORIGIN=http://localhost:8090
```

Then open `http://localhost:8090/_demo/` (or `https://kotasiaga-int.arkk.dev/_demo/` when enabled on Coolify). For cross-origin calls to `core-service`, set `MOCK_PANEL_CORS_ORIGIN` on `core-service` to match the panel's origin (e.g. `https://kotasiaga-int.arkk.dev` or `http://localhost:8090`).
