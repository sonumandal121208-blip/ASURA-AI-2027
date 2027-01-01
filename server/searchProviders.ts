import { isGeminiConfigured } from "./config.ts";
import { validateSafePublicUrl } from "./security.ts";

export type QuotaStatus = "ok" | "rate_limited" | "quota_exhausted";

export interface SearchProviderStatus {
  id: "tavily" | "brave" | "gemini_url_context" | "gemini_google_search";
  label: string;
  role: "primary" | "fallback" | "reader" | "optional";
  configured: boolean;
  requiresKey: string;
  note: string;
}

export interface WebSearchItem {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  provider: "tavily" | "brave";
}

export interface QuotaDiagnostic {
  quotaStatus: QuotaStatus;
  explanation: string;
  docsUrl: string;
  retryable: boolean;
}

export const GEMINI_RATE_LIMITS_DOCS_URL = "https://aistudio.google.com/docs/rate-limits";
export const TAVILY_DOCS_URL = "https://docs.tavily.com";

export function isTavilyConfigured(): boolean {
  const key = process.env.TAVILY_API_KEY?.trim();
  return Boolean(key && key.length >= 8 && !key.startsWith("MY_"));
}

export function isBraveConfigured(): boolean {
  const key = process.env.BRAVE_SEARCH_API_KEY?.trim();
  return Boolean(key && key.length >= 8 && !key.startsWith("MY_"));
}

export function getSearchProviderStatus(): SearchProviderStatus[] {
  const geminiReady = isGeminiConfigured();
  const tavilyReady = isTavilyConfigured();
  const braveReady = isBraveConfigured();

  return [
    {
      id: "tavily",
      label: "Tavily Search API (Primary)",
      role: "primary",
      configured: tavilyReady,
      requiresKey: "TAVILY_API_KEY",
      note: tavilyReady
        ? "Configured server-side as the primary live web search provider."
        : "Not set. Add TAVILY_API_KEY in Settings > Secrets to enable primary live web search.",
    },
    {
      id: "brave",
      label: "Brave Search API (Fallback)",
      role: "fallback",
      configured: braveReady,
      requiresKey: "BRAVE_SEARCH_API_KEY",
      note: braveReady
        ? "Configured server-side as the fallback live web search provider."
        : "Optional fallback. Add BRAVE_SEARCH_API_KEY in Settings > Secrets if desired.",
    },
    {
      id: "gemini_url_context",
      label: "Gemini URL Context Reader",
      role: "reader",
      configured: geminiReady,
      requiresKey: "GEMINI_API_KEY",
      note: geminiReady
        ? "Reads public URLs provided by the user."
        : "GEMINI_API_KEY is not configured.",
    },
    {
      id: "gemini_google_search",
      label: "Gemini Google Search Grounding (Optional)",
      role: "optional",
      configured: geminiReady,
      requiresKey: "GEMINI_API_KEY (with Search Grounding quota)",
      note: geminiReady
        ? "Available only when explicitly requested (provider: 'gemini') and quota permits."
        : "GEMINI_API_KEY is not configured.",
    },
  ];
}

export function getConfiguredAlternativeProviders(): Array<"tavily" | "brave"> {
  const list: Array<"tavily" | "brave"> = [];
  if (isTavilyConfigured()) list.push("tavily");
  if (isBraveConfigured()) list.push("brave");
  return list;
}

