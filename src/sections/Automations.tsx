"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, History, Play, Plus, Trash2, Webhook, Workflow, Zap } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { apiUrl } from "@/lib/api";
import { fmtDateTime, fmtRel } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { Agent, Automation, AutomationRun } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  CopyButton,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  SectionHeader,
  Select,
  SkeletonRows,
  Switch,
  Textarea,
  cn,
} from "@/components/ui";

function triggerSummary(a: Automation): string {
  const t = a.trigger;
  if (t.type === "schedule") {
    if (t.cron != null) return `cron: ${t.cron}`;
    if (t.everyMinutes != null) return `every ${t.everyMinutes} min`;
    return "schedule";
  }
  if (t.type === "webhook") return "webhook";
  return `event: ${t.event ?? "?"}`;
}

function actionSummary(a: Automation, agentName: (id: string) => string): string {
  const act = a.action;
  const who = agentName(act.agentId);
  if (act.type === "agent_message") return `message → ${who}`;
  return `call request → ${who}`;
}

function parseRunDetail(raw: string | null | undefined): string {
  if (raw == null || raw === "") return "";
  try {
    const o = JSON.parse(raw) as { detail?: string; source?: string };
    return [o.detail, o.source != null ? `via ${o.source}` : null].filter(Boolean).join(" · ");
  } catch {
    return raw;
  }
}

