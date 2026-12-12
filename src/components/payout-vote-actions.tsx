"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionFeedback } from "./action-feedback";
import { readError, submitCircle } from "@/lib/workspace-request";
import type { PayoutVoteInput } from "@/server/domain/payouts/rules";

export function PayoutVoteActions({ intentId, revision }: { intentId: string; revision: number }) {
  const router = useRouter();
  const notify = useActionFeedback();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function vote(decision: PayoutVoteInput["decision"]) {
    setError("");
    startTransition(async () => {
      try {
        await submitCircle(`/api/intents/${intentId}/vote`, { revision, decision });
        notify({ tone: "success", title: decision === "APPROVE" ? "Approval recorded" : "Rejection recorded", detail: "Your vote applies to the payout rehearsal." });
        router.refresh();
      } catch (cause) {
        const message = readError(cause);
        setError(message);
        notify({ tone: "error", title: "Vote could not be recorded", detail: message });
      }
    });
  }

  return (
    <div className="workspace-action">
      {error && <p className="notice notice-error">{error}</p>}
      <div className="intro-actions">
        <button className="button button-primary" type="button" disabled={pending} onClick={() => vote("APPROVE")}>Approve rehearsal</button>
        <button className="button button-secondary" type="button" disabled={pending} onClick={() => vote("REJECT")}>Reject rehearsal</button>
      </div>
    </div>
  );
}
