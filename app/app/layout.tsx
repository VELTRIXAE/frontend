import { AppNav } from "@/components/app/app-nav";
import { AppHeader } from "@/components/app/app-header";
import { MainnetWorkspace } from "@/components/app/mainnet-workspace";
import { AccountProvider } from "@/components/wallet/account-provider";
import { WalletProvider } from "@/components/wallet/wallet-provider";
import { stellarNetwork } from "@/lib/network-profile";
import "./app.css";
import "./app-data.css";
import "./workspace.css";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (stellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK) === "mainnet") return <MainnetWorkspace />;
  return <WalletProvider><AccountProvider>
    <div className="app-shell"><AppNav/><div className="app-main"><AppHeader/><div className="app-content">{children}</div></div></div>
  </AccountProvider></WalletProvider>;
}
