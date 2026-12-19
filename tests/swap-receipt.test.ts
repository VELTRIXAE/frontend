// @vitest-environment node
import { Account, Address, Asset, Contract, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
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

function signedTransaction(contract = forwarder, exactOut = false) {
  const source = new Account(account, "0");
  const envelope = new TransactionBuilder(source, {
    fee: "20523",
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: 1797063780 },
  }).addOperation(new Contract(contract).call(
    exactOut ? "swap_tokens_for_exact_tokens" : "swap_exact_tokens_for_tokens",
    tokenAddress(Asset.native()),
    tokenAddress(new Asset("VTXTEST", issuer)),
    nativeToScVal(exactOut ? 11038527n : 120000n, { type: "i128" }),
    nativeToScVal(exactOut ? 121000n : 10983334n, { type: "i128" }),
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

function stellarDexTransaction(exactOut: boolean, network: string = Networks.TESTNET, destination = account) {
  const assets = { sendAsset: Asset.native(), destAsset: new Asset("VTXTEST", issuer), destination };
  const operation = exactOut
    ? Operation.pathPaymentStrictReceive({ ...assets, sendMax: "0.0121000", destAmount: "1.1038527" })
    : Operation.pathPaymentStrictSend({ ...assets, sendAmount: "0.0120000", destMin: "1.0983334" });
  const tx = new TransactionBuilder(new Account(account, "0"), {
    fee: "100", networkPassphrase: network,
  }).addOperation(operation).setTimeout(0).build();
  tx.sign(signer);
  return {
    hash: Buffer.from(tx.hash()).toString("hex"),
    ledger: 6207934,
    successful: true,
    created_at: "2026-12-12T08:15:21Z",
    fee_charged: "100",
    envelope_xdr: tx.toXDR(),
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

  it("checks exact-output settlement and the signed maximum input", () => {
    const tx = signedTransaction(forwarder, true);
    expect(verifySwapReceipt(tx.hash, tx, effects)).toMatchObject({
      venue: "veltrixae", kind: "exactOut", maximumIn: "121000", amountOut: "11038527",
      settledInput: "120000", received: "11038527", amountIn: null, minimumOut: null,
    });
    expect(() => verifySwapReceipt(tx.hash, tx, [{ ...effects[0], amount: "0.0121001" }, effects[1]])).toThrow(/limits/);
    expect(() => verifySwapReceipt(tx.hash, tx, [effects[0], { ...effects[1], amount: "1.1038528" }])).toThrow(/limits/);
    expect(verifySwapReceipt(tx.hash, { ...tx, successful: false }, [])).toMatchObject({
      maximumIn: "121000", amountOut: "11038527", settledInput: null, received: null,
    });
  });

  it("verifies both modes of self-directed Stellar DEX path payments", () => {
    const exactIn = stellarDexTransaction(false);
    expect(verifySwapReceipt(exactIn.hash, exactIn, effects)).toMatchObject({
      venue: "stellar-dex", kind: "exactIn", amountIn: "120000", minimumOut: "10983334",
      settledInput: "120000", received: "11038527", outputIssuer: issuer, deadline: null, forwarder: null,
    });
    const exactOut = stellarDexTransaction(true);
    expect(verifySwapReceipt(exactOut.hash, exactOut, effects)).toMatchObject({
      venue: "stellar-dex", kind: "exactOut", maximumIn: "121000", amountOut: "11038527",
      settledInput: "120000", received: "11038527",
    });
  });

  it("rejects different recipients and effects attributed to the wrong asset issuer", () => {
    const other = Keypair.random().publicKey();
    const payment = stellarDexTransaction(false, Networks.TESTNET, other);
    expect(verifySwapReceipt(payment.hash, payment, effects)).toBeNull();
    const trade = stellarDexTransaction(false);
    expect(() => verifySwapReceipt(trade.hash, trade, [effects[0], { ...effects[1], asset_issuer: other }])).toThrow(/effects/);
  });

  it("uses the selected network passphrase and keeps Testnet contracts off Mainnet", () => {
    const trade = stellarDexTransaction(true, Networks.PUBLIC);
    expect(verifySwapReceipt(trade.hash, trade, effects, "mainnet")).toMatchObject({
      venue: "stellar-dex", kind: "exactOut",
    });
    expect(() => verifySwapReceipt(trade.hash, trade, effects)).toThrow(/hash/);

    const tx = signedTransaction();
    const mainnetEnvelope = TransactionBuilder.fromXDR(tx.envelope_xdr, Networks.PUBLIC);
    const hash = Buffer.from(mainnetEnvelope.hash()).toString("hex");
    expect(verifySwapReceipt(hash, { ...tx, hash }, effects, "mainnet")).toBeNull();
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

const aquaRouter = "CBCFTQSPDBAIZ6R6PJQKSQWKNKWH2QIV3I4J72SHWBIK3ADRRAM5A6GD";
const aquaIssuer = "GAHPYWLK6YRN7CVYZOO4H3VDRZ7PVF5UJGLZCSPAEIKJE2XSWF5LAGER";
const xlm = Asset.native();
const aqua = new Asset("AQUA", aquaIssuer);
const usdc = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

function aquariusTransaction(exactOut: boolean, output = aqua, recipient = account, router = aquaRouter) {
  const chain = xdr.ScVal.scvVec([
    xdr.ScVal.scvVec([
      xdr.ScVal.scvVec([tokenAddress(xlm), tokenAddress(output)]),
      xdr.ScVal.scvBytes(Buffer.alloc(32)),
      tokenAddress(output),
    ]),
  ]);
  const tx = new TransactionBuilder(new Account(account, "0"), {
    fee: "2000000", networkPassphrase: Networks.TESTNET,
  }).addOperation(new Contract(router).call(
    exactOut ? "swap_chained_strict_receive" : "swap_chained",
    new Address(recipient).toScVal(), chain, tokenAddress(xlm),
    nativeToScVal(exactOut ? 1000000n : 333n, { type: "u128" }),
    nativeToScVal(exactOut ? 337n : 900000n, { type: "u128" }),
  )).setTimeout(0).build();
  tx.sign(signer);
  return {
    hash: Buffer.from(tx.hash()).toString("hex"),
    ledger: 6328590,
    successful: true,
    created_at: "2026-12-19T07:50:05Z",
    fee_charged: "883155",
    envelope_xdr: tx.toXDR(),
  };
}

describe("Aquarius Testnet router receipts", () => {
  const sent = { account, type: "account_debited", asset_type: "native", amount: "0.0000337" };
  const refund = { account, type: "account_credited", asset_type: "native", amount: "0.0000004" };
  const received = { account, type: "account_credited", asset_type: "credit_alphanum4",
    asset_code: "AQUA", asset_issuer: aquaIssuer, amount: "0.1000000" };

  it("matches the exact-input amount and minimum to the signed route's classic assets", () => {
    const trade = aquariusTransaction(false, usdc);
    const credited = { ...received, asset_code: usdc.getCode(), asset_issuer: usdc.getIssuer() };
    expect(verifySwapReceipt(trade.hash, trade, [{ ...sent, amount: "0.0000333" }, credited])).toMatchObject({
      venue: "aquarius", router: aquaRouter, kind: "exactIn", amountIn: "333", minimumOut: "900000",
      outputCode: "USDC", outputIssuer: usdc.getIssuer(), received: "1000000",
    });
  });

  it("reconciles the strict-receive refund against the gross debit and signed cap", () => {
    const trade = aquariusTransaction(true);
    expect(verifySwapReceipt(trade.hash, trade, [sent, received, refund])).toMatchObject({
      venue: "aquarius", kind: "exactOut", maximumIn: "337", amountOut: "1000000", settledInput: "333",
    });
    expect(() => verifySwapReceipt(trade.hash, trade, [{ ...sent, amount: "0.0000338" }, received, refund]))
      .toThrow(/signed input cap/);
    expect(() => verifySwapReceipt(trade.hash, trade, [sent, received, refund, refund])).toThrow(/ambiguous/);
    expect(() => verifySwapReceipt(trade.hash, trade, [sent, { ...received, asset_issuer: issuer }, refund]))
      .toThrow(/effects/);
  });

  it("recognizes only the pinned Testnet router and transactions paying their source", () => {
    for (const trade of [aquariusTransaction(true, aqua, Keypair.random().publicKey()),
      aquariusTransaction(true, aqua, account, forwarder)]) {
      expect(verifySwapReceipt(trade.hash, trade, [sent, received, refund])).toBeNull();
    }
    const trade = aquariusTransaction(true);
    const mainnetHash = Buffer.from(TransactionBuilder.fromXDR(trade.envelope_xdr, Networks.PUBLIC).hash()).toString("hex");
    expect(verifySwapReceipt(mainnetHash, { ...trade, hash: mainnetHash }, [sent, received, refund], "mainnet")).toBeNull();
  });
});
