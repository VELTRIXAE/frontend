"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContractWake } from "@/components/app/contract-wake";
import { Card } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api/client";
import type { Readiness } from "@/lib/api/schemas";

type State =
  | { status: "loading" }
  | { status: "error"; requestId?: string }
  | { status: "ready"; data: Readiness };

const blockerLabels: Record<Readiness["blockers"][number], string> = {
  NETWORK_UNVERIFIED: "The backend could not verify the Stellar Testnet network.",
  AMM_NOT_CONFIGURED: "The backend has no AMM deployment configured.",
  AMM_UNVERIFIED: "The backend could not verify the AMM deployment.",
  NO_POOLS: "The factory has no registered pools.",
  NO_FUNDED_POOLS: "No registered pool has reserves for both assets.",
  AGGREGATOR_NOT_DEPLOYED: "The swap aggregator has no verified deployment.",
};

const deploymentLabels = { verified: "Verified", "not-configured": "Not configured", failed: "Verification failed" };
const liquidityLabels = { funded: "Funded", unfunded: "Unfunded", empty: "No pools", unknown: "Unknown" };
const aggregatorLabels = { verified: "Verified", "not-deployed": "Not deployed", unknown: "Unknown" };

export default function SettingsPage() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    void api.readiness(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: "ready", data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ status: "error", requestId: error instanceof ApiError ? error.requestId : undefined });
        }
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const data = state.status === "ready" ? state.data : undefined;
  const verified = data?.networkVerified && data.deployment.status === "verified" ? data.verifiedContracts : undefined;
  const contracts = verified
    ? [
        ...(verified.factory.id === verified.router.id && verified.factory.wasmSha256 === verified.router.wasmSha256
          ? [{ label: "AMM factory and router", ...verified.router }]
          : [{ label: "AMM factory", ...verified.factory }, { label: "AMM router", ...verified.router }]),
        ...(data?.aggregator.status === "verified" && verified.aggregator
          ? [{ label: "Swap aggregator", ...verified.aggregator }]
          : []),
      ]
    : [];
  const fields = data ? [
    ["Stellar Testnet RPC", data.networkVerified ? "Verified" : "Unverified"],
    ["AMM deployment", deploymentLabels[data.deployment.status]],
    ["Swap aggregator", aggregatorLabels[data.aggregator.status]],
    ["Liquidity", liquidityLabels[data.liquidity.status]],
    ["Registered pools", data.liquidity.pools?.toLocaleString() ?? "Unknown"],
    ["Funded pools", data.liquidity.fundedPools?.toLocaleString() ?? "Unknown"],
    ["Contract storage", data.archivedContracts?.length ? "Asleep" : data.verifiedContracts ? "Awake" : "Unknown"],
    ["Quotes", data.quotesAvailable ? "Available" : "Unavailable"],
    ["Swap preparation", data.swapPreparationAvailable ? "Available" : "Unavailable"],
    ["Observed ledger", data.ledger?.toLocaleString() ?? "Unknown"],
  ] : [];

  return (
    <>
      <div className="page-title">
        <h1>Settings</h1>
        <p>Stellar Testnet is the only supported network.</p>
      </div>
      <Card className="panel readiness-panel">
        <div className="readiness-heading">
          <h2>Testnet readiness</h2>
          <Button
            type="button"
            variant="secondary"
            disabled={state.status === "loading"}
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((count) => count + 1);
            }}
          >
            {state.status === "error" ? "Retry check" : "Refresh status"}
          </Button>
        </div>
        <div role="status">
          {state.status === "loading" && <p>Checking Testnet readiness…</p>}
          {state.status === "error" && (
            <p>
              Couldn’t check Testnet readiness. Try again.
              {state.requestId && <> Request ID <code>{state.requestId}</code>.</>}
            </p>
          )}
          {data && (
            <p>
              Last checked{" "}
              <time dateTime={new Date(data.checkedAt).toISOString()}>
                {new Date(data.checkedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
              </time>
            </p>
          )}
        </div>
        {data && (
          <>
            <dl className="readiness-fields">
              {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            {contracts.length > 0 && (
              <details className="readiness-contracts">
                <summary>Verified contract artifacts</summary>
                <dl>
                  {contracts.map(({ label, id, wasmSha256 }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        <a href={`https://stellar.expert/explorer/testnet/contract/${id}`} aria-label={`View ${label} on Stellar Expert`}>{id}</a>
                      </dd>
                      <dd>WASM SHA-256 <code>{wasmSha256}</code></dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            <ContractWake readiness={data} onChange={() => setAttempt((count) => count + 1)} />
            {data.blockers.length > 0 && (
              <>
                <h3>Current blockers</h3>
                <ul className="readiness-blockers">
                  {data.blockers.map((blocker) => <li key={blocker}>{blockerLabels[blocker]}</li>)}
                </ul>
              </>
            )}
          </>
        )}
      </Card>
    </>
  );
}
