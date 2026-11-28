"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Save, ShieldQuestion } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import { usePolling } from "@/hooks/usePolling";
import type { EnvRes, ServerSettings, VoiceConfig } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  SectionHeader,
  Select,
  SkeletonRows,
  Switch,
  Textarea,
} from "@/components/ui";
import StatusDot from "@/components/StatusDot";

interface EnvGroup {
  keys: string[];
  title: string;
  hint: string;
  required: boolean;
}

const ENV_GROUPS: EnvGroup[] = [
  {
    keys: ["OPENMAUSBOT_BASE_URL", "OPENMAUSBOT_TOKEN"],
    title: "OpenMausBot harness",
    hint: "Required. Base URL and bearer token let this server mirror bots, messages and activity from your OpenMausBot instance.",
    required: true,
  },
  {
    keys: ["DEEPGRAM_API_KEY"],
    title: "Deepgram — speech-to-text",
    hint: "Required for bridge-mode calls: the server transcribes inbound audio with Deepgram before handing text to the agent.",
    required: false,
  },
  {
    keys: ["ELEVENLABS_API_KEY", "FISH_API_KEY", "CARTESIA_API_KEY"],
    title: "Text-to-speech provider",
    hint: "Bridge-mode replies are spoken with ElevenLabs, Fish or Cartesia — at least one key is needed, then pick the active provider here or under Voice.",
    required: false,
  },
  {
    keys: ["APNS"],
    title: "Apple push (APNs)",
    hint: "Set APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY and APNS_BUNDLE_ID to deliver iOS notifications and VoIP call alerts. The dashboard shows the combined flag.",
    required: false,
  },
  {
    keys: ["LIVEKIT_URL"],
    title: "LiveKit rooms",
    hint: "Set LIVEKIT_URL together with LIVEKIT_API_KEY and LIVEKIT_API_SECRET to enable the livekit call mode.",
    required: false,
  },
  {
    keys: ["REDIS_URL"],
    title: "Redis (optional)",
    hint: "Optional. Enables realtime fan-out and queues across multiple server instances; a single node works without it.",
    required: false,
  },
];

function envSet(env: EnvRes | null, key: string): boolean {
  if (env == null) return false;
  const v = env.set[key];
  if (typeof v === "string") return v.length > 0;
  return Boolean(v);
}

