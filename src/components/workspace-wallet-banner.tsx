import { ArrowUpRight, Wallet } from "lucide-react";
import Link from "next/link";
import { testnetAccountUrl } from "@/lib/testnet-links";
import { getLinkedWallet } from "@/server/db/workspace";
import { WalletBalances } from "./wallet-balances";

export async function WorkspaceWalletBanner({ userId }: { userId: string }) {
  const address = await getLinkedWallet(userId).catch(() => undefined);
  return (
    <section className="wallet-banner" aria-label="Stellar Testnet wallet">
      <div className="wallet-banner-heading">
        <span className="landing-icon"><Wallet size={18} /></span>
        <div>
          <h2>{address ? "Wallet connected" : address === null ? "Connect a Stellar wallet" : "Wallet status unavailable"}</h2>
          {address ? (
            <a className="wallet-address site-text-link" href={testnetAccountUrl(address)} target="_blank" rel="noreferrer"
              aria-label={`View Stellar Testnet account ${address}`}>
              <code>{address.slice(0, 8)}…{address.slice(-6)}</code><ArrowUpRight size={14} />
            </a>
          ) : <p>Stellar Testnet</p>}
        </div>
      </div>
      {address && <WalletBalances key={address} />}
      <Link className="site-button site-button-outline" href="/profile?tab=payout">{address === null ? "Connect wallet" : "Manage wallet"}</Link>
    </section>
  );
}
