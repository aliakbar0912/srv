"use client";

import { cn } from "./ui";

export type DotTone = "ok" | "warn" | "down" | "idle";

const DOT_TONE: Record<DotTone, string> = {
  ok: "bg-mint",
  warn: "bg-amber",
  down: "bg-rose",
  idle: "bg-muted",
};

export default function StatusDot({
  tone = "idle",
  pulse = false,
  className,
}: {
  tone?: DotTone;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", DOT_TONE[tone], pulse && "animate-pulse", className)}
    />
  );
}
