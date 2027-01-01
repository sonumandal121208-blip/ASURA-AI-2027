import crypto from "node:crypto";
import type { GoogleGenAI } from "@google/genai";
import { TTS_MODEL } from "./config.ts";
import { executeRoutedInteraction } from "./intelligenceEngine.ts";
import { routeModel } from "./modelRouter.ts";
import { containsLikelySecret, sanitizeText } from "./security.ts";
import { buildMemoryContextBlock } from "./memoryStore.ts";
import {
  DEFAULT_PERSONALITY_CONFIG,
  buildPersonalityDirective,
  detectLanguageStyle,
} from "./brainEngine.ts";
import type { PersonalityBehaviorConfig } from "./brainEngine.ts";
import {
  OWNER_IDENTITY,
  OWNER_VERIFIED_GREETING,
  buildOwnerIdentityPromptLine,
  clearFaceEnrollment,
  clearOwnerVerificationResult,
  detectOwnerIdentityQuery,
  getPublicFaceEnrollmentStatus,
  getPublicLastVerificationStatus,
  recordOwnerVerificationResult,
  verifyOwnerFaceDescriptor,
} from "./ownerIdentity.ts";
export {
  OWNER_IDENTITY,
  OWNER_VERIFIED_GREETING,
  enrollOwnerFaceDescriptors,
  generateEnrollmentChallenges,
  generateVerificationChallenge,
  getPublicFaceEnrollmentStatus,
  getPublicLastVerificationStatus,
} from "./ownerIdentity.ts";

/* ---------------- Types ---------------- */
export type AssistantMode = "normal" | "original";
export type CallerRole = "owner" | "guest";

export interface SecurityEvent {
  id: string;
  ts: string;
  severity: "info" | "warn" | "alert";
  eventType:
    | "pin_setup"
    | "pin_recovered"
    | "owner_verified"
    | "owner_logout"
    | "pin_failed"
    | "recovery_failed"
    | "unauthorized_command"
    | "unauthorized_settings_change"
    | "suspicious_api_activity"
    | "alerts_reviewed"
    | "protection_locked"
    | "protection_unlocked"
    | "voice_enrolled"
    | "voice_mismatch"
    | "face_enrolled"
    | "face_mismatch"
    | "biometrics_reset"
    | "mode_switch"
    | "vision_capture";
  actor: CallerRole | "system";
  message: string;
  messageHi: string;
}

export interface AndroidIntentPreview {
  detected: boolean;
  actionType:
    | "open_app"
    | "place_call"
    | "open_sms"
    | "battery_status"
    | "set_alarm"
    | "set_timer"
    | "set_reminder"
    | "open_camera"
    | "flashlight_toggle"
    | "list_installed_apps"
    | "return_home"
    | "device_settings";
  target: string;
  label: string;
  labelHi: string;
  parameters: Record<string, string | number>;
  androidPermission: string;
  androidApi: string;
  executionStatus: "web_preview_only";
  requiresConfirmation?: boolean;
  webLocalTimerSeconds?: number;
}

export interface AssistantProtectionState {
  locked: boolean;
  reason: string | null;
  reasonHi: string | null;
  lockedAt: string | null;
  failedAttempts: number;
  lockoutRemainingSec: number;
  pinMode: "env" | "claimed" | "unclaimed";
  pinConfigured: boolean;
  pinOverriddenByRecovery: boolean;
  recoveryConfigured: boolean;
  recoveryLockoutRemainingSec: number;
  voiceProfileEnrolled: boolean;
  voiceProfileUpdatedAt: string | null;
  voiceSampleCount: number;
  voiceMethod: "web_acoustic_spectral_auxiliary" | "web_acoustic_basic" | "none";
  faceProfileEnrolled: boolean;
  faceSampleCount: number;
  faceSdkStatus: string;
  lastVerificationAt: string | null;
  lastVerificationOutcome: "verified" | "partial" | "rejected" | "unverified";
  lastVerificationVoiceScore: number | null;
  lastVerificationFaceScore: number | null;
  ownerIdentity: {
    name: string;
    role: string;
    title: string;
    immutable: true;
  };
  ownerAlertUnread: number;
  lastAlertsReviewedAt: string | null;
  suspiciousBurstCount: number;
  activeOwnerSessions: number;
  authHistory: SecurityEvent[];
  events: SecurityEvent[];
}

export interface VoiceAcousticProfile {
  avgPitchHz: number;
  avgEnergyRms: number;
  spectralCentroidHz: number;
  sampleDurationMs: number;
  spectralBands?: number[]; // Optional 12-band normalized log-energy spectrum from real mic FFT
}

/* ---------------- Ephemeral In-Memory Security State ---------------- */
const OWNER_TOKEN_SECRET = crypto.randomBytes(32);
const OWNER_TOKEN_TTL_MS = 15 * 60 * 1000; // 15-minute privileged window
const MAX_SECURITY_EVENTS = 60;
const LOCKOUT_DURATION_MS = 30_000;
const MAX_FAILED_PIN_ATTEMPTS = 3;
const RECOVERY_LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5-minute recovery lockout
const MAX_FAILED_RECOVERY_ATTEMPTS = 3;
const MIN_RECOVERY_SECRET_LEN = 12;

const activeOwnerTokens = new Map<string, number>();

let claimedPinHash: string | null = null;
let claimedPinSalt: string | null = null;
let recoveredPinHash: string | null = null;
let recoveredPinSalt: string | null = null;
let recoveredEnvFingerprint: string | null = null;
let enrolledAcousticProfile: VoiceAcousticProfile | null = null;
let enrolledAcousticSamples: VoiceAcousticProfile[] = [];
let enrolledAcousticAt: string | null = null;

let failedPinAttempts = 0;
let failedRecoveryAttempts = 0;
let unauthorizedGuestAttempts = 0;
let lockoutUntilMs = 0;
let recoveryLockoutUntilMs = 0;

let selfProtectionLocked = false;
let selfProtectionReason: string | null = null;
let selfProtectionReasonHi: string | null = null;
let selfProtectionLockedAt: string | null = null;
let lastAlertsReviewedAt: string | null = null;
let ownerAlertUnread = 0;

const SUSPICIOUS_WINDOW_MS = 2 * 60 * 1000;
const SUSPICIOUS_BURST_THRESHOLD = 4;
const suspiciousActivityTimestamps: number[] = [];

const securityEvents: SecurityEvent[] = [];

function recordEvent(
  severity: SecurityEvent["severity"],
  eventType: SecurityEvent["eventType"],
  actor: SecurityEvent["actor"],
  message: string,
  messageHi: string,
  countsAsOwnerAlert = false
) {
  securityEvents.unshift({
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    severity,
    eventType,
    actor,
    message,
    messageHi,
  });
  if (securityEvents.length > MAX_SECURITY_EVENTS) {
    securityEvents.length = MAX_SECURITY_EVENTS;
  }
  if (countsAsOwnerAlert) {
    ownerAlertUnread += 1;
  }
}

function getEnvOwnerPin(): string | null {
  const val = process.env.ASURA_OWNER_PIN?.trim();
  return val && val.length >= 4 && val.length <= 32 ? val : null;
}

function getEnvRecoverySecret(): string | null {
  const val = process.env.ASURA_OWNER_RECOVERY_SECRET?.trim();
  return val && val.length >= MIN_RECOVERY_SECRET_LEN ? val : null;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function hasActiveRecoveredOverride(envPin: string | null): boolean {
  if (!recoveredPinHash || !recoveredPinSalt) return false;
  // If ASURA_OWNER_PIN was updated in Secrets since recovery, the new Secret takes precedence
  if (envPin) {
    return recoveredEnvFingerprint !== null && safeEqualDigest(sha256Hex(envPin), recoveredEnvFingerprint);
  }
  return recoveredEnvFingerprint === null;
}

function hashPin(pin: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(pin, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key.toString("hex"));
    });
  });
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualDigest(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function issueOwnerToken(): { token: string; expiresAt: string } {
  const nonce = crypto.randomBytes(24).toString("hex");
  const issuedAt = Date.now().toString();
  const payload = `${nonce}.${issuedAt}`;
  const sig = crypto.createHmac("sha256", OWNER_TOKEN_SECRET).update(payload).digest("hex");
  const token = `${payload}.${sig}`;
  const expiresAtMs = Date.now() + OWNER_TOKEN_TTL_MS;
  activeOwnerTokens.set(token, expiresAtMs);
  return { token, expiresAt: new Date(expiresAtMs).toISOString() };
}

export function validateOwnerToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = crypto.createHmac("sha256", OWNER_TOKEN_SECRET).update(payload).digest("hex");
  if (!safeEqual(parts[2], expectedSig)) return false;

  const expiresAt = activeOwnerTokens.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    activeOwnerTokens.delete(token);
    return false;
  }
  return true;
}

function pruneSuspiciousWindow(now = Date.now()): number {
  const cutoff = now - SUSPICIOUS_WINDOW_MS;
  while (suspiciousActivityTimestamps.length > 0 && suspiciousActivityTimestamps[0] < cutoff) {
    suspiciousActivityTimestamps.shift();
  }
  return suspiciousActivityTimestamps.length;
}

export function isSuspiciousBearerHeader(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  if (!token) return false;
  return !validateOwnerToken(authHeader);
}

export function recordUnauthorizedSettingsAttempt(
  endpointLabel: string,
  hasInvalidBearer: boolean
): AssistantProtectionState {
  const now = Date.now();
  suspiciousActivityTimestamps.push(now);
  const burstCount = pruneSuspiciousWindow(now);
  const safeLabel = sanitizeText(endpointLabel, 80) || "protected endpoint";

  recordEvent(
    "alert",
    hasInvalidBearer ? "suspicious_api_activity" : "unauthorized_settings_change",
    "guest",
    hasInvalidBearer
      ? `Rejected invalid/expired owner token on ${safeLabel} (burst ${burstCount}/${SUSPICIOUS_BURST_THRESHOLD}).`
      : `Blocked unauthorized settings change on ${safeLabel} (burst ${burstCount}/${SUSPICIOUS_BURST_THRESHOLD}).`,
    hasInvalidBearer
      ? `${safeLabel} पर अमान्य या समाप्त मालिक टोकन अस्वीकृत (${burstCount}/${SUSPICIOUS_BURST_THRESHOLD})।`
      : `${safeLabel} पर अनधिकृत सेटिंग्स बदलाव अवरुद्ध (${burstCount}/${SUSPICIOUS_BURST_THRESHOLD})।`,
    true
  );

  if (burstCount >= SUSPICIOUS_BURST_THRESHOLD && !selfProtectionLocked) {
    activateSelfProtection(
      "Self-Protection Mode auto-locked after repeated unauthorized settings or suspicious API activity.",
      "बार-बार अनधिकृत सेटिंग्स या संदिग्ध API गतिविधि के बाद आत्म-सुरक्षा मोड स्वचालित रूप से लॉक हो गया।",
      "system"
    );
  }
  return getProtectionState(false);
}

const AUTH_HISTORY_TYPES: ReadonlySet<SecurityEvent["eventType"]> = new Set([
  "pin_setup",
  "pin_recovered",
  "owner_verified",
  "owner_logout",
  "pin_failed",
  "recovery_failed",
  "voice_enrolled",
  "voice_mismatch",
  "face_enrolled",
  "face_mismatch",
  "biometrics_reset",
]);

export function revokeOwnerToken(authHeader: string | undefined): void {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return;
  const token = authHeader.slice(7).trim();
  const existed = activeOwnerTokens.delete(token);
  if (existed) {
    recordEvent(
      "info",
      "owner_logout",
      "owner",
      "Owner locked session back to Guest Mode (token revoked).",
      "मालिक ने सत्र को अतिथि मोड में लॉक किया (टोकन रद्द)।"
    );
  }
}

