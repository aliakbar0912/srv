"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, HeartPulse, RefreshCw, RotateCcw } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchApi } from "@/lib/auth";
import { fmtUptime } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { EnvRes, HealthCheckRes, MetricsRes, ServiceStatus, ServerStatus } from "@/lib/types";
import { Badge, Button, Card, ErrorState, SectionHeader, SkeletonRows } from "@/components/ui";
import Gauge from "@/components/Gauge";
import StatusDot, { type DotTone } from "@/components/StatusDot";

const SERVICE_TONE: Record<string, DotTone> = { ok: "ok", degraded: "warn", down: "down" };

function toPoint(t: { ts: number; cpuPercent: number; memUsedMb: number; memTotalMb: number }) {
  return {
    time: new Date(t.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    cpu: t.cpuPercent,
    mem: t.memTotalMb > 0 ? Math.round((t.memUsedMb / t.memTotalMb) * 1000) / 10 : 0,
  };
}

export default function ServerSection({ refreshKey }: { refreshKey: number }) {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<MetricsRes | null>(null);
  const [health, setHealth] = useState<HealthCheckRes | null>(null);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [restartMsg, setRestartMsg] = useState<string | null>(null);
  const [restartBusy, setRestartBusy] = useState<string | null>(null);
  const [env, setEnv] = useState<EnvRes | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setStatus(await fetchApi<ServerStatus>("/api/server/status"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadMetrics = useCallback(async () => {
    try {
      setMetrics(await fetchApi<MetricsRes>("/api/server/metrics?range=1h"));
    } catch {
      /* chart is supplementary */
    }
  }, []);

  const loadEnv = useCallback(async () => {
    try {
      setEnv(await fetchApi<EnvRes>("/api/server/env"));
    } catch {
      /* env card is supplementary */
    }
  }, []);

  useEffect(() => {
    void load();
    void loadMetrics();
    void loadEnv();
  }, [load, loadMetrics, loadEnv, refreshKey]);

  usePolling(load, 5_000);
  usePolling(loadMetrics, 60_000);

  const runHealth = async () => {
    setHealthBusy(true);
    setHealthError(null);
    try {
      setHealth(await fetchApi<HealthCheckRes>("/api/server/health-check", { method: "POST" }));
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const restart = async (service: string) => {
    setRestartBusy(service);
    setRestartMsg(null);
    try {
      await fetchApi<{ ok: true }>(`/api/server/restart/${encodeURIComponent(service)}`, { method: "POST" });
      setRestartMsg(`${service}: restart done.`);
      void load();
    } catch (err) {
      // honest failure: the backend refuses non-voice restarts on purpose
      setRestartMsg(err instanceof Error ? `${service}: ${err.message}` : `${service}: restart failed`);
    } finally {
      setRestartBusy(null);
    }
  };

  if (error != null && status == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Server" />
        <ErrorState error={error} onRetry={load} />
      </div>
    );
  }

  const s = status;
  const series = (metrics?.series ?? []).map(toPoint);

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Server"
        subtitle="Live process metrics (5s polling), services and administrative actions."
        actions={
          <Button size="sm" variant="outline" onClick={() => void runHealth()} loading={healthBusy}>
            <HeartPulse className="size-4" aria-hidden />
            Run health check
          </Button>
        }
      />

      <Card title="Resources" subtitle={s?.uptimeSec != null ? `uptime ${fmtUptime(s.uptimeSec)}` : undefined}>
        {s == null ? (
          <SkeletonRows rows={3} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
            <div className="flex flex-wrap items-center justify-center gap-6">
              <Gauge value={s.cpu.percent} label="CPU" sub={`${s.cpu.cores} cores`} />
              <Gauge value={s.memory.percent} label="Memory" sub={`${Math.round(s.memory.usedMb)} / ${Math.round(s.memory.totalMb)} MB`} />
              {s.disk != null && <Gauge value={s.disk.percent} label="Disk" sub={`${Math.round(s.disk.usedGb)} / ${Math.round(s.disk.totalGb)} GB`} />}
            </div>
            <div className="self-center space-y-1 text-sm">
              {s.api != null && (
                <>
                  <p className="text-muted">
                    API p50 <span className="font-mono text-ink">{Math.round(s.api.p50Ms)}ms</span> · p95{" "}
                    <span className="font-mono text-ink">{Math.round(s.api.p95Ms)}ms</span> ·{" "}
                    <span className="font-mono text-ink">{s.api.rps} rps</span>
                    {s.api.errors > 0 ? ` · ${s.api.errors} 5xx` : ""}
                  </p>
                  <p className="text-xs text-muted">
                    {fmtUptime(s.uptimeSec)} uptime · metrics refresh every 5 seconds while this page is visible.
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </Card>

      {series.length > 1 && (
        <Card title="Last hour" subtitle="CPU and memory percentage, 15s cadence from the server ring buffer.">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="cpuFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--maus-mint)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--maus-mint)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="memFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--maus-amber)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--maus-amber)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--maus-line)" strokeDasharray="3 3" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: "var(--maus-muted)" }} tickLine={false} axisLine={{ stroke: "var(--maus-line)" }} minTickGap={40} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--maus-muted)" }} tickLine={false} axisLine={false} unit="%" />
                <Tooltip
                  contentStyle={{ background: "var(--maus-surface)", border: "1px solid var(--maus-line)", borderRadius: 10, fontSize: 12 }}
                  labelStyle={{ color: "var(--maus-muted)" }}
                />
                <Area type="monotone" dataKey="cpu" name="CPU %" stroke="var(--maus-mint)" fill="url(#cpuFill)" strokeWidth={1.5} dot={false} />
                <Area type="monotone" dataKey="mem" name="MEM %" stroke="var(--maus-amber)" fill="url(#memFill)" strokeWidth={1.5} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <Card title="Services" subtitle="Dots reflect the live status from /api/server/status.">
        {s?.services == null ? (
          <SkeletonRows rows={3} />
        ) : (
          <ul className="space-y-1">
            {s.services.map((svc: ServiceStatus) => (
              <li key={svc.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-raised px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2.5">
                  <StatusDot tone={SERVICE_TONE[svc.status] ?? "idle"} pulse={svc.status === "down"} />
                  <span className="text-sm font-medium text-ink">{svc.name}</span>
                  <Badge tone={svc.status === "ok" ? "mint" : svc.status === "degraded" ? "amber" : "rose"}>{svc.status}</Badge>
                </span>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 max-w-[16rem] truncate text-xs text-muted" title={svc.detail}>{svc.detail ?? ""}</span>
                  <Button size="sm" variant="subtle" loading={restartBusy === svc.name} onClick={() => void restart(svc.name)}>
                    <RotateCcw className="size-3.5" aria-hidden />
                    Restart
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">
          Process restarts belong to Docker/systemd policies — only the in-process voice bridge restarts here; other services
          return the backend&apos;s not_supported message verbatim.
        </p>
        {restartMsg != null && <p className="mt-2 rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink">{restartMsg}</p>}
      </Card>

      {health != null && (
        <Card title="Health check" subtitle={`completed in ${health.totalMs}ms`}>
          <ul className="space-y-1">
            {health.results.map((r) => (
              <li key={r.name} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-raised px-3 py-2">
                <span className="flex items-center gap-2.5">
                  <StatusDot tone={r.ok ? "ok" : "down"} />
                  <span className="text-sm text-ink">{r.name}</span>
                </span>
                <span className="text-xs text-muted">
                  {r.latencyMs != null ? `${r.latencyMs}ms` : ""}
                  {r.detail != null ? ` ${r.detail}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {healthError != null && <ErrorState error={healthError} onRetry={() => void runHealth()} />}

      <Card
        title="Environment flags"
        subtitle="Key presence only — the API never returns secret values."
        right={<Activity className="size-4 text-muted" aria-hidden />}
      >
        {env == null ? (
          <SkeletonRows rows={4} />
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {Object.entries(env.set).map(([k, v]) => {
              const isStr = typeof v === "string";
              const set = isStr ? v.length > 0 : Boolean(v);
              return (
                <li key={k} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-raised px-3 py-2">
                  <span className="truncate font-mono text-xs text-ink">{k}</span>
                  {isStr && set ? (
                    <span className="truncate text-[11px] text-muted" title={String(v)}>{String(v)}</span>
                  ) : (
                    <Badge tone={set ? "mint" : "gray"}>{set ? "set" : "not set"}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
          <RefreshCw className="size-3" aria-hidden />
          Full guidance per key lives in the API Config section.
        </p>
      </Card>
    </div>
  );
}
