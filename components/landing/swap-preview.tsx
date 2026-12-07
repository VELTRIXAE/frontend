import { ArrowDownUp, ArrowUpRight, Droplets, Globe, WalletCards } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";

export function SwapPreview() {
  return (
    <div className="landing-console">
      <div className="landing-console-head">
        <span><Globe size={16} /> Stellar Testnet</span>
        <ArrowDownUp size={22} aria-hidden="true" />
      </div>
      <div className="landing-console-body">
        <div><WalletCards size={19} /><span><b>Wallet portfolio</b><small>Balances and transaction history</small></span></div>
        <div><Droplets size={19} /><span><b>Liquidity pools</b><small>Factory-verified reserves and pool fees</small></span></div>
      </div>
      <ButtonLink href="/app/swap">Open swap <ArrowUpRight size={17} /></ButtonLink>
    </div>
  );
}
