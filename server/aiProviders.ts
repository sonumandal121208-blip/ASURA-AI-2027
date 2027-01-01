import type { GoogleGenAI } from "@google/genai";
import {
  PRIMARY_MODEL,
  REASONING_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  mapGeminiError,
} from "./config.ts";
import { executeRoutedInteraction } from "./intelligenceEngine.ts";
import { routeModel } from "./modelRouter.ts";
import type { AiTaskType, LatencyPreference } from "./modelRouter.ts";

export type AiProviderId = "google-gemini" | "openai-compatible" | "anthropic-compatible";

export interface AiTurnMessage {
  role: "user" | "assistant";
  text: string;
}

export interface UnifiedAiRequest {
  prompt: string;
  history?: AiTurnMessage[];
  systemInstruction?: string;
  task?: AiTaskType;
  preference?: LatencyPreference;
  preferredProvider?: AiProviderId | "auto";
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
}

export interface UnifiedAiResponse {
  ok: true;
  text: string;
  provider: AiProviderId;
  modelUsed: string;
  latencyMs: number;
  usedFallback: boolean;
  fallbackNote?: string;
}

export interface AiProviderStatus {
  id: AiProviderId;
  label: string;
  configured: boolean;
  status: "ready" | "not_configured" | "error";
  envVarName: string;
  models: string[];
  supportsJsonSchema: boolean;
  supportsStreaming: boolean;
  supportsTools: boolean;
  note: string;
}

export interface AiProviderAdapter {
  id: AiProviderId;
  getStatus: () => AiProviderStatus;
  generate: (req: UnifiedAiRequest) => Promise<UnifiedAiResponse>;
}

function getEnvTrimmed(name: string): string | null {
  const val = process.env[name]?.trim();
  return val && val.length > 5 ? val : null;
}

function validateAllowedEndpoint(raw: string | undefined, fallback: string, allowedHosts: string[]): string {
  const candidate = (raw || fallback).trim();
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return fallback;
    if (!allowedHosts.includes(parsed.hostname.toLowerCase())) return fallback;
    return parsed.toString();
  } catch {
    return fallback;
  }
}

/* ---------------- Adapter 1: Live Google Gemini (Interactions API) ---------------- */
const geminiAdapter: AiProviderAdapter = {
  id: "google-gemini",
  getStatus: () => {
    const ready = isGeminiConfigured();
    return {
      id: "google-gemini",
      label: "Google Gemini",
      configured: ready,
      status: ready ? "ready" : "not_configured",
      envVarName: "GEMINI_API_KEY",
      models: [PRIMARY_MODEL, REASONING_MODEL],
      supportsJsonSchema: true,
      supportsStreaming: true,
      supportsTools: true,
      note: ready
        ? `Live primary (${PRIMARY_MODEL}) and reasoning (${REASONING_MODEL}) models with automatic cooldown fallback.`
        : "Set GEMINI_API_KEY in server Settings > Secrets to enable live Gemini responses.",
    };
  },
  async generate(req: UnifiedAiRequest): Promise<UnifiedAiResponse> {
    const ai = getGeminiClient(req.timeoutMs ?? 18_000);
    if (!ai) {
      throw Object.assign(new Error("Gemini API key is not configured on the server."), {
        status: 503,
        errorCode: "PROVIDER_NOT_CONFIGURED",
      });
    }
    const route = routeModel({
      prompt: req.prompt,
      task: req.task,
      preference: req.preference ?? "balanced",
    });
    const historyBlocks = (req.history ?? []).slice(-12).map((turn) => ({
      type: turn.role === "user" ? ("user_input" as const) : ("model_output" as const),
      content: [{ type: "text" as const, text: turn.text.slice(0, 1400) }],
    }));
    const inputPayload =
      historyBlocks.length > 0
        ? [
            ...historyBlocks,
            { type: "user_input" as const, content: [{ type: "text" as const, text: req.prompt }] },
          ]
        : req.prompt;

    const { interaction, modelUsed, latencyMs, usedFallback } = await executeRoutedInteraction(ai, {
      route,
      input: inputPayload as Parameters<GoogleGenAI["interactions"]["create"]>[0]["input"],
      systemInstruction: req.systemInstruction,
      responseFormat: req.jsonSchema
        ? {
            type: "text",
            mime_type: "application/json",
            schema: req.jsonSchema,
          }
        : undefined,
      timeoutMs: req.timeoutMs ?? 18_000,
    });

    const text = (interaction.output_text || "").trim();
    if (!text) {
      throw Object.assign(new Error("Model returned an empty response."), {
        status: 502,
        errorCode: "EMPTY_RESPONSE",
      });
    }
    return {
      ok: true,
      text,
      provider: "google-gemini",
      modelUsed,
      latencyMs,
      usedFallback,
      fallbackNote: usedFallback
        ? `Switched automatically to ${modelUsed} while the primary model recovered.`
        : undefined,
    };
  },
};

