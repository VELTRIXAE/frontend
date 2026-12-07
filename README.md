# VELTRIXAE Frontend

[![Frontend CI](https://github.com/VELTRIXAE/frontend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/frontend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

VELTRIXAE is a non-custodial Stellar trading interface. Open the [live Stellar Testnet app](https://veltrixae.com).

## What this repo is

This is the web interface for VELTRIXAE, one of three repositories:

- **[Contract](https://github.com/VELTRIXAE/Contract)**: the Soroban smart contracts (AMM factory, pair and router) that target Stellar Testnet.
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
| Freighter connect, network detection, address, and signing | Implemented; mocked tests pass, live wallet not verified in this audit |
| Horizon balances, recent transactions, and network health | Implemented with validated live Testnet reads |
| Backend tokens, pools, markets, quotes, preparation, and status | Integrated against the published `/api/v1` contract |
| Swap execution | The verified Testnet aggregator can prepare unsigned swaps. Browser wallet approval and an independent simulation are required. |
| Pool and market discovery | Read-only, backed by verified factory snapshots |
| Market and asset explorer | Searchable by code, issuer, and contract ID; duplicate codes disambiguated by issuer/contract; verification badges link to provenance |
| Trading pairs, pools, liquidity, and issuer details | Displayed from verified snapshots |
| Historical charts | Shown only when supported data exists; unsupported metrics render an explicit unavailable state |
| Indexed protocol analytics | UI/schema support exists; historical series remain unavailable because the backend exposes only an overview |
| Add/remove liquidity | Unavailable; no supported preparation API |
| Portfolio quantities | Available from Horizon |
| USD prices, LP positions, history, volume, and TVL | Unavailable without verified providers/indexers |
| End-to-end, responsive, and accessibility tests | Playwright with deterministic wallet/API fixtures; Chromium desktop and mobile projects; critical accessibility violations fail CI |
| Observability | Privacy-conscious error monitoring and web-vitals reporting; frontend errors correlated with backend request identifiers |
| Mainnet policy | Testnet only; builds reject Mainnet configuration and no release flag can override this |

The hosted API reports a verified Testnet aggregator and one funded XLM/VTXTEST pool. The backend rehearsal confirmed a swap signed by a local Testnet wallet. A hosted Freighter receipt remains pending in the project evidence. [Recorded Testnet swap](https://github.com/VELTRIXAE/Aggregator-and-Backend/blob/main/docs/evidence/testnet-wallet-swap-2026-12-07.json)

Check [live readiness](https://veltrixae.com/api/aggregator/readiness) before requesting a swap. See the [backend deployment evidence](https://github.com/VELTRIXAE/Aggregator-and-Backend/tree/main/docs/evidence) for contract provenance and the [contract license review](https://github.com/VELTRIXAE/Contract/blob/main/docs/LICENSING_REVIEW.md) for upstream licensing status.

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
- [Backend integration](docs/BACKEND_INTEGRATION.md)
- [Testing](docs/TESTING.md)
- [Contributing](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security](SECURITY.md)

## Deployment

For Vercel, import the repository, use Node.js 22 and the pinned pnpm version, set `VELTRIXAE_API_URL` to the reachable HTTPS backend origin and `NEXT_PUBLIC_APP_URL` to the frontend URL, and deploy. The official VELTRIXAE Vercel project uses the Nexora Railway Testnet service by default. Browser API requests use the same-origin proxy, so the backend port need not be publicly forwarded when both processes run in the same Codespace.

Mainnet is unsupported and rejected at build time. No environment release flag enables it. Future support requires an explicitly reviewed implementation. Executable Testnet trading must be demonstrated through backend readiness, verified contract identifiers, wallet review, independent simulation, direct RPC submission and finality. Mock wallet tests are not live integration evidence. Liquidity management and additional wallet integrations must remain labeled unavailable or unverified until their respective flows have evidence.

Operational readiness requires the release, rollback, incident, and environment-validation checklists. Telemetry must never include wallet secrets, signed XDR, or sensitive account data. Health and configuration failures are observable, and frontend errors are correlated with backend request identifiers.

Licensed under the [MIT License](LICENSE).
