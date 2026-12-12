import { ArrowUpRight, Check, Calendar, ListChecks, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FeedbackForm } from "@/components/feedback-form";
import { PayoutVoteActions } from "@/components/payout-vote-actions";
import { updateAuditListing } from "../actions";
import { CircleOrganizerActions, CircleWalletUpdate } from "@/components/circle-forms";
import { ContributionPanel } from "@/components/contribution-panel";
import { formatUsdc } from "@/lib/stellar-amount";
import { testnetTransactionUrl } from "@/lib/testnet-links";
import { requirePageUser } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";
import { CircleFailure, circleIdSchema } from "@/server/domain/circles/rules";

const eventLabels = {
  CIRCLE_CREATED: "Circle created",
  MEMBER_JOINED: "Member joined",
  CIRCLE_STARTED: "Circle locked and wallet setup queued",
  WALLET_READY: "Testnet wallet verified and first round opened",
  PAYMENT_MATCHED: "Contribution confirmed on Stellar Testnet",
  ROUND_LATE: "Contribution grace period started",
  ROUND_HELD: "Round paused after its grace period",
  ROUND_FUNDED: "Round fully funded",
  PAYOUT_PROPOSED: "Payout proposal opened",
  PAYOUT_VOTED: "Member vote recorded",
  PAYOUT_APPROVED: "Payout approved",
  PAYOUT_DECLINED: "Payout declined",
  PAYOUT_BLOCKED: "Readiness checked and settlement held",
  PAYOUT_SETTLED: "Payout verified on Stellar Testnet",
};
const statusLabels = {
  FORMING: "Inviting members",
  PROVISIONING: "Wallet setup queued",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
const shortDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function CirclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!circleIdSchema.safeParse(id).success) notFound();
  const userId = await requirePageUser(`/circles/${id}`);
  const circle = await circleService().detail(userId, id).catch((error: unknown) => {
    if (error instanceof CircleFailure && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const isFull = circle.members.length === circle.memberCount;

  return (
    <>
      <div className="standalone-heading workspace-heading">
        <div>
          <span className="badge badge-status"><span className="status-dot" /> {statusLabels[circle.status]}</span>
          <h1>{circle.name}</h1>
          <p>{circle.isOrganizer ? "You organize this circle." : "You belong to this circle."}</p>
        </div>
        <Link className="button button-secondary" href={`/audit/testnet/${circle.auditSlug}`}>Public audit <ArrowUpRight size={16} /></Link>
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
          {circle.isOrganizer && circle.status === "FORMING" && <CircleOrganizerActions circleId={id} isFull={isFull} />}
        </section>
        {["PROVISIONING", "ACTIVE", "COMPLETED"].includes(circle.status) && <ContributionPanel key={id} circleId={id} ledger={circle.ledger}
          payoutStatus={circle.payout?.status} payoutHash={circle.payout?.transactionHash} />}
        {circle.payout?.transactionHash && (
          <section className="card">
            <h2>Round {circle.payout.roundNumber} payout confirmed</h2>
            <p>{formatUsdc(circle.payout.gross)} test USDC paid to slot {circle.payout.recipientSlot}.</p>
            <a className="site-text-link" href={testnetTransactionUrl(circle.payout.transactionHash)} target="_blank" rel="noreferrer">View payout on Stellar Testnet <ArrowUpRight size={15} /></a>
          </section>
        )}
        {circle.ledger.round?.status === "FUNDED" && (
          <section className="card" aria-labelledby="settlement-title">
            <div className="section-heading"><span className="tile-icon"><ShieldCheck size={19} /></span><h2 id="settlement-title">Settlement pending</h2></div>
            <p className="workspace-description">{circle.payout?.mode === "REHEARSAL"
              ? "This older circle is held for settlement review."
              : circle.payout?.status === "APPROVED" ? "Approved. The pot operator can now sign and submit the Testnet payout."
              : "The funded round requires member approval before the pot operator can send the payout."}</p>
            <p className="workspace-description">{circle.payout ? (circle.payout.approvals + " of " + circle.payout.threshold + " member approvals recorded.") : "The payout proposal is being prepared."}</p>
            {circle.isOrganizer && circle.payout?.mode === "STELLAR" && <p>Proposal ID <code>{circle.payout.id}</code></p>}
            {circle.payout?.status === "AWAITING_APPROVAL" && !circle.payout.ownVote && <PayoutVoteActions intentId={circle.payout.id} revision={circle.payout.revision} />}
            <Link className="site-text-link" href="/proof?tab=status">View integration status <ArrowUpRight size={15} /></Link>
          </section>
        )}
        <section className="card" aria-labelledby="circle-members-title">
          <div className="section-heading"><span className="tile-icon"><Users size={19} /></span><div><h2 id="circle-members-title">Members</h2><p>{circle.members.length} of {circle.memberCount} joined Â· Listed in payout order</p></div></div>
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
            <div className="workspace-action"><Link className="site-text-link" href="/profile?tab=payout">Verify a Stellar wallet</Link><CircleWalletUpdate circleId={id} /></div>
          )}
        </section>
        {circle.isOrganizer && <section className="card workspace-profile workspace-stack" aria-labelledby="circle-settings-title">
          <h2 id="circle-settings-title">Circle settings</h2>
          <FeedbackForm action={updateAuditListing.bind(null, id)}>
            <label><input type="checkbox" name="listed" defaultChecked={circle.auditListed} /> Make audit page public</label>
            <p>List the circle’s name and its Testnet activity in Explore. An existing audit link can still be shared separately.</p>
            <button type="submit" className="site-button site-button-outline">Save visibility</button>
          </FeedbackForm>
        </section>}
        <section className="card" aria-labelledby="circle-activity-title">
          <div className="section-heading"><span className="tile-icon"><ListChecks size={19} /></span><h2 id="circle-activity-title">Recent activity</h2></div>
          <ul className="event-list">
            {circle.events.map((event) => <li key={event.id}><span><strong>{eventLabels[event.type]}</strong><small>{shortDate.format(new Date(event.createdAt))}</small></span></li>)}
          </ul>
        </section>
      </div>
    </>
  );
}
