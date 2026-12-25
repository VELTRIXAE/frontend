import type { HorizonBalance } from "@/lib/stellar/horizon";
import { fetchXlmTrades, testnetUsdc, type TradeBucket } from "@/lib/stellar/trade-history";

export const PRICE_SOURCE_NAME = "Stellar DEX trades on Testnet";
/** Values are in Testnet USDC, never in dollars. */
export const VALUE_UNIT = "USDC";

export type PortfolioAssetIdentity = { key: string; label: string; issuer?: string };
export type PortfolioPrice = { key: string; available: boolean; value: number; asOf: string };
export type PortfolioHistoryPoint = { timestamp: number; value: number | null };
export type PortfolioHolding = { identity: PortfolioAssetIdentity; quantity: number };

const DAY = 86_400_000;
export const HISTORY_DAYS = 30;

export function assetIdentity(balance: HorizonBalance): PortfolioAssetIdentity {
  if (balance.asset_type === "native") return { key: "native:XLM", label: "XLM" };
  const code = balance.asset_code ?? "Unknown";
  return { key: `classic:${code}:${balance.asset_issuer ?? "unknown"}`, label: code, issuer: balance.asset_issuer };
}

type PriceTable = { days: number[]; prices: Map<string, (number | null)[]>; updated: Map<string, number> };

/** Volume-weighted daily prices in Testnet USDC. Pairs trade against XLM, so other assets are priced through it. */
async function loadPrices(assets: PortfolioAssetIdentity[], now: number): Promise<PriceTable> {
  const from = Math.floor(now / DAY) * DAY - (HISTORY_DAYS - 1) * DAY;
  const days = Array.from({ length: HISTORY_DAYS }, (_, index) => from + index * DAY);
  const load = (asset: { code: string; issuer: string }) => fetchXlmTrades(asset, from, HISTORY_DAYS, DAY);
  const issued = assets.filter((asset) => asset.issuer && !(asset.label === testnetUsdc.code && asset.issuer === testnetUsdc.issuer));
  const [usdc, ...others] = await Promise.all([
    load(testnetUsdc),
    // One asset without a readable market must not hide the others.
    ...issued.map((asset) => load({ code: asset.label, issuer: asset.issuer! }).catch(() => [] as TradeBucket[])),
  ]);
  const daily = (rows: TradeBucket[], price: (row: TradeBucket) => number) => {
    let last: number | null = null;
    return days.map((day) => {
      const row = rows.find((entry) => entry.timestamp === day);
      if (row && row.xlm > 0 && row.asset > 0) last = price(row);
      return last;
    });
  };
  const latest = (rows: TradeBucket[]) => rows.length ? Math.min(now, rows[rows.length - 1].timestamp + DAY) : 0;
  const xlm = daily(usdc, (row) => row.asset / row.xlm);
  const prices = new Map<string, (number | null)[]>([["native:XLM", xlm], [`classic:${testnetUsdc.code}:${testnetUsdc.issuer}`, days.map(() => 1)]]);
  const updated = new Map<string, number>([["native:XLM", latest(usdc)], [`classic:${testnetUsdc.code}:${testnetUsdc.issuer}`, now]]);
  issued.forEach((asset, index) => {
    const inXlm = daily(others[index], (row) => row.xlm / row.asset);
    prices.set(asset.key, inXlm.map((price, day) => price === null || xlm[day] === null ? null : price * xlm[day]!));
    updated.set(asset.key, Math.min(latest(others[index]), latest(usdc)));
  });
  return { days, prices, updated };
}

export async function fetchPortfolioPricing(holdings: PortfolioHolding[], now = Date.now()) {
  const { days, prices, updated } = await loadPrices(holdings.map((holding) => holding.identity), now);
  const current: PortfolioPrice[] = holdings.map(({ identity }) => {
    const price = prices.get(identity.key)?.at(-1) ?? null;
    return { key: identity.key, available: price !== null, value: price ?? 0, asOf: new Date(updated.get(identity.key) || now).toISOString() };
  });
  const priced = holdings.filter(({ identity }) => current.find((price) => price.key === identity.key)?.available);
  // Today's holdings at each day's price. A day is left out unless every priced holding had a price by then.
  const history: PortfolioHistoryPoint[] = priced.length === 0 ? [] : days.map((timestamp, day) => {
    const values = priced.map(({ identity, quantity }) => {
      const price = prices.get(identity.key)?.[day] ?? null;
      return price === null ? null : price * quantity;
    });
    return { timestamp, value: values.includes(null) ? null : values.reduce<number>((sum, value) => sum + value!, 0) };
  });
  return { prices: current, history, fetchedAt: new Date(now).toISOString() };
}
