import { GoogleGenAI } from "@google/genai";

export const GEMINI_TIMEOUT_MS = 18_000;
export const PRIMARY_MODEL = "gemini-3.5-flash-lite";
export const REASONING_MODEL = "gemini-helium";
export const EMBEDDING_MODEL = "gemini-embedding-2";
export const TTS_MODEL = "gemini-3.8-flash-lite-tts";

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== "MY_GEMINI_API_KEY");
}

export function getGeminiClient(timeoutMs: number = GEMINI_TIMEOUT_MS): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Module-scope v1beta client for speech generation (TTS). SDK >= 3.0 defaults to v1,
// which does not serve gemini-3.8-flash-lite-tts or speech_config/speech_metadata.
let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioApiKey = "";

export function getGeminiAudioClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    cachedAudioAi = null;
    cachedAudioApiKey = "";
    return null;
  }
  if (!cachedAudioAi || cachedAudioApiKey !== apiKey) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        timeout: 22_000,
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedAudioApiKey = apiKey;
  }
  return cachedAudioAi;
}

export interface MappedGeminiError {
  status: number;
  errorCode: string;
  message: string;
}

export function mapGeminiError(err: unknown): MappedGeminiError {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    code?: number;
    name?: string;
  };
  const rawStatus = anyErr?.status || anyErr?.statusCode || anyErr?.code || 0;
  const errName = String(anyErr?.name || "");
  const msg = String(anyErr?.message || "");

  if (
    (rawStatus === 400 &&
      (msg.includes("API_KEY_INVALID") || msg.toLowerCase().includes("api key"))) ||
    rawStatus === 401 ||
    rawStatus === 403 ||
    msg.includes("PERMISSION_DENIED") ||
    msg.includes("API_KEY_INVALID")
  ) {
    return {
      status: rawStatus === 401 ? 401 : 403,
      errorCode: "AUTH_FAILED",
      message:
        "Your Gemini API key appears invalid or lacks permission. Please verify it in Settings > Secrets.",
    };
  }
  if (rawStatus === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      errorCode: "RATE_LIMITED",
      message:
        "Gemini rate limit or quota reached (HTTP 429). Please wait a moment and retry, or check your quota in Settings > Secrets.",
    };
  }
  if (rawStatus === 404 || msg.includes("NOT_FOUND")) {
    return {
      status: 404,
      errorCode: "MODEL_NOT_FOUND",
      message: "The configured Gemini model could not be found right now.",
    };
  }
  if (
    errName === "APIConnectionTimeoutError" ||
    errName === "AbortError" ||
    msg.toLowerCase().includes("timed out")
  ) {
    return {
      status: 504,
      errorCode: "TIMEOUT",
      message: "Gemini took too long to respond (timeout). Please retry in a few seconds.",
    };
  }
  if (rawStatus === 503 || msg.includes("UNAVAILABLE") || msg.includes("high demand")) {
    return {
      status: 503,
      errorCode: "SERVICE_UNAVAILABLE",
      message:
        "Gemini is temporarily experiencing high demand (HTTP 503). Please retry in a moment.",
    };
  }
  if (
    errName === "APIConnectionError" ||
    msg.includes("fetch failed") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED")
  ) {
    return {
      status: 502,
      errorCode: "NETWORK_ERROR",
      message:
        "Network failure while connecting to the Gemini API. Check connectivity and try again.",
    };
  }
  return {
    status:
      typeof rawStatus === "number" && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500,
    errorCode: "GEMINI_API_ERROR",
    message: "Unable to complete the Gemini AI request right now. Please try again.",
  };
}

export function isTransientOverload(err: unknown): boolean {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    name?: string;
    message?: string;
  };
  const status = anyErr?.status || anyErr?.statusCode || 0;
  const name = String(anyErr?.name || "");
  const msg = String(anyErr?.message || "").toLowerCase();
  return (
    status === 503 ||
    name === "APIConnectionTimeoutError" ||
    msg.includes("high demand") ||
    msg.includes("timed out")
  );
}
