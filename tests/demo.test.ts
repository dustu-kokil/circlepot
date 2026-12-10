import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDemoCommand, createDemo, DemoConflict, demoPayoutQuote, demoTerms, describeEvent, parseDemoCommand, roundPot, targetPot,
} from "../src/server/domain/demo.ts";
import { DemoStore } from "../src/server/db/demo-store.ts";

const at = "2026-12-10T09:00:00.000Z";
const contribute = (member: "linh" | "minh") => ({ type: "contribute", member, round: 1 }) as const;
const finish = { type: "advancePayout", member: "an", round: 1 } as const;

function fundedCircle() {
  return applyDemoCommand(applyDemoCommand(createDemo(at), contribute("linh"), at), contribute("minh"), at);
}

test("accepts one exact contribution per member and opens voting only when funded", () => {
  const first = applyDemoCommand(createDemo(at), contribute("linh"), at);
  assert.equal(first.rounds[0].status, "collecting");
  assert.equal(roundPot(first.rounds[0]), "400000000");
  assert.equal(applyDemoCommand(first, contribute("linh"), at), first);
  const funded = applyDemoCommand(first, contribute("minh"), at);
  assert.equal(roundPot(funded.rounds[0]), targetPot);
  assert.equal(funded.rounds[0].status, "voting");
  assert.equal(funded.events.filter((event) => event.type === "proposal").length, 1);
  assert.equal(demoPayoutQuote(targetPot).minimum, 1_457_750n);
});

test("requires distinct approvals, processes one payout, and opens the next round", () => {
  const approval = { type: "vote", member: "linh", decision: "approve", round: 1 } as const;
  const first = applyDemoCommand(fundedCircle(), approval, at);
  assert.throws(() => applyDemoCommand(first, finish, at), DemoConflict);
  assert.equal(applyDemoCommand(first, approval, at), first);
  assert.throws(() => applyDemoCommand(first, { ...approval, decision: "reject" }, at), DemoConflict);
  const approved = applyDemoCommand(first, { ...approval, member: "minh" }, at);
  assert.throws(() => applyDemoCommand(approved, { ...finish, member: "linh" }, at), DemoConflict);
  const paid = applyDemoCommand(approved, finish, at);
  assert.equal(paid.rounds[0].status, "paid");
  assert.equal(paid.rounds[0].payoutSteps.length, 5);
  assert.equal(paid.rounds[1].recipient, "an");
  assert.equal(paid.rounds[1].status, "collecting");
  assert.equal(applyDemoCommand(paid, finish, at), paid);
  assert.throws(() => applyDemoCommand(paid, contribute("minh"), at), DemoConflict);
});

test("declines a proposal once remaining votes cannot reach quorum", () => {
  const reject = { type: "vote", member: "linh", decision: "reject", round: 1 } as const;
  const first = applyDemoCommand(fundedCircle(), reject, at);
  const declined = applyDemoCommand(first, { ...reject, member: "minh" }, at);
  assert.equal(declined.rounds[0].status, "declined");
  assert.throws(() => applyDemoCommand(declined, finish, at), DemoConflict);
});

test("keeps the write session separate from the public audit identifier", () => {
  const store = new DemoStore(":memory:");
  try {
    const demo = store.createSession(at);
    const other = store.createSession(at);
    assert.notEqual(demo.sessionId, demo.snapshot.auditId);
    assert.equal(store.apply(demo.snapshot.auditId, contribute("linh"), at), null);
    assert.equal(store.readAudit(demo.sessionId), null);
    store.apply(demo.sessionId, contribute("linh"), at);
    assert.equal(store.readSession(other.sessionId)?.rounds[0].contributions.linh, undefined);
    const recorded = store.readAudit(demo.snapshot.auditId)?.events.at(-1);
    assert.ok(recorded);
    assert.equal(recorded.amount, demoTerms.contribution);
    assert.equal(describeEvent(recorded, true), "Member 1 contributed 20.00 USDC");
  } finally {
    store.close();
  }
});

test("rejects unknown actors and invalid commands at the input boundary", () => {
  assert.equal(parseDemoCommand({ type: "vote", member: "other", decision: "approve", round: 1 }), null);
  assert.equal(parseDemoCommand({ type: "contribute", member: "linh", round: -1 }), null);
  assert.equal(parseDemoCommand({ type: "vote", member: "linh", round: 1, decision: "abstain" }), null);
  assert.deepEqual(parseDemoCommand(contribute("linh")), contribute("linh"));
});
