import { sql } from "drizzle-orm";
import { z } from "zod";
import type { RuntimeDatabase } from "../../db/runtime.ts";

export const activityTypes = ["Contribution", "Vote", "Payout", "Refund"] as const;
export const activityStatuses = ["Confirmed", "Approved", "Rejected", "Declined", "Settlement held"] as const;
const filterFields = ["circle", "type", "status", "from", "to"] as const;
type FilterInput = Partial<Record<typeof filterFields[number], unknown>>;

export function activityFilters(input: FilterInput) {
  const status = input.status === "Rehearsal approved" ? "Approved" : input.status;
  return {
    circle: z.uuid().safeParse(input.circle).data ?? "",
    type: z.enum(activityTypes).safeParse(input.type).data ?? "",
    status: z.enum(activityStatuses).safeParse(status).data ?? "",
    from: z.iso.date().safeParse(input.from).data ?? "",
    to: z.iso.date().safeParse(input.to).data ?? "",
  };
}

export function activityQuery(filters: ReturnType<typeof activityFilters>, page = 1) {
  const query = new URLSearchParams();
  for (const key of filterFields) if (filters[key]) query.set(key, filters[key]);
  if (page > 1) query.set("page", String(page));
  return query;
}

export async function workspaceActivity(db: RuntimeDatabase, userId: string, filters: ReturnType<typeof activityFilters>, offset: number, limit: number) {
  return db.execute<{
    id: string; at: Date; circle: string; circle_id: string; type: typeof activityTypes[number];
    status: typeof activityStatuses[number]; amount: string | null; hash: string | null;
  }>(sql`
    with my_circles as (
      select c.id, c.name, member.id as membership_id from circlepot.circles c
      join circlepot.members member on member.circle_id = c.id where member.user_id = ${userId}
    ),
    timeline as (
      select payment.id, payment.ledger_closed_at as at, c.id as circle_id, c.name as circle, 'Contribution' as type,
        'Confirmed' as status, payment.amount_stroops::text as amount, payment.transaction_hash as hash
      from my_circles c join circlepot.rounds r on r.circle_id = c.id
      join circlepot.round_members rm on rm.round_id = r.id
      join circlepot.contributions entry on entry.round_member_id = rm.id
      join circlepot.ledger_payments payment on payment.id = entry.payment_id and payment.outcome = 'MATCHED'
      union all
      select vote.id, vote.created_at, c.id, c.name, 'Vote',
        case vote.decision when 'APPROVE' then 'Approved' else 'Rejected' end, null, null
      from my_circles c join circlepot.round_members rm on rm.member_id = c.membership_id
      join circlepot.payout_votes vote on vote.round_member_id = rm.id
      union all
      select event.id, event.created_at, c.id, c.name, 'Payout',
        case event.type when 'PAYOUT_APPROVED' then 'Approved' when 'PAYOUT_DECLINED' then 'Declined' else 'Settlement held' end, null, null
      from my_circles c join circlepot.events event on event.circle_id = c.id
      where event.type in ('PAYOUT_APPROVED', 'PAYOUT_DECLINED', 'PAYOUT_BLOCKED')
      union all
      select p.id, p.settled_at, c.id, c.name, 'Payout', 'Confirmed', rev.gross_stroops::text, p.transaction_hash
      from my_circles c join circlepot.rounds r on r.circle_id = c.id
      join circlepot.payout_intents p on p.round_id = r.id and p.status = 'SETTLED'
      join circlepot.payout_revisions rev on rev.intent_id = p.id and rev.revision_number = p.active_revision
      union all
      select refund.id, refund.settled_at, c.id, c.name, 'Refund', 'Confirmed',
        payment.amount_stroops::text, refund.transaction_hash
      from my_circles c join circlepot.wallets w on w.circle_id = c.id
      join circlepot.stellar_refunds refund on refund.wallet_id = w.id and refund.status = 'SETTLED'
      join circlepot.ledger_payments payment on payment.id = refund.payment_id and payment.wallet_id = w.id
    )
    select * from timeline where true
      ${filters.circle ? sql`and circle_id = ${filters.circle}` : sql.empty()}
      ${filters.type ? sql`and type = ${filters.type}` : sql.empty()}
      ${filters.status ? sql`and status = ${filters.status}` : sql.empty()}
      ${filters.from ? sql`and at >= ${filters.from + "T00:00:00Z"}::timestamptz` : sql.empty()}
      ${filters.to ? sql`and at < ${filters.to + "T00:00:00Z"}::timestamptz + interval '24 hours'` : sql.empty()}
    order by at desc, id desc limit ${limit} offset ${offset}
  `);
}

export function csvField(value: string) {
  const safeValue = /^[\s]*[=+\-@]/u.test(value) || /^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safeValue.replaceAll('"', '""') + '"';
}
