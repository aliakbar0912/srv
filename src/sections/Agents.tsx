"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Bot,
  ChevronDown,
  Loader2,
  Phone,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { fetchApi, ApiError } from "@/lib/auth";
import { apiUrl } from "@/lib/api";
import { asOmbFrameKind } from "@/lib/ws";
import { colorFor, fmtDateTime, fmtRel, initialsOf } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type {
  ActivityEntry,
  Agent,
  AgentDetailRes,
  CallSettings,
  CallStartRes,
  FrameSubscribe,
  MausFrame,
  ModelInstance,
  ModelsCatalog,
} from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  SectionHeader,
  Skeleton,
  SkeletonRows,
  Switch,
  Textarea,
  cn,
} from "@/components/ui";
import StatusDot from "@/components/StatusDot";

const ACTIVITY_STYLE: Record<string, { label: string; tone: "amber" | "mint" | "gray" | "rose"; pulse: boolean }> = {
  working: { label: "Working", tone: "amber", pulse: true },
  "waiting-on-you": { label: "Waiting on you", tone: "mint", pulse: false },
  idle: { label: "Idle", tone: "gray", pulse: false },
  "no-signal": { label: "No signal", tone: "rose", pulse: false },
  dead: { label: "Dead", tone: "rose", pulse: false },
  "parked.computer": { label: "Parked", tone: "gray", pulse: false },
};

function activityBadge(agent: Agent) {
  const s = ACTIVITY_STYLE[agent.activity] ?? { label: agent.activity, tone: "gray" as const, pulse: false };
  return (
    <Badge tone={s.tone} pulse={s.pulse}>
      {s.label}
    </Badge>
  );
}

function AgentAvatar({ agent, size = "md" }: { agent: Agent; size?: "md" | "lg" }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold text-onmint",
        size === "md" ? "size-10 text-sm" : "size-14 text-lg",
      )}
      style={{ backgroundColor: colorFor(agent.id, agent.color) }}
      aria-hidden
    >
      {initialsOf(agent.name)}
    </span>
  );
}

/** Generic renderer for OMB passthrough payloads (skills / mcp-servers / activity). */
function PassthroughList({ data }: { data: unknown }) {
  const items: Array<{ primary: string; secondary?: string }> = [];
  const push = (v: unknown) => {
    if (v == null) return;
    if (typeof v === "string") items.push({ primary: v });
    else if (typeof v === "number" || typeof v === "boolean") items.push({ primary: String(v) });
    else if (typeof v === "object") {
      const o = v as Record<string, unknown>;
      const primary = [o.name, o.title, o.label, o.id].find((x) => typeof x === "string") ?? JSON.stringify(o).slice(0, 80);
      const secondary = [o.description, o.state, o.status, o.version, o.url].find((x) => typeof x === "string") as string | undefined;
      items.push({ primary: String(primary), secondary });
    }
  };
  if (Array.isArray(data)) data.forEach(push);
  else if (typeof data === "object" && data != null) {
    const o = data as Record<string, unknown>;
    const arr = Object.values(o).find((v) => Array.isArray(v));
    if (Array.isArray(arr)) arr.forEach(push);
    else Object.entries(o).forEach(([k, v]) => items.push({ primary: k, secondary: typeof v === "string" ? v : undefined }));
  }
  if (items.length === 0) return <p className="text-xs text-muted">Nothing reported.</p>;
  return (
    <ul className="max-h-96 space-y-1 overflow-y-auto pr-1">
      {items.map((it, i) => (
        <li key={i} className="rounded-lg border border-line bg-raised px-3 py-2">
          <p className="truncate text-sm text-ink">{it.primary}</p>
          {it.secondary != null && <p className="truncate text-xs text-muted">{it.secondary}</p>}
        </li>
      ))}
    </ul>
  );
}

const MemoPassthrough = memo(PassthroughList);

