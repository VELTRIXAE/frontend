# Changelog

All notable changes are documented here. The project follows Keep a Changelog conventions before its first tagged release.

## Unreleased

### Changed

- Aligned the frontend with the published `/api/v1` backend contract.
- Added exact integer base-unit conversion and abortable, stale-safe quotes.
- Made pools, markets, portfolio, and analytics truthful about their verified data sources and unavailable data.
- Guarded swap signing behind executable, fresh, simulated prepared transactions and direct Stellar RPC submission.
- Improved mobile navigation semantics, wallet refresh behavior, and token-dialog keyboard handling.

### Fixed

- Repaired `pnpm-lock.yaml` entries left duplicated by conflicting dependency merges, which broke frozen installs in CI.
- Raised the `minimatch` override to 11.0.10 to resolve GHSA-cf2h-pxjq-68xw and GHSA-c859-jr93-m5j4 in development tooling.
- Kept the asset dropdown inside the viewport by opening it upward when space below the trigger is short.
- Realigned token-selector unit and Playwright tests with the component's real roles, API result shape and token fixtures.

### Documentation

- Added audit, architecture, setup, wallet, backend, testing, contribution, security, attribution, and status documentation.
- Added a code of conduct, CODEOWNERS, and pull request and issue templates; expanded the contributing guide.
- Moved the dated frontend audit to `docs/internal/`.
