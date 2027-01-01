export interface PersonalityBehaviorConfig {
  verbosity: "concise" | "balanced" | "detailed";
  warmth: "gentle" | "balanced" | "bold";
  languagePreference: "auto" | "hi" | "en" | "hinglish";
  followUpStyle: "minimal_questions" | "balanced" | "confirm_before_action";
}

export const DEFAULT_PERSONALITY_BEHAVIOR: PersonalityBehaviorConfig = {
  verbosity: "balanced",
  warmth: "balanced",
  languagePreference: "auto",
  followUpStyle: "minimal_questions",
};

const MEMORY_OWNER_KEY = "asura_memory_owner_id_v1";
const BEHAVIOR_STORAGE_KEY = "asura_personality_behavior_v1";

export function getOrCreateMemoryOwnerId(): string {
  if (typeof window === "undefined") return "asura_anon_ssr";
  try {
    const existing = window.localStorage.getItem(MEMORY_OWNER_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    const created = `asura_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
    window.localStorage.setItem(MEMORY_OWNER_KEY, created);
    return created;
  } catch {
    return "asura_session_owner";
  }
}

export function loadPersonalityBehavior(): PersonalityBehaviorConfig {
  if (typeof window === "undefined") return DEFAULT_PERSONALITY_BEHAVIOR;
  try {
    const raw = window.localStorage.getItem(BEHAVIOR_STORAGE_KEY);
    if (!raw) return DEFAULT_PERSONALITY_BEHAVIOR;
    const parsed = JSON.parse(raw) as Partial<PersonalityBehaviorConfig>;
    return {
      verbosity:
        parsed.verbosity === "concise" || parsed.verbosity === "detailed"
          ? parsed.verbosity
          : "balanced",
      warmth:
        parsed.warmth === "gentle" || parsed.warmth === "bold"
          ? parsed.warmth
          : "balanced",
      languagePreference:
        parsed.languagePreference === "hi" ||
        parsed.languagePreference === "en" ||
        parsed.languagePreference === "hinglish"
          ? parsed.languagePreference
          : "auto",
      followUpStyle:
        parsed.followUpStyle === "balanced" || parsed.followUpStyle === "confirm_before_action"
          ? parsed.followUpStyle
          : "minimal_questions",
    };
  } catch {
    return DEFAULT_PERSONALITY_BEHAVIOR;
  }
}

export function savePersonalityBehavior(config: PersonalityBehaviorConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BEHAVIOR_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}
