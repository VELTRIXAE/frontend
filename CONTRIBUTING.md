# Contributing

Thanks for helping build VELTRIXAE. This repository is the Next.js web interface; the contracts live in [VELTRIXAE/Contract](https://github.com/VELTRIXAE/Contract) and the API in [VELTRIXAE/Aggregator-and-Backend](https://github.com/VELTRIXAE/Aggregator-and-Backend). Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Ground rules

- The app is **Stellar Testnet only**. Do not add Mainnet endpoints, flags or contract IDs; the build rejects them.
- Preserve the non-custodial boundary: never request, store or log private keys or recovery phrases, and never send signed envelopes to the backend.
- Do not add production-looking fabricated financial data. Missing data must render an explicit unavailable state, never zero.
- New API data must be runtime-validated with the Zod schemas in `lib/api`.
- Never commit secrets, funded test accounts or unreviewed contract identifiers.

## Setup

Requirements: Node.js 22+ and pnpm 12.16.1 (the version pinned in `package.json`). With Corepack:

```bash
corepack enable
corepack prepare pnpm@12.16.1 --activate
cp .env.example .env.local
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:3000>. The dev container in `.devcontainer/` installs the same toolchain.

This project uses Next.js 16, whose APIs and conventions differ from older versions. When in doubt, check the documentation bundled with the installed version in `node_modules/next/dist/docs/` and heed deprecation notices.

## Running against a backend

The browser calls the same-origin `/api/aggregator/*` proxy, which forwards to the backend's `/api/v1/*`.

- **Local backend:** in a checkout of [Aggregator-and-Backend](https://github.com/VELTRIXAE/Aggregator-and-Backend), run `PORT=3100 npm run dev`. The frontend uses `http://127.0.0.1:3100` by default in development.
- **Hosted backend:** set `VELTRIXAE_API_URL` in `.env.local` to the backend origin (without `/api/v1`) and restart `pnpm dev`.

See [Frontend setup](docs/FRONTEND_SETUP.md) and [Backend integration](docs/BACKEND_INTEGRATION.md) for details.

## Running against the mock fixtures

You do not need a backend or wallet to work on most UI. Without a reachable backend, data views show their explicit unavailable state. For deterministic data, use the test fixtures:

- **Unit tests** (`tests/*.test.ts[x]`) mock the wallet, Horizon and API responses with Vitest.
- **Playwright** (`tests/e2e/`) intercepts `/api/aggregator/**` and Testnet Horizon with fixed fixtures. `pnpm test:e2e:ui` lets you step through those journeys and inspect the app in that state.

No fixture uses real funds or keys. See [Testing](docs/TESTING.md).

## Freighter Testnet setup

Only needed when you work on wallet flows.

1. Install the [Freighter](https://www.freighter.app/) browser extension and create a wallet used only for testing.
2. In Freighter settings, switch the network to **Testnet**.
3. Fund the account with Friendbot: `https://friendbot.stellar.org/?addr=<YOUR_G_ADDRESS>`.
4. Open the app, connect Freighter, and confirm it detects Testnet. A wrong network must show an error.

Never share the secret key or recovery phrase, including in issues, screenshots or test fixtures. Mocked tests are not live verification; record live Testnet evidence separately as described in [Testing](docs/TESTING.md#live-freighter-testnet-validation).

## Checks

Run these before opening a pull request. CI runs the same commands.

```bash
pnpm lint            # ESLint, zero warnings allowed
pnpm typecheck       # strict TypeScript
pnpm test            # Vitest unit tests (pnpm test:coverage for the coverage gate)
pnpm build           # production build
pnpm exec playwright install --with-deps chromium   # once
pnpm test:e2e        # Playwright: desktop and mobile, axe and responsive checks
```

`pnpm check` runs lint, typecheck and unit tests together. Add or update tests for any behavior change.

## Picking up an issue

- Comment on the issue, or apply in the [Drips Wave app](https://www.drips.network/wave/stellar) if it carries the `Stellar Wave` label. Please wait to be assigned before you start.
- Work through the acceptance criteria. If one looks wrong or unclear, ask on the issue first.
- Open a draft pull request early if you want feedback, and mark it ready when the checks pass.
- If you can no longer finish, say so on the issue so someone else can take it.
- You may use AI tools, but you must understand, test and be able to explain every line you submit.

## Pull requests

- Branch from `main` and keep each pull request focused on one change.
- Use a conventional title such as `feat:`, `fix:`, `docs:`, `test:` or `chore:`.
- Link the issue it resolves in the description with `Closes #N` (one line per issue) so it closes on merge.
- Fill in the pull request template, including what you tested and whether anything was verified live on Testnet.
- Include screenshots for visual changes, at desktop and 375px mobile widths.
- All CI checks must pass and a code owner must approve before merging.
- Update documentation and `CHANGELOG.md` when behavior changes.

Report security problems privately as described in [SECURITY.md](SECURITY.md), not in a public issue.
