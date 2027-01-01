import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  Cpu,
  Edit3,
  ListChecks,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import {
  getOrCreateMemoryOwnerId,
  savePersonalityBehavior,
} from "../lib/brainClient";
import type { PersonalityBehaviorConfig } from "../lib/brainClient";

type BrainSection = "chat" | "tasks" | "memory" | "system";
type MemoryCategory = "preference" | "note" | "goal" | "project";

interface ProviderStatus {
  id: string;
  label: string;
  configured: boolean;
  status: string;
  models: string[];
  note: string;
}

interface ToolDescriptor {
  id: string;
  label: string;
  status: "live" | "preview_only" | "owner_gated";
  description: string;
}

interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  source?: string;
  sensitiveApproved?: boolean;
  createdAt: string;
  updatedAt?: string;
}

interface TaskStep {
  id: string;
  title: string;
  module: string;
  status: "pending" | "in_progress" | "completed" | "skipped" | "blocked";
  requiresConfirmation: boolean;
  confirmed: boolean;
  requiresOwner: boolean;
  note?: string;
}

interface AsuraTask {
  id: string;
  title: string;
  goal: string;
  status: "pending" | "in_progress" | "paused" | "completed" | "cancelled";
  language: string;
  steps: TaskStep[];
  missingInfo: string[];
  decisionSummary: string;
  createdAt: string;
}

interface BrainChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  detectedLanguage?: "hi" | "hinglish" | "en";
  selectedTool?: string;
  toolReport?: {
    label: string;
    status: string;
    summary: string;
  } | null;
  providerUsed?: string | null;
  modelUsed?: string | null;
  liveAi?: boolean;
  usedFallback?: boolean;
  fallbackNote?: string;
  suggestPlan?: boolean;
  memoryProposal?: {
    content: string;
    category: MemoryCategory;
    blockedSecret: boolean;
    sensitive: boolean;
    reasons: string[];
  } | null;
}

interface GeneratedPlanPreview {
  title: string;
  goal: string;
  decisionSummary: string;
  missingInfo: string[];
  steps: Array<{
    title: string;
    module: string;
    requiresConfirmation: boolean;
    requiresOwner: boolean;
    note?: string;
  }>;
  providerUsed: string | null;
  modelUsed: string | null;
  liveAi: boolean;
  fallbackNote?: string;
}

interface BrainCommandCenterProps {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
  callerRole: "owner" | "guest";
  behavior: PersonalityBehaviorConfig;
  onBehaviorChange: (next: PersonalityBehaviorConfig) => void;
}

