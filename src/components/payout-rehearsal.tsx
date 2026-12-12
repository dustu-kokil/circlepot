import { ShieldCheck } from "lucide-react";
import { formatUsdc } from "@/lib/stellar-amount";
import type { payoutRehearsalView } from "@/server/domain/payouts/rehearsal";
import { RefreshPaymentStatus } from "./payment-instructions";
import { PayoutVoteActions } from "./payout-vote-actions";

type Proposal = NonNullable<Awaited<ReturnType<typeof payoutRehearsalView>>>;
const number = new Intl.NumberFormat("en");
const statusCopy = {
  AWAITING_APPROVAL: "Awaiting member approval",
  APPROVED: "Approved · readiness check queued",
  DECLINED: "Declined · approval threshold cannot be reached",
  BLOCKED: "Approved · sandbox settlement unavailable",
  SETTLED: "Testnet payout confirmed",
};

export function PayoutRehearsal({ proposal }: { proposal: Proposal | null }) {
  return (
    <section className="card" aria-labelledby="payout-rehearsal-title">
      <div className="section-heading">
        <span className="tile-icon"><ShieldCheck size={19} /></span>
        <div><h2 id="payout-rehearsal-title">Payout rehearsal</h2><p>Votes in this rehearsal leave the testnet funds in the pot.</p></div>
      </div>
      {proposal ? (
        <>
          <dl className="workspace-terms">
            <div><dt>Recipient</dt><dd>Slot {proposal.recipientSlot} · Vietnam demo</dd></div>
            <div><dt>Pot</dt><dd>{formatUsdc(proposal.gross)} USDC</dd></div>
            <div><dt>Sample estimate</dt><dd>{number.format(BigInt(proposal.estimate))} {proposal.currency}</dd></div>
            <div><dt>Sample minimum</dt><dd>{number.format(BigInt(proposal.minimum))} {proposal.currency}</dd></div>
            <div><dt>Sample fee</dt><dd>{formatUsdc(proposal.fee)} USDC</dd></div>
            <div><dt>Approvals</dt><dd>{proposal.approvals} of {proposal.threshold} required</dd></div>
          </dl>
          <p className="section-note" role="status">{statusCopy[proposal.status]} · Proposal {proposal.revision}, round {proposal.roundNumber}</p>
          {proposal.ownVote && <p className="workspace-description">Your vote: {proposal.ownVote === "APPROVE" ? "Approved" : "Rejected"}</p>}
          {proposal.status === "AWAITING_APPROVAL" && !proposal.ownVote && <PayoutVoteActions intentId={proposal.id} revision={proposal.revision} />}
          {["APPROVED", "AWAITING_APPROVAL"].includes(proposal.status) && <div className="workspace-action"><RefreshPaymentStatus /></div>}
        </>
      ) : (
        <div className="workspace-action">
          <p className="workspace-description">The funded round is queued for proposal preparation.</p>
          <RefreshPaymentStatus />
        </div>
      )}
    </section>
  );
}
