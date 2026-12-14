// @vitest-environment node
import { Account, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { afterEach, expect, it, vi } from "vitest";
import { simulateTransactionXdr, submitSignedTransactionXdr } from "@/lib/stellar/simulation";

afterEach(() => vi.restoreAllMocks());

it("rejects an RPC reporting Mainnet before simulating or submitting a Testnet transaction", async () => {
  vi.spyOn(rpc.Server.prototype, "getNetwork").mockResolvedValue({
    passphrase: Networks.PUBLIC, protocolVersion: "30",
  });
  const simulate = vi.spyOn(rpc.Server.prototype, "simulateTransaction");
  const submit = vi.spyOn(rpc.Server.prototype, "sendTransaction");
  const envelope = new TransactionBuilder(
    new Account("GATFADYN2YSGM23JIJCZLGWNGG4WGGFAIJ6SQN2TX2CGBKRTNCJMI4IF", "0"),
    { fee: "100", networkPassphrase: Networks.TESTNET },
  ).addOperation(Operation.bumpSequence({ bumpTo: "1" })).setTimeout(30).build().toXDR();

  await expect(simulateTransactionXdr(envelope)).rejects.toThrow(/simulation failed/);
  await expect(submitSignedTransactionXdr(envelope)).rejects.toThrow(/could not be verified as Testnet/);
  expect(simulate).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});
