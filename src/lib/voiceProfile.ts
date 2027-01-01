/* ---------------- Client-side Acoustic Feature Extractor, Dual-Persona Gemini TTS & Fallback Playback ---------------- */
import { getEmotionVoiceModifiers, getVoicePreset } from "./asuraPersonas";
import type { AsuraEmotion, VoicePersonaId } from "./asuraPersonas";

export interface AcousticSampleMetrics {
  avgPitchHz: number;
  avgEnergyRms: number;
  spectralCentroidHz: number;
  sampleDurationMs: number;
  spectralBands?: number[];
}

export type SpeechEngineUsed = "gemini_tts" | "browser_tts" | "none";

export interface SpeechResult {
  started: boolean;
  engine: SpeechEngineUsed;
  voiceLabel?: string;
  resolvedVoiceUri?: string;
  resolvedVoiceName?: string;
  resolvedVoiceLang?: string;
  matchedDistinct?: boolean;
  exactLangMatch?: boolean;
  exactGenderMatch?: boolean;
  usedManualOverride?: boolean;
  cached?: boolean;
  cooldownActive?: boolean;
  retryAfterSec?: number;
  rateLimited?: boolean;
  errorCode?:
    | "autoplay_blocked"
    | "playback_error"
    | "tts_api_error"
    | "rate_limited"
    | "no_speech_engine"
    | "missing_hindi_voice"
    | "missing_gender_voice"
    | "aborted";
  errorMessage?: string;
  emotionSyncNote?: string;
  audioDataUrl?: string;
}

export interface BrowserVoiceEntry {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
  genderHint: "female" | "male" | "unknown";
}

/**
 * Records a short microphone sample strictly after explicit user click
 * and computes lightweight acoustic metrics (zero audio uploaded or saved).
 */
export async function captureAcousticVoiceSample(durationMs = 2400): Promise<AcousticSampleMetrics> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone API is unavailable in this browser.");
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      throw new Error("Microphone permission denied. Allow microphone access in browser settings.");
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      throw new Error("No microphone device found on this device.");
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      throw new Error("Microphone is unavailable or in use by another app.");
    }
    throw err instanceof Error ? err : new Error("Could not access microphone.");
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);

    const timeBuf = new Float32Array(analyser.fftSize);
    const freqBuf = new Float32Array(analyser.frequencyBinCount);

    const pitchValues: number[] = [];
    const rmsValues: number[] = [];
    const centroidValues: number[] = [];
    // 12 log-spaced speech frequency band edges (85 Hz to 4000 Hz)
    const bandEdgesHz = [85, 130, 190, 270, 380, 520, 710, 960, 1300, 1750, 2350, 3100, 4000];
    const bandAccum = new Array<number>(12).fill(0);
    let bandFrameCount = 0;

    const started = performance.now();
    await new Promise<void>((resolve) => {
      const sampleTick = () => {
        analyser.getFloatTimeDomainData(timeBuf);
        analyser.getFloatFrequencyData(freqBuf);

        let sumSq = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          sumSq += timeBuf[i] * timeBuf[i];
        }
        const rms = Math.sqrt(sumSq / timeBuf.length);
        if (rms > 0.015) {
          rmsValues.push(rms);

          const sampleRate = ctx.sampleRate;
          const minLag = Math.floor(sampleRate / 450);
          const maxLag = Math.floor(sampleRate / 65);
          let bestLag = -1;
          let bestCorr = 0;
          for (let lag = minLag; lag <= maxLag; lag++) {
            let corr = 0;
            for (let i = 0; i < timeBuf.length - lag; i += 2) {
              corr += timeBuf[i] * timeBuf[i + lag];
            }
            if (corr > bestCorr) {
              bestCorr = corr;
              bestLag = lag;
            }
          }
          if (bestLag > 0) {
            const hz = sampleRate / bestLag;
            if (hz >= 65 && hz <= 450) pitchValues.push(hz);
          }

          let weightedSum = 0;
          let magSum = 0;
          const binHz = sampleRate / analyser.fftSize;
          for (let i = 1; i < freqBuf.length; i++) {
            const mag = Math.pow(10, freqBuf[i] / 20);
            if (Number.isFinite(mag)) {
              weightedSum += i * binHz * mag;
              magSum += mag;
            }
          }
          if (magSum > 0) {
            const centroid = weightedSum / magSum;
            if (centroid >= 120 && centroid <= 7500) centroidValues.push(centroid);
          }

          // Accumulate real FFT energy across 12 log-spaced speech bands
          const frameBands = new Array<number>(12).fill(0);
          let hasBandEnergy = false;
          for (let b = 0; b < 12; b++) {
            const lowBin = Math.max(1, Math.floor(bandEdgesHz[b] / binHz));
            const highBin = Math.min(freqBuf.length - 1, Math.ceil(bandEdgesHz[b + 1] / binHz));
            let sumPower = 0;
            let cnt = 0;
            for (let i = lowBin; i <= highBin; i++) {
              const mag = Math.pow(10, freqBuf[i] / 20);
              if (Number.isFinite(mag)) {
                sumPower += mag * mag;
                cnt += 1;
              }
            }
            if (cnt > 0 && sumPower > 0) {
              frameBands[b] = Math.log1p((sumPower / cnt) * 1e6);
              if (frameBands[b] > 0) hasBandEnergy = true;
            }
          }
          if (hasBandEnergy) {
            for (let b = 0; b < 12; b++) bandAccum[b] += frameBands[b];
            bandFrameCount += 1;
          }
        }

        if (performance.now() - started >= durationMs) {
          resolve();
        } else {
          window.setTimeout(sampleTick, 80);
        }
      };
      sampleTick();
    });

    if (pitchValues.length < 3 || rmsValues.length < 3) {
      throw new Error("Could not detect clear speech. Speak closer to the microphone and retry.");
    }

    let spectralBands: number[] | undefined;
    if (bandFrameCount > 0) {
      const meanBands = bandAccum.map((v) => v / bandFrameCount);
      const norm = Math.sqrt(meanBands.reduce((s, v) => s + v * v, 0));
      if (norm > 1e-6) {
        spectralBands = meanBands.map((v) => Math.round((v / norm) * 10000) / 10000);
      }
    }

    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    return {
      avgPitchHz: Math.round(avg(pitchValues) * 10) / 10,
      avgEnergyRms: Math.round(avg(rmsValues) * 10000) / 10000,
      spectralCentroidHz: Math.round(avg(centroidValues.length ? centroidValues : [1200])),
      sampleDurationMs: durationMs,
      ...(spectralBands ? { spectralBands } : {}),
    };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
  }
}

