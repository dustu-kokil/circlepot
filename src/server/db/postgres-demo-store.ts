import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, lte } from "drizzle-orm";
import { applyDemoCommand, createDemo, type DemoCommand } from "../domain/demo.ts";
import type { CircleDatabase } from "./runtime.ts";
import { hostedDemoSessions } from "./schema.ts";

export const demoSessionLifetime = 7 * 24 * 60 * 60;
type DemoRow = typeof hostedDemoSessions.$inferSelect;

function snapshot(row: DemoRow) {
  return { ...row.state, auditId: row.auditId };
}

export class PostgresDemoStore {
  private readonly db: CircleDatabase;

  constructor(db: CircleDatabase) {
    this.db = db;
  }

  async createSession(at: string) {
    const sessionId = randomBytes(24).toString("hex");
    const auditId = randomBytes(24).toString("hex");
    const state = createDemo(at);
    const expiresAt = new Date(Date.parse(at) + demoSessionLifetime * 1_000);
    await this.db.insert(hostedDemoSessions).values({ sessionId, auditId, state, expiresAt });
    return { sessionId, snapshot: { ...state, auditId } };
  }

  async readSession(sessionId: string) {
    const [row] = await this.db.select().from(hostedDemoSessions)
      .where(and(eq(hostedDemoSessions.sessionId, sessionId), gt(hostedDemoSessions.expiresAt, new Date())));
    return row ? snapshot(row) : null;
  }

  async readAudit(auditId: string) {
    const [row] = await this.db.select().from(hostedDemoSessions)
      .where(and(eq(hostedDemoSessions.auditId, auditId), gt(hostedDemoSessions.expiresAt, new Date())));
    return row ? snapshot(row) : null;
  }

  async apply(sessionId: string, command: DemoCommand, at: string) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(hostedDemoSessions)
        .where(and(eq(hostedDemoSessions.sessionId, sessionId), gt(hostedDemoSessions.expiresAt, new Date(at))))
        .for("update");
      if (!row) return null;
      const state = applyDemoCommand(row.state, command, at);
      if (state !== row.state) await tx.update(hostedDemoSessions).set({ state }).where(eq(hostedDemoSessions.sessionId, sessionId));
      return { ...state, auditId: row.auditId };
    });
  }
}

export async function pruneExpiredDemos(db: CircleDatabase, cutoff = new Date()) {
  return db.transaction(async (tx) => {
    const expired = tx.select({ id: hostedDemoSessions.sessionId }).from(hostedDemoSessions)
      .where(lte(hostedDemoSessions.expiresAt, cutoff)).orderBy(asc(hostedDemoSessions.expiresAt))
      .limit(100).for("update", { skipLocked: true });
    await tx.delete(hostedDemoSessions).where(inArray(hostedDemoSessions.sessionId, expired));
  });
}
