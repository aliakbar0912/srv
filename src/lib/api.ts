import type { ApiErrorBody } from "./types";

/** Thrown for every non-2xx API response; carries the backend error code. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Sandbox preview mode: every request stays relative and carries the
 * XTransformPort query param the sandbox proxy maps to the backend port.
 * Production: same-origin (optionally behind NEXT_PUBLIC_API_BASE).
 */
export function apiUrl(path: string): string {
  const port = process.env.NEXT_PUBLIC_API_PORT;
  if (port) {
    return `${path}${path.includes("?") ? "&" : "?"}XTransformPort=${port}`;
  }
  return `${process.env.NEXT_PUBLIC_API_BASE ?? ""}${path}`;
}

/**
 * WebSocket URL. Sandbox: same origin, /ws with XTransformPort (no explicit port).
 * Production: NEXT_PUBLIC_WS_URL or same-origin /ws.
 */
export function wsUrl(): string {
  if (typeof window !== "undefined") {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const port = process.env.NEXT_PUBLIC_API_PORT;
    if (port) return `${proto}//${window.location.host}/ws?XTransformPort=${port}`;
    if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
    return `${proto}//${window.location.host}/ws`;
  }
  return "ws://localhost:3000/ws";
}