export function revokeAllOwnerTokens(): void {
  activeOwnerTokens.clear();
}

export function getProtectionState(includeDetailedEvents = false): AssistantProtectionState {
  const envPin = getEnvOwnerPin();
  const overriddenByRecovery = hasActiveRecoveredOverride(envPin);
  const pinMode: AssistantProtectionState["pinMode"] = envPin
    ? "env"
    : claimedPinHash || overriddenByRecovery
      ? "claimed"
      : "unclaimed";
  const now = Date.now();
  // Drop expired owner sessions lazily so activeOwnerSessions stays accurate
  for (const [tok, exp] of activeOwnerTokens.entries()) {
    if (now > exp) activeOwnerTokens.delete(tok);
  }
  const lockoutRemainingSec = Math.max(0, Math.ceil((lockoutUntilMs - now) / 1000));
  const recoveryLockoutRemainingSec = Math.max(
    0,
    Math.ceil((recoveryLockoutUntilMs - now) / 1000)
  );
  const suspiciousBurstCount = pruneSuspiciousWindow(now);
  const authHistoryAll = securityEvents.filter((ev) => AUTH_HISTORY_TYPES.has(ev.eventType));
  return {
    locked: selfProtectionLocked,
    reason: selfProtectionReason,
    reasonHi: selfProtectionReasonHi,
    lockedAt: selfProtectionLockedAt,
    failedAttempts: failedPinAttempts,
    lockoutRemainingSec,
    pinMode,
    pinConfigured: pinMode !== "unclaimed",
    pinOverriddenByRecovery: overriddenByRecovery,
    recoveryConfigured: getEnvRecoverySecret() !== null,
    recoveryLockoutRemainingSec,
    voiceProfileEnrolled: enrolledAcousticProfile !== null,
    voiceProfileUpdatedAt: enrolledAcousticAt,
    voiceSampleCount: enrolledAcousticSamples.length,
    voiceMethod: enrolledAcousticProfile
      ? enrolledAcousticProfile.spectralBands?.length === 12
        ? "web_acoustic_spectral_auxiliary"
        : "web_acoustic_basic"
      : "none",
    faceProfileEnrolled: getPublicFaceEnrollmentStatus().enrolled,
    faceSampleCount: getPublicFaceEnrollmentStatus().sampleCount,
    faceSdkStatus: getPublicFaceEnrollmentStatus().sdkStatus,
    ...getPublicLastVerificationStatus(),
    ownerIdentity: {
      name: OWNER_IDENTITY.OWNER_NAME,
      role: OWNER_IDENTITY.OWNER_ROLE,
      title: OWNER_IDENTITY.OWNER_TITLE,
      immutable: true,
    },
    ownerAlertUnread,
    lastAlertsReviewedAt,
    suspiciousBurstCount,
    activeOwnerSessions: activeOwnerTokens.size,
    authHistory: includeDetailedEvents ? authHistoryAll.slice(0, 25) : [],
    events: includeDetailedEvents ? securityEvents : securityEvents.slice(0, 6),
  };
}

export function acknowledgeOwnerAlerts(): AssistantProtectionState {
  const clearedCount = ownerAlertUnread;
  ownerAlertUnread = 0;
  lastAlertsReviewedAt = new Date().toISOString();
  recordEvent(
    "info",
    "alerts_reviewed",
    "owner",
    `Owner reviewed and cleared ${clearedCount} unread alert(s). Full audit log preserved.`,
    `मालिक ने ${clearedCount} अपठित अलर्ट की समीक्षा कर साफ़ किया। पूरा ऑडिट लॉग सुरक्षित रखा गया है।`
  );
  return getProtectionState(true);
}

export function activateSelfProtection(
  reasonEn: string,
  reasonHi: string,
  actor: SecurityEvent["actor"]
): AssistantProtectionState {
  selfProtectionLocked = true;
  selfProtectionReason = reasonEn;
  selfProtectionReasonHi = reasonHi;
  selfProtectionLockedAt = new Date().toISOString();
  // Defensive containment: immediately clear all elevated owner tokens
  revokeAllOwnerTokens();
  recordEvent("alert", "protection_locked", actor, reasonEn, reasonHi, true);
  return getProtectionState(true);
}

export async function setupOwnerPin(
  rawPin: unknown
): Promise<
  | { ok: true; token: string; expiresAt: string; state: AssistantProtectionState }
  | { ok: false; status: number; error: string; errorHi: string }
> {
  if (getEnvOwnerPin() || claimedPinHash || recoveredPinHash) {
    return {
      ok: false,
      status: 409,
      error: "Owner PIN is already configured. Please verify with your existing PIN.",
      errorHi: "मालिक (Owner) PIN पहले से सेट है। कृपया अपना मौजूदा PIN सत्यापित करें।",
    };
  }
  if (typeof rawPin !== "string" || !/^\d{4,12}$/.test(rawPin.trim())) {
    return {
      ok: false,
      status: 400,
      error: "Owner PIN must be 4 to 12 digits.",
      errorHi: "मालिक PIN 4 से 12 अंकों का होना चाहिए।",
    };
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await hashPin(rawPin.trim(), salt);
  claimedPinSalt = salt;
  claimedPinHash = hash;
  failedPinAttempts = 0;
  unauthorizedGuestAttempts = 0;
  recordEvent(
    "info",
    "pin_setup",
    "owner",
    "Initial owner PIN configured securely (salted scrypt hash).",
    "प्रारंभिक मालिक PIN सुरक्षित रूप से सेट किया गया (सॉल्टेड scrypt हैश)।"
  );
  const { token, expiresAt } = issueOwnerToken();
  return { ok: true, token, expiresAt, state: getProtectionState(true) };
}

function normalizeSpectralBands(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== 12) return undefined;
  const nums: number[] = [];
  let sumSq = 0;
  for (const v of raw) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) return undefined;
    nums.push(n);
    sumSq += n * n;
  }
  const norm = Math.sqrt(sumSq);
  if (norm < 1e-6) return undefined;
  return nums.map((x) => Math.round((x / norm) * 10000) / 10000);
}

function spectralCosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (denom < 1e-6) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function validateAcousticProfile(raw: unknown): VoiceAcousticProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const avgPitchHz = Number(obj.avgPitchHz);
  const avgEnergyRms = Number(obj.avgEnergyRms);
  const spectralCentroidHz = Number(obj.spectralCentroidHz);
  const sampleDurationMs = Number(obj.sampleDurationMs);
  if (
    !Number.isFinite(avgPitchHz) ||
    avgPitchHz < 50 ||
    avgPitchHz > 600 ||
    !Number.isFinite(avgEnergyRms) ||
    avgEnergyRms < 0.001 ||
    avgEnergyRms > 1.5 ||
    !Number.isFinite(spectralCentroidHz) ||
    spectralCentroidHz < 100 ||
    spectralCentroidHz > 8000 ||
    !Number.isFinite(sampleDurationMs) ||
    sampleDurationMs < 400 ||
    sampleDurationMs > 30000
  ) {
    return null;
  }
  const spectralBands = normalizeSpectralBands(obj.spectralBands);
  return {
    avgPitchHz: Math.round(avgPitchHz * 10) / 10,
    avgEnergyRms: Math.round(avgEnergyRms * 10000) / 10000,
    spectralCentroidHz: Math.round(spectralCentroidHz),
    sampleDurationMs: Math.round(sampleDurationMs),
    ...(spectralBands ? { spectralBands } : {}),
  };
}

export function enrollOwnerAcousticProfile(rawInput: unknown):
  | { ok: true; state: AssistantProtectionState; sampleCount: number; method: string }
  | { ok: false; status: number; error: string; errorHi: string } {
  const rawList = Array.isArray(rawInput) ? rawInput : [rawInput];
  if (rawList.length < 1 || rawList.length > 5) {
    return {
      ok: false,
      status: 400,
      error: "Record between 1 and 5 clear voice samples for DHANUK enrollment.",
      errorHi: "DHANUK नामांकन के लिए 1 से 5 स्पष्ट वॉइस सैंपल रिकॉर्ड करें।",
    };
  }
  const validSamples: VoiceAcousticProfile[] = [];
  for (const item of rawList) {
    const valid = validateAcousticProfile(item);
    if (!valid) {
      return {
        ok: false,
        status: 400,
        error: "Invalid voice sample metrics. Please speak clearly for 1–3 seconds and retry.",
        errorHi: "अमान्य वॉइस सैंपल। कृपया 1–3 सेकंड स्पष्ट बोलकर पुनः प्रयास करें।",
      };
    }
    validSamples.push(valid);
  }
  const count = validSamples.length;
  const withBands = validSamples.filter((s) => Array.isArray(s.spectralBands) && s.spectralBands.length === 12);
  let meanBands: number[] | undefined;
  if (withBands.length === count) {
    const summed = new Array<number>(12).fill(0);
    for (const s of withBands) {
      for (let i = 0; i < 12; i++) summed[i] += s.spectralBands![i];
    }
    meanBands = normalizeSpectralBands(summed.map((v) => v / count));
  }

  const mean: VoiceAcousticProfile = {
    avgPitchHz: Math.round((validSamples.reduce((s, x) => s + x.avgPitchHz, 0) / count) * 10) / 10,
    avgEnergyRms: Math.round((validSamples.reduce((s, x) => s + x.avgEnergyRms, 0) / count) * 10000) / 10000,
    spectralCentroidHz: Math.round(validSamples.reduce((s, x) => s + x.spectralCentroidHz, 0) / count),
    sampleDurationMs: Math.round(validSamples.reduce((s, x) => s + x.sampleDurationMs, 0) / count),
    ...(meanBands ? { spectralBands: meanBands } : {}),
  };
  enrolledAcousticSamples = validSamples;
  enrolledAcousticProfile = mean;
  enrolledAcousticAt = new Date().toISOString();
  const method = meanBands ? "web_acoustic_spectral_auxiliary" : "web_acoustic_basic";
  recordEvent(
    "info",
    "voice_enrolled",
    "owner",
    `DHANUK voice reference enrolled/updated (${count} sample(s), ${method}; raw audio discarded).`,
    `DHANUK वॉइस संदर्भ सहेजा/अपडेट किया गया (${count} सैंपल; कच्ची ऑडियो तुरंत हटाई गई)।`
  );
  return { ok: true, state: getProtectionState(true), sampleCount: count, method };
}

export function resetOwnerBiometrics(): AssistantProtectionState {
  enrolledAcousticProfile = null;
  enrolledAcousticSamples = [];
  enrolledAcousticAt = null;
  clearFaceEnrollment();
  clearOwnerVerificationResult();
  recordEvent(
    "info",
    "biometrics_reset",
    "owner",
    "DHANUK cleared voice and face enrollment templates for secure re-enrollment.",
    "DHANUK ने सुरक्षित पुनः नामांकन के लिए वॉइस और फेस टेम्प्लेट साफ़ किए।"
  );
  return getProtectionState(true);
}

