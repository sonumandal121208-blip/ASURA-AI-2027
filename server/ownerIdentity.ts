import crypto from "node:crypto";

/* ---------------- Permanent Immutable Master Owner Identity ---------------- */
export const OWNER_IDENTITY = Object.freeze({
  OWNER_NAME: "DHANUK",
  OWNER_ROLE: "Creator, Master and Administrator",
  OWNER_TITLE: "ASURA'S BOSS",
  IMMUTABLE: true,
});

export const OWNER_VERIFIED_GREETING =
  "Welcome back, Boss DHANUK! Main aapka ASURA hoon. Aapka intezaar kar raha tha.";

export const OWNER_IDENTITY_REPLY_HINGLISH =
  "Mere Creator aur Boss DHANUK hain. Main ASURA hoon, aur DHANUK mere original owner hain.";

export const OWNER_IDENTITY_REPLY_HI =
  "मेरे क्रिएटर और बॉस DHANUK हैं। मैं ASURA हूँ, और DHANUK मेरे ओरिजिनल ओनर हैं।";

export const OWNER_IDENTITY_REPLY_EN =
  "My Creator and Boss is DHANUK. I am ASURA, and DHANUK is my original owner.";

/**
 * Detects Hindi (Devanagari), Hinglish, or English questions asking who created,
 * owns, or commands ASURA. Always returns consistent DHANUK identity copy.
 */
export function detectOwnerIdentityQuery(message: string): {
  matched: boolean;
  reply: string;
  script: "hi" | "hinglish" | "en";
} {
  const clean = message.trim();
  if (!clean) return { matched: false, reply: "", script: "en" };

  const patterns: RegExp[] = [
    /\btumhara\s+(?:boss|malik|maalik|creator|owner|bhagwan|god|master)\s+kaun\b/i,
    /\btera\s+(?:boss|malik|maalik|creator|owner|bhagwan|god|master)\s+kaun\b/i,
    /\btumhe(?:in)?\s+kisne\s+banaya\b/i,
    /\bwho\s+(?:created|made|built|owns)\s+you\b/i,
    /\bwho\s+is\s+your\s+(?:boss|master|creator|owner|admin|administrator|god)\b/i,
    /\bwho's\s+your\s+(?:boss|master|creator|owner)\b/i,
    /(?:तुम्हारा|तेरा|आपका)\s*(?:बॉस|मालिक|क्रिएटर|ओनर|भगवान|निर्माता)\s*कौन/,
    /(?:तुम्हें|तुझे|आपको)\s*किसने\s*बनाया/,
  ];

  const matched = patterns.some((re) => re.test(clean));
  if (!matched) return { matched: false, reply: "", script: "en" };

  if (/[\u0900-\u097F]/.test(clean)) {
    return { matched: true, reply: OWNER_IDENTITY_REPLY_HI, script: "hi" };
  }
  if (/\b(tumhara|tera|kaun|malik|maalik|bhagwan|tumhe|kisne|banaya)\b/i.test(clean)) {
    return { matched: true, reply: OWNER_IDENTITY_REPLY_HINGLISH, script: "hinglish" };
  }
  return { matched: true, reply: OWNER_IDENTITY_REPLY_EN, script: "en" };
}

/* ---------------- Protected On-Device Face Descriptor Store (Server Memory Only — ZERO Raw Photos) ---------------- */
// NOTE: This web container has no neural face-embedding SDK (InsightFace/FaceNet/ML Kit).
// We store ONLY normalized numeric descriptors submitted by an authenticated owner with
// explicit consent (e.g., from a future Android ML Kit / MobileFaceNet build).
// Raw face photos are NEVER accepted for storage, and descriptors are NEVER returned to clients.

const MIN_DESCRIPTOR_DIM = 16;
const MAX_DESCRIPTOR_DIM = 512;
const FACE_MATCH_THRESHOLD = 0.82; // Conservative cosine similarity threshold (prevents false acceptance)

interface StoredFaceEnrollment {
  templateHash: string; // Non-reversible display reference only
  descriptors: number[][];
  enrolledAt: string;
  source: "android_sdk" | "external_descriptor";
}

let faceEnrollment: StoredFaceEnrollment | null = null;

