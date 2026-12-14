// @vitest-environment node
import { Account, Address, Asset, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSwapReceipt, verifySwapReceipt } from "@/lib/stellar/swap-receipt";

const signer = Keypair.random();
const account = signer.publicKey();
const forwarder = "CBSQNTJMVJYWJJCIVELYWLLKO7KRR2JNJEVUZ2GIRB6O2HJRGOUYH4KW";
const issuer = "GCAJANNSDG6ZRFZFPGGMZYWXZBA4YL2GW2SJMGL77S5XRU7EQFEX3LK6";
const tokenAddress = (asset: Asset) => new Address(asset.contractId(Networks.TESTNET)).toScVal();
const effects = [
  { account, type: "account_debited", asset_type: "native", amount: "0.0120000" },
  { account, type: "account_credited", asset_type: "credit_alphanum12", asset_code: "VTXTEST", asset_issuer: issuer, amount: "1.1038527" },
];

function signedTransaction(contract = forwarder) {
  const source = new Account(account, "0");
  const envelope = new TransactionBuilder(source, {
    fee: "20523",
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: 1797063780 },
  }).addOperation(new Contract(contract).call(
    "swap_exact_tokens_for_tokens",
    tokenAddress(Asset.native()),
    tokenAddress(new Asset("VTXTEST", issuer)),
    nativeToScVal(120000n, { type: "i128" }),
    nativeToScVal(10983334n, { type: "i128" }),
    xdr.ScVal.scvVec([]),
    new Address(account).toScVal(),
    nativeToScVal(1797063780n, { type: "u64" }),
  )).build();
  envelope.sign(signer);
  return {
    hash: Buffer.from(envelope.hash()).toString("hex"),
    ledger: 6207934,
    successful: true,
    created_at: "2026-12-12T08:15:21Z",
    fee_charged: "15542",
    envelope_xdr: envelope.toXDR(),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("public Testnet swap receipts", () => {
  it("cross-checks the signed limits, actual fees and matched settlement effects", () => {
    const tx = signedTransaction();
    expect(verifySwapReceipt(tx.hash, tx, effects)).toMatchObject({
      success: true, inputCode: "XLM", outputCode: "VTXTEST", amountIn: "120000",
      minimumOut: "10983334", received: "11038527", maxFee: "20523", feeCharged: "15542",
    });
  });

  it("does not assign a settled amount to a failed swap", () => {
    const tx = signedTransaction();
    expect(verifySwapReceipt(tx.hash, { ...tx, successful: false }, [])).toMatchObject({
      success: false, received: null, feeCharged: "15542",
    });
  });

  it("rejects a mismatched hash, another contract, ambiguous effects, and a settlement below the minimum", () => {
    const tx = signedTransaction();
    const other = signedTransaction(Asset.native().contractId(Networks.TESTNET));
    expect(verifySwapReceipt(other.hash, other, effects)).toBeNull();
    expect(() => verifySwapReceipt("f".repeat(64), tx, effects)).toThrow(/hash/);
    expect(() => verifySwapReceipt(tx.hash, tx, [...effects, effects[1]])).toThrow(/ambiguous/);
    expect(() => verifySwapReceipt(tx.hash, tx, [effects[0], { ...effects[1], amount: "1.0000000" }])).toThrow(/limits/);
  });

  it("loads a portable receipt from public Testnet Horizon without app configuration", async () => {
    const tx = signedTransaction();
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(tx))
      .mockResolvedValueOnce(Response.json({ _embedded: { records: effects } }));
    vi.stubGlobal("fetch", fetch);

    await expect(loadSwapReceipt(tx.hash.toUpperCase())).resolves.toMatchObject({
      status: "ready",
      receipt: { hash: tx.hash, success: true, received: "11038527", feeCharged: "15542" },
    });
    const url = `https://horizon-testnet.stellar.org/transactions/${tx.hash}`;
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([url, `${url}/effects?limit=200`]);
  });

  it("distinguishes missing ledger evidence from an unavailable source and skips requests for invalid hashes", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    await expect(loadSwapReceipt("../bad")).resolves.toEqual({ status: "invalid" });
    expect(fetch).not.toHaveBeenCalled();
    await expect(loadSwapReceipt("a".repeat(64))).resolves.toEqual({ status: "not-found" });
    await expect(loadSwapReceipt("a".repeat(64))).resolves.toEqual({ status: "unavailable" });
  });
});
