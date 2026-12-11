import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { authCookieOptions } from "../src/server/auth/config.ts";
import { connectPostgres } from "../src/server/db/connection.ts";
import { demoStorageMode } from "../src/server/db/demo-persistence.ts";
import { PostgresDemoStore, pruneExpiredDemos } from "../src/server/db/postgres-demo-store.ts";
import * as schema from "../src/server/db/schema.ts";
import { recordRuntimeCheck, runObservedTick } from "../src/server/domain/release/observation.ts";
import { hourlyTimeline } from "../src/server/domain/release/history.ts";
import { observedState } from "../src/server/domain/release/status.ts";

test("remote Postgres requires certificate and hostname verification even with an older URL", async () => {
  const supabase = connectPostgres("postgres://runtime@aws-0-test.pooler.supabase.com/db?sslmode=disable", { max: 1 });
  const local = connectPostgres("postgres://runtime@127.0.0.1/db?sslmode=disable", { max: 1 });
  try {
    assert.equal(local.options.ssl, false);
    const tls = supabase.options.ssl;
    assert.ok(tls && typeof tls === "object" && typeof tls.ca === "string");
    assert.equal(tls.rejectUnauthorized, true);
    assert.match(tls.ca, /BEGIN CERTIFICATE/);
    assert.throws(() => connectPostgres("postgres://runtime@127.0.0.1/db?host=remote.example", { max: 1 }), /single-host/);
  } finally {
    await Promise.all([supabase.end(), local.end()]);
  }
});

test("server auth cookies use HttpOnly and require TLS on the HTTPS deployment origin", (context) => {
  const saved = process.env.APP_BASE_URL;
  context.after(() => {
    if (saved === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = saved;
  });
  process.env.APP_BASE_URL = "https://circlepot.example";
  assert.deepEqual(authCookieOptions(), { secure: true, httpOnly: true, sameSite: "lax" });
  process.env.APP_BASE_URL = "http://127.0.0.1:3000";
  assert.deepEqual(authCookieOptions(), { secure: false, httpOnly: true, sameSite: "lax" });
  process.env.APP_BASE_URL = "http://circlepot.example";
  assert.throws(authCookieOptions, /HTTPS origin/);
});

test("Vercel demo storage requires Postgres and the local default uses SQLite", () => {
  const settings = ["VERCEL", "DATABASE_URL", "CIRCLEPOT_DEMO_STORAGE"];
  const saved = settings.map((name) => process.env[name]);
  try {
    for (const name of settings) delete process.env[name];
    assert.equal(demoStorageMode(), "sqlite");
    process.env.VERCEL = "1";
    assert.equal(demoStorageMode(), "unavailable");
    process.env.DATABASE_URL = "postgres://test.invalid/sample";
    assert.equal(demoStorageMode(), "postgres");
  } finally {
    settings.forEach((name, index) => {
      if (saved[index] === undefined) delete process.env[name];
      else process.env[name] = saved[index];
    });
  }
});

test("hosted demo persists across store instances, expires separately, and records real observations", async () => {
  const engine = new PGlite();
  try {
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    const db = drizzle(engine, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const store = new PostgresDemoStore(db);
    const now = new Date();
    const created = await store.createSession(now.toISOString());
    const independentStore = new PostgresDemoStore(db);
    await assert.rejects(independentStore.apply(created.sessionId, { type: "advancePayout", member: "an", round: 1 }, now.toISOString()),
      /approved payout/);
    assert.equal(await independentStore.readSession(created.snapshot.auditId), null);
    assert.equal(await independentStore.readAudit(created.sessionId), null);
    await Promise.all([
      store.apply(created.sessionId, { type: "contribute", member: "linh", round: 1 }, now.toISOString()),
      independentStore.apply(created.sessionId, { type: "contribute", member: "minh", round: 1 }, now.toISOString()),
    ]);
    assert.equal((await independentStore.readAudit(created.snapshot.auditId))?.rounds[0].status, "voting");
    const historic = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1_000).toISOString();
    const expired = await store.createSession(historic);
    await store.createSession(historic);
    assert.equal(await store.readAudit(expired.snapshot.auditId), null);
    await pruneExpiredDemos(db);
    assert.equal((await db.select().from(schema.hostedDemoSessions)).length, 1);

    await runObservedTick(db, {
      head: async () => ({ ledger: 1, oldestLedger: 1, hash: "f".repeat(64), closedAt: now }),
      inspectWallet: async () => { throw new Error("No queued wallets in this fixture"); },
      payments: async () => { throw new Error("No queued payments in this fixture"); },
    }, "MANUAL_TICK");
    const observations = await db.select().from(schema.runtimeChecks);
    assert.deepEqual(observations.map(({ service }) => service).sort(), ["MANUAL_TICK", "STELLAR"]);
    const first = observations.find(({ service }) => service === "STELLAR");
    assert.ok(first);
    assert.equal(observedState(first).state, "OBSERVED");
    const later = new Date(first.checkedAt.getTime() + 5_000);
    await recordRuntimeCheck(db, "STELLAR", "ERROR", later);
    await recordRuntimeCheck(db, "STELLAR", "OK", first.checkedAt);
    const [latest] = await db.select().from(schema.runtimeChecks).where(eq(schema.runtimeChecks.service, "STELLAR"));
    assert.equal(observedState(latest, later).state, "UNAVAILABLE");
    assert.equal(latest.lastSuccessAt?.toISOString(), first.checkedAt.toISOString());
    assert.equal(observedState(latest, new Date(later.getTime() + 181_000)).state, "STALE");

    const recovery = new Date(later.getTime() + 1);
    await recordRuntimeCheck(db, "STELLAR", "OK", recovery);
    const hours = await db.select().from(schema.runtimeCheckHours);
    assert.ok(hours.every(({ service }) => service === "STELLAR"));
    assert.equal(hourlyTimeline(hours, later).at(-1)?.state, "ERROR");
  } finally {
    await engine.close();
  }
});

test("hourly status shows failures and passed checks without filling gaps", () => {
  const now = new Date("2026-12-11T01:47:00Z");
  const result = hourlyTimeline([
    { hour: new Date("2026-12-10T23:00:00Z"), hadError: false },
    { hour: new Date("2026-12-11T01:00:00Z"), hadError: true },
  ], now);
  assert.equal(result.length, 24);
  assert.equal(result[0].hour, "2026-12-10T02:00:00.000Z");
  assert.deepEqual(result.slice(-3).map(({ state }) => state), ["OK", "UNOBSERVED", "ERROR"]);
});
