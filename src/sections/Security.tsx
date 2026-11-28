"use client";

import { useCallback, useEffect, useState } from "react";
import { Gauge as GaugeIcon, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { fmtDateTime, fmtRel } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { SecurityOverview } from "@/lib/types";
import { Badge, Card, EmptyState, ErrorState, SectionHeader, SkeletonRows, Stat } from "@/components/ui";

function detailText(d: unknown): string {
  if (d == null) return "";
  if (typeof d === "string") return d;
  try {
    return JSON.stringify(d);
  } catch {
    return String(d);
  }
}

export default function Security({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<SecurityOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await fetchApi<SecurityOverview>("/api/security/overview"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  usePolling(load, 30_000);

  if (error != null && data == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Security" />
        <ErrorState error={error} onRetry={load} />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader title="Security" subtitle="Devices, sessions, failed logins and audit trail." />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat
          label="Devices"
          value={data?.devices.length ?? "—"}
          hint="paired devices with live sessions"
          icon={<Smartphone className="size-4" aria-hidden />}
        />
        <Stat
          label="Active sessions"
          value={data?.activeSessions ?? "—"}
          hint="unexpired, unrevoked tokens"
          icon={<Lock className="size-4" aria-hidden />}
        />
        <Stat
          label="Failed logins · 24h"
          value={data?.failedLogins24h ?? "—"}
          hint={(data?.failedLogins24h ?? 0) > 0 ? "check the audit trail below" : "no failures recorded"}
          icon={<ShieldCheck className="size-4" aria-hidden />}
        />
        <Stat
          label="Rate limits"
          value={data?.rateLimits.length ?? "—"}
          hint="login, pairing, bootstrap"
          icon={<GaugeIcon className="size-4" aria-hidden />}
        />
      </div>

      <Card title="Rate limits">
        {data == null ? (
          <SkeletonRows rows={3} />
        ) : (
          <ul className="space-y-1">
            {data.rateLimits.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-raised px-3 py-2 text-sm">
                <span className="text-ink">{r.key}</span>
                <span className="text-xs text-muted">
                  max <span className="font-mono text-ink">{r.max}</span> per{" "}
                  <span className="font-mono text-ink">{r.windowSec >= 3600 ? `${r.windowSec / 3600}h` : `${r.windowSec}s`}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Recent audit" subtitle="Latest events written by the server (auth, devices, server admin, automations).">
        {data == null ? (
          <SkeletonRows rows={4} />
        ) : data.lastAudit.length === 0 ? (
          <EmptyState icon={<ShieldCheck className="size-5" aria-hidden />} title="No audit entries yet" hint="Actions like logins, backups and settings changes are recorded here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-4 font-medium">When</th>
                  <th className="py-2 pr-4 font-medium">Actor</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 pr-4 font-medium">Target</th>
                  <th className="py-2 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody>
                {data.lastAudit.map((e) => (
                  <tr key={e.id} className="border-b border-line/60 last:border-b-0">
                    <td className="py-2 pr-4 align-top">
                      <span className="block text-ink" title={fmtDateTime(e.ts)}>{fmtRel(e.ts)}</span>
                    </td>
                    <td className="py-2 pr-4 align-top text-muted">{e.actor}</td>
                    <td className="py-2 pr-4 align-top">
                      <Badge tone={e.action.startsWith("auth") && e.action.includes("failed") ? "rose" : "gray"}>{e.action}</Badge>
                    </td>
                    <td className="py-2 pr-4 align-top font-mono text-xs text-muted">{e.target ?? "—"}</td>
                    <td className="py-2 align-top font-mono text-xs text-muted">{detailText(e.detail) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
