"use client";

import { useCallback, useEffect, useState } from "react";
import { DatabaseBackup, HardDrive, Info, Plus, Trash2 } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { BackupFile } from "@/lib/types";
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, SectionHeader, SkeletonRows } from "@/components/ui";

export default function Backups({ refreshKey }: { refreshKey: number }) {
  const [items, setItems] = useState<BackupFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteFor, setDeleteFor] = useState<BackupFile | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetchApi<{ backups: BackupFile[] }>("/api/server/backups");
      setItems(res.backups);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  usePolling(load, 30_000);

  const create = async () => {
    setCreating(true);
    setCreateMsg(null);
    try {
      const res = await fetchApi<{ file?: string; ok?: boolean }>("/api/server/backup", { method: "POST" });
      setCreateMsg({ ok: true, text: `Backup written: ${res.file ?? "done"}` });
      await load();
    } catch (err) {
      // show the structured backend error verbatim (e.g. 503 backup_failed)
      setCreateMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setCreating(false);
    }
  };

  const doDelete = async () => {
    if (deleteFor == null) return;
    setDeleting(true);
    try {
      await fetchApi<void>(`/api/server/backups/${encodeURIComponent(deleteFor.file)}`, { method: "DELETE" });
      setDeleteFor(null);
      await load();
    } catch (err) {
      setCreateMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Backups"
        subtitle="pg_dump snapshots stored on the server host."
        actions={
          <Button variant="primary" size="sm" onClick={() => void create()} loading={creating}>
            <Plus className="size-4" aria-hidden />
            Create backup
          </Button>
        }
      />

      {createMsg != null && (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            createMsg.ok ? "border-mint/30 bg-mint/10 text-ink" : "border-rose/40 bg-rose/10 text-ink"
          }`}
        >
          <p className="font-medium">{createMsg.ok ? "Backup created" : "Backup failed"}</p>
          <p className="mt-1 break-words text-xs text-muted">{createMsg.text}</p>
          {!createMsg.ok && (
            <p className="mt-1 text-xs text-muted">
              The message above is exactly what the backend returned (code included in the message when present).
            </p>
          )}
        </div>
      )}

      <Card title="Restore policy" right={<Info className="size-4 text-muted" aria-hidden />}>
        <div className="rounded-lg border border-amber/40 bg-amber/10 p-3">
          <Badge tone="amber">501 use_restore_script</Badge>
          <p className="mt-2 text-sm text-ink">
            restore runs from the host with the VPS database stopped: use deploy/restore.sh — this prevents a web request from
            destroying the live database
          </p>
        </div>
        <p className="mt-2 text-xs text-muted">
          This is the backend&apos;s verbatim answer to any web-triggered restore. Snapshot files below are written by pg_dump
          and restored by the host script only.
        </p>
      </Card>

      {error != null && items == null ? (
        <ErrorState error={error} onRetry={load} />
      ) : items == null ? (
        <Card><SkeletonRows rows={3} /></Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<HardDrive className="size-5" aria-hidden />}
          title="No backups yet"
          hint="Create the first snapshot — it runs pg_dump and stores a gzipped SQL file on the host."
          action={
            <Button variant="outline" size="sm" onClick={() => void create()} loading={creating}>
              <DatabaseBackup className="size-4" aria-hidden />
              Create backup now
            </Button>
          }
        />
      ) : (
        <ul className="space-y-1">
          {items.map((b) => (
            <li key={b.file} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-mono text-sm text-ink">{b.file}</p>
                <p className="text-[11px] text-muted">
                  {fmtBytes(b.sizeBytes)} · {fmtDateTime(b.createdAt)}
                </p>
              </div>
              <Button size="sm" variant="danger" onClick={() => setDeleteFor(b)} aria-label={`Delete ${b.file}`}>
                <Trash2 className="size-3.5" aria-hidden />
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Card title="Storage note">
        <p className="text-xs text-muted">
          Backups live in MAUS_BACKUP_DIR on the server host (fallback: a writable tmp dir). Downloading snapshots is a host
          operation on purpose — the API never streams database contents back over HTTP.
        </p>
      </Card>

      <Dialog open={deleteFor != null} onClose={() => setDeleteFor(null)} title="Delete backup">
        <p className="text-sm text-muted">
          Delete snapshot <span className="font-mono text-ink">{deleteFor?.file}</span> from the server host? This cannot be
          undone.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteFor(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => void doDelete()} loading={deleting}>Delete snapshot</Button>
        </div>
      </Dialog>
    </div>
  );
}
