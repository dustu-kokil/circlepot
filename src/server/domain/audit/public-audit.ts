import { and, desc, eq, inArray, lt, or } from "drizzle-orm";
import { z } from "zod";
import type { CircleDatabase } from "../../db/runtime.ts";
import { circles, contributions, events, ledgerPayments, members, payoutIntents, payoutRevisions, roundMembers, rounds } from "../../db/schema.ts";

const pageSize = 20;
const publicMilestones = [
  "WALLET_READY", "ROUND_LATE", "ROUND_HELD", "ROUND_REOPENED", "ROUND_FUNDED", "PAYOUT_PROPOSED", "PAYOUT_APPROVED", "PAYOUT_DECLINED", "PAYOUT_BLOCKED",
  "CIRCLE_CANCELLED", "REFUND_SETTLED",
] as const;

const cursorFields = z.tuple([z.iso.datetime({ precision: 3 }), z.uuid()]);
export const auditSlugSchema = z.string().regex(/^[a-f0-9]{48}$/);

export function readAuditCursor(value: unknown) {
  if (typeof value !== "string" || value.length > 96 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const raw = Buffer.from(value, "base64url");
  if (raw.toString("base64url") !== value) return null;
  const result = cursorFields.safeParse(raw.toString("utf8").split("|"));
  return result.success ? { at: new Date(result.data[0]), id: result.data[1] } : null;
}

type Cursor = NonNullable<ReturnType<typeof readAuditCursor>>;
type Milestone = (typeof publicMilestones)[number];
type PrivateAuditRow = {
  id: string;
  at: Date;
  evidence: { type: "MILESTONE"; milestone: Milestone } |
    { type: "STELLAR_CONTRIBUTION" | "STELLAR_PAYOUT"; amount: string; slot: number; round: number; transactionHash: string };
};

export async function publicTestnetAudit(db: CircleDatabase, slug: string, before?: Cursor) {
  const view = await openPublicTestnetAudit(db, slug, before);
  return view ? view.load() : null;
}

export async function openPublicTestnetAudit(db: CircleDatabase, slug: string, before?: Cursor) {
  const [circle] = await db.select({ id: circles.id }).from(circles)
    .where(and(eq(circles.auditSlug, slug), eq(circles.auditShared, true), eq(circles.mode, "TESTNET")));
  if (!circle) return null;
  return { load: () => loadEvidence(db, circle.id, before) };
}

async function loadEvidence(db: CircleDatabase, circleId: string, before?: Cursor) {
  const [payments, milestones, settlements] = await Promise.all([
    db.select({
      id: ledgerPayments.id, at: ledgerPayments.ledgerClosedAt, amount: ledgerPayments.amount,
      slot: members.slot, round: rounds.number, transactionHash: ledgerPayments.hash,
    }).from(contributions).innerJoin(ledgerPayments, eq(contributions.paymentId, ledgerPayments.id))
      .innerJoin(roundMembers, eq(contributions.roundMemberId, roundMembers.id))
      .innerJoin(members, eq(roundMembers.memberId, members.id)).innerJoin(rounds, eq(roundMembers.roundId, rounds.id))
      .where(and(
        eq(rounds.circleId, circleId), eq(ledgerPayments.roundId, rounds.id), eq(ledgerPayments.outcome, "MATCHED"),
        before ? or(lt(ledgerPayments.ledgerClosedAt, before.at), and(eq(ledgerPayments.ledgerClosedAt, before.at), lt(ledgerPayments.id, before.id))) : undefined,
      )).orderBy(desc(ledgerPayments.ledgerClosedAt), desc(ledgerPayments.id)).limit(pageSize + 1),
    db.select({ id: events.id, at: events.createdAt, milestone: events.type }).from(events)
      .where(and(
        eq(events.circleId, circleId), inArray(events.type, publicMilestones),
        before ? or(lt(events.createdAt, before.at), and(eq(events.createdAt, before.at), lt(events.id, before.id))) : undefined,
      )).orderBy(desc(events.createdAt), desc(events.id)).limit(pageSize + 1),
    db.select({
      id: payoutIntents.id, at: payoutIntents.settledAt, amount: payoutRevisions.grossAmount,
      slot: members.slot, round: rounds.number, transactionHash: payoutIntents.transactionHash,
    }).from(payoutIntents).innerJoin(rounds, eq(rounds.id, payoutIntents.roundId))
      .innerJoin(members, eq(payoutIntents.recipientMemberId, members.id))
      .innerJoin(payoutRevisions, and(eq(payoutRevisions.intentId, payoutIntents.id), eq(payoutRevisions.number, payoutIntents.activeRevision)))
      .where(and(eq(rounds.circleId, circleId), eq(payoutIntents.status, "SETTLED"),
        before ? or(lt(payoutIntents.settledAt, before.at), and(eq(payoutIntents.settledAt, before.at), lt(payoutIntents.id, before.id))) : undefined,
      )).orderBy(desc(payoutIntents.settledAt), desc(payoutIntents.id)).limit(pageSize + 1),
  ]);

  const rows: PrivateAuditRow[] = [
    ...payments.map(({ id, at, amount, slot, round, transactionHash }) => ({
      id, at, evidence: { type: "STELLAR_CONTRIBUTION" as const, amount: amount.toString(), slot, round, transactionHash },
    })),
    ...settlements.flatMap(({ id, at, amount, slot, round, transactionHash }) => at && transactionHash
      ? [{ id, at, evidence: { type: "STELLAR_PAYOUT" as const, amount: amount.toString(), slot, round, transactionHash } }] : []),
    ...milestones.flatMap(({ id, at, milestone }) => {
      const code = publicMilestones.find((code) => code === milestone);
      return code ? [{ id, at, evidence: { type: "MILESTONE" as const, milestone: code } }] : [];
    }),
  ];
  rows.sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1));
  const page = rows.slice(0, pageSize);
  const last = rows.length > pageSize ? page.at(-1) : undefined;
  return {
    mode: "STELLAR_TESTNET" as const,
    settlement: "STELLAR_TESTNET" as const,
    evidence: page.map(({ at, evidence }) => ({ at: at.toISOString(), ...evidence })),
    next: last ? Buffer.from(`${last.at.toISOString()}|${last.id}`).toString("base64url") : null,
  };
}
