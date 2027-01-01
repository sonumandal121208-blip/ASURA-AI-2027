import { Camera, CameraOff, Mic, MicOff, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { generateDemoReply } from "../lib/demoHelpers";
import type { TranslationDict } from "../lib/i18n";
import type { Language } from "../types";

interface VoiceVideoScreenProps {
  t: TranslationDict;
  lang: Language;
  onLog: (entry: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceVideoScreen({ t, lang, onLog }: VoiceVideoScreenProps) {
  const [isListening, setIsListening] = useState(false);
  const [voiceLog, setVoiceLog] = useState<string>("");
  const [camActive, setCamActive] = useState(false);
  const [videoLog, setVideoLog] = useState<string>("");

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "hi" ? "hi-IN" : "en-US";
    window.speechSynthesis.speak(utter);
  };

  const stopAudio = () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  const toggleMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceLog("Web Speech Recognition is not supported in this browser. Try the Demo Query button.");
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    const rec = new SpeechRec();
    recognitionRef.current = rec;
    rec.lang = lang === "hi" ? "hi-IN" : "en-US";
    rec.interimResults = false;

    rec.onstart = () => {
      setIsListening(true);
      setVoiceLog("Microphone active (browser Web Speech API). Speak now...");
    };

    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || "";
      const reply = generateDemoReply(transcript, lang);
      setVoiceLog(`You said: "${transcript}"\n\n[Demo AI Reply]: ${reply}`);
      speak(reply);
      onLog("Voice query processed locally via Web Speech API");
    };

    rec.onerror = (err) => {
      setVoiceLog(`Microphone error: ${err.error}. Check microphone permissions and HTTPS.`);
    };

    rec.onend = () => {
      setIsListening(false);
    };

    rec.start();
  };

  const runDemoVoice = () => {
    const sample =
      lang === "hi" ? "नकली लिंक की पहचान कैसे करें?" : "How do I spot a fake link?";
    const reply = generateDemoReply(sample, lang);
    setVoiceLog(`[Demo Voice Query]: "${sample}"\n\n[Demo AI Reply]: ${reply}`);
    speak(reply);
    onLog("Demo voice query executed");
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setVideoLog("Camera API is unavailable in this browser context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCamActive(true);
      setVideoLog("Local camera active (on-device memory only). Never recorded or uploaded.");
      onLog("Local camera preview started");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Permission denied";
      setVideoLog(`Unable to access camera: ${message}`);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCamActive(false);
    setVideoLog("Camera stopped. Video AI remains in DEMO MODE.");
  };

  const runDemoVideoCheck = () => {
    setVideoLog(
      `DEMO MODE — SIMULATED VIDEO CHECK\n` +
        `Feed: ${camActive ? "Local camera frame (never uploaded)" : "Offline simulated frame"}\n` +
        `Scene: Normal ambient lighting\n` +
        `Privacy: Face identification is permanently disabled.`
    );
    onLog("Demo video scene check executed");
  };

  return (
    <div className="animate-screen-enter grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
      {/* Voice Assistant */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-white">{t.voiceTitle}</h2>
            <p className="text-sm text-slate-400 mt-0.5">{t.voiceSub}</p>
          </div>
          <span className="text-xs font-medium text-purple-300 whitespace-nowrap">
            Speech API · Demo
          </span>
        </div>

        <p className="text-xs text-purple-100/90 rounded-xl border border-[#a855f7]/30 bg-[#a855f7]/[0.07] px-3.5 py-2.5 leading-relaxed">
          {t.voiceNote}
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={toggleMic}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 transition cursor-pointer"
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {isListening ? t.listeningBtn : t.startMicBtn}
          </button>
          <button
            type="button"
            onClick={runDemoVoice}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 bg-white/[0.04] text-slate-200 text-sm font-medium hover:border-[#00d4ff]/45 transition cursor-pointer"
          >
            {t.demoVoiceBtn}
          </button>
          <button
            type="button"
            onClick={stopAudio}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-white/15 bg-white/[0.04] text-slate-200 text-sm font-medium hover:border-white/30 transition cursor-pointer"
          >
            <VolumeX className="w-4 h-4" />
            {t.stopAudioBtn}
          </button>
        </div>

        <div className="flex-1 min-h-[180px] rounded-xl border border-white/10 bg-[#05060b] p-4 font-mono text-xs sm:text-[13px] text-slate-300 whitespace-pre-wrap leading-relaxed">
          {voiceLog || t.voiceReady}
        </div>
      </div>

      {/* Video Assistant */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-white">{t.videoTitle}</h2>
            <p className="text-sm text-slate-400 mt-0.5">{t.videoSub}</p>
          </div>
          <span className="text-xs font-medium text-emerald-300 whitespace-nowrap">
            Local Camera · Demo
          </span>
        </div>

        <p className="text-xs text-emerald-100/90 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5 leading-relaxed">
          {t.videoPrivacy}
        </p>

        <div className="relative min-h-[200px] rounded-xl border border-white/10 bg-[#05060b] overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full max-h-[240px] object-cover ${camActive ? "block" : "hidden"}`}
          />
          {!camActive && (
            <div className="flex flex-col items-center gap-2 text-slate-500 text-sm">
              <CameraOff className="w-8 h-8" />
              <span>{t.camOffText}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={startCamera}
            disabled={camActive}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            {t.startCamBtn}
          </button>
          <button
            type="button"
            onClick={stopCamera}
            disabled={!camActive}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-500/35 bg-red-500/10 text-red-200 text-sm font-medium hover:bg-red-500/20 disabled:opacity-40 transition cursor-pointer"
          >
            <CameraOff className="w-4 h-4" />
            {t.stopCamBtn}
          </button>
          <button
            type="button"
            onClick={runDemoVideoCheck}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 bg-white/[0.04] text-slate-200 text-sm font-medium hover:border-[#00d4ff]/45 transition cursor-pointer"
          >
            {t.demoVideoBtn}
          </button>
        </div>

        <div className="min-h-[90px] rounded-xl border border-white/10 bg-[#05060b] p-4 font-mono text-xs sm:text-[13px] text-slate-300 whitespace-pre-wrap leading-relaxed">
          {videoLog || t.videoReady}
        </div>
      </div>
    </div>
  );
}