export function classifyQuotaError(err: unknown): QuotaDiagnostic | null {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
  };
  const status = Number(anyErr?.status || anyErr?.statusCode || 0);
  const msg = String(anyErr?.message || "");
  const lower = msg.toLowerCase();

  const is429 =
    status === 429 ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    lower.includes("rate limit") ||
    lower.includes("exceeded your current quota");

  if (!is429) return null;

  const isHardQuota =
    lower.includes("exceeded your current quota") ||
    lower.includes("check your plan and billing") ||
    lower.includes("billing") ||
    lower.includes("quota exceeded") ||
    lower.includes("daily quota");

  if (isHardQuota) {
    return {
      quotaStatus: "quota_exhausted",
      explanation:
        "Gemini Google Search Grounding quota is exhausted on the current API key/plan (HTTP 429). Retrying immediately will not clear a plan or billing quota cap. Use Tavily (TAVILY_API_KEY) as primary search or Brave (BRAVE_SEARCH_API_KEY) as fallback.",
      docsUrl: GEMINI_RATE_LIMITS_DOCS_URL,
      retryable: false,
    };
  }

  return {
    quotaStatus: "rate_limited",
    explanation:
      "Gemini temporarily rate-limited the search request (HTTP 429). Please wait a moment and try again.",
    docsUrl: GEMINI_RATE_LIMITS_DOCS_URL,
    retryable: true,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface BackoffResult<T> {
  value: T;
  attempts: number;
  backoffMsTotal: number;
}

export async function withExponentialBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: {
    maxRetries?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    shouldRetry: (err: unknown) => boolean;
  }
): Promise<BackoffResult<T>> {
  const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 3));
  const baseDelayMs = options.baseDelayMs ?? 450;
  const maxDelayMs = options.maxDelayMs ?? 3000;
  let attempts = 0;
  let backoffMsTotal = 0;

  while (true) {
    attempts += 1;
    try {
      const value = await operation(attempts);
      return { value, attempts, backoffMsTotal };
    } catch (err) {
      const canRetry = attempts <= maxRetries && options.shouldRetry(err);
      if (!canRetry) {
        if (err && typeof err === "object") {
          (err as { retryAttempts?: number }).retryAttempts = attempts;
        }
        throw err;
      }
      const jitter = Math.floor(Math.random() * 180);
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempts - 1) + jitter);
      backoffMsTotal += delay;
      await sleep(delay);
    }
  }
}

