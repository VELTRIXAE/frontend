import { redirect } from "next/navigation";
import { stellarNetwork } from "@/lib/network-profile";
import Link from "next/link";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { CopyReceiptLink } from "@/components/swap/copy-receipt-link";
import { Card } from "@/components/ui/card";
import { SwapReceiptLookup } from "@/components/swap/swap-receipt-lookup";
import { fromBaseUnits } from "@/lib/amounts";
import { config } from "@/lib/config";
import { explorerTransactionUrl } from "@/lib/stellar/horizon";
import { loadSwapReceipt } from "@/lib/stellar/swap-receipt";

const messages = {
  invalid: "Enter a 64-character Stellar transaction hash.",
  "not-found": "Horizon has no record for this hash. The transaction may still be pending or may no longer be available on Testnet.",
  unsupported: "This transaction is outside the supported VELTRIXAE, Stellar DEX, and Aquarius swap types.",
  unavailable: "The receipt could not be verified against Horizon. Try loading the page again.",
};

const venueLabels = { veltrixae: "VELTRIXAE", "stellar-dex": "Stellar DEX", aquarius: "Aquarius" };

function utc(value: string) {
  return value.replace("T", " ").replace(/\.\d+Z$|Z$/, " UTC");
}

export default async function SwapReceiptPage({ searchParams }: {
  searchParams: Promise<{ hash?: string | string[] }>;
}) {
  if (stellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK) === "mainnet") redirect("/app");
  const { hash } = await searchParams;
  const result = await loadSwapReceipt(typeof hash === "string" ? hash.trim() : "", config.horizonUrl);
  const receipt = result.status === "ready" ? result.receipt : undefined;
  const swapContract = receipt?.forwarder ?? receipt?.router;

  return <>
    <div className="page-title">
      <h1>Swap receipt</h1>
      <p>Compare the signed trade limits with the settlement recorded on Stellar Testnet.</p>
    </div>
    {receipt ? (
      <div className="paper-shadow receipt-sheet"><div className="receipt-paper readiness-panel swap-receipt">
        <div className="paper-foil" aria-hidden="true" />
        <div className="readiness-heading">
          <h2>{receipt.inputCode} → {receipt.outputCode}</h2>
          <span className={receipt.success ? "receipt-status" : "receipt-status receipt-failed"}>{receipt.success ? <CheckCircle2 aria-hidden /> : <XCircle aria-hidden />}
            {receipt.success ? "Confirmed" : "Failed on-chain"}
          </span>
        </div>
        <dl className="readiness-fields">
          {receipt.amountIn !== null && receipt.minimumOut !== null && <>
            <div><dt>Signed input</dt><dd>{fromBaseUnits(receipt.amountIn, 7)} {receipt.inputCode}</dd></div>
            <div><dt>Signed minimum received</dt><dd>{fromBaseUnits(receipt.minimumOut, 7)} {receipt.outputCode}</dd></div>
          </>}
          {receipt.maximumIn !== null && receipt.amountOut !== null && <>
            <div><dt>Signed maximum input</dt><dd>{fromBaseUnits(receipt.maximumIn, 7)} {receipt.inputCode}</dd></div>
            <div><dt>Signed output</dt><dd>{fromBaseUnits(receipt.amountOut, 7)} {receipt.outputCode}</dd></div>
          </>}
          <div><dt>Settled input</dt><dd>{receipt.settledInput ? `${fromBaseUnits(receipt.settledInput, 7)} ${receipt.inputCode}` : "Swap failed"}</dd></div>
          <div><dt>Settled output</dt><dd>{receipt.received ? `${fromBaseUnits(receipt.received, 7)} ${receipt.outputCode}` : "Swap failed"}</dd></div>
          <div><dt>Signed network fee limit</dt><dd>{fromBaseUnits(receipt.maxFee, 7)} XLM</dd></div>
          <div><dt>Network fee charged</dt><dd>{fromBaseUnits(receipt.feeCharged, 7)} XLM</dd></div>
          {receipt.deadline && <div><dt>Signed transaction deadline</dt><dd><time dateTime={receipt.deadline}>{utc(receipt.deadline)}</time></dd></div>}
        </dl>
        <p>Ledger <strong>{new Intl.NumberFormat("en").format(receipt.ledger)}</strong> closed at <time dateTime={receipt.closeTime}>{utc(receipt.closeTime)}</time></p>
        <p>Transaction hash <code>{receipt.hash}</code></p>
        <p>Venue <strong>{venueLabels[receipt.venue]}</strong></p>
        {swapContract && <p>Swap contract <code>{swapContract}</code></p>}
        {receipt.inputIssuer && <p>{receipt.inputCode} input issuer <code>{receipt.inputIssuer}</code></p>}
        {receipt.outputIssuer && <p>{receipt.outputCode} output issuer <code>{receipt.outputIssuer}</code></p>}
        <div className="receipt-links">
          <CopyReceiptLink hash={receipt.hash} />
          <a href={explorerTransactionUrl(receipt.hash)} target="_blank" rel="noreferrer">View on Stellar Expert <ExternalLink aria-hidden /></a>
          <Link href="/app/transactions">Find another receipt</Link>
        </div>
      </div></div>
    ) : (
      <Card className="readiness-panel swap-receipt">
        {result.status !== "ready" && <p role="status">{messages[result.status]}</p>}
        <SwapReceiptLookup />
      </Card>
    )}
  </>;
}
