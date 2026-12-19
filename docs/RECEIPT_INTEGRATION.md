# Verify a Stellar Testnet swap receipt

Wallets, explorers, and support tools can take a VELTRIXAE transaction hash and show the signed trade limits next to the actual settlement. The example runs on Node.js, reads Stellar Horizon directly, and shares its verifier with the [wallet-free receipt page](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03). It needs no wallet, VELTRIXAE API, credentials, or local app server.

## Supported swap types

| Venue | Operations | Network |
| --- | --- | --- |
| VELTRIXAE Soroban forwarder | Exact input and exact output for XLM/VTXTEST | Testnet |
| Stellar DEX | Single-operation, self-directed path payments with distinct input and output assets. Strict send fixes the input and strict receive fixes the output. | Testnet and read-only Mainnet CLI |
| Aquarius router | Self-directed `swap_chained` and `swap_chained_strict_receive` routes with Stellar classic asset endpoints | Testnet |

The Aquarius adapter checks the pinned Testnet router, signed route endpoints, source account, and u128 limit arguments. Strict receive records the signed cap as its gross debit and subtracts the refund to calculate the actual input. Successful receipts resolve other classic assets through their Horizon code and issuer and match the resulting Stellar Asset Contract ID against the signed route. The verifier can show failed XLM/AQUA swaps with no settlement effects.

## Run a known Testnet receipt

From a frontend checkout with Node.js 22+ and the repository's pinned pnpm version:

```sh
pnpm install --frozen-lockfile --ignore-scripts
node --experimental-strip-types examples/verify-swap-receipt.mjs \
  58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03
```

For this swap, expect version `1`, network `testnet`, and status `ready` with `receipt.success: true`. The signed input is `100000` (0.01 XLM), the signed minimum output is `9133494` (0.9133494 VTXTEST), the settled output is `9179391` (0.9179391 VTXTEST), and the network fee is `108150` stroops (0.010815 XLM). Ledger `6247897` recorded the swap. Amounts and fees are strings in seven-decimal base units so consumers can preserve precision.

### Verify other settled swaps

Pass any of these transaction hashes to the same command. Amounts below come from the signed envelope and matching Horizon effects.

| Testnet swap | Signed bound | Settled amounts | Ledger fee |
| --- | --- | --- | --- |
| [VELTRIXAE exact output](https://stellar.expert/explorer/testnet/tx/19acb3b8bb7956aa35d58eb9940e26e43d2f191abb57b8212e630473c84e20bf) | Maximum 0.010892 XLM for exactly 1 VTXTEST | 0.0108378 XLM → 1 VTXTEST | 0.0015543 XLM |
| [VELTRIXAE reverse exact output](https://stellar.expert/explorer/testnet/tx/13d5624facdd31ac53225491589e3f5615a11c5a3bfe491d056fc80f6199a05b) | Maximum 0.9329813 VTXTEST for exactly 0.01 XLM | 0.9283396 VTXTEST → 0.01 XLM | 0.0015545 XLM |
| [Stellar DEX strict send](https://stellar.expert/explorer/testnet/tx/cb834aba16054d696e2f8c645f51d321d6bdc2f5a3696f0b65f506c1178a1b2a) | Exactly 1,653.9222 XLM for at least 195.8005651 PUSD | 1,653.9222 XLM → 195.9965617 PUSD | 0.00001 XLM |
| [Stellar DEX strict receive](https://stellar.expert/explorer/testnet/tx/a4372a9db939da7b5bfc9f301a9c851e61d6ce7e9e19a46d392883e001c957d5) | Maximum 0.0084956 XLM for exactly 0.01 USDC | 0.0042478 XLM → 0.01 USDC | 0.00001 XLM |
| [Aquarius exact input](https://stellar.expert/explorer/testnet/tx/b2a96d1f7fb17962eb9dcfdd430cfca9d81ede83b9c143bd5260482965413197) | Exactly 0.1 XLM for at least 286.7186343 AQUA | 0.1 XLM → 289.6147822 AQUA | 0.0084115 XLM |
| [Aquarius exact output](https://stellar.expert/explorer/testnet/tx/61d0a129f72133a5b30a52d79dbb068aba58fb4743b009a0d293d1f149cb5a65) | Maximum 0.0000337 XLM for exactly 0.1 AQUA | 0.0000333 XLM → 0.1 AQUA | 0.0883155 XLM |

## Use the result in an integration

Import `loadSwapReceipt(hash)` from [the receipt verifier](../lib/stellar/swap-receipt.ts) in a Node.js app that includes this source and its Stellar SDK and Zod dependencies. The example shows the import and wraps the result in a versioned JSON object for command-line consumers. Treat a swap as settled only when `status === "ready" && receipt.success === true`.

| Status | Meaning |
| --- | --- |
| `ready` | The ledger evidence matched a supported swap. Read `receipt.success` for the outcome. A failed swap has `received: null`. |
| `invalid` | The input was not a 64-character hexadecimal hash. |
| `not-found` | Horizon did not return a transaction. This also covers pending transactions and records lost after a Testnet reset. |
| `unsupported` | The on-chain operation falls outside this verifier's supported swap. |
| `unavailable` | Horizon was unavailable or the records could not be verified. |

The CLI exits with 0 for a verified, successful swap, 2 for invalid input, and 1 for the other outcomes. The verifier checks the envelope hash under the selected network passphrase and compares the signed limits with Horizon's fee and settlement records. Horizon is the source of ledger status and effects, so verification depends on its availability and retained history.

In version 1 JSON, `venue` is `veltrixae` or `stellar-dex`, and `kind` is `exactIn` or `exactOut`. For exact input, `amountIn` and `minimumOut` are the signed terms. For exact output, `maximumIn` and `amountOut` are the signed terms. The other pair is null. `settledInput` and `received` are the actual debited and credited amounts and are null for failed trades. Read issuer fields alongside token codes to identify issued assets.

## Read a Stellar DEX receipt on Mainnet

Pass `--network=mainnet` after a Mainnet transaction hash. The CLI selects Mainnet Horizon and checks the envelope using the Mainnet passphrase. It reads existing Stellar DEX path payments without signing or submitting anything. For example, [this existing Mainnet receipt](https://stellar.expert/explorer/public/tx/403f1040d62fa911e777cefffde31dad009a8192a5e02c56554c18b97c590a89) verifies at ledger 65,999,685 with a fee of 100 stroops. The hosted trading UI and the VELTRIXAE forwarder remain on Testnet. See [Mainnet preparation](MAINNET_PREPARATION.md) for the trading release work.

## Try it from another project

If you maintain a Stellar wallet, explorer, or support tool, try the example with the documented hash and an invalid hash such as `bad-hash`. Show settled amounts only for the confirmed result. If the integration exposes a gap, open a PR with the smallest fix and a regression case. Include your runtime, reproduction command, and expected and actual output. See [contributing](../CONTRIBUTING.md).
