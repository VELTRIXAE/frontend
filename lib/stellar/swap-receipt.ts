import { Address, Asset, Networks, StrKey, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";
import { z } from "zod";
import { toBaseUnits } from "../amounts.ts";

type ReceiptNetwork = "testnet" | "mainnet";
const networkPassphrases = { testnet: Networks.TESTNET, mainnet: Networks.PUBLIC };
const horizonEndpoints = { testnet: "https://horizon-testnet.stellar.org", mainnet: "https://horizon.stellar.org" };

// Historical receipts remain readable even if the active Testnet contracts change.
const forwarder = "CBSQNTJMVJYWJJCIVELYWLLKO7KRR2JNJEVUZ2GIRB6O2HJRGOUYH4KW";
const aquariusRouter = "CBCFTQSPDBAIZ6R6PJQKSQWKNKWH2QIV3I4J72SHWBIK3ADRRAM5A6GD";
const assets = [
  Asset.native(),
  new Asset("VTXTEST", "GCAJANNSDG6ZRFZFPGGMZYWXZBA4YL2GW2SJMGL77S5XRU7EQFEX3LK6"),
];
const aquariusKnownAssets = [
  Asset.native(),
  new Asset("AQUA", "GAHPYWLK6YRN7CVYZOO4H3VDRZ7PVF5UJGLZCSPAEIKJE2XSWF5LAGER"),
];
const contractId = z.string().refine(StrKey.isValidContract);
const aquariusChain = z.array(z.tuple([
  z.array(contractId).min(2),
  z.instanceof(Uint8Array).refine(salt => salt.length === 32),
  contractId,
])).min(1);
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
  account: z.string().optional(),
  asset_type: z.string().optional(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
  amount: z.string().optional(),
});
const effectsSchema = z.object({ _embedded: z.object({ records: z.array(effectSchema) }) });

type Effect = z.infer<typeof effectSchema>;
type Transfer = "account_debited" | "account_credited";

function effectMatchesAsset(effect: Effect, asset: Asset) {
  return asset.isNative() ? effect.asset_type === "native" :
    effect.asset_code === asset.getCode() && effect.asset_issuer === asset.getIssuer();
}

function settledAmount(effects: Effect[], account: string, type: Transfer, asset: Asset, optional = false) {
  const matches = effects.filter(effect =>
    effect.account === account && effect.type === type && effectMatchesAsset(effect, asset));
  if (optional && matches.length === 0) return 0n;
  if (matches.length !== 1 || !matches[0].amount) throw new Error("Settlement effects are incomplete or ambiguous.");
  const amount = BigInt(toBaseUnits(matches[0].amount, 7));
  if (amount <= 0n) throw new Error("Settlement effects must have positive amounts.");
  return amount;
}

function identifyAquariusAsset(id: string, effects: Effect[], account: string, type: Transfer) {
  const known = aquariusKnownAssets.find(asset => asset.contractId(Networks.TESTNET) === id);
  if (known) return known;

  for (const effect of effects) {
    if (effect.account !== account || effect.type !== type || !effect.asset_code || !effect.asset_issuer ||
        !StrKey.isValidEd25519PublicKey(effect.asset_issuer) || !/^[A-Za-z0-9]{1,12}$/.test(effect.asset_code)) continue;
    const asset = new Asset(effect.asset_code, effect.asset_issuer);
    if (asset.contractId(Networks.TESTNET) === id) return asset;
  }
  return null;
}

type SwapTerms = {
  venue: "veltrixae" | "stellar-dex" | "aquarius";
  kind: "exactIn" | "exactOut";
  input: Asset;
  output: Asset;
  exactAmount: bigint;
  bound: bigint;
};

type SwapOperation = ReturnType<typeof TransactionBuilder.fromXDR>["operations"][number];

