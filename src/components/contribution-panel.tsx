import { ArrowUpRight, Check, Coins, Wallet } from "lucide-react";
import Link from "next/link";
import { formatUsdc } from "@/lib/stellar-amount";
import { testnetTransactionUrl } from "@/lib/testnet-links";
import type { contributionView } from "@/server/domain/contributions/ledger";
import { ContributionFeedback } from "./contribution-feedback";
import { PaymentInstructions, RefreshPaymentStatus } from "./payment-instructions";

type Ledger = Awaited<ReturnType<typeof contributionView>>;
const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const exceptionLabels = {
  MATCHED: "Matched", DUPLICATE: "Additional payment", WRONG_ASSET: "Wrong asset or issuer",
  WRONG_AMOUNT: "Wrong amount", WRONG_SENDER: "Unexpected sender wallet", MISSING_MEMO: "Missing text memo", UNKNOWN_MEMO: "Unknown memo",
  OUT_OF_WINDOW: "Outside the contribution window", ROUND_CLOSED: "Round closed for contributions",
};

function setupText(reason: string | null) {
  switch (reason) {
    case "ACCOUNT_MISSING": return "The assigned testnet account still needs XLM.";
    case "LOW_XLM": return "The assigned account needs more test XLM for its reserve and fees.";
    case "TRUSTLINE_NOT_READY": return "The assigned account needs an authorized USDC trustline with enough room for the pot.";
    case "AWAITING_WALLET": return "Waiting for an operator to register the circle’s testnet wallet.";
    case "POT_QUORUM_NOT_READY": return "The pot account’s signers and thresholds must match the circle’s locked membership.";
    case null: return "The Testnet pot is registered and waiting for verification.";
    default: return "The latest testnet wallet check could not complete. CirclePot will retry.";
  }
}

export function ContributionPanel({ circleId, ledger, payoutStatus, payoutHash, isOrganizer = false, closedForRecovery = false }: {
  circleId: string; ledger: Ledger; payoutStatus?: string; payoutHash?: string | null; isOrganizer?: boolean; closedForRecovery?: boolean;
}) {
  const { round } = ledger;
  const feedback = <ContributionFeedback round={round?.number ?? null} hash={round?.own?.hash ?? null}
    exceptions={round?.exceptions.map(({ id, hash }) => ({ id, hash })) ?? []} status={round?.status ?? null}
    payoutStatus={payoutStatus ?? null} payoutHash={payoutHash ?? null} setupReason={ledger.setupReason} />;
  if (!round) {
    return (
      <section className="card" aria-labelledby="wallet-title">
        {feedback}
        <div className="section-heading"><span className="tile-icon"><Wallet size={19} /></span><h2 id="wallet-title">Testnet wallet setup</h2></div>
        <p className="workspace-description">{setupText(ledger.setupReason)} Contributions open after verification.</p>
        {isOrganizer && ledger.setupReason === "AWAITING_WALLET" && <div className="workspace-action">
          <p>Share this circle ID with your pot operator so they can register a dedicated Testnet wallet.</p>
          <p>Circle ID <code>{circleId}</code></p>
          <Link className="site-text-link" href="/guide#testnet-pot-setup">Open Testnet pot setup instructions <ArrowUpRight size={15} /></Link>
        </div>}
        {isOrganizer && ledger.setupReason && ledger.setupReason !== "AWAITING_WALLET" &&
          <p className="section-note">Ask the pot operator to review this status. Refresh after they update the wallet.</p>}
        <RefreshPaymentStatus />
      </section>
    );
  }
  const confirmed = round.contributions.filter((slot) => slot.confirmedHash).length;
  const open = round.status === "OPEN" || round.status === "LATE";

  return (
    <section className="card" aria-labelledby="contributions-title">
      {feedback}
      <div className="section-heading">
        <span className="tile-icon"><Coins size={19} /></span>
        <div><h2 id="contributions-title">Round {round.number} contributions</h2><p>Stellar Testnet · {confirmed} of {round.memberCount} confirmed</p></div>
      </div>
      <div className="workspace-action">
        <progress className="testnet-progress" aria-label="Confirmed contributions" value={confirmed} max={round.memberCount} />
        <p className="workspace-description">Due {dateTime.format(new Date(round.dueAt))} UTC</p>
        {round.status === "LATE" && <p className="section-note">{round.reopenedUntil
          ? `Reopened contributions close ${dateTime.format(new Date(round.reopenedUntil))} UTC.`
          : "The due date passed. Payments can still arrive during the grace period."}</p>}
        {round.status === "ON_HOLD" && !closedForRecovery && <p className="section-note">The grace period ended. The round is on hold.</p>}
        {round.status === "FUNDED" && <p className="section-note">All contributions are confirmed.</p>}
        {ledger.setupReason && <p className="notice notice-error" role="status">
          {ledger.setupReason === "LEDGER_HISTORY_GAP"
            ? "Stellar history needs reconciliation before CirclePot can record more payments."
            : "The latest Stellar check could not complete. CirclePot will retry."}
        </p>}
        {round.own?.hash ? (
          <a className="button button-secondary" href={testnetTransactionUrl(round.own.hash)} target="_blank" rel="noreferrer">
            <Check size={16} /> View your confirmed payment <ArrowUpRight size={15} />
          </a>
        ) : open && round.own && !ledger.setupReason && <PaymentInstructions key={round.number} circleId={circleId} source={round.own.address}
          address={round.address} issuer={round.issuer} memo={round.own.memo} amount={formatUsdc(round.own.amount)} />}
      </div>
      {round.exceptions.length > 0 && (
        <div className="workspace-action">
          <h3>Payments to review</h3>
          <ul className="event-list">
            {round.exceptions.map((payment) => (
              <li key={payment.id}>
                <span><strong>{exceptionLabels[payment.outcome]}</strong><small>{formatUsdc(payment.amount)} {payment.assetCode ?? "XLM"} · {dateTime.format(new Date(payment.closedAt))} UTC</small>
                  <small>Payment ID <code>{payment.id}</code></small></span>
                <a className="button button-secondary" href={testnetTransactionUrl(payment.hash)} target="_blank" rel="noreferrer">Transaction <ArrowUpRight size={14} /></a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {round.refunds.length > 0 && <div className="workspace-action">
        <h3>Confirmed Testnet refunds</h3>
        <ul className="event-list">
          {round.refunds.map((refund) => <li key={refund.hash}>
            <span><strong>{formatUsdc(refund.amount)} test USDC returned</strong>{refund.at && <small>{dateTime.format(new Date(refund.at))} UTC</small>}</span>
            <a className="button button-secondary" href={testnetTransactionUrl(refund.hash)} target="_blank" rel="noreferrer">Refund receipt <ArrowUpRight size={14} /></a>
          </li>)}
        </ul>
      </div>}
      <div className="workspace-action"><RefreshPaymentStatus auto={open || round.status === "FUNDED"} /></div>
    </section>
  );
}
