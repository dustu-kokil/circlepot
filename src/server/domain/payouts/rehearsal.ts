import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { rehearsalPayout } from "../../../lib/rehearsal-payout.ts";
import type { CircleDatabase, CircleTransaction } from "../../db/runtime.ts";
import {
  circles, contributions, events, jobs, ledgerPayments, members, payoutIntents, payoutRevisions, payoutVotes, roundMembers, rounds, wallets,
} from "../../db/schema.ts";
import { CircleFailure, demoDestination } from "../circles/rules.ts";
import type { PayoutVoteInput } from "./rules.ts";

export const preparePayoutJob = "PREPARE_PAYOUT";
export const payoutReadinessJob = "CHECK_PAYOUT_READINESS";
export const settlementDisabled = "SETTLEMENT_DISABLED";

export async function enqueuePayoutPreparation(tx: CircleTransaction, roundId: string, now: Date) {
  await tx.insert(jobs).values({
    id: randomUUID(), businessKey: `prepare-payout:${roundId}`, kind: preparePayoutJob, targetId: roundId,
    state: "PENDING", runAfter: now,
  }).onConflictDoNothing({ target: jobs.businessKey });
}

export async function preparePayoutRehearsal(tx: CircleTransaction, roundId: string) {
  const [round] = await tx.select().from(rounds).where(eq(rounds.id, roundId)).for("update");
  if (round?.status !== "FUNDED") return;
  const [existing] = await tx.select({ id: payoutIntents.id }).from(payoutIntents).where(eq(payoutIntents.roundId, roundId));
  if (existing) return;
  const [circle] = await tx.select().from(circles).where(eq(circles.id, round.circleId));
  if (circle?.status !== "ACTIVE") return;
  const [recipient] = await tx.select().from(members).where(and(eq(members.id, round.winnerMemberId), eq(members.circleId, circle.id)));
  const paid = await tx.select({ amount: ledgerPayments.amount, expected: roundMembers.expectedAmount, memberId: roundMembers.memberId })
    .from(roundMembers).innerJoin(contributions, eq(contributions.roundMemberId, roundMembers.id))
    .innerJoin(ledgerPayments, eq(contributions.paymentId, ledgerPayments.id))
    .where(and(eq(roundMembers.roundId, roundId), eq(ledgerPayments.outcome, "MATCHED")));
  if (!recipient?.destinationLockedAt || paid.length !== circle.memberCount ||
      paid.some((slot) => slot.amount !== slot.expected || slot.amount !== circle.contribution) ||
      !paid.some((slot) => slot.memberId === recipient.id)) {
    throw new Error("The funded round could not be reconciled with its locked payout terms.");
  }
  const grossAmount = circle.contribution * BigInt(paid.length);
  const stellar = recipient.destination !== demoDestination;
  const { fee, estimate, minimum } = stellar ? { fee: 0n, estimate: 0n, minimum: 0n } : rehearsalPayout(grossAmount);
  const now = new Date();
  const intentId = randomUUID();
  await tx.insert(payoutIntents).values({
    id: intentId, roundId, recipientMemberId: recipient.id, status: "AWAITING_APPROVAL", mode: stellar ? "STELLAR" : "REHEARSAL",
    activeRevision: 1, createdAt: now,
  });
  await tx.insert(payoutRevisions).values({
    id: randomUUID(), intentId, number: 1, destination: recipient.destination, grossAmount, estimatedFee: fee,
    estimatedLocal: estimate, minimumLocal: minimum, currency: stellar ? "USDC" : "VND", approvalThreshold: circle.approvalThreshold,
    eligibleCount: paid.length, createdAt: now,
  });
  await tx.insert(events).values({ id: randomUUID(), circleId: circle.id, type: "PAYOUT_PROPOSED", createdAt: now });
}

function missingPayout() {
  return new CircleFailure("NOT_FOUND", "This payout proposal could not be found.");
}

