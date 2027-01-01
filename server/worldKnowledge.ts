import type { GoogleGenAI } from "@google/genai";
import { PRIMARY_MODEL, isTransientOverload } from "./config.ts";
import {
  TAVILY_DOCS_URL,
  classifyQuotaError,
  getConfiguredAlternativeProviders,
  isBraveConfigured,
  isTavilyConfigured,
  searchWithBrave,
  searchWithTavily,
  withExponentialBackoff,
} from "./searchProviders.ts";
import type { QuotaStatus, WebSearchItem } from "./searchProviders.ts";
import { validateSafePublicUrl } from "./security.ts";

export type WorldSearchProviderChoice = "auto" | "gemini" | "tavily" | "brave";

export interface GroundedSource {
  url: string;
  title?: string;
  snippet?: string;
  publishedAt?: string;
  provider: "gemini_google_search" | "gemini_url_context" | "tavily" | "brave";
}

export interface ResearchQueryPlan {
  originalQuery: string;
  isComplex: boolean;
  needsLiveInfo: boolean;
  reasoning: string;
  subQueries: string[];
  modelUsed: string;
  latencyMs: number;
}

export interface WorldKnowledgeResult {
  answer: string;
  currentFindings: string;
  backgroundKnowledge: string;
  freshnessNote: string;
  sources: GroundedSource[];
  queryPlan?: ResearchQueryPlan;
  providerUsed: string;
  quotaStatus: QuotaStatus;
  quotaNotice?: string;
  retryAttempts: number;
  modelUsed: string;
  latencyMs: number;
  usedLiveSearch: boolean;
  usedUrlContext: boolean;
}

const QUERY_PLAN_SCHEMA = {
  type: "object",
  properties: {
    isComplex: { type: "boolean" },
    needsLiveInfo: { type: "boolean" },
    reasoning: { type: "string" },
    subQueries: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: ["isComplex", "needsLiveInfo", "reasoning", "subQueries"],
  additionalProperties: false,
} as const;

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isLikelyComplexQuery(query: string): boolean {
  const words = query.trim().split(/\s+/).length;
  if (words >= 12) return true;
  return /\b(compare|versus|vs\.?|difference between|timeline|and also|pros and cons|multiple|latest .+ and)\b/i.test(
    query
  );
}

function extractUrlCitations(
  interaction: unknown,
  defaultProvider: "gemini_google_search" | "gemini_url_context"
): GroundedSource[] {
  const seen = new Set<string>();
  const sources: GroundedSource[] = [];
  const steps = (interaction as { steps?: unknown[] })?.steps;
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    const s = step as {
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    };
    if (s.type !== "model_output" || !Array.isArray(s.content)) continue;
    for (const block of s.content) {
      if (block.type !== "text" || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations) {
        if (ann.type === "url_citation" && typeof ann.url === "string" && !seen.has(ann.url)) {
          const checked = validateSafePublicUrl(ann.url);
          if (!checked.ok) continue;
          seen.add(checked.url);
          sources.push({
            url: checked.url,
            ...(typeof ann.title === "string" && ann.title.trim() ? { title: ann.title.trim() } : {}),
            provider: defaultProvider,
          });
        }
      }
    }
  }
  return sources;
}

