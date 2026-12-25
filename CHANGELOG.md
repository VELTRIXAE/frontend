# Changelog

All notable changes are documented here. The project follows Keep a Changelog conventions before its first tagged release.

## Unreleased

### Changed

- Analytics now charts volume, trades, price and liquidity from the new `/analytics` endpoint, with unknown periods left blank.
- Portfolio values holdings in Testnet USDC at Stellar DEX prices and shows pool positions. Markets shows readable prices, reserves and issuers.
- Archived Testnet contracts can be restored and kept alive from Swap or Settings with a connected wallet.
- Redesigned the landing page and app around the swap receipt: a WebGL receipt that prints in the hero, an interactive signed-minimum demo, banknote-style engraving, and one shared palette. All example figures come from a confirmed Testnet swap.
- Aligned the frontend with the published `/api/v1` backend contract.
- Added exact integer base-unit conversion and abortable, stale-safe quotes.
- Made pools, markets, portfolio, and analytics truthful about their verified data sources and unavailable data.
- Guarded swap signing behind executable, fresh, simulated prepared transactions and direct Stellar RPC submission.
- Improved mobile navigation semantics, wallet refresh behavior, and token-dialog keyboard handling.

### Fixed

- Swaps that move the pool price by more than 5% now show a warning and need a ticked confirmation, and are stopped if the rate gets worse while the swap is prepared.
- Raised the contract renewal fee limit to 100 test XLM. The old limit of 20 stopped the second approval, because about 115 days of storage costs roughly 50.
- Kept the result of waking the contracts on screen in Swap while readiness reloads.
- Swap now offers to add a missing token to the connected wallet instead of failing in simulation.

- Raised `axios` to 1.23.0 to resolve GHSA-6746-99mh-37fc and GHSA-26pv-57r2-4g6r.
- Repaired the duplicate `pnpm-lock.yaml` keys that came back with #128, and grouped npm updates into one pull request to prevent it.
- Repaired `pnpm-lock.yaml` entries left duplicated by conflicting dependency merges, which broke frozen installs in CI.
- Raised the `minimatch` override to 11.0.10 to resolve GHSA-cf2h-pxjq-68xw and GHSA-c859-jr93-m5j4 in development tooling.
- Kept the asset dropdown inside the viewport by opening it upward when space below the trigger is short.
- Realigned token-selector unit and Playwright tests with the component's real roles, API result shape and token fixtures.

### Documentation

- Added audit, architecture, setup, wallet, backend, testing, contribution, security, attribution, and status documentation.
- Added a code of conduct, CODEOWNERS, and pull request and issue templates; expanded the contributing guide.
- Moved the dated frontend audit to `docs/internal/`.
