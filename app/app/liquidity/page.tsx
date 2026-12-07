import { PoolsView } from "@/components/app/pools-view";

export default function LiquidityPage() {
  return <>
    <div className="page-title"><h1>Liquidity</h1><p>Explore Testnet pools and their on-chain reserves.</p></div>
    <div className="dashboard-notice" role="status"><div><span><b>Liquidity is read-only</b><small>You can inspect factory pools and reserves on Testnet.</small></span></div></div>
    <PoolsView />
  </>;
}
