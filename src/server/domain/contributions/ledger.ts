import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { CircleDatabase, CircleTransaction } from "../../db/runtime.ts";
import { circles, contributions, events, jobs, ledgerPayments, members, roundMembers, rounds, stellarRefunds, wallets, type PaymentOutcome } from "../../db/schema.ts";
import {
  isStellarAccount, type IncomingStellarPayment, type StellarHead, type StellarPage, type WalletInspection,
} from "../../integrations/stellar/horizon.ts";
import { roundDeadlines } from "./deadlines.ts";
import { enqueuePayoutPreparation } from "../payouts/rehearsal.ts";
import { demoDestination } from "../circles/rules.ts";

export async function attachWallet(
  db: CircleDatabase, circleId: string, address: string, issuer: string, custodyReference: string,
  custodyMode: typeof wallets.$inferSelect.custodyMode = "SUPERVISED",
  replaceUnverified = false,
) {
  const reference = custodyReference.trim();
  if (!isStellarAccount(address) || !isStellarAccount(issuer) || address === issuer || !reference || reference.length > 120) {
    throw new Error("Enter a valid Stellar Testnet account and a custody reference of 1 to 120 characters.");
  }
  return db.transaction(async (tx) => {
    const jobKey = `provision-wallet:${circleId}`;
    // Use the same lock order as the worker that finishes provisioning.
    const [job] = await tx.select({ state: jobs.state }).from(jobs).where(eq(jobs.businessKey, jobKey)).for("update");
    const [circle] = await tx.select().from(circles).where(eq(circles.id, circleId)).for("update");
    if (!circle) throw new Error("Circle not found.");
    const [existing] = await tx.select().from(wallets).where(eq(wallets.circleId, circleId));
    if (existing) {
      if (existing.address === address && existing.assetIssuer === issuer && existing.custodyReference === reference && existing.custodyMode === custodyMode) return existing.id;
      if (!replaceUnverified) throw new Error("This circle already has a different wallet binding.");
      if (existing.status !== "VERIFYING" || circle.status !== "PROVISIONING") {
        throw new Error("The pot can only be replaced before the first round opens.");
      }
      if (job?.state !== "PENDING") throw new Error("The current wallet check must finish before replacing this pot.");
    }
    if (circle.status !== "PROVISIONING") throw new Error("Only a circle awaiting wallet setup can accept a wallet.");
    const [member] = await tx.select({ id: members.id }).from(members).where(and(eq(members.circleId, circleId), eq(members.destination, address)));
    if (member) throw new Error("Assign a dedicated pot account separate from the member wallets.");
    const binding = { address, assetIssuer: issuer, custodyReference: reference, custodyMode };
    const id = existing?.id ?? randomUUID();
    if (existing) {
      const [occupied] = await tx.select({ id: wallets.id }).from(wallets).where(and(eq(wallets.address, address), ne(wallets.id, id)));
      if (occupied) throw new Error("This wallet is already bound to another circle.");
      await tx.update(wallets).set(binding).where(eq(wallets.id, id));
    } else {
      const [inserted] = await tx.insert(wallets).values({
        id, circleId, ...binding, status: "VERIFYING",
      }).onConflictDoNothing().returning({ id: wallets.id });
      if (!inserted) throw new Error("This wallet is already bound to another circle.");
    }
    await tx.update(jobs).set({ runAfter: new Date(), lastError: null }).where(and(
      eq(jobs.businessKey, jobKey), eq(jobs.state, "PENDING"),
    ));
    return id;
  });
}

export async function provisioningTarget(db: CircleDatabase, circleId: string) {
  const [row] = await db.select({ circle: circles, wallet: wallets }).from(circles)
    .leftJoin(wallets, eq(wallets.circleId, circles.id)).where(eq(circles.id, circleId));
  return row;
}