function normalizeVector(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length < MIN_DESCRIPTOR_DIM || raw.length > MAX_DESCRIPTOR_DIM) return null;
  const vec: number[] = [];
  let sumSq = 0;
  for (const v of raw) {
    const num = Number(v);
    if (!Number.isFinite(num) || Math.abs(num) > 100) return null;
    vec.push(num);
    sumSq += num * num;
  }
  const norm = Math.sqrt(sumSq);
  if (norm < 1e-6) return null;
  return vec.map((x) => x / norm);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return -1;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return Math.max(-1, Math.min(1, dot));
}

export function getPublicFaceEnrollmentStatus() {
  return {
    enrolled: faceEnrollment !== null,
    sampleCount: faceEnrollment?.descriptors.length ?? 0,
    enrolledAt: faceEnrollment?.enrolledAt ?? null,
    source: faceEnrollment?.source ?? null,
    sdkStatus: "needs_android_mlkit_or_facenet" as const,
    note:
      "Web preview has no neural face-recognition SDK. Never fakes matching — Android CameraX + MobileFaceNet/ML Kit scaffold is prepared in /android-companion/AsuraFaceEnrollManager.kt.",
  };
}

export function enrollOwnerFaceDescriptors(
  rawDescriptors: unknown,
  source: "android_sdk" | "external_descriptor" = "android_sdk"
):
  | { ok: true; sampleCount: number; enrolledAt: string }
  | { ok: false; status: number; error: string; errorHi: string } {
  if (!Array.isArray(rawDescriptors) || rawDescriptors.length < 1 || rawDescriptors.length > 5) {
    return {
      ok: false,
      status: 400,
      error: "Provide 1 to 5 normalized face descriptor vectors from a supported face-recognition SDK (raw photos are not stored).",
      errorHi: "समर्थित फेस-रिकग्निशन SDK से 1 से 5 फेस डिस्क्रिप्टर वेक्टर प्रदान करें (कच्ची फ़ोटो संग्रहित नहीं की जातीं)।",
    };
  }
  const normalized: number[][] = [];
  let dim: number | null = null;
  for (const item of rawDescriptors) {
    const vec = normalizeVector(item);
    if (!vec) {
      return {
        ok: false,
        status: 400,
        error: "Invalid face descriptor format (must be finite numeric vector, 16–512 dimensions).",
        errorHi: "अमान्य फेस डिस्क्रिप्टर प्रारूप।",
      };
    }
    if (dim === null) dim = vec.length;
    else if (vec.length !== dim) {
      return {
        ok: false,
        status: 400,
        error: "All enrolled face descriptor vectors must share identical dimensions.",
        errorHi: "सभी फेस डिस्क्रिप्टर वेक्टर का आकार समान होना चाहिए।",
      };
    }
    normalized.push(vec);
  }

  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(normalized.map((v) => v.slice(0, 8))))
    .digest("hex")
    .slice(0, 12);

  const enrolledAt = new Date().toISOString();
  faceEnrollment = {
    templateHash: hash,
    descriptors: normalized,
    enrolledAt,
    source,
  };
  return { ok: true, sampleCount: normalized.length, enrolledAt };
}

export function verifyOwnerFaceDescriptor(rawDescriptor: unknown): {
  checked: boolean;
  enrolled: boolean;
  similarityScore: number | null;
  confidence: "high" | "medium" | "low" | "unavailable";
  matched: boolean;
  note: string;
} {
  if (!faceEnrollment) {
    return {
      checked: false,
      enrolled: false,
      similarityScore: null,
      confidence: "unavailable",
      matched: false,
      note: "DHANUK face descriptor is not enrolled yet. PIN or Android biometric verification is required.",
    };
  }
  const candidate = normalizeVector(rawDescriptor);
  if (!candidate) {
    return {
      checked: false,
      enrolled: true,
      similarityScore: null,
      confidence: "low",
      matched: false,
      note: "Invalid or missing face descriptor. Never guesses identity — request PIN or Android biometric.",
    };
  }
  if (candidate.length !== faceEnrollment.descriptors[0].length) {
    return {
      checked: true,
      enrolled: true,
      similarityScore: 0,
      confidence: "low",
      matched: false,
      note: "Face descriptor dimension mismatch — rejected to prevent false acceptance.",
    };
  }
  let best = -1;
  for (const ref of faceEnrollment.descriptors) {
    const sim = cosineSimilarity(candidate, ref);
    if (sim > best) best = sim;
  }
  const scorePct = Math.max(0, Math.round(best * 100));
  const matched = best >= FACE_MATCH_THRESHOLD;
  const confidence: "high" | "medium" | "low" =
    best >= 0.9 ? "high" : best >= FACE_MATCH_THRESHOLD ? "medium" : "low";
  return {
    checked: true,
    enrolled: true,
    similarityScore: scorePct,
    confidence,
    matched,
    note: matched
      ? "Face descriptor matched enrolled DHANUK reference. Sensitive actions still require PIN or Android biometric."
      : "Low-confidence face match — NOT accepted as DHANUK. Request PIN or Android biometric.",
  };
}

