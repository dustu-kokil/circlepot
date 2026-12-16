"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

type Balance = { status: "ready"; xlm: string; usdc: string | null } |
  { status: "unfunded" | "unavailable" | "rate-limited" };
const statusText = {
  loading: "Checking balances…",
  unfunded: "Wallet needs Testnet XLM",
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
      <div role="status" aria-live="polite">
        {result?.status === "ready" ? (
            <dl>
              <div><dt>Test XLM</dt><dd>{result.xlm}</dd></div>
              <div><dt>Test USDC</dt><dd>{result.usdc ?? "Add trustline"}</dd></div>
            </dl>
          ) : statusText[result?.status ?? "loading"]}
      </div>
      <button type="button" className="site-button site-button-outline wallet-balance-refresh" aria-label="Refresh wallet balances"
        disabled={!result} onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>
        <RefreshCw size={16} />
      </button>
    </div>
  );
}