function splitTemporalSections(rawText: string): {
  answer: string;
  currentFindings: string;
  backgroundKnowledge: string;
} {
  const text = rawText.trim();
  const currentMatch = text.match(
    /(?:^|\n)(?:\d+\.\s*|#{1,3}\s*)?\*{0,2}(?:Current|Retrieved Live|Live Retrieved)\s+(?:Information|Findings|Evidence|Sources|Retrieved Information)\*{0,2}:?\s*\n([\s\S]*?)(?=(?:\n(?:\d+\.\s*|#{1,3}\s*)?\*{0,2}(?:Older|General|Background)\s+(?:Knowledge|Context)\*{0,2}:?)|$)/i
  );
  const bgMatch = text.match(
    /(?:^|\n)(?:\d+\.\s*|#{1,3}\s*)?\*{0,2}(?:Older|General|Background)\s+(?:Knowledge|Context)\*{0,2}:?\s*\n([\s\S]*)$/i
  );

  const currentFindings = currentMatch?.[1]?.trim() || "";
  const backgroundKnowledge = bgMatch?.[1]?.trim() || "";

  return {
    answer: text,
    currentFindings: currentFindings || text,
    backgroundKnowledge:
      backgroundKnowledge ||
      "No separate older background section was needed beyond the retrieved evidence above.",
  };
}

function buildTemporalInstruction(uiLang: "en" | "hi", hasLiveEvidence: boolean): string {
  const today = getTodayIso();
  return [
    `You are the ASURA AI World Knowledge Engine. Today's date is ${today}.`,
    hasLiveEvidence
      ? "Use only the retrieved web/URL evidence for current facts, dates, prices, releases, and recent events."
      : "No live web search results were provided. Clearly state that current facts cannot be verified live.",
    "Always separate your response clearly under two headings:",
    "1. **Current Retrieved Information** — facts directly supported by today's retrieved sources/URLs, including inline citations with titles and URLs.",
    "2. **Background Knowledge** — older or general context not newly verified from live sources (state clearly if none is needed).",
    "Never invent URLs, fake dates, or fabricate citations. Never expose API keys or private data.",
    uiLang === "hi"
      ? "Respond in Hindi (Devanagari script) unless the user wrote in another language."
      : "Respond in the exact language the user wrote in.",
  ].join(" ");
}

export async function planResearchQueries(
  ai: GoogleGenAI,
  query: string,
  uiLang: "en" | "hi" = "en"
): Promise<ResearchQueryPlan> {
  const startedAt = Date.now();
  const cleanQuery = query.trim().slice(0, 1500);
  const today = getTodayIso();

  try {
    const interaction = await ai.interactions.create(
      {
        model: PRIMARY_MODEL,
        input: `Today is ${today}. Plan research sub-queries for this user question:\n${cleanQuery}`,
        system_instruction: [
          "You are a research query planner.",
          "Determine if the question is complex (multi-part/comparison/synthesis) and whether it needs live/current web info.",
          "Return 1 to 4 concise, focused search sub-queries. Never answer the question—only plan queries.",
          uiLang === "hi"
            ? "Keep reasoning brief in English or Hindi matching the query."
            : "Keep reasoning brief in one sentence.",
        ].join(" "),
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: QUERY_PLAN_SCHEMA,
        },
        store: false,
      },
      { maxRetries: 0, timeout: 10_000 }
    );

    const rawText = (interaction.output_text || "").trim();
    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(cleanedJson) as {
      isComplex?: boolean;
      needsLiveInfo?: boolean;
      reasoning?: string;
      subQueries?: string[];
    };

    const subQueries = Array.isArray(parsed.subQueries)
      ? parsed.subQueries
          .filter((q): q is string => typeof q === "string" && q.trim().length >= 3)
          .map((q) => q.trim().slice(0, 220))
          .slice(0, 4)
      : [];

    return {
      originalQuery: cleanQuery,
      isComplex: Boolean(parsed.isComplex),
      needsLiveInfo: parsed.needsLiveInfo !== false,
      reasoning:
        typeof parsed.reasoning === "string" && parsed.reasoning.trim()
          ? parsed.reasoning.trim()
          : "Generated focused retrieval query.",
      subQueries: subQueries.length > 0 ? subQueries : [cleanQuery.slice(0, 220)],
      modelUsed: PRIMARY_MODEL,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const anyErr = err as { name?: string; status?: number; message?: string };
    console.error(
      `[ASURA WorldKnowledge] Planner fallback (${anyErr?.name || "Error"} status=${anyErr?.status || "n/a"}): ${String(
        anyErr?.message || ""
      ).slice(0, 120)}`
    );
    return {
      originalQuery: cleanQuery,
      isComplex: isLikelyComplexQuery(cleanQuery),
      needsLiveInfo: true,
      reasoning: "Query planner could not complete cleanly; falling back to direct query.",
      subQueries: [cleanQuery.slice(0, 220)],
      modelUsed: "fallback-direct",
      latencyMs: Date.now() - startedAt,
    };
  }
}

async function runAlternativeSearch(
  provider: "tavily" | "brave",
  queries: string[]
): Promise<{ items: WebSearchItem[]; attempts: number }> {
  const seen = new Set<string>();
  const aggregated: WebSearchItem[] = [];
  let totalAttempts = 0;

  for (const subQuery of queries.slice(0, 3)) {
    const res = await withExponentialBackoff(
      () => (provider === "tavily" ? searchWithTavily(subQuery, 4) : searchWithBrave(subQuery, 4)),
      {
        maxRetries: 2,
        baseDelayMs: 450,
        shouldRetry: (err) => {
          const status = Number((err as { status?: number })?.status || 0);
          return status === 429 || status === 502 || status === 503;
        },
      }
    );
    totalAttempts += res.attempts;
    for (const item of res.value) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        aggregated.push(item);
      }
    }
  }
  return { items: aggregated.slice(0, 8), attempts: totalAttempts };
}

