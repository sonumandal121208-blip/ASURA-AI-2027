import { EMBEDDING_MODEL, PRIMARY_MODEL, REASONING_MODEL, isGeminiConfigured } from "./config.ts";

export type AiTaskType =
  | "chat"
  | "reasoning"
  | "math"
  | "coding"
  | "multilingual"
  | "research"
  | "verification"
  | "security"
  | "embedding";

export type LatencyPreference = "fast" | "balanced" | "deep";

export interface ModelDescriptor {
  id: string;
  provider: "google-gemini" | "openai" | "anthropic";
  label: string;
  configured: boolean;
  costTier: "low" | "medium" | "high";
  latencyTier: "fast" | "medium" | "slow";
  capabilities: AiTaskType[];
  supportsGrounding: boolean;
  supportsEmbeddings: boolean;
  envVarName: string;
}

export interface RouteDecision {
  task: AiTaskType;
  provider: string;
  model: string;
  fallbackModel: string | null;
  thinkingLevel: "minimal" | "low" | "medium";
  costTier: "low" | "medium" | "high";
  reason: string;
  configured: boolean;
  healthFallbackApplied?: boolean;
}

export interface ModelHealthSnapshot {
  model: string;
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  avgLatencyMs: number;
  cooldownActive: boolean;
  lastErrorAt: string | null;
}

interface MutableModelHealth {
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  latencySamples: number[];
  cooldownUntil: number;
  lastErrorAt: string | null;
}

const HEALTH_COOLDOWN_MS = 60_000;
const HEALTH_FAILURE_THRESHOLD = 2;
const modelHealthMap = new Map<string, MutableModelHealth>();

function getOrCreateHealth(model: string): MutableModelHealth {
  let entry = modelHealthMap.get(model);
  if (!entry) {
    entry = {
      successCount: 0,
      failureCount: 0,
      consecutiveFailures: 0,
      latencySamples: [],
      cooldownUntil: 0,
      lastErrorAt: null,
    };
    modelHealthMap.set(model, entry);
  }
  return entry;
}

export function recordModelOutcome(model: string, ok: boolean, latencyMs: number): void {
  const entry = getOrCreateHealth(model);
  if (ok) {
    entry.successCount += 1;
    entry.consecutiveFailures = 0;
    entry.cooldownUntil = 0;
    if (Number.isFinite(latencyMs) && latencyMs >= 0) {
      entry.latencySamples = [...entry.latencySamples.slice(-19), Math.round(latencyMs)];
    }
  } else {
    entry.failureCount += 1;
    entry.consecutiveFailures += 1;
    entry.lastErrorAt = new Date().toISOString();
    if (entry.consecutiveFailures >= HEALTH_FAILURE_THRESHOLD) {
      entry.cooldownUntil = Date.now() + HEALTH_COOLDOWN_MS;
    }
  }
}

export function isModelInCooldown(model: string): boolean {
  const entry = modelHealthMap.get(model);
  if (!entry) return false;
  return Date.now() < entry.cooldownUntil;
}

export function getModelHealthStats(): ModelHealthSnapshot[] {
  const tracked = [PRIMARY_MODEL, REASONING_MODEL];
  return tracked.map((model) => {
    const entry = modelHealthMap.get(model);
    if (!entry) {
      return {
        model,
        successCount: 0,
        failureCount: 0,
        consecutiveFailures: 0,
        avgLatencyMs: 0,
        cooldownActive: false,
        lastErrorAt: null,
      };
    }
    const avg =
      entry.latencySamples.length > 0
        ? Math.round(entry.latencySamples.reduce((sum, v) => sum + v, 0) / entry.latencySamples.length)
        : 0;
    return {
      model,
      successCount: entry.successCount,
      failureCount: entry.failureCount,
      consecutiveFailures: entry.consecutiveFailures,
      avgLatencyMs: avg,
      cooldownActive: Date.now() < entry.cooldownUntil,
      lastErrorAt: entry.lastErrorAt,
    };
  });
}

function applyHealthFallback(decision: RouteDecision): RouteDecision {
  if (
    decision.fallbackModel &&
    isModelInCooldown(decision.model) &&
    !isModelInCooldown(decision.fallbackModel)
  ) {
    return {
      ...decision,
      model: decision.fallbackModel,
      fallbackModel: decision.model,
      healthFallbackApplied: true,
      reason: `${decision.reason} Health router promoted ${decision.fallbackModel} while ${decision.model} is cooling down.`,
    };
  }
  return decision;
}

