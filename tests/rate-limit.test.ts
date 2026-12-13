import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { enforceRateLimit, pruneRateLimits, RateLimitError } from "../src/server/auth/rate-limit.ts";
import * as schema from "../src/server/db/schema.ts";

test("request budgets atomically cap concurrent attempts, reset, and prune old buckets", async () => {
  const engine = new PGlite();
  try {
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    const db = drizzle(engine, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const subject = "test account";
    const results = await Promise.allSettled(Array.from({ length: 16 }, () => enforceRateLimit(db, "circle-invite", subject)));
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 12);
    for (const result of results) {
      if (result.status === "rejected") assert.ok(result.reason instanceof RateLimitError);
    }
    await enforceRateLimit(db, "circle-invite", "another account");
    await enforceRateLimit(db, "circle-join", subject);
    const [exhausted] = (await db.select().from(schema.requestLimits)).filter((bucket) => bucket.attempts === 12);
    assert.ok(exhausted);
    assert.notEqual(exhausted.subjectHash, subject);
    const exhaustedBucket = eq(schema.requestLimits.subjectHash, exhausted.subjectHash);
    await db.update(schema.requestLimits).set({ windowStartedAt: new Date(0) }).where(exhaustedBucket);
    await enforceRateLimit(db, "circle-invite", subject);
    const [restarted] = await db.select().from(schema.requestLimits).where(exhaustedBucket);
    assert.equal(restarted.attempts, 1);
    await db.update(schema.requestLimits).set({ windowStartedAt: new Date(0) }).where(exhaustedBucket);
    await pruneRateLimits(db);
    assert.equal((await db.select().from(schema.requestLimits)).length, 2);
  } finally {
    await engine.close();
  }
});
