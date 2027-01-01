/* ---------------- ASURA Multi-Persona Voice, Appearance, Theme & Emotion Catalog ---------------- */

export type VoicePersonaId =
  | "sweet_female"
  | "friendly_female"
  | "calm_female"
  | "playful_female"
  | "deep_male"
  | "dark_guardian"
  | "mysterious_cinematic"
  | "professional_assistant";

export type AppearanceId =
  | "loving_companion"
  | "dark_guardian"
  | "demon_original"
  | "cybernetic_warrior"
  | "holographic_female"
  | "mysterious_shadow"
  | "royal_cosmic"
  | "futuristic_neon";

export type ThemeId =
  | "sapphire_blush"
  | "crimson_obsidian"
  | "abyss_ember"
  | "cyber_teal"
  | "prism_ice"
  | "violet_shadow"
  | "royal_gold"
  | "neon_graphite";

export type AsuraEmotion =
  | "idle"
  | "love"
  | "happiness"
  | "sadness"
  | "anger"
  | "excitement"
  | "playful"
  | "confidence"
  | "curiosity"
  | "thinking"
  | "concern"
  | "surprise"
  | "protective";

export type GeminiVoiceName =
  | "Kore"
  | "Aoede"
  | "Leda"
  | "Zephyr"
  | "Orus"
  | "Fenrir"
  | "Charon"
  | "Puck";

export interface VoicePersonaPreset {
  id: VoicePersonaId;
  name: string;
  nameHi: string;
  gender: "female" | "male" | "neutral";
  geminiVoice: GeminiVoiceName;
  defaultPitch: number;
  defaultRate: number;
  defaultVolume: number;
  bassBoost: boolean;
  toneHint: string;
  toneHintHi: string;
  modeBinding: "normal" | "original";
}

export interface AppearancePreset {
  id: AppearanceId;
  name: string;
  nameHi: string;
  tagline: string;
  taglineHi: string;
  defaultThemeId: ThemeId;
  defaultVoiceId: VoicePersonaId;
  modeBinding: "normal" | "original";
  primaryHex: string;
  secondaryHex: string;
  eyeHex: string;
  coreBg: string;
  particleClass: string;
}

export interface ThemePreset {
  id: ThemeId;
  name: string;
  nameHi: string;
  swatchA: string;
  swatchB: string;
  shellClass: string;
  headerClass: string;
  stageClass: string;
  transcriptClass: string;
  primaryBtnClass: string;
  accentTextClass: string;
  borderTint: string;
}

export interface EmotionMeta {
  id: AsuraEmotion;
  label: string;
  labelHi: string;
  auraHex: string;
  secondaryAuraHex: string;
  textClass: string;
  description: string;
  descriptionHi: string;
}

export interface SavedPersonaProfile {
  id: string;
  name: string;
  voiceId: VoicePersonaId;
  appearanceId: AppearanceId;
  themeId: ThemeId;
  speechRate: number;
  speechPitch: number;
  speechVolume: number;
  modeBinding: "normal" | "original";
  isBuiltIn?: boolean;
}

