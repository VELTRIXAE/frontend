import { Asset, Horizon, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Token } from "@/lib/api/schemas";
import { config } from "@/lib/config";
import type { StellarAccount } from "@/lib/stellar/horizon";

type IssuedAsset = { code: string; issuer: string };

/** The issued asset a wallet has to accept before it can receive this token, if it has not already. */
export function missingAsset(token: Token | undefined, account: Pick<StellarAccount, "account_id" | "balances"> | undefined): IssuedAsset | undefined {
  const { code, issuer } = token?.asset ?? {};
  if (!code || !issuer || !account || account.account_id === issuer) return undefined;
  return account.balances.some((balance) => balance.asset_code === code && balance.asset_issuer === issuer) ? undefined : { code, issuer };
}

/** An unsigned transaction that only lets the account hold the asset. */
export async function prepareAddAsset(asset: IssuedAsset, publicKey: string) {
  const horizon = new Horizon.Server(config.horizonUrl, { allowHttp: false });
  const [network, account, baseFee] = await Promise.all([horizon.root(), horizon.loadAccount(publicKey), horizon.fetchBaseFee()]);
  if (network.network_passphrase !== Networks.TESTNET) throw new Error("Stellar is on the wrong network. Switch to Testnet.");
  if (!Number.isSafeInteger(baseFee) || baseFee <= 0 || baseFee > 100_000) throw new Error("The Testnet fee is higher than expected, so nothing was prepared.");
  const transaction = new TransactionBuilder(account, { fee: String(baseFee), networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.changeTrust({ asset: new Asset(asset.code, asset.issuer) }))
    .setTimeout(180)
    .build();
  return { transactionXdr: transaction.toXDR(), hash: transaction.hash() };
}
