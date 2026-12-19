import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { TokenSelector } from "@/components/swap/token-selector";
import type { Token } from "@/lib/api/schemas";
const supportedAsset: Token = {
  contract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  symbol: "XLM",
  name: "Stellar Lumens",
  decimals: 7,
  verification: "onchain-metadata-only",
};

const duplicateIssuerA: Token = {
  contract: "C_USDC_A",
  symbol: "USDC",
  name: "USD Coin (Issuer A)",
  decimals: 7,
  verification: "onchain-metadata-only",
  asset: { code: "USDC", issuer: "GISSUERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" },
};

const duplicateIssuerB: Token = {
  contract: "C_USDC_B",
  symbol: "USDC",
  name: "USD Coin (Issuer B)",
  decimals: 7,
  verification: "onchain-metadata-only",
  asset: { code: "USDC", issuer: "GISSUERBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB" },
};

describe("accessible UI", () => {
  it("keeps disabled transaction actions unavailable", () => {
    render(<Button disabled>Submit swap</Button>);
    expect(screen.getByRole("button", { name: "Submit swap" })).toBeDisabled();
  });

  it("opens an accessible searchable token dialog", async () => {
    render(<TokenSelector assets={[supportedAsset]} onSelect={vi.fn()} label="Select token" />);
    await userEvent.click(screen.getByRole("button", { name: /Select asset/ }));
    expect(screen.getByRole("dialog", { name: "Select token" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search tokens" })).toBeInTheDocument();
  });
});

describe("token selector interactions", () => {
  const getTrigger = () => screen.getByRole("button", { name: /Select asset/ });
  const getDialog = () => screen.queryByRole("dialog", { name: "Select token" });
  const getSearch = () => screen.getByRole("textbox", { name: "Search tokens" });

  it("opens with Enter and focuses the search field, reflecting expanded state", async () => {
    const user = userEvent.setup();
    render(<TokenSelector assets={[supportedAsset]} onSelect={vi.fn()} label="Select token" />);

    const trigger = getTrigger();
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    trigger.focus();
    await user.keyboard("{Enter}");

    expect(getDialog()).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(getSearch()).toHaveFocus());
  });

  it("opens with Space and focuses the search field", async () => {
    const user = userEvent.setup();
    render(<TokenSelector assets={[supportedAsset]} onSelect={vi.fn()} label="Select token" />);

    const trigger = getTrigger();
    trigger.focus();
    await user.keyboard(" ");

    expect(getDialog()).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(getSearch()).toHaveFocus());
  });

  it("dismisses with Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<TokenSelector assets={[supportedAsset]} onSelect={vi.fn()} label="Select token" />);

    const trigger = getTrigger();
    await user.click(trigger);
    expect(getDialog()).toBeInTheDocument();
    await waitFor(() => expect(getSearch()).toHaveFocus());

    await user.keyboard("{Escape}");

    await waitFor(() => expect(getDialog()).not.toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("dismisses with the Close control and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<TokenSelector assets={[supportedAsset]} onSelect={vi.fn()} label="Select token" />);

    const trigger = getTrigger();
    await user.click(trigger);
    const dialog = getDialog()!;
    expect(dialog).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /close/i }));

    await waitFor(() => expect(getDialog()).not.toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("dismisses on outside pointer without swallowing a supported selection", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <div>
        <TokenSelector assets={[supportedAsset]} onSelect={onSelect} label="Select token" />
        <button type="button">Outside</button>
      </div>,
    );

    const trigger = getTrigger();

    // Outside pointer dismissal.
    await user.click(trigger);
    expect(getDialog()).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    await waitFor(() => expect(getDialog()).not.toBeInTheDocument());
    expect(onSelect).not.toHaveBeenCalled();

    // A supported selection inside the dropdown is not swallowed by outside-pointer handling.
    await user.click(trigger);
    await user.click(within(getDialog()!).getByRole("button", { name: /Stellar Lumens/i }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ contract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC" }));
    await waitFor(() => expect(getDialog()).not.toBeInTheDocument());
  });

  it("selects a supported asset once and closes the dropdown", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<TokenSelector assets={[supportedAsset]} onSelect={onSelect} label="Select token" />);

    const trigger = getTrigger();
    await user.click(trigger);
    await user.click(within(getDialog()!).getByRole("button", { name: /Stellar Lumens/i }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(getDialog()).not.toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("shows known Testnet assets during an outage and keeps them unavailable for trading", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<TokenSelector assets={[]} onSelect={onSelect} label="Select token" />);

    await user.click(getTrigger());
    const dialog = within(getDialog()!);
    expect(dialog.getByText(/Testnet assets · swap unavailable/i)).toBeInTheDocument();
    for (const name of [/Stellar Lumens/, /USD Coin/, /Aquarius/, /VELTRIXAE test token/]) {
      const option = dialog.getByRole("button", { name });
      expect(option).toBeDisabled();
      await user.click(option);
    }
    expect(onSelect).not.toHaveBeenCalled();

    await user.type(getSearch(), "ZZZZ");
    expect(dialog.getByText("No matching assets.")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: /Aquarius/ })).not.toBeInTheDocument();
  });

  it("omits the opposite asset from both the live list and the Testnet preview", async () => {
    render(<TokenSelector assets={[supportedAsset]} excludedContract={supportedAsset.contract}
      onSelect={vi.fn()} label="Select token" />);
    await userEvent.click(getTrigger());
    expect(within(getDialog()!).queryByRole("button", { name: /Stellar Lumens/ })).not.toBeInTheDocument();
    expect(within(getDialog()!).getByRole("button", { name: /USD Coin/ })).toBeDisabled();
  });

  it("filters assets by search and distinguishes duplicate symbols by issuer", async () => {
    const user = userEvent.setup();
    render(
      <TokenSelector
        assets={[supportedAsset, duplicateIssuerA, duplicateIssuerB]}
        onSelect={vi.fn()}
        label="Select token"
      />,
    );

    await user.click(getTrigger());
    const dialog = getDialog()!;

    const optionA = within(dialog).getByRole("button", { name: /Issuer A/i });
    const optionB = within(dialog).getByRole("button", { name: /Issuer B/i });
    expect(optionA).not.toBe(optionB);

    await user.type(getSearch(), "Issuer A");
    expect(within(dialog).getByRole("button", { name: /Issuer A/i })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Issuer B/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Stellar Lumens/i })).not.toBeInTheDocument();
  });

  it("shows an empty state when search matches nothing", async () => {
    const user = userEvent.setup();
    render(<TokenSelector assets={[supportedAsset]} onSelect={vi.fn()} label="Select token" />);

    await user.click(getTrigger());
    await user.type(getSearch(), "zzz-no-match");

    expect(await screen.findByText(/no matching assets/i)).toBeInTheDocument();
  });

});
