import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { CircleDatabase } from "../../db/runtime.ts";
import { circles, members, payoutIntents, payoutRevisions, payoutVotes, roundMembers, rounds, wallets } from "../../db/schema.ts";

const voter = alias(members, "voter");
const recipient = alias(members, "recipient");

export async function pendingApprovalsCount(db: CircleDatabase, userId: string) {
  const [row] = await db.select({ total: count() }).from(members)
    .innerJoin(roundMembers, eq(roundMembers.memberId, members.id))
    .innerJoin(rounds, and(eq(rounds.id, roundMembers.roundId), eq(rounds.circleId, members.circleId)))
    .innerJoin(payoutIntents, eq(payoutIntents.roundId, rounds.id))
    .innerJoin(payoutRevisions, and(eq(payoutRevisions.intentId, payoutIntents.id), eq(payoutRevisions.number, payoutIntents.activeRevision)))
    .leftJoin(payoutVotes, and(eq(payoutVotes.revisionId, payoutRevisions.id), eq(payoutVotes.roundMemberId, roundMembers.id)))
    .where(and(eq(members.userId, userId), eq(rounds.status, "FUNDED"), eq(payoutIntents.status, "AWAITING_APPROVAL"), isNull(payoutVotes.id)));
  return row.total;
}

export async function workspaceApprovals(db: CircleDatabase, userId: string) {
  return db.select({
    id: payoutIntents.id, status: payoutIntents.status, mode: payoutIntents.mode, transactionHash: payoutIntents.transactionHash,
    circleId: circles.id, circle: circles.name, winnerSlot: recipient.slot, round: rounds.number, roundStatus: rounds.status,
    revision: payoutRevisions.number, amount: payoutRevisions.grossAmount, estimate: payoutRevisions.estimatedLocal,
    destination: payoutRevisions.destination, issuer: wallets.assetIssuer, custodyMode: wallets.custodyMode,
    currency: payoutRevisions.currency, threshold: payoutRevisions.approvalThreshold,
    ownVote: payoutVotes.decision,
    approvals: sql<number>`(select count(*)::int from circlepot.payout_votes counted
      where counted.revision_id = ${payoutRevisions.id} and counted.decision = 'APPROVE')`,
  }).from(payoutIntents)
    .innerJoin(rounds, eq(rounds.id, payoutIntents.roundId))
    .innerJoin(circles, eq(circles.id, rounds.circleId))
    .leftJoin(wallets, eq(wallets.circleId, circles.id))
    .innerJoin(roundMembers, eq(roundMembers.roundId, rounds.id))
    .innerJoin(voter, and(eq(voter.id, roundMembers.memberId), eq(voter.circleId, circles.id), eq(voter.userId, userId)))
    .innerJoin(recipient, and(eq(recipient.id, payoutIntents.recipientMemberId), eq(recipient.circleId, circles.id)))
    .innerJoin(payoutRevisions, and(eq(payoutRevisions.intentId, payoutIntents.id), eq(payoutRevisions.number, payoutIntents.activeRevision)))
    .leftJoin(payoutVotes, and(eq(payoutVotes.revisionId, payoutRevisions.id), eq(payoutVotes.roundMemberId, roundMembers.id)))
    .orderBy(desc(payoutIntents.createdAt));
}

export type WorkspaceApproval = Awaited<ReturnType<typeof workspaceApprovals>>[number];

export function isWaitingForMyVote(row: WorkspaceApproval) {
  return row.status === "AWAITING_APPROVAL" && row.roundStatus === "FUNDED" && row.ownVote === null;
}
