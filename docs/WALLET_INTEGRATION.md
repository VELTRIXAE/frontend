# Wallet integration

The app connects to Stellar through a provider-neutral wallet adapter. UI and transaction code depend only on the adapter interface, not on any single wallet SDK, so additional compatible wallets can be added without touching transaction logic.

## Provider-neutral adapter interface

The adapter exposes a single interface covering:

- **Connect / disconnect** — request access to a wallet and clear local session state.
- **Availability** — report whether a given provider is installed/available in the current environment.
- **Network** — read the active network passphrase and subscribe to network changes.
- **Address** — read the active public address and subscribe to account changes.
- **Signing** — request a signature for a prepared transaction, only after backend preparation and independent RPC simulation.

Wallet-specific SDKs (for example `@stellar/freighter-api` and Stellar Wallets Kit) are wrapped behind this interface. Stellar Wallets Kit is used to reach multiple compatible wallets through one integration, and WalletConnect support was evaluated for mobile flows. No provider-specific types leak into transaction or UI code.

## Supported wallets

- **Freighter** — fully supported via `@stellar/freighter-api`, preserving the original integration.
- **At least one additional compatible wallet** — reachable through Stellar Wallets Kit, working on desktop or mobile.

The app never asks for or stores private keys or recovery phrases. Signing is delegated entirely to the wallet; the app only receives signed transaction envelopes.

## Wallet selection and availability states

A wallet selection step lists the supported providers with an availability state for each:

- **Available** — the provider is detected and can be connected.
- **Not installed / unavailable** — the provider is not present in this environment; the option is shown but disabled with an accessible explanation.
- **Connecting / connected** — pending and active states are surfaced to the user.

Pending states disable the transaction action to prevent duplicate submissions.

## Live account and network changes

The adapter subscribes to account and network changes so the app reacts without a page reload:

- When the active account changes, the displayed shortened public address updates and any in-flight transaction state is reset.
- When the network passphrase changes, it is re-checked against Stellar Testnet; a mismatch surfaces a user-facing error and blocks signing.
- State is also refreshed on focus and visibility changes as a fallback.

Disconnect clears local application state. Because some wallets have no permission-revocation call in this integration, reload may restore a previously authorized session.

## Accessible error mapping

Provider-specific failures are mapped to accessible, user-facing errors rather than raw SDK messages:

- Rejected permissions and rejected signatures surface as clear, announced errors.
- Unavailable or disconnected wallets produce actionable guidance.
- Network mismatch and account-change interruptions are reported with accessible messaging.

Errors are exposed to assistive technology (e.g. via live regions) and never expose private key material.

## Testing notes

Unit tests use wallet fixtures to exercise connection, network changes, and error handling. The hosted Testnet run below verifies Freighter signing, direct submission, and recovery after an interrupted response.

## Manual verification of Freighter signing and finality

Use the procedure below to verify a real wallet and Stellar Testnet RPC.

### Preconditions

- Backend executable readiness has been confirmed (backend builds and starts, and its health/readiness check passes).
- Freighter is installed in the browser and unlocked.
- Freighter is switched to **Testnet** and the active account is funded on Testnet.
- The app is running against the Testnet backend and Testnet RPC endpoint.

### Reproducible steps

1. **Wallet connect** — open the app, select Freighter, and connect. Confirm the shortened public address shown matches the active Freighter Testnet account.
2. **Network check** — confirm the adapter reads the Testnet network passphrase and that no network-mismatch error is shown. Switch Freighter to Mainnet and confirm signing is blocked with an accessible error; switch back to Testnet.
3. **Swap review** — prepare the swap and verify the estimated network fee, minimum received, and quote expiry countdown.
4. **User signing** — select **Continue to Freighter** and verify the expected site and Testnet network in the wallet prompt before signing.
5. **Direct RPC submission** — confirm the app submits the signed transaction directly to the Testnet RPC endpoint (not via a mocked or stubbed path) and records the transaction hash.
6. **Confirmation polling** — confirm the app polls for confirmation and reaches a final state (success or failure) for the transaction hash.
7. **Balance refresh** — confirm the displayed balance refreshes after confirmation and reflects the on-chain change.

### Evidence to record

For each run, record: date/time (UTC), app commit, backend commit, Freighter version, Testnet network passphrase, the public address used (public key only), the transaction hash, the final confirmation status, and the observed balance before and after. Do **not** record private keys, recovery phrases, or signed envelopes.

