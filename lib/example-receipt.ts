/**
 * A confirmed Stellar Testnet swap, copied from its public receipt page.
 * The landing page uses these recorded values so it never shows invented trades.
 */
export const exampleReceipt = {
  hash: "d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3",
  input: "0.012",
  inputCode: "XLM",
  outputCode: "VTXTEST",
  minimumOut: "1.0983334",
  settledOut: "1.1038527",
  feeLimit: "0.0020523",
  feeCharged: "0.0015542",
  ledger: "6,207,934",
  closed: "2026-12-12 08:15:21 UTC",
  deadline: "2026-12-12 08:17:10 UTC",
} as const;