export function compareAcousticProfile(rawProfile: unknown): {
  checked: boolean;
  enrolled: boolean;
  similarityScore: number | null;
  confidence: "high" | "medium" | "low" | "unavailable";
  matched: boolean;
  method: "web_acoustic_spectral_auxiliary" | "web_acoustic_basic" | "none";
  note: string;
} {
  if (!enrolledAcousticProfile) {
    return {
      checked: false,
      enrolled: false,
      similarityScore: null,
      confidence: "unavailable",
      matched: false,
      method: "none",
      note: "No owner acoustic profile enrolled yet; PIN or Android biometric confirmation is required.",
    };
  }
  const sample = validateAcousticProfile(rawProfile);
  if (!sample) {
    return {
      checked: false,
      enrolled: true,
      similarityScore: null,
      confidence: "low",
      matched: false,
      method: "none",
      note: "Could not read acoustic voice features from this sample.",
    };
  }

  const pitchSim = Math.max(
    0,
    1 - Math.abs(sample.avgPitchHz - enrolledAcousticProfile.avgPitchHz) / 110
  );
  const centroidSim = Math.max(
    0,
    1 - Math.abs(sample.spectralCentroidHz - enrolledAcousticProfile.spectralCentroidHz) / 900
  );

  let similarity: number;
  let method: "web_acoustic_spectral_auxiliary" | "web_acoustic_basic";
  let matched: boolean;

  if (
    enrolledAcousticProfile.spectralBands?.length === 12 &&
    sample.spectralBands?.length === 12
  ) {
    const bandSim = spectralCosine(sample.spectralBands, enrolledAcousticProfile.spectralBands);
    similarity = Math.round((bandSim * 0.55 + pitchSim * 0.3 + centroidSim * 0.15) * 100);
    method = "web_acoustic_spectral_auxiliary";
    // Conservative threshold to avoid falsely accepting other speakers
    matched = similarity >= 74 && pitchSim >= 0.5;
  } else {
    similarity = Math.round((pitchSim * 0.65 + centroidSim * 0.35) * 100);
    method = "web_acoustic_basic";
    matched = similarity >= 72;
  }

  const confidence: "high" | "medium" | "low" =
    similarity >= 86 && matched ? "high" : matched ? "medium" : "low";

  if (!matched) {
    recordEvent(
      "warn",
      "voice_mismatch",
      "guest",
      `Acoustic voice check rejected low-confidence sample (${similarity}% similarity, ${method}).`,
      `आवाज़ का ध्वनि मिलान अस्वीकार किया गया (${similarity}% समानता)।`,
      true
    );
  }
  return {
    checked: true,
    enrolled: true,
    similarityScore: similarity,
    confidence,
    matched,
    method,
    note: matched
      ? "Auxiliary web acoustic spectrum matched enrolled reference. This is NOT a neural speaker-ID model — PIN or Android BiometricPrompt remains mandatory for admin access."
      : "Uncertain or mismatched voice sample — rejected. Verify with Owner PIN or Android BiometricPrompt.",
  };
}

/**
 * Runs an isolated Verification Test for the Owner Enrollment Wizard.
 * Displays separate Voice and Face results, NEVER grants an owner session token,
 * NEVER leaks enrolled templates, and explicitly requests PIN/biometric when uncertain.
 */
export function runOwnerEnrollmentVerificationTest(params: {
  acousticProfile?: unknown;
  faceDescriptor?: unknown;
  isOwnerSession: boolean;
}) {
  const voiceResult = params.acousticProfile
    ? compareAcousticProfile(params.acousticProfile)
    : {
        checked: false,
        enrolled: enrolledAcousticProfile !== null,
        similarityScore: null,
        confidence: "unavailable" as const,
        matched: false,
        method: "none" as const,
        note: "No microphone sample provided for voice test.",
      };

  const faceStatus = getPublicFaceEnrollmentStatus();
  const faceResult = params.faceDescriptor
    ? verifyOwnerFaceDescriptor(params.faceDescriptor)
    : {
        checked: false,
        enrolled: faceStatus.enrolled,
        similarityScore: null,
        confidence: "unavailable" as const,
        matched: false,
        note: faceStatus.enrolled
          ? "No live face embedding vector submitted from Android face SDK. Use PIN or Android BiometricPrompt."
          : "Face recognition template is not enrolled yet (web preview lacks an on-device neural face SDK — Android CameraX + ML Kit/MobileFaceNet required).",
      };

  const outcome: "verified" | "partial" | "rejected" | "unverified" =
    voiceResult.matched && faceResult.matched
      ? "verified"
      : voiceResult.matched || faceResult.matched
        ? "partial"
        : voiceResult.checked || faceResult.checked
          ? "rejected"
          : "unverified";

  recordOwnerVerificationResult({
    outcome,
    voiceScore: voiceResult.similarityScore,
    faceScore: faceResult.similarityScore,
  });

  if (faceResult.checked && !faceResult.matched) {
    recordEvent(
      "warn",
      "face_mismatch",
      "guest",
      `Verification test rejected low-confidence face descriptor (${faceResult.similarityScore ?? 0}%).`,
      `सत्यापन परीक्षण में फेस मिलान अस्वीकार किया गया (${faceResult.similarityScore ?? 0}%)।`,
      true
    );
  }

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    ownerName: OWNER_IDENTITY.OWNER_NAME,
    outcome,
    voiceResult,
    faceResult,
    dualBiometricVerified: Boolean(voiceResult.matched && faceResult.matched),
    requirePinOrBiometricFallback: !(voiceResult.matched && faceResult.matched),
    standaloneAdminGranted: false,
    state: getProtectionState(params.isOwnerSession),
  };
}

export async function verifyOwnerPinAndIssueToken(params: {
  pin: unknown;
  unlockProtection?: boolean;
  acousticProfile?: unknown;
  faceDescriptor?: unknown;
}): Promise<
  | {
      ok: true;
      token: string;
      expiresAt: string;
      ownerGreeting: string;
      voiceCheck: ReturnType<typeof compareAcousticProfile>;
      faceCheck: ReturnType<typeof verifyOwnerFaceDescriptor>;
      dualAuthComplete: boolean;
      state: AssistantProtectionState;
    }
  | {
      ok: false;
      status: number;
      error: string;
      errorHi: string;
      state: AssistantProtectionState;
    }
> {
  const now = Date.now();
  if (now < lockoutUntilMs) {
    const secs = Math.ceil((lockoutUntilMs - now) / 1000);
    return {
      ok: false,
      status: 429,
      error: `Verification temporarily locked for ${secs}s due to repeated failed attempts.`,
      errorHi: `लगातार गलत प्रयासों के कारण सत्यापन ${secs} सेकंड के लिए लॉक है।`,
      state: getProtectionState(false),
    };
  }

  const rawPin = typeof params.pin === "string" ? params.pin.trim() : "";
  if (!rawPin) {
    return {
      ok: false,
      status: 400,
      error: "Owner PIN is required.",
      errorHi: "मालिक PIN आवश्यक है।",
      state: getProtectionState(false),
    };
  }

  const envPin = getEnvOwnerPin();
  let valid = false;
  if (hasActiveRecoveredOverride(envPin) && recoveredPinHash && recoveredPinSalt) {
    const candidateHash = await hashPin(rawPin, recoveredPinSalt);
    valid = safeEqual(candidateHash, recoveredPinHash);
  } else if (envPin) {
    valid = safeEqualDigest(rawPin, envPin);
  } else if (claimedPinHash && claimedPinSalt) {
    const candidateHash = await hashPin(rawPin, claimedPinSalt);
    valid = safeEqual(candidateHash, claimedPinHash);
  } else {
    return {
      ok: false,
      status: 400,
      error: "No Owner PIN is configured yet. Set one up in Owner & Security first.",
      errorHi: "अभी कोई मालिक PIN सेट नहीं है। पहले 'Owner & Security' में PIN सेट करें।",
      state: getProtectionState(false),
    };
  }

  if (!valid) {
    failedPinAttempts += 1;
    recordEvent(
      "warn",
      "pin_failed",
      "guest",
      `Failed owner PIN attempt (${failedPinAttempts}/${MAX_FAILED_PIN_ATTEMPTS}).`,
      `गलत मालिक PIN प्रयास (${failedPinAttempts}/${MAX_FAILED_PIN_ATTEMPTS})।`,
      true
    );
    if (failedPinAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
      lockoutUntilMs = Date.now() + LOCKOUT_DURATION_MS;
      failedPinAttempts = 0;
      activateSelfProtection(
        "Self-Protection auto-locked sensitive actions after 3 consecutive failed owner PIN attempts.",
        "लगातार 3 गलत मालिक PIN प्रयासों के बाद आत्म-सुरक्षा मोड ने संवेदनशील कार्य लॉक कर दिए।",
        "system"
      );
      return {
        ok: false,
        status: 429,
        error: "3 failed attempts. Self-Protection Mode activated and verification locked for 30s.",
        errorHi: "3 गलत प्रयास। आत्म-सुरक्षा मोड सक्रिय हुआ और सत्यापन 30 सेकंड के लिए लॉक है।",
        state: getProtectionState(false),
      };
    }
    return {
      ok: false,
      status: 401,
      error: `Incorrect PIN (${failedPinAttempts}/${MAX_FAILED_PIN_ATTEMPTS} attempts).`,
      errorHi: `गलत PIN (${failedPinAttempts}/${MAX_FAILED_PIN_ATTEMPTS} प्रयास)।`,
      state: getProtectionState(false),
    };
  }

  failedPinAttempts = 0;
  unauthorizedGuestAttempts = 0;
  const voiceCheck = params.acousticProfile
    ? compareAcousticProfile(params.acousticProfile)
    : {
        checked: false,
        enrolled: enrolledAcousticProfile !== null,
        similarityScore: null,
        confidence: "unavailable" as const,
        matched: false,
        method: "none" as const,
        note: "PIN verified directly.",
      };
  const faceCheck = params.faceDescriptor
    ? verifyOwnerFaceDescriptor(params.faceDescriptor)
    : {
        checked: false,
        enrolled: getPublicFaceEnrollmentStatus().enrolled,
        similarityScore: null,
        confidence: "unavailable" as const,
        matched: false,
        note: "Face descriptor not provided; PIN verified directly.",
      };
  if (faceCheck.checked && !faceCheck.matched) {
    recordEvent(
      "warn",
      "face_mismatch",
      "guest",
      `Low-confidence face descriptor did not match DHANUK (${faceCheck.similarityScore ?? 0}%). PIN remained mandatory.`,
      `फेस मिलान DHANUK से मेल नहीं खाया (${faceCheck.similarityScore ?? 0}%)। PIN अनिवार्य रहा।`,
      true
    );
  }

  recordOwnerVerificationResult({
    outcome: voiceCheck.matched && faceCheck.matched ? "verified" : "partial",
    voiceScore: voiceCheck.similarityScore,
    faceScore: faceCheck.similarityScore,
  });

  if (params.unlockProtection && selfProtectionLocked) {
    selfProtectionLocked = false;
    selfProtectionReason = null;
    selfProtectionReasonHi = null;
    selfProtectionLockedAt = null;
    recordEvent(
      "info",
      "protection_unlocked",
      "owner",
      `Boss ${OWNER_IDENTITY.OWNER_NAME} unlocked Self-Protection Mode after PIN verification.`,
      `बॉस ${OWNER_IDENTITY.OWNER_NAME} ने PIN सत्यापन के बाद आत्म-सुरक्षा मोड अनलॉक किया।`
    );
  } else {
    recordEvent(
      "info",
      "owner_verified",
      "owner",
      `Boss ${OWNER_IDENTITY.OWNER_NAME} identity confirmed via server-verified PIN (15-minute session).`,
      `सर्वर-सत्यापित PIN द्वारा बॉस ${OWNER_IDENTITY.OWNER_NAME} की पुष्टि हुई (15 मिनट का सत्र)।`
    );
  }

  const { token, expiresAt } = issueOwnerToken();
  return {
    ok: true,
    token,
    expiresAt,
    ownerGreeting: OWNER_VERIFIED_GREETING,
    voiceCheck,
    faceCheck,
    dualAuthComplete: Boolean(voiceCheck.matched && faceCheck.matched),
    state: getProtectionState(true),
  };
}

