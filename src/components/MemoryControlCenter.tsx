import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Database,
  Edit3,
  FolderGit2,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";

type Phase9Category =
  | "owner_preferences"
  | "conversation_context"
  | "projects_goals"
  | "tasks_routines"
  | "voice_persona_prefs"
  | "device_preferences";

interface MemoryItem {
  id: string;
  content: string;
  category: Phase9Category;
  source: "manual" | "assistant_approved";
  confidence: "confirmed" | "uncertain";
  isPrivate: boolean;
  projectKey?: string;
  projectStatus?: "active" | "paused" | "completed";
  lastStep?: string;
  createdAt: string;
  updatedAt: string;
}

interface ProjectContextSnapshot {
  projectKey: string;
  name: string;
  status: "active" | "paused" | "completed";
  lastConfirmedStep: string;
  nextSuggestedStep: string;
  updatedAt: string;
}

interface MemoryStatePayload {
  consentGranted: boolean;
  collectionPaused: boolean;
  activeProjectKey: string;
  items: MemoryItem[];
  hiddenPrivateCount: number;
  categoryCounts: Record<Phase9Category, number>;
  projectContexts: ProjectContextSnapshot[];
  storageBackend: string;
  persistent: boolean;
}

const CATEGORIES: Array<{ id: Phase9Category; en: string; hi: string }> = [
  { id: "owner_preferences", en: "Owner Preferences", hi: "मालिक प्राथमिकताएँ" },
  { id: "conversation_context", en: "Conversation Context", hi: "संवाद संदर्भ" },
  { id: "projects_goals", en: "Projects & Goals", hi: "प्रोजेक्ट व लक्ष्य" },
  { id: "tasks_routines", en: "Tasks & Routines", hi: "कार्य व रूटीन" },
  { id: "voice_persona_prefs", en: "Voice & Persona", hi: "आवाज़ व पर्सोना" },
  { id: "device_preferences", en: "Device Preferences", hi: "डिवाइस प्राथमिकताएँ" },
];

function categoryLabel(id: Phase9Category, isHi: boolean): string {
  const found = CATEGORIES.find((c) => c.id === id);
  return found ? (isHi ? found.hi : found.en) : id;
}

interface MemoryControlCenterProps {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
  callerRole: "guest" | "owner";
}

