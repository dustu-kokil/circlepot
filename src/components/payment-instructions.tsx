"use client";

import { useActionFeedback } from "./action-feedback";
import { Copy, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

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

export function PaymentInstructions({ address, issuer, memo, amount }: { address: string; issuer: string; memo: string; amount: string }) {
  return (
    <div className="payment-instructions">
      <p className="workspace-description">Send exactly <strong>{amount} USDC</strong> from a Stellar Testnet wallet. Enter the text memo so the payment is assigned to you.</p>
      <CopyField label="Circle address" value={address} />
      <CopyField label="Your text memo" value={memo} />
      <CopyField label="USDC issuer" value={issuer} />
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
