// @vitest-environment node
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { classicSwapTokens, prepareClassicSwap, quoteClassicSwap } from "@/lib/stellar/classic-swap";

const [xlm, usdc, aqua] = classicSwapTokens;
const request = { tokenIn: xlm.contract, tokenOut: aqua.contract, amount: "1000000", kind: "exactIn" as const };
const owner = Keypair.random().publicKey();
const record = {
  source_asset_type: "native", source_amount: "0.1",
  destination_asset_type: "credit_alphanum4", destination_asset_code: "AQUA", destination_asset_issuer: aqua.asset!.issuer!,
  destination_amount: "5",
  path: [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: usdc.asset!.issuer! }],
};
const paths = (...records: Array<typeof record>) => Response.json({ _embedded: { records } });

afterEach(() => vi.unstubAllGlobals());

describe("Stellar DEX Testnet swaps", () => {
  it("matches the selected issuer, exact amount and latest route guard", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(paths(
      { ...record, destination_asset_issuer: usdc.asset!.issuer!, destination_amount: "999" },
      { ...record, source_amount: "1", destination_amount: "100" },
      record,
    )));
    const quote = await quoteClassicSwap(request);
    expect(quote.amountOut).toBe("50000000");
    expect(quote.minimumReceived).toBe("49750000");
    expect(quote.path[0].getIssuer()).toBe(usdc.asset!.issuer);
    const [called] = vi.mocked(fetch).mock.calls[0];
    expect(new URL(String(called)).searchParams.get("destination_assets")).toBe(`AQUA:${aqua.asset!.issuer}`);
  });

  it("rejects a missing route before preparing an envelope", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(paths()));
    await expect(quoteClassicSwap(request)).rejects.toThrow("No funded Stellar DEX route");
  });

  it("cannot prepare an expired quote", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(paths(record)));
    const quote = await quoteClassicSwap(request);
    await expect(prepareClassicSwap({ ...quote, expiresAt: Date.now() - 1 }, owner)).rejects.toThrow("quote expired");
  });
});
