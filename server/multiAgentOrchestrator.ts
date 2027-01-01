import type { GoogleGenAI } from "@google/genai";
import { AGENT_REGISTRY, runAgent } from "./agentFramework.ts";
import type { AgentActionLog, AgentId } from "./agentFramework.ts";
import { buildIntelligenceSystemInstruction, executeRoutedInteraction } from "./intelligenceEngine.ts";
import { searchKnowledgeBase } from "./knowledgeRag.ts";
import { routeModel } from "./modelRouter.ts";
import type { RouteDecision } from "./modelRouter.ts";
import type { AgentPermission } from "./security.ts";
import { verifyAnswer } from "./verificationEngine.ts";
import type { VerificationReport } from "./verificationEngine.ts";
import { runWorldKnowledgeQuery } from "./worldKnowledge.ts";
import type { WorldSearchProviderChoice } from "./worldKnowledge.ts";

export interface TeamCitation {
  id: string;
  sourceType: "web" | "url_context" | "rag_document";
  title: string;
  url?: string;
  snippet?: string;
  provider?: string;
  score?: number;
}

export interface AgentDelegationRecord {
  agent: AgentId;
  role: string;
  status: "executed" | "skipped" | "error";
  modelUsed: string;
  latencyMs: number;
  permissionsGranted: AgentPermission[];
  actions: AgentActionLog[];
  outputPreview: string;
  error?: string;
}

export interface MultiAgentTeamResult {
  task: string;
  answer: string;
  delegationPlan: AgentId[];
  delegations: AgentDelegationRecord[];
  citations: TeamCitation[];
  verification: VerificationReport | null;
  routingDecisions: RouteDecision[];
  totalLatencyMs: number;
  searchProviderUsed: string | null;
  crossChecked: boolean;
}

const VALID_SPECIALISTS = new Set<AgentId>(["research", "knowledge", "coding", "security"]);

