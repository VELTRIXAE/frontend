"use client";
import { Search, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Token } from "@/lib/api/schemas";
import { nativeXlm } from "@/lib/config";

// These identities settled public Testnet swaps. Only the API list can enable selection.
const testnetAssets: ReadonlyArray<{ symbol: string; name: string; contract: string; issuer?: string }> = [
  nativeXlm,
  { symbol: "USDC", name: "USD Coin", contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
  { symbol: "AQUA", name: "Aquarius", contract: "CDNVQW44C3HALYNVQ4SOBXY5EWYTGVYXX6JPESOLQDABJI5FC5LTRRUE", issuer: "GAHPYWLK6YRN7CVYZOO4H3VDRZ7PVF5UJGLZCSPAEIKJE2XSWF5LAGER" },
  { symbol: "VTXTEST", name: "VELTRIXAE test token", contract: "CATUXA73GNIFNYHQC2UOMNSKITZGMXN2TBNRATWP6ELFCTLU6C6MZMKO", issuer: "GCAJANNSDG6ZRFZFPGGMZYWXZBA4YL2GW2SJMGL77S5XRU7EQFEX3LK6" },
];

const shortIssuer = (issuer: string) => `${issuer.slice(0, 7)}…${issuer.slice(-5)}`;

export type ContractVerification = "verified" | "unverified";

export function TokenSelector({ assets, selected, onSelect, label, verification, excludedContract, disabled = false }: { assets: Token[]; selected?: Token; onSelect:(asset:Token)=>void; label:string; disabled?: boolean; excludedContract?: string; verification?: Record<string, ContractVerification> }) {
  const statusFor = (asset: Token): ContractVerification | undefined => verification?.[asset.contract];
  const [open,setOpen]=useState(false); const [query,setQuery]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const triggerRef=useRef<HTMLButtonElement>(null);
  const searchRef=useRef<HTMLInputElement>(null);
  const closeSelector=()=>{setOpen(false);setQuery("");triggerRef.current?.focus()};
  useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!root.current?.contains(target))closeSelector()};document.addEventListener("pointerdown",outside);return()=>document.removeEventListener("pointerdown",outside)},[open]);
  useEffect(()=>{if(!open)return;searchRef.current?.focus()},[open]);
  // Keep the dropdown inside the viewport: open upward when there is more room above the
  // trigger, and cap its height to the available space so the list scrolls instead.
  const [placement,setPlacement]=useState<{up:boolean;maxHeight:number}>({up:false,maxHeight:440});
  useLayoutEffect(()=>{if(!open)return;const update=()=>{const rect=triggerRef.current?.getBoundingClientRect();if(!rect)return;const offset=22;const below=window.innerHeight-rect.bottom-offset;const above=rect.top-offset;const up=below<240&&above>below;setPlacement({up,maxHeight:Math.max(160,Math.min(440,Math.floor(up?above:below)))})};update();window.addEventListener("resize",update);window.addEventListener("scroll",update,true);return()=>{window.removeEventListener("resize",update);window.removeEventListener("scroll",update,true)}},[open]);
  useEffect(()=>{if(!open)return;const close=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();closeSelector()}};document.addEventListener("keydown",close);return()=>document.removeEventListener("keydown",close)},[open]);
  const selectable = useMemo(() => assets.filter(asset => asset.contract !== excludedContract), [assets, excludedContract]);
  const search = query.trim().toLowerCase();
  const matches = (symbol: string, name: string, issuer?: string) =>
    `${symbol} ${name} ${issuer ?? ""}`.toLowerCase().includes(search);
  const visible = selectable.filter(asset => matches(asset.symbol, asset.name, asset.asset?.issuer));
  const preview = testnetAssets.filter(asset => asset.contract !== excludedContract &&
    !selectable.some(token => token.contract === asset.contract) && matches(asset.symbol, asset.name, asset.issuer));
  const selectedStatus = selected ? statusFor(selected) : undefined;
  const choose = (asset: Token) => {
    if (statusFor(asset) === "unverified") return;
    onSelect(asset);
    closeSelector();
  };
  const statusTitle = (status: ContractVerification) => status === "verified"
    ? "Contract verified in the Testnet registry"
    : "Contract is not verified in the Testnet registry; write actions are disabled";

  return <div className="asset-picker" ref={root}>
    <button ref={triggerRef} className="token-select" type="button" disabled={disabled}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setOpen(true);
        }
      }}>
      {selected ? <>
        <span className="token-symbol" aria-hidden="true">{selected.symbol[0]}</span>
        {selected.symbol}
        {selectedStatus && <em className={`contract-status ${selectedStatus}`} title={statusTitle(selectedStatus)}>{selectedStatus}</em>}
      </> : "Select asset"}
      <small aria-hidden="true">⌄</small>
    </button>
    {open && <div className="asset-dropdown-wrap" style={placement.up ? { top: "auto", bottom: "calc(100% + 10px)" } : undefined}>
      <div className="token-modal" style={{ maxHeight: placement.maxHeight }} role="dialog" aria-label={label}>
        <div className="modal-head"><b>{label}</b><button type="button" onClick={closeSelector} aria-label="Close token selector"><X /></button></div>
        <label className="search-field">
          <Search aria-hidden="true" /><span className="sr-only">Search tokens</span>
          <input ref={searchRef} placeholder="Search name, symbol or issuer" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <div className="token-list">
          {visible.map(asset => {
            const status = statusFor(asset);
            return <button type="button" key={asset.contract} disabled={status === "unverified"}
              title={status ? statusTitle(status) : undefined} onClick={() => choose(asset)}>
              <span className="token-symbol" aria-hidden="true">{asset.symbol[0]}</span>
              <span><b>{asset.symbol}</b><small>{asset.name}{asset.asset?.issuer && ` · ${shortIssuer(asset.asset.issuer)}`}</small></span>
              {status && <em className={`contract-status ${status}`}>{status}</em>}
            </button>;
          })}
          {preview.length > 0 && <p className="asset-list-label">Testnet assets · swap unavailable</p>}
          {preview.map(asset => <button type="button" disabled key={asset.contract}
            title={asset.issuer ? `${asset.symbol} issued by ${asset.issuer}` : "Native Stellar asset"}>
            <span className="token-symbol" aria-hidden="true">{asset.symbol[0]}</span>
            <span><b>{asset.symbol}</b><small>{asset.name}{asset.issuer && ` · ${shortIssuer(asset.issuer)}`}</small></span>
          </button>)}
          {visible.length === 0 && preview.length === 0 && <p>No matching assets.</p>}
        </div>
      </div>
    </div>}
  </div>;
}
