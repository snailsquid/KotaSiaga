import { PRESET_URLS, STORE_KEYS } from "./constants";
import type {
  MockRequestEntry,
  ServiceTarget,
  SessionConfig,
  TopologyNodeId,
} from "./types";

export function trimUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function loadSessionConfig(): SessionConfig {
  const sameOriginInt =
    typeof window !== "undefined" &&
    window.location.protocol.startsWith("http") &&
    (window.location.pathname.startsWith("/_demo") ||
      window.location.pathname.startsWith("/mock-panel"))
      ? `${window.location.origin}/api`
      : PRESET_URLS.local.integration;

  return {
    coreUrl: sessionStorage.getItem(STORE_KEYS.coreUrl) || PRESET_URLS.local.core,
    coreKey: sessionStorage.getItem(STORE_KEYS.coreKey) || "",
    intUrl: sessionStorage.getItem(STORE_KEYS.intUrl) || sameOriginInt,
    intKey: sessionStorage.getItem(STORE_KEYS.intKey) || "",
  };
}

export function saveSessionConfig(cfg: SessionConfig): void {
  sessionStorage.setItem(STORE_KEYS.coreUrl, trimUrl(cfg.coreUrl));
  sessionStorage.setItem(STORE_KEYS.coreKey, cfg.coreKey.trim());
  sessionStorage.setItem(STORE_KEYS.intUrl, trimUrl(cfg.intUrl));
  sessionStorage.setItem(STORE_KEYS.intKey, cfg.intKey.trim());
}

export function clearSessionKeys(): void {
  sessionStorage.removeItem(STORE_KEYS.coreKey);
  sessionStorage.removeItem(STORE_KEYS.intKey);
}

export async function apiRequest<T>(
  cfg: SessionConfig,
  target: ServiceTarget,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
  requireKey = true
): Promise<{ status: number; json: T }> {
  const base = trimUrl(target === "core" ? cfg.coreUrl : cfg.intUrl);
  const key = (target === "core" ? cfg.coreKey : cfg.intKey).trim();
  if (!base) {
    throw new Error(`${target} base URL is empty`);
  }
  if (requireKey && !key) {
    throw new Error(`${target} admin key is empty`);
  }
  const headers: Record<string, string> = {};
  if (requireKey && key) {
    headers["X-API-Key"] = key;
  }
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const res = await fetch(`${base}${path}`, init);
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg =
      (json as { error?: { message?: string } } | null)?.error?.message ||
      `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return { status: res.status, json: json as T };
}

export function isRequestError(status: string): boolean {
  const n = Number(status);
  if (!Number.isNaN(n)) {
    return n >= 400;
  }
  return status !== "ok";
}

export function statusTone(status: string): "ok" | "warn" | "error" {
  const n = Number(status);
  if (!Number.isNaN(n)) {
    if (n >= 200 && n < 300) return "ok";
    if (n >= 400 && n < 500) return "warn";
    return "error";
  }
  return "error";
}

export function isMockPollingPath(path: string): boolean {
  return (
    path.startsWith("/api/_mock/") ||
    path.startsWith("/_mock/") ||
    path.startsWith("/_demo") ||
    path === "/mock-panel"
  );
}

export function matchesTopologyNode(
  entry: MockRequestEntry,
  node: TopologyNodeId
): boolean {
  switch (node) {
    case "client":
      return entry.service === "integration" && entry.direction === "in";
    case "integration":
      return (
        entry.service === "integration" ||
        (entry.service === "core" && entry.peer === "integration")
      );
    case "core":
      return (
        entry.service === "core" ||
        (entry.service === "integration" && entry.peer === "kotasiaga")
      );
    case "tourism":
      return entry.peer === "tourism";
    case "health":
      return entry.peer === "health";
    case "open_meteo":
      return entry.peer === "open_meteo";
    case "petabencana":
      return entry.peer === "petabencana";
    case "osrm":
      return entry.peer === "osrm";
  }
}

export function formatTimeMs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 23);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}
