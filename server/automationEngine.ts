import crypto from "node:crypto";
import { generateWithAiProviders } from "./aiProviders.ts";
import { detectLanguageStyle } from "./brainEngine.ts";
import { lookupIndianNumberIntelligence } from "./indianTelecomIntel.ts";
import { analyzePublicDomain, analyzePublicIp } from "./networkIntelligence.ts";
import { containsLikelySecret, sanitizeText } from "./security.ts";
import { activateSelfProtection } from "./voiceAssistant.ts";

/* ---------------- Types ---------------- */
export type TriggerType =
  | "manual"
  | "daily"
  | "weekly"
  | "custom_interval"
  | "voice_command";

export type ConditionType =
  | "always"
  | "owner_verified"
  | "dns_risk_above"
  | "proxy_detected"
  | "time_window";

export type AutomationActionType =
  | "dns_check"
  | "ip_check"
  | "telecom_circle"
  | "ai_summary"
  | "create_reminder"
  | "notify_owner"
  | "android_open_app"
  | "android_set_alarm"
  | "android_dial_call"
  | "android_device_status"
  | "android_send_message_preview"
  | "owner_security_lock";

export interface AutomationTrigger {
  type: TriggerType;
  /** 24h time in HH:MM format for daily / weekly triggers */
  timeHHMM?: string;
  /** Browser timezone offset minutes (e.g., -330 for IST UTC+5:30) */
  timezoneOffsetMinutes?: number;
  /** 0 (Sun) .. 6 (Sat) for weekly triggers */
  daysOfWeek?: number[];
  /** Custom repeat interval in minutes (15 .. 10080) */
  intervalMinutes?: number;
  /** Optional phrase for voice-triggered workflows */
  voicePhrase?: string;
}

export interface AutomationCondition {
  id: string;
  type: ConditionType;
  threshold?: number;
  startHour?: number;
  endHour?: number;
}

export interface AutomationStep {
  id: string;
  title: string;
  actionType: AutomationActionType;
  params: Record<string, string | number | boolean>;
  requiresApproval: boolean;
  requiresOwner: boolean;
  requiresAndroidApp: boolean;
  maxRetries: number;
}

export interface AutomationWorkflow {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  status: "active" | "paused";
  isAdminWorkflow: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  steps: AutomationStep[];
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: WorkflowRun["status"] | null;
  createdAt: string;
  updatedAt: string;
}

export type RunStepStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "skipped"
  | "awaiting_approval"
  | "needs_android_app";

export interface RunStepResult {
  stepId: string;
  stepExecutionKey: string;
  title: string;
  actionType: AutomationActionType;
  status: RunStepStatus;
  attempts: number;
  maxRetries: number;
  alreadySucceeded: boolean;
  requiresApproval: boolean;
  requiresOwner: boolean;
  requiresAndroidApp: boolean;
  outputSummary: string;
  outputData?: Record<string, unknown>;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  ownerId: string;
  mode: "live" | "test_dry_run";
  triggeredBy: "manual" | "schedule" | "voice" | "approval_resume";
  idempotencyKey: string;
  status: "running" | "completed" | "failed" | "awaiting_approval" | "cancelled";
  currentStepIndex: number;
  steps: RunStepResult[];
  finalSummary: string;
  cancelRequested: boolean;
  startedAt: string;
  finishedAt?: string;
}

export interface AutomationNotification {
  id: string;
  ownerId: string;
  category: "reminder" | "completion" | "failure" | "permission" | "approval";
  title: string;
  message: string;
  read: boolean;
  relatedRunId?: string;
  relatedWorkflowId?: string;
  createdAt: string;
}

export interface NotificationPrefs {
  completion: boolean;
  failure: boolean;
  approval: boolean;
  reminder: boolean;
  spokenFeedback: boolean;
  quietHoursEnabled: boolean;
}

export interface AutomationAuditEntry {
  id: string;
  ts: string;
  ownerId: string;
  actor: "owner" | "guest" | "scheduler" | "system";
  event: string;
  detail: string;
  workflowId?: string;
  runId?: string;
}

export interface ActionCatalogItem {
  actionType: AutomationActionType;
  label: string;
  labelHi: string;
  category: "live_server" | "android_companion" | "owner_security";
  requiresApprovalByDefault: boolean;
  requiresOwnerByDefault: boolean;
  requiresAndroidApp: boolean;
  capabilityStatus: "Ready" | "Needs Android App" | "Owner Only";
  paramHint: string;
}

export const ACTION_CATALOG: ActionCatalogItem[] = [
  {
    actionType: "dns_check",
    label: "DNS & Domain Security Check",
    labelHi: "DNS और डोमेन सुरक्षा जांच",
    category: "live_server",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: false,
    capabilityStatus: "Ready",
    paramHint: "target: public domain (e.g. google.com)",
  },
  {
    actionType: "ip_check",
    label: "Public IP & Network Check",
    labelHi: "सार्वजनिक IP और नेटवर्क जांच",
    category: "live_server",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: false,
    capabilityStatus: "Ready",
    paramHint: "target: public IPv4/IPv6 (e.g. 8.8.8.8)",
  },
  {
    actionType: "telecom_circle",
    label: "Indian Telecom Circle Lookup (4-digit prefix)",
    labelHi: "भारतीय टेलीकॉम सर्किल जांच (4 अंक)",
    category: "live_server",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: false,
    capabilityStatus: "Ready",
    paramHint: "target: 10-digit Indian mobile (privacy-safe prefix only)",
  },
  {
    actionType: "ai_summary",
    label: "AI Summary of Previous Step Results",
    labelHi: "पिछले चरणों का AI सारांश",
    category: "live_server",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: false,
    capabilityStatus: "Ready",
    paramHint: "instruction: short summary goal",
  },
  {
    actionType: "create_reminder",
    label: "Create Smart Reminder Notification",
    labelHi: "स्मार्ट रिमाइंडर सूचना बनाएं",
    category: "live_server",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: false,
    capabilityStatus: "Ready",
    paramHint: "message: reminder text",
  },
  {
    actionType: "notify_owner",
    label: "Send Owner Dashboard Alert",
    labelHi: "मालिक डैशबोर्ड अलर्ट भेजें",
    category: "live_server",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: false,
    capabilityStatus: "Ready",
    paramHint: "message: alert summary",
  },
  {
    actionType: "android_open_app",
    label: "Open Android App (Companion Required)",
    labelHi: "Android ऐप खोलें (कंपैनियन आवश्यक)",
    category: "android_companion",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: true,
    capabilityStatus: "Needs Android App",
    paramHint: "target: app name (YouTube, Chrome, Maps, WhatsApp)",
  },
  {
    actionType: "android_set_alarm",
    label: "Set OS Alarm (Companion Required)",
    labelHi: "सिस्टम अलार्म सेट करें (कंपैनियन आवश्यक)",
    category: "android_companion",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: true,
    capabilityStatus: "Needs Android App",
    paramHint: "time: HH:MM, label: alarm title",
  },
  {
    actionType: "android_device_status",
    label: "Read Phone Battery/Status (Companion Required)",
    labelHi: "फ़ोन बैटरी/स्थिति पढ़ें (कंपैनियन आवश्यक)",
    category: "android_companion",
    requiresApprovalByDefault: false,
    requiresOwnerByDefault: false,
    requiresAndroidApp: true,
    capabilityStatus: "Needs Android App",
    paramHint: "none",
  },
  {
    actionType: "android_dial_call",
    label: "Open Dialer for Call (Approval + Companion)",
    labelHi: "कॉल के लिए डायलर खोलें (पुष्टि + कंपैनियन)",
    category: "android_companion",
    requiresApprovalByDefault: true,
    requiresOwnerByDefault: false,
    requiresAndroidApp: true,
    capabilityStatus: "Needs Android App",
    paramHint: "target: phone number (uses ACTION_DIAL, never silent call)",
  },
  {
    actionType: "android_send_message_preview",
    label: "Message Draft Approval (High Impact)",
    labelHi: "संदेश ड्राफ़्ट पुष्टि (उच्च प्रभाव)",
    category: "android_companion",
    requiresApprovalByDefault: true,
    requiresOwnerByDefault: true,
    requiresAndroidApp: true,
    capabilityStatus: "Needs Android App",
    paramHint: "target: recipient, message: draft text",
  },
  {
    actionType: "owner_security_lock",
    label: "Activate Defensive Self-Protection Lock",
    labelHi: "रक्षात्मक आत्म-सुरक्षा लॉक सक्रिय करें",
    category: "owner_security",
    requiresApprovalByDefault: true,
    requiresOwnerByDefault: true,
    requiresAndroidApp: false,
    capabilityStatus: "Owner Only",
    paramHint: "reason: optional security reason",
  },
];