export interface VoiceProfileConfig {
  label: string;
  labelHi: string;
  personaTitle: string;
  personaTitleHi: string;
  geminiVoice: "Kore" | "Fenrir";
  pitch: number;
  rate: number;
  volume: number;
  description: string;
  descriptionHi: string;
}

export const VOICE_PROFILES: Record<"normal" | "original", VoiceProfileConfig> = {
  normal: {
    label: "Loving Female Voice (Kore)",
    labelHi: "सौम्य व स्नेहपूर्ण स्त्री स्वर (Kore)",
    personaTitle: "Loving Female Companion",
    personaTitleHi: "स्नेहपूर्ण साथी व्यक्तित्व",
    geminiVoice: "Kore",
    pitch: 1.16,
    rate: 0.95,
    volume: 1.0,
    description: "Warm, affectionate, gentle female Hindi & English delivery with natural pauses.",
    descriptionHi: "स्वाभाविक विराम के साथ मधुर, स्नेहपूर्ण और शांत स्त्री स्वर (हिंदी व अंग्रेजी)।",
  },
  original: {
    label: "Dark Guardian Male Voice (Fenrir)",
    labelHi: "गंभीर व शक्तिशाली पुरुष रक्षक स्वर (Fenrir)",
    personaTitle: "Dark Guardian Core",
    personaTitleHi: "असुरा रक्षक स्वरूप",
    geminiVoice: "Fenrir",
    pitch: 0.45,
    rate: 0.78,
    volume: 1.0,
    description: "Very deep, heavy, bass-boosted male voice with slow, deliberate guardian pauses.",
    descriptionHi: "बहुत गहरी, भारी और प्रभावशाली पुरुष आवाज़—धीमी गति व स्पष्ट हिंदी उच्चारण।",
  },
};

/* ---------------- Shared Playback Controller + Web Audio Bass Weight for Original Form ---------------- */
let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeObjectUrl: string | null = null;
let activeTtsAbort: AbortController | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null; // Prevents Chrome/Android GC mid-sentence cutoff
let synthKeepAliveTimer: number | null = null;
let synthSafetyTimer: number | null = null;
let synthStartDelayTimer: number | null = null;
let speechSynthesisUnlocked = false;
let ttsCooldownUntil = 0; // Avoids hammering Gemini TTS 429 on every message
let speechGenerationId = 0;

export function getTtsQuotaCooldownSec(): number {
  const remaining = Math.ceil((ttsCooldownUntil - Date.now()) / 1000);
  return remaining > 0 ? remaining : 0;
}

export function resetTtsQuotaCooldown(): void {
  ttsCooldownUntil = 0;
}

function clearSynthTimers() {
  if (synthKeepAliveTimer !== null) {
    window.clearInterval(synthKeepAliveTimer);
    synthKeepAliveTimer = null;
  }
  if (synthSafetyTimer !== null) {
    window.clearTimeout(synthSafetyTimer);
    synthSafetyTimer = null;
  }
  if (synthStartDelayTimer !== null) {
    window.clearTimeout(synthStartDelayTimer);
    synthStartDelayTimer = null;
  }
}

function isIOSBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/i.test(navigator.userAgent);
}

// Tiny silent WAV to unlock browser autoplay inside user click gestures
const SILENT_WAV_DATA_URL =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function getSharedAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = "auto";
    (sharedAudioEl as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
  }
  return sharedAudioEl;
}

function revokeActiveObjectUrl() {
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }
}

export function preloadBrowserVoices(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.getVoices();
  } catch {
    // ignore
  }
}

if (typeof window !== "undefined") {
  preloadBrowserVoices();
}

export function unlockAudioPlayback(): void {
  if (typeof window === "undefined") return;
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
  } catch {
    // ignore
  }

  const el = getSharedAudioElement();
  if (el && el.paused && !el.src) {
    el.src = SILENT_WAV_DATA_URL;
    el.muted = true;
    void el
      .play()
      .then(() => {
        el.pause();
        el.currentTime = 0;
        el.muted = false;
        el.removeAttribute("src");
      })
      .catch(() => {
        el.muted = false;
        el.removeAttribute("src");
      });
  }

  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.resume();
      // Mobile Safari / Android Chrome need a silent user-gesture utterance unlock once
      if (!speechSynthesisUnlocked && !window.speechSynthesis.speaking) {
        const primer = new SpeechSynthesisUtterance(" ");
        primer.volume = 0;
        primer.rate = 10;
        primer.onend = () => {
          speechSynthesisUnlocked = true;
        };
        primer.onerror = () => {
          speechSynthesisUnlocked = true;
        };
        window.speechSynthesis.speak(primer);
        speechSynthesisUnlocked = true;
      }
      window.speechSynthesis.getVoices();
    } catch {
      // ignore
    }
  }
}

export function stopAllSpeech(): void {
  speechGenerationId += 1;
  clearSynthTimers();
  activeUtterance = null;

  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeBufferSource) {
    activeBufferSource.onended = null;
    try {
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore
    }
    activeBufferSource = null;
  }
  const el = getSharedAudioElement();
  if (el) {
    el.onplay = null;
    el.onended = null;
    el.onerror = null;
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // ignore
    }
    el.removeAttribute("src");
  }
  revokeActiveObjectUrl();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  return new Blob([base64ToArrayBuffer(base64)], { type: mimeType });
}