async function synthesizeFromExternalResults(
  ai: GoogleGenAI,
  options: {
    query: string;
    uiLang: "en" | "hi";
    items: WebSearchItem[];
    urls: string[];
    providerLabel: string;
    queryPlan?: ResearchQueryPlan;
    quotaNotice?: string;
    quotaStatus?: QuotaStatus;
    retryAttempts: number;
    startedAt: number;
  }
): Promise<WorldKnowledgeResult> {
  const today = getTodayIso();
  const evidenceLines = options.items.map(
    (item, i) =>
      `[${i + 1}] ${item.title}\nURL: ${item.url}\n${
        item.publishedAt ? `Published/Age: ${item.publishedAt}\n` : ""
      }Snippet: ${item.snippet}`
  );

  const tools: Array<{ type: "url_context" }> = options.urls.length > 0 ? [{ type: "url_context" }] : [];
  const promptParts = [
    `User Question: ${options.query}`,
    `Today's Date: ${today}`,
    options.items.length > 0
      ? `\nRetrieved Web Search Results (${options.providerLabel}):\n${evidenceLines.join("\n\n")}`
      : "",
    options.urls.length > 0 ? `\nReference URLs to read:\n${options.urls.map((u) => `- ${u}`).join("\n")}` : "",
  ].filter(Boolean);

  const interaction = await withExponentialBackoff(
    () =>
      ai.interactions.create(
        {
          model: PRIMARY_MODEL,
          input: promptParts.join("\n"),
          system_instruction: buildTemporalInstruction(options.uiLang, true),
          ...(tools.length > 0 ? { tools } : {}),
          store: false,
        },
        { maxRetries: 0, timeout: 22_000 }
      ),
    {
      maxRetries: 1,
      baseDelayMs: 500,
      shouldRetry: (err) => isTransientOverload(err),
    }
  );

  const rawAnswer = (interaction.value.output_text || "").trim();
  const sections = splitTemporalSections(rawAnswer);
  const urlSources = extractUrlCitations(interaction.value, "gemini_url_context");
  const seenUrls = new Set<string>();
  const sources: GroundedSource[] = [];

  for (const item of options.items) {
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      sources.push({
        url: item.url,
        title: item.title,
        snippet: item.snippet,
        ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
        provider: item.provider,
      });
    }
  }
  for (const src of urlSources) {
    if (!seenUrls.has(src.url)) {
      seenUrls.add(src.url);
      sources.push(src);
    }
  }

  return {
    answer: sections.answer,
    currentFindings: sections.currentFindings,
    backgroundKnowledge: sections.backgroundKnowledge,
    freshnessNote: `Retrieved via ${options.providerLabel} on ${today}. Verify time-sensitive figures directly at cited URLs.`,
    sources,
    ...(options.queryPlan ? { queryPlan: options.queryPlan } : {}),
    providerUsed: options.urls.length > 0 ? `${options.providerLabel}+url_context` : options.providerLabel,
    quotaStatus: options.quotaStatus ?? "ok",
    ...(options.quotaNotice ? { quotaNotice: options.quotaNotice } : {}),
    retryAttempts: options.retryAttempts + interaction.attempts,
    modelUsed: PRIMARY_MODEL,
    latencyMs: Date.now() - options.startedAt,
    usedLiveSearch: options.items.length > 0,
    usedUrlContext: options.urls.length > 0,
  };
}