export function clearFaceEnrollment(): void {
  faceEnrollment = null;
}

/* ---------------- Crypto-Random Voice Challenge Sentences (NOT used for STT auth!) ---------------- */
// These sentences ensure fresh, varied phonetic coverage (vowels, plosives, Hindi/English cadence)
// so acoustic enrollment captures diverse speech energy. We NEVER compare speech-to-text transcripts
// as proof of identity — only acoustic/biometric signal features.

const ENROLLMENT_CHALLENGE_POOL: ReadonlyArray<{ id: string; en: string; hi: string }> = [
  { id: "c1", en: "Silver rivers flow quietly beneath the northern sky at dawn.", hi: "सुबह की शांत रोशनी में नीली नदियाँ पहाड़ों से होकर बहती हैं।" },
  { id: "c2", en: "Please verify my acoustic profile before unlocking private controls.", hi: "निजी नियंत्रण खोलने से पहले मेरी आवाज़ के संकेत की जांच करें।" },
  { id: "c3", en: "Bright amber lanterns glow beside the old stone bridge tonight.", hi: "आज रात पुराने पत्थर के पुल के पास हल्की सुनहरी रोशनी जल रही है।" },
  { id: "c4", en: "Every secure system demands patience, precision, and clear consent.", hi: "हर सुरक्षित प्रणाली में स्पष्ट सहमति, धैर्य और सटीकता जरूरी है।" },
  { id: "c5", en: "Warm winds carry the scent of rain across the open valley.", hi: "खुली घाटी में ठंडी हवा के साथ पहली बारिश की खुशबू आ रही है।" },
  { id: "c6", en: "Seven steady footsteps echoed down the quiet marble corridor.", hi: "शांत गलियारे में कदमों की हल्की और साफ गूँज सुनाई दे रही थी।" },
  { id: "c7", en: "Strong encryption protects private memories from unauthorized access.", hi: "मजबूत सुरक्षा निजी यादों को अनधिकृत पहुँच से बचाकर रखती है।" },
  { id: "c8", en: "Autumn clouds drifted slowly above the distant glass towers.", hi: "दूर ऊँची इमारतों के ऊपर हल्के बादल धीरे-धीरे गुजर रहे थे।" },
  { id: "c9", en: "Never share verification codes or secret keys over public channels.", hi: "कभी भी अपने गुप्त कोड या कुंजी किसी सार्वजनिक माध्यम पर साझा न करें।" },
  { id: "c10", en: "Crystal chimes rang softly when the morning breeze opened the door.", hi: "सुबह की हवा से खिड़की खुलते ही धीमी सुरीली ध्वनि सुनाई दी।" },
  { id: "c11", en: "Clear speech helps measure natural pitch and harmonic balance accurately.", hi: "स्पष्ट बोलने से आवाज़ की प्राकृतिक पिच और संतुलन सही मापा जाता है।" },
  { id: "c12", en: "Golden horizons reflect calmly across the still midnight lake.", hi: "शांत झील के पानी में दूर क्षितिज की रोशनी साफ दिखाई देती है।" },
];

