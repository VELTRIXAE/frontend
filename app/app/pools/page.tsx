import { PoolsView } from "@/components/app/pools-view";

export default function PoolsPage() {
  return (
    <>
      <div className="page-title">
        <h1>Pools</h1>
        <p>Search Testnet pools and inspect reserves, fees, and contract addresses.</p>
      </div>
      <PoolsView />
    </>
  );
}
