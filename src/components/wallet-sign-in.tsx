"use client";

import { Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { testnetPassphrase } from "@/lib/testnet-links";
import { readError, submitCircle } from "@/lib/workspace-request";
import { useActionFeedback } from "./action-feedback";
import { openTestnetWallet } from "./stellar-wallet";

type Wallet = "varial" | "albedo";
const endpoint = "/api/auth/stellar";

export function WalletSignIn({ mode, next }: { mode: "sign-in" | "link"; next?: string }) {
  const notify = useActionFeedback();
  const router = useRouter();
  const [pending, setPending] = useState<Wallet>();
  const [albedoChallenge, setAlbedoChallenge] = useState<{ address: string; xdr: string }>();

  async function challenge(address: string) {
    return submitCircle<{ xdr: string }>(endpoint, { phase: "challenge", address, mode }, AbortSignal.timeout(15_000));
  }

  async function complete(xdr: string) {
    const result = await submitCircle<{ next: string }>(endpoint, { phase: "verify", xdr, next }, AbortSignal.timeout(15_000));
    if (mode === "link") {
      notify({ tone: "success", title: "Wallet sign-in enabled" });
      router.refresh();
      return;
    }
    window.location.assign(result.next + (result.next.includes("?") ? "&" : "?") + "auth=signed-in");
  }

  async function verify(wallet: Wallet) {
    setPending(wallet);
    try {
      if (wallet === "albedo") {
        const { default: albedo } = await import("@albedo-link/intent");
        if (!albedoChallenge) {
          const { pubkey } = await albedo.publicKey({ token: crypto.randomUUID() });
          setAlbedoChallenge({ address: pubkey, ...await challenge(pubkey) });
          return;
        }
        const signed = await albedo.tx({ xdr: albedoChallenge.xdr, pubkey: albedoChallenge.address,
          network: "testnet", submit: false, description: "Verify your CirclePot sign-in" });
        setAlbedoChallenge(undefined);
        await complete(signed.signed_envelope_xdr);
        return;
      }
      setAlbedoChallenge(undefined);
      const { freighter: varial, address } = await openTestnetWallet();
      const { xdr } = await challenge(address);
      const signed = await varial.signTransaction(xdr, { address, networkPassphrase: testnetPassphrase });
      if (signed.error || signed.signerAddress !== address || !signed.signedTxXdr) throw new Error("Approve the sign-in request in Varial to continue.");
      await complete(signed.signedTxXdr);
    } catch (error) {
      setAlbedoChallenge(undefined);
      notify({ tone: "error", title: "Wallet verification could not complete", detail: readError(error) });
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="sign-in-form">
      <button className="site-button site-button-ink" type="button" disabled={Boolean(pending)} onClick={() => void verify("varial")}>
        <Wallet size={18} /> {pending === "varial" ? "Waiting for Varial…" : "Continue with Varial"}
      </button>
      <button className="site-button site-button-outline" type="button" disabled={Boolean(pending)} onClick={() => void verify("albedo")}>
        <Wallet size={18} /> {pending === "albedo" ? "Waiting for Albedo…" : albedoChallenge ? "Sign with Albedo" : "Continue with Albedo"}
      </button>
      {albedoChallenge ? <p role="status">Select Sign with Albedo to approve the sign-in challenge.</p>
        : <p>On your first visit, your wallet may ask for permission to connect before you sign in.</p>}
    </div>
  );
}
