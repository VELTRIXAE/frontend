import { Asset, Horizon, Networks, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { z } from "zod";
import { quoteRequestSchema, type QuoteRequest, type Token } from "@/lib/api/schemas";
import { fromBaseUnits, toBaseUnits } from "@/lib/amounts";
import { config, nativeXlm } from "@/lib/config";

const assets = [
  { asset: Asset.native(), name: nativeXlm.name, contract: nativeXlm.contract },
  { asset: new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"), name: "USD Coin", contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA" },
  { asset: new Asset("AQUA", "GAHPYWLK6YRN7CVYZOO4H3VDRZ7PVF5UJGLZCSPAEIKJE2XSWF5LAGER"), name: "Aquarius", contract: "CDNVQW44C3HALYNVQ4SOBXY5EWYTGVYXX6JPESOLQDABJI5FC5LTRRUE" },
];
const byContract = new Map(assets.map(({ asset, contract }) => [contract, asset]));
const assetCode = (asset: Asset) => asset.isNative() ? "XLM" : asset.getCode();
const amount = z.string().regex(/^\d+(?:\.\d{1,7})?$/);
const pathAsset = z.discriminatedUnion("asset_type", [
  z.object({ asset_type: z.literal("native") }),
  z.object({
    asset_type: z.enum(["credit_alphanum4", "credit_alphanum12"]),
    asset_code: z.string().regex(/^[A-Za-z0-9]{1,12}$/),
    asset_issuer: z.string().refine(StrKey.isValidEd25519PublicKey),
  }),
]);
const pathResponse = z.object({ _embedded: z.object({ records: z.array(z.object({
  source_amount: amount, destination_amount: amount, path: z.array(pathAsset).max(5),
  source_asset_type: z.string(), source_asset_code: z.string().optional(), source_asset_issuer: z.string().optional(),
  destination_asset_type: z.string(), destination_asset_code: z.string().optional(), destination_asset_issuer: z.string().optional(),
})).max(200) }) });

export const classicSwapTokens: Token[] = assets.map(({ asset, name, contract }) => ({
  contract, symbol: assetCode(asset), name, decimals: 7,
  asset: { code: assetCode(asset), issuer: asset.getIssuer() }, verification: "onchain-metadata-only",
}));

export function isClassicSwapPair(tokenIn: string, tokenOut: string) {
  return tokenIn !== tokenOut && byContract.has(tokenIn) && byContract.has(tokenOut);
}

export type ClassicSwapQuote = {
  input: Asset;
  output: Asset;
  path: Asset[];
  amountIn: string;
  amountOut: string;
  minimumReceived: string;
  expiresAt: number;
};

export async function quoteClassicSwap(payload: QuoteRequest, signal?: AbortSignal): Promise<ClassicSwapQuote> {
  const request = quoteRequestSchema.parse(payload);
  const input = byContract.get(request.tokenIn);
  const output = byContract.get(request.tokenOut);
  if (!input || !output || input.equals(output) || request.kind !== "exactIn") {
    throw new Error("Choose a supported Stellar DEX asset pair.");
  }
  const expiresAt = Math.floor((Date.now() + 45_000) / 1000) * 1000;
  const url = new URL("/paths/strict-send", config.horizonUrl);
  url.search = new URLSearchParams({
    source_asset_type: input.getAssetType(),
    source_amount: fromBaseUnits(request.amount, 7, 7),
    destination_assets: output.toString(),
    ...(input.isNative() ? {} : { source_asset_code: input.getCode(), source_asset_issuer: input.getIssuer()! }),
  }).toString();
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([timeout, signal]) : timeout, cache: "no-store" });
  if (!response.ok) throw new Error("Could not load a Stellar DEX quote.");
  let best: { amountOut: bigint; path: Asset[] } | undefined;
  for (const row of pathResponse.parse(await response.json())._embedded.records) {
    if (row.source_asset_type !== input.getAssetType() ||
        row.destination_asset_type !== output.getAssetType() ||
        (!input.isNative() && (row.source_asset_code !== input.getCode() || row.source_asset_issuer !== input.getIssuer())) ||
        (!output.isNative() && (row.destination_asset_code !== output.getCode() || row.destination_asset_issuer !== output.getIssuer())) ||
        BigInt(toBaseUnits(row.source_amount, 7)) !== BigInt(request.amount) ||
        row.path.length + 1 > request.maxHops) continue;
    const path = row.path.map(asset => asset.asset_type === "native" ? Asset.native() : new Asset(asset.asset_code, asset.asset_issuer));
    if (new Set([input, ...path, output].map(asset => asset.toString())).size !== path.length + 2) continue;
    const amountOut = BigInt(toBaseUnits(row.destination_amount, 7));
    if (amountOut > (best?.amountOut ?? 0n)) best = { amountOut, path };
  }
  if (!best) throw new Error("No funded Stellar DEX route for this pair and amount.");
  const minimumReceived = best.amountOut * BigInt(10_000 - request.slippageBps) / 10_000n;
  if (minimumReceived < 1n || Date.now() >= expiresAt) throw new Error("Refresh the quote or enter a larger amount.");
  return { input, output, path: best.path, amountIn: request.amount, amountOut: String(best.amountOut),
    minimumReceived: String(minimumReceived), expiresAt };
}

export async function prepareClassicSwap(quote: ClassicSwapQuote, publicKey: string) {
  if (Date.now() >= quote.expiresAt) throw new Error("The quote expired. Refresh it before signing.");
  const horizon = new Horizon.Server(config.horizonUrl, { allowHttp: false });
  const [network, account, baseFee] = await Promise.all([
    horizon.root(), horizon.loadAccount(publicKey), horizon.fetchBaseFee(),
  ]);
  if (network.network_passphrase !== Networks.TESTNET) throw new Error("The quote network is not Stellar Testnet.");
  if (!Number.isSafeInteger(baseFee) || baseFee <= 0 || baseFee > 100_000) {
    throw new Error("The Testnet fee exceeds the swap fee limit.");
  }
  if (!quote.output.isNative() && quote.output.getIssuer() !== publicKey && !account.balances.some(balance =>
    ("asset_code" in balance) && balance.asset_code === quote.output.getCode() &&
    balance.asset_issuer === quote.output.getIssuer() && balance.is_authorized === true)) {
    throw new Error(`Add the ${quote.output.getCode()} trustline from ${quote.output.getIssuer()} in your Testnet wallet before swapping.`);
  }
  if (Date.now() >= quote.expiresAt) throw new Error("The quote expired. Refresh it before signing.");
  const transaction = new TransactionBuilder(account, { fee: String(baseFee), networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.pathPaymentStrictSend({
      sendAsset: quote.input, sendAmount: fromBaseUnits(quote.amountIn, 7, 7), destination: publicKey,
      destAsset: quote.output, destMin: fromBaseUnits(quote.minimumReceived, 7, 7), path: quote.path,
    }))
    .setTimebounds(0, quote.expiresAt / 1000)
    .build();
  return { transactionXdr: transaction.toXDR(), totalFee: transaction.fee, expectedHash: transaction.hash() };
}
