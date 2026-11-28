"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, Cpu, Mic, Play, Volume2 } from "lucide-react";
import { fetchApi, ApiError, getTokens } from "@/lib/auth";
import { apiUrl } from "@/lib/api";
import type { VoiceConfig } from "@/lib/types";
import { Badge, Button, Card, ErrorState, SectionHeader, Select, SkeletonRows, Textarea, cn } from "@/components/ui";
import StatusDot from "@/components/StatusDot";

const MODES: Array<{ id: VoiceConfig["mode"]; label: string; hint: string }> = [
  { id: "native", label: "Native", hint: "The agent provider runs the voice loop; the server only sets up the live session." },
  { id: "bridge", label: "Bridge", hint: "Server-side pipeline: Deepgram STT → agent → TTS. Streams audio over the WebSocket." },
  { id: "livekit", label: "LiveKit", hint: "Audio rides a LiveKit room; requires the LiveKit trio configured." },
];

/** Wrap raw PCM16 16kHz mono bytes into a WAV container browsers can play. */
function pcmToWav(pcm: ArrayBuffer, sampleRate = 16000, channels = 1): Blob {
  const buf = new ArrayBuffer(44 + pcm.byteLength);
  const v = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + pcm.byteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, "data");
  v.setUint32(40, pcm.byteLength, true);
  new Uint8Array(buf, 44).set(new Uint8Array(pcm));
  return new Blob([buf], { type: "audio/wav" });
}