export async function runWorldKnowledgeQuery(
  ai: GoogleGenAI,
  options: {
    query: string;
    urls?: string[];
    uiLang?: "en" | "hi";
    useWebSearch?: boolean;
    planQueries?: boolean;
    provider?: WorldSearchProviderChoice;
  }
): Promise<WorldKnowledgeResult> {
  const startedAt = Date.now();
  const uiLang = options.uiLang === "hi" ? "hi" : "en";
  const providerChoice: WorldSearchProviderChoice = options.provider || "auto";
  const cleanQuery = options.query.trim();
  const today = getTodayIso();

  const safeUrls: string[] = [];
  if (Array.isArray(options.urls)) {
    for (const rawUrl of options.urls.slice(0, 5)) {
      const checked = validateSafePublicUrl(rawUrl);
      if (!checked.ok) {
        throw Object.assign(new Error(`Unsafe URL rejected: ${checked.reason}`), {
          status: 400,
          code: "UNSAFE_URL",
        });
      }
      safeUrls.push(checked.url);
    }
  }

  const useWebSearch = options.useWebSearch !== false;
  const usedUrlContext = safeUrls.length > 0;

  if (!useWebSearch && !usedUrlContext) {
    throw Object.assign(new Error("At least one live tool (web search or URL context) is required."), {
      status: 400,
      code: "NO_KNOWLEDGE_TOOL",
    });
  }

  // Optional query planning for complex multi-part questions
  const shouldPlan =
    options.planQueries === true || (options.planQueries !== false && isLikelyComplexQuery(cleanQuery));
  const queryPlan = shouldPlan ? await planResearchQueries(ai, cleanQuery, uiLang) : undefined;
  const retrievalQueries = queryPlan?.subQueries?.length ? queryPlan.subQueries : [cleanQuery];

  // Explicit alternative provider mode (Tavily / Brave)
  if (useWebSearch && (providerChoice === "tavily" || providerChoice === "brave")) {
    const ext = await runAlternativeSearch(providerChoice, retrievalQueries);
    return synthesizeFromExternalResults(ai, {
      query: cleanQuery,
      uiLang,
      items: ext.items,
      urls: safeUrls,
      providerLabel: providerChoice,
      queryPlan,
      retryAttempts: ext.attempts,
      startedAt,
    });
  }

  // URL-Context-only mode (no Google Search tool attached)
  if (!useWebSearch && usedUrlContext) {
    const promptParts = [
      cleanQuery,
      `\nReference URLs:\n${safeUrls.map((u) => `- ${u}`).join("\n")}`,
    ];
    const call = await withExponentialBackoff(
      () =>
        ai.interactions.create(
          {
            model: PRIMARY_MODEL,
            input: promptParts.join("\n"),
            system_instruction: buildTemporalInstruction(uiLang, true),
            tools: [{ type: "url_context" }],
            store: false,
          },
          { maxRetries: 0, timeout: 24_000 }
        ),
      {
        maxRetries: 1,
        baseDelayMs: 500,
        shouldRetry: (err) => isTransientOverload(err),
      }
    );

    const rawAnswer = (call.value.output_text || "").trim();
    const sections = splitTemporalSections(rawAnswer);
    const sources = extractUrlCitations(call.value, "gemini_url_context");
    // Ensure supplied URLs are represented as retrieved context if model omitted inline annotations
    for (const u of safeUrls) {
      if (!sources.some((s) => s.url === u)) {
        sources.push({ url: u, provider: "gemini_url_context" });
      }
    }

    return {
      answer: sections.answer,
      currentFindings: sections.currentFindings,
      backgroundKnowledge: sections.backgroundKnowledge,
      freshnessNote: `Retrieved via Gemini URL Context on ${today}. Only the provided public URLs were read.`,
      sources,
      ...(queryPlan ? { queryPlan } : {}),
      providerUsed: "gemini_url_context",
      quotaStatus: "ok",
      retryAttempts: call.attempts,
      modelUsed: PRIMARY_MODEL,
      latencyMs: Date.now() - startedAt,
      usedLiveSearch: false,
      usedUrlContext: true,
    };
  }

  // Primary live web search flow (Tavily primary -> Brave optional fallback)
  if (useWebSearch && providerChoice === "auto") {
    if (isTavilyConfigured()) {
      try {
        const ext = await runAlternativeSearch("tavily", retrievalQueries);
        return synthesizeFromExternalResults(ai, {
          query: cleanQuery,
          uiLang,
          items: ext.items,
          urls: safeUrls,
          providerLabel: "tavily",
          queryPlan,
          quotaStatus: "ok",
          retryAttempts: ext.attempts,
          startedAt,
        });
      } catch (err) {
        const tavilyErr = err as { code?: string; status?: number; message?: string; retryAttempts?: number };
        const canFallbackToBrave =
          isBraveConfigured() &&
          (tavilyErr?.status === 429 ||
            tavilyErr?.status === 502 ||
            tavilyErr?.status === 503 ||
            tavilyErr?.status === 504);

        if (canFallbackToBrave) {
          const braveExt = await runAlternativeSearch("brave", retrievalQueries);
          return synthesizeFromExternalResults(ai, {
            query: cleanQuery,
            uiLang,
            items: braveExt.items,
            urls: safeUrls,
            providerLabel: "brave",
            queryPlan,
            quotaStatus: tavilyErr?.status === 429 ? "rate_limited" : "ok",
            quotaNotice: `Tavily primary search failed (${tavilyErr?.code || "error"}); fell back to Brave Search.`,
            retryAttempts: (tavilyErr?.retryAttempts ?? 1) + braveExt.attempts,
            startedAt,
          });
        }
        throw err;
      }
    }

    if (isBraveConfigured()) {
      const ext = await runAlternativeSearch("brave", retrievalQueries);
      return synthesizeFromExternalResults(ai, {
        query: cleanQuery,
        uiLang,
        items: ext.items,
        urls: safeUrls,
        providerLabel: "brave",
        queryPlan,
        quotaStatus: "ok",
        quotaNotice: "TAVILY_API_KEY is not configured; used Brave Search fallback.",
        retryAttempts: ext.attempts,
        startedAt,
      });
    }

    if (usedUrlContext) {
      const urlOnly = await runWorldKnowledgeQuery(ai, {
        query: cleanQuery,
        urls: safeUrls,
        uiLang,
        useWebSearch: false,
        planQueries: false,
      });
      return {
        ...urlOnly,
        ...(queryPlan ? { queryPlan } : {}),
        quotaNotice:
          "Live web search keys (TAVILY_API_KEY primary / BRAVE_SEARCH_API_KEY fallback) are not set; read only the provided public URLs.",
        freshnessNote: `TAVILY_API_KEY not configured; read only provided public URLs on ${today}.`,
      };
    }

    throw Object.assign(
      new Error(
        "Live web search is not configured yet. Add TAVILY_API_KEY (primary) in AI Studio Settings > Secrets, or optionally BRAVE_SEARCH_API_KEY (fallback)."
      ),
      {
        status: 503,
        code: "SEARCH_PROVIDER_NOT_CONFIGURED",
        docsUrl: TAVILY_DOCS_URL,
        alternativeProvidersAvailable: [],
        setupHint:
          "Open Settings > Secrets and add TAVILY_API_KEY to enable primary live web search (BRAVE_SEARCH_API_KEY is optional fallback). You can also supply public URLs with useWebSearch: false for live URL Context reading.",
      }
    );
  }

  // Optional explicit mode: Gemini Google Search Grounding (provider === "gemini")
  const tools: Array<{ type: "google_search" } | { type: "url_context" }> = [{ type: "google_search" }];
  if (usedUrlContext) tools.push({ type: "url_context" });

  const searchPrompt = [
    cleanQuery,
    queryPlan && queryPlan.subQueries.length > 1
      ? `\nFocus on answering these planned sub-questions:\n${queryPlan.subQueries
          .map((q, idx) => `${idx + 1}. ${q}`)
          .join("\n")}`
      : "",
    usedUrlContext ? `\nReference URLs:\n${safeUrls.map((u) => `- ${u}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const call = await withExponentialBackoff(
      () =>
        ai.interactions.create(
          {
            model: PRIMARY_MODEL,
            input: searchPrompt,
            system_instruction: buildTemporalInstruction(uiLang, true),
            tools,
            store: false,
          },
          { maxRetries: 0, timeout: 24_000 }
        ),
      {
        maxRetries: 2,
        baseDelayMs: 500,
        shouldRetry: (err) => {
          const quota = classifyQuotaError(err);
          if (quota) {
            return quota.retryable; // Immediately stop retrying on hard quota exhaustion
          }
          return isTransientOverload(err);
        },
      }
    );

    const rawAnswer = (call.value.output_text || "").trim();
    const sections = splitTemporalSections(rawAnswer);
    const sources = extractUrlCitations(call.value, "gemini_google_search");

    return {
      answer: sections.answer,
      currentFindings: sections.currentFindings,
      backgroundKnowledge: sections.backgroundKnowledge,
      freshnessNote: `Live Google Search Grounding executed on ${today}.`,
      sources,
      ...(queryPlan ? { queryPlan } : {}),
      providerUsed: usedUrlContext ? "gemini_google_search+url_context" : "gemini_google_search",
      quotaStatus: "ok",
      retryAttempts: call.attempts,
      modelUsed: PRIMARY_MODEL,
      latencyMs: Date.now() - startedAt,
      usedLiveSearch: true,
      usedUrlContext,
    };
  } catch (err) {
    const quota = classifyQuotaError(err);
    const retryAttempts = Number((err as { retryAttempts?: number })?.retryAttempts || 1);

    if (!quota) {
      throw err;
    }

    const altProviders = getConfiguredAlternativeProviders();

    throw Object.assign(new Error(quota.explanation), {
      status: 429,
      code: "WORLD_SEARCH_QUOTA_ERROR",
      quotaStatus: quota.quotaStatus,
      docsUrl: quota.docsUrl,
      retryAttempts,
      alternativeProvidersAvailable: altProviders,
      queryPlan,
      setupHint:
        "Add TAVILY_API_KEY (primary) or BRAVE_SEARCH_API_KEY (fallback) in Settings > Secrets, or enable Google Search Grounding quota on GEMINI_API_KEY.",
    });
  }
}