export function planTeamDelegation(
  prompt: string,
  requestedAgents?: unknown,
  options?: { hasUrls?: boolean; hasDocs?: boolean }
): AgentId[] {
  if (Array.isArray(requestedAgents) && requestedAgents.length > 0) {
    const selected: AgentId[] = [];
    for (const item of requestedAgents) {
      if (typeof item === "string" && VALID_SPECIALISTS.has(item as AgentId)) {
        const id = item as AgentId;
        if (!selected.includes(id)) selected.push(id);
      }
    }
    if (selected.length > 0) return selected;
  }

  const text = prompt.toLowerCase();
  const plan: AgentId[] = [];

  const needsResearch =
    Boolean(options?.hasUrls) ||
    /(latest|today|current|recent|news|2026|release|version|compare|vs\.?|price|fact|source|cite|web|search|आज|ताज़ा|नवीनतम)/i.test(
      text
    );
  const needsKnowledge =
    Boolean(options?.hasDocs) &&
    /(doc|document|policy|guide|uploaded|knowledge|rag|internal|our |notes?|manual|file|दस्तावेज़)/i.test(
      text
    );
  const needsCoding =
    /(```|\bcode\b|\bfunction\b|\bclass\b|\bapi route\b|\bendpoint\b|\btypescript\b|\bjavascript\b|\bpython\b|\bsql\b|\bdebug\b|\bbug\b|\bcompile\b|\bimplement\b|\bregex\b|\brefactor\b)/i.test(
      text
    );
  const needsSecurity =
    /(security|secure|safe|vulnerability|owasp|phishing|scam|ssrf|xss|sqli|auth|encrypt|privacy|password|api key|fraud|सुरक्षा|फ़िशिंग)/i.test(
      text
    );

  if (needsResearch) plan.push("research");
  if (needsKnowledge || (options?.hasDocs && !needsResearch && !needsCoding && !needsSecurity)) {
    plan.push("knowledge");
  }
  if (needsCoding) plan.push("coding");
  if (needsSecurity) plan.push("security");

  // Always include at least Research for factual synthesis when nothing else matched
  if (plan.length === 0) {
    plan.push("research");
    if (options?.hasDocs) plan.push("knowledge");
  }

  return plan;
}

export async function runMultiAgentTeam(
  ai: GoogleGenAI,
  options: {
    prompt: string;
    uiLang?: "en" | "hi";
    agents?: unknown;
    urls?: string[];
    provider?: WorldSearchProviderChoice;
    enableVerification?: boolean;
    hasIndexedDocs?: boolean;
  }
): Promise<MultiAgentTeamResult> {
  const startedAt = Date.now();
  const uiLang = options.uiLang === "hi" ? "hi" : "en";
  const prompt = options.prompt.trim();
  const urls = Array.isArray(options.urls) ? options.urls.slice(0, 5) : [];
  const enableVerification = options.enableVerification !== false;

  const specialistPlan = planTeamDelegation(prompt, options.agents, {
    hasUrls: urls.length > 0,
    hasDocs: Boolean(options.hasIndexedDocs),
  });
  const delegationPlan: AgentId[] = enableVerification
    ? [...specialistPlan, "verification"]
    : [...specialistPlan];

  const delegations: AgentDelegationRecord[] = [];
  const citations: TeamCitation[] = [];
  const seenCitationUrls = new Set<string>();
  const routingDecisions: RouteDecision[] = [];
  const evidenceSections: string[] = [];
  let searchProviderUsed: string | null = null;

  // Stage 1: Run independent retrieval specialists (Research + Knowledge) in parallel
  const gatherTasks: Array<Promise<void>> = [];

  if (specialistPlan.includes("research")) {
    gatherTasks.push(
      (async () => {
        const t0 = Date.now();
        try {
          const worldRes = await runWorldKnowledgeQuery(ai, {
            query: prompt,
            urls: urls.length > 0 ? urls : undefined,
            uiLang,
            useWebSearch: true,
            planQueries: true,
            provider: options.provider || "auto",
          });
          searchProviderUsed = worldRes.providerUsed;
          for (const src of worldRes.sources) {
            if (!seenCitationUrls.has(src.url)) {
              seenCitationUrls.add(src.url);
              citations.push({
                id: `CIT-${citations.length + 1}`,
                sourceType: src.provider === "gemini_url_context" ? "url_context" : "web",
                title: src.title || src.url,
                url: src.url,
                snippet: src.snippet,
                provider: src.provider,
              });
            }
          }
          const actions: AgentActionLog[] = [];
          if (worldRes.queryPlan) {
            actions.push({
              tool: "query_planner",
              status: "executed",
              detail: `Planned ${worldRes.queryPlan.subQueries.length} sub-query(ies).`,
              latencyMs: worldRes.queryPlan.latencyMs,
            });
          }
          if (worldRes.quotaNotice) {
            actions.push({
              tool: "fallback_notice",
              status: "skipped",
              detail: worldRes.quotaNotice,
            });
          }
          actions.push({
            tool: worldRes.providerUsed,
            status: "executed",
            detail: `Retrieved ${worldRes.sources.length} cited source(s). ${worldRes.freshnessNote}`,
            latencyMs: worldRes.latencyMs,
          });
          evidenceSections.push(`## Research Agent Findings (${worldRes.providerUsed})\n${worldRes.answer}`);
          delegations.push({
            agent: "research",
            role: AGENT_REGISTRY.research.name,
            status: "executed",
            modelUsed: worldRes.modelUsed,
            latencyMs: Date.now() - t0,
            permissionsGranted: ["web_search", "url_context"],
            actions,
            outputPreview: worldRes.currentFindings.slice(0, 500),
          });
        } catch (err) {
          const anyErr = err as { code?: string; message?: string };
          delegations.push({
            agent: "research",
            role: AGENT_REGISTRY.research.name,
            status: "error",
            modelUsed: "none",
            latencyMs: Date.now() - t0,
            permissionsGranted: ["web_search", "url_context"],
            actions: [
              {
                tool: options.provider || "tavily",
                status: "error",
                detail: String(anyErr?.message || "Live research failed."),
              },
            ],
            outputPreview: "",
            error: String(anyErr?.message || "Live research unavailable."),
          });
        }
      })()
    );
  }

  if (specialistPlan.includes("knowledge")) {
    gatherTasks.push(
      (async () => {
        const t0 = Date.now();
        try {
          const rag = await searchKnowledgeBase(ai, prompt, 5);
          if (rag.results.length === 0) {
            delegations.push({
              agent: "knowledge",
              role: AGENT_REGISTRY.knowledge.name,
              status: "skipped",
              modelUsed: rag.embeddingModel,
              latencyMs: Date.now() - t0,
              permissionsGranted: ["rag_search"],
              actions: [
                {
                  tool: "hybrid_rag_search",
                  status: "skipped",
                  detail: "No documents are currently indexed in the knowledge database.",
                },
              ],
              outputPreview: "No indexed documents available.",
            });
            return;
          }

          const lines = rag.results.map((r) => {
            const citId = `CIT-${citations.length + 1}`;
            citations.push({
              id: citId,
              sourceType: "rag_document",
              title: `${r.title} (${r.sectionHeading}, chunk ${r.chunkIndex + 1})`,
              snippet: r.text.slice(0, 350),
              provider: rag.retrievalMode,
              score: r.score,
            });
            return `[${citId}] ${r.title} · ${r.sectionHeading} (score ${r.score}):\n${r.text}`;
          });

          evidenceSections.push(`## Knowledge Agent Findings (Hybrid RAG)\n${lines.join("\n\n")}`);
          delegations.push({
            agent: "knowledge",
            role: AGENT_REGISTRY.knowledge.name,
            status: "executed",
            modelUsed: rag.embeddingModel,
            latencyMs: Date.now() - t0,
            permissionsGranted: ["rag_search"],
            actions: [
              {
                tool: "hybrid_rag_search",
                status: "executed",
                detail: `Retrieved ${rag.results.length} chunk(s) using semantic + lexical scoring.`,
                latencyMs: Date.now() - t0,
              },
            ],
            outputPreview: rag.results
              .slice(0, 2)
              .map((r) => `${r.title} (${r.sectionHeading}): ${r.text.slice(0, 140)}`)
              .join(" | "),
          });
        } catch (err) {
          const msg = String((err as { message?: string })?.message || "RAG retrieval failed.");
          delegations.push({
            agent: "knowledge",
            role: AGENT_REGISTRY.knowledge.name,
            status: "error",
            modelUsed: "none",
            latencyMs: Date.now() - t0,
            permissionsGranted: ["rag_search"],
            actions: [{ tool: "hybrid_rag_search", status: "error", detail: msg }],
            outputPreview: "",
            error: msg,
          });
        }
      })()
    );
  }

  await Promise.all(gatherTasks);

  // Stage 2: Run delegated specialist reasoning agents (Coding / Security) enriched with Stage 1 context
  const sharedContext = evidenceSections.length > 0 ? evidenceSections.join("\n\n") : "";
  const specialistTasks: Array<Promise<void>> = [];

  for (const specId of ["coding", "security"] as const) {
    if (!specialistPlan.includes(specId)) continue;
    specialistTasks.push(
      (async () => {
        const t0 = Date.now();
        const delegatedPrompt = sharedContext
          ? `${prompt}\n\n--- Context from Collaborating Agents ---\n${sharedContext.slice(0, 4500)}`
          : prompt;
        try {
          const res = await runAgent(ai, {
            agentId: specId,
            prompt: delegatedPrompt,
            uiLang,
            requestedPermissions:
              specId === "security" ? ["security_scan", "rag_search"] : ["rag_search"],
          });
          evidenceSections.push(`## ${AGENT_REGISTRY[specId].name} Output\n${res.answer}`);
          delegations.push({
            agent: specId,
            role: AGENT_REGISTRY[specId].name,
            status: "executed",
            modelUsed: res.modelUsed,
            latencyMs: Date.now() - t0,
            permissionsGranted: res.permissionsGranted,
            actions: res.actions,
            outputPreview: res.answer.slice(0, 500),
          });
        } catch (err) {
          const msg = String((err as { message?: string })?.message || `${specId} agent failed.`);
          delegations.push({
            agent: specId,
            role: AGENT_REGISTRY[specId].name,
            status: "error",
            modelUsed: "none",
            latencyMs: Date.now() - t0,
            permissionsGranted: [],
            actions: [{ tool: specId, status: "error", detail: msg }],
            outputPreview: "",
            error: msg,
          });
        }
      })()
    );
  }

  await Promise.all(specialistTasks);

  // Stage 3: Unified synthesis using intelligent fast-primary model routing with reasoning fallback
  const synthRoute = routeModel({
    prompt,
    task: "reasoning",
    preference: "fast",
  });
  routingDecisions.push(synthRoute);

  const citationManifest =
    citations.length > 0
      ? citations
          .slice(0, 12)
          .map(
            (c) =>
              `[${c.id}] ${c.title}${c.url ? ` (${c.url})` : ""} [${c.sourceType}]`
          )
          .join("\n")
      : "No external web or document citations were retrieved.";

  const synthInput = [
    `User Request:\n${prompt}`,
    "",
    `Available Citations:\n${citationManifest}`,
    "",
    `Delegated Agent Outputs:\n${
      evidenceSections.length > 0
        ? evidenceSections.join("\n\n").slice(0, 9000)
        : "No delegated specialist produced evidence."
    }`,
  ].join("\n");

  const synthInstruction = [
    buildIntelligenceSystemInstruction("reasoning", uiLang, true),
    "You are the ASURA Multi-Agent Coordinator synthesizing outputs from collaborating specialist agents.",
    "Include inline citations like [CIT-1] using ONLY the Available Citations list—never invent URLs or IDs.",
    "Clearly distinguish retrieved current/document facts from general reasoning, and flag any gaps if an agent failed or returned no evidence.",
  ].join(" ");

  const synthResult = await executeRoutedInteraction(ai, {
    route: synthRoute,
    input: synthInput,
    systemInstruction: synthInstruction,
    timeoutMs: 24_000,
  });

  const finalAnswer = (synthResult.interaction.output_text || "").trim();

  // Stage 4: Verification & cross-checking agent audits the synthesized answer against real citations
  let verification: VerificationReport | null = null;
  if (enableVerification && finalAnswer) {
    const vStart = Date.now();
    try {
      verification = await verifyAnswer(ai, {
        question: prompt,
        answer: finalAnswer,
        sources: citations.slice(0, 8).map((c) => ({
          title: c.title,
          url: c.url,
          snippet: c.snippet,
        })),
      });
      delegations.push({
        agent: "verification",
        role: AGENT_REGISTRY.verification.name,
        status: "executed",
        modelUsed: verification.modelUsed,
        latencyMs: Date.now() - vStart,
        permissionsGranted: ["self_verify"],
        actions: [
          {
            tool: "cross_check_verify",
            status: "executed",
            detail: `Verdict: ${verification.verdict} (confidence ${verification.confidence}, ${verification.sourceChecks.length} claim check(s), ${verification.contradictions.length} contradiction(s)).`,
            latencyMs: verification.latencyMs,
          },
        ],
        outputPreview: verification.summary,
      });
    } catch (err) {
      const msg = String((err as { message?: string })?.message || "Verification pass failed.");
      delegations.push({
        agent: "verification",
        role: AGENT_REGISTRY.verification.name,
        status: "error",
        modelUsed: "none",
        latencyMs: Date.now() - vStart,
        permissionsGranted: ["self_verify"],
        actions: [{ tool: "cross_check_verify", status: "error", detail: msg }],
        outputPreview: "",
        error: msg,
      });
    }
  }

  return {
    task: prompt,
    answer: finalAnswer,
    delegationPlan,
    delegations,
    citations,
    verification,
    routingDecisions,
    totalLatencyMs: Date.now() - startedAt,
    searchProviderUsed,
    crossChecked: verification !== null,
  };
}
