import { Address, Contract, Networks, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { PreparedSwap, Quote, QuoteRequest } from "@/lib/api/schemas";

const MAX_TESTNET_SWAP_FEE_STROOPS = 1_000_000n;

export function reviewPreparedSwap(prepared: PreparedSwap, accepted: Quote, request: QuoteRequest, account: string, expectedContract: string, now = Date.now()) {
  if (!expectedContract) throw new Error("A verified Testnet swap contract is required.");
  const quote = prepared.quote;
  const path = quote.selectedRoute.path;
  if (
    prepared.network !== "testnet" || prepared.aggregator !== expectedContract ||
    request.kind !== "exactIn" || quote.kind !== "exactIn" ||
    quote.tokenIn !== request.tokenIn || quote.tokenOut !== request.tokenOut ||
    quote.amountIn !== request.amount || quote.slippageBps !== request.slippageBps ||
    BigInt(quote.minimumReceived) < BigInt(accepted.minimumReceived) ||
    path.length < 2 || path.length > 4 || new Set(path).size !== path.length ||
    path[0] !== request.tokenIn || path.at(-1) !== request.tokenOut ||
    path.join(",") !== accepted.selectedRoute.path.join(",")
  ) {
    throw new Error("The prepared route differs from the reviewed quote. Refresh the quote and try again.");
  }
  const deadline = Math.floor((prepared.transactionExpiresAt ?? quote.expiresAt) / 1000);
  if (deadline * 1000 <= now || deadline * 1000 > now + (prepared.transactionExpiresAt === undefined ? 20_000 : 125_000)) {
    throw new Error("The prepared swap has an invalid deadline. Refresh the quote.");
  }

  const decoded = TransactionBuilder.fromXDR(prepared.transactionXdr, Networks.TESTNET);
  if ("innerTransaction" in decoded || decoded.source !== account || decoded.signatures.length ||
    decoded.operations.length !== 1 || Number(decoded.timeBounds?.maxTime) !== deadline ||
    BigInt(decoded.fee) !== BigInt(prepared.totalFee) || BigInt(decoded.fee) > MAX_TESTNET_SWAP_FEE_STROOPS) {
    throw new Error("The prepared transaction has unexpected account, fee, or expiry details.");
  }

  const route = xdr.ScVal.scvVec([xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("bytes"), val: xdr.ScVal.scvVoid() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("parts"), val: nativeToScVal(1, { type: "u32" }) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("path"), val: xdr.ScVal.scvVec(path.map((token) => new Address(token).toScVal())) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("protocol_id"), val: nativeToScVal(0, { type: "u32" }) }),
  ])]);
  const expectedBody = new Contract(expectedContract).call(
    "swap_exact_tokens_for_tokens",
    new Address(request.tokenIn).toScVal(),
    new Address(request.tokenOut).toScVal(),
    nativeToScVal(BigInt(request.amount), { type: "i128" }),
    nativeToScVal(BigInt(quote.minimumReceived), { type: "i128" }),
    route,
    new Address(account).toScVal(),
    nativeToScVal(BigInt(deadline), { type: "u64" }),
  ).body;
  if (expectedBody.type !== "invokeHostFunction") throw new Error("Could not validate the swap invocation.");
  const expected = expectedBody.invokeHostFunctionOp.hostFunction;
  const op = decoded.operations[0];
  if (op.type !== "invokeHostFunction" || (op.source && op.source !== account) ||
    op.func.toXDR("base64") !== expected.toXDR("base64") ||
    op.auth?.some((entry) => entry.credentials.type !== "sorobanCredentialsSourceAccount")) {
    throw new Error("The prepared transaction calls a different contract or asks for unexpected authorization.");
  }
  return decoded.hash();
}

export function reviewSignedSwap(envelope: string, expectedHash: Uint8Array) {
  const signed = TransactionBuilder.fromXDR(envelope, Networks.TESTNET);
  const hash = signed.hash();
  if ("innerTransaction" in signed || !signed.signatures.length ||
    hash.length !== expectedHash.length || hash.some((byte, index) => byte !== expectedHash[index])) {
    throw new Error("The wallet returned a different transaction.");
  }
  if (Number(signed.timeBounds?.maxTime) * 1000 <= Date.now()) {
    throw new Error("The quote expired before approval. Refresh the quote to try again.");
  }
}
