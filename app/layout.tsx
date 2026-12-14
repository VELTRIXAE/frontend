import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { PwaProvider } from "@/components/pwa/PwaProvider";
import { TelemetryProvider } from "@/components/telemetry/TelemetryProvider";

export const metadata: Metadata = {
  title: { default: "VELTRIXAE — Stellar Swap Receipts", template: "%s | VELTRIXAE" },
  description: "Review Stellar Testnet swap limits before signing and verify settled amounts and fees with a shareable receipt.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  applicationName: "VELTRIXAE",
  appleWebApp: { capable: true, title: "VELTRIXAE", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#101d16", colorScheme: "dark" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><PwaProvider><TelemetryProvider>{children}</TelemetryProvider></PwaProvider></body></html>; }
