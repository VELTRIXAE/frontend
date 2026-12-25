import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import SettingsPage from "@/app/app/settings/page";
import { api, ApiError } from "@/lib/api/client";
import { WalletProvider } from "@/components/wallet/wallet-provider";
import { readinessSchema, type Readiness } from "@/lib/api/schemas";

vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api/client")>(),
  api: { readiness: vi.fn(), pools: vi.fn().mockRejectedValue(new Error("not used")) },
}));

const emptyFactory: Readiness = {
  network: "testnet",
  mainnetEnabled: false,
  custody: "none",
  submitsTransactions: false,
  checkedAt: 1_800_000_000_000,
  ledger: 123,
  networkVerified: true,
  deployment: { status: "verified", code: null },
  liquidity: { status: "empty", code: null, pools: 0, fundedPools: 0 },
  aggregator: { status: "not-deployed" },
  quotesAvailable: false,
  swapPreparationAvailable: false,
  blockers: ["NO_POOLS", "AGGREGATOR_NOT_DEPLOYED"],
};

test("retries an unavailable API and distinguishes zero registered pools from unknown liquidity", async () => {
  const readiness = vi.mocked(api.readiness);
  readiness
    .mockRejectedValueOnce(new ApiError("Unavailable", 503, "API_UNAVAILABLE", true, "check-1"))
    .mockResolvedValueOnce(emptyFactory)
    .mockResolvedValueOnce({
      ...emptyFactory,
      liquidity: { status: "unknown", code: "RPC_TIMEOUT", pools: null, fundedPools: null },
      blockers: ["AGGREGATOR_NOT_DEPLOYED"],
    });

  render(<WalletProvider><SettingsPage /></WalletProvider>);
  expect(await screen.findByText("check-1")).toBeVisible();
  expect(screen.queryByText("Registered pools")).not.toBeInTheDocument();

  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Retry check" }));
  expect(await screen.findByText("The factory has no registered pools.")).toBeVisible();
  expect(screen.getAllByRole("definition", { name: "" }).filter((field) => field.textContent === "0")).toHaveLength(2);

  await user.click(screen.getByRole("button", { name: "Refresh status" }));
  // Contract storage is unknown too, because this response carries no verified contracts.
  expect(await screen.findAllByText("Unknown")).toHaveLength(4);
  expect(screen.queryByText("The factory has no registered pools.")).not.toBeInTheDocument();
  expect(readiness).toHaveBeenCalledTimes(3);
  expect(screen.queryByText("Verified contract artifacts")).not.toBeInTheDocument();
});

test("shows verified Testnet WASM evidence and groups a shared AMM contract", async () => {
  const amm = { id: "CBAKANSOPQHCL6DGRM2CAFK4GCHXZOSHQGHKRWR3KWBQTNGGGCXR3HQ7", wasmSha256: "a".repeat(64) };
  const aggregator = { id: "CBSQNTJMVJYWJJCIVELYWLLKO7KRR2JNJEVUZ2GIRB6O2HJRGOUYH4KW", wasmSha256: "b".repeat(64) };
  vi.mocked(api.readiness).mockResolvedValueOnce(readinessSchema.parse({
    ...emptyFactory,
    aggregator: { status: "verified" },
    blockers: ["NO_POOLS"],
    verifiedContracts: { factory: amm, router: amm, aggregator },
  }));

  render(<WalletProvider><SettingsPage /></WalletProvider>);
  await userEvent.click(await screen.findByText("Verified contract artifacts"));
  expect(screen.getByRole("link", { name: "View AMM factory and router on Stellar Expert" }))
    .toHaveAttribute("href", `https://stellar.expert/explorer/testnet/contract/${amm.id}`);
  expect(screen.getByText(amm.wasmSha256)).toBeVisible();
  expect(screen.getByText(aggregator.wasmSha256)).toBeVisible();
});
