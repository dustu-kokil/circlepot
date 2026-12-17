"use client";

import { ArrowUpRight, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { testnetAccountUrl, testnetPassphrase } from "@/lib/testnet-links";
import { readError, submitCircle } from "@/lib/workspace-request";
import { useActionFeedback } from "./action-feedback";

export async function openTestnetWallet() {
  const freighter = await import("@stellar/varial-sdk");
  const connection = await freighter.isConnected();
  if (!connection.isConnected) throw new Error("Install the Varial browser extension, then try again.");
  const connectedAccount = await freighter.getAddress();
  const account = connectedAccount.address && !connectedAccount.error ? connectedAccount : await freighter.requestAccess();
  if (account.error || !account.address) throw new Error("Wallet access was declined or the wallet is locked.");
  const network = await freighter.getNetworkDetails();
  if (network.networkPassphrase !== testnetPassphrase) throw new Error("Switch Varial to Stellar Testnet, then try again.");
  return { freighter, address: account.address };
}

export function StellarWallet({ address }: { address: string | null }) {
  const router = useRouter();
  const notify = useActionFeedback();
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    try {
      const { freighter, address } = await openTestnetWallet();
      const { challenge } = await submitCircle<{ challenge: string }>("/api/wallet/challenge", { address });
      const proof = await freighter.signMessage(challenge, { address, networkPassphrase: testnetPassphrase });
      if (proof.error || !proof.signedMessage || proof.signerAddress !== address) throw new Error("Approve wallet verification using the selected account.");
      const signature = typeof proof.signedMessage === "string" ? proof.signedMessage : proof.signedMessage.toString("base64");
      await submitCircle("/api/wallet/verify", { address, signature });
      notify({ tone: "success", title: "Stellar wallet verified", detail: "This address is available for new circles." });
      router.refresh();
    } catch (cause) {
      notify({ tone: "error", title: "Wallet could not be verified", detail: readError(cause) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="workspace-action">
      {address ? <p><a className="site-text-link" href={testnetAccountUrl(address)} target="_blank" rel="noreferrer"><code>{address}</code> <ArrowUpRight size={14} /></a></p> :
        <p>Verify your Varial wallet on Stellar Testnet. You’ll approve a message in the wallet.</p>}
      <div className="intro-actions">
        <button type="button" className="site-button site-button-outline" disabled={busy} onClick={() => void connect()}>
          <Wallet size={16} /> {busy ? "Verifying wallet…" : address ? "Change wallet" : "Connect Stellar wallet"}
        </button>
        {!address && <a className="site-text-link" href="https://varialwallet.com/" target="_blank" rel="noreferrer">Get Varial <ArrowUpRight size={14} /></a>}
      </div>
    </div>
  );
}
