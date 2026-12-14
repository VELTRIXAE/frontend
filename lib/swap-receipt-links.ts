export function swapReceiptPath(hash: string) {
  return `/app/transactions/receipt?hash=${encodeURIComponent(hash)}`;
}

export const exampleSwapReceiptPath = swapReceiptPath(
  "d8e25a036a4a9c428ddf75183647c2bab5bfe65dc9de199b6cc7deb5cb1cdeb3",
);