export const VOICE_PRESETS: VoicePersonaPreset[] = [
  {
    id: "sweet_female",
    name: "Sweet & Affectionate Female",
    nameHi: "मधुर और स्नेहपूर्ण स्त्री स्वर",
    gender: "female",
    geminiVoice: "Kore",
    defaultPitch: 1.16,
    defaultRate: 0.94,
    defaultVolume: 1.0,
    bassBoost: false,
    toneHint: "Warm, tender, caring intonation with gentle conversational pauses.",
    toneHintHi: "मृदु, स्नेहपूर्ण और अपनापन भरी आवाज़।",
    modeBinding: "normal",
  },
  {
    id: "friendly_female",
    name: "Friendly Female Companion",
    nameHi: "मित्रवत महिला साथी",
    gender: "female",
    geminiVoice: "Aoede",
    defaultPitch: 1.1,
    defaultRate: 1.0,
    defaultVolume: 1.0,
    bassBoost: false,
    toneHint: "Approachable, natural, warm everyday companion voice.",
    toneHintHi: "स्वाभाविक, सहज और दोस्ताना बोलने का अंदाज़।",
    modeBinding: "normal",
  },
  {
    id: "calm_female",
    name: "Calm & Intelligent Female",
    nameHi: "शांत और समझदार स्त्री स्वर",
    gender: "female",
    geminiVoice: "Leda",
    defaultPitch: 1.02,
    defaultRate: 0.92,
    defaultVolume: 0.96,
    bassBoost: false,
    toneHint: "Composed, thoughtful, serene and articulate counselor tone.",
    toneHintHi: "शांत, संतुलित और स्पष्ट विचारशील आवाज़।",
    modeBinding: "normal",
  },
  {
    id: "playful_female",
    name: "Playful & Cheerful Female",
    nameHi: "चंचल और खुशमिजाज़ स्त्री स्वर",
    gender: "female",
    geminiVoice: "Zephyr",
    defaultPitch: 1.22,
    defaultRate: 1.06,
    defaultVolume: 1.0,
    bassBoost: false,
    toneHint: "Bright, lively, cheerful energy with upbeat phrasing.",
    toneHintHi: "उत्साहभरी, हल्की और खुशमिजाज़ आवाज़।",
    modeBinding: "normal",
  },
  {
    id: "deep_male",
    name: "Deep & Powerful Male",
    nameHi: "गहरा और प्रभावशाली पुरुष स्वर",
    gender: "male",
    geminiVoice: "Orus",
    defaultPitch: 0.62,
    defaultRate: 0.86,
    defaultVolume: 1.0,
    bassBoost: true,
    toneHint: "Strong, confident, resonant baritone with firm clarity.",
    toneHintHi: "दमदार, स्पष्ट और गंभीर पुरुष आवाज़।",
    modeBinding: "original",
  },
  {
    id: "dark_guardian",
    name: "Dark Guardian Deep Male",
    nameHi: "डार्क गार्जियन · बहुत भारी पुरुष स्वर",
    gender: "male",
    geminiVoice: "Fenrir",
    defaultPitch: 0.45,
    defaultRate: 0.78,
    defaultVolume: 1.0,
    bassBoost: true,
    toneHint: "Very deep, heavy, booming bass voice with slow dramatic pauses.",
    toneHintHi: "बहुत गहरी, भारी और शक्तिशाली रक्षक आवाज़।",
    modeBinding: "original",
  },
  {
    id: "mysterious_cinematic",
    name: "Mysterious Cinematic Voice",
    nameHi: "रहस्यमयी सिनेमैटिक आवाज़",
    gender: "male",
    geminiVoice: "Charon",
    defaultPitch: 0.56,
    defaultRate: 0.8,
    defaultVolume: 1.0,
    bassBoost: true,
    toneHint: "Enigmatic, atmospheric, measured cinematic delivery.",
    toneHintHi: "धीमी, रहस्यमयी और सिनेमैटिक अंदाज़ वाली आवाज़।",
    modeBinding: "original",
  },
  {
    id: "professional_assistant",
    name: "Professional Assistant",
    nameHi: "प्रोफेशनल असिस्टेंट स्वर",
    gender: "neutral",
    geminiVoice: "Puck",
    defaultPitch: 0.98,
    defaultRate: 1.0,
    defaultVolume: 1.0,
    bassBoost: false,
    toneHint: "Crisp, clear, concise and poised assistant tone.",
    toneHintHi: "साफ़, सटीक और पेशेवर बोलने का अंदाज़।",
    modeBinding: "normal",
  },
];

