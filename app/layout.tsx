import type { Metadata, Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/martian-mono/wdth.css";
import "./globals.css";
import { stellarNetwork } from "@/lib/network-profile";
import { PwaProvider } from "@/components/pwa/PwaProvider";
import { TelemetryProvider } from "@/components/telemetry/TelemetryProvider";

const isTestnet = stellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK) === "testnet";

export const metadata: Metadata = {
  title: { default: isTestnet ? "VELTRIXAE — Stellar Swap Receipts" : "VELTRIXAE — Mainnet Diagnostics", template: "%s | VELTRIXAE" },
  description: isTestnet ? "Review Stellar Testnet swap limits before signing and verify settled amounts and fees with a shareable receipt." : "Read-only Stellar Mainnet network diagnostics.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  applicationName: "VELTRIXAE",
  appleWebApp: { capable: true, title: "VELTRIXAE", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#1c1063", colorScheme: "light" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><TelemetryProvider>{isTestnet ? <PwaProvider>{children}</PwaProvider> : children}</TelemetryProvider></body></html>; }
