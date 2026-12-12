"use client";

import { useEffect, useRef } from "react";
import { useActionFeedback } from "./action-feedback";

type PaymentState = {
  round: number | null;
  hash: string | null;
  exceptions: { id: string; hash: string }[];
  status: string | null;
  payoutStatus: string | null;
  payoutHash: string | null;
  setupReason: string | null;
};

export function ContributionFeedback({ round, hash, exceptions, status, payoutStatus, payoutHash, setupReason }: PaymentState) {
  const previous = useRef<PaymentState | null>(null);
  const notify = useActionFeedback();

  useEffect(() => {
    const before = previous.current;
    previous.current = { round, hash, exceptions, status, payoutStatus, payoutHash, setupReason };
    if (!before) return;

    if (hash && (before.round !== round || before.hash !== hash)) {
      notify({ tone: "success", title: "Contribution confirmed", detail: "Your payment is recorded on Stellar Testnet.", transactionHash: hash });
    }
    for (const exception of exceptions.filter(({ id }) => !before.exceptions.some((entry) => entry.id === id))) {
      notify({ tone: "error", title: "Payment needs review", detail: "Open Payments to review for the transfer details.", transactionHash: exception.hash });
    }
    if (payoutHash && before.payoutHash !== payoutHash) {
      notify({ tone: "success", title: "Payout confirmed on Testnet", transactionHash: payoutHash });
    }
    if (status === "ON_HOLD" && (before.round !== round || before.status !== status)) {
      notify({ tone: "error", title: "Round on hold", detail: "The contribution grace period ended." });
    }
    if (setupReason && before.setupReason !== setupReason &&
        (setupReason.startsWith("HORIZON_") || setupReason === "LEDGER_HISTORY_GAP" || setupReason === "JOB_RETRY")) {
      notify({ tone: "error", title: "Stellar check could not complete", detail: "Check the contribution panel for details." });
    }
    if (payoutStatus === "BLOCKED" && before.payoutStatus !== payoutStatus) {
      notify({ tone: "error", title: "Settlement is on hold", detail: "The rehearsal is recorded. Provider and custody verification are pending." });
    }
  }, [round, hash, exceptions, status, payoutStatus, payoutHash, setupReason, notify]);

  return null;
}
