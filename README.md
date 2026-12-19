# VELTRIXAE Frontend

[![Stellar Testnet](https://img.shields.io/badge/Stellar-Testnet-334155?logo=stellar&logoColor=white)](https://developers.stellar.org/docs/build/smart-contracts/overview)
[![Frontend CI](https://github.com/VELTRIXAE/frontend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/frontend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Review, sign, and verify Soroban swaps on Stellar Testnet.** The VELTRIXAE web app connects to Freighter, shows the transaction limits before signing, and makes the confirmed receipt shareable without a wallet.

[Open the Testnet app](https://veltrixae.com/app/swap) · [View the wallet-free swap receipt](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03) · [Reproduce the Testnet evidence](https://github.com/VELTRIXAE/Aggregator-and-Backend/blob/main/docs/STELLAR_EVIDENCE.md)

## DoraHacks Submission — VELTRIXAE Swap Receipt Verifier

For Stellar Hacks: Full Orbit, we built a shareable receipt page and a command-line verifier for wallet teams, explorers, and support teams. Given a transaction hash, they can compare the signed trade limits with the actual settlement and network fee. The verifier reads Stellar Horizon directly and works without a wallet, API key, or VELTRIXAE backend.

The existing VELTRIXAE Testnet exchange supplies the Soroban swap venue. During the submission window we added [shareable receipts (#99)](https://github.com/VELTRIXAE/frontend/pull/99), [a portable Node.js verifier (#102)](https://github.com/VELTRIXAE/frontend/pull/102), and [support for exact-output Soroban swaps and self-directed Stellar DEX strict-send and strict-receive path payments (#104)](https://github.com/VELTRIXAE/frontend/pull/104).

### Verify two Testnet receipts

| Testnet swap | Signed terms | Actual settlement | Network fee |
| --- | --- | --- | --- |
| VELTRIXAE Soroban exact output ([receipt](https://veltrixae.com/app/transactions/receipt?hash=19acb3b8bb7956aa35d58eb9940e26e43d2f191abb57b8212e630473c84e20bf) · [ledger transaction](https://stellar.expert/explorer/testnet/tx/19acb3b8bb7956aa35d58eb9940e26e43d2f191abb57b8212e630473c84e20bf)) | Spend up to 0.010892 XLM for exactly 1 VTXTEST | 0.0108378 XLM → 1 VTXTEST | 0.0015543 XLM |
| Stellar DEX strict receive ([receipt](https://veltrixae.com/app/transactions/receipt?hash=a4372a9db939da7b5bfc9f301a9c851e61d6ce7e9e19a46d392883e001c957d5) · [ledger transaction](https://stellar.expert/explorer/testnet/tx/a4372a9db939da7b5bfc9f301a9c851e61d6ce7e9e19a46d392883e001c957d5)) | Spend up to 0.0084956 XLM for exactly 0.01 USDC | 0.0042478 XLM → 0.01 USDC | 0.00001 XLM |

The December 12 Soroban transaction is historical Testnet evidence used to exercise the new exact-output verifier. The December 14 DEX transaction settled during the submission window. Settlement amounts exclude the network fee, which is shown separately.

From the repository root, use Node.js 22+ and pnpm 12.16.1 to run both checks directly against Testnet Horizon.

```sh
pnpm install --frozen-lockfile --ignore-scripts
node --experimental-strip-types examples/verify-swap-receipt.mjs 19acb3b8bb7956aa35d58eb9940e26e43d2f191abb57b8212e630473c84e20bf
node --experimental-strip-types examples/verify-swap-receipt.mjs a4372a9db939da7b5bfc9f301a9c851e61d6ce7e9e19a46d392883e001c957d5
```

Both runs should exit with code `0` and return `status: "ready"` with `receipt.success: true`. The JSON expresses amounts in seven-decimal base units. See the [receipt integration guide](docs/RECEIPT_INTEGRATION.md) for field definitions and supported operations. Verification uses retained Horizon records, which may disappear after a Testnet reset.

## Cross-venue Testnet swap results

On December 19, 2026, the backend regression runner signed and confirmed six swaps on Stellar Testnet. The frontend receipt verifier supports the VELTRIXAE and Stellar DEX operations in the table. Aquarius is covered by the backend runner. Use the [receipt integration guide](docs/RECEIPT_INTEGRATION.md) to replay the supported receipts without a wallet.

| Venue | Exact-input settlement and receipt | Exact-output settlement and receipt |
| --- | --- | --- |
| VELTRIXAE | [0.05 XLM → 4.5634779 VTXTEST](https://stellar.expert/explorer/testnet/tx/06fee8cd0a9fdc7632bdc6a590d63d74c55eef97ca4f7ea360f1ba8296c6caac) | [0.0110207 XLM → 1 VTXTEST](https://stellar.expert/explorer/testnet/tx/c7afa62d99d373fbbee1b2885041ed2ac13dfa1339bcc808766a5764fe484317) |
| Stellar DEX | [0.1 XLM → 0.2220805 USDC](https://stellar.expert/explorer/testnet/tx/5b8080c101ac007ba8a1d1976a7096c326caddee969ff32543d14064fb30c1cb) | [0.0045029 XLM → 0.01 USDC](https://stellar.expert/explorer/testnet/tx/1272d9ccad11441bf575a30c508518fb7f4bf9c158ea6ef2e6f604e2dd4dcf01) |
| Aquarius | [0.1 XLM → 289.6147822 AQUA](https://stellar.expert/explorer/testnet/tx/b2a96d1f7fb17962eb9dcfdd430cfca9d81ede83b9c143bd5260482965413197) | [0.0000333 XLM → 0.1 AQUA](https://stellar.expert/explorer/testnet/tx/61d0a129f72133a5b30a52d79dbb068aba58fb4743b009a0d293d1f149cb5a65) |

At the expiry boundary, the runner blocked all three stale quotes before signing or submission. The [regression report](https://github.com/VELTRIXAE/Aggregator-and-Backend/blob/main/docs/TESTNET_SWAP_REGRESSION.md) lists each signed limit and charged network fee, with reproduction commands and [machine-readable evidence](https://github.com/VELTRIXAE/Aggregator-and-Backend/blob/main/docs/evidence/testnet-swap-regression-2026-12-19.json).

## What VELTRIXAE adds to Stellar

- **Review before signing.** The app displays the estimated network fee, minimum received, and quote expiry before opening Freighter. Pending recovery checks the original transaction hash before allowing another submission. [Wallet flow](docs/WALLET_INTEGRATION.md)
- **Wallet-free settlement receipts.** Anyone with the link can compare the signed minimum and fee limit with the settled output and ledger fee. The Node.js example reads Stellar Testnet Horizon directly. [Receipt integration](docs/RECEIPT_INTEGRATION.md)
- **Live Testnet evidence.** The December 14 Freighter swap at ledger **6,247,897** settled **0.9179391 VTXTEST** for **0.01 XLM** and charged **0.010815 XLM** in network fees. [Live swap and recovery](docs/WALLET_INTEGRATION.md#december-14-testnet-maintenance-and-swap) · [Deployed contract evidence](https://github.com/VELTRIXAE/Contract/blob/main/docs/TESTNET_EVIDENCE.md) · [Live API readiness](https://veltrixae.com/api/aggregator/readiness)

## How the repos fit together

- The [Contract repo](https://github.com/VELTRIXAE/Contract) contains the Soroban AMM and Testnet swap forwarder.
- The [Aggregator and Backend repo](https://github.com/VELTRIXAE/Aggregator-and-Backend) verifies the contracts and serves quotes, pools, and unsigned swap preparation.
- This Next.js app reads the backend through a same-origin proxy and account balances through Horizon. Freighter signs the transaction, and the app submits it directly to Stellar RPC.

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

The [December 12 live run](docs/WALLET_INTEGRATION.md#live-site-results) records the pre-signing review, fee, and recovery after a reload.

## Run the frontend locally

Requires Node.js 22+ and pnpm 12.16.1.

```bash
cp .env.example .env.local
pnpm install --frozen-lockfile --ignore-scripts
pnpm dev
```

Open <http://localhost:3000>. To run the frontend and backend together, set `VELTRIXAE_API_URL` to the backend origin in `.env.local`. See the [Backend quick start](https://github.com/VELTRIXAE/Aggregator-and-Backend#run-the-api-locally).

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
