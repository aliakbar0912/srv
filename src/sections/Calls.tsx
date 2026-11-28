"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Phone, Plus, Radio } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { asCallFrame, asTranscriptFrame } from "@/lib/ws";
import { fmtDurationSec, fmtRel, fmtDateTime, initialsOf, colorFor } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type { Agent, Call, CallStartRes, FrameSubscribe, MausFrame, TranscriptLine, VoiceConfig } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  InfoRow,
  SectionHeader,
  Select,
  SkeletonRows,
  cn,
} from "@/components/ui";
import StatusDot from "@/components/StatusDot";

const STATUS_TONE: Record<Call["status"], "mint" | "amber" | "gray" | "rose"> = {
  active: "mint",
  ringing: "amber",
  ended: "gray",
  missed: "rose",
  declined: "rose",
  failed: "rose",
};

export default function Calls({ refreshKey, subscribe }: { refreshKey: number; subscribe: FrameSubscribe }) {
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Call | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [voiceCfg, setVoiceCfg] = useState<VoiceConfig | null>(null);
  const [startAgent, setStartAgent] = useState("");
  const [startMode, setStartMode] = useState("");
  const [starting, setStarting] = useState(false);
  const [startResult, setStartResult] = useState<CallStartRes | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setCalls(await fetchApi<Call[]>("/api/calls?limit=100"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  usePolling(load, 20_000);

  useEffect(
    () =>
      subscribe((f: MausFrame) => {
        if (asCallFrame(f) != null) void load();
        const t = asTranscriptFrame(f);
        if (t != null && detail != null && t.callId === detail.id) {
          setDetail({
            ...detail,
            transcript: [...(detail.transcript ?? []), { at: Date.now(), role: t.role, text: t.text }],
          });
        }
      }),
    [subscribe, load, detail],
  );

  const openDetail = async (c: Call) => {
    setDetail(c);
    setDetailError(null);
    setDetailLoading(true);
    try {
      setDetail(await fetchApi<Call>(`/api/calls/${encodeURIComponent(c.id)}`));
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : String(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const openStart = async () => {
    setStartOpen(true);
    setStartResult(null);
    setStartError(null);
    if (agents == null) {
      try {
        const list = await fetchApi<Agent[]>("/api/agents");
        setAgents(list);
        setStartAgent(list[0]?.id ?? "");
      } catch (err) {
        setStartError(err instanceof Error ? err.message : "failed to load agents");
      }
    }
    try {
      const cfg = await fetchApi<VoiceConfig>("/api/voice/config");
      setVoiceCfg(cfg);
      setStartMode(cfg.mode);
    } catch {
      setVoiceCfg(null);
    }
  };

  const startCall = async () => {
    if (startAgent === "") return;
    setStarting(true);
    setStartError(null);
    setStartResult(null);
    try {
      const res = await fetchApi<CallStartRes>("/api/calls", {
        method: "POST",
        json: { agentId: startAgent, ...(startMode !== "" ? { mode: startMode } : {}) },
      });
      setStartResult(res);
      void load();
    } catch (err) {
      setStartError(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  };

  const modeAvailable = (m: string): boolean => {
    if (voiceCfg == null) return true;
    if (m === "native") return voiceCfg.native?.available !== false;
    if (m === "livekit") return voiceCfg.livekit?.configured === true;
    return voiceCfg.stt.configured && voiceCfg.tts.configured;
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Calls"
        subtitle="Voice calls placed by you or initiated by agents."
        actions={
          <Button variant="primary" size="sm" onClick={() => void openStart()}>
            <Plus className="size-4" aria-hidden />
            Start a call
          </Button>
        }
      />

      {error != null && calls == null ? (
        <ErrorState error={error} onRetry={load} />
      ) : calls == null ? (
        <Card><SkeletonRows rows={6} /></Card>
      ) : calls.length === 0 ? (
        <EmptyState
          icon={<Phone className="size-5" aria-hidden />}
          title="No calls recorded"
          hint="Outgoing calls you start and agent-initiated calls (with VoIP push) appear here."
          action={
            <Button variant="outline" size="sm" onClick={() => void openStart()}>
              Start the first call
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-medium">Agent</th>
                <th className="px-4 py-3 font-medium">Direction</th>
                <th className="px-4 py-3 font-medium">Mode</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Started</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">End</th>
              </tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => void openDetail(c)}
                  className="cursor-pointer border-b border-line/60 last:border-b-0 hover:bg-raised"
                >
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2.5">
                      <span
                        className="flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-onmint"
                        style={{ backgroundColor: colorFor(c.agentId) }}
                      >
                        {initialsOf(c.agentName)}
                      </span>
                      <span className="truncate text-ink">{c.agentName ?? "Unknown"}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-1.5 text-muted">
                      {c.direction === "outgoing" ? (
                        <ArrowUpRight className="size-4 text-mint" aria-label="outgoing" />
                      ) : (
                        <ArrowDownLeft className="size-4 text-amber" aria-label="incoming" />
                      )}
                      {c.direction}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">{c.mode}</td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONE[c.status]} pulse={c.status === "active" || c.status === "ringing"}>
                      {c.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted">{fmtRel(c.startedAt)}</td>
                  <td className="px-4 py-3 font-mono text-ink">{fmtDurationSec(c.durationSec)}</td>
                  <td className="px-4 py-3 text-muted">{c.endReason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* detail dialog */}
      <Dialog open={detail != null} onClose={() => setDetail(null)} title={detail ? `Call · ${detail.agentName ?? detail.id}` : "Call"} wide>
        {detail == null ? null : (
          <div className="space-y-4">
            <Card>
              <div className="grid gap-x-6 sm:grid-cols-2">
                <InfoRow label="Status">
                  <Badge tone={STATUS_TONE[detail.status]}>{detail.status}</Badge>
                </InfoRow>
                <InfoRow label="Direction">{detail.direction}</InfoRow>
                <InfoRow label="Mode">{detail.mode}</InfoRow>
                <InfoRow label="Started">{fmtDateTime(detail.startedAt)}</InfoRow>
                <InfoRow label="Answered">{fmtDateTime(detail.answeredAt)}</InfoRow>
                <InfoRow label="Ended">{fmtDateTime(detail.endedAt)}</InfoRow>
                <InfoRow label="Duration">{fmtDurationSec(detail.durationSec)}</InfoRow>
                <InfoRow label="End reason">{detail.endReason ?? "—"}</InfoRow>
              </div>
            </Card>

            {detailLoading ? (
              <SkeletonRows rows={3} />
            ) : detailError != null ? (
              <ErrorState error={detailError} />
            ) : (detail.transcript ?? []).length === 0 ? (
              <p className="text-sm text-muted">No transcript lines were captured for this call.</p>
            ) : (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
                  <Radio className="size-3.5" aria-hidden /> Transcript
                </p>
                <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">
                  {(detail.transcript ?? []).map((t: TranscriptLine, i: number) => (
                    <li key={i} className={cn("flex flex-col rounded-lg px-3 py-2", t.role === "user" ? "bg-mint/10" : "bg-raised")}>
                      <span className="text-[10px] uppercase tracking-wide text-muted">
                        {t.role} · {fmtDateTime(t.at)}
                      </span>
                      <span className="text-sm text-ink">{t.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* start call dialog */}
      <Dialog open={startOpen} onClose={() => setStartOpen(false)} title="Start a call">
        <div className="space-y-4">
          {agents != null && agents.length === 0 ? (
            <p className="text-sm text-muted">No agents available to call.</p>
          ) : (
            <Select
              label="Agent"
              value={startAgent}
              onChange={(e) => setStartAgent(e.target.value)}
              options={(agents ?? []).map((a) => ({ value: a.id, label: a.name }))}
            />
          )}
          <div>
            <Select
              label="Mode"
              value={startMode}
              onChange={(e) => setStartMode(e.target.value)}
              options={[
                { value: "native", label: `native${voiceCfg?.native?.available === false ? " (unavailable)" : ""}` },
                { value: "bridge", label: `bridge${voiceCfg != null && !(voiceCfg.stt.configured && voiceCfg.tts.configured) ? " (needs STT+TTS keys)" : ""}` },
                { value: "livekit", label: `livekit${voiceCfg?.livekit?.configured === true ? "" : " (not configured)"}` },
              ]}
            />
            {startMode !== "" && !modeAvailable(startMode) && (
              <p className="mt-1.5 text-xs text-amber">
                This mode looks unconfigured — the backend will reject the request with a clear reason.
              </p>
            )}
          </div>
          {startError != null && (
            <p role="alert" className="rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">
              {startError}
            </p>
          )}
          {startResult?.call != null && (
            <div className="space-y-2 rounded-lg border border-mint/30 bg-mint/10 p-3">
              <p className="flex items-center gap-2 text-sm text-ink">
                <StatusDot tone={startResult.call.status === "ringing" ? "warn" : "ok"} pulse />
                Call created — {startResult.call.id} ({startResult.call.status})
              </p>
              {startResult.session != null && (
                <details className="rounded-lg border border-line bg-raised p-3">
                  <summary className="cursor-pointer text-xs font-medium text-muted">Session details</summary>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-muted">
                    {JSON.stringify(startResult.session, null, 2)}
                  </pre>
                </details>
              )}
              {startResult.room != null && (
                <details className="rounded-lg border border-line bg-raised p-3">
                  <summary className="cursor-pointer text-xs font-medium text-muted">LiveKit room</summary>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-muted">
                    {JSON.stringify(startResult.room, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setStartOpen(false)}>Close</Button>
            <Button variant="primary" onClick={() => void startCall()} loading={starting} disabled={startAgent === ""}>
              <Phone className="size-4" aria-hidden />
              Place call
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
