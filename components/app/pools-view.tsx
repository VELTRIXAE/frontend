"use client";

import { ArrowUpRight, Droplets, RefreshCw, Search, Waves } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { PoolSnapshot, Token } from "@/lib/api/schemas";
import { fromBaseUnits } from "@/lib/amounts";
import { config } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ResourceState } from "./resource-state";

type PoolData = { snapshot: PoolSnapshot; tokens: Token[] };
type State = { status: "loading" } | { status: "ready"; data: PoolData } | { status: "error"; message: string };

export function PoolsView() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([api.pools(controller.signal), api.tokens(controller.signal)]).then(
      ([snapshot, registry]) => {
        if (!controller.signal.aborted) setState({ status: "ready", data: { snapshot, tokens: registry.tokens } });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", message: error instanceof Error ? error.message : "Pools unavailable." });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const data = state.status === "ready" ? state.data : undefined;
  const tokens = new Map(data?.tokens.map((token) => [token.contract, token]));
  const search = query.trim().toLowerCase();
  const visible = data?.snapshot.pools.filter((pool) => {
    const values = [pool.id, pool.token0, pool.token1, tokens.get(pool.token0)?.symbol, tokens.get(pool.token1)?.symbol];
    return values.some((value) => value?.toLowerCase().includes(search));
  }) ?? [];

  return (
    <>
      <div className="toolbar pool-toolbar">
        <label className="search-field">
          <Search aria-hidden="true" /><span className="sr-only">Search pools</span>
          <input placeholder="Search by asset or contract" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <Button
          type="button"
          variant="secondary"
          disabled={state.status === "loading"}
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((current) => current + 1);
          }}
        >
          <RefreshCw size={15} /> {state.status === "error" ? "Retry pools" : "Refresh pools"}
        </Button>
      </div>
      <Card className="data-card">
        {data && (
          <div className="pool-list-header">
            <h2>Verified pools</h2>
            <span>Ledger {data.snapshot.ledger.toLocaleString()}</span>
          </div>
        )}
        {state.status === "loading" && <ResourceState icon={Waves} title="Loading verified pools…" description="Reading reserves from Stellar Testnet." />}
        {state.status === "error" && <ResourceState icon={Waves} title="Pools unavailable" description="" error={state.message} />}
        {data && visible.length === 0 && (
          <ResourceState
            icon={Droplets}
            title={data.snapshot.pools.length ? "No matching pools" : "No registered pools"}
            description={data.snapshot.pools.length ? "Try another asset symbol or contract address." : "The verified factory currently reports zero pools."}
          />
        )}
        {visible.map((pool) => {
          const first = tokens.get(pool.token0);
          const second = tokens.get(pool.token1);
          const pair = `${first?.symbol ?? "Unknown asset"} / ${second?.symbol ?? "Unknown asset"}`;
          const open = expanded === pool.id;
          const explorer = `${config.explorerUrl.replace(/\/$/, "")}/contract/${encodeURIComponent(pool.id)}`;
          return (
            <div className="pool-entry" key={pool.id}>
              <div className="pool-entry-row">
                <div className="pool-pair">
                  <span className="token-symbol" aria-hidden="true">{first?.symbol[0] ?? "?"}</span>
                  <span className="token-symbol" aria-hidden="true">{second?.symbol[0] ?? "?"}</span>
                  <b>{pair}</b>
                </div>
                <span>{pool.feeBps / 100}% fee</span>
                <Button type="button" variant="secondary" aria-expanded={open} aria-controls={`pool-${pool.id}`} onClick={() => setExpanded(open ? undefined : pool.id)}>
                  {open ? "Hide details" : "Details"}<span className="sr-only"> for {pair}</span>
                </Button>
              </div>
              <div className="pool-detail" id={`pool-${pool.id}`} hidden={!open}>
                <dl className="pool-detail-grid">
                  <div><dt>{first?.symbol ?? "First asset"} reserve</dt><dd>{first ? fromBaseUnits(pool.reserve0, first.decimals) : `${pool.reserve0} base units`}</dd></div>
                  <div><dt>{second?.symbol ?? "Second asset"} reserve</dt><dd>{second ? fromBaseUnits(pool.reserve1, second.decimals) : `${pool.reserve1} base units`}</dd></div>
                  <div><dt>Protocol</dt><dd>{pool.protocol}</dd></div>
                  <div><dt>Contract</dt><dd><code>{pool.id}</code></dd></div>
                </dl>
                <a className="panel-link" href={explorer} target="_blank" rel="noreferrer">View on Stellar Expert <ArrowUpRight size={14} /></a>
              </div>
            </div>
          );
        })}
      </Card>
    </>
  );
}
