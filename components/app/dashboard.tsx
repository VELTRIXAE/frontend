"use client";

import { Activity, ArrowRight, ListRestart, RefreshCw, WalletCards } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Guilloche } from "@/components/ui/guilloche";
import { useAccount } from "@/components/wallet/account-provider";
import { WalletButton } from "@/components/wallet/wallet-button";
import { useWallet } from "@/components/wallet/wallet-provider";
import { api } from "@/lib/api/client";
import type { Readiness } from "@/lib/api/schemas";
import { assetCode } from "@/lib/stellar/horizon";

const number = (value: number | undefined) => value?.toLocaleString() ?? "—";

export function Dashboard() {
  const wallet = useWallet();
  const { account, health, loading, error, refresh } = useAccount();
  const [attempt, setAttempt] = useState(0);
  const [readiness, setReadiness] = useState<Readiness | "unavailable">();
  const connected = wallet.status === "connected";
  const xlm = account?.balances.find((balance) => balance.asset_type === "native");

  useEffect(() => {
    const controller = new AbortController();
    void api.readiness(controller.signal).then((value) => {
      if (!controller.signal.aborted) setReadiness(value);
    }, () => {
      if (!controller.signal.aborted) setReadiness("unavailable");
    });
    return () => controller.abort();
  }, [attempt]);

  const observed = typeof readiness === "object" ? readiness : undefined;
  const metrics = [
    { label: "Wallet assets", value: number(account?.balances.length), note: "Balances and trustlines" },
    { label: "Latest ledger", value: number(health?.core_latest_ledger), note: "Stellar Horizon" },
    { label: "Funded pools", value: number(observed?.liquidity.fundedPools ?? undefined), note: "Verified factory" },
  ];

  return (
    <>
      <div className="page-title page-title-actions">
        <div><h1>Dashboard</h1><p>Balances, liquidity, and network activity.</p></div>
        <Button
          type="button"
          variant="secondary"
          disabled={loading || readiness === undefined}
          onClick={() => {
            setReadiness(undefined);
            setAttempt((current) => current + 1);
            void refresh();
          }}
        >
          <RefreshCw size={15} /> Refresh data
        </Button>
      </div>

      <section className="note" aria-labelledby="note-title">
        <Guilloche className="note-rosette" opacity={0.55} />
        <div className="note-foil" aria-hidden="true" />
        <div className="note-content">
          <p>Stellar Testnet</p>
          <h2 id="note-title">{xlm ? <>{Number(xlm.balance).toLocaleString(undefined, { maximumFractionDigits: 2 })} <small>XLM</small></> : "Your Stellar portfolio"}</h2>
          <p>{xlm ? "Your wallet balance. Test assets have no market value." : "Connect a wallet to see what you hold, or look around first."}</p>
          <div className="note-actions">
            <ButtonLink href="/app/swap">Open swap <ArrowRight size={17} aria-hidden="true" /></ButtonLink>
            <ButtonLink href="/app/pools" variant="secondary">Explore pools</ButtonLink>
          </div>
        </div>
        {health && <p className="note-serial"><span>Ledger</span> {number(health.core_latest_ledger)}</p>}
        <div className="microprint" aria-hidden="true" />
      </section>

      <section className="fact-strip" aria-label="Account and network metrics">
        {metrics.map(({ label, value, note }) => (
          <div key={label}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>
        ))}
      </section>

      <div className="dashboard-grid">
        <Card className="panel">
          <div className="panel-head">
            <h2>Asset balances</h2>
            <Link className="panel-link" href="/app/portfolio">Portfolio <ArrowRight size={14} /></Link>
          </div>
          {account?.balances.length ? (
            <div className="balance-list">
              {account.balances.slice(0, 6).map((balance) => (
                <div key={`${balance.asset_type}:${balance.asset_code ?? "native"}:${balance.asset_issuer ?? ""}`}>
                  <span className="token-symbol">{assetCode(balance)[0]}</span>
                  <span><b>{assetCode(balance)}</b><small>{balance.asset_type === "native" ? "Stellar native asset" : balance.asset_issuer}</small></span>
                  <strong>{Number(balance.balance).toLocaleString(undefined, { maximumFractionDigits: 7 })}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <WalletCards />
              <b>{!connected ? "Connect your wallet" : loading ? "Loading balances" : "Balances unavailable"}</b>
              <p>{connected ? error ?? "No account balances are available yet." : "View the balances held by your Stellar Testnet account."}</p>
              {!connected && <WalletButton menuAlignment="start" />}
            </div>
          )}
        </Card>

        <Card className="panel network-panel-card">
          <div className="panel-head"><h2>Network status</h2><Activity size={18} /></div>
          <dl className="network-facts">
            <div><dt>Horizon</dt><dd>{health ? "Connected" : loading ? "Checking" : "Unavailable"}</dd></div>
            <div><dt>Aggregator API</dt><dd>{observed ? "Connected" : readiness === "unavailable" ? "Unreachable" : "Checking"}</dd></div>
            <div><dt>Swap preparation</dt><dd>{observed ? observed.swapPreparationAvailable ? "Available" : "Blocked" : "Unknown"}</dd></div>
          </dl>
          <Link className="panel-link" href="/app/settings">View Testnet readiness <ArrowRight size={14} /></Link>
        </Card>

        <Card className="panel activity-panel">
          <div className="panel-head"><h2>Recent transactions</h2><Link className="panel-link" href="/app/transactions">View all <ArrowRight size={14} /></Link></div>
          {account?.transactions.length ? (
            <div className="activity-list">
              {account.transactions.slice(0, 4).map((tx) => (
                <a key={tx.hash} href={`https://stellar.expert/explorer/testnet/tx/${tx.hash}`} target="_blank" rel="noreferrer">
                  <ListRestart /><span><b>{tx.operation_count} operation{tx.operation_count === 1 ? "" : "s"}</b><small>{new Date(tx.created_at).toLocaleString()}</small></span>
                  <em className={tx.successful ? "network-ok" : "network-warn"}>{tx.successful ? "Successful" : "Failed"}</em>
                </a>
              ))}
            </div>
          ) : <div className="empty-state compact"><ListRestart /><b>No activity to display</b><p>Transactions from your connected Testnet account appear here.</p></div>}
        </Card>
      </div>
    </>
  );
}