export async function castPayoutVote(db: CircleDatabase, userId: string, intentId: string, input: PayoutVoteInput) {
  return db.transaction(async (tx) => {
    const [intent] = await tx.select().from(payoutIntents).where(eq(payoutIntents.id, intentId)).for("update");
    if (!intent) throw missingPayout();
    const [voter] = await tx.select({ roundMemberId: roundMembers.id, circleId: rounds.circleId, roundStatus: rounds.status })
      .from(roundMembers).innerJoin(members, eq(roundMembers.memberId, members.id))
      .innerJoin(rounds, eq(roundMembers.roundId, rounds.id))
      .where(and(eq(roundMembers.roundId, intent.roundId), eq(members.userId, userId), eq(members.circleId, rounds.circleId)));
    if (!voter) throw missingPayout();
    if (input.revision !== intent.activeRevision) throw new CircleFailure("PAYOUT_STALE", "Refresh the circle to see the current proposal.");
    const [revision] = await tx.select().from(payoutRevisions)
      .where(and(eq(payoutRevisions.intentId, intentId), eq(payoutRevisions.number, intent.activeRevision)));
    if (!revision) throw missingPayout();
    const recorded = await tx.select().from(payoutVotes).where(eq(payoutVotes.revisionId, revision.id));
    const existing = recorded.find((vote) => vote.roundMemberId === voter.roundMemberId);
    if (existing?.decision === input.decision) return { id: intentId, status: intent.status };
    if (existing) throw new CircleFailure("PAYOUT_VOTE_CONFLICT", "Your vote for this proposal is already recorded.");
    if (intent.status !== "AWAITING_APPROVAL" || voter.roundStatus !== "FUNDED") {
      throw new CircleFailure("PAYOUT_CLOSED", "This payout proposal is closed.");
    }

    const now = new Date();
    await tx.insert(payoutVotes).values({
      id: randomUUID(), revisionId: revision.id, roundMemberId: voter.roundMemberId, decision: input.decision, createdAt: now,
    });
    await tx.insert(events).values({ id: randomUUID(), circleId: voter.circleId, actorId: userId, type: "PAYOUT_VOTED", createdAt: now });
    const approvals = recorded.filter((vote) => vote.decision === "APPROVE").length + (input.decision === "APPROVE" ? 1 : 0);
    const remaining = revision.eligibleCount - recorded.length - 1;
    if (approvals >= revision.approvalThreshold) {
      await tx.update(payoutIntents).set({ status: "APPROVED", approvedAt: now }).where(eq(payoutIntents.id, intentId));
      if (intent.mode === "REHEARSAL") await tx.insert(jobs).values({
        id: randomUUID(), businessKey: `payout-readiness:${revision.id}`, kind: payoutReadinessJob, targetId: revision.id,
        state: "PENDING", runAfter: now,
      }).onConflictDoNothing({ target: jobs.businessKey });
      await tx.insert(events).values({ id: randomUUID(), circleId: voter.circleId, actorId: userId, type: "PAYOUT_APPROVED", createdAt: now });
      return { id: intentId, status: "APPROVED" as const };
    }
    if (approvals + remaining < revision.approvalThreshold) {
      await tx.update(payoutIntents).set({ status: "DECLINED" }).where(eq(payoutIntents.id, intentId));
      await tx.insert(events).values({ id: randomUUID(), circleId: voter.circleId, actorId: userId, type: "PAYOUT_DECLINED", createdAt: now });
      return { id: intentId, status: "DECLINED" as const };
    }
    return { id: intentId, status: intent.status };
  });
}

export async function closePayoutReadiness(tx: CircleTransaction, revisionId: string) {
  const [proposal] = await tx.select({
    intentId: payoutRevisions.intentId, revision: payoutRevisions.number, circleId: rounds.circleId,
  }).from(payoutRevisions).innerJoin(payoutIntents, eq(payoutRevisions.intentId, payoutIntents.id))
    .innerJoin(rounds, eq(payoutIntents.roundId, rounds.id)).where(eq(payoutRevisions.id, revisionId));
  if (!proposal) return;
  const [intent] = await tx.select().from(payoutIntents).where(eq(payoutIntents.id, proposal.intentId)).for("update");
  if (intent?.status !== "APPROVED" || intent.activeRevision !== proposal.revision) return;
  const now = new Date();
  await tx.update(payoutIntents).set({ status: "BLOCKED", blockedAt: now }).where(eq(payoutIntents.id, intent.id));
  await tx.insert(events).values({ id: randomUUID(), circleId: proposal.circleId, type: "PAYOUT_BLOCKED", createdAt: now });
}