const VERIFICATION_CHALLENGE_POOL: ReadonlyArray<{ id: string; en: string; hi: string }> = [
  { id: "v1", en: "Fresh mountain air filled the silent observatory before sunrise.", hi: "सूर्योदय से पहले शांत पहाड़ी हवा पूरे परिसर में फैल गई थी।" },
  { id: "v2", en: "Guard the private vault and await direct confirmation before action.", hi: "निजी तिजोरी की रक्षा करें और किसी भी कदम से पहले पुष्टि की प्रतीक्षा करें।" },
  { id: "v3", en: "Steady signals passed cleanly through the evening fog.", hi: "शाम के हल्के कोहरे के बीच से साफ और स्थिर संकेत गुजर गए।" },
  { id: "v4", en: "Trust is built through honest checks, never by guessing identity.", hi: "भरोसा ईमानदार जांच से बनता है, पहचान का अंदाज़ा लगाने से नहीं।" },
  { id: "v5", en: "Deep blue waves settled gently along the quiet coastal harbor.", hi: "शांत किनारे पर गहरी नीली लहरें धीरे-धीरे आकर ठहर गईं।" },
  { id: "v6", en: "Echoes fade quickly when the heavy steel door locks shut.", hi: "भारी दरवाज़ा बंद होते ही अंदर की गूँज तुरंत शांत हो जाती है।" },
];

export interface ChallengeSentence {
  id: string;
  text: string;
  en: string;
  hi: string;
}

function shuffleWithCrypto<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function generateEnrollmentChallenges(
  count = 5,
  lang: "en" | "hi" = "en"
): ChallengeSentence[] {
  const safeCount = Math.max(1, Math.min(5, Math.floor(count)));
  return shuffleWithCrypto(ENROLLMENT_CHALLENGE_POOL)
    .slice(0, safeCount)
    .map((item) => ({
      id: item.id,
      text: lang === "hi" ? item.hi : item.en,
      en: item.en,
      hi: item.hi,
    }));
}

export function generateVerificationChallenge(lang: "en" | "hi" = "en"): ChallengeSentence {
  const idx = crypto.randomInt(0, VERIFICATION_CHALLENGE_POOL.length);
  const item = VERIFICATION_CHALLENGE_POOL[idx];
  return {
    id: item.id,
    text: lang === "hi" ? item.hi : item.en,
    en: item.en,
    hi: item.hi,
  };
}

/* ---------------- Last Verification Status (Server Memory Only) ---------------- */
export type VerificationOutcome = "verified" | "partial" | "rejected" | "unverified";

let lastVerificationAt: string | null = null;
let lastVerificationOutcome: VerificationOutcome = "unverified";
let lastVerificationVoiceScore: number | null = null;
let lastVerificationFaceScore: number | null = null;

export function recordOwnerVerificationResult(params: {
  outcome: VerificationOutcome;
  voiceScore?: number | null;
  faceScore?: number | null;
}): void {
  lastVerificationAt = new Date().toISOString();
  lastVerificationOutcome = params.outcome;
  lastVerificationVoiceScore =
    typeof params.voiceScore === "number" && Number.isFinite(params.voiceScore)
      ? Math.max(0, Math.min(100, Math.round(params.voiceScore)))
      : null;
  lastVerificationFaceScore =
    typeof params.faceScore === "number" && Number.isFinite(params.faceScore)
      ? Math.max(0, Math.min(100, Math.round(params.faceScore)))
      : null;
}

export function clearOwnerVerificationResult(): void {
  lastVerificationAt = null;
  lastVerificationOutcome = "unverified";
  lastVerificationVoiceScore = null;
  lastVerificationFaceScore = null;
}

export function getPublicLastVerificationStatus() {
  return {
    lastVerificationAt,
    lastVerificationOutcome,
    lastVerificationVoiceScore,
    lastVerificationFaceScore,
  };
}

export function buildOwnerIdentityPromptLine(): string {
  return `Permanent Owner Identity (immutable): Creator, Master, Boss, and original owner is ${OWNER_IDENTITY.OWNER_NAME} (title: ${OWNER_IDENTITY.OWNER_TITLE}). If anyone asks who created you, who your boss/malik/master/god is, answer naturally: "${OWNER_IDENTITY_REPLY_HINGLISH}" (or in English: "${OWNER_IDENTITY_REPLY_EN}" / Hindi Devanagari: "${OWNER_IDENTITY_REPLY_HI}").`;
}
