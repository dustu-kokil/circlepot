import { sql } from "drizzle-orm";
import type { RuntimeDatabase } from "../../db/runtime.ts";

export async function workspaceOverview(db: RuntimeDatabase, userId: string) {
  return db.execute<{
    id: string; name: string; status: "FORMING" | "PROVISIONING" | "ACTIVE" | "COMPLETED" | "CANCELLED";
    slots: number; contribution: string; round: number | null; round_status: string | null;
    winner: number | null; due_at: string | null; paid: number; total: string; my_payment: boolean;
    saved: string; received: string; on_time: number; contributions: number;
  }>(sql`
    select c.id, c.name, c.status, c.member_count as slots, c.contribution_stroops::text as contribution,
           r.round_number as round, r.status as round_status, win.slot as winner, r.due_at::text,
           coalesce(progress.paid, 0) as paid, coalesce(progress.total, '0') as total,
           coalesce(progress.my_payment, false) as my_payment,
           personal.saved, personal.on_time, personal.contributions, payout.received
    from circlepot.members member
    join circlepot.circles c on c.id = member.circle_id
    left join lateral (
      select * from circlepot.rounds where circle_id = c.id order by round_number desc limit 1
    ) r on true
    left join circlepot.members win on win.id = r.winner_member_id
    left join lateral (
      select count(*)::int as paid, coalesce(sum(p.amount_stroops), 0)::text as total,
             bool_or(rm.member_id = member.id) as my_payment
      from circlepot.round_members rm
      join circlepot.contributions contribution on contribution.round_member_id = rm.id
      join circlepot.ledger_payments p on p.id = contribution.payment_id
      where rm.round_id = r.id and p.outcome = 'MATCHED'
    ) progress on true
    join lateral (
      select coalesce(sum(p.amount_stroops), 0)::text as saved,
        count(*) filter (where p.ledger_closed_at <= historical.due_at)::int as on_time,
        count(*)::int as contributions
      from circlepot.round_members rm
      join circlepot.rounds historical on historical.id = rm.round_id and historical.circle_id = c.id
      join circlepot.contributions contribution on contribution.round_member_id = rm.id
      join circlepot.ledger_payments p on p.id = contribution.payment_id
      where rm.member_id = member.id and p.outcome = 'MATCHED'
    ) personal on true
    join lateral (
      select coalesce(sum(revision.gross_stroops), 0)::text as received
      from circlepot.payout_intents intent join circlepot.payout_revisions revision
        on revision.intent_id = intent.id and revision.revision_number = intent.active_revision
      where intent.recipient_member_id = member.id and intent.status = 'SETTLED'
    ) payout on true
    where member.user_id = ${userId}
    order by c.created_at desc, c.id
  `);
}

export type WorkspaceCircle = Awaited<ReturnType<typeof workspaceOverview>>[number];

export function workspaceTotals(circles: WorkspaceCircle[]) {
  const saved = circles.reduce((sum, row) => sum + BigInt(row.saved), 0n);
  const received = circles.reduce((sum, row) => sum + BigInt(row.received), 0n);
  const contributions = circles.reduce((sum, row) => sum + row.contributions, 0);
  const onTime = circles.reduce((sum, row) => sum + row.on_time, 0);
  return { saved, received, contributions, onTime, completed: circles.filter((row) => row.status === "COMPLETED").length };
}
