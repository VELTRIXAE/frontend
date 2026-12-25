"use client";

import { ArrowDown, CheckCircle2, ChevronDown, ExternalLink, Info, LoaderCircle, RefreshCw, Route, Settings2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { swapReceiptPath } from "@/lib/swap-receipt-links";
import { contractRegistry, isWriteEnabled, nativeXlm } from "@/lib/config";
import { api } from "@/lib/api/client";
import type { PreparedSwap, Quote, QuoteRequest, Readiness, Token } from "@/lib/api/schemas";
import { fromBaseUnits, quoteRate, toBaseUnits } from "@/lib/amounts";
import { reviewPreparedSwap, reviewSignedSwap } from "@/lib/stellar/verified-swap";
import { reconcileTransaction, simulateTransactionXdr, SubmissionError, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { assetCode } from "@/lib/stellar/horizon";
import { classicSwapTokens, isClassicSwapPair, prepareClassicSwap, quoteClassicSwap, type ClassicSwapQuote } from "@/lib/stellar/classic-swap";
import { useAccount } from "@/components/wallet/account-provider";
import { WalletButton } from "@/components/wallet/wallet-button";
import { useWallet } from "@/components/wallet/wallet-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContractWake } from "@/components/app/contract-wake";
import { missingAsset } from "@/lib/stellar/trustline";
import { AddAsset } from "./add-asset";
import { TokenSelector } from "./token-selector";

type Status = "idle" | "preparing" | "simulating" | "review" | "signing" | "submitting" | "confirming" | "pending" | "success" | "failed" | "error";
type DisplayQuote = Quote | ClassicSwapQuote;
type ReviewedSwap = Pick<PreparedSwap, "transactionXdr" | "totalFee" | "transactionExpiresAt" | "contractIds"> & {
  aggregator?: string;
  quote: DisplayQuote;
};
type SwapReview = { prepared: ReviewedSwap; expectedHash: Uint8Array; account: string };
const pendingSwapKey = "veltrixae:testnet:pending-swap";
const isWorking = (status: Status) => ["preparing", "simulating", "signing", "submitting", "confirming"].includes(status);
const pendingMessage = "Swap pending. Stellar has not confirmed the outcome. Check its status before retrying.";
const retryMessage = "Safe to retry with a fresh quote.";
const errorText = (error: unknown) => error instanceof Error ? error.message : "Swap failed.";
/** Above this, the trade is large for the pool and needs an explicit confirmation. */
const HIGH_IMPACT_BPS = 500;
const impactOf = (quote?: DisplayQuote) => quote && "selectedRoute" in quote ? quote.selectedRoute.priceImpactBps : 0;
const reviewExpiry = (prepared: ReviewedSwap) => Math.min(prepared.quote.expiresAt, prepared.transactionExpiresAt ?? prepared.quote.expiresAt);

function forgetPendingSwap() {
  try { sessionStorage.removeItem(pendingSwapKey); } catch { /* Keep the current in-memory result. */ }
}
const explorerTx=(hash:string)=>`https://stellar.expert/explorer/testnet/tx/${hash}`;
const shortId=(id:string)=>id.length>12?`${id.slice(0,6)}…${id.slice(-4)}`:id;

export function SwapWidget(){
  const wallet=useWallet(); const {account,refresh:refreshAccount}=useAccount();
  const [assets,setAssets]=useState<Token[]>([]); const [sell,setSell]=useState<Token>(); const [buy,setBuy]=useState<Token>();
  const [amount,setAmount]=useState(""); const [slippage,setSlippage]=useState(50); const [settings,setSettings]=useState(false);
  const [quote,setQuote]=useState<DisplayQuote>(); const [status,setStatus]=useState<Status>("idle"); const [message,setMessage]=useState(""); const [hash,setHash]=useState(""); const [assetError,setAssetError]=useState(""); const [now,setNow]=useState(()=>Date.now());
  const [connectionAttempt,setConnectionAttempt]=useState(0);
  const [quoteAttempt,setQuoteAttempt]=useState(0);
  const [readiness,setReadiness]=useState<Readiness>(); const [readinessError,setReadinessError]=useState("");
  const [review, setReview] = useState<SwapReview>();
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [trackingReady, setTrackingReady] = useState(false);
  const [manualCheck, setManualCheck] = useState(false);
  const [impactAccepted, setImpactAccepted] = useState(false);
  const reviewPanel = useRef<HTMLElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    // Wait for hydration before reading browser state. A reloaded tab resumes status tracking.
    const timer = window.setTimeout(() => {
      try {
        const previousHash = sessionStorage.getItem(pendingSwapKey);
        if (previousHash && /^[a-f0-9]{64}$/.test(previousHash)) {
          setHash(previousHash);
          setStatus("confirming");
          setMessage("Checking your submitted swap on Stellar Testnet…");
        }
      } catch {
        // Submission requires writable storage so the swap can be tracked after reload.
      } finally {
        setTrackingReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (status !== "review") return;
    reviewPanel.current?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => {
    if (status !== "confirming" || !hash) return;
    const controller = new AbortController();
    const finish = (success: boolean) => {
      forgetPendingSwap();
      setStatus(success ? "success" : "failed");
      setMessage(success ? "Swap finalized successfully." : `Stellar confirmed the swap failed. ${retryMessage}`);
    };
    async function check() {
      const attempts = manualCheck ? 1 : 30;
      for (let attempt = 0; attempt < attempts; attempt++) {
        try {
          const result = await api.transaction(hash, controller.signal);
          if (controller.signal.aborted) return;
          if (result.hash === hash && result.finalized && result.status !== "NOT_FOUND") {
            finish(result.status === "SUCCESS");
            return;
          }
        } catch {
          if (controller.signal.aborted) return;
          break;
        }
        if (attempt < attempts - 1) await new Promise(resolve => window.setTimeout(resolve, 2000));
        if (controller.signal.aborted) return;
      }
      if (manualCheck) {
        // Query Stellar directly if the API cannot prove finality.
        try {
          const result = await reconcileTransaction(hash, { attempts: 1 });
          if (controller.signal.aborted) return;
          if (result.hash === hash && (result.status === "success" || result.status === "failed")) {
            finish(result.status === "success");
            return;
          }
        } catch {
          if (controller.signal.aborted) return;
        }
      }
      setStatus("pending");
      setMessage(pendingMessage);
    }
    void check();
    return () => controller.abort();
  }, [hash, manualCheck, status]);

  useEffect(() => {
    const controller = new AbortController();
    void api.tokens(controller.signal).then(({ tokens: records }) => {
      if (controller.signal.aborted) return;
      const tokens = records.map(token => token.contract === nativeXlm.contract ? { ...token, ...nativeXlm } : token);
      setAssets(tokens);
      setSell((previous) => previous ?? tokens[0]);
      setBuy((previous) => previous ?? tokens[1]);
    }, (error: unknown) => {
      if (!controller.signal.aborted) setAssetError(error instanceof Error ? error.message : "Token registry unavailable.");
    });
    void api.readiness(controller.signal).then((value) => {
      if (!controller.signal.aborted) setReadiness(value);
    }, (error: unknown) => {
      if (!controller.signal.aborted) setReadinessError(error instanceof Error ? error.message : "Backend readiness is unavailable.");
    });
    return () => controller.abort();
  }, [connectionAttempt]);

  const classicPair = Boolean(sell && buy && isClassicSwapPair(sell.contract, buy.contract));
  const pickerAssets = [...assets, ...classicSwapTokens.filter(token => !assets.some(asset => asset.contract === token.contract))];

  const request=useMemo<QuoteRequest|undefined>(()=>{if(!sell||!buy||!amount)return;try{const units=toBaseUnits(amount,sell.decimals);if(BigInt(units)<=0n)return;return{tokenIn:sell.contract,tokenOut:buy.contract,amount:units,kind:"exactIn",slippageBps:slippage,maxHops:3}}catch{return}},[amount,buy,sell,slippage]);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    let expiryTimer: number | undefined;
    const timer = window.setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError("");
      try {
        const result = await (classicPair ? quoteClassicSwap(request, controller.signal) : api.quote(request, controller.signal));
        if (controller.signal.aborted) return;
        setQuote(result);
        setNow(Date.now());
        setQuoteLoading(false);
        expiryTimer = window.setTimeout(() => setNow(Date.now()), Math.max(0, result.expiresAt - Date.now() + 50));
      } catch (error) {
        if (controller.signal.aborted) return;
        setQuoteLoading(false);
        setQuoteError(errorText(error));
      }
    }, 500);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(expiryTimer);
    };
  }, [request, quoteAttempt, classicPair]);

  const balance=useMemo(()=>{if(!sell||!account)return"—";const found=account.balances.find(item=>assetCode(item)===sell.asset?.code&&(!sell.asset?.issuer||item.asset_issuer===sell.asset.issuer));return found?found.balance:"0"},[account,sell]);
  const expired=Boolean(quote&&quote.expiresAt<=now);
  const highImpact=impactOf(quote)>HIGH_IMPACT_BPS;
  const canPrepare=Boolean(quote&&!expired&&(!highImpact||impactAccepted));
  const localRegistryReady=isWriteEnabled();
  const registryReady=Boolean(readiness?.swapPreparationAvailable)&&localRegistryReady;
  const registryBlocked=Boolean(readinessError)||Boolean(readiness&&!registryReady);
  const swapReady = classicPair || registryReady;
  const assetToAdd = swapReady && wallet.status === "connected" ? missingAsset(buy, account) : undefined;
  const swapBlocked = !classicPair && registryBlocked;
  const swapAssetError = classicPair ? "" : assetError;
  const contractsAsleep=Boolean(readiness?.archivedContracts?.length);
  const registryReason=readinessError?readinessError:contractsAsleep?"The Testnet swap contracts are asleep. Wake them to swap this pair.":readiness?.deployment.code==="RESTORATION_REQUIRED"?"The Testnet AMM state needs restoration before writes can be verified.":readiness?.deployment.status==="not-configured"?"No replacement AMM is configured on Stellar Testnet.":readiness?.deployment.status==="failed"?"The Testnet AMM could not be verified.":readiness?.aggregator.status==="not-deployed"?"There is no deployed aggregator yet on Stellar Testnet.":readiness?.liquidity.status==="empty"?"The verified Testnet AMM has no pools yet.":readiness?.liquidity.status==="unfunded"?"The verified Testnet AMM has no funded pools yet.":readiness?.blockers.length?`Backend gate: ${readiness.blockers.join(", ")}.`:!localRegistryReady?"The frontend has no verified Testnet contracts configured.":"";
  const action = !wallet.correctNetwork ? "Switch wallet to Testnet"
    : swapBlocked ? "Contracts unverified — writes disabled"
    : swapAssetError ? "Aggregator unavailable"
    : !sell || !buy ? "No supported pair"
    : quoteLoading ? "Requesting live quote…"
    : !quote ? "Enter an amount"
    : expired ? "Quote expired — re-quote to continue"
    : highImpact && !impactAccepted ? "Confirm the price impact"
    : "Prepare swap";

  const pending = isWorking(status) || status === "pending";
  const formLocked = !trackingReady || pending || status === "review";
  const preparedQuote = review?.prepared.quote;
  const reviewClosesAt = review ? reviewExpiry(review.prepared) : 0;
  const reviewExpired = now >= reviewClosesAt;
  const walletMatches = wallet.status === "connected" && wallet.address === review?.account && wallet.correctNetwork;

  const failBeforeSubmission = (error: unknown) => {
    setReview(undefined);
    setStatus("error");
    setMessage(`${errorText(error)} No swap was submitted. ${retryMessage}`);
  };

  const prepareSwap = async () => {
    if (busy.current || formLocked || wallet.status !== "connected" || !wallet.correctNetwork ||
      !swapReady || !quote || !canPrepare || !wallet.address || !request || Date.now() >= quote.expiresAt) return;
    busy.current = true;
    try {
      setStatus("preparing");
      setMessage(classicPair ? "Preparing the reviewed Stellar DEX path…" : "Refreshing the quote and preparing an unsigned transaction…");
      let prepared: ReviewedSwap;
      let expectedHash: Uint8Array;
      if (classicPair && "path" in quote) {
        const transaction = await prepareClassicSwap(quote, wallet.address);
        prepared = { transactionXdr: transaction.transactionXdr, totalFee: transaction.totalFee, quote };
        expectedHash = transaction.expectedHash;
      } else if (!classicPair && "selectedRoute" in quote) {
        const aggregated = await api.prepareSwap(request, wallet.address);
        expectedHash = reviewPreparedSwap(aggregated, quote, request, wallet.address, contractRegistry.swap.contractId);
        // The backend prices the swap again, so the pool may have moved since the user confirmed.
        if (impactOf(aggregated.quote) > Math.max(HIGH_IMPACT_BPS, impactOf(quote) + 100)) throw new Error("The pool price moved and this swap would now get a worse rate.");
        setStatus("simulating");
        setMessage("Simulating the prepared swap on Stellar Testnet…");
        await simulateTransactionXdr(aggregated.transactionXdr);
        prepared = aggregated;
      } else {
        throw new Error("The route changed. Refresh the quote and try again.");
      }
      setReview({ prepared, expectedHash, account: wallet.address });
      setNow(Date.now());
      setMessage("");
      setStatus("review");
    } catch (error) {
      failBeforeSubmission(error);
    } finally {
      busy.current = false;
    }
  };

  const signSwap = async () => {
    if (busy.current || status !== "review" || !review || !walletMatches || !swapReady) return;
    if (Date.now() >= reviewExpiry(review.prepared)) {
      failBeforeSubmission(new Error("The prepared quote expired."));
      return;
    }
    busy.current = true;
    try {
      setStatus("signing");
      setMessage("Approve the reviewed swap in your wallet.");
      const signed = await wallet.signTransaction(review.prepared.transactionXdr);
      reviewSignedSwap(signed, review.expectedHash);
      const transactionHash = Array.from(review.expectedHash, byte => byte.toString(16).padStart(2, "0")).join("");
      try {
        sessionStorage.setItem(pendingSwapKey, transactionHash);
      } catch {
        throw new Error("The browser could not save the transaction for status tracking.");
      }
      setHash(transactionHash);
      setStatus("submitting");
      setMessage("Submitting the signed swap to Stellar Testnet…");
      try {
        await submitSignedTransactionXdr(signed);
        setManualCheck(false);
        setStatus("confirming");
        setMessage("Swap submitted. Waiting for Stellar confirmation…");
      } catch (error) {
        if (error instanceof SubmissionError && (error.reason === "busy" || error.reason === "rejected")) {
          forgetPendingSwap();
          setHash("");
          failBeforeSubmission(error);
          return;
        }
        // A missing or inconclusive RPC acknowledgement is not evidence of failure.
        setStatus("pending");
        setMessage(pendingMessage);
      }
    } catch (error) {
      failBeforeSubmission(error);
    } finally {
      busy.current = false;
    }
  };

  const clearQuote = () => {
    setQuote(undefined);
    setImpactAccepted(false);
    setQuoteLoading(false);
    setQuoteError("");
    setHash("");
    setMessage("");
    setReview(undefined);
    setStatus("idle");
  };
  const canPair = (a: Token, b: Token) => isClassicSwapPair(a.contract, b.contract) ||
    (a.contract !== b.contract && assets.some(asset => asset.contract === a.contract) && assets.some(asset => asset.contract === b.contract));
  const chooseAsset = (token: Token, side: "sell" | "buy") => {
    clearQuote();
    const other = side === "sell" ? buy : sell;
    const counterpart = other && canPair(token, other) ? other : pickerAssets.find(asset => asset.contract === nativeXlm.contract && canPair(token, asset));
    if (side === "sell") {
      setSell(token);
      setBuy(counterpart);
    } else {
      setBuy(token);
      setSell(counterpart);
    }
  };

  const requote = () => {
    if (!request || pending) return;
    clearQuote();
    setQuoteAttempt(count => count + 1);
  };
  const retryConnection = () => {
    clearQuote();
    setAssetError("");
    setReadinessError("");
    setReadiness(undefined);
    setConnectionAttempt((current) => current + 1);
    setQuoteAttempt((current) => current + 1);
  };
  const activeQuote = preparedQuote ?? quote;
  const output = activeQuote && buy ? fromBaseUnits(activeQuote.amountOut, buy.decimals) : "";
  const swapContract = review?.prepared.aggregator;
  const routerContract = review?.prepared.contractIds?.router;
  const dexRoute = quote && "path" in quote ? quote.path : undefined;
  const ammQuote = quote && "selectedRoute" in quote ? quote : undefined;
  const factoryContract = review?.prepared.contractIds?.factory;
  return <div className="swap-layout"><Card className="swap-card"><div className="swap-card-head"><div><h2>Swap</h2><span>Stellar Testnet</span></div><button type="button" aria-label="Swap settings" aria-expanded={settings} disabled={formLocked} onClick={()=>setSettings(!settings)}><Settings2/></button></div>
    {settings&&<fieldset className="swap-settings" disabled={formLocked}><label>Slippage tolerance<div><button type="button" className={slippage===10?"active":""} aria-pressed={slippage === 10} onClick={() => { if (slippage !== 10) { clearQuote(); setSlippage(10); } }}>0.1%</button><button type="button" className={slippage===50?"active":""} aria-pressed={slippage === 50} onClick={() => { if (slippage !== 50) { clearQuote(); setSlippage(50); } }}>0.5%</button><button type="button" className={slippage===100?"active":""} aria-pressed={slippage === 100} onClick={() => { if (slippage !== 100) { clearQuote(); setSlippage(100); } }}>1.0%</button></div></label><div className="settings-note"><b>Quote lifetime</b><span>Set by the backend from current ledger state.</span></div></fieldset>}
    <div className="swap-input"><div><span>You pay</span><small>Balance {balance}{sell?` ${sell.symbol}`:""}</small></div><div><input aria-label="Sell amount" disabled={formLocked} inputMode="decimal" placeholder="0.00" value={amount} onChange={event=>{const next=event.target.value;if(/^\d*(?:\.\d*)?$/.test(next)){clearQuote();setAmount(next)}}}/><TokenSelector assets={pickerAssets} excludedContract={buy?.contract} selected={sell} onSelect={token=>chooseAsset(token, "sell")} label="Select asset to sell" disabled={formLocked}/></div></div>
    <button type="button" className="direction-button" aria-label="Reverse swap assets" disabled={formLocked||!sell||!buy} onClick={()=>{if(sell&&buy){clearQuote();setSell(buy);setBuy(sell);setAmount("")}}}><ArrowDown/></button>
    <div className="swap-input"><div><span>You receive</span><small>Estimated output</small></div><div><input aria-label="Estimated buy amount" placeholder={quoteLoading?"Quoting…":"0.00"} readOnly value={output}/><TokenSelector assets={pickerAssets} excludedContract={sell?.contract} selected={buy} onSelect={token=>chooseAsset(token, "buy")} label="Select asset to receive" disabled={formLocked}/></div></div>
    {quote && sell && buy && !review && !hash && <div className="quote-summary">
      <div><span>Rate</span><b>1 {sell.symbol} = {quoteRate(quote.amountIn, sell.decimals, quote.amountOut, buy.decimals)} {buy.symbol}</b></div>
      {ammQuote && <div><span>Price impact</span><b className={highImpact ? "impact-high" : undefined}>{(ammQuote.selectedRoute.priceImpactBps / 100).toFixed(2)}%</b></div>}
      <div><span>Minimum received</span><b>{fromBaseUnits(quote.minimumReceived, buy.decimals)} {buy.symbol}</b></div>
      <div><span>Quote expires</span><b>{new Date(quote.expiresAt).toLocaleTimeString()}</b></div>
    </div>}
    {highImpact && quote && sell && buy && !review && !hash && !expired && <div className="impact-warning" role="alert">
      <ShieldAlert aria-hidden="true" />
      <div>
        <b>You would get about {(impactOf(quote) / 100).toFixed(1)}% less than the current pool price</b>
        <p>{amount} {sell.symbol} is a large amount for this pool. A smaller swap gets a better rate.</p>
        <label><input type="checkbox" checked={impactAccepted} disabled={formLocked} onChange={event => setImpactAccepted(event.target.checked)} /> I understand and want to continue</label>
      </div>
    </div>}
    {status === "review" && review && sell && buy && (
      <section className="swap-review" aria-labelledby="swap-review-title" ref={reviewPanel} tabIndex={-1}>
        <h3 id="swap-review-title">Review swap</h3>
        <dl>
          <div><dt>You pay</dt><dd>{fromBaseUnits(review.prepared.quote.amountIn, sell.decimals)} {sell.symbol}</dd></div>
          <div><dt>Minimum received</dt><dd>{fromBaseUnits(review.prepared.quote.minimumReceived, buy.decimals)} {buy.symbol}</dd></div>
          {impactOf(review.prepared.quote) > 0 && <div><dt>Price impact</dt><dd className={impactOf(review.prepared.quote) > HIGH_IMPACT_BPS ? "impact-high" : undefined}>{(impactOf(review.prepared.quote) / 100).toFixed(2)}%</dd></div>}
          <div><dt>{classicPair ? "Network fee bid" : "Estimated network fee"}</dt><dd>{fromBaseUnits(review.prepared.totalFee, 7, 7)} XLM</dd></div>
          <div><dt>Quote expires</dt><dd><time dateTime={new Date(reviewClosesAt).toISOString()}>{new Date(reviewClosesAt).toLocaleTimeString()}</time>{reviewExpired ? " (expired)" : ` (in ${Math.ceil((reviewClosesAt - now) / 1000)}s)`}</dd></div>
        </dl>
        {reviewExpired && <p role="status">This quote expired. Refresh it before opening your wallet.</p>}
        {!walletMatches && <p role="status">Your wallet or network changed. Refresh the quote to continue.</p>}
        <div className="swap-review-actions">
          <Button type="button" variant="secondary" onClick={requote}>{reviewExpired || !walletMatches ? "Refresh quote" : "Cancel review"}</Button>
          <Button type="button" disabled={reviewExpired || !walletMatches || !swapReady} onClick={signSwap}>Continue to {wallet.walletName ?? "wallet"}</Button>
        </div>
      </section>
    )}
    {status !== "review" && !pending && !hash && expired && status !== "error" && (
      <div className="quote-expired" role="alert"><XCircle/><span>This quote has expired. Re-quote to continue.</span><Button type="button" onClick={requote}><RefreshCw/>Re-quote</Button></div>
    )}
    {status !== "review" && !hash && status !== "error" && (
      wallet.status !== "connected" ? (
        <div className="swap-wallet-action"><WalletButton /></div>
      ) : !classicPair && contractsAsleep ? null : assetToAdd ? (
        <AddAsset key={`${wallet.address}-${assetToAdd.code}`} asset={assetToAdd} onAdded={refreshAccount} />
      ) : (
        <Button className="execute-swap" disabled={formLocked || !wallet.correctNetwork || !swapReady || !canPrepare} onClick={prepareSwap}>{isWorking(status) && <LoaderCircle className="spin"/>}{action}</Button>
      )
    )}
    {!classicPair && !hash && readiness && <ContractWake readiness={readiness} onChange={() => setConnectionAttempt((current) => current + 1)} />}
    {!formLocked && (!classicPair && (readinessError || assetError)) && <Button className="swap-retry" variant="secondary" onClick={retryConnection}>Retry connection</Button>}
    {!formLocked && request && (status === "error" || status === "failed" || quoteError) && <Button className="swap-retry" variant="secondary" onClick={requote}>Refresh quote</Button>}
    {status === "pending" && <Button className="swap-retry" variant="secondary" onClick={() => { setManualCheck(true); setStatus("confirming"); setMessage("Checking your submitted swap on Stellar Testnet…"); }}>Check swap status</Button>}
    {status === "success" && <Button className="swap-retry" variant="secondary" onClick={() => { clearQuote(); setAmount(""); }}>Start another swap</Button>}
    {(message || (!hash && (swapBlocked || swapAssetError || quoteError))) && (
      <div className={`tx-message ${status === "failed" || (!hash && (swapBlocked || swapAssetError || quoteError)) ? "error" : status}`}
        role={status === "error" || status === "failed" || (!hash && (swapBlocked || swapAssetError || quoteError)) ? "alert" : "status"}>
        {status === "success" ? <CheckCircle2/> : isWorking(status) ? <LoaderCircle className="spin"/> : status === "pending" ? <Info/> : <XCircle/>}
        <span>{message || (swapBlocked ? contractsAsleep ? registryReason : `Write actions disabled: ${registryReason}` : swapAssetError || quoteError)}
          {hash && (status === "success" || status === "failed") && <Link href={swapReceiptPath(hash)}>View swap receipt</Link>}
          {hash && <a href={explorerTx(hash)} target="_blank" rel="noreferrer">View on Stellar Expert <ExternalLink/></a>}
        </span>
      </div>
    )}
  </Card><aside className="swap-side"><div className="paper-shadow"><div className="receipt-paper route-card"><div className="panel-head"><h2>Route preview</h2><Route/></div>{dexRoute && sell && buy ? <>
    <div className="route-path"><span>{sell.symbol}</span>{[...dexRoute.map(asset => asset.isNative() ? "XLM" : asset.getCode()), buy.symbol].map((symbol, index) => <div key={index}><ChevronDown/><small>Stellar DEX</small><b>{symbol}</b></div>)}</div>
    <p>The signed transaction enforces the minimum received and the quote deadline.</p>
    </> : ammQuote && sell && buy ? <>
    <div className="route-path"><span>{sell.symbol}</span>{ammQuote.selectedRoute.pools.map((pool,index)=><div key={pool}><ChevronDown/><small>{ammQuote.selectedRoute.protocol} · {shortId(pool)}</small><b>{index===ammQuote.selectedRoute.pools.length-1?buy.symbol:"Hop"}</b></div>)}</div><p>Observed at ledger {ammQuote.ledger.toLocaleString()}. Metadata labels are sourced on-chain but are not issuer endorsements.</p>
    </> : <div className="empty-state"><Route/><b>No live route yet</b><p>Select two assets and enter an amount to request a current route.</p></div>}</div></div>
    <Card className="contract-card"><div className="panel-head"><h2>Backend readiness</h2>{registryReady?<ShieldCheck/>:<ShieldAlert/>}</div>{readiness?<div className="contract-meta"><div><span>Network</span><b>{readiness.networkVerified?"Stellar Testnet verified":"Network unavailable"}</b></div><div><span>Deployment</span><b className={readiness.deployment.status==="verified"?"verified":"unverified"}>{readiness.deployment.status}</b></div><div><span>Liquidity</span><b>{readiness.liquidity.status}</b></div><div><span>Aggregator</span><b>{readiness.aggregator.status}</b></div><div><span>Observed ledger</span><b>{readiness.ledger?.toLocaleString()??"—"}</b></div><div><span>Prepared swap</span><b>{registryReady?"Available":"Blocked"}</b></div>{swapContract&&<div><span>Swap</span><b title={swapContract}>{shortId(swapContract)}</b></div>}{routerContract&&<div><span>Router</span><b title={routerContract}>{shortId(routerContract)}</b></div>}{factoryContract&&<div><span>Factory</span><b title={factoryContract}>{shortId(factoryContract)}</b></div>}</div>:<p className="contract-meta-empty">{readinessError||"Checking verified Testnet readiness…"}</p>}</Card>
    <Card className="trade-note"><Info/><div><b>{classicPair?"Stellar DEX":registryBlocked?"Writes disabled":registryReady?"Simulation required":"Read-only quotes"}</b><p>{classicPair?"Your wallet signs a path payment to your own account with the reviewed minimum received. A receiving trustline is required for issued assets.":registryBlocked?registryReason:registryReady?"VELTRIXAE independently simulates prepared transactions before asking your wallet to sign.":"Quotes show estimated output. Swap preparation requires a verified, funded route."}</p></div></Card></aside></div>;
}
