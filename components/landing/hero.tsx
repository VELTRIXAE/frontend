import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Guilloche } from "@/components/ui/guilloche";
import { exampleReceipt } from "@/lib/example-receipt";
import { exampleSwapReceiptPath } from "@/lib/swap-receipt-links";
import { PaperReceipt } from "./paper-receipt";
import { ReceiptStage } from "./receipt-stage";

export function Hero() {
  return <main className="hero">
    <Guilloche className="hero-rosette" opacity={0.5} />
    <div className="container hero-grid">
      <div className="hero-copy">
        <h1>Stellar swaps with verifiable receipts.</h1>
        <p>See the fee and the least you will receive before you sign. Afterwards, share an on-chain receipt that anyone can check.</p>
        <div className="hero-actions">
          <ButtonLink href="/app/swap">Open Testnet swap <ArrowRight size={18} aria-hidden="true" /></ButtonLink>
          <ButtonLink href={exampleSwapReceiptPath} variant="secondary">View example receipt</ButtonLink>
        </div>
        <p className="hero-note">Runs on Stellar Testnet. Test assets have no market value.</p>
      </div>
      <div className="hero-visual">
        <ReceiptStage fallback={<PaperReceipt />} />
        <p className="sr-only">
          Example receipt: signed for at least {exampleReceipt.minimumOut} {exampleReceipt.outputCode}, settled at {exampleReceipt.settledOut} {exampleReceipt.outputCode}.
        </p>
      </div>
    </div>
  </main>;
}