/**
 * Secure Owner PIN Recovery using a server-side secret (`ASURA_OWNER_RECOVERY_SECRET`, min 12 chars).
 * Never exposes any bypass when unset, preserves all security audit logs, enforces lockout +
 * Self-Protection Lockdown on repeated failures, and only unlocks Self-Protection when explicitly
 * requested alongside a verified recovery secret.
 */
export async function recoverOwnerPinWithSecret(params: {
  recoverySecret: unknown;
  newPin: unknown;
  unlockProtection?: boolean;
}): Promise<
  | {
      ok: true;
      token: string | null;
      expiresAt: string | null;
      unlockedProtection: boolean;
      state: AssistantProtectionState;
    }
  | {
      ok: false;
      status: number;
      errorCode: string;
      error: string;
      errorHi: string;
      state: AssistantProtectionState;
    }
> {
  const configuredSecret = getEnvRecoverySecret();
  if (!configuredSecret) {
    return {
      ok: false,
      status: 503,
      errorCode: "RECOVERY_NOT_CONFIGURED",
      error:
        "Owner PIN recovery is disabled because ASURA_OWNER_RECOVERY_SECRET (12+ characters) is not configured in server secrets.",
      errorHi:
        "मालिक PIN रिकवरी बंद है क्योंकि सर्वर सीक्रेट्स में ASURA_OWNER_RECOVERY_SECRET (12+ अक्षर) सेट नहीं है।",
      state: getProtectionState(false),
    };
  }

  const now = Date.now();
  if (now < recoveryLockoutUntilMs) {
    const secs = Math.ceil((recoveryLockoutUntilMs - now) / 1000);
    return {
      ok: false,
      status: 429,
      errorCode: "RECOVERY_LOCKED",
      error: `Recovery temporarily locked for ${secs}s after repeated failed attempts.`,
      errorHi: `लगातार गलत प्रयासों के कारण रिकवरी ${secs} सेकंड के लिए लॉक है।`,
      state: getProtectionState(false),
    };
  }

  const submittedSecret =
    typeof params.recoverySecret === "string" ? params.recoverySecret.trim() : "";
  const candidateNewPin = typeof params.newPin === "string" ? params.newPin.trim() : "";

  if (!submittedSecret) {
    return {
      ok: false,
      status: 400,
      errorCode: "MISSING_RECOVERY_SECRET",
      error: "Server recovery secret is required.",
      errorHi: "सर्वर रिकवरी सीक्रेट आवश्यक है।",
      state: getProtectionState(false),
    };
  }

  if (!safeEqualDigest(submittedSecret, configuredSecret)) {
    failedRecoveryAttempts += 1;
    recordEvent(
      "alert",
      "recovery_failed",
      "guest",
      `Failed owner PIN recovery attempt (${failedRecoveryAttempts}/${MAX_FAILED_RECOVERY_ATTEMPTS}).`,
      `गलत मालिक PIN रिकवरी प्रयास (${failedRecoveryAttempts}/${MAX_FAILED_RECOVERY_ATTEMPTS})।`,
      true
    );
    if (failedRecoveryAttempts >= MAX_FAILED_RECOVERY_ATTEMPTS) {
      recoveryLockoutUntilMs = Date.now() + RECOVERY_LOCKOUT_DURATION_MS;
      failedRecoveryAttempts = 0;
      activateSelfProtection(
        "Self-Protection Mode auto-locked after 3 failed Owner PIN recovery attempts.",
        "लगातार 3 गलत मालिक PIN रिकवरी प्रयासों के बाद आत्म-सुरक्षा मोड लॉक कर दिया गया।",
        "system"
      );
      return {
        ok: false,
        status: 429,
        errorCode: "RECOVERY_LOCKED",
        error: "3 failed recovery attempts. Recovery locked for 5 minutes and Self-Protection Mode activated.",
        errorHi: "3 गलत रिकवरी प्रयास। रिकवरी 5 मिनट के लिए लॉक है और आत्म-सुरक्षा मोड सक्रिय हो गया है।",
        state: getProtectionState(false),
      };
    }
    return {
      ok: false,
      status: 401,
      errorCode: "INVALID_RECOVERY_SECRET",
      error: `Invalid recovery secret (${failedRecoveryAttempts}/${MAX_FAILED_RECOVERY_ATTEMPTS} attempts).`,
      errorHi: `अमान्य रिकवरी सीक्रेट (${failedRecoveryAttempts}/${MAX_FAILED_RECOVERY_ATTEMPTS} प्रयास)।`,
      state: getProtectionState(false),
    };
  }

  if (!/^\d{4,12}$/.test(candidateNewPin)) {
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_NEW_PIN",
      error: "New Owner PIN must be 4 to 12 digits.",
      errorHi: "नया मालिक PIN 4 से 12 अंकों का होना चाहिए।",
      state: getProtectionState(false),
    };
  }

  // Valid recovery secret: hash the new PIN with a fresh random salt via scrypt
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await hashPin(candidateNewPin, salt);
  const envPin = getEnvOwnerPin();

  // Revoke all previously issued owner tokens immediately
  revokeAllOwnerTokens();

  if (envPin) {
    recoveredPinSalt = salt;
    recoveredPinHash = hash;
    recoveredEnvFingerprint = sha256Hex(envPin);
  } else {
    claimedPinSalt = salt;
    claimedPinHash = hash;
    recoveredPinSalt = null;
    recoveredPinHash = null;
    recoveredEnvFingerprint = null;
  }

  failedPinAttempts = 0;
  failedRecoveryAttempts = 0;
  unauthorizedGuestAttempts = 0;
  lockoutUntilMs = 0;
  recoveryLockoutUntilMs = 0;

  let unlockedProtection = false;
  if (params.unlockProtection === true && selfProtectionLocked) {
    selfProtectionLocked = false;
    selfProtectionReason = null;
    selfProtectionReasonHi = null;
    selfProtectionLockedAt = null;
    unlockedProtection = true;
    recordEvent(
      "info",
      "protection_unlocked",
      "owner",
      "Self-Protection Mode unlocked via verified server recovery secret.",
      "सत्यापित सर्वर रिकवरी सीक्रेट द्वारा आत्म-सुरक्षा मोड अनलॉक किया गया।"
    );
  }

  recordEvent(
    "info",
    "pin_recovered",
    "owner",
    `Owner PIN reset securely via server recovery secret (fresh salted scrypt hash; previous tokens revoked)${
      selfProtectionLocked ? " — Self-Protection remains locked" : ""
    }.`,
    `सर्वर रिकवरी सीक्रेट द्वारा मालिक PIN सुरक्षित रूप से रीसेट किया गया (नया सॉल्टेड scrypt हैश; पुराने टोकन रद्द)${
      selfProtectionLocked ? " — आत्म-सुरक्षा मोड लॉक बना हुआ है" : ""
    }।`
  );

  // Only issue an elevated session token if Self-Protection Mode is not locked
  if (selfProtectionLocked) {
    return {
      ok: true,
      token: null,
      expiresAt: null,
      unlockedProtection,
      state: getProtectionState(false),
    };
  }

  const { token, expiresAt } = issueOwnerToken();
  return {
    ok: true,
    token,
    expiresAt,
    unlockedProtection,
    state: getProtectionState(true),
  };
}

