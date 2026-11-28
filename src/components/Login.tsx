"use client";

import { useState, type FormEvent } from "react";
import { Bot, Loader2 } from "lucide-react";
import { ApiError } from "@/lib/api";
import { bootstrap, login } from "@/lib/auth";
import { Button, Card, Input } from "./ui";

/**
 * Owner login. First submit probes POST /api/auth/bootstrap: a fresh server
 * creates the owner account with the entered password, an initialized server
 * answers 409 owner_exists and we fall through to the password login.
 */
export default function Login({ onAuthed }: { onAuthed: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      let bootstrapped: "ok" | "owner_exists" = "owner_exists";
      try {
        bootstrapped = await bootstrap(password);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 400 || err.code === "weak_password")) {
          setError("Password must be at least 8 characters to become the owner password.");
          return;
        }
        if (!(err instanceof ApiError)) throw err;
        // bootstrap 4xx other than 409 (e.g. rate limit): still try login below
      }
      if (bootstrapped === "ok") {
        // account just created — log in with the same password
        await login(password);
        onAuthed();
        return;
      }
      await login(password);
      onAuthed();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Wrong password. On a fresh server this password creates the owner account — check it and retry.");
      } else {
        setError(err instanceof Error ? err.message : "login failed");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl border border-line bg-surface">
            <Bot className="size-6 text-mint" aria-hidden />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-ink">MAUS AI</h1>
            <p className="text-sm text-muted">Sign in to the admin dashboard</p>
          </div>
        </div>
        <Card>
          <form onSubmit={submit} className="space-y-4">
            <Input
              label="Owner password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoFocus
              required
              aria-describedby={error != null ? "login-error" : undefined}
            />
            {error != null && (
              <p id="login-error" role="alert" className="rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">
                {error}
              </p>
            )}
            <Button type="submit" variant="primary" className="w-full justify-center" loading={busy}>
              {busy ? "Working…" : "Sign in"}
            </Button>
          </form>
        </Card>
        <p className="mt-4 text-center text-xs text-muted">
          If this server is not set up yet, this password becomes the owner password.
        </p>
        {busy && (
          <p className="mt-2 flex items-center justify-center gap-2 text-xs text-muted">
            <Loader2 className="size-3 animate-spin" aria-hidden /> talking to the server…
          </p>
        )}
      </div>
    </div>
  );
}
