"use client";

import { useEffect, useState } from "react";
import { KeyRound, LogOut, MonitorSmartphone, Moon, Palette, Save, Sun } from "lucide-react";
import { fetchApi } from "@/lib/auth";
import type { PairStartRes, SessionRes } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  InfoRow,
  Input,
  SectionHeader,
} from "@/components/ui";

function PairingCard() {
  const [pair, setPair] = useState<PairStartRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (pair == null) return;
    setNow(Date.now());
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [pair]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      setPair(await fetchApi<PairStartRes>("/api/devices/pair/start", { method: "POST" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const remaining = pair != null ? Math.max(0, Math.floor((pair.expiresAt - now) / 1000)) : 0;
  const expired = pair != null && remaining <= 0;
  const mm = Math.floor(remaining / 60);
  const ss = remaining % 60;

  return (
    <Card
      title="Pair a device"
      subtitle="Generate a 6-digit code and claim it from the iOS app (Settings → Pair)."
      right={<MonitorSmartphone className="size-4 text-muted" aria-hidden />}
    >
      <div className="space-y-4">
        {pair == null || expired ? (
          <Button variant="primary" onClick={() => void start()} loading={busy}>
            <KeyRound className="size-4" aria-hidden />
            {pair == null ? "Generate pairing code" : "Code expired — generate again"}
          </Button>
        ) : (
          <div className="space-y-3">
            <div
              className="rounded-xl border border-mint/40 bg-mint/10 px-6 py-5 text-center"
              role="status"
              aria-live="polite"
            >
              <p className="font-mono text-4xl font-semibold tracking-[0.35em] text-mint" aria-label={`Pairing code ${pair.code}`}>
                {pair.code}
              </p>
              <p className="mt-2 text-xs text-muted">
                expires in {mm}:{String(ss).padStart(2, "0")}
              </p>
            </div>
            <p className="text-xs text-muted">
              The same code is printed in the server logs — grab it there if the phone is not at hand.
            </p>
            <Button variant="outline" size="sm" onClick={() => setPair(null)}>Close</Button>
          </div>
        )}
        {error != null && <ErrorState error={error} onRetry={start} />}
      </div>
    </Card>
  );
}

export default function Settings({
  session,
  onSessionChanged,
  onSignOut,
}: {
  session: SessionRes;
  onSessionChanged: () => void;
  onSignOut: () => void;
}) {
  const [name, setName] = useState(session.server.name);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
  }, []);

  const applyTheme = (t: "dark" | "light") => {
    setTheme(t);
    document.documentElement.setAttribute("data-theme", t);
    try {
      window.localStorage.setItem("maus.theme", t);
    } catch {
      /* storage unavailable */
    }
  };

  const saveName = async () => {
    if (name.trim() === "") return;
    setSaving(true);
    setMsg(null);
    try {
      await fetchApi<{ ok: true }>("/api/server/settings", {
        method: "PUT",
        json: { key: "serverName", value: name.trim() },
      });
      setMsg("Server name saved — the topbar updates on the next session refresh.");
      onSessionChanged();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <SectionHeader title="Settings" subtitle="Server identity, appearance, device pairing and session." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Server name" subtitle="Shown in the topbar and on paired devices.">
          <div className="space-y-3">
            <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="flex items-center gap-3">
              <Button variant="primary" onClick={() => void saveName()} loading={saving} disabled={name.trim() === ""}>
                <Save className="size-4" aria-hidden />
                Save
              </Button>
              {msg != null && <span className="text-xs text-muted">{msg}</span>}
            </div>
          </div>
        </Card>

        <Card title="Appearance" subtitle="Dark is the default; your choice persists in this browser." right={<Palette className="size-4 text-muted" aria-hidden />}>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { id: "dark", label: "Dark", icon: Moon },
                { id: "light", label: "Light", icon: Sun },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyTheme(t.id)}
                  aria-pressed={theme === t.id}
                  className={`flex items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-colors ${
                    theme === t.id ? "border-mint/50 bg-mint/10 text-ink" : "border-line bg-raised text-muted hover:bg-surface"
                  }`}
                >
                  <Icon className="size-4" aria-hidden />
                  {t.label}
                  {theme === t.id && <Badge tone="mint">active</Badge>}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <PairingCard />

      <Card title="Session" subtitle="Who you are on this server right now.">
        <div className="grid gap-x-6 sm:grid-cols-2">
          <InfoRow label="User id">
            <span className="font-mono text-xs">{session.user.id}</span>
          </InfoRow>
          <InfoRow label="Role">
            <Badge tone="mint">{session.user.role}</Badge>
          </InfoRow>
          <InfoRow label="Device">
            {session.device != null ? `${session.device.name} (${session.device.platform})` : "—"}
          </InfoRow>
          <InfoRow label="Pairing tag">
            {session.device?.pairingTag != null ? <span className="font-mono text-xs">{session.device.pairingTag}</span> : "—"}
          </InfoRow>
          <InfoRow label="Server version">{session.server.version}</InfoRow>
          <InfoRow label="Public URL">{session.server.publicUrl ?? "not set"}</InfoRow>
        </div>
        <div className="mt-5">
          <Button variant="danger" onClick={onSignOut}>
            <LogOut className="size-4" aria-hidden />
            Sign out
          </Button>
          <p className="mt-2 text-xs text-muted">
            Signs out this dashboard: the refresh token is revoked server-side and both tokens are cleared locally.
          </p>
        </div>
      </Card>
    </div>
  );
}