export function MemoryControlCenter({
  lang,
  mode,
  ownerToken,
  callerRole,
}: MemoryControlCenterProps) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";
  const ownerId = getOrCreateMemoryOwnerId();
  const isOwner = callerRole === "owner" && Boolean(ownerToken);

  const [state, setState] = useState<MemoryStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  // Filters & Search
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MemoryItem[] | null>(null);

  // Add Memory form
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState<Phase9Category>("owner_preferences");
  const [newConfidence, setNewConfidence] = useState<"confirmed" | "uncertain">("confirmed");
  const [newProjectKey, setNewProjectKey] = useState("");
  const [newPrivate, setNewPrivate] = useState(false);
  const [pendingSensitive, setPendingSensitive] = useState<{ reasons: string[] } | null>(null);
  const [saving, setSaving] = useState(false);

  // Inline Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editCategory, setEditCategory] = useState<Phase9Category>("owner_preferences");
  const [editConfidence, setEditConfidence] = useState<"confirmed" | "uncertain">("confirmed");

  // Project Context form
  const [projKey, setProjKey] = useState("");
  const [projName, setProjName] = useState("");
  const [projStatus, setProjStatus] = useState<"active" | "paused" | "completed">("active");
  const [projLastStep, setProjLastStep] = useState("");
  const [projNextStep, setProjNextStep] = useState("");

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": ownerId,
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerId, ownerToken]);

  const loadMemory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/core/memory", { headers: authHeaders() });
      const json = (await res.json()) as { ok?: boolean } & MemoryStatePayload;
      if (res.ok && json.ok) setState(json);
    } catch {
      setBanner({ kind: "err", text: isHi ? "मेमोरी लोड नहीं हो सकी।" : "Could not load memory state." });
    } finally {
      setLoading(false);
    }
  }, [authHeaders, isHi]);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory, isOwner]);

  const toggleConsent = async (consentGranted: boolean) => {
    setBanner(null);
    const res = await fetch("/api/core/memory/consent", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ consentGranted }),
    });
    if (res.ok) {
      setSearchResults(null);
      void loadMemory();
      setBanner({
        kind: "info",
        text: consentGranted
          ? isHi ? "मेमोरी सहमति सक्रिय हो गई।" : "Memory consent enabled."
          : isHi ? "सहमति हटाई गई और सहेजी गई मेमोरी साफ कर दी गई।" : "Consent revoked and saved memories cleared.",
      });
    }
  };

  const togglePause = async (paused: boolean) => {
    const res = await fetch("/api/core/memory/pause", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ paused }),
    });
    if (res.ok) {
      void loadMemory();
      setBanner({
        kind: "info",
        text: paused
          ? isHi ? "नया मेमोरी संग्रह रोका गया (मौजूदा मेमोरी सुरक्षित है)।" : "Memory collection paused (existing memories stay intact)."
          : isHi ? "मेमोरी संग्रह पुनः शुरू हुआ।" : "Memory collection resumed.",
      });
    }
  };

  const submitAddMemory = async (allowSensitive = false) => {
    if (!newContent.trim()) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch("/api/core/memory", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          content: newContent.trim(),
          category: newCategory,
          confidence: newConfidence,
          isPrivate: newPrivate,
          projectKey: newProjectKey.trim() || undefined,
          allowSensitive,
          source: "manual",
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        errorCode?: string;
        error?: string;
        reasons?: string[];
      };
      if (res.status === 409 && json.errorCode === "SENSITIVE_CONFIRMATION_REQUIRED") {
        setPendingSensitive({ reasons: json.reasons || ["sensitive details"] });
        return;
      }
      if (!res.ok || !json.ok) {
        setBanner({ kind: "err", text: json.error || "Could not save memory." });
      } else {
        setNewContent("");
        setNewProjectKey("");
        setPendingSensitive(null);
        setSearchResults(null);
        setBanner({ kind: "ok", text: isHi ? "मेमोरी सुरक्षित रूप से सहेजी गई।" : "Memory saved safely." });
        void loadMemory();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddForm = (e: FormEvent) => {
    e.preventDefault();
    void submitAddMemory(false);
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() && catFilter === "ALL") {
      setSearchResults(null);
      return;
    }
    const res = await fetch("/api/core/memory/search", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        query: searchQuery.trim() || undefined,
        category: catFilter === "ALL" ? undefined : catFilter,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; items?: MemoryItem[] };
    if (res.ok && json.ok) setSearchResults(json.items || []);
  };

  const startEdit = (item: MemoryItem) => {
    setEditingId(item.id);
    setEditContent(item.content);
    setEditCategory(item.category);
    setEditConfidence(item.confidence);
  };

  const saveEdit = async (id: string) => {
    const res = await fetch(`/api/core/memory/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({
        content: editContent.trim(),
        category: editCategory,
        confidence: editConfidence,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      setEditingId(null);
      setSearchResults(null);
      void loadMemory();
    } else {
      setBanner({ kind: "err", text: json.error || "Update failed." });
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/core/memory/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      setSearchResults((prev) => (prev ? prev.filter((i) => i.id !== id) : null));
      void loadMemory();
    } else {
      setBanner({ kind: "err", text: json.error || "Delete failed." });
    }
  };

  const handleWipeAll = async () => {
    const res = await fetch("/api/core/memory", { method: "DELETE", headers: authHeaders() });
    if (res.ok) {
      setConfirmWipe(false);
      setSearchResults(null);
      setBanner({
        kind: "info",
        text: isHi
          ? "सभी ASURA मेमोरी व प्रोजेक्ट संदर्भ हटा दिए गए।"
          : "All accessible ASURA memories and project contexts deleted.",
      });
      void loadMemory();
    }
  };

  const handleSaveProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!projKey.trim()) return;
    const res = await fetch("/api/core/memory/projects", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        projectKey: projKey.trim(),
        name: projName.trim() || projKey.trim(),
        status: projStatus,
        lastConfirmedStep: projLastStep.trim(),
        nextSuggestedStep: projNextStep.trim(),
        setActive: true,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      setProjKey("");
      setProjName("");
      setProjLastStep("");
      setProjNextStep("");
      setBanner({
        kind: "ok",
        text: isHi ? "प्रोजेक्ट संदर्भ सहेजा और सक्रिय किया गया।" : "Project context saved and set as active.",
      });
      void loadMemory();
    } else {
      setBanner({ kind: "err", text: json.error || "Could not save project context." });
    }
  };

  const handleSetActiveProject = async (key: string) => {
    await fetch("/api/core/memory/projects/active", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ projectKey: key }),
    });
    void loadMemory();
  };

  const handleDeleteProject = async (key: string) => {
    await fetch(`/api/core/memory/projects/${encodeURIComponent(key)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    void loadMemory();
  };

  const displayedItems =
    searchResults !== null
      ? searchResults
      : (state?.items || []).filter((i) => catFilter === "ALL" || i.category === catFilter);

  const accentBorder = isOriginal ? "border-red-500/35" : "border-cyan-400/25";
  const accentBtn = isOriginal
    ? "bg-red-600/85 hover:bg-red-500 text-white"
    : "bg-[#00d4ff] hover:bg-cyan-300 text-[#050509]";
  const cardCls = `rounded-2xl border ${accentBorder} bg-[#0b0c14]/90 p-4`;

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className={`${cardCls} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Database className={`w-4 h-4 ${isOriginal ? "text-red-400" : "text-cyan-300"}`} />
              {isHi ? "मेमोरी कंट्रोल सेंटर व व्यक्तिगत बुद्धिमत्ता" : "Memory Control Center & Personal Intelligence"}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isHi
                ? "6 श्रेणियाँ, प्रोजेक्ट निरंतरता, पुष्टि की गई बनाम अनिश्चित मेमोरी और पासवर्ड/PIN सुरक्षा।"
                : "6 categories, project continuity for 'continue'/'next', confirmed vs uncertain tags & strict secret blocking."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadMemory()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => void toggleConsent(!state?.consentGranted)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                state?.consentGranted
                  ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                  : accentBtn
              }`}
            >
              {state?.consentGranted
                ? isHi ? "सहमति: चालू" : "Consent: ON"
                : isHi ? "मेमोरी सहमति दें" : "Enable Memory Consent"}
            </button>
            {state?.consentGranted && (
              <button
                type="button"
                onClick={() => void togglePause(!state.collectionPaused)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 text-amber-100 text-xs font-semibold cursor-pointer"
              >
                {state.collectionPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {state.collectionPaused
                  ? isHi ? "संग्रह शुरू करें" : "Resume Collection"
                  : isHi ? "संग्रह रोकें" : "Pause Collection"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-200 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isHi ? "सभी हटाएँ" : "Delete All"}
            </button>
          </div>
        </div>

        {confirmWipe && (
          <div className="rounded-xl border border-red-500/50 bg-red-950/60 p-3 text-xs text-red-100 flex flex-wrap items-center justify-between gap-2">
            <span>
              {isHi
                ? "क्या आप वाकई सभी सहेजी गई ASURA मेमोरी और प्रोजेक्ट संदर्भ हटाना चाहते हैं?"
                : "Confirm deletion of all accessible ASURA memories and project contexts?"}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleWipeAll()}
                className="px-3 py-1 rounded-md bg-red-600 text-white font-semibold cursor-pointer"
              >
                {isHi ? "हाँ, सब हटाएँ" : "Yes, Delete All"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="px-3 py-1 rounded-md border border-white/20 text-slate-200 cursor-pointer"
              >
                {isHi ? "रद्द करें" : "Cancel"}
              </button>
            </div>
          </div>
        )}

        {banner && (
          <div
            className={`text-xs rounded-lg px-3 py-2 border flex items-start gap-2 ${
              banner.kind === "err"
                ? "border-red-400/40 bg-red-950/50 text-red-100"
                : banner.kind === "ok"
                  ? "border-emerald-400/40 bg-emerald-950/40 text-emerald-100"
                  : "border-cyan-400/35 bg-cyan-950/35 text-cyan-100"
            }`}
          >
            {banner.kind === "err" ? <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{banner.text}</span>
          </div>
        )}
      </div>

      {/* 6 Category Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        {CATEGORIES.map((c) => {
          const active = catFilter === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCatFilter(active ? "ALL" : c.id);
                setSearchResults(null);
              }}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                active
                  ? isOriginal
                    ? "border-red-400/60 bg-red-950/40 text-white"
                    : "border-cyan-300/60 bg-cyan-950/40 text-white"
                  : "border-white/10 bg-[#0b0c14]/80 text-slate-300 hover:bg-white/[0.04]"
              }`}
            >
              <p className="text-[11px] font-semibold truncate">{isHi ? c.hi : c.en}</p>
              <p className="text-lg font-mono text-cyan-200 mt-0.5">{state?.categoryCounts?.[c.id] ?? 0}</p>
            </button>
          );
        })}
      </div>

      {/* Main Grid: Memories + Add/Search vs. Project Contexts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          {/* Add Memory Form */}
          <form onSubmit={handleAddForm} className={`${cardCls} space-y-3`}>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-cyan-300" />
              {isHi ? "नई मेमोरी जोड़ें" : "Add Authorized Memory"}
            </h3>
            <textarea
              rows={2}
              value={newContent}
              onChange={(e) => {
                setNewContent(e.target.value);
                setPendingSensitive(null);
              }}
              placeholder={
                isHi
                  ? "उदाहरण: मुझे हमेशा संक्षिप्त हिंदी उत्तर और Normal Mode आवाज़ पसंद है।"
                  : "e.g., I prefer concise Hinglish replies and Normal Mode voice for daily tasks."
              }
              className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as Phase9Category)}
                className="rounded-lg border border-white/15 bg-[#05060b] px-2.5 py-2 text-xs text-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isHi ? c.hi : c.en}
                  </option>
                ))}
              </select>
              <select
                value={newConfidence}
                onChange={(e) => setNewConfidence(e.target.value === "uncertain" ? "uncertain" : "confirmed")}
                className="rounded-lg border border-white/15 bg-[#05060b] px-2.5 py-2 text-xs text-white"
              >
                <option value="confirmed">{isHi ? "पुष्टि की गई" : "Confirmed Memory"}</option>
                <option value="uncertain">{isHi ? "अनिश्चित नोट" : "Uncertain / Tentative"}</option>
              </select>
              <input
                type="text"
                value={newProjectKey}
                onChange={(e) => setNewProjectKey(e.target.value)}
                placeholder={isHi ? "प्रोजेक्ट कुंजी (वैकल्पिक)" : "Project key (optional)"}
                className="rounded-lg border border-white/15 bg-[#05060b] px-2.5 py-2 text-xs text-white"
              />
            </div>

            {pendingSensitive && (
              <div className="rounded-lg border border-amber-400/45 bg-amber-950/40 p-2.5 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isHi
                    ? `संवेदनशील विवरण मिला (${pendingSensitive.reasons.join(", ")})। सहेजने की अनुमति दें?`
                    : `Sensitive details detected (${pendingSensitive.reasons.join(", ")}). Allow saving explicitly?`}
                </span>
                <button
                  type="button"
                  onClick={() => void submitAddMemory(true)}
                  className="px-3 py-1 rounded-md bg-amber-500 text-slate-950 font-semibold cursor-pointer"
                >
                  {isHi ? "अनुमति देकर सहेजें" : "Approve & Save"}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={newPrivate} onChange={(e) => setNewPrivate(e.target.checked)} />
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                {isHi ? "निजी (सत्यापित मालिक)" : "Private (Verified Owner Only)"}
              </label>
              <button
                type="submit"
                disabled={saving || !state?.consentGranted || state?.collectionPaused || (newPrivate && !isOwner)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-45 cursor-pointer ${accentBtn}`}
              >
                {saving ? "Saving..." : isHi ? "मेमोरी सहेजें" : "Save Memory"}
              </button>
            </div>
          </form>

          {/* Search & List */}
          <div className={`${cardCls} space-y-3`}>
            <form onSubmit={(e) => void handleSearch(e)} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isHi ? "मेमोरी खोजें..." : "Search saved memories..."}
                className="flex-1 min-w-[180px] rounded-lg border border-white/15 bg-[#05060b] px-3 py-1.5 text-xs text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 text-cyan-100 text-xs font-semibold cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                {isHi ? "खोजें" : "Search"}
              </button>
              {(searchResults !== null || catFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCatFilter("ALL");
                    setSearchResults(null);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-slate-300 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </form>

            {(state?.hiddenPrivateCount ?? 0) > 0 && !isOwner && (
              <p className="text-[11px] text-amber-200 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                {state?.hiddenPrivateCount}{" "}
                {isHi
                  ? "निजी मेमोरी छिपी हुई हैं। देखने के लिए Owner PIN सत्यापित करें।"
                  : "private memory record(s) hidden. Verify Owner PIN to unlock."}
              </p>
            )}

            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {displayedItems.length ? (
                displayedItems.map((item) => (
                  <div key={item.id} className="rounded-xl border border-white/10 bg-[#05060b] p-3 text-xs space-y-2">
                    {editingId === item.id ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full rounded-lg border border-white/20 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as Phase9Category)}
                            className="rounded-md border border-white/15 bg-slate-900 px-2 py-1 text-xs text-white"
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {isHi ? c.hi : c.en}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editConfidence}
                            onChange={(e) => setEditConfidence(e.target.value === "uncertain" ? "uncertain" : "confirmed")}
                            className="rounded-md border border-white/15 bg-slate-900 px-2 py-1 text-xs text-white"
                          >
                            <option value="confirmed">Confirmed</option>
                            <option value="uncertain">Uncertain</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => void saveEdit(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 font-semibold cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 text-slate-300 cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="text-slate-100 leading-relaxed">{item.content}</p>
                          <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                            <span className="text-cyan-200">{categoryLabel(item.category, isHi)}</span>
                            <span className={item.confidence === "confirmed" ? "text-emerald-300" : "text-amber-300"}>
                              {item.confidence}
                            </span>
                            {item.isPrivate && (
                              <span className="inline-flex items-center gap-0.5 text-amber-300">
                                <Lock className="w-3 h-3" /> private
                              </span>
                            )}
                            {item.projectKey && <span className="text-violet-300">#{item.projectKey}</span>}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="text-slate-400 hover:text-cyan-200 cursor-pointer"
                            title="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item.id)}
                            className="text-slate-400 hover:text-red-300 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">
                  {state?.consentGranted
                    ? isHi ? "इस श्रेणी में अभी कोई मेमोरी नहीं है।" : "No memories match this filter yet."
                    : isHi ? "मेमोरी उपयोग करने के लिए ऊपर सहमति चालू करें।" : "Enable Memory Consent above to start storing approved context."}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Separate Project Contexts */}
        <div className="space-y-4">
          <form onSubmit={(e) => void handleSaveProject(e)} className={`${cardCls} space-y-2.5`}>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-violet-300" />
              {isHi ? "प्रोजेक्ट संदर्भ (कहाँ रुके थे?)" : "Project Continuity Contexts"}
            </h3>
            <p className="text-[11px] text-slate-400">
              {isHi
                ? "अलग-अलग प्रोजेक्ट का संदर्भ रखें ताकि 'continue', 'next' और 'कहाँ रुके थे?' सही काम करें।"
                : "Track separate projects so 'continue', 'next', and 'where did we stop?' resume accurately."}
            </p>
            <input
              type="text"
              value={projKey}
              onChange={(e) => setProjKey(e.target.value)}
              placeholder={isHi ? "प्रोजेक्ट कुंजी (जैसे asura_app)" : "Project key (e.g., asura_app)"}
              className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder={isHi ? "प्रोजेक्ट नाम" : "Display name"}
              className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-1.5 text-xs text-white"
            />
            <select
              value={projStatus}
              onChange={(e) =>
                setProjStatus(e.target.value === "paused" || e.target.value === "completed" ? e.target.value : "active")
              }
              className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-1.5 text-xs text-white"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
            <input
              type="text"
              value={projLastStep}
              onChange={(e) => setProjLastStep(e.target.value)}
              placeholder={isHi ? "अंतिम पूर्ण चरण" : "Last confirmed step"}
              className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={projNextStep}
              onChange={(e) => setProjNextStep(e.target.value)}
              placeholder={isHi ? "अगला कदम" : "Next step"}
              className="w-full rounded-lg border border-white/15 bg-[#05060b] px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              disabled={!projKey.trim()}
              className={`w-full py-2 rounded-lg text-xs font-semibold disabled:opacity-45 cursor-pointer ${accentBtn}`}
            >
              {isHi ? "संदर्भ सहेजें व सक्रिय करें" : "Save & Set Active"}
            </button>
          </form>

          <div className={`${cardCls} space-y-2`}>
            <h4 className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>{isHi ? "ट्रैक किए गए प्रोजेक्ट" : "Tracked Projects"}</span>
              <span className="text-violet-300 font-mono">{state?.activeProjectKey || "general"}</span>
            </h4>
            {state?.projectContexts.length ? (
              state.projectContexts.map((p) => {
                const isActive = state.activeProjectKey === p.projectKey;
                return (
                  <div key={p.projectKey} className={`rounded-xl border p-2.5 text-xs space-y-1 ${isActive ? "border-violet-400/50 bg-violet-950/25" : "border-white/10 bg-[#05060b]"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{p.name}</span>
                      <span className="text-[11px] uppercase text-slate-400">{p.status}</span>
                    </div>
                    {p.lastConfirmedStep && <p className="text-slate-300 text-[11px]">Last: {p.lastConfirmedStep}</p>}
                    {p.nextSuggestedStep && <p className="text-cyan-200/90 text-[11px]">Next: {p.nextSuggestedStep}</p>}
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => void handleSetActiveProject(p.projectKey)}
                        className="text-[11px] text-violet-300 hover:underline cursor-pointer"
                      >
                        {isActive ? "Active" : "Set Active"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProject(p.projectKey)}
                        className="text-[11px] text-red-300 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-500">
                {isHi ? "अभी कोई प्रोजेक्ट संदर्भ नहीं जोड़ा गया।" : "No separate project contexts saved yet."}
              </p>
            )}
          </div>

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              {isHi
                ? "स्टोरेज नोट: पासवर्ड/PIN/API कुंजियाँ हमेशा ब्लॉक होती हैं। मेमोरी सत्र-आधारित मेमोरी में सुरक्षित रहती है (सर्वर रीस्टार्ट पर साफ होती है)।"
                : "Storage honesty: Passwords, PINs, OTPs & API keys are always blocked. Memories live in bounded in-memory session storage (cleared on server restart)."}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