export async function activateWallet(
  tx: CircleTransaction, circleId: string, walletId: string, inspection: Extract<WalletInspection, { ready: true }>, openedAt: Date,
) {
  const [circle] = await tx.select().from(circles).where(eq(circles.id, circleId)).for("update");
  if (circle?.status !== "PROVISIONING") return;
  const joined = await tx.select().from(members).where(eq(members.circleId, circleId)).orderBy(asc(members.slot));
  if (joined.length !== circle.memberCount || joined.some((member) => !member.destinationLockedAt)) {
    throw new Error("Circle membership changed before wallet activation.");
  }
  await tx.update(wallets).set({
    status: "READY", cursor: inspection.cursor, checkedLedger: inspection.ledger, checkedLedgerHash: inspection.hash, readyAt: openedAt,
  }).where(and(eq(wallets.id, walletId), eq(wallets.circleId, circleId)));
  await openRound(tx, circle, joined, walletId, 1, openedAt);
  await tx.update(circles).set({ status: "ACTIVE" }).where(eq(circles.id, circleId));
  await tx.insert(jobs).values({
    id: randomUUID(), businessKey: `poll-contributions:${circleId}`, kind: "POLL_CONTRIBUTIONS", targetId: circleId,
    state: "PENDING", runAfter: openedAt,
  });
  await tx.insert(events).values({ id: randomUUID(), circleId, type: "WALLET_READY", createdAt: openedAt });
}

export async function openRound(
  tx: CircleTransaction, circle: typeof circles.$inferSelect, joined: { id: string }[], walletId: string, number: number, openedAt: Date,
) {
  const roundId = randomUUID();
  const timing = roundDeadlines(openedAt, circle.period, circle.timeZone, circle.graceDays);
  await tx.insert(rounds).values({
    id: roundId, circleId: circle.id, number, status: "OPEN", openedAt, winnerMemberId: joined[number - 1].id, ...timing,
  });
  await tx.insert(roundMembers).values(joined.map((member) => ({
    id: randomUUID(), roundId, walletId, memberId: member.id,
    memo: `CP-${randomBytes(8).toString("hex").toUpperCase()}`, expectedAmount: circle.contribution,
  })));
}

export function contributionCutoff(round: typeof rounds.$inferSelect) {
  return round.reopenedUntil ?? round.graceEndsAt;
}

function paymentOutcome(
  payment: IncomingStellarPayment, issuer: string, round: typeof rounds.$inferSelect,
  slot: (typeof roundMembers.$inferSelect & { source: string }) | undefined, paid: Set<string>,
): PaymentOutcome {
  if (payment.assetCode !== "USDC" || payment.assetIssuer !== issuer) return "WRONG_ASSET";
  if (!payment.memo) return "MISSING_MEMO";
  if (!slot) return "UNKNOWN_MEMO";
  if (slot.source !== demoDestination && payment.from !== slot.source) return "WRONG_SENDER";
  if (payment.amount !== slot.expectedAmount) return "WRONG_AMOUNT";
  // Stellar closes ledgers at whole-second precision. The random memo binds the transfer to this round.
  const openedSecond = Math.floor(round.openedAt.getTime() / 1_000) * 1_000;
  const withinOriginalWindow = payment.closedAt.getTime() >= openedSecond && payment.closedAt <= round.graceEndsAt;
  const withinReopenedWindow = round.reopenedAt && round.reopenedUntil &&
    payment.closedAt >= round.reopenedAt && payment.closedAt <= round.reopenedUntil;
  if (!withinOriginalWindow && !withinReopenedWindow) return "OUT_OF_WINDOW";
  if (paid.has(slot.id)) return "DUPLICATE";
  return ["OPEN", "LATE", "ON_HOLD"].includes(round.status) ? "MATCHED" : "ROUND_CLOSED";
}