const ACTION_MAP = new Map<AutomationActionType, ActionCatalogItem>(
  ACTION_CATALOG.map((item) => [item.actionType, item])
);

const VALID_TRIGGER_TYPES = new Set<TriggerType>([
  "manual",
  "daily",
  "weekly",
  "custom_interval",
  "voice_command",
]);

const VALID_CONDITION_TYPES = new Set<ConditionType>([
  "always",
  "owner_verified",
  "dns_risk_above",
  "proxy_detected",
  "time_window",
]);

const UNSAFE_CODE_RE =
  /(\beval\s*\(|\bnew\s+Function\b|\bchild_process\b|\bexecSync?\s*\(|\bspawn\s*\(|<\s*script\b|javascript:|require\s*\(\s*['"]fs['"]\))/i;

const DEFAULT_PREFS: NotificationPrefs = {
  completion: true,
  failure: true,
  approval: true,
  reminder: true,
  spokenFeedback: true,
  quietHoursEnabled: false,
};

/* ---------------- Bounded In-Memory Stores ---------------- */
interface OwnerAutomationState {
  workflows: AutomationWorkflow[];
  runs: WorkflowRun[];
  notifications: AutomationNotification[];
  prefs: NotificationPrefs;
  idempotencyIndex: Map<string, string>; // key -> runId
  updatedAt: number;
}

const MAX_OWNERS = 150;
const MAX_WORKFLOWS_PER_OWNER = 40;
const MAX_RUNS_PER_OWNER = 80;
const MAX_NOTIFS_PER_OWNER = 60;
const MAX_AUDIT_ENTRIES = 120;

const ownerStates = new Map<string, OwnerAutomationState>();
const auditLog: AutomationAuditEntry[] = [];
let schedulerTimer: ReturnType<typeof setInterval> | null = null;

function getState(ownerId: string): OwnerAutomationState {
  let state = ownerStates.get(ownerId);
  if (!state) {
    if (ownerStates.size >= MAX_OWNERS) {
      const oldest = Array.from(ownerStates.entries()).sort(
        (a, b) => a[1].updatedAt - b[1].updatedAt
      )[0];
      if (oldest) ownerStates.delete(oldest[0]);
    }
    state = {
      workflows: [],
      runs: [],
      notifications: [],
      prefs: { ...DEFAULT_PREFS },
      idempotencyIndex: new Map(),
      updatedAt: Date.now(),
    };
    ownerStates.set(ownerId, state);
  }
  state.updatedAt = Date.now();
  return state;
}

export function recordAutomationAudit(
  ownerId: string,
  actor: AutomationAuditEntry["actor"],
  event: string,
  detail: string,
  refs?: { workflowId?: string; runId?: string }
) {
  auditLog.unshift({
    id: `aud_${crypto.randomBytes(5).toString("hex")}`,
    ts: new Date().toISOString(),
    ownerId,
    actor,
    event,
    detail: detail.slice(0, 320),
    workflowId: refs?.workflowId,
    runId: refs?.runId,
  });
  if (auditLog.length > MAX_AUDIT_ENTRIES) {
    auditLog.length = MAX_AUDIT_ENTRIES;
  }
}

function pushNotification(
  ownerId: string,
  category: AutomationNotification["category"],
  title: string,
  message: string,
  refs?: { relatedRunId?: string; relatedWorkflowId?: string }
) {
  const st = getState(ownerId);
  if (category === "completion" && !st.prefs.completion) return;
  if (category === "failure" && !st.prefs.failure) return;
  if (category === "approval" && !st.prefs.approval) return;
  if (category === "reminder" && !st.prefs.reminder) return;

  const notif: AutomationNotification = {
    id: `ntf_${crypto.randomBytes(5).toString("hex")}`,
    ownerId,
    category,
    title: title.slice(0, 120),
    message: message.slice(0, 320),
    read: false,
    relatedRunId: refs?.relatedRunId,
    relatedWorkflowId: refs?.relatedWorkflowId,
    createdAt: new Date().toISOString(),
  };
  st.notifications = [notif, ...st.notifications].slice(0, MAX_NOTIFS_PER_OWNER);
}

/* ---------------- Next Scheduled Execution Calculator ---------------- */
export function computeNextRunAt(trigger: AutomationTrigger, fromMs = Date.now()): string | null {
  if (trigger.type === "manual" || trigger.type === "voice_command") {
    return null;
  }
  if (trigger.type === "custom_interval") {
    const mins = Math.min(10080, Math.max(15, Number(trigger.intervalMinutes || 60)));
    return new Date(fromMs + mins * 60_000).toISOString();
  }

  const timeMatch = (trigger.timeHHMM || "09:00").match(/^(\d{1,2}):(\d{2})$/);
  const hh = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 9;
  const mm = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  // timezoneOffsetMinutes matches JS Date.getTimezoneOffset() (IST = -330)
  const tzOffsetMs = Number.isFinite(trigger.timezoneOffsetMinutes)
    ? Number(trigger.timezoneOffsetMinutes) * 60_000
    : 0;

  // Compute target in caller's local wall-clock shifted onto UTC fields
  const localNow = new Date(fromMs - tzOffsetMs);
  const candidateLocal = new Date(
    Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate(),
      hh,
      mm,
      0,
      0
    )
  );

  if (trigger.type === "daily") {
    if (candidateLocal.getTime() <= localNow.getTime() + 1000) {
      candidateLocal.setUTCDate(candidateLocal.getUTCDate() + 1);
    }
    return new Date(candidateLocal.getTime() + tzOffsetMs).toISOString();
  }

  // weekly
  const allowedDays =
    Array.isArray(trigger.daysOfWeek) && trigger.daysOfWeek.length > 0
      ? trigger.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [1]; // default Monday
  for (let offset = 0; offset <= 7; offset++) {
    const test = new Date(candidateLocal.getTime());
    test.setUTCDate(test.getUTCDate() + offset);
    if (allowedDays.includes(test.getUTCDay()) && test.getTime() > localNow.getTime() + 1000) {
      return new Date(test.getTime() + tzOffsetMs).toISOString();
    }
  }
  candidateLocal.setUTCDate(candidateLocal.getUTCDate() + 7);
  return new Date(candidateLocal.getTime() + tzOffsetMs).toISOString();
}

/* ---------------- Strict Validation (Blocks Unknown Code & Secrets) ---------------- */
export interface WorkflowDraftInput {
  name?: unknown;
  description?: unknown;
  isAdminWorkflow?: unknown;
  trigger?: unknown;
  conditions?: unknown;
  steps?: unknown;
}

export function validateWorkflowDraft(input: WorkflowDraftInput): {
  valid: boolean;
  errors: string[];
  warnings: string[];
  normalized?: {
    name: string;
    description: string;
    isAdminWorkflow: boolean;
    trigger: AutomationTrigger;
    conditions: AutomationCondition[];
    steps: AutomationStep[];
  };
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  const name = typeof input.name === "string" ? sanitizeText(input.name, 100) : null;
  if (!name) errors.push("Workflow name is required (max 100 characters).");
  if (name && (UNSAFE_CODE_RE.test(name) || containsLikelySecret(name))) {
    errors.push("Workflow name cannot contain executable code or secret credentials.");
  }

  const description =
    typeof input.description === "string" ? input.description.trim().slice(0, 320) : "";
  if (description && (UNSAFE_CODE_RE.test(description) || containsLikelySecret(description))) {
    errors.push("Workflow description cannot contain executable code or secrets.");
  }

  const rawTrigger = (input.trigger && typeof input.trigger === "object"
    ? input.trigger
    : { type: "manual" }) as Record<string, unknown>;
  const triggerType: TriggerType = VALID_TRIGGER_TYPES.has(rawTrigger.type as TriggerType)
    ? (rawTrigger.type as TriggerType)
    : "manual";

  const trigger: AutomationTrigger = { type: triggerType };
  if (triggerType === "daily" || triggerType === "weekly") {
    const timeStr = typeof rawTrigger.timeHHMM === "string" ? rawTrigger.timeHHMM.trim() : "09:00";
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(timeStr)) {
      errors.push("Trigger time must be valid 24-hour HH:MM format (e.g., 09:00 or 21:30).");
    } else {
      trigger.timeHHMM = timeStr.length === 4 ? `0${timeStr}` : timeStr;
    }
    if (typeof rawTrigger.timezoneOffsetMinutes === "number") {
      trigger.timezoneOffsetMinutes = Math.max(-840, Math.min(840, Math.round(rawTrigger.timezoneOffsetMinutes)));
    }
  }
  if (triggerType === "weekly") {
    const days = Array.isArray(rawTrigger.daysOfWeek)
      ? rawTrigger.daysOfWeek
          .map((d) => Number(d))
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [];
    if (days.length === 0) {
      errors.push("Select at least one day of the week for a weekly trigger.");
    } else {
      trigger.daysOfWeek = Array.from(new Set(days)).sort();
    }
  }
  if (triggerType === "custom_interval") {
    const mins = Number(rawTrigger.intervalMinutes);
    if (!Number.isFinite(mins) || mins < 15 || mins > 10080) {
      errors.push("Custom interval must be between 15 minutes and 10,080 minutes (7 days).");
    } else {
      trigger.intervalMinutes = Math.round(mins);
    }
  }
  if (triggerType === "voice_command" && typeof rawTrigger.voicePhrase === "string") {
    const vp = rawTrigger.voicePhrase.trim().slice(0, 120);
    if (UNSAFE_CODE_RE.test(vp) || containsLikelySecret(vp)) {
      errors.push("Voice trigger phrase contains unsafe content.");
    } else if (vp) {
      trigger.voicePhrase = vp;
    }
  }

  const rawConditions = Array.isArray(input.conditions) ? input.conditions : [];
  const conditions: AutomationCondition[] = rawConditions
    .slice(0, 6)
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object")
    .map((c, idx) => {
      const cType = VALID_CONDITION_TYPES.has(c.type as ConditionType)
        ? (c.type as ConditionType)
        : "always";
      const out: AutomationCondition = {
        id: typeof c.id === "string" && c.id.length <= 40 ? c.id : `cnd_${idx}`,
        type: cType,
      };
      if (cType === "dns_risk_above") {
        out.threshold = Math.min(100, Math.max(0, Number(c.threshold ?? 40)));
      }
      if (cType === "time_window") {
        out.startHour = Math.min(23, Math.max(0, Number(c.startHour ?? 8)));
        out.endHour = Math.min(23, Math.max(0, Number(c.endHour ?? 22)));
      }
      return out;
    });

  const rawSteps = Array.isArray(input.steps) ? input.steps : [];
  if (rawSteps.length === 0) {
    errors.push("Add at least one action step to activate this workflow.");
  }

  const steps: AutomationStep[] = [];
  let hasAdminStep = input.isAdminWorkflow === true;
  for (let i = 0; i < Math.min(rawSteps.length, 10); i++) {
    const s = rawSteps[i] as Record<string, unknown>;
    if (!s || typeof s !== "object") continue;
    const actionType = String(s.actionType || "") as AutomationActionType;
    const meta = ACTION_MAP.get(actionType);
    if (!meta) {
      errors.push(`Step ${i + 1} uses an unsupported or untrusted action type: "${actionType}".`);
      continue;
    }
    const rawParams =
      s.params && typeof s.params === "object" ? (s.params as Record<string, unknown>) : {};
    const safeParams: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(rawParams).slice(0, 8)) {
      const cleanKey = k.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 32);
      if (!cleanKey) continue;
      if (typeof v === "string") {
        if (UNSAFE_CODE_RE.test(v) || containsLikelySecret(v)) {
          errors.push(`Step ${i + 1} parameter "${cleanKey}" contains blocked code or secret text.`);
        } else {
          safeParams[cleanKey] = v.trim().slice(0, 300);
        }
      } else if (typeof v === "number" && Number.isFinite(v)) {
        safeParams[cleanKey] = v;
      } else if (typeof v === "boolean") {
        safeParams[cleanKey] = v;
      }
    }

    const title =
      typeof s.title === "string" && s.title.trim()
        ? s.title.trim().slice(0, 120)
        : meta.label;
    if (UNSAFE_CODE_RE.test(title) || containsLikelySecret(title)) {
      errors.push(`Step ${i + 1} title contains unsafe text or secret data.`);
    }

    const requiresApproval = meta.requiresApprovalByDefault || s.requiresApproval === true;
    const requiresOwner = meta.requiresOwnerByDefault || s.requiresOwner === true;
    if (requiresOwner) hasAdminStep = true;
    if (meta.requiresAndroidApp) {
      warnings.push(
        `Step ${i + 1} ("${title}") requires the native Android companion app (/android-companion/) to execute on a phone.`
      );
    }
    if (meta.requiresApprovalByDefault) {
      warnings.push(`Step ${i + 1} ("${title}") is high-impact and will pause for confirmation before running.`);
    }

    steps.push({
      id:
        typeof s.id === "string" && /^[a-zA-Z0-9_-]{4,48}$/.test(s.id)
          ? s.id
          : `astp_${crypto.randomBytes(4).toString("hex")}_${i}`,
      title,
      actionType,
      params: safeParams,
      requiresApproval,
      requiresOwner,
      requiresAndroidApp: meta.requiresAndroidApp,
      maxRetries: Math.min(2, Math.max(0, Number.isFinite(Number(s.maxRetries)) ? Math.round(Number(s.maxRetries)) : 1)),
    });
  }

  if (errors.length > 0 || !name) {
    return { valid: false, errors, warnings };
  }

  return {
    valid: true,
    errors: [],
    warnings,
    normalized: {
      name,
      description,
      isAdminWorkflow: hasAdminStep,
      trigger,
      conditions,
      steps,
    },
  };
}

/* ---------------- Workflow CRUD ---------------- */
export function createWorkflow(
  ownerId: string,
  draft: WorkflowDraftInput,
  actor: "owner" | "guest",
  hasOwnerAuth: boolean
): AutomationWorkflow {
  const checked = validateWorkflowDraft(draft);
  if (!checked.valid || !checked.normalized) {
    throw Object.assign(new Error(checked.errors.join(" ")), {
      status: 400,
      code: "VALIDATION_FAILED",
      errors: checked.errors,
    });
  }
  if (checked.normalized.isAdminWorkflow && !hasOwnerAuth) {
    recordAutomationAudit(
      ownerId,
      actor,
      "unauthorized_admin_workflow",
      `Blocked creation of admin workflow "${checked.normalized.name}" without owner verification.`
    );
    throw Object.assign(
      new Error("Owner PIN verification is required to create administrator workflows."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }

  const now = new Date().toISOString();
  const wf: AutomationWorkflow = {
    id: `wfl_${crypto.randomBytes(6).toString("hex")}`,
    ownerId,
    name: checked.normalized.name,
    description: checked.normalized.description,
    status: "active",
    isAdminWorkflow: checked.normalized.isAdminWorkflow,
    trigger: checked.normalized.trigger,
    conditions: checked.normalized.conditions,
    steps: checked.normalized.steps,
    nextRunAt: computeNextRunAt(checked.normalized.trigger),
    lastRunAt: null,
    lastRunStatus: null,
    createdAt: now,
    updatedAt: now,
  };
  const st = getState(ownerId);
  st.workflows = [wf, ...st.workflows].slice(0, MAX_WORKFLOWS_PER_OWNER);
  recordAutomationAudit(
    ownerId,
    actor,
    "workflow_created",
    `Created workflow "${wf.name}" (${wf.trigger.type}, ${wf.steps.length} steps).`,
    { workflowId: wf.id }
  );
  return wf;
}

export function updateWorkflow(
  ownerId: string,
  workflowId: string,
  updates: WorkflowDraftInput & { status?: "active" | "paused" },
  actor: "owner" | "guest",
  hasOwnerAuth: boolean
): AutomationWorkflow {
  const st = getState(ownerId);
  const idx = st.workflows.findIndex((w) => w.id === workflowId);
  if (idx === -1) {
    throw Object.assign(new Error("Workflow not found."), { status: 404, code: "NOT_FOUND" });
  }
  const existing = st.workflows[idx];
  if (existing.isAdminWorkflow && !hasOwnerAuth) {
    recordAutomationAudit(
      ownerId,
      actor,
      "unauthorized_admin_edit",
      `Blocked edit/toggle of admin workflow "${existing.name}" without owner verification.`,
      { workflowId }
    );
    throw Object.assign(
      new Error("Owner PIN verification is required to modify administrator workflows."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }

  // Pause/resume only shortcut
  if (
    updates.status &&
    !updates.name &&
    !updates.steps &&
    !updates.trigger &&
    !updates.conditions
  ) {
    const nextStatus = updates.status === "paused" ? "paused" : "active";
    existing.status = nextStatus;
    existing.nextRunAt = nextStatus === "active" ? computeNextRunAt(existing.trigger) : null;
    existing.updatedAt = new Date().toISOString();
    recordAutomationAudit(
      ownerId,
      actor,
      nextStatus === "paused" ? "workflow_paused" : "workflow_resumed",
      `${nextStatus === "paused" ? "Paused" : "Resumed"} workflow "${existing.name}".`,
      { workflowId }
    );
    return existing;
  }

  const checked = validateWorkflowDraft({
    name: updates.name ?? existing.name,
    description: updates.description ?? existing.description,
    isAdminWorkflow: updates.isAdminWorkflow ?? existing.isAdminWorkflow,
    trigger: updates.trigger ?? existing.trigger,
    conditions: updates.conditions ?? existing.conditions,
    steps: updates.steps ?? existing.steps,
  });
  if (!checked.valid || !checked.normalized) {
    throw Object.assign(new Error(checked.errors.join(" ")), {
      status: 400,
      code: "VALIDATION_FAILED",
      errors: checked.errors,
    });
  }
  if (checked.normalized.isAdminWorkflow && !hasOwnerAuth) {
    throw Object.assign(
      new Error("Owner PIN verification is required to add administrator steps."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }

  const nextStatus =
    updates.status === "paused"
      ? "paused"
      : updates.status === "active"
        ? "active"
        : existing.status;
  const updated: AutomationWorkflow = {
    ...existing,
    ...checked.normalized,
    status: nextStatus,
    nextRunAt: nextStatus === "active" ? computeNextRunAt(checked.normalized.trigger) : null,
    updatedAt: new Date().toISOString(),
  };
  st.workflows[idx] = updated;
  recordAutomationAudit(
    ownerId,
    actor,
    "workflow_updated",
    `Updated workflow "${updated.name}".`,
    { workflowId }
  );
  return updated;
}

export function deleteWorkflow(
  ownerId: string,
  workflowId: string,
  actor: "owner" | "guest",
  hasOwnerAuth: boolean
): boolean {
  const st = getState(ownerId);
  const existing = st.workflows.find((w) => w.id === workflowId);
  if (!existing) return false;
  if (existing.isAdminWorkflow && !hasOwnerAuth) {
    recordAutomationAudit(
      ownerId,
      actor,
      "unauthorized_admin_delete",
      `Blocked deletion of admin workflow "${existing.name}" without owner verification.`,
      { workflowId }
    );
    throw Object.assign(
      new Error("Owner PIN verification is required to delete administrator workflows."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }
  st.workflows = st.workflows.filter((w) => w.id !== workflowId);
  recordAutomationAudit(
    ownerId,
    actor,
    "workflow_deleted",
    `Deleted workflow "${existing.name}".`,
    { workflowId }
  );
  return true;
}

/* ---------------- Condition Evaluator (Safe, Deterministic) ---------------- */
function evaluateConditions(
  conditions: AutomationCondition[],
  context: { hasOwnerAuth: boolean; lastDnsRiskScore: number | null; lastProxyDetected: boolean }
): { pass: boolean; reason: string } {
  for (const cond of conditions) {
    if (cond.type === "owner_verified" && !context.hasOwnerAuth) {
      return { pass: false, reason: "Skipped: condition requires verified owner session." };
    }
    if (cond.type === "dns_risk_above") {
      const thresh = Number(cond.threshold ?? 40);
      if (context.lastDnsRiskScore === null || context.lastDnsRiskScore <= thresh) {
        return {
          pass: false,
          reason: `Skipped: DNS risk (${context.lastDnsRiskScore ?? "N/A"}) is not above ${thresh}.`,
        };
      }
    }
    if (cond.type === "proxy_detected" && !context.lastProxyDetected) {
      return { pass: false, reason: "Skipped: no Proxy/VPN signal detected in previous step." };
    }
    if (cond.type === "time_window") {
      const hr = new Date().getHours();
      const start = Number(cond.startHour ?? 8);
      const end = Number(cond.endHour ?? 22);
      const inside = start <= end ? hr >= start && hr <= end : hr >= start || hr <= end;
      if (!inside) {
        return { pass: false, reason: `Skipped: current hour (${hr}) outside ${start}:00–${end}:00 window.` };
      }
    }
  }
  return { pass: true, reason: "All conditions passed." };
}

/* ---------------- Real Safe Step Execution with Idempotency & Retries ---------------- */
function isNonRetryableError(message: string): boolean {
  return /(invalid|private|blocked|owner|permission|consent|unauthorized|400|403|404)/i.test(message);
}

async function executeSingleStepLive(
  ownerId: string,
  step: AutomationStep,
  runId: string,
  workflowId: string,
  prevSummaries: string[],
  hasOwnerAuth: boolean
): Promise<{
  status: RunStepStatus;
  summary: string;
  data?: Record<string, unknown>;
  error?: string;
  dnsRiskScore?: number;
  proxyDetected?: boolean;
}> {
  const target = String(step.params.target || "").trim();
  const message = String(step.params.message || step.params.instruction || step.title).trim();

  switch (step.actionType) {
    case "dns_check": {
      if (!target) return { status: "failed", summary: "", error: "Missing target domain." };
      const report = await analyzePublicDomain(target);
      if ("ok" in report && report.ok) {
        return {
          status: "completed",
          summary: `DNS audit for ${report.domain}: A=${report.dns.a.length}, MX=${report.dns.mx.length}, SPF=${report.dns.spfCheck.status}, DMARC=${report.dns.dmarcCheck.status}, Risk=${report.security.riskScore}/100 (${report.security.levelLabel}).`,
          data: {
            domain: report.domain,
            riskScore: report.security.riskScore,
            spf: report.dns.spfCheck.status,
            dmarc: report.dns.dmarcCheck.status,
          },
          dnsRiskScore: report.security.riskScore,
        };
      }
      return {
        status: "failed",
        summary: "",
        error: "error" in report ? report.error : "Domain analysis failed.",
      };
    }
    case "ip_check": {
      if (!target) return { status: "failed", summary: "", error: "Missing target IP address." };
      const report = await analyzePublicIp(target);
      if ("ok" in report && report.ok) {
        const isProxy = report.proxyVpn.isProxy === true || report.proxyVpn.isVpn === true;
        return {
          status: "completed",
          summary: `IP lookup for ${report.ip}: ${report.geolocation?.city || "Unknown"}, ${report.geolocation?.country || "Unknown"} · ISP: ${report.geolocation?.isp || "Unknown"} · Proxy/VPN: ${isProxy ? "Detected" : "None detected"}.`,
          data: {
            ip: report.ip,
            city: report.geolocation?.city,
            country: report.geolocation?.country,
            isp: report.geolocation?.isp,
            isProxy,
          },
          proxyDetected: isProxy,
        };
      }
      return {
        status: "failed",
        summary: "",
        error: "error" in report ? report.error : "Public IP lookup failed.",
      };
    }
    case "telecom_circle": {
      if (!target) return { status: "failed", summary: "", error: "Missing Indian mobile number." };
      const res = await lookupIndianNumberIntelligence(target, true);
      if (res.lookupPerformed && res.originalCircle) {
        return {
          status: "completed",
          summary: `Telecom circle (4-digit prefix only, NOT live GPS): ${res.originalCircle} · Operators: ${res.originalOperators.join(", ") || "Unknown"}.`,
          data: {
            prefix4: res.validation.prefix4,
            originalCircle: res.originalCircle,
          },
        };
      }
      return {
        status: "failed",
        summary: "",
        error: "Provide a valid 10-digit Indian mobile number for 4-digit prefix circle lookup.",
      };
    }
    case "ai_summary": {
      const joined = prevSummaries.slice(-5).join("\n");
      const aiRes = await generateWithAiProviders({
        prompt: `${message}\n\nPrevious step outputs:\n${joined || "No prior step outputs."}`,
        systemInstruction:
          "Summarize the verified automation results clearly in 2–4 crisp sentences. Do not invent facts or expose hidden reasoning.",
        task: "chat",
        preference: "fast",
        timeoutMs: 14_000,
      });
      return {
        status: "completed",
        summary: aiRes.text,
        data: { modelUsed: aiRes.modelUsed, provider: aiRes.provider },
      };
    }
    case "create_reminder": {
      pushNotification(ownerId, "reminder", step.title, message, {
        relatedRunId: runId,
        relatedWorkflowId: workflowId,
      });
      return {
        status: "completed",
        summary: `Reminder notification created: "${message}".`,
      };
    }
    case "notify_owner": {
      const combined = prevSummaries.length > 0 ? `${message} — ${prevSummaries[prevSummaries.length - 1]}` : message;
      pushNotification(ownerId, "completion", step.title, combined, {
        relatedRunId: runId,
        relatedWorkflowId: workflowId,
      });
      return {
        status: "completed",
        summary: `Owner notification delivered: "${message}".`,
      };
    }
    case "owner_security_lock": {
      if (!hasOwnerAuth) {
        return {
          status: "failed",
          summary: "",
          error: "Owner PIN verification required before activating Self-Protection lock.",
        };
      }
      activateSelfProtection(
        `Automation workflow locked sensitive actions: ${message}`,
        `ऑटोमेशन वर्कफ़्लो द्वारा संवेदनशील कार्य लॉक किए गए: ${message}`,
        "owner"
      );
      return {
        status: "completed",
        summary: "Defensive Self-Protection Mode activated and owner alerted.",
      };
    }
    case "android_open_app":
    case "android_set_alarm":
    case "android_device_status":
    case "android_dial_call":
    case "android_send_message_preview": {
      pushNotification(
        ownerId,
        "permission",
        `Android Companion Required: ${step.title}`,
        `This step uses official Android APIs from /android-companion/ and cannot execute inside a web server/browser.`,
        { relatedRunId: runId, relatedWorkflowId: workflowId }
      );
      return {
        status: "needs_android_app",
        summary: `Prepared Android action (${step.actionType}${target ? `: ${target}` : ""}). Needs native /android-companion/ app on a physical Android phone.`,
        data: { actionType: step.actionType, target, requiresConfirmation: step.requiresApproval },
      };
    }
    default:
      return { status: "failed", summary: "", error: "Unsupported action type." };
  }
}

async function continueRunExecution(
  run: WorkflowRun,
  wf: AutomationWorkflow,
  options: { hasOwnerAuth: boolean; skipApprovalForStepIndex?: number }
): Promise<WorkflowRun> {
  const st = getState(run.ownerId);
  const prevSummaries: string[] = [];
  let lastDnsRiskScore: number | null = null;
  let lastProxyDetected = false;

  // Gather prior completed context
  for (const s of run.steps) {
    if (s.status === "completed" && s.outputSummary) {
      prevSummaries.push(s.outputSummary);
      if (typeof s.outputData?.riskScore === "number") lastDnsRiskScore = s.outputData.riskScore;
      if (s.outputData?.isProxy === true) lastProxyDetected = true;
    }
  }

  for (let i = run.currentStepIndex; i < run.steps.length; i++) {
    if (run.cancelRequested) {
      run.status = "cancelled";
      run.finishedAt = new Date().toISOString();
      run.finalSummary = "Workflow cancelled by user before remaining steps executed.";
      recordAutomationAudit(run.ownerId, "owner", "run_cancelled", `Cancelled run ${run.id}.`, {
        workflowId: wf.id,
        runId: run.id,
      });
      break;
    }

    const stepResult = run.steps[i];
    const stepDef = wf.steps[i];
    run.currentStepIndex = i;

    // Idempotency guard: NEVER repeat a step that already succeeded!
    if (stepResult.alreadySucceeded || stepResult.status === "completed") {
      stepResult.alreadySucceeded = true;
      continue;
    }

    // Safe test dry-run mode
    if (run.mode === "test_dry_run") {
      stepResult.status = stepDef.requiresAndroidApp ? "needs_android_app" : "completed";
      stepResult.attempts = 1;
      stepResult.startedAt = new Date().toISOString();
      stepResult.finishedAt = new Date().toISOString();
      stepResult.outputSummary = stepDef.requiresAndroidApp
        ? `[DRY RUN] Validated Android step "${stepDef.title}" — requires native companion app.`
        : `[DRY RUN] Validated step "${stepDef.title}" (${stepDef.actionType}) safely with no external side effects.`;
      prevSummaries.push(stepResult.outputSummary);
      continue;
    }

    // Evaluate workflow conditions before executing side-effect step
    if (wf.conditions.length > 0 && i === 0) {
      const condCheck = evaluateConditions(wf.conditions, {
        hasOwnerAuth: options.hasOwnerAuth,
        lastDnsRiskScore,
        lastProxyDetected,
      });
      if (!condCheck.pass) {
        stepResult.status = "skipped";
        stepResult.outputSummary = condCheck.reason;
        run.finalSummary = condCheck.reason;
        for (let k = i + 1; k < run.steps.length; k++) {
          run.steps[k].status = "skipped";
          run.steps[k].outputSummary = condCheck.reason;
        }
        run.status = "completed";
        run.finishedAt = new Date().toISOString();
        break;
      }
    }

    // Conditional guard for post-step conditions (dns_risk_above, proxy_detected)
    const stepLevelConds = wf.conditions.filter(
      (c) => c.type === "dns_risk_above" || c.type === "proxy_detected"
    );
    if (i > 0 && stepLevelConds.length > 0) {
      const condCheck = evaluateConditions(stepLevelConds, {
        hasOwnerAuth: options.hasOwnerAuth,
        lastDnsRiskScore,
        lastProxyDetected,
      });
      if (!condCheck.pass) {
        stepResult.status = "skipped";
        stepResult.outputSummary = condCheck.reason;
        continue;
      }
    }

    // High-impact approval gate
    if (stepDef.requiresApproval && options.skipApprovalForStepIndex !== i) {
      stepResult.status = "awaiting_approval";
      stepResult.outputSummary = `Waiting for explicit approval before executing "${stepDef.title}".`;
      run.status = "awaiting_approval";
      pushNotification(
        run.ownerId,
        "approval",
        `Approval Required: ${wf.name}`,
        `Step "${stepDef.title}" requires your confirmation before continuing.`,
        { relatedRunId: run.id, relatedWorkflowId: wf.id }
      );
      recordAutomationAudit(
        run.ownerId,
        "system",
        "awaiting_approval",
        `Run ${run.id} paused awaiting approval for step "${stepDef.title}".`,
        { workflowId: wf.id, runId: run.id }
      );
      wf.lastRunStatus = "awaiting_approval";
      return run;
    }

    // Execute live with bounded safe retries (only on transient errors)
    stepResult.status = "running";
    stepResult.startedAt = new Date().toISOString();
    let succeeded = false;
    let lastError = "";
    const maxAttempts = 1 + Math.min(2, Math.max(0, stepDef.maxRetries));

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      stepResult.attempts = attempt;
      try {
        const res = await executeSingleStepLive(
          run.ownerId,
          stepDef,
          run.id,
          wf.id,
          prevSummaries,
          options.hasOwnerAuth
        );
        if (res.status === "failed") {
          lastError = res.error || "Step failed.";
          if (attempt < maxAttempts && !isNonRetryableError(lastError)) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
            continue;
          }
          stepResult.status = "failed";
          stepResult.error = lastError;
          stepResult.outputSummary = lastError;
          break;
        }
        stepResult.status = res.status;
        stepResult.outputSummary = res.summary;
        stepResult.outputData = res.data;
        if (res.status === "completed") {
          stepResult.alreadySucceeded = true;
          prevSummaries.push(res.summary);
          if (typeof res.dnsRiskScore === "number") lastDnsRiskScore = res.dnsRiskScore;
          if (res.proxyDetected === true) lastProxyDetected = true;
        }
        succeeded = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Unexpected step error.";
        if (attempt < maxAttempts && !isNonRetryableError(lastError)) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
          continue;
        }
        stepResult.status = "failed";
        stepResult.error = lastError;
        stepResult.outputSummary = lastError;
        break;
      }
    }

    stepResult.finishedAt = new Date().toISOString();
    if (!succeeded) {
      run.status = "failed";
      run.finishedAt = new Date().toISOString();
      run.finalSummary = `Failed at step ${i + 1} ("${stepDef.title}"): ${lastError}`;
      pushNotification(run.ownerId, "failure", `Workflow Failed: ${wf.name}`, run.finalSummary, {
        relatedRunId: run.id,
        relatedWorkflowId: wf.id,
      });
      recordAutomationAudit(run.ownerId, "system", "run_failed", run.finalSummary, {
        workflowId: wf.id,
        runId: run.id,
      });
      wf.lastRunAt = run.finishedAt;
      wf.lastRunStatus = "failed";
      return run;
    }
  }

  if (run.status === "running") {
    run.status = "completed";
    run.finishedAt = new Date().toISOString();
    const androidPending = run.steps.filter((s) => s.status === "needs_android_app").length;
    run.finalSummary =
      run.mode === "test_dry_run"
        ? `Safe test dry-run passed (${run.steps.length} step(s) validated with zero external changes).`
        : androidPending > 0
          ? `Completed with ${androidPending} step(s) waiting for native Android companion app.`
          : `Completed all ${run.steps.length} step(s) successfully.`;
    if (run.mode === "live") {
      pushNotification(run.ownerId, "completion", `Completed: ${wf.name}`, run.finalSummary, {
        relatedRunId: run.id,
        relatedWorkflowId: wf.id,
      });
    }
    recordAutomationAudit(run.ownerId, "system", "run_completed", run.finalSummary, {
      workflowId: wf.id,
      runId: run.id,
    });
  }

  wf.lastRunAt = run.finishedAt || new Date().toISOString();
  wf.lastRunStatus = run.status;
  st.updatedAt = Date.now();
  return run;
}

export async function startWorkflowRun(
  ownerId: string,
  workflowId: string,
  options: {
    mode: "live" | "test_dry_run";
    triggeredBy: WorkflowRun["triggeredBy"];
    hasOwnerAuth: boolean;
    idempotencyKey?: string;
  }
): Promise<{ run: WorkflowRun; deduplicated: boolean }> {
  const st = getState(ownerId);
  const wf = st.workflows.find((w) => w.id === workflowId);
  if (!wf) {
    throw Object.assign(new Error("Workflow not found."), { status: 404, code: "NOT_FOUND" });
  }
  if (wf.isAdminWorkflow && !options.hasOwnerAuth && options.mode === "live") {
    throw Object.assign(
      new Error("Owner PIN verification is required to execute administrator workflows."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }

  if (options.idempotencyKey) {
    const existingRunId = st.idempotencyIndex.get(options.idempotencyKey);
    if (existingRunId) {
      const existingRun = st.runs.find((r) => r.id === existingRunId);
      if (existingRun) {
        return { run: existingRun, deduplicated: true };
      }
    }
  }

  const idemKey = options.idempotencyKey || `idk_${crypto.randomBytes(8).toString("hex")}`;
  const runId = `run_${crypto.randomBytes(6).toString("hex")}`;
  const run: WorkflowRun = {
    id: runId,
    workflowId: wf.id,
    workflowName: wf.name,
    ownerId,
    mode: options.mode,
    triggeredBy: options.triggeredBy,
    idempotencyKey: idemKey,
    status: "running",
    currentStepIndex: 0,
    steps: wf.steps.map((s) => ({
      stepId: s.id,
      stepExecutionKey: `${runId}:${s.id}`,
      title: s.title,
      actionType: s.actionType,
      status: "pending",
      attempts: 0,
      maxRetries: s.maxRetries,
      alreadySucceeded: false,
      requiresApproval: s.requiresApproval,
      requiresOwner: s.requiresOwner,
      requiresAndroidApp: s.requiresAndroidApp,
      outputSummary: "",
    })),
    finalSummary: "",
    cancelRequested: false,
    startedAt: new Date().toISOString(),
  };

  st.runs = [run, ...st.runs].slice(0, MAX_RUNS_PER_OWNER);
  st.idempotencyIndex.set(idemKey, run.id);
  recordAutomationAudit(
    ownerId,
    options.triggeredBy === "schedule" ? "scheduler" : options.hasOwnerAuth ? "owner" : "guest",
    "run_started",
    `Started ${options.mode} run for "${wf.name}" (${options.triggeredBy}).`,
    { workflowId: wf.id, runId: run.id }
  );

  await continueRunExecution(run, wf, { hasOwnerAuth: options.hasOwnerAuth });
  return { run, deduplicated: false };
}

export async function decideRunApproval(
  ownerId: string,
  runId: string,
  decision: "approve" | "reject",
  hasOwnerAuth: boolean
): Promise<WorkflowRun> {
  const st = getState(ownerId);
  const run = st.runs.find((r) => r.id === runId);
  if (!run) {
    throw Object.assign(new Error("Workflow run not found."), { status: 404, code: "NOT_FOUND" });
  }
  if (run.status !== "awaiting_approval") {
    throw Object.assign(new Error("This workflow run is not awaiting approval."), {
      status: 409,
      code: "NOT_AWAITING_APPROVAL",
    });
  }
  const step = run.steps[run.currentStepIndex];
  if (step?.requiresOwner && !hasOwnerAuth) {
    throw Object.assign(
      new Error("Owner PIN verification is required to approve this step."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }
  const wf = st.workflows.find((w) => w.id === run.workflowId);
  if (!wf) {
    throw Object.assign(new Error("Parent workflow no longer exists."), { status: 404, code: "NOT_FOUND" });
  }

  if (decision === "reject") {
    step.status = "skipped";
    step.outputSummary = "Rejected by owner — step did not execute.";
    run.status = "cancelled";
    run.finishedAt = new Date().toISOString();
    run.finalSummary = `Stopped after owner rejected step "${step.title}".`;
    wf.lastRunStatus = "cancelled";
    recordAutomationAudit(ownerId, "owner", "approval_rejected", run.finalSummary, {
      workflowId: wf.id,
      runId: run.id,
    });
    return run;
  }

  recordAutomationAudit(
    ownerId,
    "owner",
    "approval_granted",
    `Approved step "${step.title}" in run ${run.id}.`,
    { workflowId: wf.id, runId: run.id }
  );
  run.status = "running";
  return continueRunExecution(run, wf, {
    hasOwnerAuth,
    skipApprovalForStepIndex: run.currentStepIndex,
  });
}

export function cancelWorkflowRun(ownerId: string, runId: string): WorkflowRun {
  const st = getState(ownerId);
  const run = st.runs.find((r) => r.id === runId);
  if (!run) {
    throw Object.assign(new Error("Workflow run not found."), { status: 404, code: "NOT_FOUND" });
  }
  if (run.status === "completed" || run.status === "cancelled" || run.status === "failed") {
    return run;
  }
  run.cancelRequested = true;
  run.status = "cancelled";
  run.finishedAt = new Date().toISOString();
  run.finalSummary = "Cancelled by user.";
  recordAutomationAudit(ownerId, "owner", "run_cancelled", `Cancelled run ${run.id}.`, {
    workflowId: run.workflowId,
    runId: run.id,
  });
  return run;
}

/* ---------------- Natural Language Voice/Text Parser (Hindi, English, Hinglish) ---------------- */
export async function parseNaturalLanguageWorkflow(
  text: string,
  uiLang: "en" | "hi",
  timezoneOffsetMinutes = -330
) {
  const detectedLang = detectLanguageStyle(text, uiLang);
  const clean = text.trim().slice(0, 600);

  if (UNSAFE_CODE_RE.test(clean) || containsLikelySecret(clean)) {
    throw Object.assign(
      new Error("Command rejected because it appears to contain unsafe code or secret credentials."),
      { status: 400, code: "UNSAFE_COMMAND" }
    );
  }

  const schema = {
    type: "object",
    properties: {
      name: { type: "string" },
      description: { type: "string" },
      trigger: {
        type: "object",
        properties: {
          type: { type: "string" },
          timeHHMM: { type: "string" },
          intervalMinutes: { type: "number" },
          daysOfWeek: { type: "array", items: { type: "number" } },
        },
        required: ["type"],
      },
      steps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            actionType: { type: "string" },
            target: { type: "string" },
            message: { type: "string" },
          },
          required: ["title", "actionType"],
        },
      },
      readbackEn: { type: "string" },
      readbackHi: { type: "string" },
    },
    required: ["name", "trigger", "steps", "readbackEn", "readbackHi"],
  };

  let draft: WorkflowDraftInput | null = null;
  let readbackEn = "";
  let readbackHi = "";
  let liveAi = false;
  let modelUsed: string | null = null;

  try {
    const allowedList = ACTION_CATALOG.map((a) => a.actionType).join(", ");
    const aiRes = await generateWithAiProviders({
      prompt: `Convert this user automation command (English, Hindi, or Hinglish) into a safe structured workflow:\n"${clean}"\nAllowed actionType values ONLY: ${allowedList}\nAllowed trigger.type values: manual, daily, weekly, custom_interval, voice_command.\nGenerate concise readbackEn and readbackHi summaries explaining exactly what will happen before running.`,
      systemInstruction:
        "You are ASURA's safe automation parser. Use ONLY the allowed actionType values. Never invent code or secrets. For calls use android_dial_call. For alarms use android_set_alarm. For DNS use dns_check. For IP use ip_check.",
      task: "reasoning",
      preference: "fast",
      jsonSchema: schema,
      timeoutMs: 14_000,
    });
    const parsed = JSON.parse(aiRes.text) as {
      name?: string;
      description?: string;
      trigger?: Record<string, unknown>;
      steps?: Array<{ title?: string; actionType?: string; target?: string; message?: string }>;
      readbackEn?: string;
      readbackHi?: string;
    };
    const triggerObj = parsed.trigger || { type: "manual" };
    draft = {
      name: parsed.name || clean.slice(0, 60),
      description: parsed.description || clean,
      trigger: { ...triggerObj, timezoneOffsetMinutes },
      steps: (parsed.steps || []).map((s) => ({
        title: s.title || s.actionType,
        actionType: s.actionType,
        params: {
          ...(s.target ? { target: s.target } : {}),
          ...(s.message ? { message: s.message } : {}),
        },
      })),
    };
    readbackEn = parsed.readbackEn || `Prepared workflow "${parsed.name}".`;
    readbackHi = parsed.readbackHi || `"${parsed.name}" वर्कफ़्लो तैयार किया गया।`;
    liveAi = true;
    modelUsed = aiRes.modelUsed;
  } catch {
    // Deterministic safe fallback parser
    const lower = clean.toLowerCase();
    const trigger: AutomationTrigger = { type: "manual", timezoneOffsetMinutes };
    const timeMatch = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|बजे)?/);
    if (/(every day|daily|roz|रोज़|प्रतिदिन|हर दिन)/i.test(clean)) {
      trigger.type = "daily";
      let h = timeMatch ? Number(timeMatch[1]) : 9;
      if (timeMatch?.[3] === "pm" && h < 12) h += 12;
      if (timeMatch?.[3] === "am" && h === 12) h = 0;
      trigger.timeHHMM = `${String(Math.min(23, Math.max(0, h))).padStart(2, "0")}:${timeMatch?.[2] || "00"}`;
    } else if (/(weekly|monday|har somwar|हर सोमवार|हर सप्ताह)/i.test(clean)) {
      trigger.type = "weekly";
      trigger.daysOfWeek = [1];
      trigger.timeHHMM = "09:00";
    }

    const steps: Array<Record<string, unknown>> = [];
    const domainMatch = clean.match(/\b([a-zA-Z0-9-]+\.[a-zA-Z]{2,12})\b/);
    const ipMatch = clean.match(/\b((?:\d{1,3}\.){3}\d{1,3})\b/);
    if (/dns|domain|spf|dmarc|डोमेन/i.test(clean) && domainMatch) {
      steps.push({ title: `Check DNS for ${domainMatch[1]}`, actionType: "dns_check", params: { target: domainMatch[1] } });
    }
    if (/\bip\b|network/i.test(clean) && ipMatch) {
      steps.push({ title: `Check IP ${ipMatch[1]}`, actionType: "ip_check", params: { target: ipMatch[1] } });
    }
    if (/alarm|अलार्म/i.test(clean)) {
      steps.push({ title: "Set OS Alarm", actionType: "android_set_alarm", params: { time: trigger.timeHHMM || "07:00", label: "ASURA Alarm" } });
    }
    if (/call|कॉल/i.test(clean)) {
      const numMatch = clean.match(/\b(\d{5,13})\b/);
      steps.push({ title: "Open Dialer (Confirm Call)", actionType: "android_dial_call", params: { target: numMatch?.[1] || "" } });
    }
    if (/battery|बैटरी/i.test(clean)) {
      steps.push({ title: "Check Device Battery Status", actionType: "android_device_status", params: {} });
    }
    if (/notify|remind|याद|अलर्ट|बता/i.test(clean) || steps.length === 0) {
      steps.push({ title: "Send Reminder Notification", actionType: "create_reminder", params: { message: clean } });
    }

    draft = {
      name: clean.slice(0, 60),
      description: clean,
      trigger,
      steps,
    };
    readbackEn = `I prepared a ${trigger.type} workflow "${draft.name}" with ${steps.length} step(s). Please confirm before running.`;
    readbackHi = `मैंने "${draft.name}" के लिए ${steps.length} चरणों वाला वर्कफ़्लो तैयार किया है। चलाने से पहले कृपया पुष्टि करें।`;
  }

  const validation = validateWorkflowDraft(draft);
  return {
    ok: true,
    detectedLanguage: detectedLang,
    liveAi,
    modelUsed,
    readbackEn,
    readbackHi,
    validation,
    draft: validation.normalized ?? draft,
  };
}

/* ---------------- Notifications & Dashboard ---------------- */
export function getAutomationDashboard(ownerId: string) {
  const st = getState(ownerId);
  const activeAutomations = st.workflows.filter((w) => w.status === "active").length;
  const scheduledTasks = st.workflows.filter(
    (w) => w.status === "active" && Boolean(w.nextRunAt)
  ).length;
  const runningWorkflows = st.runs.filter((r) => r.status === "running").length;
  const completedTasks = st.runs.filter((r) => r.status === "completed").length;
  const failedTasks = st.runs.filter((r) => r.status === "failed").length;
  const pendingApprovals = st.runs.filter((r) => r.status === "awaiting_approval").length;

  return {
    counts: {
      activeAutomations,
      scheduledTasks,
      runningWorkflows,
      completedTasks,
      failedTasks,
      pendingApprovals,
    },
    workflows: [...st.workflows],
    runs: [...st.runs.slice(0, 30)],
    notifications: [...st.notifications.slice(0, 30)],
    unreadNotifications: st.notifications.filter((n) => !n.read).length,
    prefs: { ...st.prefs },
    actionCatalog: ACTION_CATALOG,
    auditLog: auditLog.filter((a) => a.ownerId === ownerId).slice(0, 30),
  };
}

export function updateNotificationPrefs(ownerId: string, patch: Partial<NotificationPrefs>) {
  const st = getState(ownerId);
  st.prefs = {
    completion: typeof patch.completion === "boolean" ? patch.completion : st.prefs.completion,
    failure: typeof patch.failure === "boolean" ? patch.failure : st.prefs.failure,
    approval: typeof patch.approval === "boolean" ? patch.approval : st.prefs.approval,
    reminder: typeof patch.reminder === "boolean" ? patch.reminder : st.prefs.reminder,
    spokenFeedback:
      typeof patch.spokenFeedback === "boolean" ? patch.spokenFeedback : st.prefs.spokenFeedback,
    quietHoursEnabled:
      typeof patch.quietHoursEnabled === "boolean"
        ? patch.quietHoursEnabled
        : st.prefs.quietHoursEnabled,
  };
  return { ...st.prefs };
}

export function markNotificationRead(ownerId: string, notifId: string | "all") {
  const st = getState(ownerId);
  if (notifId === "all") {
    st.notifications.forEach((n) => {
      n.read = true;
    });
  } else {
    const found = st.notifications.find((n) => n.id === notifId);
    if (found) found.read = true;
  }
  return st.notifications.filter((n) => !n.read).length;
}

/* ---------------- Lightweight Background Scheduler Ticker ---------------- */
export function startAutomationScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    const now = Date.now();
    for (const [ownerId, st] of ownerStates.entries()) {
      for (const wf of st.workflows) {
        if (wf.status !== "active" || !wf.nextRunAt) continue;
        const dueMs = Date.parse(wf.nextRunAt);
        if (!Number.isFinite(dueMs) || dueMs > now) continue;

        // Avoid double-triggering if already running or waiting
        const busy = st.runs.some(
          (r) => r.workflowId === wf.id && (r.status === "running" || r.status === "awaiting_approval")
        );
        if (busy) continue;

        // Advance nextRunAt immediately before async run so ticks never duplicate it
        const scheduledKey = `sched_${wf.id}_${wf.nextRunAt}`;
        wf.nextRunAt = computeNextRunAt(wf.trigger, now + 2000);
        // Never auto-run admin workflows from background tick without owner session
        if (wf.isAdminWorkflow) {
          pushNotification(
            ownerId,
            "approval",
            `Owner Required: ${wf.name}`,
            "Scheduled admin workflow paused — verify Owner PIN to run.",
            { relatedWorkflowId: wf.id }
          );
          continue;
        }
        void startWorkflowRun(ownerId, wf.id, {
          mode: "live",
          triggeredBy: "schedule",
          hasOwnerAuth: false,
          idempotencyKey: scheduledKey,
        }).catch(() => {});
      }
    }
  }, 30_000);
  // Allow Node process to exit cleanly during tests
  if (typeof schedulerTimer.unref === "function") {
    schedulerTimer.unref();
  }
}
