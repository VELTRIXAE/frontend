// @vitest-environment node
import { Networks } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { validateNetworkProfile } from "@/lib/network-profile";
import { readMainnetStatus } from "@/lib/stellar/mainnet-status";

const mainnet = {
  NEXT_PUBLIC_STELLAR_NETWORK: "mainnet",
  MAINNET_RPC_URL: "https://rpc.example",
  MAINNET_HORIZON_URL: "https://horizon.stellar.org/",
  MAINNET_API_URL: "http://127.0.0.1:3101",
};

function endpoints({passphrase = Networks.PUBLIC, backend = "mainnet"} = {}) {
  return vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
    if (String(url).includes("/api/v1/network/status")) {
      expect(init?.method).toBeUndefined();
      return Response.json({network:backend,readOnly:true,mainnetEnabled:false,submitsTransactions:false,sequence:123});
    }
    if (String(url).startsWith("https://horizon.stellar.org")) {
      return Response.json({network_passphrase:Networks.PUBLIC,history_latest_ledger:122});
    }
    const { id, method } = JSON.parse(String(init?.body));
    return Response.json({
      jsonrpc:"2.0", id,
      result:method === "getNetwork" ? {passphrase,protocolVersion:30} : {sequence:123,protocolVersion:30},
    });
  });
}

describe("isolated frontend network profiles",()=>{
  it("defaults to Testnet and permits an explicit read-only Mainnet profile",()=>{
    expect(validateNetworkProfile({})).toBe("testnet");
    expect(validateNetworkProfile(mainnet)).toBe("mainnet");
  });

  it("rejects opposite-network endpoints and inherited Testnet contract settings",()=>{
    expect(()=>validateNetworkProfile({MAINNET_RPC_URL:"https://rpc.example"})).toThrow(/Mainnet endpoints/);
    expect(()=>validateNetworkProfile({NEXT_PUBLIC_STELLAR_HORIZON_URL:"https://horizon.stellar.org."})).toThrow(/points to Mainnet/);
    expect(()=>validateNetworkProfile({NEXT_PUBLIC_STELLAR_EXPLORER_URL:"https://stellar.expert/explorer/public"})).toThrow(/points to Mainnet/);
    expect(()=>validateNetworkProfile({...mainnet,MAINNET_RPC_URL:"https://soroban-testnet.stellar.org"})).toThrow(/valid Mainnet/);
    expect(()=>validateNetworkProfile({...mainnet,NEXT_PUBLIC_VELTRIXAE_SWAP_CONTRACT_ID:"inherited"})).toThrow(/contract registry/);
    expect(()=>validateNetworkProfile({...mainnet,VELTRIXAE_HOSTED_TESTNET_API_URL:"https://railway.example"})).toThrow(/own endpoints/);
  });

  it("checks actual network identity and backend capability before exposing Mainnet ledgers",async()=>{
    await expect(readMainnetStatus(mainnet,endpoints())).resolves.toMatchObject({
      network:"stellar-mainnet",mode:"read-only",backendLatestLedger:123,
    });
    await expect(readMainnetStatus(mainnet,endpoints({backend:"testnet"}))).rejects.toThrow(/read-only Mainnet/);
    await expect(readMainnetStatus(mainnet,endpoints({passphrase:Networks.TESTNET}))).rejects.toThrow(/Mainnet passphrase/);
  });
});
