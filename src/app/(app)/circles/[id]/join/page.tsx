import { notFound, redirect } from "next/navigation";
import { FeedbackOnMount } from "@/components/action-feedback";
import { CircleJoinForm } from "@/components/circle-forms";
import { formatUsdc } from "@/lib/stellar-amount";
import { invitePath } from "@/server/auth/return-path";
import { requirePageUser } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";
import { database } from "@/server/db/runtime";
import { linkedWallet } from "@/server/domain/workspace/wallet";
import { CircleFailure, circleIdSchema, inviteTokenSchema } from "@/server/domain/circles/rules";

export default async function JoinCirclePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ invite?: string }>;
}) {
  const [{ id }, { invite }] = await Promise.all([params, searchParams]);
  const token = inviteTokenSchema.safeParse(invite);
  if (!circleIdSchema.safeParse(id).success || !token.success) notFound();
  const userId = await requirePageUser(invitePath(id, token.data));
  const service = circleService();

  const joined = await service.detail(userId, id).catch((error: unknown) => {
    if (error instanceof CircleFailure && error.code === "NOT_FOUND") return null;
    throw error;
  });
  if (joined) redirect(`/circles/${id}`);

  const circle = await service.previewInvite(id, token.data).catch((error: unknown) => {
    if (error instanceof CircleFailure && error.code === "INVITE_UNAVAILABLE") return null;
    throw error;
  });
  if (!circle) {
    return (
      <section className="standalone-heading">
        <FeedbackOnMount tone="error" title="Invitation unavailable" detail="Ask the organizer for a current invitation." />
        <h1>Invitation unavailable</h1>
        <p>Ask the organizer for a current invitation.</p>
      </section>
    );
  }
  return (
    <>
      <div className="standalone-heading"><h1>Join {circle.name}</h1><p>Review the contribution and approval rules before accepting.</p></div>
      <div className="card">
        <dl className="workspace-terms">
          <div><dt>Contribution</dt><dd>{formatUsdc(circle.contribution)} USDC</dd></div>
          <div><dt>Frequency</dt><dd>{circle.period === "WEEKLY" ? "Weekly" : "Monthly"}</dd></div>
          <div><dt>Approvals required</dt><dd>{circle.approvalThreshold} of {circle.memberCount}</dd></div>
          <div><dt>Grace period</dt><dd>{circle.graceDays} days</dd></div>
          <div><dt>Time zone</dt><dd>{circle.timeZone}</dd></div>
        </dl>
        <CircleJoinForm circleId={id} token={token.data} address={await linkedWallet(database(), userId)} />
      </div>
    </>
  );
}
