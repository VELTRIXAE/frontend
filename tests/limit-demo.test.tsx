import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LimitDemo } from "@/components/landing/limit-demo";
import { exampleReceipt } from "@/lib/example-receipt";

describe("signed minimum demo", () => {
  it("starts from the recorded Testnet settlement", () => {
    render(<LimitDemo />);
    expect(screen.getByText(/^This is what happened on Testnet./)).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(exampleReceipt.settledOut)).length).toBeGreaterThan(0);
  });

  it("refuses the swap below the signed minimum and returns to the real one", () => {
    render(<LimitDemo />);
    const market = screen.getByRole("slider");
    fireEvent.change(market, { target: { value: "10983000" } });
    expect(screen.getByText(/^Below the signed minimum/)).toBeInTheDocument();
    expect(screen.getByText("Would fail")).toBeInTheDocument();

    fireEvent.change(market, { target: { value: "10984000" } });
    expect(screen.getByText("Would settle")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to the real swap" }));
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
  });
});
