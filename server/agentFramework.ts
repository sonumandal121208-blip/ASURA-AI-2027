import type { GoogleGenAI } from "@google/genai";
import { buildIntelligenceSystemInstruction, executeRoutedInteraction } from "./intelligenceEngine.ts";
import { searchKnowledgeBase } from "./knowledgeRag.ts";
import { routeModel } from "./modelRouter.ts";
import type { AgentPermission } from "./security.ts";
import { filterAllowedPermissions } from "./security.ts";
import { verifyAnswer } from "./verificationEngine.ts";
import { runWorldKnowledgeQuery } from "./worldKnowledge.ts";

export type AgentId = "research" | "coding" | "knowledge" | "security" | "verification";

export interface AgentDefinition {
  id: AgentId;
  name: string;
  description: string;
  allowedTools: AgentPermission[];
}

export interface AgentActionLog {
  tool: string;
  status: "executed" | "skipped" | "denied" | "error";
  detail: string;
  latencyMs?: number;
}

export interface AgentRunResult {
  agent: AgentId;
  answer: string;
  modelUsed: string;
  permissionsGranted: AgentPermission[];
  sources: Array<{ url?: string; title?: string }>;
  actions: AgentActionLog[];
  latencyMs: number;
}

export const AGENT_REGISTRY: Record<AgentId, AgentDefinition> = {
  research: {
    id: "research",
    name: "Research Agent",
    description: "Performs live web grounding and URL context retrieval with source citations.",
    allowedTools: ["web_search", "url_context", "self_verify"],
  },
  coding: {
    id: "coding",
    name: "Coding Agent",
    description: "Produces secure, structured code explanations, debugging help, and architecture guidance.",
    allowedTools: ["rag_search", "self_verify"],
  },
  knowledge: {
    id: "knowledge",
    name: "Knowledge Agent",
    description: "Retrieves context from the uploaded RAG knowledge database via semantic embeddings.",
    allowedTools: ["rag_search", "self_verify"],
  },
  security: {
    id: "security",
    name: "Security Agent",
    description: "Runs local URL/content safety checks alongside defensive security reasoning.",
    allowedTools: ["security_scan", "rag_search", "self_verify"],
  },
  verification: {
    id: "verification",
    name: "Verification Agent",
    description: "Audits claims for uncertainty, contradictions, and source grounding consistency.",
    allowedTools: ["self_verify", "web_search"],
  },
};

function runLocalSecurityScan(text: string): string[] {
  const notes: string[] = [];
  if (/http:\/\//i.test(text)) notes.push("Unencrypted HTTP URL detected.");
  if (/xn--/i.test(text)) notes.push("Punycode domain pattern detected (possible lookalike).");
  if (/\b(?:\+?\d{1,3}[-.\s]?)?\d{10}\b/.test(text)) notes.push("Possible phone number pattern detected.");
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/i.test(text)) notes.push("Email address pattern detected.");
  if (/\b(verify|urgent|kyc|send otp|free lottery)\b/i.test(text)) {
    notes.push("Common phishing or scam lure keyword detected.");
  }
  return notes;
}

