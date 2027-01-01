import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  CameraOff,
  CheckCircle2,
  Copy,
  Eye,
  History,
  Image as ImageIcon,
  Lock,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  RefreshCw,
  ScanText,
  ShieldCheck,
  SwitchCamera,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";
import { speakAssistantReply } from "../lib/voiceProfile";
import type { VoicePersonaId } from "../lib/asuraPersonas";

type VisionAnalysisMode = "general" | "ocr" | "ui_understanding" | "scene_objects" | "qa";
type CameraFacing = "front" | "rear";

interface VisualAnalysisResult {
  id: string;
  sourceType: "camera" | "screen" | "upload" | "screenshot";
  analysisMode: VisionAnalysisMode;
  cameraFacing?: CameraFacing;
  question: string;
  summary: string;
  objects: string[];
  scene: string;
  colors: string[];
  extractedText: string;
  ocrLanguages: string[];
  uiElements: string[];
  visibleDetails: string[];
  confidenceLevel?: "high" | "medium" | "low";
  confidenceScore?: number;
  verifiedObservations?: string[];
  uncertainGuesses?: string[];
  uncertaintyNote: string;
  modelUsed: string;
  latencyMs: number;
  createdAt: string;
  imageStored: false;
}

interface VisionHistoryEntry {
  id: string;
  sourceType: string;
  analysisMode: string;
  cameraFacing?: string;
  question: string;
  summary: string;
  extractedTextPreview: string;
  objectCount: number;
  modelUsed: string;
  createdAt: string;
}

interface VisualMemoryRecord {
  id: string;
  label: string;
  sourceType: string;
  summary: string;
  objects: string[];
  scene: string;
  colors: string[];
  extractedText: string;
  isPrivate: boolean;
  createdAt: string;
}

interface VisionDashboardData {
  imageAnalysis: { configured: boolean; status: string; totalRuns: number };
  ocrStatus: { configured: boolean; languages: string[]; label: string; ocrRuns: number };
  processingHistory: VisionHistoryEntry[];
  savedMemories: VisualMemoryRecord[];
  realTimeVision: { physicalDeviceTested: boolean; status: string; note: string };
  storage: { imagesAutoSaved: boolean; persistent: boolean; note: string };
}

interface VisionIntelligenceCenterProps {
  lang: Language;
  mode: "normal" | "original";
  voiceId: VoicePersonaId;
  ownerToken: string | null;
  callerRole: "guest" | "owner";
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected image."));
    reader.readAsDataURL(file);
  });
}

