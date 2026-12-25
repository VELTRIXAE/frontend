import { exampleReceipt } from "./example-receipt";

export function swapReceiptPath(hash: string) {
  return `/app/transactions/receipt?hash=${encodeURIComponent(hash)}`;
}

export const exampleSwapReceiptPath = swapReceiptPath(exampleReceipt.hash);
