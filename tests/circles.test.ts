import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { workspaceReturnPath } from "../src/server/auth/return-path.ts";
import * as schema from "../src/server/db/schema.ts";
import { CircleFailure, createCircleSchema } from "../src/server/domain/circles/rules.ts";
import { CircleService } from "../src/server/domain/circles/service.ts";
import { issueWalletChallenge, verifyWalletChallenge } from "../src/server/domain/workspace/wallet.ts";

const settings = {
  name: "Mekong Savings Circle",
  memberCount: 3,
  contribution: "20.0000001",
  period: "WEEKLY",
  timeZone: "Asia/Ho_Chi_Minh",
  graceDays: 2,
  approvalThreshold: 2,
  destination: Keypair.random().publicKey(),
};

function hasCode(code: CircleFailure["code"]) {
  return (error: unknown) => error instanceof CircleFailure && error.code === code;
}

test("validates thresholds, amount precision, supported timezone and fixture destinations", () => {
  assert.equal(createCircleSchema.parse(settings).contribution, 200_000_001n);
  for (const invalid of [
    { approvalThreshold: 1 }, { memberCount: 4 }, { contribution: "1.00000001" },
    { contribution: "922337203685.4775807" }, { timeZone: "+01:00" }, { destination: "personal-qr" },
  ]) assert.equal(createCircleSchema.safeParse({ ...settings, ...invalid }).success, false);
});

test("preserves valid invitations through sign-in and constrains callback destinations", () => {
  const path = `/circles/${randomUUID()}/join?invite=${"a".repeat(64)}`;
  assert.equal(workspaceReturnPath(path), path);
  for (const route of ["/approvals", "/activity", "/explore", "/profile"]) {
    assert.equal(workspaceReturnPath(route), route);
  }
  assert.equal(workspaceReturnPath(`${path}&unused=other`), path);
  for (const invalid of ["//example.com/", "//[", "https://example.com", "/circles/../status", "/circles\\@evil.example", "/circles/example/join"]) {
    assert.equal(workspaceReturnPath(invalid), "/circles");
  }
});

test("Postgres circle formation locks slots, destinations and one provisioning job", async () => {
  const engine = new PGlite();
  try {
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    const db = drizzle(engine, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const service = new CircleService(db);
    const [organizer, second, third, outsider] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    for (const id of [organizer, second, third, outsider]) {
      await engine.query("INSERT INTO auth.users(id) VALUES ($1)", [id]);
    }
    const keys = [organizer, second, third].map(() => Keypair.random());
    const input = createCircleSchema.parse({ ...settings, destination: keys[0].publicKey() });
    await assert.rejects(service.create(organizer, input), hasCode("WALLET_REQUIRED"));
    for (const [index, id] of [organizer, second, third].entries()) {
      const key = keys[index];
      const { challenge } = await issueWalletChallenge(db, id, key.publicKey(), "https://circlepot.example");
      const digest = createHash("sha256").update(`Stellar Signed Message:\n${challenge}`).digest();
      await assert.rejects(verifyWalletChallenge(db, id, key.publicKey(), Buffer.from(keys[(index + 1) % 3].sign(digest)).toString("base64")), hasCode("WALLET_PROOF_INVALID"));
      const signature = Buffer.from(key.sign(digest)).toString("base64");
      await verifyWalletChallenge(db, id, key.publicKey(), signature);
      await assert.rejects(verifyWalletChallenge(db, id, key.publicKey(), signature), hasCode("WALLET_PROOF_INVALID"));
    }
    const requestId = randomUUID();
    const circle = await service.create(organizer, input, requestId);
    assert.ok(circle.invitation);
    const replays = await Promise.all([service.create(organizer, input, requestId), service.create(organizer, input, requestId)]);
    assert.deepEqual(replays, [{ id: circle.id, invitation: null }, { id: circle.id, invitation: null }]);
    await assert.rejects(service.create(organizer, { ...input, name: "Different terms" }, requestId), hasCode("CREATE_REQUEST_CONFLICT"));
    await assert.rejects(service.create(second, input, requestId), hasCode("CREATE_REQUEST_CONFLICT"));
    const preview = await service.previewInvite(circle.id, circle.invitation.token);
    assert.equal(preview.contribution, "200000001");
    assert.equal((await service.list(organizer)).length, 1);
    assert.deepEqual(await service.list(outsider), []);
    assert.equal(await service.membership(outsider, circle.id), null);
    await assert.rejects(service.detail(outsider, circle.id), hasCode("NOT_FOUND"));
    await assert.rejects(service.start(organizer, circle.id), hasCode("CIRCLE_NOT_READY"));
    await assert.rejects(service.issueInvite(outsider, circle.id), hasCode("NOT_FOUND"));
    const replacement = await service.issueInvite(organizer, circle.id);
    await assert.rejects(service.previewInvite(circle.id, circle.invitation.token), hasCode("INVITE_UNAVAILABLE"));
    const stored = await db.select().from(schema.invitations).where(eq(schema.invitations.circleId, circle.id));
    assert.equal(stored.length, 2);
    assert.ok(stored.every((invite) => ![circle.invitation.token, replacement.token].includes(invite.tokenHash)));

    const details = { token: replacement.token, destination: keys[1].publicKey() };
    const [joinA, joinB] = await Promise.all([service.join(second, circle.id, details), service.join(third, circle.id, { ...details, destination: keys[2].publicKey() })]);
    assert.deepEqual([joinA.slot, joinB.slot].sort(), [2, 3]);
    assert.deepEqual(await service.join(second, circle.id, details), joinA);
    await assert.rejects(service.join(outsider, circle.id, details), hasCode("INVITE_UNAVAILABLE"));
    await assert.rejects(service.start(second, circle.id), hasCode("NOT_FOUND"));

    const [firstStart, secondStart] = await Promise.all([service.start(organizer, circle.id), service.start(organizer, circle.id)]);
    assert.deepEqual(firstStart, { id: circle.id, status: "PROVISIONING" });
    assert.deepEqual(secondStart, firstStart);
    assert.deepEqual(await service.membership(second, circle.id), { id: circle.id, started: true, slot: joinA.slot });
    const detail = await service.detail(second, circle.id);
    assert.equal(detail.isOrganizer, false);
    assert.equal(detail.members.length, 3);
    assert.ok(detail.members.every((member) => member.destinationLocked));
    assert.equal(detail.members.find((member) => member.isYou)?.slot, joinA.slot);
    assert.equal(detail.events.filter((event) => event.type === "CIRCLE_STARTED").length, 1);
    assert.equal(JSON.stringify(detail).includes(organizer), false);
    assert.equal(JSON.stringify(detail).includes(replacement.token), false);
    const queued = await db.select().from(schema.jobs).where(eq(schema.jobs.targetId, circle.id));
    assert.equal(queued.length, 1);
    assert.equal(queued[0].state, "PENDING");
    await assert.rejects(service.issueInvite(organizer, circle.id), hasCode("CIRCLE_LOCKED"));

    const anotherCircle = await service.create(organizer, input);
    await db.update(schema.invitations).set({
      createdAt: sql`now() - interval '2 days'`,
      expiresAt: sql`now() - interval '1 day'`,
    }).where(eq(schema.invitations.circleId, anotherCircle.id));
    await assert.rejects(service.join(outsider, anotherCircle.id, {
      token: anotherCircle.invitation.token, destination: settings.destination,
    }), hasCode("INVITE_UNAVAILABLE"));
  } finally {
    await engine.close();
  }
});