export const THEMES: ThemePreset[] = [
  {
    id: "sapphire_blush",
    name: "Sapphire & Soft Rose",
    nameHi: "नीलम व गुलाबी आभा",
    swatchA: "#38bdf8",
    swatchB: "#f472b6",
    shellClass: "bg-gradient-to-b from-[#07142a] via-[#060d1f] to-[#040712] border-sky-400/30 shadow-[0_0_52px_rgba(56,189,248,0.10)]",
    headerClass: "border-sky-400/25 bg-gradient-to-r from-[#081b36]/95 via-[#071326]/95 to-[#121029]/95",
    stageClass: "border-sky-400/35 bg-gradient-to-b from-[#091f3d]/95 via-[#061225]/95 to-[#0b0d1f]/95",
    transcriptClass: "border-sky-400/25 bg-[#050f20]/90",
    primaryBtnClass: "bg-gradient-to-r from-cyan-400 to-sky-400 text-[#030914] hover:brightness-110",
    accentTextClass: "text-cyan-300",
    borderTint: "border-sky-400/25",
  },
  {
    id: "crimson_obsidian",
    name: "Crimson Obsidian",
    nameHi: "क्रिमसन ओब्सीडियन",
    swatchA: "#dc2626",
    swatchB: "#f97316",
    shellClass: "bg-gradient-to-b from-[#160407] via-[#0a0204] to-[#040102] border-red-600/40 shadow-[0_0_56px_rgba(220,38,38,0.12)]",
    headerClass: "border-red-600/35 bg-gradient-to-r from-[#1d0509]/95 via-[#110306]/95 to-[#180509]/95",
    stageClass: "border-red-500/45 bg-gradient-to-b from-[#20060a]/95 via-[#0f0306]/95 to-[#060103]/95",
    transcriptClass: "border-red-600/30 bg-[#0d0305]/92",
    primaryBtnClass: "bg-gradient-to-r from-red-700 via-red-600 to-orange-600 text-white hover:brightness-110",
    accentTextClass: "text-orange-300",
    borderTint: "border-red-500/35",
  },
  {
    id: "abyss_ember",
    name: "Abyss & Blood Ember",
    nameHi: "गहरा रक्तिम अंगारा",
    swatchA: "#991b1b",
    swatchB: "#fb7185",
    shellClass: "bg-gradient-to-b from-[#19030b] via-[#0b0205] to-[#040102] border-rose-700/45 shadow-[0_0_56px_rgba(190,18,60,0.14)]",
    headerClass: "border-rose-700/35 bg-gradient-to-r from-[#220510]/95 via-[#120308]/95 to-[#1a050c]/95",
    stageClass: "border-rose-600/45 bg-gradient-to-b from-[#240610]/95 via-[#100208]/95 to-[#060103]/95",
    transcriptClass: "border-rose-700/30 bg-[#0f0307]/92",
    primaryBtnClass: "bg-gradient-to-r from-rose-700 to-red-600 text-white hover:brightness-110",
    accentTextClass: "text-rose-300",
    borderTint: "border-rose-600/35",
  },
  {
    id: "cyber_teal",
    name: "Cybernetic Steel & Teal",
    nameHi: "साइबर स्टील व टील",
    swatchA: "#14b8a6",
    swatchB: "#f59e0b",
    shellClass: "bg-gradient-to-b from-[#06181a] via-[#050d11] to-[#030709] border-teal-400/30 shadow-[0_0_48px_rgba(20,184,166,0.10)]",
    headerClass: "border-teal-400/25 bg-gradient-to-r from-[#071f22]/95 via-[#061216]/95 to-[#0d161b]/95",
    stageClass: "border-teal-400/35 bg-gradient-to-b from-[#082528]/95 via-[#051417]/95 to-[#040a0c]/95",
    transcriptClass: "border-teal-400/25 bg-[#051114]/92",
    primaryBtnClass: "bg-gradient-to-r from-teal-400 to-cyan-400 text-[#031012] hover:brightness-110",
    accentTextClass: "text-teal-300",
    borderTint: "border-teal-400/30",
  },
  {
    id: "prism_ice",
    name: "Hologram Ice & Azure",
    nameHi: "होलोग्राम बर्फ़ व नीला",
    swatchA: "#7dd3fc",
    swatchB: "#a5b4fc",
    shellClass: "bg-gradient-to-b from-[#08162c] via-[#060f20] to-[#040814] border-sky-300/30 shadow-[0_0_48px_rgba(125,211,252,0.10)]",
    headerClass: "border-sky-300/25 bg-gradient-to-r from-[#0b1f3d]/95 via-[#071429]/95 to-[#0c1836]/95",
    stageClass: "border-sky-300/35 bg-gradient-to-b from-[#0c2345]/95 via-[#07152c]/95 to-[#060c1f]/95",
    transcriptClass: "border-sky-300/25 bg-[#061224]/92",
    primaryBtnClass: "bg-gradient-to-r from-sky-300 to-indigo-300 text-[#040b18] hover:brightness-110",
    accentTextClass: "text-sky-200",
    borderTint: "border-sky-300/30",
  },
  {
    id: "violet_shadow",
    name: "Mysterious Shadow Indigo",
    nameHi: "रहस्यमयी छाया नील",
    swatchA: "#818cf8",
    swatchB: "#475569",
    shellClass: "bg-gradient-to-b from-[#0d0b1d] via-[#070611] to-[#030308] border-indigo-400/30 shadow-[0_0_48px_rgba(99,102,241,0.11)]",
    headerClass: "border-indigo-400/25 bg-gradient-to-r from-[#131029]/95 via-[#0b091a]/95 to-[#0f0e22]/95",
    stageClass: "border-indigo-400/35 bg-gradient-to-b from-[#161330]/95 via-[#0b091c]/95 to-[#05040d]/95",
    transcriptClass: "border-indigo-400/25 bg-[#090817]/92",
    primaryBtnClass: "bg-gradient-to-r from-indigo-400 to-slate-200 text-[#060512] hover:brightness-110",
    accentTextClass: "text-indigo-300",
    borderTint: "border-indigo-400/30",
  },
  {
    id: "royal_gold",
    name: "Royal Cosmic Gold",
    nameHi: "रॉयल कॉस्मिक स्वर्ण",
    swatchA: "#fbbf24",
    swatchB: "#3b82f6",
    shellClass: "bg-gradient-to-b from-[#0e1226] via-[#090b19] to-[#04050c] border-amber-400/35 shadow-[0_0_52px_rgba(251,191,36,0.10)]",
    headerClass: "border-amber-400/25 bg-gradient-to-r from-[#161b36]/95 via-[#0e1124]/95 to-[#1b1721]/95",
    stageClass: "border-amber-400/35 bg-gradient-to-b from-[#191f3d]/95 via-[#0f1328]/95 to-[#100d15]/95",
    transcriptClass: "border-amber-400/25 bg-[#0a0d1c]/92",
    primaryBtnClass: "bg-gradient-to-r from-amber-300 to-yellow-400 text-[#120d02] hover:brightness-110",
    accentTextClass: "text-amber-300",
    borderTint: "border-amber-400/30",
  },
  {
    id: "neon_graphite",
    name: "Futuristic Neon Graphite",
    nameHi: "फ्यूचरिस्टिक नियोन ग्रेफाइट",
    swatchA: "#22d3ee",
    swatchB: "#a855f7",
    shellClass: "bg-gradient-to-b from-[#0d0d17] via-[#080810] to-[#040408] border-purple-400/35 shadow-[0_0_52px_rgba(168,85,247,0.11)]",
    headerClass: "border-purple-400/25 bg-gradient-to-r from-[#131224]/95 via-[#0b0b16]/95 to-[#0c1622]/95",
    stageClass: "border-cyan-400/30 bg-gradient-to-b from-[#141226]/95 via-[#0a0b16]/95 to-[#050d14]/95",
    transcriptClass: "border-purple-400/25 bg-[#090914]/92",
    primaryBtnClass: "bg-gradient-to-r from-purple-400 to-cyan-400 text-[#05050b] hover:brightness-110",
    accentTextClass: "text-purple-200",
    borderTint: "border-purple-400/30",
  },
];

