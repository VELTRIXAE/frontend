// @vitest-environment node
import { Networks } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { mainnetPreflight } from "@/lib/stellar/mainnet-preflight";

const endpoints = {
  MAINNET_RPC_URL: "https://rpc.example/provider-key",
  MAINNET_HORIZON_URL: "https://horizon.example/",
};

function mockEndpoints(rpcPassphrase = Networks.PUBLIC, horizonPassphrase = Networks.PUBLIC) {
  return vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
    expect(init?.redirect).toBe("error");
    if (String(url) === endpoints.MAINNET_HORIZON_URL) {
      expect(init?.method).toBeUndefined();
      return Response.json({ network_passphrase: horizonPassphrase, history_latest_ledger: 99 });
    }
    expect(String(url)).toBe(endpoints.MAINNET_RPC_URL);
    expect(init?.method).toBe("POST");
    const { id, method } = JSON.parse(String(init?.body));
    expect(["getNetwork", "getLatestLedger"]).toContain(method);
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: method === "getNetwork"
        ? { passphrase: rpcPassphrase, protocolVersion: 25 }
        : { sequence: 100, protocolVersion: 25 },
    });
  });
}

describe("Mainnet endpoint preflight", () => {
  it("reports ledger observations using only read-only requests", async () => {
    const fetcher = mockEndpoints();
    await expect(mainnetPreflight(endpoints, fetcher)).resolves.toEqual({
      network: "stellar-mainnet", mode: "read-only", rpcLatestLedger: 100, rpcProtocolVersion: 25,
      horizonLatestLedger: 99, rpcMinusHorizonLedgers: 1,
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("rejects a Testnet endpoint even when its URL looks like a Mainnet provider", async () => {
    const rpcMismatch = mockEndpoints(Networks.TESTNET);
    await expect(mainnetPreflight(endpoints, rpcMismatch)).rejects.toThrow(/RPC does not report/);
    expect(rpcMismatch).toHaveBeenCalledTimes(2);
    const horizonMismatch = mockEndpoints(Networks.PUBLIC, Networks.TESTNET);
    await expect(mainnetPreflight(endpoints, horizonMismatch)).rejects.toThrow(/Horizon does not report/);
    expect(horizonMismatch).toHaveBeenCalledTimes(2);
  });

  it("requires HTTPS endpoints and omits provider credentials from failures", async () => {
    const fetcher = mockEndpoints().mockRejectedValueOnce(new Error("https://rpc.example/provider-key"));
    await expect(mainnetPreflight({}, fetcher)).rejects.toThrow(/Set MAINNET_RPC_URL/);
    await expect(mainnetPreflight({ ...endpoints, MAINNET_RPC_URL: "http://rpc.example" }, fetcher)).rejects.toThrow(/must use HTTPS/);
    expect(fetcher).not.toHaveBeenCalled();
    await expect(mainnetPreflight(endpoints, fetcher)).rejects.toThrow(/^RPC getNetwork did not return a successful JSON response\.$/);
  });

  it("requires valid JSON-RPC results and ledger metadata", async () => {
    const fetcher = mockEndpoints();
    fetcher.mockResolvedValueOnce(Response.json({ jsonrpc: "2.0", id: "unexpected", error: { code: -32603 } }));
    await expect(mainnetPreflight(endpoints, fetcher)).rejects.toThrow(/unexpected result/);
    const badLedger = mockEndpoints();
    badLedger.mockResolvedValueOnce(Response.json({
      jsonrpc: "2.0", id: "getNetwork", result: { passphrase: Networks.PUBLIC, protocolVersion: 25 },
    }));
    badLedger.mockResolvedValueOnce(Response.json({ network_passphrase: Networks.PUBLIC, history_latest_ledger: 0 }));
    await expect(mainnetPreflight(endpoints, badLedger)).rejects.toThrow(/unexpected network or ledger response/);
  });
});
