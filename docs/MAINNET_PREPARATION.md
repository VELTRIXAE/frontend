# Mainnet preparation

The deployed app and its wallet flow operate on Stellar Testnet. The first Mainnet task is a read-only preflight for candidate Stellar RPC and Horizon endpoints. It checks both services against the known Stellar Mainnet network passphrase and reports the latest ledgers each provides. It runs separately from the application with no wallet, deployment account, build flag, or signing key.

## Verify candidate endpoints

Use Node.js 22.6 or later and the installed project dependencies. Supply both HTTPS endpoints explicitly in the shell running the command. For example, this pair can be used to check connectivity and network identity against public providers.

```sh
MAINNET_RPC_URL=https://mainnet.sorobanrpc.com \
MAINNET_HORIZON_URL=https://horizon.stellar.org/ \
pnpm mainnet:preflight
```

The command calls RPC `getNetwork` and Horizon's root endpoint to verify their network identities, then calls RPC `getLatestLedger`. A wrong passphrase, transport failure, or malformed response produces a nonzero exit code. The output reports the RPC protocol version and the difference between the two services' ledger observations. The requests happen at slightly different times, so use repeated observations when evaluating provider lag. [Stellar RPC `getNetwork`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getNetwork) · [Stellar provider examples](https://developers.stellar.org/docs/data/indexers/build-your-own/processors/token-transfer-processor/examples)

A successful preflight verifies endpoint identity and connectivity. Each release still needs its own deployment and authorization evidence.

## Work required before a release

1. Introduce explicit network profiles in the frontend and backend. Check that wallet, RPC, Horizon, quote, contract registry, and receipt network agree. Key pending transactions and explorer URLs by network. Test mixed-network rejection alongside the existing Testnet flow.
2. Verify the intended release WASM artifacts and their reproducible hashes. Complete the independent Soroban audit, remediation retest, and written licensing review for that release.
3. Record the approved signer, deployment and upgrade authorities or immutable release policy, incident roles, and liquidity custody. Confirm the funded Mainnet account and launch authorization before any on-chain operation.
4. Prepare deployment verification, monitoring, and rollback procedures. Enable trading only after reviewing deployment receipts, contract IDs and hashes, network configuration, and a controlled Mainnet smoke test.

The [December 14 Testnet maintenance and swap](WALLET_INTEGRATION.md#december-14-testnet-maintenance-and-swap) provides baseline evidence for fee safety and receipt verification on Testnet.
