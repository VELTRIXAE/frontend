import { mainnetPreflight } from "../lib/stellar/mainnet-preflight.ts";

try {
  console.log(JSON.stringify(await mainnetPreflight(process.env), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Mainnet preflight failed.");
  process.exitCode = 1;
}
