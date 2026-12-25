"use client";
import { ArrowUpRight, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api/client";
import type { Market, Pool, Token } from "@/lib/api/schemas";
import { fromBaseUnits, quoteRate } from "@/lib/amounts";
import { config, nativeXlm } from "@/lib/config";
import { Card } from "@/components/ui/card";
import { ResourceState } from "./resource-state";

function shortContract(contract: string) {
  return contract.length > 12 ? `${contract.slice(0, 6)}…${contract.slice(-4)}` : contract;
}

const explorer = config.explorerUrl.replace(/\/$/, "");

export function MarketsView() {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [pools, setPools] = useState<Pool[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedPool, setSelectedPool] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api.markets(controller.signal), api.tokens(controller.signal), api.pools(controller.signal)])
      .then(([result, registry, snapshot]) => { setMarkets(result.markets); setTokens(registry.tokens); setPools(snapshot.pools); })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Markets unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const tokenByContract = useMemo(() => {
    const map = new Map<string, Token>();
    tokens.forEach(token => map.set(token.contract, token));
    return map;
  }, [tokens]);

  const tokenLabel = (contract: string) => {
    const token = tokenByContract.get(contract);
    if (!token) return "Unknown asset";
    return `${token.symbol} · ${shortContract(token.contract)}`;
  };

  const matchesQuery = (token: Token | undefined, contract: string) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    if (contract.toLowerCase().includes(needle)) return true;
    if (!token) return false;
    const issuer = token.asset?.issuer;
    return token.symbol.toLowerCase().includes(needle) || (issuer ? issuer.toLowerCase().includes(needle) : false);
  };

  const visible = markets.filter(market => matchesQuery(tokenByContract.get(market.token0), market.token0) || matchesQuery(tokenByContract.get(market.token1), market.token1));
  const selected = selectedPool ? markets.find(market => market.pool === selectedPool) ?? null : null;

  const openDetail = (pool: string) => {
    setSelectedPool(pool);
    requestAnimationFrame(() => detailRef.current?.focus());
  };

  /** The backend derives a listed asset's contract from its code and issuer, so a match proves the identity, not its value. */
  const renderListing = (contract: string) => {
    const token = tokenByContract.get(contract);
    const symbol = token?.symbol ?? "Unknown asset";
    if (!token?.asset) return <span className="badge badge-muted">{symbol}: not listed</span>;
    return <a className="badge badge-verified" href={`${explorer}/contract/${contract}`} target="_blank" rel="noopener noreferrer" aria-label={`${symbol} matches its listed asset, view the contract`}><ShieldCheck aria-hidden="true" size={14}/> {symbol} matches</a>;
  };
  const issuerOf = (contract: string) => {
    const token = tokenByContract.get(contract);
    if (contract === nativeXlm.contract) return "Native";
    return token?.asset?.issuer ? shortContract(token.asset.issuer) : "Unknown";
  };
  const priceOf = (market: Market) => {
    const base = tokenByContract.get(market.token0);
    const quote = tokenByContract.get(market.token1);
    if (!base || !quote || market.spotRatio.denominator === "0") return "Unavailable";
    return `1 ${base.symbol} = ${quoteRate(market.spotRatio.denominator, base.decimals, market.spotRatio.numerator, quote.decimals)} ${quote.symbol}`;
  };
  const reservesOf = (market: Market) => {
    const pool = pools.find(entry => entry.id === market.pool);
    const base = tokenByContract.get(market.token0);
    const quote = tokenByContract.get(market.token1);
    if (!pool || !base || !quote) return "Unavailable";
    return `${fromBaseUnits(pool.reserve0, base.decimals, 2)} ${base.symbol} and ${fromBaseUnits(pool.reserve1, quote.decimals, 2)} ${quote.symbol}`;
  };

  return <>
    <div className="toolbar">
      <label className="search-field">
        <Search aria-hidden="true"/>
        <span className="sr-only">Search assets by code, issuer, or contract ID</span>
        <input
          type="search"
          placeholder="Search by code, issuer, or contract ID"
          value={query}
          onChange={event => setQuery(event.target.value)}
          aria-describedby="markets-search-hint"
        />
      </label>
      <p id="markets-search-hint" className="sr-only">Results update as you type. Duplicate asset codes are distinguished by issuer or contract ID.</p>
    </div>
    <Card className="data-card">
      <h2 className="sr-only">Verified trading pairs</h2>
      <div className="data-head" role="row"><span role="columnheader">Pair</span><span role="columnheader">Issuers</span><span role="columnheader">Listing</span><span role="columnheader">Pool price</span><span role="columnheader">Fee</span><span role="columnheader">Protocol</span><span role="columnheader">Details</span></div>
      {loading ? <ResourceState icon={ShieldCheck} title="Loading markets…" description="Reading verified pool ratios from the API."/> : error ? <ResourceState icon={ShieldCheck} title="Markets unavailable" description="" error={error}/> : visible.length ? visible.map(market => {
        return <div className="data-row" role="row" key={market.pool}>
          <b role="cell">{tokenLabel(market.token0)} / {tokenLabel(market.token1)}</b>
          <span role="cell">{issuerOf(market.token0)} / {issuerOf(market.token1)}</span>
          <span role="cell">{renderListing(market.token0)} {renderListing(market.token1)}</span>
          <span role="cell">{priceOf(market)}</span>
          <span role="cell">{market.feeBps / 100}%</span>
          <span role="cell">{market.protocol}</span>
          <span role="cell"><button type="button" className="link-button" aria-expanded={selectedPool === market.pool} aria-controls="market-detail" onClick={() => openDetail(market.pool)}>View details</button></span>
        </div>;
      }) : <ResourceState icon={ShieldCheck} title="No markets found" description="The verified factory returned no matching markets."/>}
    </Card>
    {selected && <div id="market-detail" ref={detailRef} tabIndex={-1} aria-live="polite">
      <Card className="data-card">
        <h2>{tokenLabel(selected.token0)} / {tokenLabel(selected.token1)}</h2>
        <dl className="detail-list">
          <dt>Pool</dt><dd>{selected.pool}</dd>
          <dt>Protocol</dt><dd>{selected.protocol}</dd>
          <dt>Fee</dt><dd>{selected.feeBps / 100}%</dd>
          <dt>Price</dt><dd>{priceOf(selected)}</dd>
          <dt>Pool holds</dt><dd>{reservesOf(selected)}</dd>
          <dt>{tokenByContract.get(selected.token0)?.symbol ?? "First asset"} issuer</dt><dd>{selected.token0 === nativeXlm.contract ? "Native Stellar asset" : tokenByContract.get(selected.token0)?.asset?.issuer ?? "Unknown"}</dd>
          <dt>{tokenByContract.get(selected.token1)?.symbol ?? "Second asset"} issuer</dt><dd>{selected.token1 === nativeXlm.contract ? "Native Stellar asset" : tokenByContract.get(selected.token1)?.asset?.issuer ?? "Unknown"}</dd>
        </dl>
        <p className="market-links"><Link className="panel-link" href="/app/analytics">See its trading history</Link> <a className="panel-link" href={`${explorer}/contract/${selected.pool}`} target="_blank" rel="noopener noreferrer">View on Stellar Expert <ArrowUpRight size={14} aria-hidden="true"/></a></p>
      </Card>
    </div>}
  </>;
}
