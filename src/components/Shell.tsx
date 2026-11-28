"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  AudioLines,
  Bell,
  Bot,
  DatabaseBackup,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Phone,
  RefreshCw,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import type { SessionRes } from "@/lib/types";
import StatusDot from "./StatusDot";
import { Button, cn } from "./ui";

export const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "agents", label: "Agents", icon: Bot },
  { id: "conversations", label: "Conversations", icon: MessageSquare },
  { id: "calls", label: "Calls", icon: Phone },
  { id: "voice", label: "Voice", icon: AudioLines },
  { id: "server", label: "Server", icon: Server },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "automations", label: "Automations", icon: Workflow },
  { id: "apiconfig", label: "API Config", icon: KeyRound },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "logs", label: "Logs", icon: ScrollText },
  { id: "backups", label: "Backups", icon: DatabaseBackup },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

function NavItem({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        active ? "bg-raised text-ink" : "text-muted hover:bg-raised/60 hover:text-ink",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-mint" : "")} aria-hidden />
      <span className="truncate">{label}</span>
    </button>
  );
}

export default function Shell({
  session,
  wsConnected,
  ombConnected,
  section,
  onSection,
  onRefresh,
  onSignOut,
  children,
}: {
  session: SessionRes;
  wsConnected: boolean;
  ombConnected: boolean;
  section: SectionId;
  onSection: (s: SectionId) => void;
  onRefresh: () => void;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("maus.theme", next);
    } catch {
      /* storage unavailable */
    }
  };

  const go = (s: SectionId) => {
    onSection(s);
    setNavOpen(false);
  };

  return (
    <div className="min-h-dvh">
      {/* mobile backdrop */}
      {navOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden />
      )}

      {/* sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-surface transition-transform lg:translate-x-0",
          navOpen ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Sections"
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-mint/15">
              <Bot className="size-4 text-mint" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{session.server.name || "MAUS AI"}</p>
              <p className="text-[11px] text-muted">admin dashboard</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setNavOpen(false)} aria-label="Close menu">
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {SECTIONS.map((s) => (
            <NavItem key={s.id} icon={s.icon} label={s.label} active={section === s.id} onClick={() => go(s.id)} />
          ))}
        </nav>
        <div className="border-t border-line p-3">
          <div className="mb-2 flex items-center gap-2 px-1 text-[11px] text-muted">
            <StatusDot tone={wsConnected ? "ok" : "warn"} pulse={wsConnected} />
            realtime {wsConnected ? "connected" : "reconnecting"}
          </div>
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={onSignOut}>
            <LogOut className="size-4" aria-hidden />
            Sign out
          </Button>
        </div>
      </aside>

      {/* main column */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-line bg-base/85 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-4 sm:px-6">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open menu">
              <Menu className="size-5" aria-hidden />
            </Button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{session.server.name || "MAUS AI"}</p>
            </div>
            <div
              className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1"
              title={ombConnected ? "OpenMausBot connected" : "OpenMausBot disconnected"}
            >
              <StatusDot tone={ombConnected ? "ok" : "down"} pulse={!ombConnected} />
              <span className="text-[11px] font-medium text-muted">OMB</span>
            </div>
            <Button variant="ghost" size="icon" onClick={onRefresh} aria-label="Refresh data">
              <RefreshCw className="size-4" aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
              {theme === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
            </Button>
            <Button variant="ghost" size="sm" onClick={onSignOut} className="hidden sm:inline-flex">
              <LogOut className="size-4" aria-hidden />
              Sign out
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