export default function ApiConfig({ refreshKey }: { refreshKey: number }) {
  const [env, setEnv] = useState<EnvRes | null>(null);
  const [envError, setEnvError] = useState<string | null>(null);
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceConfig | null>(null);

  const [serverName, setServerName] = useState("");
  const [dnd, setDnd] = useState(false);
  const [qStart, setQStart] = useState("");
  const [qEnd, setQEnd] = useState("");
  const [callDefaults, setCallDefaults] = useState("");
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEnvError(null);
      setEnv(await fetchApi<EnvRes>("/api/server/env"));
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : String(err));
    }
    try {
      setSettingsError(null);
      const s = await fetchApi<ServerSettings>("/api/server/settings");
      setSettings(s);
      setServerName(typeof s.serverName === "string" ? s.serverName : "");
      setDnd(s.dnd === true);
      const qh = (s.quietHours ?? null) as { start?: string; end?: string } | null;
      setQStart(qh?.start ?? "");
      setQEnd(qh?.end ?? "");
      setCallDefaults(s.callDefaults != null ? JSON.stringify(s.callDefaults, null, 2) : "");
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
    try {
      setVoice(await fetchApi<VoiceConfig>("/api/voice/config"));
    } catch {
      setVoice(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  usePolling(load, 120_000);

  const putSetting = async (key: string, value: unknown): Promise<boolean> => {
    setSavingKey(key);
    setSaveMsg(null);
    try {
      await fetchApi<{ ok: true }>("/api/server/settings", { method: "PUT", json: { key, value } });
      setSaveMsg(`Saved ${key}.`);
      void load();
      return true;
    } catch (err) {
      setSaveMsg(err instanceof Error ? `${key}: ${err.message}` : `${key}: save failed`);
      return false;
    } finally {
      setSavingKey(null);
    }
  };

  const saveQuietHours = () => {
    if (qStart !== "" && qEnd !== "") {
      void putSetting("quietHours", { start: qStart, end: qEnd });
    } else {
      void putSetting("quietHours", null);
    }
  };

  const saveCallDefaults = () => {
    if (callDefaults.trim() === "") {
      void putSetting("callDefaults", null);
      return;
    }
    try {
      const parsed: unknown = JSON.parse(callDefaults);
      void putSetting("callDefaults", parsed);
    } catch {
      setSaveMsg("callDefaults must be valid JSON.");
    }
  };

  const setVoiceMode = async (mode: string) => {
    if (voice == null) return;
    setVoiceMsg(null);
    try {
      await fetchApi<{ ok: true }>("/api/voice/config", { method: "PUT", json: { mode: mode as VoiceConfig["mode"] } });
      setVoice({ ...voice, mode: mode as VoiceConfig["mode"] });
      setVoiceMsg(`Voice mode set to ${mode}.`);
    } catch (err) {
      setVoiceMsg(err instanceof Error ? err.message : "failed to set mode");
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader
        title="API configuration"
        subtitle="What the backend can reach right now, plus editable server settings. Secrets are never returned — only set/not set."
      />

      {envError != null && env == null ? (
        <ErrorState error={envError} onRetry={load} />
      ) : (
        <Card title="Provider checklist" subtitle="Green means the corresponding environment variable is set on the server.">
          <ul className="space-y-3">
            {ENV_GROUPS.map((g) => {
              const allSet = g.keys.every((k) => envSet(env, k));
              const anySet = g.keys.some((k) => envSet(env, k));
              const state = allSet ? "ok" : anySet ? "warn" : g.required ? "down" : "idle";
              return (
                <li key={g.title} className="rounded-lg border border-line bg-raised px-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5">
                      <StatusDot tone={state === "down" ? "down" : state} />
                      <span className="text-sm font-medium text-ink">{g.title}</span>
                      {g.required && <Badge tone="line">required</Badge>}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {g.keys.map((k) => (
                        <span key={k} className="flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5">
                          <span className="font-mono text-[10px] text-muted">{k}</span>
                          <Badge tone={envSet(env, k) ? "mint" : "gray"}>{envSet(env, k) ? "set" : "not set"}</Badge>
                        </span>
                      ))}
                    </span>
                  </div>
                  {!allSet && <p className="mt-2 text-xs text-muted">{g.hint}</p>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card
        title="Server settings"
        subtitle="Stored in server_settings; each key saves individually via PUT /api/server/settings."
        right={<KeyRound className="size-4 text-muted" aria-hidden />}
      >
        {settingsError != null && settings == null ? (
          <ErrorState error={settingsError} onRetry={load} />
        ) : settings == null ? (
          <SkeletonRows rows={3} />
        ) : (
          <div className="space-y-5">
            {saveMsg != null && <p className="rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink">{saveMsg}</p>}
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[16rem] flex-1">
                <Input label="Server name" value={serverName} onChange={(e) => setServerName(e.target.value)} />
              </div>
              <Button variant="primary" loading={savingKey === "serverName"} onClick={() => void putSetting("serverName", serverName)}>
                <Save className="size-4" aria-hidden />
                Save name
              </Button>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-ink">Do not disturb</p>
                <p className="text-xs text-muted">Suppresses agent-initiated calls globally</p>
              </div>
              <Switch
                label="Do not disturb"
                checked={dnd}
                onChange={(v) => {
                  const prev = dnd;
                  setDnd(v);
                  void putSetting("dnd", v).then((ok) => {
                    if (!ok) setDnd(prev);
                  });
                }}
              />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="grid flex-1 grid-cols-2 gap-3 sm:max-w-sm">
                <Input label="Quiet hours start" type="time" value={qStart} onChange={(e) => setQStart(e.target.value)} />
                <Input label="Quiet hours end" type="time" value={qEnd} onChange={(e) => setQEnd(e.target.value)} />
              </div>
              <Button variant="outline" loading={savingKey === "quietHours"} onClick={() => saveQuietHours()}>
                Save quiet hours
              </Button>
            </div>
            <Textarea
              label="Call defaults (JSON)"
              rows={4}
              value={callDefaults}
              onChange={(e) => setCallDefaults(e.target.value)}
              placeholder='{"allowed":true,"maxDurationSec":1800}'
              hint="Applied to agents without explicit per-agent call settings. Must be valid JSON; empty clears it."
            />
            <Button variant="outline" loading={savingKey === "callDefaults"} onClick={() => saveCallDefaults()}>
              <Save className="size-4" aria-hidden />
              Save call defaults
            </Button>
          </div>
        )}
      </Card>

      <Card title="Voice mode" subtitle="Which call pipeline outgoing calls prefer.">
        {voice == null ? (
          <p className="text-xs text-muted">Voice config unavailable.</p>
        ) : (
          <div className="space-y-3">
            <Select
              label="Mode"
              value={voice.mode}
              onChange={(e) => void setVoiceMode(e.target.value)}
              options={[
                { value: "native", label: "native" },
                { value: "bridge", label: "bridge" },
                { value: "livekit", label: "livekit" },
              ]}
            />
            {voiceMsg != null && <p className="text-xs text-muted">{voiceMsg}</p>}
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <ShieldQuestion className="size-3.5" aria-hidden />
              Provider readiness is shown in the checklist above and on the Voice page.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
