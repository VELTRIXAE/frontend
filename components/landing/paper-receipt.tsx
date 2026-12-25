import { exampleReceipt } from "@/lib/example-receipt";

type Props = { settledOut?: string; outcome?: "settled" | "refused"; whatIf?: boolean };

/** The example swap as printed paper: signed limits first, settlement below. */
export function PaperReceipt({ settledOut = exampleReceipt.settledOut, outcome = "settled", whatIf = false }: Props) {
  const settled = outcome === "settled";
  return <div className="paper-shadow"><div className="paper">
    <div className="paper-foil" aria-hidden="true" />
    <p className="paper-title">Swap receipt<span>Stellar Testnet</span></p>
    <h3>Signed</h3>
    <dl>
      <div><dt>You pay</dt><dd>{exampleReceipt.input} {exampleReceipt.inputCode}</dd></div>
      <div><dt>Minimum received</dt><dd>{exampleReceipt.minimumOut} {exampleReceipt.outputCode}</dd></div>
      <div><dt>Network fee limit</dt><dd>{exampleReceipt.feeLimit} XLM</dd></div>
    </dl>
    <h3>{settled ? "Settled" : "Refused"}</h3>
    <dl>
      <div><dt>You received</dt><dd className="paper-total">{settled ? settledOut : "Nothing swapped"}{settled && <small>{exampleReceipt.outputCode}</small>}</dd></div>
      <div><dt>You paid</dt><dd>{settled ? `${exampleReceipt.input} ${exampleReceipt.inputCode}` : "Network fee only"}</dd></div>
    </dl>
    <span key={outcome} className={`paper-stamp ${settled ? "stamp-settled" : "stamp-refused"}`}>{settled ? whatIf ? "Would settle" : "Confirmed" : "Would fail"}</span>
  </div></div>;
}
