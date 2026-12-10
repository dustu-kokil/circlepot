import { eq, lte, sql } from "drizzle-orm";
import { pruneExpiredDemos } from "../../db/postgres-demo-store.ts";
import type { CircleDatabase } from "../../db/runtime.ts";
import { runtimeChecks } from "../../db/schema.ts";
import type { StellarReader } from "../../integrations/stellar/horizon.ts";
import { runTestnetTick } from "../contributions/runner.ts";

type Service = typeof runtimeChecks.$inferSelect.service;
type Outcome = typeof runtimeChecks.$inferSelect.outcome;
const probeInterval = 60_000;
export const checkFreshness = 180_000;

export async function recordRuntimeCheck(db: CircleDatabase, service: Service, outcome: Outcome, checkedAt = new Date()) {
  const lastSuccessAt = outcome === "OK" ? checkedAt : null;
  await db.insert(runtimeChecks).values({ service, outcome, checkedAt, lastSuccessAt }).onConflictDoUpdate({
    target: runtimeChecks.service,
    set: {
      outcome, checkedAt,
      lastSuccessAt: lastSuccessAt ?? sql`${runtimeChecks.lastSuccessAt}`,
    },
    setWhere: lte(runtimeChecks.checkedAt, checkedAt),
  });
}

async function observeStellar(db: CircleDatabase, stellar: StellarReader, now: Date, signal: AbortSignal) {
  const [prior] = await db.select({ at: runtimeChecks.checkedAt }).from(runtimeChecks).where(eq(runtimeChecks.service, "STELLAR"));
  if (prior && now.getTime() - prior.at.getTime() < probeInterval) return;
  let outcome: Outcome = "OK";
  try {
    await stellar.head(signal);
  } catch {
    outcome = "ERROR";
  }
  await recordRuntimeCheck(db, "STELLAR", outcome, now);
}

export async function runObservedTick(
  db: CircleDatabase, stellar: StellarReader, source: "SCHEDULED_TICK" | "MANUAL_TICK", cleanHostedDemos = false,
) {
  const startedAt = new Date();
  const observed = observeStellar(db, stellar, startedAt, AbortSignal.timeout(12_000)).catch(() => {});
  try {
    const result = await runTestnetTick(db, stellar);
    if (cleanHostedDemos) await pruneExpiredDemos(db, startedAt);
    await recordRuntimeCheck(db, source, "OK", startedAt);
    return result;
  } catch (error) {
    await recordRuntimeCheck(db, source, "ERROR", startedAt).catch(() => {});
    throw error;
  } finally {
    await observed;
  }
}
