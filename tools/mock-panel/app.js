(() => {
  "use strict";

  const PRESET_URLS = {
    local: {
      core: "http://localhost:8080/api",
      integration: "http://localhost:8090/api",
    },
    live: {
      core: "https://2bintang1hati.stei.site/api",
      integration: "https://kotasiaga-int.arkk.dev/api",
    },
  };

  const BANDUNG_POINTS = [
    { name: "Gedung Sate", lat: -6.9025, lon: 107.6188 },
    { name: "Jl. Pasteur", lat: -6.8942, lon: 107.5880 },
    { name: "Alun-Alun / Jl. Braga", lat: -6.9175, lon: 107.6191 },
    { name: "ITB Ganesha", lat: -6.8915, lon: 107.6107 },
    { name: "Dago (Ir. H. Juanda)", lat: -6.8850, lon: 107.6135 },
    { name: "Cihampelas", lat: -6.8935, lon: 107.6050 },
  ];

  const STORE_KEYS = {
    coreUrl: "ks_mock_core_url",
    coreKey: "ks_mock_core_key",
    intUrl: "ks_mock_int_url",
    intKey: "ks_mock_int_key",
  };

  const $ = (id) => document.getElementById(id);

  let pollTimer = null;
  let pollInFlight = false;
  let pollGeneration = 0;
  let coreState = null;
  let intState = null;
  let lastSyncedRain = null;
  let lastSyncedTempOffset = null;

  function loadSession() {
    const sameOriginInt =
      window.location.protocol.startsWith("http") &&
      (window.location.pathname.startsWith("/_demo") ||
        window.location.pathname.startsWith("/mock-panel"))
        ? `${window.location.origin}/api`
        : PRESET_URLS.local.integration;

    $("core-url").value = sessionStorage.getItem(STORE_KEYS.coreUrl) || PRESET_URLS.local.core;
    $("core-key").value = sessionStorage.getItem(STORE_KEYS.coreKey) || "";
    $("int-url").value = sessionStorage.getItem(STORE_KEYS.intUrl) || sameOriginInt;
    $("int-key").value = sessionStorage.getItem(STORE_KEYS.intKey) || "";
  }

  function saveSession() {
    sessionStorage.setItem(STORE_KEYS.coreUrl, $("core-url").value.trim().replace(/\/+$/, ""));
    sessionStorage.setItem(STORE_KEYS.coreKey, $("core-key").value.trim());
    sessionStorage.setItem(STORE_KEYS.intUrl, $("int-url").value.trim().replace(/\/+$/, ""));
    sessionStorage.setItem(STORE_KEYS.intKey, $("int-key").value.trim());
  }

  function log(level, msg) {
    const li = document.createElement("li");
    li.className = `log-${level}`;
    const ts = new Date().toLocaleTimeString("en-GB", { hour12: false });
    li.textContent = `[${ts}] ${msg}`;
    const list = $("action-log");
    list.prepend(li);
    while (list.children.length > 80) {
      list.removeChild(list.lastChild);
    }
  }

  async function apiCall(target, method, path, body) {
    saveSession();
    const base = target === "core" ? $("core-url").value.trim().replace(/\/+$/, "") : $("int-url").value.trim().replace(/\/+$/, "");
    const key = target === "core" ? $("core-key").value.trim() : $("int-key").value.trim();
    if (!base) {
      throw new Error(`${target} base URL is empty`);
    }
    if (!key) {
      throw new Error(`${target} admin key is empty`);
    }
    if (method !== "GET") {
      pollGeneration += 1;
    }
    const headers = { "X-API-Key": key };
    const opts = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(`${base}${path}`, opts);
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg = json?.error?.message || `HTTP ${res.status}`;
      log("err", `${target.toUpperCase()} ${method} ${path} -> ${res.status}: ${errMsg}`);
      throw new Error(errMsg);
    }
    if (method !== "GET") {
      pollGeneration += 1;
      log("ok", `${target.toUpperCase()} ${method} ${path} -> ${res.status}`);
    }
    return json;
  }

  function populatePresets(selectId, latId, lonId, defaultIdx) {
    const sel = $(selectId);
    sel.innerHTML = "";
    BANDUNG_POINTS.forEach((p, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = `${p.name} (${p.lat}, ${p.lon})`;
      if (idx === defaultIdx) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", () => {
      const p = BANDUNG_POINTS[Number(sel.value)];
      if (p) {
        $(latId).value = String(p.lat);
        $(lonId).value = String(p.lon);
      }
    });
  }

  function renderCoreState(resp) {
    const d = resp?.data;
    const m = resp?.meta;
    if (!d) return;
    coreState = resp;

    const badge = $("sim-mode-badge");
    badge.textContent = d.paused ? "PAUSED" : "AUTO";
    badge.className = `badge ${d.paused ? "badge-warn" : "badge-ok"}`;

    $("sim-tick-badge").textContent = `tick: ${d.tick_count ?? d.tick ?? 0}`;
    $("sim-seq-badge").textContent = `seq: ${m?.seq ?? "—"}`;

    $("btn-pause-resume").textContent = d.paused ? "Resume Auto" : "Pause";
    $("toggle-auto-faults").checked = Boolean(d.auto_faults);
    $("toggle-auto-rain").checked = Boolean(d.auto_rain);

    if (d.weather && typeof d.weather.rain_mm_h === "number") {
      if (d.weather.rain_mm_h !== lastSyncedRain && document.activeElement !== $("weather-rain")) {
        $("weather-rain").value = String(d.weather.rain_mm_h);
        $("weather-rain-val").textContent = d.weather.rain_mm_h.toFixed(1);
        lastSyncedRain = d.weather.rain_mm_h;
      }
    }
    if (d.weather && typeof d.weather.temperature_offset_c === "number") {
      if (
        d.weather.temperature_offset_c !== lastSyncedTempOffset &&
        document.activeElement !== $("weather-temp-offset")
      ) {
        $("weather-temp-offset").value = String(d.weather.temperature_offset_c);
        lastSyncedTempOffset = d.weather.temperature_offset_c;
      }
    }

    renderInjectedReports(d.recent_injected_reports || []);
    renderActiveDisasters(d.active_disaster_signals || []);
    renderSummary();
  }

  function renderIntState(resp) {
    intState = resp;
    const partners = resp?.data?.partners || {};
    for (const name of ["tourism", "health", "kotasiaga"]) {
      const el = $(`p-state-${name}`);
      const p = partners[name];
      if (!p) {
        el.textContent = "—";
        el.className = "badge badge-muted";
        continue;
      }
      if (p.down) {
        el.textContent = "DOWN";
        el.className = "badge badge-danger";
      } else if (p.status_code) {
        el.textContent = `HTTP ${p.status_code}`;
        el.className = "badge badge-danger";
      } else if (p.stale) {
        el.textContent = "STALE";
        el.className = "badge badge-warn";
      } else {
        el.textContent = p.latency_ms > 0 ? `UP (${p.latency_ms}ms)` : "UP";
        el.className = "badge badge-ok";
      }
    }
    renderSummary();
  }

  function renderInjectedReports(reports) {
    const box = $("injected-reports-list");
    if (!reports.length) {
      box.innerHTML = `<p class="muted">No injected reports yet.</p>`;
      return;
    }
    box.innerHTML = "";
    for (const r of reports) {
      const row = document.createElement("div");
      row.className = "item-row";
      const statusClass =
        r.status === "verified"
          ? "badge-ok"
          : r.status === "expired"
          ? "badge-muted"
          : "badge-warn";
      const disabled = r.status !== "waiting" ? "disabled" : "";
      row.innerHTML = `
        <div class="item-meta">
          <div><strong>${escapeHtml(r.id)}</strong> · ${escapeHtml(r.category)} (sev ${r.severity}) <span class="badge ${statusClass}">${escapeHtml(r.status)}</span></div>
          <div class="muted">confirm: ${r.confirm_count} · dispute: ${r.dispute_count} · (${r.lat.toFixed(4)}, ${r.lon.toFixed(4)})</div>
        </div>
        <div class="btn-group">
          <button type="button" class="btn btn-sm" data-vote-id="${escapeHtml(r.id)}" data-vote="confirm" data-count="1" ${disabled}>+1 Confirm</button>
          <button type="button" class="btn btn-sm btn-primary" data-vote-id="${escapeHtml(r.id)}" data-vote="confirm" data-count="20" ${disabled}>Verify</button>
          <button type="button" class="btn btn-sm btn-danger" data-vote-id="${escapeHtml(r.id)}" data-vote="dispute" data-count="1" ${disabled}>+1 Dispute</button>
        </div>
      `;
      box.appendChild(row);
    }
  }

  function renderActiveDisasters(signals) {
    const box = $("active-disasters-list");
    if (!signals.length) {
      box.innerHTML = `<p class="muted">No active disaster signals.</p>`;
      return;
    }
    box.innerHTML = "";
    for (const d of signals) {
      const row = document.createElement("div");
      row.className = "item-row";
      row.innerHTML = `
        <div class="item-meta">
          <div><strong>${escapeHtml(d.id)}</strong> · ${escapeHtml(d.type)}</div>
          <div class="muted">(${d.lat.toFixed(4)}, ${d.lon.toFixed(4)})</div>
        </div>
        <button type="button" class="btn btn-sm btn-danger" data-clear-disaster="${escapeHtml(d.id)}">Clear</button>
      `;
      box.appendChild(row);
    }
  }

  function renderSummary() {
    const box = $("state-summary");
    const items = [];
    if (coreState?.data) {
      const c = coreState.data;
      const w = c.weather || {};
      const stormText = w.storm
        ? `${w.storm.peak_mm_h} mm/h @ (${w.storm.lat.toFixed(3)}, ${w.storm.lon.toFixed(3)})`
        : "none";
      items.push(
        ["Core Mode", c.paused ? "PAUSED" : `AUTO (${c.tick_interval_ms}ms)`],
        ["Weather Rain", `${w.rain_mm_h ?? 0} mm/h (offset ${w.temperature_offset_c ?? 0}°C)`],
        ["Active Storm", stormText],
        ["Live Reports / Disasters", `${c.live_reports} reports / ${c.active_disasters} disasters`],
        ["Core Upstreams Down", (c.upstreams_down || []).join(", ") || "none"],
        ["Active Scenario", c.active_scenario || "none"]
      );
    }
    if (intState?.data) {
      const i = intState.data;
      items.push(
        ["Integration Upstreams Down", (i.upstreams_down || []).join(", ") || "none"],
        ["Integration Auto Faults", typeof i.auto_faults === "boolean" ? (i.auto_faults ? "ON" : "OFF") : "—"],
        ["Integration Seq", String(intState.meta?.seq ?? "—")]
      );
    }
    if (!items.length) {
      box.innerHTML = `<p class="muted">Connect to Core and/or Integration to inspect live state.</p>`;
      return;
    }
    box.innerHTML = items
      .map(
        ([k, v]) =>
          `<div class="kv"><div class="k">${escapeHtml(k)}</div><div class="v">${escapeHtml(v)}</div></div>`
      )
      .join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  async function pollOnce() {
    if (pollInFlight) return;
    pollInFlight = true;
    const gen = ++pollGeneration;
    let anyOk = false;
    const hasCore = Boolean($("core-url").value.trim() && $("core-key").value.trim());
    const hasInt = Boolean($("int-url").value.trim() && $("int-key").value.trim());

    try {
      const tasks = [];
      if (hasCore) {
        tasks.push(
          apiCall("core", "GET", "/_mock/state")
            .then((res) => {
              if (gen !== pollGeneration) return;
              if (!coreState?.meta || (res?.meta?.seq ?? 0) >= (coreState.meta.seq ?? 0)) {
                renderCoreState(res);
              }
              anyOk = true;
            })
            .catch(() => {})
        );
      }
      if (hasInt) {
        tasks.push(
          apiCall("integration", "GET", "/_mock/state")
            .then((res) => {
              if (gen !== pollGeneration) return;
              if (!intState?.meta || (res?.meta?.seq ?? 0) >= (intState.meta.seq ?? 0)) {
                renderIntState(res);
              }
              anyOk = true;
            })
            .catch(() => {})
        );
      }
      await Promise.all(tasks);
      if (gen === pollGeneration) {
        $("conn-dot").className = `dot ${anyOk ? "ok" : "err"}`;
        if (anyOk) {
          $("last-poll").textContent = `Updated ${new Date().toLocaleTimeString("en-GB", { hour12: false })}`;
        }
      }
    } finally {
      pollInFlight = false;
    }
  }

  function startPolling() {
    stopPolling();
    pollOnce();
    pollTimer = setInterval(pollOnce, 2000);
    $("btn-connect").disabled = true;
    $("btn-disconnect").disabled = false;
    log("info", "Connected — polling every 2s");
  }

  function stopPolling() {
    pollGeneration += 1;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    $("btn-connect").disabled = false;
    $("btn-disconnect").disabled = true;
  }

  async function runBeat(beat) {
    try {
      if (beat === "0" || beat === "5") {
        await apiCall("core", "POST", "/_mock/scenario", { name: "reset" });
        const st = await apiCall("core", "POST", "/_mock/control", {
          paused: true,
          auto_faults: false,
          auto_rain: false,
        });
        renderCoreState(st);
        if ($("int-key").value.trim()) {
          const ist = await apiCall("integration", "POST", "/_mock/inputs/partner", {
            partner: "all",
            down: false,
            latency_ms: 0,
            status_code: null,
            auto_faults: false,
          });
          renderIntState(ist);
        }
        log("ok", `Beat ${beat}: Calm baseline ready (paused, partners recovered)`);
      } else if (beat === "1") {
        const st = await apiCall("core", "POST", "/_mock/inputs/weather", {
          rain_mm_h: 50,
          storm: { lat: -6.9025, lon: 107.6188, radius_m: 2500, peak_mm_h: 45, duration_s: 300 },
        });
        renderCoreState(st);
        log("ok", "Beat 1: Heavy rain (50 mm/h) + storm at Gedung Sate");
      } else if (beat === "2") {
        const res = await apiCall("core", "POST", "/_mock/inputs/report", {
          category: "flood",
          lat: -6.8942,
          lon: 107.5880,
          severity: 3,
          description: "Genangan 35 cm di Jl. Pasteur (demo)",
        });
        renderCoreState({ data: res.data.state, meta: res.meta });
        log("ok", `Beat 2: Injected waiting report ${res.data.report_id} — use Confirm buttons to verify`);
      } else if (beat === "3") {
        const res = await apiCall("core", "POST", "/_mock/inputs/disaster", {
          action: "inject",
          kind: "road_closure",
          lat: -6.9175,
          lon: 107.6191,
        });
        renderCoreState({ data: res.data.state, meta: res.meta });
        const dis = await apiCall("core", "POST", "/_mock/inputs/disaster", {
          action: "inject",
          kind: "flood",
          lat: -6.9175,
          lon: 107.6191,
        });
        renderCoreState({ data: dis.data.state, meta: dis.meta });
        log("ok", "Beat 3: Injected road_closure + flood disaster at Alun-Alun / Jl. Braga");
      } else if (beat === "4") {
        if ($("int-key").value.trim()) {
          await apiCall("integration", "POST", "/_mock/inputs/partner", {
            partner: "tourism",
            down: true,
          });
          const ist = await apiCall("integration", "POST", "/_mock/inputs/partner", {
            partner: "health",
            down: true,
          });
          renderIntState(ist);
        }
        if ($("core-key").value.trim()) {
          const st = await apiCall("core", "POST", "/_mock/inputs/upstream", {
            upstream: "tourism",
            down: true,
          });
          renderCoreState(st);
        }
        log("ok", "Beat 4: Partner upstreams marked DOWN (stale fallback active)");
      } else if (beat === "4b") {
        if ($("int-key").value.trim()) {
          const ist = await apiCall("integration", "POST", "/_mock/inputs/partner", {
            partner: "all",
            down: false,
            latency_ms: 0,
            status_code: null,
            auto_faults: false,
          });
          renderIntState(ist);
        }
        if ($("core-key").value.trim()) {
          const st = await apiCall("core", "POST", "/_mock/inputs/upstream", {
            upstream: "all",
            down: false,
          });
          renderCoreState(st);
        }
        log("ok", "Beat 4b: All upstreams recovered");
      }
    } catch (e) {
      log("err", `Beat ${beat} failed: ${e.message}`);
    }
  }

  function wireEvents() {
    $("preset-local").addEventListener("click", () => {
      $("core-url").value = PRESET_URLS.local.core;
      $("int-url").value = PRESET_URLS.local.integration;
      saveSession();
    });
    $("preset-live").addEventListener("click", () => {
      $("core-url").value = PRESET_URLS.live.core;
      $("int-url").value = PRESET_URLS.live.integration;
      saveSession();
    });
    $("btn-connect").addEventListener("click", startPolling);
    $("btn-disconnect").addEventListener("click", () => {
      stopPolling();
      log("info", "Disconnected");
    });
    $("btn-refresh").addEventListener("click", pollOnce);
    $("btn-clear-keys").addEventListener("click", () => {
      sessionStorage.removeItem(STORE_KEYS.coreKey);
      sessionStorage.removeItem(STORE_KEYS.intKey);
      $("core-key").value = "";
      $("int-key").value = "";
      stopPolling();
      log("info", "Cleared session keys");
    });

    $("btn-pause-resume").addEventListener("click", async () => {
      const nextPaused = !(coreState?.data?.paused ?? false);
      try {
        renderCoreState(await apiCall("core", "POST", "/_mock/control", { paused: nextPaused }));
      } catch (_) {}
    });
    $("btn-step-1").addEventListener("click", async () => {
      try {
        renderCoreState(await apiCall("core", "POST", "/_mock/step", { steps: 1 }));
      } catch (_) {}
    });
    $("btn-step-5").addEventListener("click", async () => {
      try {
        renderCoreState(await apiCall("core", "POST", "/_mock/step", { steps: 5 }));
      } catch (_) {}
    });
    $("toggle-auto-faults").addEventListener("change", async (e) => {
      const enabled = e.target.checked;
      try {
        renderCoreState(
          await apiCall("core", "POST", "/_mock/control", { auto_faults: enabled })
        );
      } catch (_) {}
      if ($("int-key").value.trim()) {
        try {
          renderIntState(
            await apiCall("integration", "POST", "/_mock/inputs/partner", {
              partner: "all",
              auto_faults: enabled,
            })
          );
        } catch (_) {}
      }
    });
    $("toggle-auto-rain").addEventListener("change", async (e) => {
      try {
        renderCoreState(
          await apiCall("core", "POST", "/_mock/control", { auto_rain: e.target.checked })
        );
      } catch (_) {}
    });
    $("btn-reset-baseline").addEventListener("click", () => runBeat("0"));

    document.querySelectorAll("[data-beat]").forEach((btn) => {
      btn.addEventListener("click", () => runBeat(btn.dataset.beat));
    });

    document.querySelectorAll("[data-scenario]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          renderCoreState(
            await apiCall("core", "POST", "/_mock/scenario", { name: btn.dataset.scenario })
          );
        } catch (_) {}
      });
    });

    document.querySelectorAll("[data-partner]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          renderIntState(
            await apiCall("integration", "POST", "/_mock/inputs/partner", {
              partner: btn.dataset.partner,
              down: btn.dataset.down === "true",
            })
          );
        } catch (_) {}
      });
    });

    $("btn-recover-partners").addEventListener("click", async () => {
      try {
        renderIntState(
          await apiCall("integration", "POST", "/_mock/inputs/partner", {
            partner: "all",
            down: false,
            latency_ms: 0,
            status_code: null,
          })
        );
      } catch (_) {}
    });

    $("weather-rain").addEventListener("input", (e) => {
      $("weather-rain-val").textContent = Number(e.target.value).toFixed(1);
    });
    $("weather-storm-enable").addEventListener("change", (e) => {
      $("storm-fields").classList.toggle("hidden", !e.target.checked);
    });
    $("btn-apply-weather").addEventListener("click", async () => {
      const body = {
        rain_mm_h: Number($("weather-rain").value),
        temperature_offset_c: Number($("weather-temp-offset").value),
      };
      if ($("weather-storm-enable").checked) {
        body.storm = {
          lat: Number($("storm-lat").value),
          lon: Number($("storm-lon").value),
          peak_mm_h: Number($("storm-peak").value),
          radius_m: 2500,
          duration_s: 300,
        };
      }
      try {
        renderCoreState(await apiCall("core", "POST", "/_mock/inputs/weather", body));
      } catch (_) {}
    });
    $("btn-clear-storm").addEventListener("click", async () => {
      const rainMmH =
        typeof coreState?.data?.weather?.rain_mm_h === "number"
          ? coreState.data.weather.rain_mm_h
          : Number($("weather-rain").value);
      try {
        renderCoreState(
          await apiCall("core", "POST", "/_mock/inputs/weather", {
            rain_mm_h: rainMmH,
            clear_storm: true,
          })
        );
      } catch (_) {}
    });

    $("btn-inject-report").addEventListener("click", async () => {
      const desc = $("report-desc").value.trim();
      const body = {
        category: $("report-category").value,
        lat: Number($("report-lat").value),
        lon: Number($("report-lon").value),
        severity: Number($("report-severity").value),
      };
      if (desc) body.description = desc;
      try {
        const res = await apiCall("core", "POST", "/_mock/inputs/report", body);
        renderCoreState({ data: res.data.state, meta: res.meta });
      } catch (_) {}
    });

    $("injected-reports-list").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-vote-id]");
      if (!btn) return;
      const id = btn.dataset.voteId;
      const vote = btn.dataset.vote;
      const count = Number(btn.dataset.count || 1);
      try {
        const res = await apiCall("core", "POST", `/_mock/inputs/report/${encodeURIComponent(id)}/vote`, {
          vote,
          count,
        });
        renderCoreState({ data: res.data.state, meta: res.meta });
      } catch (_) {}
    });

    $("btn-inject-disaster").addEventListener("click", async () => {
      try {
        const res = await apiCall("core", "POST", "/_mock/inputs/disaster", {
          action: "inject",
          kind: $("disaster-kind").value,
          lat: Number($("disaster-lat").value),
          lon: Number($("disaster-lon").value),
        });
        renderCoreState({ data: res.data.state, meta: res.meta });
      } catch (_) {}
    });

    $("btn-clear-disasters").addEventListener("click", async () => {
      try {
        const res = await apiCall("core", "POST", "/_mock/inputs/disaster", {
          action: "clear",
        });
        renderCoreState({ data: res.data.state, meta: res.meta });
      } catch (_) {}
    });

    $("active-disasters-list").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-clear-disaster]");
      if (!btn) return;
      try {
        const res = await apiCall("core", "POST", "/_mock/inputs/disaster", {
          action: "clear",
          id: btn.dataset.clearDisaster,
        });
        renderCoreState({ data: res.data.state, meta: res.meta });
      } catch (_) {}
    });

    $("btn-clear-log").addEventListener("click", () => {
      $("action-log").innerHTML = "";
    });
  }

  loadSession();
  populatePresets("storm-preset", "storm-lat", "storm-lon", 0);
  populatePresets("report-preset", "report-lat", "report-lon", 1);
  populatePresets("disaster-preset", "disaster-lat", "disaster-lon", 2);
  wireEvents();
})();
