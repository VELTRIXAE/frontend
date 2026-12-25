import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SUPPORTED_ASSET = {
  symbol: "USDC",
  name: "USD Coin",
  issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  contractId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  decimals: 7,
};

const UNSUPPORTED_ASSET = {
  symbol: "USDC",
  name: "USD Coin (unsupported issuer)",
  issuer: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  contractId: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  decimals: 7,
};

async function mockTestnetServices(page: Page) {
  await page.route("**/api/aggregator/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const readiness = {
      network: "testnet", mainnetEnabled: false, custody: "none", submitsTransactions: false,
      checkedAt: Date.now(), networkVerified: true, ledger: 123,
      deployment: { status: "verified", code: null },
      liquidity: { status: "empty", pools: 0, fundedPools: 0, code: null },
      aggregator: { status: "not-deployed" }, quotesAvailable: false,
      swapPreparationAvailable: false, blockers: ["NO_POOLS", "AGGREGATOR_NOT_DEPLOYED"],
    };
    const supportedToken = {
      contract: SUPPORTED_ASSET.contractId, symbol: SUPPORTED_ASSET.symbol, name: SUPPORTED_ASSET.name,
      decimals: SUPPORTED_ASSET.decimals, verification: "onchain-metadata-only",
      asset: { code: SUPPORTED_ASSET.symbol, issuer: SUPPORTED_ASSET.issuer },
    };
    const body = path.endsWith("/readiness") ? readiness : path.endsWith("/tokens") ? { tokens: [supportedToken] } :
      { error: { code: "NOT_CONFIGURED", message: "Endpoint unavailable in this fixture." } };
    await route.fulfill({ status: path.endsWith("/readiness") || path.endsWith("/tokens") ? 200 : 503,
      contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.route("https://horizon-testnet.stellar.org/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.includes("/assets")) {
      const records = [SUPPORTED_ASSET, UNSUPPORTED_ASSET].map((asset) => ({
        asset_type: "credit_alphanum4",
        asset_code: asset.symbol,
        asset_issuer: asset.issuer,
        contract_id: asset.contractId,
        num_accounts: 10,
        amount: "1000.0000000",
      }));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ _embedded: { records }, _links: {} }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        core_latest_ledger: 123,
        history_latest_ledger: 123,
        network_passphrase: "Test SDF Network ; September 2015",
      }),
    });
  });
}

async function openSwap(page: Page) {
  await page.goto("/app/swap");
  await expect(page).toHaveURL(/\/app\/swap$/);
  // The "You pay" asset trigger. It shows the preselected token rather than "Select asset".
  const trigger = page.locator(".asset-picker > .token-select").first();
  // The token arrives after hydration, so keyboard input is handled from here on.
  await expect(trigger).toContainText(SUPPORTED_ASSET.symbol);
  return trigger;
}

async function expectDropdownInViewport(page: Page) {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const dialog = page.getByRole("dialog").first();
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  if (!box || !viewport) return;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
}

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "critical" || violation.impact === "serious",
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await mockTestnetServices(page);
});

test("navigates from the landing page into the application", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("verifiable receipts");
  await expect(page.getByRole("link", { name: "View example receipt" })).toHaveAttribute("href", /\/app\/transactions\/receipt\?hash=[a-f0-9]{64}$/);
  await page.getByRole("link", { name: "Open Testnet swap", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/swap$/);
  await expect(page.getByRole("heading", { name: "Swap", exact: true, level: 1 })).toBeVisible();
});

test("keeps Mainnet disabled and Testnet restrictions visible", async ({ page }) => {
  await page.goto("/app/settings");
  await expect(page.getByText("Testnet only", { exact: true })).toBeVisible();
  await expect(page.getByText("Stellar Testnet is the only supported network.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Testnet readiness" })).toBeVisible();
  await expect(page.getByText("The factory has no registered pools.")).toBeVisible();
  await expect(page.getByText("The swap aggregator has no verified deployment.")).toBeVisible();
});

