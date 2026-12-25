import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SwapWidget } from "@/components/swap/swap-widget";
import { api } from "@/lib/api/client";
import { nativeXlm } from "@/lib/config";
import type { PreparedSwap, Readiness, Token, TransactionStatus } from "@/lib/api/schemas";
import { reconcileTransaction, simulateTransactionXdr, SubmissionError, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { reviewPreparedSwap } from "@/lib/stellar/verified-swap";

const wallet = vi.hoisted(() => ({ status: "connected", address: "test-wallet", correctNetwork: true, walletName: "Freighter", signTransaction: vi.fn() }));
vi.mock("@/components/wallet/wallet-provider", () => ({ useWallet: () => wallet }));
const holder = vi.hoisted(() => ({ account: null as unknown, refresh: vi.fn() }));
vi.mock("@/components/wallet/account-provider", () => ({ useAccount: () => holder }));
vi.mock("@/lib/config", async (load) => ({
  ...await load<typeof import("@/lib/config")>(),
  contractRegistry: { swap: { contractId: "test-amm" } }, isWriteEnabled: () => true,
}));
vi.mock("@/lib/api/client", () => ({
  api: { tokens: vi.fn(), readiness: vi.fn(), quote: vi.fn(), prepareSwap: vi.fn(), transaction: vi.fn() },
}));
vi.mock("@/lib/stellar/verified-swap", () => ({ reviewPreparedSwap: vi.fn(), reviewSignedSwap: vi.fn() }));
vi.mock("@/lib/stellar/simulation", async (load) => ({
  ...await load<typeof import("@/lib/stellar/simulation")>(),
  simulateTransactionXdr: vi.fn(), submitSignedTransactionXdr: vi.fn(), reconcileTransaction: vi.fn(),
}));

const hash = "ab".repeat(32);
const storageKey = "veltrixae:testnet:pending-swap";
const tokens: Token[] = [
  { contract: "xlm", symbol: "XLM", name: "Stellar", decimals: 7, verification: "onchain-metadata-only" },
  { contract: "vtx", symbol: "VTXTEST", name: "Test token", decimals: 7, verification: "onchain-metadata-only" },
];
const readiness: Readiness = {
  network: "testnet", mainnetEnabled: false, custody: "none", submitsTransactions: false,
  checkedAt: 0, ledger: 123, networkVerified: true, deployment: { status: "verified", code: null },
  liquidity: { status: "funded", pools: 1, fundedPools: 1, code: null }, aggregator: { status: "verified" },
  quotesAvailable: true, swapPreparationAvailable: true, blockers: [],
};

function prepared(expiresAt = Date.now() + 15000): PreparedSwap {
  const route = { path: ["xlm", "vtx"], pools: ["pool"], protocol: "constant-product" as const, amountIn: "1000000", amountOut: "95000000", fees: [], priceImpactBps: 20 };
  return {
    network: "testnet", aggregator: "test-amm", transactionXdr: "unsigned-fixture", resourceFee: "20000",
    totalFee: "20100", ledger: 123, requiresWalletSignature: true, submitted: false,
    transactionExpiresAt: Date.now() + 120000,
    quote: { network: "testnet", kind: "exactIn", tokenIn: "xlm", tokenOut: "vtx", amountIn: route.amountIn,
      amountOut: route.amountOut, minimumReceived: "94525000", maximumInput: route.amountIn, slippageBps: 50,
      routes: [route], selectedRoute: route, ledger: 123, observedAt: Date.now(), expiresAt, executable: false, networkFee: null },
  };
}

function receipt(status: TransactionStatus["status"], finalized = status !== "NOT_FOUND"): TransactionStatus {
  return { hash, status, network: "testnet", finalized, ledger: finalized ? 125 : null, latestLedger: 125,
    resultXdr: null, metadataXdr: null, failure: null, explorerUrl: `https://stellar.expert/explorer/testnet/tx/${hash}`, note: null };
}

async function reviewSwap() {
  render(<SwapWidget />);
  await screen.findByText("Stellar Testnet verified");
  fireEvent.change(screen.getByRole("textbox", { name: "Sell amount" }), { target: { value: "0.1" } });
  const prepare = await screen.findByRole("button", { name: "Prepare swap" });
  await waitFor(() => expect(prepare).toBeEnabled());
  fireEvent.click(prepare);
  return screen.findByRole("region", { name: "Review swap" });
}

beforeEach(() => {
  vi.resetAllMocks();
  holder.account = null;
  sessionStorage.clear();
  vi.mocked(api.tokens).mockResolvedValue({ tokens });
  vi.mocked(api.readiness).mockResolvedValue(readiness);
  const signedRequest = prepared();
  vi.mocked(api.quote).mockResolvedValue(signedRequest.quote);
  vi.mocked(api.prepareSwap).mockResolvedValue(signedRequest);
  vi.mocked(reviewPreparedSwap).mockReturnValue(new Uint8Array(32).fill(0xab));
  wallet.signTransaction.mockResolvedValue("signed-fixture");
  vi.mocked(submitSignedTransactionXdr).mockResolvedValue(hash);
});

afterEach(() => { cleanup(); sessionStorage.clear(); });

it("labels the native Stellar contract as XLM without renaming an issued token", async () => {
  vi.mocked(api.tokens).mockResolvedValue({ tokens: [
    { ...tokens[0], contract: nativeXlm.contract, symbol: "native", name: "native", asset: { code: "XLM" } },
    { ...tokens[1], symbol: "native", name: "Issued test token" },
  ] });
  const { container } = render(<SwapWidget />);
  await waitFor(() => {
    const pickers = container.querySelectorAll(".swap-input .token-select");
    expect(pickers[0]).toHaveTextContent("XLM");
    expect(pickers[1]).toHaveTextContent("native");
  });
});

it("shows the prepared fee, minimum and expiry before opening Freighter", async () => {
  vi.mocked(api.transaction).mockResolvedValue(receipt("SUCCESS"));
  const panel = within(await reviewSwap());
  expect(panel.getByText("Estimated network fee")).toBeVisible();
  expect(panel.getByText("0.00201 XLM")).toBeVisible();
  expect(panel.getByText("9.4525 VTXTEST")).toBeVisible();
  expect(panel.getByText("Quote expires")).toBeVisible();
  expect(wallet.signTransaction).not.toHaveBeenCalled();
  expect(simulateTransactionXdr).toHaveBeenCalledWith("unsigned-fixture");
  fireEvent.click(panel.getByRole("button", { name: "Continue to Freighter" }));
  expect(await screen.findByText("Swap finalized successfully.")).toBeVisible();
  expect(wallet.signTransaction).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem(storageKey)).toBeNull();
});

