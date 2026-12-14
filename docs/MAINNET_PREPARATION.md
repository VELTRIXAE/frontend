# Mainnet preparation

The hosted app and its wallet flow operate on Stellar Testnet. A separate Mainnet profile provides read-only diagnostics and uses the same verification as the endpoint preflight. It checks both services against the known Stellar Mainnet network passphrase and reports the latest ledgers each provides. It runs separately from the application with no wallet, deployment account, build flag, or signing key.

## Verify candidate endpoints

Use Node.js 22.6 or later and the installed project dependencies. Supply both HTTPS endpoints explicitly in the shell running the command. For example, this pair can be used to check connectivity and network identity against public providers.

```sh
MAINNET_RPC_URL=https://mainnet.sorobanrpc.com \
MAINNET_HORIZON_URL=https://horizon.stellar.org/ \
pnpm mainnet:preflight
```

The command calls RPC `getNetwork` and Horizon's root endpoint to verify their network identities, then calls RPC `getLatestLedger`. A wrong passphrase, transport failure, or malformed response produces a nonzero exit code. The output reports the RPC protocol version and the difference between the two services' ledger observations. The requests happen at slightly different times, so use repeated observations when evaluating provider lag. [Stellar RPC `getNetwork`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getNetwork) · [Stellar provider examples](https://developers.stellar.org/docs/data/indexers/build-your-own/processors/token-transfer-processor/examples)

A successful preflight verifies endpoint identity and connectivity. Each release still needs its own deployment and authorization evidence.

## Run an isolated Mainnet diagnostics build

Start the backend with `STELLAR_NETWORK=mainnet` and its separate `MAINNET_RPC_URL`. Keep Testnet manifests out of that process. In a clean frontend environment, set these values before building and keep them set when starting the server.

```sh
export NEXT_PUBLIC_STELLAR_NETWORK=mainnet
export MAINNET_RPC_URL=https://mainnet.sorobanrpc.com
export MAINNET_HORIZON_URL=https://horizon.stellar.org/
export MAINNET_API_URL=http://127.0.0.1:3101
pnpm build
pnpm start
```

Open **/app** to see the verified RPC, Horizon, and backend ledger heights. The frontend checks all three independently. A mismatched or unavailable endpoint leaves the diagnostics unverified. The Mainnet profile renders no wallet or trading controls and its proxy refuses trading requests. The hosted Vercel build explicitly selects Testnet in `vercel.json`.

The [receipt CLI](RECEIPT_INTEGRATION.md#read-a-stellar-dex-receipt-on-mainnet) can also verify existing Stellar DEX path payments using Mainnet Horizon. This is a read-only path separate from the hosted trading UI and contract deployment.

## Work required before a release

1. Extend the read-only Mainnet profiles to audited trading. Check that wallet, RPC, Horizon, quote, contract registry, and receipt network agree. Key pending transactions and explorer URLs by network. Test mixed-network rejection alongside the existing Testnet flow.
2. Verify the intended release WASM artifacts and their reproducible hashes. Complete the independent Soroban audit, remediation retest, and written licensing review for that release.
3. Record the approved signer, deployment and upgrade authorities or immutable release policy, incident roles, and liquidity custody. Confirm the funded Mainnet account and launch authorization before any on-chain operation.
4. Prepare deployment verification, monitoring, and rollback procedures. Enable trading only after reviewing deployment receipts, contract IDs and hashes, network configuration, and a controlled Mainnet smoke test.

The [December 14 Testnet maintenance and swap](WALLET_INTEGRATION.md#december-14-testnet-maintenance-and-swap) provides baseline evidence for fee safety and receipt verification on Testnet.
