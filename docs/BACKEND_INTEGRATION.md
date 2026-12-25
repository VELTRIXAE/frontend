# Backend integration

Configure the server-side backend origin with `VELTRIXAE_API_URL`. The client calls the documented `/api/v1` endpoints for tokens, pools, markets, quotes, swap preparation, transaction status, network status, and overview analytics.

Amounts are integer base-unit strings; timestamps are Unix milliseconds. Token labels are contract metadata and are displayed as metadata, not issuer endorsements. Missing prices and history remain unavailable.

Requests time out after 12 seconds. Obsolete quote requests are aborted. Safe reads can retry transient server/network failures once; POST requests are not retried. Backend `{error:{code,message}}` envelopes are preserved in `ApiError`.

The API never receives signed envelopes. The frontend checks the prepared invocation against the accepted quote and configured Testnet swap contract, independently simulates it, asks Freighter to sign, and submits directly to Stellar RPC. A confirmed swap requires a successful transaction lookup.

## Testnet replacement rehearsal

Start the backend with the [replacement manifest](https://github.com/VELTRIXAE/Aggregator-and-Backend/blob/chore/remove-legacy-amm/config/testnet-replacement.json) and verify its deployment first. Set the swap registry entry to the forwarder and the factory and router entries to the single-pair AMM. Use the deployment ledgers and revision from the [deployment evidence](https://github.com/VELTRIXAE/Aggregator-and-Backend/blob/chore/remove-legacy-amm/docs/evidence/replacement-amm-testnet.json). The variable names are in [the environment example](../.env.example).

Connect an active Freighter wallet on Testnet. A classic Stellar account receiving VTXTEST needs a trustline to the issuer listed in the replacement manifest. After approval, verify the transaction succeeded and save its explorer link.

## Request-ID correlation

Every backend response must include an `X-Request-Id` header (and echo the same value in the `{error:{code,message,requestId}}` envelope on failures). The frontend captures this identifier and attaches it to client-side error reports so a frontend error can be traced to the originating backend request. Backend services must propagate the inbound `X-Request-Id` through internal calls and logs; if a request arrives without one, the backend generates a fresh identifier and returns it. Telemetry must never include wallet addresses, signed XDR, or other sensitive account data — only the request identifier and non-sensitive context.

## Asset explorer API

The asset explorer consumes versioned asset and pair endpoints. Responses are versioned via an explicit `schemaVersion` field; clients reject unknown major versions rather than guessing.

- `GET /api/v1/assets?q=<query>&limit=&cursor=` — search by asset code, issuer account, or contract ID. Duplicate codes are returned as distinct records keyed by `(code, issuer)` or contract ID; the client must never merge records that share a code but differ by issuer or contract.
- `GET /api/v1/assets/{assetKey}` — asset detail including issuer details, verification provenance, and supported trading pairs.
- `GET /api/v1/assets/{assetKey}/pairs` — trading pairs and available pools with liquidity where indexed.

Each asset record includes a `verification` object: `{ status: "verified" | "unverified" | "unknown", provenanceUrl, verifiedAt }`. Verification badges link to `provenanceUrl`; when provenance is absent the badge renders an explicit unknown state rather than implying verification. Historical charts are rendered only when the response includes a supported history series; otherwise the UI shows an unavailable state. Search and detail routes must remain keyboard and screen-reader accessible (labelled inputs, focus management, and announced result counts).

## Analytics API

`GET /api/v1/analytics?window=24h|7d|30d` returns one entry per market. Each has `volume`, `trades` and `price` series, and pools also have `liquidity`.

- `unit` and `definition` describe each series and are shown with its chart.
- `points` holds `{ timestamp, value }`. A `null` value means the interval is unknown. It is drawn as a gap, never as zero.
- `partial` and `gaps` mark the part of a window that Stellar RPC no longer keeps.
- `unavailable` lists markets that could not be read. The others still load.
- `sourceLedger` and `indexedAt` give the freshness shown under the charts.

`GET /api/v1/positions/{account}` returns pool shares and the amounts they redeem for.

## Archived contracts

Readiness lists archived contracts in `archivedContracts` and turns off swap preparation. `components/app/contract-wake.tsx` builds a `restoreFootprint` transaction and then an `extendFootprintTtl` transaction for the verified contracts. Both are simulated, limited to 100 test XLM (extending by 2,000,000 ledgers costs about 50), signed in the wallet and compared with the reviewed hash before submission.

## Published contract

The versioned backend contract is published as machine-readable OpenAPI documentation at `/api/v1/openapi.json` (served from the backend origin). It is the single source of truth for every endpoint used by `lib/api/client.ts`:

- **Assets** — `GET /api/v1/tokens`, `GET /api/v1/tokens/{id}`
- **Pools** — `GET /api/v1/pools`, `GET /api/v1/pools/{id}`
- **Markets** — `GET /api/v1/markets`
- **Positions** — `GET /api/v1/positions/{account}`
- **Analytics** — `GET /api/v1/analytics`, `GET /api/v1/analytics/overview`
- **Quote** — `POST /api/v1/quote`
- **Build** — `POST /api/v1/swap/prepare`
- **Submit** — `GET /api/v1/transactions/{hash}`
- **Network** — `GET /api/v1/network/status`

Every endpoint listed above is documented in the OpenAPI contract and available on Testnet. Contract fixtures under `contracts/fixtures/` validate against the frontend Zod schemas; invalid responses fail the contract tests.

## Authentication

Public read endpoints (assets, pools, markets, portfolio, analytics, network status, transaction status) require no credentials. Write endpoints (`POST /api/v1/quote`, `POST /api/v1/swap/prepare`) accept an optional bearer token via `Authorization: Bearer <token>`; when the backend enforces authentication, unauthenticated requests receive `401` with the standard error envelope.

## Pagination

List endpoints (`tokens`, `pools`, `markets`) accept `limit` (default `20`, max `100`) and `cursor` query parameters and return a `nextCursor` field (`null` when exhausted). Cursors are opaque strings; clients must not parse them.

## Error envelopes

All non-2xx responses use the envelope `{ "error": { "code": string, "message": string, "requestId": string } }`. The frontend preserves this envelope in `ApiError`. `code` is a stable machine-readable identifier; `message` is human-readable and may change.

## Rate limits

The backend enforces per-client rate limits and returns `429` with `Retry-After` (seconds) and the standard error envelope when exceeded. Clients should honor `Retry-After` and avoid retrying write requests.

## Request identifiers

Clients may send an `X-Request-Id` header; the backend echoes it (or generates one) in the `X-Request-Id` response header and in the error envelope's `requestId` field for correlation.

## No fabricated data

No frontend fallback fabricates missing financial data. When the backend omits prices, history, or other financial fields, the frontend surfaces them as unavailable rather than substituting synthetic values.
