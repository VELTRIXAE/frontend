import Link from "next/link";
import { Button } from "@/components/ui/button";

import { exampleSwapReceiptPath } from "@/lib/swap-receipt-links";

export function SwapReceiptLookup() {
  return <div className="receipt-lookup">
    <form action="/app/transactions/receipt" method="get">
      <label htmlFor="receipt-hash">Testnet swap transaction hash</label>
      <div className="receipt-input-row">
        <input id="receipt-hash" name="hash" required pattern="[0-9a-fA-F]{64}" maxLength={64}
          autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <Button type="submit" variant="secondary">Find receipt</Button>
      </div>
    </form>
    <Link href={exampleSwapReceiptPath}>View a confirmed example</Link>
  </div>;
}
