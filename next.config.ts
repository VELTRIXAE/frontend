import type { NextConfig } from "next";

import { validateNetworkProfile } from "./lib/network-profile";

const networkProfile = validateNetworkProfile(process.env);

/**
 * Production APIs must be HTTPS. During local development, allow the explicit
 * configured API origin so a Testnet backend on a different localhost port is
 * not rejected by the browser's Content Security Policy.
 */
function developmentApiConnectSource(): string {
  if (process.env.NODE_ENV !== "development") return "";
  const raw = process.env.NEXT_PUBLIC_VELTRIXAE_API_URL;
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return "";
    return url.origin;
  } catch {
    return "";
  }
}

const localApiConnectSource = developmentApiConnectSource();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Do not let `next dev` generate an AGENTS.md file in the repository.
  agentRules: false,
  // `pnpm build` runs strict tsc first. Skip Next's duplicate checker because
  // restricted Codespaces cannot pipe `tsc --showConfig` from a child process.
  typescript: { ignoreBuildErrors: true },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
    useOffline: networkProfile === "testnet",
  },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Content-Security-Policy", value: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https:; connect-src 'self' https:${localApiConnectSource ? ` ${localApiConnectSource}` : ""}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` },
    ] }];
  },
};

export default nextConfig;
