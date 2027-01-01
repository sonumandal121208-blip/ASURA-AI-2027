import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Fingerprint,
  Info,
  KeyRound,
  Mic,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "../types";
import { captureAcousticVoiceSample } from "../lib/voiceProfile";
import type { AcousticSampleMetrics } from "../lib/voiceProfile";

type WizardStep = "intro" | "voice" | "face" | "verify" | "summary";

interface ChallengeSentence {
  id: string;
  text: string;
  en: string;
  hi: string;
}

interface AngleGuide {
  id: string;
  label: string;
  labelHi: string;
  instruction: string;
  instructionHi: string;
  checked: boolean;
  lightingOk: boolean | null;
  luminance: number | null;
}

interface VerificationTestResponse {
  ok: boolean;
  checkedAt: string;
  ownerName: string;
  outcome: "verified" | "partial" | "rejected" | "unverified";
  voiceResult: {
    checked: boolean;
    enrolled: boolean;
    similarityScore: number | null;
    confidence: "high" | "medium" | "low" | "unavailable";
    matched: boolean;
    method: string;
    note: string;
  };
  faceResult: {
    checked: boolean;
    enrolled: boolean;
    similarityScore: number | null;
    confidence: "high" | "medium" | "low" | "unavailable";
    matched: boolean;
    note: string;
  };
  dualBiometricVerified: boolean;
  requirePinOrBiometricFallback: boolean;
  standaloneAdminGranted: boolean;
  state?: unknown;
}

export interface OwnerEnrollmentWizardProps {
  open: boolean;
  lang: Language;
  ownerName: string;
  callerRole: "owner" | "guest";
  ownerToken: string | null;
  protectionLocked: boolean;
  voiceEnrolled: boolean;
  voiceSampleCount: number;
  faceEnrolled: boolean;
  lastVerificationAt: string | null;
  lastVerificationOutcome: string;
  onClose: () => void;
  onStateUpdated: (state: unknown) => void;
  onRequestPinFallback: () => void;
}

const INITIAL_ANGLES: AngleGuide[] = [
  {
    id: "center",
    label: "1. Front Face",
    labelHi: "1. सीधा चेहरा",
    instruction: "Look straight into the camera with even lighting.",
    instructionHi: "समान रोशनी में सीधे कैमरे की ओर देखें।",
    checked: false,
    lightingOk: null,
    luminance: null,
  },
  {
    id: "left",
    label: "2. Turn Slightly Left",
    labelHi: "2. थोड़ा बाएँ मुड़ें",
    instruction: "Rotate your head 15–20° to the left.",
    instructionHi: "अपना चेहरा हल्का बाएँ घुमाएँ।",
    checked: false,
    lightingOk: null,
    luminance: null,
  },
  {
    id: "right",
    label: "3. Turn Slightly Right",
    labelHi: "3. थोड़ा दाएँ मुड़ें",
    instruction: "Rotate your head 15–20° to the right.",
    instructionHi: "अपना चेहरा हल्का दाएँ घुमाएँ।",
    checked: false,
    lightingOk: null,
    luminance: null,
  },
  {
    id: "up",
    label: "4. Tilt Slightly Up",
    labelHi: "4. थोड़ा ऊपर देखें",
    instruction: "Lift your chin slightly while keeping your face framed.",
    instructionHi: "चेहरा फ्रेम में रखकर हल्का ऊपर देखें।",
    checked: false,
    lightingOk: null,
    luminance: null,
  },
];

