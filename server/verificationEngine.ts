import type { GoogleGenAI } from "@google/genai";
import { executeRoutedInteraction } from "./intelligenceEngine.ts";
import { routeModel } from "./modelRouter.ts";

export interface VerificationReport {
  verdict: "supported" | "mixed" | "uncertain" | "unsupported";
  confidence: number;
  uncertaintyFlags: string[];
  contradictions: string[];
  sourceChecks: Array<{
    claim: string;
    status: "aligned" | "unverified" | "contradicted";
    note: string;
  }>;
  summary: string;
  modelUsed: string;
  latencyMs: number;
}

const VERIFICATION_SCHEMA = {
  type: "object",
  properties: {
    verdict: {
      type: "string",
      description: "One of: supported, mixed, uncertain, unsupported",
    },
    confidence: {
      type: "number",
      description: "Confidence between 0 and 1",
    },
    uncertaintyFlags: {
      type: "array",
      items: { type: "string" },
      description: "Claims that express uncertainty or lack sufficient evidence",
    },
    contradictions: {
      type: "array",
      items: { type: "string" },
      description: "Internal contradictions or conflicts with provided sources",
    },
    sourceChecks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          claim: { type: "string" },
          status: { type: "string", description: "aligned, unverified, or contradicted" },
          note: { type: "string" },
        },
        required: ["claim", "status", "note"],
      },
    },
    summary: {
      type: "string",
      description: "Short plain-language verification summary",
    },
  },
  required: [
    "verdict",
    "confidence",
    "uncertaintyFlags",
    "contradictions",
    "sourceChecks",
    "summary",
  ],
};

export async function verifyAnswer(
  ai: GoogleGenAI,
  options: {
    question: string;
    answer: string;
    sources?: Array<{ title?: string; url?: string; snippet?: string }>;
  }
): Promise<VerificationReport> {
  const sourcesText =
    Array.isArray(options.sources) && options.sources.length > 0
      ? options.sources
          .slice(0, 8)
          .map(
            (s, i) =>
              `[${i + 1}] ${s.title || "Source"} ${s.url ? `(${s.url})` : ""}: ${s.snippet || "URL citation provided"}`
          )
          .join("\n")
      : "No external source snippets were provided.";

  const prompt = [
    "Audit the candidate AI answer against the question and provided sources.",
    "Flag unverified claims, hedging/uncertainty, logical contradictions, and mismatches with sources.",
    "Be honest and strict: if no sources are provided, mark external factual claims as unverified rather than claiming certainty.",
    "",
    `Question:\n${options.question}`,
    "",
    `Candidate Answer:\n${options.answer}`,
    "",
    `Provided Sources:\n${sourcesText}`,
  ].join("\n");

  const route = routeModel({ prompt, task: "verification", preference: "fast" });
  const { interaction, modelUsed, latencyMs } = await executeRoutedInteraction(ai, {
    route,
    input: prompt,
    systemInstruction:
      "You are the ASURA AI Self-Verification Engine. Return strict JSON matching the requested schema.",
    responseFormat: {
      type: "text",
      mime_type: "application/json",
      schema: VERIFICATION_SCHEMA,
    },
  });

  const rawJson = (interaction.output_text || "{}").trim();
  const parsed = JSON.parse(rawJson) as Partial<VerificationReport>;

  const validVerdicts = new Set(["supported", "mixed", "uncertain", "unsupported"]);
  const verdict =
    typeof parsed.verdict === "string" && validVerdicts.has(parsed.verdict)
      ? (parsed.verdict as VerificationReport["verdict"])
      : "uncertain";

  const confidence =
    typeof parsed.confidence === "number"
      ? Math.max(0, Math.min(1, Number(parsed.confidence.toFixed(2))))
      : 0.5;

  return {
    verdict,
    confidence,
    uncertaintyFlags: Array.isArray(parsed.uncertaintyFlags)
      ? parsed.uncertaintyFlags.filter((x): x is string => typeof x === "string").slice(0, 10)
      : [],
    contradictions: Array.isArray(parsed.contradictions)
      ? parsed.contradictions.filter((x): x is string => typeof x === "string").slice(0, 10)
      : [],
    sourceChecks: Array.isArray(parsed.sourceChecks)
      ? parsed.sourceChecks.slice(0, 10).map((c) => ({
          claim: String(c?.claim || ""),
          status:
            c?.status === "aligned" || c?.status === "contradicted" ? c.status : "unverified",
          note: String(c?.note || ""),
        }))
      : [],
    summary: typeof parsed.summary === "string" ? parsed.summary : "Verification completed.",
    modelUsed,
    latencyMs,
  };
}