function ModelPicker({ agent, onSaved }: { agent: Agent; onSaved: () => void }) {
  const [catalog, setCatalog] = useState<ModelsCatalog | null>(null);
  const [instanceId, setInstanceId] = useState(agent.model?.instanceId ?? "");
  const [model, setModel] = useState(agent.model?.model ?? "");
  const [effort, setEffort] = useState(agent.model?.effort ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchApi<ModelsCatalog>("/api/models")
      .then((c) => {
        if (alive) setCatalog(c);
      })
      .catch(() => {
        if (alive) setCatalog({});
      });
    return () => {
      alive = false;
    };
  }, []);

  const instances: ModelInstance[] = catalog?.instances ?? [];
  const current = instances.find((i) => i.instanceId === instanceId) ?? null;
  const models = current?.models ?? [];

  const save = async () => {
    if (!instanceId || !model) return;
    setBusy(true);
    setMsg(null);
    try {
      await fetchApi<{ agent?: Agent }>(`/api/agents/${agent.id}`, {
        method: "PATCH",
        json: { model: { instanceId, model, ...(effort ? { effort } : {}) } },
      });
      setMsg("Model saved.");
      onSaved();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <label className="block text-xs font-medium text-muted">
        Instance
        <select
          value={instanceId}
          onChange={(e) => {
            setInstanceId(e.target.value);
            const inst = instances.find((i) => i.instanceId === e.target.value);
            setModel(inst?.models?.[0]?.id ?? "");
          }}
          className="mt-1.5 h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink"
        >
          <option value="">select instance…</option>
          {instances.map((i) => (
            <option key={i.instanceId} value={i.instanceId}>
              {i.name ?? i.instanceId}
              {i.engine ? ` (${i.engine})` : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-medium text-muted">
        Model
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          disabled={models.length === 0}
          className="mt-1.5 h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink disabled:opacity-50"
        >
          {models.length === 0 ? (
            <option value="">{catalog == null ? "loading catalog…" : "no models for instance"}</option>
          ) : (
            models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label ?? m.id}
              </option>
            ))
          )}
        </select>
      </label>
      <Input label="Effort (optional)" value={effort} onChange={(e) => setEffort(e.target.value)} placeholder="e.g. high" />
      <div className="flex items-center gap-3">
        <Button size="sm" variant="primary" onClick={() => void save()} loading={busy} disabled={!instanceId || !model}>
          Save model
        </Button>
        {msg != null && <span className="text-xs text-muted">{msg}</span>}
      </div>
    </div>
  );
}

function CallSettingsEditor({ agentId }: { agentId: string }) {
  const [settings, setSettings] = useState<CallSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setSettings(await fetchApi<CallSettings>(`/api/agents/${agentId}/call-settings`));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [agentId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error != null) return <ErrorState error={error} onRetry={load} />;
  if (settings == null) return <SkeletonRows rows={2} />;

  const modes = settings.modes ?? ["native", "bridge", "livekit"];
  const toggleMode = (m: string) => {
    const next = modes.includes(m) ? modes.filter((x) => x !== m) : [...modes, m];
    setSettings({ ...settings, modes: next });
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const qs = settings.quietHours;
      const body: Record<string, unknown> = {
        allowed: settings.allowed,
        quietHours: qs && qs.start && qs.end ? { start: qs.start, end: qs.end } : null,
        maxDurationSec: Math.max(60, Math.round(settings.maxDurationSec || 1800)),
        modes,
      };
      setSettings(await fetchApi<CallSettings>(`/api/agents/${agentId}/call-settings`, { method: "PATCH", json: body }));
      setMsg("Call settings saved.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-ink">Calls allowed</p>
          <p className="text-xs text-muted">Whether this agent may place calls on its own</p>
        </div>
        <Switch label="Calls allowed" checked={settings.allowed} onChange={(v) => setSettings({ ...settings, allowed: v })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Quiet hours start"
          type="time"
          value={settings.quietHours?.start ?? ""}
          onChange={(e) =>
            setSettings({ ...settings, quietHours: { start: e.target.value, end: settings.quietHours?.end ?? "" } })
          }
        />
        <Input
          label="Quiet hours end"
          type="time"
          value={settings.quietHours?.end ?? ""}
          onChange={(e) =>
            setSettings({ ...settings, quietHours: { start: settings.quietHours?.start ?? "", end: e.target.value } })
          }
        />
      </div>
      <Input
        label="Max duration (seconds)"
        type="number"
        min={60}
        max={14400}
        value={settings.maxDurationSec}
        onChange={(e) => setSettings({ ...settings, maxDurationSec: Number(e.target.value) })}
      />
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted">Allowed modes</p>
        <div className="flex flex-wrap gap-2">
          {["native", "bridge", "livekit"].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => toggleMode(m)}
              aria-pressed={modes.includes(m)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                modes.includes(m) ? "border-mint/40 bg-mint/15 text-mint" : "border-line bg-raised text-muted",
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      {settings.quietNow && <Badge tone="amber">quiet hours active right now</Badge>}
      <div className="flex items-center gap-3">
        <Button size="sm" variant="primary" onClick={() => void save()} loading={busy}>
          Save call settings
        </Button>
        {msg != null && <span className="text-xs text-muted">{msg}</span>}
      </div>
    </div>
  );
}

function AgentDetail({ agentId, onClose, onChanged }: { agentId: string; onClose: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<AgentDetailRes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [voice, setVoice] = useState("");
  const [liveVoice, setLiveVoice] = useState("");
  const [notifications, setNotifications] = useState(true);
  const [skills, setSkills] = useState<unknown>(null);
  const [mcp, setMcp] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [interruptOpen, setInterruptOpen] = useState(false);
  const [delSupported, setDelSupported] = useState<boolean | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [delError, setDelError] = useState<string | null>(null);
  const [callResult, setCallResult] = useState<CallStartRes | ApiError | Error | null>(null);
  const [calling, setCalling] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const d = await fetchApi<AgentDetailRes>(`/api/agents/${agentId}`);
      setDetail(d);
      setTitle(d.agent.title ?? "");
      setDescription(d.agent.description ?? "");
      setVoice(d.agent.voice ?? "");
      setLiveVoice(d.agent.liveVoice ?? "");
      setNotifications(d.agent.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [agentId]);

  useEffect(() => {
    void load();
    let alive = true;
    // deletion support probe: the backend answers 400 confirm_required when the
    // route exists; anything else means deletion is not available here.
    void fetchApi<void>(`/api/agents/${agentId}`, { method: "DELETE" })
      .then(() => {
        if (alive) setDelSupported(true);
      })
      .catch((err: unknown) => {
        if (alive) setDelSupported(err instanceof ApiError && err.code === "confirm_required");
      });
    void fetchApi<unknown>(`/api/agents/${agentId}/skills`).then((v) => alive && setSkills(v)).catch(() => alive && setSkills(null));
    void fetchApi<unknown>(`/api/agents/${agentId}/mcp-servers`).then((v) => alive && setMcp(v)).catch(() => alive && setMcp(null));
    return () => {
      alive = false;
    };
  }, [load, agentId]);

  const agent = detail?.agent ?? null;

  const saveInfo = async () => {
    if (!agent) return;
    setBusy(true);
    setMsg(null);
    try {
      await fetchApi<{ agent?: Agent }>(`/api/agents/${agent.id}`, {
        method: "PATCH",
        json: {
          title,
          description,
          notifications,
          voice: voice || null,
          liveVoice: liveVoice || null,
        },
      });
      setMsg("Profile saved.");
      onChanged();
      void load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "save failed");
    } finally {
      setBusy(false);
    }
  };

  const interrupt = async () => {
    if (!agent) return;
    setInterruptOpen(false);
    try {
      await fetchApi<void>(`/api/agents/${agent.id}/interrupt`, { method: "POST" });
      setMsg("Interrupt sent.");
      void load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "interrupt failed");
    }
  };

  const markRead = async () => {
    if (!agent?.unread) return;
    try {
      await fetchApi<void>(`/api/agents/${agent.id}/read`, { method: "POST" });
      onChanged();
      void load();
    } catch {
      /* non-fatal */
    }
  };

  const startCall = async () => {
    if (!agent) return;
    setCalling(true);
    setCallResult(null);
    try {
      setCallResult(await fetchApi<CallStartRes>("/api/calls", { method: "POST", json: { agentId: agent.id } }));
      onChanged();
    } catch (err) {
      setCallResult(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setCalling(false);
    }
  };

  const doDelete = async () => {
    if (!agent) return;
    setDelError(null);
    try {
      await fetchApi<void>(`/api/agents/${agent.id}`, { method: "DELETE", json: { confirm: true } });
      setDelOpen(false);
      onChanged();
      onClose();
    } catch (err) {
      setDelError(err instanceof Error ? err.message : "delete failed");
    }
  };

  if (error != null) {
    return (
      <div className="fixed inset-y-0 right-0 z-40 w-full max-w-md border-l border-line bg-surface p-6">
        <ErrorState error={error} onRetry={load} />
        <Button className="mt-4" onClick={onClose}>Close</Button>
      </div>
    );
  }

  if (agent == null) {
    return (
      <div className="fixed inset-y-0 right-0 z-40 w-full max-w-md space-y-4 border-l border-line bg-surface p-6">
        <Skeleton className="h-14 w-full" />
        <SkeletonRows rows={4} />
      </div>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/50" onClick={onClose} aria-hidden />
      <aside
        className="fixed inset-y-0 right-0 z-40 w-full max-w-md overflow-y-auto border-l border-line bg-surface"
        role="complementary"
        aria-label={`Agent ${agent.name}`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <AgentAvatar agent={agent} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{agent.name}</p>
              <p className="truncate text-xs text-muted">{agent.title || agent.description || agent.id}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {activityBadge(agent)}
                {agent.unread && <Badge tone="mint">unread</Badge>}
                {agent.model && <Badge tone="line">{agent.model.model}</Badge>}
              </div>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close agent details">
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          {msg != null && <p className="rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink">{msg}</p>}

          {(agent.busy || agent.activity === "working") && (
            <Button variant="danger" size="sm" onClick={() => setInterruptOpen(true)}>
              <Ban className="size-4" aria-hidden />
              Interrupt current work
            </Button>
          )}
          {agent.unread && (
            <Button variant="outline" size="sm" onClick={() => void markRead()}>
              Mark conversation read
            </Button>
          )}

          <Card title="Profile">
            <div className="space-y-3">
              <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <Textarea label="Description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Voice" value={voice} onChange={(e) => setVoice(e.target.value)} placeholder="unset" />
                <Input label="Live voice" value={liveVoice} onChange={(e) => setLiveVoice(e.target.value)} placeholder="unset" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink">Notifications</span>
                <Switch label="Agent notifications" checked={notifications} onChange={setNotifications} />
              </div>
              <Button size="sm" variant="primary" onClick={() => void saveInfo()} loading={busy}>
                Save profile
              </Button>
            </div>
          </Card>

          <Card title="Model">
            <ModelPicker
              agent={agent}
              onSaved={() => {
                onChanged();
                void load();
              }}
            />
          </Card>

          <Card title="Activity">
            {!detail?.activity || detail.activity.length === 0 ? (
              <p className="text-xs text-muted">No recent activity recorded by the harness.</p>
            ) : (
              <ul className="max-h-96 space-y-1 overflow-y-auto pr-1">
                {(detail.activity ?? []).map((a: ActivityEntry, i: number) => (
                  <li key={i} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-raised px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink">{String(a.label ?? a.kind ?? a.text ?? "event")}</p>
                      {typeof a.text === "string" && a.text !== a.label && (
                        <p className="truncate text-xs text-muted">{a.text}</p>
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-muted">{a.at != null ? fmtRel(a.at) : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Skills">
            {skills === null ? <p className="text-xs text-muted">Loading skills…</p> : <MemoPassthrough data={skills} />}
          </Card>

          <Card title="MCP servers">
            {mcp === null ? <p className="text-xs text-muted">Loading MCP servers…</p> : <MemoPassthrough data={mcp} />}
          </Card>

          <Card title="Call settings">
            <CallSettingsEditor agentId={agent.id} />
          </Card>

          <Card title="Voice call">
            <div className="space-y-3">
              <Button size="sm" variant="outline" onClick={() => void startCall()} loading={calling}>
                <Phone className="size-4" aria-hidden />
                Start a call
              </Button>
              {callResult != null && (
                callResult instanceof Error ? (
                  <p role="alert" className="rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">
                    {callResult.message}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="flex items-center gap-2 text-sm text-ink">
                      <StatusDot tone={callResult.call?.status === "ringing" ? "warn" : callResult.call?.status === "active" ? "ok" : "idle"} pulse={callResult.call?.status === "ringing"} />
                      Call {callResult.call?.id} — {callResult.call?.status ?? "created"}
                      {callResult.room?.name != null ? ` · room ${String(callResult.room.name)}` : ""}
                    </p>
                    {callResult.session != null && (
                      <details className="rounded-lg border border-line bg-raised p-3">
                        <summary className="cursor-pointer text-xs font-medium text-muted">Session details</summary>
                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-muted">
                          {JSON.stringify(callResult.session, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                )
              )}
            </div>
          </Card>

          <Card title="Danger zone">
            {delSupported === false ? (
              <p className="text-xs text-muted">
                The backend did not offer deletion for this agent (the harness route rejected the probe). Nothing to do here.
              </p>
            ) : delSupported == null ? (
              <Skeleton className="h-9 w-32" />
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-muted">
                  Deleting removes the bot from OpenMausBot. This cannot be undone.
                </p>
                <Button size="sm" variant="danger" onClick={() => setDelOpen(true)}>
                  <Trash2 className="size-4" aria-hidden />
                  Delete agent
                </Button>
              </div>
            )}
          </Card>
        </div>
      </aside>

      <Dialog open={interruptOpen} onClose={() => setInterruptOpen(false)} title="Interrupt agent">
        <p className="text-sm text-muted">
          Send an interrupt to {agent.name}? The current task stops at the next tool boundary.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setInterruptOpen(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => void interrupt()}>Interrupt</Button>
        </div>
      </Dialog>

      <Dialog open={delOpen} onClose={() => setDelOpen(false)} title={`Delete ${agent.name}`}>
        <p className="text-sm text-muted">
          Type <span className="font-mono text-ink">{agent.name}</span> to confirm. This deletes the bot from OpenMausBot.
        </p>
        <Input className="mt-3" value={delText} onChange={(e) => setDelText(e.target.value)} placeholder={agent.name} aria-label="Type agent name to confirm" />
        {delError != null && (
          <p role="alert" className="mt-2 rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">
            {delError}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDelOpen(false)}>Cancel</Button>
          <Button variant="danger" disabled={delText !== agent.name} onClick={() => void doDelete()}>
            Delete forever
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export default function Agents({ refreshKey, subscribe }: { refreshKey: number; subscribe: FrameSubscribe }) {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setAgents(await fetchApi<Agent[]>("/api/agents?includeTasks=1"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  usePolling(load, 30_000);

  useEffect(
    () =>
      subscribe((f: MausFrame) => {
        const kind = asOmbFrameKind(f);
        if (kind === "bot" || kind === "bot.deleted") void load();
      }),
    [subscribe, load],
  );

  const filtered = useMemo(() => {
    const list = agents ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) =>
      [a.name, a.title, a.description, a.model?.model].some((v) => typeof v === "string" && v.toLowerCase().includes(q)),
    );
  }, [agents, query]);

  const openAgent = agents?.find((a) => a.id === openId) ?? null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Agents"
        subtitle={agents != null ? `${agents.length} mirrored from OpenMausBot` : "Loading fleet…"}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search agents…"
              aria-label="Search agents"
              className="h-10 w-56 rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted/60 sm:w-72"
            />
          </div>
        }
      />

      {error != null && agents == null ? (
        <ErrorState error={error} onRetry={load} />
      ) : agents == null ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Card key={i}>
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Bot className="size-5" aria-hidden />}
          title={agents.length === 0 ? "No agents yet" : "No matches"}
          hint={agents.length === 0 ? "Once OpenMausBot is connected its bots are mirrored here." : "Try a different search term."}
          action={
            <Button variant="outline" size="sm" onClick={load}>
              <ChevronDown className="size-4" aria-hidden />
              Reload fleet
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setOpenId(a.id)}
              className="rounded-xl border border-line bg-surface p-4 text-left transition-colors hover:bg-raised sm:p-6"
            >
              <div className="flex items-start gap-3">
                <AgentAvatar agent={a} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-ink">{a.name}</p>
                    {a.unread && <span className="size-2 shrink-0 rounded-full bg-mint" aria-label="unread" />}
                  </div>
                  <p className="truncate text-xs text-muted">{a.title || a.description || "\u00a0"}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {activityBadge(a)}
                    {a.model != null && <Badge tone="line">{a.model.model}</Badge>}
                    {a.busy ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber">
                        <Loader2 className="size-3 animate-spin" aria-hidden /> busy
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              {a.lastInteractionAt != null && (
                <p className="mt-3 text-[11px] text-muted">last interaction {fmtDateTime(a.lastInteractionAt)}</p>
              )}
            </button>
          ))}
        </div>
      )}

      {openAgent != null && (
        <AgentDetail
          agentId={openAgent.id}
          onClose={() => setOpenId(null)}
          onChanged={() => {
            void load();
          }}
        />
      )}
      {openAgent == null && (
        <p className="flex items-center gap-2 text-xs text-muted">
          <Wrench className="size-3.5" aria-hidden />
          Click an agent to edit its profile, model, call settings and more.
          {apiUrl("/api/agents").includes("XTransformPort") ? " Sandbox preview mode is active." : ""}
        </p>
      )}
    </div>
  );
}