function dataUrlToBase64(dataUrl: string): { base64: string; mimeType: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

/**
 * Plays WAV bytes through Web Audio API with genuine acoustic shaping:
 * - Normal Mode: clean, warm vocal presence with gentle lift around 3.2kHz
 * - Original Form: heavy dark guardian sub-bass boost (+8dB @ 125Hz), dynamic chest compression,
 *   and pitch-weight drop (playbackRate = 0.87) for unmistakably deeper, slower, more intimidating delivery.
 */
async function playWithWebAudioShaping(params: {
  arrayBuffer: ArrayBuffer;
  mode: "normal" | "original";
  rateOverride?: number;
  pitchOverride?: number;
  volumeOverride?: number;
  defaultRate?: number;
  defaultPitch?: number;
  myGen: number;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<{ played: boolean; blocked?: boolean; error?: string }> {
  const ctx = getAudioContext();
  if (!ctx) return { played: false, error: "Web Audio API unavailable." };

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
  } catch {
    return {
      played: false,
      blocked: true,
      error: "Browser blocked automatic audio playback. Click Play Audio to listen.",
    };
  }

  if (ctx.state !== "running") {
    return {
      played: false,
      blocked: true,
      error: "Browser blocked automatic audio playback. Click Play Audio to listen.",
    };
  }

  const decoded = await ctx.decodeAudioData(params.arrayBuffer.slice(0));
  if (params.myGen !== speechGenerationId) {
    return { played: false, error: "aborted" };
  }

  const source = ctx.createBufferSource();
  source.buffer = decoded;
  activeBufferSource = source;

  const baseRate = params.mode === "original" ? 0.87 : 1.0;
  const userRateScale =
    params.rateOverride && params.defaultRate
      ? Math.max(0.7, Math.min(1.4, params.rateOverride / params.defaultRate))
      : 1.0;
  const userPitchScale =
    params.pitchOverride && params.defaultPitch
      ? Math.max(0.82, Math.min(1.22, params.pitchOverride / params.defaultPitch))
      : 1.0;
  const computedPlaybackRate = Math.max(
    0.65,
    Math.min(1.45, baseRate * (userRateScale * 0.65 + userPitchScale * 0.35))
  );
  const gainLevel = Math.max(0.1, Math.min(1.25, params.volumeOverride ?? 1.0));

  if (params.mode === "original") {
    source.playbackRate.value = computedPlaybackRate;

    const bassShelf = ctx.createBiquadFilter();
    bassShelf.type = "lowshelf";
    bassShelf.frequency.value = 135;
    bassShelf.gain.value = 8.5;

    const midCut = ctx.createBiquadFilter();
    midCut.type = "peaking";
    midCut.frequency.value = 2400;
    midCut.Q.value = 1.2;
    midCut.gain.value = -2.5;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.16;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1.15 * gainLevel;

    source.connect(bassShelf);
    bassShelf.connect(midCut);
    midCut.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
  } else {
    source.playbackRate.value = computedPlaybackRate;

    const warmth = ctx.createBiquadFilter();
    warmth.type = "lowshelf";
    warmth.frequency.value = 220;
    warmth.gain.value = 1.8;

    const air = ctx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.value = 4200;
    air.gain.value = 2.0;

    const masterGain = ctx.createGain();
    masterGain.gain.value = gainLevel;

    source.connect(warmth);
    warmth.connect(air);
    air.connect(masterGain);
    masterGain.connect(ctx.destination);
  }

  return await new Promise<{ played: boolean; error?: string }>((resolve) => {
    let doneFlag = false;
    const finish = (ok: boolean, error?: string) => {
      if (doneFlag) return;
      doneFlag = true;
      if (activeBufferSource === source) {
        activeBufferSource = null;
      }
      if (params.myGen === speechGenerationId) params.onEnd?.();
      resolve({ played: ok, error });
    };

    source.onended = () => finish(true);
    try {
      source.start(0);
      if (params.myGen === speechGenerationId) params.onStart?.();
    } catch (err) {
      finish(false, err instanceof Error ? err.message : "Failed to play shaped audio.");
    }
  });
}

function waitForVoices(timeoutMs = 2200): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    let pollTimer: number | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      window.speechSynthesis.removeEventListener("voiceschanged", finish);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", finish);
    // Some Android WebViews populate voices without firing voiceschanged reliably
    pollTimer = window.setInterval(() => {
      if (window.speechSynthesis.getVoices().length > 0) finish();
    }, 180);
    window.setTimeout(finish, timeoutMs);
  });
}

// Covers Windows Edge/SAPI, macOS/iOS, desktop Chrome, and Android Google Hindi TTS voice IDs
const FEMALE_VOICE_RE =
  /swara|kalpana|heera|neerja|lekha|veena|aditi|kajal|priya|samantha|zira|aria|jenny|karen|tessa|monica|ava|emma|victoria|moira|susan|helena|female|woman|hi-in-x-hia|hi-in-x-hic|hi-in-x-hid|en-in-x-ena|en-in-x-enc/i;
const MALE_VOICE_RE =
  /madhur|hemant|prabhat|rishi|ravi|vikram|arjun|daniel|david|mark|guy|george|alex|fred|thomas|oliver|aaron|james|richard|male|man|deep|hi-in-x-hie|hi-in-x-cfn|en-in-x-end|en-in-x-ene/i;

// Persona-specific voice preferences so all 8 profiles select distinct real OS voices when available
const PERSONA_VOICE_PREFERENCE: Record<VoicePersonaId, RegExp> = {
  sweet_female: /swara|samantha|aria|hi-in-x-hia|ava|lekha/i,
  friendly_female: /neerja|jenny|zira|hi-in-x-hic|veena|moira/i,
  calm_female: /heera|kalpana|karen|hi-in-x-hid|victoria|susan/i,
  playful_female: /tessa|emma|aditi|kajal|priya|google.*hindi/i,
  deep_male: /madhur|daniel|george|en-in-x-end|oliver|james/i,
  dark_guardian: /prabhat|david|fred|hi-in-x-hie|mark|aaron/i,
  mysterious_cinematic: /rishi|hemant|alex|thomas|hi-in-x-cfn|richard/i,
  professional_assistant: /google|natural|neural|guy|ravi|en-in-x-ene/i,
};

const PERSONA_SLOT_INDEX: Record<VoicePersonaId, number> = {
  sweet_female: 0,
  friendly_female: 1,
  calm_female: 2,
  playful_female: 3,
  deep_male: 0,
  dark_guardian: 1,
  mysterious_cinematic: 2,
  professional_assistant: 0,
};

function detectVoiceGenderHint(name: string): "female" | "male" | "unknown" {
  const isMale = MALE_VOICE_RE.test(name);
  const isFemale = FEMALE_VOICE_RE.test(name);
  if (isMale && !isFemale) return "male";
  if (isFemale && !isMale) return "female";
  return "unknown";
}