export default function Automations({ refreshKey }: { refreshKey: number }) {
  const [items, setItems] = useState<Automation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [rowMsg, setRowMsg] = useState<Record<string, string>>({});

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<"schedule" | "webhook" | "event">("schedule");
  const [cron, setCron] = useState("");
  const [everyMinutes, setEveryMinutes] = useState("");
  const [event, setEvent] = useState("");
  const [eventAgent, setEventAgent] = useState("");
  const [actionType, setActionType] = useState<"agent_message" | "call_request">("agent_message");
  const [actionAgent, setActionAgent] = useState("");
  const [actionText, setActionText] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<{ id: string; secret: string } | null>(null);

  const [runsFor, setRunsFor] = useState<Automation | null>(null);
  const [runs, setRuns] = useState<AutomationRun[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [deleteFor, setDeleteFor] = useState<Automation | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await fetchApi<Automation[]>("/api/automations"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadAgents = useCallback(async () => {
    try {
      setAgents(await fetchApi<Agent[]>("/api/agents"));
    } catch {
      setAgents([]);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadAgents();
  }, [load, loadAgents, refreshKey]);

  usePolling(load, 30_000);

  const agentName = useCallback(
    (id: string) => agents.find((a) => a.id === id)?.name ?? id.slice(0, 10),
    [agents],
  );

  const toggleEnabled = async (a: Automation, enabled: boolean) => {
    setRowMsg((m) => ({ ...m, [a.id]: "" }));
    try {
      const updated = await fetchApi<Automation>(`/api/automations/${a.id}`, { method: "PATCH", json: { enabled } });
      setItems((prev) => (prev ?? []).map((x) => (x.id === a.id ? { ...x, ...updated } : x)));
    } catch (err) {
      setRowMsg((m) => ({ ...m, [a.id]: err instanceof Error ? err.message : "update failed" }));
    }
  };

  const runNow = async (a: Automation) => {
    setRowMsg((m) => ({ ...m, [a.id]: "running…" }));
    try {
      const res = await fetchApi<{ ok: boolean; detail?: string }>(`/api/automations/${a.id}/run`, { method: "POST" });
      setRowMsg((m) => ({ ...m, [a.id]: res.detail ?? (res.ok ? "done" : "ran with errors") }));
      void load();
    } catch (err) {
      setRowMsg((m) => ({ ...m, [a.id]: err instanceof Error ? err.message : "run failed" }));
    }
  };

  const openRuns = async (a: Automation) => {
    setRunsFor(a);
    setRuns(null);
    setRunsError(null);
    try {
      const res = await fetchApi<{ runs: AutomationRun[] }>(`/api/automations/${a.id}/runs?limit=20`);
      setRuns(res.runs);
    } catch (err) {
      setRunsError(err instanceof Error ? err.message : String(err));
    }
  };

  const doDelete = async () => {
    if (deleteFor == null) return;
    setDeleting(true);
    try {
      await fetchApi<void>(`/api/automations/${deleteFor.id}`, { method: "DELETE" });
      setDeleteFor(null);
      await load();
    } catch (err) {
      setRowMsg((m) => ({ ...m, [deleteFor.id]: err instanceof Error ? err.message : "delete failed" }));
    } finally {
      setDeleting(false);
    }
  };

  const resetCreate = () => {
    setName("");
    setCron("");
    setEveryMinutes("");
    setEvent("");
    setEventAgent("");
    setActionText("");
    setCreateError(null);
  };

  const create = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const trigger: Automation["trigger"] =
        triggerType === "schedule"
          ? everyMinutes.trim() !== ""
            ? { type: "schedule", everyMinutes: Math.max(1, Number(everyMinutes)) }
            : { type: "schedule", cron: cron.trim() }
          : triggerType === "webhook"
            ? { type: "webhook" }
            : { type: "event", event: event.trim(), ...(eventAgent !== "" ? { agentId: eventAgent } : {}) };
      const action: Automation["action"] =
        actionType === "agent_message"
          ? { type: "agent_message", agentId: actionAgent, text: actionText }
          : { type: "call_request", agentId: actionAgent, ...(actionText.trim() !== "" ? { text: actionText } : {}) };
      const row = await fetchApi<Automation>("/api/automations", {
        method: "POST",
        json: { name: name.trim(), trigger, action },
      });
      setCreateOpen(false);
      if (row.trigger.type === "webhook" && typeof row.secret === "string") {
        setCreatedSecret({ id: row.id, secret: row.secret });
      }
      resetCreate();
      await load();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "create failed");
    } finally {
      setCreating(false);
    }
  };

  const webhookUrl = (a: Automation): string => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const path = a.webhookPath ?? `/api/automations/${a.id}/webhook`;
    return `${origin}${path}?secret=${a.secret ?? ""}`;
  };

  const agentOptions = agents.map((a) => ({ value: a.id, label: a.name }));
  const canCreate =
    name.trim() !== "" &&
    actionAgent !== "" &&
    (actionType === "call_request" || actionText.trim() !== "") &&
    (triggerType === "webhook" || triggerType === "event" ? event.trim() !== "" || triggerType === "webhook" : cron.trim() !== "" || everyMinutes.trim() !== "");

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Automations"
        subtitle="Scheduled, webhook and event triggers that message agents or request calls."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              resetCreate();
              setActionAgent(agents[0]?.id ?? "");
              setCreateOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            New automation
          </Button>
        }
      />

      {error != null && items == null ? (
        <ErrorState error={error} onRetry={load} />
      ) : items == null ? (
        <Card><SkeletonRows rows={4} /></Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Workflow className="size-5" aria-hidden />}
          title="No automations"
          hint="Create one to message an agent on a cron, an incoming webhook, or a harness event."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Trigger</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Last / next</th>
                <th className="px-4 py-3 font-medium">Enabled</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} className="border-b border-line/60 align-top last:border-b-0">
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{a.name}</p>
                    <p className="text-[11px] text-muted">{a.run_count ?? 0} runs</p>
                    {rowMsg[a.id] != null && rowMsg[a.id] !== "" && (
                      <p className="mt-1 max-w-[16rem] break-words text-[11px] text-muted">{rowMsg[a.id]}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={a.trigger.type === "webhook" ? "amber" : a.trigger.type === "event" ? "mint" : "gray"}>
                      {triggerSummary(a)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted">{actionSummary(a, agentName)}</td>
                  <td className="px-4 py-3 text-xs text-muted">
                    last {fmtRel(a.last_run_at)}
                    <br />
                    next {a.next_run_at != null ? fmtDateTime(a.next_run_at) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Switch label={`${a.name} enabled`} checked={a.enabled} onChange={(v) => void toggleEnabled(a, v)} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Button size="sm" variant="subtle" onClick={() => void runNow(a)} aria-label={`Run ${a.name}`}>
                        <Play className="size-3.5" aria-hidden />
                        Run
                      </Button>
                      <Button size="sm" variant="subtle" onClick={() => void openRuns(a)} aria-label={`History for ${a.name}`}>
                        <History className="size-3.5" aria-hidden />
                        History
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleteFor(a)} aria-label={`Delete ${a.name}`}>
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                    {a.trigger.type === "webhook" && (
                      <div className="mt-2 max-w-[16rem] rounded-lg border border-line bg-raised p-2">
                        <p className="mb-1 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-amber">
                          <Webhook className="size-3" aria-hidden /> webhook — keep secret
                        </p>
                        <code className="block max-h-16 overflow-y-auto break-all font-mono text-[10px] text-muted">{webhookUrl(a)}</code>
                        <div className="mt-1.5">
                          <CopyButton text={webhookUrl(a)} label="Copy URL" />
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* create dialog */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="New automation" wide>
        <div className="space-y-4">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. morning digest" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Trigger type"
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as typeof triggerType)}
              options={[
                { value: "schedule", label: "Schedule (cron / every N minutes)" },
                { value: "webhook", label: "Webhook (URL with secret)" },
                { value: "event", label: "Harness event" },
              ]}
            />
            <Select
              label="Action type"
              value={actionType}
              onChange={(e) => setActionType(e.target.value as typeof actionType)}
              options={[
                { value: "agent_message", label: "Message an agent" },
                { value: "call_request", label: "Request a call" },
              ]}
            />
          </div>
          {triggerType === "schedule" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Cron expression" value={cron} onChange={(e) => setCron(e.target.value)} placeholder="*/15 * * * *" hint="5-field cron (minute hour dom month dow)" />
              <Input label="or every N minutes" type="number" min={1} max={1440} value={everyMinutes} onChange={(e) => setEveryMinutes(e.target.value)} placeholder="leave empty when using cron" />
            </div>
          )}
          {triggerType === "event" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Event name" value={event} onChange={(e) => setEvent(e.target.value)} placeholder="e.g. task.completed" />
              <Select label="Agent filter (optional)" value={eventAgent} onChange={(e) => setEventAgent(e.target.value)} options={[{ value: "", label: "any agent" }, ...agentOptions]} />
            </div>
          )}
          {triggerType === "webhook" && (
            <p className="rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-amber">
              A webhook URL with a secret is generated after saving. Anyone holding the URL can trigger the automation — keep it secret.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Agent" value={actionAgent} onChange={(e) => setActionAgent(e.target.value)} options={[{ value: "", label: "select agent…" }, ...agentOptions]} />
            {actionType === "agent_message" ? (
              <Textarea label="Message text" rows={2} value={actionText} onChange={(e) => setActionText(e.target.value)} placeholder="Sent to the agent when the trigger fires" />
            ) : (
              <Input label="Reason (optional)" value={actionText} onChange={(e) => setActionText(e.target.value)} placeholder="why the call is requested" />
            )}
          </div>
          {createError != null && (
            <p role="alert" className="rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">{createError}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void create()} loading={creating} disabled={!canCreate}>
              <Zap className="size-4" aria-hidden />
              Create automation
            </Button>
          </div>
        </div>
      </Dialog>

      {/* webhook secret shown once after creation */}
      <Dialog open={createdSecret != null} onClose={() => setCreatedSecret(null)} title="Webhook created">
        <div className="space-y-3">
          <p className="text-sm text-muted">
            The webhook URL below includes the secret in the query string. It can trigger the automation without any other
            authentication — <span className="font-medium text-ink">keep it secret</span>.
          </p>
          <code className="block max-h-24 overflow-y-auto break-all rounded-lg border border-line bg-raised p-3 font-mono text-xs text-ink">
            {createdSecret != null ? webhookUrl({ id: createdSecret.id, secret: createdSecret.secret } as Automation) : ""}
          </code>
          <div className="flex justify-end gap-2">
            {createdSecret != null && <CopyButton text={webhookUrl({ id: createdSecret.id, secret: createdSecret.secret } as Automation)} />}
            <Button variant="primary" onClick={() => setCreatedSecret(null)}>Done</Button>
          </div>
        </div>
      </Dialog>

      {/* run history */}
      <Dialog open={runsFor != null} onClose={() => setRunsFor(null)} title={runsFor != null ? `Runs · ${runsFor.name}` : "Runs"} wide>
        {runsError != null ? (
          <ErrorState error={runsError} />
        ) : runs == null ? (
          <SkeletonRows rows={3} />
        ) : runs.length === 0 ? (
          <p className="text-sm text-muted">No runs recorded yet.</p>
        ) : (
          <ul className="max-h-96 space-y-1 overflow-y-auto pr-1">
            {runs.map((r) => {
              const ok = r.status === "ok";
              return (
                <li key={r.id} className={cn("rounded-lg border px-3 py-2", ok ? "border-line bg-raised" : "border-rose/30 bg-rose/10")}>
                  <div className="flex items-center justify-between gap-3">
                    <Badge tone={ok ? "mint" : "rose"}>{r.status}</Badge>
                    <span className="text-xs text-muted">
                      {fmtDateTime(r.started_at)}
                      {r.finished_at != null ? ` → finished ${fmtRel(r.finished_at)}` : " → running"}
                    </span>
                  </div>
                  {parseRunDetail(r.detail) !== "" && (
                    <p className="mt-1 text-xs text-muted">{parseRunDetail(r.detail)}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Dialog>

      {/* delete confirm */}
      <Dialog open={deleteFor != null} onClose={() => setDeleteFor(null)} title="Delete automation">
        <p className="text-sm text-muted">
          Delete <span className="font-medium text-ink">{deleteFor?.name}</span>? Its schedule and run history are removed.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteFor(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => void doDelete()} loading={deleting}>Delete</Button>
        </div>
      </Dialog>

      <Card title="How triggers map to the API" padded>
        <ul className="space-y-1.5 text-xs text-muted">
          <li className="flex items-center gap-2"><Copy className="size-3" aria-hidden /> schedule — 5-field cron or every-N-minutes, computed server-side</li>
          <li className="flex items-center gap-2"><Webhook className="size-3" aria-hidden /> webhook — POST to the URL with ?secret= (rate-limited, no bearer auth)</li>
          <li className="flex items-center gap-2"><Zap className="size-3" aria-hidden /> event — fired by the OpenMausBot harness, optional agent filter</li>
        </ul>
        <p className="mt-2 text-xs text-muted">
          Base path in this deployment: <code className="font-mono">{apiUrl("/api/automations").split("?")[0]}</code>
        </p>
      </Card>
    </div>
  );
}
