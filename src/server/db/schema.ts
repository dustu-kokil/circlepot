import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { initialReminders, type EmailReminders } from "../domain/workspace/profile.ts";
import type { DemoState } from "../domain/demo.ts";

const privateSchema = pgSchema("circlepot");
const clock = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const profiles = privateSchema.table("profiles", {
  userId: uuid("user_id").primaryKey(),
  displayName: text("display_name"),
  contactEmail: text("contact_email"),
  emailReminders: jsonb("email_reminders").$type<EmailReminders>().notNull().default(initialReminders),
  passportSlug: text("passport_slug").unique(),
  testnetAddress: text("testnet_address"),
  walletChallenge: text("wallet_challenge"),
  walletChallengeExpiresAt: clock("wallet_challenge_expires_at"),
  createdAt: clock("created_at").notNull(),
});

export const walletIdentities = privateSchema.table("wallet_identities", {
  address: text("address").primaryKey(),
  userId: uuid("user_id").notNull().unique().references(() => profiles.userId),
  createdAt: clock("created_at").notNull(),
});

export const walletLoginChallenges = privateSchema.table("wallet_login_challenges", {
  browserHash: text("browser_hash").primaryKey(),
  transactionHash: text("transaction_hash").notNull(),
  address: text("address").notNull(),
  linkUserId: uuid("link_user_id"),
  expiresAt: clock("expires_at").notNull(),
});

export const walletSessions = privateSchema.table("wallet_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => profiles.userId),
  expiresAt: clock("expires_at").notNull(),
  revokedAt: clock("revoked_at"),
});

export const requestLimits = privateSchema.table("request_limits", {
  scope: text("scope").notNull(),
  subjectHash: text("subject_hash").notNull(),
  windowStartedAt: clock("window_started_at").notNull(),
  attempts: integer("attempts").notNull(),
}, (table) => [
  primaryKey({ columns: [table.scope, table.subjectHash] }),
  index("request_limits_window_idx").on(table.windowStartedAt),
]);

export const circles = privateSchema.table("circles", {
  id: uuid("id").primaryKey(),
  organizerId: uuid("organizer_id").notNull().references(() => profiles.userId),
  name: text("name").notNull(),
  auditSlug: text("audit_slug").notNull().unique(),
  auditShared: boolean("audit_shared").notNull().default(false),
  auditListed: boolean("audit_listed").notNull().default(false),
  memberCount: integer("member_count").notNull(),
  contribution: bigint("contribution_stroops", { mode: "bigint" }).notNull(),
  period: text("period", { enum: ["WEEKLY", "MONTHLY"] }).notNull(),
  timeZone: text("time_zone").notNull(),
  graceDays: integer("grace_days").notNull(),
  approvalThreshold: integer("approval_threshold").notNull(),
  status: text("status", { enum: ["FORMING", "PROVISIONING", "ACTIVE", "COMPLETED", "CANCELLED"] }).notNull(),
  mode: text("mode", { enum: ["TESTNET"] }).notNull(),
  createdAt: clock("created_at").notNull(),
  startedAt: clock("started_at"),
  cancelledAt: clock("cancelled_at"),
  recoveryReason: text("recovery_reason", { enum: ["MISSED_CONTRIBUTION", "DECLINED_PAYOUT", "CUSTODY_LOSS"] }),
});

export const members = privateSchema.table("members", {
  id: uuid("id").primaryKey(),
  circleId: uuid("circle_id").notNull().references(() => circles.id),
  userId: uuid("user_id").notNull().references(() => profiles.userId),
  slot: integer("slot").notNull(),
  destination: text("destination").notNull(),
  destinationConfirmedAt: clock("destination_confirmed_at").notNull(),
  destinationLockedAt: clock("destination_locked_at"),
}, (table) => [
  uniqueIndex("members_circle_user_key").on(table.circleId, table.userId),
  uniqueIndex("members_circle_slot_key").on(table.circleId, table.slot),
  index("members_user_idx").on(table.userId),
]);

export const invitations = privateSchema.table("invitations", {
  id: uuid("id").primaryKey(),
  circleId: uuid("circle_id").notNull().references(() => circles.id),
  tokenHash: text("token_hash").notNull().unique(),
  useLimit: integer("use_limit").notNull(),
  useCount: integer("use_count").notNull().default(0),
  createdAt: clock("created_at").notNull(),
  expiresAt: clock("expires_at").notNull(),
  revokedAt: clock("revoked_at"),
}, (table) => [index("invitations_circle_idx").on(table.circleId)]);

