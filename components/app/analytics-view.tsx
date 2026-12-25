"use client";

import { BarChart3, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { AnalyticsMarket, AnalyticsReport, AnalyticsSeries, AnalyticsWindow, Overview } from "@/lib/api/schemas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ResourceState } from "./resource-state";
import { SeriesChart, formatAmount } from "./series-chart";

const windows: { id: AnalyticsWindow; label: string }[] = [
  { id: "24h", label: "24 hours" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
];
const titles: Record<AnalyticsSeries["metric"], string> = { volume: "Volume", trades: "Trades", price: "Price", liquidity: "Liquidity" };

const values = (series?: AnalyticsSeries) => series?.points.flatMap((point) => point.value === null ? [] : [point.value]) ?? [];

function Summary({ market }: { market: AnalyticsMarket }) {
  const find = (metric: AnalyticsSeries["metric"]) => market.series.find((series) => series.metric === metric);
  const total = (metric: AnalyticsSeries["metric"]) => {
    const known = values(find(metric));
    return known.length ? formatAmount(known.reduce((sum, value) => sum + value, 0)) : "Not recorded";
  };
  const prices = values(find("price"));
  const change = prices.length > 1 && prices[0] > 0 ? ((prices[prices.length - 1] - prices[0]) / prices[0]) * 100 : undefined;
  const partial = market.series.some((series) => series.partial);
  return <div className="fact-strip">
    <div><span>Volume</span><strong>{total("volume")}</strong><small>{find("volume")?.unit}{partial && ", recorded part only"}</small></div>
    <div><span>Trades</span><strong>{total("trades")}</strong><small>{partial ? "Recorded part only" : "In this period"}</small></div>
    <div><span>Latest price</span><strong>{prices.length ? formatAmount(prices[prices.length - 1]) : "Not recorded"}</strong>
      <small>{find("price")?.unit}{change !== undefined && `, ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}%`}</small></div>
  </div>;
}

export function AnalyticsView() {
  const [overview, setOverview] = useState<Overview>();
  const [report, setReport] = useState<AnalyticsReport>();
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<AnalyticsWindow>("7d");
  const [marketId, setMarketId] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // Pool counts are extra context. Market history still loads when they are unavailable.
    void api.overview(controller.signal).then(setOverview, () => undefined);
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    void api.analytics(period, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setReport(result); },
      (reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Market history is unavailable."); },
    );
    return () => controller.abort();
  }, [period, attempt]);

  const reload = () => { setReport(undefined); setError(""); setAttempt((count) => count + 1); };
  const market = report?.markets.find((entry) => entry.id === marketId) ?? report?.markets[0];

  return <>
    <div className="analytics-controls">
      <div className="window-selector" role="group" aria-label="Period">
        {windows.map(({ id, label }) => <button key={id} type="button" aria-pressed={period === id} onClick={() => {
          if (id === period) return;
          setReport(undefined); setError(""); setPeriod(id);
        }}>{label}</button>)}
      </div>
      <Button type="button" variant="secondary" disabled={!report && !error} onClick={reload}><RefreshCw size={16} aria-hidden="true" />Refresh</Button>
    </div>
    {error ? <Card className="panel"><ResourceState icon={BarChart3} title="Analytics unavailable" description="" error={error} /></Card>
      : !report ? <Card className="panel"><ResourceState icon={BarChart3} title="Loading market history…" description="Reading trades from Stellar Testnet. This can take a few seconds." /></Card>
      : <>
        {market && <>
          <div className="market-tabs" role="group" aria-label="Market">
            {report.markets.map((entry) => <button key={entry.id} type="button" aria-pressed={entry.id === market.id} onClick={() => setMarketId(entry.id)}><b>{entry.label}</b><span>{entry.venue}</span></button>)}
          </div>
          <Summary market={market} />
          <div className="chart-grid">
            {market.series.map((series) => <Card className="panel" key={`${market.id}:${series.metric}`}>
              <SeriesChart title={titles[series.metric]} unit={series.unit} points={series.points} gaps={series.gaps} bucketMs={report.bucketMs}
                kind={series.metric === "volume" || series.metric === "trades" ? "bar" : "line"} description={series.definition} />
            </Card>)}
          </div>
          {market.series.some((series) => series.partial) && <p className="analytics-note">Stellar keeps contract events for about seven days. The shaded part is older than that, so it is left blank instead of being shown as zero.</p>}
        </>}
        {report.unavailable.length > 0 && <p className="analytics-note" role="status">Could not read {report.unavailable.map((entry) => entry.label).join(", ")} right now.</p>}
        <p className="analytics-note">
          {market && <>Source: {market.source}. </>}Ledger {report.sourceLedger.toLocaleString("en")}, updated {new Date(report.indexedAt).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit", hour12: false })}. The last interval is still open. Testnet assets have no market value.
          {overview && <> VELTRIXAE has {overview.poolCount} verified {overview.poolCount === 1 ? "pool" : "pools"} and {overview.tokenCount} tokens on Testnet.</>}
        </p>
      </>}
  </>;
}
