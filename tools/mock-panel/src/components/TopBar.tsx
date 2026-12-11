import {
  Activity,
  FastForward,
  KeyRound,
  Pause,
  Play,
  Plug,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  StepForward,
  Trash2,
  Unplug,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { PRESET_URLS } from "@/lib/constants";
import type { CoreMockState, Envelope, SessionConfig } from "@/lib/types";
import { cn } from "@/lib/utils";

interface TopBarProps {
  config: SessionConfig;
  onConfigChange: (next: SessionConfig) => void;
  polling: boolean;
  coreConnected: boolean;
  intConnected: boolean;
  lastPollTime: string | null;
  coreState: Envelope<CoreMockState> | null;
  popoverOpen: boolean;
  onPopoverOpenChange: (open: boolean) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onRefreshOnce: () => void;
  onClearKeys: () => void;
  onTogglePause: () => void;
  onStep: (steps: number) => void;
  onToggleAutoFaults: (enabled: boolean) => void;
  onToggleAutoRain: (enabled: boolean) => void;
  onResetBaseline: () => void;
  busy: boolean;
}

export function TopBar({
  config,
  onConfigChange,
  polling,
  coreConnected,
  intConnected,
  lastPollTime,
  coreState,
  popoverOpen,
  onPopoverOpenChange,
  onConnect,
  onDisconnect,
  onRefreshOnce,
  onClearKeys,
  onTogglePause,
  onStep,
  onToggleAutoFaults,
  onToggleAutoRain,
  onResetBaseline,
  busy,
}: TopBarProps) {
  const anyConnected = coreConnected || intConnected;
  const bothConnected = coreConnected && intConnected;
  const coreData = coreState?.data;
  const paused = Boolean(coreData?.paused);
  const tickCount = coreData?.tick_count ?? coreData?.tick;
  const seq = coreState?.meta?.seq;

  const statusText = !anyConnected
    ? polling
      ? "Connecting..."
      : "Disconnected"
    : bothConnected
      ? "Core + Integration"
      : coreConnected
        ? "Core Only"
        : "Integration Only";

  const dotClass = bothConnected
    ? "bg-emerald-500"
    : anyConnected
      ? "bg-amber-500"
      : polling
        ? "bg-foreground animate-pulse"
        : "bg-muted-foreground";

  return (
    <header className="shrink-0 border-b border-border bg-background/95 px-3 py-2 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Brand + Connection Popover */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-secondary text-foreground">
              <Activity className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <h1 className="text-xs font-semibold tracking-tight text-foreground">
                KotaSiaga Ops Console
              </h1>
              <p className="text-[10px] text-muted-foreground hidden sm:block">
                Off-STB Input Controller &amp; Traffic Inspector
              </p>
            </div>
          </div>

          <Separator orientation="vertical" className="h-6 hidden sm:block" />

          <Popover open={popoverOpen} onOpenChange={onPopoverOpenChange}>
            <PopoverTrigger asChild>
              <button
                type="button"
                data-testid="connection-pill"
                className={cn(
                  "flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  anyConnected
                    ? "border-border bg-secondary text-foreground hover:bg-accent"
                    : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                <span className={cn("h-2 w-2 rounded-full", dotClass)} />
                <span>{statusText}</span>
                {lastPollTime && (
                  <span className="font-mono text-[10px] text-muted-foreground hidden md:inline">
                    {lastPollTime}
                  </span>
                )}
                <KeyRound className="h-3 w-3 text-muted-foreground" />
              </button>
            </PopoverTrigger>

            <PopoverContent className="w-[420px] max-w-[92vw]" align="start">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-foreground">
                      Connection &amp; Auth
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Admin keys stay in{" "}
                      <code className="text-foreground">sessionStorage</code> only.
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        onConfigChange({
                          ...config,
                          coreUrl: PRESET_URLS.local.core,
                          intUrl: PRESET_URLS.local.integration,
                        })
                      }
                    >
                      Localhost
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        onConfigChange({
                          ...config,
                          coreUrl: PRESET_URLS.live.core,
                          intUrl: PRESET_URLS.live.integration,
                        })
                      }
                    >
                      Live
                    </Button>
                  </div>
                </div>

                <Separator />

                <div className="grid grid-cols-1 gap-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="cfg-core-url">Core STB API Base URL</Label>
                      <Badge variant={coreConnected ? "ok" : "neutral"}>
                        {coreConnected ? "ONLINE" : "IDLE"}
                      </Badge>
                    </div>
                    <Input
                      id="cfg-core-url"
                      type="url"
                      value={config.coreUrl}
                      placeholder={PRESET_URLS.local.core}
                      autoComplete="off"
                      onChange={(e) =>
                        onConfigChange({ ...config, coreUrl: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cfg-core-key">
                      Core Admin Key (<code className="text-foreground">X-API-Key</code>)
                    </Label>
                    <Input
                      id="cfg-core-key"
                      type="password"
                      value={config.coreKey}
                      placeholder="Stored in sessionStorage only"
                      autoComplete="off"
                      onChange={(e) =>
                        onConfigChange({ ...config, coreKey: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="cfg-int-url">Integration API Base URL</Label>
                      <Badge variant={intConnected ? "ok" : "neutral"}>
                        {intConnected ? "ONLINE" : "IDLE"}
                      </Badge>
                    </div>
                    <Input
                      id="cfg-int-url"
                      type="url"
                      value={config.intUrl}
                      placeholder={PRESET_URLS.local.integration}
                      autoComplete="off"
                      onChange={(e) =>
                        onConfigChange({ ...config, intUrl: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cfg-int-key">
                      Integration Admin Key (
                      <code className="text-foreground">X-API-Key</code>)
                    </Label>
                    <Input
                      id="cfg-int-key"
                      type="password"
                      value={config.intKey}
                      placeholder="Stored in sessionStorage only"
                      autoComplete="off"
                      onChange={(e) =>
                        onConfigChange({ ...config, intKey: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={polling}
                    onClick={onConnect}
                  >
                    <Plug className="h-3.5 w-3.5" />
                    Connect (2s)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!polling}
                    onClick={onDisconnect}
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    Disconnect
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onRefreshOnce}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="ml-auto text-red-400 hover:text-red-300"
                    onClick={onClearKeys}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Keys
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Right: Inline Core Simulator Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant={!coreData ? "neutral" : paused ? "warn" : "ok"}
            className="font-mono"
          >
            {!coreData ? "CORE OFF" : paused ? "PAUSED" : "AUTO"}
          </Badge>
          <span className="rounded border border-border bg-secondary/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
            tick: {tickCount ?? "—"}
          </span>
          <span className="rounded border border-border bg-secondary/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
            seq: {seq ?? "—"}
          </span>

          <Separator orientation="vertical" className="h-5 mx-0.5 hidden md:block" />

          <Button
            type="button"
            size="xs"
            variant={paused ? "success" : "secondary"}
            disabled={busy || !config.coreKey.trim()}
            onClick={onTogglePause}
          >
            {paused ? (
              <>
                <Play className="h-3 w-3" /> Resume
              </>
            ) : (
              <>
                <Pause className="h-3 w-3" /> Pause
              </>
            )}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={busy || !config.coreKey.trim()}
            onClick={() => onStep(1)}
          >
            <StepForward className="h-3 w-3" /> +1
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={busy || !config.coreKey.trim()}
            onClick={() => onStep(5)}
          >
            <FastForward className="h-3 w-3" /> +5
          </Button>

          <Separator orientation="vertical" className="h-5 mx-0.5 hidden md:block" />

          <label className="flex items-center gap-1.5 rounded border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground cursor-pointer">
            <Switch
              checked={Boolean(coreData?.auto_faults)}
              disabled={busy || (!config.coreKey.trim() && !config.intKey.trim())}
              onCheckedChange={onToggleAutoFaults}
            />
            <span>Auto-Faults</span>
          </label>
          <label className="flex items-center gap-1.5 rounded border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground cursor-pointer">
            <Switch
              checked={Boolean(coreData?.auto_rain)}
              disabled={busy || !config.coreKey.trim()}
              onCheckedChange={onToggleAutoRain}
            />
            <span>Auto-Rain</span>
          </label>

          <Button
            type="button"
            size="xs"
            variant="destructive"
            disabled={busy || !config.coreKey.trim()}
            onClick={onResetBaseline}
            title="Reset Core & Integration to calm baseline"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </Button>
        </div>
      </div>

      {!anyConnected && !polling && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-foreground" />
          <span>
            Open <strong className="text-foreground">Connection &amp; Auth</strong> to enter your{" "}
            <code className="text-foreground">X-API-Key</code> and start live polling.
          </span>
        </div>
      )}
    </header>
  );
}
