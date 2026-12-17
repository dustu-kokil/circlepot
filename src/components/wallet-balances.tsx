"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LoadingSkeleton } from "./loading-skeleton";

type Balance = { status: "ready"; xlm: string; usdc: string | null; issuer?: string } |
  { status: "unfunded" | "unavailable" | "rate-limited" };
const statusText = {
  unavailable: "Balances temporarily unavailable",
  "rate-limited": "Too many balance checks. Try again in a minute.",
};

export function WalletBalances() {
  const [result, setResult] = useState<Balance | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
    async function load() {
      try {
        const response = await fetch("/api/wallet/balance", { signal });
        const balance = response.ok ? await response.json() as Balance
          : { status: response.status === 429 ? "rate-limited" as const : "unavailable" as const };
        if (!controller.signal.aborted) setResult(balance);
      } catch {
        if (!controller.signal.aborted) setResult({ status: "unavailable" });
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="wallet-balances">
      <div aria-live="polite">
        {!result ? <LoadingSkeleton label="Checking balances…" layout="field" /> : result.status === "ready" ? (
            <dl>
              <div><dt>Test XLM</dt><dd>{result.xlm}</dd></div>
              <div><dt>Test USDC</dt><dd>{result.usdc ??
                <Link href="/guide#testnet-usdc" title={result.issuer ? `Testnet issuer: ${result.issuer}` : undefined}>
                  Set up Testnet USDC
                </Link>}
              </dd></div>
            </dl>
          ) : result.status === "unfunded" ? <Link href="/guide#testnet-usdc">Get Testnet XLM</Link> : statusText[result.status]}
      </div>
      <button type="button" className="site-button site-button-outline wallet-balance-refresh" aria-label="Refresh wallet balances"
        disabled={!result} onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>
        <RefreshCw size={16} />
      </button>
    </div>
  );
}