export const APPEARANCES: AppearancePreset[] = [
  {
    id: "loving_companion",
    name: "Loving Companion",
    nameHi: "स्नेहपूर्ण साथी",
    tagline: "Warm luminous face with gentle halo",
    taglineHi: "कोमल आभा और मधुर मुस्कान",
    defaultThemeId: "sapphire_blush",
    defaultVoiceId: "sweet_female",
    modeBinding: "normal",
    primaryHex: "#38bdf8",
    secondaryHex: "#f472b6",
    eyeHex: "#e0f2fe",
    coreBg: "radial-gradient(circle at 38% 30%, #e0f2fe 0%, #38bdf8 38%, #1d4ed8 74%, #061026 100%)",
    particleClass: "bg-sky-300/80",
  },
  {
    id: "dark_guardian",
    name: "Dark Guardian",
    nameHi: "डार्क गार्जियन",
    tagline: "Armored sentinel helm with crimson shield rings",
    taglineHi: "कवचधारी रक्षक और क्रिमसन ऊर्जा चक्र",
    defaultThemeId: "crimson_obsidian",
    defaultVoiceId: "dark_guardian",
    modeBinding: "original",
    primaryHex: "#dc2626",
    secondaryHex: "#f97316",
    eyeHex: "#fde68a",
    coreBg: "radial-gradient(circle at 50% 42%, #f97316 0%, #dc2626 32%, #5c0914 70%, #090103 100%)",
    particleClass: "bg-orange-400/85",
  },
  {
    id: "demon_original",
    name: "Demon-Inspired Original Form",
    nameHi: "असुरा ओरिजिनल फॉर्म",
    tagline: "Obsidian horned sigil with blazing ember core",
    taglineHi: "असुरा शृंग और दहकता क्रिमसन केंद्र",
    defaultThemeId: "abyss_ember",
    defaultVoiceId: "dark_guardian",
    modeBinding: "original",
    primaryHex: "#e11d48",
    secondaryHex: "#fb923c",
    eyeHex: "#fef08a",
    coreBg: "radial-gradient(circle at 50% 45%, #fb7185 0%, #be123c 35%, #4c0519 72%, #080103 100%)",
    particleClass: "bg-rose-400/85",
  },
  {
    id: "cybernetic_warrior",
    name: "Cybernetic Warrior",
    nameHi: "साइबरनेटिक योद्धा",
    tagline: "Tactical visor frame with telemetry arcs",
    taglineHi: "टेक्टिकल वाइज़र और ज्यामितीय चक्र",
    defaultThemeId: "cyber_teal",
    defaultVoiceId: "deep_male",
    modeBinding: "original",
    primaryHex: "#14b8a6",
    secondaryHex: "#f59e0b",
    eyeHex: "#5eead4",
    coreBg: "radial-gradient(circle at 50% 38%, #5eead4 0%, #0f766e 40%, #115e59 70%, #041012 100%)",
    particleClass: "bg-teal-300/80",
  },
  {
    id: "holographic_female",
    name: "Holographic Female Assistant",
    nameHi: "होलोग्राफिक महिला असिस्टेंट",
    tagline: "Translucent ice-blue scan halo & graceful eyes",
    taglineHi: "नीली होलोग्राफिक किरणें और सौम्य छवि",
    defaultThemeId: "prism_ice",
    defaultVoiceId: "calm_female",
    modeBinding: "normal",
    primaryHex: "#7dd3fc",
    secondaryHex: "#a5b4fc",
    eyeHex: "#f0f9ff",
    coreBg: "radial-gradient(circle at 42% 32%, #f0f9ff 0%, #7dd3fc 36%, #4f46e5 74%, #060f22 100%)",
    particleClass: "bg-sky-200/80",
  },
  {
    id: "mysterious_shadow",
    name: "Mysterious Shadow Form",
    nameHi: "रहस्यमयी छाया रूप",
    tagline: "Abyssal mist shroud with glowing silver eyes",
    taglineHi: "धुंधली छाया और चमकती रजत आँखें",
    defaultThemeId: "violet_shadow",
    defaultVoiceId: "mysterious_cinematic",
    modeBinding: "original",
    primaryHex: "#818cf8",
    secondaryHex: "#94a3b8",
    eyeHex: "#e2e8f0",
    coreBg: "radial-gradient(circle at 50% 38%, #6366f1 0%, #312e81 42%, #111827 76%, #030308 100%)",
    particleClass: "bg-indigo-300/75",
  },
  {
    id: "royal_cosmic",
    name: "Royal Cosmic Form",
    nameHi: "रॉयल कॉस्मिक रूप",
    tagline: "Golden astral crown with planetary orbital rings",
    taglineHi: "स्वर्ण मुकुट और ब्रह्मांडीय चक्र",
    defaultThemeId: "royal_gold",
    defaultVoiceId: "professional_assistant",
    modeBinding: "normal",
    primaryHex: "#fbbf24",
    secondaryHex: "#60a5fa",
    eyeHex: "#fef3c7",
    coreBg: "radial-gradient(circle at 45% 32%, #fef08a 0%, #d97706 32%, #1e3a8a 72%, #050814 100%)",
    particleClass: "bg-amber-300/85",
  },
  {
    id: "futuristic_neon",
    name: "Futuristic Neon Form",
    nameHi: "फ्यूचरिस्टिक नियोन रूप",
    tagline: "Geometric prism matrix with cyan-violet pulse",
    taglineHi: "आधुनिक प्रिज्म ऊर्जा और बैंगनी-नीली तरंगें",
    defaultThemeId: "neon_graphite",
    defaultVoiceId: "playful_female",
    modeBinding: "normal",
    primaryHex: "#22d3ee",
    secondaryHex: "#c084fc",
    eyeHex: "#f5f3ff",
    coreBg: "radial-gradient(circle at 42% 35%, #e879f9 0%, #7e22ce 38%, #0891b2 74%, #060712 100%)",
    particleClass: "bg-purple-300/80",
  },
];

