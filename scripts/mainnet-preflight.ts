import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Networks } from "@stellar/stellar-sdk";
import { z } from "zod";

const ledger = z.number().int().positive();
const rpcNetwork = z.object({ passphrase: z.string(), protocolVersion: ledger });
const rpcLedger = z.object({ sequence: ledger, protocolVersion: ledger });
const horizonRoot = z.object({ network_passphrase: z.string(), history_latest_ledger: ledger });

function endpoint(value: string | undefined, name: string) {
  if (!value) throw new Error(`Set ${name} to a Stellar Mainnet HTTPS endpoint.`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTPS endpoint.`);
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error(`${name} must use HTTPS without credentials in the authority or a fragment.`);
  }
  return url;
}

async function readJson(fetcher: typeof fetch, url: URL, label: string, init?: RequestInit) {
  try {
    const response = await fetcher(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return await response.json() as unknown;
  } catch {
    // Provider errors can include API keys from URL paths or query strings.
  }
  throw new Error(`${label} did not return a successful JSON response.`);
}

async function readRpc<T>(
  fetcher: typeof fetch,
  url: URL,
  method: "getNetwork" | "getLatestLedger",
  schema: z.ZodType<T>,
) {
  const body = await readJson(fetcher, url, `RPC ${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: method, method }),
  });
  const result = z.object({ jsonrpc: z.literal("2.0"), id: z.literal(method), result: schema }).safeParse(body);
  if (!result.success) throw new Error(`RPC ${method} returned an unexpected result.`);
  return result.data.result;
}

export async function mainnetPreflight(env: Readonly<Record<string, string | undefined>>, fetcher: typeof fetch = fetch) {
  const rpcUrl = endpoint(env.MAINNET_RPC_URL, "MAINNET_RPC_URL");
  const horizonUrl = endpoint(env.MAINNET_HORIZON_URL, "MAINNET_HORIZON_URL");
  const [network, root] = await Promise.all([
    readRpc(fetcher, rpcUrl, "getNetwork", rpcNetwork),
    readJson(fetcher, horizonUrl, "Horizon root"),
  ]);
  const horizon = horizonRoot.safeParse(root);
  if (!horizon.success) throw new Error("Horizon root returned an unexpected network or ledger response.");
  if (network.passphrase !== Networks.PUBLIC) throw new Error("RPC does not report the Stellar Mainnet passphrase.");
  if (horizon.data.network_passphrase !== Networks.PUBLIC) {
    throw new Error("Horizon does not report the Stellar Mainnet passphrase.");
  }

  const latest = await readRpc(fetcher, rpcUrl, "getLatestLedger", rpcLedger);
  return {
    network: "stellar-mainnet",
    mode: "read-only",
    rpcLatestLedger: latest.sequence,
    rpcProtocolVersion: latest.protocolVersion,
    horizonLatestLedger: horizon.data.history_latest_ledger,
    rpcMinusHorizonLedgers: latest.sequence - horizon.data.history_latest_ledger,
  } as const;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  try {
    console.log(JSON.stringify(await mainnetPreflight(process.env), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Mainnet preflight failed.");
    process.exitCode = 1;
  }
}
