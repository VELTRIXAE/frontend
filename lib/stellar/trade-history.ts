import { Asset } from "@stellar/stellar-sdk";
import { z } from "zod";
import { config } from "@/lib/config";

/** The issuer behind the USDC market that the swap page trades on. It has no market value. */
export const testnetUsdc = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" } as const;

export type TradeBucket = { timestamp: number; xlm: number; asset: number };

const decimal = z.string().regex(/^\d+(\.\d+)?$/).transform(Number);
const pageSchema = z.object({ _embedded: z.object({ records: z.array(z.object({
  timestamp: z.string().regex(/^\d+$/).transform(Number), base_volume: decimal, counter_volume: decimal,
})) }) });

/** Traded totals of XLM against one issued asset. Horizon leaves out intervals without a trade. */
export async function fetchXlmTrades(asset: { code: string; issuer: string }, from: number, buckets: number, resolutionMs: number): Promise<TradeBucket[]> {
  const url = new URL("/trade_aggregations", config.horizonUrl);
  url.search = new URLSearchParams({
    base_asset_type: "native",
    counter_asset_type: new Asset(asset.code, asset.issuer).getAssetType(),
    counter_asset_code: asset.code, counter_asset_issuer: asset.issuer,
    resolution: String(resolutionMs), start_time: String(from), end_time: String(from + buckets * resolutionMs),
    order: "asc", limit: "200",
  }).toString();
  const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("Stellar Horizon could not load trade history.");
  const page = pageSchema.safeParse(await response.json());
  if (!page.success) throw new Error("Stellar Horizon returned unexpected trade history.");
  return page.data._embedded.records.map((row) => ({ timestamp: row.timestamp, xlm: row.base_volume, asset: row.counter_volume }));
}