it("blocks signing an expired prepared quote and lets the user refresh", async () => {
  vi.mocked(api.prepareSwap).mockResolvedValue(prepared(Date.now() - 1));
  const panel = within(await reviewSwap());
  expect(panel.getByRole("button", { name: "Continue to Freighter" })).toBeDisabled();
  expect(panel.getByRole("button", { name: "Refresh quote" })).toBeEnabled();
  expect(wallet.signTransaction).not.toHaveBeenCalled();
});

it.each(["wallet rejection", "explicit RPC rejection"] as const)("offers a fresh quote after %s", async failure => {
  if (failure === "wallet rejection") wallet.signTransaction.mockRejectedValue(new Error("Wallet approval cancelled."));
  else vi.mocked(submitSignedTransactionXdr).mockRejectedValue(new SubmissionError("rejected", "Stellar RPC rejected the signed transaction."));
  fireEvent.click(within(await reviewSwap()).getByRole("button", { name: "Continue to Freighter" }));
  expect(await screen.findByText(/No swap was submitted. Safe to retry/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Refresh quote" })).toBeEnabled();
  expect(sessionStorage.getItem(storageKey)).toBeNull();
  expect(api.transaction).not.toHaveBeenCalled();
});

it("keeps the expected hash and blocks retry when submission acknowledgement is lost", async () => {
  vi.mocked(submitSignedTransactionXdr).mockRejectedValue(new SubmissionError("network-error", "RPC timeout"));
  vi.mocked(api.transaction).mockResolvedValueOnce(receipt("NOT_FOUND")).mockResolvedValueOnce(receipt("FAILED"));
  vi.mocked(reconcileTransaction).mockResolvedValue({ status: "pending", hash, explorerUrl: "" });
  fireEvent.click(within(await reviewSwap()).getByRole("button", { name: "Continue to Freighter" }));
  expect(await screen.findByText(/Swap pending/)).toBeVisible();
  expect(sessionStorage.getItem(storageKey)).toBe(hash);
  expect(screen.getByRole("link", { name: "View on Stellar Expert" })).toHaveAttribute("href", expect.stringContaining(hash));
  expect(screen.getByRole("textbox", { name: "Sell amount" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Refresh quote" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check swap status" }));
  expect(await screen.findByText(/Swap pending/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Check swap status" }));
  expect(await screen.findByText(/Stellar confirmed the swap failed. Safe to retry/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Refresh quote" })).toBeEnabled();
  expect(sessionStorage.getItem(storageKey)).toBeNull();
  expect(submitSignedTransactionXdr).toHaveBeenCalledOnce();
});

it("restores transaction tracking from a refreshed tab without another wallet request", async () => {
  sessionStorage.setItem(storageKey, hash);
  vi.mocked(api.transaction).mockResolvedValue(receipt("SUCCESS"));
  render(<SwapWidget />);
  expect(await screen.findByText("Swap finalized successfully.")).toBeVisible();
  expect(api.transaction).toHaveBeenCalledWith(hash, expect.any(AbortSignal));
  expect(wallet.signTransaction).not.toHaveBeenCalled();
});

it("offers to add a token the wallet does not hold before preparing a swap", async () => {
  holder.account = { account_id: "test-wallet", balances: [{ asset_type: "native", balance: "10" }] };
  vi.mocked(api.tokens).mockResolvedValue({ tokens: [tokens[0], { ...tokens[1], asset: { code: "VTXTEST", issuer: "GISSUER" } }] });
  render(<SwapWidget />);
  expect(await screen.findByRole("button", { name: "Add VTXTEST" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: /Prepare swap|Enter an amount/ })).not.toBeInTheDocument();
});

async function quoteWithImpact(quoted: number, atPreparation = quoted) {
  const impact = (priceImpactBps: number) => {
    const swap = prepared();
    return { ...swap, quote: { ...swap.quote, selectedRoute: { ...swap.quote.selectedRoute, priceImpactBps } } };
  };
  vi.mocked(api.quote).mockResolvedValue(impact(quoted).quote);
  vi.mocked(api.prepareSwap).mockResolvedValue(impact(atPreparation));
  render(<SwapWidget />);
  await screen.findByText("Stellar Testnet verified");
  fireEvent.change(screen.getByRole("textbox", { name: "Sell amount" }), { target: { value: "0.1" } });
}

it("needs a ticked confirmation before a swap that moves the price by more than 5%", async () => {
  await quoteWithImpact(9973);
  expect(await screen.findByText(/about 99\.7% less than the current pool price/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Confirm the price impact" })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "I understand and want to continue" }));
  fireEvent.click(screen.getByRole("button", { name: "Prepare swap" }));
  const panel = within(await screen.findByRole("region", { name: "Review swap" }));
  expect(panel.getByText("99.73%")).toHaveClass("impact-high");
});

it("asks again after the amount changes", async () => {
  await quoteWithImpact(900);
  fireEvent.click(await screen.findByRole("checkbox"));
  fireEvent.change(screen.getByRole("textbox", { name: "Sell amount" }), { target: { value: "0.2" } });
  expect(await screen.findByRole("checkbox")).not.toBeChecked();
});

it("does not interrupt a swap at the limit", async () => {
  await quoteWithImpact(500);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare swap" })).toBeEnabled());
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
});

it("stops when the rate becomes much worse while the swap is prepared", async () => {
  await quoteWithImpact(20, 9000);
  const prepare = await screen.findByRole("button", { name: "Prepare swap" });
  await waitFor(() => expect(prepare).toBeEnabled());
  fireEvent.click(prepare);
  expect(await screen.findByText(/would now get a worse rate.*No swap was submitted/)).toBeVisible();
  expect(wallet.signTransaction).not.toHaveBeenCalled();
});