export const EMOTIONS: Record<AsuraEmotion, EmotionMeta> = {
  idle: {
    id: "idle",
    label: "Calm / Idle",
    labelHi: "शांत / प्रतीक्षा",
    auraHex: "#64748b",
    secondaryAuraHex: "#94a3b8",
    textClass: "text-slate-300",
    description: "Gentle resting state between conversations.",
    descriptionHi: "संवाद के बीच शांत विश्राम अवस्था।",
  },
  love: {
    id: "love",
    label: "Love & Affection",
    labelHi: "प्रेम व स्नेह",
    auraHex: "#f472b6",
    secondaryAuraHex: "#38bdf8",
    textClass: "text-pink-300",
    description: "Warm blue/pink glow with gentle affectionate eyes.",
    descriptionHi: "मधुर नीली-गुलाबी आभा और स्नेहभरे भाव।",
  },
  happiness: {
    id: "happiness",
    label: "Happiness",
    labelHi: "प्रसन्नता",
    auraHex: "#fbbf24",
    secondaryAuraHex: "#22d3ee",
    textClass: "text-amber-300",
    description: "Bright cyan/golden aura and cheerful smiling eyes.",
    descriptionHi: "चमकदार सुनहरी-नीली आभा और प्रसन्न मुस्कान।",
  },
  sadness: {
    id: "sadness",
    label: "Sadness",
    labelHi: "उदासी / सहानुभूति",
    auraHex: "#60a5fa",
    secondaryAuraHex: "#475569",
    textClass: "text-blue-300",
    description: "Soft muted blue glow with empathetic brows.",
    descriptionHi: "हल्की नीली आभा और संवेदनशील भाव।",
  },
  anger: {
    id: "anger",
    label: "Controlled Anger",
    labelHi: "नियंत्रित क्रोध",
    auraHex: "#ef4444",
    secondaryAuraHex: "#f97316",
    textClass: "text-red-300",
    description: "Focused crimson aura (does not trigger security lockdown).",
    descriptionHi: "नियंत्रित लाल आभा (सुरक्षा लॉक नहीं करता)।",
  },
  excitement: {
    id: "excitement",
    label: "Excitement",
    labelHi: "उत्साह",
    auraHex: "#facc15",
    secondaryAuraHex: "#06b6d4",
    textClass: "text-yellow-300",
    description: "Energetic pulsing rings and wide bright eyes.",
    descriptionHi: "तेज़ ऊर्जावान चक्र और खिले भाव।",
  },
  playful: {
    id: "playful",
    label: "Playful",
    labelHi: "चंचलता",
    auraHex: "#e879f9",
    secondaryAuraHex: "#22d3ee",
    textClass: "text-fuchsia-300",
    description: "Cheeky wink and lighthearted shimmer.",
    descriptionHi: "चंचल आँख झपकी और मस्तीभरा भाव।",
  },
  confidence: {
    id: "confidence",
    label: "Confidence",
    labelHi: "आत्मविश्वास",
    auraHex: "#f59e0b",
    secondaryAuraHex: "#38bdf8",
    textClass: "text-amber-200",
    description: "Steady posture, focused gaze and radiant aura.",
    descriptionHi: "स्थिर दृष्टि और दृढ़ आत्मविश्वास।",
  },
  curiosity: {
    id: "curiosity",
    label: "Curiosity",
    labelHi: "जिज्ञासा",
    auraHex: "#38bdf8",
    secondaryAuraHex: "#c084fc",
    textClass: "text-sky-300",
    description: "Inquisitive raised brow and focused scanning glint.",
    descriptionHi: "जिज्ञासा भरी उठी भौंह और खोजती चमक।",
  },
  thinking: {
    id: "thinking",
    label: "Thinking",
    labelHi: "चिंतन / सोच रहा",
    auraHex: "#818cf8",
    secondaryAuraHex: "#22d3ee",
    textClass: "text-indigo-300",
    description: "Rotating holographic analysis rings.",
    descriptionHi: "घूमते होलोग्राफिक चिंतन चक्र।",
  },
  concern: {
    id: "concern",
    label: "Concern",
    labelHi: "चिंता / देखभाल",
    auraHex: "#fb923c",
    secondaryAuraHex: "#64748b",
    textClass: "text-orange-200",
    description: "Attentive worried brows and warm caring glow.",
    descriptionHi: "ध्यानपूर्वक देखभाल और चिंता के भाव।",
  },
  surprise: {
    id: "surprise",
    label: "Surprise",
    labelHi: "आश्चर्य",
    auraHex: "#7dd3fc",
    secondaryAuraHex: "#e0f2fe",
    textClass: "text-sky-200",
    description: "Sudden luminous burst and wide surprised eyes.",
    descriptionHi: "अचानक चमकदार आभा और विस्मय भाव।",
  },
  protective: {
    id: "protective",
    label: "Protective Mode",
    labelHi: "सुरक्षा कवच मोड",
    auraHex: "#ef4444",
    secondaryAuraHex: "#10b981",
    textClass: "text-emerald-300",
    description: "Active hexagonal shield barrier and vigilant stance.",
    descriptionHi: "सक्रिय सुरक्षा कवच और सतर्क रक्षक मुद्रा।",
  },
};

