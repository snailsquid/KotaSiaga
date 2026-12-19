import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CloudRain,
  Flame,
  Megaphone,
  Network,
  RotateCcw,
  Terminal,
  Trash2,
  Zap,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  BANDUNG_POINTS,
  CORE_ADAPTERS,
  CORE_SCENARIOS,
  DEMO_BEATS,
  HAZARD_KINDS,
  INT_PARTNERS,
  REPORT_CATEGORIES,
} from "@/lib/constants";
import type {
  ActionLogEntry,
  CoreMockState,
  Envelope,
  IntegrationMockState,
  PartnerMockState,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface InjectorPaneProps {
  coreKeySet: boolean;
  intKeySet: boolean;
  coreState: Envelope<CoreMockState> | null;
  intState: Envelope<IntegrationMockState> | null;
  busy: boolean;
  actionLog: ActionLogEntry[];
  onClearActionLog: () => void;
  onRunBeat: (beatId: string) => void;
  onTriggerScenario: (name: string) => void;
  onUpdatePartner: (payload: {
    partner: string;
    mode?: "live" | "mock";
    down?: boolean;
    latency_ms?: number;
    status_code?: number | null;
  }) => void;
  onRecoverAllPartners: () => void;
  onToggleCoreAdapter: (upstream: string, down: boolean) => void;
  onSetCoreAdapterMode: (upstream: "tourism" | "health", mode: "live" | "mock") => void;
  onRecoverAllCoreAdapters: () => void;
  onApplyWeather: (payload: {
    rain_mm_h: number;
    temperature_offset_c: number;
    storm?: {
      lat: number;
      lon: number;
      peak_mm_h: number;
      radius_m: number;
      duration_s: number;
    };
  }) => void;
  onClearStorm: () => void;
  onInjectReport: (payload: {
    category: string;
    severity: number;
    lat: number;
    lon: number;
    description?: string;
  }) => void;
  onVoteReport: (id: string, vote: "confirm" | "dispute", count: number) => void;
  onInjectDisaster: (payload: {
    kind: string;
    lat: number;
    lon: number;
    duration_s: number;
  }) => void;
  onClearDisaster: (id?: string) => void;
}

const LATENCY_PRESETS = [0, 250, 1000, 5500] as const;

export function InjectorPane({
  coreKeySet,
  intKeySet,
  coreState,
  intState,
  busy,
  actionLog,
  onClearActionLog,
  onRunBeat,
  onTriggerScenario,
  onUpdatePartner,
  onRecoverAllPartners,
  onToggleCoreAdapter,
  onSetCoreAdapterMode,
  onRecoverAllCoreAdapters,
  onApplyWeather,
  onClearStorm,
  onInjectReport,
  onVoteReport,
  onInjectDisaster,
  onClearDisaster,
}: InjectorPaneProps) {
  // Weather form state
  const [rainMmH, setRainMmH] = useState(0);
  const [tempOffset, setTempOffset] = useState("0");
  const [stormEnabled, setStormEnabled] = useState(false);
  const [stormPreset, setStormPreset] = useState("0");
  const [stormLat, setStormLat] = useState(String(BANDUNG_POINTS[0].lat));
  const [stormLon, setStormLon] = useState(String(BANDUNG_POINTS[0].lon));
  const [stormPeak, setStormPeak] = useState("42");
  const [stormRadius, setStormRadius] = useState("2500");
  const [stormDuration, setStormDuration] = useState("300");
  const [lastSyncedRain, setLastSyncedRain] = useState<number | null>(null);

  // Sync weather slider when server changes
  const serverRain = coreState?.data?.weather?.rain_mm_h;
  useEffect(() => {
    if (typeof serverRain === "number" && serverRain !== lastSyncedRain) {
      setRainMmH(serverRain);
      setLastSyncedRain(serverRain);
    }
  }, [serverRain, lastSyncedRain]);

  // Partner latency draft inputs
  const [latencyDraft, setLatencyDraft] = useState<Record<string, string>>({
    tourism: "0",
    health: "0",
    kotasiaga: "0",
  });

  // Report form state
  const [reportCategory, setReportCategory] = useState("flood");
  const [reportSeverity, setReportSeverity] = useState("3");
  const [reportPreset, setReportPreset] = useState("1");
  const [reportLat, setReportLat] = useState(String(BANDUNG_POINTS[1].lat));
  const [reportLon, setReportLon] = useState(String(BANDUNG_POINTS[1].lon));
  const [reportDesc, setReportDesc] = useState("");

  // Disaster form state
  const [disasterKind, setDisasterKind] = useState("flood");
  const [disasterPreset, setDisasterPreset] = useState("2");
  const [disasterLat, setDisasterLat] = useState(String(BANDUNG_POINTS[2].lat));
  const [disasterLon, setDisasterLon] = useState(String(BANDUNG_POINTS[2].lon));
  const [disasterDuration, setDisasterDuration] = useState("300");

  const coreData = coreState?.data;
  const coreDownSet = new Set(coreData?.upstreams_down ?? []);
  const partners = intState?.data?.partners;
  const injectedReports = coreData?.recent_injected_reports ?? [];
  const activeDisasters = coreData?.active_disaster_signals ?? [];
  const weather = coreData?.weather;

  function renderPartnerBadge(p?: PartnerMockState) {
    if (!p) return <Badge variant="neutral">—</Badge>;
    if (p.down) return <Badge variant="danger">DOWN</Badge>;
    if (p.status_code) return <Badge variant="danger">HTTP {p.status_code}</Badge>;
    if (p.stale) return <Badge variant="warn">STALE</Badge>;
    if (p.latency_ms > 0) return <Badge variant="warn">+{p.latency_ms}ms</Badge>;
    return <Badge variant="ok">UP</Badge>;
  }

  function renderModeToggle(
    mode: "live" | "mock" | undefined,
    liveConfigured: boolean | undefined,
    disabled: boolean,
    onChange: (next: "live" | "mock") => void
  ) {
    const canLive = liveConfigured !== false;
    return (
      <div
        className="inline-flex items-center rounded border border-border bg-card p-0.5 font-mono text-[9px] uppercase"
        role="group"
        aria-label="Partner mode"
      >
        {(["mock", "live"] as const).map((m) => {
          const active = mode === m;
          const liveBlocked = m === "live" && !canLive;
          return (
            <button
              key={m}
              type="button"
              disabled={disabled || active || liveBlocked}
              title={
                liveBlocked
                  ? "Partner base URL is not configured in env"
                  : `Switch partner feed to ${m.toUpperCase()}`
              }
              onClick={() => onChange(m)}
              className={cn(
                "rounded-[3px] px-1.5 py-0.5 transition-colors disabled:cursor-not-allowed",
                active
                  ? m === "live"
                    ? "bg-emerald-500/20 text-emerald-300 font-semibold"
                    : "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground disabled:opacity-40"
              )}
            >
              {m}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <section className="flex flex-col min-h-0 h-full rounded-lg border border-border bg-card overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-border bg-background/60 px-3 py-2">
        <div className="flex items-center gap-2">
          <Zap className="h-3.5 w-3.5 text-muted-foreground" />
          <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
            Input Injectors &amp; Fault Controls
          </h2>
        </div>
        <span className="text-[10px] text-muted-foreground">
          Raw inputs only · Real risk &amp; routing
        </span>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-2.5 space-y-2.5">
          <Accordion
            type="multiple"
            defaultValue={["beats", "faults"]}
            className="space-y-2"
          >
            {/* 1. Demo Beats & Scenarios */}
            <AccordionItem value="beats">
              <AccordionTrigger>
                <Zap className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>Demo Beats &amp; Scenarios</span>
                {coreData?.active_scenario && (
                  <Badge variant="neutral" className="ml-1 font-mono text-[10px]">
                    {coreData.active_scenario}
                  </Badge>
                )}
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 xl:grid-cols-3 gap-1.5">
                  {DEMO_BEATS.map((beat) => (
                    <button
                      key={beat.id}
                      type="button"
                      disabled={busy || (!coreKeySet && !intKeySet)}
                      onClick={() => onRunBeat(beat.id)}
                      className={cn(
                        "group flex flex-col items-start rounded-md border p-2 text-left transition-colors disabled:opacity-45",
                        beat.variant === "danger"
                          ? "border-red-500/30 bg-background hover:bg-red-950/30"
                          : beat.variant === "recover"
                            ? "border-emerald-500/30 bg-background hover:bg-emerald-950/25"
                            : "border-border bg-background hover:border-foreground/30 hover:bg-accent/60"
                      )}
                    >
                      <span className="text-[10px] font-mono font-semibold uppercase text-muted-foreground">
                        {beat.label}
                      </span>
                      <span className="text-xs font-semibold text-foreground leading-tight mt-0.5">
                        {beat.title}
                      </span>
                      <span className="text-[10px] text-muted-foreground leading-snug mt-0.5">
                        {beat.subtitle}
                      </span>
                    </button>
                  ))}
                </div>

                <Separator />

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Core Scenario Presets
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {CORE_SCENARIOS.map((sc) => (
                      <Button
                        key={sc}
                        type="button"
                        size="xs"
                        variant="outline"
                        className="font-mono"
                        disabled={busy || !coreKeySet}
                        onClick={() => onTriggerScenario(sc)}
                      >
                        {sc}
                      </Button>
                    ))}
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* 2. Upstream & Partner Faults */}
            <AccordionItem value="faults">
              <AccordionTrigger>
                <Network className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>Upstream &amp; Partner Faults</span>
                {(coreDownSet.size > 0 ||
                  (intState?.data?.upstreams_down?.length ?? 0) > 0) && (
                  <Badge variant="danger" className="ml-1">
                    {coreDownSet.size + (intState?.data?.upstreams_down?.length ?? 0)} down
                  </Badge>
                )}
              </AccordionTrigger>
              <AccordionContent>
                {/* Integration Service Partners */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Integration Service Partners
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={busy || !intKeySet}
                      onClick={onRecoverAllPartners}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Recover All
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {INT_PARTNERS.map(({ id, label }) => {
                      const p = partners?.[id];
                      const isDown = Boolean(p?.down);
                      const statusValue = p?.status_code ? String(p.status_code) : "none";
                      const draftVal = latencyDraft[id] ?? String(p?.latency_ms ?? 0);

                      return (
                        <div
                          key={id}
                          className="rounded-md border border-border bg-background p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate">
                                {label}
                              </span>
                              {renderPartnerBadge(p)}
                              {id === "kotasiaga" ? (
                                p?.mode && (
                                  <Badge variant="neutral" className="font-mono text-[9px] uppercase">
                                    {p.mode}
                                  </Badge>
                                )
                              ) : (
                                renderModeToggle(
                                  p?.mode,
                                  p?.live_configured,
                                  busy || !intKeySet || !p,
                                  (mode) => onUpdatePartner({ partner: id, mode })
                                )
                              )}
                            </div>
                            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                              <span className={isDown ? "text-red-400 font-semibold" : "text-emerald-400"}>
                                {isDown ? "DOWN" : "UP"}
                              </span>
                              <Switch
                                checked={!isDown}
                                disabled={busy || !intKeySet}
                                onCheckedChange={(up) =>
                                  onUpdatePartner({ partner: id, down: !up })
                                }
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {/* Latency presets + input */}
                            <div className="space-y-1">
                              <Label>Latency (ms)</Label>
                              <div className="flex items-center gap-1">
                                <Input
                                  type="number"
                                  min={0}
                                  max={10000}
                                  step={50}
                                  value={draftVal}
                                  onChange={(e) =>
                                    setLatencyDraft((prev) => ({
                                      ...prev,
                                      [id]: e.target.value,
                                    }))
                                  }
                                  className="h-7 font-mono text-[11px]"
                                />
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="secondary"
                                  disabled={busy || !intKeySet}
                                  onClick={() =>
                                    onUpdatePartner({
                                      partner: id,
                                      latency_ms: Math.max(
                                        0,
                                        Math.min(10000, Number(draftVal) || 0)
                                      ),
                                    })
                                  }
                                >
                                  Set
                                </Button>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {LATENCY_PRESETS.map((ms) => (
                                  <button
                                    key={ms}
                                    type="button"
                                    disabled={busy || !intKeySet}
                                    onClick={() => {
                                      setLatencyDraft((prev) => ({
                                        ...prev,
                                        [id]: String(ms),
                                      }));
                                      onUpdatePartner({ partner: id, latency_ms: ms });
                                    }}
                                    className={cn(
                                      "rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors disabled:opacity-45",
                                      p?.latency_ms === ms
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                                    )}
                                  >
                                    {ms === 0 ? "0ms" : ms >= 5000 ? "5.5s (TO)" : `${ms}ms`}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* HTTP 5xx override */}
                            <div className="space-y-1">
                              <Label>HTTP 5xx Override</Label>
                              <Select
                                value={statusValue}
                                disabled={busy || !intKeySet}
                                onValueChange={(v) =>
                                  onUpdatePartner({
                                    partner: id,
                                    status_code: v === "none" ? null : Number(v),
                                  })
                                }
                              >
                                <SelectTrigger className="h-7 text-[11px] font-mono">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">None (normal)</SelectItem>
                                  <SelectItem value="500">500 Internal Error</SelectItem>
                                  <SelectItem value="502">502 Bad Gateway</SelectItem>
                                  <SelectItem value="503">503 Unavailable</SelectItem>
                                </SelectContent>
                              </Select>
                              {p?.last_error && (
                                <p className="text-[10px] font-mono text-red-400 truncate">
                                  last_error: {p.last_error}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <Separator />

                {/* Core Service Adapters */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Core Service Adapters
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={busy || !coreKeySet}
                      onClick={onRecoverAllCoreAdapters}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Recover All
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {CORE_ADAPTERS.map((ad) => {
                      const isDown = coreDownSet.has(ad.id);
                      const partnerId =
                        ad.id === "tourism" || ad.id === "health" ? ad.id : null;
                      const partnerMode = partnerId
                        ? coreData?.partners?.[partnerId]
                        : undefined;
                      return (
                        <div
                          key={ad.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-foreground leading-tight">
                              {ad.label}
                            </div>
                            <div className="text-[10px] text-muted-foreground">{ad.sub}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {partnerId &&
                              renderModeToggle(
                                partnerMode?.mode,
                                partnerMode?.live_configured,
                                busy || !coreKeySet || !partnerMode,
                                (mode) => onSetCoreAdapterMode(partnerId, mode)
                              )}
                            <Badge variant={isDown ? "danger" : "ok"} className="text-[10px]">
                              {isDown ? "DOWN" : "UP"}
                            </Badge>
                            <Switch
                              checked={!isDown}
                              disabled={busy || !coreKeySet}
                              onCheckedChange={(up) => onToggleCoreAdapter(ad.id, !up)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* 3. Weather Injector */}
            <AccordionItem value="weather">
              <AccordionTrigger>
                <CloudRain className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>Weather Injector</span>
                {weather && (
                  <Badge variant="neutral" className="ml-1 font-mono text-[10px]">
                    {weather.rain_mm_h.toFixed(1)} mm/h
                  </Badge>
                )}
              </AccordionTrigger>
              <AccordionContent>
                {/* Live Weather Readout */}
                <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-background p-2 text-[11px]">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Live Rain</div>
                    <div className="font-mono font-semibold text-foreground">
                      {weather ? `${weather.rain_mm_h.toFixed(1)} mm/h` : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Temp Offset</div>
                    <div className="font-mono font-semibold text-foreground">
                      {weather ? `${weather.temperature_offset_c.toFixed(1)} °C` : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Local Storm</div>
                    <div className="font-mono font-semibold text-foreground truncate">
                      {weather?.storm ? `${weather.storm.peak_mm_h} mm/h` : "None"}
                    </div>
                  </div>
                </div>

                {/* Base Rain Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label>Base Rain Intensity</Label>
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {rainMmH.toFixed(1)} mm/h
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={60}
                    step={0.5}
                    value={[rainMmH]}
                    onValueChange={([val]) => setRainMmH(val)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="w-temp-offset">Temp Offset (°C, -10..10)</Label>
                    <Input
                      id="w-temp-offset"
                      type="number"
                      min={-10}
                      max={10}
                      step={0.5}
                      value={tempOffset}
                      onChange={(e) => setTempOffset(e.target.value)}
                    />
                  </div>
                  <label className="flex items-center justify-between rounded-md border border-border bg-background px-2.5 h-8 text-xs text-foreground cursor-pointer">
                    <span>Include Local Storm</span>
                    <Switch
                      checked={stormEnabled}
                      onCheckedChange={setStormEnabled}
                    />
                  </label>
                </div>

                {stormEnabled && (
                  <div className="rounded-md border border-border bg-background/70 p-2.5 space-y-2">
                    <div className="space-y-1">
                      <Label>Bandung Location Preset</Label>
                      <Select
                        value={stormPreset}
                        onValueChange={(idx) => {
                          setStormPreset(idx);
                          const p = BANDUNG_POINTS[Number(idx)];
                          if (p) {
                            setStormLat(String(p.lat));
                            setStormLon(String(p.lon));
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {BANDUNG_POINTS.map((p, idx) => (
                            <SelectItem key={p.name} value={String(idx)}>
                              {p.name} ({p.lat}, {p.lon})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label>Lat</Label>
                        <Input
                          type="number"
                          step={0.0001}
                          value={stormLat}
                          onChange={(e) => setStormLat(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Lon</Label>
                        <Input
                          type="number"
                          step={0.0001}
                          value={stormLon}
                          onChange={(e) => setStormLon(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <Label>Peak (mm/h)</Label>
                        <Input
                          type="number"
                          min={0}
                          max={60}
                          value={stormPeak}
                          onChange={(e) => setStormPeak(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Radius (m)</Label>
                        <Input
                          type="number"
                          min={500}
                          max={10000}
                          step={100}
                          value={stormRadius}
                          onChange={(e) => setStormRadius(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Duration (s)</Label>
                        <Input
                          type="number"
                          min={30}
                          max={3600}
                          step={30}
                          value={stormDuration}
                          onChange={(e) => setStormDuration(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={busy || !coreKeySet}
                    onClick={() =>
                      onApplyWeather({
                        rain_mm_h: rainMmH,
                        temperature_offset_c: Number(tempOffset) || 0,
                        storm: stormEnabled
                          ? {
                              lat: Number(stormLat),
                              lon: Number(stormLon),
                              peak_mm_h: Number(stormPeak) || 40,
                              radius_m: Number(stormRadius) || 2500,
                              duration_s: Number(stormDuration) || 300,
                            }
                          : undefined,
                      })
                    }
                  >
                    Apply Weather
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || !coreKeySet}
                    onClick={onClearStorm}
                  >
                    Clear Storm
                  </Button>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* 4. Citizen Reports */}
            <AccordionItem value="reports">
              <AccordionTrigger>
                <Megaphone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>Citizen Reports</span>
                <Badge variant="neutral" className="ml-1 font-mono text-[10px]">
                  {injectedReports.length} injected
                </Badge>
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Category</Label>
                    <Select value={reportCategory} onValueChange={setReportCategory}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {REPORT_CATEGORIES.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Severity (1–3)</Label>
                    <Select value={reportSeverity} onValueChange={setReportSeverity}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 (Low)</SelectItem>
                        <SelectItem value="2">2 (Medium)</SelectItem>
                        <SelectItem value="3">3 (High)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>Bandung Preset</Label>
                  <Select
                    value={reportPreset}
                    onValueChange={(idx) => {
                      setReportPreset(idx);
                      const p = BANDUNG_POINTS[Number(idx)];
                      if (p) {
                        setReportLat(String(p.lat));
                        setReportLon(String(p.lon));
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BANDUNG_POINTS.map((p, idx) => (
                        <SelectItem key={p.name} value={String(idx)}>
                          {p.name} ({p.lat}, {p.lon})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Lat</Label>
                    <Input
                      type="number"
                      step={0.0001}
                      value={reportLat}
                      onChange={(e) => setReportLat(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Lon</Label>
                    <Input
                      type="number"
                      step={0.0001}
                      value={reportLon}
                      onChange={(e) => setReportLon(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>Description (optional)</Label>
                  <Input
                    type="text"
                    maxLength={500}
                    placeholder="Genangan di jalur utama"
                    value={reportDesc}
                    onChange={(e) => setReportDesc(e.target.value)}
                  />
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  disabled={busy || !coreKeySet}
                  onClick={() =>
                    onInjectReport({
                      category: reportCategory,
                      severity: Number(reportSeverity) || 2,
                      lat: Number(reportLat),
                      lon: Number(reportLon),
                      description: reportDesc.trim() || undefined,
                    })
                  }
                >
                  Inject Waiting Report
                </Button>

                <Separator />

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent Injected Reports
                  </div>
                  {injectedReports.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      No injected reports yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {injectedReports.map((r) => {
                        const waiting = r.status === "waiting";
                        return (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-2"
                          >
                            <div className="min-w-0 text-[11px]">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-semibold text-foreground">
                                  {r.id}
                                </span>
                                <span className="text-muted-foreground">
                                  {r.category} (sev {r.severity})
                                </span>
                                <Badge
                                  variant={
                                    r.status === "verified"
                                      ? "ok"
                                      : r.status === "expired"
                                        ? "neutral"
                                        : "warn"
                                  }
                                >
                                  {r.status}
                                </Badge>
                              </div>
                              <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                                confirm:{r.confirm_count} · dispute:{r.dispute_count} · (
                                {r.lat.toFixed(4)}, {r.lon.toFixed(4)})
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={busy || !waiting}
                                onClick={() => onVoteReport(r.id, "confirm", 1)}
                              >
                                +1 Confirm
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="default"
                                disabled={busy || !waiting}
                                onClick={() => onVoteReport(r.id, "confirm", 20)}
                              >
                                Verify
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="destructive"
                                disabled={busy || !waiting}
                                onClick={() => onVoteReport(r.id, "dispute", 1)}
                              >
                                +1 Dispute
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* 5. Disasters / Hazards */}
            <AccordionItem value="disasters">
              <AccordionTrigger>
                <Flame className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>Disasters / Hazards</span>
                {activeDisasters.length > 0 && (
                  <Badge variant="danger" className="ml-1 font-mono text-[10px]">
                    {activeDisasters.length} active
                  </Badge>
                )}
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Hazard Kind</Label>
                    <Select value={disasterKind} onValueChange={setDisasterKind}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {HAZARD_KINDS.map((k) => (
                          <SelectItem key={k.value} value={k.value}>
                            {k.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Duration (s, 30–3600)</Label>
                    <Input
                      type="number"
                      min={30}
                      max={3600}
                      step={30}
                      value={disasterDuration}
                      onChange={(e) => setDisasterDuration(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>Bandung Preset</Label>
                  <Select
                    value={disasterPreset}
                    onValueChange={(idx) => {
                      setDisasterPreset(idx);
                      const p = BANDUNG_POINTS[Number(idx)];
                      if (p) {
                        setDisasterLat(String(p.lat));
                        setDisasterLon(String(p.lon));
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BANDUNG_POINTS.map((p, idx) => (
                        <SelectItem key={p.name} value={String(idx)}>
                          {p.name} ({p.lat}, {p.lon})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Lat</Label>
                    <Input
                      type="number"
                      step={0.0001}
                      value={disasterLat}
                      onChange={(e) => setDisasterLat(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Lon</Label>
                    <Input
                      type="number"
                      step={0.0001}
                      value={disasterLon}
                      onChange={(e) => setDisasterLon(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={busy || !coreKeySet}
                    onClick={() =>
                      onInjectDisaster({
                        kind: disasterKind,
                        lat: Number(disasterLat),
                        lon: Number(disasterLon),
                        duration_s: Number(disasterDuration) || 300,
                      })
                    }
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Inject Hazard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || !coreKeySet}
                    onClick={() => onClearDisaster(undefined)}
                  >
                    Clear All
                  </Button>
                </div>

                <Separator />

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Active Disaster Signals
                  </div>
                  {activeDisasters.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      No active disaster signals.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {activeDisasters.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-foreground">
                              {d.id}
                            </span>{" "}
                            <Badge variant="danger" className="ml-1 text-[10px]">
                              {d.type}
                            </Badge>
                            <div className="font-mono text-[10px] text-muted-foreground mt-0.5">
                              ({d.lat.toFixed(4)}, {d.lon.toFixed(4)})
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant="destructive"
                            disabled={busy || !coreKeySet}
                            onClick={() => onClearDisaster(d.id)}
                          >
                            Clear
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </ScrollArea>

      {/* Compact Action Log Strip */}
      <div className="shrink-0 border-t border-border bg-background/80 px-3 py-1.5">
        <div className="flex items-center justify-between mb-1">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Terminal className="h-3 w-3 text-muted-foreground" />
            Action Log ({actionLog.length})
          </span>
          {actionLog.length > 0 && (
            <button
              type="button"
              onClick={onClearActionLog}
              className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
            >
              <Trash2 className="h-2.5 w-2.5" /> Clear
            </button>
          )}
        </div>
        <div className="max-h-20 overflow-y-auto space-y-0.5 font-mono text-[10px]">
          {actionLog.length === 0 ? (
            <div className="text-muted-foreground/70">Ready — no actions run yet.</div>
          ) : (
            actionLog.slice(0, 12).map((entry) => (
              <div
                key={entry.id}
                className={cn(
                  "truncate",
                  entry.level === "ok"
                    ? "text-foreground"
                    : entry.level === "err"
                      ? "text-red-400"
                      : "text-muted-foreground"
                )}
              >
                <span className="text-muted-foreground">[{entry.ts}]</span> {entry.message}
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
