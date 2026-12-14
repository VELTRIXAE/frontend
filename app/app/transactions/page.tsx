import { TransactionsView } from "@/components/app/transactions-view";
import { SwapReceiptLookup } from "@/components/swap/swap-receipt-lookup";
import { Card } from "@/components/ui/card";

export default function TransactionsPage() {
  return <>
    <div className="page-title">
      <h1>Transactions</h1>
      <p>Review live Testnet transactions, operation counts, fees, status, and explorer links.</p>
    </div>
    <Card className="readiness-panel swap-receipt">
      <h2>Verify a swap receipt</h2>
      <SwapReceiptLookup />
    </Card>
    <TransactionsView />
  </>;
}
