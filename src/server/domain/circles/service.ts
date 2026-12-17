import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema.ts";
import { contributionView } from "../contributions/ledger.ts";
import { castPayoutVote, payoutRehearsalView } from "../payouts/rehearsal.ts";
import type { PayoutVoteInput } from "../payouts/rules.ts";
import { CircleFailure, demoDestination, type CreateCircleInput, type JoinCircleInput } from "./rules.ts";
import { linkedWallet } from "../workspace/wallet.ts";

const { circles, members, invitations, events, jobs, rounds } = schema;
type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
type Transaction = Pick<Database, "insert" | "select">;
type Circle = typeof circles.$inferSelect;
type CreatedCircle = { id: string; invitation: Awaited<ReturnType<typeof createInvitation>> };
const inviteLifetime = 7 * 24 * 60 * 60 * 1_000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function circleTerms(circle: Circle) {
  return {
    id: circle.id,
    name: circle.name,
    memberCount: circle.memberCount,
    contribution: circle.contribution.toString(),
    approvalThreshold: circle.approvalThreshold,
    period: circle.period,
    timeZone: circle.timeZone,
    graceDays: circle.graceDays,
    status: circle.status,
    startedAt: circle.startedAt?.toISOString() ?? null,
  };
}

async function createInvitation(tx: Transaction, circleId: string, slots: number, now: Date) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(now.getTime() + inviteLifetime);
  await tx.insert(invitations).values({
    id: randomUUID(), circleId, tokenHash: hashToken(token), useLimit: slots, createdAt: now, expiresAt,
  });
  return { token, expiresAt: expiresAt.toISOString() };
}

async function lockCircle(tx: Transaction, circleId: string) {
  const [circle] = await tx.select().from(circles).where(eq(circles.id, circleId)).for("update");
  return circle;
}

function missingCircle() {
  return new CircleFailure("NOT_FOUND", "This circle could not be found.");
}

function missingInvite() {
  return new CircleFailure("INVITE_UNAVAILABLE", "This invitation is unavailable or expired.");
}

async function requireLinkedWallet(tx: Transaction, userId: string) {
  const address = await linkedWallet(tx, userId);
  if (!address) throw new CircleFailure("WALLET_REQUIRED", "Verify your Stellar Testnet wallet first.");
  return address;
}

export class CircleService {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async create(userId: string, input: CreateCircleInput): Promise<CreatedCircle>;
  async create(userId: string, input: CreateCircleInput, requestId: string | undefined): Promise<CreatedCircle | { id: string; invitation: null }>;
  async create(userId: string, input: CreateCircleInput, requestId?: string) {
    return this.db.transaction(async (tx) => {
      const id = requestId ?? randomUUID();
      const now = new Date();
      const { destination: requestedDestination, ...terms } = input;
      const destination = await requireLinkedWallet(tx, userId);
      const [created] = await tx.insert(circles).values({
        id, ...terms, organizerId: userId, auditSlug: randomBytes(24).toString("hex"),
        status: "FORMING", mode: "TESTNET", createdAt: now,
      }).onConflictDoNothing({ target: circles.id }).returning({ id: circles.id });
      if (!created) {
        const [existing] = await tx.select().from(circles).where(and(eq(circles.id, id), eq(circles.organizerId, userId)));
        if (!existing || Object.entries(terms).some(([key, value]) => existing[key as keyof typeof terms] !== value)) {
          throw new CircleFailure("CREATE_REQUEST_CONFLICT", "This creation request could not be reused. Check My circles before starting a new request.");
        }
        return { id, invitation: null };
      }
      if (destination !== requestedDestination) throw new CircleFailure("WALLET_REQUIRED", "Your wallet changed. Refresh the circle form and confirm the new address.");
      await tx.insert(members).values({
        id: randomUUID(), circleId: id, userId, slot: 1, destination, destinationConfirmedAt: now,
      });
      const invitation = await createInvitation(tx, id, input.memberCount - 1, now);
      await tx.insert(events).values({ id: randomUUID(), circleId: id, actorId: userId, type: "CIRCLE_CREATED", createdAt: now });
      return { id, invitation };
    });
  }

  async membership(userId: string, circleId: string) {
    const [access] = await this.db.select({ id: circles.id, started: sql<boolean>`${circles.startedAt} IS NOT NULL`, slot: members.slot })
      .from(members).innerJoin(circles, eq(members.circleId, circles.id))
      .where(and(eq(members.userId, userId), eq(members.circleId, circleId)));
    return access ?? null;
  }

  async list(userId: string) {
    const joined = await this.db.select({ circle: circles, slot: members.slot }).from(members)
      .innerJoin(circles, eq(members.circleId, circles.id))
      .where(eq(members.userId, userId)).orderBy(desc(circles.createdAt));
    return joined.map(({ circle, slot }) => ({ ...circleTerms(circle), slot, isOrganizer: circle.organizerId === userId }));
  }

