"use client";

import { useCallback, useEffect, useState } from "react";
import { BellOff, CheckCheck, Smartphone, Trash2 } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { fmtDateTime, fmtRel } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { Device, FrameSubscribe, MausFrame, MausNotification, PushStatus } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  SectionHeader,
  SkeletonRows,
} from "@/components/ui";
import StatusDot from "@/components/StatusDot";

export default function Notifications({ refreshKey, subscribe }: { refreshKey: number; subscribe: FrameSubscribe }) {
  const [items, setItems] = useState<MausNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [revokeId, setRevokeId] = useState<Device | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await fetchApi<MausNotification[]>("/api/notifications?limit=100"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadPush = useCallback(async () => {
    try {
      setPush(await fetchApi<PushStatus>("/api/push/status"));
    } catch {
      setPush(null);
    }
  }, []);

  const loadDevices = useCallback(async () => {
    try {
      setDevicesError(null);
      setDevices(await fetchApi<Device[]>("/api/devices"));
    } catch (err) {
      setDevicesError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
    void loadPush();
    void loadDevices();
  }, [load, loadPush, loadDevices, refreshKey]);

  usePolling(load, 20_000);

  useEffect(
    () =>
      subscribe((f: MausFrame) => {
        if (f.type === "notification") void load();
      }),
    [subscribe, load],
  );

  const markRead = async (ids?: string[]) => {
    if (ids == null) setMarkingAll(true);
    try {
      await fetchApi<{ ok: true }>("/api/notifications/read", {
        method: "POST",
        json: ids != null ? { ids } : {},
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMarkingAll(false);
    }
  };

  const revoke = async () => {
    if (revokeId == null) return;
    setRevoking(true);
    try {
      await fetchApi<void>(`/api/devices/${encodeURIComponent(revokeId.id)}`, { method: "DELETE" });
      setRevokeId(null);
      await loadDevices();
    } catch (err) {
      setDevicesError(err instanceof Error ? err.message : String(err));
    } finally {
      setRevoking(false);
    }
  };

  const unreadCount = (items ?? []).filter((n) => !n.read).length;

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Notifications"
        subtitle={items != null ? `${items.length} entries · ${unreadCount} unread` : undefined}
        actions={
          <Button size="sm" variant="outline" onClick={() => void markRead()} loading={markingAll} disabled={unreadCount === 0}>
            <CheckCheck className="size-4" aria-hidden />
            Mark all read
          </Button>
        }
      />

      {error != null && items == null ? (
        <ErrorState error={error} onRetry={load} />
      ) : items == null ? (
        <Card><SkeletonRows rows={5} /></Card>
      ) : items.length === 0 ? (
        <EmptyState icon={<BellOff className="size-5" aria-hidden />} title="No notifications" hint="Approval requests, completed tasks and call alerts collect here." />
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li
              key={n.id}
              className={`rounded-xl border p-4 ${n.read ? "border-line bg-surface" : "border-mint/30 bg-mint/5"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.read && <span className="size-2 rounded-full bg-mint" aria-label="unread" />}
                    <p className="text-sm font-semibold text-ink">{n.title}</p>
                    <Badge tone="line">{n.kind}</Badge>
                  </div>
                  {n.body != null && <p className="mt-1 text-xs text-muted">{n.body}</p>}
                  <p className="mt-1 text-[11px] text-muted">
                    {fmtDateTime(n.createdAt)} · {fmtRel(n.createdAt)}
                  </p>
                </div>
                {!n.read && (
                  <Button size="sm" variant="subtle" onClick={() => void markRead([n.id])}>
                    Mark read
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error != null && items != null && <ErrorState error={error} onRetry={load} />}

      <Card title="Push status" subtitle="Registration state of this admin session and APNs.">
        {push == null ? (
          <p className="text-xs text-muted">Push status unavailable.</p>
        ) : (
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-sm">
              <StatusDot tone={push.alert.registered ? "ok" : "idle"} />
              <span className="text-ink">Alert token registered</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <StatusDot tone={push.voip.registered ? "ok" : "idle"} />
              <span className="text-ink">VoIP (PushKit) token registered</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <StatusDot tone={push.apns.configured ? "ok" : "warn"} />
              <span className="text-ink">APNs {push.apns.configured ? "configured on the server" : "not configured — see API Config"}</span>
            </div>
          </div>
        )}
      </Card>

      <Card
        title="Paired devices"
        subtitle="Revoking a device kills its sessions and push registration."
        right={<Smartphone className="size-4 text-muted" aria-hidden />}
      >
        {devicesError != null && devices == null ? (
          <ErrorState error={devicesError} onRetry={loadDevices} />
        ) : devices == null ? (
          <SkeletonRows rows={2} />
        ) : devices.length === 0 ? (
          <EmptyState icon={<Smartphone className="size-5" aria-hidden />} title="No paired devices" hint="Pair an iPhone from Settings to receive push notifications." />
        ) : (
          <ul className="space-y-1">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-raised px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {d.name} <span className="text-xs text-muted">· {d.platform}{d.pairingTag != null ? ` · ${d.pairingTag}` : ""}</span>
                  </p>
                  <p className="text-[11px] text-muted">
                    last seen {fmtRel(d.lastSeenAt)}
                    {d.push?.registered ? ` · push: ${d.push.kinds.join(", ")}` : " · push not registered"}
                  </p>
                </div>
                <Button size="sm" variant="danger" onClick={() => setRevokeId(d)}>
                  <Trash2 className="size-3.5" aria-hidden />
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
        {devicesError != null && devices != null && <ErrorState error={devicesError} onRetry={loadDevices} />}
      </Card>

      <Dialog open={revokeId != null} onClose={() => setRevokeId(null)} title="Revoke device">
        <p className="text-sm text-muted">
          Revoke <span className="font-medium text-ink">{revokeId?.name}</span>? Its sessions are terminated immediately and
          push registration is cleared.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRevokeId(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => void revoke()} loading={revoking}>Revoke device</Button>
        </div>
      </Dialog>
    </div>
  );
}
