"use client";

import { useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Loader2, X } from "lucide-react";
import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ApiError } from "@/lib/api";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// ---------- Button ----------

type ButtonVariant = "primary" | "outline" | "ghost" | "danger" | "subtle";
type ButtonSize = "sm" | "md" | "icon";

const BTN_VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-mint text-onmint hover:brightness-110 disabled:hover:brightness-100",
  outline: "border border-line bg-surface text-ink hover:bg-raised",
  ghost: "text-muted hover:text-ink hover:bg-raised",
  danger: "bg-rose text-white hover:brightness-110",
  subtle: "bg-raised text-ink hover:bg-line",
};

const BTN_SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  icon: "size-9 justify-center",
};

export function Button({
  variant = "outline",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        BTN_VARIANT[variant],
        BTN_SIZE[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

// ---------- Card ----------

export function Card({
  title,
  subtitle,
  right,
  children,
  className,
  padded = true,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={cn("rounded-xl border border-line bg-surface", className)}>
      {(title != null || right != null) && (
        <header className="flex items-start justify-between gap-4 border-b border-line px-4 py-3 sm:px-6">
          <div className="min-w-0">
            {title != null && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {subtitle != null && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {right != null && <div className="flex shrink-0 items-center gap-2">{right}</div>}
        </header>
      )}
      <div className={padded ? "p-4 sm:p-6" : undefined}>{children}</div>
    </section>
  );
}

// ---------- Badge ----------

export type BadgeTone = "mint" | "amber" | "rose" | "gray" | "line";

const BADGE_TONE: Record<BadgeTone, string> = {
  mint: "bg-mint/10 text-mint border-mint/30",
  amber: "bg-amber/10 text-amber border-amber/30",
  rose: "bg-rose/10 text-rose border-rose/30",
  gray: "bg-raised text-muted border-line",
  line: "bg-transparent text-ink border-line",
};

export function Badge({
  tone = "gray",
  pulse = false,
  children,
  className,
}: {
  tone?: BadgeTone;
  pulse?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
        BADGE_TONE[tone],
        className,
      )}
    >
      {pulse ? <span className="size-1.5 rounded-full bg-current animate-pulse" aria-hidden /> : null}
      {children}
    </span>
  );
}

// ---------- Stat ----------

export function Stat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        {icon != null && <span className="text-muted">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-semibold text-ink">{value}</div>
      {hint != null && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// ---------- Progress ----------

export function Progress({
  value,
  tone = "mint",
  label,
}: {
  value: number;
  tone?: "mint" | "amber" | "rose";
  label?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  const auto: "mint" | "amber" | "rose" = pct >= 90 ? "rose" : pct >= 70 ? "amber" : "mint";
  const t = tone === "mint" ? auto : tone;
  const bar = t === "mint" ? "bg-mint" : t === "amber" ? "bg-amber" : "bg-rose";
  return (
    <div>
      {label != null && (
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>{label}</span>
          <span className="font-mono text-ink">{pct.toFixed(0)}%</span>
        </div>
      )}
      <div
        className="h-2 overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div className={cn("h-full rounded-full transition-all", bar)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------- Switch ----------

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50",
        checked ? "border-mint/40 bg-mint/30" : "border-line bg-raised",
      )}
    >
      <span
        className={cn(
          "inline-block size-4 rounded-full transition-transform",
          checked ? "translate-x-6 bg-mint" : "translate-x-1 bg-muted",
        )}
      />
    </button>
  );
}

// ---------- Inputs ----------

export function Input({
  label,
  hint,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string }) {
  const id = useId();
  return (
    <div className="w-full">
      {label != null && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">
          {label}
        </label>
      )}
      <input
        id={id}
        className={cn(
          "h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink placeholder:text-muted/60",
          className,
        )}
        {...rest}
      />
      {hint != null && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Textarea({
  label,
  hint,
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; hint?: string }) {
  const id = useId();
  return (
    <div className="w-full">
      {label != null && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={cn(
          "w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink placeholder:text-muted/60",
          className,
        )}
        {...rest}
      />
      {hint != null && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Select({
  label,
  options,
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  options: Array<{ value: string; label: string }>;
}) {
  const id = useId();
  return (
    <div className="w-full">
      {label != null && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">
          {label}
        </label>
      )}
      <select
        id={id}
        className={cn("h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink", className)}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---------- Tabs ----------

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
            active === t.id ? "bg-raised text-ink" : "text-muted hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Skeleton / empty / error ----------

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-raised", className)} aria-hidden />;
}

export function SkeletonRows({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-3", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line px-6 py-12 text-center">
      {icon != null && <div className="text-muted">{icon}</div>}
      <p className="text-sm font-medium text-ink">{title}</p>
      {hint != null && <p className="max-w-sm text-xs text-muted">{hint}</p>}
      {action != null && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: string | ApiError | Error; onRetry?: () => void }) {
  const msg = typeof error === "string" ? error : error.message;
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border border-rose/30 bg-rose/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium text-rose">Something failed</p>
        <p className="mt-0.5 text-xs text-muted">{msg}</p>
      </div>
      {onRetry != null && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

// ---------- Dialog ----------

export function Dialog({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative flex max-h-[85vh] w-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl",
          wide ? "max-w-3xl" : "max-w-lg",
        )}
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog">
            <X className="size-4" aria-hidden />
          </Button>
        </header>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ---------- CopyButton ----------

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Button size="sm" variant="subtle" onClick={() => void copy()} aria-label={label}>
      {copied ? <Check className="size-3.5 text-mint" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {copied ? "Copied" : label}
    </Button>
  );
}

// ---------- misc ----------

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-2 text-sm last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className="min-w-0 truncate text-right text-ink">{children}</span>
    </div>
  );
}

export function SectionHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold text-ink">{title}</h1>
        {subtitle != null && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions != null && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