  async detail(userId: string, circleId: string) {
    const view = await this.openDetail(userId, circleId);
    return { ...view.summary, ...await view.load() };
  }

  async openDetail(userId: string, circleId: string) {
    const [access] = await this.db.select({ circle: circles }).from(members)
      .innerJoin(circles, eq(members.circleId, circles.id))
      .where(and(eq(members.userId, userId), eq(circles.id, circleId)));
    if (!access) throw missingCircle();
    const { circle } = access;
    const isOrganizer = circle.organizerId === userId;
    return {
      summary: { ...circleTerms(circle), auditSlug: circle.auditShared ? circle.auditSlug : null, auditListed: circle.auditListed, isOrganizer },
      load: () => this.loadDetail(userId, circle, isOrganizer),
    };
  }

  private async loadDetail(userId: string, circle: Circle, isOrganizer: boolean) {
    const circleId = circle.id;
    const [people, recent, ledger, payout] = await Promise.all([
      this.db.select({ slot: members.slot, userId: members.userId, lockedAt: members.destinationLockedAt, destination: members.destination })
        .from(members).where(eq(members.circleId, circleId)).orderBy(asc(members.slot)),
      this.db.select({ id: events.id, type: events.type, createdAt: events.createdAt })
        .from(events).where(eq(events.circleId, circleId)).orderBy(desc(events.createdAt), desc(events.id)).limit(15),
      circle.status === "FORMING" ? { setupReason: null, round: null } : contributionView(this.db, circleId, userId, isOrganizer),
      circle.status === "FORMING" || circle.status === "PROVISIONING" ? null : payoutRehearsalView(this.db, circleId, userId),
    ]);
    return {
      members: people.map(({ slot, userId: memberId, lockedAt, destination }) => ({
        slot, isYou: memberId === userId, isOrganizer: memberId === circle.organizerId,
        destinationLocked: lockedAt !== null,
        walletVerified: destination !== demoDestination,
      })),
      events: recent.map(({ createdAt, ...event }) => ({ ...event, createdAt: createdAt.toISOString() })),
      ledger,
      payout,
    };
  }

  async votePayout(userId: string, intentId: string, input: PayoutVoteInput) {
    return castPayoutVote(this.db, userId, intentId, input);
  }

  async setAuditVisibility(userId: string, circleId: string, shared: boolean, listed: boolean) {
    const [updated] = await this.db.update(circles).set({
      auditShared: shared,
      auditListed: shared && listed,
      ...(shared ? {} : { auditSlug: randomBytes(24).toString("hex") }),
    }).where(and(eq(circles.id, circleId), eq(circles.organizerId, userId))).returning({ id: circles.id });
    if (!updated) throw missingCircle();
  }

  async reopenContributionWindow(userId: string, circleId: string, roundNumber: number) {
    return this.db.transaction(async (tx) => {
      const circle = await lockCircle(tx, circleId);
      if (!circle || circle.organizerId !== userId) throw missingCircle();
      const [round] = await tx.select().from(rounds)
        .where(and(eq(rounds.circleId, circleId), eq(rounds.number, roundNumber))).for("update");
      const now = new Date();
      if (circle.status !== "ACTIVE" || round?.status !== "ON_HOLD" || round.reopenedAt || now <= round.graceEndsAt) {
        throw new CircleFailure("CIRCLE_LOCKED", "This round is unavailable for reopening.");
      }
      const reopenedUntil = new Date(now.getTime() + 24 * 60 * 60 * 1_000);
      await tx.update(rounds).set({ status: "LATE", reopenedAt: now, reopenedUntil }).where(eq(rounds.id, round.id));
      await tx.insert(events).values({ id: randomUUID(), circleId, actorId: userId, type: "ROUND_REOPENED", createdAt: now });
    });
  }

  async previewInvite(circleId: string, token: string) {
    const [match] = await this.db.select({ invitation: invitations, circle: circles })
      .from(invitations).innerJoin(circles, eq(invitations.circleId, circles.id))
      .where(and(eq(circles.id, circleId), eq(invitations.tokenHash, hashToken(token))));
    if (!match || match.circle.status !== "FORMING" || match.invitation.revokedAt ||
        match.invitation.useCount >= match.invitation.useLimit || match.invitation.expiresAt <= new Date()) {
      throw missingInvite();
    }
    return circleTerms(match.circle);
  }

