import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AddAsset } from "@/components/swap/add-asset";
import { reconcileTransaction, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { prepareAddAsset } from "@/lib/stellar/trustline";
import { reviewSignedSwap } from "@/lib/stellar/verified-swap";

const wallet = vi.hoisted(() => ({ status: "connected", address: "GTEST", correctNetwork: true, signTransaction: vi.fn() }));
vi.mock("@/components/wallet/wallet-provider", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/stellar/simulation", () => ({ submitSignedTransactionXdr: vi.fn(), reconcileTransaction: vi.fn() }));
vi.mock("@/lib/stellar/verified-swap", () => ({ reviewSignedSwap: vi.fn() }));
vi.mock("@/lib/stellar/trustline", () => ({ prepareAddAsset: vi.fn() }));

const asset = { code: "VTXTEST", issuer: "GISSUER" };
const hash = new Uint8Array([1]);

beforeEach(() => {
  vi.resetAllMocks();
  wallet.signTransaction.mockResolvedValue("signed");
  vi.mocked(prepareAddAsset).mockResolvedValue({ transactionXdr: "unsigned", hash: hash as never });
  vi.mocked(submitSignedTransactionXdr).mockResolvedValue("hash");
  vi.mocked(reconcileTransaction).mockResolvedValue({ status: "success", hash: "hash", explorerUrl: "" });
});

it("signs the reviewed transaction and reports back once confirmed", async () => {
  const onAdded = vi.fn();
  render(<AddAsset asset={asset} onAdded={onAdded} />);
  fireEvent.click(screen.getByRole("button", { name: "Add VTXTEST" }));
  await waitFor(() => expect(onAdded).toHaveBeenCalledOnce());
  expect(prepareAddAsset).toHaveBeenCalledWith(asset, "GTEST");
  expect(wallet.signTransaction).toHaveBeenCalledWith("unsigned");
  expect(reviewSignedSwap).toHaveBeenCalledWith("signed", hash);
  expect(submitSignedTransactionXdr).toHaveBeenCalledWith("signed");
});

it("submits nothing when the wallet declines or changes the transaction", async () => {
  const onAdded = vi.fn();
  render(<AddAsset asset={asset} onAdded={onAdded} />);
  wallet.signTransaction.mockRejectedValueOnce(new Error("Wallet approval cancelled."));
  fireEvent.click(screen.getByRole("button", { name: "Add VTXTEST" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("cancelled");
  vi.mocked(reviewSignedSwap).mockImplementationOnce(() => { throw new Error("The wallet returned a different transaction."); });
  fireEvent.click(screen.getByRole("button", { name: "Add VTXTEST" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("different transaction"));
  expect(submitSignedTransactionXdr).not.toHaveBeenCalled();
  expect(onAdded).not.toHaveBeenCalled();
});