test("navigates to swaps and blocks unverified contract writes", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("link", { name: /open swap/i }).click();
  await expect(page).toHaveURL(/\/app\/swap$/);
  const writeWarning = page.getByRole("alert").filter({ hasText: "Write actions disabled" });
  await expect(writeWarning).toBeVisible();
  await expect(writeWarning).toContainText("no deployed aggregator yet");
  await expect(page.getByText("Stellar Testnet verified", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Prepare swap", exact: true })).toHaveCount(0);
});

test("dashboard opens the wallet chooser and links to Testnet diagnostics", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Connect wallet" }).last().click();
  await expect(page.getByRole("menu", { name: "Available Stellar wallets" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.getByRole("link", { name: "View Testnet readiness" }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
});

test("pool details expand in place and retain the public Testnet explorer link", async ({ page }) => {
  await page.route("**/api/aggregator/pools", (route) => route.fulfill({
    json: {
      ledger: 123,
      observedAt: Date.now(),
      pools: [{
        id: UNSUPPORTED_ASSET.contractId,
        token0: SUPPORTED_ASSET.contractId,
        token1: UNSUPPORTED_ASSET.contractId,
        protocol: "constant-product", ledger: 123, observedAt: Date.now(),
        feeBps: 30, reserve0: "20000000", reserve1: "50000000",
      }],
    },
  }));
  await page.goto("/app/pools");
  const details = page.getByRole("button", { name: "Details for USDC / Unknown asset" });
  await details.click();
  await expect(page.getByText("USDC reserve")).toBeVisible();
  await expect(page.getByRole("link", { name: "View on Stellar Expert" })).toHaveAttribute("href", /stellar\.expert\/explorer\/testnet\/contract\//);
  await expect(page).toHaveURL(/\/app\/pools$/);
});

test("analytics charts recorded trades and leaves unknown periods blank", async ({ page }) => {
  const hour = 3_600_000;
  const from = Date.UTC(2026, 11, 19);
  const series = (metric: string, unit: string, values: (number | null)[], partial = false) => ({
    metric, unit, definition: `${metric} per interval`, partial, gaps: partial ? [{ from, to: from + 6 * hour }] : [],
    points: values.map((value, index) => ({ timestamp: from + index * 6 * hour, value })),
  });
  await page.route("**/api/aggregator/analytics?**", (route) => route.fulfill({
    json: {
      network: "testnet", window: "7d", from, to: from + 24 * hour, bucketMs: 6 * hour, indexedAt: from + 24 * hour, sourceLedger: 123,
      markets: [
        { id: "pool", label: "XLM / VTXTEST", venue: "VELTRIXAE pool", source: "Pool transfers", series: [series("volume", "XLM", [null, 0, 2, 1], true), series("price", "VTXTEST per XLM", [null, 90, 91, 89], true)] },
        { id: "dex", label: "XLM / USDC", venue: "Stellar DEX", source: "Horizon", series: [series("trades", "trades", [4, 0, 2, 9])] },
      ],
      unavailable: [],
    },
  }));
  await page.goto("/app/analytics");
  await expect(page.getByRole("heading", { name: "Volume" })).toBeVisible();
  await expect(page.getByText(/shaded part is older/)).toBeVisible();
  await page.getByText("Show volume as a table").click();
  await expect(page.getByRole("cell", { name: "Not recorded" }).first()).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.getByRole("button", { name: /XLM \/ USDC/ }).click();
  await expect(page.getByRole("heading", { name: "Trades" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("landing and application routes have no serious accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("asset dropdown opens via keyboard, focuses search and returns focus on Escape", async ({ page }) => {
  const trigger = await openSwap(page);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const search = page.getByRole("textbox", { name: "Search tokens" });
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Space");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("textbox", { name: "Search tokens" })).toBeFocused();
  await page.getByRole("button", { name: /close/i }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("asset dropdown selects a supported asset once and closes", async ({ page }) => {
  const trigger = await openSwap(page);
  await trigger.click();
  const dialog = page.getByRole("dialog").first();
  await expect(dialog).toBeVisible();
  const supported = dialog.getByRole("button", { name: new RegExp(SUPPORTED_ASSET.name) });
  await expect(supported).toBeEnabled();
  await supported.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toContainText(SUPPORTED_ASSET.symbol);
});

test("known Testnet assets can be selected while arbitrary issuers stay hidden", async ({ page }) => {
  const trigger = await openSwap(page);
  await trigger.click();
  const dialog = page.getByRole("dialog").first();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Aquarius/ })).toBeEnabled();

  const search = dialog.getByRole("textbox", { name: "Search tokens" });
  await search.fill(UNSUPPORTED_ASSET.issuer.slice(-5));
  await expect(dialog.getByText("No matching assets.")).toBeVisible();
  await search.clear();
  await dialog.getByRole("button", { name: /Aquarius/ }).click();
  await expect(trigger).toContainText("AQUA");
  await expect(page.locator(".swap-input .token-select").last()).toContainText("XLM");
  await page.route("https://horizon-testnet.stellar.org/paths/strict-send?**", async route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("source_asset_code")).toBe("AQUA");
    expect(query.get("destination_assets")).toBe("native");
    await route.fulfill({ json: { _embedded: { records: [{
      source_asset_type: "credit_alphanum4", source_asset_code: "AQUA",
      source_asset_issuer: query.get("source_asset_issuer"),
      source_amount: "0.1", destination_asset_type: "native", destination_amount: "0.05", path: [],
    }] } } });
  });
  await page.getByRole("textbox", { name: "Sell amount" }).fill("0.1");
  await expect(page.getByRole("textbox", { name: "Estimated buy amount" })).toHaveValue("0.05");
  await expect(page.locator(".route-card").getByText("Stellar DEX", { exact: true })).toBeVisible();
});

for (const viewport of [
  { name: "mobile-375", width: 375, height: 667 },
  { name: "desktop", width: 1280, height: 800 },
]) {
  test(`asset dropdown stays in viewport and scrolls at ${viewport.name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const trigger = await openSwap(page);
    await trigger.click();
    await expectDropdownInViewport(page);
    // The dialog itself is the scroll container for the asset list.
    const list = page.getByRole("dialog").first();
    await expect(list).toBeVisible();
    const overflow = await list.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    if (overflow) {
      await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const scrolled = await list.evaluate((el) => el.scrollTop > 0);
      expect(scrolled).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath(`asset-dropdown-${viewport.name}.png`), fullPage: false });
    await expectNoSeriousViolations(page);
  });
}
