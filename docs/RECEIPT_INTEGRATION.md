# Verify a Stellar Testnet swap receipt

Wallets, explorers, and support tools can take a VELTRIXAE transaction hash and show the signed trade limits next to the actual settlement. The example runs on Node.js, reads Stellar Horizon directly, and shares its verifier with the [wallet-free receipt page](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03). It needs no wallet, VELTRIXAE API, credentials, or local app server.

## Run a known Testnet receipt

From a frontend checkout with Node.js 22+ and the repository's pinned pnpm version:

```sh
pnpm install --frozen-lockfile --ignore-scripts
node --experimental-strip-types examples/verify-swap-receipt.mjs \
  58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03
```

For this swap, expect version `1`, network `testnet`, and status `ready` with `receipt.success: true`. The signed input is `100000` (0.01 XLM), the signed minimum output is `9133494` (0.9133494 VTXTEST), the settled output is `9179391` (0.9179391 VTXTEST), and the network fee is `108150` stroops (0.010815 XLM). Ledger `6247897` recorded the swap. Amounts and fees are strings in seven-decimal base units so consumers can preserve precision.

## Use the result in an integration

Import `loadSwapReceipt(hash)` from [the receipt verifier](../lib/stellar/swap-receipt.ts) in a Node.js app that includes this source and its Stellar SDK and Zod dependencies. The example shows the import and wraps the result in a versioned JSON object for command-line consumers. Treat a swap as settled only when `status === "ready" && receipt.success === true`.

| Status | Meaning |
| --- | --- |
| `ready` | The ledger evidence matched a supported swap. Read `receipt.success` for the outcome. A failed swap has `received: null`. |
| `invalid` | The input was not a 64-character hexadecimal hash. |
| `not-found` | Horizon did not return a transaction. This also covers pending transactions and records lost after a Testnet reset. |
| `unsupported` | The on-chain operation falls outside this verifier's supported swap. |
| `unavailable` | Horizon was unavailable or the records could not be verified. |

The CLI exits with 0 for a verified, successful swap, 2 for invalid input, and 1 for the other outcomes. The verifier covers exact-input XLM/VTXTEST swaps through the documented Testnet forwarder. It checks the envelope hash and compares the signed limits with Horizon's fee and settlement records. Horizon is the source of ledger status and effects, so verification depends on its availability and retained history.

## Try it from another project

If you maintain a Stellar wallet, explorer, or support tool, try the example with the documented hash and an invalid hash such as `bad-hash`. Show settled amounts only for the confirmed result. If the integration exposes a gap, open a PR with the smallest fix and a regression case. Include your runtime, reproduction command, and expected and actual output. See [contributing](../CONTRIBUTING.md).
