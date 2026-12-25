import { Address, Contract, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import type { Pool, Readiness } from "@/lib/api/schemas";
import { config, networkPassphrase } from "@/lib/config";

/** About 115 days at five seconds a ledger. */
export const KEEP_AWAKE_LEDGERS = 2_000_000;
const RENEW_BELOW_LEDGERS = 1_500_000;
export const LEDGER_SECONDS = 5;
/** Rent for 2,000,000 ledgers is about 50 test XLM. The wallet shows the exact fee before anything is signed. */
export const MAX_WAKE_FEE_STROOPS = 1_000_000_000n;

type VerifiedContracts = NonNullable<Readiness["verifiedContracts"]>;
type PoolIdentity = Pick<Pool, "id" | "token0" | "token1">;
export type ContractState = { asleep: xdr.LedgerKey[]; expiring: xdr.LedgerKey[]; ledgersLeft: number };
export type WakeStep = { kind: "restore" | "extend"; transactionXdr: string; hash: Uint8Array; fee: string };

/** The ledger entries a swap reads: contract instances, their code, and the pool's token balances. */
export function swapLedgerKeys(contracts: VerifiedContracts, pools: PoolIdentity[]): xdr.LedgerKey[] {
  const verified = [contracts.factory, contracts.router, ...(contracts.aggregator ? [contracts.aggregator] : [])];
  const code = (hash: string) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Uint8Array.from(hash.match(/../g)!, (byte) => Number.parseInt(byte, 16)) as never }));
  const balance = (token: string, pool: string) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(token).toScAddress(),
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Balance"), new Address(pool).toScVal()]),
    durability: xdr.ContractDataDurability.persistent,
  }));
  const keys = [
    ...verified.map((contract) => new Contract(contract.id).getFootprint()),
    ...verified.map((contract) => code(contract.wasmSha256)),
    ...pools.flatMap((pool) => [pool.token0, pool.token1].flatMap((token) => [new Contract(token).getFootprint(), balance(token, pool.id)])),
  ];
  return [...new Map(keys.map((key) => [key.toXDR("base64"), key])).values()];
}

export async function readContractState(keys: xdr.LedgerKey[], server = new rpc.Server(config.rpcUrl)): Promise<ContractState> {
  const { entries, latestLedger } = await server.getLedgerEntries(...keys);
  const found = new Map(entries.map((entry) => [entry.key.toXDR("base64"), entry.liveUntilLedgerSeq]));
  const state: ContractState = { asleep: [], expiring: [], ledgersLeft: Number.POSITIVE_INFINITY };
  for (const key of keys) {
    const liveUntil = found.get(key.toXDR("base64"));
    if (liveUntil === undefined) continue;
    const left = liveUntil - latestLedger;
    if (left < 0) state.asleep.push(key);
    if (left < RENEW_BELOW_LEDGERS) state.expiring.push(key);
    state.ledgersLeft = Math.min(state.ledgersLeft, Math.max(0, left));
  }
  if (!Number.isFinite(state.ledgersLeft)) throw new Error("The contracts were not found on Stellar Testnet.");
  return state;
}

/** Builds the next unsigned step, or nothing when the contracts are awake and will stay so. */
export async function prepareWakeStep(account: string, state: ContractState, server = new rpc.Server(config.rpcUrl)): Promise<WakeStep | undefined> {
  const kind = state.asleep.length ? "restore" : state.expiring.length ? "extend" : undefined;
  if (!kind) return undefined;
  if ((await server.getNetwork()).passphrase !== networkPassphrase) throw new Error("Stellar RPC is on the wrong network. Switch to Testnet.");
  const footprint = new SorobanDataBuilder();
  if (kind === "restore") footprint.setFootprint([], state.asleep); else footprint.setFootprint(state.expiring, []);
  const transaction = new TransactionBuilder(await server.getAccount(account), { fee: "100", networkPassphrase })
    .addOperation(kind === "restore" ? Operation.restoreFootprint({}) : Operation.extendFootprintTtl({ extendTo: KEEP_AWAKE_LEDGERS }))
    .setSorobanData(footprint.build())
    .setTimeout(300)
    .build();
  const prepared = await server.prepareTransaction(transaction);
  if (BigInt(prepared.fee) > MAX_WAKE_FEE_STROOPS) throw new Error(`Stellar asks for ${(Number(prepared.fee) / 1e7).toFixed(2)} test XLM, which is above this app's limit, so nothing was prepared.`);
  return { kind, transactionXdr: prepared.toXDR(), hash: prepared.hash(), fee: prepared.fee };
}
