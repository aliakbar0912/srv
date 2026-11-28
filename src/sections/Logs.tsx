"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Pause, Play, ScrollText } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { fmtClock } from "@/lib/format";
import type { LogLine } from "@/lib/types";
import { Badge, Button, Card, EmptyState, ErrorState, SectionHeader, SkeletonRows, Switch, cn } from "@/components/ui";

const LEVELS = [
  { id: "", label: "All" },
  { id: "error", label: "Error" },
  { id: "warn", label: "Warn" },
  { id: "info", label: "Info" },
] as const;

const LEVEL_COLOR: Record<string, string> = {
  error: "text-rose",
  warn: "text-amber",
  info: "text-mint",
  debug: "text-muted",
};

export default function Logs() {
  const [lines, setLines] = useState<LogLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<string>("");
  const [numLines, setNumLines] = useState(300);
  const [auto, setAuto] = useState(false);
  const [linesInput, setLinesInput] = useState("300");

  const load = useCallback(async () => {
    try {
      setError(null);
      const q = new URLSearchParams({ lines: String(numLines) });
      if (level !== "") q.set("level", level);
      const res = await fetchApi<{ lines: LogLine[] }>(`/api/server/logs?${q.toString()}`);
      setLines(res.lines);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [level, numLines]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!auto) return;
    const iv = window.setInterval(() => void load(), 5_000);
    return () => window.clearInterval(iv);
  }, [auto, load]);

  const download = () => {
    const text = (lines ?? [])
      .map((l) => `[${new Date(l.ts).toISOString()}] ${l.level.toUpperCase()} ${l.msg}`)
      .join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `maus-server-logs-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const errorCount = useMemo(() => (lines ?? []).filter((l) => l.level === "error").length, [lines]);
  const warnCount = useMemo(() => (lines ?? []).filter((l) => l.level === "warn").length, [lines]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="Server logs"
        subtitle={`In-memory ring buffer · last ${numLines} lines${level !== "" ? ` · level ${level}` : ""}`}
        actions={
          <Button size="sm" variant="outline" onClick={download} disabled={(lines ?? []).length === 0}>
            <Download className="size-4" aria-hidden />
            Download
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg border border-line bg-surface p-1" role="group" aria-label="Level filter">
          {LEVELS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLevel(l.id)}
              aria-pressed={level === l.id}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                level === l.id ? "bg-raised text-ink" : "text-muted hover:text-ink",
              )}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={50}
            max={1000}
            value={linesInput}
            onChange={(e) => setLinesInput(e.target.value)}
            onBlur={() => {
              const n = Math.min(1000, Math.max(50, Number(linesInput) || 300));
              setNumLines(n);
              setLinesInput(String(n));
            }}
            aria-label="Number of lines"
            className="h-9 w-24 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          />
          <span className="text-xs text-muted">lines</span>
        </div>
        <div className="flex items-center gap-2">
          <Switch label="Auto refresh" checked={auto} onChange={setAuto} />
          <span className="flex items-center gap-1 text-xs text-muted">
            {auto ? <Pause className="size-3" aria-hidden /> : <Play className="size-3" aria-hidden />}
            auto-refresh {auto ? "on (5s)" : "off"}
          </span>
        </div>
        {lines != null && (
          <span className="flex items-center gap-2 text-xs text-muted">
            {errorCount > 0 && <Badge tone="rose">{errorCount} error</Badge>}
            {warnCount > 0 && <Badge tone="amber">{warnCount} warn</Badge>}
          </span>
        )}
      </div>

      {error != null && lines == null ? (
        <ErrorState error={error} onRetry={load} />
      ) : lines == null ? (
        <Card><SkeletonRows rows={6} /></Card>
      ) : lines.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-5" aria-hidden />} title="No log lines" hint={level !== "" ? `Nothing recorded at level "${level}" in the buffer.` : "The ring buffer is empty."} />
      ) : (
        <div className="max-h-96 overflow-y-auto rounded-xl border border-line bg-[#0b0b0e] p-4">
          <pre className="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed">
            {lines.map((l, i) => (
              <div key={i} className="flex gap-2">
                <span className="shrink-0 text-muted">{fmtClock(l.ts)}</span>
                <span className={cn("w-12 shrink-0 uppercase", LEVEL_COLOR[l.level] ?? "text-muted")}>{l.level}</span>
                <span className="text-ink/90">{l.msg}</span>
              </div>
            ))}
          </pre>
        </div>
      )}
      {error != null && lines != null && <ErrorState error={error} onRetry={load} />}
    </div>
  );
}
