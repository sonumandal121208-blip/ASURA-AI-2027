import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  History,
  Layers,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Workflow,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";
import { speakAssistantReply, stopAllSpeech } from "../lib/voiceProfile";
import type { VoicePersonaId } from "../lib/asuraPersonas";

type AutomationSubTab = "dashboard" | "voice" | "workflows" | "builder" | "notifications";

type TriggerType = "manual" | "daily" | "weekly" | "custom_interval" | "voice_command";
type ConditionType = "always" | "owner_verified" | "dns_risk_above" | "proxy_detected" | "time_window";

interface ActionCatalogItem {
  actionType: string;
  label: string;
  labelHi: string;
  category: "live_server" | "android_companion" | "owner_security";
  requiresApprovalByDefault: boolean;
  requiresOwnerByDefault: boolean;
  requiresAndroidApp: boolean;
  capabilityStatus: "Ready" | "Needs Android App" | "Owner Only";
  paramHint: string;
}

interface AutomationTrigger {
  type: TriggerType;
  timeHHMM?: string;
  timezoneOffsetMinutes?: number;
  daysOfWeek?: number[];
  intervalMinutes?: number;
  voicePhrase?: string;
}

interface AutomationCondition {
  id: string;
  type: ConditionType;
  threshold?: number;
  startHour?: number;
  endHour?: number;
}

interface AutomationStepDraft {
  id: string;
  title: string;
  actionType: string;
  params: Record<string, string | number | boolean>;
  requiresApproval?: boolean;
  requiresOwner?: boolean;
  requiresAndroidApp?: boolean;
  maxRetries?: number;
}

interface AutomationWorkflow {
  id: string;
  name: string;
  description: string;
  status: "active" | "paused";
  isAdminWorkflow: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  steps: AutomationStepDraft[];
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: string | null;
}

interface RunStepResult {
  stepId: string;
  title: string;
  actionType: string;
  status: string;
  attempts: number;
  maxRetries: number;
  alreadySucceeded: boolean;
  outputSummary: string;
  error?: string;
}

interface WorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  mode: "live" | "test_dry_run";
  triggeredBy: string;
  status: "running" | "completed" | "failed" | "awaiting_approval" | "cancelled";
  steps: RunStepResult[];
  finalSummary: string;
  startedAt: string;
  finishedAt?: string;
}

interface AutomationNotification {
  id: string;
  category: "reminder" | "completion" | "failure" | "permission" | "approval";
  title: string;
  message: string;
  read: boolean;
  relatedRunId?: string;
  createdAt: string;
}

interface NotificationPrefs {
  completion: boolean;
  failure: boolean;
  approval: boolean;
  reminder: boolean;
  spokenFeedback: boolean;
  quietHoursEnabled: boolean;
}

interface AuditEntry {
  id: string;
  ts: string;
  actor: string;
  event: string;
  detail: string;
}

interface ParsedDraftPreview {
  detectedLanguage: "hi" | "hinglish" | "en";
  liveAi: boolean;
  modelUsed: string | null;
  readbackEn: string;
  readbackHi: string;
  validation: { valid: boolean; errors: string[]; warnings: string[] };
  draft: {
    name: string;
    description?: string;
    trigger: AutomationTrigger;
    conditions?: AutomationCondition[];
    steps: AutomationStepDraft[];
  };
}

interface AutomationCenterProps {
  lang: Language;
  mode: "normal" | "original";
  voiceId: VoicePersonaId;
  ownerToken: string | null;
  callerRole: "owner" | "guest";
}

const WEEK_DAYS = [
  { v: 0, label: "Sun" },
  { v: 1, label: "Mon" },
  { v: 2, label: "Tue" },
  { v: 3, label: "Wed" },
  { v: 4, label: "Thu" },
  { v: 5, label: "Fri" },
  { v: 6, label: "Sat" },
];

