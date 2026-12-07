import { ShieldCheck } from "lucide-react";
import { WalletButton } from "@/components/wallet/wallet-button";
import { CommandPalette } from "./command-palette";

export function AppHeader() {
  return (
    <header className="app-header">
      <div><b>Trading workspace</b></div>
      <CommandPalette />
      <div className="app-header-actions">
        <span className="testnet-lock"><ShieldCheck aria-hidden="true" />Testnet only</span>
        <WalletButton />
      </div>
    </header>
  );
}
