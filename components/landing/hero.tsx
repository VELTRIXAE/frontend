import { ArrowRight, Orbit } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { SwapPreview } from "./swap-preview";
import { exampleSwapReceiptPath } from "@/lib/swap-receipt-links";

export function Hero() {
  return <main className="hero">
    <div className="container hero-grid">
      <div className="hero-copy">
        <div className="network-pill"><Orbit size={15}/> Built for Stellar</div>
        <h1>Stellar swaps with <span>verifiable receipts.</span></h1>
        <p>Review the fee and minimum output before signing. See what settled and share the on-chain receipt after confirmation.</p>
        <div className="hero-actions">
          <ButtonLink href="/app/swap">Open Testnet swap <ArrowRight size={17}/></ButtonLink>
          <ButtonLink href={exampleSwapReceiptPath} variant="secondary">View example receipt</ButtonLink>
        </div>
      </div>
      <div className="hero-visual"><div className="orb orb-one"/><div className="orb orb-two"/><SwapPreview/></div>
    </div>
  </main>;
}
