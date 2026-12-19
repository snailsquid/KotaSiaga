import { useCallback, useEffect, useRef, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InjectorPane } from "@/components/InjectorPane";
import { RequestInspector } from "@/components/RequestInspector";
import { TopBar } from "@/components/TopBar";
import { TopologyGraph } from "@/components/TopologyGraph";
import {
  apiRequest,
  clearSessionKeys,
  isMockPollingPath,
  loadSessionConfig,
  saveSessionConfig,
} from "@/lib/api";
import type {
  ActionLogEntry,
  CoreMockState,
  Envelope,
  IntegrationMockState,
  IntegrationStatusData,
  MockRequestEntry,
  MockRequestsData,
  ServiceTarget,
  SessionConfig,
  TopologyNodeId,
  UnifiedRequestItem,
} from "@/lib/types";

const MAX_UI_REQUESTS = 400;
const MAX_MOCK_UI_REQUESTS = 100;

function nowTimeStr(): string {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

export default function App() {
  const [config, setConfig] = useState<SessionConfig>(() => loadSessionConfig());
  const configRef = useRef(config);
  configRef.current = config;

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [polling, setPolling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [coreConnected, setCoreConnected] = useState(false);
  const [intConnected, setIntConnected] = useState(false);
  const [lastPollTime, setLastPollTime] = useState<string | null>(null);

  const [coreState, setCoreState] = useState<Envelope<CoreMockState> | null>(null);
  const [intState, setIntState] = useState<Envelope<IntegrationMockState> | null>(null);
  const [intStatus, setIntStatus] = useState<Envelope<IntegrationStatusData> | null>(null);

  const [requests, setRequests] = useState<UnifiedRequestItem[]>([]);
  const [pausedStream, setPausedStream] = useState(false);
  const pausedStreamRef = useRef(false);
  pausedStreamRef.current = pausedStream;

  const [hoveredNode, setHoveredNode] = useState<TopologyNodeId | null>(null);
  const [pinnedNode, setPinnedNode] = useState<TopologyNodeId | null>(null);
  const [actionLog, setActionLog] = useState<ActionLogEntry[]>([]);

  const pollGenRef = useRef(0);
  const pollInFlightRef = useRef(false);
  const pollTimerRef = useRef<number | null>(null);
  const coreReqCursorRef = useRef(0);
  const intReqCursorRef = useRef(0);
  const lastStatusSeqRef = useRef(-1);

  const appendLog = useCallback((level: ActionLogEntry["level"], message: string) => {
    setActionLog((prev) => [
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ts: nowTimeStr(),
        level,
        message,
      },
      ...prev.slice(0, 79),
    ]);
  }, []);

  const updateConfig = useCallback((next: SessionConfig) => {
    setConfig(next);
    saveSessionConfig(next);
  }, []);

  const mergeIncomingRequests = useCallback((incoming: MockRequestEntry[]) => {
    if (!incoming.length || pausedStreamRef.current) return;
    const nowMs = Date.now();
    setRequests((prev) => {
      const seen = new Set(prev.map((r) => r.uid));
      const added: UnifiedRequestItem[] = [];
      for (const item of incoming) {
        const uid = `${item.service}:${item.id}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        added.push({ ...item, uid, seenAtMs: nowMs });
      }
      if (!added.length) return prev;
      const byNewest = (a: UnifiedRequestItem, b: UnifiedRequestItem) => {
        const ta = Date.parse(a.at);
        const tb = Date.parse(b.at);
        if (tb !== ta) return tb - ta;
        return b.id - a.id;
      };
      const all = [...added, ...prev];
      const realItems: UnifiedRequestItem[] = [];
      const mockItems: UnifiedRequestItem[] = [];
      for (const item of all) {
        if (isMockPollingPath(item.path)) {
          mockItems.push(item);
        } else {
          realItems.push(item);
        }
      }
      realItems.sort(byNewest);
      mockItems.sort(byNewest);
      const kept = [
        ...realItems.slice(0, MAX_UI_REQUESTS),
        ...mockItems.slice(0, MAX_MOCK_UI_REQUESTS),
      ];
      kept.sort(byNewest);
      return kept;
    });
  }, []);

  const mutateApi = useCallback(
    async <T,>(
      target: ServiceTarget,
      method: "POST" | "DELETE",
      path: string,
      body?: unknown
    ): Promise<T> => {
      pollGenRef.current += 1;
      try {
        const { status, json } = await apiRequest<T>(
          configRef.current,
          target,
          method,
          path,
          body,
          true
        );
        pollGenRef.current += 1;
        appendLog("ok", `${target.toUpperCase()} ${method} ${path} -> ${status}`);
        return json;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        appendLog("err", `${target.toUpperCase()} ${method} ${path}: ${msg}`);
        throw err;
      }
    },
    [appendLog]
  );

  const pollOnce = useCallback(async () => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    const gen = ++pollGenRef.current;
    const cfg = configRef.current;
    const hasCore = Boolean(cfg.coreUrl.trim() && cfg.coreKey.trim());
    const hasInt = Boolean(cfg.intUrl.trim() && cfg.intKey.trim());
    const hasIntUrl = Boolean(cfg.intUrl.trim());

    let coreOk = false;
    let intOk = false;

    try {
      const tasks: Promise<void>[] = [];

      if (hasCore) {
        tasks.push(
          apiRequest<Envelope<CoreMockState>>(cfg, "core", "GET", "/_mock/state")
            .then(({ json }) => {
              if (gen !== pollGenRef.current) return;
              setCoreState(json);
              coreOk = true;
            })
            .catch(() => {})
        );
        if (!pausedStreamRef.current) {
          const sentCursor = coreReqCursorRef.current;
          tasks.push(
            apiRequest<Envelope<MockRequestsData>>(
              cfg,
              "core",
              "GET",
              `/_mock/requests?since_id=${sentCursor}&limit=100`
            )
              .then(({ json }) => {
                if (pausedStreamRef.current || !json?.data) return;
                if (json.data.latest_id < sentCursor) {
                  // Service restarted and ring-buffer IDs reset; fetch from 0 on next poll.
                  coreReqCursorRef.current = 0;
                } else {
                  coreReqCursorRef.current = Math.max(
                    coreReqCursorRef.current,
                    json.data.latest_id
                  );
                }
                mergeIncomingRequests(json.data.items);
              })
              .catch(() => {})
          );
        }
      }

      if (hasInt) {
        tasks.push(
          apiRequest<Envelope<IntegrationMockState>>(
            cfg,
            "integration",
            "GET",
            "/_mock/state"
          )
            .then(({ json }) => {
              if (gen !== pollGenRef.current) return;
              setIntState(json);
              const nextSeq = json?.meta?.seq ?? 0;
              if (nextSeq !== lastStatusSeqRef.current && hasIntUrl) {
                lastStatusSeqRef.current = nextSeq;
                void apiRequest<Envelope<IntegrationStatusData>>(
                  cfg,
                  "integration",
                  "GET",
                  "/integration/status",
                  undefined,
                  false
                )
                  .then(({ json: st }) => setIntStatus(st))
                  .catch(() => {});
              }
              intOk = true;
            })
            .catch(() => {})
        );
        if (!pausedStreamRef.current) {
          const sentCursor = intReqCursorRef.current;
          tasks.push(
            apiRequest<Envelope<MockRequestsData>>(
              cfg,
              "integration",
              "GET",
              `/_mock/requests?since_id=${sentCursor}&limit=100`
            )
              .then(({ json }) => {
                if (pausedStreamRef.current || !json?.data) return;
                if (json.data.latest_id < sentCursor) {
                  // Service restarted and ring-buffer IDs reset; fetch from 0 on next poll.
                  intReqCursorRef.current = 0;
                } else {
                  intReqCursorRef.current = Math.max(
                    intReqCursorRef.current,
                    json.data.latest_id
                  );
                }
                mergeIncomingRequests(json.data.items);
              })
              .catch(() => {})
          );
        }
      }

      await Promise.all(tasks);
      if (gen === pollGenRef.current) {
        setCoreConnected(coreOk);
        setIntConnected(intOk);
        if (coreOk || intOk) {
          setLastPollTime(nowTimeStr());
        }
      }
    } finally {
      pollInFlightRef.current = false;
    }
  }, [mergeIncomingRequests]);

  const stopPolling = useCallback(() => {
    pollGenRef.current += 1;
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPolling(false);
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    coreReqCursorRef.current = 0;
    intReqCursorRef.current = 0;
    lastStatusSeqRef.current = -1;
    setPolling(true);
    setPopoverOpen(false);
    void pollOnce();
    pollTimerRef.current = window.setInterval(() => {
      void pollOnce();
    }, 2000);
    appendLog("info", "Connected — polling every 2s");
  }, [stopPolling, pollOnce, appendLog]);

  useEffect(() => {
    // Public status snapshot on initial mount so topology reflects Integration even before keys
    if (configRef.current.intUrl.trim()) {
      void apiRequest<Envelope<IntegrationStatusData>>(
        configRef.current,
        "integration",
        "GET",
        "/integration/status",
        undefined,
        false
      )
        .then(({ json }) => setIntStatus(json))
        .catch(() => {});
    }
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  const applyCoreEnvelope = useCallback((env: Envelope<CoreMockState>) => {
    setCoreState(env);
    setCoreConnected(true);
  }, []);

  const applyIntEnvelope = useCallback((env: Envelope<IntegrationMockState>) => {
    setIntState(env);
    setIntConnected(true);
  }, []);

  const runAction = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      // Logged in mutateApi
    } finally {
      setBusy(false);
    }
  }, []);

  const handleRunBeat = useCallback(
    (beat: string) =>
      void runAction(async () => {
        const hasCore = Boolean(configRef.current.coreKey.trim());
        const hasInt = Boolean(configRef.current.intKey.trim());

        if (beat === "0" || beat === "5") {
          if (hasCore) {
            await mutateApi("core", "POST", "/_mock/scenario", { name: "reset" });
            const st = await mutateApi<Envelope<CoreMockState>>(
              "core",
              "POST",
              "/_mock/control",
              { paused: true, auto_faults: false, auto_rain: false }
            );
            applyCoreEnvelope(st);
          }
          if (hasInt) {
            const ist = await mutateApi<Envelope<IntegrationMockState>>(
              "integration",
              "POST",
              "/_mock/inputs/partner",
              {
                partner: "all",
                down: false,
                latency_ms: 0,
                status_code: null,
                auto_faults: false,
              }
            );
            applyIntEnvelope(ist);
          }
          appendLog("ok", `Beat ${beat}: Calm baseline ready`);
        } else if (beat === "1") {
          const st = await mutateApi<Envelope<CoreMockState>>(
            "core",
            "POST",
            "/_mock/inputs/weather",
            {
              rain_mm_h: 50,
              storm: {
                lat: -6.9025,
                lon: 107.6188,
                radius_m: 2500,
                peak_mm_h: 45,
                duration_s: 300,
              },
            }
          );
          applyCoreEnvelope(st);
          appendLog("ok", "Beat 1: Heavy rain (50 mm/h) + storm at Gedung Sate");
        } else if (beat === "2") {
          const res = await mutateApi<
            Envelope<{ report_id: string; state: CoreMockState }>
          >("core", "POST", "/_mock/inputs/report", {
            category: "flood",
            lat: -6.8942,
            lon: 107.588,
            severity: 3,
            description: "Genangan 35 cm di Jl. Pasteur (demo)",
          });
          applyCoreEnvelope({ data: res.data.state, meta: res.meta });
          appendLog(
            "ok",
            `Beat 2: Injected waiting report ${res.data.report_id}`
          );
        } else if (beat === "3") {
          const r1 = await mutateApi<Envelope<{ state: CoreMockState }>>(
            "core",
            "POST",
            "/_mock/inputs/disaster",
            {
              action: "inject",
              kind: "road_closure",
              lat: -6.9175,
              lon: 107.6191,
            }
          );
          applyCoreEnvelope({ data: r1.data.state, meta: r1.meta });
          const r2 = await mutateApi<Envelope<{ state: CoreMockState }>>(
            "core",
            "POST",
            "/_mock/inputs/disaster",
            {
              action: "inject",
              kind: "flood",
              lat: -6.9175,
              lon: 107.6191,
            }
          );
          applyCoreEnvelope({ data: r2.data.state, meta: r2.meta });
          appendLog("ok", "Beat 3: road_closure + flood disaster at Jl. Braga");
        } else if (beat === "4") {
          if (hasInt) {
            await mutateApi("integration", "POST", "/_mock/inputs/partner", {
              partner: "tourism",
              down: true,
            });
            const ist = await mutateApi<Envelope<IntegrationMockState>>(
              "integration",
              "POST",
              "/_mock/inputs/partner",
              { partner: "health", down: true }
            );
            applyIntEnvelope(ist);
          }
          if (hasCore) {
            const st = await mutateApi<Envelope<CoreMockState>>(
              "core",
              "POST",
              "/_mock/inputs/upstream",
              { upstream: "tourism", down: true }
            );
            applyCoreEnvelope(st);
          }
          appendLog("ok", "Beat 4: Partner upstreams marked DOWN");
        } else if (beat === "4b") {
          if (hasInt) {
            const ist = await mutateApi<Envelope<IntegrationMockState>>(
              "integration",
              "POST",
              "/_mock/inputs/partner",
              {
                partner: "all",
                down: false,
                latency_ms: 0,
                status_code: null,
                auto_faults: false,
              }
            );
            applyIntEnvelope(ist);
          }
          if (hasCore) {
            const st = await mutateApi<Envelope<CoreMockState>>(
              "core",
              "POST",
              "/_mock/inputs/upstream",
              { upstream: "all", down: false }
            );
            applyCoreEnvelope(st);
          }
          appendLog("ok", "Beat 4b: All upstreams recovered");
        }
      }),
    [runAction, mutateApi, applyCoreEnvelope, applyIntEnvelope, appendLog]
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex flex-col h-screen bg-background text-foreground overflow-hidden">
        <TopBar
          config={config}
          onConfigChange={updateConfig}
          polling={polling}
          coreConnected={coreConnected}
          intConnected={intConnected}
          lastPollTime={lastPollTime}
          coreState={coreState}
          popoverOpen={popoverOpen}
          onPopoverOpenChange={setPopoverOpen}
          onConnect={startPolling}
          onDisconnect={() => {
            stopPolling();
            appendLog("info", "Disconnected");
          }}
          onRefreshOnce={() => void pollOnce()}
          onClearKeys={() => {
            clearSessionKeys();
            updateConfig({ ...config, coreKey: "", intKey: "" });
            stopPolling();
            setCoreConnected(false);
            setIntConnected(false);
            appendLog("info", "Cleared session keys");
          }}
          onTogglePause={() =>
            void runAction(async () => {
              const nextPaused = !(coreState?.data?.paused ?? false);
              const st = await mutateApi<Envelope<CoreMockState>>(
                "core",
                "POST",
                "/_mock/control",
                { paused: nextPaused }
              );
              applyCoreEnvelope(st);
            })
          }
          onStep={(steps) =>
            void runAction(async () => {
              const st = await mutateApi<Envelope<CoreMockState>>(
                "core",
                "POST",
                "/_mock/step",
                { steps }
              );
              applyCoreEnvelope(st);
            })
          }
          onToggleAutoFaults={(enabled) =>
            void runAction(async () => {
              if (configRef.current.coreKey.trim()) {
                const st = await mutateApi<Envelope<CoreMockState>>(
                  "core",
                  "POST",
                  "/_mock/control",
                  { auto_faults: enabled }
                );
                applyCoreEnvelope(st);
              }
              if (configRef.current.intKey.trim()) {
                const ist = await mutateApi<Envelope<IntegrationMockState>>(
                  "integration",
                  "POST",
                  "/_mock/inputs/partner",
                  { partner: "all", auto_faults: enabled }
                );
                applyIntEnvelope(ist);
              }
            })
          }
          onToggleAutoRain={(enabled) =>
            void runAction(async () => {
              const st = await mutateApi<Envelope<CoreMockState>>(
                "core",
                "POST",
                "/_mock/control",
                { auto_rain: enabled }
              );
              applyCoreEnvelope(st);
            })
          }
          onResetBaseline={() => handleRunBeat("0")}
          busy={busy}
        />

        {/* 3-Pane Workspace */}
        <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 p-2.5 overflow-y-auto lg:overflow-hidden">
          {/* Left Half: Top-Left Request Inspector + Bottom-Left Topology Graph */}
          <div className="lg:col-span-7 flex flex-col min-h-[580px] lg:min-h-0 gap-2.5">
            <div className="flex-[1.15] min-h-[260px] lg:min-h-0">
              <RequestInspector
                requests={requests}
                hoveredNode={hoveredNode}
                pinnedNode={pinnedNode}
                onClearPin={() => setPinnedNode(null)}
                pausedStream={pausedStream}
                onTogglePauseStream={() => {
                  const next = !pausedStreamRef.current;
                  pausedStreamRef.current = next;
                  setPausedStream(next);
                  if (!next && polling) {
                    void pollOnce();
                  }
                }}
                onClearStream={() => setRequests([])}
              />
            </div>
            <div className="flex-[0.95] min-h-[260px] lg:min-h-0">
              <TopologyGraph
                coreConnected={coreConnected}
                intConnected={intConnected}
                coreState={coreState}
                intState={intState}
                intStatus={intStatus}
                requests={requests}
                hoveredNode={hoveredNode}
                pinnedNode={pinnedNode}
                onHoverNode={setHoveredNode}
                onTogglePinNode={setPinnedNode}
              />
            </div>
          </div>

          {/* Right Half: Injector Pane (shadcn Accordion) */}
          <div className="lg:col-span-5 min-h-[480px] lg:min-h-0">
            <InjectorPane
              coreKeySet={Boolean(config.coreKey.trim())}
              intKeySet={Boolean(config.intKey.trim())}
              coreState={coreState}
              intState={intState}
              busy={busy}
              actionLog={actionLog}
              onClearActionLog={() => setActionLog([])}
              onRunBeat={handleRunBeat}
              onTriggerScenario={(name) =>
                void runAction(async () => {
                  const st = await mutateApi<Envelope<CoreMockState>>(
                    "core",
                    "POST",
                    "/_mock/scenario",
                    { name }
                  );
                  applyCoreEnvelope(st);
                })
              }
              onUpdatePartner={(payload) =>
                void runAction(async () => {
                  const ist = await mutateApi<Envelope<IntegrationMockState>>(
                    "integration",
                    "POST",
                    "/_mock/inputs/partner",
                    payload
                  );
                  applyIntEnvelope(ist);
                  if (payload.mode && configRef.current.intUrl.trim()) {
                    void apiRequest<Envelope<IntegrationStatusData>>(
                      configRef.current,
                      "integration",
                      "GET",
                      "/integration/status",
                      undefined,
                      false
                    )
                      .then(({ json: st }) => setIntStatus(st))
                      .catch(() => {});
                  }
                })
              }
              onRecoverAllPartners={() =>
                void runAction(async () => {
                  const ist = await mutateApi<Envelope<IntegrationMockState>>(
                    "integration",
                    "POST",
                    "/_mock/inputs/partner",
                    {
                      partner: "all",
                      down: false,
                      latency_ms: 0,
                      status_code: null,
                    }
                  );
                  applyIntEnvelope(ist);
                })
              }
              onToggleCoreAdapter={(upstream, down) =>
                void runAction(async () => {
                  const st = await mutateApi<Envelope<CoreMockState>>(
                    "core",
                    "POST",
                    "/_mock/inputs/upstream",
                    { upstream, down }
                  );
                  applyCoreEnvelope(st);
                })
              }
              onSetCoreAdapterMode={(upstream, mode) =>
                void runAction(async () => {
                  const st = await mutateApi<Envelope<CoreMockState>>(
                    "core",
                    "POST",
                    "/_mock/inputs/upstream",
                    { upstream, mode }
                  );
                  applyCoreEnvelope(st);
                })
              }
              onRecoverAllCoreAdapters={() =>
                void runAction(async () => {
                  const st = await mutateApi<Envelope<CoreMockState>>(
                    "core",
                    "POST",
                    "/_mock/inputs/upstream",
                    { upstream: "all", down: false }
                  );
                  applyCoreEnvelope(st);
                })
              }
              onApplyWeather={(payload) =>
                void runAction(async () => {
                  const st = await mutateApi<Envelope<CoreMockState>>(
                    "core",
                    "POST",
                    "/_mock/inputs/weather",
                    payload
                  );
                  applyCoreEnvelope(st);
                })
              }
              onClearStorm={() =>
                void runAction(async () => {
                  const rain = coreState?.data?.weather?.rain_mm_h ?? 0;
                  const st = await mutateApi<Envelope<CoreMockState>>(
                    "core",
                    "POST",
                    "/_mock/inputs/weather",
                    { rain_mm_h: rain, clear_storm: true }
                  );
                  applyCoreEnvelope(st);
                })
              }
              onInjectReport={(payload) =>
                void runAction(async () => {
                  const res = await mutateApi<
                    Envelope<{ report_id: string; state: CoreMockState }>
                  >("core", "POST", "/_mock/inputs/report", payload);
                  applyCoreEnvelope({ data: res.data.state, meta: res.meta });
                })
              }
              onVoteReport={(id, vote, count) =>
                void runAction(async () => {
                  const res = await mutateApi<
                    Envelope<{ state: CoreMockState }>
                  >(
                    "core",
                    "POST",
                    `/_mock/inputs/report/${encodeURIComponent(id)}/vote`,
                    { vote, count }
                  );
                  applyCoreEnvelope({ data: res.data.state, meta: res.meta });
                })
              }
              onInjectDisaster={(payload) =>
                void runAction(async () => {
                  const res = await mutateApi<
                    Envelope<{ state: CoreMockState }>
                  >("core", "POST", "/_mock/inputs/disaster", {
                    action: "inject",
                    ...payload,
                  });
                  applyCoreEnvelope({ data: res.data.state, meta: res.meta });
                })
              }
              onClearDisaster={(id) =>
                void runAction(async () => {
                  const body = id
                    ? { action: "clear", id }
                    : { action: "clear" };
                  const res = await mutateApi<
                    Envelope<{ state: CoreMockState }>
                  >("core", "POST", "/_mock/inputs/disaster", body);
                  applyCoreEnvelope({ data: res.data.state, meta: res.meta });
                })
              }
            />
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
