import { isTransientOverload } from "./config.ts";
import type { GoogleGenAI } from "@google/genai";
import { recordModelOutcome } from "./modelRouter.ts";
import type { AiTaskType, RouteDecision } from "./modelRouter.ts";
import { buildOwnerIdentityPromptLine } from "./ownerIdentity.ts";

export interface IntelligenceRequest {
  prompt: string;
  task: AiTaskType;
  uiLang: "en" | "hi";
  structured?: boolean;
  contextBlocks?: string[];
  route: RouteDecision;
}

export function buildIntelligenceSystemInstruction(
  task: AiTaskType,
  uiLang: "en" | "hi",
  structured: boolean
): string {
  const base = [
    "You are ASURA AI, a privacy-first, beginner-friendly digital safety and advanced intelligence assistant.",
    buildOwnerIdentityPromptLine(),
    "Language Rule: Detect and respond naturally in the exact language the user writes in (English, Hindi, Hinglish, Bengali, Tamil, Telugu, Marathi, Gujarati, Punjabi, Urdu, Spanish, French, German, Arabic, Japanese, Chinese, or any other major language).",
    `If the user's language is ambiguous, respond in ${uiLang === "hi" ? "Hindi (Devanagari script)" : "English"}.`,
    "Privacy & Honesty Rules: Never ask for, store, or output passwords, OTPs, or API keys. Never claim to identify private individuals from photographs or video. Never invent URLs, citations, or unverified facts—explicitly state uncertainty when unsure.",
  ];

  if (task === "math") {
    base.push(
      "Math Mode: Break down the problem step by step, verify arithmetic at each step, and clearly state the final answer."
    );
  } else if (task === "coding") {
    base.push(
      "Coding Mode: Provide clean, secure, minimal, copy-ready code with concise explanation and edge-case notes."
    );
  } else if (task === "reasoning") {
    base.push(
      "Reasoning Mode: Think carefully through assumptions, analyze trade-offs, and present a clear structured conclusion."
    );
  } else if (task === "security") {
    base.push(
      "Security Mode: Prioritize practical defensive steps suitable for beginners and avoid actionable offensive instructions."
    );
  } else if (task === "research") {
    base.push(
      "Research Mode: Distinguish clearly between grounded retrieved facts and general background knowledge."
    );
  }

  if (structured) {
    base.push("Format the response using concise headings and bullet points.");
  }

  return base.join(" ");
}

export async function executeRoutedInteraction(
  ai: GoogleGenAI,
  options: {
    route: RouteDecision;
    input: Parameters<GoogleGenAI["interactions"]["create"]>[0]["input"];
    systemInstruction?: string;
    tools?: Parameters<GoogleGenAI["interactions"]["create"]>[0]["tools"];
    responseFormat?: Parameters<GoogleGenAI["interactions"]["create"]>[0]["response_format"];
    timeoutMs?: number;
  }
) {
  const timeout = options.timeoutMs ?? 18_000;
  const startedAt = Date.now();

  const callModel = (model: string, maxRetries: number) =>
    ai.interactions.create(
      {
        model,
        input: options.input,
        ...(options.systemInstruction ? { system_instruction: options.systemInstruction } : {}),
        ...(options.tools ? { tools: options.tools } : {}),
        ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
        ...(options.route.thinkingLevel && !options.tools
          ? { generation_config: { thinking_level: options.route.thinkingLevel } }
          : {}),
        store: false,
      },
      { maxRetries, timeout }
    );

  try {
    const interaction = await callModel(options.route.model, 1);
    const latencyMs = Date.now() - startedAt;
    recordModelOutcome(options.route.model, true, latencyMs);
    return {
      interaction,
      modelUsed: options.route.model,
      latencyMs,
      usedFallback: false,
    };
  } catch (err) {
    recordModelOutcome(options.route.model, false, Date.now() - startedAt);
    if (!options.route.fallbackModel || !isTransientOverload(err)) {
      throw err;
    }
    const fallbackStart = Date.now();
    try {
      const interaction = await callModel(options.route.fallbackModel, 0);
      const fallbackLatency = Date.now() - fallbackStart;
      recordModelOutcome(options.route.fallbackModel, true, fallbackLatency);
      return {
        interaction,
        modelUsed: options.route.fallbackModel,
        latencyMs: fallbackLatency,
        usedFallback: true,
      };
    } catch (fallbackErr) {
      recordModelOutcome(options.route.fallbackModel, false, Date.now() - fallbackStart);
      throw fallbackErr;
    }
  }
}