function grabVideoFrame(video: HTMLVideoElement, maxWidth = 960): string | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(1, Math.round(video.videoWidth * scale));
  const h = Math.max(1, Math.round(video.videoHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", 0.78);
}

export function VisionIntelligenceCenter({
  lang,
  mode,
  voiceId,
  ownerToken,
  callerRole,
}: VisionIntelligenceCenterProps) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";
  const ownerId = getOrCreateMemoryOwnerId();
  const isOwner = callerRole === "owner" && Boolean(ownerToken);

  const [dashboard, setDashboard] = useState<VisionDashboardData | null>(null);
  const [camPerm, setCamPerm] = useState<string>("prompt");
  const [camFacing, setCamFacing] = useState<CameraFacing>("rear");
  const [camActive, setCamActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);

  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string>("");
  const [analysisMode, setAnalysisMode] = useState<VisionAnalysisMode>("general");
  const [question, setQuestion] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [result, setResult] = useState<VisualAnalysisResult | null>(null);
  const [saveLabel, setSaveLabel] = useState("");
  const [savePrivate, setSavePrivate] = useState(false);
  const [copiedOcr, setCopiedOcr] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": ownerId,
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerId, ownerToken]);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/vision/dashboard", { headers: authHeaders() });
      const json = (await res.json()) as { ok?: boolean } & VisionDashboardData;
      if (res.ok && json.ok) setDashboard(json);
    } catch {
      // leave previous state intact
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadDashboard();
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((status) => {
          setCamPerm(status.state);
          status.onchange = () => setCamPerm(status.state);
        })
        .catch(() => {});
    }
  }, [loadDashboard, isOwner]);

  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (camVideoRef.current) camVideoRef.current.srcObject = null;
    setCamActive(false);
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
    setScreenActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      stopScreenShare();
    };
  }, [stopCamera, stopScreenShare]);

  const startCamera = async (facing: CameraFacing = camFacing) => {
    setBanner(null);
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setBanner({
        kind: "err",
        text: isHi ? "यह ब्राउज़र कैमरा एक्सेस समर्थित नहीं करता।" : "Camera API is unavailable in this browser.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing === "front" ? "user" : "environment" } },
        audio: false,
      });
      camStreamRef.current = stream;
      if (camVideoRef.current) {
        camVideoRef.current.srcObject = stream;
        await camVideoRef.current.play().catch(() => {});
      }
      setCamFacing(facing);
      setCamActive(true);
      setCamPerm("granted");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Permission denied or camera unavailable.";
      setCamPerm("denied");
      setBanner({
        kind: "err",
        text: isHi ? `कैमरा शुरू नहीं हो सका: ${msg}` : `Camera could not start: ${msg}`,
      });
    }
  };

  const startScreenShare = async () => {
    setBanner(null);
    stopScreenShare();
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setBanner({
        kind: "info",
        text: isHi
          ? "मोबाइल ब्राउज़र स्क्रीन शेयर समर्थित नहीं करते। Android फोन पर companion ऐप का MediaProjection उपयोग करें।"
          : "This browser does not support screen capture. Use Android companion app MediaProjection on phones.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopScreenShare();
        };
      }
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        await screenVideoRef.current.play().catch(() => {});
      }
      setScreenActive(true);
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof Error ? err.message : "Screen share cancelled or denied.",
      });
    }
  };

  const runAnalysis = async (
    imageDataUrl: string,
    sourceType: "camera" | "screen" | "upload" | "screenshot",
    speakSummary = false
  ) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/vision/analyze", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          imageDataUrl,
          sourceType,
          analysisMode,
          cameraFacing: sourceType === "camera" ? camFacing : undefined,
          question: question.trim() || undefined,
          mode,
          uiLang: lang,
          consent: true,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: VisualAnalysisResult;
      };
      if (!res.ok || !json.ok || !json.result) {
        setBanner({ kind: "err", text: json.error || "Visual analysis failed." });
      } else {
        setResult(json.result);
        setSaveLabel(`${sourceType.toUpperCase()} — ${json.result.scene || json.result.analysisMode}`.slice(0, 70));
        setBanner({
          kind: "ok",
          text: isHi
            ? `विश्लेषण पूरा हुआ (${json.result.modelUsed}) — छवि स्वतः सहेजी नहीं गई।`
            : `Analysis complete (${json.result.modelUsed}) — raw image discarded (not stored).`,
        });
        void loadDashboard();
        if (speakSummary) {
          void speakAssistantReply({
            text: json.result.summary,
            mode,
            voiceId,
            uiLang: lang,
          });
        }
      }
    } catch {
      setBanner({ kind: "err", text: isHi ? "नेटवर्क त्रुटि।" : "Network error during visual analysis." });
    } finally {
      setBusy(false);
    }
  };

  const handleCapture = async (source: "camera" | "screen") => {
    const video = source === "camera" ? camVideoRef.current : screenVideoRef.current;
    if (!video) return;
    const frame = grabVideoFrame(video);
    if (!frame) {
      setBanner({ kind: "err", text: isHi ? "फ़्रेम तैयार नहीं है।" : "Video frame is not ready yet." });
      return;
    }
    await runAnalysis(frame, source);
  };

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setBanner({
        kind: "err",
        text: isHi ? "केवल JPEG, PNG या WebP छवियाँ समर्थित हैं।" : "Only JPEG, PNG, or WebP images are supported.",
      });
      e.target.value = "";
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setBanner({ kind: "err", text: isHi ? "छवि 4 MB से बड़ी नहीं हो सकती।" : "Image exceeds 4 MB limit." });
      e.target.value = "";
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setUploadedPreview(dataUrl);
      setUploadedName(file.name);
    } catch {
      setBanner({ kind: "err", text: isHi ? "छवि पढ़ी नहीं जा सकी।" : "Could not read selected image." });
    } finally {
      e.target.value = "";
    }
  };

  const handleVoiceQuestion = () => {
    type MinimalRec = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => MinimalRec;
      webkitSpeechRecognition?: new () => MinimalRec;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      setBanner({
        kind: "info",
        text: isHi ? "इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है।" : "Voice recognition is unavailable in this browser.",
      });
      return;
    }
    const rec = new SpeechRec();
    rec.lang = isHi ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setVoiceListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setQuestion(transcript);
        if (uploadedPreview) {
          void runAnalysis(uploadedPreview, analysisMode === "ui_understanding" ? "screenshot" : "upload", true);
        }
      }
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => setVoiceListening(false);
    rec.start();
  };

  const handleSaveObservation = async () => {
    if (!result) return;
    setBanner(null);
    const res = await fetch("/api/vision/memory", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        label: saveLabel.trim() || "Visual Observation",
        sourceType: result.sourceType,
        summary: result.summary,
        objects: result.objects,
        scene: result.scene,
        colors: result.colors,
        extractedText: result.extractedText,
        isPrivate: savePrivate,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      setBanner({
        kind: "ok",
        text: isHi ? "दृश्य अवलोकन विज़ुअल मेमोरी में सहेजा गया (केवल टेक्स्ट)।" : "Observation saved to Visual Memory (text only, no raw image).",
      });
      void loadDashboard();
    } else {
      setBanner({ kind: "err", text: json.error || "Could not save visual observation." });
    }
  };

  const handleDeleteMemory = async (id: string) => {
    const res = await fetch(`/api/vision/memory/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (res.ok) void loadDashboard();
  };

  const copyOcrText = () => {
    if (!result?.extractedText) return;
    void navigator.clipboard?.writeText(result.extractedText).then(() => {
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 1800);
    });
  };

  const accentBorder = isOriginal ? "border-red-500/35" : "border-cyan-400/25";
  const accentBtn = isOriginal
    ? "bg-red-600/85 hover:bg-red-500 text-white"
    : "bg-[#00d4ff] hover:bg-cyan-300 text-[#050509]";
  const cardCls = `rounded-2xl border ${accentBorder} bg-[#0b0c14]/90 p-4`;

  return (
    <div className="space-y-4">
      {/* ---------------- 6-CARD VISION DASHBOARD ---------------- */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className={cardCls}>
          <p className="text-[11px] text-slate-400">{isHi ? "कैमरा अनुमति" : "Camera Permission"}</p>
          <p className={`text-xs font-semibold mt-1 uppercase ${camPerm === "granted" ? "text-emerald-300" : camPerm === "denied" ? "text-red-300" : "text-amber-300"}`}>
            {camPerm}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-[11px] text-slate-400">{isHi ? "कैमरा कनेक्शन" : "Camera Connection"}</p>
          <p className={`text-xs font-semibold mt-1 flex items-center gap-1.5 ${camActive ? "text-emerald-300" : "text-slate-300"}`}>
            {camActive && <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />}
            {camActive ? `LIVE · ${camFacing.toUpperCase()}` : "OFF"}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-[11px] text-slate-400">{isHi ? "स्क्रीन शेयरिंग" : "Screen Sharing"}</p>
          <p className={`text-xs font-semibold mt-1 flex items-center gap-1.5 ${screenActive ? "text-purple-300" : "text-slate-300"}`}>
            {screenActive && <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />}
            {screenActive ? "SHARING" : "OFF"}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-[11px] text-slate-400">{isHi ? "छवि विश्लेषण" : "Image Analysis"}</p>
          <p className="text-xs font-semibold mt-1 text-cyan-200">
            {dashboard?.imageAnalysis.configured
              ? `${dashboard.imageAnalysis.totalRuns} ${isHi ? "रन" : "runs"} · Ready`
              : "Key Needed"}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-[11px] text-slate-400">{isHi ? "OCR स्थिति" : "OCR Status"}</p>
          <p className="text-xs font-semibold mt-1 text-emerald-200">
            {dashboard?.ocrStatus.configured ? "HI + EN Ready" : "Unavailable"}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-[11px] text-slate-400">{isHi ? "प्रोसेसिंग इतिहास" : "History / Memory"}</p>
          <p className="text-xs font-semibold mt-1 text-white">
            {dashboard?.processingHistory.length ?? 0} / {dashboard?.savedMemories.length ?? 0}
          </p>
        </div>
      </div>

      {/* Active Status / Error Banner */}
      {banner && (
        <div
          className={`text-xs rounded-xl px-4 py-2.5 border flex items-start gap-2 ${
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

      {/* ---------------- CAMERA & SCREEN CAPTURE ---------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Camera Vision */}
        <section className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              {camActive ? <Camera className="w-4 h-4 text-emerald-300" /> : <CameraOff className="w-4 h-4 text-slate-400" />}
              {isHi ? "कैमरा विज़न (फ्रंट व रियर)" : "Camera Vision (Front & Rear)"}
            </h3>
            {camActive ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                CAMERA ACTIVE ({camFacing})
              </span>
            ) : (
              <span className="text-[11px] font-mono text-slate-500">OFF</span>
            )}
          </div>
          <div className="relative min-h-[190px] rounded-xl border border-white/10 bg-[#05060b] overflow-hidden flex items-center justify-center">
            <video
              ref={camVideoRef}
              autoPlay
              playsInline
              muted
              className={`w-full max-h-[220px] object-cover ${camActive ? "block" : "hidden"}`}
            />
            {!camActive && (
              <p className="text-xs text-slate-500 px-4 text-center">
                {isHi
                  ? "कैमरा बंद है · बिना अनुमति कभी चालू नहीं होता · चेहरा पहचान स्थायी रूप से बंद"
                  : "Camera off · Never activates secretly · Face identification permanently disabled"}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!camActive ? (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera("rear")}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${accentBtn}`}
                >
                  {isHi ? "रियर कैमरा शुरू" : "Start Rear Camera"}
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera("front")}
                  className="min-h-[38px] px-3.5 rounded-lg border border-white/15 bg-white/5 text-slate-100 text-xs font-semibold cursor-pointer"
                >
                  {isHi ? "फ्रंट कैमरा शुरू" : "Start Front Camera"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCapture("camera")}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer ${accentBtn}`}
                >
                  {busy ? "Analyzing..." : isHi ? "फ़्रेम स्कैन करें" : "Capture & Analyze"}
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera(camFacing === "front" ? "rear" : "front")}
                  className="min-h-[38px] px-3 rounded-lg border border-white/15 bg-white/5 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <SwitchCamera className="w-3.5 h-3.5" />
                  {camFacing === "front" ? "Rear" : "Front"}
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="min-h-[38px] px-3.5 rounded-lg border border-red-500/40 bg-red-500/15 text-red-100 text-xs font-semibold cursor-pointer"
                >
                  {isHi ? "बंद करें" : "Stop"}
                </button>
              </>
            )}
          </div>
          <p className="text-[11px] text-amber-200/85 border-t border-white/10 pt-2">
            {isHi
              ? "रियल-टाइम सतत कैमरा विश्लेषण: Android Kotlin पाइपलाइन (/android-companion/AsuraCameraVisionManager.kt) तैयार है, पर वास्तविक Android फ़ोन पर परीक्षण तक 'अनुपलब्ध' चिह्नित है।"
              : "Real-Time Vision Pipeline: Battery-aware throttled Android CameraX manager is prepared in /android-companion/, but remains marked unavailable until tested on a physical Android device."}
          </p>
        </section>

        {/* Screen Intelligence */}
        <section className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              {screenActive ? <Monitor className="w-4 h-4 text-purple-300" /> : <MonitorOff className="w-4 h-4 text-slate-400" />}
              {isHi ? "स्क्रीन इंटेलिजेंस (MediaProjection)" : "Screen Intelligence (Explicit Approval)"}
            </h3>
            {screenActive ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-purple-300">
                <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
                SHARING ACTIVE
              </span>
            ) : (
              <span className="text-[11px] font-mono text-slate-500">OFF</span>
            )}
          </div>
          <div className="relative min-h-[190px] rounded-xl border border-white/10 bg-[#05060b] overflow-hidden flex items-center justify-center">
            <video
              ref={screenVideoRef}
              autoPlay
              playsInline
              muted
              className={`w-full max-h-[220px] object-contain ${screenActive ? "block" : "hidden"}`}
            />
            {!screenActive && (
              <p className="text-xs text-slate-500 px-4 text-center">
                {isHi
                  ? "डेस्कटॉप ब्राउज़र में विंडो/टैब शेयर करें; Android पर MediaProjection अनुमति आवश्यक है। बंद करते ही तुरंत रुकता है।"
                  : "Share a single tab/window on desktop. Android phones use consented MediaProjection and stop immediately on cancel."}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!screenActive ? (
              <button
                type="button"
                onClick={() => void startScreenShare()}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer"
              >
                {isHi ? "स्क्रीन शेयर शुरू करें" : "Start Screen Share"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCapture("screen")}
                  className="min-h-[38px] px-3.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Analyzing..." : isHi ? "स्क्रीन व UI समझें" : "Analyze Screen & UI"}
                </button>
                <button
                  type="button"
                  onClick={stopScreenShare}
                  className="min-h-[38px] px-3.5 rounded-lg border border-red-500/40 bg-red-500/15 text-red-100 text-xs font-semibold cursor-pointer"
                >
                  {isHi ? "तुरंत बंद करें" : "Stop Sharing"}
                </button>
              </>
            )}
          </div>
          <p className="text-[11px] text-slate-400 border-t border-white/10 pt-2">
            {isHi
              ? "गुप्त स्क्रीन मॉनिटरिंग कभी नहीं की जाती। हर कैप्चर केवल एक फ़्रेम विश्लेषण कर हटा देता है।"
              : "Zero background or secret monitoring. Each approved capture analyzes one frame and discards the image."}
          </p>
        </section>
      </div>

      {/* ---------------- IMAGE & SCREENSHOT UPLOAD + VOICE Q&A ---------------- */}
      <section className={`${cardCls} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-cyan-300" />
            {isHi ? "फ़ोटो व स्क्रीनशॉट इंटेलिजेंस + हिंदी/अंग्रेज़ी OCR" : "Photo & Screenshot Intelligence + Hindi/English OCR"}
          </h3>
          <select
            value={analysisMode}
            onChange={(e) => setAnalysisMode(e.target.value as VisionAnalysisMode)}
            className="rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="general">{isHi ? "सामान्य दृश्य + टेक्स्ट" : "General Scene + Text"}</option>
            <option value="ocr">{isHi ? "OCR (हिंदी + अंग्रेज़ी)" : "OCR (Hindi + English)"}</option>
            <option value="ui_understanding">{isHi ? "UI व स्क्रीन विश्लेषण" : "UI & Screen Understanding"}</option>
            <option value="scene_objects">{isHi ? "वस्तुएँ व रंग पहचान" : "Objects & Colors"}</option>
            <option value="qa">{isHi ? "प्रश्न-उत्तर मोड" : "Image Q&A"}</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 items-start">
          <div className="rounded-xl border border-dashed border-white/20 bg-[#05060b] min-h-[120px] flex flex-col items-center justify-center p-2 overflow-hidden">
            {uploadedPreview ? (
              <img src={uploadedPreview} alt="Selected upload preview" className="max-h-[130px] rounded-lg object-contain" />
            ) : (
              <p className="text-[11px] text-slate-500 text-center">
                {isHi ? "JPEG / PNG / WebP\n(अधिकतम 4 MB)" : "JPEG / PNG / WebP\n(max 4 MB)"}
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleImageFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadedName ? uploadedName.slice(0, 24) : isHi ? "फ़ोटो / स्क्रीनशॉट चुनें" : "Upload Photo / Screenshot"}
              </button>
              <button
                type="button"
                disabled={!uploadedPreview || busy}
                onClick={() =>
                  uploadedPreview &&
                  void runAnalysis(uploadedPreview, analysisMode === "ui_understanding" ? "screenshot" : "upload")
                }
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold disabled:opacity-45 cursor-pointer inline-flex items-center gap-1.5 ${accentBtn}`}
              >
                <Eye className="w-3.5 h-3.5" />
                {busy ? (isHi ? "विश्लेषण जारी..." : "Analyzing...") : isHi ? "विश्लेषण करें" : "Analyze Image"}
              </button>
              <button
                type="button"
                onClick={handleVoiceQuestion}
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  voiceListening
                    ? "border-red-400 bg-red-500/20 text-red-100"
                    : "border-cyan-400/35 bg-cyan-500/10 text-cyan-100"
                }`}
              >
                {voiceListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {voiceListening ? "Listening..." : isHi ? "बोलकर पूछें" : "Ask by Voice"}
              </button>
            </div>

            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                isHi
                  ? "इस छवि, कैमरे या स्क्रीन के बारे में कोई प्रश्न पूछें (हिंदी या अंग्रेज़ी)..."
                  : "Ask a question about this image, screenshot, or camera frame (Hindi or English)..."
              }
              className="w-full min-h-[40px] rounded-lg border border-white/15 bg-[#05060b] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
          </div>
        </div>
      </section>

      {/* ---------------- STRUCTURED ANALYSIS RESULT ---------------- */}
      {result && (
        <section className={`${cardCls} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                {isHi ? "विज़ुअल विश्लेषण परिणाम" : "Visual Analysis Output"}
              </h4>
              <p className="text-[11px] text-slate-400 font-mono">
                {result.sourceType} · {result.analysisMode} · {result.modelUsed} · {result.latencyMs}ms · Raw image NOT stored
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-xs text-slate-100 leading-relaxed bg-slate-900/70 rounded-xl p-3 border border-white/10">
            {result.summary}
          </p>

          {result.extractedText && (
            <div className="rounded-xl border border-cyan-400/25 bg-slate-950/80 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-cyan-200 flex items-center gap-1.5">
                  <ScanText className="w-3.5 h-3.5" />
                  {isHi ? "निकाला गया OCR टेक्स्ट" : "Extracted OCR Text"}{" "}
                  {result.ocrLanguages.length > 0 && `(${result.ocrLanguages.join(", ")})`}
                </span>
                <button
                  type="button"
                  onClick={copyOcrText}
                  className="text-[11px] text-cyan-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {copiedOcr ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
                {result.extractedText}
              </pre>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-lg border border-white/10 bg-slate-900/50 p-2.5">
              <p className="font-semibold text-slate-300 mb-1">{isHi ? "दृश्य वस्तुएँ" : "Objects"}</p>
              <p className="text-slate-200">{result.objects.length ? result.objects.join(", ") : "—"}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-slate-900/50 p-2.5">
              <p className="font-semibold text-slate-300 mb-1">{isHi ? "रंग" : "Colors"}</p>
              <p className="text-slate-200">{result.colors.length ? result.colors.join(", ") : "—"}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-slate-900/50 p-2.5">
              <p className="font-semibold text-slate-300 mb-1">{isHi ? "दृश्य / माहौल" : "Scene"}</p>
              <p className="text-slate-200">{result.scene || "—"}</p>
            </div>
          </div>

          {result.uiElements.length > 0 && (
            <div className="rounded-lg border border-purple-400/25 bg-purple-950/20 p-2.5 text-xs">
              <p className="font-semibold text-purple-200 mb-1">{isHi ? "पहचाने गए UI तत्व" : "Visible UI Elements"}</p>
              <p className="text-purple-100/90">{result.uiElements.join(" · ")}</p>
            </div>
          )}

          {(result.confidenceLevel || typeof result.confidenceScore === "number") && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`font-semibold px-2.5 py-1 rounded-lg border ${
                  result.confidenceLevel === "high"
                    ? "border-emerald-400/35 bg-emerald-950/35 text-emerald-200"
                    : result.confidenceLevel === "low"
                      ? "border-red-400/35 bg-red-950/35 text-red-200"
                      : "border-amber-400/35 bg-amber-950/35 text-amber-200"
                }`}
              >
                {isHi ? "विश्वसनीयता" : "Confidence"}:{" "}
                {(result.confidenceLevel || "medium").toUpperCase()}
                {typeof result.confidenceScore === "number" ? ` · ${result.confidenceScore}%` : ""}
              </span>
              <span className="text-[11px] text-slate-400">
                {isHi
                  ? "संवेदनशील व्यक्तिगत गुण (उम्र, स्वास्थ्य, धर्म, पहचान) का अनुमान कभी नहीं लगाया जाता।"
                  : "Sensitive personal attributes (identity, age, health, religion, etc.) are never inferred."}
              </span>
            </div>
          )}

          {((result.verifiedObservations && result.verifiedObservations.length > 0) ||
            (result.uncertainGuesses && result.uncertainGuesses.length > 0)) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-emerald-400/25 bg-emerald-950/20 p-2.5">
                <p className="font-semibold text-emerald-200 mb-1">
                  {isHi ? "स्पष्ट / सत्यापित अवलोकन" : "Verified Visible Results"}
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-emerald-100/90">
                  {result.verifiedObservations?.length ? (
                    result.verifiedObservations.map((item, idx) => <li key={idx}>{item}</li>)
                  ) : (
                    <li className="text-slate-400">{isHi ? "कोई नहीं" : "None reported"}</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-amber-400/25 bg-amber-950/20 p-2.5">
                <p className="font-semibold text-amber-200 mb-1">
                  {isHi ? "अनिश्चित अनुमान (अपुष्ट)" : "Uncertain Guesses (Unverified)"}
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-amber-100/90">
                  {result.uncertainGuesses?.length ? (
                    result.uncertainGuesses.map((item, idx) => <li key={idx}>{item}</li>)
                  ) : (
                    <li className="text-slate-400">{isHi ? "कोई अनिश्चित अनुमान नहीं" : "None — frame was clear"}</li>
                  )}
                </ul>
              </div>
            </div>
          )}

          {result.uncertaintyNote && (
            <p className="text-[11px] text-amber-200 bg-amber-950/30 border border-amber-400/25 rounded-lg px-3 py-2">
              {result.uncertaintyNote}
            </p>
          )}

          {/* Explicit Save to Visual Memory */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
            <input
              type="text"
              value={saveLabel}
              onChange={(e) => setSaveLabel(e.target.value)}
              placeholder={isHi ? "अवलोकन नाम..." : "Label for saving..."}
              className="flex-1 min-w-[180px] rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={savePrivate}
                onChange={(e) => setSavePrivate(e.target.checked)}
              />
              <Lock className="w-3 h-3 text-amber-300" />
              {isHi ? "निजी" : "Private"}
            </label>
            <button
              type="button"
              disabled={savePrivate && !isOwner}
              onClick={() => void handleSaveObservation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-100 text-xs font-semibold disabled:opacity-45 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {isHi ? "विज़ुअल मेमोरी में सहेजें" : "Save Observation"}
            </button>
          </div>
        </section>
      )}

      {/* ---------------- VISUAL MEMORY & PROCESSING HISTORY ---------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className={`${cardCls} space-y-2.5`}>
          <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <BookmarkPlus className="w-4 h-4 text-emerald-300" />
            {isHi ? "सहेजी गई विज़ुअल मेमोरी (केवल टेक्स्ट)" : "Saved Visual Memory (Explicit Only)"}
          </h4>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {dashboard?.savedMemories.length ? (
              dashboard.savedMemories.map((m) => (
                <div key={m.id} className="rounded-lg border border-white/10 bg-[#05060b] p-2.5 text-xs flex justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-white flex items-center gap-1.5 truncate">
                      {m.isPrivate && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                      {m.label}
                    </p>
                    <p className="text-slate-300 mt-0.5 line-clamp-2">{m.summary}</p>
                    {m.extractedText && (
                      <p className="text-[11px] text-cyan-200/80 mt-0.5 truncate">OCR: {m.extractedText}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMemory(m.id)}
                    className="text-slate-500 hover:text-red-300 shrink-0 cursor-pointer"
                    title="Delete record"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500">
                {isHi
                  ? "कोई विज़ुअल रिकॉर्ड सहेजा नहीं गया। निजी छवियाँ स्वतः कभी सहेजी नहीं जातीं।"
                  : "No saved visual observations yet. Private images are never saved automatically."}
              </p>
            )}
          </div>
        </section>

        <section className={`${cardCls} space-y-2.5`}>
          <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <History className="w-4 h-4 text-sky-300" />
            {isHi ? "विज़न प्रोसेसिंग इतिहास" : "Vision Processing History"}
          </h4>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {dashboard?.processingHistory.length ? (
              dashboard.processingHistory.map((h) => (
                <div key={h.id} className="rounded-lg border border-white/10 bg-[#05060b] p-2.5 text-xs">
                  <div className="flex justify-between gap-2 text-[11px] text-slate-400">
                    <span className="uppercase font-mono">{h.sourceType} · {h.analysisMode}</span>
                    <span>{new Date(h.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-slate-200 mt-0.5 line-clamp-2">{h.summary}</p>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500">
                {isHi ? "अभी कोई विज़न विश्लेषण नहीं चला है।" : "No vision processing runs recorded yet."}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