export const events = privateSchema.table("events", {
  id: uuid("id").primaryKey(),
  circleId: uuid("circle_id").notNull().references(() => circles.id),
  actorId: uuid("actor_id").references(() => profiles.userId),
  type: text("type", { enum: [
    "CIRCLE_CREATED", "MEMBER_JOINED", "CIRCLE_STARTED", "WALLET_READY", "PAYMENT_MATCHED", "ROUND_LATE", "ROUND_HELD", "ROUND_REOPENED", "ROUND_FUNDED",
    "PAYOUT_PROPOSED", "PAYOUT_VOTED", "PAYOUT_APPROVED", "PAYOUT_DECLINED", "PAYOUT_BLOCKED", "PAYOUT_SETTLED",
    "CIRCLE_CANCELLED", "REFUND_SETTLED",
  ] }).notNull(),
  createdAt: clock("created_at").notNull(),
}, (table) => [index("events_circle_time_idx").on(table.circleId, table.createdAt)]);

export const jobs = privateSchema.table("jobs", {
  id: uuid("id").primaryKey(),
  businessKey: text("business_key").notNull().unique(),
  kind: text("kind").notNull(),
  targetId: uuid("target_id").notNull(),
  state: text("state", { enum: ["PENDING", "RUNNING", "COMPLETED", "FAILED"] }).notNull(),
  runAfter: clock("run_after").notNull(),
  leaseExpiry: clock("lease_expiry"),
  executionToken: uuid("execution_token"),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastError: text("last_error"),
}, (table) => [index("jobs_due_idx").on(table.state, table.runAfter)]);

export const wallets = privateSchema.table("wallets", {
  id: uuid("id").primaryKey(),
  circleId: uuid("circle_id").notNull().unique().references(() => circles.id),
  address: text("address").notNull().unique(),
  custodyReference: text("custody_reference").notNull(),
  custodyMode: text("custody_mode", { enum: ["SUPERVISED", "MEMBER_MULTISIG"] }).notNull().default("SUPERVISED"),
  assetIssuer: text("asset_issuer").notNull(),
  status: text("status", { enum: ["VERIFYING", "READY"] }).notNull(),
  cursor: text("cursor"),
  checkedLedger: integer("checked_ledger"),
  checkedLedgerHash: text("checked_ledger_hash"),
  readyAt: clock("ready_at"),
});

export const rounds = privateSchema.table("rounds", {
  id: uuid("id").primaryKey(),
  circleId: uuid("circle_id").notNull().references(() => circles.id),
  number: integer("round_number").notNull(),
  winnerMemberId: uuid("winner_member_id").notNull().references(() => members.id),
  openedAt: clock("opened_at").notNull(),
  dueAt: clock("due_at").notNull(),
  graceEndsAt: clock("grace_ends_at").notNull(),
  reopenedAt: clock("reopened_at"),
  reopenedUntil: clock("reopened_until"),
  fundedAt: clock("funded_at"),
  status: text("status", { enum: ["OPEN", "LATE", "ON_HOLD", "FUNDED", "PAID"] }).notNull(),
}, (table) => [
  uniqueIndex("rounds_circle_number_key").on(table.circleId, table.number),
  uniqueIndex("rounds_one_active_key").on(table.circleId).where(sql`${table.status} <> 'PAID'`),
]);

export const roundMembers = privateSchema.table("round_members", {
  id: uuid("id").primaryKey(),
  roundId: uuid("round_id").notNull().references(() => rounds.id),
  memberId: uuid("member_id").notNull().references(() => members.id),
  walletId: uuid("wallet_id").notNull().references(() => wallets.id),
  memo: text("memo").notNull(),
  expectedAmount: bigint("expected_stroops", { mode: "bigint" }).notNull(),
  paymentXdr: text("payment_xdr"),
  paymentExpiresAt: clock("payment_expires_at"),
}, (table) => [
  uniqueIndex("round_members_round_member_key").on(table.roundId, table.memberId),
  uniqueIndex("round_members_wallet_memo_key").on(table.walletId, table.memo),
]);

export const paymentOutcomes = [
  "MATCHED", "DUPLICATE", "WRONG_ASSET", "WRONG_AMOUNT", "WRONG_SENDER", "MISSING_MEMO", "UNKNOWN_MEMO", "OUT_OF_WINDOW", "ROUND_CLOSED",
] as const;
export type PaymentOutcome = (typeof paymentOutcomes)[number];

export const ledgerPayments = privateSchema.table("ledger_payments", {
  id: uuid("id").primaryKey(),
  walletId: uuid("wallet_id").notNull().references(() => wallets.id),
  roundId: uuid("round_id").references(() => rounds.id),
  operationId: text("operation_id").notNull().unique(),
  cursor: text("cursor").notNull(),
  hash: text("transaction_hash").notNull(),
  assetCode: text("asset_code"),
  assetIssuer: text("asset_issuer"),
  amount: bigint("amount_stroops", { mode: "bigint" }).notNull(),
  ledgerClosedAt: clock("ledger_closed_at").notNull(),
  outcome: text("outcome", { enum: paymentOutcomes }).notNull(),
}, (table) => [index("ledger_payments_wallet_time_idx").on(table.walletId, table.ledgerClosedAt)]);