export function listAvailableBrowserVoices(): BrowserVoiceEntry[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const raw = window.speechSynthesis.getVoices();
  const seen = new Set<string>();
  const out: BrowserVoiceEntry[] = [];
  for (const v of raw) {
    const uri = v.voiceURI || `${v.name}::${v.lang}`;
    if (seen.has(uri)) continue;
    seen.add(uri);
    out.push({
      voiceURI: uri,
      name: v.name,
      lang: v.lang,
      localService: Boolean(v.localService),
      isDefault: Boolean(v.default),
      genderHint: detectVoiceGenderHint(v.name),
    });
  }
  return out.sort((a, b) => {
    const aPri = a.lang.toLowerCase().startsWith("hi") ? 0 : a.lang.toLowerCase().startsWith("en-in") ? 1 : a.lang.toLowerCase().startsWith("en") ? 2 : 3;
    const bPri = b.lang.toLowerCase().startsWith("hi") ? 0 : b.lang.toLowerCase().startsWith("en-in") ? 1 : b.lang.toLowerCase().startsWith("en") ? 2 : 3;
    if (aPri !== bPri) return aPri - bPri;
    return a.name.localeCompare(b.name);
  });
}

function pickBrowserVoiceForPersona(
  voices: SpeechSynthesisVoice[],
  voiceId: VoicePersonaId,
  isHindiText: boolean,
  preferredVoiceUri?: string | null
): {
  voice: SpeechSynthesisVoice | null;
  exactLangMatch: boolean;
  exactGenderMatch: boolean;
  matchedDistinct: boolean;
  usedManualOverride: boolean;
} {
  if (!voices.length) {
    return {
      voice: null,
      exactLangMatch: false,
      exactGenderMatch: false,
      matchedDistinct: false,
      usedManualOverride: false,
    };
  }

  const targetLangPrefix = isHindiText ? "hi" : "en";
  const preset = getVoicePreset(voiceId);

  // 1. Honor explicit user OS voice selection if installed
  if (preferredVoiceUri) {
    const exact = voices.find((v) => v.voiceURI === preferredVoiceUri || `${v.name}::${v.lang}` === preferredVoiceUri);
    if (exact) {
      return {
        voice: exact,
        exactLangMatch: exact.lang.toLowerCase().startsWith(targetLangPrefix),
        exactGenderMatch:
          preset.gender === "neutral" || detectVoiceGenderHint(exact.name) === preset.gender,
        matchedDistinct: true,
        usedManualOverride: true,
      };
    }
  }

  const langMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(targetLangPrefix));
  const pool = langMatches.length ? langMatches : voices;
  const prefRe = PERSONA_VOICE_PREFERENCE[voiceId];
  const slot = PERSONA_SLOT_INDEX[voiceId];

  const pickDistinctFrom = (candidates: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null => {
    if (!candidates.length) return null;
    const prefHit = candidates.find((v) => prefRe.test(v.name));
    if (prefHit) return prefHit;
    return candidates[slot % candidates.length] || candidates[0];
  };

  if (preset.gender === "male") {
    const maleInLang = langMatches.filter(
      (v) => MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name)
    );
    if (maleInLang.length) {
      return {
        voice: pickDistinctFrom(maleInLang),
        exactLangMatch: true,
        exactGenderMatch: true,
        matchedDistinct: maleInLang.length > 1 || Boolean(maleInLang.find((v) => prefRe.test(v.name))),
        usedManualOverride: false,
      };
    }
    const maleIndian = voices.filter(
      (v) => v.lang.toLowerCase().includes("in") && MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name)
    );
    if (maleIndian.length) {
      return {
        voice: pickDistinctFrom(maleIndian),
        exactLangMatch: false,
        exactGenderMatch: true,
        matchedDistinct: maleIndian.length > 1,
        usedManualOverride: false,
      };
    }
    const anyMale = voices.filter((v) => MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name));
    if (anyMale.length) {
      return {
        voice: pickDistinctFrom(anyMale),
        exactLangMatch: false,
        exactGenderMatch: true,
        matchedDistinct: anyMale.length > 1,
        usedManualOverride: false,
      };
    }
    const nonFemaleInLang = langMatches.filter((v) => !FEMALE_VOICE_RE.test(v.name));
    if (nonFemaleInLang.length) {
      return {
        voice: pickDistinctFrom(nonFemaleInLang),
        exactLangMatch: true,
        exactGenderMatch: false,
        matchedDistinct: nonFemaleInLang.length > 1,
        usedManualOverride: false,
      };
    }
    return {
      voice: pool[slot % pool.length] || pool[0] || null,
      exactLangMatch: langMatches.length > 0,
      exactGenderMatch: false,
      matchedDistinct: pool.length > 1,
      usedManualOverride: false,
    };
  }

  if (preset.gender === "neutral") {
    const naturalInLang = langMatches.filter((v) => /google|natural|neural/i.test(v.name));
    if (naturalInLang.length) {
      return {
        voice: pickDistinctFrom(naturalInLang),
        exactLangMatch: true,
        exactGenderMatch: true,
        matchedDistinct: true,
        usedManualOverride: false,
      };
    }
    if (langMatches.length) {
      return {
        voice: pickDistinctFrom(langMatches),
        exactLangMatch: true,
        exactGenderMatch: true,
        matchedDistinct: langMatches.length > 1,
        usedManualOverride: false,
      };
    }
    return {
      voice: pool[0] || null,
      exactLangMatch: false,
      exactGenderMatch: false,
      matchedDistinct: false,
      usedManualOverride: false,
    };
  }

  // Female preference — spread across available female voices deterministically
  const femaleInLang = langMatches.filter((v) => FEMALE_VOICE_RE.test(v.name));
  if (femaleInLang.length) {
    return {
      voice: pickDistinctFrom(femaleInLang),
      exactLangMatch: true,
      exactGenderMatch: true,
      matchedDistinct: femaleInLang.length > 1 || Boolean(femaleInLang.find((v) => prefRe.test(v.name))),
      usedManualOverride: false,
    };
  }
  const femaleAny = voices.filter((v) => FEMALE_VOICE_RE.test(v.name));
  if (femaleAny.length && !isHindiText) {
    return {
      voice: pickDistinctFrom(femaleAny),
      exactLangMatch: false,
      exactGenderMatch: true,
      matchedDistinct: femaleAny.length > 1,
      usedManualOverride: false,
    };
  }
  const googleHindi = langMatches.filter((v) => /google/i.test(v.name));
  if (googleHindi.length) {
    return {
      voice: pickDistinctFrom(googleHindi),
      exactLangMatch: true,
      exactGenderMatch: false,
      matchedDistinct: googleHindi.length > 1,
      usedManualOverride: false,
    };
  }
  if (femaleAny.length) {
    return {
      voice: pickDistinctFrom(femaleAny),
      exactLangMatch: false,
      exactGenderMatch: true,
      matchedDistinct: femaleAny.length > 1,
      usedManualOverride: false,
    };
  }
  return {
    voice: pool[slot % pool.length] || pool[0] || null,
    exactLangMatch: langMatches.length > 0,
    exactGenderMatch: false,
    matchedDistinct: pool.length > 1,
    usedManualOverride: false,
  };
}

