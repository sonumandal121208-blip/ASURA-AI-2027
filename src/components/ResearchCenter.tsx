import {
  AlertTriangle,
  Bell,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  History,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";

type ResearchSubTab = "dashboard" | "research" | "library" | "monitors";

interface EvaluatedSource {
  url: string;
  title?: string;
  snippet?: string;
  publishedAt?: string;
  provider: string;
  domain: string;
  sourceClass: string;
  reliabilityNote: string;
}

interface VerificationReport {
  verdict: "supported" | "mixed" | "uncertain" | "unsupported";
  confidence: number;
  uncertaintyFlags: string[];
  contradictions: string[];
  sourceChecks: Array<{
    claim: string;
    status: "aligned" | "unverified" | "contradicted";
    note: string;
  }>;
  summary: string;
}

interface DeepResearchReport {
  id: string;
  query: string;
  title: string;
  createdAt: string;
  executiveSummary: string;
  keyFindings: string[];
  viewpointsComparison: Array<{ perspective: string; summary: string }>;
  verifiedFacts: string[];
  uncertainClaims: string[];
  conflictingReports: string[];
  sources: EvaluatedSource[];
  independentDomainCount: number;
  reliabilityScore: number;
  reliabilityLabel: string;
  verification: VerificationReport | null;
  steps: Array<{ step: number; label: string; status: string; detail: string }>;
  providerUsed: string;
  modelUsed: string;
  latencyMs: number;
  freshnessNote: string;
  saved?: boolean;
}

interface LibraryDoc {
  docId: string;
  title: string;
  chunkCount: number;
  sectionCount: number;
  keywords: string[];
  createdAt: string;
  sourceType: string;
  isPrivate: boolean;
  folder: string;
  tags: string[];
  fileName?: string;
  byteSize?: number;
  hasEmbeddings: boolean;
}

interface RetrievedChunk {
  docId: string;
  title: string;
  sectionHeading: string;
  chunkIndex: number;
  text: string;
  score: number;
  semanticScore: number;
  lexicalScore: number;
  sourceType?: string;
  isPrivate?: boolean;
  folder?: string;
}

interface SearchProviderStatus {
  id: string;
  label: string;
  configured: boolean;
  role: string;
  note?: string;
}

interface KnowledgeMonitor {
  id: string;
  topic: string;
  query: string;
  scheduleType: "daily" | "weekly" | "custom_interval";
  intervalMinutes: number;
  status: "active" | "paused" | "paused_no_search_key";
  ownerApproved: boolean;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  lastResultSummary: string | null;
  lastError: string | null;
  changeCount: number;
}

interface MonitorAlert {
  id: string;
  topic: string;
  message: string;
  createdAt: string;
  read: boolean;
  topSourceUrl?: string;
}

interface ResearchDashboardData {
  recentResearch: DeepResearchReport[];
  savedReports: DeepResearchReport[];
  knowledgeSources: {
    searchProviders: SearchProviderStatus[];
    liveExternalSearchConfigured: boolean;
    library: {
      documentCount: number;
      privateCount: number;
      publicCount: number;
      chunkCount: number;
      folders: string[];
      storageBackend: string;
      persistent: boolean;
    };
  };
  researchHistory: DeepResearchReport[];
  sourceReliability: {
    reportsEvaluated: number;
    totalCitations: number;
    averageScore: number;
    breakdown: Record<string, number>;
  };
  pendingResearchTasks: {
    activeRuns: Array<{ id: string; query: string; startedAt: string; currentStep: string }>;
    monitors: KnowledgeMonitor[];
    activeMonitorCount: number;
    pausedNoKeyCount: number;
  };
  notifications: MonitorAlert[];
  unreadNotificationCount: number;
  schedulerRunning: boolean;
  storage: { backend: string; persistent: boolean; note: string };
}

interface ResearchCenterProps {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
  callerRole: "guest" | "owner";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function ResearchCenter({ lang, mode, ownerToken, callerRole }: ResearchCenterProps) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";
  const ownerId = getOrCreateMemoryOwnerId();
  const isOwner = callerRole === "owner" && Boolean(ownerToken);

  const [subTab, setSubTab] = useState<ResearchSubTab>("dashboard");
  const [dashboard, setDashboard] = useState<ResearchDashboardData | null>(null);
  const [docs, setDocs] = useState<LibraryDoc[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [loadingDash, setLoadingDash] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);

  // Deep Research state
  const [researchQuery, setResearchQuery] = useState("");
  const [researchUrls, setResearchUrls] = useState("");
  const [researchDepth, setResearchDepth] = useState<"standard" | "deep">("standard");
  const [researchProvider, setResearchProvider] = useState<"auto" | "tavily" | "brave" | "gemini">("auto");
  const [researchBusy, setResearchBusy] = useState(false);
  const [activeReport, setActiveReport] = useState<DeepResearchReport | null>(null);

  // Fact-Check state
  const [claimText, setClaimText] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimResult, setClaimResult] = useState<{
    claim: string;
    verification: VerificationReport;
    sources: EvaluatedSource[];
    reliabilityScore: number;
    reliabilityLabel: string;
    liveSearchUsed: boolean;
    searchNotice?: string;
  } | null>(null);

  // Summarizer state
  const [sumMode, setSumMode] = useState<"text" | "url" | "doc">("text");
  const [sumText, setSumText] = useState("");
  const [sumUrl, setSumUrl] = useState("");
  const [sumDocId, setSumDocId] = useState("");
  const [sumFocus, setSumFocus] = useState("");
  const [sumBusy, setSumBusy] = useState(false);
  const [sumResult, setSumResult] = useState<{
    sourceLabel: string;
    summary: string;
    modelUsed: string;
    truncated: boolean;
  } | null>(null);

  // Knowledge Library state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadFolder, setUploadFolder] = useState("General");
  const [uploadTags, setUploadTags] = useState("");
  const [uploadPrivate, setUploadPrivate] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [folderFilter, setFolderFilter] = useState("ALL");
  const [ragQuery, setRagQuery] = useState("");
  const [ragBusy, setRagBusy] = useState(false);
  const [ragAnswer, setRagAnswer] = useState<{
    answer: string;
    citations: RetrievedChunk[];
    retrievalMode: string;
    modelUsed: string;
  } | null>(null);

  // Monitors state
  const [monTopic, setMonTopic] = useState("");
  const [monSchedule, setMonSchedule] = useState<"daily" | "weekly" | "custom_interval">("daily");
  const [monInterval, setMonInterval] = useState(120);
  const [monApproved, setMonApproved] = useState(false);
  const [monBusy, setMonBusy] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": ownerId,
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerId, ownerToken]);

  const loadAll = useCallback(async () => {
    setLoadingDash(true);
    try {
      const [dashRes, libRes] = await Promise.all([
        fetch("/api/research/dashboard", { headers: authHeaders() }),
        fetch("/api/research/library", { headers: authHeaders() }),
      ]);
      const dashJson = (await dashRes.json()) as { ok?: boolean } & ResearchDashboardData;
      if (dashRes.ok && dashJson.ok) setDashboard(dashJson);
      const libJson = (await libRes.json()) as {
        ok?: boolean;
        documents?: LibraryDoc[];
        stats?: { folders?: string[] };
      };
      if (libRes.ok && libJson.ok) {
        setDocs(libJson.documents || []);
        setFolders(libJson.stats?.folders || []);
      }
    } catch {
      setBanner({
        kind: "err",
        text: isHi ? "रिसर्च डेटा लोड नहीं हो सका।" : "Could not load research dashboard.",
      });
    } finally {
      setLoadingDash(false);
    }
  }, [authHeaders, isHi]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, isOwner]);

  const accentBorder = isOriginal ? "border-red-500/35" : "border-cyan-400/25";
  const accentBtn = isOriginal
    ? "bg-red-600/80 hover:bg-red-500 text-white"
    : "bg-cyan-500/85 hover:bg-cyan-400 text-slate-950";
  const cardCls = `rounded-xl border ${accentBorder} bg-slate-950/65 p-4`;

  /* ---------------- Actions ---------------- */
  const handleInvestigate = async (e: FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim()) return;
    setResearchBusy(true);
    setBanner(null);
    try {
      const urls = researchUrls
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/research/investigate", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          query: researchQuery.trim(),
          urls,
          depth: researchDepth,
          provider: researchProvider,
          uiLang: lang,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; report?: DeepResearchReport; error?: string };
      if (!res.ok || !json.ok || !json.report) {
        setBanner({ kind: "err", text: json.error || "Research failed." });
      } else {
        setActiveReport(json.report);
        setBanner({
          kind: "ok",
          text: isHi
            ? `रिसर्च पूरी हुई — ${json.report.sources.length} स्रोत जांचे गए।`
            : `Research complete — ${json.report.sources.length} source(s) evaluated.`,
        });
        void loadAll();
      }
    } catch {
      setBanner({ kind: "err", text: isHi ? "नेटवर्क त्रुटि।" : "Network error during research." });
    } finally {
      setResearchBusy(false);
    }
  };

  const handleSaveReport = async (report: DeepResearchReport) => {
    setBanner(null);
    const res = await fetch("/api/research/reports", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ reportId: report.id, report }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      setActiveReport((prev) => (prev && prev.id === report.id ? { ...prev, saved: true } : prev));
      setBanner({ kind: "ok", text: isHi ? "रिपोर्ट सहेजी गई।" : "Report saved." });
      void loadAll();
    } else {
      setBanner({ kind: "err", text: json.error || "Unable to save report." });
    }
  };

  const handleDeleteReport = async (id: string) => {
    const res = await fetch(`/api/research/reports/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (res.ok) void loadAll();
  };

  const handleFactCheck = async (e: FormEvent) => {
    e.preventDefault();
    if (!claimText.trim()) return;
    setClaimBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/research/fact-check", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ claim: claimText.trim(), uiLang: lang, useWebSearch: true }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string } & NonNullable<typeof claimResult>;
      if (!res.ok || !json.ok) {
        setBanner({ kind: "err", text: json.error || "Fact-check failed." });
      } else {
        setClaimResult(json);
      }
    } catch {
      setBanner({ kind: "err", text: isHi ? "नेटवर्क त्रुटि।" : "Network error during fact-check." });
    } finally {
      setClaimBusy(false);
    }
  };

  const handleSummarize = async (e: FormEvent) => {
    e.preventDefault();
    setSumBusy(true);
    setBanner(null);
    try {
      const payload: Record<string, string> = { uiLang: lang, focus: sumFocus.trim() };
      if (sumMode === "text") payload.text = sumText;
      if (sumMode === "url") payload.url = sumUrl.trim();
      if (sumMode === "doc") payload.docId = sumDocId;
      const res = await fetch("/api/research/summarize", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        sourceLabel?: string;
        summary?: string;
        modelUsed?: string;
        truncated?: boolean;
      };
      if (!res.ok || !json.ok) {
        setBanner({ kind: "err", text: json.error || "Summarization failed." });
      } else {
        setSumResult({
          sourceLabel: json.sourceLabel || "",
          summary: json.summary || "",
          modelUsed: json.modelUsed || "",
          truncated: Boolean(json.truncated),
        });
      }
    } catch {
      setBanner({ kind: "err", text: isHi ? "सारांश विफल।" : "Summarization request failed." });
    } finally {
      setSumBusy(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setBanner({ kind: "err", text: isHi ? "फ़ाइल 5 MB से बड़ी नहीं हो सकती।" : "File exceeds 5 MB limit." });
      e.target.value = "";
      return;
    }
    setUploadBusy(true);
    setBanner(null);
    try {
      const dataUrl = await fileToBase64(file);
      const res = await fetch("/api/research/library/upload", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          contentBase64: dataUrl,
          title: uploadTitle.trim() || undefined,
          folder: uploadFolder.trim() || "General",
          tags: uploadTags,
          isPrivate: uploadPrivate,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        document?: { title: string; chunkCount: number; indexingMode: string; indexingNotice?: string };
      };
      if (!res.ok || !json.ok || !json.document) {
        setBanner({ kind: "err", text: json.error || "Upload failed." });
      } else {
        setUploadTitle("");
        setUploadTags("");
        setBanner({
          kind: "ok",
          text: `${json.document.title} indexed (${json.document.chunkCount} chunks · ${json.document.indexingMode}).${
            json.document.indexingNotice ? ` ${json.document.indexingNotice}` : ""
          }`,
        });
        void loadAll();
      }
    } catch {
      setBanner({ kind: "err", text: isHi ? "दस्तावेज़ अपलोड विफल।" : "Document upload failed." });
    } finally {
      setUploadBusy(false);
      e.target.value = "";
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    const res = await fetch(`/api/research/library/${encodeURIComponent(docId)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      void loadAll();
    } else {
      setBanner({ kind: "err", text: json.error || "Could not delete document." });
    }
  };

  const handleAskLibrary = async (e: FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim()) return;
    setRagBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/research/library/ask", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          query: ragQuery.trim(),
          topK: 5,
          uiLang: lang,
          folder: folderFilter === "ALL" ? undefined : folderFilter,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        answer?: string;
        citations?: RetrievedChunk[];
        retrievalMode?: string;
        modelUsed?: string;
      };
      if (!res.ok || !json.ok) {
        setBanner({ kind: "err", text: json.error || "Document Q&A failed." });
      } else {
        setRagAnswer({
          answer: json.answer || "",
          citations: json.citations || [],
          retrievalMode: json.retrievalMode || "hybrid-semantic-lexical",
          modelUsed: json.modelUsed || "none",
        });
      }
    } catch {
      setBanner({ kind: "err", text: isHi ? "खोज विफल।" : "Library search failed." });
    } finally {
      setRagBusy(false);
    }
  };

  const handleCreateMonitor = async (e: FormEvent) => {
    e.preventDefault();
    if (!monTopic.trim()) return;
    setMonBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/research/monitors", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          topic: monTopic.trim(),
          scheduleType: monSchedule,
          intervalMinutes: monInterval,
          ownerApproved: monApproved,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; monitor?: KnowledgeMonitor };
      if (!res.ok || !json.ok) {
        setBanner({ kind: "err", text: json.error || "Failed to create monitor." });
      } else {
        setMonTopic("");
        setMonApproved(false);
        setBanner({
          kind: "info",
          text:
            json.monitor?.status === "active"
              ? isHi ? "मॉनिटर सक्रिय हो गया।" : "Knowledge monitor is now active."
              : isHi
                ? "मॉनिटर सहेजा गया (लाइव सर्च API कुंजी सेट होने तक रुका हुआ)।"
                : "Monitor saved as paused until TAVILY_API_KEY or BRAVE_SEARCH_API_KEY is configured.",
        });
        void loadAll();
      }
    } finally {
      setMonBusy(false);
    }
  };

  const handleMonitorAction = async (id: string, action: "pause" | "resume" | "delete") => {
    const res =
      action === "delete"
        ? await fetch(`/api/research/monitors/${encodeURIComponent(id)}`, {
            method: "DELETE",
            headers: authHeaders(),
          })
        : await fetch(`/api/research/monitors/${encodeURIComponent(id)}`, {
            method: "PATCH",
            headers: authHeaders(),
            body: JSON.stringify({ action }),
          });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setBanner({ kind: "err", text: json.error || "Action failed." });
    } else {
      void loadAll();
    }
  };

  const handleMarkAlertsRead = async () => {
    await fetch("/api/research/notifications/all/read", {
      method: "POST",
      headers: authHeaders(),
    });
    void loadAll();
  };

  const filteredDocs = folderFilter === "ALL" ? docs : docs.filter((d) => d.folder === folderFilter);
  const unreadCount = dashboard?.unreadNotificationCount || 0;

  return (
    <div className="space-y-4">
      {/* Header & Sub-navigation */}
      <div className={`rounded-xl border ${accentBorder} bg-slate-950/70 p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Globe className={`w-4 h-4 ${isOriginal ? "text-red-400" : "text-cyan-300"}`} />
              {isHi ? "ज्ञान व रिसर्च इंटेलिजेंस इंजन" : "Knowledge & Research Intelligence Engine"}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isHi
                ? "वेब रिसर्च, तथ्य सत्यापन, स्रोत विश्वसनीयता, PDF/DOCX पुस्तकालय और अनुसूचित अपडेट मॉनिटर।"
                : "Web research, independent fact verification, source reliability scoring, PDF/DOCX library & continuous update monitors."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loadingDash}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/10 text-slate-200 hover:bg-white/5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? "animate-spin" : ""}`} />
            {isHi ? "रिफ्रेश" : "Refresh"}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "dashboard", en: "Dashboard", hi: "डैशबोर्ड", icon: Sparkles },
              { id: "research", en: "Research & Fact-Check", hi: "रिसर्च व सत्यापन", icon: Search },
              { id: "library", en: `Knowledge Library (${docs.length})`, hi: `ज्ञान पुस्तकालय (${docs.length})`, icon: BookOpen },
              {
                id: "monitors",
                en: unreadCount > 0 ? `Updates (${unreadCount})` : "Continuous Updates",
                hi: unreadCount > 0 ? `अपडेट (${unreadCount})` : "निरंतर अपडेट",
                icon: Bell,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  active
                    ? isOriginal
                      ? "bg-red-600/25 text-red-50 border border-red-400/50"
                      : "bg-cyan-400/20 text-cyan-50 border border-cyan-300/45"
                    : "text-slate-300 border border-transparent hover:bg-white/5"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {isHi ? item.hi : item.en}
              </button>
            );
          })}
        </div>

        {banner && (
          <div
            className={`text-xs rounded-lg px-3 py-2 border flex items-start gap-2 ${
              banner.kind === "err"
                ? "border-red-400/40 bg-red-950/50 text-red-100"
                : banner.kind === "ok"
                  ? "border-emerald-400/40 bg-emerald-950/40 text-emerald-100"
                  : "border-amber-400/40 bg-amber-950/40 text-amber-100"
            }`}
          >
            {banner.kind === "err" ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{banner.text}</span>
          </div>
        )}
      </div>

      {/* ---------------- SUB-TAB 1: 6-VIEW RESEARCH DASHBOARD ---------------- */}
      {subTab === "dashboard" && (
        <div className="space-y-4">
          {!dashboard?.knowledgeSources.liveExternalSearchConfigured && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-950/30 p-3 text-xs text-amber-100 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <div>
                <p className="font-semibold">
                  {isHi ? "बाहरी वेब सर्च कुंजी कॉन्फ़िगर नहीं है" : "External Web Search Keys Not Configured"}
                </p>
                <p className="text-amber-200/85 mt-0.5">
                  {isHi
                    ? "लाइव वेब रिसर्च और निरंतर अपडेट मॉनिटर के लिए Settings > Secrets में TAVILY_API_KEY (प्राथमिक) या BRAVE_SEARCH_API_KEY (बैकअप) जोड़ें। आपका Knowledge Library (PDF/DOCX/TXT) अभी लाइव काम करता है।"
                    : "Add TAVILY_API_KEY (primary) or BRAVE_SEARCH_API_KEY (fallback) in Settings > Secrets for live web search and active background monitoring. Your PDF/DOCX/TXT Knowledge Library works immediately."}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* 1. Recent Research */}
            <div className={cardCls}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-cyan-300" />
                  {isHi ? "हालिया रिसर्च" : "Recent Research"}
                </span>
                <span>{dashboard?.recentResearch.length ?? 0}</span>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {dashboard?.recentResearch.length ? (
                  dashboard.recentResearch.slice(0, 3).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setActiveReport(r);
                        setSubTab("research");
                      }}
                      className="w-full text-left text-xs text-slate-200 hover:text-cyan-200 truncate block py-1 border-b border-white/5 cursor-pointer"
                    >
                      {r.title}
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">{isHi ? "अभी कोई रिसर्च नहीं।" : "No research runs yet."}</p>
                )}
              </div>
            </div>

            {/* 2. Saved Reports */}
            <div className={cardCls}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <BookmarkCheck className="w-3.5 h-3.5 text-emerald-300" />
                  {isHi ? "सहेजी गई रिपोर्ट" : "Saved Reports"}
                </span>
                <span>{dashboard?.savedReports.length ?? 0}</span>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {dashboard?.savedReports.length ? (
                  dashboard.savedReports.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-xs border-b border-white/5 py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReport(r);
                          setSubTab("research");
                        }}
                        className="text-left text-slate-200 hover:text-emerald-200 truncate cursor-pointer"
                      >
                        {r.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteReport(r.id)}
                        className="text-slate-500 hover:text-red-300 cursor-pointer"
                        title="Delete saved report"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">{isHi ? "कोई रिपोर्ट सहेजी नहीं गई।" : "No saved reports yet."}</p>
                )}
              </div>
            </div>

            {/* 3. Knowledge Sources */}
            <div className={cardCls}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-sky-300" />
                  {isHi ? "ज्ञान स्रोत" : "Knowledge Sources"}
                </span>
                <span>{dashboard?.knowledgeSources.library.documentCount ?? 0} docs</span>
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                {(dashboard?.knowledgeSources.searchProviders || []).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span className="text-slate-300 truncate">{p.label}</span>
                    <span className={p.configured ? "text-emerald-300 font-medium" : "text-amber-300"}>
                      {p.configured ? (isHi ? "तैयार" : "Ready") : (isHi ? "कुंजी नहीं" : "Key Needed")}
                    </span>
                  </div>
                ))}
                <div className="pt-1 border-t border-white/5 text-slate-400 flex justify-between">
                  <span>{isHi ? "पुस्तकालय चंक" : "Library chunks"}</span>
                  <span className="text-slate-200">{dashboard?.knowledgeSources.library.chunkCount ?? 0}</span>
                </div>
              </div>
            </div>

            {/* 4. Research History */}
            <div className={cardCls}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-violet-300" />
                  {isHi ? "रिसर्च इतिहास" : "Research History"}
                </span>
                <span>{dashboard?.researchHistory.length ?? 0}</span>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                {dashboard?.researchHistory.length
                  ? `${dashboard.researchHistory.length} ${
                      isHi ? "सत्र इस मेमोरी में दर्ज हैं।" : "run(s) recorded this session."
                    }`
                  : isHi
                    ? "रिसर्च पूरा होने पर इतिहास यहाँ दिखेगा।"
                    : "History builds automatically as you run investigations."}
              </p>
            </div>

            {/* 5. Source Reliability */}
            <div className={cardCls}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                  {isHi ? "स्रोत विश्वसनीयता" : "Source Reliability"}
                </span>
                <span className="text-cyan-200 font-semibold">
                  {dashboard?.sourceReliability.averageScore ?? 0}/100
                </span>
              </div>
              <div className="mt-2 text-xs text-slate-300 space-y-1">
                <div className="flex justify-between">
                  <span>Gov / Edu / Academic</span>
                  <span>{dashboard?.sourceReliability.breakdown.official_gov_edu ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Primary Tech Docs</span>
                  <span>{dashboard?.sourceReliability.breakdown.established_tech_docs ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Reference / News</span>
                  <span>{dashboard?.sourceReliability.breakdown.reputable_reference ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>General Web</span>
                  <span>{dashboard?.sourceReliability.breakdown.general_web ?? 0}</span>
                </div>
              </div>
            </div>

            {/* 6. Pending Research Tasks */}
            <div className={cardCls}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-amber-300" />
                  {isHi ? "लंबित रिसर्च कार्य" : "Pending Research Tasks"}
                </span>
                <span>
                  {(dashboard?.pendingResearchTasks.activeRuns.length ?? 0) +
                    (dashboard?.pendingResearchTasks.monitors.length ?? 0)}
                </span>
              </div>
              <div className="mt-2 text-xs text-slate-300 space-y-1">
                <div className="flex justify-between">
                  <span>{isHi ? "चल रहे रन" : "Active runs"}</span>
                  <span>{dashboard?.pendingResearchTasks.activeRuns.length ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>{isHi ? "सक्रिय मॉनिटर" : "Active monitors"}</span>
                  <span>{dashboard?.pendingResearchTasks.activeMonitorCount ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>{isHi ? "कुंजी की प्रतीक्षा" : "Paused (no key)"}</span>
                  <span className="text-amber-300">{dashboard?.pendingResearchTasks.pausedNoKeyCount ?? 0}</span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            {isHi ? "स्टोरेज नोट: " : "Storage honesty: "}
            {dashboard?.storage.note || "In-memory session storage — cleared on server restart."}
          </p>
        </div>
      )}

      {/* ---------------- SUB-TAB 2: DEEP RESEARCH, FACT-CHECK & SUMMARIZER ---------------- */}
      {subTab === "research" && (
        <div className="space-y-4">
          {/* Deep Research Form */}
          <form onSubmit={(e) => void handleInvestigate(e)} className={`${cardCls} space-y-3`}>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Search className="w-4 h-4 text-cyan-300" />
              {isHi ? "स्टेप-बाय-स्टेप वेब रिसर्च" : "Step-by-Step Deep Research"}
            </h3>
            <textarea
              value={researchQuery}
              onChange={(e) => setResearchQuery(e.target.value)}
              rows={2}
              placeholder={
                isHi
                  ? "उदाहरण: भारत में 2026 के प्रमुख AI नियम क्या हैं और विशेषज्ञ क्या कहते हैं?"
                  : "e.g., Compare the latest TypeScript runtime options in 2026 with official documentation"
              }
              className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                type="text"
                value={researchUrls}
                onChange={(e) => setResearchUrls(e.target.value)}
                placeholder={isHi ? "वैकल्पिक पब्लिक URL (कॉमा से अलग)" : "Optional public URLs (comma-separated)"}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
              <select
                value={researchDepth}
                onChange={(e) => setResearchDepth(e.target.value === "deep" ? "deep" : "standard")}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              >
                <option value="standard">{isHi ? "मानक जांच" : "Standard Investigation"}</option>
                <option value="deep">{isHi ? "गहरी बहु-चरणीय जांच" : "Deep Multi-Query Research"}</option>
              </select>
              <select
                value={researchProvider}
                onChange={(e) =>
                  setResearchProvider(e.target.value as "auto" | "tavily" | "brave" | "gemini")
                }
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              >
                <option value="auto">Auto (Tavily → Brave)</option>
                <option value="tavily">Tavily Search</option>
                <option value="brave">Brave Search</option>
                <option value="gemini">Gemini Grounding / URL Context</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={researchBusy || researchQuery.trim().length < 3}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${accentBtn}`}
            >
              {researchBusy
                ? isHi ? "रिसर्च जारी है..." : "Investigating..."
                : isHi ? "रिसर्च रिपोर्ट बनाएं" : "Run Research Report"}
            </button>
          </form>

          {/* Active Research Report */}
          {activeReport && (
            <div className={`${cardCls} space-y-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white">{activeReport.title}</h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {activeReport.providerUsed} · {activeReport.independentDomainCount}{" "}
                    {isHi ? "स्वतंत्र डोमेन" : "independent domain(s)"} · {isHi ? "विश्वसनीयता" : "Reliability"}:{" "}
                    <span className="text-cyan-200 font-semibold">
                      {activeReport.reliabilityScore}/100 ({activeReport.reliabilityLabel})
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveReport(activeReport)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-emerald-400/40 text-emerald-100 hover:bg-emerald-500/15 cursor-pointer"
                >
                  {activeReport.saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                  {activeReport.saved ? (isHi ? "सहेजी गई" : "Saved") : (isHi ? "रिपोर्ट सहेजें" : "Save Report")}
                </button>
              </div>

              <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-900/60 p-3 rounded-lg border border-white/10">
                {activeReport.executiveSummary}
              </div>

              {activeReport.steps.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wide">
                    {isHi ? "रिसर्च चरण" : "Investigation Steps"}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                    {activeReport.steps.map((st) => (
                      <div key={st.step} className="text-[11px] bg-slate-900/50 border border-white/5 rounded-md px-2.5 py-1.5">
                        <span className="font-semibold text-cyan-200">
                          {st.step}. {st.label}
                        </span>
                        <span className="text-slate-400 block mt-0.5">{st.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border border-emerald-400/25 bg-emerald-950/20 p-2.5">
                  <p className="font-semibold text-emerald-200 mb-1">
                    {isHi ? "सत्यापित तथ्य" : "Verified Facts"}
                  </p>
                  {activeReport.verifiedFacts.length ? (
                    <ul className="list-disc pl-4 space-y-1 text-emerald-100/90">
                      {activeReport.verifiedFacts.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400">{isHi ? "सीधे सत्यापित तथ्य चिह्नित नहीं हुए।" : "None confirmed unambiguously."}</p>
                  )}
                </div>

                <div className="rounded-lg border border-amber-400/25 bg-amber-950/20 p-2.5">
                  <p className="font-semibold text-amber-200 mb-1">
                    {isHi ? "अनिश्चित जानकारी" : "Uncertain Claims"}
                  </p>
                  {activeReport.uncertainClaims.length ? (
                    <ul className="list-disc pl-4 space-y-1 text-amber-100/90">
                      {activeReport.uncertainClaims.map((u, i) => (
                        <li key={i}>{u}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400">{isHi ? "कोई अतिरिक्त अनिश्चितता नहीं।" : "No major uncertainty flags."}</p>
                  )}
                </div>

                <div className="rounded-lg border border-red-400/25 bg-red-950/20 p-2.5">
                  <p className="font-semibold text-red-200 mb-1">
                    {isHi ? "परस्पर विरोधी रिपोर्ट" : "Conflicting Reports"}
                  </p>
                  {activeReport.conflictingReports.length ? (
                    <ul className="list-disc pl-4 space-y-1 text-red-100/90">
                      {activeReport.conflictingReports.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400">{isHi ? "स्रोत आपस में टकरा नहीं रहे।" : "No source conflicts flagged."}</p>
                  )}
                </div>
              </div>

              {activeReport.viewpointsComparison.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-cyan-300" />
                    {isHi ? "दृष्टिकोण तुलना" : "Viewpoints Comparison"}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {activeReport.viewpointsComparison.map((vp, i) => (
                      <div key={i} className="rounded-lg border border-white/10 bg-slate-900/50 p-2.5 text-xs">
                        <p className="font-semibold text-white">{vp.perspective}</p>
                        <p className="text-slate-300 mt-0.5">{vp.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeReport.sources.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-300">
                    {isHi ? "उद्धृत स्रोत" : "Cited Sources"} ({activeReport.sources.length})
                  </p>
                  <div className="space-y-1.5">
                    {activeReport.sources.map((s, i) => (
                      <div key={`${s.url}-${i}`} className="rounded-lg border border-white/10 bg-slate-900/60 p-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isSafeHttpUrl(s.url) ? (
                            <a
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-cyan-200 hover:underline font-medium inline-flex items-center gap-1"
                            >
                              [SRC-{i + 1}] {s.title || s.domain}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-300">[SRC-{i + 1}] {s.title || s.domain}</span>
                          )}
                          <span className="text-[11px] text-slate-400">
                            {s.sourceClass.replace(/_/g, " ")}
                            {s.publishedAt ? ` · ${s.publishedAt}` : ""}
                          </span>
                        </div>
                        {s.snippet && <p className="text-slate-400 mt-1 line-clamp-2">{s.snippet}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Fact-Check + Summarizer side by side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form onSubmit={(e) => void handleFactCheck(e)} className={`${cardCls} space-y-3`}>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                {isHi ? "तथ्य जांच (Fact-Checker)" : "Independent Claim Fact-Checker"}
              </h3>
              <textarea
                value={claimText}
                onChange={(e) => setClaimText(e.target.value)}
                rows={3}
                placeholder={isHi ? "जांचने के लिए कोई दावा लिखें..." : "Enter a claim to verify against independent sources..."}
                className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={claimBusy || claimText.trim().length < 5}
                className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${accentBtn}`}
              >
                {claimBusy ? (isHi ? "जांच जारी..." : "Checking...") : (isHi ? "दावा जांचें" : "Verify Claim")}
              </button>

              {claimResult && (
                <div className="rounded-lg border border-white/10 bg-slate-900/70 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase text-cyan-200">
                      Verdict: {claimResult.verification.verdict}
                    </span>
                    <span className="text-slate-300">
                      {Math.round(claimResult.verification.confidence * 100)}% confidence
                    </span>
                  </div>
                  <p className="text-slate-200">{claimResult.verification.summary}</p>
                  {claimResult.searchNotice && (
                    <p className="text-amber-200/90 text-[11px]">{claimResult.searchNotice}</p>
                  )}
                </div>
              )}
            </form>

            <form onSubmit={(e) => void handleSummarize(e)} className={`${cardCls} space-y-3`}>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-300" />
                {isHi ? "दस्तावेज़ व वेब पेज सारांश" : "Document & Web Page Summarizer"}
              </h3>
              <div className="flex gap-1.5 text-xs">
                {(["text", "doc", "url"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSumMode(m)}
                    className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                      sumMode === m
                        ? "border-cyan-300/60 bg-cyan-500/20 text-cyan-100"
                        : "border-white/10 text-slate-400"
                    }`}
                  >
                    {m === "text" ? "Text" : m === "doc" ? "Library Doc" : "Public URL"}
                  </button>
                ))}
              </div>
              {sumMode === "text" && (
                <textarea
                  value={sumText}
                  onChange={(e) => setSumText(e.target.value)}
                  rows={3}
                  placeholder={isHi ? "लंबा पाठ यहाँ पेस्ट करें..." : "Paste long document text here..."}
                  className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
                />
              )}
              {sumMode === "doc" && (
                <select
                  value={sumDocId}
                  onChange={(e) => setSumDocId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
                >
                  <option value="">{isHi ? "दस्तावेज़ चुनें..." : "Select uploaded document..."}</option>
                  {docs.map((d) => (
                    <option key={d.docId} value={d.docId}>
                      {d.title} ({d.sourceType})
                    </option>
                  ))}
                </select>
              )}
              {sumMode === "url" && (
                <input
                  type="url"
                  value={sumUrl}
                  onChange={(e) => setSumUrl(e.target.value)}
                  placeholder="https://example.com/article"
                  className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
                />
              )}
              <input
                type="text"
                value={sumFocus}
                onChange={(e) => setSumFocus(e.target.value)}
                placeholder={isHi ? "वैकल्पिक फोकस (जैसे मुख्य जोखिम)" : "Optional focus (e.g., key risks & dates)"}
                className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={sumBusy}
                className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${accentBtn}`}
              >
                {sumBusy ? (isHi ? "सारांश बन रहा है..." : "Summarizing...") : (isHi ? "सारांश बनाएं" : "Summarize")}
              </button>
              {sumResult && (
                <div className="rounded-lg border border-white/10 bg-slate-900/70 p-3 text-xs text-slate-200 whitespace-pre-wrap">
                  <p className="text-[11px] text-slate-400 mb-1">
                    {sumResult.sourceLabel} {sumResult.truncated ? "(truncated to fit context)" : ""}
                  </p>
                  {sumResult.summary}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* ---------------- SUB-TAB 3: KNOWLEDGE LIBRARY (PDF/DOCX/TXT/MD/CSV/JSON) ---------------- */}
      {subTab === "library" && (
        <div className="space-y-4">
          <div className={`${cardCls} space-y-3`}>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-cyan-300" />
              {isHi ? "दस्तावेज़ अपलोड करें (PDF, DOCX, TXT, MD, CSV, JSON)" : "Upload Documents (PDF, DOCX, TXT, MD, CSV, JSON)"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder={isHi ? "वैकल्पिक शीर्षक" : "Optional title"}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value)}
                placeholder={isHi ? "फ़ोल्डर (जैसे Work, Study)" : "Folder (e.g., Work, Research)"}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={uploadTags}
                onChange={(e) => setUploadTags(e.target.value)}
                placeholder={isHi ? "टैग (कॉमा से अलग)" : "Tags (comma-separated)"}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadPrivate}
                  onChange={(e) => setUploadPrivate(e.target.checked)}
                />
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                {isHi ? "निजी (केवल सत्यापित मालिक)" : "Private (Verified Owner Only)"}
                {uploadPrivate && !isOwner && (
                  <span className="text-amber-300">({isHi ? "पहले Owner PIN सत्यापित करें" : "verify Owner PIN first"})</span>
                )}
              </label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv,.json"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadBusy || (uploadPrivate && !isOwner)}
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${accentBtn}`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadBusy ? (isHi ? "प्रोसेस हो रहा है..." : "Parsing & Indexing...") : (isHi ? "फ़ाइल चुनें (अधिकतम 5 MB)" : "Choose File (max 5 MB)")}
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              {isHi
                ? "फ़ाइलें सीधे मेमोरी में स्कैन व इंडेक्स होती हैं; पासवर्ड/API कुंजी वाली फ़ाइलें स्वतः रोकी जाती हैं।"
                : "Files are parsed in memory only (zero disk write). Likely passwords, OTPs, and API keys are automatically blocked."}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Document List */}
            <div className={`${cardCls} space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-sky-300" />
                  {isHi ? "इंडेक्स किए गए दस्तावेज़" : "Indexed Documents"} ({filteredDocs.length})
                </h4>
                <select
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  className="rounded-md border border-white/15 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                >
                  <option value="ALL">{isHi ? "सभी फ़ोल्डर" : "All Folders"}</option>
                  {folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {filteredDocs.length ? (
                  filteredDocs.map((doc) => (
                    <div key={doc.docId} className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5 flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-white flex items-center gap-1.5 truncate">
                          {doc.isPrivate && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                          <span className="truncate">{doc.title}</span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {doc.sourceType.toUpperCase()} · {doc.folder} · {doc.chunkCount} chunks ·{" "}
                          {doc.hasEmbeddings ? "Semantic+Lexical" : "Lexical Fallback"}
                        </p>
                        {doc.tags.length > 0 && (
                          <p className="text-[11px] text-cyan-200/80 mt-0.5">{doc.tags.join(" · ")}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDoc(doc.docId)}
                        className="text-slate-500 hover:text-red-300 shrink-0 cursor-pointer"
                        title="Delete document"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    {isHi ? "अभी कोई दस्तावेज़ अपलोड नहीं हुआ।" : "No documents indexed yet."}
                  </p>
                )}
              </div>
            </div>

            {/* Grounded Document Q&A */}
            <form onSubmit={(e) => void handleAskLibrary(e)} className={`${cardCls} space-y-3`}>
              <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-emerald-300" />
                {isHi ? "दस्तावेज़ों से उद्धृत प्रश्न-उत्तर" : "Ask Your Knowledge Library"}
              </h4>
              <input
                type="text"
                value={ragQuery}
                onChange={(e) => setRagQuery(e.target.value)}
                placeholder={isHi ? "अपने अपलोड किए गए दस्तावेज़ों से पूछें..." : "Ask a question grounded in your uploaded documents..."}
                className="w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={ragBusy || !ragQuery.trim()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${accentBtn}`}
              >
                {ragBusy ? (isHi ? "खोज रहा है..." : "Searching...") : (isHi ? "उत्तर खोजें" : "Search & Answer")}
              </button>
              {ragAnswer && (
                <div className="space-y-2 text-xs">
                  <div className="rounded-lg border border-white/10 bg-slate-900/70 p-3 text-slate-200 whitespace-pre-wrap">
                    <p className="text-[11px] text-slate-400 mb-1">
                      Mode: {ragAnswer.retrievalMode} · Model: {ragAnswer.modelUsed}
                    </p>
                    {ragAnswer.answer}
                  </div>
                  {ragAnswer.citations.length > 0 && (
                    <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                      {ragAnswer.citations.map((c, i) => (
                        <div key={`${c.docId}-${c.chunkIndex}`} className="rounded-md border border-white/5 bg-slate-900/40 p-2 text-[11px]">
                          <span className="font-semibold text-cyan-200">
                            [DOC-{i + 1}] {c.title}
                          </span>{" "}
                          <span className="text-slate-400">
                            ({c.sectionHeading} · score {c.score})
                          </span>
                          <p className="text-slate-300 mt-0.5 line-clamp-3">{c.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* ---------------- SUB-TAB 4: CONTINUOUS KNOWLEDGE UPDATES ---------------- */}
      {subTab === "monitors" && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleCreateMonitor(e)} className={`${cardCls} space-y-3`}>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-300" />
              {isHi ? "मालिक-स्वीकृत निरंतर रिसर्च मॉनिटर" : "Owner-Approved Continuous Update Monitors"}
            </h3>
            {!isOwner && (
              <p className="text-xs text-amber-200">
                {isHi
                  ? "शेड्यूल्ड मॉनिटर बनाने या बदलने के लिए पहले Owner & Security टैब में PIN सत्यापित करें।"
                  : "Verify Owner PIN in the Owner & Security tab to create, pause, or delete scheduled monitors."}
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                type="text"
                value={monTopic}
                onChange={(e) => setMonTopic(e.target.value)}
                placeholder={isHi ? "निगरानी के लिए विषय (जैसे AI सुरक्षा समाचार)" : "Topic to monitor (e.g., Node.js LTS security releases)"}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              />
              <select
                value={monSchedule}
                onChange={(e) =>
                  setMonSchedule(e.target.value as "daily" | "weekly" | "custom_interval")
                }
                className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
              >
                <option value="daily">{isHi ? "दैनिक" : "Daily"}</option>
                <option value="weekly">{isHi ? "साप्ताहिक" : "Weekly"}</option>
                <option value="custom_interval">{isHi ? "कस्टम अंतराल (मिनट)" : "Custom Interval (min)"}</option>
              </select>
              {monSchedule === "custom_interval" && (
                <input
                  type="number"
                  min={15}
                  max={10080}
                  value={monInterval}
                  onChange={(e) => setMonInterval(Number(e.target.value) || 120)}
                  className="rounded-lg border border-white/15 bg-slate-900/90 px-3 py-2 text-xs text-white"
                />
              )}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={monApproved}
                onChange={(e) => setMonApproved(e.target.checked)}
              />
              {isHi
                ? "मैं इस विषय की अनुसूचित वेब जांच की अनुमति देता हूँ।"
                : "I approve scheduled web checks for this topic using configured search APIs."}
            </label>
            <div>
              <button
                type="submit"
                disabled={monBusy || !isOwner || !monApproved || monTopic.trim().length < 3}
                className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${accentBtn}`}
              >
                {monBusy ? (isHi ? "सहेज रहा है..." : "Saving...") : (isHi ? "मॉनिटर जोड़ें" : "Create Monitor")}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`${cardCls} space-y-2`}>
              <h4 className="text-sm font-semibold text-white">
                {isHi ? "अनुसूचित मॉनिटर" : "Scheduled Monitors"} ({dashboard?.pendingResearchTasks.monitors.length ?? 0})
              </h4>
              {dashboard?.pendingResearchTasks.monitors.length ? (
                dashboard.pendingResearchTasks.monitors.map((m) => (
                  <div key={m.id} className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{m.topic}</span>
                      <span
                        className={`text-[11px] font-medium ${
                          m.status === "active"
                            ? "text-emerald-300"
                            : m.status === "paused_no_search_key"
                              ? "text-amber-300"
                              : "text-slate-400"
                        }`}
                      >
                        {m.status === "paused_no_search_key" ? "Needs Search Key" : m.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {m.scheduleType} · Changes: {m.changeCount}
                      {m.nextCheckAt ? ` · Next: ${new Date(m.nextCheckAt).toLocaleString()}` : ""}
                    </p>
                    {m.lastResultSummary && <p className="text-[11px] text-slate-300">{m.lastResultSummary}</p>}
                    {isOwner && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            void handleMonitorAction(m.id, m.status === "active" ? "pause" : "resume")
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-cyan-200 hover:underline cursor-pointer"
                        >
                          {m.status === "active" ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          {m.status === "active" ? "Pause" : "Resume"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMonitorAction(m.id, "delete")}
                          className="inline-flex items-center gap-1 text-[11px] text-red-300 hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">{isHi ? "कोई मॉनिटर नहीं बनाया गया।" : "No monitors configured yet."}</p>
              )}
            </div>

            <div className={`${cardCls} space-y-2`}>
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-white">
                  {isHi ? "परिवर्तन सूचनाएँ" : "Change Alerts"} ({dashboard?.notifications.length ?? 0})
                </h4>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAlertsRead()}
                    className="text-[11px] text-cyan-300 hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              {dashboard?.notifications.length ? (
                dashboard.notifications.map((n) => (
                  <div key={n.id} className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5 text-xs">
                    <p className="font-semibold text-white">{n.topic}</p>
                    <p className="text-slate-300 mt-0.5">{n.message}</p>
                    {n.topSourceUrl && isSafeHttpUrl(n.topSourceUrl) && (
                      <a
                        href={n.topSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-cyan-200 hover:underline inline-flex items-center gap-1 mt-1"
                      >
                        View source <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">
                  {isHi ? "अभी कोई नई बदलाव सूचना नहीं है।" : "No change alerts yet."}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
