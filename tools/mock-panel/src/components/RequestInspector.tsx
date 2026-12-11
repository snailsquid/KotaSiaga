import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  EyeOff,
  Filter,
  Pause,
  Pin,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  formatTimeMs,
  isMockPollingPath,
  isRequestError,
  matchesTopologyNode,
  statusTone,
} from "@/lib/api";
import { NODE_LABELS } from "@/lib/constants";
import type { TopologyNodeId, UnifiedRequestItem } from "@/lib/types";
import { cn } from "@/lib/utils";

interface RequestInspectorProps {
  requests: UnifiedRequestItem[];
  hoveredNode: TopologyNodeId | null;
  pinnedNode: TopologyNodeId | null;
  onClearPin: () => void;
  pausedStream: boolean;
  onTogglePauseStream: () => void;
  onClearStream: () => void;
}

type DirectionFilter = "all" | "in" | "out";

export function RequestInspector({
  requests,
  hoveredNode,
  pinnedNode,
  onClearPin,
  pausedStream,
  onTogglePauseStream,
  onClearStream,
}: RequestInspectorProps) {
  const [dirFilter, setDirFilter] = useState<DirectionFilter>("all");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [hideMockPolling, setHideMockPolling] = useState(true);

  const activeNode = hoveredNode ?? pinnedNode;
  const isHoverPreview = Boolean(hoveredNode && hoveredNode !== pinnedNode);

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (hideMockPolling && isMockPollingPath(r.path)) return false;
      if (dirFilter !== "all" && r.direction !== dirFilter) return false;
      if (errorsOnly && !isRequestError(r.status)) return false;
      if (activeNode && !matchesTopologyNode(r, activeNode)) return false;
      return true;
    });
  }, [requests, hideMockPolling, dirFilter, errorsOnly, activeNode]);

  return (
    <section className="flex flex-col min-h-0 h-full rounded-lg border border-slate-800/90 bg-slate-900/75 overflow-hidden">
      {/* Header & Filter Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/60 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-200">
            Live Traffic Inspector
          </h2>
          <Badge variant="neutral" className="font-mono">
            {filtered.length}
            {filtered.length !== requests.length ? ` / ${requests.length}` : ""}
          </Badge>

          {activeNode && (
            <Badge
              variant={isHoverPreview ? "info" : "violet"}
              className="gap-1 max-w-[220px]"
            >
              {isHoverPreview ? (
                <Filter className="h-2.5 w-2.5 shrink-0" />
              ) : (
                <Pin className="h-2.5 w-2.5 shrink-0" />
              )}
              <span className="truncate">
                {isHoverPreview ? "Hover: " : "Pinned: "}
                {NODE_LABELS[activeNode]}
              </span>
              {!isHoverPreview && (
                <button
                  type="button"
                  onClick={onClearPin}
                  className="ml-0.5 rounded-full hover:bg-violet-400/20 p-0.5"
                  aria-label="Clear pinned topology filter"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </Badge>
          )}
        </div>

        {/* Quick filters */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
            {(["all", "in", "out"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirFilter(d)}
                className={cn(
                  "rounded px-2 py-0.5 text-[10px] font-medium uppercase transition-colors",
                  dirFilter === d
                    ? "bg-sky-500/25 text-sky-200"
                    : "text-slate-400 hover:text-slate-200"
                )}
              >
                {d}
              </button>
            ))}
          </div>

          <Button
            type="button"
            size="xs"
            variant={errorsOnly ? "destructive" : "outline"}
            onClick={() => setErrorsOnly((v) => !v)}
          >
            Errors
          </Button>
          <Button
            type="button"
            size="xs"
            variant={hideMockPolling ? "secondary" : "outline"}
            onClick={() => setHideMockPolling((v) => !v)}
            title="Hide /_mock/* polling requests"
          >
            <EyeOff className="h-3 w-3" />
            Hide /_mock/*
          </Button>
          <Button
            type="button"
            size="xs"
            variant={pausedStream ? "default" : "outline"}
            onClick={onTogglePauseStream}
            title={pausedStream ? "Resume stream updates" : "Freeze stream view"}
          >
            {pausedStream ? (
              <Play className="h-3 w-3" />
            ) : (
              <Pause className="h-3 w-3" />
            )}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={onClearStream}
            title="Clear current view"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Table Header */}
      <div className="shrink-0 grid grid-cols-[78px_52px_68px_92px_minmax(0,1fr)_70px_52px_52px] gap-1.5 border-b border-slate-800/80 bg-slate-950/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        <span>Time</span>
        <span>Dir</span>
        <span>Svc</span>
        <span>Peer</span>
        <span>Method &amp; Path</span>
        <span>Status</span>
        <span className="text-right">Latency</span>
        <span className="text-right">Mode</span>
      </div>

      {/* Request rows */}
      <ScrollArea className="flex-1 min-h-0">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 px-4 text-center text-xs text-slate-500">
            <p>
              {requests.length === 0
                ? "No traffic captured yet. Connect with admin keys or trigger a demo beat."
                : "No requests match the active filters."}
            </p>
            {hideMockPolling && requests.length > 0 && (
              <button
                type="button"
                onClick={() => setHideMockPolling(false)}
                className="mt-1.5 text-[11px] text-sky-400 hover:underline"
              >
                Show /_mock/* polling ({requests.length} total)
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-800/50 font-mono text-[11px]">
            {filtered.map((item) => {
              const tone = statusTone(item.status);
              const statusVariant =
                tone === "ok" ? "ok" : tone === "warn" ? "warn" : "danger";
              const slow = item.ms >= 300;
              return (
                <div
                  key={item.uid}
                  className={cn(
                    "grid grid-cols-[78px_52px_68px_92px_minmax(0,1fr)_70px_52px_52px] items-center gap-1.5 px-3 py-1 hover:bg-slate-800/40 transition-colors",
                    tone === "error" && "bg-rose-950/20"
                  )}
                >
                  <span className="text-slate-400 tabular-nums">
                    {formatTimeMs(item.at)}
                  </span>

                  <span>
                    {item.direction === "in" ? (
                      <span className="inline-flex items-center gap-0.5 text-sky-300 font-semibold">
                        <ArrowDownLeft className="h-3 w-3" />
                        IN
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-violet-300 font-semibold">
                        <ArrowUpRight className="h-3 w-3" />
                        OUT
                      </span>
                    )}
                  </span>

                  <span>
                    <span
                      className={cn(
                        "inline-block rounded px-1.5 py-0.5 text-[10px] font-medium",
                        item.service === "core"
                          ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                          : "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                      )}
                    >
                      {item.service === "integration" ? "int" : "core"}
                    </span>
                  </span>

                  <span
                    className="truncate text-slate-200"
                    title={item.peer}
                  >
                    {item.peer}
                  </span>

                  <span className="truncate text-slate-300" title={`${item.method} ${item.path}`}>
                    <span className="text-slate-500 mr-1.5">{item.method}</span>
                    <span>{item.path}</span>
                  </span>

                  <span className="flex items-center gap-1">
                    <Badge
                      variant={statusVariant}
                      className="px-1.5 py-0 text-[10px] font-mono"
                    >
                      {item.status}
                    </Badge>
                    {item.attempt > 1 && (
                      <span className="text-[9px] text-amber-300">
                        #{item.attempt}
                      </span>
                    )}
                  </span>

                  <span
                    className={cn(
                      "text-right tabular-nums",
                      slow ? "text-amber-300 font-semibold" : "text-slate-400"
                    )}
                  >
                    {item.ms}ms
                  </span>

                  <span className="text-right">
                    <span
                      className={cn(
                        "text-[9px] uppercase tracking-wide",
                        item.mode === "mock" ? "text-amber-400/90" : "text-emerald-400/90"
                      )}
                    >
                      {item.mode}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </section>
  );
}