export const contributions = privateSchema.table("contributions", {
  id: uuid("id").primaryKey(),
  roundMemberId: uuid("round_member_id").notNull().unique().references(() => roundMembers.id),
  paymentId: uuid("payment_id").notNull().unique().references(() => ledgerPayments.id),
});

export const stellarRefunds = privateSchema.table("stellar_refunds", {
  id: uuid("id").primaryKey(),
  paymentId: uuid("payment_id").notNull().references(() => ledgerPayments.id),
  walletId: uuid("wallet_id").notNull().references(() => wallets.id),
  status: text("status", { enum: ["PREPARED", "SETTLED", "RELEASED"] }).notNull(),
  transactionHash: text("transaction_hash").notNull().unique(),
  paymentXdr: text("payment_xdr").notNull(),
  expiresAt: clock("expires_at").notNull(),
  createdAt: clock("created_at").notNull(),
  settledAt: clock("settled_at"),
}, (table) => [
  uniqueIndex("stellar_refunds_payment_key").on(table.paymentId).where(sql`${table.status} <> 'RELEASED'`),
  uniqueIndex("stellar_refunds_wallet_pending_key").on(table.walletId).where(sql`${table.status} = 'PREPARED'`),
]);

export const payoutIntents = privateSchema.table("payout_intents", {
  id: uuid("id").primaryKey(),
  roundId: uuid("round_id").notNull().unique().references(() => rounds.id),
  recipientMemberId: uuid("recipient_member_id").notNull().references(() => members.id),
  mode: text("mode", { enum: ["REHEARSAL", "STELLAR"] }).notNull(),
  status: text("status", { enum: ["AWAITING_APPROVAL", "APPROVED", "DECLINED", "BLOCKED", "SETTLED"] }).notNull(),
  transactionHash: text("transaction_hash").unique(),
  settledAt: clock("settled_at"),
  paymentXdr: text("payment_xdr"),
  paymentExpiresAt: clock("payment_expires_at"),
  activeRevision: integer("active_revision").notNull(),
  createdAt: clock("created_at").notNull(),
  approvedAt: clock("approved_at"),
  blockedAt: clock("blocked_at"),
});

export const payoutRevisions = privateSchema.table("payout_revisions", {
  id: uuid("id").primaryKey(),
  intentId: uuid("intent_id").notNull().references(() => payoutIntents.id),
  number: integer("revision_number").notNull(),
  destination: text("destination").notNull(),
  grossAmount: bigint("gross_stroops", { mode: "bigint" }).notNull(),
  estimatedFee: bigint("estimated_fee_stroops", { mode: "bigint" }).notNull(),
  estimatedLocal: bigint("estimated_local_minor", { mode: "bigint" }).notNull(),
  minimumLocal: bigint("minimum_local_minor", { mode: "bigint" }).notNull(),
  currency: text("currency", { enum: ["VND", "USDC"] }).notNull(),
  approvalThreshold: integer("approval_threshold").notNull(),
  eligibleCount: integer("eligible_count").notNull(),
  createdAt: clock("created_at").notNull(),
}, (table) => [uniqueIndex("payout_revisions_intent_number_key").on(table.intentId, table.number)]);

export const payoutVotes = privateSchema.table("payout_votes", {
  id: uuid("id").primaryKey(),
  revisionId: uuid("revision_id").notNull().references(() => payoutRevisions.id),
  roundMemberId: uuid("round_member_id").notNull().references(() => roundMembers.id),
  decision: text("decision", { enum: ["APPROVE", "REJECT"] }).notNull(),
  createdAt: clock("created_at").notNull(),
}, (table) => [uniqueIndex("payout_votes_revision_member_key").on(table.revisionId, table.roundMemberId)]);

export const hostedDemoSessions = privateSchema.table("demo_sessions", {
  sessionId: text("session_id").primaryKey(),
  auditId: text("audit_id").notNull().unique(),
  state: jsonb("state").$type<DemoState>().notNull(),
  expiresAt: clock("expires_at").notNull(),
}, (table) => [index("demo_sessions_expiry_idx").on(table.expiresAt)]);

export const runtimeChecks = privateSchema.table("runtime_checks", {
  service: text("service", { enum: ["STELLAR", "SCHEDULED_TICK", "MANUAL_TICK"] }).primaryKey(),
  outcome: text("outcome", { enum: ["OK", "ERROR"] }).notNull(),
  checkedAt: clock("checked_at").notNull(),
  lastSuccessAt: clock("last_success_at"),
});

export const runtimeCheckHours = privateSchema.table("runtime_check_hours", {
  service: text("service", { enum: ["STELLAR", "SCHEDULED_TICK"] }).notNull(),
  hour: clock("hour").notNull(),
  hadError: boolean("had_error").notNull(),
}, (table) => [primaryKey({ columns: [table.service, table.hour] })]);