### Live site results

On December 12, 2026 at 08:15:21 UTC, Freighter 5.54.0 signed a swap directly from the hosted VELTRIXAE app. Stellar Testnet finalized the transaction in ledger **6,207,934**. The tested frontend included the swap review and recovery changes from PR #93. [Hosted swap page](https://veltrixae.com/app/swap) · [Frontend commit](https://github.com/VELTRIXAE/frontend/commit/7f9b1d580233d2a94afd87b3891826e6bcae420d)

| Measurement | Result |
| --- | --- |
| Input | 0.012 XLM |
| Minimum received shown before signing | 1.0983334 VTXTEST |
| VTXTEST received | 1.1038527 VTXTEST |
| Estimated network fee shown before signing | 0.0020523 XLM |
| Network fee charged | 0.0015542 XLM (15,542 stroops) |
| Quote expiry | Countdown showed 14 seconds remaining when the review was captured |

The review displayed all three fields before Freighter opened. After Stellar RPC returned `PENDING`, the test browser dropped that response before it reached the app. The page showed **Swap pending**, displayed **Check swap status**, and blocked a retry. It preserved the signed transaction hash across reload and eventually showed **Swap finalized successfully** for that hash. The success message appeared after the initial 35-second browser check timed out. Only one transaction was submitted.

Stellar Horizon and the hosted transaction-status API independently confirmed success for the same hash. [Stellar Expert receipt](https://stellar.expert/explorer/testnet/tx/d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3) · [Horizon receipt](https://horizon-testnet.stellar.org/transactions/d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3) · [Hosted status response](https://veltrixae.com/api/aggregator/transactions/d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3)

### Share a verified swap receipt

For a server-side integration that reads directly from Stellar Testnet, see the [receipt verification example](RECEIPT_INTEGRATION.md).

After finality, use **View swap receipt** or enter the hash on **Transactions**. The receipt page works without connecting a wallet. Share its URL to let another person check the same result.

The receipt compares the signed envelope with Horizon's transaction record and settlement effects. It shows the input, minimum output, actual settled output, signed fee limit, fee charged, transaction deadline, and ledger. The signed deadline is part of the transaction. The original quote countdown is only shown in the pre-signing review.

Verification covers both swap modes on the documented XLM/VTXTEST Testnet forwarder and self-directed Stellar DEX path payments with distinct input and output assets. Horizon must still have the transaction and its settlement effects, so Testnet resets or missing index history can make a receipt unavailable. [Open the live-run receipt](https://veltrixae.com/app/transactions/receipt?hash=d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3)

### December 14 Testnet maintenance and swap

The live frontend blocked signing when the prepared 0.01 XLM swap required a network fee limit of 7.3978055 XLM. The app caps prepared swaps at 0.1 XLM. A separate Testnet maintenance transaction extended the storage lifetime of the verified AMM and forwarder instances and their WASM entries. The same unsigned swap then prepared with a 0.0126993 XLM fee limit.

| Testnet maintenance | Result |
| --- | --- |
| Operation | `extendFootprintTtl` for two contract instances and two WASM entries |
| Confirmed ledger | 6,247,886 |
| New live-until ledger for all four entries | 6,367,886 |
| Maintenance network fee charged | 7.4765453 XLM, paid by a disposable Testnet account |

[Storage extension receipt](https://stellar.expert/explorer/testnet/tx/025e5200c9918f1733bc7951f92bf5d982f22f4a3031df139cca2a147420e611) · [Horizon operations record](https://horizon-testnet.stellar.org/transactions/025e5200c9918f1733bc7951f92bf5d982f22f4a3031df139cca2a147420e611/operations)

At 15:45:38 UTC, Freighter 5.54.0 signed a fresh swap on veltrixae.com. It confirmed at ledger **6,247,897** under the existing 0.1 XLM limit.

| Swap measurement | Result |
| --- | --- |
| Signed input | 0.01 XLM |
| Signed minimum received | 0.9133494 VTXTEST |
| Settled output | 0.9179391 VTXTEST |
| Signed network fee limit | 0.0127016 XLM |
| Network fee charged | 0.010815 XLM |

The swap confirmation was recovered using the original submitted hash. **View swap receipt** opened the matching receipt. A separate browser with no wallet extension opened the same URL, displayed the verified amounts, and copied the correct link. [Shareable receipt](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03) · [Horizon transaction](https://horizon-testnet.stellar.org/transactions/58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03)