export const EMOTION_LIST: EmotionMeta[] = Object.values(EMOTIONS);

export const DEFAULT_PROFILES: SavedPersonaProfile[] = [
  {
    id: "builtin_normal",
    name: "ASURA Loving Companion",
    voiceId: "sweet_female",
    appearanceId: "loving_companion",
    themeId: "sapphire_blush",
    speechRate: 0.94,
    speechPitch: 1.16,
    speechVolume: 1.0,
    modeBinding: "normal",
    isBuiltIn: true,
  },
  {
    id: "builtin_original",
    name: "ASURA Original Form",
    voiceId: "dark_guardian",
    appearanceId: "demon_original",
    themeId: "crimson_obsidian",
    speechRate: 0.78,
    speechPitch: 0.45,
    speechVolume: 1.0,
    modeBinding: "original",
    isBuiltIn: true,
  },
  {
    id: "builtin_intelligent",
    name: "Intelligent Assistant",
    voiceId: "calm_female",
    appearanceId: "holographic_female",
    themeId: "prism_ice",
    speechRate: 0.98,
    speechPitch: 1.02,
    speechVolume: 1.0,
    modeBinding: "normal",
    isBuiltIn: true,
  },
  {
    id: "builtin_playful",
    name: "Playful Companion",
    voiceId: "playful_female",
    appearanceId: "futuristic_neon",
    themeId: "neon_graphite",
    speechRate: 1.06,
    speechPitch: 1.18,
    speechVolume: 1.0,
    modeBinding: "normal",
    isBuiltIn: true,
  },
  {
    id: "builtin_mysterious",
    name: "Mysterious AI",
    voiceId: "mysterious_cinematic",
    appearanceId: "mysterious_shadow",
    themeId: "violet_shadow",
    speechRate: 0.88,
    speechPitch: 0.84,
    speechVolume: 1.0,
    modeBinding: "normal",
    isBuiltIn: true,
  },
  {
    id: "builtin_cyber",
    name: "Cyber Sentinel",
    voiceId: "deep_male",
    appearanceId: "cybernetic_warrior",
    themeId: "cyber_teal",
    speechRate: 0.86,
    speechPitch: 0.62,
    speechVolume: 1.0,
    modeBinding: "original",
    isBuiltIn: true,
  },
  {
    id: "builtin_royal",
    name: "Professional Assistant",
    voiceId: "professional_assistant",
    appearanceId: "royal_cosmic",
    themeId: "royal_gold",
    speechRate: 1.0,
    speechPitch: 0.98,
    speechVolume: 1.0,
    modeBinding: "normal",
    isBuiltIn: true,
  },
];

export interface EmotionVoiceModifier {
  rateDelta: number;
  pitchDelta: number;
  honestNote: string;
  honestNoteHi: string;
}

/**
 * Bounded numeric rate/pitch nudges applied ONLY where the active speech engine supports them.
 * Does NOT claim neural emotional acting.
 */
