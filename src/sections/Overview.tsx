"use client";
import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowUpRight, Bell, Bot, CheckCircle2, Clock, MessageSquare, Phone, Radio } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { colorFor, fmtRel, fmtUptime, initialsOf } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { FrameSubscribe, MausFrame, MausNotification, OverviewRes } from "@/lib/types";
import { Badge, Button, Card, EmptyState, ErrorState, Progress, SectionHeader, Skeleton, SkeletonRows, Stat } from "@/components/ui";
import StatusDot from "@/components/StatusDot";

export default function Overview({
  refreshKey,
  subscribe,
  onOpenConversation,
}: {
  refreshKey: number;
  subscribe: FrameSubscribe;
  onOpenConversation: (threadId: string) => void;
}) {
  const [data, setData] = useState<OverviewRes | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 10s tick so relative staleness renders fresh without impure calls mid-render
  const [nowMs, setNowMs] = useState(() => 0);
  useEffect(() => {
    setNowMs(Date.now());
    const iv = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(iv);
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await fetchApi<OverviewRes>("/api/overview"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  usePolling(load, 15_000);

  useEffect(
    () =>
      subscribe((f: MausFrame) => {
        if (f.type === "presence" || f.type === "notification" || f.type === "call") void load();
      }),
    [subscribe, load],
  );

  if (error != null && data == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Overview" />
        <ErrorState error={error} onRetry={load} />
      </div>
    );
  }

  if (data == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Overview" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat label="Agents" value={<Skeleton className="h-8 w-16" />} />
          <Stat label="Active tasks" value={<Skeleton className="h-8 w-16" />} />
          <Stat label="Unread" value={<Skeleton className="h-8 w-16" />} />
          <Stat label="API load" value={<Skeleton className="h-8 w-16" />} />
        </div>
        <Card title="Server">
          <SkeletonRows rows={4} />
        </Card>
      </div>
    );
  }

  const s = data.server;
  const unread = data.unreadNotifications ?? data.notifications.filter((n) => !n.read).length;
    const ombStale = s.omb.lastEventAt != null ? nowMs - s.omb.lastEventAt : null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Overview"
        subtitle="Live snapshot of your MAUS server, agents and conversations."
        actions={<Button size="sm" variant="outline" onClick={load}><Activity className="size-3.5" aria-hidden />Reload</Button>}
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat
          label="Agents"
          value={data.agents.total}
          hint={`${data.agents.online} online`}
          icon={<Bot className="size-4" aria-hidden />}
        />
        <Stat
          label="Active tasks"
          value={data.tasks.active}
          hint="agents currently busy"
          icon={<Clock className="size-4" aria-hidden />}
        />
        <Stat
          label="Unread notifications"
          value={unread}
          hint={unread > 0 ? "needs attention" : "all clear"}
          icon={<Bell className="size-4" aria-hidden />}
        />
        <Stat
          label="API load"
          value={s.api ? `${s.api.rps} rps` : "—"}
          hint={s.api ? `p50 ${Math.round(s.api.p50Ms)}ms · p95 ${Math.round(s.api.p95Ms)}ms` : undefined}
          icon={<Activity className="size-4" aria-hidden />}
        />
      </div>

      <Card title="Server status" subtitle={s.version ? `backend ${s.version}` : undefined}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <Progress value={s.cpu.percent} label={`CPU · ${s.cpu.cores} cores`} />
            <Progress
              value={s.memory.percent}
              label={`Memory · ${Math.round(s.memory.usedMb)} / ${Math.round(s.memory.totalMb)} MB`}
            />
            {s.disk != null && (
              <Progress
                value={s.disk.percent}
                label={`Disk · ${Math.round(s.disk.usedGb)} / ${Math.round(s.disk.totalGb)} GB`}
              />
            )}
          </div>
          <div className="space-y-2 self-center">
            <div className="flex items-center gap-2 text-sm">
              <StatusDot tone={s.omb.connected ? "ok" : "down"} pulse={!s.omb.connected} />
              <span className="text-ink">OpenMausBot {s.omb.connected ? "connected" : "disconnected"}</span>
              {ombStale != null && <span className="text-xs text-muted">· last event {fmtRel(s.omb.lastEventAt)}</span>}
            </div>
            <div className="flex items-center gap-2 text-sm">
              <StatusDot tone={s.db?.ok ? "ok" : "down"} />
              <span className="text-ink">Database {s.db?.ok ? "healthy" : "unreachable"}</span>
              {s.db?.latencyMs != null && <span className="text-xs text-muted">· {Math.round(s.db.latencyMs)}ms</span>}
            </div>
            <div className="flex items-center gap-2 text-sm">
              <StatusDot tone={s.livekit?.configured ? "ok" : "idle"} />
              <span className="text-ink">LiveKit {s.livekit?.configured ? "configured" : "not configured"}</span>
            </div>
            <p className="pt-1 text-xs text-muted">
              Uptime {fmtUptime(s.uptimeSec)}
              {s.omb.url != null ? ` · OMB ${s.omb.url}` : ""}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Recent conversations"
          right={
            <span className="text-xs text-muted">
              {data.recentConversations.length > 0 ? `${data.recentConversations.length}` : ""}
            </span>
          }
        >
          {data.recentConversations.length === 0 ? (
            <EmptyState icon={<MessageSquare className="size-5" aria-hidden />} title="No conversations yet" hint="Agent threads appear here once there is activity." />
          ) : (
            <ul className="space-y-1">
              {data.recentConversations.map((c) => (
                <li key={c.threadId}>
                  <button
                    type="button"
                    onClick={() => onOpenConversation(c.threadId)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-raised"
                  >
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-onmint"
                      style={{ backgroundColor: colorFor(c.agentId) }}
                    >
                      {initialsOf(c.agentName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink">{c.title || c.agentName || "Untitled"}</span>
                        {c.unread ? <span className="size-2 shrink-0 rounded-full bg-mint" aria-label="unread" /> : null}
                      </span>
                      <span className="block truncate text-xs text-muted">{c.preview ?? c.lastMessagePreview ?? ""}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                      {fmtRel(c.updatedAt)}
                      <ArrowUpRight className="size-3.5" aria-hidden />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent calls">
          {data.recentCalls.length === 0 ? (
            <EmptyState icon={<Phone className="size-5" aria-hidden />} title="No calls yet" hint="Voice calls (incoming or outgoing) show up here." />
          ) : (
            <ul className="space-y-1">
              {data.recentCalls.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-onmint"
                    style={{ backgroundColor: colorFor(c.agentId) }}
                  >
                    {initialsOf(c.agentName)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{c.agentName ?? "Unknown agent"}</span>
                    <span className="text-xs text-muted">
                      {c.direction} · {c.mode} · {fmtRel(c.startedAt)}
                    </span>
                  </span>
                  <Badge
                    tone={c.status === "active" ? "mint" : c.status === "ringing" ? "amber" : c.status === "ended" ? "gray" : "rose"}
                    pulse={c.status === "active" || c.status === "ringing"}
                  >
                    {c.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card
        title="Latest notifications"
        right={<span className="flex items-center gap-1.5 text-xs text-muted"><Radio className="size-3.5" aria-hidden />unread first</span>}
      >
        {data.notifications.length === 0 ? (
          <EmptyState icon={<Bell className="size-5" aria-hidden />} title="Nothing so far" hint="Notifications from agents and the server collect here." />
        ) : (
          <ul className="max-h-96 space-y-1 overflow-y-auto pr-1">
            {data.notifications.slice(0, 12).map((n: MausNotification) => (
              <li key={n.id} className="flex items-start gap-3 rounded-lg px-2 py-2">
                {n.read ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                ) : (
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-mint" aria-label="unread" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{n.title}</p>
                  {n.body != null && <p className="truncate text-xs text-muted">{n.body}</p>}
                </div>
                <span className="shrink-0 text-xs text-muted">{fmtRel(n.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
