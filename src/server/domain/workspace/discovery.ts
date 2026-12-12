import { and, desc, eq, sql } from "drizzle-orm";
import type { RuntimeDatabase } from "../../db/runtime.ts";
import { circles } from "../../db/schema.ts";

export async function discoverCircles(db: RuntimeDatabase) {
  const [results, totals] = await Promise.all([
    db.select({ id: circles.id, name: circles.name, members: circles.memberCount, status: circles.status, contribution: circles.contribution })
      .from(circles).where(and(eq(circles.auditListed, true), eq(circles.mode, "TESTNET"))).orderBy(desc(circles.createdAt), desc(circles.id)).limit(60),
    db.execute<{ active: number; moved: string; payouts: number }>(sql`
      select count(*) filter (where c.status = 'ACTIVE')::int as active,
        coalesce(sum(paid.amount), 0)::text as moved,
        coalesce(sum(settled.total), 0)::int as payouts
      from circlepot.circles c
      left join lateral (
        select sum(p.amount_stroops) as amount from circlepot.rounds r
        join circlepot.ledger_payments p on p.round_id = r.id and p.outcome = 'MATCHED'
        where r.circle_id = c.id
      ) paid on true
      left join lateral (
        select count(*) as total from circlepot.rounds r
        join circlepot.payout_intents p on p.round_id = r.id and p.status = 'SETTLED'
        where r.circle_id = c.id
      ) settled on true
      where c.audit_listed = true and c.mode = 'TESTNET'
    `),
  ]);
  return { results, active: totals[0]?.active ?? 0, moved: totals[0]?.moved ?? "0", payouts: totals[0]?.payouts ?? 0 };
}