/* ---------------- Adapter 2: OpenAI-Compatible (Prepared Server Adapter) ---------------- */
const openaiCompatibleAdapter: AiProviderAdapter = {
  id: "openai-compatible",
  getStatus: () => {
    const ready = Boolean(getEnvTrimmed("OPENAI_API_KEY"));
    const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
    return {
      id: "openai-compatible",
      label: "OpenAI-Compatible",
      configured: ready,
      status: ready ? "ready" : "not_configured",
      envVarName: "OPENAI_API_KEY",
      models: [model],
      supportsJsonSchema: true,
      supportsStreaming: false,
      supportsTools: false,
      note: ready
        ? "Server-side OpenAI adapter configured (key stays on server)."
        : "Adapter ready — add OPENAI_API_KEY in server secrets only if you wish to enable it.",
    };
  },
  async generate(req: UnifiedAiRequest): Promise<UnifiedAiResponse> {
    const apiKey = getEnvTrimmed("OPENAI_API_KEY");
    if (!apiKey) {
      throw Object.assign(new Error("OpenAI-compatible provider is not configured on the server."), {
        status: 503,
        errorCode: "PROVIDER_NOT_CONFIGURED",
      });
    }
    const endpoint = validateAllowedEndpoint(
      process.env.OPENAI_BASE_URL,
      "https://api.openai.com/v1/chat/completions",
      ["api.openai.com", "openrouter.ai", "api.groq.com"]
    );
    const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
    if (req.systemInstruction) {
      messages.push({ role: "system", content: req.systemInstruction });
    }
    for (const turn of (req.history ?? []).slice(-12)) {
      messages.push({ role: turn.role, content: turn.text.slice(0, 1400) });
    }
    messages.push({ role: "user", content: req.prompt });

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 18_000);
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          ...(req.jsonSchema ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw Object.assign(new Error(`Upstream OpenAI-compatible provider returned HTTP ${resp.status}.`), {
          status: resp.status === 429 ? 429 : 502,
          errorCode: resp.status === 429 ? "RATE_LIMITED" : "PROVIDER_ERROR",
        });
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = (data.choices?.[0]?.message?.content || "").trim();
      if (!text) {
        throw Object.assign(new Error("Empty response from OpenAI-compatible provider."), {
          status: 502,
          errorCode: "EMPTY_RESPONSE",
        });
      }
      return {
        ok: true,
        text,
        provider: "openai-compatible",
        modelUsed: model,
        latencyMs: Date.now() - startedAt,
        usedFallback: false,
      };
    } finally {
      clearTimeout(timer);
    }
  },
};

