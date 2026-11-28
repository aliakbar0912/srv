/** DTOs mirroring docs/API-CONTRACT.md (verified against apps/server route shapes). */

export interface ApiErrorBody {
  error: { code: string; message: string };
}

// ---------- realtime ----------

export type OmbWireAttachment = {
  kind: string;
  path: string;
  mime: string;
  name?: string;
  durationMs?: number;
};

/** OpenMausBot WireMessage — subset MAUS AI consumes (see apps/server/src/omb/types.ts). */
export interface OmbWireMessage {
  id: string;
  role: "bot" | "user";
  kind: string;
  text?: string;
  card?: {
    title: string;
    subtitle: string;
    options?: string[];
    requestType?: "permission" | "question";
    answered?: string;
    requestId?: string;
    tool?: string;
    allowKey?: string;
    expired?: boolean;
    stopped?: boolean;
    dismissed?: boolean;
  };
  tool?: { name?: string; label?: string; state?: string; spoken?: string; error?: string };
  attachments?: OmbWireAttachment[];
  at: number;
  itemId?: string;
  turnId?: string;
  turnTerminal?: boolean;
}

export type OmbFrame =
  | { kind: "bot"; bot: Record<string, unknown> }
  | { kind: "bot.deleted"; botId: string }
  | { kind: "message"; threadId: string; message: OmbWireMessage }
  | { kind: "message.patch"; threadId: string; message: OmbWireMessage }
  | {
      kind: "notify";
      notification: { id?: string; kind?: string; title?: string; body?: string; threadId?: string; botId?: string; at?: number };
    }
  | { kind: "live.call"; botId: string; threadId: string; call: Record<string, unknown> | null }
  | { kind: string } & Record<string, unknown>;

export type MausFrame =
  | { seq: number; type: "omb"; frame: OmbFrame }
  | { seq: number; type: "call"; call: Call }
  | { seq: number; type: "call.transcript"; callId: string; role: "user" | "agent"; text: string }
  | { seq: number; type: "call.audio"; callId: string; audio: string }
  | { seq: number; type: "presence"; server: ServerStatus }
  | { seq: number; type: "notification"; notification: MausNotification }
  | { seq: number; type: "pong" }
  | { seq?: number; type: "hello"; server?: { time: number } }
  | { seq?: number; type: string } & Record<string, unknown>;

export type FrameHandler = (f: MausFrame) => void;
export type FrameUnsubscribe = () => void;
export type FrameSubscribe = (fn: FrameHandler) => FrameUnsubscribe;

// ---------- auth / session ----------

export interface SessionRes {
  user: { id: string; role: string };
  device: { id: string; name: string; platform: string; pairingTag?: string } | null;
  server: {
    name: string;
    version: string;
    publicUrl?: string | null;
    omb: { connected: boolean; url?: string | null };
  };
}

export interface LoginRes {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
  device?: { id: string; pairingTag?: string; name?: string; platform?: string } | null;
  server?: { name: string; version?: string };
}

export interface PairStartRes {
  code: string;
  expiresAt: number;
}

export interface Device {
  id: string;
  name: string;
  platform: string;
  pairingTag?: string;
  lastSeenAt?: number | null;
  createdAt?: number | null;
  push?: { registered: boolean; kinds: string[] };
}

export interface PushStatus {
  alert: { registered: boolean };
  voip: { registered: boolean };
  apns: { configured: boolean };
}

// ---------- server / overview ----------

export interface ApiStats {
  p50Ms: number;
  p95Ms: number;
  rps: number;
  errors: number;
  samples?: number;
}

export interface ServiceStatus {
  name: string;
  status: "ok" | "degraded" | "down";
  detail?: string;
}

export interface ServerStatus {
  cpu: { percent: number; cores: number };
  memory: { usedMb: number; totalMb: number; percent: number };
  disk?: { usedGb: number; totalGb: number; percent: number };
  uptimeSec?: number;
  version?: string;
  omb: { connected: boolean; url?: string | null; lastEventAt?: number | null; latencyMs?: number | null; error?: string | null };
  db?: { ok: boolean; latencyMs?: number | null };
  livekit?: { configured?: boolean };
  api?: ApiStats;
  services?: ServiceStatus[];
  publicUrl?: string | null;
}

export interface OverviewRes {
  server: ServerStatus;
  agents: { total: number; online: number };
  tasks: { active: number };
  recentConversations: ConversationSummary[];
  recentCalls: Call[];
  notifications: MausNotification[];
  unreadNotifications?: number;
}

export interface MetricsRes {
  series: Array<{ ts: number; cpuPercent: number; memUsedMb: number; memTotalMb: number }>;
  api: ApiStats;
}

export interface HealthCheckRes {
  results: Array<{ name: string; ok: boolean; latencyMs?: number; detail?: string }>;
  totalMs: number;
}

export interface LogLine {
  ts: number;
  level: string;
  msg: string;
}

export interface EnvRes {
  set: Record<string, unknown>;
}

export interface ServerSettings {
  serverName?: string | null;
  quietHours?: { start?: string; end?: string } | null;
  dnd?: boolean | null;
  callDefaults?: unknown;
  voiceMode?: string | null;
  ttsProvider?: string | null;
  voiceLanguage?: string | null;
  [k: string]: unknown;
}

export interface BackupFile {
  file: string;
  sizeBytes: number;
  createdAt: number;
}

export interface AuditEntry {
  id: string;
  ts: number;
  actor: string;
  action: string;
  target?: string | null;
  detail?: unknown;
}

