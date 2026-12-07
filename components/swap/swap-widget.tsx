"use client";

import { ArrowDown, CheckCircle2, ChevronDown, ExternalLink, Info, LoaderCircle, RefreshCw, Route, Settings2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { contractRegistry, isWriteEnabled } from "@/lib/config";
import { api, ApiError } from "@/lib/api/client";
import type { Quote, QuoteRequest, Readiness, Token } from "@/lib/api/schemas";
import { fromBaseUnits, quoteRate, toBaseUnits } from "@/lib/amounts";
import { reviewPreparedSwap, reviewSignedSwap } from "@/lib/stellar/verified-swap";
import { simulateTransactionXdr, submitSignedTransactionXdr } from "@/lib/stellar/simulation";
import { assetCode } from "@/lib/stellar/horizon";
import { useAccount } from "@/components/wallet/account-provider";
import { WalletButton } from "@/components/wallet/wallet-button";
import { useWallet } from "@/components/wallet/wallet-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TokenSelector } from "./token-selector";

type Status="idle"|"quoting"|"preparing"|"simulating"|"signing"|"submitting"|"confirming"|"success"|"error";
const isPending=(status:Status)=>["preparing","simulating","signing","submitting","confirming"].includes(status);
const explorerTx=(hash:string)=>`https://stellar.expert/explorer/testnet/tx/${hash}`;
const shortId=(id:string)=>id.length>12?`${id.slice(0,6)}…${id.slice(-4)}`:id;

export function SwapWidget(){
  const wallet=useWallet(); const {account}=useAccount();
  const [assets,setAssets]=useState<Token[]>([]); const [sell,setSell]=useState<Token>(); const [buy,setBuy]=useState<Token>();
  const [amount,setAmount]=useState(""); const [slippage,setSlippage]=useState(50); const [settings,setSettings]=useState(false);
  const [quote,setQuote]=useState<Quote>(); const [status,setStatus]=useState<Status>("idle"); const [message,setMessage]=useState(""); const [hash,setHash]=useState(""); const [assetError,setAssetError]=useState(""); const [now,setNow]=useState(()=>Date.now());
  const [connectionAttempt,setConnectionAttempt]=useState(0);
  const [quoteAttempt,setQuoteAttempt]=useState(0);
  const [readiness,setReadiness]=useState<Readiness>(); const [readinessError,setReadinessError]=useState(""); const [preparedFee,setPreparedFee]=useState<string>(""); const [preparedContracts,setPreparedContracts]=useState<{swap?:string;router?:string;factory?:string}>();

  useEffect(() => {
    const controller = new AbortController();
    void api.tokens(controller.signal).then(({ tokens }) => {
      if (controller.signal.aborted) return;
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

  const request=useMemo<QuoteRequest|undefined>(()=>{if(!sell||!buy||!amount)return;try{const units=toBaseUnits(amount,sell.decimals);if(BigInt(units)<=0n)return;return{tokenIn:sell.contract,tokenOut:buy.contract,amount:units,kind:"exactIn",slippageBps:slippage,maxHops:3}}catch{return}},[amount,buy,sell,slippage]);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    let expiryTimer: number | undefined;
    const timer = window.setTimeout(async () => {
      setStatus("quoting");
      setMessage("");
      try {
        const result = await api.quote(request, controller.signal);
        if (controller.signal.aborted) return;
        setQuote(result);
        setNow(Date.now());
        setStatus("idle");
        expiryTimer = window.setTimeout(() => setNow(Date.now()), Math.max(0, result.expiresAt - Date.now() + 50));
      } catch (error) {
        if (controller.signal.aborted) return;
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "Quote failed.");
      }
    }, 500);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(expiryTimer);
    };
  }, [request, quoteAttempt]);

  const balance=useMemo(()=>{if(!sell||!account)return"—";const found=account.balances.find(item=>assetCode(item)===sell.asset?.code&&(!sell.asset?.issuer||item.asset_issuer===sell.asset.issuer));return found?found.balance:"0"},[account,sell]);
  const expired=Boolean(quote&&quote.expiresAt<=now);
  const canPrepare=Boolean(quote&&!expired);
  const localRegistryReady=isWriteEnabled();
  const registryReady=Boolean(readiness?.swapPreparationAvailable)&&localRegistryReady;
  const registryBlocked=Boolean(readinessError)||Boolean(readiness&&!registryReady);
  const registryReason=readinessError?readinessError:readiness?.deployment.code==="RESTORATION_REQUIRED"?"The Testnet AMM state needs restoration before writes can be verified.":readiness?.deployment.status==="not-configured"?"No replacement AMM is configured on Stellar Testnet.":readiness?.deployment.status==="failed"?"The Testnet AMM could not be verified.":readiness?.aggregator.status==="not-deployed"?"There is no deployed aggregator yet on Stellar Testnet.":readiness?.liquidity.status==="empty"?"The verified Testnet AMM has no pools yet.":readiness?.liquidity.status==="unfunded"?"The verified Testnet AMM has no funded pools yet.":readiness?.blockers.length?`Backend gate: ${readiness.blockers.join(", ")}.`:!localRegistryReady?"The frontend has no verified Testnet contracts configured.":"";
  const action=useMemo(()=>{if(wallet.status!=="connected")return"Connect wallet";if(!wallet.correctNetwork)return"Switch wallet to Testnet";if(registryBlocked)return"Contracts unverified — writes disabled";if(assetError)return"Aggregator unavailable";if(!sell||!buy)return"No supported pair";if(status==="quoting")return"Requesting live quote…";if(!quote)return"Enter an amount";if(expired)return"Quote expired — re-quote to continue";return"Prepare swap"},[assetError,buy,expired,quote,registryBlocked,sell,status,wallet.correctNetwork,wallet.status]);

  const execute=async()=>{if(wallet.status!=="connected"||!wallet.correctNetwork||!registryReady||!quote||!wallet.address||!request||!canPrepare||isPending(status))return;
    try{
      setStatus("preparing");setMessage("Refreshing the quote and preparing an unsigned transaction…");
      const prepared=await api.prepareSwap(request,wallet.address);
      const expectedHash=reviewPreparedSwap(prepared,quote,request,wallet.address,contractRegistry.swap.contractId);
      setPreparedFee(prepared.totalFee);setPreparedContracts({swap:prepared.aggregator,router:prepared.contractIds?.router,factory:prepared.contractIds?.factory});
      setStatus("simulating");setMessage(`Independently simulating on Stellar Testnet. Estimated total fee: ${fromBaseUnits(prepared.totalFee,7,7)} XLM.`);
      await simulateTransactionXdr(prepared.transactionXdr);
      setStatus("signing");setMessage("Review the contract, limits, fee, and expiry in your wallet before approving.");
      const signed=await wallet.signTransaction(prepared.transactionXdr);
      reviewSignedSwap(signed,expectedHash);
      setStatus("submitting");setMessage("Submitting the signed envelope directly to Stellar RPC…");
      const transactionHash=await submitSignedTransactionXdr(signed);setHash(transactionHash);setStatus("confirming");setMessage("Transaction accepted by RPC. Waiting for final status…");
      for(let attempt=0;attempt<30;attempt++){const result=await api.transaction(transactionHash);if(result.status==="SUCCESS"){setStatus("success");setMessage("Swap finalized successfully.");return}if(result.status==="FAILED")throw new Error(result.failure||"The transaction failed on Stellar.");await new Promise(resolve=>setTimeout(resolve,2000))}
      setStatus("success");setMessage("Transaction submitted, but final status is still unknown. Check the explorer before retrying.");
    }catch(error){setStatus("error");setMessage(error instanceof ApiError||error instanceof Error?error.message:"Swap failed.")}
  };

  const clearQuote=()=>{setQuote(undefined);setHash("");setMessage("");setPreparedFee("");setPreparedContracts(undefined);setStatus("idle")};
  const requote = () => {
    if (!request) return;
    clearQuote();
    setQuoteAttempt((current) => current + 1);
  };
  const retryConnection = () => {
    clearQuote();
    setAssetError("");
    setReadinessError("");
    setReadiness(undefined);
    setConnectionAttempt((current) => current + 1);
    setQuoteAttempt((current) => current + 1);
  };
  const pending=isPending(status); const output=quote&&buy?fromBaseUnits(quote.amountOut,buy.decimals):"";
  const swapContract=preparedContracts?.swap;
  const routerContract=preparedContracts?.router;
  const factoryContract=preparedContracts?.factory;
  return <div className="swap-layout"><Card className="swap-card"><div className="swap-card-head"><div><h2>Swap</h2><span>Stellar Testnet</span></div><button type="button" aria-label="Swap settings" aria-expanded={settings} disabled={pending} onClick={()=>setSettings(!settings)}><Settings2/></button></div>
    {settings&&<fieldset className="swap-settings" disabled={pending}><label>Slippage tolerance<div><button type="button" className={slippage===10?"active":""} aria-pressed={slippage === 10} onClick={() => { if (slippage !== 10) { clearQuote(); setSlippage(10); } }}>0.1%</button><button type="button" className={slippage===50?"active":""} aria-pressed={slippage === 50} onClick={() => { if (slippage !== 50) { clearQuote(); setSlippage(50); } }}>0.5%</button><button type="button" className={slippage===100?"active":""} aria-pressed={slippage === 100} onClick={() => { if (slippage !== 100) { clearQuote(); setSlippage(100); } }}>1.0%</button></div></label><div className="settings-note"><b>Quote lifetime</b><span>Set by the backend from current ledger state.</span></div></fieldset>}
    <div className="swap-input"><div><span>You pay</span><small>Balance {balance}{sell?` ${sell.symbol}`:""}</small></div><div><input aria-label="Sell amount" disabled={pending} inputMode="decimal" placeholder="0.00" value={amount} onChange={event=>{const next=event.target.value;if(/^\d*(?:\.\d*)?$/.test(next)){clearQuote();setAmount(next)}}}/><TokenSelector assets={assets.filter(asset=>asset.contract!==buy?.contract)} selected={sell} onSelect={token=>{clearQuote();setSell(token)}} label="Select asset to sell" disabled={pending}/></div></div>
    <button type="button" className="direction-button" aria-label="Reverse swap assets" disabled={pending||!sell||!buy} onClick={()=>{if(sell&&buy){clearQuote();setSell(buy);setBuy(sell);setAmount("")}}}><ArrowDown/></button>
    <div className="swap-input"><div><span>You receive</span><small>Estimated output</small></div><div><input aria-label="Estimated buy amount" placeholder={status==="quoting"?"Quoting…":"0.00"} readOnly value={output}/><TokenSelector assets={assets.filter(asset=>asset.contract!==sell?.contract)} selected={buy} onSelect={token=>{clearQuote();setBuy(token)}} label="Select asset to receive" disabled={pending}/></div></div>
    {quote&&sell&&buy&&<div className="quote-summary"><div><span>Rate</span><b>1 {sell.symbol} = {quoteRate(quote.amountIn,sell.decimals,quote.amountOut,buy.decimals)} {buy.symbol}</b></div><div><span>Price impact</span><b className={quote.selectedRoute.priceImpactBps>500?"impact-high":""}>{(quote.selectedRoute.priceImpactBps/100).toFixed(2)}%</b></div><div><span>Minimum received</span><b>{fromBaseUnits(quote.minimumReceived,buy.decimals)} {buy.symbol}</b></div><div><span>Slippage tolerance</span><b>{(slippage/100).toFixed(2)}%</b></div><div><span>Network fee</span><b>{preparedFee?`${fromBaseUnits(preparedFee,7,7)} XLM`:"Available after preparation"}</b></div><div><span>Quote expires</span><b>{new Date(quote.expiresAt).toLocaleTimeString()}</b></div></div>}
    {expired&&<div className="quote-expired" role="alert"><XCircle/><span>This quote has expired. Re-quote to continue.</span><Button type="button" onClick={requote} disabled={pending}><RefreshCw/>Re-quote</Button></div>}
    {wallet.status !== "connected" ? (
      <div className="swap-wallet-action"><WalletButton /></div>
    ) : (
      <Button className="execute-swap" disabled={pending||!wallet.correctNetwork||!registryReady||!canPrepare} onClick={execute}>{pending&&<LoaderCircle className="spin"/>}{action}</Button>
    )}
    {(readinessError || assetError) && <Button className="swap-retry" variant="secondary" onClick={retryConnection}>Retry connection</Button>}
    {status === "error" && request && !hash && !readinessError && !assetError && <Button className="swap-retry" variant="secondary" onClick={requote}>Refresh quote</Button>}
    {(registryBlocked||assetError||message)&&<div className={`tx-message ${registryBlocked||assetError?"error":status}`} role={registryBlocked||assetError||status==="error"?"alert":"status"}>{status==="success"?<CheckCircle2/>:registryBlocked||assetError||status==="error"?<XCircle/>:<LoaderCircle className="spin"/>}<span>{registryBlocked?`Write actions disabled: ${registryReason}`:assetError||message}{hash&&<a href={explorerTx(hash)} target="_blank" rel="noreferrer">View on Stellar Expert <ExternalLink/></a>}</span></div>}
  </Card><aside className="swap-side"><Card className="route-card"><div className="panel-head"><h2>Route preview</h2><Route/></div>{quote&&sell&&buy?<><div className="route-path"><span>{sell.symbol}</span>{quote.selectedRoute.pools.map((pool,index)=><div key={pool}><ChevronDown/><small>{quote.selectedRoute.protocol} · {shortId(pool)}</small><b>{index===quote.selectedRoute.pools.length-1?buy.symbol:"Hop"}</b></div>)}</div><p>Observed at ledger {quote.ledger.toLocaleString()}. Metadata labels are sourced on-chain but are not issuer endorsements.</p></>:<div className="empty-state"><Route/><b>No live route yet</b><p>Select two API-supported tokens and enter an amount to request a current route.</p></div>}</Card>
    <Card className="contract-card"><div className="panel-head"><h2>Backend readiness</h2>{registryReady?<ShieldCheck/>:<ShieldAlert/>}</div>{readiness?<div className="contract-meta"><div><span>Network</span><b>{readiness.networkVerified?"Stellar Testnet verified":"Network unavailable"}</b></div><div><span>Deployment</span><b className={readiness.deployment.status==="verified"?"verified":"unverified"}>{readiness.deployment.status}</b></div><div><span>Liquidity</span><b>{readiness.liquidity.status}</b></div><div><span>Aggregator</span><b>{readiness.aggregator.status}</b></div><div><span>Observed ledger</span><b>{readiness.ledger?.toLocaleString()??"—"}</b></div><div><span>Prepared swap</span><b>{registryReady?"Available":"Blocked"}</b></div>{swapContract&&<div><span>Swap</span><b title={swapContract}>{shortId(swapContract)}</b></div>}{routerContract&&<div><span>Router</span><b title={routerContract}>{shortId(routerContract)}</b></div>}{factoryContract&&<div><span>Factory</span><b title={factoryContract}>{shortId(factoryContract)}</b></div>}</div>:<p className="contract-meta-empty">{readinessError||"Checking verified Testnet readiness…"}</p>}</Card>
    <Card className="trade-note"><Info/><div><b>{registryBlocked?"Writes disabled":registryReady?"Simulation required":"Read-only quotes"}</b><p>{registryBlocked?registryReason:registryReady?"VELTRIXAE independently simulates prepared transactions before asking your wallet to sign.":"Quotes show estimated output. Swap preparation requires a verified, funded route."}</p></div></Card></aside></div>;
}