export function BrainCommandCenter({
  lang,
  mode,
  ownerToken,
  callerRole,
  behavior,
  onBehaviorChange,
}: BrainCommandCenterProps) {
  const isOriginal = mode === "original";
  const [section, setSection] = useState<BrainSection>("chat");
  const [ownerId] = useState<string>(() => getOrCreateMemoryOwnerId());

  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [tools, setTools] = useState<ToolDescriptor[]>([]);
  const [preferredProvider, setPreferredProvider] = useState<string>("auto");
  const [statusLoading, setStatusLoading] = useState(false);

  // Smart Memory state
  const [memoryConsent, setMemoryConsent] = useState(false);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [memFilter, setMemFilter] = useState<"all" | MemoryCategory>("all");
  const [newMemText, setNewMemText] = useState("");
  const [newMemCat, setNewMemCat] = useState<MemoryCategory>("preference");
  const [memNotice, setMemNotice] = useState<string | null>(null);
  const [memError, setMemError] = useState<string | null>(null);
  const [pendingSensitiveSave, setPendingSensitiveSave] = useState<{
    content: string;
    category: MemoryCategory;
    reasons: string[];
    source: "manual" | "assistant_approved";
  } | null>(null);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState("");
  const [editingMemCat, setEditingMemCat] = useState<MemoryCategory>("note");

  // Task Center state
  const [tasks, setTasks] = useState<AsuraTask[]>([]);
  const [taskTitleInput, setTaskTitleInput] = useState("");
  const [taskNotice, setTaskNotice] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);

  // Brain chat + planner state
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [planPreview, setPlanPreview] = useState<GeneratedPlanPreview | null>(null);
  const [turns, setTurns] = useState<BrainChatTurn[]>([
    {
      id: "brain-welcome",
      role: "assistant",
      text:
        lang === "hi"
          ? "नमस्ते! मैं ASURA एडवांस्ड ब्रेन हूँ। आप हिंदी, English या Hinglish में बात कर सकते हैं। मैं लाइव DNS/IP/टेलीकॉम टूल चला सकता हूँ, जटिल कार्यों का प्लान बना सकता हूँ और आपकी अनुमति से संदर्भ याद रख सकता हूँ।"
          : "Welcome to ASURA Advanced Brain. Ask me in English, Hindi, or Hinglish. I can run live IP/DNS/telecom checks, build multi-step plans, and remember user-approved preferences across turns.",
      detectedLanguage: lang === "hi" ? "hi" : "en",
      liveAi: false,
    },
  ]);

  const requestHeaders = useCallback(
    (includeJson = true): Record<string, string> => {
      const h: Record<string, string> = {
        "X-Memory-Owner": ownerId,
      };
      if (includeJson) h["Content-Type"] = "application/json";
      if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
      return h;
    },
    [ownerId, ownerToken]
  );

  const loadAll = useCallback(async () => {
    setStatusLoading(true);
    try {
      const [statusRes, memRes, taskRes] = await Promise.all([
        fetch("/api/brain/status", { headers: requestHeaders(false) }),
        fetch("/api/core/memory", { headers: requestHeaders(false) }),
        fetch("/api/brain/tasks", { headers: requestHeaders(false) }),
      ]);
      const statusData = await statusRes.json().catch(() => null);
      if (statusData?.ok) {
        setProviders(Array.isArray(statusData.providers) ? statusData.providers : []);
        setTools(Array.isArray(statusData.tools) ? statusData.tools : []);
      }
      const memData = await memRes.json().catch(() => null);
      if (memData?.ok) {
        setMemoryConsent(Boolean(memData.consentGranted));
        setMemories(Array.isArray(memData.items) ? memData.items : []);
      }
      const taskData = await taskRes.json().catch(() => null);
      if (taskData?.ok) {
        setTasks(Array.isArray(taskData.tasks) ? taskData.tasks : []);
      }
    } finally {
      setStatusLoading(false);
    }
  }, [requestHeaders]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleConsent = async (granted: boolean) => {
    setMemError(null);
    setMemNotice(null);
    const res = await fetch("/api/core/memory/consent", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({ consentGranted: granted }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      setMemoryConsent(Boolean(data.consentGranted));
      setMemories(Array.isArray(data.items) ? data.items : []);
      setMemNotice(
        granted
          ? lang === "hi"
            ? "मेमोरी अनुमति सक्रिय। अब केवल आपकी मंज़ूरी वाली जानकारी सहेजी जाएगी।"
            : "Memory consent enabled. Only approved details (never passwords/PINs) will be saved."
          : lang === "hi"
            ? "मेमोरी अनुमति बंद कर दी गई और सभी सहेजी गई मेमोरी हटा दी गईं।"
            : "Memory consent revoked and stored memories cleared."
      );
    }
  };

  const submitMemorySave = async (
    content: string,
    category: MemoryCategory,
    source: "manual" | "assistant_approved",
    allowSensitive = false
  ) => {
    setMemError(null);
    setMemNotice(null);
    const res = await fetch("/api/core/memory", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({ content, category, source, allowSensitive }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data.errorCode === "SENSITIVE_CONFIRMATION_REQUIRED") {
      setPendingSensitiveSave({
        content,
        category,
        reasons: Array.isArray(data.reasons) ? data.reasons : ["sensitive details"],
        source,
      });
      return;
    }
    if (!res.ok || !data.ok) {
      setMemError(data.error || "Unable to save memory.");
      return;
    }
    setPendingSensitiveSave(null);
    setNewMemText("");
    setMemories((prev) => [data.item, ...prev]);
    setMemNotice(lang === "hi" ? "मेमोरी सुरक्षित रूप से सहेजी गई।" : "Memory saved safely.");
  };

  const handleSaveEditedMemory = async (itemId: string) => {
    setMemError(null);
    const res = await fetch(`/api/core/memory/${itemId}`, {
      method: "PATCH",
      headers: requestHeaders(),
      body: JSON.stringify({ content: editingMemText, category: editingMemCat }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setMemError(data.error || "Unable to update memory.");
      return;
    }
    setMemories((prev) => prev.map((m) => (m.id === itemId ? data.item : m)));
    setEditingMemId(null);
    setMemNotice(lang === "hi" ? "मेमोरी अपडेट हुई।" : "Memory updated.");
  };

  const handleDeleteMemory = async (itemId: string) => {
    const res = await fetch(`/api/core/memory/${itemId}`, {
      method: "DELETE",
      headers: requestHeaders(false),
    });
    if (res.ok) {
      setMemories((prev) => prev.filter((m) => m.id !== itemId));
    }
  };

  const handleWipeMemories = async () => {
    const res = await fetch("/api/core/memory", {
      method: "DELETE",
      headers: requestHeaders(false),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      setMemories([]);
      setMemNotice(lang === "hi" ? "सभी मेमोरी साफ़ कर दी गईं।" : "All saved memories cleared.");
    }
  };

  const handleBrainSend = async (e?: FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const message = (overrideText ?? chatInput).trim();
    if (!message || chatBusy) return;
    if (!overrideText) setChatInput("");
    setChatBusy(true);

    const userTurn: BrainChatTurn = {
      id: crypto.randomUUID(),
      role: "user",
      text: message,
    };
    const nextHistory = [...turns, userTurn].slice(-10).map((t) => ({
      role: t.role,
      text: t.text,
    }));
    setTurns((prev) => [...prev, userTurn]);

    try {
      const res = await fetch("/api/brain/think", {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({
          message,
          history: nextHistory.slice(0, -1),
          mode,
          uiLang: lang,
          preferredProvider,
          personalityConfig: behavior,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: data.error || "Unable to complete Brain request right now.",
            liveAi: false,
          },
        ]);
        return;
      }
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: data.reply,
          detectedLanguage: data.detectedLanguage,
          selectedTool: data.selectedTool,
          toolReport: data.toolReport,
          providerUsed: data.providerUsed,
          modelUsed: data.modelUsed,
          liveAi: Boolean(data.liveAi),
          usedFallback: Boolean(data.usedFallback),
          fallbackNote: data.fallbackNote,
          suggestPlan: Boolean(data.suggestPlan),
          memoryProposal: data.memoryProposal,
        },
      ]);
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: "Network error contacting ASURA Brain. Please retry.",
          liveAi: false,
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  const handleGeneratePlan = async (goalText: string, saveImmediately = false) => {
    const goal = goalText.trim();
    if (!goal || planBusy) return;
    setPlanBusy(true);
    setTaskError(null);
    try {
      const res = await fetch("/api/brain/plan", {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({
          goal,
          history: turns.slice(-6).map((t) => ({ role: t.role, text: t.text })),
          mode,
          uiLang: lang,
          preferredProvider,
          personalityConfig: behavior,
          saveToTasks: saveImmediately,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.plan) {
        setPlanPreview(data.plan);
        if (data.savedTask) {
          setTasks((prev) => [data.savedTask, ...prev]);
          setTaskNotice(lang === "hi" ? "प्लान Task Center में सहेजा गया।" : "Plan saved to Task Center.");
        }
      }
    } finally {
      setPlanBusy(false);
    }
  };

  const handleSavePlanToTasks = async () => {
    if (!planPreview) return;
    const res = await fetch("/api/brain/tasks", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({
        title: planPreview.title,
        goal: planPreview.goal,
        steps: planPreview.steps,
        missingInfo: planPreview.missingInfo,
        decisionSummary: planPreview.decisionSummary,
        language: lang,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && data.task) {
      setTasks((prev) => [data.task, ...prev]);
      setPlanPreview(null);
      setSection("tasks");
      setTaskNotice(lang === "hi" ? "टास्क बनाया गया।" : "Task added to Task Center.");
    }
  };

  const handleCreateQuickTask = async (e: FormEvent) => {
    e.preventDefault();
    const title = taskTitleInput.trim();
    if (!title) return;
    setTaskError(null);
    const res = await fetch("/api/brain/tasks", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({
        title,
        goal: title,
        language: lang,
        steps: [
          { title: lang === "hi" ? "इनपुट की समीक्षा करें" : "Review requirements", module: "conversation" },
          { title: lang === "hi" ? "मुख्य चरण निष्पादित करें" : "Execute core action", module: "task_planner", requiresConfirmation: true },
          { title: lang === "hi" ? "पूर्णता सत्यापित करें" : "Verify completion", module: "task_planner" },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && data.task) {
      setTasks((prev) => [data.task, ...prev]);
      setTaskTitleInput("");
    }
  };

  const handleTaskAction = async (
    taskId: string,
    payload: {
      action: "start" | "pause" | "resume" | "cancel" | "complete" | "step_update";
      stepId?: string;
      stepStatus?: TaskStep["status"];
      confirmExternal?: boolean;
    }
  ) => {
    setTaskError(null);
    setTaskNotice(null);
    const res = await fetch(`/api/brain/tasks/${taskId}`, {
      method: "PATCH",
      headers: requestHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setTaskError(data.error || "Unable to update task.");
      return;
    }
    setTasks((prev) => prev.map((t) => (t.id === taskId ? data.task : t)));
  };

  const handleDeleteTask = async (taskId: string) => {
    const res = await fetch(`/api/brain/tasks/${taskId}`, {
      method: "DELETE",
      headers: requestHeaders(false),
    });
    if (res.ok) {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    }
  };

  const updateBehavior = (patch: Partial<PersonalityBehaviorConfig>) => {
    const next = { ...behavior, ...patch };
    onBehaviorChange(next);
    savePersonalityBehavior(next);
  };

  const filteredMemories =
    memFilter === "all" ? memories : memories.filter((m) => m.category === memFilter);

  const activePill = isOriginal
    ? "bg-red-600/25 text-red-50 border border-red-400/50"
    : "bg-cyan-400/18 text-cyan-50 border border-cyan-300/45";

  return (
    <section className="space-y-4 text-sm text-slate-300">
      {/* Sub-navigation bar */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "chat", en: "Brain & Planner", hi: "ब्रेन व प्लानर", icon: Brain },
              { id: "tasks", en: `Task Center (${tasks.length})`, hi: `टास्क सेंटर (${tasks.length})`, icon: ListChecks },
              { id: "memory", en: `Smart Memory (${memories.length})`, hi: `स्मार्ट मेमोरी (${memories.length})`, icon: Sparkles },
              { id: "system", en: "Providers & Behavior", hi: "प्रोवाइडर व व्यवहार", icon: Cpu },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  section === item.id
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
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? "animate-spin" : ""}`} />
          {lang === "hi" ? "रिफ्रेश" : "Refresh"}
        </button>
      </div>

      {/* ---------------- SECTION 1: CONVERSATION BRAIN & PLANNER ---------------- */}
      {section === "chat" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-white font-semibold">
                <Brain className="w-4 h-4 text-[#00d4ff]" />
                {lang === "hi" ? "हिंदी / English / Hinglish संवाद ब्रेन" : "Hindi / English / Hinglish Brain"}
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Memory: {memoryConsent ? `${memories.length} active` : "Consent OFF"} · Mode:{" "}
                {isOriginal ? "Original Form" : "Normal Mode"}
              </span>
            </div>

            {/* Quick Smart Prompts */}
            <div className="flex flex-wrap gap-2">
              {[
                { label: "DNS check google.com", prompt: "Check DNS security for google.com" },
                { label: "IP lookup 8.8.8.8", prompt: "Check network intel for IP 8.8.8.8" },
                { label: "Hinglish plan", prompt: "Mujhe ek multi-step security audit plan banao mere website ke liye" },
                { label: "Save preference", prompt: "Remember that I prefer concise Hinglish answers" },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => void handleBrainSend(undefined, chip.prompt)}
                  className="rounded-lg border border-white/10 bg-[#05060b] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200 cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Conversation Stream */}
            <div className="max-h-[420px] overflow-y-auto space-y-3 pr-1">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                    turn.role === "user"
                      ? "border-cyan-400/30 bg-cyan-500/10 ml-6 sm:ml-14 text-cyan-50"
                      : "border-white/10 bg-[#05060b] mr-2 sm:mr-8 text-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                    <span>{turn.role === "user" ? "YOU" : "ASURA BRAIN"}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {turn.detectedLanguage && (
                        <span className="text-cyan-300 uppercase">{turn.detectedLanguage}</span>
                      )}
                      {turn.selectedTool && turn.selectedTool !== "conversation" && (
                        <span className="text-emerald-300">tool:{turn.selectedTool}</span>
                      )}
                      {turn.modelUsed && (
                        <span className="text-slate-300">
                          {turn.modelUsed}
                          {turn.usedFallback ? " (fallback)" : ""}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="leading-relaxed whitespace-pre-wrap">{turn.text}</p>

                  {turn.toolReport && (
                    <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-100 space-y-1">
                      <p className="font-semibold flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5" />
                        {turn.toolReport.label} ·{" "}
                        <span className="font-mono text-[10px]">{turn.toolReport.status}</span>
                      </p>
                      <p className="opacity-90">{turn.toolReport.summary}</p>
                    </div>
                  )}

                  {turn.memoryProposal && (
                    <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] space-y-2">
                      {turn.memoryProposal.blockedSecret ? (
                        <p className="text-red-200 font-medium">
                          Blocked: Passwords, PINs, OTPs, and API keys are never saved to memory.
                        </p>
                      ) : (
                        <>
                          <p className="text-amber-100">
                            {turn.memoryProposal.sensitive
                              ? `Sensitive info detected (${turn.memoryProposal.reasons.join(", ")}). Confirm to save: `
                              : "Save this approved memory? "}
                            <span className="font-semibold">&ldquo;{turn.memoryProposal.content}&rdquo;</span>
                          </p>
                          {!memoryConsent ? (
                            <p className="text-[10px] text-amber-200/80">
                              Enable Memory Consent in the Smart Memory tab first to save.
                            </p>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void submitMemorySave(
                                  turn.memoryProposal!.content,
                                  turn.memoryProposal!.category,
                                  "assistant_approved",
                                  turn.memoryProposal!.sensitive
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-100 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              {lang === "hi" ? "मंज़ूर कर सहेजें" : "Approve & Save"}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {turn.fallbackNote && (
                    <p className="text-[10px] font-mono text-amber-300">{turn.fallbackNote}</p>
                  )}
                </div>
              ))}
            </div>

            {/* Prompt Input */}
            <form onSubmit={(e) => void handleBrainSend(e)} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  lang === "hi"
                    ? "हिंदी, English या Hinglish में पूछें या लक्ष्य लिखें..."
                    : "Ask in English, Hindi, or Hinglish — or describe a multi-step goal..."
                }
                className="flex-1 min-w-[220px] rounded-xl border border-white/15 bg-[#05060b] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
              />
              <button
                type="submit"
                disabled={chatBusy || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/20 px-4 py-2.5 text-xs font-semibold text-cyan-50 hover:bg-cyan-500/30 disabled:opacity-45 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {chatBusy ? "Thinking..." : lang === "hi" ? "भेजें" : "Send"}
              </button>
              <button
                type="button"
                disabled={planBusy || !chatInput.trim()}
                onClick={() => void handleGeneratePlan(chatInput)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/20 px-4 py-2.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/30 disabled:opacity-45 cursor-pointer"
              >
                <ListChecks className="w-3.5 h-3.5" />
                {planBusy ? "Planning..." : lang === "hi" ? "प्लान बनाएं" : "Build Plan"}
              </button>
            </form>
          </div>

          {/* Generated Execution Plan Card */}
          {planPreview && (
            <div className="rounded-2xl border border-purple-400/35 bg-[#0b0c14]/95 p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white">{planPreview.title}</h4>
                  <p className="text-[11px] text-purple-200/90 mt-0.5">{planPreview.decisionSummary}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSavePlanToTasks()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-100 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save to Task Center
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanPreview(null)}
                    className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close plan"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {planPreview.missingInfo.length > 0 && (
                <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-amber-100 space-y-1">
                  <p className="font-semibold">Needed to finalize:</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {planPreview.missingInfo.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <ol className="space-y-2">
                {planPreview.steps.map((s, idx) => (
                  <li
                    key={`${s.title}-${idx}`}
                    className="rounded-lg border border-white/10 bg-[#05060b] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      <strong className="text-cyan-300 mr-1.5">{idx + 1}.</strong>
                      {s.title}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {s.module}
                      {s.requiresConfirmation ? " · confirm" : ""}
                      {s.requiresOwner ? " · owner" : ""}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="font-mono text-[10px] text-slate-400">
                {planPreview.liveAi
                  ? `Planned via ${planPreview.modelUsed} (${planPreview.providerUsed})`
                  : "Template fallback (live planner unavailable right now)"}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ---------------- SECTION 2: TASK CENTER ---------------- */}
      {section === "tasks" && (
        <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white">Task Center & Multi-Step Workflows</h3>
              <p className="text-slate-400">
                Pause, resume, cancel, or confirm external actions before steps proceed.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Caller: {callerRole === "owner" ? "Verified Owner" : "Guest (sensitive steps locked)"}
            </span>
          </div>

          <form onSubmit={(e) => void handleCreateQuickTask(e)} className="flex gap-2">
            <input
              type="text"
              value={taskTitleInput}
              onChange={(e) => setTaskTitleInput(e.target.value)}
              placeholder={lang === "hi" ? "नया कार्य जोड़ें..." : "Create a new multi-step task..."}
              className="flex-1 rounded-xl border border-white/15 bg-[#05060b] px-3.5 py-2 text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!taskTitleInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-4 py-2 font-semibold text-cyan-50 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
          </form>

          {taskError && (
            <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-red-200">
              {taskError}
            </div>
          )}
          {taskNotice && (
            <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-emerald-200">
              {taskNotice}
            </div>
          )}

          {tasks.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">
              No tasks yet. Create one above or generate a plan in the Brain &amp; Planner tab.
            </p>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => {
                const doneCount = task.steps.filter((s) => s.status === "completed" || s.status === "skipped").length;
                const pct = task.steps.length > 0 ? Math.round((doneCount / task.steps.length) * 100) : 0;
                return (
                  <div
                    key={task.id}
                    className="rounded-xl border border-white/10 bg-[#05060b] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">{task.title}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Status: <span className="font-mono text-cyan-300 uppercase">{task.status}</span> · {doneCount}/
                          {task.steps.length} steps ({pct}%)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {task.status !== "completed" && task.status !== "cancelled" && (
                          <>
                            {task.status === "in_progress" ? (
                              <button
                                type="button"
                                onClick={() => void handleTaskAction(task.id, { action: "pause" })}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200 cursor-pointer"
                              >
                                <Pause className="w-3 h-3" /> Pause
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleTaskAction(task.id, { action: "resume" })}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200 cursor-pointer"
                              >
                                <Play className="w-3 h-3" /> Resume
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleTaskAction(task.id, { action: "cancel" })}
                              className="rounded-md border border-red-400/35 bg-red-500/10 px-2 py-1 text-[11px] text-red-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteTask(task.id)}
                          aria-label="Delete task"
                          className="p-1 text-slate-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="space-y-1.5">
                      {task.steps.map((step) => (
                        <div
                          key={step.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 ${
                                step.status === "completed" ? "text-emerald-300" : "text-slate-600"
                              }`}
                            />
                            <span className={step.status === "completed" ? "line-through text-slate-500" : "text-slate-200"}>
                              {step.title}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">{step.module}</span>
                          </div>
                          {step.status !== "completed" && task.status !== "cancelled" && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleTaskAction(task.id, {
                                  action: "step_update",
                                  stepId: step.id,
                                  stepStatus: "completed",
                                  confirmExternal: step.requiresConfirmation ? true : undefined,
                                })
                              }
                              className="rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-medium text-cyan-100 cursor-pointer"
                            >
                              {step.requiresConfirmation ? "Confirm & Complete" : "Mark Done"}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- SECTION 3: SMART MEMORY MANAGER ---------------- */}
      {section === "memory" && (
        <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-white">Smart Consent Memory</h3>
              <p className="text-slate-400">
                Shared across text Brain and Voice Assistant. Passwords, PINs, OTPs, and API keys are strictly blocked.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#05060b] px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={memoryConsent}
                onChange={(e) => void handleToggleConsent(e.target.checked)}
                className="accent-cyan-400"
              />
              <span className="text-slate-100 font-medium">
                {memoryConsent ? "Memory Consent ON" : "Memory Consent OFF"}
              </span>
            </label>
          </div>

          {memError && (
            <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {memError}
            </div>
          )}
          {memNotice && (
            <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-emerald-200">
              {memNotice}
            </div>
          )}

          {pendingSensitiveSave && (
            <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3.5 space-y-2">
              <p className="text-amber-100 font-medium">
                Sensitive information detected ({pendingSensitiveSave.reasons.join(", ")}). Allow ASURA to store this?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void submitMemorySave(
                      pendingSensitiveSave.content,
                      pendingSensitiveSave.category,
                      pendingSensitiveSave.source,
                      true
                    )
                  }
                  className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-emerald-100 font-medium cursor-pointer"
                >
                  Yes, Save with My Permission
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSensitiveSave(null)}
                  className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <select
              value={newMemCat}
              onChange={(e) => setNewMemCat(e.target.value as MemoryCategory)}
              className="rounded-xl border border-white/15 bg-[#05060b] px-3 py-2 text-white"
            >
              <option value="preference">Preference</option>
              <option value="project">Project</option>
              <option value="goal">Goal</option>
              <option value="note">Note</option>
            </select>
            <input
              type="text"
              disabled={!memoryConsent}
              value={newMemText}
              onChange={(e) => setNewMemText(e.target.value)}
              placeholder={
                memoryConsent
                  ? "Add a preference or ongoing project context..."
                  : "Turn ON Memory Consent above to add memories"
              }
              className="flex-1 min-w-[200px] rounded-xl border border-white/15 bg-[#05060b] px-3.5 py-2 text-white disabled:opacity-50"
            />
            <button
              type="button"
              disabled={!memoryConsent || !newMemText.trim()}
              onClick={() => void submitMemorySave(newMemText, newMemCat, "manual")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-4 py-2 font-semibold text-cyan-50 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Save
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["all", "preference", "project", "goal", "note"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMemFilter(cat)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] capitalize cursor-pointer ${
                    memFilter === cat
                      ? activePill
                      : "border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => void handleWipeMemories()}
                className="text-[11px] text-red-300 hover:text-red-200 cursor-pointer"
              >
                Wipe All Memories
              </button>
            )}
          </div>

          {filteredMemories.length === 0 ? (
            <p className="text-slate-400 py-5 text-center">No saved memories in this view.</p>
          ) : (
            <div className="space-y-2">
              {filteredMemories.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/10 bg-[#05060b] p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  {editingMemId === item.id ? (
                    <div className="flex-1 flex flex-wrap gap-2">
                      <select
                        value={editingMemCat}
                        onChange={(e) => setEditingMemCat(e.target.value as MemoryCategory)}
                        className="rounded-lg border border-white/15 bg-[#0b0c14] px-2 py-1 text-white"
                      >
                        <option value="preference">preference</option>
                        <option value="project">project</option>
                        <option value="goal">goal</option>
                        <option value="note">note</option>
                      </select>
                      <input
                        type="text"
                        value={editingMemText}
                        onChange={(e) => setEditingMemText(e.target.value)}
                        className="flex-1 rounded-lg border border-white/15 bg-[#0b0c14] px-2.5 py-1 text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveEditedMemory(item.id)}
                        className="rounded-md bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-emerald-100 cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMemId(null)}
                        className="rounded-md bg-white/5 border border-white/15 px-2.5 py-1 text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="text-slate-100">{item.content}</p>
                        <p className="font-mono text-[10px] text-slate-500 mt-0.5">
                          {item.category} · {item.source || "manual"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMemId(item.id);
                            setEditingMemText(item.content);
                            setEditingMemCat(item.category);
                          }}
                          aria-label="Edit memory"
                          className="p-1.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMemory(item.id)}
                          aria-label="Delete memory"
                          className="p-1.5 text-slate-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- SECTION 4: PROVIDERS, TOOLS & PERSONALITY ---------------- */}
      {section === "system" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-white">Multi-Model AI Providers</h4>
              <select
                value={preferredProvider}
                onChange={(e) => setPreferredProvider(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#05060b] px-2.5 py-1 text-[11px] text-white"
              >
                <option value="auto">Auto (Best Configured)</option>
                {providers.filter((p) => p.configured).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              {providers.map((p) => (
                <div key={p.id} className="rounded-xl border border-white/10 bg-[#05060b] p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{p.label}</span>
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                        p.configured
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                          : "border-slate-400/30 bg-slate-500/15 text-slate-300"
                      }`}
                    >
                      {p.configured ? "Ready" : "Adapter Ready"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{p.note}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
              Provider credentials remain strictly server-side in environment secrets.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
            <h4 className="text-sm font-semibold text-white">Personality Behavior Controls</h4>
            <p className="text-slate-400">
              Synced live across text Brain and Voice Assistant while preserving Normal Mode &amp; Original Form.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-slate-300 font-medium">Response Length</span>
                <select
                  value={behavior.verbosity}
                  onChange={(e) =>
                    updateBehavior({ verbosity: e.target.value as PersonalityBehaviorConfig["verbosity"] })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-2 text-white"
                >
                  <option value="concise">Concise</option>
                  <option value="balanced">Balanced</option>
                  <option value="detailed">Detailed</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-300 font-medium">Tone Warmth</span>
                <select
                  value={behavior.warmth}
                  onChange={(e) =>
                    updateBehavior({ warmth: e.target.value as PersonalityBehaviorConfig["warmth"] })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-2 text-white"
                >
                  <option value="gentle">Gentle &amp; Caring</option>
                  <option value="balanced">Balanced</option>
                  <option value="bold">Bold &amp; Direct</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-300 font-medium">Language Style</span>
                <select
                  value={behavior.languagePreference}
                  onChange={(e) =>
                    updateBehavior({
                      languagePreference: e.target.value as PersonalityBehaviorConfig["languagePreference"],
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-2 text-white"
                >
                  <option value="auto">Auto (Hindi / English / Hinglish)</option>
                  <option value="hinglish">Prefer Hinglish</option>
                  <option value="hi">Prefer Hindi</option>
                  <option value="en">Prefer English</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-300 font-medium">Follow-up Style</span>
                <select
                  value={behavior.followUpStyle}
                  onChange={(e) =>
                    updateBehavior({
                      followUpStyle: e.target.value as PersonalityBehaviorConfig["followUpStyle"],
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-2 text-white"
                >
                  <option value="minimal_questions">Avoid Repeat Questions</option>
                  <option value="balanced">Balanced Follow-ups</option>
                  <option value="confirm_before_action">Confirm Before Actions</option>
                </select>
              </label>
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
            <h4 className="text-sm font-semibold text-white">Connected Intelligent Tools</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {tools.map((t) => (
                <div key={t.id} className="rounded-xl border border-white/10 bg-[#05060b] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">{t.label}</span>
                    <span
                      className={`shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                        t.status === "live"
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                          : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      {t.status === "live" ? "Ready" : "Preview Only"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{t.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
