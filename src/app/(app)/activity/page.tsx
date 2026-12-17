import Link from "next/link";
import Form from "next/form";
import { Filter } from "lucide-react";
import { Suspense } from "react";
import { ActivityExport } from "@/components/activity-export";
import { WorkspaceEmpty, WorkspaceHeading } from "@/components/workspace-ui";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { formatUsdc } from "@/lib/stellar-amount";
import { requirePageUser } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { circleService } from "@/server/db/circles";
import { activityFilters, activityQuery, activityStatuses, activityTypes, workspaceActivity } from "@/server/domain/workspace/activity";

const pageSize = 15;
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
type Query = { circle?: string; type?: string; status?: string; from?: string; to?: string; page?: string };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Query> }) {
  const userId = await requirePageUser("/activity");
  const query = await searchParams;
  const filters = activityFilters(query);
  const page = query.page && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  return (
    <>
      <WorkspaceHeading title="Activity" description="Review circle contributions, your votes, and payout updates. Dates are in UTC." action={
        <ActivityExport href={`/api/activity/export?${activityQuery(filters)}`} />
      } />
      <Suspense key={activityQuery(filters, page).toString()} fallback={<LoadingSkeleton label="Loading activity…" layout="rows" />}>
        <ActivityResults userId={userId} filters={filters} page={page} />
      </Suspense>
    </>
  );
}

async function ActivityResults({ userId, filters, page }: { userId: string; filters: ReturnType<typeof activityFilters>; page: number }) {
  const [circles, rows] = await Promise.all([
    circleService().list(userId), workspaceActivity(database(), userId, filters, (page - 1) * pageSize, pageSize + 1),
  ]);
  return (
    <>
      <Form key={activityQuery(filters).toString()} className="desk-panel workspace-filters" action="/activity">
        <label>Circle<select name="circle" defaultValue={filters.circle}><option value="">All circles</option>{circles.map((circle) => <option key={circle.id} value={circle.id}>{circle.name}</option>)}</select></label>
        <label>Type<select name="type" defaultValue={filters.type}><option value="">All types</option>{activityTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label>Status<select name="status" defaultValue={filters.status}><option value="">All statuses</option>{activityStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label>From<input type="date" name="from" defaultValue={filters.from} /></label>
        <label>Through<input type="date" name="to" defaultValue={filters.to} /></label>
        <button className="site-button site-button-ink" type="submit"><Filter size={15} /> Apply filters</button>
      </Form>
      {rows.length ? <div className="desk-panel">
        <table className="workspace-table">
          <thead><tr>{["Date", "Circle", "Type", "Amount", "Status", "Proof"].map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
          <tbody>{rows.slice(0, pageSize).map((row) => <tr key={row.id}>
            <td data-label="Date">{timestamp.format(new Date(row.at))}</td>
            <td data-label="Circle"><Link href={`/circles/${row.circle_id}`}>{row.circle}</Link></td>
            <td data-label="Type">{row.type}</td>
            <td data-label="Amount">{row.amount === null ? "—" : `${formatUsdc(row.amount)} USDC`}</td>
            <td data-label="Status"><span className={`badge ${row.status === "Confirmed" ? "badge-paid" : "badge-waiting"}`}>{row.status}</span></td>
            <td data-label="Proof">{row.hash ? <a href={`https://stellar.expert/explorer/testnet/tx/${row.hash}`}>Stellar transaction</a> : "—"}</td>
          </tr>)}</tbody>
        </table>
      </div> : <WorkspaceEmpty title="No activity found" message="Contributions, votes, payouts, and refunds appear as your circles progress." />}
      {(page > 1 || rows.length > pageSize) && <nav className="workspace-pagination" aria-label="Activity pages">
        {page > 1 && <Link className="site-button site-button-outline" href={`/activity?${activityQuery(filters, page - 1)}`}>Previous</Link>}
        <span>Page {page}</span>
        {rows.length > pageSize && <Link className="site-button site-button-outline" href={`/activity?${activityQuery(filters, page + 1)}`}>Next</Link>}
      </nav>}
    </>
  );
}
