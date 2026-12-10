import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { applyDemoCommand, createDemo, type DemoCommand, type DemoSnapshot, type DemoState } from "../domain/demo.ts";

type DemoRow = { audit_id: string; state: string };

export function isDemoId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{48}$/.test(value);
}

export class DemoStore {
  private readonly db: DatabaseSync;

  constructor(filename: string) {
    if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename, { timeout: 3_000 });
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS demo_sessions (
        session_id TEXT PRIMARY KEY,
        audit_id TEXT NOT NULL UNIQUE,
        state TEXT NOT NULL
      ) STRICT;
    `);
  }

  private snapshot(row: DemoRow): DemoSnapshot {
    const state = JSON.parse(row.state) as DemoState;
    return { ...state, auditId: row.audit_id };
  }

  readSession(sessionId: string) {
    const row = this.db.prepare("SELECT audit_id, state FROM demo_sessions WHERE session_id = ?")
      .get(sessionId) as DemoRow | undefined;
    return row ? this.snapshot(row) : null;
  }

  createSession(at: string) {
    const sessionId = randomBytes(24).toString("hex");
    const auditId = randomBytes(24).toString("hex");
    const state = createDemo(at);
    this.db.prepare("INSERT INTO demo_sessions (session_id, audit_id, state) VALUES (?, ?, ?)")
      .run(sessionId, auditId, JSON.stringify(state));
    return { sessionId, snapshot: { ...state, auditId } };
  }

  apply(sessionId: string, command: DemoCommand, at: string) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const current = this.readSession(sessionId);
      if (!current) {
        this.db.exec("COMMIT");
        return null;
      }
      const state = applyDemoCommand(current, command, at);
      if (state !== current) {
        this.db.prepare("UPDATE demo_sessions SET state = ? WHERE session_id = ?")
          .run(JSON.stringify({ rounds: state.rounds, events: state.events }), sessionId);
      }
      this.db.exec("COMMIT");
      return { ...state, auditId: current.auditId };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  readAudit(auditId: string) {
    const row = this.db.prepare("SELECT audit_id, state FROM demo_sessions WHERE audit_id = ?")
      .get(auditId) as DemoRow | undefined;
    return row ? this.snapshot(row) : null;
  }

  close() {
    this.db.close();
  }
}

let store: DemoStore | undefined;

export function getDemoStore() {
  // The demo database is runtime data and is never part of a deployment bundle.
  store ??= new DemoStore(resolve(/* turbopackIgnore: true */ process.env.CIRCLEPOT_DEMO_DB || ".circlepot/demo.sqlite"));
  return store;
}
