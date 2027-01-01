import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FlaskConical,
  Lightbulb,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";

type SkillCategory =
  | "research"
  | "security"
  | "automation"
  | "communication"
  | "analysis"
  | "productivity"
  | "device"
  | "custom";

type SkillsSubTab = "library" | "creator" | "import" | "sandbox" | "tools";

interface SkillSourceRef {
  label: string;
  kind: "document" | "web_research" | "tutorial" | "manual";
  url?: string;
  fileName?: string;
  importedAt: string;
}

interface SkillInputField {
  name: string;
  type: "string" | "number" | "boolean";
  required: boolean;
  description: string;
}

interface SkillConflictWarning {
  otherSkillId: string;
  otherSkillTitle: string;
  reason: string;
  severity: "warn" | "info";
}

interface SkillFeedbackEntry {
  id: string;
  rating: "helpful" | "needs_work" | "incorrect";
  note: string;
  ownerApproved: boolean;
  createdAt: string;
}

interface AsuraSkill {
  id: string;
  ownerId: string | null;
  name: string;
  description: string;
  descriptionHi: string;
  descriptionHinglish: string;
  category: SkillCategory;
  origin: "builtin" | "custom" | "doc_import" | "research_import";
  status: "enabled" | "disabled" | "pending_approval";
  privilegeLevel: "standard" | "privileged";
  connectedTools: string[];
  instructions: string;
  expectedOutputs: string[];
  inputSchema: SkillInputField[];
  tags: string[];
  sourceRefs: SkillSourceRef[];
  conflicts: SkillConflictWarning[];
  uncertaintyNote?: string;
  requiresExternalPermission: boolean;
  version: number;
  metrics: {
    runs: number;
    successes: number;
    failures: number;
    blockedCount: number;
    lastUsedAt: string | null;
    recentErrors: string[];
  };
  feedback: SkillFeedbackEntry[];
  improvementSuggestions: string[];
  createdAt: string;
  updatedAt: string;
}

interface AuthorizedToolInfo {
  id: string;
  label: string;
  category: SkillCategory;
  available: boolean;
  status: "ready" | "offline" | "needs_android_app" | "setup_required";
  requiresOwner: boolean;
  requiresExternalPermission: boolean;
  detail: string;
}

interface SkillTestRun {
  id: string;
  skillId: string;
  skillName: string;
  sandboxed: true;
  mode: "dry_run" | "ai_sandbox";
  status: "passed" | "failed" | "blocked";
  input: Record<string, unknown>;
  outputSummary: string;
  validationIssues: string[];
  blockedReasons: string[];
  toolChecks: Array<{
    toolId: string;
    available: boolean;
    status: string;
    note: string;
  }>;
  modelUsed?: string | null;
  latencyMs: number;
  errorDetail?: string;
  executedAt: string;
}

interface SkillsDashboardData {
  ok: boolean;
  installedSkills: AsuraSkill[];
  customSkills: AsuraSkill[];
  skillLibrary: AsuraSkill[];
  recentlyUsedSkills: AsuraSkill[];
  pendingApprovals: AsuraSkill[];
  skillPerformance: {
    totalSkills: number;
    enabledCount: number;
    pendingCount: number;
    totalRuns: number;
    totalSuccesses: number;
    totalFailures: number;
    totalBlocked: number;
    successRate: number | null;
    failureRate: number | null;
    suggestionsCount: number;
  };
  authorizedTools: AuthorizedToolInfo[];
  recentTestRuns: SkillTestRun[];
  storage: {
    backend: string;
    persistent: boolean;
    modelSelfTrained: boolean;
    note: string;
  };
}

interface SkillsCenterProps {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
  callerRole: "owner" | "guest";
}

const CATEGORIES: Array<{ id: SkillCategory; label: string }> = [
  { id: "research", label: "Research" },
  { id: "security", label: "Security" },
  { id: "automation", label: "Automation" },
  { id: "communication", label: "Communication" },
  { id: "analysis", label: "Analysis" },
  { id: "productivity", label: "Productivity" },
  { id: "device", label: "Device" },
  { id: "custom", label: "Custom" },
];