export function getProviderRegistry(): ModelDescriptor[] {
  const geminiReady = isGeminiConfigured();
  const openaiReady = Boolean(process.env.OPENAI_API_KEY?.trim());
  const anthropicReady = Boolean(process.env.ANTHROPIC_API_KEY?.trim());

  return [
    {
      id: PRIMARY_MODEL,
      provider: "google-gemini",
      label: "Gemini 3.5 Flash Lite",
      configured: geminiReady,
      costTier: "low",
      latencyTier: "fast",
      capabilities: ["chat", "multilingual", "security", "verification", "coding", "research"],
      supportsGrounding: true,
      supportsEmbeddings: false,
      envVarName: "GEMINI_API_KEY",
    },
    {
      id: REASONING_MODEL,
      provider: "google-gemini",
      label: "Gemini Helium",
      configured: geminiReady,
      costTier: "medium",
      latencyTier: "medium",
      capabilities: [
        "reasoning",
        "math",
        "coding",
        "research",
        "verification",
        "multilingual",
        "security",
        "chat",
      ],
      supportsGrounding: true,
      supportsEmbeddings: false,
      envVarName: "GEMINI_API_KEY",
    },
    {
      id: EMBEDDING_MODEL,
      provider: "google-gemini",
      label: "Gemini Embedding 2",
      configured: geminiReady,
      costTier: "low",
      latencyTier: "fast",
      capabilities: ["embedding"],
      supportsGrounding: false,
      supportsEmbeddings: true,
      envVarName: "GEMINI_API_KEY",
    },
    {
      id: "openai-adapter-unconfigured",
      provider: "openai",
      label: "OpenAI (Adapter Ready)",
      configured: openaiReady,
      costTier: "medium",
      latencyTier: "medium",
      capabilities: ["chat", "coding", "reasoning"],
      supportsGrounding: false,
      supportsEmbeddings: false,
      envVarName: "OPENAI_API_KEY",
    },
    {
      id: "anthropic-adapter-unconfigured",
      provider: "anthropic",
      label: "Anthropic (Adapter Ready)",
      configured: anthropicReady,
      costTier: "high",
      latencyTier: "medium",
      capabilities: ["chat", "coding", "reasoning"],
      supportsGrounding: false,
      supportsEmbeddings: false,
      envVarName: "ANTHROPIC_API_KEY",
    },
  ];
}

export function classifyTask(prompt: string, explicitTask?: string): AiTaskType {
  const validTasks = new Set<AiTaskType>([
    "chat",
    "reasoning",
    "math",
    "coding",
    "multilingual",
    "research",
    "verification",
    "security",
    "embedding",
  ]);
  if (explicitTask && validTasks.has(explicitTask as AiTaskType)) {
    return explicitTask as AiTaskType;
  }

  const text = prompt.toLowerCase();
  if (
    /(```|function\s+|class\s+|const\s+|def\s+|typescript|javascript|python|sql|debug|bug|compile|regex|api route|algorithm)/i.test(
      text
    )
  ) {
    return "coding";
  }
  if (
    /(equation|calculate|integral|derivative|matrix|probability|proof|theorem|solve\s+for|\d+\s*[\+\-\*\/\^]\s*\d+)/i.test(
      text
    )
  ) {
    return "math";
  }
  if (/(phishing|malware|vulnerability|owasp|xss|sqli|scam|fraud|cyber|सुरक्षा|धोखाधड़ी|फ़िशिंग)/i.test(text)) {
    return "security";
  }
  if (
    /(latest|today|current|news|recent|2026|price|score|source|citation|verify fact|search web|आज|ताज़ा|नवीनतम)/i.test(
      text
    )
  ) {
    return "research";
  }
  if (/(verify|fact[- ]check|contradiction|uncertain|double[- ]check)/i.test(text)) {
    return "verification";
  }
  if (/(compare|trade-?off|architect|step[- ]by[- ]step|analyze deeply|why does)/i.test(text)) {
    return "reasoning";
  }
  if (/[\u0900-\u097F\u0980-\u09FF\u0B80-\u0BFF\u0600-\u06FF\u4E00-\u9FFF]/.test(prompt)) {
    return "multilingual";
  }
  return "chat";
}

export function routeModel(options: {
  prompt: string;
  task?: string;
  preference?: LatencyPreference;
}): RouteDecision {
  const task = classifyTask(options.prompt, options.task);
  const preference = options.preference ?? "balanced";
  const geminiReady = isGeminiConfigured();

  if (task === "embedding") {
    return {
      task,
      provider: "google-gemini",
      model: EMBEDDING_MODEL,
      fallbackModel: null,
      thinkingLevel: "minimal",
      costTier: "low",
      reason: "Dedicated multimodal embedding model selected for vector search.",
      configured: geminiReady,
    };
  }

  // Deep/complex tasks route to gemini-helium when user asks for deep/balanced quality;
  // fast chat and routine tasks stay on gemini-3.5-flash-lite to keep latency low.
  const prefersReasoning =
    preference === "deep" ||
    (preference === "balanced" && (task === "reasoning" || task === "math"));

  if (prefersReasoning) {
    return applyHealthFallback({
      task,
      provider: "google-gemini",
      model: REASONING_MODEL,
      fallbackModel: PRIMARY_MODEL,
      thinkingLevel: preference === "deep" ? "medium" : "low",
      costTier: "medium",
      reason: `Task "${task}" with "${preference}" preference routed to reasoning model with fast fallback.`,
      configured: geminiReady,
    });
  }

  return applyHealthFallback({
    task,
    provider: "google-gemini",
    model: PRIMARY_MODEL,
    fallbackModel: REASONING_MODEL,
    thinkingLevel: task === "coding" || task === "verification" ? "low" : "minimal",
    costTier: "low",
    reason: `Task "${task}" routed to low-latency primary model (${PRIMARY_MODEL}) with fallback capability.`,
    configured: geminiReady,
  });
}
