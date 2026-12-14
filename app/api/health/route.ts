import { stellarNetwork } from "@/lib/network-profile";
import { readMainnetStatus } from "@/lib/stellar/mainnet-status";
import { NextResponse } from "next/server";
import { config, mainnetGate } from "@/lib/config";

export const dynamic = "force-dynamic";

type IntegrationStatus = {
  configured: boolean;
  ready: boolean;
};

type ConfigIssue = {
  field: string;
  message: string;
};

type MainnetGateStatus = {
  requested: boolean;
  enabled: boolean;
  releaseFlag: boolean;
  contractsVerified: boolean;
  reasons: string[];
};

function isValidUrl(value: string | undefined | null): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function buildIntegrationStatus(): Record<string, IntegrationStatus> {
  const aggregatorConfigured = Boolean(config.apiUrl);
  const stellarRpcConfigured = Boolean(config.rpcUrl);
  const horizonConfigured = Boolean(config.horizonUrl);

  return {
    aggregator: {
      configured: aggregatorConfigured,
      ready: aggregatorConfigured && isValidUrl(config.apiUrl),
    },
    stellarRpc: {
      configured: stellarRpcConfigured,
      ready: stellarRpcConfigured && isValidUrl(config.rpcUrl),
    },
    horizon: {
      configured: horizonConfigured,
      ready: horizonConfigured && isValidUrl(config.horizonUrl),
    },
  };
}

function buildConfigIssues(integrations: Record<string, IntegrationStatus>): ConfigIssue[] {
  const issues: ConfigIssue[] = [];

  if (!integrations.aggregator.configured) {
    issues.push({ field: "apiUrl", message: "Aggregator API URL is not configured" });
  } else if (!integrations.aggregator.ready) {
    issues.push({ field: "apiUrl", message: "Aggregator API URL is not a valid http(s) URL" });
  }

  if (!integrations.stellarRpc.configured) {
    issues.push({ field: "rpcUrl", message: "Stellar RPC URL is not configured" });
  } else if (!integrations.stellarRpc.ready) {
    issues.push({ field: "rpcUrl", message: "Stellar RPC URL is not a valid http(s) URL" });
  }

  if (!integrations.horizon.configured) {
    issues.push({ field: "horizonUrl", message: "Horizon URL is not configured" });
  } else if (!integrations.horizon.ready) {
    issues.push({ field: "horizonUrl", message: "Horizon URL is not a valid http(s) URL" });
  }

  const network = typeof config.network === "string" ? config.network.trim().toLowerCase() : "";
  if (!network) {
    issues.push({ field: "network", message: "Network is not configured" });
  } else if (network !== "testnet") {
    issues.push({ field: "network", message: `Unrecognized network "${config.network}"` });
  }

  return issues;
}

function buildMainnetGate(): MainnetGateStatus {
  return {
    requested: false,
    enabled: mainnetGate.enabled,
    releaseFlag: false,
    contractsVerified: false,
    reasons: [mainnetGate.reason],
  };
}

export async function GET() {
  if (stellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK) === "mainnet") {
    const status = await readMainnetStatus().catch(() => null);
    return NextResponse.json({
      network: "MAINNET", readOnly: true, integrationsReady: Boolean(status),
      mainnetGate: { requested: true, enabled: false, reasons: ["Trading is disabled in the Mainnet profile."] },
      status: status ? "ok" : "degraded",
    }, { status: status ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  }
  const integrations = buildIntegrationStatus();
  const configIssues = buildConfigIssues(integrations);
  const mainnetStatus = buildMainnetGate();

  const integrationsReady = Object.values(integrations).every((integration) => integration.ready);
  const configValid = configIssues.length === 0;
  const mainnetBlocked = mainnetStatus.requested && !mainnetStatus.enabled;

  const healthy = configValid && integrationsReady && !mainnetBlocked;

  const status = healthy ? "ok" : "degraded";

  return NextResponse.json(
    {
      status,
      application: "veltrixae-frontend",
      network: config.network,
      integrations,
      integrationsReady,
      config: {
        valid: configValid,
        issues: configIssues,
      },
      mainnetGate: mainnetStatus,
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { "cache-control": "no-store" },
    },
  );
}
