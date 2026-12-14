import { Address, Asset, Networks, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";
import { z } from "zod";
import { toBaseUnits } from "../amounts.ts";

// Historical receipts remain readable even if the active Testnet contracts change.
const forwarder = "CBSQNTJMVJYWJJCIVELYWLLKO7KRR2JNJEVUZ2GIRB6O2HJRGOUYH4KW";
const assets = [
  Asset.native(),
  new Asset("VTXTEST", "GCAJANNSDG6ZRFZFPGGMZYWXZBA4YL2GW2SJMGL77S5XRU7EQFEX3LK6"),
];
const transactionHash = /^[0-9a-f]{64}$/i;
const units = z.string().regex(/^\d+$/);
const transactionSchema = z.object({
  hash: z.string(),
  ledger: z.number().int().positive(),
  successful: z.boolean(),
  created_at: z.iso.datetime(),
  fee_charged: units,
  envelope_xdr: z.string(),
});
const effectSchema = z.object({
  type: z.string(),
  account: z.string(),
  asset_type: z.string().optional(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
  amount: z.string().optional(),
});
const effectsSchema = z.object({ _embedded: z.object({ records: z.array(effectSchema) }) });

type Effect = z.infer<typeof effectSchema>;

function settledAmount(effects: Effect[], account: string, type: "account_debited" | "account_credited", asset: Asset) {
  const matches = effects.filter(effect => effect.account === account && effect.type === type && (
    asset.isNative() ? effect.asset_type === "native" :
      effect.asset_code === asset.getCode() && effect.asset_issuer === asset.getIssuer()
  ));
  if (matches.length !== 1 || !matches[0].amount) throw new Error("Settlement effects are incomplete or ambiguous.");
  return BigInt(toBaseUnits(matches[0].amount, 7));
}

export function verifySwapReceipt(hash: string, transaction: z.infer<typeof transactionSchema>, effects: Effect[]) {
  const envelope = TransactionBuilder.fromXDR(transaction.envelope_xdr, Networks.TESTNET);
  if (transaction.hash !== hash || Buffer.from(envelope.hash()).toString("hex") !== hash) {
    throw new Error("Transaction hash does not match the signed envelope.");
  }
  if ("innerTransaction" in envelope || envelope.operations.length !== 1 || !envelope.signatures.length) return null;
  const operation = envelope.operations[0];
  if (operation.type !== "invokeHostFunction" || operation.func.type !== "hostFunctionTypeInvokeContract") return null;
  const invocation = operation.func.invokeContract;
  if (Address.fromScAddress(invocation.contractAddress).toString() !== forwarder ||
      invocation.functionName.toString() !== "swap_exact_tokens_for_tokens" ||
      invocation.args.length !== 7 || (operation.source && operation.source !== envelope.source)) return null;

  const [input, output, amount, minimum, , recipient, deadline] = invocation.args;
  const inputAsset = assets.find(asset => asset.contractId(Networks.TESTNET) === Address.fromScVal(input).toString());
  const outputAsset = assets.find(asset => asset.contractId(Networks.TESTNET) === Address.fromScVal(output).toString());
  if (!inputAsset || !outputAsset || inputAsset === outputAsset ||
      Address.fromScVal(recipient).toString() !== envelope.source ||
      amount.type !== "scvI128" || minimum.type !== "scvI128" || deadline.type !== "scvU64") return null;

  const amountIn = BigInt(scValToNative(amount));
  const minimumOut = BigInt(scValToNative(minimum));
  const expiresAt = Number(scValToNative(deadline));
  const charged = BigInt(transaction.fee_charged);
  const feeLimit = BigInt(envelope.fee);
  if (amountIn <= 0n || minimumOut < 0n || charged > feeLimit || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= 0 || expiresAt > 8_640_000_000_000 || Number(envelope.timeBounds?.maxTime) !== expiresAt) {
    throw new Error("Published fee or signed swap limits are inconsistent.");
  }

  let received: string | null = null;
  if (transaction.successful) {
    const debited = settledAmount(effects, envelope.source, "account_debited", inputAsset);
    const credited = settledAmount(effects, envelope.source, "account_credited", outputAsset);
    if (debited !== amountIn || credited <= 0n || credited < minimumOut) {
      throw new Error("Settlement effects do not match the signed swap limits.");
    }
    received = credited.toString();
  }
  return {
    hash,
    success: transaction.successful,
    ledger: transaction.ledger,
    closeTime: transaction.created_at,
    forwarder,
    inputCode: inputAsset.isNative() ? "XLM" : inputAsset.getCode(),
    outputCode: outputAsset.isNative() ? "XLM" : outputAsset.getCode(),
    amountIn: amountIn.toString(),
    minimumOut: minimumOut.toString(),
    received,
    maxFee: feeLimit.toString(),
    feeCharged: charged.toString(),
    deadline: new Date(expiresAt * 1000).toISOString(),
  };
}

export function validReceiptHash(hash: string) {
  return transactionHash.test(hash);
}

export async function loadSwapReceipt(hash: string, horizonUrl = "https://horizon-testnet.stellar.org") {
  if (!validReceiptHash(hash)) return { status: "invalid" } as const;
  const canonicalHash = hash.toLowerCase();
  const url = `${horizonUrl.replace(/\/$/, "")}/transactions/${canonicalHash}`;
  try {
    const options = { cache: "no-store", signal: AbortSignal.timeout(8_000) } as const;
    const response = await fetch(url, options);
    if (response.status === 404) return { status: "not-found" } as const;
    if (!response.ok) throw new Error("Horizon transaction lookup failed.");
    const transaction = transactionSchema.parse(await response.json());
    let effects: Effect[] = [];
    if (transaction.successful) {
      const response = await fetch(`${url}/effects?limit=200`, options);
      if (!response.ok) throw new Error("Horizon settlement lookup failed.");
      effects = effectsSchema.parse(await response.json())._embedded.records;
      if (effects.length === 200) throw new Error("Settlement records exceeded the supported limit.");
    }
    const receipt = verifySwapReceipt(canonicalHash, transaction, effects);
    return receipt ? { status: "ready", receipt } as const : { status: "unsupported" } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}
