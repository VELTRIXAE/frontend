"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getNetworkHealth, getStellarAccount, type NetworkHealth, type StellarAccount } from "@/lib/stellar/horizon";
import { useWallet } from "./wallet-provider";

type AccountContextValue = { account?: StellarAccount; health?: NetworkHealth; loading: boolean; error?: string; refreshedAt?: Date; refresh: () => Promise<void> };
const AccountContext = createContext<AccountContextValue | null>(null);
export function AccountProvider({ children }: { children: React.ReactNode }) {
  const wallet = useWallet(); const [loadedAccount,setLoadedAccount] = useState<{ address: string; data: StellarAccount }>(); const [health,setHealth] = useState<NetworkHealth>(); const [loading,setLoading] = useState(false); const [error,setError] = useState<string>(); const [refreshedAt,setRefreshedAt] = useState<Date>();
  const { address, onNetworkChange, error: walletError } = wallet;
  const generation = useRef(0);
  const account = loadedAccount?.address === address ? loadedAccount?.data : undefined;
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(undefined);
    const [network, walletAccount] = await Promise.allSettled([
      getNetworkHealth(),
      address ? getStellarAccount(address) : Promise.resolve(undefined),
    ]);
    if (current !== generation.current) return;
    setHealth(network.status === "fulfilled" ? network.value : undefined);
    if (walletAccount.status === "fulfilled" && address && walletAccount.value) {
      setLoadedAccount({ address, data: walletAccount.value });
    } else {
      setLoadedAccount(undefined);
    }
    const failure = walletAccount.status === "rejected" ? walletAccount.reason : !address && network.status === "rejected" ? network.reason : undefined;
    if (failure) setError(failure instanceof Error ? failure.message : "Stellar data is unavailable.");
    if (network.status === "fulfilled" || walletAccount.status === "fulfilled" && walletAccount.value) {
      setRefreshedAt(new Date());
    }
    setLoading(false);
  }, [address]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => {
      generation.current += 1;
      window.clearTimeout(timer);
    };
  }, [refresh]);
  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [refresh]);
  useEffect(() => onNetworkChange?.(() => { void refresh(); }), [onNetworkChange, refresh]);
  const displayedError = walletError ?? error;
  const value=useMemo(()=>({account,health,loading,error:displayedError,refreshedAt,refresh}),[account,health,loading,displayedError,refreshedAt,refresh]);
  return (
    <AccountContext.Provider value={value}>
      {displayedError ? (
        <p role="alert" aria-live="assertive" className="sr-only">
          {displayedError}
        </p>
      ) : null}
      {children}
    </AccountContext.Provider>
  );
}
export function useAccount(){const value=useContext(AccountContext);if(!value)throw new Error("useAccount must be used inside AccountProvider");return value}