/* ---------------- Adapter 3: Anthropic-Compatible (Prepared Server Adapter) ---------------- */
const anthropicCompatibleAdapter: AiProviderAdapter = {
  id: "anthropic-compatible",
  getStatus: () => {
    const ready = Boolean(getEnvTrimmed("ANTHROPIC_API_KEY"));
    const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-sonnet-latest";
    return {
      id: "anthropic-compatible",
      label: "Anthropic-Compatible",
      configured: ready,
      status: ready ? "ready" : "not_configured",
      envVarName: "ANTHROPIC_API_KEY",
      models: [model],
      supportsJsonSchema: false,
      supportsStreaming: false,
      supportsTools: false,
      note: ready
        ? "Server-side Anthropic adapter configured (key stays on server)."
        : "Adapter ready — add ANTHROPIC_API_KEY in server secrets only if you wish to enable it.",
    };
  },
  async generate(req: UnifiedAiRequest): Promise<UnifiedAiResponse> {
    const apiKey = getEnvTrimmed("ANTHROPIC_API_KEY");
    if (!apiKey) {
      throw Object.assign(new Error("Anthropic-compatible provider is not configured on the server."), {
        status: 503,
        errorCode: "PROVIDER_NOT_CONFIGURED",
      });
    }
    const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-sonnet-latest";
    const messages = [
      ...(req.history ?? []).slice(-12).map((t) => ({ role: t.role, content: t.text.slice(0, 1400) })),
      { role: "user" as const, content: req.prompt },
    ];
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 18_000);
    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          ...(req.systemInstruction ? { system: req.systemInstruction } : {}),
          messages,
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw Object.assign(new Error(`Upstream Anthropic provider returned HTTP ${resp.status}.`), {
          status: resp.status === 429 ? 429 : 502,
          errorCode: resp.status === 429 ? "RATE_LIMITED" : "PROVIDER_ERROR",
        });
      }
      const data = (await resp.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (data.content || [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("")
        .trim();
      if (!text) {
        throw Object.assign(new Error("Empty response from Anthropic provider."), {
          status: 502,
          errorCode: "EMPTY_RESPONSE",
        });
      }
      return {
        ok: true,
        text,
        provider: "anthropic-compatible",
        modelUsed: model,
        latencyMs: Date.now() - startedAt,
        usedFallback: false,
      };
    } finally {
      clearTimeout(timer);
    }
  },
};

const ADAPTER_REGISTRY: Record<AiProviderId, AiProviderAdapter> = {
  "google-gemini": geminiAdapter,
  "openai-compatible": openaiCompatibleAdapter,
  "anthropic-compatible": anthropicCompatibleAdapter,
};

export function listAiProviders(): AiProviderStatus[] {
  return [
    geminiAdapter.getStatus(),
    openaiCompatibleAdapter.getStatus(),
    anthropicCompatibleAdapter.getStatus(),
  ];
}

export function getActiveProviderOrder(preferred?: AiProviderId | "auto"): AiProviderAdapter[] {
  const all: AiProviderAdapter[] = [
    geminiAdapter,
    openaiCompatibleAdapter,
    anthropicCompatibleAdapter,
  ];
  const configured = all.filter((a) => a.getStatus().configured);
  if (preferred && preferred !== "auto") {
    const picked = ADAPTER_REGISTRY[preferred];
    if (picked && picked.getStatus().configured) {
      return [picked, ...configured.filter((a) => a.id !== preferred)];
    }
  }
  return configured;
}

export async function generateWithAiProviders(req: UnifiedAiRequest): Promise<UnifiedAiResponse> {
  const order = getActiveProviderOrder(req.preferredProvider);
  if (order.length === 0) {
    throw Object.assign(
      new Error("No AI provider is configured on the server. Add GEMINI_API_KEY in Settings > Secrets."),
      { status: 503, errorCode: "NO_PROVIDER_CONFIGURED" }
    );
  }

  let lastErr: unknown = null;
  for (let i = 0; i < order.length; i++) {
    const adapter = order[i];
    try {
      const result = await adapter.generate(req);
      if (i > 0) {
        return {
          ...result,
          usedFallback: true,
          fallbackNote: `Primary provider was unavailable; responded via ${adapter.getStatus().label}.`,
        };
      }
      return result;
    } catch (err) {
      lastErr = err;
    }
  }

  const mapped = mapGeminiError(lastErr);
  throw Object.assign(new Error(mapped.message), {
    status: mapped.status,
    errorCode: mapped.errorCode,
  });
}
