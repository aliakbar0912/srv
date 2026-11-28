"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTokens, getSession, logout } from "@/lib/auth";
import { asPresence, useMausSocket } from "@/lib/ws";
import type { FrameSubscribe, MausFrame, ServerStatus, SessionRes } from "@/lib/types";
import Login from "./Login";
import Shell, { type SectionId } from "./Shell";
import Overview from "@/sections/Overview";
import Agents from "@/sections/Agents";
import Conversations from "@/sections/Conversations";
import Calls from "@/sections/Calls";
import Voice from "@/sections/Voice";
import ServerSection from "@/sections/Server";
import Notifications from "@/sections/Notifications";
import Automations from "@/sections/Automations";
import ApiConfig from "@/sections/ApiConfig";
import Security from "@/sections/Security";
import Logs from "@/sections/Logs";
import Backups from "@/sections/Backups";
import Settings from "@/sections/Settings";

export default function Dashboard() {
  const [phase, setPhase] = useState<"loading" | "login" | "ready">("loading");
  const [session, setSession] = useState<SessionRes | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId>("overview");
  const [refreshTick, setRefreshTick] = useState(0);
  const [focusThread, setFocusThread] = useState<string | null>(null);
  const [presence, setPresence] = useState<ServerStatus | null>(null);

  const handlers = useRef<Set<(f: MausFrame) => void>>(new Set());
  const subscribe = useCallback<FrameSubscribe>((fn) => {
    handlers.current.add(fn);
    return () => {
      handlers.current.delete(fn);
    };
  }, []);

  const handleFrame = useCallback((f: MausFrame) => {
    const presence = asPresence(f);
    if (presence != null) setPresence(presence);
    handlers.current.forEach((h) => h(f));
  }, []);

  const { connected } = useMausSocket(token, handleFrame);

  const dropToLogin = useCallback(() => {
    setToken(null);
    setSession(null);
    setPresence(null);
    setPhase("login");
  }, []);

  // initial auth probe + session-lost listener
  useEffect(() => {
    const t = getTokens();
    if (!t) {
      setPhase("login");
      return;
    }
    setToken(t.accessToken);
    let alive = true;
    void (async () => {
      try {
        const s = await getSession();
        if (!alive) return;
        setSession(s);
        setPhase("ready");
      } catch {
        if (alive) setPhase("login");
      }
    })();
    const onLost = () => dropToLogin();
    window.addEventListener("maus:unauthorized", onLost);
    return () => {
      alive = false;
      window.removeEventListener("maus:unauthorized", onLost);
    };
  }, [dropToLogin]);

  // keep session fresh (server name, OMB state) — also refreshed by Settings edits
  const reloadSession = useCallback(() => {
    return getSession()
      .then(setSession)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (phase !== "ready") return;
    const iv = window.setInterval(() => void reloadSession(), 60_000);
    return () => window.clearInterval(iv);
  }, [phase, reloadSession]);

  const signOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      dropToLogin();
    }
  }, [dropToLogin]);

  // explicit sidebar navigation never carries a conversation focus
  const handleSection = useCallback((s: SectionId) => {
    setFocusThread(null);
    setSection(s);
  }, []);

  if (phase === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="size-8 animate-pulse rounded-lg bg-mint/30" aria-hidden />
          <p className="text-sm text-muted">Connecting…</p>
        </div>
      </div>
    );
  }

  if (phase === "login" || session == null) {
    return (
      <Login
        onAuthed={() => {
          setToken(getTokens()?.accessToken ?? null);
          void reloadSession();
          setPhase("ready");
        }}
      />
    );
  }

  const ombConnected = presence?.omb?.connected ?? session.server.omb.connected;

  return (
    <Shell
      session={session}
      wsConnected={connected}
      ombConnected={ombConnected}
      section={section}
      onSection={handleSection}
      onRefresh={() => setRefreshTick((t) => t + 1)}
      onSignOut={() => void signOut()}
    >
      {section === "overview" && (
        <Overview
          refreshKey={refreshTick}
          subscribe={subscribe}
          onOpenConversation={(threadId) => {
            setFocusThread(threadId);
            setSection("conversations");
          }}
        />
      )}
      {section === "agents" && <Agents refreshKey={refreshTick} subscribe={subscribe} />}
      {section === "conversations" && (
        <Conversations
          key={focusThread ?? "none"}
          refreshKey={refreshTick}
          subscribe={subscribe}
          initialThreadId={focusThread}
        />
      )}
      {section === "calls" && <Calls refreshKey={refreshTick} subscribe={subscribe} />}
      {section === "voice" && <Voice refreshKey={refreshTick} />}
      {section === "server" && <ServerSection refreshKey={refreshTick} />}
      {section === "notifications" && <Notifications refreshKey={refreshTick} subscribe={subscribe} />}
      {section === "automations" && <Automations refreshKey={refreshTick} />}
      {section === "apiconfig" && <ApiConfig refreshKey={refreshTick} />}
      {section === "security" && <Security refreshKey={refreshTick} />}
      {section === "logs" && <Logs />}
      {section === "backups" && <Backups refreshKey={refreshTick} />}
      {section === "settings" && <Settings session={session} onSessionChanged={() => void reloadSession()} onSignOut={() => void signOut()} />}
    </Shell>
  );
}
