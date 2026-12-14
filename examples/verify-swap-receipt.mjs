import { loadSwapReceipt } from "../lib/stellar/swap-receipt.ts";

const [hash, ...extraArguments] = process.argv.slice(2);

if (!hash || extraArguments.length) {
  console.error("Usage: node --experimental-strip-types examples/verify-swap-receipt.mjs <transaction-hash>");
  process.exitCode = 2;
} else {
  const result = await loadSwapReceipt(hash.trim());
  console.log(JSON.stringify({ version: 1, network: "testnet", ...result }, null, 2));
  if (result.status === "invalid") process.exitCode = 2;
  else if (result.status !== "ready" || !result.receipt.success) process.exitCode = 1;
}