function readAquariusTerms(args: Parameters<typeof scValToNative>[0][], method: string, source: string, effects: Effect[]): SwapTerms | null {
  if (args.length !== 5 || (method !== "swap_chained" && method !== "swap_chained_strict_receive")) return null;
  const [user, chain, input, amount, guard] = args;
  if (user.type !== "scvAddress" || chain.type !== "scvVec" || input.type !== "scvAddress" ||
      amount.type !== "scvU128" || guard.type !== "scvU128" || Address.fromScVal(user).toString() !== source) return null;

  // Aquarius's signed route contains each hop's pool tokens, pool salt and output token.
  const parsed = aquariusChain.safeParse(scValToNative(chain));
  if (!parsed.success) return null;
  const inputId = Address.fromScVal(input).toString();
  let outputId = inputId;
  for (const [poolTokens, , next] of parsed.data) {
    if (next === outputId || !poolTokens.includes(outputId) || !poolTokens.includes(next)) return null;
    outputId = next;
  }
  if (inputId === outputId) return null;
  const inputAsset = identifyAquariusAsset(inputId, effects, source, "account_debited");
  const outputAsset = identifyAquariusAsset(outputId, effects, source, "account_credited");
  if (!inputAsset || !outputAsset) return null;
  return {
    venue: "aquarius",
    kind: method === "swap_chained" ? "exactIn" : "exactOut",
    input: inputAsset, output: outputAsset,
    exactAmount: BigInt(scValToNative(amount)), bound: BigInt(scValToNative(guard)),
  };
}

function readSwapTerms(operation: SwapOperation, source: string, maxTime: number, network: ReceiptNetwork, effects: Effect[]): SwapTerms | null {
  if (operation.source && operation.source !== source) return null;

  if (operation.type === "pathPaymentStrictSend" || operation.type === "pathPaymentStrictReceive") {
    if (operation.destination !== source || operation.sendAsset.equals(operation.destAsset)) return null;
    const exactIn = operation.type === "pathPaymentStrictSend";
    return {
      venue: "stellar-dex",
      kind: exactIn ? "exactIn" : "exactOut",
      input: operation.sendAsset,
      output: operation.destAsset,
      exactAmount: BigInt(toBaseUnits(exactIn ? operation.sendAmount : operation.destAmount, 7)),
      bound: BigInt(toBaseUnits(exactIn ? operation.destMin : operation.sendMax, 7)),
    };
  }

  if (network !== "testnet" || operation.type !== "invokeHostFunction" ||
      operation.func.type !== "hostFunctionTypeInvokeContract") return null;
  const invocation = operation.func.invokeContract;
  const contract = Address.fromScAddress(invocation.contractAddress).toString();
  const method = invocation.functionName.toString();
  if (contract === aquariusRouter) return readAquariusTerms(invocation.args, method, source, effects);
  if (contract !== forwarder || invocation.args.length !== 7) return null;
  if (method !== "swap_exact_tokens_for_tokens" && method !== "swap_tokens_for_exact_tokens") return null;

  const [input, output, amount, bound, , recipient, deadline] = invocation.args;
  const inputId = Address.fromScVal(input).toString();
  const outputId = Address.fromScVal(output).toString();
  const inputAsset = assets.find(asset => asset.contractId(Networks.TESTNET) === inputId);
  const outputAsset = assets.find(asset => asset.contractId(Networks.TESTNET) === outputId);
  if (!inputAsset || !outputAsset || inputAsset.equals(outputAsset) ||
      Address.fromScVal(recipient).toString() !== source ||
      amount.type !== "scvI128" || bound.type !== "scvI128" || deadline.type !== "scvU64") return null;

  if (maxTime === 0 || Number(scValToNative(deadline)) !== maxTime) {
    throw new Error("Published fee or signed swap limits are inconsistent.");
  }
  return {
    venue: "veltrixae",
    kind: method === "swap_exact_tokens_for_tokens" ? "exactIn" : "exactOut",
    input: inputAsset,
    output: outputAsset,
    exactAmount: BigInt(scValToNative(amount)),
    bound: BigInt(scValToNative(bound)),
  };
}

