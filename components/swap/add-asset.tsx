"use client";

import { LoaderCircle, WalletCards } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useWallet } from "@/components/wallet/wallet-provider";
import { reconcileTransaction, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { prepareAddAsset } from "@/lib/stellar/trustline";
import { reviewSignedSwap } from "@/lib/stellar/verified-swap";

/** Stellar accounts must accept an issued asset once before they can receive it. */
export function AddAsset({ asset, onAdded }: { asset: { code: string; issuer: string }; onAdded: () => void | Promise<void> }) {
  const wallet = useWallet();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);

  const add = async () => {
    if (busy.current || !wallet.address || !wallet.correctNetwork) return;
    busy.current = true;
    setError("");
    try {
      setProgress("Preparing the transaction…");
      const { transactionXdr, hash } = await prepareAddAsset(asset, wallet.address);
      setProgress(`Approve in your wallet to add ${asset.code}.`);
      const signed = await wallet.signTransaction(transactionXdr);
      reviewSignedSwap(signed, hash);
      setProgress("Waiting for Stellar to confirm…");
      const result = await reconcileTransaction(await submitSignedTransactionXdr(signed), { attempts: 30, intervalMs: 2000 });
      if (result.status !== "success") throw new Error(result.status === "failed" ? "Stellar rejected the transaction." : "Stellar has not confirmed the transaction yet. Refresh in a minute.");
      await onAdded();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The request failed.");
    } finally {
      setProgress("");
      busy.current = false;
    }
  };

  return <section className="wake" aria-labelledby="add-asset-title">
    <WalletCards aria-hidden="true" />
    <div>
      <h3 id="add-asset-title">Add {asset.code} to your wallet first</h3>
      <p>Stellar wallets accept each new token once before they can receive it. This moves no tokens and sets aside 0.5 test XLM, which you get back if you remove the token.</p>
      <Button type="button" onClick={add} disabled={Boolean(progress) || !wallet.correctNetwork}>{progress && <LoaderCircle className="spin" size={17} aria-hidden="true" />}{wallet.correctNetwork ? `Add ${asset.code}` : "Switch wallet to Testnet"}</Button>
      {(progress || error) && <p role={error ? "alert" : "status"} className={error ? "wake-error" : undefined}>{progress || error}</p>}
    </div>
  </section>;
}