export function getEmotionVoiceModifiers(emotion?: AsuraEmotion): EmotionVoiceModifier {
  switch (emotion) {
    case "excitement":
      return { rateDelta: 0.08, pitchDelta: 0.07, honestNote: "Slightly faster/brighter numeric pacing", honestNoteHi: "हल्की तेज़ गति/पिच समायोजन" };
    case "happiness":
    case "playful":
      return { rateDelta: 0.04, pitchDelta: 0.05, honestNote: "Slightly warmer numeric pitch/rate", honestNoteHi: "हल्की मधुर गति/पिच समायोजन" };
    case "love":
      return { rateDelta: -0.05, pitchDelta: 0.03, honestNote: "Gentle slower numeric pacing", honestNoteHi: "धीमी और सौम्य गति समायोजन" };
    case "sadness":
    case "concern":
      return { rateDelta: -0.07, pitchDelta: -0.05, honestNote: "Calm slower/lower numeric pacing", honestNoteHi: "शांत धीमी/गहरी गति समायोजन" };
    case "anger":
    case "protective":
      return { rateDelta: -0.03, pitchDelta: -0.07, honestNote: "Steady deeper numeric pacing (defensive)", honestNoteHi: "स्थिर गहरी गति समायोजन (रक्षात्मक)" };
    case "curiosity":
    case "surprise":
      return { rateDelta: 0.03, pitchDelta: 0.06, honestNote: "Inquisitive slight pitch lift", honestNoteHi: "हल्की पिच वृद्धि (जिज्ञासा)" };
    case "confidence":
      return { rateDelta: -0.02, pitchDelta: -0.03, honestNote: "Balanced steady delivery", honestNoteHi: "संतुलित और स्थिर गति" };
    default:
      return { rateDelta: 0, pitchDelta: 0, honestNote: "Neutral baseline delivery", honestNoteHi: "सामान्य मूल गति" };
  }
}

export function getVoicePreset(id: string | undefined | null): VoicePersonaPreset {
  return VOICE_PRESETS.find((v) => v.id === id) ?? VOICE_PRESETS[0];
}

export function getAppearancePreset(id: string | undefined | null): AppearancePreset {
  return APPEARANCES.find((a) => a.id === id) ?? APPEARANCES[0];
}

