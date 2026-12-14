export function stellarNetwork(value: string | undefined) {
  const name = value?.trim().toLowerCase() || "testnet";
  if (name !== "testnet" && name !== "mainnet") throw new Error("Select testnet or mainnet for NEXT_PUBLIC_STELLAR_NETWORK.");
  return name;
}

function knownNetwork(endpoint: string | undefined) {
  if (!endpoint) return undefined;
  const url = new URL(endpoint);
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const labels = [...hostname.split(/[.-]/), ...url.pathname.toLowerCase().split("/")];
  const testnet = labels.includes("testnet");
  const mainnet = labels.includes("mainnet") || hostname === "horizon.stellar.org" || url.pathname === "/explorer/public";
  if (testnet && mainnet) throw new Error("Endpoint contains conflicting Stellar network labels.");
  if (testnet) return "testnet";
  if (mainnet) return "mainnet";
}

export function validateNetworkProfile(env: Readonly<Record<string, string | undefined>>) {
  const network = stellarNetwork(env.NEXT_PUBLIC_STELLAR_NETWORK);
  const mainnetFields = ["MAINNET_RPC_URL", "MAINNET_HORIZON_URL", "MAINNET_API_URL"] as const;
  const testnetFields = [
    "NEXT_PUBLIC_STELLAR_RPC_URL", "NEXT_PUBLIC_STELLAR_HORIZON_URL", "NEXT_PUBLIC_STELLAR_EXPLORER_URL",
    "NEXT_PUBLIC_VELTRIXAE_API_URL", "VELTRIXAE_API_URL", "VELTRIXAE_HOSTED_TESTNET_API_URL", "NEXORA_TESTNET_API_URL",
  ];
  if (network === "testnet") {
    if (mainnetFields.some(field => env[field])) throw new Error("Mainnet endpoints require the Mainnet profile.");
    for (const field of testnetFields) {
      if (knownNetwork(env[field]) === "mainnet") throw new Error(`${field} points to Mainnet in the Testnet profile.`);
    }
  } else {
    if (testnetFields.some(field => env[field]) || Object.keys(env).some(field =>
      field.startsWith("NEXT_PUBLIC_VELTRIXAE_") &&
      /(?:CONTRACT_ID|DEPLOYMENT_LEDGER|SOURCE_COMMIT|VERIFICATION_STATUS|POOL_CONTRACTS)$/.test(field) && env[field],
    )) {
      throw new Error("Mainnet requires its own endpoints and cannot load the Testnet frontend contract registry.");
    }
    for (const field of mainnetFields) {
      const endpoint = env[field];
      if (!endpoint) throw new Error(`Set ${field} for the Mainnet profile.`);
      const url = new URL(endpoint);
      const localApi = field === "MAINNET_API_URL" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if ((url.protocol !== "https:" && !(localApi && url.protocol === "http:")) ||
          url.username || url.password || url.hash || knownNetwork(endpoint) === "testnet") {
        throw new Error(`${field} is not a valid Mainnet profile endpoint.`);
      }
    }
  }
  return network;
}