export async function reopenPayoutVote(db: CircleDatabase, userId: string, circleId: string, intentId: string, revisionNumber: number) {
  return db.transaction(async (tx) => {
    await tx.select({ id: payoutIntents.id }).from(payoutIntents).where(eq(payoutIntents.id, intentId)).for("update");
    const [row] = await tx.select({ intent: payoutIntents, revision: payoutRevisions, roundStatus: rounds.status })
      .from(payoutIntents).innerJoin(rounds, eq(rounds.id, payoutIntents.roundId))
      .innerJoin(circles, eq(circles.id, rounds.circleId))
      .innerJoin(payoutRevisions, and(eq(payoutRevisions.intentId, intentId), eq(payoutRevisions.number, payoutIntents.activeRevision)))
      .where(and(eq(payoutIntents.id, intentId), eq(circles.id, circleId), eq(circles.organizerId, userId)));
    if (!row) throw missingPayout();
    const { intent, revision } = row;
    if (row.roundStatus !== "FUNDED" || intent.mode !== "STELLAR" || intent.status !== "DECLINED" ||
        intent.activeRevision !== revisionNumber || revisionNumber !== 1 || intent.paymentXdr || intent.transactionHash || intent.approvedAt) {
      throw new CircleFailure("PAYOUT_CLOSED", "This proposal is unavailable for a fresh vote.");
    }
    const now = new Date();
    await tx.insert(payoutRevisions).values({ ...revision, id: randomUUID(), number: 2, createdAt: now });
    await tx.update(payoutIntents).set({ activeRevision: 2, status: "AWAITING_APPROVAL" }).where(eq(payoutIntents.id, intentId));
    await tx.insert(events).values({ id: randomUUID(), circleId, actorId: userId, type: "PAYOUT_PROPOSED", createdAt: now });
  });
}

export async function payoutRehearsalView(db: CircleDatabase, circleId: string, userId: string) {
  const votes = db.select({
    approvals: sql<number>`(count(*) filter (where ${payoutVotes.decision} = 'APPROVE'))::int`.as("approvals"),
    ownVote: sql<typeof payoutVotes.$inferSelect.decision | null>`max(${payoutVotes.decision}) filter (where ${members.userId} = ${userId})`.as("own_vote"),
  }).from(payoutVotes).innerJoin(roundMembers, eq(roundMembers.id, payoutVotes.roundMemberId))
    .innerJoin(members, eq(roundMembers.memberId, members.id))
    .where(eq(payoutVotes.revisionId, payoutRevisions.id)).as("vote_summary");
  const [proposal] = await db.select({
    intent: payoutIntents, revision: payoutRevisions, slot: members.slot, roundNumber: rounds.number,
    issuer: wallets.assetIssuer, custodyMode: wallets.custodyMode, approvals: votes.approvals, ownVote: votes.ownVote,
  })
    .from(rounds).innerJoin(payoutIntents, eq(payoutIntents.roundId, rounds.id))
    .innerJoin(payoutRevisions, and(eq(payoutRevisions.intentId, payoutIntents.id), eq(payoutRevisions.number, payoutIntents.activeRevision)))
    .innerJoin(members, eq(payoutIntents.recipientMemberId, members.id))
    .leftJoin(wallets, eq(wallets.circleId, rounds.circleId))
    .leftJoinLateral(votes, sql`true`)
    .where(eq(rounds.circleId, circleId)).orderBy(desc(rounds.number)).limit(1);
  if (!proposal) return null;
  return {
    id: proposal.intent.id, mode: proposal.intent.mode, status: proposal.intent.status, revision: proposal.revision.number,
    transactionHash: proposal.intent.transactionHash,
    roundNumber: proposal.roundNumber, recipientSlot: proposal.slot,
    destination: proposal.intent.mode === "STELLAR" ? proposal.revision.destination : null,
    issuer: proposal.issuer, custodyMode: proposal.custodyMode,
    gross: proposal.revision.grossAmount.toString(), fee: proposal.revision.estimatedFee.toString(),
    estimate: proposal.revision.estimatedLocal.toString(), minimum: proposal.revision.minimumLocal.toString(),
    currency: proposal.revision.currency, threshold: proposal.revision.approvalThreshold,
    approvals: proposal.approvals ?? 0,
    ownVote: proposal.ownVote ?? null,
  };
}
