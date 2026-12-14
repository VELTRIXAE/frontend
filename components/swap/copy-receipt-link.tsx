"use client";

import { useState } from "react";
import { swapReceiptPath } from "@/lib/swap-receipt-links";
import { Button } from "@/components/ui/button";

export function CopyReceiptLink({ hash }: { hash: string }) {
  const [message, setMessage] = useState("");
  async function copyLink() {
    const url = new URL(swapReceiptPath(hash), window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("Receipt link copied.");
    } catch {
      setMessage("Copy the receipt link from your address bar.");
    }
  }

  return <>
    <Button type="button" variant="secondary" onClick={copyLink}>Copy receipt link</Button>
    {message && <span role="status">{message}</span>}
  </>;
}
