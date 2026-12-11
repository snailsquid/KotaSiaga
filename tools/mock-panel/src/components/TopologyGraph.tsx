import { useEffect, useMemo, useState } from "react";
import { Pin, Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { isMockPollingPath, isRequestError } from "@/lib/api";
import { NODE_LABELS } from "@/lib/constants";
import type {
  CoreMockState,
  Envelope,
  IntegrationMockState,
  IntegrationStatusData,
  TopologyNodeId,
  UnifiedRequestItem,
} from "@/lib/types";

interface TopologyGraphProps {
  coreConnected: boolean;
  intConnected: boolean;
  coreState: Envelope<CoreMockState> | null;
  intState: Envelope<IntegrationMockState> | null;
  intStatus: Envelope<IntegrationStatusData> | null;
  requests: UnifiedRequestItem[];
  hoveredNode: TopologyNodeId | null;
  pinnedNode: TopologyNodeId | null;
  onHoverNode: (node: TopologyNodeId | null) => void;
  onTogglePinNode: (node: TopologyNodeId | null) => void;
}

type NodeHealth = "up" | "stale" | "down" | "idle" | "active";

interface NodeSpec {
  id: TopologyNodeId;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  isHub?: boolean;
}

const NODES: NodeSpec[] = [
  { id: "client", x: 84, y: 155, w: 124, h: 56, title: "Client App", subtitle: "Mobile / Caller" },
  { id: "integration", x: 256, y: 155, w: 142, h: 66, title: "Integration", subtitle: "Off-STB Hub", isHub: true },
  { id: "core", x: 484, y: 155, w: 142, h: 66, title: "Core STB", subtitle: "Smart City API", isHub: true },
  { id: "tourism", x: 370, y: 48, w: 156, h: 54, title: "Tourism", subtitle: "JelajahLokal" },
  { id: "health", x: 370, y: 262, w: 156, h: 54, title: "Health", subtitle: "DonorKita" },
  { id: "open_meteo", x: 698, y: 52, w: 152, h: 50, title: "Open-Meteo", subtitle: "Weather Feed" },
  { id: "petabencana", x: 698, y: 155, w: 152, h: 50, title: "PetaBencana", subtitle: "Disaster Feed" },
  { id: "osrm", x: 698, y: 258, w: 152, h: 50, title: "OSRM", subtitle: "Safe Routing" },
];

interface EdgeSpec {
  id: string;
  from: TopologyNodeId;
  to: TopologyNodeId;
  d: string;
  bidirectional?: boolean;
}

const EDGES: EdgeSpec[] = [
  { id: "client-integration", from: "client", to: "integration", d: "M 146 155 L 185 155" },
  {
    id: "integration-core",
    from: "integration",
    to: "core",
    d: "M 327 155 L 413 155",
    bidirectional: true,
  },
  {
    id: "integration-tourism",
    from: "integration",
    to: "tourism",
    d: "M 266 122 C 266 78, 288 54, 292 54",
  },
  {
    id: "core-tourism",
    from: "core",
    to: "tourism",
    d: "M 474 122 C 474 78, 452 54, 448 54",
  },
  {
    id: "integration-health",
    from: "integration",
    to: "health",
    d: "M 266 188 C 266 232, 288 256, 292 256",
  },
  {
    id: "core-health",
    from: "core",
    to: "health",
    d: "M 474 188 C 474 232, 452 256, 448 256",
  },
  {
    id: "core-open_meteo",
    from: "core",
    to: "open_meteo",
    d: "M 555 136 C 588 110, 594 52, 622 52",
  },
  {
    id: "core-petabencana",
    from: "core",
    to: "petabencana",
    d: "M 555 155 L 622 155",
  },
  {
    id: "core-osrm",
    from: "core",
    to: "osrm",
    d: "M 555 174 C 588 200, 594 258, 622 258",
  },
];

function edgeForRequest(r: UnifiedRequestItem): string | null {
  if (r.service === "integration") {
    if (r.direction === "in") {
      return isMockPollingPath(r.path) ? null : "client-integration";
    }
    if (r.peer === "kotasiaga") return "integration-core";
    if (r.peer === "tourism") return "integration-tourism";
    if (r.peer === "health") return "integration-health";
    return null;
  }
  if (r.direction === "out") {
    if (r.peer === "tourism") return "core-tourism";
    if (r.peer === "health") return "core-health";
    if (r.peer === "open_meteo") return "core-open_meteo";
    if (r.peer === "petabencana") return "core-petabencana";
    if (r.peer === "osrm") return "core-osrm";
    return null;
  }
  if (r.peer === "integration") return "integration-core";
  if (r.peer === "tourism") return "core-tourism";
  if (r.peer === "health") return "core-health";
  return null;
}

interface ComputedNodeInfo {
  health: NodeHealth;
  mode?: "mock" | "live";
  badgeText?: string;
  detailLines: string[];
}

const HEALTH_COLORS: Record<
  NodeHealth,
  { stroke: string; dot: string; glow: string; label: string }
> = {
  up: {
    stroke: "#10b981",
    dot: "#34d399",
    glow: "rgba(16,185,129,0.22)",
    label: "UP",
  },
  active: {
    stroke: "#38bdf8",
    dot: "#38bdf8",
    glow: "rgba(56,189,248,0.28)",
    label: "ACTIVE",
  },
  stale: {
    stroke: "#f59e0b",
    dot: "#fbbf24",
    glow: "rgba(245,158,11,0.24)",
    label: "STALE",
  },
  down: {
    stroke: "#f43f5e",
    dot: "#fb7185",
    glow: "rgba(244,63,94,0.28)",
    label: "DOWN",
  },
  idle: {
    stroke: "#475569",
    dot: "#64748b",
    glow: "rgba(71,85,105,0.12)",
    label: "IDLE",
  },
};

export function TopologyGraph({
  coreConnected,
  intConnected,
  coreState,
  intState,
  intStatus,
  requests,
  hoveredNode,
  pinnedNode,
  onHoverNode,
  onTogglePinNode,
}: TopologyGraphProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1500);
    return () => window.clearInterval(id);
  }, []);

  const recentEdgeActivity = useMemo(() => {
    const map = new Map<string, { recent: boolean; hasError: boolean; count: number }>();
    for (const r of requests) {
      const edgeId = edgeForRequest(r);
      if (!edgeId) continue;
      const age = nowMs - r.seenAtMs;
      const isRecent = age <= 8000;
      const prev = map.get(edgeId) ?? { recent: false, hasError: false, count: 0 };
      map.set(edgeId, {
        recent: prev.recent || isRecent,
        hasError: prev.hasError || (isRecent && isRequestError(r.status)),
        count: prev.count + 1,
      });
    }
    return map;
  }, [requests, nowMs]);

  const clientRecent = useMemo(() => {
    return requests.some(
      (r) =>
        r.service === "integration" &&
        r.direction === "in" &&
        !isMockPollingPath(r.path) &&
        nowMs - r.seenAtMs <= 15000
    );
  }, [requests, nowMs]);

  const nodeInfos = useMemo(() => {
    const coreDown = new Set(coreState?.data?.upstreams_down ?? []);
    const intPartners = intState?.data?.partners;
    const statusData = intStatus?.data;
    const info = {} as Record<TopologyNodeId, ComputedNodeInfo>;

    // Client
    info.client = {
      health: clientRecent ? "active" : "idle",
      badgeText: clientRecent ? "TRAFFIC" : "QUIET",
      detailLines: [
        clientRecent
          ? "Active incoming calls hitting Integration"
          : "Idle — waiting for app or curl traffic",
      ],
    };

    // Integration Hub
    const intAnyStale = Boolean(
      intState?.meta?.stale ||
        statusData?.tourism?.stale ||
        statusData?.health?.stale ||
        statusData?.kotasiaga?.risk_stale
    );
    info.integration = {
      health: !intConnected ? "idle" : intAnyStale ? "stale" : "up",
      mode: intState?.meta?.source ?? (statusData?.mock_mode ? "mock" : undefined),
      badgeText: intConnected ? `seq ${intState?.meta?.seq ?? "—"}` : "OFF",
      detailLines: intConnected
        ? [
            `Risk points cached: ${statusData?.kotasiaga?.risk_points ?? "—"}`,
            `Auto faults: ${intState?.data?.auto_faults ? "ON" : "OFF"}`,
            `Upstreams down: ${(intState?.data?.upstreams_down ?? []).join(", ") || "none"}`,
          ]
        : ["Not connected to integration-service"],
    };

    // Core STB Hub
    const ksPartner = intPartners?.kotasiaga;
    const ksFaultDown = Boolean(ksPartner?.down || ksPartner?.status_code);
    const coreHealth: NodeHealth = ksFaultDown
      ? "down"
      : !coreConnected && !intConnected
        ? "idle"
        : coreState?.meta?.stale ||
            ksPartner?.stale ||
            statusData?.kotasiaga?.risk_stale ||
            (ksPartner?.latency_ms ?? 0) > 0
          ? "stale"
          : coreConnected || intConnected
            ? "up"
            : "idle";
    info.core = {
      health: coreHealth,
      mode: coreState?.meta?.source ?? "live",
      badgeText: coreConnected
        ? coreState?.data?.paused
          ? "PAUSED"
          : "AUTO"
        : ksFaultDown
          ? "FAULT"
          : "IDLE",
      detailLines: [
        coreConnected
          ? `Reports: ${coreState?.data?.live_reports ?? 0} · Disasters: ${coreState?.data?.active_disasters ?? 0}`
          : "Direct Core polling inactive",
        `Rain: ${coreState?.data?.weather?.rain_mm_h?.toFixed(1) ?? "—"} mm/h`,
        ksPartner?.status_code
          ? `Integration fault: HTTP ${ksPartner.status_code}`
          : ksPartner?.latency_ms
            ? `Integration latency: +${ksPartner.latency_ms}ms`
            : `Core upstreams down: ${(coreState?.data?.upstreams_down ?? []).join(", ") || "none"}`,
      ],
    };

    // Tourism Partner
    const tInt = intPartners?.tourism;
    const tSt = statusData?.tourism;
    const tDown = Boolean(tInt?.down || tInt?.status_code || coreDown.has("tourism"));
    const tStale = Boolean(tInt?.stale || tSt?.stale || (tInt?.latency_ms ?? 0) > 0);
    info.tourism = {
      health: !coreConnected && !intConnected ? "idle" : tDown ? "down" : tStale ? "stale" : "up",
      mode: tInt?.mode ?? tSt?.mode ?? intState?.data?.tourism,
      badgeText: tSt ? `${tSt.items} pts` : undefined,
      detailLines: [
        `Cached destinations: ${tSt?.items ?? "—"}`,
        `Latency override: ${tInt?.latency_ms ?? 0} ms`,
        tInt?.status_code ? `Simulated HTTP: ${tInt.status_code}` : `Core adapter: ${coreDown.has("tourism") ? "DOWN" : "UP"}`,
        ...(tInt?.last_error || tSt?.last_error
          ? [`Last error: ${tInt?.last_error ?? tSt?.last_error}`]
          : []),
      ],
    };

    // Health Partner
    const hInt = intPartners?.health;
    const hSt = statusData?.health;
    const hDown = Boolean(hInt?.down || hInt?.status_code || coreDown.has("health"));
    const hStale = Boolean(hInt?.stale || hSt?.stale || (hInt?.latency_ms ?? 0) > 0);
    info.health = {
      health: !coreConnected && !intConnected ? "idle" : hDown ? "down" : hStale ? "stale" : "up",
      mode: hInt?.mode ?? hSt?.mode ?? intState?.data?.health,
      badgeText: hSt ? `${hSt.items} evts` : undefined,
      detailLines: [
        `Cached donation events: ${hSt?.items ?? "—"}`,
        `Latency override: ${hInt?.latency_ms ?? 0} ms`,
        hInt?.status_code ? `Simulated HTTP: ${hInt.status_code}` : `Core adapter: ${coreDown.has("health") ? "DOWN" : "UP"}`,
        ...(hInt?.last_error || hSt?.last_error
          ? [`Last error: ${hInt?.last_error ?? hSt?.last_error}`]
          : []),
      ],
    };

    // Core Public External APIs
    for (const ext of ["open_meteo", "petabencana", "osrm"] as const) {
      const isDown = coreDown.has(ext);
      info[ext] = {
        health: !coreConnected ? "idle" : isDown ? "down" : "up",
        mode: coreState?.meta?.source,
        badgeText: isDown ? "DOWN" : coreConnected ? "UP" : "IDLE",
        detailLines: [
          `Adapter status: ${!coreConnected ? "unknown (Core idle)" : isDown ? "DOWN (stale fallback)" : "UP"}`,
          `Mode: ${coreState?.meta?.source ?? "—"}`,
        ],
      };
    }

    return info;
  }, [coreConnected, intConnected, coreState, intState, intStatus, clientRecent]);

  const focusNode = hoveredNode ?? pinnedNode;
  const focusInfo = focusNode ? nodeInfos[focusNode] : null;

  return (
    <section className="flex flex-col min-h-0 h-full rounded-lg border border-slate-800/90 bg-slate-900/75 overflow-hidden">
      {/* Header + Legend */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/60 px-3 py-2">
        <div className="flex items-center gap-2">
          <Radio className="h-3.5 w-3.5 text-sky-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-200">
            Integration Status Topology
          </h2>
          {pinnedNode && (
            <Badge variant="violet" className="gap-1">
              <Pin className="h-2.5 w-2.5" />
              {NODE_LABELS[pinnedNode]}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-3 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> UP
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> STALE/SLOW
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> DOWN/5XX
          </span>
          <span className="hidden sm:inline text-slate-500">
            Hover to filter · Click to pin
          </span>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative flex-1 min-h-[210px] ops-grid-bg select-none overflow-hidden">
        <svg
          viewBox="0 0 794 312"
          className="h-full w-full"
          role="img"
          aria-label="KotaSiaga integration status topology graph"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onTogglePinNode(null);
            }
          }}
        >
          <defs>
            <marker
              id="arrow-muted"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#475569" />
            </marker>
            <marker
              id="arrow-sky"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38bdf8" />
            </marker>
            <marker
              id="arrow-rose"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#fb7185" />
            </marker>
          </defs>

          {/* Subtle lane labels */}
          <text x="84" y="22" textAnchor="middle" className="fill-slate-500 text-[9px] uppercase tracking-widest">
            Caller
          </text>
          <text x="372" y="14" textAnchor="middle" className="fill-slate-500 text-[9px] uppercase tracking-widest">
            Cluster Hubs &amp; Partners
          </text>
          <text x="698" y="16" textAnchor="middle" className="fill-slate-500 text-[9px] uppercase tracking-widest">
            Public APIs
          </text>

          {/* Edges */}
          {EDGES.map((edge) => {
            const act = recentEdgeActivity.get(edge.id);
            const incident =
              focusNode !== null && (edge.from === focusNode || edge.to === focusNode);
            const dimmed = focusNode !== null && !incident;
            const targetHealth = nodeInfos[edge.to].health;
            const stroke =
              act?.hasError || targetHealth === "down"
                ? "#f43f5e"
                : incident || act?.recent
                  ? "#38bdf8"
                  : "#334155";
            const marker =
              act?.hasError || targetHealth === "down"
                ? "url(#arrow-rose)"
                : incident || act?.recent
                  ? "url(#arrow-sky)"
                  : "url(#arrow-muted)";

            return (
              <g key={edge.id} opacity={dimmed ? 0.22 : 1}>
                <path
                  d={edge.d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={incident ? 2.4 : act?.recent ? 2 : 1.5}
                  markerEnd={marker}
                  markerStart={edge.bidirectional ? marker : undefined}
                />
                {act?.recent && (
                  <>
                    <path
                      d={edge.d}
                      fill="none"
                      stroke={act.hasError ? "#fda4af" : "#7dd3fc"}
                      strokeWidth={2.2}
                      className="edge-active-flow"
                    />
                    <circle r="3.2" fill={act.hasError ? "#fb7185" : "#38bdf8"}>
                      <animateMotion dur="1.3s" repeatCount="indefinite" path={edge.d} />
                    </circle>
                  </>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {NODES.map((n) => {
            const info = nodeInfos[n.id];
            const palette = HEALTH_COLORS[info.health];
            const isPinned = pinnedNode === n.id;
            const isHovered = hoveredNode === n.id;
            const isConnectedToFocus =
              focusNode === null ||
              focusNode === n.id ||
              EDGES.some(
                (e) =>
                  (e.from === focusNode && e.to === n.id) ||
                  (e.to === focusNode && e.from === n.id)
              );
            const left = n.x - n.w / 2;
            const top = n.y - n.h / 2;

            return (
              <g
                key={n.id}
                data-node-id={n.id}
                className="cursor-pointer transition-opacity"
                opacity={isConnectedToFocus ? 1 : 0.35}
                onMouseEnter={() => onHoverNode(n.id)}
                onMouseLeave={() => onHoverNode(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePinNode(pinnedNode === n.id ? null : n.id);
                }}
              >
                {/* Outer focus/pin ring */}
                {(isPinned || isHovered) && (
                  <rect
                    x={left - 4}
                    y={top - 4}
                    width={n.w + 8}
                    height={n.h + 8}
                    rx={12}
                    fill="none"
                    stroke={isPinned ? "#a78bfa" : "#38bdf8"}
                    strokeWidth={1.8}
                    strokeDasharray={isPinned ? undefined : "4 3"}
                  />
                )}

                {/* Node body */}
                <rect
                  x={left}
                  y={top}
                  width={n.w}
                  height={n.h}
                  rx={9}
                  fill={n.isHub ? "#0f172a" : "#0b1220"}
                  stroke={palette.stroke}
                  strokeWidth={n.isHub ? 2 : 1.5}
                  style={{ filter: `drop-shadow(0 0 8px ${palette.glow})` }}
                />

                {/* Status LED */}
                {(info.health === "active" || info.health === "down") && (
                  <circle
                    cx={left + 13}
                    cy={top + 15}
                    r={4}
                    fill={palette.dot}
                    className="node-ping"
                  />
                )}
                <circle cx={left + 13} cy={top + 15} r={3.6} fill={palette.dot} />

                {/* Node title */}
                <text
                  x={left + 23}
                  y={top + 18.5}
                  className="fill-slate-100 text-[11.5px] font-semibold"
                >
                  {n.title}
                </text>

                {/* Node subtitle */}
                <text
                  x={left + 12}
                  y={top + 34}
                  className="fill-slate-400 text-[9.5px]"
                >
                  {n.subtitle}
                </text>

                {/* Bottom mini badges: MOCK/LIVE + metric */}
                {info.mode && (
                  <g transform={`translate(${left + n.w - 38}, ${top + 8})`}>
                    <rect
                      width="31"
                      height="13"
                      rx="3"
                      fill={
                        info.mode === "mock"
                          ? "rgba(245,158,11,0.18)"
                          : "rgba(16,185,129,0.18)"
                      }
                      stroke={
                        info.mode === "mock"
                          ? "rgba(251,191,36,0.45)"
                          : "rgba(52,211,153,0.45)"
                      }
                      strokeWidth="0.8"
                    />
                    <text
                      x="15.5"
                      y="9.5"
                      textAnchor="middle"
                      className={
                        info.mode === "mock"
                          ? "fill-amber-300 text-[7.5px] font-mono font-semibold uppercase"
                          : "fill-emerald-300 text-[7.5px] font-mono font-semibold uppercase"
                      }
                    >
                      {info.mode}
                    </text>
                  </g>
                )}

                {info.badgeText && (
                  <text
                    x={left + n.w - 9}
                    y={top + n.h - 9}
                    textAnchor="end"
                    className="fill-slate-300 text-[9px] font-mono"
                  >
                    {info.badgeText}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Rich floating inspector tooltip */}
        {focusNode && focusInfo && (
          <div className="pointer-events-none absolute bottom-2 left-2 max-w-[280px] rounded-md border border-slate-700/90 bg-slate-950/95 px-2.5 py-2 text-[11px] shadow-xl backdrop-blur">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-100">
                {NODE_LABELS[focusNode]}
              </span>
              <Badge
                variant={
                  focusInfo.health === "up"
                    ? "ok"
                    : focusInfo.health === "active"
                      ? "info"
                      : focusInfo.health === "stale"
                        ? "warn"
                        : focusInfo.health === "down"
                          ? "danger"
                          : "neutral"
                }
                className="text-[9px] px-1.5 py-0"
              >
                {HEALTH_COLORS[focusInfo.health].label}
              </Badge>
            </div>
            <ul className="mt-1 space-y-0.5 text-[10px] text-slate-400">
              {focusInfo.detailLines.map((line, i) => (
                <li key={i} className="truncate">
                  {line}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
