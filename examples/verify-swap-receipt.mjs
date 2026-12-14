import { loadSwapReceipt } from "../lib/stellar/swap-receipt.ts";

const [hash, networkOption, ...extraArguments] = process.argv.slice(2);
const network = networkOption === "--network=mainnet" ? "mainnet" : "testnet";

if (!hash || extraArguments.length ||
    (networkOption && !["--network=testnet", "--network=mainnet"].includes(networkOption))) {
  console.error("Usage: node --experimental-strip-types examples/verify-swap-receipt.mjs <transaction-hash> [--network=testnet|--network=mainnet]");
  process.exitCode = 2;
} else {
  const result = await loadSwapReceipt(hash.trim(), undefined, network);
  console.log(JSON.stringify({ version: 1, network, ...result }, null, 2));
  if (result.status === "invalid") process.exitCode = 2;
  else if (result.status !== "ready" || !result.receipt.success) process.exitCode = 1;
}
