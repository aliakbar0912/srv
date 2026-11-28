"use client";

import { useEffect, useRef, useState } from "react";
import { wsUrl } from "./api";
import type { Call, MausFrame, OmbWireMessage, ServerStatus } from "./types";

/**
 * Runtime narrowing helpers. Server frames are validated at the boundary so
 * React state only ever receives well-typed payloads (the wire may carry
 * unknown frame kinds, which these helpers simply reject).
 */

export function asPresence(f: MausFrame): ServerStatus | null {
  if (f.type !== "presence") return null;
  const server = (f as { server?: unknown }).server;
  if (typeof server !== "object" || server == null) return null;
  return server as ServerStatus;
}

/** Kind of an embedded OpenMausBot frame ("bot", "message", "message.patch", …). */
export function asOmbFrameKind(f: MausFrame): string | null {
  if (f.type !== "omb") return null;
  const frame = (f as { frame?: unknown }).frame;
  if (typeof frame !== "object" || frame == null) return null;
  const kind = (frame as { kind?: unknown }).kind;
  return typeof kind === "string" ? kind : null;
}

export function asOmbMessage(
  f: MausFrame,
): { threadId: string; message: OmbWireMessage; patch: boolean } | null {
  if (f.type !== "omb") return null;
  const frame = (f as { frame?: unknown }).frame;
  if (typeof frame !== "object" || frame == null) return null;
  const fr = frame as { kind?: unknown; threadId?: unknown; message?: unknown };
  if ((fr.kind !== "message" && fr.kind !== "message.patch") || typeof fr.threadId !== "string") return null;
  const m = fr.message;
  if (typeof m !== "object" || m == null) return null;
  const msg = m as OmbWireMessage;
  if (typeof msg.id !== "string" || typeof msg.at !== "number") return null;
  return { threadId: fr.threadId, message: msg, patch: fr.kind === "message.patch" };
}

export function asCallFrame(f: MausFrame): Call | null {
  if (f.type !== "call") return null;
  const call = (f as { call?: unknown }).call;
  if (typeof call !== "object" || call == null) return null;
  return call as Call;
}

export function asTranscriptFrame(f: MausFrame): { callId: string; role: "user" | "agent"; text: string } | null {
  if (f.type !== "call.transcript") return null;
  const fr = f as { callId?: unknown; role?: unknown; text?: unknown };
  if (typeof fr.callId !== "string" || typeof fr.text !== "string") return null;
  if (fr.role !== "user" && fr.role !== "agent") return null;
  return { callId: fr.callId, role: fr.role, text: fr.text };
}

/**
 * Realtime connection to the MAUS gateway: hello handshake with lastSeq replay,
 * 20s ping keepalive, exponential backoff reconnect (1s → 30s). Every frame is
 * forwarded to `onFrame`; consumers keep their own React state.
 */
export function useMausSocket(token: string | null, onFrame: (f: MausFrame) => void): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const frameCb = useRef(onFrame);
  const lastSeq = useRef(0);

  useEffect(() => {
    frameCb.current = onFrame;
  }, [onFrame]);

  useEffect(() => {
    if (!token) {
      setConnected(false);
      return;
    }
    let socket: WebSocket | null = null;
    let disposed = false;
    let attempt = 0;
    let pingTimer: number | undefined;
    let retryTimer: number | undefined;

    const clearPing = () => {
      if (pingTimer !== undefined) {
        window.clearInterval(pingTimer);
        pingTimer = undefined;
      }
    };

    const connect = () => {
      if (disposed) return;
      try {
        socket = new WebSocket(wsUrl());
      } catch {
        scheduleRetry();
        return;
      }

      socket.onopen = () => {
        setConnected(true);
        attempt = 0;
        const hello: Record<string, unknown> = { type: "hello", token };
        if (lastSeq.current > 0) hello.lastSeq = lastSeq.current;
        socket?.send(JSON.stringify(hello));
        clearPing();
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping" }));
        }, 20_000);
      };

      socket.onmessage = (ev: MessageEvent<string>) => {
        let frame: MausFrame;
        try {
          frame = JSON.parse(ev.data) as MausFrame;
        } catch {
          return;
        }
        if (typeof frame.seq === "number") lastSeq.current = frame.seq;
        // Server wire: { seq, payload } for bus frames (omb/call/notification/presence),
        // bare frames for handshake (hello/pong/bridge.attached/error). Unwrap.
        const payload = (frame as { payload?: unknown }).payload;
        frameCb.current(
          payload != null && typeof payload === "object" && "type" in (payload as Record<string, unknown>)
            ? (payload as MausFrame)
            : frame,
        );
      };

      socket.onclose = () => {
        setConnected(false);
        clearPing();
        scheduleRetry();
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    const scheduleRetry = () => {
      if (disposed) return;
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));
      attempt += 1;
      retryTimer = window.setTimeout(connect, delay);
    };

    connect();
    return () => {
      disposed = true;
      clearPing();
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close();
      socket = null;
    };
  }, [token]);

  return { connected };
}
