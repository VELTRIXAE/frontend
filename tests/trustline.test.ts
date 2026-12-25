// @vitest-environment node
import { Account, Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { beforeEach, expect, it, vi } from "vitest";
import type { Token } from "@/lib/api/schemas";
import { missingAsset, prepareAddAsset } from "@/lib/stellar/trustline";

const issuer = Keypair.random().publicKey();
const holder = Keypair.random().publicKey();
const horizon = vi.hoisted(() => ({ root: vi.fn(), loadAccount: vi.fn(), fetchBaseFee: vi.fn() }));
vi.mock("@stellar/stellar-sdk", async (load) => {
  const sdk = await load<typeof import("@stellar/stellar-sdk")>();
  return { ...sdk, Horizon: { ...sdk.Horizon, Server: function Server() { return horizon; } } };
});

const token: Token = { contract: "vtx", symbol: "VTXTEST", name: "Test", decimals: 7, asset: { code: "VTXTEST", issuer }, verification: "onchain-metadata-only" };
type Holder = NonNullable<Parameters<typeof missingAsset>[1]>;
const balances = (code?: string, by = issuer) => [
  { asset_type: "native", balance: "10" },
  ...(code ? [{ asset_type: "credit_alphanum12", balance: "0", asset_code: code, asset_issuer: by }] : []),
] as Holder["balances"];

beforeEach(() => {
  horizon.root.mockResolvedValue({ network_passphrase: Networks.TESTNET });
  horizon.loadAccount.mockImplementation(async () => new Account(holder, "1"));
  horizon.fetchBaseFee.mockResolvedValue(100);
});

it("matches held assets by code and issuer", () => {
  expect(missingAsset(token, { account_id: holder, balances: balances() })).toEqual({ code: "VTXTEST", issuer });
  expect(missingAsset(token, { account_id: holder, balances: balances("VTXTEST", holder) })).toEqual({ code: "VTXTEST", issuer });
  expect(missingAsset(token, { account_id: holder, balances: balances("VTXTEST") })).toBeUndefined();
  expect(missingAsset(token, { account_id: issuer, balances: balances() })).toBeUndefined();
  expect(missingAsset({ ...token, asset: { code: "XLM" } }, { account_id: holder, balances: balances() })).toBeUndefined();
  expect(missingAsset(token, undefined)).toBeUndefined();
});

it("builds one change-trust operation from the wallet's own account", async () => {
  const { transactionXdr, hash } = await prepareAddAsset({ code: "VTXTEST", issuer }, holder);
  const transaction = TransactionBuilder.fromXDR(transactionXdr, Networks.TESTNET);
  if ("innerTransaction" in transaction) throw new Error("unexpected fee bump");
  expect(transaction.source).toBe(holder);
  expect(transaction.fee).toBe("100");
  expect(transaction.operations).toHaveLength(1);
  expect(transaction.operations[0]).toMatchObject({ type: "changeTrust", line: { code: "VTXTEST", issuer } });
  expect(Buffer.from(transaction.hash())).toEqual(Buffer.from(hash));
});

it("refuses another network or an unusual fee", async () => {
  horizon.fetchBaseFee.mockResolvedValueOnce(100_001);
  await expect(prepareAddAsset({ code: "VTXTEST", issuer }, holder)).rejects.toThrow("fee is higher");
  horizon.root.mockResolvedValueOnce({ network_passphrase: Networks.PUBLIC });
  await expect(prepareAddAsset({ code: "VTXTEST", issuer }, holder)).rejects.toThrow("wrong network");
});
