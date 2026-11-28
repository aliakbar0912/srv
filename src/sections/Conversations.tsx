"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowDownLeft,
  ArrowLeft,
  Ban,
  ChevronLeft,
  Loader2,
  MessageSquare,
  Search,
  Send,
} from "lucide-react";
import { fetchApi, ApiError } from "@/lib/auth";
import { asOmbMessage } from "@/lib/ws";
import { colorFor, fmtDateTime, fmtRel, initialsOf } from "@/lib/format";
import { usePolling } from "@/hooks/usePolling";
import type {
  AttachmentRef,
  ConversationSummary,
  FrameSubscribe,
  MausFrame,
  Message,
  MessagesPage,
  OmbWireMessage,
  SearchHit,
  SearchRes,
} from "@/lib/types";
import { Button, EmptyState, ErrorState, SectionHeader, SkeletonRows, Switch, Textarea, cn } from "@/components/ui";

function wireToMessage(threadId: string, w: OmbWireMessage): Message {
  return {
    id: w.id,
    threadId,
    role: w.role === "user" ? "user" : "bot",
    kind: w.kind,
    text: w.text,
    at: w.at,
    itemId: w.itemId,
    turnId: w.turnId,
    card: w.card
      ? {
          title: w.card.title,
          subtitle: w.card.subtitle,
          options: Array.isArray(w.card.options) ? w.card.options : [],
          requestId: w.card.requestId,
          requestType: w.card.requestType,
          answered: w.card.answered,
          tool: w.card.tool,
          allowKey: w.card.allowKey,
        }
      : undefined,
    activity: w.tool
      ? { tool: w.tool.label ?? w.tool.name ?? "tool", state: w.tool.state, spoken: w.tool.spoken, error: w.tool.error }
      : undefined,
    attachments: (w.attachments ?? []).map((a) => ({
      kind: a.kind,
      url: a.path.startsWith("/") ? a.path : `/api/attachments/${a.path}`,
      mime: a.mime,
      name: a.name,
      durationMs: a.durationMs,
    })),
  };
}

function AuthAttachment({ att }: { att: AttachmentRef }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let alive = true;
    void (async () => {
      try {
        const buf = await fetchApi<ArrayBuffer>(att.url);
        if (!alive) return;
        const blob = new Blob([buf], { type: att.mime || "application/octet-stream" });
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "attachment unavailable");
      }
    })();
    return () => {
      alive = false;
      if (objectUrl != null) URL.revokeObjectURL(objectUrl);
    };
  }, [att.url, att.mime]);

  if (error != null) {
    return <p className="text-xs text-rose">{error}</p>;
  }
  if (url == null) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted">
        <Loader2 className="size-3 animate-spin" aria-hidden /> loading {att.name ?? att.kind}…
      </span>
    );
  }
  if (att.kind === "image") {
    return (
      <a href={url} target="_blank" rel="noreferrer" download={att.name ?? "attachment"} className="block max-w-xs">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={att.name ?? "attachment"} className="max-h-56 rounded-lg border border-line object-contain" />
      </a>
    );
  }
  return (
    <a href={url} download={att.name ?? "attachment"} className="text-xs font-medium text-mint underline-offset-2 hover:underline">
      {att.name ?? att.kind} ({att.mime})
    </a>
  );
}