export function SkillsCenter({ lang, mode, ownerToken, callerRole }: SkillsCenterProps) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";

  const [subTab, setSubTab] = useState<SkillsSubTab>("library");
  const [data, setData] = useState<SkillsDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Library filters
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");

  // Creator / Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formDescHi, setFormDescHi] = useState("");
  const [formDescHinglish, setFormDescHinglish] = useState("");
  const [formCategory, setFormCategory] = useState<SkillCategory>("custom");
  const [formPrivilege, setFormPrivilege] = useState<"standard" | "privileged">("standard");
  const [formInstructions, setFormInstructions] = useState("");
  const [formTags, setFormTags] = useState("");
  const [formTools, setFormTools] = useState<string[]>([]);
  const [savingSkill, setSavingSkill] = useState(false);

  // Knowledge Import state
  const [importTitle, setImportTitle] = useState("");
  const [importCategory, setImportCategory] = useState<SkillCategory>("research");
  const [importSourceUrl, setImportSourceUrl] = useState("");
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);

  // Sandbox Testing Lab state
  const [testSkillId, setTestSkillId] = useState<string>("");
  const [testInputJson, setTestInputJson] = useState('{\n  "domain": "example.com"\n}');
  const [testMode, setTestMode] = useState<"dry_run" | "ai_sandbox">("dry_run");
  const [testExtPermission, setTestExtPermission] = useState(false);
  const [runningTest, setRunningTest] = useState(false);
  const [latestRun, setLatestRun] = useState<SkillTestRun | null>(null);

  // Feedback modal / inline state
  const [feedbackSkillId, setFeedbackSkillId] = useState<string | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<"helpful" | "needs_work" | "incorrect">("needs_work");
  const [feedbackNote, setFeedbackNote] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": getOrCreateMemoryOwnerId(),
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerToken]);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const q = new URLSearchParams();
      if (search.trim()) q.set("search", search.trim());
      if (catFilter !== "all") q.set("category", catFilter);
      const res = await fetch(`/api/skills/dashboard?${q.toString()}`, { headers: headers() });
      const json = (await res.json()) as SkillsDashboardData & { error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not load Skills dashboard.");
        return;
      }
      setData(json);
      if (!testSkillId && json.skillLibrary.length > 0) {
        setTestSkillId(json.skillLibrary[0].id);
      }
    } catch {
      setError("Network error while loading Skills dashboard.");
    } finally {
      setLoading(false);
    }
  }, [headers, search, catFilter, testSkillId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const resetCreator = () => {
    setEditingId(null);
    setFormName("");
    setFormDesc("");
    setFormDescHi("");
    setFormDescHinglish("");
    setFormCategory("custom");
    setFormPrivilege("standard");
    setFormInstructions("");
    setFormTags("");
    setFormTools([]);
  };

  const startEditSkill = (skill: AsuraSkill) => {
    setEditingId(skill.id);
    setFormName(skill.name);
    setFormDesc(skill.description);
    setFormDescHi(skill.descriptionHi);
    setFormDescHinglish(skill.descriptionHinglish);
    setFormCategory(skill.category);
    setFormPrivilege(skill.privilegeLevel);
    setFormInstructions(skill.instructions);
    setFormTags(skill.tags.join(", "));
    setFormTools([...skill.connectedTools]);
    setSubTab("creator");
    setNotice(null);
    setError(null);
  };

  const handleSaveSkill = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setSavingSkill(true);
    try {
      const payload = {
        name: formName,
        description: formDesc,
        descriptionHi: formDescHi,
        descriptionHinglish: formDescHinglish,
        category: formCategory,
        privilegeLevel: formPrivilege,
        instructions: formInstructions,
        connectedTools: formTools,
        tags: formTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      };
      const res = await fetch(editingId ? `/api/skills/${editingId}` : "/api/skills", {
        method: editingId ? "PATCH" : "POST",
        headers: headers(),
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        blockedReasons?: string[];
        skill?: AsuraSkill;
      };
      if (!res.ok || !json.ok) {
        setError(
          json.blockedReasons?.length
            ? `${json.error} (${json.blockedReasons.join(" | ")})`
            : json.error || "Could not save skill."
        );
        return;
      }
      setNotice(
        json.skill?.status === "pending_approval"
          ? isHi
            ? "कौशल सुरक्षित रूप से सहेजा गया और मालिक स्वीकृति की प्रतीक्षा में है।"
            : "Skill saved safely in Pending Approvals (verified owner required to enable)."
          : editingId
            ? isHi
              ? "कौशल सफलतापूर्वक अपडेट हो गया।"
              : "Skill updated successfully."
            : isHi
              ? "नया कौशल सहेजा गया और सक्षम है।"
              : "New custom skill saved and enabled."
      );
      resetCreator();
      setSubTab("library");
      await loadDashboard();
    } catch {
      setError("Network error while saving skill.");
    } finally {
      setSavingSkill(false);
    }
  };

  const handleToggleSkillStatus = async (skill: AsuraSkill, nextStatus: "enabled" | "disabled") => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/skills/${skill.id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not change skill status.");
        return;
      }
      setNotice(
        nextStatus === "enabled"
          ? `"${skill.name}" enabled.`
          : `"${skill.name}" disabled.`
      );
      await loadDashboard();
    } catch {
      setError("Network error updating skill status.");
    }
  };

  const handleDeleteSkill = async (skill: AsuraSkill) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/skills/${skill.id}`, {
        method: "DELETE",
        headers: headers(),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not delete skill.");
        return;
      }
      setNotice(`Deleted "${skill.name}".`);
      await loadDashboard();
    } catch {
      setError("Network error deleting skill.");
    }
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setNotice(null);
    setImporting(true);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/skills/import-doc", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Content: b64,
          titleOverride: importTitle.trim() || undefined,
          category: importCategory,
          sourceUrl: importSourceUrl.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        blockedReasons?: string[];
        skill?: AsuraSkill;
        conflicts?: SkillConflictWarning[];
      };
      if (!res.ok || !json.ok) {
        setError(
          json.blockedReasons?.length
            ? `${json.error} (${json.blockedReasons.join(" | ")})`
            : json.error || "Document import failed."
        );
        return;
      }
      setImportTitle("");
      setImportSourceUrl("");
      setNotice(
        `Imported "${json.skill?.name}" into Pending Approvals for owner review${
          json.conflicts?.length ? ` (${json.conflicts.length} conflict warning(s))` : ""
        }.`
      );
      await loadDashboard();
      setSubTab("tools");
    } catch {
      setError("Network error importing document.");
    } finally {
      setImporting(false);
    }
  };

  const handleImportResearchText = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setImporting(true);
    try {
      const res = await fetch("/api/skills/import-research", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: importTitle,
          content: importText,
          category: importCategory,
          sourceUrl: importSourceUrl.trim() || undefined,
          sourceLabel: importTitle,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        blockedReasons?: string[];
        skill?: AsuraSkill;
      };
      if (!res.ok || !json.ok) {
        setError(
          json.blockedReasons?.length
            ? `${json.error} (${json.blockedReasons.join(" | ")})`
            : json.error || "Research import failed."
        );
        return;
      }
      setImportTitle("");
      setImportText("");
      setImportSourceUrl("");
      setNotice(`Saved "${json.skill?.name}" to Pending Approvals. Verified owner review required.`);
      await loadDashboard();
      setSubTab("tools");
    } catch {
      setError("Network error importing research notes.");
    } finally {
      setImporting(false);
    }
  };

  const handleRunSandboxTest = async () => {
    if (!testSkillId) return;
    setError(null);
    setNotice(null);
    let parsedInput: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(testInputJson || "{}");
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        parsedInput = raw as Record<string, unknown>;
      } else {
        setError("Test input must be a JSON object.");
        return;
      }
    } catch {
      setError("Invalid JSON syntax in sandbox test input.");
      return;
    }

    setRunningTest(true);
    try {
      const res = await fetch(`/api/skills/${testSkillId}/test`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          input: parsedInput,
          mode: testMode,
          externalPermissionGranted: testExtPermission,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; run?: SkillTestRun };
      if (!res.ok || !json.ok || !json.run) {
        setError(json.error || "Sandbox test failed.");
        return;
      }
      setLatestRun(json.run);
      await loadDashboard();
    } catch {
      setError("Network error during sandbox test.");
    } finally {
      setRunningTest(false);
    }
  };

  const handleSubmitFeedback = async (e: FormEvent) => {
    e.preventDefault();
    if (!feedbackSkillId) return;
    setSubmittingFeedback(true);
    setError(null);
    try {
      const res = await fetch(`/api/skills/${feedbackSkillId}/feedback`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ rating: feedbackRating, note: feedbackNote }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not submit feedback.");
        return;
      }
      setFeedbackSkillId(null);
      setFeedbackNote("");
      setNotice("Feedback recorded and improvement suggestions updated.");
      await loadDashboard();
    } catch {
      setError("Network error submitting feedback.");
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const surface = isOriginal
    ? "border-red-600/35 bg-[#120408]/85"
    : "border-cyan-400/25 bg-[#07101f]/80";
  const accentText = isOriginal ? "text-orange-300" : "text-cyan-300";
  const accentBtn = isOriginal
    ? "bg-gradient-to-r from-red-700 to-orange-600 text-white hover:brightness-110"
    : "bg-gradient-to-r from-cyan-400 to-sky-400 text-[#030914] hover:brightness-110";

  const perf = data?.skillPerformance;
  const selectedTestSkill = data?.skillLibrary.find((s) => s.id === testSkillId) ?? null;

  return (
    <div className="space-y-5">
      {/* Header & Honest Training Notice */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className={`text-[11px] font-mono tracking-wide ${accentText} flex items-center gap-1.5`}>
              <Sparkles className="w-3.5 h-3.5" />
              {isHi ? "ASURA लर्निंग व कौशल विस्तार इंजन" : "ASURA Skill Learning & Expansion Engine"}
            </p>
            <h3 className="text-lg sm:text-xl font-bold text-white mt-0.5">
              {isHi ? "कौशल केंद्र व सैंडबॉक्स लैब" : "Skills Center & Testing Lab"}
            </h3>
            <p className="text-xs text-slate-300/85 mt-1 max-w-2xl">
              {isHi
                ? "महत्वपूर्ण: सहेजे गए कौशल केवल पुनः प्रयोज्य निर्देश व कार्यप्रणाली हैं — मूल AI मॉडल स्वयं प्रशिक्षित (fine-tune) नहीं होता। अविश्वसनीय दस्तावेज़ कभी स्वतः नहीं चलते।"
                : "Honest notice: Saved skills are reusable procedural instructions stored in session memory — the underlying AI model does NOT train itself. Imported documents always require verified owner approval."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-slate-100 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {isHi ? "रिफ्रेश" : "Refresh"}
          </button>
        </div>

        {/* Performance KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-white/[0.08] text-xs">
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Installed</p>
            <p className="text-base font-bold text-white tabular-nums">{perf?.enabledCount ?? "—"}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Pending Approvals</p>
            <p className={`text-base font-bold tabular-nums ${(perf?.pendingCount ?? 0) > 0 ? "text-amber-300" : "text-white"}`}>
              {perf?.pendingCount ?? "—"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Sandbox Runs</p>
            <p className="text-base font-bold text-white tabular-nums">{perf?.totalRuns ?? "—"}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Success Rate</p>
            <p className="text-base font-bold text-emerald-300 tabular-nums">
              {perf?.successRate !== null && perf?.successRate !== undefined ? `${perf.successRate}%` : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 col-span-2 sm:col-span-1">
            <p className="text-[10px] font-mono text-slate-400">Suggestions</p>
            <p className="text-base font-bold text-sky-300 tabular-nums">{perf?.suggestionsCount ?? "—"}</p>
          </div>
        </div>

        {/* Sub-tab navigation */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
          {(
            [
              { id: "library", label: isHi ? "स्किल लाइब्रेरी" : "Skill Library", icon: BookOpen },
              { id: "creator", label: editingId ? "Edit Skill" : isHi ? "नया कौशल बनाएं" : "Create Skill", icon: Plus },
              { id: "import", label: isHi ? "ज्ञान आयात" : "Knowledge Import", icon: Upload },
              { id: "sandbox", label: isHi ? "टेस्टिंग लैब" : "Testing Lab", icon: FlaskConical },
              {
                id: "tools",
                label:
                  (perf?.pendingCount ?? 0) > 0
                    ? `Tools & Approvals (${perf?.pendingCount})`
                    : isHi
                      ? "टूल्स व स्वीकृति"
                      : "Tools & Approvals",
                icon: Wrench,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? isOriginal
                      ? "bg-red-600/25 border border-red-400/50 text-red-50"
                      : "bg-cyan-400/20 border border-cyan-300/45 text-cyan-50"
                    : "text-slate-300 border border-transparent hover:bg-white/[0.05]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-2.5 text-xs text-emerald-100 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-400/45 bg-red-500/12 px-4 py-2.5 text-xs text-red-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ---------------- SUBTAB 1: SEARCHABLE SKILL LIBRARY ---------------- */}
      {subTab === "library" && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isHi
                    ? "कौशल खोजें (हिंदी, English, Hinglish या टैग)…"
                    : "Search skills (English, Hindi, Hinglish, tags)…"
                }
                className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/35 pl-9 pr-3 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/60"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-white/15 bg-[#090d16] px-3 text-xs text-white"
            >
              <option value="all">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(data?.skillLibrary ?? []).map((skill) => (
              <article
                key={skill.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${surface}`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-white">{skill.name}</h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-mono">
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300 uppercase">
                          {skill.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300">
                          {skill.origin}
                        </span>
                        {skill.privilegeLevel === "privileged" && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-400/40 bg-amber-500/12 text-amber-200">
                            <Lock className="w-2.5 h-2.5" /> Owner-gated
                          </span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold shrink-0 ${
                        skill.status === "enabled"
                          ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-200"
                          : skill.status === "pending_approval"
                            ? "border-amber-400/40 bg-amber-500/12 text-amber-200"
                            : "border-slate-500/40 bg-slate-500/15 text-slate-300"
                      }`}
                    >
                      {skill.status.replace("_", " ")}
                    </span>
                  </div>

                  <p className="text-xs text-slate-200/90 leading-relaxed">
                    {isHi && skill.descriptionHi ? skill.descriptionHi : skill.description}
                  </p>
                  {skill.descriptionHinglish && (
                    <p className="text-[11px] text-slate-400 italic">
                      Hinglish: {skill.descriptionHinglish}
                    </p>
                  )}

                  {skill.conflicts.length > 0 && (
                    <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
                      <AlertTriangle className="w-3 h-3 inline mr-1" />
                      {skill.conflicts[0].reason}
                    </div>
                  )}

                  {skill.uncertaintyNote && (
                    <p className="text-[11px] text-sky-200/85 bg-sky-500/10 border border-sky-400/25 rounded-lg px-2.5 py-1.5">
                      {skill.uncertaintyNote}
                    </p>
                  )}

                  {skill.improvementSuggestions.length > 0 && (
                    <div className="rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-1.5 text-[11px] text-indigo-100">
                      <Lightbulb className="w-3 h-3 inline mr-1 text-indigo-300" />
                      {skill.improvementSuggestions[0]}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {skill.connectedTools.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-md border border-white/10 bg-black/30 text-[10px] font-mono text-slate-300"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.07]">
                  <span className="text-[10px] font-mono text-slate-400">
                    Runs: {skill.metrics.runs} · OK: {skill.metrics.successes} · Fail: {skill.metrics.failures}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTestSkillId(skill.id);
                        setLatestRun(null);
                        setSubTab("sandbox");
                      }}
                      className="min-h-[30px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-semibold text-white cursor-pointer"
                    >
                      <FlaskConical className="w-3 h-3" /> Test
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedbackSkillId(skill.id);
                        setFeedbackNote("");
                      }}
                      className="min-h-[30px] px-2.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-slate-200 cursor-pointer"
                    >
                      Feedback
                    </button>
                    {skill.status === "pending_approval" ? (
                      <button
                        type="button"
                        onClick={() => void handleToggleSkillStatus(skill, "enabled")}
                        className="min-h-[30px] px-2.5 rounded-lg border border-amber-400/45 bg-amber-500/20 text-[11px] font-semibold text-amber-100 cursor-pointer"
                      >
                        Approve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleSkillStatus(
                            skill,
                            skill.status === "enabled" ? "disabled" : "enabled"
                          )
                        }
                        className="min-h-[30px] px-2.5 rounded-lg border border-white/15 bg-black/30 text-[11px] text-slate-200 cursor-pointer"
                      >
                        {skill.status === "enabled" ? "Disable" : "Enable"}
                      </button>
                    )}
                    {skill.origin !== "builtin" && (
                      <>
                        <button
                          type="button"
                          onClick={() => startEditSkill(skill)}
                          aria-label="Edit skill"
                          className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSkill(skill)}
                          aria-label="Delete skill"
                          className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg border border-red-400/35 text-red-200 hover:bg-red-500/20 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>

          {feedbackSkillId && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                onSubmit={handleSubmitFeedback}
                className="w-full max-w-md rounded-2xl border border-cyan-400/35 bg-[#0b101d] p-5 space-y-3"
              >
                <h4 className="text-sm font-bold text-white">Adaptive Skill Feedback</h4>
                <p className="text-[11px] text-slate-400">
                  Feedback updates improvement suggestions only — security settings & permissions never change silently.
                </p>
                <select
                  value={feedbackRating}
                  onChange={(e) => setFeedbackRating(e.target.value as "helpful" | "needs_work" | "incorrect")}
                  className="w-full min-h-[38px] rounded-lg border border-white/15 bg-black/35 px-3 text-xs text-white"
                >
                  <option value="helpful">Helpful</option>
                  <option value="needs_work">Needs Work</option>
                  <option value="incorrect">Incorrect Output</option>
                </select>
                <textarea
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                  rows={3}
                  required
                  placeholder="Describe what worked or should be improved…"
                  className="w-full rounded-lg border border-white/15 bg-black/35 p-3 text-xs text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setFeedbackSkillId(null)}
                    className="min-h-[36px] px-3 rounded-lg border border-white/15 text-xs text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingFeedback}
                    className={`min-h-[36px] px-4 rounded-lg text-xs font-bold cursor-pointer ${accentBtn}`}
                  >
                    {submittingFeedback ? "Saving…" : "Submit Feedback"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}

      {/* ---------------- SUBTAB 2: CUSTOM SKILL CREATOR ---------------- */}
      {subTab === "creator" && (
        <form onSubmit={handleSaveSkill} className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-white">
              {editingId ? "Edit Custom Skill" : "Create Custom Skill"}
            </h4>
            {editingId && (
              <button
                type="button"
                onClick={resetCreator}
                className="text-xs text-slate-300 underline cursor-pointer"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              <span>Skill Name *</span>
              <input
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Incident Checklist Builder"
                className="min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span>Category</span>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as SkillCategory)}
                  className="min-h-[40px] rounded-xl border border-white/15 bg-[#090d16] px-2.5 text-xs text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span>Privilege</span>
                <select
                  value={formPrivilege}
                  onChange={(e) => setFormPrivilege(e.target.value as "standard" | "privileged")}
                  className="min-h-[40px] rounded-xl border border-white/15 bg-[#090d16] px-2.5 text-xs text-white"
                >
                  <option value="standard">Standard</option>
                  <option value="privileged">Privileged (Owner)</option>
                </select>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              <span>English Description *</span>
              <input
                required
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder="Clear description in English"
                className="min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              <span>Hindi Description (optional)</span>
              <input
                value={formDescHi}
                onChange={(e) => setFormDescHi(e.target.value)}
                placeholder="हिंदी में विवरण"
                className="min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              <span>Hinglish Description (optional)</span>
              <input
                value={formDescHinglish}
                onChange={(e) => setFormDescHinglish(e.target.value)}
                placeholder="Hinglish mein short summary"
                className="min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            <span>Reusable Procedure Instructions * (declarative steps — executable code & secrets blocked)</span>
            <textarea
              required
              rows={5}
              value={formInstructions}
              onChange={(e) => setFormInstructions(e.target.value)}
              placeholder={"1. Check prerequisites.\n2. Run authorized read-only lookup.\n3. Present verified results clearly."}
              className="rounded-xl border border-white/15 bg-black/35 p-3 text-xs text-white font-mono"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs text-slate-300 block">Connect Authorized ASURA Tools</span>
            <div className="flex flex-wrap gap-2">
              {(data?.authorizedTools ?? []).map((t) => {
                const checked = formTools.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setFormTools((prev) =>
                        prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-mono cursor-pointer ${
                      checked
                        ? "border-cyan-400/60 bg-cyan-500/20 text-white"
                        : "border-white/10 bg-black/25 text-slate-300"
                    }`}
                  >
                    {t.id} {!t.available ? "(unavailable)" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            <span>Tags (comma separated)</span>
            <input
              value={formTags}
              onChange={(e) => setFormTags(e.target.value)}
              placeholder="audit, checklist, hindi, research"
              className="min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-[11px] text-slate-400">
              {callerRole === "owner"
                ? "Verified Owner session active — skill installs cleanly."
                : "Guest Mode — new skills enter Pending Approvals until Owner verifies."}
            </span>
            <button
              type="submit"
              disabled={savingSkill}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${accentBtn}`}
            >
              {savingSkill ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {editingId ? "Save Changes" : "Save Custom Skill"}
            </button>
          </div>
        </form>
      )}

      {/* ---------------- SUBTAB 3: KNOWLEDGE IMPORT ---------------- */}
      {subTab === "import" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Upload className={`w-4 h-4 ${accentText}`} />
              Import from Document (PDF, DOCX, TXT, MD)
            </h4>
            <p className="text-xs text-slate-300/85">
              Extracts procedure steps safely, checks for secrets and conflicts, attaches source references, and places the skill in <strong>Pending Approvals</strong>. Untrusted instructions never run automatically.
            </p>
            <input
              value={importTitle}
              onChange={(e) => setImportTitle(e.target.value)}
              placeholder="Optional custom skill title"
              className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={importCategory}
                onChange={(e) => setImportCategory(e.target.value as SkillCategory)}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#090d16] px-2.5 text-xs text-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                value={importSourceUrl}
                onChange={(e) => setImportSourceUrl(e.target.value)}
                placeholder="Optional source URL"
                className="min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
              />
            </div>
            <label className="block w-full rounded-xl border border-dashed border-cyan-400/40 bg-cyan-500/[0.05] p-5 text-center cursor-pointer hover:bg-cyan-500/10 transition">
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md,.csv,.json"
                onChange={handleDocUpload}
                disabled={importing}
                className="hidden"
              />
              <Upload className="w-5 h-5 mx-auto text-cyan-300 mb-1.5" />
              <span className="text-xs font-semibold text-white">
                {importing ? "Scanning & importing…" : "Choose Approved Document (max 5 MB)"}
              </span>
            </label>
          </section>

          <form onSubmit={handleImportResearchText} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <BookOpen className={`w-4 h-4 ${accentText}`} />
              Import from Research / Tutorial Notes
            </h4>
            <input
              required
              value={importTitle}
              onChange={(e) => setImportTitle(e.target.value)}
              placeholder="Procedure title *"
              className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
            />
            <textarea
              required
              rows={5}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste owner-approved tutorial steps or verified web research notes…"
              className="w-full rounded-xl border border-white/15 bg-black/35 p-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={importing}
              className={`min-h-[40px] px-5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${accentBtn}`}
            >
              {importing ? "Importing…" : "Import to Pending Approvals"}
            </button>
          </form>
        </div>
      )}

      {/* ---------------- SUBTAB 4: SANDBOX TESTING LAB ---------------- */}
      {subTab === "sandbox" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <FlaskConical className={`w-4 h-4 ${accentText}`} />
              Isolated Sandbox Testing Lab
            </h4>
            <p className="text-xs text-slate-300/85">
              Zero arbitrary code execution. Validates input schema, blocks dangerous phrases/secrets, checks live tool availability, and optionally simulates output safely.
            </p>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              <span>Select Skill</span>
              <select
                value={testSkillId}
                onChange={(e) => setTestSkillId(e.target.value)}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#090d16] px-3 text-xs text-white"
              >
                {(data?.skillLibrary ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            </label>

            {selectedTestSkill && selectedTestSkill.inputSchema.length > 0 && (
              <div className="text-[11px] font-mono text-slate-400 bg-black/25 rounded-lg p-2.5 border border-white/[0.06]">
                Expected inputs:{" "}
                {selectedTestSkill.inputSchema
                  .map((f) => `${f.name}:${f.type}${f.required ? "*" : ""}`)
                  .join(", ")}
              </div>
            )}

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              <span>Sandbox Input (JSON object)</span>
              <textarea
                rows={4}
                value={testInputJson}
                onChange={(e) => setTestInputJson(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/35 p-3 text-xs text-white font-mono"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-200">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={testMode === "dry_run"}
                  onChange={() => setTestMode("dry_run")}
                />
                Static Dry Run
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={testMode === "ai_sandbox"}
                  onChange={() => setTestMode("ai_sandbox")}
                />
                AI Sandbox Preview
              </label>
            </div>

            <label className="flex items-start gap-2 text-xs text-amber-100 bg-amber-500/[0.08] border border-amber-400/25 rounded-xl p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={testExtPermission}
                onChange={(e) => setTestExtPermission(e.target.checked)}
                className="mt-0.5"
              />
              <span>Grant temporary permission for read-only external tool checks in this sandbox run.</span>
            </label>

            <button
              type="button"
              disabled={runningTest || !testSkillId}
              onClick={() => void handleRunSandboxTest()}
              className={`min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${accentBtn}`}
            >
              {runningTest ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
              Run Isolated Sandbox Test
            </button>
          </section>

          <section className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white">Latest Test Output & History</h4>
            {latestRun ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{latestRun.skillName}</span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-mono uppercase ${
                      latestRun.status === "passed"
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                        : latestRun.status === "blocked"
                          ? "border-red-400/45 bg-red-500/15 text-red-200"
                          : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {latestRun.status} · {latestRun.latencyMs}ms
                  </span>
                </div>
                <p className="rounded-xl border border-white/10 bg-black/30 p-3 text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {latestRun.outputSummary}
                </p>
                {latestRun.blockedReasons.length > 0 && (
                  <div className="rounded-xl border border-red-400/35 bg-red-500/10 p-3 text-red-100 space-y-1">
                    {latestRun.blockedReasons.map((r, i) => (
                      <p key={i}>• {r}</p>
                    ))}
                  </div>
                )}
                {latestRun.toolChecks.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-mono text-slate-400 uppercase">Tool Availability Checks</p>
                    {latestRun.toolChecks.map((tc) => (
                      <div
                        key={tc.toolId}
                        className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-black/20 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-mono text-slate-200">{tc.toolId}</span>
                        <span className={tc.available ? "text-emerald-300" : "text-amber-300"}>
                          {tc.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-8 text-center">
                Run a sandbox test to inspect validation, guardrails, and tool readiness.
              </p>
            )}

            {(data?.recentTestRuns.length ?? 0) > 0 && (
              <div className="pt-3 border-t border-white/[0.08] space-y-1.5 max-h-40 overflow-y-auto">
                <p className="text-[10px] font-mono text-slate-400 uppercase">Recent Runs</p>
                {data?.recentTestRuns.slice(0, 5).map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="truncate">{r.skillName}</span>
                    <span className="font-mono shrink-0 ml-2">{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ---------------- SUBTAB 5: TOOLS, APPROVALS & RECENTLY USED ---------------- */}
      {subTab === "tools" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Pending Skill Approvals */}
          <section className={`lg:col-span-5 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-300" />
              Pending Skill Approvals ({data?.pendingApprovals.length ?? 0})
            </h4>
            {(data?.pendingApprovals.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                No imported or unapproved skills waiting for review.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data?.pendingApprovals.map((s) => (
                  <div key={s.id} className="rounded-xl border border-amber-400/35 bg-amber-500/[0.07] p-3 space-y-2">
                    <p className="text-xs font-bold text-white">{s.name}</p>
                    <p className="text-[11px] text-slate-300 line-clamp-2">{s.description}</p>
                    {s.sourceRefs[0] && (
                      <p className="text-[10px] font-mono text-slate-400">
                        Source: {s.sourceRefs[0].label} ({s.sourceRefs[0].kind})
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleSkillStatus(s, "enabled")}
                        className="min-h-[30px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-[11px] font-semibold text-emerald-100 cursor-pointer"
                      >
                        {callerRole === "owner" ? "Approve & Enable" : "Owner PIN Required"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSkill(s)}
                        className="min-h-[30px] px-2.5 rounded-lg border border-red-400/35 text-[11px] text-red-200 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-white/[0.08] space-y-2">
              <h5 className="text-xs font-bold text-white">Recently Used Skills</h5>
              {(data?.recentlyUsedSkills.length ?? 0) === 0 ? (
                <p className="text-[11px] text-slate-400">No skills tested yet.</p>
              ) : (
                data?.recentlyUsedSkills.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="truncate">{s.name}</span>
                    <span className="font-mono text-emerald-300">{s.metrics.successes}/{s.metrics.runs} OK</span>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Authorized Tools Discovery */}
          <section className={`lg:col-span-7 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className={`w-4 h-4 ${accentText}`} />
              Discovered Authorized Tools ({data?.authorizedTools.length ?? 0})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(data?.authorizedTools ?? []).map((tool) => (
                <div
                  key={tool.id}
                  className="rounded-xl border border-white/[0.08] bg-black/25 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">{tool.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-mono uppercase shrink-0 ${
                        tool.available
                          ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                          : tool.status === "needs_android_app"
                            ? "border-purple-400/35 bg-purple-500/12 text-purple-200"
                            : "border-amber-400/35 bg-amber-500/12 text-amber-200"
                      }`}
                    >
                      {tool.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">{tool.detail}</p>
                  <div className="flex gap-2 text-[9px] font-mono text-slate-500">
                    {tool.requiresOwner && <span>owner-gated</span>}
                    {tool.requiresExternalPermission && <span>external-perm</span>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
