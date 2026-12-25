import { afterEach, expect, it, vi } from "vitest";
import { assetIdentity, fetchPortfolioPricing } from "@/lib/pricing/portfolio-pricing";
import { testnetUsdc } from "@/lib/stellar/trade-history";

const DAY = 86_400_000;
const today = Math.floor(Date.UTC(2026, 11, 25) / DAY) * DAY;
const now = today + 10 * 3_600_000;
const issuer = "GAHPYWLK6YRN7CVYZOO4H3VDRZ7PVF5UJGLZCSPAEIKJE2XSWF5LAGER";
const xlm = { identity: assetIdentity({ balance: "10", asset_type: "native" }), quantity: 10 };
const usdc = { identity: assetIdentity({ balance: "5", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: testnetUsdc.issuer }), quantity: 5 };
const aqua = { identity: assetIdentity({ balance: "100", asset_type: "credit_alphanum4", asset_code: "AQUA", asset_issuer: issuer }), quantity: 100 };
const row = (timestamp: number, base: string, counter: string) => ({ timestamp: String(timestamp), base_volume: base, counter_volume: counter });

function horizon(rows: Record<string, unknown[] | number>) {
  const mock = vi.fn(async (url: URL) => {
    const reply = rows[url.searchParams.get("counter_asset_code")!] ?? [];
    return typeof reply === "number" ? new Response("{}", { status: reply }) : new Response(JSON.stringify({ _embedded: { records: reply } }));
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
afterEach(() => vi.unstubAllGlobals());

it("prices holdings in Testnet USDC through XLM and carries the last trade forward", async () => {
  horizon({ USDC: [row(today - 2 * DAY, "10", "20"), row(today, "10", "30")], AQUA: [row(today - DAY, "1", "50")] });
  const { prices, history } = await fetchPortfolioPricing([xlm, usdc, aqua], now);
  expect(prices.map((price) => [price.available, price.value])).toEqual([[true, 3], [true, 1], [true, 3 / 50]]);
  expect(prices[0].asOf).toBe(new Date(now).toISOString());
  expect(history).toHaveLength(30);
  expect(history.at(-1)!.value).toBeCloseTo(10 * 3 + 5 + 100 * (3 / 50));
  expect(history.at(-2)!.value).toBeCloseTo(10 * 2 + 5 + 100 * (2 / 50));
  expect(history.at(-3)!.value).toBeNull();
});

it("leaves an asset without trades out of the value instead of pricing it at zero", async () => {
  horizon({ USDC: [row(today, "10", "20")], AQUA: 503 });
  const { prices, history } = await fetchPortfolioPricing([xlm, aqua], now);
  expect(prices.map((price) => price.available)).toEqual([true, false]);
  expect(history.at(-1)!.value).toBe(20);
});

it("does not treat another issuer's USDC as the traded one and reports a failed source", async () => {
  const mock = horizon({ USDC: [row(today, "10", "20")] });
  const lookalike = { identity: assetIdentity({ balance: "5", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer }), quantity: 5 };
  await fetchPortfolioPricing([lookalike], now);
  expect(mock.mock.calls.map(([url]) => url.searchParams.get("counter_asset_issuer"))).toEqual([testnetUsdc.issuer, issuer]);
  horizon({ USDC: 503 });
  await expect(fetchPortfolioPricing([xlm], now)).rejects.toThrow("could not load trade history");
});