export function getResolvedBrowserVoiceInfo(
  voiceId: VoicePersonaId,
  voiceLang: "hi-IN" | "en-IN",
  preferredVoiceUri?: string | null
): {
  voice: SpeechSynthesisVoice | null;
  exactLangMatch: boolean;
  exactGenderMatch: boolean;
  matchedDistinct: boolean;
  usedManualOverride: boolean;
} {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return {
      voice: null,
      exactLangMatch: false,
      exactGenderMatch: false,
      matchedDistinct: false,
      usedManualOverride: false,
    };
  }
  const voices = window.speechSynthesis.getVoices();
  return pickBrowserVoiceForPersona(voices, voiceId, voiceLang === "hi-IN", preferredVoiceUri);
}

function chunkTextForSpeech(text: string, maxLen = 220): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean ? [clean] : [];
  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxLen) {
      current += ` ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks.flatMap((c) =>
    c.length <= maxLen ? [c] : c.match(new RegExp(`.{1,${maxLen}}(\\s|$)`, "g")) || [c]
  );
}

/**
 * Replays a cached base64 audio clip instantly (zero API call / zero quota usage).
 */
export async function playAudioDataUrl(params: {
  dataUrl: string;
  mode: "normal" | "original";
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<{ played: boolean; blocked?: boolean; error?: string }> {
  stopAllSpeech();
  const myGen = ++speechGenerationId;
  const parsed = dataUrlToBase64(params.dataUrl);

  if (parsed) {
    try {
      const shaped = await playWithWebAudioShaping({
        arrayBuffer: base64ToArrayBuffer(parsed.base64),
        mode: params.mode,
        myGen,
        onStart: params.onStart,
        onEnd: params.onEnd,
      });
      if (shaped.played || shaped.blocked) return shaped;
    } catch {
      // Fall through to HTMLAudioElement playback
    }
  }

  const el = getSharedAudioElement();
  if (!el) return { played: false, error: "Audio playback is unsupported in this browser." };

  el.onplay = null;
  el.onended = null;
  el.onerror = null;
  el.muted = false;
  el.volume = 1.0;
  el.src = params.dataUrl;
  el.playbackRate = params.mode === "original" ? 0.87 : 1.0;
  (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = params.mode !== "original";

  return new Promise((resolve) => {
    let resolved = false;
    const done = (result: { played: boolean; blocked?: boolean; error?: string }) => {
      if (resolved) return;
      resolved = true;
      resolve(result);
    };
    el.onplay = () => {
      if (myGen === speechGenerationId) params.onStart?.();
    };
    el.onended = () => {
      if (myGen === speechGenerationId) params.onEnd?.();
      done({ played: true });
    };
    el.onerror = () => {
      if (myGen === speechGenerationId) params.onEnd?.();
      done({ played: false, error: "Browser could not play the cached audio clip." });
    };
    el.play()
      .then(() => {
        if (myGen === speechGenerationId) params.onStart?.();
      })
      .catch((err: unknown) => {
        const name = err instanceof Error ? err.name : "";
        if (myGen === speechGenerationId) params.onEnd?.();
        done({
          played: false,
          blocked: name === "NotAllowedError",
          error:
            name === "NotAllowedError"
              ? "Browser blocked automatic audio playback. Click Play Audio to listen."
              : err instanceof Error
                ? err.message
                : "Audio playback failed.",
        });
      });
  });
}

/**
 * Distinct gender-aware browser SpeechSynthesis fallback (GC-safe utterance ref, Chrome keep-alive,
 * cancel settle delay for Android/Chrome, Hindi/English chunking, deep bass pitch for Original Form).
 */
export async function speakWithBrowserFallback(params: {
  text: string;
  mode: "normal" | "original";
  voiceId?: VoicePersonaId;
  preferredVoiceUri?: string | null;
  pitchOverride?: number;
  rateOverride?: number;
  volumeOverride?: number;
  uiLang: "en" | "hi";
  voiceLang?: "hi-IN" | "en-IN";
  onStart?: () => void;
  onEnd?: () => void;
  generationId?: number;
}): Promise<SpeechResult> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onEnd?.();
    return {
      started: false,
      engine: "none",
      errorCode: "no_speech_engine",
      errorMessage:
        params.uiLang === "hi"
          ? "इस ब्राउज़र में Speech Synthesis (आवाज़ इंजन) उपलब्ध नहीं है।"
          : "Speech synthesis is unavailable in this browser.",
    };
  }

  const myGen = params.generationId ?? ++speechGenerationId;
  clearSynthTimers();

  const wasBusy = window.speechSynthesis.speaking || window.speechSynthesis.pending;
  try {
    if (wasBusy) window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
  } catch {
    // ignore
  }

  // On Android/desktop Chrome, calling speak() immediately after cancel() can silently drop audio
  if (wasBusy) {
    await new Promise<void>((r) => {
      synthStartDelayTimer = window.setTimeout(() => {
        synthStartDelayTimer = null;
        r();
      }, 80);
    });
    if (myGen !== speechGenerationId) {
      return { started: false, engine: "none", errorCode: "aborted" };
    }
  }

  const voices = await waitForVoices(2200);
  if (myGen !== speechGenerationId) {
    return { started: false, engine: "none", errorCode: "aborted" };
  }

  const isHindi =
    /[\u0900-\u097F]/.test(params.text) ||
    params.voiceLang === "hi-IN" ||
    params.uiLang === "hi";
  const resolvedVoiceId: VoicePersonaId =
    params.voiceId ?? (params.mode === "original" ? "dark_guardian" : "sweet_female");
  const preset = getVoicePreset(resolvedVoiceId);
  const appliedPitch = Math.max(0.4, Math.min(1.6, params.pitchOverride ?? preset.defaultPitch));
  const appliedRate = Math.max(0.55, Math.min(1.5, params.rateOverride ?? preset.defaultRate));
  const appliedVolume = Math.max(0.1, Math.min(1.0, params.volumeOverride ?? preset.defaultVolume));
  const { voice, exactLangMatch, exactGenderMatch, matchedDistinct, usedManualOverride } =
    pickBrowserVoiceForPersona(voices, resolvedVoiceId, isHindi, params.preferredVoiceUri);
  const chunks = chunkTextForSpeech(params.text, 220);
  if (!chunks.length) {
    params.onEnd?.();
    return { started: false, engine: "none" };
  }

  return new Promise((resolve) => {
    let idx = 0;
    let startedAny = false;
    let settled = false;

    const finish = (res: SpeechResult) => {
      if (settled) return;
      settled = true;
      clearSynthTimers();
      if (activeUtterance) activeUtterance = null;
      if (myGen === speechGenerationId) params.onEnd?.();
      resolve(res);
    };

    // Chrome/Android workaround: prevents 15-second silent freeze on longer utterances
    if (!isIOSBrowser()) {
      synthKeepAliveTimer = window.setInterval(() => {
        if (myGen !== speechGenerationId) {
          clearSynthTimers();
          return;
        }
        try {
          if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
            window.speechSynthesis.pause();
            window.speechSynthesis.resume();
          } else if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch {
          // ignore
        }
      }, 10000);
    }

    const speakNext = () => {
      if (myGen !== speechGenerationId) {
        finish({ started: startedAny, engine: "browser_tts", errorCode: "aborted" });
        return;
      }
      if (synthSafetyTimer !== null) {
        window.clearTimeout(synthSafetyTimer);
        synthSafetyTimer = null;
      }

      if (idx >= chunks.length) {
        let warnCode: SpeechResult["errorCode"];
        let warnMsg: string | undefined;
        if (!voices.length) {
          warnCode = "no_speech_engine";
          warnMsg =
            params.uiLang === "hi"
              ? "इस ब्राउज़र/डिवाइस में कोई स्थानीय TTS आवाज़ उपलब्ध नहीं मिली।"
              : "No local OS voices are exposed by this browser.";
        } else if (isHindi && !exactLangMatch && !usedManualOverride) {
          warnCode = "missing_hindi_voice";
          warnMsg =
            params.uiLang === "hi"
              ? "इस डिवाइस पर समर्पित हिंदी आवाज़ उपलब्ध नहीं है; वैकल्पिक आवाज़ उपयोग की गई।"
              : "No dedicated Hindi system voice is installed; fallback voice used.";
        } else if (!exactGenderMatch && !usedManualOverride) {
          warnCode = "missing_gender_voice";
          warnMsg =
            preset.gender === "male"
              ? params.uiLang === "hi"
                ? `अलग पुरुष आवाज़ उपलब्ध नहीं है—गहरी पिच (${appliedPitch.toFixed(2)}) व गति (${appliedRate.toFixed(2)}x) लागू की गई।`
                : `No dedicated male OS voice installed—lowered pitch (${appliedPitch.toFixed(2)}) & rate (${appliedRate.toFixed(2)}x) applied.`
              : params.uiLang === "hi"
                ? `अलग स्त्री आवाज़ उपलब्ध नहीं है—पिच (${appliedPitch.toFixed(2)}) व गति (${appliedRate.toFixed(2)}x) ट्यूनिंग लागू की गई।`
                : `No dedicated female OS voice installed—pitch (${appliedPitch.toFixed(2)}) & rate (${appliedRate.toFixed(2)}x) tuning applied.`;
        }
        finish({
          started: startedAny,
          engine: "browser_tts",
          resolvedVoiceUri: voice?.voiceURI,
          resolvedVoiceName: voice?.name,
          resolvedVoiceLang: voice?.lang,
          matchedDistinct,
          exactLangMatch,
          exactGenderMatch,
          usedManualOverride,
          voiceLabel: voice
            ? `${voice.name} (${voice.lang}) · p${appliedPitch.toFixed(2)} r${appliedRate.toFixed(2)}`
            : `${isHindi ? "hi-IN" : "en-IN"} default · p${appliedPitch.toFixed(2)} r${appliedRate.toFixed(2)}`,
          errorCode: warnCode,
          errorMessage: warnMsg,
        });
        return;
      }

      const chunkText = chunks[idx++];
      const utter = new SpeechSynthesisUtterance(chunkText);
      activeUtterance = utter; // Hold strong reference to prevent GC premature cutoff
      utter.lang = isHindi ? "hi-IN" : "en-IN";
      utter.pitch = appliedPitch;
      utter.rate = appliedRate;
      utter.volume = appliedVolume;
      if (voice) utter.voice = voice;

      let chunkDone = false;
      const advance = () => {
        if (chunkDone) return;
        chunkDone = true;
        if (synthSafetyTimer !== null) {
          window.clearTimeout(synthSafetyTimer);
          synthSafetyTimer = null;
        }
        if (myGen !== speechGenerationId) {
          finish({ started: startedAny, engine: "browser_tts", errorCode: "aborted" });
          return;
        }
        speakNext();
      };

      utter.onstart = () => {
        if (myGen !== speechGenerationId) return;
        if (!startedAny) {
          startedAny = true;
          params.onStart?.();
        }
      };
      utter.onend = () => {
        // Some Android WebViews fire onend cleanly without emitting onstart on short utterances
        if (!startedAny && myGen === speechGenerationId) {
          startedAny = true;
          params.onStart?.();
        }
        advance();
      };
      utter.onerror = (ev) => {
        if (ev.error === "interrupted" || ev.error === "canceled") {
          finish({ started: startedAny, engine: "browser_tts", errorCode: "aborted" });
          return;
        }
        finish({
          started: startedAny,
          engine: "browser_tts",
          errorCode: ev.error === "not-allowed" ? "autoplay_blocked" : "playback_error",
          errorMessage:
            ev.error === "not-allowed"
              ? params.uiLang === "hi"
                ? "ब्राउज़र ने ऑटो-प्ले रोक दिया। सुनने के लिए 'ऑडियो चलाएं' दबाएं।"
                : "Browser blocked automatic speech playback. Tap Play Audio to listen."
              : params.uiLang === "hi"
                ? `ब्राउज़र आवाज़ त्रुटि: ${ev.error || "unknown"}।`
                : `Browser speech error: ${ev.error || "unknown"}.`,
        });
      };

      // Generous upper-bound safety timer so UI never hangs if a mobile browser drops onend
      const maxChunkMs = Math.max(12000, chunkText.length * 165 + 4500);
      synthSafetyTimer = window.setTimeout(() => {
        synthSafetyTimer = null;
        if (myGen === speechGenerationId && !window.speechSynthesis.speaking) {
          advance();
        }
      }, maxChunkMs);

      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utter);
        // Optimistic start confirmation for Android browsers that sometimes delay onstart
        if (!startedAny) {
          window.setTimeout(() => {
            if (!startedAny && !settled && myGen === speechGenerationId && window.speechSynthesis.speaking) {
              startedAny = true;
              params.onStart?.();
            }
          }, 180);
        }
      } catch (err) {
        finish({
          started: false,
          engine: "none",
          errorCode: "playback_error",
          errorMessage: err instanceof Error ? err.message : "Failed to start browser speech.",
        });
      }
    };

    speakNext();
  });
}

/**
 * Primary dual-voice speech entry point:
 * 1. Replays cached audio immediately with zero API quota usage.
 * 2. If Gemini TTS is not in 429 cooldown, requests real WAV audio (`Kore` vs `Fenrir`) and shapes playback via Web Audio.
 * 3. Transparently falls back to distinct gender-tuned browser SpeechSynthesis immediately during cooldown or failure.
 */
export async function speakAssistantReply(params: {
  text: string;
  mode: "normal" | "original";
  voiceId?: VoicePersonaId;
  emotion?: AsuraEmotion;
  preferredVoiceUri?: string | null;
  pitchOverride?: number;
  rateOverride?: number;
  volumeOverride?: number;
  uiLang: "en" | "hi";
  voiceLang?: "hi-IN" | "en-IN";
  cachedAudioDataUrl?: string;
  bypassCooldown?: boolean;
  onPreparing?: () => void;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<SpeechResult> {
  const clean = params.text.trim();
  if (!clean) return { started: false, engine: "none" };
  const emoMod = getEmotionVoiceModifiers(params.emotion);
  const selectedPreset = getVoicePreset(
    params.voiceId ?? (params.mode === "original" ? "dark_guardian" : "sweet_female")
  );
  const audioMode: "normal" | "original" = selectedPreset.bassBoost ? "original" : "normal";

  // Replay cached audio instantly without hitting the API quota
  if (params.cachedAudioDataUrl) {
    const parsed = dataUrlToBase64(params.cachedAudioDataUrl);
    if (parsed) {
      const replayed = await playAudioDataUrl({
        dataUrl: params.cachedAudioDataUrl,
        mode: audioMode,
        onStart: params.onStart,
        onEnd: params.onEnd,
      });
      if (replayed.played) {
        return {
          started: true,
          engine: "gemini_tts",
          cached: true,
          voiceLabel: `Gemini ${selectedPreset.geminiVoice} (cached)`,
          audioDataUrl: params.cachedAudioDataUrl,
        };
      }
      if (replayed.blocked) {
        return {
          started: false,
          engine: "gemini_tts",
          errorCode: "autoplay_blocked",
          errorMessage:
            params.uiLang === "hi"
              ? "ब्राउज़र ने ऑटो-प्ले रोक दिया। सुनने के लिए 'ऑडियो चलाएं' दबाएं।"
              : replayed.error,
          audioDataUrl: params.cachedAudioDataUrl,
        };
      }
    }
  }

  stopAllSpeech();
  const myGen = ++speechGenerationId;
  params.onPreparing?.();
  let ttsFallbackReason: string | null = null;
  let wasRateLimited = false;

  const cooldownSec = params.bypassCooldown ? 0 : getTtsQuotaCooldownSec();
  if (cooldownSec > 0) {
    wasRateLimited = true;
    ttsFallbackReason = `HTTP 429 cooldown (${cooldownSec}s)`;
  } else {
    const controller = new AbortController();
    activeTtsAbort = controller;
    try {
      const res = await fetch("/api/assistant/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          text: clean.slice(0, 1200),
          mode: params.mode,
          voiceId: selectedPreset.id,
          uiLang: params.uiLang,
          voiceLang: params.voiceLang,
        }),
      });

      if (myGen !== speechGenerationId) {
        return { started: false, engine: "none", errorCode: "aborted" };
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        audioBase64?: string;
        mimeType?: string;
        voice?: string;
        language?: string;
        cached?: boolean;
        errorCode?: string;
        error?: string;
      };

      if (res.ok && data.ok && data.audioBase64) {
        ttsCooldownUntil = 0;
        const mimeType = data.mimeType || "audio/wav";
        const dataUrlForCache = `data:${mimeType};base64,${data.audioBase64}`;
        const label = `Gemini ${data.voice || selectedPreset.geminiVoice} (${data.language || "auto"})${data.cached ? " · cached" : ""}`;

        try {
          const shaped = await playWithWebAudioShaping({
            arrayBuffer: base64ToArrayBuffer(data.audioBase64),
            mode: audioMode,
            rateOverride: params.rateOverride,
            pitchOverride: params.pitchOverride,
            volumeOverride: params.volumeOverride,
            defaultRate: selectedPreset.defaultRate,
            defaultPitch: selectedPreset.defaultPitch,
            myGen,
            onStart: params.onStart,
            onEnd: params.onEnd,
          });
          if (shaped.played) {
            return {
              started: true,
              engine: "gemini_tts",
              cached: Boolean(data.cached),
              voiceLabel: label,
              resolvedVoiceName: data.voice || selectedPreset.geminiVoice,
              resolvedVoiceLang: data.language || "auto",
              audioDataUrl: dataUrlForCache,
            };
          }
          if (shaped.blocked) {
            return {
              started: false,
              engine: "gemini_tts",
              errorCode: "autoplay_blocked",
              errorMessage:
                params.uiLang === "hi"
                  ? "ब्राउज़र ने ऑटो-प्ले रोक दिया। सुनने के लिए 'ऑडियो चलाएं' दबाएं।"
                  : "Browser blocked automatic audio playback. Tap Play Audio to listen.",
              audioDataUrl: dataUrlForCache,
            };
          }
        } catch {
          // Fallback to HTMLAudioElement playback
        }

        const blob = base64ToBlob(data.audioBase64, mimeType);
        revokeActiveObjectUrl();
        const objectUrl = URL.createObjectURL(blob);
        activeObjectUrl = objectUrl;
        const el = getSharedAudioElement();
        if (el) {
          return await new Promise<SpeechResult>((resolve) => {
            let settled = false;
            const done = (result: SpeechResult) => {
              if (settled) return;
              settled = true;
              resolve(result);
            };
            el.onplay = () => {
              if (myGen === speechGenerationId) params.onStart?.();
            };
            el.onended = () => {
              revokeActiveObjectUrl();
              if (myGen === speechGenerationId) params.onEnd?.();
              done({
                started: true,
                engine: "gemini_tts",
                cached: Boolean(data.cached),
                voiceLabel: label,
                resolvedVoiceName: data.voice || selectedPreset.geminiVoice,
                resolvedVoiceLang: data.language || "auto",
                audioDataUrl: dataUrlForCache,
              });
            };
            el.onerror = () => {
              revokeActiveObjectUrl();
              if (myGen === speechGenerationId) params.onEnd?.();
              done({
                started: false,
                engine: "gemini_tts",
                errorCode: "playback_error",
                errorMessage:
                  params.uiLang === "hi"
                    ? "Gemini ऑडियो इस ब्राउज़र में प्ले नहीं हो सका।"
                    : "Generated Gemini audio failed to play in this browser.",
                audioDataUrl: dataUrlForCache,
              });
            };
            el.muted = false;
            el.volume = Math.max(0.1, Math.min(1.0, params.volumeOverride ?? 1.0));
            el.src = objectUrl;
            el.playbackRate = audioMode === "original" ? 0.87 : 1.0;
            (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
              audioMode !== "original";
            el.play()
              .then(() => {
                if (myGen === speechGenerationId) params.onStart?.();
              })
              .catch((err: unknown) => {
                const name = err instanceof Error ? err.name : "";
                if (myGen === speechGenerationId) params.onEnd?.();
                done({
                  started: false,
                  engine: "gemini_tts",
                  errorCode: name === "NotAllowedError" ? "autoplay_blocked" : "playback_error",
                  errorMessage:
                    name === "NotAllowedError"
                      ? params.uiLang === "hi"
                        ? "ब्राउज़र ने ऑटो-प्ले रोक दिया। सुनने के लिए 'ऑडियो चलाएं' दबाएं।"
                        : "Browser blocked automatic audio playback. Tap Play Audio to listen."
                      : err instanceof Error
                        ? err.message
                        : "Audio playback failed.",
                  audioDataUrl: dataUrlForCache,
                });
              });
          });
        }
      }

      if (res.status === 429 || data.errorCode === "RATE_LIMITED") {
        wasRateLimited = true;
        ttsCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
      ttsFallbackReason = data.error || `Gemini TTS HTTP ${res.status}`;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return { started: false, engine: "none", errorCode: "aborted" };
      }
      ttsFallbackReason = err instanceof Error ? err.message : "Network error reaching TTS server";
    } finally {
      if (activeTtsAbort === controller) {
        activeTtsAbort = null;
      }
    }
  }

  if (myGen !== speechGenerationId) {
    return { started: false, engine: "none", errorCode: "aborted" };
  }

  const tunedPitch = Math.max(
    0.45,
    Math.min(1.55, (params.pitchOverride ?? selectedPreset.defaultPitch) + emoMod.pitchDelta)
  );
  const tunedRate = Math.max(
    0.6,
    Math.min(1.45, (params.rateOverride ?? selectedPreset.defaultRate) + emoMod.rateDelta)
  );
  const syncNote =
    params.uiLang === "hi"
      ? `${emoMod.honestNoteHi} (ब्राउज़र TTS में न्यूरल इमोशनल एक्टिंग नहीं होती)`
      : `${emoMod.honestNote} (browser TTS adjusts numeric pitch/rate only, not neural emotion)`;

  // Speak immediately via distinct persona-mapped browser/OS voice with honest status
  const fallback = await speakWithBrowserFallback({
    text: clean,
    mode: params.mode,
    voiceId: selectedPreset.id,
    preferredVoiceUri: params.preferredVoiceUri,
    pitchOverride: tunedPitch,
    rateOverride: tunedRate,
    volumeOverride: params.volumeOverride,
    uiLang: params.uiLang,
    voiceLang: params.voiceLang,
    onStart: params.onStart,
    onEnd: params.onEnd,
    generationId: myGen,
  });

  const retryAfterSec = getTtsQuotaCooldownSec();
  if (fallback.started) {
    const quotaNote = wasRateLimited
      ? params.uiLang === "hi"
        ? "Gemini TTS 429 RATE_LIMITED (दैनिक कोटा सीमा) — ब्राउज़र/OS आवाज़ फ़ॉलबैक सक्रिय।"
        : "Gemini TTS 429 RATE_LIMITED (daily quota) — using real browser/OS voice fallback."
      : params.uiLang === "hi"
        ? `Gemini TTS उपलब्ध नहीं (${ttsFallbackReason}) — ब्राउज़र/OS आवाज़ फ़ॉलबैक उपयोग हो रहा है।`
        : `Gemini TTS unavailable (${ttsFallbackReason}); using browser/OS voice fallback.`;
    return {
      ...fallback,
      rateLimited: wasRateLimited,
      cooldownActive: retryAfterSec > 0,
      retryAfterSec,
      emotionSyncNote: syncNote,
      errorCode: wasRateLimited ? "rate_limited" : (fallback.errorCode ?? "tts_api_error"),
      errorMessage: fallback.errorMessage ? `${quotaNote} ${fallback.errorMessage}` : quotaNote,
    };
  }
  return {
    ...fallback,
    rateLimited: wasRateLimited,
    cooldownActive: retryAfterSec > 0,
    retryAfterSec,
    errorMessage:
      fallback.errorMessage ||
      (params.uiLang === "hi"
        ? `ऑडियो प्लेबैक विफल (${ttsFallbackReason})।`
        : `Speech playback failed (${ttsFallbackReason}).`),
  };
}

export function playSoftReminderChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch {
    // Audio playback optional if blocked by autoplay policy
  }
}
