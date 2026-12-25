// @vitest-environment node
import { Account, Keypair, Networks, StrKey, TransactionBuilder, type rpc } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import { KEEP_AWAKE_LEDGERS, prepareWakeStep, readContractState, swapLedgerKeys } from "@/lib/stellar/contract-state";

const id = (byte: number) => StrKey.encodeContract(Buffer.alloc(32, byte));
const amm = { id: id(1), wasmSha256: "ab".repeat(32) };
const contracts = { factory: amm, router: amm, aggregator: { id: id(2), wasmSha256: "cd".repeat(32) } };
const keys = swapLedgerKeys(contracts, [{ id: id(1), token0: id(3), token1: id(4) }]);
const account = Keypair.random().publicKey();

const ledger = (liveUntil: (index: number) => number | undefined) => ({
  getLedgerEntries: vi.fn(async (...asked: typeof keys) => ({
    latestLedger: 1_000,
    entries: asked.flatMap((key, index) => liveUntil(index) === undefined ? [] : [{ key, liveUntilLedgerSeq: liveUntil(index) }]),
  })),
}) as unknown as rpc.Server;

const builder = (fee = "32286322", passphrase = Networks.TESTNET as string) => {
  const prepareTransaction = vi.fn(async (transaction: { toXDR(): string }) => {
    const copy = TransactionBuilder.fromXDR(transaction.toXDR(), Networks.TESTNET);
    return { fee, toXDR: () => copy.toXDR(), hash: () => copy.hash() };
  });
  return { server: { getNetwork: async () => ({ passphrase }), getAccount: async () => new Account(account, "1"), prepareTransaction } as unknown as rpc.Server, prepareTransaction };
};

it("covers each instance, code and pool balance once", () => {
  // Shared AMM, forwarder, two codes, two token contracts and two pool balances.
  expect(keys).toHaveLength(8);
  expect(new Set(keys.map((key) => key.toXDR("base64"))).size).toBe(8);
});

it("separates sleeping, expiring and healthy entries and ignores ones that do not exist", async () => {
  const state = await readContractState(keys, ledger((index) => index === 0 ? 0 : index === 1 ? 5_000 : index === 2 ? undefined : 3_000_000));
  expect(state.asleep).toEqual([keys[0]]);
  expect(state.expiring).toEqual([keys[0], keys[1]]);
  expect(state.ledgersLeft).toBe(0);
  await expect(readContractState(keys, ledger(() => undefined))).rejects.toThrow("not found");
});

it("restores sleeping entries first, extends after that and then has nothing left to do", async () => {
  const { server } = builder();
  const restore = await prepareWakeStep(account, { asleep: [keys[0]], expiring: keys.slice(0, 2), ledgersLeft: 0 }, server);
  expect(restore?.kind).toBe("restore");
  const operation = (xdr: string) => {
    const transaction = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    if ("innerTransaction" in transaction) throw new Error("unexpected fee bump");
    expect(transaction.source).toBe(account);
    expect(transaction.operations).toHaveLength(1);
    return transaction.operations[0];
  };
  expect(operation(restore!.transactionXdr).type).toBe("restoreFootprint");
  // Measured on Testnet on 25 December 2026: 50.25 XLM for 2,000,000 ledgers.
  const extend = await prepareWakeStep(account, { asleep: [], expiring: keys, ledgersLeft: 10 }, builder("502511192").server);
  expect(operation(extend!.transactionXdr)).toMatchObject({ type: "extendFootprintTtl", extendTo: KEEP_AWAKE_LEDGERS });
  expect(await prepareWakeStep(account, { asleep: [], expiring: [], ledgersLeft: 3_000_000 }, server)).toBeUndefined();
});

it("refuses an unexpected fee or network before the wallet opens", async () => {
  const state = { asleep: [keys[0]], expiring: [], ledgersLeft: 0 };
  await expect(prepareWakeStep(account, state, builder("1000000001").server)).rejects.toThrow("above this app's limit");
  const wrong = builder("1", Networks.PUBLIC);
  await expect(prepareWakeStep(account, state, wrong.server)).rejects.toThrow("wrong network");
  expect(wrong.prepareTransaction).not.toHaveBeenCalled();
});