export async function searchWithTavily(
  query: string,
  maxResults: number = 5
): Promise<WebSearchItem[]> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey || !isTavilyConfigured()) {
    throw Object.assign(
      new Error(
        "TAVILY_API_KEY is not configured on the server. Add it in Settings > Secrets to enable live web search."
      ),
      {
        status: 503,
        code: "PROVIDER_NOT_CONFIGURED",
        docsUrl: TAVILY_DOCS_URL,
      }
    );
  }

  const cleanQuery = query.trim().slice(0, 400);
  if (!cleanQuery) {
    throw Object.assign(new Error("Search query cannot be empty."), {
      status: 400,
      code: "TAVILY_BAD_REQUEST",
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: cleanQuery,
        search_depth: "basic",
        max_results: Math.max(1, Math.min(maxResults, 8)),
        include_answer: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw Object.assign(
          new Error(
            "Tavily API key was rejected (unauthorized). Please double-check TAVILY_API_KEY in Settings > Secrets."
          ),
          {
            status: res.status,
            code: "TAVILY_AUTH_FAILED",
            docsUrl: TAVILY_DOCS_URL,
          }
        );
      }
      if (res.status === 429) {
        throw Object.assign(
          new Error(
            "Tavily Search rate limit or API credit quota reached (HTTP 429). Please wait or check your Tavily plan."
          ),
          {
            status: 429,
            code: "TAVILY_RATE_LIMITED",
            quotaStatus: "rate_limited",
            docsUrl: TAVILY_DOCS_URL,
          }
        );
      }
      if (res.status === 400 || res.status === 422) {
        throw Object.assign(
          new Error(`Tavily rejected the search request (HTTP ${res.status}). Try simplifying your query.`),
          {
            status: 400,
            code: "TAVILY_BAD_REQUEST",
          }
        );
      }
      throw Object.assign(new Error(`Tavily Search returned HTTP ${res.status}. Please retry shortly.`), {
        status: 502,
        code: "TAVILY_ERROR",
      });
    }

    const data = (await res.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        published_date?: string;
      }>;
    };

    const items: WebSearchItem[] = [];
    for (const r of data.results || []) {
      if (typeof r.url !== "string") continue;
      const checked = validateSafePublicUrl(r.url);
      if (!checked.ok) continue;
      items.push({
        title: typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 160) : checked.url,
        url: checked.url,
        snippet: typeof r.content === "string" ? r.content.trim().slice(0, 600) : "",
        ...(typeof r.published_date === "string" && r.published_date.trim()
          ? { publishedAt: r.published_date.trim() }
          : {}),
        provider: "tavily",
      });
    }
    return items;
  } catch (err) {
    const anyErr = err as { name?: string; code?: string; status?: number };
    if (anyErr?.code?.startsWith("TAVILY_") || anyErr?.code === "PROVIDER_NOT_CONFIGURED") {
      throw err;
    }
    if (anyErr?.name === "AbortError") {
      throw Object.assign(new Error("Tavily Search request timed out. Please try again."), {
        status: 504,
        code: "TAVILY_TIMEOUT",
      });
    }
    throw Object.assign(
      new Error("Network error while connecting to Tavily Search API. Please check connectivity and retry."),
      {
        status: 502,
        code: "TAVILY_NETWORK_ERROR",
      }
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function searchWithBrave(
  query: string,
  maxResults: number = 5
): Promise<WebSearchItem[]> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!apiKey || !isBraveConfigured()) {
    throw Object.assign(
      new Error("BRAVE_SEARCH_API_KEY is not configured on the server."),
      {
        status: 503,
        code: "PROVIDER_NOT_CONFIGURED",
      }
    );
  }

  const count = Math.max(1, Math.min(maxResults, 8));
  const endpoint = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(
    query.slice(0, 400)
  )}&count=${count}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey,
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw Object.assign(
          new Error(
            "Brave Search API key was rejected (unauthorized). Please verify BRAVE_SEARCH_API_KEY in Settings > Secrets."
          ),
          {
            status: res.status,
            code: "BRAVE_AUTH_FAILED",
          }
        );
      }
      if (res.status === 429) {
        throw Object.assign(
          new Error("Brave Search rate limit or quota reached (HTTP 429). Please wait and retry."),
          {
            status: 429,
            code: "BRAVE_RATE_LIMITED",
            quotaStatus: "rate_limited",
          }
        );
      }
      throw Object.assign(new Error(`Brave Search returned HTTP ${res.status}.`), {
        status: 502,
        code: "BRAVE_ERROR",
      });
    }

    const data = (await res.json()) as {
      web?: {
        results?: Array<{
          title?: string;
          url?: string;
          description?: string;
          age?: string;
        }>;
      };
    };

    const items: WebSearchItem[] = [];
    for (const r of data.web?.results || []) {
      if (typeof r.url !== "string") continue;
      const checked = validateSafePublicUrl(r.url);
      if (!checked.ok) continue;
      items.push({
        title: typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 160) : checked.url,
        url: checked.url,
        snippet: typeof r.description === "string" ? r.description.trim().slice(0, 600) : "",
        ...(typeof r.age === "string" && r.age.trim() ? { publishedAt: r.age.trim() } : {}),
        provider: "brave",
      });
    }
    return items;
  } catch (err) {
    const anyErr = err as { name?: string; code?: string };
    if (anyErr?.code?.startsWith("BRAVE_") || anyErr?.code === "PROVIDER_NOT_CONFIGURED") {
      throw err;
    }
    if (anyErr?.name === "AbortError") {
      throw Object.assign(new Error("Brave Search request timed out. Please try again."), {
        status: 504,
        code: "BRAVE_TIMEOUT",
      });
    }
    throw Object.assign(new Error("Network error while connecting to Brave Search API."), {
      status: 502,
      code: "BRAVE_NETWORK_ERROR",
    });
  } finally {
    clearTimeout(timer);
  }
}