function Bubble({
  msg,
  onAnswer,
  busyCard,
}: {
  msg: Message;
  onAnswer: (m: Message, option: string) => void;
  busyCard: string | null;
}) {
  const mine = msg.role === "user";
  return (
    <div className={cn("flex w-full", mine ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[85%] space-y-2 sm:max-w-[75%]", mine && "items-end")}>
        <div
          className={cn(
            "rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
            mine
              ? "rounded-br-md bg-mint/15 text-ink"
              : "rounded-bl-md border border-line bg-surface text-ink",
          )}
        >
          {msg.text != null && msg.text !== "" && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
          {msg.activity != null && (
            <p className={cn("mt-1 flex items-center gap-1.5 text-[11px]", msg.activity.error ? "text-rose" : "text-muted")}>
              <span className={cn("size-1.5 rounded-full", msg.activity.state === "running" ? "bg-amber animate-blink" : "bg-muted")} aria-hidden />
              {msg.activity.tool}
              {msg.activity.state ? ` · ${msg.activity.state}` : ""}
            </p>
          )}
          {(msg.attachments ?? []).length > 0 && (
            <div className="mt-2 space-y-1.5">
              {(msg.attachments ?? []).map((a, i) => (
                <AuthAttachment key={i} att={a} />
              ))}
            </div>
          )}
          {msg.streaming && (
            <span className="ml-1 inline-block align-middle">
              <Loader2 className="size-3 animate-spin text-muted" aria-hidden />
            </span>
          )}
        </div>
        {msg.card != null && (
          <div
            className={cn(
              "rounded-xl border p-3",
              msg.card.requestType === "permission" ? "border-amber/40 bg-amber/5" : "border-line bg-raised",
            )}
          >
            <p className="text-sm font-semibold text-ink">{msg.card.title}</p>
            <p className="mt-0.5 text-xs text-muted">{msg.card.subtitle}</p>
            {msg.card.answered != null ? (
              <p className="mt-2 text-xs text-mint">answered: {msg.card.answered}</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {msg.card.options.map((opt) => (
                  <Button
                    key={opt}
                    size="sm"
                    variant={opt.toLowerCase() === "allow" || opt.toLowerCase() === "yes" ? "primary" : "outline"}
                    disabled={busyCard === msg.id}
                    onClick={() => onAnswer(msg, opt)}
                  >
                    {opt}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        <p className={cn("px-1 text-[10px] text-muted", mine ? "text-right" : "text-left")}>{fmtDateTime(msg.at)}</p>
      </div>
    </div>
  );
}

export default function Conversations({
  refreshKey,
  subscribe,
  initialThreadId,
}: {
  refreshKey: number;
  subscribe: FrameSubscribe;
  initialThreadId?: string | null;
}) {
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [serverSearch, setServerSearch] = useState(false);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [active, setActive] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<Message | null>(null);
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [interrupting, setInterrupting] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const nearBottom = useRef(true);
  const activeRef = useRef<string | null>(null);
  useEffect(() => {
    activeRef.current = active?.threadId ?? null;
  }, [active]);

  // ---------- list ----------
  const loadList = useCallback(async () => {
    try {
      setListError(null);
      setConversations(await fetchApi<ConversationSummary[]>("/api/conversations"));
    } catch (err) {
      setListError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshKey]);

  usePolling(loadList, 30_000);

  // ---------- search ----------
  useEffect(() => {
    if (!serverSearch) {
      setHits(null);
      setSearchError(null);
      return;
    }
    const q = query.trim();
    if (q.length === 0) {
      setHits(null);
      return;
    }
    let alive = true;
    setSearchBusy(true);
    setSearchError(null);
    const t = window.setTimeout(() => {
      void fetchApi<SearchRes>(`/api/search?q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (alive) setHits(r.hits ?? []);
        })
        .catch((err: unknown) => {
          if (alive) setSearchError(err instanceof Error ? err.message : "search failed");
        })
        .finally(() => {
          if (alive) setSearchBusy(false);
        });
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [query, serverSearch]);

  // ---------- transcript ----------
  const applyIncoming = useCallback((threadId: string, wire: OmbWireMessage, isPatch: boolean) => {
    const incoming = wireToMessage(threadId, wire);
    setPending((p) => {
      if (p != null && p.threadId === threadId && incoming.role === "user" && incoming.text === p.text) return null;
      return p;
    });
    setMessages((prev) => {
      const idx = prev.findIndex(
        (m) => m.id === incoming.id || (incoming.itemId != null && m.itemId === incoming.itemId),
      );
      if (idx === -1) {
        const next = [...prev, incoming];
        next.sort((a, b) => a.at - b.at);
        return next;
      }
      const next = [...prev];
      // message.patch updates fields in place; settled message replaces fully
      next[idx] = isPatch ? { ...next[idx], ...incoming, text: incoming.text ?? next[idx]!.text } : incoming;
      return next;
    });
  }, []);

  useEffect(() => {
    if (initialThreadId) {
      setServerSearch(false);
      setActive((prev) =>
        prev ?? ({
          threadId: initialThreadId,
          agentId: null,
          agentName: null,
          agentAvatarUrl: null,
          title: "Conversation",
          updatedAt: Date.now(),
        } satisfies ConversationSummary),
      );
    }
  }, [initialThreadId]);

  const openThread = useCallback(
    async (conv: ConversationSummary) => {
      setActive(conv);
      setMessages([]);
      setPending(null);
      setHasMore(false);
      setThreadError(null);
      setThreadLoading(true);
      nearBottom.current = true;
      try {
        const page = await fetchApi<MessagesPage>(
          `/api/conversations/${encodeURIComponent(conv.threadId)}/messages?limit=50`,
        );
        setMessages(page.messages);
        setHasMore(page.hasMore);
        if (conv.unread && conv.agentId != null) {
          void fetchApi<void>(`/api/agents/${conv.agentId}/read`, { method: "POST" }).then(() => loadList()).catch(() => {});
        }
        window.requestAnimationFrame(() => {
          const el = scrollRef.current;
          if (el != null) el.scrollTop = el.scrollHeight;
        });
      } catch (err) {
        setThreadError(err instanceof Error ? err.message : String(err));
      } finally {
        setThreadLoading(false);
      }
    },
    [loadList],
  );

  useEffect(() => {
    if (initialThreadId) void openThread({
      threadId: initialThreadId,
      agentId: null,
      agentName: null,
      agentAvatarUrl: null,
      title: "Conversation",
      updatedAt: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialThreadId]);

  // live updates for the open thread
  useEffect(
    () =>
      subscribe((f: MausFrame) => {
        const msg = asOmbMessage(f);
        if (msg == null) return;
        const cur = activeRef.current;
        if (cur != null && msg.threadId === cur) applyIncoming(msg.threadId, msg.message, msg.patch);
      }),
    [subscribe, applyIncoming],
  );

  // auto-scroll on new content when user is near the bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (el == null || !nearBottom.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  const loadOlder = async () => {
    const first = messages[0];
    const el = scrollRef.current;
    if (first == null || active == null) return;
    const prevHeight = el?.scrollHeight ?? 0;
    const prevTop = el?.scrollTop ?? 0;
    try {
      const page = await fetchApi<MessagesPage>(
        `/api/conversations/${encodeURIComponent(active.threadId)}/messages?before=${encodeURIComponent(first.id)}&limit=50`,
      );
      setMessages((prev) => [...page.messages, ...prev]);
      setHasMore(page.hasMore);
      window.requestAnimationFrame(() => {
        if (el != null) el.scrollTop = el.scrollHeight - prevHeight + prevTop;
      });
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : String(err));
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (text === "" || active == null || sending) return;
    setSending(true);
    const sendId =
      typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `send-${Date.now()}`;
    setPending({
      id: `pending-${sendId}`,
      threadId: active.threadId,
      role: "user",
      kind: "text",
      text,
      at: Date.now(),
    });
    setDraft("");
    nearBottom.current = true;
    try {
      await fetchApi<{ ok: boolean }>(`/api/conversations/${encodeURIComponent(active.threadId)}/messages`, {
        method: "POST",
        json: { text, sendId },
      });
      // bubble appears when the WS echo arrives; keep the optimistic one until then
    } catch (err) {
      setPending(null);
      setDraft(text);
      setThreadError(err instanceof ApiError && err.code === "duplicate" ? "This message was already delivered (deduplicated)." : err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const answerCard = async (m: Message, option: string) => {
    if (active == null) return;
    setBusyCard(m.id);
    try {
      await fetchApi<void>(
        `/api/conversations/${encodeURIComponent(active.threadId)}/cards/${encodeURIComponent(m.id)}`,
        { method: "POST", json: { option } },
      );
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id && x.card != null ? { ...x, card: { ...x.card, answered: option } } : x)),
      );
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyCard(null);
    }
  };

  const interrupt = async () => {
    const agentId = active?.agentId;
    if (agentId == null) return;
    setInterrupting(true);
    try {
      await fetchApi<void>(`/api/agents/${agentId}/interrupt`, { method: "POST" });
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : String(err));
    } finally {
      setInterrupting(false);
    }
  };

  const onDraftKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const filtered = useMemo(() => {
    const list = conversations ?? [];
    if (serverSearch || query.trim() === "") return list;
    const q = query.trim().toLowerCase();
    return list.filter((c) =>
      [c.title, c.agentName, c.preview ?? c.lastMessagePreview].some(
        (v) => typeof v === "string" && v.toLowerCase().includes(q),
      ),
    );
  }, [conversations, query, serverSearch]);

  // ---------- render ----------

  if (listError != null && conversations == null) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Conversations" />
        <ErrorState error={listError} onRetry={loadList} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader title="Conversations" subtitle="Agent threads with live streaming updates over WebSocket." />

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* list column */}
        <div className={cn("space-y-3", active != null && "hidden lg:block")}>
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={serverSearch ? "Search all messages…" : "Filter conversations…"}
                aria-label="Search conversations"
                className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted/60"
              />
            </div>
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs text-muted">Search messages on the server (harness full-text)</span>
              <Switch label="Server-side search" checked={serverSearch} onChange={setServerSearch} />
            </div>
          </div>

          {serverSearch ? (
            <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
              {searchBusy && <SkeletonRows rows={3} />}
              {searchError != null && <ErrorState error={searchError} />}
              {!searchBusy && searchError == null && (hits ?? []).length === 0 && query.trim() !== "" && (
                <p className="px-1 py-4 text-xs text-muted">No hits from the harness search.</p>
              )}
              {(hits ?? []).map((h, i) => (
                <button
                  key={h.messageId ?? `${i}`}
                  type="button"
                  disabled={typeof h.threadId !== "string"}
                  onClick={() => {
                    if (typeof h.threadId === "string") {
                      void openThread({
                        threadId: h.threadId,
                        agentId: null,
                        agentName: null,
                        agentAvatarUrl: null,
                        title: typeof h.title === "string" ? h.title : "Search result",
                        updatedAt: h.at ?? Date.now(),
                      });
                    }
                  }}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-left hover:bg-raised disabled:opacity-60"
                >
                  <p className="truncate text-sm text-ink">{h.title ?? h.snippet ?? JSON.stringify(h).slice(0, 60)}</p>
                  {h.snippet != null && h.title != null && <p className="truncate text-xs text-muted">{h.snippet}</p>}
                  {h.threadId == null && <p className="text-[10px] text-muted">no thread reference — not openable</p>}
                </button>
              ))}
            </div>
          ) : conversations == null ? (
            <SkeletonRows rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState icon={<MessageSquare className="size-5" aria-hidden />} title="No conversations" hint="Threads mirror the tasks and group chats of your agents." />
          ) : (
            <ul className="max-h-[70vh] space-y-1 overflow-y-auto pr-1">
              {filtered.map((c) => (
                <li key={c.threadId}>
                  <button
                    type="button"
                    onClick={() => void openThread(c)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-raised",
                      active?.threadId === c.threadId && "bg-raised",
                    )}
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-onmint"
                      style={{ backgroundColor: colorFor(c.agentId) }}
                    >
                      {initialsOf(c.agentName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink">{c.title || c.agentName || "Untitled"}</span>
                        {c.unread ? <span className="size-2 shrink-0 rounded-full bg-mint" aria-label="unread" /> : null}
                      </span>
                      <span className="block truncate text-xs text-muted">{c.preview ?? c.lastMessagePreview ?? ""}</span>
                    </span>
                    <span className="shrink-0 text-[10px] text-muted">{fmtRel(c.updatedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* transcript column */}
        <div className={cn("rounded-xl border border-line bg-base", active == null && "hidden lg:flex", "flex min-h-[60vh] flex-col lg:sticky lg:top-20 lg:h-[calc(100dvh-7.5rem)]")}>
          {active == null ? (
            <div className="m-auto">
              <EmptyState icon={<MessageSquare className="size-5" aria-hidden />} title="Pick a conversation" hint="Select a thread on the left — new agent replies stream in live." />
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-line px-4 py-3">
                <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setActive(null)} aria-label="Back to list">
                  <ArrowLeft className="size-4" aria-hidden />
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{active.title || active.agentName || "Conversation"}</p>
                  <p className="truncate text-xs text-muted">{active.agentName ?? active.threadId}</p>
                </div>
                {active.agentId != null && (
                  <Button variant="ghost" size="sm" onClick={() => void interrupt()} loading={interrupting} aria-label="Interrupt agent">
                    <Ban className="size-4" aria-hidden />
                    <span className="hidden sm:inline">Interrupt</span>
                  </Button>
                )}
              </header>

              <div
                ref={scrollRef}
                className="flex-1 space-y-4 overflow-y-auto p-4"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                }}
              >
                {threadError != null && <ErrorState error={threadError} onRetry={() => void openThread(active)} />}
                {threadLoading ? (
                  <SkeletonRows rows={4} />
                ) : messages.length === 0 && pending == null ? (
                  <div className="flex h-full items-center justify-center">
                    <EmptyState icon={<MessageSquare className="size-5" aria-hidden />} title="No messages" hint="Say something below to start the thread." />
                  </div>
                ) : (
                  <>
                    {hasMore && (
                      <div className="flex justify-center">
                        <Button size="sm" variant="ghost" onClick={() => void loadOlder()}>
                          <ChevronLeft className="size-4" aria-hidden />
                          Load older messages
                        </Button>
                      </div>
                    )}
                    {messages.map((m) => (
                      <Bubble key={m.id} msg={m} onAnswer={(mm, opt) => void answerCard(mm, opt)} busyCard={busyCard} />
                    ))}
                    {pending != null && <Bubble msg={pending} onAnswer={() => {}} busyCard={null} />}
                  </>
                )}
              </div>

              <footer className="border-t border-line p-3 sm:p-4">
                <div className="flex items-end gap-2">
                  <Textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={onDraftKey}
                    placeholder="Message the agent… (Enter sends, Shift+Enter newline)"
                    aria-label="Message text"
                    className="flex-1 resize-none"
                  />
                  <Button variant="primary" onClick={() => void send()} loading={sending} disabled={draft.trim() === ""} aria-label="Send message">
                    <Send className="size-4" aria-hidden />
                    <span className="hidden sm:inline">Send</span>
                  </Button>
                </div>
                <p className="mt-1.5 flex items-center gap-1 text-[10px] text-muted">
                  <ArrowDownLeft className="size-3" aria-hidden />
                  Replies stream in over WebSocket and replace the pending bubble once settled.
                </p>
              </footer>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
