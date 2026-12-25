import { AnalyticsView } from "@/components/app/analytics-view";

export default function AnalyticsPage() {
  return (
    <>
      <div className="page-title">
        <h1>Analytics</h1>
        <p>
          Volume, trades and prices on Stellar Testnet, for the VELTRIXAE pool and the
          Stellar DEX markets you can swap on.
        </p>
      </div>
      <section aria-labelledby="analytics-workspace-heading">
        <h2 id="analytics-workspace-heading" className="sr-only">
          Analytics workspace
        </h2>
        <AnalyticsView />
      </section>
    </>
  );
}