// @vitest-environment node
import { Account, Address, Contract, Keypair, Networks, StrKey, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import type { PreparedSwap, Quote, QuoteRequest } from "@/lib/api/schemas";
import { reviewPreparedSwap } from "@/lib/stellar/verified-swap";

const TESTNET_SWAP_CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 3));
const account = Keypair.random().publicKey();
const tokenIn = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const tokenOut = StrKey.encodeContract(Buffer.alloc(32, 2));
const route = { path: [tokenIn, tokenOut], pools: ["test-pool"], protocol: "constant-product", amountIn: "1000000", amountOut: "99600698", fees: [], priceImpactBps: 40 } as const;
const now = 1_797_000_000_000;
const expiry = now + 15_000;
const request: QuoteRequest = { kind: "exactIn", tokenIn, tokenOut, amount: "1000000", slippageBps: 50, maxHops: 3 };
const quote: Quote = {
  network: "testnet", kind: "exactIn", tokenIn, tokenOut,
  amountIn: request.amount, amountOut: "99600698", minimumReceived: "99000000", maximumInput: request.amount,
  slippageBps: 50, routes: [{ ...route, path: [...route.path], pools: [...route.pools], fees: [] }],
  selectedRoute: { ...route, path: [...route.path], pools: [...route.pools], fees: [] },
  ledger: 12, observedAt: now, expiresAt: expiry, executable: false, networkFee: null,
};

function prepared(recipient: string, totalFee = "100", transactionExpiresAt?: number): PreparedSwap {
  const deadline = transactionExpiresAt ?? expiry;
  const path = quote.selectedRoute.path.map((token) => new Address(token).toScVal());
  const distribution = xdr.ScVal.scvVec([xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("bytes"), val: xdr.ScVal.scvVoid() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("parts"), val: nativeToScVal(1, { type: "u32" }) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("path"), val: xdr.ScVal.scvVec(path) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("protocol_id"), val: nativeToScVal(0, { type: "u32" }) }),
  ])]);
  const operation = new Contract(TESTNET_SWAP_CONTRACT).call("swap_exact_tokens_for_tokens",
    path[0], path[1], nativeToScVal(1000000n, { type: "i128" }), nativeToScVal(99000000n, { type: "i128" }),
    distribution, new Address(recipient).toScVal(), nativeToScVal(BigInt(deadline / 1000), { type: "u64" }));
  const tx = new TransactionBuilder(new Account(account, "0"), { fee: totalFee, networkPassphrase: Networks.TESTNET })
    .addOperation(operation).setTimebounds(0, deadline / 1000).build();
  return { transactionXdr: tx.toXDR(), resourceFee: "0", totalFee, ledger: 12, network: "testnet", aggregator: TESTNET_SWAP_CONTRACT, quote, transactionExpiresAt, requiresWalletSignature: true, submitted: false };
}

it("accepts matching unsigned XDR even when the indicative quote is read-only", () => {
  expect(reviewPreparedSwap(prepared(account), quote, request, account, TESTNET_SWAP_CONTRACT, now)).toHaveLength(32);
});

it("rejects a different recipient or an excessive fee before prompting the wallet", () => {
  expect(() => reviewPreparedSwap(prepared(Keypair.random().publicKey()), quote, request, account, TESTNET_SWAP_CONTRACT, now)).toThrow(/different contract|unexpected authorization/);
  expect(() => reviewPreparedSwap(prepared(account, "1000001"), quote, request, account, TESTNET_SWAP_CONTRACT, now)).toThrow(/unexpected account, fee/);
});

it("rejects missing or mismatched deployment configuration", () => {
  expect(() => reviewPreparedSwap(prepared(account), quote, request, account, "", now)).toThrow(/verified Testnet swap contract/);
  expect(() => reviewPreparedSwap(prepared(account), quote, request, account, tokenOut, now)).toThrow(/differs from the reviewed quote/);
});

it("checks a separate signing deadline against the envelope and contract arguments", () => {
  const fresh = prepared(account, "100", now + 120_000);
  expect(reviewPreparedSwap(fresh, quote, request, account, TESTNET_SWAP_CONTRACT, now + 25_000)).toHaveLength(32);
  expect(() => reviewPreparedSwap({ ...fresh, transactionExpiresAt: now + 119_000 }, quote, request, account, TESTNET_SWAP_CONTRACT, now)).toThrow(/unexpected account, fee, or expiry/);
  expect(() => reviewPreparedSwap(prepared(account, "100", now + 180_000), quote, request, account, TESTNET_SWAP_CONTRACT, now)).toThrow(/invalid deadline/);
});