export function getThemePreset(id: string | undefined | null): ThemePreset {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function isValidEmotion(val: unknown): val is AsuraEmotion {
  return typeof val === "string" && val in EMOTIONS;
}

/**
 * Lightweight client-side emotion fallback for assistant text (never claims to read user biometrics).
 */
export function inferEmotionFromText(
  text: string,
  mode: "normal" | "original",
  isProtective = false
): AsuraEmotion {
  if (isProtective) return "protective";
  const lower = text.toLowerCase();
  if (/आत्म-सुरक्षा|सुरक्षा कवच|self-protection|locked|blocked|alert|रक्षक|defensive|perimeter|shield|guard/.test(lower)) {
    return "protective";
  }
  if (/प्यार|स्नेह|दुलार|ख्याल|love|dear|sweet|warm|caring|heart|pyaar|jaan|apna dhyan/.test(lower)) {
    return "love";
  }
  if (/मज़ाक|हंसी|chuckle|wink|playful|fun|tease|masti|hehe/.test(lower)) {
    return "playful";
  }
  if (/उत्साह|कमाल|शानदार|yay|wow|awesome|amazing|excited|thrilled|bahut badhiya/.test(lower)) {
    return "excitement";
  }
  if (/अरे वाह|चौंक|surpris|whoa|oh!|sach mein|really\?|unexpected/.test(lower)) {
    return "surprise";
  }
  if (/खुश|प्रसन्न|स्वागत|glad|happy|smile|cheer|wonderful|khush/.test(lower)) {
    return "happiness";
  }
  if (/दुख|उदास|खेद|sorry|sad|miss|hurt|alone|udaas/.test(lower)) {
    return "sadness";
  }
  if (/चिंता|सावधान|ध्यान से|worr|concern|careful|issue|error|problem|thaka/.test(lower)) {
    return "concern";
  }
  if (/गुस्सा|क्रोध|खबरदार|angry|furious|stern|serious|unacceptable|enough|gussa/.test(lower)) {
    return "anger";
  }
  if (/जिज्ञासा|क्यों|कैसे\?|interesting|curious|wonder|tell me more|explore|let'?s see|कैसे काम|what if/.test(lower)) {
    return "curiosity";
  }
  if (/सोच|विचार|analyz|think|hmm|consider|let me check|जांच/.test(lower)) {
    return "thinking";
  }
  if (/निश्चिंत|तैयार|विश्वास|confident|ready|assured|command|tayyar|adi/.test(lower)) {
    return "confidence";
  }
  return mode === "original" ? "confidence" : "happiness";
}

/**
 * Optional, explicitly uncertain heuristic text-cue guess for the user's message (never used for auth).
 */
export function estimateUncertainUserCue(text: string): { label: string; labelHi: string } | null {
  const clean = text.trim().toLowerCase();
  if (!clean) return null;
  if (/happy|great|awesome|thanks|khush|accha|badhiya|shukriya|खुश|अच्छा|बढ़िया|धन्यवाद/.test(clean)) {
    return { label: "Possibly positive text cue (uncertain)", labelHi: "संभवतः सकारात्मक शब्द-संकेत (अनिश्चित)" };
  }
  if (/sad|tired|hurt|stress|udaas|thaka|dukh|उदास|थक|दुख|तनाव/.test(clean)) {
    return { label: "Possibly tired/low text cue (uncertain)", labelHi: "संभवतः थकान/उदासी का संकेत (अनिश्चित)" };
  }
  if (/angry|mad|upset|frustrated|gussa|गुस्सा|नाराज़/.test(clean)) {
    return { label: "Possibly frustrated text cue (uncertain)", labelHi: "संभवतः नाराज़गी का संकेत (अनिश्चित)" };
  }
  if (/love|miss|pyaar|प्यार|स्नेह/.test(clean)) {
    return { label: "Possibly warm/affectionate cue (uncertain)", labelHi: "संभवतः स्नेहपूर्ण शब्द-संकेत (अनिश्चित)" };
  }
  return { label: "Neutral / uncertain text cue", labelHi: "सामान्य / अनिश्चित शब्द-संकेत" };
}

const STORAGE_PROFILES_KEY = "asura_persona_profiles_v1";
const STORAGE_ACTIVE_ID_KEY = "asura_active_persona_id_v1";
const STORAGE_USER_CUE_OPTIN_KEY = "asura_user_cue_optin_v1";

export function loadSavedPersonaProfiles(): SavedPersonaProfile[] {
  if (typeof window === "undefined") return DEFAULT_PROFILES;
  try {
    const raw = window.localStorage.getItem(STORAGE_PROFILES_KEY);
    if (!raw) return DEFAULT_PROFILES;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_PROFILES;
    const custom = parsed
      .filter((item): item is SavedPersonaProfile => {
        if (!item || typeof item !== "object") return false;
        const p = item as Partial<SavedPersonaProfile>;
        return typeof p.id === "string" && typeof p.name === "string" && !p.isBuiltIn;
      })
      .map((p) => ({
        ...p,
        name: p.name.slice(0, 48),
        voiceId: getVoicePreset(p.voiceId).id,
        appearanceId: getAppearancePreset(p.appearanceId).id,
        themeId: getThemePreset(p.themeId).id,
        speechRate: Math.max(0.5, Math.min(1.6, Number(p.speechRate) || 1.0)),
        speechPitch: Math.max(0.4, Math.min(1.6, Number(p.speechPitch) || 1.0)),
        speechVolume: Math.max(0.1, Math.min(1.0, Number(p.speechVolume) || 1.0)),
        modeBinding: p.modeBinding === "original" ? "original" as const : "normal" as const,
        isBuiltIn: false,
      }));
    return [...DEFAULT_PROFILES, ...custom];
  } catch {
    return DEFAULT_PROFILES;
  }
}

export function saveCustomPersonaProfiles(profiles: SavedPersonaProfile[]): void {
  if (typeof window === "undefined") return;
  try {
    const customOnly = profiles.filter((p) => !p.isBuiltIn).slice(0, 20);
    window.localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore storage quota errors
  }
}

export function loadActivePersonaId(): string {
  if (typeof window === "undefined") return "builtin_normal";
  try {
    return window.localStorage.getItem(STORAGE_ACTIVE_ID_KEY) || "builtin_normal";
  } catch {
    return "builtin_normal";
  }
}

export function saveActivePersonaId(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_ACTIVE_ID_KEY, id);
  } catch {
    // ignore
  }
}

export function loadUserEmotionCueOptIn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_USER_CUE_OPTIN_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveUserEmotionCueOptIn(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_USER_CUE_OPTIN_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

const STORAGE_EMOTION_DETECT_KEY = "asura_emotion_detection_enabled_v1";

export function loadEmotionDetectionEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(STORAGE_EMOTION_DETECT_KEY);
    return val === null ? true : val === "true";
  } catch {
    return true;
  }
}

export function saveEmotionDetectionEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_EMOTION_DETECT_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

const STORAGE_VOICE_OVERRIDES_KEY = "asura_manual_voice_overrides_v1";

export function loadManualVoiceOverrides(): Partial<Record<VoicePersonaId, string>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_VOICE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: Partial<Record<VoicePersonaId, string>> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim().length > 0 && v.length <= 240) {
        const presetId = getVoicePreset(k).id;
        clean[presetId] = v.trim();
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveManualVoiceOverride(voiceId: VoicePersonaId, voiceUri: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const current = loadManualVoiceOverrides();
    if (voiceUri && voiceUri.trim()) {
      current[voiceId] = voiceUri.trim().slice(0, 240);
    } else {
      delete current[voiceId];
    }
    window.localStorage.setItem(STORAGE_VOICE_OVERRIDES_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

