"use client";
import { useEffect, useMemo, useState } from "react";
import { ChartPie, Coins, Droplets, ListRestart } from "lucide-react";
import { useWallet } from "@/components/wallet/wallet-provider";
import { useAccount } from "@/components/wallet/account-provider";
import { assetCode } from "@/lib/stellar/horizon";
import { Card } from "@/components/ui/card";
import { ResourceState } from "./resource-state";
import { api } from "@/lib/api/client";
import type { Position, Token } from "@/lib/api/schemas";
import { fromBaseUnits } from "@/lib/amounts";
import { PRICE_SOURCE_NAME, VALUE_UNIT, assetIdentity, fetchPortfolioPricing, type PortfolioHistoryPoint, type PortfolioPrice } from "@/lib/pricing/portfolio-pricing";
import { SeriesChart } from "./series-chart";

type PriceState =
  | { status: "loading" }
  | { status: "ready"; prices: PortfolioPrice[]; history: PortfolioHistoryPoint[]; fetchedAt: string }
  | { status: "error"; error: string };
type PositionState = { status: "loading" } | { status: "ready"; positions: Position[]; tokens: Map<string, Token> } | { status: "error" };

function formatFreshness(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (!Number.isFinite(seconds)) return "freshness unknown";
  if (seconds < 60) return `updated ${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `updated ${minutes}m ago` : `updated ${Math.round(minutes / 60)}h ago`;
}

function formatValue(value: number): string {
  return `${value.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${VALUE_UNIT}`;
}

export function PortfolioView() {
  const wallet = useWallet();
  const { account, loading, error } = useAccount();
  const [priceState, setPriceState] = useState<PriceState>({ status: "loading" });
  const [positionState, setPositionState] = useState<PositionState>({ status: "loading" });

  const balances = useMemo(() => account?.balances ?? [], [account?.balances]);
  useEffect(() => {
    if (!wallet.address || balances.length === 0) return;
    let cancelled = false;
    void fetchPortfolioPricing(balances.map((balance) => ({ identity: assetIdentity(balance), quantity: Number(balance.balance) }))).then(
      (result) => { if (!cancelled) setPriceState({ status: "ready", ...result }); },
      (reason: unknown) => { if (!cancelled) setPriceState({ status: "error", error: reason instanceof Error ? reason.message : "Price request failed" }); },
    );
    return () => { cancelled = true; };
  }, [wallet.address, balances]);

  useEffect(() => {
    if (!wallet.address) return;
    const controller = new AbortController();
    void Promise.all([api.positions(wallet.address, controller.signal), api.tokens(controller.signal)]).then(
      ([{ positions }, { tokens }]) => { if (!controller.signal.aborted) setPositionState({ status: "ready", positions, tokens: new Map(tokens.map((token) => [token.contract, token])) }); },
      () => { if (!controller.signal.aborted) setPositionState({ status: "error" }); },
    );
    return () => controller.abort();
  }, [wallet.address]);

  const priceByKey = useMemo(() => {
    const map = new Map<string, PortfolioPrice>();
    if (priceState.status === "ready") {
      for (const price of priceState.prices) map.set(price.key, price);
    }
    return map;
  }, [priceState]);

  const rows = useMemo(
    () =>
      balances.map((balance) => {
        const identity = assetIdentity(balance);
        const price = priceByKey.get(identity.key);
        const quantity = Number(balance.balance);
        const priced = price && price.available && Number.isFinite(quantity);
        const value = priced ? quantity * price.value : null;
        return { balance, identity, price, quantity, priced, value };
      }),
    [balances, priceByKey],
  );

  const pricedRows = rows.filter((row) => row.priced && row.value !== null);
  const unpricedRows = rows.filter((row) => !row.priced);
  const totalValue = pricedRows.reduce((sum, row) => sum + (row.value ?? 0), 0);
  const hasPrices = priceState.status === "ready";
  const hasPricedAssets = pricedRows.length > 0;

  if (!wallet.address)
    return (
      <ResourceState
        icon={ChartPie}
        title="Connect a wallet"
        description="Connect Freighter to retrieve balances directly from Stellar Testnet Horizon."
      />
    );
  if (error)
    return <ResourceState icon={ChartPie} title="Portfolio unavailable" description="" error={error} />;
  if (loading && !account)
    return (
      <ResourceState
        icon={ChartPie}
        title="Loading portfolio…"
        description="Retrieving verified account balances and transaction history."
      />
    );

  const priceSourceLabel = `Priced in Testnet USDC from ${PRICE_SOURCE_NAME}`;
  const positions = positionState.status === "ready" ? positionState.positions : [];

  return (
    <>
      <div className="metric-grid">
        <Card className="metric-card">
          <div>
            <span>Portfolio value</span>
            <ChartPie />
          </div>
          {hasPrices && hasPricedAssets ? (
            <>
              <strong>{formatValue(totalValue)}</strong>
              <small>
                {formatFreshness(priceState.fetchedAt)}, Testnet prices
              </small>
            </>
          ) : priceState.status === "loading" ? (
            <>
              <strong>Loading…</strong>
              <small>Reading Testnet prices</small>
            </>
          ) : priceState.status === "error" ? (
            <>
              <strong>Unavailable</strong>
              <small>Prices could not be read</small>
            </>
          ) : (
            <>
              <strong>Unavailable</strong>
              <small>No recent Testnet trades</small>
            </>
          )}
        </Card>
        <Card className="metric-card">
          <div>
            <span>Holdings</span>
            <Coins />
          </div>
          <strong>{balances.length}</strong>
          <small>
            Live Horizon balances
            {unpricedRows.length > 0 ? ` · ${unpricedRows.length} unpriced` : ""}
          </small>
        </Card>
        <Card className="metric-card">
          <div>
            <span>Positions</span>
            <Droplets />
          </div>
          <strong>{positionState.status === "ready" ? positions.length : positionState.status === "loading" ? "Loading…" : "Unavailable"}</strong>
          <small>{positionState.status === "error" ? "Pools could not be read" : "Pools you hold shares in"}</small>
        </Card>
        <Card className="metric-card">
          <div>
            <span>Recent transactions</span>
            <ListRestart />
          </div>
          <strong>{account?.transactions.length ?? 0}</strong>
          <small>Latest Horizon records</small>
        </Card>
      </div>
      <div className="dashboard-grid">
        <Card className="panel">
          <div className="panel-head">
            <h2>Token holdings</h2>
            <span>{priceSourceLabel}</span>
          </div>
          {balances.length ? (
            <div className="simple-list">
              {rows.map(({ balance, identity, price, priced, value }) => (
                <div key={identity.key}>
                  <b>{assetCode(balance)}</b>
                  <span>{balance.balance}</span>
                  {priced && value !== null ? (
                    <span>
                      {formatValue(value)} · {formatFreshness(price!.asOf)}
                    </span>
                  ) : (
                    <span>No recent trades, left out of the total</span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <ResourceState
              icon={Coins}
              title="No holdings returned"
              description="This Testnet account has no asset balances."
            />
          )}
        </Card>
        <Card className="panel">
          <div className="panel-head">
            <h2>Asset distribution</h2>
            <span>{priceSourceLabel}</span>
          </div>
          {hasPrices && hasPricedAssets ? (
            <div className="simple-list">
              {pricedRows.map(({ identity, value }) => {
                const share = totalValue > 0 ? ((value ?? 0) / totalValue) * 100 : 0;
                return (
                  <div key={identity.key}>
                    <b>{identity.label}</b>
                    <span>{formatValue(value ?? 0)}</span>
                    <span>{share.toFixed(1)}%</span>
                  </div>
                );
              })}
              {unpricedRows.length > 0 ? (
                <div>
                  <b>Unpriced assets</b>
                  <span>{unpricedRows.length}</span>
                  <span>Excluded from distribution</span>
                </div>
              ) : null}
            </div>
          ) : (
            <ResourceState
              icon={ChartPie}
              title="Valuation unavailable"
              description={`These assets have not traded in the last 30 days, so no value is shown.`}
            />
          )}
        </Card>
        {positions.length > 0 && positionState.status === "ready" && <Card className="panel">
          <div className="panel-head"><h2>Pool positions</h2><span>What your shares can be redeemed for now</span></div>
          <div className="simple-list">
            {positions.map((position) => {
              const amount = (value: string | null, contract: string) => {
                const token = positionState.tokens.get(contract);
                return value === null || !token ? "Unavailable" : `${fromBaseUnits(value, token.decimals)} ${token.symbol}`;
              };
              const symbol = (contract: string) => positionState.tokens.get(contract)?.symbol ?? "Unknown asset";
              return <div key={position.pool}><b>{symbol(position.token0)} / {symbol(position.token1)}</b><span>{amount(position.amount0, position.token0)}</span><span>{amount(position.amount1, position.token1)}</span></div>;
            })}
          </div>
        </Card>}
        <Card className="panel portfolio-history">
          <div className="panel-head">
            <h2>Valuation history</h2>
            <span>{priceSourceLabel}</span>
          </div>
          {priceState.status === "ready" && priceState.history.some((point) => point.value !== null) ? (
            <SeriesChart title="Value of today’s holdings" unit={VALUE_UNIT} kind="line" fromZero bucketMs={86_400_000} points={priceState.history}
              description="Your current balances at each day’s average trade price. It does not follow deposits or withdrawals. Testnet assets have no market value." />
          ) : priceState.status === "loading" ? (
            <ResourceState icon={ChartPie} title="Loading history…" description={`Reading daily prices from ${PRICE_SOURCE_NAME}.`} />
          ) : (
            <ResourceState icon={ChartPie} title="No price history" description={`${PRICE_SOURCE_NAME} did not price these assets in the last 30 days.`} />
          )}
        </Card>
      </div>
    </>
  );
}