export async function reconcilePage(
  tx: CircleTransaction, circleId: string, walletId: string, fromCursor: string, head: StellarHead, page: StellarPage,
) {
  const [wallet] = await tx.select().from(wallets)
    .where(and(eq(wallets.id, walletId), eq(wallets.circleId, circleId))).for("update");
  if (!wallet || wallet.cursor !== fromCursor || (wallet.checkedLedger !== null && head.ledger < wallet.checkedLedger)) return;
  const [circle] = await tx.select({ status: circles.status }).from(circles).where(eq(circles.id, circleId));
  if (circle?.status !== "ACTIVE") return;
  const [round] = await tx.select().from(rounds)
    .where(and(eq(rounds.circleId, circleId), ne(rounds.status, "PAID"))).for("update");
  if (!round) return;
  const entries = await tx.select({ slot: roundMembers, source: members.destination, payment: contributions.id }).from(roundMembers)
    .innerJoin(members, eq(roundMembers.memberId, members.id))
    .leftJoin(contributions, eq(contributions.roundMemberId, roundMembers.id)).where(eq(roundMembers.roundId, round.id));
  const byMemo = new Map(entries.map(({ slot, source }) => [slot.memo, { ...slot, source }]));
  const paid = new Set(entries.filter(({ payment }) => payment !== null).map(({ slot }) => slot.id));
  const changes: (typeof events.$inferInsert)[] = [];
  const unmatchedMemos = [...new Set(page.entries.flatMap(({ payment }) =>
    payment?.memo && !byMemo.has(payment.memo) ? [payment.memo] : []))];
  const pastSlots = unmatchedMemos.length ? await tx.select({ memo: roundMembers.memo, roundId: roundMembers.roundId })
    .from(roundMembers).innerJoin(rounds, eq(rounds.id, roundMembers.roundId))
    .where(and(eq(roundMembers.walletId, walletId), eq(rounds.circleId, circleId),
      eq(rounds.status, "PAID"), inArray(roundMembers.memo, unmatchedMemos))) : [];
  const pastRounds = new Map(pastSlots.map(({ memo, roundId }) => [memo, roundId]));

  for (const { cursor, payment } of page.entries) {
    if (!payment || BigInt(cursor) <= BigInt(fromCursor)) continue;
    const slot = payment.memo ? byMemo.get(payment.memo) : undefined;
    const pastRound = payment.memo ? pastRounds.get(payment.memo) : undefined;
    const classification = paymentOutcome(payment, wallet.assetIssuer, round, slot, paid);
    const outcome = pastRound && classification === "UNKNOWN_MEMO" ? "ROUND_CLOSED" : classification;
    const [record] = await tx.insert(ledgerPayments).values({
      id: randomUUID(), walletId, roundId: pastRound ?? round.id, operationId: payment.id, cursor, hash: payment.hash,
      amount: payment.amount, assetCode: payment.assetCode, assetIssuer: payment.assetIssuer, ledgerClosedAt: payment.closedAt, outcome,
    }).onConflictDoNothing().returning({ id: ledgerPayments.id });
    if (record && outcome === "MATCHED" && slot) {
      await tx.insert(contributions).values({ id: randomUUID(), roundMemberId: slot.id, paymentId: record.id });
      paid.add(slot.id);
      changes.push({ id: randomUUID(), circleId, type: "PAYMENT_MATCHED", createdAt: payment.closedAt });
    }
  }

  if (["OPEN", "LATE", "ON_HOLD"].includes(round.status)) {
    if (entries.length > 0 && paid.size === entries.length) {
      const fundedAt = new Date();
      await tx.update(rounds).set({ status: "FUNDED", fundedAt }).where(eq(rounds.id, round.id));
      await enqueuePayoutPreparation(tx, round.id, fundedAt);
      changes.push({ id: randomUUID(), circleId, type: "ROUND_FUNDED", createdAt: fundedAt });
    } else if (round.status !== "ON_HOLD" && page.drained && head.closedAt > contributionCutoff(round)) {
      await tx.update(rounds).set({ status: "ON_HOLD" }).where(eq(rounds.id, round.id));
      changes.push({ id: randomUUID(), circleId, type: "ROUND_HELD", createdAt: new Date() });
    } else if (round.status === "OPEN" && head.closedAt > round.dueAt) {
      await tx.update(rounds).set({ status: "LATE" }).where(eq(rounds.id, round.id));
      changes.push({ id: randomUUID(), circleId, type: "ROUND_LATE", createdAt: new Date() });
    }
  }

  const cursor = page.entries.at(-1)?.cursor ?? fromCursor;
  await tx.update(wallets).set({
    cursor: BigInt(cursor) > BigInt(fromCursor) ? cursor : fromCursor,
    checkedLedger: page.drained ? head.ledger : wallet.checkedLedger,
    checkedLedgerHash: page.drained ? head.hash : wallet.checkedLedgerHash,
  }).where(eq(wallets.id, walletId));
  if (changes.length > 0) await tx.insert(events).values(changes);
}