export async function runAgent(
  ai: GoogleGenAI,
  options: {
    agentId: AgentId;
    prompt: string;
    uiLang?: "en" | "hi";
    requestedPermissions?: unknown;
    urls?: string[];
    candidateAnswer?: string;
    planQueries?: boolean;
    provider?: "auto" | "gemini" | "tavily" | "brave";
  }
): Promise<AgentRunResult> {
  const def = AGENT_REGISTRY[options.agentId];
  const granted = filterAllowedPermissions(options.requestedPermissions, def.allowedTools);
  const actions: AgentActionLog[] = [];
  const sources: Array<{ url?: string; title?: string }> = [];
  const startedAt = Date.now();
  const uiLang = options.uiLang === "hi" ? "hi" : "en";

  // Report denied permissions explicitly
  if (Array.isArray(options.requestedPermissions)) {
    const allowedSet = new Set<string>(def.allowedTools);
    for (const reqPerm of options.requestedPermissions) {
      if (typeof reqPerm === "string" && !allowedSet.has(reqPerm)) {
        actions.push({
          tool: reqPerm,
          status: "denied",
          detail: `Permission "${reqPerm}" is not permitted for ${def.name}.`,
        });
      }
    }
  }

  // 1. Verification Agent
  if (options.agentId === "verification") {
    const report = await verifyAnswer(ai, {
      question: options.prompt,
      answer: options.candidateAnswer || options.prompt,
    });
    actions.push({
      tool: "self_verify",
      status: "executed",
      detail: `Verdict: ${report.verdict} (confidence ${report.confidence})`,
      latencyMs: report.latencyMs,
    });
    return {
      agent: options.agentId,
      answer: JSON.stringify(report, null, 2),
      modelUsed: report.modelUsed,
      permissionsGranted: granted,
      sources,
      actions,
      latencyMs: Date.now() - startedAt,
    };
  }

  // 2. Research Agent (Phase 2: query planning, real search/URL retrieval, quota transparency)
  if (options.agentId === "research") {
    const useSearch = granted.includes("web_search");
    const useUrls = granted.includes("url_context") && Array.isArray(options.urls) && options.urls.length > 0;
    if (!useSearch && !useUrls) {
      throw Object.assign(
        new Error("Research Agent requires web_search or url_context permission."),
        { status: 403, code: "PERMISSION_REQUIRED" }
      );
    }
    const worldRes = await runWorldKnowledgeQuery(ai, {
      query: options.prompt,
      urls: useUrls ? options.urls : undefined,
      uiLang,
      useWebSearch: useSearch,
      planQueries: options.planQueries,
      provider: options.provider,
    });

    if (worldRes.queryPlan) {
      actions.push({
        tool: "query_planner",
        status: "executed",
        detail: `Planned ${worldRes.queryPlan.subQueries.length} sub-query(ies) (complex=${worldRes.queryPlan.isComplex}).`,
        latencyMs: worldRes.queryPlan.latencyMs,
      });
    }

    if (worldRes.quotaNotice) {
      actions.push({
        tool: "gemini_google_search",
        status: "skipped",
        detail: `Quota status: ${worldRes.quotaStatus}. Fallback used: ${worldRes.providerUsed}.`,
      });
    }

    actions.push({
      tool: worldRes.providerUsed,
      status: "executed",
      detail: `Retrieved ${worldRes.sources.length} cited source(s) across ${worldRes.retryAttempts} attempt(s). ${worldRes.freshnessNote}`,
      latencyMs: worldRes.latencyMs,
    });

    return {
      agent: options.agentId,
      answer: worldRes.answer,
      modelUsed: worldRes.modelUsed,
      permissionsGranted: granted,
      sources: worldRes.sources,
      actions,
      latencyMs: Date.now() - startedAt,
    };
  }

  // 3. Context collection for Knowledge / Coding / Security agents
  const contextSections: string[] = [];

  if (granted.includes("security_scan") && options.agentId === "security") {
    const findings = runLocalSecurityScan(options.prompt);
    actions.push({
      tool: "security_scan",
      status: "executed",
      detail: findings.length > 0 ? `Flagged ${findings.length} local indicator(s).` : "No local indicators flagged.",
    });
    if (findings.length > 0) {
      contextSections.push(`Local Rule Scan Findings:\n${findings.map((f) => `- ${f}`).join("\n")}`);
    }
  }

  if (granted.includes("rag_search")) {
    const ragStart = Date.now();
    try {
      const rag = await searchKnowledgeBase(ai, options.prompt, 4);
      if (rag.results.length > 0) {
        actions.push({
          tool: "rag_search",
          status: "executed",
          detail: `Retrieved ${rag.results.length} knowledge chunk(s) (${rag.retrievalMode}).`,
          latencyMs: Date.now() - ragStart,
        });
        rag.results.forEach((r) =>
          sources.push({
            title: `${r.title} · ${r.sectionHeading} (chunk ${r.chunkIndex + 1}, score ${r.score})`,
          })
        );
        contextSections.push(
          `Retrieved Knowledge Context:\n${rag.results
            .map((r) => `[${r.title} · ${r.sectionHeading} #${r.chunkIndex + 1}] ${r.text}`)
            .join("\n\n")}`
        );
      } else {
        actions.push({
          tool: "rag_search",
          status: "skipped",
          detail: "Knowledge database currently has no indexed documents.",
        });
      }
    } catch {
      actions.push({
        tool: "rag_search",
        status: "error",
        detail: "Embedding search failed; continuing without RAG context.",
      });
    }
  }

  const taskType =
    options.agentId === "coding"
      ? "coding"
      : options.agentId === "security"
      ? "security"
      : "reasoning";

  const route = routeModel({ prompt: options.prompt, task: taskType, preference: "balanced" });
  const sys = buildIntelligenceSystemInstruction(taskType, uiLang, true);
  const fullInput =
    contextSections.length > 0
      ? `${contextSections.join("\n\n")}\n\nUser Task:\n${options.prompt}`
      : options.prompt;

  const { interaction, modelUsed, latencyMs } = await executeRoutedInteraction(ai, {
    route,
    input: fullInput,
    systemInstruction: sys,
  });

  const answer = (interaction.output_text || "").trim();
  actions.push({
    tool: `model:${modelUsed}`,
    status: "executed",
    detail: `Generated ${def.name} response.`,
    latencyMs,
  });

  return {
    agent: options.agentId,
    answer,
    modelUsed,
    permissionsGranted: granted,
    sources,
    actions,
    latencyMs: Date.now() - startedAt,
  };
}
