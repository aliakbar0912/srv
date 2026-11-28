"use client";

import { cn } from "./ui";

const STROKE: Record<string, string> = {
  mint: "var(--maus-mint)",
  amber: "var(--maus-amber)",
  rose: "var(--maus-rose)",
  muted: "var(--maus-muted)",
};

export type GaugeTone = "mint" | "amber" | "rose" | "muted";

/** Donut gauge for CPU / memory / disk percentages. */
export default function Gauge({
  value,
  label,
  sub,
  tone = "mint",
  className,
}: {
  value: number;
  label: string;
  sub?: string;
  tone?: GaugeTone;
  className?: string;
}) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const stroke = STROKE[tone] ?? STROKE.mint!;
  return (
    <div className={cn("flex flex-col items-center gap-1.5", className)} role="img" aria-label={`${label}: ${Math.round(pct)} percent`}>
      <svg width="86" height="86" viewBox="0 0 86 86" className="text-ink">
        <circle cx="43" cy="43" r={r} fill="none" stroke="var(--maus-raised)" strokeWidth="8" />
        <circle
          cx="43"
          cy="43"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          transform="rotate(-90 43 43)"
        />
        <text x="43" y="48" textAnchor="middle" fontSize="16" fontWeight="600" fill="currentColor">
          {Math.round(pct)}%
        </text>
      </svg>
      <div className="text-xs font-medium text-ink">{label}</div>
      {sub != null && <div className="text-[11px] text-muted">{sub}</div>}
    </div>
  );
}
