import { ArrowLeft, ArrowUpRight, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppBrand } from "@/components/app-brand";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { formatUsdc } from "@/lib/stellar-amount";
import { database } from "@/server/db/runtime";
import { auditSlugSchema, openPublicTestnetAudit, readAuditCursor } from "@/server/domain/audit/public-audit";

const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const milestoneText = {
  WALLET_READY: "Testnet wallet verified",
  ROUND_LATE: "Contribution grace period started",
  ROUND_HELD: "Round paused after the grace period",
  ROUND_REOPENED: "Contribution window reopened",
  ROUND_FUNDED: "Round fully funded",
  PAYOUT_PROPOSED: "Payout proposal opened",
  PAYOUT_APPROVED: "Payout approved",
  PAYOUT_DECLINED: "Payout declined",
  PAYOUT_BLOCKED: "Payout held for sandbox settlement",
  CIRCLE_CANCELLED: "Circle closed for recovery",
  REFUND_SETTLED: "Refund verified on Stellar Testnet",
};

export async function TestnetAudit({ params, searchParams, listedPath }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ before?: string }>;
  listedPath?: string;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if (!auditSlugSchema.safeParse(slug).success || !process.env.DATABASE_URL) notFound();
  const before = query.before === undefined ? undefined : readAuditCursor(query.before);
  if (before === null) notFound();
  const view = await openPublicTestnetAudit(database(), slug, before);
  if (!view) notFound();

  return (
    <main className="standalone">
      <div className="standalone-bar"><AppBrand /><Link className="button button-secondary" href="/"><ArrowLeft size={16} /> Home</Link></div>
      <div className="standalone-heading">
        <span className="badge badge-status">Stellar Testnet</span>
        <h1>Public circle audit</h1>
        <p>Verified Testnet contributions, payout receipts, and circle milestones.</p>
      </div>
      <section className="card" aria-labelledby="evidence-title">
        <div className="section-heading"><span className="tile-icon"><ListChecks size={20} /></span><div><h2 id="evidence-title">Activity record</h2><p>Latest events first · Times in UTC</p></div></div>
        <Suspense fallback={<LoadingSkeleton label="Loading audit receipts…" layout="rows" />}>
          <AuditEvidence audit={view.load()} path={listedPath ?? "/audit/testnet/" + slug} />
        </Suspense>
      </section>
      <Link className="button button-secondary audit-next" href="/proof">View Soroban approval demonstration <ArrowUpRight size={14} /></Link>
    </main>
  );
}

type AuditData = ReturnType<NonNullable<Awaited<ReturnType<typeof openPublicTestnetAudit>>>["load"]>;

async function AuditEvidence({ audit: evidence, path }: { audit: AuditData; path: string }) {
  const audit = await evidence;
  return (
    <>
        {audit.evidence.length === 0 ? <p className="workspace-description">The circle has no public evidence yet.</p> : (
          <ol className="event-list audit-events">
            {audit.evidence.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <span className="event-icon"><ListChecks size={16} /></span>
                <span>
                  <strong>{entry.type === "MILESTONE" ? milestoneText[entry.milestone]
                    : `Slot ${entry.slot} ${entry.type === "STELLAR_PAYOUT" ? "received" : "contributed"} ${formatUsdc(entry.amount)} USDC`}</strong>
                  <small>{entry.type !== "MILESTONE" && `Round ${entry.round} · `}
                    <time dateTime={entry.at}>{dateTime.format(new Date(entry.at))}</time>
                  </small>
                </span>
                {entry.type !== "MILESTONE" && (
                  <a className="button button-secondary audit-transaction" href={`https://stellar.expert/explorer/testnet/tx/${entry.transactionHash}`}
                    target="_blank" rel="noreferrer">Transaction <ArrowUpRight size={14} /></a>
                )}
              </li>
            ))}
          </ol>
        )}
        {audit.next && <Link className="button button-secondary audit-next" href={`${path}?before=${audit.next}`}>Older activity</Link>}
    </>
  );
}
