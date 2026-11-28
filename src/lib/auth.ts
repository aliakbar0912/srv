"use client";

import { apiUrl, ApiError } from "./api";
export { ApiError };
import type { ApiErrorBody, LoginRes, SessionRes } from "./types";

const ATK_KEY = "maus.atk";
const RTK_KEY = "maus.rtk";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function getTokens(): TokenPair | null {
  if (typeof window === "undefined") return null;
  const accessToken = window.localStorage.getItem(ATK_KEY);
  const refreshToken = window.localStorage.getItem(RTK_KEY);
  return accessToken && refreshToken ? { accessToken, refreshToken } : null;
}

export function setTokens(pair: TokenPair): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ATK_KEY, pair.accessToken);
  window.localStorage.setItem(RTK_KEY, pair.refreshToken);
}

export function clearTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ATK_KEY);
  window.localStorage.removeItem(RTK_KEY);
}

/** Fired when the refresh family is dead (reuse/invalid) — Dashboard drops to the login view. */
function onAuthLost(): void {
  window.dispatchEvent(new CustomEvent("maus:unauthorized"));
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  const tokens = getTokens();
  if (!tokens) return false;
  try {
    const res = await fetch(apiUrl("/api/auth/refresh"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      onAuthLost();
      return false;
    }
    const pair = (await res.json()) as TokenPair;
    setTokens(pair);
    return true;
  } catch {
    // network failure: keep tokens so a later request can retry
    return false;
  }
}

/**
 * Authenticated fetch. Adds the bearer token, and on 401 rotates the refresh
 * token once (single-flight) then retries. Refresh reuse/invalid clears the
 * session and notifies listeners so the UI can return to the login view.
 */
export async function fetchApi<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const build = (tok: string | null): RequestInit => {
    const headers = new Headers(rest.headers);
    if (json !== undefined) {
      headers.set("Content-Type", "application/json");
      rest.body = JSON.stringify(json);
    }
    if (tok) headers.set("Authorization", `Bearer ${tok}`);
    return { ...rest, headers };
  };

  const hadToken = Boolean(getTokens());
  let res = await fetch(apiUrl(path), build(getTokens()?.accessToken ?? null));

  if (res.status === 401 && hadToken) {
    refreshInFlight ??= tryRefresh().finally(() => {
      refreshInFlight = null;
    });
    const ok = await refreshInFlight;
    if (ok) {
      res = await fetch(apiUrl(path), build(getTokens()?.accessToken ?? null));
    } else {
      throw new ApiError(401, "unauthorized", "session expired");
    }
  }

  if (res.status === 204) return undefined as T;

  const ct = res.headers.get("content-type") ?? "";
  const isJson = ct.includes("json");

  if (!res.ok) {
    const body = isJson ? ((await res.json().catch(() => null)) as (ApiErrorBody & { detail?: string }) | null) : null;
    const code = body?.error?.code ?? "http_error";
    const msg =
      body?.error?.message ??
      (typeof body?.detail === "string" && body.detail !== "" ? body.detail : `request failed (${res.status})`);
    if (res.status === 401 && code !== "invalid_credentials" && code !== "invalid_code" && code !== "expired") {
      // middleware-level rejection with an unrecoverable session
      clearTokens();
      onAuthLost();
    }
    throw new ApiError(res.status, code, msg);
  }

  if (!isJson) return (await res.arrayBuffer()) as unknown as T;
  return (await res.json()) as T;
}

// ---------- auth flows ----------

export async function login(password: string, deviceName = "Admin dashboard"): Promise<LoginRes> {
  const res = await fetchApi<LoginRes>("/api/auth/login", {
    method: "POST",
    json: { password, deviceName, platform: "web" },
  });
  setTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
  return res;
}

/** Try to create the owner account (first run). Returns "owner_exists" on 409. */
export async function bootstrap(password: string, serverName?: string): Promise<"ok" | "owner_exists"> {
  try {
    await fetchApi<{ ok: true }>("/api/auth/bootstrap", {
      method: "POST",
      json: { password, serverName },
    });
    return "ok";
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) return "owner_exists";
    throw err;
  }
}

export async function getSession(): Promise<SessionRes> {
  return fetchApi<SessionRes>("/api/auth/session");
}

export async function logout(): Promise<void> {
  const rt = getTokens()?.refreshToken;
  try {
    if (rt) await fetchApi<void>("/api/auth/logout", { method: "POST", json: { refreshToken: rt } });
  } finally {
    clearTokens();
  }
}