export function verifySwapReceipt(
  hash: string, transaction: z.infer<typeof transactionSchema>, effects: Effect[], network: ReceiptNetwork = "testnet",
) {
  const envelope = TransactionBuilder.fromXDR(transaction.envelope_xdr, networkPassphrases[network]);
  if (transaction.hash !== hash || Buffer.from(envelope.hash()).toString("hex") !== hash) {
    throw new Error("Transaction hash does not match the signed envelope.");
  }
  if ("innerTransaction" in envelope || envelope.operations.length !== 1 || !envelope.signatures.length) return null;
  const maxTime = Number(envelope.timeBounds?.maxTime ?? 0);
  const terms = readSwapTerms(envelope.operations[0], envelope.source, maxTime, network, effects);
  if (!terms) return null;

  const exactIn = terms.kind === "exactIn";
  const charged = BigInt(transaction.fee_charged);
  const feeLimit = BigInt(envelope.fee);
  if (terms.exactAmount <= 0n || terms.bound < 0n || (!exactIn && terms.bound === 0n) ||
      charged > feeLimit || !Number.isSafeInteger(maxTime) || maxTime < 0 || maxTime > 8_640_000_000_000) {
    throw new Error("Published fee or signed swap limits are inconsistent.");
  }

  let settledInput: string | null = null;
  let received: string | null = null;
  if (transaction.successful) {
    const grossInput = settledAmount(effects, envelope.source, "account_debited", terms.input);
    // The Aquarius strict-receive router pulls the signed cap and refunds unused input.
    const allowsRefund = terms.venue === "aquarius" && !exactIn;
    const refund = allowsRefund ? settledAmount(effects, envelope.source, "account_credited", terms.input, true) : 0n;
    if (allowsRefund && grossInput !== terms.bound) throw new Error("Aquarius debit does not match the signed input cap.");
    const debited = grossInput - refund;
    const credited = settledAmount(effects, envelope.source, "account_credited", terms.output);
    const withinLimits = exactIn
      ? debited === terms.exactAmount && credited >= terms.bound
      : credited === terms.exactAmount && debited <= terms.bound;
    if (!withinLimits || debited <= 0n || credited <= 0n) {
      throw new Error("Settlement effects do not match the signed swap limits.");
    }
    settledInput = debited.toString();
    received = credited.toString();
  }

  return {
    hash,
    success: transaction.successful,
    ledger: transaction.ledger,
    closeTime: transaction.created_at,
    venue: terms.venue,
    kind: terms.kind,
    forwarder: terms.venue === "veltrixae" ? forwarder : null,
    router: terms.venue === "aquarius" ? aquariusRouter : null,
    inputCode: terms.input.isNative() ? "XLM" : terms.input.getCode(),
    inputIssuer: terms.input.isNative() ? null : terms.input.getIssuer(),
    outputCode: terms.output.isNative() ? "XLM" : terms.output.getCode(),
    outputIssuer: terms.output.isNative() ? null : terms.output.getIssuer(),
    amountIn: exactIn ? terms.exactAmount.toString() : null,
    minimumOut: exactIn ? terms.bound.toString() : null,
    maximumIn: exactIn ? null : terms.bound.toString(),
    amountOut: exactIn ? null : terms.exactAmount.toString(),
    settledInput,
    received,
    maxFee: feeLimit.toString(),
    feeCharged: charged.toString(),
    deadline: maxTime === 0 ? null : new Date(maxTime * 1000).toISOString(),
  };
}

export function validReceiptHash(hash: string) {
  return transactionHash.test(hash);
}

export async function loadSwapReceipt(hash: string, horizonUrl?: string, network: ReceiptNetwork = "testnet") {
  if (!validReceiptHash(hash)) return { status: "invalid" } as const;
  const canonicalHash = hash.toLowerCase();
  const url = `${(horizonUrl ?? horizonEndpoints[network]).replace(/\/$/, "")}/transactions/${canonicalHash}`;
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
      if (effects.length >= 200) throw new Error("Settlement records exceeded the supported limit.");
    }
    const receipt = verifySwapReceipt(canonicalHash, transaction, effects, network);
    return receipt ? { status: "ready", receipt } as const : { status: "unsupported" } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}
