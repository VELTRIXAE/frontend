import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ContractWake } from "@/components/app/contract-wake";
import type { Readiness } from "@/lib/api/schemas";
import { prepareWakeStep, readContractState } from "@/lib/stellar/contract-state";
import { reconcileTransaction, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { reviewSignedSwap } from "@/lib/stellar/verified-swap";

const wallet = vi.hoisted(() => ({ status: "connected", address: "GTEST" as string | null, correctNetwork: true, signTransaction: vi.fn() }));
vi.mock("@/components/wallet/wallet-provider", () => ({ useWallet: () => wallet }));
vi.mock("@/components/wallet/wallet-button", () => ({ WalletButton: () => <button>Connect wallet</button> }));
vi.mock("@/lib/api/client", () => ({ api: { pools: vi.fn(async () => ({ pools: [] })) } }));
vi.mock("@/lib/stellar/contract-state", () => ({ LEDGER_SECONDS: 5, swapLedgerKeys: vi.fn(() => []), readContractState: vi.fn(), prepareWakeStep: vi.fn() }));
vi.mock("@/lib/stellar/simulation", () => ({ submitSignedTransactionXdr: vi.fn(async () => "hash"), reconcileTransaction: vi.fn(async () => ({ status: "success" })) }));
vi.mock("@/lib/stellar/verified-swap", () => ({ reviewSignedSwap: vi.fn() }));

const key = {} as never;
const asleep = { asleep: [key], expiring: [key], ledgersLeft: 0 };
const awake = { asleep: [], expiring: [key], ledgersLeft: 120_000 };
const settled = { asleep: [], expiring: [], ledgersLeft: 2_000_000 };
const step = (kind: "restore" | "extend") => ({ kind, transactionXdr: kind, hash: new Uint8Array(), fee: "32286322" });
const contract = { id: "C", wasmSha256: "a" };
const readiness = { verifiedContracts: { factory: contract, router: contract } } as Readiness;

beforeEach(() => {
  vi.clearAllMocks();
  wallet.status = "connected";
  wallet.signTransaction.mockImplementation(async (xdr: string) => `signed-${xdr}`);
  vi.mocked(reconcileTransaction).mockResolvedValue({ status: "success", hash: "hash", explorerUrl: "" });
});

it("wakes the contracts, extends them and reports the result", async () => {
  vi.mocked(readContractState).mockResolvedValueOnce(asleep).mockResolvedValueOnce(awake).mockResolvedValueOnce(settled);
  vi.mocked(prepareWakeStep).mockResolvedValueOnce(step("restore")).mockResolvedValueOnce(step("extend"));
  const onChange = vi.fn();
  render(<ContractWake readiness={readiness} onChange={onChange} />);
  fireEvent.click(await screen.findByRole("button", { name: "Wake the contracts" }));
  expect(await screen.findByText(/awake for about 115 days/)).toBeInTheDocument();
  expect(wallet.signTransaction.mock.calls.map(([xdr]) => xdr)).toEqual(["restore", "extend"]);
  expect(reviewSignedSwap).toHaveBeenCalledTimes(2);
  expect(onChange).toHaveBeenCalledOnce();
});

it("says what still worked when the second approval is declined", async () => {
  vi.mocked(readContractState).mockResolvedValueOnce(asleep).mockResolvedValueOnce(awake);
  vi.mocked(prepareWakeStep).mockResolvedValueOnce(step("restore")).mockResolvedValueOnce(step("extend"));
  wallet.signTransaction.mockResolvedValueOnce("signed").mockRejectedValueOnce(new Error("Freighter request was cancelled."));
  const onChange = vi.fn();
  render(<ContractWake readiness={readiness} onChange={onChange} />);
  fireEvent.click(await screen.findByRole("button", { name: "Wake the contracts" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/swaps work again.*request was cancelled/);
  expect(onChange).toHaveBeenCalledOnce();
  expect(submitSignedTransactionXdr).toHaveBeenCalledOnce();
});

it("never submits a transaction the wallet changed", async () => {
  vi.mocked(readContractState).mockResolvedValue(asleep);
  vi.mocked(prepareWakeStep).mockResolvedValue(step("restore"));
  vi.mocked(reviewSignedSwap).mockImplementationOnce(() => { throw new Error("The wallet returned a different transaction."); });
  render(<ContractWake readiness={readiness} onChange={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Wake the contracts" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("different transaction");
  expect(submitSignedTransactionXdr).not.toHaveBeenCalled();
});

it("asks for a wallet first and stays hidden when nothing needs doing", async () => {
  wallet.status = "disconnected";
  vi.mocked(readContractState).mockResolvedValueOnce(asleep);
  const { unmount } = render(<ContractWake readiness={readiness} onChange={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "Connect wallet" })).toBeInTheDocument();
  unmount();
  vi.mocked(readContractState).mockResolvedValueOnce(settled);
  const { container } = render(<ContractWake readiness={readiness} onChange={vi.fn()} />);
  await waitFor(() => expect(readContractState).toHaveBeenCalledTimes(2));
  expect(container).toBeEmptyDOMElement();
});
