import { formatUsdc } from "@/lib/stellar-amount";
import { currentUserId } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { activityFilters, csvField, workspaceActivity } from "@/server/domain/workspace/activity";

const cache = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const userId = await currentUserId();
  if (!userId) return new Response("Sign in to export activity.", { status: 401, headers: cache });
  const filters = activityFilters(Object.fromEntries(new URL(request.url).searchParams));
  const rows = await workspaceActivity(database(), userId, filters, 0, 10_001);
  if (rows.length > 10_000) return new Response("Narrow the date range before exporting.", { status: 413, headers: cache });
  const csv = ["Date (UTC),Circle,Type,Amount (USDC),Status,Proof",
    ...rows.map((row) => [
      new Date(row.at).toISOString(), row.circle, row.type, row.amount === null ? "" : formatUsdc(row.amount),
      row.status, row.hash ? `https://stellar.expert/explorer/testnet/tx/${row.hash}` : "",
    ].map(csvField).join(",")),
  ].join("\r\n");
  return new Response(csv + "\r\n", { headers: {
    ...cache, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="circlepot-activity.csv"',
  } });
}