export async function contributionView(db: CircleDatabase, circleId: string, userId: string, isOrganizer: boolean) {
  const latestRound = db.select({ id: rounds.id, number: rounds.number, status: rounds.status,
    dueAt: rounds.dueAt, reopenedUntil: rounds.reopenedUntil })
    .from(rounds).where(eq(rounds.circleId, circleId)).orderBy(desc(rounds.number)).limit(1).as("latest_round");
  const [context] = await db.select({
    wallet: { id: wallets.id, status: wallets.status, address: wallets.address, assetIssuer: wallets.assetIssuer },
    round: { id: latestRound.id, number: latestRound.number, status: latestRound.status,
      dueAt: latestRound.dueAt, reopenedUntil: latestRound.reopenedUntil },
    job: { id: jobs.id, reason: jobs.lastError },
  }).from(circles)
    .leftJoin(wallets, eq(wallets.circleId, circles.id))
    .leftJoin(latestRound, sql`true`)
    .leftJoin(jobs, eq(jobs.businessKey, sql`case when ${wallets.status} = 'READY'
      then ${`poll-contributions:${circleId}`} else ${`provision-wallet:${circleId}`} end`))
    .where(eq(circles.id, circleId));
  if (!context) return { setupReason: null, round: null };
  const { wallet, round, job } = context;
  if (!wallet || wallet.status !== "READY") {
    if (!wallet && job) return { setupReason: "AWAITING_WALLET", round: null };
    return { setupReason: job?.reason === "AWAITING_WALLET" ? null : job?.reason ?? null, round: null };
  }
  if (!round) return { setupReason: null, round: null };
  const [claims, exceptions, refunds] = await Promise.all([
    db.select({
      memo: roundMembers.memo, expectedAmount: roundMembers.expectedAmount, userId: members.userId, source: members.destination,
      slot: members.slot, confirmedHash: ledgerPayments.hash,
    }).from(roundMembers).innerJoin(members, eq(roundMembers.memberId, members.id))
      .leftJoin(contributions, eq(contributions.roundMemberId, roundMembers.id))
      .leftJoin(ledgerPayments, eq(contributions.paymentId, ledgerPayments.id))
      .where(eq(roundMembers.roundId, round.id)).orderBy(asc(members.slot)),
    isOrganizer ? db.select({
      id: ledgerPayments.id, hash: ledgerPayments.hash, outcome: ledgerPayments.outcome,
      amount: ledgerPayments.amount, assetCode: ledgerPayments.assetCode, closedAt: ledgerPayments.ledgerClosedAt,
    }).from(ledgerPayments).where(and(eq(ledgerPayments.walletId, wallet.id), ne(ledgerPayments.outcome, "MATCHED")))
      .orderBy(desc(ledgerPayments.ledgerClosedAt), desc(ledgerPayments.id)).limit(15) : [],
    db.select({ hash: stellarRefunds.transactionHash, amount: ledgerPayments.amount, at: stellarRefunds.settledAt })
      .from(stellarRefunds).innerJoin(ledgerPayments, eq(ledgerPayments.id, stellarRefunds.paymentId))
      .where(and(eq(stellarRefunds.walletId, wallet.id), eq(stellarRefunds.status, "SETTLED")))
      .orderBy(desc(stellarRefunds.settledAt), desc(stellarRefunds.id)).limit(20),
  ]);
  const ownSlot = claims.find((claim) => claim.userId === userId);
  return {
    setupReason: job?.reason ?? null,
    round: {
      number: round.number, status: round.status, dueAt: round.dueAt.toISOString(),
      reopenedUntil: round.reopenedUntil?.toISOString() ?? null,
      address: wallet.address, issuer: wallet.assetIssuer, memberCount: claims.length,
      own: ownSlot ? { memo: ownSlot.memo, amount: ownSlot.expectedAmount.toString(), hash: ownSlot.confirmedHash,
        address: ownSlot.source === demoDestination ? null : ownSlot.source } : null,
      contributions: claims.map(({ slot, confirmedHash }) => ({ slot, confirmedHash })),
      exceptions: exceptions.map(({ amount, closedAt, ...entry }) => ({ ...entry, amount: amount.toString(), closedAt: closedAt.toISOString() })),
      refunds: refunds.map(({ hash, amount, at }) => ({ hash, amount: amount.toString(), at: at?.toISOString() })),
    },
  };
}
