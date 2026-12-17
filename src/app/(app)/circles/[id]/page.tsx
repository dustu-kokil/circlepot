import { ArrowUpRight, Check, Calendar, ListChecks, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FeedbackForm } from "@/components/feedback-form";
import { PayoutVoteActions } from "@/components/payout-vote-actions";
import { StellarPayoutTerms } from "@/components/stellar-payout-terms";
import { reopenContributionAction, reopenPayoutVoteAction, updateAuditVisibility } from "../actions";
import { CircleOrganizerActions, CircleWalletUpdate } from "@/components/circle-forms";
import { ContributionPanel } from "@/components/contribution-panel";
import { BackToCircles } from "@/components/workspace-ui";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { formatUsdc } from "@/lib/stellar-amount";
import { testnetTransactionUrl } from "@/lib/testnet-links";
import { requirePageUser } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";
import { CircleFailure, circleIdSchema } from "@/server/domain/circles/rules";
import type { CircleService } from "@/server/domain/circles/service";

const eventLabels = {
  CIRCLE_CREATED: "Circle created",
  MEMBER_JOINED: "Member joined",
  CIRCLE_STARTED: "Circle locked and wallet setup queued",
  WALLET_READY: "Testnet wallet verified and first round opened",
  PAYMENT_MATCHED: "Contribution confirmed on Stellar Testnet",
  ROUND_LATE: "Contribution grace period started",
  ROUND_HELD: "Round paused after its grace period",
  ROUND_REOPENED: "Contribution window reopened",
  ROUND_FUNDED: "Round fully funded",
  PAYOUT_PROPOSED: "Payout proposal opened",
  PAYOUT_VOTED: "Member vote recorded",
  PAYOUT_APPROVED: "Payout approved",
  PAYOUT_DECLINED: "Payout declined",
  PAYOUT_BLOCKED: "Readiness checked and settlement held",
  PAYOUT_SETTLED: "Payout verified on Stellar Testnet",
  CIRCLE_CANCELLED: "Circle closed for recovery",
  REFUND_SETTLED: "Refund verified on Stellar Testnet",
};
const statusLabels = {
  FORMING: "Inviting members",
  PROVISIONING: "Wallet setup queued",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
const shortDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
type CircleView = Awaited<ReturnType<CircleService["openDetail"]>>;
type CircleDetails = ReturnType<CircleView["load"]>;

export default async function CirclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!circleIdSchema.safeParse(id).success) notFound();
  const userId = await requirePageUser(`/circles/${id}`);
  const view = await circleService().openDetail(userId, id).catch((error: unknown) => {
    if (error instanceof CircleFailure && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const circle = view.summary;
  const details = view.load();

  return (
    <>
      <BackToCircles />
      <div className="standalone-heading workspace-heading">
        <div>
          <span className="badge badge-status"><span className="status-dot" /> {statusLabels[circle.status]}</span>
          <h1>{circle.name}</h1>
          <p>{circle.isOrganizer ? "You organize this circle." : "You belong to this circle."}</p>
        </div>
        {circle.auditSlug && <Link className="button button-secondary" href={`/audit/testnet/${circle.auditSlug}`}>Public audit <ArrowUpRight size={16} /></Link>}
      </div>
      <div className="column">
        <section className="card" aria-labelledby="terms-title">
          <div className="section-heading"><span className="tile-icon"><Calendar size={19} /></span><h2 id="terms-title">Circle terms</h2></div>
          <dl className="workspace-terms">
            <div><dt>Contribution</dt><dd>{formatUsdc(circle.contribution)} USDC</dd></div>
            <div><dt>Frequency</dt><dd>{circle.period === "WEEKLY" ? "Weekly" : "Monthly"}</dd></div>
            <div><dt>Approvals required</dt><dd>{circle.approvalThreshold} of {circle.memberCount}</dd></div>
            <div><dt>Grace period</dt><dd>{circle.graceDays} days</dd></div>
            <div><dt>Time zone</dt><dd>{circle.timeZone}</dd></div>
          </dl>
          {circle.status === "PROVISIONING" && <p className="section-note">Terms and destinations are locked. Contributions open after the testnet wallet is ready.</p>}
          {circle.isOrganizer && circle.status === "FORMING" && (
            <Suspense fallback={<LoadingSkeleton label="Checking member slots…" layout="field" />}>
              <CircleFormation circleId={id} memberCount={circle.memberCount} details={details} />
            </Suspense>
          )}
        </section>
        <Suspense fallback={<LoadingSkeleton label="Loading rounds, members, and activity…" />}>
          <CircleDetailsBody summary={circle} details={details} />
        </Suspense>
      </div>
    </>
  );
}

async function CircleFormation({ circleId, memberCount, details }: { circleId: string; memberCount: number; details: CircleDetails }) {
  return <CircleOrganizerActions circleId={circleId} isFull={(await details).members.length === memberCount} />;
}

async function CircleDetailsBody({ summary, details }: { summary: CircleView["summary"]; details: CircleDetails }) {
  const circle = { ...summary, ...await details };
  const id = circle.id;
  const round = circle.ledger.round;
  const proposal = circle.payout?.roundNumber === round?.number ? circle.payout : null;
  return (
    <>
        {["PROVISIONING", "ACTIVE", "COMPLETED", "CANCELLED"].includes(circle.status) && <ContributionPanel key={id} circleId={id} ledger={circle.ledger}
          payoutStatus={circle.payout?.status} payoutHash={circle.payout?.transactionHash} isOrganizer={circle.isOrganizer}
          closedForRecovery={circle.status === "CANCELLED"} />}
        {circle.status === "CANCELLED" && <section className="card">
          <h2>Circle closed for recovery</h2>
          <p>Contributions have ended. The pot operator can review payments and return eligible Testnet funds to the original sending wallets.</p>
        </section>}
        {round?.status === "ON_HOLD" && circle.status === "ACTIVE" && <section className="card">
          <h2>Resolve missed contributions</h2>
          <p>{round.reopenedUntil ? "The additional window has closed. Contact the pot operator to review the Testnet transfers."
            : "The organizer can open one additional 24-hour window. Review any late or unmatched transfers with the operator before sending again."}</p>
          {circle.isOrganizer && !round.reopenedUntil && <FeedbackForm action={reopenContributionAction.bind(null, id, round.number)}>
            <button className="site-button site-button-outline" type="submit">Reopen contributions for 24 hours</button>
          </FeedbackForm>}
        </section>}
        {circle.payout?.transactionHash && (
          <section className="card">
            <h2>Round {circle.payout.roundNumber} payout confirmed</h2>
            <p>{formatUsdc(circle.payout.gross)} test USDC paid to slot {circle.payout.recipientSlot}.</p>
            <a className="site-text-link" href={testnetTransactionUrl(circle.payout.transactionHash)} target="_blank" rel="noreferrer">View payout on Stellar Testnet <ArrowUpRight size={15} /></a>
          </section>
        )}
        {round?.status === "FUNDED" && (
          <section className="card" aria-labelledby="settlement-title">
            <div className="section-heading"><span className="tile-icon"><ShieldCheck size={19} /></span><h2 id="settlement-title">Settlement pending</h2></div>
            <p className="workspace-description">{proposal?.mode === "REHEARSAL"
              ? "This older circle is held for settlement review."
              : proposal?.status === "DECLINED" ? "Members declined this payout. The round remains funded and on hold."
              : proposal?.status === "APPROVED" ? "Approved. The Testnet payout is ready for signing."
              : "The funded round requires member approval before payout."}</p>
            <p className="workspace-description">{proposal ? (proposal.approvals + " of " + proposal.threshold + " member approvals recorded.") : "The payout proposal is being prepared."}</p>
            {proposal?.destination && <div className="workspace-stack">
              <p>{formatUsdc(proposal.gross)} test USDC to slot {proposal.recipientSlot} · Proposal {proposal.revision}</p>
              <StellarPayoutTerms destination={proposal.destination} issuer={proposal.issuer} multisig={proposal.custodyMode === "MEMBER_MULTISIG"} />
            </div>}
            {circle.isOrganizer && proposal?.mode === "STELLAR" && <p>Proposal ID <code>{proposal.id}</code></p>}
            {proposal?.status === "AWAITING_APPROVAL" && !proposal.ownVote && <PayoutVoteActions intentId={proposal.id} revision={proposal.revision} />}
            {circle.isOrganizer && proposal?.mode === "STELLAR" && proposal.status === "DECLINED" && proposal.revision === 1 &&
              <FeedbackForm action={reopenPayoutVoteAction.bind(null, id, proposal.id, proposal.revision)}>
                <p>Discuss the result with members first. A fresh vote uses the same terms and starts with zero approvals.</p>
                <button className="site-button site-button-outline" type="submit">Open a fresh vote</button>
              </FeedbackForm>}
            <Link className="site-text-link" href="/proof?tab=status">View integration status <ArrowUpRight size={15} /></Link>
          </section>
        )}
        <section className="card" aria-labelledby="circle-members-title">
          <div className="section-heading"><span className="tile-icon"><Users size={19} /></span><div><h2 id="circle-members-title">Members</h2><p>{circle.members.length} of {circle.memberCount} joined · Listed in payout order</p></div></div>
          <ol className="member-list">
            {Array.from({ length: circle.memberCount }, (_, index) => {
              const slot = index + 1;
              const member = circle.members.find((entry) => entry.slot === slot);
              const paid = circle.ledger.round?.contributions.find((entry) => entry.slot === slot)?.confirmedHash;
              return (
                <li key={slot}>
                  <span className="avatar avatar-green" aria-hidden>{slot}</span>
                  <div className="member-name"><strong>{member?.isOrganizer ? "Organizer" : `Member ${slot}`}{member?.isYou && " (you)"}</strong><span>Payout {slot}</span></div>
                  {paid ? <span className="badge badge-paid"><Check size={13} /> Paid</span> : member ? <span className="badge badge-paid">{member.walletVerified ? (member.destinationLocked ? "Wallet locked" : "Wallet verified") : "Wallet required"}</span> :
                    <span className="badge badge-waiting">Open slot</span>}
                </li>
              );
            })}
          </ol>
          {circle.status === "FORMING" && circle.members.some((member) => member.isYou && !member.walletVerified) && (
            <div className="workspace-action"><Link className="site-text-link" href="/profile#wallet">Verify a Stellar wallet</Link><CircleWalletUpdate circleId={id} /></div>
          )}
        </section>
        {circle.isOrganizer && <section className="card workspace-profile workspace-stack" aria-labelledby="circle-settings-title">
          <h2 id="circle-settings-title">Circle settings</h2>
          <FeedbackForm action={updateAuditVisibility.bind(null, id)}>
            <label><input type="checkbox" name="shared" defaultChecked={Boolean(circle.auditSlug)} /> Enable audit link</label>
            <p>Anyone with the link can trace wallet addresses from transaction receipts. Disabling sharing revokes the link. The Stellar transactions stay on the public ledger.</p>
            <label><input type="checkbox" name="listed" defaultChecked={circle.auditListed} /> List in Explore</label>
            <p>Requires an enabled audit link. Explore displays the circle name and Testnet activity.</p>
            <button type="submit" className="site-button site-button-outline">Save visibility</button>
          </FeedbackForm>
        </section>}
        <section className="card" aria-labelledby="circle-activity-title">
          <div className="section-heading"><span className="tile-icon"><ListChecks size={19} /></span><h2 id="circle-activity-title">Recent activity</h2></div>
          <ul className="event-list">
            {circle.events.map((event) => <li key={event.id}><span><strong>{eventLabels[event.type]}</strong><small>{shortDate.format(new Date(event.createdAt))}</small></span></li>)}
          </ul>
        </section>
    </>
  );
}
