import { z } from "zod";
import { mainnetPreflight } from "./mainnet-preflight";
import { validateNetworkProfile } from "@/lib/network-profile";

const backendStatus = z.object({
  network: z.literal("mainnet"),
  readOnly: z.literal(true),
  mainnetEnabled: z.literal(false),
  submitsTransactions: z.literal(false),
  sequence: z.number().int().positive(),
});

export async function readMainnetStatus(env: Readonly<Record<string, string | undefined>> = process.env, fetcher = fetch) {
  if (validateNetworkProfile(env) !== "mainnet") throw new Error("Select the Mainnet profile for these diagnostics.");
  const url = new URL("/api/v1/network/status", env.MAINNET_API_URL);
  const [providers, response] = await Promise.all([
    mainnetPreflight(env, fetcher),
    fetcher(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) }),
  ]);
  if (!response.ok) throw new Error("Mainnet backend status is unavailable.");
  const backend = backendStatus.safeParse(await response.json());
  if (!backend.success) throw new Error("Backend does not report a verified read-only Mainnet profile.");
  return { ...providers, backendLatestLedger: backend.data.sequence };
}
