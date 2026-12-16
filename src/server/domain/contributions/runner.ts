import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lte, or } from "drizzle-orm";
import type { CircleDatabase, CircleTransaction } from "../../db/runtime.ts";
import { jobs, members } from "../../db/schema.ts";
import { HorizonFailure, type StellarReader } from "../../integrations/stellar/horizon.ts";
import { closePayoutReadiness, payoutReadinessJob, preparePayoutJob, preparePayoutRehearsal, settlementDisabled } from "../payouts/rehearsal.ts";
import { activateWallet, provisioningTarget, reconcilePage } from "./ledger.ts";

const jobKinds = ["PROVISION_WALLET", "POLL_CONTRIBUTIONS", preparePayoutJob, payoutReadinessJob];
const leaseMilliseconds = 60_000;
const intervalMilliseconds = 55_000;

type Job = typeof jobs.$inferSelect & { executionToken: string; claimedAt: Date };
type Plan = { done: boolean; reason?: string; write?: (tx: CircleTransaction) => Promise<void> };

async function claim(db: CircleDatabase, now: Date): Promise<Job | null> {
  return db.transaction(async (tx) => {
    const [job] = await tx.select().from(jobs).where(and(
      inArray(jobs.kind, jobKinds),
      or(
        and(eq(jobs.state, "PENDING"), lte(jobs.runAfter, now)),
        and(eq(jobs.state, "RUNNING"), lte(jobs.leaseExpiry, now)),
      ),
    )).orderBy(asc(jobs.runAfter)).limit(1).for("update", { skipLocked: true });
    if (!job) return null;
    const executionToken = randomUUID();
    await tx.update(jobs).set({
      state: "RUNNING", executionToken, leaseExpiry: new Date(now.getTime() + leaseMilliseconds),
      attemptCount: job.attemptCount + 1,
    }).where(eq(jobs.id, job.id));
    return { ...job, executionToken, claimedAt: now };
  });
}

async function planJob(db: CircleDatabase, stellar: StellarReader, job: Job, signal: AbortSignal): Promise<Plan> {
  if (job.kind === preparePayoutJob) return { done: true, write: (tx) => preparePayoutRehearsal(tx, job.targetId) };
  if (job.kind === payoutReadinessJob) {
    return { done: true, reason: settlementDisabled, write: (tx) => closePayoutReadiness(tx, job.targetId) };
  }
  const target = await provisioningTarget(db, job.targetId);
  if (job.kind === "PROVISION_WALLET") {
    if (target?.circle.status !== "PROVISIONING") return { done: true };
    if (!target.wallet) return { done: false, reason: "AWAITING_WALLET" };
    const { id, address, assetIssuer } = target.wallet;
    const inspected = await stellar.inspectWallet(address, assetIssuer, target.circle.contribution * BigInt(target.circle.memberCount), signal);
    if (!inspected.ready) return { done: false, reason: inspected.code };
    if (target.wallet.custodyMode === "MEMBER_MULTISIG") {
      const joined = await db.select({ address: members.destination }).from(members).where(eq(members.circleId, job.targetId));
      if (joined.length !== target.circle.memberCount ||
          !await stellar.hasMemberQuorum?.(address, joined.map((member) => member.address), target.circle.approvalThreshold, signal)) {
        return { done: false, reason: "POT_QUORUM_NOT_READY" };
      }
    }
    return { done: true, write: (tx) => activateWallet(tx, job.targetId, id, inspected, new Date()) };
  }

  if (target?.circle.status !== "ACTIVE" || target.wallet?.status !== "READY") return { done: true };
  const { id, address, cursor, checkedLedger, checkedLedgerHash } = target.wallet;
  if (!cursor || !checkedLedger || !checkedLedgerHash) throw new HorizonFailure("LEDGER_CHECKPOINT_MISSING");
  const head = await stellar.head(signal, { ledger: checkedLedger, hash: checkedLedgerHash });
  if (head.ledger < checkedLedger || head.oldestLedger > checkedLedger) {
    throw new HorizonFailure("LEDGER_HISTORY_GAP");
  }
  const page = await stellar.payments(address, cursor, signal);
  return { done: false, write: (tx) => reconcilePage(tx, job.targetId, id, cursor, head, page) };
}

async function finish(db: CircleDatabase, job: Job, plan: Plan) {
  await db.transaction(async (tx) => {
    const [owned] = await tx.select({ id: jobs.id }).from(jobs).where(and(
      eq(jobs.id, job.id), eq(jobs.executionToken, job.executionToken), eq(jobs.state, "RUNNING"),
    )).for("update");
    if (!owned) return;
    await plan.write?.(tx);
    await tx.update(jobs).set({
      state: plan.done ? "COMPLETED" : "PENDING", leaseExpiry: null, executionToken: null,
      runAfter: new Date(Math.max(Date.now() + 1_000, job.claimedAt.getTime() + intervalMilliseconds)),
      lastError: plan.reason ?? null,
      attemptCount: plan.reason ? job.attemptCount + 1 : 0,
    }).where(eq(jobs.id, job.id));
  });
}

export async function runTestnetTick(db: CircleDatabase, stellar: StellarReader, signal = AbortSignal.timeout(25_000)) {
  let processed = 0;
  let waiting = 0;
  for (; processed < 3 && !signal.aborted; processed++) {
    const job = await claim(db, new Date());
    if (!job) break;
    let plan: Plan;
    try {
      plan = await planJob(db, stellar, job, signal);
      await finish(db, job, plan);
    } catch (error) {
      const reason = error instanceof HorizonFailure ? error.code : "JOB_RETRY";
      plan = { done: false, reason };
      await finish(db, job, plan);
    }
    if (plan.reason && !plan.done) waiting++;
  }
  return { processed, waiting };
}