export interface SecurityOverview {
  devices: Array<{ id: string; name: string; platform: string; lastSeenAt?: number | null }>;
  activeSessions: number;
  failedLogins24h: number;
  lastAudit: AuditEntry[];
  rateLimits: Array<{ key: string; windowSec: number; max: number }>;
}

// ---------- agents ----------

export interface ModelSelection {
  instanceId: string;
  model: string;
  effort?: string;
}

export type AgentActivity =
  | "working"
  | "waiting-on-you"
  | "idle"
  | "no-signal"
  | "dead"
  | "parked.computer"
  | string;

export interface AgentTask {
  threadId: string;
  title: string;
  createdAt?: number;
  updatedAt?: number;
  unread?: boolean;
  activity?: AgentActivity;
  busy?: boolean;
  archivedAt?: number;
}

export interface Agent {
  id: string;
  name: string;
  title: string;
  description: string;
  avatarUrl: string | null;
  color: string | null;
  activity: AgentActivity;
  busy: boolean;
  unread: boolean;
  model: ModelSelection | null;
  threadId: string;
  voice?: string | null;
  liveVoice?: string | null;
  approvalMode?: string | null;
  notifications: boolean;
  lastInteractionAt: number | null;
  tasks?: AgentTask[];
}

export interface ActivityEntry {
  at?: number;
  kind?: string;
  text?: string;
  label?: string;
  state?: string;
  [k: string]: unknown;
}

export interface AgentDetailRes {
  agent: Agent;
  activity: ActivityEntry[];
  overview?: unknown;
}

export interface ModelInstance {
  instanceId: string;
  name?: string;
  engine?: string;
  models?: Array<{ id: string; label?: string }>;
}

export interface ModelsCatalog {
  instances?: ModelInstance[];
}

export interface CallSettings {
  agentId: string;
  allowed: boolean;
  quietHours: { start: string; end: string } | null;
  maxDurationSec: number;
  modes: string[] | null;
  retry?: { maxAttempts?: number; backoffMin?: number } | null;
  quietNow?: boolean;
}

// ---------- conversations ----------

export interface ConversationSummary {
  threadId: string;
  agentId: string | null;
  agentName: string | null;
  agentAvatarUrl: string | null;
  title: string;
  preview?: string | null;
  lastMessagePreview?: string | null;
  updatedAt: number;
  unread?: boolean;
}

export interface OptionCard {
  title: string;
  subtitle: string;
  options: string[];
  requestId?: string;
  requestType?: "permission" | "question";
  answered?: string;
  tool?: string;
  allowKey?: string;
}

export interface AttachmentRef {
  kind: string;
  url: string;
  mime: string;
  name?: string;
  durationMs?: number;
}

export interface MessageActivity {
  tool: string;
  state?: string;
  spoken?: string;
  error?: string;
}

export interface Message {
  id: string;
  threadId: string;
  role: "user" | "bot";
  kind: string;
  text?: string;
  attachments?: AttachmentRef[];
  card?: OptionCard;
  activity?: MessageActivity;
  at: number;
  streaming?: boolean;
  itemId?: string;
  turnId?: string;
}

export interface MessagesPage {
  messages: Message[];
  hasMore: boolean;
}

export interface SearchHit {
  threadId?: string;
  messageId?: string;
  title?: string;
  snippet?: string;
  at?: number;
  kind?: string;
  [k: string]: unknown;
}

export interface SearchRes {
  hits?: SearchHit[];
}

// ---------- calls / voice ----------

export interface TranscriptLine {
  at: number;
  role: string;
  text: string;
}

export interface Call {
  id: string;
  agentId: string | null;
  agentName: string | null;
  agentAvatarUrl: string | null;
  direction: "outgoing" | "incoming";
  mode: "native" | "bridge" | "livekit";
  status: "ringing" | "active" | "ended" | "missed" | "declined" | "failed";
  startedAt: number;
  answeredAt?: number | null;
  endedAt?: number | null;
  durationSec?: number | null;
  endReason?: string | null;
  transcript?: TranscriptLine[];
}

export interface CallStartRes {
  call?: Call;
  session?: unknown;
  room?: { name?: string; token?: string } & Record<string, unknown>;
}

export interface VoiceConfig {
  mode: "native" | "bridge" | "livekit";
  stt: { provider: string; configured: boolean };
  tts: { provider: string; configured: boolean; voices?: Array<{ id: string; name: string }> };
  livekit?: { url: string | null; configured: boolean };
  native?: { available: boolean };
}

// ---------- notifications ----------

export interface MausNotification {
  id: string;
  kind: string;
  title: string;
  body?: string | null;
  threadId?: string | null;
  agentId?: string | null;
  read: boolean;
  createdAt: number;
}

// ---------- automations ----------

export interface AutomationTrigger {
  type: "schedule" | "webhook" | "event";
  cron?: string;
  everyMinutes?: number;
  event?: string;
  agentId?: string;
}

export interface AutomationAction {
  type: "agent_message" | "call_request";
  agentId: string;
  text?: string;
}

/** DB rows are returned snake_case for timestamps; trigger/action are JSON. */
export interface Automation {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  action: AutomationAction;
  webhookPath?: string;
  secret?: string;
  last_run_at?: number | null;
  next_run_at?: number | null;
  run_count?: number;
  created_at?: number;
  updated_at?: number;
}

export interface AutomationRun {
  id: string;
  automation_id: string;
  started_at: number;
  finished_at?: number | null;
  status: string;
  detail?: string | null;
}
