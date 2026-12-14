import { connection } from "next/server";
import { Card } from "@/components/ui/card";
import { readMainnetStatus } from "@/lib/stellar/mainnet-status";

export async function MainnetWorkspace() {
  await connection();
  const status = await readMainnetStatus().catch(() => null);
  return <main className="app-content">
    <div className="page-title">
      <h1>Stellar Mainnet diagnostics</h1>
      <p>Read-only network profile. Wallet connections, quotes, and swaps are disabled.</p>
    </div>
    <Card className="readiness-panel">
      {status ? <>
        <h2>Verified Mainnet endpoints</h2>
        <dl className="readiness-fields">
          <div><dt>RPC ledger</dt><dd>{status.rpcLatestLedger}</dd></div>
          <div><dt>Horizon ledger</dt><dd>{status.horizonLatestLedger}</dd></div>
          <div><dt>Backend ledger</dt><dd>{status.backendLatestLedger}</dd></div>
        </dl>
      </> : <p role="status">Mainnet endpoints could not be verified. Check the RPC, Horizon, and backend profile configuration.</p>}
    </Card>
  </main>;
}
