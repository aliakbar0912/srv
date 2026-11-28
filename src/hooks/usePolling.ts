"use client";

import { useEffect, useRef } from "react";

/**
 * Poll `fn` every `intervalMs` with cleanup; pauses while the tab is hidden.
 * The first tick happens after one interval — callers run their initial load
 * in their own effect. `enabled=false` stops the loop (e.g. auto-refresh off).
 */
export function usePolling(fn: () => void | Promise<void>, intervalMs: number, enabled = true): void {
  const cb = useRef(fn);

  useEffect(() => {
    cb.current = fn;
  }, [fn]);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let alive = true;
    const tick = () => {
      if (!alive) return;
      if (typeof document === "undefined" || !document.hidden) {
        void Promise.resolve(cb.current()).catch(() => {});
      }
      timer = window.setTimeout(tick, intervalMs);
    };
    timer = window.setTimeout(tick, intervalMs);
    return () => {
      alive = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [intervalMs, enabled]);
}
