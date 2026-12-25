"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { exampleReceipt } from "@/lib/example-receipt";
import { PaperReceipt } from "./paper-receipt";

// Base units (seven decimals) keep the comparison exact.
const units = (value: string) => Math.round(Number(value) * 1e7);
const minimum = units(exampleReceipt.minimumOut);
const actual = units(exampleReceipt.settledOut);
const from = 10900000;
const to = 11100000;
const place = (value: number) => (value - from) / (to - from);

export function LimitDemo() {
  const [market, setMarket] = useState(actual);
  const settles = market >= minimum;
  const real = market === actual;
  const output = (market / 1e7).toFixed(7);
  return <section className="limit" id="receipts" aria-labelledby="limit-title">
    <div className="container limit-grid">
      <PaperReceipt settledOut={output} outcome={settles ? "settled" : "refused"} whatIf={!real} />
      <div className="limit-copy">
        <h2 id="limit-title">Your minimum is a line the swap cannot cross.</h2>
        <p>This is a real Testnet swap. The signer accepted no less than {exampleReceipt.minimumOut} {exampleReceipt.outputCode} and received {exampleReceipt.settledOut}. Move the market to see what that signature would have allowed.</p>
        <div className="limit-control" style={{ "--minimum": place(minimum), "--market": place(market) } as React.CSSProperties}>
          <label htmlFor="market-output">Market pays <output htmlFor="market-output">{output} {exampleReceipt.outputCode}</output></label>
          <div className="limit-track">
            <span className="limit-line"><span>Signed minimum</span></span>
            <input id="market-output" type="range" min={from} max={to} step={1000} value={market}
              aria-valuetext={`${output} ${exampleReceipt.outputCode}, ${settles ? "the swap settles" : "the swap fails"}`}
              onChange={event => setMarket(Number(event.target.value))} />
          </div>
        </div>
        <div className="limit-result">
          <p role="status">{real ? "This is what happened on Testnet." : settles
            ? "Above the signed minimum, so the swap would settle."
            : "Below the signed minimum. The swap would fail and the tokens would stay in the wallet. Stellar still charges the network fee."}</p>
          <button type="button" className="text-button" onClick={() => setMarket(actual)} disabled={real}><RotateCcw size={16} aria-hidden="true" />Back to the real swap</button>
        </div>
      </div>
    </div>
  </section>;
}
