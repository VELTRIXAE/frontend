# VELTRIXAE Frontend

[![Frontend CI](https://github.com/VELTRIXAE/frontend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/frontend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

VELTRIXAE is a non-custodial Stellar Testnet trading interface with shareable swap receipts. Before signing, users can review fees and the minimum output. After confirmation, anyone with the receipt link can compare the signed limits with the on-chain settlement. [Open the Testnet app](https://veltrixae.com) · [View the example receipt](https://veltrixae.com/app/transactions/receipt?hash=d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3)

## What this repo is

This is the web interface for VELTRIXAE, one of three repositories:

- **[Contract](https://github.com/VELTRIXAE/Contract)**: the Soroban route forwarder for Stellar Testnet.
- **[Aggregator-and-Backend](https://github.com/VELTRIXAE/Aggregator-and-Backend)**: the service that indexes those contracts and serves tokens, pools, markets, quotes and unsigned swap preparation over `/api/v1`. It never holds keys or receives signed transactions.
- **frontend** (this repo): a Next.js app that reads from the backend through a same-origin `/api/aggregator/*` proxy, reads balances from Horizon, asks Freighter to sign, and submits signed transactions directly to Stellar RPC.

In short, the contracts hold the on-chain logic, the backend turns chain state into quotes, and the frontend lets a user review and sign. Funds and keys stay with the user's wallet.

## Interface screenshots

Screenshots from the [deployed Stellar Testnet app](https://veltrixae.com).

### Desktop dashboard

![VELTRIXAE desktop dashboard showing the Testnet ledger, wallet controls, and network status](docs/mockups/veltrixae-desktop.png)

### Mobile swap

<img src="docs/mockups/veltrixae-mobile.png" width="390" alt="VELTRIXAE mobile swap form with asset selectors, wallet connection, and Testnet readiness status">

## Current status

| Feature | Status |
| --- | --- |
| Freighter connect, network detection, address, and signing | Verified on the hosted Testnet app |
| Horizon balances, recent transactions, and network health | Implemented with validated live Testnet reads |
| Backend tokens, pools, markets, quotes, preparation, and status | Integrated against the published `/api/v1` contract |
| Swap execution | Confirmed on Stellar Testnet, including the pre-signing review and recovery after a lost submission response |
| Pool and market discovery | Requires a verified Testnet AMM |
| Market and asset explorer | Searchable by code, issuer, and contract ID; duplicate codes disambiguated by issuer/contract; verification badges link to provenance |
| Trading pairs, pools, liquidity, and issuer details | Requires verified snapshots |
| Historical charts | Shown only when supported data exists; unsupported metrics render an explicit unavailable state |
| Indexed protocol analytics | UI/schema support exists; historical series remain unavailable because the backend exposes only an overview |
| Add/remove liquidity | Unavailable; no supported preparation API |
| Portfolio quantities | Available from Horizon |
| USD prices, LP positions, history, volume, and TVL | Unavailable without verified providers/indexers |
| End-to-end, responsive, and accessibility tests | Playwright with deterministic wallet/API fixtures; Chromium desktop and mobile projects; critical accessibility violations fail CI |
| Observability | Privacy-conscious error monitoring and web-vitals reporting; frontend errors correlated with backend request identifiers |
| Mainnet policy | Hosted trading uses Testnet. Isolated Mainnet builds provide read-only diagnostics. |

The December 12, 2026 run confirmed a Freighter-signed swap from the hosted app and recovered its receipt after a reload. See the [receipt, fees, and recovery results](docs/WALLET_INTEGRATION.md#live-site-results), the [December 14 storage extension and fresh swap](docs/WALLET_INTEGRATION.md#december-14-testnet-maintenance-and-swap), and [live backend readiness](https://veltrixae.com/api/aggregator/readiness).

## Development

Requires Node.js 22+ and pnpm 12.16.1.

```bash
cp .env.example .env.local
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:3000>.

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Recommended | Canonical frontend URL |
| `VELTRIXAE_API_URL` | For hosted backend data | Server-side backend origin; the same-origin `/api/aggregator/*` proxy forwards to `/api/v1/*`. Development defaults to `http://127.0.0.1:3100` |
| `NEXORA_TESTNET_API_URL` | Optional for the official Vercel project | Overrides its default Nexora Railway Testnet backend |
| `NEXT_PUBLIC_VELTRIXAE_API_URL` | Compatibility fallback | Older backend-origin setting; prefer the server-side variable |
| `NEXT_PUBLIC_STELLAR_RPC_URL` | Optional | Defaults to Stellar Testnet RPC |
| `NEXT_PUBLIC_STELLAR_HORIZON_URL` | Optional | Defaults to Testnet Horizon |

Never provide private keys or recovery phrases. All wallet authorization stays in Freighter. Signed envelopes are submitted directly to Stellar RPC, never to the VELTRIXAE backend.

## Verification

```bash
pnpm lint
pnpm typecheck
pnpm test:coverage
pnpm test:e2e
pnpm build
```

Wallet and backend tests are mocked unless explicitly documented as live. Playwright end-to-end, responsive, and accessibility suites run in CI against deterministic wallet and API fixtures without real funds or private keys. See [testing](docs/TESTING.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Frontend setup](docs/FRONTEND_SETUP.md)
- [Wallet integration](docs/WALLET_INTEGRATION.md)
- [Verify a Stellar Testnet swap receipt from another app](docs/RECEIPT_INTEGRATION.md)
- [Backend integration](docs/BACKEND_INTEGRATION.md)
- [Testing](docs/TESTING.md)
- [Mainnet preparation](docs/MAINNET_PREPARATION.md)
- [Contributing](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security](SECURITY.md)

## Deployment

For Vercel, import the repository, use Node.js 22 and the pinned pnpm version, set `VELTRIXAE_API_URL` to the reachable HTTPS backend origin and `NEXT_PUBLIC_APP_URL` to the frontend URL, and deploy. The official VELTRIXAE Vercel project uses the Nexora Railway Testnet service by default. Browser API requests use the same-origin proxy, so the backend port need not be publicly forwarded when both processes run in the same Codespace.

Mainnet trading remains disabled. The separate Mainnet profile serves read-only diagnostics and cannot load the Testnet trading configuration. See the [Mainnet preparation guide](docs/MAINNET_PREPARATION.md). Executable Testnet trading must be demonstrated through backend readiness, verified contract identifiers, wallet review, independent simulation, direct RPC submission and finality. Mock wallet tests are not live integration evidence. Liquidity management and additional wallet integrations must remain labeled unavailable or unverified until their respective flows have evidence.

Operational readiness requires the release, rollback, incident, and environment-validation checklists. Telemetry must never include wallet secrets, signed XDR, or sensitive account data. Health and configuration failures are observable, and frontend errors are correlated with backend request identifiers.

Licensed under the [MIT License](LICENSE).
