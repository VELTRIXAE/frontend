"use client";

import { CheckCircle2, LoaderCircle, Sunrise } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { WalletButton } from "@/components/wallet/wallet-button";
import { useWallet } from "@/components/wallet/wallet-provider";
import { api } from "@/lib/api/client";
import type { Readiness } from "@/lib/api/schemas";
import { LEDGER_SECONDS, prepareWakeStep, readContractState, swapLedgerKeys, type ContractState } from "@/lib/stellar/contract-state";
import { reconcileTransaction, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { reviewSignedSwap } from "@/lib/stellar/verified-swap";

const text = (error: unknown) => error instanceof Error ? error.message : "The request failed.";
const days = (ledgers: number) => Math.floor((ledgers * LEDGER_SECONDS) / 86_400);

/**
 * Restores archived Testnet contracts and extends how long they stay on the ledger.
 * Anyone can do this: it moves no tokens and only pays the network fee.
 */
export function ContractWake({ readiness, onChange }: { readiness: Readiness; onChange: () => void }) {
  const wallet = useWallet();
  const [state, setState] = useState<ContractState>();
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const contracts = readiness.verifiedContracts;

  const inspect = useCallback(async () => {
    if (!contracts) return undefined;
    const { pools } = await api.pools();
    return readContractState(swapLedgerKeys(contracts, pools));
  }, [contracts]);

  useEffect(() => {
    let active = true;
    void inspect().then((result) => { if (active) setState(result); }, () => undefined);
    return () => { active = false; };
  }, [inspect]);

  if (!contracts || !state) return null;
  const asleep = state.asleep.length > 0;
  const renewal = !asleep && state.expiring.length > 0;
  if (!asleep && !renewal && !message) return null;

  const run = async () => {
    if (busy.current || !wallet.address || !wallet.correctNetwork) return;
    busy.current = true;
    setFailed(false);
    setMessage("");
    let current = state;
    try {
      // One approval wakes the contracts and a second one keeps them awake for months.
      for (let step = 0; step < 2; step++) {
        setProgress("Preparing the transaction…");
        const next = await prepareWakeStep(wallet.address, current);
        if (!next) break;
        const label = next.kind === "restore" ? "wake the contracts" : "keep them awake";
        setProgress(`Approve in your wallet to ${label}. Network fee up to ${(Number(next.fee) / 1e7).toFixed(2)} test XLM.`);
        const signed = await wallet.signTransaction(next.transactionXdr);
        reviewSignedSwap(signed, next.hash);
        setProgress("Waiting for Stellar to confirm…");
        const result = await reconcileTransaction(await submitSignedTransactionXdr(signed), { attempts: 30, intervalMs: 2000 });
        if (result.status !== "success") throw new Error(result.status === "failed" ? "Stellar rejected the transaction." : "Stellar has not confirmed the transaction yet. Refresh in a minute.");
        current = await inspect() ?? current;
        setState(current);
      }
      setMessage(`Done. The contracts are awake for about ${days(current.ledgersLeft)} days.`);
      onChange();
    } catch (error) {
      setFailed(true);
      setMessage(current.asleep.length === 0 && asleep
        ? `The contracts are awake and swaps work again. Keeping them awake for longer did not finish: ${text(error)}`
        : text(error));
      if (current !== state) onChange();
    } finally {
      setProgress("");
      busy.current = false;
    }
  };

  return <section className="wake" aria-labelledby="wake-title">
    {message && !failed ? <CheckCircle2 aria-hidden="true" /> : <Sunrise aria-hidden="true" />}
    <div>
      <h3 id="wake-title">{asleep ? "The swap contracts are asleep" : renewal ? "Keep the swap contracts awake" : "The swap contracts are awake"}</h3>
      {asleep && <p>Stellar puts contracts to sleep when nobody pays for their storage. You can still read pools and quotes. Waking them takes two approvals and moves no tokens. It costs about 55 test XLM for around four months, and test XLM is free.</p>}
      {renewal && <p>They stay on the ledger for about {days(state.ledgersLeft)} more days. One approval keeps them awake for around four months. It costs up to about 50 test XLM, which is free, and moves no tokens.</p>}
      {(asleep || renewal) && (wallet.status === "connected"
        ? <Button type="button" onClick={run} disabled={Boolean(progress) || !wallet.correctNetwork}>{progress && <LoaderCircle className="spin" size={17} aria-hidden="true" />}{!wallet.correctNetwork ? "Switch wallet to Testnet" : asleep ? "Wake the contracts" : "Keep them awake"}</Button>
        : <WalletButton menuAlignment="start" />)}
      {(progress || message) && <p role={failed ? "alert" : "status"} className={failed ? "wake-error" : undefined}>{progress || message}</p>}
    </div>
  </section>;
}