function formatTs(iso?: string | null): string {
  if (!iso) return "Not yet verified";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function OwnerEnrollmentWizard({
  open,
  lang,
  ownerName,
  callerRole,
  ownerToken,
  protectionLocked,
  voiceEnrolled,
  voiceSampleCount,
  faceEnrolled,
  lastVerificationAt,
  lastVerificationOutcome,
  onClose,
  onStateUpdated,
  onRequestPinFallback,
}: OwnerEnrollmentWizardProps) {
  const [step, setStep] = useState<WizardStep>("intro");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Step 2: Voice Enrollment (5 random sentences)
  const [challenges, setChallenges] = useState<ChallengeSentence[]>([]);
  const [loadingChallenges, setLoadingChallenges] = useState(false);
  const [capturedSamples, setCapturedSamples] = useState<(AcousticSampleMetrics | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [recordingIdx, setRecordingIdx] = useState<number | null>(null);
  const [savingVoice, setSavingVoice] = useState(false);
  const [voiceJustSaved, setVoiceJustSaved] = useState(false);

  // Step 3: Face Enrollment Guidance & Lighting Check (no fake recognition!)
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [angles, setAngles] = useState<AngleGuide[]>(INITIAL_ANGLES);
  const [activeAngleIdx, setActiveAngleIdx] = useState(0);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  // Step 4: Verification Test
  const [verifySentence, setVerifySentence] = useState<ChallengeSentence | null>(null);
  const [loadingVerifySentence, setLoadingVerifySentence] = useState(false);
  const [testingVerify, setTestingVerify] = useState(false);
  const [testResult, setTestResult] = useState<VerificationTestResponse | null>(null);

  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      camStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setCamActive(false);
  }, []);

  // Cleanup camera whenever step changes away from "face", modal closes, or component unmounts
  useEffect(() => {
    if (!open || step !== "face") {
      stopCamera();
    }
  }, [open, step, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const fetchEnrollmentChallenges = useCallback(async () => {
    setLoadingChallenges(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/assistant/owner/enrollment-challenges?purpose=enroll&lang=${lang === "hi" ? "hi" : "en"}`
      );
      const data = await res.json();
      if (data?.ok && Array.isArray(data.challenges) && data.challenges.length === 5) {
        setChallenges(data.challenges);
        setCapturedSamples([null, null, null, null, null]);
        setVoiceJustSaved(false);
      } else {
        setError("Could not load random enrollment sentences.");
      }
    } catch {
      setError("Network error while loading enrollment sentences.");
    } finally {
      setLoadingChallenges(false);
    }
  }, [lang]);

  const fetchVerifyChallenge = useCallback(async () => {
    setLoadingVerifySentence(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/assistant/owner/enrollment-challenges?purpose=verify&lang=${lang === "hi" ? "hi" : "en"}`
      );
      const data = await res.json();
      if (data?.ok && data.challenge) {
        setVerifySentence(data.challenge);
      }
    } catch {
      setError("Network error while loading verification sentence.");
    } finally {
      setLoadingVerifySentence(false);
    }
  }, [lang]);

  useEffect(() => {
    if (open && step === "voice" && challenges.length === 0) {
      void fetchEnrollmentChallenges();
    }
    if (open && step === "verify" && !verifySentence) {
      void fetchVerifyChallenge();
    }
  }, [open, step, challenges.length, verifySentence, fetchEnrollmentChallenges, fetchVerifyChallenge]);

  if (!open) return null;

  const authHeaders = (): Record<string, string> => ({
    "Content-Type": "application/json",
    ...(ownerToken ? { Authorization: `Bearer ${ownerToken}` } : {}),
  });

  const handleRecordSample = async (idx: number) => {
    setError(null);
    setNotice(null);
    setRecordingIdx(idx);
    try {
      const sample = await captureAcousticVoiceSample(3200);
      setCapturedSamples((prev) => {
        const next = [...prev];
        next[idx] = sample;
        return next;
      });
      setVoiceJustSaved(false);
      setNotice(
        lang === "hi"
          ? `वाक्य ${idx + 1}/5 का ऑडियो सैंपल रिकॉर्ड हुआ (~${sample.avgPitchHz} Hz, 12-बैंड स्पेक्ट्रम)। कच्ची ऑडियो तुरंत हटा दी गई।`
          : `Sample ${idx + 1}/5 captured (~${sample.avgPitchHz} Hz, 12-band spectrum). Raw audio discarded immediately.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not capture microphone sample.");
    } finally {
      setRecordingIdx(null);
    }
  };

  const completedSampleCount = capturedSamples.filter(Boolean).length;

  const handleSaveVoiceProfile = async () => {
    setError(null);
    setNotice(null);
    if (callerRole !== "owner" || !ownerToken) {
      setError(
        lang === "hi"
          ? "वॉइस प्रोफ़ाइल सहेजने के लिए पहले मालिक PIN सत्यापित करें।"
          : "Verify your Owner PIN first before saving an enrollment profile."
      );
      return;
    }
    if (protectionLocked) {
      setError(
        lang === "hi"
          ? "आत्म-सुरक्षा मोड सक्रिय है। पहले PIN से अनलॉक करें।"
          : "Self-Protection Mode is active. Unlock with Owner PIN first."
      );
      return;
    }
    const valid = capturedSamples.filter((s): s is AcousticSampleMetrics => s !== null);
    if (valid.length < 5) {
      setError(
        lang === "hi"
          ? "कृपया पहले सभी 5 अलग-अलग वाक्य रिकॉर्ड करें।"
          : "Please record all 5 distinct random sentences first."
      );
      return;
    }
    setSavingVoice(true);
    try {
      const res = await fetch("/api/assistant/owner/enroll-voice", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ samples: valid }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError((lang === "hi" && data.errorHi) || data.error || "Voice enrollment failed.");
        return;
      }
      if (data.state) onStateUpdated(data.state);
      setVoiceJustSaved(true);
      setNotice(
        lang === "hi"
          ? `${ownerName} का 5-सैंपल वॉइस संदर्भ सुरक्षित रूप से सेव हो गया (केवल सहायक स्पेक्ट्रल डेटा; कच्ची ऑडियो नहीं)।`
          : `${ownerName}'s 5-sample voice reference saved securely (auxiliary spectral vector only; zero raw audio stored).`
      );
    } catch {
      setError("Network error while saving voice enrollment.");
    } finally {
      setSavingVoice(false);
    }
  };

  const handleStartCamera = async () => {
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("Camera API is unavailable in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      camStreamRef.current = stream;
      if (camVideoRef.current) {
        camVideoRef.current.srcObject = stream;
      }
      setCamActive(true);
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCamError(
          lang === "hi"
            ? "कैमरा अनुमति अस्वीकार की गई। कृपया ब्राउज़र सेटिंग्स में अनुमति दें।"
            : "Camera permission denied. Allow camera access in browser settings."
        );
      } else {
        setCamError(err instanceof Error ? err.message : "Could not open camera.");
      }
    }
  };

  const handleCheckAngleLighting = () => {
    setCamError(null);
    const video = camVideoRef.current;
    if (!video || !camActive || video.videoWidth === 0 || video.videoHeight === 0) {
      setCamError("Start the camera first to run the lighting & framing check.");
      return;
    }
    // Compute luminance strictly in temporary RAM canvas, never store/upload image
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 72;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let totalLum = 0;
    const count = pixels.length / 4;
    for (let i = 0; i < pixels.length; i += 4) {
      totalLum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    }
    const avgLum = Math.round(totalLum / count);
    const lightingOk = avgLum >= 55 && avgLum <= 225;
    // Clear temporary canvas immediately
    canvas.width = 0;
    canvas.height = 0;

    setAngles((prev) =>
      prev.map((a, i) =>
        i === activeAngleIdx ? { ...a, checked: true, lightingOk, luminance: avgLum } : a
      )
    );
    if (activeAngleIdx < angles.length - 1) {
      setActiveAngleIdx((i) => i + 1);
    }
  };

  const handleRunVerificationTest = async () => {
    setError(null);
    setNotice(null);
    setTestResult(null);
    setTestingVerify(true);
    try {
      const sample = await captureAcousticVoiceSample(3200);
      const res = await fetch("/api/assistant/owner/test-verification", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ acousticProfile: sample }),
      });
      const data = (await res.json()) as VerificationTestResponse;
      if (!res.ok || !data?.ok) {
        setError("Verification test failed.");
        return;
      }
      if (data.state) onStateUpdated(data.state);
      setTestResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not capture verification sample.");
    } finally {
      setTestingVerify(false);
    }
  };

  const steps: Array<{ id: WizardStep; label: string; labelHi: string }> = [
    { id: "intro", label: "1. Consent", labelHi: "1. सहमति" },
    { id: "voice", label: "2. Voice (5)", labelHi: "2. आवाज़ (5)" },
    { id: "face", label: "3. Face Check", labelHi: "3. फेस जांच" },
    { id: "verify", label: "4. Verify Test", labelHi: "4. परीक्षण" },
    { id: "summary", label: "5. Dashboard", labelHi: "5. डैशबोर्ड" },
  ];

  const stepIndex = steps.findIndex((s) => s.id === step);
  const completedAngles = angles.filter((a) => a.checked).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Owner Enrollment Wizard for ${ownerName}`}
    >
      <div className="w-full max-w-3xl rounded-2xl border border-cyan-400/35 bg-[#080a12] shadow-2xl shadow-cyan-950/50 overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#0b0e18]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#00d4ff]" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {lang === "hi"
                  ? `${ownerName} मालिक नामांकन विज़ार्ड`
                  : `Register as ${ownerName} — Owner Enrollment Wizard`}
              </h2>
              <p className="text-[11px] text-slate-400">
                {lang === "hi"
                  ? "सहमति-आधारित आवाज़ व फेस जांच · कोई कच्ची ऑडियो/फ़ोटो सेव नहीं होती"
                  : "Consent-based enrollment · Zero raw audio or face photos stored"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close wizard"
            className="min-w-[36px] min-h-[36px] rounded-lg border border-white/10 bg-white/[0.04] hover:border-white/30 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="flex items-center gap-1 px-4 py-2.5 border-b border-white/[0.08] bg-black/30 overflow-x-auto">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setStep(s.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition ${
                step === s.id
                  ? "bg-[#00d4ff]/20 border border-[#00d4ff]/50 text-cyan-200"
                  : idx < stepIndex
                    ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200"
                    : "border border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {lang === "hi" ? s.labelHi : s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[70vh] overflow-y-auto text-xs text-slate-200">
          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-red-100 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-emerald-100 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {/* STEP 1: INTRO & CONSENT */}
          {step === "intro" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-cyan-400/30 bg-cyan-950/20 p-4 space-y-2">
                <p className="text-sm font-bold text-white">
                  {ownerName} · ASURA&apos;S BOSS (Creator, Master &amp; Administrator)
                </p>
                <p className="text-slate-300 leading-relaxed">
                  {lang === "hi"
                    ? "यह विज़ार्ड आपको 5 अलग-अलग वाक्यों से वास्तविक माइक्रोफ़ोन ध्वनि सैंपल रिकॉर्ड करने, कैमरा रोशनी व कोण जांचने, और एक अलग सत्यापन परीक्षण चलाने में मदद करता है।"
                    : "This guided wizard collects 5 real microphone speech samples using random sentences, checks front-camera lighting/angles, and runs an independent verification test."}
                </p>
              </div>

              {callerRole !== "owner" && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-amber-100 max-w-md">
                    <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      {lang === "hi"
                        ? "नया वॉइस प्रोफ़ाइल सहेजने के लिए मालिक PIN सत्र सक्रिय होना जरूरी है। आप पहले परीक्षण देख सकते हैं या अभी PIN सत्यापित करें।"
                        : "Saving an enrollment profile requires an active Owner PIN session. Verify your PIN first so only the authorized owner can register."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      onClose();
                      onRequestPinFallback();
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-amber-400 text-[#050509] font-semibold cursor-pointer"
                  >
                    {lang === "hi" ? "PIN सत्यापित करें" : "Verify Owner PIN"}
                  </button>
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-2.5">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-cyan-300" />
                  {lang === "hi" ? "ईमानदार तकनीकी सीमा व गोपनीयता नियम" : "Honest Capability & Privacy Notice"}
                </p>
                <ul className="space-y-1.5 text-slate-300 list-disc list-inside leading-relaxed">
                  <li>
                    {lang === "hi"
                      ? "स्पीच-टू-टेक्स्ट (STT) को कभी पहचान प्रमाण नहीं माना जाता।"
                      : "Speech-to-text matching is NEVER used as voice identity proof."}
                  </li>
                  <li>
                    {lang === "hi"
                      ? "कोई कच्ची ऑडियो रिकॉर्डिंग या चेहरे की फ़ोटो सेव/अपलोड नहीं होती।"
                      : "Zero raw audio recordings or face photos are stored or uploaded."}
                  </li>
                  <li>
                    {lang === "hi"
                      ? "वेब ब्राउज़र में न्यूरल फेस-ID SDK (ML Kit / MobileFaceNet) और डीप स्पीकर मॉडल (ECAPA-TDNN) उपलब्ध नहीं हैं—इसलिए Android साथी ऐप के बिना नकली बायोमेट्रिक पास नहीं दिया जाता।"
                      : "This web preview lacks a neural face-embedding SDK (ML Kit / MobileFaceNet) and deep speaker-ID model (ECAPA-TDNN). We never fake recognition — Android companion integration is explicitly tracked."}
                  </li>
                  <li>
                    {lang === "hi"
                      ? "संवेदनशील एडमिन निर्देशों के लिए सर्वर-सत्यापित Owner PIN या Android BiometricPrompt हमेशा अनिवार्य रहता है।"
                      : "Server-verified Owner PIN or Android BiometricPrompt remains mandatory for administrator commands."}
                  </li>
                </ul>
              </div>
            </div>
          )}

          {/* STEP 2: VOICE ENROLLMENT (5 RANDOM SENTENCES) */}
          {step === "voice" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    <Mic className="w-4 h-4 text-purple-300" />
                    {lang === "hi"
                      ? `वॉइस नामांकन (${completedSampleCount}/5 वाक्य)`
                      : `Voice Enrollment (${completedSampleCount}/5 Random Sentences)`}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lang === "hi"
                      ? "हर वाक्य को सामान्य आवाज़ में स्पष्ट पढ़ें। वास्तविक माइक्रोफ़ोन FFT से पिच + 12-बैंड स्पेक्ट्रम मापा जाएगा।"
                      : "Read each randomly generated sentence aloud clearly. Real microphone FFT extracts pitch + 12-band speech spectrum (raw audio discarded)."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingChallenges || recordingIdx !== null}
                  onClick={() => void fetchEnrollmentChallenges()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 hover:border-cyan-400/40 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingChallenges ? "animate-spin" : ""}`} />
                  {lang === "hi" ? "नए वाक्य" : "New Random Set"}
                </button>
              </div>

              <div className="space-y-2.5">
                {challenges.map((ch, idx) => {
                  const sample = capturedSamples[idx];
                  const isRec = recordingIdx === idx;
                  return (
                    <div
                      key={ch.id}
                      className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        sample
                          ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                          : "border-white/10 bg-black/30"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-cyan-300 uppercase">
                            Sentence {idx + 1}/5
                          </span>
                          {sample && (
                            <span className="text-[10px] font-mono text-emerald-300">
                              ✓ ~{sample.avgPitchHz} Hz · {sample.spectralBands?.length ?? 0}-band
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-white font-medium leading-snug">&ldquo;{ch.text}&rdquo;</p>
                      </div>
                      <button
                        type="button"
                        disabled={recordingIdx !== null}
                        onClick={() => void handleRecordSample(idx)}
                        className={`min-h-[38px] shrink-0 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                          sample
                            ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                            : "bg-purple-500/25 border border-purple-400/50 text-purple-100 hover:bg-purple-500/35"
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        {isRec
                          ? lang === "hi"
                            ? "3.2s सुन रहे हैं..."
                            : "Recording 3.2s..."
                          : sample
                            ? lang === "hi"
                              ? "दोबारा रिकॉर्ड करें"
                              : "Retake"
                            : lang === "hi"
                              ? "रिकॉर्ड करें"
                              : "Record"}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
                <p className="text-[11px] text-slate-400 max-w-md">
                  {lang === "hi"
                    ? "नोट: यह वेब ध्वनि-स्पेक्ट्रम सहायक जांच है। पूर्ण न्यूरल स्पीकर पहचान के लिए Android TFLite (ECAPA-TDNN / SpeechBrain) आवश्यक है।"
                    : "Note: Web spectral voiceprint is an auxiliary signal only. Standalone neural speaker verification requires native Android TFLite (ECAPA-TDNN / SpeechBrain)."}
                </p>
                <button
                  type="button"
                  disabled={savingVoice || completedSampleCount < 5 || callerRole !== "owner"}
                  onClick={() => void handleSaveVoiceProfile()}
                  className="min-h-[40px] px-4 rounded-xl bg-[#00d4ff] text-[#050509] font-semibold cursor-pointer disabled:opacity-40"
                >
                  {savingVoice
                    ? lang === "hi"
                      ? "सहेज रहे हैं..."
                      : "Saving..."
                    : voiceJustSaved
                      ? lang === "hi"
                        ? "सहेजा गया ✓"
                        : "Voice Profile Saved ✓"
                      : lang === "hi"
                        ? "5 सैंपल सेव करें"
                        : "Save 5-Sample Profile"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: FACE ENROLLMENT (GUIDED CAMERA + LIGHTING CHECK + HONEST ANDROID SDK REQUIREMENT) */}
          {step === "face" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-amber-100 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  {lang === "hi"
                    ? "ईमानदार स्थिति: वेब में असली फेस-पहचान SDK उपलब्ध नहीं है"
                    : "Honest Status: Native Face-Recognition SDK Required for Template Creation"}
                </p>
                <p className="text-[11px] leading-relaxed">
                  {lang === "hi"
                    ? "नीचे दिया गया कैमरा केवल आपकी अनुमति से रोशनी व चेहरे के कोण जांचता है (कोई फ़ोटो सेव नहीं होती)। यह कभी भी नकली फेस-पहचान पास नहीं देता; असली टेम्प्लेट के लिए Android साथी ऐप (CameraX + ML Kit + MobileFaceNet) जरूरी है।"
                    : "The live camera below checks lighting & multi-angle framing strictly in browser memory (zero photos stored). It will NEVER fake a face-ID template — Face Enrollment remains Pending until a real Android CameraX + ML Kit / MobileFaceNet embedding SDK submits vectors."}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="rounded-xl border border-white/10 bg-black/50 p-3 space-y-3">
                  <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-[#05060b] border border-white/10 flex items-center justify-center">
                    <video
                      ref={camVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${camActive ? "block scale-x-[-1]" : "hidden"}`}
                    />
                    {!camActive && (
                      <div className="text-center text-slate-400 p-4 space-y-2">
                        <CameraOff className="w-7 h-7 mx-auto opacity-60" />
                        <p>{lang === "hi" ? "कैमरा बंद है" : "Camera is OFF"}</p>
                      </div>
                    )}
                    {camActive && (
                      <div className="pointer-events-none absolute inset-4 rounded-full border-2 border-dashed border-cyan-400/70" />
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!camActive ? (
                      <button
                        type="button"
                        onClick={() => void handleStartCamera()}
                        className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-cyan-100 font-semibold cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        {lang === "hi" ? "कैमरा अनुमति व चालू करें" : "Enable Camera"}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleCheckAngleLighting}
                          className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#00d4ff] text-[#050509] font-semibold cursor-pointer"
                        >
                          <Sun className="w-4 h-4" />
                          {lang === "hi" ? "कोण व रोशनी जांचें" : "Check Lighting & Angle"}
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="min-h-[38px] px-3 rounded-lg border border-red-400/40 bg-red-500/15 text-red-100 font-semibold cursor-pointer"
                        >
                          {lang === "hi" ? "बंद करें" : "Stop"}
                        </button>
                      </>
                    )}
                  </div>
                  {camError && <p className="text-[11px] text-red-300">{camError}</p>}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-white">
                    {lang === "hi"
                      ? `चेहरे के कोण गाइड (${completedAngles}/${angles.length})`
                      : `Guided Face Angles (${completedAngles}/${angles.length})`}
                  </p>
                  {angles.map((ang, i) => (
                    <button
                      key={ang.id}
                      type="button"
                      onClick={() => setActiveAngleIdx(i)}
                      className={`w-full text-left rounded-xl border p-2.5 transition cursor-pointer ${
                        activeAngleIdx === i
                          ? "border-cyan-400/50 bg-cyan-950/25"
                          : ang.checked
                            ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                            : "border-white/10 bg-black/25"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {lang === "hi" ? ang.labelHi : ang.label}
                        </span>
                        <span className="font-mono text-[10px]">
                          {ang.checked
                            ? ang.lightingOk
                              ? `Light OK (${ang.luminance})`
                              : `Adjust Light (${ang.luminance})`
                            : "Pending"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {lang === "hi" ? ang.instructionHi : ang.instruction}
                      </p>
                    </button>
                  ))}

                  <div className="rounded-xl border border-white/10 bg-black/35 p-3 text-[11px] text-slate-300 space-y-1">
                    <p className="font-semibold text-cyan-200 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5" />
                      {lang === "hi" ? "असली फेस टेम्प्लेट हेतु Android एकीकरण" : "Native Android Integration Required"}
                    </p>
                    <p className="text-slate-400 leading-relaxed">
                      CameraX + ML Kit Face Detection + MobileFaceNet (TFLite) → normalized 128D–512D embedding posted to{" "}
                      <span className="font-mono text-slate-200">/api/assistant/owner/enroll-face</span> via{" "}
                      <span className="font-mono text-slate-200">AsuraFaceEnrollManager.kt</span>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: INDEPENDENT VERIFICATION TEST */}
          {step === "verify" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-black/35 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-cyan-300">
                    {lang === "hi" ? "नया यादृच्छिक परीक्षण वाक्य" : "New Random Challenge Sentence"}
                  </span>
                  <button
                    type="button"
                    disabled={loadingVerifySentence || testingVerify}
                    onClick={() => void fetchVerifyChallenge()}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingVerifySentence ? "animate-spin" : ""}`} />
                    {lang === "hi" ? "बदलें" : "Shuffle"}
                  </button>
                </div>
                <p className="text-sm sm:text-base font-medium text-white leading-snug">
                  &ldquo;{verifySentence?.text || "Loading random sentence..."}&rdquo;
                </p>
                <p className="text-[11px] text-slate-400">
                  {lang === "hi"
                    ? "ऊपर दिया वाक्य बोलें। वॉइस और फेस के नतीजे अलग-अलग दिखाए जाएंगे; संदिग्ध या अधूरे मिलान पर PIN / Android Biometric अनिवार्य रहेगा।"
                    : "Read the unseen sentence above. Voice and Face verification results are evaluated separately — uncertain or missing factors strictly require PIN or Android BiometricPrompt."}
                </p>
                <button
                  type="button"
                  disabled={testingVerify || !verifySentence}
                  onClick={() => void handleRunVerificationTest()}
                  className="min-h-[42px] px-4 rounded-xl bg-[#00d4ff] text-[#050509] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Mic className="w-4 h-4" />
                  {testingVerify
                    ? lang === "hi"
                      ? "3.2s जांच हो रही है..."
                      : "Recording & Testing (3.2s)..."
                    : lang === "hi"
                      ? "सत्यापन परीक्षण चलाएँ"
                      : "Run Live Verification Test"}
                </button>
              </div>

              {testResult && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Separate Voice Result */}
                    <div
                      className={`rounded-xl border p-3.5 space-y-1.5 ${
                        testResult.voiceResult.matched
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-amber-500/40 bg-amber-500/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">Voice Verification</span>
                        <span className="font-mono text-[10px] uppercase">
                          {testResult.voiceResult.matched
                            ? `MATCHED (${testResult.voiceResult.similarityScore}%)`
                            : testResult.voiceResult.enrolled
                              ? `REJECTED (${testResult.voiceResult.similarityScore ?? 0}%)`
                              : "NOT ENROLLED"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-200 leading-relaxed">
                        {testResult.voiceResult.note}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">
                        Confidence: {testResult.voiceResult.confidence} · Method: {testResult.voiceResult.method}
                      </p>
                    </div>

                    {/* Separate Face Result */}
                    <div
                      className={`rounded-xl border p-3.5 space-y-1.5 ${
                        testResult.faceResult.matched
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-amber-500/40 bg-amber-500/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">Face Verification</span>
                        <span className="font-mono text-[10px] uppercase">
                          {testResult.faceResult.matched
                            ? `MATCHED (${testResult.faceResult.similarityScore}%)`
                            : testResult.faceResult.enrolled
                              ? "ANDROID SDK NEEDED"
                              : "PENDING SDK"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-200 leading-relaxed">
                        {testResult.faceResult.note}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">
                        Confidence: {testResult.faceResult.confidence}
                      </p>
                    </div>
                  </div>

                  {testResult.requirePinOrBiometricFallback && (
                    <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-red-100 text-[11px] max-w-md leading-relaxed">
                        {lang === "hi"
                          ? "सुरक्षा नियम: केवल वेब परीक्षण से एडमिन अधिकार नहीं मिलते। संदिग्ध/अधूरे मिलान के लिए कृपया Owner PIN या Android BiometricPrompt उपयोग करें।"
                          : "Dual verification incomplete or uncertain — standalone admin access NOT granted. Use Owner PIN or Android BiometricPrompt."}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          stopCamera();
                          onClose();
                          onRequestPinFallback();
                        }}
                        className="min-h-[38px] px-3.5 rounded-lg bg-amber-400 text-[#050509] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Fingerprint className="w-4 h-4" />
                        {lang === "hi" ? "PIN / बायोमेट्रिक उपयोग करें" : "Use PIN / Biometric"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 5: OWNER DASHBOARD SUMMARY */}
          {step === "summary" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-cyan-400/30 bg-cyan-950/20 p-3.5">
                  <p className="text-[11px] text-slate-400">Owner</p>
                  <p className="text-sm font-bold text-white mt-0.5">{ownerName}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/35 p-3.5">
                  <p className="text-[11px] text-slate-400">Voice Enrollment</p>
                  <p
                    className={`text-sm font-bold mt-0.5 ${
                      voiceEnrolled ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {voiceEnrolled
                      ? `Complete (${voiceSampleCount}/5 · Auxiliary Web)`
                      : "Pending"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/35 p-3.5">
                  <p className="text-[11px] text-slate-400">Face Enrollment</p>
                  <p
                    className={`text-sm font-bold mt-0.5 ${
                      faceEnrolled ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {faceEnrolled ? "Complete (Android SDK)" : "Pending (Needs Android SDK)"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/35 p-3.5">
                  <p className="text-[11px] text-slate-400">Last Verification</p>
                  <p className="text-xs font-mono text-white mt-0.5">
                    {formatTs(lastVerificationAt)}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400 mt-0.5 uppercase">
                    Outcome: {lastVerificationOutcome}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/35 p-3.5 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-medium">Owner Authentication</span>
                <span
                  className={`font-bold ${
                    callerRole === "owner" ? "text-emerald-300" : "text-amber-300"
                  }`}
                >
                  {callerRole === "owner" ? "Verified (PIN Session)" : "Not Verified"}
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-1.5 text-[11px] text-slate-300">
                <p className="font-semibold text-white">
                  {lang === "hi" ? "असली हार्डवेयर बायोमेट्रिक के लिए Android चरण:" : "Native Android Steps for True Neural Biometrics:"}
                </p>
                <p>1. Speaker Recognition: Bundle TFLite ECAPA-TDNN / SpeechBrain in <span className="font-mono">android-companion/</span>.</p>
                <p>2. Face Recognition: Bundle Google ML Kit Face Detection + MobileFaceNet in <span className="font-mono">AsuraFaceEnrollManager.kt</span>.</p>
                <p>3. Strong Fallback: Keep <span className="font-mono">BiometricPrompt</span> + server-verified Owner PIN mandatory for sensitive commands.</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Nav */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-[#0b0e18]">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => {
              setError(null);
              setNotice(null);
              setStep(steps[stepIndex - 1].id);
            }}
            className="min-h-[38px] px-3.5 rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4" />
            {lang === "hi" ? "पीछे" : "Back"}
          </button>

          {stepIndex < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setStep(steps[stepIndex + 1].id);
              }}
              className="min-h-[38px] px-4 rounded-lg bg-[#00d4ff] text-[#050509] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {lang === "hi" ? "आगे बढ़ें" : "Next Step"}
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="min-h-[38px] px-4 rounded-lg bg-emerald-400 text-[#050509] text-xs font-semibold cursor-pointer"
            >
              {lang === "hi" ? "पूर्ण व बंद करें" : "Done & Close"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
