"use client";

import { useActionFeedback } from "./action-feedback";
import { Copy, RefreshCw, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { testnetPassphrase } from "@/lib/testnet-links";
import { readError, submitCircle } from "@/lib/workspace-request";
import { openTestnetWallet } from "./stellar-wallet";

function CopyField({ label, value }: { label: string; value: string }) {
  const notify = useActionFeedback();
  const input = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const [copied, setCopied] = useState(false);
  return (
    <div className="invite-box">
      <label htmlFor={fieldId}>{label}</label>
      <div className="invite-input">
        <input id={fieldId} ref={input} value={value} readOnly onFocus={(event) => event.target.select()} />
        <button className="button button-secondary" type="button" aria-label={`Copy ${label.toLowerCase()}`} onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            notify({ tone: "success", title: `${label} copied` });
          } catch {
            notify({ tone: "error", title: "Could not copy payment details", detail: "Select and copy the field manually." });
            input.current?.focus();
          }
        }}><Copy size={15} /> {copied ? "Copied" : "Copy"}</button>
      </div>
    </div>
  );
}

export function PaymentInstructions({ circleId, source, address, issuer, memo, amount }: {
  circleId: string; source: string | null; address: string; issuer: string; memo: string; amount: string;
}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const router = useRouter();
  const notify = useActionFeedback();

  async function pay() {
    setBusy(true);
    try {
      const { freighter, address } = await openTestnetWallet();
      if (address !== source) throw new Error("Select the wallet locked to this circle in Varial.");
      const path = `/api/circles/${circleId}/payment`;
      const prepared = await submitCircle<{ state: "PREPARED"; xdr: string; address: string } | { state: "CONFIRMED"; hash: string }>(`${path}/prepare`, {});
      let receipt;
      if (prepared.state === "CONFIRMED") {
        receipt = { hash: prepared.hash, confirmed: true };
      } else {
        if (prepared.address !== address) throw new Error("The prepared payment uses a different wallet. Refresh the circle.");
        const signed = await freighter.signTransaction(prepared.xdr, { address, networkPassphrase: testnetPassphrase });
        if (signed.error || !signed.signedTxXdr || signed.signerAddress !== address) throw new Error("Approve the payment in the selected wallet to continue.");
        receipt = await submitCircle<{ hash: string; confirmed: boolean }>(`${path}/submit`, { xdr: signed.signedTxXdr });
      }
      if (receipt.confirmed) setSent(true);
      notify({
        tone: receipt.confirmed ? "success" : "error",
        title: receipt.confirmed ? "Payment confirmed on Testnet" : "Payment failed on Testnet",
        detail: receipt.confirmed ? "The circle will update after reconciling the ledger." : "Stellar recorded a failed transaction.",
        transactionHash: receipt.hash,
      });
      router.refresh();
    } catch (cause) {
      notify({ tone: "error", title: "Payment could not complete", detail: readError(cause) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="payment-instructions">
      {!source ? <p>This older circle has no verified wallet for your slot. Contact the circle operator before sending funds.</p> : <>
        <p className="workspace-description">Pay exactly <strong>{amount} test USDC</strong> from your verified circle wallet.</p>
        <button className="button button-primary" type="button" disabled={busy || sent} onClick={() => void pay()}>
          <Wallet size={16} /> {sent ? "Confirmed on Stellar" : busy ? "Waiting for payment…" : "Pay with Stellar wallet"}
        </button>
        <details>
          <summary>Payment details</summary>
          <CopyField label="Circle address" value={address} />
          <CopyField label="Your text memo" value={memo} />
          <CopyField label="USDC issuer" value={issuer} />
        </details>
      </>}
    </div>
  );
}

export function RefreshPaymentStatus({ auto = true }: { auto?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!auto) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => clearInterval(interval);
  }, [auto, router]);
  return <button className="button button-secondary" type="button" onClick={() => router.refresh()}><RefreshCw size={15} /> Refresh status</button>;
}