export default function Voice({ refreshKey }: { refreshKey: number }) {
  const [cfg, setCfg] = useState<VoiceConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingMode, setSavingMode] = useState<string | null>(null);
  const [modeMsg, setModeMsg] = useState<string | null>(null);

  const [previewText, setPreviewText] = useState("");
  const [previewVoice, setPreviewVoice] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const lastBlob = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setCfg(await fetchApi<VoiceConfig>("/api/voice/config"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(
    () => () => {
      if (lastBlob.current != null) URL.revokeObjectURL(lastBlob.current);
    },
    [],
  );

  const setMode = async (mode: VoiceConfig["mode"]) => {
    if (cfg == null || cfg.mode === mode) return;
    setSavingMode(mode);
    setModeMsg(null);
    try {
      await fetchApi<{ ok: true }>("/api/voice/config", { method: "PUT", json: { mode } });
      await load();
      setModeMsg(`Voice mode switched to ${mode}.`);
    } catch (err) {
      setModeMsg(err instanceof Error ? err.message : "failed to save mode");
    } finally {
      setSavingMode(null);
    }
  };

  const runPreview = async () => {
    const text = previewText.trim();
    if (text === "") return;
    setPreviewBusy(true);
    setPreviewError(null);
    if (lastBlob.current != null) {
      URL.revokeObjectURL(lastBlob.current);
      lastBlob.current = null;
    }
    setPreviewSrc(null);
    try {
      const tokens = getTokens();
      const res = await fetch(apiUrl("/api/voice/tts/preview"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
        },
        body: JSON.stringify({ text, ...(previewVoice ? { voiceId: previewVoice } : {}) }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
        throw new ApiError(res.status, body?.error?.code ?? "preview_failed", body?.error?.message ?? `preview failed (${res.status})`);
      }
      const ct = res.headers.get("content-type") ?? "";
      if (ct.includes("json")) {
        const j = (await res.json()) as { audioUrl?: string };
        if (j.audioUrl == null) throw new Error("server returned no audio URL");
        setPreviewSrc(j.audioUrl.startsWith("/") ? apiUrl(j.audioUrl) : j.audioUrl);
      } else {
        // raw PCM16 16kHz mono — wrap in a WAV header for playback
        const pcm = await res.arrayBuffer();
        if (pcm.byteLength === 0) throw new Error("server returned empty audio");
        const blobUrl = URL.createObjectURL(pcmToWav(pcm));
        lastBlob.current = blobUrl;
        setPreviewSrc(blobUrl);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setPreviewError(`TTS is not configured: ${err.message}. Add a provider API key (see API Config) to enable previews.`);
      } else {
        setPreviewError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setPreviewBusy(false);
    }
  };

  if (error != null && cfg == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Voice" />
        <ErrorState error={error} onRetry={load} />
      </div>
    );
  }

  if (cfg == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Voice" />
        <Card><SkeletonRows rows={4} /></Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader title="Voice" subtitle="Call mode and provider configuration. Provider keys are set server-side and are never exposed here." />

      <Card title="Call mode">
        <div className="grid gap-3 sm:grid-cols-3">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={savingMode != null}
              onClick={() => void setMode(m.id)}
              aria-pressed={cfg.mode === m.id}
              className={cn(
                "rounded-xl border p-4 text-left transition-colors disabled:opacity-60",
                cfg.mode === m.id ? "border-mint/50 bg-mint/10" : "border-line bg-raised hover:bg-surface",
              )}
            >
              <span className="flex items-center gap-2">
                <AudioLines className={cn("size-4", cfg.mode === m.id ? "text-mint" : "text-muted")} aria-hidden />
                <span className="text-sm font-semibold text-ink">{m.label}</span>
                {cfg.mode === m.id && <Badge tone="mint">active</Badge>}
              </span>
              <span className="mt-1.5 block text-xs text-muted">{m.hint}</span>
            </button>
          ))}
        </div>
        {modeMsg != null && <p className="mt-3 text-xs text-muted">{modeMsg}</p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Speech-to-text">
          <div className="flex items-center gap-3">
            <Mic className="size-5 text-muted" aria-hidden />
            <div>
              <p className="text-sm font-medium text-ink">{cfg.stt.provider}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                <StatusDot tone={cfg.stt.configured ? "ok" : "down"} />
                {cfg.stt.configured ? "API key present" : "no API key — bridge STT unavailable"}
              </p>
            </div>
          </div>
        </Card>

        <Card title="Text-to-speech">
          <div className="flex items-center gap-3">
            <Volume2 className="size-5 text-muted" aria-hidden />
            <div>
              <p className="text-sm font-medium text-ink">{cfg.tts.provider}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                <StatusDot tone={cfg.tts.configured ? "ok" : "down"} />
                {cfg.tts.configured ? "API key present" : "no API key — bridge TTS unavailable"}
              </p>
              {(cfg.tts.voices ?? []).length > 0 && (
                <p className="mt-1 text-[11px] text-muted">{(cfg.tts.voices ?? []).length} voices advertised</p>
              )}
            </div>
          </div>
        </Card>

        <Card title="LiveKit">
          <div className="flex items-center gap-3">
            <Cpu className="size-5 text-muted" aria-hidden />
            <div>
              <p className="text-sm font-medium text-ink">{cfg.livekit?.configured === true ? "Configured" : "Not configured"}</p>
              <p className="mt-0.5 break-all text-xs text-muted">
                {cfg.livekit?.url ?? "set LIVEKIT_URL + API key + secret to enable"}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card title="TTS preview" subtitle="Render a short line of text with the configured provider (bridge pipeline).">
        <div className="space-y-4">
          <Textarea
            label="Text"
            rows={2}
            value={previewText}
            onChange={(e) => setPreviewText(e.target.value)}
            placeholder="Type something to synthesize…"
            aria-label="Preview text"
          />
          {(cfg.tts.voices ?? []).length > 0 && (
            <Select
              label="Voice"
              value={previewVoice}
              onChange={(e) => setPreviewVoice(e.target.value)}
              options={[{ value: "", label: "provider default" }, ...(cfg.tts.voices ?? []).map((v) => ({ value: v.id, label: v.name }))]}
            />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="sm" onClick={() => void runPreview()} loading={previewBusy} disabled={previewText.trim() === ""}>
              <Play className="size-4" aria-hidden />
              Synthesize preview
            </Button>
            {previewSrc != null && <audio controls autoPlay src={previewSrc} className="h-10" aria-label="TTS preview audio" />}
          </div>
          {previewError != null && (
            <p role="alert" className="rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-amber">
              {previewError}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