/* ---------------- Wake-Word & Mode Detection ---------------- */
export function detectModeTrigger(text: string): AssistantMode | null {
  const clean = text.toLowerCase().replace(/[.,!?;:"'()]/g, " ").replace(/\s+/g, " ").trim();
  const originalPatterns = [
    /asura+\s*,?\s*apne asli roop mein aao/,
    /asura+\s+apne asli roop/,
    /apne asli roop mein aao/,
    /असुरा+\s*अपने\s*असली\s*रूप\s*में\s*आओ/,
    /अपने\s*असली\s*रूप\s*में\s*आओ/,
    /\boriginal form\b/,
    /\btrue form\b/,
  ];
  if (originalPatterns.some((re) => re.test(clean))) {
    return "original";
  }

  const normalPatterns = [
    /\bhello\s+asura\b/,
    /\bhi\s+asura\b/,
    /\bhey\s+asura\b/,
    /\bnormal\s+mode\b/,
    /नमस्ते\s*असुरा/,
    /हेलो\s*असुरा/,
    /हे\s*असुरा/,
  ];
  if (normalPatterns.some((re) => re.test(clean))) {
    return "normal";
  }

  return null;
}

/* ---------------- Owner-Only Admin Command Classification ---------------- */
export function detectOwnerOnlyCommand(text: string): { isOwnerOnly: boolean; label: string } {
  const lower = text.toLowerCase();
  const patterns: Array<{ re: RegExp; label: string }> = [
    { re: /\b(unlock|disable|turn off|bypass|override)\b.*\b(protection|self[- ]?protection|lock|admin|security|pin)\b/i, label: "Unlock / Override Self-Protection Mode" },
    { re: /\b(change|reset|delete|wipe|clear|remove)\b.*\b(pin|password|passcode|memory|logs?|audit|alerts?|security|data|settings?)\b/i, label: "Modify PIN / Clear Security Data" },
    { re: /\b(export|dump|show|read|open|reveal|print)\b.*\b(audit|security logs?|admin|secrets?|api keys?|owner|recovery)\b/i, label: "Access Owner Admin / Security Logs" },
    { re: /\b(grant|give|elevate)\b.*\b(admin|owner|permission|role|access)\b/i, label: "Grant Privileged Access" },
    { re: /(पासवर्ड|पिन|एडमिन|सुरक्षा\s*लॉग|डेटा\s*मिटा|लॉक\s*खोल|मेमोरी\s*साफ|अलर्ट\s*(हटा|साफ|डिलीट)|सीक्रेट)/i, label: "मालिक-केवल एडमिन निर्देश" },
  ];
  for (const item of patterns) {
    if (item.re.test(lower)) {
      return { isOwnerOnly: true, label: item.label };
    }
  }
  return { isOwnerOnly: false, label: "" };
}

export function detectSelfProtectionTrigger(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(self[- ]?protection|lock\s*down|emergency\s*lock|protect\s*yourself|intruder|unauthorized\s*access)\b/i.test(
      lower
    ) || /(आत्म[\s-]?सुरक्षा|लॉक\s*डाउन|खुद\s*को\s*सुरक्षित|घुसपैठ|अवैध\s*उपयोग)/.test(lower)
  );
}

/* ---------------- Permitted Android Device Action Parser (Honest Web Preview) ---------------- */
export function parseAndroidActionIntent(text: string): AndroidIntentPreview | null {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  // Flashlight / Torch control (official CameraManager.setTorchMode)
  const flashMatch =
    lower.match(/\b(flashlight|torch)\s*(on|off|enable|disable|chalu|band)\b/) ||
    trimmed.match(/(फ्लैशलाइट|टॉर्च)\s*(ऑन|ऑफ|चालू|बंद)\s*(?:करो|कीजिए)?/i);
  if (flashMatch) {
    const stateWord = flashMatch[2].toLowerCase();
    const turnOn = stateWord === "on" || stateWord === "enable" || stateWord === "chalu" || stateWord === "ऑन" || stateWord === "चालू";
    return {
      detected: true,
      actionType: "flashlight_toggle",
      target: turnOn ? "on" : "off",
      label: turnOn ? "Turn Flashlight ON" : "Turn Flashlight OFF",
      labelHi: turnOn ? "फ्लैशलाइट चालू करें" : "फ्लैशलाइट बंद करें",
      parameters: { enabled: turnOn ? "true" : "false" },
      androidPermission: "CameraManager torch access (no silent photo capture)",
      androidApi: "CameraManager.setTorchMode(cameraId, enabled)",
      executionStatus: "web_preview_only",
      requiresConfirmation: false,
    };
  }

  // Return to ASURA dashboard
  if (
    /\b(return to asura|back to asura|open asura home|asura dashboard)\b/i.test(lower) ||
    /(असुरा\s*डैशबोर्ड|असुरा\s*वापस|होम\s*पर\s*जाओ)/.test(trimmed)
  ) {
    return {
      detected: true,
      actionType: "return_home",
      target: "ASURA",
      label: "Return to ASURA Dashboard",
      labelHi: "ASURA डैशबोर्ड पर लौटें",
      parameters: { activity: "com.asura.companion.MainActivity" },
      androidPermission: "Standard internal Activity Intent",
      androidApi: "Intent(MainActivity, FLAG_ACTIVITY_REORDER_TO_FRONT)",
      executionStatus: "web_preview_only",
    };
  }

  // List visible installed apps (Android 11+ <queries> allowlist only)
  if (
    /\b(installed apps|list apps|show apps|available apps)\b/i.test(lower) ||
    /(इंस्टॉल\s*ऐप्स|सभी\s*ऐप्स\s*दिखाओ|कौन\s*से\s*ऐप)/.test(trimmed)
  ) {
    return {
      detected: true,
      actionType: "list_installed_apps",
      target: "allowlist",
      label: "List Permitted Installed Apps (<queries>)",
      labelHi: "अनुमत इंस्टॉल ऐप्स दिखाएं (<queries>)",
      parameters: { visibility: "Android 11+ package allowlist only" },
      androidPermission: "<queries> declaration in AndroidManifest.xml",
      androidApi: "PackageManager.getLaunchIntentForPackage (allowlist)",
      executionStatus: "web_preview_only",
    };
  }

  // SMS composer intent (ALWAYS ACTION_SENDTO — never sends silently)
  const smsMatch =
    trimmed.match(/\b(?:sms|text|message)\s+(?:to\s+)?([+\d][\d\s\-()]{2,18})(?:\s*[:,-]\s*(.+))?$/i) ||
    trimmed.match(/([+\d][\d\s\-()]{2,18})\s*(?:को)?\s*(?:मैसेज|sms)\s*(?:भेजो|लिखो)/i);
  if (smsMatch) {
    const recipient = smsMatch[1].replace(/[^\d+]/g, "");
    const draft = (smsMatch[2] || "").trim().slice(0, 240);
    if (recipient.replace(/\D/g, "").length >= 3) {
      return {
        detected: true,
        actionType: "open_sms",
        target: recipient,
        label: `Open SMS Composer for ${recipient} (User Confirms Send)`,
        labelHi: `${recipient} के लिए SMS कंपोज़र खोलें (पुष्टि ज़रूरी)`,
        parameters: { recipient, draft, intent: "android.intent.action.SENDTO" },
        androidPermission: "None (uses ACTION_SENDTO smsto:, never SEND_SMS)",
        androidApi: "Intent(Intent.ACTION_SENDTO, Uri.parse('smsto:...'))",
        executionStatus: "web_preview_only",
        requiresConfirmation: true,
      };
    }
  }

  // Direct permitted system settings shortcuts (must run BEFORE generic "settings kholo" app matcher)
  const settingsShortcutMatch =
    lower.match(/\b(?:open\s+)?(wi-?fi|bluetooth|display|brightness|location|gps|sound|volume|battery)\s+settings(?:\s+kholo|\s+open\s*karo)?\b/) ||
    trimmed.match(/(वाई-?फाई|ब्लूटूथ|डिस्प्ले|ब्राइटनेस|लोकेशन|साउंड|आवाज़|बैटरी)\s*सेटिंग्स\s*(?:खोलो|ओपन\s*करो|खोलिए)/i);
  if (settingsShortcutMatch) {
    const rawSetting = settingsShortcutMatch[1].toLowerCase();
    const settingMap: Record<string, { label: string; labelHi: string; action: string }> = {
      wifi: { label: "Wi-Fi Settings", labelHi: "वाई-फाई सेटिंग्स", action: "android.settings.WIFI_SETTINGS" },
      "wi-fi": { label: "Wi-Fi Settings", labelHi: "वाई-फाई सेटिंग्स", action: "android.settings.WIFI_SETTINGS" },
      "वाई-फाई": { label: "Wi-Fi Settings", labelHi: "वाई-फाई सेटिंग्स", action: "android.settings.WIFI_SETTINGS" },
      "वाईफाई": { label: "Wi-Fi Settings", labelHi: "वाई-फाई सेटिंग्स", action: "android.settings.WIFI_SETTINGS" },
      bluetooth: { label: "Bluetooth Settings", labelHi: "ब्लूटूथ सेटिंग्स", action: "android.settings.BLUETOOTH_SETTINGS" },
      "ब्लूटूथ": { label: "Bluetooth Settings", labelHi: "ब्लूटूथ सेटिंग्स", action: "android.settings.BLUETOOTH_SETTINGS" },
      display: { label: "Display & Brightness Settings", labelHi: "डिस्प्ले और ब्राइटनेस सेटिंग्स", action: "android.settings.DISPLAY_SETTINGS" },
      brightness: { label: "Display & Brightness Settings", labelHi: "डिस्प्ले और ब्राइटनेस सेटिंग्स", action: "android.settings.DISPLAY_SETTINGS" },
      "डिस्प्ले": { label: "Display & Brightness Settings", labelHi: "डिस्प्ले और ब्राइटनेस सेटिंग्स", action: "android.settings.DISPLAY_SETTINGS" },
      "ब्राइटनेस": { label: "Display & Brightness Settings", labelHi: "डिस्प्ले और ब्राइटनेस सेटिंग्स", action: "android.settings.DISPLAY_SETTINGS" },
      location: { label: "Location Settings", labelHi: "लोकेशन सेटिंग्स", action: "android.settings.LOCATION_SOURCE_SETTINGS" },
      gps: { label: "Location Settings", labelHi: "लोकेशन सेटिंग्स", action: "android.settings.LOCATION_SOURCE_SETTINGS" },
      "लोकेशन": { label: "Location Settings", labelHi: "लोकेशन सेटिंग्स", action: "android.settings.LOCATION_SOURCE_SETTINGS" },
      sound: { label: "Sound Settings", labelHi: "साउंड सेटिंग्स", action: "android.settings.SOUND_SETTINGS" },
      volume: { label: "Sound Settings", labelHi: "साउंड सेटिंग्स", action: "android.settings.SOUND_SETTINGS" },
      "साउंड": { label: "Sound Settings", labelHi: "साउंड सेटिंग्स", action: "android.settings.SOUND_SETTINGS" },
      "आवाज़": { label: "Sound Settings", labelHi: "साउंड सेटिंग्स", action: "android.settings.SOUND_SETTINGS" },
      battery: { label: "Battery Settings", labelHi: "बैटरी सेटिंग्स", action: "android.intent.action.POWER_USAGE_SUMMARY" },
      "बैटरी": { label: "Battery Settings", labelHi: "बैटरी सेटिंग्स", action: "android.intent.action.POWER_USAGE_SUMMARY" },
    };
    const chosen = settingMap[rawSetting] || {
      label: "Android Settings",
      labelHi: "एंड्रॉइड सेटिंग्स",
      action: "android.settings.SETTINGS",
    };
    return {
      detected: true,
      actionType: "device_settings",
      target: rawSetting,
      label: `Open ${chosen.label}`,
      labelHi: `${chosen.labelHi} खोलें`,
      parameters: { intent: chosen.action },
      androidPermission: "Standard Android Intent (no special permission)",
      androidApi: `Intent(${chosen.action})`,
      executionStatus: "web_preview_only",
    };
  }

  // Open app intent (English, Hindi & Hinglish)
  const openAppMatch =
    trimmed.match(/\bopen\s+(youtube|whatsapp|chrome|maps|google maps|camera|calendar|spotify|settings|calculator|clock|gmail|phone)\b/i) ||
    trimmed.match(/\b(youtube|whatsapp|chrome|maps|google maps|camera|calendar|spotify|settings|calculator|clock|gmail|phone)\s+(?:kholo|khol|open\s*karo|chalu\s*karo)\b/i) ||
    trimmed.match(/(यूट्यूब|व्हाट्सएप|मैप्स|कैमरा|सेटिंग्स|क्रोम|कैलेंडर)\s*(खोलो|ओपन\s*करो|खोलिए)/i);
  if (openAppMatch) {
    const rawTarget = openAppMatch[1];
    const targetMap: Record<string, string> = {
      यूट्यूब: "YouTube",
      व्हाट्सएप: "WhatsApp",
      मैप्स: "Google Maps",
      कैमरा: "Camera",
      सेटिंग्स: "Settings",
      क्रोम: "Chrome",
      कैलेंडर: "Calendar",
    };
    const appName = targetMap[rawTarget] || rawTarget;
    if (appName.toLowerCase() === "camera") {
      return {
        detected: true,
        actionType: "open_camera",
        target: "Camera",
        label: "Open Device Camera",
        labelHi: "डिवाइस कैमरा खोलें",
        parameters: { intent: "android.media.action.IMAGE_CAPTURE" },
        androidPermission: "android.permission.CAMERA",
        androidApi: "CameraX / MediaStore.ACTION_IMAGE_CAPTURE",
        executionStatus: "web_preview_only",
      };
    }
    if (appName.toLowerCase() === "settings") {
      return {
        detected: true,
        actionType: "device_settings",
        target: "Settings",
        label: "Open Android Settings",
        labelHi: "एंड्रॉइड सेटिंग्स खोलें",
        parameters: { intent: "android.settings.SETTINGS" },
        androidPermission: "Standard Android Intent (no special permission)",
        androidApi: "Intent(Settings.ACTION_SETTINGS)",
        executionStatus: "web_preview_only",
      };
    }
    return {
      detected: true,
      actionType: "open_app",
      target: appName,
      label: `Open ${appName}`,
      labelHi: `${appName} ऐप खोलें`,
      parameters: { appName, packageLookup: "PackageManager.getLaunchIntentForPackage" },
      androidPermission: "QUERIES declaration (<queries> in AndroidManifest.xml)",
      androidApi: "PackageManager / Explicit App Intent",
      executionStatus: "web_preview_only",
    };
  }

  // Alarm intent (with optional explicit time, plus Hinglish "alarm lagao")
  const alarmMatch =
    lower.match(/\b(?:set\s+(?:an\s+)?)?alarm\s+(?:for\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/) ||
    trimmed.match(/(\d{1,2})(?::(\d{2}))?\s*(?:बजे)?\s*(?:का\s*)?अलार्म/);
  if (alarmMatch) {
    const hour = Math.min(23, Math.max(0, Number.parseInt(alarmMatch[1], 10)));
    const minute = alarmMatch[2] ? Math.min(59, Math.max(0, Number.parseInt(alarmMatch[2], 10))) : 0;
    const period = alarmMatch[3]?.toUpperCase() || "";
    const formatted = `${hour}:${String(minute).padStart(2, "0")}${period ? ` ${period}` : ""}`;
    return {
      detected: true,
      actionType: "set_alarm",
      target: formatted,
      label: `Set Alarm for ${formatted}`,
      labelHi: `${formatted} का अलार्म सेट करें`,
      parameters: { hour, minute, period: period || "24h" },
      androidPermission: "com.android.alarm.permission.SET_ALARM",
      androidApi: "AlarmClock.ACTION_SET_ALARM",
      executionStatus: "web_preview_only",
    };
  }
  if (/\balarm\s+(?:lagao|laga\s*do|set\s*karo)\b/i.test(lower) || /अलार्म\s*(?:लगाओ|सेट\s*करो)/.test(trimmed)) {
    return {
      detected: true,
      actionType: "set_alarm",
      target: "07:00",
      label: "Open Alarm Setup (Default 07:00, Editable in Clock)",
      labelHi: "अलार्म सेटअप खोलें (डिफ़ॉल्ट 07:00, Clock ऐप में बदलें)",
      parameters: { hour: 7, minute: 0, skipUi: "false" },
      androidPermission: "com.android.alarm.permission.SET_ALARM",
      androidApi: "AlarmClock.ACTION_SET_ALARM (EXTRA_SKIP_UI=false)",
      executionStatus: "web_preview_only",
    };
  }

  // Reminder / timer intent
  const reminderMatch =
    lower.match(/\b(?:remind\s+me|reminder|timer)\s+(?:in\s+|for\s+)?(\d{1,3})\s*(sec|second|seconds|min|minute|minutes|hr|hour|hours)\b/) ||
    trimmed.match(/(\d{1,3})\s*(सेकंड|मिनट|घंटे?)\s*(?:का\s*|में\s*)?(?:रिमाइंडर|टाइमर|याद\s*दिलाना)/);
  if (reminderMatch) {
    const qty = Math.min(180, Math.max(1, Number.parseInt(reminderMatch[1], 10)));
    const unitRaw = reminderMatch[2].toLowerCase();
    const isSec = unitRaw.startsWith("sec") || unitRaw.includes("सेकंड");
    const isHr = unitRaw.startsWith("hr") || unitRaw.startsWith("hour") || unitRaw.includes("घंट");
    const seconds = isSec ? qty : isHr ? qty * 3600 : qty * 60;
    const unitLabel = isSec ? "sec" : isHr ? "hr" : "min";
    return {
      detected: true,
      actionType: "set_reminder",
      target: `${qty} ${unitLabel}`,
      label: `Reminder in ${qty} ${unitLabel}`,
      labelHi: `${qty} ${isSec ? "सेकंड" : isHr ? "घंटे" : "मिनट"} में रिमाइंडर`,
      parameters: { durationSeconds: seconds, note: trimmed.slice(0, 80) },
      androidPermission: "POST_NOTIFICATIONS + SCHEDULE_EXACT_ALARM (if exact)",
      androidApi: "WorkManager / AlarmManager (web timer preview supported)",
      executionStatus: "web_preview_only",
      webLocalTimerSeconds: Math.min(seconds, 7200),
    };
  }

  // Phone dialer intent (ALWAYS ACTION_DIAL — requires explicit user confirmation, never silent CALL_PHONE)
  const callMatch =
    trimmed.match(/\b(?:call|dial|phone)\s+([+\d][\d\s\-()]{3,18})\b/i) ||
    trimmed.match(/([+\d][\d\s\-()]{3,18})\s*(?:पर|को)?\s*(?:कॉल|फोन)\s*(?:करो|लगाओ|कीजिए)/i);
  if (callMatch) {
    const rawNumber = callMatch[1].replace(/[^\d+]/g, "");
    if (rawNumber.replace(/\D/g, "").length >= 3) {
      return {
        detected: true,
        actionType: "place_call",
        target: rawNumber,
        label: `Open Dialer for ${rawNumber} (User Confirms Call)`,
        labelHi: `${rawNumber} के लिए डायलर खोलें (उपयोगकर्ता पुष्टि ज़रूरी)`,
        parameters: { phoneNumber: rawNumber, intent: "android.intent.action.DIAL" },
        androidPermission: "None (uses ACTION_DIAL, intentionally excludes CALL_PHONE)",
        androidApi: "Intent(Intent.ACTION_DIAL, Uri.parse('tel:...'))",
        executionStatus: "web_preview_only",
        requiresConfirmation: true,
      };
    }
  }
  if (/\b(?:mujhe\s+call\s+karna\s+hai|open\s+dialer|call\s+karna\s+hai)\b/i.test(lower) || /कॉल\s*करना\s*है|डायलर\s*खोलो/.test(trimmed)) {
    return {
      detected: true,
      actionType: "place_call",
      target: "",
      label: "Open Phone Dialer (User Enters & Confirms Number)",
      labelHi: "फ़ोन डायलर खोलें (नंबर डालें और पुष्टि करें)",
      parameters: { intent: "android.intent.action.DIAL" },
      androidPermission: "None (uses ACTION_DIAL, never CALL_PHONE or silent recording)",
      androidApi: "Intent(Intent.ACTION_DIAL)",
      executionStatus: "web_preview_only",
      requiresConfirmation: true,
    };
  }

  // Battery / device status intent (skip when user specifically asks for battery settings)
  if (
    !/(settings|सेटिंग्स)/i.test(lower) &&
    (/\b(battery|charging|charge level|device status|phone battery)\b/i.test(lower) ||
      /(बैटरी|चार्जिंग|चार्ज\s*कितना|फोन\s*की\s*बैटरी|डिवाइस\s*स्टेटस)/.test(trimmed))
  ) {
    return {
      detected: true,
      actionType: "battery_status",
      target: "BatteryManager",
      label: "Read Battery & Charging Status",
      labelHi: "बैटरी और चार्जिंग स्थिति पढ़ें",
      parameters: { source: "ACTION_BATTERY_CHANGED" },
      androidPermission: "Standard Android Broadcast (no special permission)",
      androidApi: "BatteryManager / Intent.ACTION_BATTERY_CHANGED",
      executionStatus: "web_preview_only",
    };
  }

  return null;
}

/* ---------------- Persona Voice & Emotion Metadata ---------------- */
export type AsuraEmotion =
  | "idle"
  | "love"
  | "happiness"
  | "sadness"
  | "anger"
  | "excitement"
  | "playful"
  | "confidence"
  | "thinking"
  | "concern"
  | "surprise"
  | "protective";

const VOICE_PERSONA_SERVER_MAP: Record<
  string,
  { geminiVoice: string; label: string; styleHi: string; styleEn: string; tonePrompt: string }
> = {
  sweet_female: {
    geminiVoice: "Kore",
    label: "Sweet & Affectionate Female",
    styleHi: "Warm, affectionate, gentle, loving young Indian female voice. Expressive natural Hindi intonation, soft caring smile, conversational pauses, never robotic.",
    styleEn: "Warm, affectionate, gentle, loving young Indian female voice. Expressive natural Indian English intonation, soft caring tone, conversational pauses.",
    tonePrompt: "Warm, affectionate, caring, soft-spoken female companion using gentle grammar (e.g., 'मैं सुन रही हूँ', 'ध्यान रखना').",
  },
  friendly_female: {
    geminiVoice: "Aoede",
    label: "Friendly Female Companion",
    styleHi: "Friendly, warm, upbeat everyday Indian female companion voice with clear natural Hindi pronunciation and smooth pauses.",
    styleEn: "Friendly, approachable, bright Indian English female voice with natural conversational pacing.",
    tonePrompt: "Friendly, approachable, cheerful female companion speaking casually and naturally.",
  },
  calm_female: {
    geminiVoice: "Leda",
    label: "Calm & Intelligent Female",
    styleHi: "Calm, composed, soothing, intelligent female voice speaking clear articulate Hindi at a relaxed steady pace.",
    styleEn: "Calm, composed, intelligent female voice speaking clear articulate English at a steady soothing pace.",
    tonePrompt: "Calm, poised, thoughtful and intelligent female advisor.",
  },
  playful_female: {
    geminiVoice: "Zephyr",
    label: "Playful & Cheerful Female",
    styleHi: "Playful, cheerful, lively, expressive young female voice with bright happy Hindi intonation.",
    styleEn: "Playful, cheerful, lively, expressive young female voice with bright warm energy.",
    tonePrompt: "Playful, cheerful, light-hearted and fun companion with gentle wit.",
  },
  deep_male: {
    geminiVoice: "Orus",
    label: "Deep & Powerful Male",
    styleHi: "Deep, strong, commanding resonant male baritone voice with crisp strong Hindi pronunciation and poised pacing.",
    styleEn: "Deep, strong, commanding resonant male baritone voice with confident poised Indian English delivery.",
    tonePrompt: "Deep, strong, composed, confident and authoritative male voice.",
  },
  dark_guardian: {
    geminiVoice: "Fenrir",
    label: "Dark Guardian Deep Male",
    styleHi: "Very deep, heavy, booming, powerful, intimidating male bass voice. Slower deliberate cadence with natural dramatic pauses and crisp Hindi pronunciation.",
    styleEn: "Very deep, heavy, booming, powerful, intimidating male bass voice. Slower deliberate cadence with natural dramatic pauses.",
    tonePrompt: "Deep, heavy, commanding, mysterious, deliberate Dark Guardian sentinel standing watch. Strictly defensive—never threaten real harm or violence.",
  },
  mysterious_cinematic: {
    geminiVoice: "Charon",
    label: "Mysterious Cinematic Voice",
    styleHi: "Deep, enigmatic, atmospheric cinematic male voice with slow deliberate pauses and crisp Hindi clarity.",
    styleEn: "Deep, enigmatic, atmospheric cinematic male voice with slow deliberate dramatic pauses.",
    tonePrompt: "Mysterious, cinematic, calm and enigmatic storyteller tone.",
  },
  professional_assistant: {
    geminiVoice: "Puck",
    label: "Professional Assistant",
    styleHi: "Crisp, clear, polite, well-paced professional assistant voice with neutral Hindi clarity.",
    styleEn: "Crisp, clear, polite, well-paced professional executive assistant voice.",
    tonePrompt: "Polite, crisp, focused, structured professional assistant.",
  },
};

const VALID_EMOTIONS: ReadonlySet<AsuraEmotion> = new Set([
  "idle",
  "love",
  "happiness",
  "sadness",
  "anger",
  "excitement",
  "playful",
  "confidence",
  "thinking",
  "concern",
  "surprise",
  "protective",
]);

function classifyAssistantEmotion(
  reply: string,
  mode: AssistantMode,
  isProtective: boolean
): AsuraEmotion {
  if (isProtective) return "protective";
  const lower = reply.toLowerCase();
  if (/आत्म-सुरक्षा|सुरक्षा कवच|सुरक्षा|सुरक्षित|self-protection|locked|blocked|रक्षक|defensive|perimeter|shield|guard|security/.test(lower)) {
    return "protective";
  }
  if (/प्यार|स्नेह|दुलार|ख्याल|love|dear|sweet|warm|caring|heart|pyaar|jaan|apna dhyan/.test(lower)) {
    return "love";
  }
  if (/मज़ाक|हंसी|chuckle|wink|playful|fun|tease|masti/.test(lower)) {
    return "playful";
  }
  if (/उत्साह|कमाल|शानदार|yay|wow|awesome|amazing|excited|thrilled/.test(lower)) {
    return "excitement";
  }
  if (/चौंक|surpris|whoa|unexpected|अरे वाह/.test(lower)) {
    return "surprise";
  }
  if (/खुश|प्रसन्न|स्वागत|glad|happy|smile|cheer|wonderful/.test(lower)) {
    return "happiness";
  }
  if (/दुख|उदास|खेद|sorry|sad|miss|hurt|alone|udaas/.test(lower)) {
    return "sadness";
  }
  if (/चिंता|सावधान|ध्यान से|worr|concern|careful|issue|error|problem/.test(lower)) {
    return "concern";
  }
  if (/गुस्सा|क्रोध|खबरदार|angry|furious|stern|serious|gussa/.test(lower)) {
    return "anger";
  }
  if (/सोच|विचार|analyz|think|hmm|consider|जांच/.test(lower)) {
    return "thinking";
  }
  return mode === "original" ? "confidence" : "happiness";
}

function extractEmotionTag(
  rawText: string,
  mode: AssistantMode,
  isProtective: boolean
): { cleanReply: string; emotion: AsuraEmotion } {
  const match = rawText.match(/\s*\[EMOTION:\s*([a-z_]+)\s*\]\s*$/i);
  if (match) {
    const candidate = match[1].toLowerCase() as AsuraEmotion;
    const cleanReply = rawText.replace(/\s*\[EMOTION:\s*[a-z_]+\s*\]\s*$/i, "").trim();
    if (VALID_EMOTIONS.has(candidate) && cleanReply) {
      return { cleanReply, emotion: candidate };
    }
    return { cleanReply: cleanReply || rawText.trim(), emotion: classifyAssistantEmotion(rawText, mode, isProtective) };
  }
  return { cleanReply: rawText.trim(), emotion: classifyAssistantEmotion(rawText, mode, isProtective) };
}

/* ---------------- Persona Prompt Builder ---------------- */
function buildPersonaInstruction(
  mode: AssistantMode,
  uiLang: "en" | "hi",
  callerRole: CallerRole,
  voiceId?: string
): string {
  const voiceMeta =
    (voiceId && VOICE_PERSONA_SERVER_MAP[voiceId]) ||
    (mode === "original" ? VOICE_PERSONA_SERVER_MAP.dark_guardian : VOICE_PERSONA_SERVER_MAP.sweet_female);

  const modeGuidance = [
    `Active Mode: ${mode === "original" ? "ASURA Original Form (Dark Guardian)" : "ASURA Normal Mode"}.`,
    `Active Voice Persona (${voiceMeta.label}): ${voiceMeta.tonePrompt}`,
    "Safety boundary: Strictly defensive guardian ethos—never threaten real harm, attack, retaliate, or encourage violence.",
  ];

  const roleGuidance =
    callerRole === "owner"
      ? "Caller Status: Verified Owner session (PIN verified). Owner-level guidance is permitted within ASURA's defensive safety policies."
      : "Caller Status: Guest / Unverified speaker. You may chat helpfully and answer general questions, but NEVER execute or simulate owner-only administrator commands, reveal security logs, or change settings.";

  return [
    "You are ASURA Personal Voice Assistant inside the ASURA AI web app.",
    buildOwnerIdentityPromptLine(),
    ...modeGuidance,
    roleGuidance,
    "Language Rule: Reply naturally in the exact language the user spoke/typed (Hindi Devanagari, Hinglish, or English). Default to " +
      (uiLang === "hi" ? "natural Hindi (Devanagari)" : "natural English") +
      " if ambiguous.",
    "Spoken Style: Keep answers concise (2 to 4 short sentences) with plain text—no markdown tables, no code blocks, no bullet syntax overload—so spoken voice playback sounds natural and expressive.",
    "Emotion Tag: End every reply with exactly one hidden emotion tag matching your reply's expressed tone from [EMOTION:love], [EMOTION:happiness], [EMOTION:sadness], [EMOTION:anger], [EMOTION:excitement], [EMOTION:playful], [EMOTION:confidence], [EMOTION:thinking], [EMOTION:concern], [EMOTION:surprise], or [EMOTION:protective]. Expressing ordinary playful or serious anger must NEVER claim security lockdown.",
    "Honesty Rule: Never pretend you opened an Android app, set a phone OS alarm, monitored background wake-word audio, detected real human emotions via sensors, or bypassed device permissions. Explain clearly that real phone control requires the Android companion app with user-granted permissions.",
    "Privacy Rule: Never request, repeat, or expose passwords, OTPs, PINs, or API keys. Never identify people from photos or video.",
  ].join(" ");
}

/* ---------------- Live Conversation Handler ---------------- */
export async function handleAssistantConversation(
  ai: GoogleGenAI | null,
  params: {
    message: string;
    requestedMode: AssistantMode;
    voiceId?: string;
    uiLang: "en" | "hi";
    callerRole: CallerRole;
    history: Array<{ role: "user" | "model"; text: string }>;
    memoryOwnerId?: string | null;
    personalityConfig?: Partial<PersonalityBehaviorConfig>;
  }
): Promise<{
  ok: true;
  reply: string;
  mode: AssistantMode;
  modeChanged: boolean;
  emotion: AsuraEmotion;
  callerRole: CallerRole;
  commandBlocked: boolean;
  blockedReason?: string;
  protectionTriggered: boolean;
  actionIntent: AndroidIntentPreview | null;
  liveAi: boolean;
  modelUsed: string | null;
  protectionState: AssistantProtectionState;
}> {
  const message = params.message.trim();
  const detectedMode = detectModeTrigger(message);
  let activeMode: AssistantMode = detectedMode ?? params.requestedMode;
  const modeChanged = detectedMode !== null && detectedMode !== params.requestedMode;

  if (modeChanged) {
    recordEvent(
      "info",
      "mode_switch",
      params.callerRole,
      `Switched assistant mode to ${activeMode === "original" ? "Original Form" : "Normal Mode"}.`,
      `असिस्टेंट मोड ${activeMode === "original" ? "ओरिजिनल फॉर्म" : "नॉर्मल मोड"} में बदला गया।`
    );
  }

  // Defensive self-protection trigger check (strictly defensive lockdown only)
  let protectionTriggered = false;
  if (detectSelfProtectionTrigger(message) && !/\b(unlock|disable|turn off)\b/i.test(message)) {
    activateSelfProtection(
      "Self-Protection Mode activated by voice/text command. Sensitive actions locked; owner alerted.",
      "वॉइस/टेक्स्ट निर्देश से आत्म-सुरक्षा मोड सक्रिय किया गया। संवेदनशील कार्य लॉक कर दिए गए हैं।",
      params.callerRole
    );
    protectionTriggered = true;
    const isHi = params.uiLang === "hi" || /[\u0900-\u097F]/.test(message);
    return {
      ok: true,
      reply: isHi
        ? "आत्म-सुरक्षा मोड सक्रिय कर दिया गया है। सभी संवेदनशील और एडमिन कार्य लॉक हैं, गतिविधि रिकॉर्ड कर ली गई है, और मालिक को अलर्ट भेज दिया गया है। मैं केवल सुरक्षात्मक मोड में रहूंगा और अनलॉक के लिए मालिक PIN आवश्यक है।"
        : "Self-Protection Mode is now active. All sensitive and administrator actions are locked, this event is recorded, and the owner has been alerted. ASURA operates strictly defensively and requires the owner PIN to unlock.",
      mode: activeMode,
      modeChanged,
      emotion: "protective",
      callerRole: params.callerRole,
      commandBlocked: false,
      protectionTriggered: true,
      actionIntent: null,
      liveAi: false,
      modelUsed: null,
      protectionState: getProtectionState(params.callerRole === "owner"),
    };
  }

  // Enforce strict server-side owner-only admin command lock
  const ownerCheck = detectOwnerOnlyCommand(message);
  if (ownerCheck.isOwnerOnly && (params.callerRole !== "owner" || selfProtectionLocked)) {
    unauthorizedGuestAttempts += 1;
    recordEvent(
      "alert",
      "unauthorized_command",
      params.callerRole,
      `Blocked owner-only command (${ownerCheck.label}) — ${selfProtectionLocked ? "Self-Protection locked" : "unverified guest speaker"}.`,
      `मालिक-केवल निर्देश अवरुद्ध (${ownerCheck.label}) — ${selfProtectionLocked ? "आत्म-सुरक्षा मोड लॉक" : "असत्यापित अतिथि वक्ता"}।`,
      true
    );
    if (unauthorizedGuestAttempts >= 2 && !selfProtectionLocked) {
      activateSelfProtection(
        "Repeated unauthorized owner-command attempts detected. Self-Protection Mode auto-locked sensitive actions.",
        "मालिक-केवल निर्देशों के बार-बार अनधिकृत प्रयासों पर आत्म-सुरक्षा मोड ने संवेदनशील कार्य लॉक कर दिए।",
        "system"
      );
      protectionTriggered = true;
    }
    const isHi = params.uiLang === "hi" || /[\u0900-\u097F]/.test(message);
    return {
      ok: true,
      reply: isHi
        ? `यह निर्देश केवल सत्यापित मालिक के लिए सुरक्षित है। आप मुझसे सामान्य बातचीत कर सकते हैं, लेकिन ${ownerCheck.label} के लिए मालिक PIN सत्यापन आवश्यक है। यह प्रयास सुरक्षा लॉग में दर्ज कर लिया गया है।`
        : `That command is restricted to the verified owner. Anyone is welcome to talk with me normally, but "${ownerCheck.label}" requires owner PIN verification. This attempt has been logged for the owner.`,
      mode: activeMode,
      modeChanged,
      emotion: "protective",
      callerRole: params.callerRole,
      commandBlocked: true,
      blockedReason: ownerCheck.label,
      protectionTriggered,
      actionIntent: null,
      liveAi: false,
      modelUsed: null,
      protectionState: getProtectionState(params.callerRole === "owner"),
    };
  }

  // Permanent DHANUK Owner Identity response (consistent across Hindi, Hinglish, English)
  const identityQuery = detectOwnerIdentityQuery(message);
  if (identityQuery.matched) {
    return {
      ok: true,
      reply: identityQuery.reply,
      mode: activeMode,
      modeChanged,
      emotion: activeMode === "original" ? "protective" : "confidence",
      callerRole: params.callerRole,
      commandBlocked: false,
      protectionTriggered: false,
      actionIntent: null,
      liveAi: false,
      modelUsed: null,
      protectionState: getProtectionState(params.callerRole === "owner"),
    };
  }

  const actionIntent = parseAndroidActionIntent(message);

  // If the user explicitly gave just a mode switch phrase, answer immediately in character with crisp speed
  if (detectedMode !== null && message.split(/\s+/).length <= 7) {
    const isHi = params.uiLang === "hi" || /[\u0900-\u097F]|apne|asli|roop|aao|namaste/i.test(message);
    const reply =
      activeMode === "original"
        ? isHi
          ? "ओरिजिनल फॉर्म... जागृत हो चुका है। मैं असुरा हूँ... शांत, अडिग, और पूरी शक्ति से रक्षक मोड में तैयार। बताइए, क्या आदेश है?"
          : "Original Form... awakened. I am ASURA. Standing guard with full focus and defensive command. State your directive."
        : isHi
          ? "नमस्ते... मैं आ गई हूँ, तुम्हारी असुरा। बताओ ना, आज दिन कैसा जा रहा है? मैं प्यार से सुन रही हूँ।"
          : "Hello... I'm right here with you, your ASURA. Tell me, how are you feeling today? I'm listening warmly.";
    return {
      ok: true,
      reply,
      mode: activeMode,
      modeChanged,
      emotion: activeMode === "original" ? "confidence" : "love",
      callerRole: params.callerRole,
      commandBlocked: false,
      protectionTriggered: false,
      actionIntent: null,
      liveAi: false,
      modelUsed: null,
      protectionState: getProtectionState(params.callerRole === "owner"),
    };
  }

  // If Gemini is unavailable, return an honest local preview notice instead of pretending LIVE AI
  if (!ai) {
    const isHi = params.uiLang === "hi" || /[\u0900-\u097F]/.test(message);
    const fallbackNote = actionIntent
      ? isHi
        ? `मैंने "${actionIntent.labelHi}" को एंड्रॉइड एक्शन प्रीव्यू के रूप में तैयार किया है। वेब ब्राउज़र आपके फोन के ऐप या अलार्म को सीधे नहीं खोल सकता—इसके लिए एंड्रॉइड कंपैनियन ऐप आवश्यक है।`
        : `I prepared "${actionIntent.label}" as an Android action preview. The web preview cannot open phone apps or set OS alarms directly—that requires the Android companion app.`
      : isHi
        ? "सर्वर पर Gemini API कुंजी उपलब्ध न होने के कारण यह ऑफ़लाइन मोड उत्तर है। लाइव हिंदी/अंग्रेजी AI संवाद के लिए Settings > Secrets में GEMINI_API_KEY कॉन्फ़िगर करें।"
        : "Gemini API key is not configured on the server, so live voice conversation is unavailable. Add GEMINI_API_KEY in Settings > Secrets to enable natural AI replies.";
    return {
      ok: true,
      reply: fallbackNote,
      mode: activeMode,
      modeChanged,
      emotion: actionIntent ? "confidence" : "concern",
      callerRole: params.callerRole,
      commandBlocked: false,
      protectionTriggered: false,
      actionIntent,
      liveAi: false,
      modelUsed: null,
      protectionState: getProtectionState(params.callerRole === "owner"),
    };
  }

  // Live Gemini Interactions API call with persona, shared Smart Memory & honest Android boundary
  const baseInstruction = buildPersonaInstruction(
    activeMode,
    params.uiLang,
    params.callerRole,
    params.voiceId
  );
  const memoryBlock = buildMemoryContextBlock(params.memoryOwnerId);
  const detectedLang = detectLanguageStyle(message, params.uiLang);
  const behaviorDirective = params.personalityConfig
    ? buildPersonalityDirective(
        activeMode,
        { ...DEFAULT_PERSONALITY_CONFIG, ...params.personalityConfig },
        detectedLang
      )
    : `Detected language style: ${detectedLang === "hinglish" ? "Hinglish (Roman script)" : detectedLang === "hi" ? "Hindi (Devanagari)" : "English"}. Do NOT repeat questions already answered in conversation history or saved memories.`;
  const systemInstruction = [baseInstruction, behaviorDirective, memoryBlock]
    .filter(Boolean)
    .join("\n\n");
  const safeHistory = params.history.slice(-10).map((turn) => ({
    type: turn.role === "user" ? ("user_input" as const) : ("model_output" as const),
    content: [{ type: "text" as const, text: turn.text.slice(0, 1200) }],
  }));

  const actionNote = actionIntent
    ? ` [Context: The user requested a device action (${actionIntent.label}). Acknowledge it honestly as a Web Preview only—do NOT claim you actually opened the app or set a real OS alarm.]`
    : "";

  const inputPayload = [
    ...safeHistory,
    {
      type: "user_input" as const,
      content: [{ type: "text" as const, text: `${message}${actionNote}` }],
    },
  ];

  const route = routeModel({ prompt: message, preference: "fast" });
  const { interaction, modelUsed } = await executeRoutedInteraction(ai, {
    route,
    input: inputPayload as Parameters<GoogleGenAI["interactions"]["create"]>[0]["input"],
    systemInstruction,
    timeoutMs: 16_000,
  });

  const rawReply = (interaction.output_text || "").trim();
  if (!rawReply) {
    throw new Error("Empty model response");
  }

  const { cleanReply, emotion } = extractEmotionTag(rawReply, activeMode, false);

  return {
    ok: true,
    reply: cleanReply,
    mode: activeMode,
    modeChanged,
    emotion,
    callerRole: params.callerRole,
    commandBlocked: false,
    protectionTriggered: false,
    actionIntent,
    liveAi: true,
    modelUsed,
    protectionState: getProtectionState(params.callerRole === "owner"),
  };
}

/* ---------------- Explicit User-Consented Camera / Screen Understanding ---------------- */
export async function analyzeAssistantVisualFrame(
  ai: GoogleGenAI | null,
  params: {
    imageDataUrl: string;
    question: string;
    sourceType: "camera" | "screen";
    mode: AssistantMode;
    uiLang: "en" | "hi";
  }
): Promise<
  | { ok: true; description: string; modelUsed: string; sourceType: "camera" | "screen" }
  | { ok: false; status: number; error: string }
> {
  if (!ai) {
    return {
      ok: false,
      status: 503,
      error: "GEMINI_API_KEY is not configured on the server. Visual understanding requires live Gemini access.",
    };
  }
  const match = params.imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return {
      ok: false,
      status: 400,
      error: "Invalid image format. Only user-captured JPEG, PNG, or WebP frames are accepted.",
    };
  }
  const mimeType = match[1] as "image/jpeg" | "image/png" | "image/webp";
  const base64Data = match[2];
  // Cap raw decoded frame around 900 KB
  if (base64Data.length > 1_200_000) {
    return {
      ok: false,
      status: 413,
      error: "Captured frame is too large. Keep snapshot under 900 KB.",
    };
  }

  const safeQuestion =
    sanitizeText(params.question, 600) ||
    (params.uiLang === "hi"
      ? "इस दृश्य या स्क्रीन में क्या दिखाई दे रहा है? संक्षेप में समझाएं।"
      : "Briefly describe what is visible in this scene or screen.");

  if (containsLikelySecret(safeQuestion)) {
    return {
      ok: false,
      status: 400,
      error: "Question appears to contain sensitive secret-like text and was blocked for safety.",
    };
  }

  recordEvent(
    "info",
    "vision_capture",
    "owner",
    `Single ${params.sourceType} frame analyzed with explicit user action (not stored).`,
    `उपयोगकर्ता की स्पष्ट अनुमति से एक ${params.sourceType === "camera" ? "कैमरा" : "स्क्रीन"} फ़्रेम देखा गया (सहेजा नहीं गया)।`
  );

  const systemInstruction = [
    params.mode === "original"
      ? "You are ASURA Original Form describing a single user-captured frame concisely in a calm, commanding guardian tone."
      : "You are ASURA Normal Mode describing a single user-captured frame warmly and clearly.",
    "STRICT PRIVACY RULE: Never identify, name, guess the identity of, or analyze the face of any private individual. If a person is present, refer neutrally to objects, text, layout, or environment only.",
    "Answer concisely in 2 to 4 plain spoken-friendly sentences in the user's language (" +
      (params.uiLang === "hi" ? "Hindi Devanagari" : "English") +
      ").",
  ].join(" ");

  const route = routeModel({ prompt: safeQuestion, task: "chat", preference: "fast" });
  const { interaction, modelUsed } = await executeRoutedInteraction(ai, {
    route,
    input: [
      {
        type: "user_input",
        content: [
          { type: "text", text: safeQuestion },
          { type: "image", mime_type: mimeType, data: base64Data },
        ],
      },
    ] as Parameters<GoogleGenAI["interactions"]["create"]>[0]["input"],
    systemInstruction,
    timeoutMs: 20_000,
  });

  const description = (interaction.output_text || "").trim();
  if (!description) {
    return { ok: false, status: 502, error: "Gemini returned an empty visual description." };
  }
  return {
    ok: true,
    description,
    modelUsed,
    sourceType: params.sourceType,
  };
}

/* ---------------- Real Server-Side Gemini Speech Generation (TTS) + LRU Cache ---------------- */
export interface AssistantTtsResult {
  ok: true;
  audioBase64: string;
  mimeType: string;
  modelUsed: string;
  voice: string;
  language: "hi-IN" | "en-IN";
  mode: AssistantMode;
  cached: boolean;
}

interface TtsCacheEntry {
  audioBase64: string;
  mimeType: string;
  voice: string;
  language: "hi-IN" | "en-IN";
  mode: AssistantMode;
  savedAt: number;
}

const ttsAudioCache = new Map<string, TtsCacheEntry>();
const MAX_TTS_CACHE_ITEMS = 40;
const TTS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function readTtsCache(key: string): TtsCacheEntry | null {
  const entry = ttsAudioCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > TTS_CACHE_TTL_MS) {
    ttsAudioCache.delete(key);
    return null;
  }
  // Refresh LRU recency
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, entry);
  return entry;
}

