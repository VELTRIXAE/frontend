import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AnalyticsView } from "@/components/app/analytics-view";
import { SeriesChart, niceTicks } from "@/components/app/series-chart";
import { api } from "@/lib/api/client";
import { analyticsReportSchema, type AnalyticsWindow } from "@/lib/api/schemas";

vi.mock("@/lib/api/client", () => ({ api: { overview: vi.fn(), analytics: vi.fn() } }));

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 25);
const series = (metric: string, unit: string, values: (number | null)[], gapped = false) => ({
  metric, unit, definition: `${metric} definition`, partial: gapped, gaps: gapped ? [{ from: start, to: start + HOUR }] : [],
  points: values.map((value, index) => ({ timestamp: start + index * HOUR, value })),
});
const report = (window: AnalyticsWindow) => analyticsReportSchema.parse({
  network: "testnet", window, from: start, to: start + 3 * HOUR, bucketMs: HOUR, indexedAt: start + 3 * HOUR, sourceLedger: 6433257,
  markets: [
    { id: "pool", label: "XLM / VTXTEST", venue: "VELTRIXAE pool", source: "pool source", series: [series("volume", "XLM", [null, 2, 3], true), series("trades", "swaps", [null, 1, 1], true), series("price", "VTXTEST per XLM", [null, 100, 90], true), series("liquidity", "XLM", [null, 10, 13], true)] },
    { id: "dex", label: "XLM / USDC", venue: "Stellar DEX", source: "dex source", series: [series("volume", "XLM", [1000, 0, 500]), series("trades", "trades", [4, 0, 2]), series("price", "USDC per XLM", [1, null, 1.5])] },
  ],
  unavailable: [{ id: "x", label: "XLM / AQUA", code: "HORIZON_UNAVAILABLE" }],
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.overview).mockRejectedValue(new Error("pools are down"));
  vi.mocked(api.analytics).mockImplementation(async (window) => report(window));
});

it("shows market history even when pool counts are unavailable", async () => {
  render(<AnalyticsView />);
  expect(await screen.findByRole("heading", { name: "Liquidity" })).toBeInTheDocument();
  expect(api.analytics).toHaveBeenCalledWith("7d", expect.anything());
  expect(screen.getByText(/shaded part is older/)).toBeInTheDocument();
  expect(screen.getByText("Could not read XLM / AQUA right now.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /XLM \/ USDC/ }));
  expect(screen.queryByRole("heading", { name: "Liquidity" })).toBeNull();
  expect(screen.queryByText(/shaded part is older/)).toBeNull();
  expect(screen.getByText("1,500")).toBeInTheDocument();
  expect(screen.getByText(/up 50.0%/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "30 days" }));
  expect(screen.getByText("Loading market history…")).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Volume" })).toBeInTheDocument();
  expect(api.analytics).toHaveBeenLastCalledWith("30d", expect.anything());
});

it("reports a failure and recovers on refresh", async () => {
  vi.mocked(api.analytics).mockRejectedValueOnce(new Error("The backend is waking up."));
  render(<AnalyticsView />);
  expect(await screen.findByText("The backend is waking up.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByRole("heading", { name: "Trades" })).toBeInTheDocument();
});

it("keeps unknown intervals apart from zero in the table", () => {
  render(<SeriesChart title="Volume" unit="XLM" kind="bar" bucketMs={HOUR} points={[{ timestamp: start, value: null }, { timestamp: start + HOUR, value: 0 }, { timestamp: start + 2 * HOUR, value: 5 }]} />);
  const cells = within(screen.getByRole("table", { hidden: true })).getAllByRole("cell", { hidden: true }).map((cell) => cell.textContent);
  expect(cells).toEqual(["Not recorded", "0", "5"]);
});

it("chooses round axis steps that contain the data", () => {
  expect(niceTicks(0, 4241968)).toEqual([0, 2_000_000, 4_000_000, 6_000_000]);
  for (const [low, high] of [[1.87, 1.92], [0, 1], [90, 100], [0.0001, 0.00023]]) {
    const ticks = niceTicks(low, high);
    expect(ticks[0]).toBeLessThanOrEqual(low);
    expect(ticks.at(-1)!).toBeGreaterThanOrEqual(high);
    expect(ticks.length).toBeLessThanOrEqual(7);
  }
  expect(niceTicks(5, 5)).toHaveLength(3);
  expect(niceTicks(0, 0)).toEqual([0, 1]);
});