  async join(userId: string, circleId: string, input: JoinCircleInput) {
    return this.db.transaction(async (tx) => {
      const circle = await lockCircle(tx, circleId);
      if (!circle) throw missingInvite();
      const occupants = await tx.select({ slot: members.slot, userId: members.userId, destination: members.destination }).from(members)
        .where(eq(members.circleId, circleId));
      const enrolled = occupants.find((member) => member.userId === userId);
      if (enrolled) return { id: circleId, slot: enrolled.slot };

      const [invitation] = await tx.select().from(invitations)
        .where(and(eq(invitations.circleId, circleId), eq(invitations.tokenHash, hashToken(input.token))));
      const now = new Date();
      if (circle.status !== "FORMING" || !invitation || invitation.revokedAt || invitation.expiresAt <= now ||
          invitation.useCount >= invitation.useLimit) throw missingInvite();
      const occupied = new Set(occupants.map(({ slot }) => slot));
      const slot = Array.from({ length: circle.memberCount }, (_, index) => index + 1).find((position) => !occupied.has(position));
      if (slot === undefined) throw new CircleFailure("CIRCLE_FULL", "All member slots are filled.");

      const destination = await requireLinkedWallet(tx, userId);
      if (destination !== input.destination) throw new CircleFailure("WALLET_REQUIRED", "Your wallet changed. Refresh the invitation and confirm the new address.");
      if (occupants.some((member) => member.destination === destination)) {
        throw new CircleFailure("WALLET_IN_USE", "This wallet already belongs to another slot in this circle.");
      }
      await tx.insert(members).values({
        id: randomUUID(), circleId, userId, slot, destination, destinationConfirmedAt: now,
      });
      await tx.update(invitations).set({ useCount: sql`${invitations.useCount} + 1` }).where(eq(invitations.id, invitation.id));
      await tx.insert(events).values({ id: randomUUID(), circleId, actorId: userId, type: "MEMBER_JOINED", createdAt: now });
      return { id: circleId, slot };
    });
  }

  async bindWallet(userId: string, circleId: string) {
    return this.db.transaction(async (tx) => {
      const circle = await lockCircle(tx, circleId);
      const [member] = await tx.select().from(members).where(and(eq(members.circleId, circleId), eq(members.userId, userId)));
      if (!circle || !member) throw missingCircle();
      if (circle.status !== "FORMING") throw new CircleFailure("CIRCLE_LOCKED", "This circle’s wallet addresses are already locked.");
      const destination = await requireLinkedWallet(tx, userId);
      const [occupied] = await tx.select({ id: members.id }).from(members)
        .where(and(eq(members.circleId, circleId), eq(members.destination, destination)));
      if (occupied && occupied.id !== member.id) throw new CircleFailure("WALLET_IN_USE", "This wallet already belongs to another slot.");
      await tx.update(members).set({ destination, destinationConfirmedAt: new Date() }).where(eq(members.id, member.id));
      return { id: circleId };
    });
  }

  async issueInvite(userId: string, circleId: string) {
    return this.db.transaction(async (tx) => {
      const circle = await lockCircle(tx, circleId);
      if (!circle || circle.organizerId !== userId) throw missingCircle();
      if (circle.status !== "FORMING") throw new CircleFailure("CIRCLE_LOCKED", "This circle has already started.");
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(members).where(eq(members.circleId, circleId));
      if (count >= circle.memberCount) throw new CircleFailure("CIRCLE_FULL", "All member slots are filled.");
      const now = new Date();
      await tx.update(invitations).set({ revokedAt: now }).where(and(eq(invitations.circleId, circleId), isNull(invitations.revokedAt)));
      return createInvitation(tx, circleId, circle.memberCount - count, now);
    });
  }

  async start(userId: string, circleId: string) {
    return this.db.transaction(async (tx) => {
      const circle = await lockCircle(tx, circleId);
      if (!circle || circle.organizerId !== userId) throw missingCircle();
      if (circle.startedAt) return { id: circle.id, status: circle.status };
      if (circle.status !== "FORMING") throw new CircleFailure("CIRCLE_LOCKED", "This circle is closed.");
      const joined = await tx.select({ destination: members.destination }).from(members).where(eq(members.circleId, circleId));
      if (joined.length !== circle.memberCount || joined.some(({ destination }) => destination === demoDestination)) {
        throw new CircleFailure("CIRCLE_NOT_READY", "Every member must join with a verified Stellar Testnet wallet.");
      }
      const now = new Date();
      await tx.update(members).set({ destinationLockedAt: now }).where(eq(members.circleId, circleId));
      await tx.update(invitations).set({ revokedAt: now }).where(and(eq(invitations.circleId, circleId), isNull(invitations.revokedAt)));
      await tx.update(circles).set({ status: "PROVISIONING", startedAt: now }).where(eq(circles.id, circleId));
      await tx.insert(jobs).values({
        id: randomUUID(), businessKey: `provision-wallet:${circleId}`, kind: "PROVISION_WALLET", targetId: circleId,
        state: "PENDING", runAfter: now,
      });
      await tx.insert(events).values({ id: randomUUID(), circleId, actorId: userId, type: "CIRCLE_STARTED", createdAt: now });
      return { id: circleId, status: "PROVISIONING" as const };
    });
  }
}