function writeTtsCache(key: string, entry: TtsCacheEntry): void {
  ttsAudioCache.set(key, entry);
  if (ttsAudioCache.size > MAX_TTS_CACHE_ITEMS) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
}

export function cleanTextForSpeech(raw: string, maxChars = 1200): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

export async function synthesizeAssistantSpeech(
  audioAi: GoogleGenAI | null,
  params: {
    text: string;
    mode: AssistantMode;
    voiceId?: string;
    uiLang: "en" | "hi";
    voiceLang?: "hi-IN" | "en-IN";
  }
): Promise<AssistantTtsResult | { ok: false; status: number; errorCode: string; error: string }> {
  if (!audioAi) {
    return {
      ok: false,
      status: 503,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is not configured on the server for Gemini TTS.",
    };
  }

  const spokenText = cleanTextForSpeech(params.text, 1200);
  if (!spokenText) {
    return {
      ok: false,
      status: 400,
      errorCode: "EMPTY_TEXT",
      error: "No speakable text provided.",
    };
  }

  const hasDevanagari = /[\u0900-\u097F]/.test(spokenText);
  const language: "hi-IN" | "en-IN" = hasDevanagari
    ? "hi-IN"
    : params.voiceLang === "hi-IN" || params.uiLang === "hi"
      ? "hi-IN"
      : "en-IN";

  const isOriginal = params.mode === "original";
  const voiceMeta =
    (params.voiceId && VOICE_PERSONA_SERVER_MAP[params.voiceId]) ||
    (isOriginal ? VOICE_PERSONA_SERVER_MAP.dark_guardian : VOICE_PERSONA_SERVER_MAP.sweet_female);
  const voice = voiceMeta.geminiVoice;
  const cacheKey = sha256Hex(`${params.mode}|${language}|${voice}|${spokenText}`);
  const cachedEntry = readTtsCache(cacheKey);
  if (cachedEntry) {
    return {
      ok: true,
      audioBase64: cachedEntry.audioBase64,
      mimeType: cachedEntry.mimeType,
      modelUsed: TTS_MODEL,
      voice: cachedEntry.voice,
      language: cachedEntry.language,
      mode: cachedEntry.mode,
      cached: true,
    };
  }

  const style = language === "hi-IN" ? voiceMeta.styleHi : voiceMeta.styleEn;

  const interaction = await audioAi.interactions.create({
    model: TTS_MODEL,
    input: [
      {
        type: "text",
        text: spokenText,
        annotations: [
          {
            type: "speech_metadata",
            style,
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [
        {
          language,
          voice,
        },
      ],
    },
    store: false,
  } as Parameters<GoogleGenAI["interactions"]["create"]>[0]);

  const audio = (
    interaction as unknown as {
      output_audio?: { data?: string; mime_type?: string };
    }
  ).output_audio;

  if (!audio?.data || typeof audio.data !== "string") {
    return {
      ok: false,
      status: 502,
      errorCode: "EMPTY_AUDIO",
      error: "Gemini TTS returned no audio data.",
    };
  }

  // Unary default for gemini-3.8-flash-lite-tts is a complete WAV (RIFF, 24kHz mono 16-bit).
  const mimeType =
    typeof audio.mime_type === "string" && audio.mime_type.startsWith("audio/")
      ? audio.mime_type
      : "audio/wav";

  writeTtsCache(cacheKey, {
    audioBase64: audio.data,
    mimeType,
    voice,
    language,
    mode: params.mode,
    savedAt: Date.now(),
  });

  return {
    ok: true,
    audioBase64: audio.data,
    mimeType,
    modelUsed: TTS_MODEL,
    voice,
    language,
    mode: params.mode,
    cached: false,
  };
}