function formatScheduleTime(iso: string | null): string {
  if (!iso) return "Manual / On-demand";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AutomationCenter({
  lang,
  mode,
  voiceId,
  ownerToken,
  callerRole,
}: AutomationCenterProps) {
  const isOriginal = mode === "original";
  const [ownerId] = useState<string>(() => getOrCreateMemoryOwnerId());
  const [subTab, setSubTab] = useState<AutomationSubTab>("dashboard");

  const [counts, setCounts] = useState({
    activeAutomations: 0,
    scheduledTasks: 0,
    runningWorkflows: 0,
    completedTasks: 0,
    failedTasks: 0,
    pendingApprovals: 0,
  });
  const [workflows, setWorkflows] = useState<AutomationWorkflow[]>([]);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [notifications, setNotifications] = useState<AutomationNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPrefs>({
    completion: true,
    failure: true,
    approval: true,
    reminder: true,
    spokenFeedback: true,
    quietHoursEnabled: false,
  });
  const [catalog, setCatalog] = useState<ActionCatalogItem[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);

  const [loading, setLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Voice & natural language command state
  const [cmdInput, setCmdInput] = useState("");
  const [cmdLang, setCmdLang] = useState<"en-IN" | "hi-IN">(lang === "hi" ? "hi-IN" : "en-IN");
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<ParsedDraftPreview | null>(null);
  const [isSpeakingFeedback, setIsSpeakingFeedback] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  // Visual Workflow Builder state
  const [editingWfId, setEditingWfId] = useState<string | null>(null);
  const [bName, setBName] = useState("Daily DNS Security Check");
  const [bDesc, setBDesc] = useState("");
  const [bTrigger, setBTrigger] = useState<AutomationTrigger>({
    type: "daily",
    timeHHMM: "09:00",
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    daysOfWeek: [1, 3, 5],
    intervalMinutes: 60,
  });
  const [bConditions, setBConditions] = useState<AutomationCondition[]>([]);
  const [bSteps, setBSteps] = useState<AutomationStepDraft[]>([
    {
      id: "step_init_1",
      title: "Check DNS Security for google.com",
      actionType: "dns_check",
      params: { target: "google.com" },
      maxRetries: 1,
    },
    {
      id: "step_init_2",
      title: "Send Owner Summary Alert",
      actionType: "notify_owner",
      params: { message: "Daily DNS check complete" },
      maxRetries: 0,
    },
  ]);
  const [validationState, setValidationState] = useState<{
    valid: boolean;
    errors: string[];
    warnings: string[];
  } | null>(null);
  const [builderBusy, setBuilderBusy] = useState(false);

  const headers = useCallback(
    (includeJson = true): Record<string, string> => {
      const h: Record<string, string> = { "X-Memory-Owner": ownerId };
      if (includeJson) h["Content-Type"] = "application/json";
      if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
      return h;
    },
    [ownerId, ownerToken]
  );

  const speakFeedback = useCallback(
    async (text: string) => {
      if (!prefs.spokenFeedback || !text.trim()) return;
      setIsSpeakingFeedback(true);
      try {
        await speakAssistantReply({
          text,
          mode,
          voiceId,
          uiLang: lang === "hi" ? "hi" : "en",
          onEnd: () => setIsSpeakingFeedback(false),
        });
      } catch {
        setIsSpeakingFeedback(false);
      }
    },
    [mode, prefs.spokenFeedback, voiceId]
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/automation/dashboard", { headers: headers(false) });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setCounts(data.counts);
        setWorkflows(Array.isArray(data.workflows) ? data.workflows : []);
        setRuns(Array.isArray(data.runs) ? data.runs : []);
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnreadCount(Number(data.unreadNotifications || 0));
        if (data.prefs) setPrefs(data.prefs);
        if (Array.isArray(data.actionCatalog)) setCatalog(data.actionCatalog);
        if (Array.isArray(data.auditLog)) setAuditLog(data.auditLog);
      }
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    void loadDashboard();
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadDashboard();
    }, 15_000);
    return () => {
      window.clearInterval(timer);
      recognitionRef.current?.stop();
    };
  }, [loadDashboard]);

  /* ---------------- Voice Command Capture (Hindi / English / Hinglish) ---------------- */
  const toggleVoiceCommand = () => {
    setBannerError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setBannerError(
        lang === "hi"
          ? "इस ब्राउज़र में वॉइस रिकग्निशन उपलब्ध नहीं है — कृपया नीचे टाइप करें।"
          : "Speech recognition is unavailable in this browser. Type your command below instead."
      );
      return;
    }
    const rec = new SR();
    rec.lang = cmdLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || "";
      if (spoken.trim()) {
        setCmdInput(spoken.trim());
        void parseCommand(spoken.trim());
      }
    };
    rec.onerror = (ev) => {
      setListening(false);
      setBannerError(`Microphone/speech error: ${ev.error || "unavailable"}. Check mic permission.`);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const parseCommand = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    setParsing(true);
    setBannerError(null);
    setParsedPreview(null);
    try {
      const res = await fetch("/api/automation/parse", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          text,
          uiLang: lang,
          timezoneOffsetMinutes: new Date().getTimezoneOffset(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setBannerError(data.error || "Could not parse automation command.");
        void speakFeedback(lang === "hi" ? "यह निर्देश सुरक्षित नहीं है या समझा नहीं जा सका।" : "Could not parse that automation command.");
        return;
      }
      setParsedPreview(data as ParsedDraftPreview);
      const readback =
        data.detectedLanguage === "hi" || lang === "hi" ? data.readbackHi : data.readbackEn;
      void speakFeedback(readback);
    } finally {
      setParsing(false);
    }
  };

  const saveWorkflowFromPayload = async (
    payload: {
      name: string;
      description?: string;
      trigger: AutomationTrigger;
      conditions?: AutomationCondition[];
      steps: AutomationStepDraft[];
    },
    runAfter?: "live" | "test_dry_run"
  ) => {
    setBannerError(null);
    setBannerNotice(null);
    const res = await fetch("/api/automation/workflows", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setBannerError(data.error || "Failed to save workflow.");
      void speakFeedback(data.error || "Failed to save workflow.");
      return null;
    }
    const wf = data.workflow as AutomationWorkflow;
    setBannerNotice(
      lang === "hi" ? `वर्कफ़्लो "${wf.name}" सहेजा गया।` : `Workflow "${wf.name}" saved.`
    );
    if (runAfter) {
      await runWorkflow(wf.id, runAfter, "voice");
    } else {
      void speakFeedback(
        lang === "hi" ? `वर्कफ़्लो ${wf.name} सफलतापूर्वक सहेजा गया।` : `Workflow ${wf.name} saved.`
      );
      await loadDashboard();
    }
    return wf;
  };

  const runWorkflow = async (
    workflowId: string,
    runMode: "live" | "test_dry_run",
    triggeredBy: "manual" | "voice" = "manual"
  ) => {
    setBannerError(null);
    setBannerNotice(null);
    const idemKey = `ui_${workflowId}_${Date.now()}`;
    const res = await fetch(`/api/automation/workflows/${workflowId}/run`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ mode: runMode, triggeredBy, idempotencyKey: idemKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const msg = data.error || "Workflow execution failed.";
      setBannerError(msg);
      void speakFeedback(msg);
      return;
    }
    const run = data.run as WorkflowRun;
    setBannerNotice(run.finalSummary || `Run ${run.status}`);
    void speakFeedback(
      run.status === "completed"
        ? run.finalSummary
        : run.status === "awaiting_approval"
          ? lang === "hi"
            ? "एक उच्च-प्रभाव चरण के लिए आपकी पुष्टि आवश्यक है।"
            : "This workflow paused awaiting your approval before a high-impact step."
          : run.finalSummary
    );
    await loadDashboard();
    setSubTab("dashboard");
  };

  const toggleWorkflowStatus = async (wf: AutomationWorkflow) => {
    const nextStatus = wf.status === "active" ? "paused" : "active";
    const res = await fetch(`/api/automation/workflows/${wf.id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setBannerError(data.error || "Unable to update workflow status.");
      return;
    }
    setBannerNotice(`${wf.name} is now ${nextStatus}.`);
    await loadDashboard();
  };

  const removeWorkflow = async (wf: AutomationWorkflow) => {
    const res = await fetch(`/api/automation/workflows/${wf.id}`, {
      method: "DELETE",
      headers: headers(false),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setBannerError(data.error || "Unable to delete workflow.");
      return;
    }
    setBannerNotice(`Deleted "${wf.name}".`);
    await loadDashboard();
  };

  const handleApproval = async (runId: string, decision: "approve" | "reject") => {
    setBannerError(null);
    const res = await fetch(`/api/automation/runs/${runId}/approve`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ decision }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setBannerError(data.error || "Approval action failed.");
      void speakFeedback(data.error || "Approval failed.");
      return;
    }
    setBannerNotice(data.run?.finalSummary || `Decision "${decision}" applied.`);
    void speakFeedback(
      decision === "approve" ? "Approved and resumed workflow." : "Step rejected and workflow stopped."
    );
    await loadDashboard();
  };

  const handleCancelRun = async (runId: string) => {
    await fetch(`/api/automation/runs/${runId}/cancel`, {
      method: "POST",
      headers: headers(false),
    });
    await loadDashboard();
  };

  /* ---------------- Visual Builder Helpers ---------------- */
  const buildDraftPayload = () => ({
    name: bName,
    description: bDesc,
    trigger: { ...bTrigger, timezoneOffsetMinutes: new Date().getTimezoneOffset() },
    conditions: bConditions,
    steps: bSteps,
  });

  const handleValidateBuilder = async () => {
    const res = await fetch("/api/automation/validate", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(buildDraftPayload()),
    });
    const data = await res.json().catch(() => ({}));
    setValidationState({
      valid: Boolean(data.valid),
      errors: Array.isArray(data.errors) ? data.errors : [],
      warnings: Array.isArray(data.warnings) ? data.warnings : [],
    });
    return Boolean(data.valid);
  };

  const handleSaveBuilder = async (safeTestAfter = false) => {
    setBuilderBusy(true);
    setBannerError(null);
    try {
      const ok = await handleValidateBuilder();
      if (!ok) return;
      const url = editingWfId
        ? `/api/automation/workflows/${editingWfId}`
        : "/api/automation/workflows";
      const method = editingWfId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: headers(),
        body: JSON.stringify(buildDraftPayload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setBannerError(data.error || "Unable to save workflow.");
        return;
      }
      const wf = data.workflow as AutomationWorkflow;
      setEditingWfId(null);
      setBannerNotice(`Saved workflow "${wf.name}".`);
      if (safeTestAfter) {
        await runWorkflow(wf.id, "test_dry_run");
      } else {
        await loadDashboard();
        setSubTab("workflows");
      }
    } finally {
      setBuilderBusy(false);
    }
  };

  const openInBuilder = (wf: AutomationWorkflow) => {
    setEditingWfId(wf.id);
    setBName(wf.name);
    setBDesc(wf.description || "");
    setBTrigger({ ...wf.trigger });
    setBConditions(wf.conditions.map((c) => ({ ...c })));
    setBSteps(wf.steps.map((s) => ({ ...s, params: { ...s.params } })));
    setValidationState(null);
    setSubTab("builder");
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= bSteps.length) return;
    const copy = [...bSteps];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setBSteps(copy);
  };

  const updatePref = async (patch: Partial<NotificationPrefs>) => {
    const res = await fetch("/api/automation/notifications/prefs", {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      setPrefs(data.prefs);
    }
  };

  const markAllRead = async () => {
    await fetch("/api/automation/notifications/all/read", {
      method: "POST",
      headers: headers(false),
    });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const activePill = isOriginal
    ? "bg-red-600/25 text-red-50 border border-red-400/50"
    : "bg-cyan-400/18 text-cyan-50 border border-cyan-300/45";

  const statusTone = (status: string) => {
    if (status === "completed" || status === "active" || status === "Ready") {
      return "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
    }
    if (status === "awaiting_approval" || status === "paused" || status === "needs_android_app" || status === "Needs Android App") {
      return "border-amber-400/40 bg-amber-500/15 text-amber-200";
    }
    if (status === "failed" || status === "cancelled" || status === "Owner Only") {
      return "border-red-400/40 bg-red-500/15 text-red-200";
    }
    return "border-cyan-400/40 bg-cyan-500/15 text-cyan-200";
  };

  return (
    <section className="space-y-4 text-sm text-slate-300">
      {/* Sub-navigation bar */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "dashboard", en: "Dashboard", hi: "डैशबोर्ड", icon: ClipboardCheck },
              { id: "voice", en: "Voice & NL Commands", hi: "वॉइस निर्देश", icon: Mic },
              { id: "workflows", en: `Workflows (${workflows.length})`, hi: `वर्कफ़्लो (${workflows.length})`, icon: CalendarClock },
              { id: "builder", en: "Visual Builder", hi: "विज़ुअल बिल्डर", icon: Workflow },
              {
                id: "notifications",
                en: unreadCount > 0 ? `Alerts & Audit (${unreadCount})` : "Alerts & Audit",
                hi: unreadCount > 0 ? `अलर्ट व ऑडिट (${unreadCount})` : "अलर्ट व ऑडिट",
                icon: Bell,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  subTab === item.id
                    ? activePill
                    : "text-slate-300 border border-transparent hover:bg-white/[0.05]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {lang === "hi" ? item.hi : item.en}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {isSpeakingFeedback && (
            <button
              type="button"
              onClick={() => {
                stopAllSpeech();
                setIsSpeakingFeedback(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-100 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" /> Stop Voice
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {lang === "hi" ? "रिफ्रेश" : "Refresh"}
          </button>
        </div>
      </div>

      {bannerError && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/12 px-4 py-2.5 text-xs text-red-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{bannerError}</span>
        </div>
      )}
      {bannerNotice && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2.5 text-xs text-emerald-100 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bannerNotice}</span>
        </div>
      )}

      {/* ---------------- 1. DASHBOARD ---------------- */}
      {subTab === "dashboard" && (
        <div className="space-y-4">
          {/* 6 Exact Dashboard Counters */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Active Automations", value: counts.activeAutomations, tone: "text-cyan-300" },
              { label: "Scheduled Tasks", value: counts.scheduledTasks, tone: "text-purple-300" },
              { label: "Running Workflows", value: counts.runningWorkflows, tone: "text-sky-300" },
              { label: "Completed Tasks", value: counts.completedTasks, tone: "text-emerald-300" },
              { label: "Failed Tasks", value: counts.failedTasks, tone: "text-red-300" },
              { label: "Pending Approvals", value: counts.pendingApprovals, tone: "text-amber-300" },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-white/10 bg-[#0b0c14]/90 p-3.5 flex flex-col justify-between gap-1"
              >
                <p className="text-[11px] text-slate-400 leading-snug">{card.label}</p>
                <p className={`text-2xl font-bold font-mono tabular-nums ${card.tone}`}>
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          {/* Pending Approvals Alert Box */}
          {runs.filter((r) => r.status === "awaiting_approval").length > 0 && (
            <div className="rounded-2xl border border-amber-400/45 bg-amber-500/10 p-4 space-y-3 text-xs">
              <p className="font-semibold text-amber-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                Pending High-Impact Approvals
              </p>
              {runs
                .filter((r) => r.status === "awaiting_approval")
                .map((run) => {
                  const waitingStep = run.steps.find((s) => s.status === "awaiting_approval");
                  return (
                    <div
                      key={run.id}
                      className="rounded-xl border border-amber-400/30 bg-[#05060b] p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-white">{run.workflowName}</p>
                        <p className="text-amber-100/90 mt-0.5">
                          Waiting to confirm: {waitingStep?.title || "High-impact step"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleApproval(run.id, "approve")}
                          className="rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-100 cursor-pointer"
                        >
                          Approve &amp; Continue
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleApproval(run.id, "reject")}
                          className="rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 font-semibold text-red-100 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* Recent Runs & Live Step Execution Progress */}
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Recent Workflow Executions</h3>
              <span className="font-mono text-[10px] text-slate-400">
                Caller: {callerRole === "owner" ? "Verified Owner" : "Guest (admin workflows locked)"}
              </span>
            </div>

            {runs.length === 0 ? (
              <p className="text-slate-400 py-5 text-center">
                No workflow runs yet. Try creating one via Voice &amp; NL Commands or the Visual Builder.
              </p>
            ) : (
              <div className="space-y-3">
                {runs.slice(0, 8).map((run) => {
                  const done = run.steps.filter(
                    (s) => s.status === "completed" || s.status === "skipped" || s.status === "needs_android_app"
                  ).length;
                  const pct = run.steps.length > 0 ? Math.round((done / run.steps.length) * 100) : 0;
                  return (
                    <div key={run.id} className="rounded-xl border border-white/10 bg-[#05060b] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-white">{run.workflowName}</p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            {run.mode === "test_dry_run" ? "TEST DRY-RUN" : "LIVE"} · {run.triggeredBy} ·{" "}
                            {formatScheduleTime(run.startedAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase ${statusTone(run.status)}`}>
                            {run.status}
                          </span>
                          {(run.status === "running" || run.status === "awaiting_approval") && (
                            <button
                              type="button"
                              onClick={() => void handleCancelRun(run.id)}
                              className="rounded-md border border-red-400/35 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="space-y-1">
                        {run.steps.map((s, idx) => (
                          <div
                            key={s.stepId}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] py-1 border-b border-white/[0.04] last:border-b-0"
                          >
                            <span className="text-slate-200">
                              <span className="text-cyan-400 font-mono mr-1.5">{idx + 1}.</span>
                              {s.title}
                              {s.attempts > 1 ? ` (attempts: ${s.attempts})` : ""}
                              {s.alreadySucceeded ? " · idempotent" : ""}
                            </span>
                            <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusTone(s.status)}`}>
                              {s.status}
                            </span>
                          </div>
                        ))}
                      </div>
                      {run.finalSummary && (
                        <p className="text-[11px] text-slate-300">{run.finalSummary}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- 2. VOICE & NATURAL LANGUAGE COMMANDS ---------------- */}
      {subTab === "voice" && (
        <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white">Voice &amp; Natural Language Automation</h3>
              <p className="text-slate-400">
                Speak or type in Hindi, English, or Hinglish. ASURA reads the plan back aloud before running.
              </p>
            </div>
            <select
              value={cmdLang}
              onChange={(e) => setCmdLang(e.target.value as "en-IN" | "hi-IN")}
              className="rounded-lg border border-white/15 bg-[#05060b] px-2.5 py-1.5 text-white"
            >
              <option value="en-IN">English / Hinglish (en-IN)</option>
              <option value="hi-IN">Hindi (hi-IN)</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              "Every day at 9 am check DNS security for google.com and notify me",
              "Roz subah 8 baje IP 8.8.8.8 check karo aur summary batao",
              "हर सोमवार सुबह 7 बजे अलार्म सेट करो",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setCmdInput(sample);
                  void parseCommand(sample);
                }}
                className="rounded-lg border border-white/10 bg-[#05060b] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-cyan-400/40 cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void parseCommand(cmdInput);
            }}
            className="flex flex-wrap gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceCommand}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 font-semibold cursor-pointer ${
                listening
                  ? "border-red-400/60 bg-red-500/25 text-red-100"
                  : "border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {listening ? "Stop Mic" : "Speak Command"}
            </button>
            <input
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="e.g. Daily at 9 am check DNS for example.com and alert me..."
              className="flex-1 min-w-[220px] rounded-xl border border-white/15 bg-[#05060b] px-3.5 py-2.5 text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={parsing || !cmdInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/20 px-4 py-2.5 font-semibold text-purple-100 disabled:opacity-40 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {parsing ? "Parsing..." : "Convert to Workflow"}
            </button>
          </form>

          {parsedPreview && (
            <div className="rounded-xl border border-cyan-400/35 bg-[#05060b] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">{parsedPreview.draft.name}</p>
                  <p className="font-mono text-[10px] text-cyan-300 mt-0.5">
                    Lang: {parsedPreview.detectedLanguage.toUpperCase()} · Trigger: {parsedPreview.draft.trigger.type}
                    {parsedPreview.draft.trigger.timeHHMM ? ` @ ${parsedPreview.draft.trigger.timeHHMM}` : ""} ·{" "}
                    {parsedPreview.liveAi ? `Parsed by ${parsedPreview.modelUsed}` : "Fallback parser"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void speakFeedback(
                      parsedPreview.detectedLanguage === "hi" ? parsedPreview.readbackHi : parsedPreview.readbackEn
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Read Back Aloud
                </button>
              </div>

              <p className="text-cyan-100 bg-cyan-500/10 border border-cyan-400/20 rounded-lg px-3 py-2">
                {parsedPreview.detectedLanguage === "hi" ? parsedPreview.readbackHi : parsedPreview.readbackEn}
              </p>

              {parsedPreview.validation.warnings.map((w) => (
                <p key={w} className="text-[11px] text-amber-300">
                  Note: {w}
                </p>
              ))}
              {parsedPreview.validation.errors.map((err) => (
                <p key={err} className="text-[11px] text-red-300">
                  Error: {err}
                </p>
              ))}

              <ol className="space-y-1.5">
                {parsedPreview.draft.steps.map((s, idx) => (
                  <li key={`${s.actionType}-${idx}`} className="flex items-center justify-between rounded-lg border border-white/10 px-3 py-2">
                    <span>
                      <strong className="text-cyan-300 mr-1.5">{idx + 1}.</strong>
                      {s.title}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{s.actionType}</span>
                  </li>
                ))}
              </ol>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!parsedPreview.validation.valid}
                  onClick={() => void saveWorkflowFromPayload(parsedPreview.draft, "test_dry_run")}
                  className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 font-semibold text-cyan-100 disabled:opacity-40 cursor-pointer"
                >
                  Save &amp; Safe Test Run
                </button>
                <button
                  type="button"
                  disabled={!parsedPreview.validation.valid}
                  onClick={() => void saveWorkflowFromPayload(parsedPreview.draft, "live")}
                  className="rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-100 disabled:opacity-40 cursor-pointer"
                >
                  Confirm, Save &amp; Run Live
                </button>
                <button
                  type="button"
                  disabled={!parsedPreview.validation.valid}
                  onClick={() => void saveWorkflowFromPayload(parsedPreview.draft)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Save Schedule Only
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- 3. WORKFLOWS & SCHEDULE ---------------- */}
      {subTab === "workflows" && (
        <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">Saved &amp; Scheduled Workflows</h3>
            <button
              type="button"
              onClick={() => {
                setEditingWfId(null);
                setSubTab("builder");
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-3 py-1.5 font-semibold text-cyan-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New Workflow
            </button>
          </div>

          {workflows.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">
              No saved workflows yet. Build one in the Visual Builder or speak a command.
            </p>
          ) : (
            <div className="space-y-3">
              {workflows.map((wf) => (
                <div key={wf.id} className="rounded-xl border border-white/10 bg-[#05060b] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white flex items-center gap-2">
                        {wf.name}
                        {wf.isAdminWorkflow && (
                          <span className="rounded border border-red-400/40 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] text-red-200">
                            Owner Only
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                        Trigger: {wf.trigger.type} · Next run: {formatScheduleTime(wf.nextRunAt)} · {wf.steps.length} step(s)
                      </p>
                    </div>
                    <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase ${statusTone(wf.status)}`}>
                      {wf.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void runWorkflow(wf.id, "live")}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-emerald-100 cursor-pointer"
                    >
                      <Play className="w-3 h-3" /> Run Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void runWorkflow(wf.id, "test_dry_run")}
                      className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-cyan-100 cursor-pointer"
                    >
                      Safe Test
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleWorkflowStatus(wf)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-amber-100 cursor-pointer"
                    >
                      {wf.status === "active" ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      {wf.status === "active" ? "Pause" : "Resume"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openInBuilder(wf)}
                      className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-slate-200 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeWorkflow(wf)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/10 px-2.5 py-1 text-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- 4. VISUAL WORKFLOW BUILDER ---------------- */}
      {subTab === "builder" && (
        <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white">
                {editingWfId ? "Edit Visual Workflow" : "Visual Workflow Builder"}
              </h3>
              <p className="text-slate-400">
                Design safe workflows: Trigger → Conditions → Ordered Actions. Unknown code and secrets are blocked.
              </p>
            </div>
            {editingWfId && (
              <button
                type="button"
                onClick={() => setEditingWfId(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              placeholder="Workflow Name"
              className="rounded-xl border border-white/15 bg-[#05060b] px-3 py-2 text-white"
            />
            <input
              type="text"
              value={bDesc}
              onChange={(e) => setBDesc(e.target.value)}
              placeholder="Optional description"
              className="rounded-xl border border-white/15 bg-[#05060b] px-3 py-2 text-white"
            />
          </div>

          {/* 3-Column Visual Flow: Trigger -> Conditions -> Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Column 1: Trigger */}
            <div className="rounded-xl border border-cyan-400/30 bg-[#05060b] p-4 space-y-3">
              <p className="font-semibold text-cyan-300 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4" /> 1. Trigger
              </p>
              <select
                value={bTrigger.type}
                onChange={(e) => setBTrigger({ ...bTrigger, type: e.target.value as TriggerType })}
                className="w-full rounded-lg border border-white/15 bg-[#0b0c14] px-3 py-2 text-white"
              >
                <option value="manual">Manual / On-demand</option>
                <option value="daily">Daily Schedule</option>
                <option value="weekly">Weekly Schedule</option>
                <option value="custom_interval">Custom Interval (minutes)</option>
                <option value="voice_command">Voice Command Phrase</option>
              </select>

              {(bTrigger.type === "daily" || bTrigger.type === "weekly") && (
                <label className="block space-y-1">
                  <span className="text-slate-400">Time (24h HH:MM)</span>
                  <input
                    type="time"
                    value={bTrigger.timeHHMM || "09:00"}
                    onChange={(e) => setBTrigger({ ...bTrigger, timeHHMM: e.target.value })}
                    className="w-full rounded-lg border border-white/15 bg-[#0b0c14] px-3 py-2 text-white"
                  />
                </label>
              )}

              {bTrigger.type === "weekly" && (
                <div className="flex flex-wrap gap-1">
                  {WEEK_DAYS.map((d) => {
                    const checked = (bTrigger.daysOfWeek || []).includes(d.v);
                    return (
                      <button
                        key={d.v}
                        type="button"
                        onClick={() => {
                          const cur = bTrigger.daysOfWeek || [];
                          const next = checked ? cur.filter((x) => x !== d.v) : [...cur, d.v];
                          setBTrigger({ ...bTrigger, daysOfWeek: next });
                        }}
                        className={`px-2 py-1 rounded border text-[10px] cursor-pointer ${
                          checked ? activePill : "border-white/15 text-slate-400"
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {bTrigger.type === "custom_interval" && (
                <label className="block space-y-1">
                  <span className="text-slate-400">Every N minutes (15–10080)</span>
                  <input
                    type="number"
                    min={15}
                    max={10080}
                    value={bTrigger.intervalMinutes || 60}
                    onChange={(e) => setBTrigger({ ...bTrigger, intervalMinutes: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/15 bg-[#0b0c14] px-3 py-2 text-white"
                  />
                </label>
              )}

              {bTrigger.type === "voice_command" && (
                <input
                  type="text"
                  value={bTrigger.voicePhrase || ""}
                  onChange={(e) => setBTrigger({ ...bTrigger, voicePhrase: e.target.value })}
                  placeholder='e.g. "run my morning check"'
                  className="w-full rounded-lg border border-white/15 bg-[#0b0c14] px-3 py-2 text-white"
                />
              )}
            </div>

            {/* Column 2: Conditions */}
            <div className="rounded-xl border border-purple-400/30 bg-[#05060b] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-purple-300 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> 2. Conditions
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setBConditions((prev) => [
                      ...prev,
                      { id: `cnd_${Date.now()}`, type: "dns_risk_above", threshold: 40 },
                    ])
                  }
                  className="text-[11px] text-purple-200 hover:underline cursor-pointer"
                >
                  + Add
                </button>
              </div>
              {bConditions.length === 0 ? (
                <p className="text-slate-500 text-[11px]">No extra conditions (runs whenever triggered).</p>
              ) : (
                <div className="space-y-2">
                  {bConditions.map((cond, idx) => (
                    <div key={cond.id} className="rounded-lg border border-white/10 p-2 space-y-1.5">
                      <div className="flex gap-1.5">
                        <select
                          value={cond.type}
                          onChange={(e) => {
                            const copy = [...bConditions];
                            copy[idx] = { ...cond, type: e.target.value as ConditionType };
                            setBConditions(copy);
                          }}
                          className="flex-1 rounded border border-white/15 bg-[#0b0c14] px-2 py-1 text-[11px] text-white"
                        >
                          <option value="always">Always run</option>
                          <option value="owner_verified">Require Verified Owner</option>
                          <option value="dns_risk_above">If DNS risk &gt; threshold</option>
                          <option value="proxy_detected">If Proxy/VPN detected</option>
                          <option value="time_window">Within time window (hours)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setBConditions((prev) => prev.filter((c) => c.id !== cond.id))}
                          className="text-slate-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {cond.type === "dns_risk_above" && (
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={cond.threshold ?? 40}
                          onChange={(e) => {
                            const copy = [...bConditions];
                            copy[idx] = { ...cond, threshold: Number(e.target.value) };
                            setBConditions(copy);
                          }}
                          className="w-24 rounded border border-white/15 bg-[#0b0c14] px-2 py-1 text-[11px] text-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-1 text-[10px] text-slate-500 pt-1">
                <ArrowRight className="w-3 h-3" /> Safe deterministic rules only
              </div>
            </div>

            {/* Column 3: Ordered Actions */}
            <div className="rounded-xl border border-emerald-400/30 bg-[#05060b] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> 3. Ordered Actions
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setBSteps((prev) => [
                      ...prev,
                      {
                        id: `stp_${Date.now()}`,
                        title: "Send Reminder",
                        actionType: "create_reminder",
                        params: { message: "Check workflow result" },
                        maxRetries: 1,
                      },
                    ])
                  }
                  className="text-[11px] text-emerald-200 hover:underline cursor-pointer"
                >
                  + Add Step
                </button>
              </div>
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {bSteps.map((step, idx) => {
                  const meta = catalog.find((c) => c.actionType === step.actionType);
                  return (
                    <div key={step.id} className="rounded-lg border border-white/10 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <select
                          value={step.actionType}
                          onChange={(e) => {
                            const selected = catalog.find((c) => c.actionType === e.target.value);
                            const copy = [...bSteps];
                            copy[idx] = {
                              ...step,
                              actionType: e.target.value,
                              title: selected?.label || e.target.value,
                            };
                            setBSteps(copy);
                          }}
                          className="flex-1 min-w-0 rounded border border-white/15 bg-[#0b0c14] px-2 py-1 text-[11px] text-white"
                        >
                          {catalog.map((c) => (
                            <option key={c.actionType} value={c.actionType}>
                              {c.label} [{c.capabilityStatus}]
                            </option>
                          ))}
                        </select>
                        <button type="button" onClick={() => moveStep(idx, -1)} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Move up">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => moveStep(idx, 1)} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Move down">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setBSteps((prev) => prev.filter((s) => s.id !== step.id))}
                          className="text-slate-400 hover:text-red-300 cursor-pointer"
                          aria-label="Remove step"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={String(step.params.target ?? step.params.message ?? "")}
                        onChange={(e) => {
                          const val = e.target.value;
                          const copy = [...bSteps];
                          const key =
                            step.actionType === "create_reminder" ||
                            step.actionType === "notify_owner" ||
                            step.actionType === "ai_summary"
                              ? "message"
                              : "target";
                          copy[idx] = { ...step, params: { ...step.params, [key]: val } };
                          setBSteps(copy);
                        }}
                        placeholder={meta?.paramHint || "Parameter"}
                        className="w-full rounded border border-white/15 bg-[#0b0c14] px-2 py-1 text-[11px] text-white"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {validationState && (
            <div
              className={`rounded-xl border p-3 space-y-1 ${
                validationState.valid
                  ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"
                  : "border-red-400/40 bg-red-500/10 text-red-100"
              }`}
            >
              <p className="font-semibold">
                {validationState.valid ? "Workflow validation passed." : "Validation issues found:"}
              </p>
              {validationState.errors.map((e) => (
                <p key={e}>• {e}</p>
              ))}
              {validationState.warnings.map((w) => (
                <p key={w} className="text-amber-200">⚠ {w}</p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleValidateBuilder()}
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 font-semibold text-slate-100 cursor-pointer"
            >
              Validate Workflow
            </button>
            <button
              type="button"
              disabled={builderBusy}
              onClick={() => void handleSaveBuilder(true)}
              className="rounded-xl border border-cyan-400/45 bg-cyan-500/20 px-4 py-2 font-semibold text-cyan-50 cursor-pointer"
            >
              Save &amp; Safe Test Run
            </button>
            <button
              type="button"
              disabled={builderBusy}
              onClick={() => void handleSaveBuilder(false)}
              className="rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-4 py-2 font-semibold text-emerald-50 cursor-pointer"
            >
              {editingWfId ? "Save Changes" : "Save & Activate"}
            </button>
          </div>
        </div>
      )}

      {/* ---------------- 5. SMART NOTIFICATIONS & AUDIT LOG ---------------- */}
      {subTab === "notifications" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-white">Smart Notifications ({unreadCount} unread)</h4>
              {unreadCount > 0 && (
                <button type="button" onClick={() => void markAllRead()} className="text-cyan-300 hover:underline cursor-pointer">
                  Mark all read
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl border border-white/10 bg-[#05060b] p-3">
              {(
                [
                  ["completion", "Completions"],
                  ["failure", "Failures"],
                  ["approval", "Approvals"],
                  ["reminder", "Reminders"],
                  ["spokenFeedback", "Spoken Voice"],
                  ["quietHoursEnabled", "Quiet Hours"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={(e) => void updatePref({ [key]: e.target.checked })}
                    className="accent-cyan-400"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {notifications.length === 0 ? (
                <p className="text-slate-400 py-4 text-center">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-lg border p-3 ${
                      n.read ? "border-white/[0.06] bg-[#05060b]" : "border-cyan-400/35 bg-cyan-500/10"
                    }`}
                  >
                    <p className="font-semibold text-white flex items-center justify-between">
                      <span>{n.title}</span>
                      <span className="font-mono text-[10px] text-slate-400 uppercase">{n.category}</span>
                    </p>
                    <p className="text-slate-300 mt-0.5">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
            <h4 className="text-sm font-semibold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-300" /> Auditable Execution History
            </h4>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {auditLog.length === 0 ? (
                <p className="text-slate-400 py-4 text-center">No audit entries yet.</p>
              ) : (
                auditLog.map((entry) => (
                  <div key={entry.id} className="rounded-lg border border-white/10 bg-[#05060b] px-3 py-2 space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span className="text-cyan-300">{entry.event}</span>
                      <span>
                        {entry.actor} · {formatScheduleTime(entry.ts)}
                      </span>
                    </div>
                    <p className="text-slate-200">{entry.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
