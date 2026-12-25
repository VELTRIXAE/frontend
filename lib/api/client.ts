import { config, nativeXlm } from "@/lib/config";
import {
  analyticsReportSchema,
  assetDetailSchema,
  assetSearchResponseSchema,
  buildResponseSchema,
  errorEnvelopeSchema,
  indexedAnalyticsSchema,
  marketSchema,
  marketsResponseSchema,
  networkStatusSchema,
  overviewSchema,
  pairDetailSchema,
  poolSchema,
  poolSnapshotSchema,
  positionsResponseSchema,
  portfolioHistoryResponseSchema,
  portfolioSchema,
  preparedSwapSchema,
  priceSnapshotSchema,
  quoteRequestSchema,
  quoteSchema,
  readinessSchema,
  submitResponseSchema,
  tokenSchema,
  tokensResponseSchema,
  transactionStatusSchema,
  type AnalyticsWindow,
  type AssetSearchQuery,
  type IndexedAnalyticsQuery,
  type QuoteRequest,
} from "./schemas";
import { z } from "zod";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = "API_ERROR", public retryable = false, public requestId?: string) {
    super(message); this.name = "ApiError";
  }
}

function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit, retries = 1): Promise<T> {
  if (typeof window === "undefined" && !config.apiUrl) throw new ApiError("VELTRIXAE API is not configured.", 503, "NOT_CONFIGURED");
  const requestId = createRequestId();
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const attemptRequestId = createRequestId();
    try {
      const timeout = AbortSignal.timeout(25_000);
      const signal = init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
      const url = typeof window === "undefined"
        ? new URL(`/api/v1/${path}`, config.apiUrl)
        : new URL(`/api/aggregator/${path}`, window.location.origin);
      const response = await fetch(url, {
        ...init,
        headers: { accept: "application/json", "x-request-id": attemptRequestId, ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
        signal,
        cache: "no-store",
      });
      const responseRequestId = response.headers.get("x-request-id") ?? attemptRequestId;
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const parsedError = errorEnvelopeSchema.safeParse(body);
        throw new ApiError(
          parsedError.success ? parsedError.data.error.message : `Request failed (${response.status}).`,
          response.status,
          parsedError.success ? parsedError.data.error.code : "API_ERROR",
          response.status >= 500,
          parsedError.success ? parsedError.data.error.requestId ?? responseRequestId : responseRequestId,
        );
      }
      const parsed = schema.safeParse(body);
      if (!parsed.success) throw new ApiError("The API returned an invalid response.", 502, "INVALID_RESPONSE", false, responseRequestId);
      return parsed.data;
    } catch (error) {
      lastError = error;
      if (init?.signal?.aborted) throw error;
      const retryable = error instanceof ApiError ? error.retryable : error instanceof TypeError;
      if (!retryable || attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 350 * 2 ** attempt));
    }
  }
  if (lastError instanceof ApiError) throw lastError;
  if (lastError instanceof DOMException && lastError.name === "TimeoutError") throw new ApiError("The VELTRIXAE API timed out.", 504, "REQUEST_TIMEOUT", true, requestId);
  throw new ApiError("The VELTRIXAE API could not be reached.", 503, "API_UNAVAILABLE", true, requestId);
}

export const api = {
  tokens: async (signal?: AbortSignal) => {
    const response = await request("tokens", tokensResponseSchema, { signal });
    // The native asset contract calls itself "native"; people know it as XLM.
    return { ...response, tokens: response.tokens.map((token) => token.contract === nativeXlm.contract ? { ...token, ...nativeXlm } : token) };
  },
  pools: (signal?: AbortSignal) => request("pools", poolSnapshotSchema, { signal }),
  pool: (id: string, signal?: AbortSignal) => request(`pools/${encodeURIComponent(id)}`, z.object({ pool: poolSchema }), { signal }),
  quote: (payload: QuoteRequest, signal?: AbortSignal) => request("quotes", quoteSchema, { method: "POST", body: JSON.stringify(quoteRequestSchema.parse(payload)), signal }, 0),
  prepareSwap: (payload: QuoteRequest, publicKey: string, signal?: AbortSignal) => request("swaps/prepare", preparedSwapSchema, { method: "POST", body: JSON.stringify({ quote: quoteRequestSchema.parse(payload), publicKey }), signal }, 0),
  buildSwap: (payload: QuoteRequest, publicKey: string, signal?: AbortSignal) => request("swaps/build", buildResponseSchema, { method: "POST", body: JSON.stringify({ quote: quoteRequestSchema.parse(payload), publicKey }), signal }, 0),
  submitSwap: (signedXdr: string, quoteId: string, signal?: AbortSignal) => request("swaps/submit", submitResponseSchema, { method: "POST", body: JSON.stringify({ signedXdr, quoteId }), signal }, 0),
  markets: (signal?: AbortSignal) => request("markets", marketsResponseSchema, { signal }),
  transaction: (hash: string, signal?: AbortSignal) => request(`transactions/${encodeURIComponent(hash)}`, transactionStatusSchema, { signal }),
  network: (signal?: AbortSignal) => request("network/status", networkStatusSchema, { signal }),
  overview: (signal?: AbortSignal) => request("analytics/overview", overviewSchema, { signal }),
  prices: (signal?: AbortSignal) => request("prices", priceSnapshotSchema, { signal }),
  portfolioHistory: (signal?: AbortSignal) => request("portfolio/history", portfolioHistoryResponseSchema, { signal }),
  readiness: (signal?: AbortSignal) => request("readiness", readinessSchema, { signal }),
  searchAssets: (query: AssetSearchQuery, signal?: AbortSignal) =>
    request(
      `assets${buildQuery({ q: query.q, code: query.code, issuer: query.issuer, contract: query.contract, limit: typeof query.limit === "number" ? query.limit : undefined })}`,
      assetSearchResponseSchema,
      { signal },
    ),
  asset: (id: string, signal?: AbortSignal) => request(`assets/${encodeURIComponent(id)}`, assetDetailSchema, { signal }),
  pair: (id: string, signal?: AbortSignal) => request(`pairs/${encodeURIComponent(id)}`, pairDetailSchema, { signal }),
  indexedAnalytics: (query: IndexedAnalyticsQuery, signal?: AbortSignal) =>
    request(
      `analytics/indexed${buildQuery({ window: query.window, from: query.from, to: query.to, asset: query.asset, pair: query.pair, pool: query.pool, granularity: query.granularity })}`,
      indexedAnalyticsSchema,
      { signal },
    ),
  portfolio: (publicKey: string, signal?: AbortSignal) => request(`portfolio/${encodeURIComponent(publicKey)}`, portfolioSchema, { signal }),
  analytics: (window: AnalyticsWindow, signal?: AbortSignal) =>
    request(`analytics${buildQuery({ window })}`, analyticsReportSchema, { signal }),
  positions: (publicKey: string, signal?: AbortSignal) => request(`positions/${encodeURIComponent(publicKey)}`, positionsResponseSchema, { signal }),
};

export const apiSchemas = {
  tokenSchema,
  marketSchema,
  priceSnapshotSchema,
  portfolioHistoryResponseSchema,
  assetDetailSchema,
  pairDetailSchema,
  indexedAnalyticsSchema,
};
