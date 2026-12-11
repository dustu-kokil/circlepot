import { and, eq, lt, lte, sql } from "drizzle-orm";
import { pruneExpiredDemos } from "../../db/postgres-demo-store.ts";
import type { CircleDatabase } from "../../db/runtime.ts";
import { runtimeCheckHours, runtimeChecks } from "../../db/schema.ts";
import type { StellarReader } from "../../integrations/stellar/horizon.ts";
import { runTestnetTick } from "../contributions/runner.ts";
import { observedHour, utcHour } from "./history.ts";

type Service = typeof runtimeChecks.$inferSelect.service;
type Outcome = typeof runtimeChecks.$inferSelect.outcome;
const probeInterval = 60_000;
const historyRetention = 7 * 24 * observedHour;
export const checkFreshness = 180_000;

export async function recordRuntimeCheck(db: CircleDatabase, service: Service, outcome: Outcome, checkedAt = new Date()) {
  const lastSuccessAt = outcome === "OK" ? checkedAt : null;
  await db.transaction(async (tx) => {
    await tx.insert(runtimeChecks).values({ service, outcome, checkedAt, lastSuccessAt }).onConflictDoUpdate({
      target: runtimeChecks.service,
      set: { outcome, checkedAt, lastSuccessAt: lastSuccessAt ?? sql`${runtimeChecks.lastSuccessAt}` },
      setWhere: lte(runtimeChecks.checkedAt, checkedAt),
    });
    if (service === "MANUAL_TICK") return;

    const hour = utcHour(checkedAt);
    const hadError = outcome === "ERROR";
    await tx.insert(runtimeCheckHours).values({ service, hour, hadError }).onConflictDoUpdate({
      target: [runtimeCheckHours.service, runtimeCheckHours.hour],
      set: { hadError: sql`${runtimeCheckHours.hadError} OR ${hadError}` },
    });
    await tx.delete(runtimeCheckHours).where(and(
      eq(runtimeCheckHours.service, service), lt(runtimeCheckHours.hour, new Date(hour.getTime() - historyRetention)),
    ));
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
