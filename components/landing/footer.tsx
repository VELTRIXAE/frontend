import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Guilloche } from "@/components/ui/guilloche";
import { Logo } from "@/components/ui/logo";

export function Footer() {
  return <footer className="footer">
    <div className="footer-cta">
      <Guilloche className="footer-rosette" opacity={0.45} />
      <div className="container">
        <h2>Print your first receipt.</h2>
        <ButtonLink href="/app/swap">Start a Testnet swap <ArrowRight size={18} aria-hidden="true" /></ButtonLink>
      </div>
    </div>
    <div className="microprint" aria-hidden="true" />
    <div className="container footer-grid">
      <div><Logo /><p>Swaps you can check, on Stellar Testnet.</p></div>
      <nav aria-label="Product"><b>Product</b><a href="/app/swap">Swap</a><a href="/app/pools">Pools</a><a href="/app/markets">Markets</a></nav>
      <nav aria-label="Resources"><b>Resources</b><a href="https://developers.stellar.org/" target="_blank" rel="noreferrer">Stellar docs</a><a href="https://stellar.expert/explorer/testnet" target="_blank" rel="noreferrer">Testnet explorer</a><a href="https://github.com/VELTRIXAE" target="_blank" rel="noreferrer">Source code</a><a href="/app/settings">Testnet readiness</a></nav>
    </div>
    <div className="container footer-bottom"><span>© {new Date().getFullYear()} VELTRIXAE</span><span>Non-custodial. Testnet only.</span></div>
  </footer>;
}
