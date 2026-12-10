"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown,
  CircleHelp, Coins, FlaskConical, LayoutGrid, ListChecks, ShieldCheck, Users, Wallet,
} from "lucide-react";
import { AppBrand } from "./app-brand";
import {
  demoMembers, demoPayoutQuote, demoTerms, describeEvent, formatUsdc, isMemberId,
  payoutSteps, roundPot, targetPot, type DemoCommand, type DemoEvent, type DemoSnapshot, type MemberId,
} from "@/server/domain/demo";

const statusText = {
  collecting: "Collecting", voting: "Voting open", approved: "Approved",
  declined: "Declined", paid: "Completed",
};

const dateTime = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const vnd = new Intl.NumberFormat("en");

function Avatar({ member, size = "normal" }: { member: (typeof demoMembers)[number]; size?: "normal" | "small" }) {
  return <span className={`avatar avatar-${member.color} avatar-${size}`} aria-hidden>{member.initials}</span>;
}

function EventList({ events }: { events: DemoEvent[] }) {
  return (
    <ul className="event-list">
      {events.map((event) => (
        <li key={event.id}>
          <span className="event-icon">{event.type === "contributed" ? <ArrowDownLeft size={16} /> : <Activity size={15} />}</span>
          <span><strong>{describeEvent(event)}</strong><small>Round {event.round} · {dateTime.format(new Date(event.at))}</small></span>
        </li>
      ))}
    </ul>
  );
}

type DashboardCommand = DemoCommand | { type: "restart" };

async function fetchSnapshot(command?: DashboardCommand, signal?: AbortSignal): Promise<DemoSnapshot> {
  const response = await fetch("/api/demo", command ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  } : { cache: "no-store", signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? "CirclePot couldn’t load the demo. Please try again.");
  }
  return response.json() as Promise<DemoSnapshot>;
}

export function Dashboard() {
  const [snapshot, setSnapshot] = useState<DemoSnapshot>();
  const [actor, setActor] = useState<MemberId>("linh");
  const [selectedRound, setSelectedRound] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchSnapshot(undefined, controller.signal)
      .then(setSnapshot)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn’t load the demo.");
      });
    return () => controller.abort();
  }, [reload]);

  async function send(command: DashboardCommand, message: string) {
    setBusy(true);
    setError("");
    setAnnouncement("");
    try {
      const updated = await fetchSnapshot(command);
      setSnapshot(updated);
      if (command.type === "advancePayout") setSelectedRound(command.round);
      if (command.type === "restart") {
        setSelectedRound(undefined);
        setActor("linh");
      }
      setAnnouncement(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t complete the action.");
    } finally {
      setBusy(false);
    }
  }

  const activeRound = snapshot?.rounds.at(-1);
  const round = snapshot?.rounds.find((entry) => entry.number === selectedRound) ?? activeRound;
  const actingMember = demoMembers.find((member) => member.id === actor) ?? demoMembers[0];
  const recipient = demoMembers.find((member) => member.id === round?.recipient) ?? demoMembers[0];
  const paidCount = round ? Object.keys(round.contributions).length : 0;
  const approvedCount = round ? Object.values(round.votes).filter((vote) => vote === "approve").length : 0;
  const total = round ? roundPot(round) : "0";
  const quote = demoPayoutQuote(targetPot);
  const isCurrent = round?.number === activeRound?.number;
  const canContribute = round?.status === "collecting" && !round.contributions[actor];
  const canVote = round?.status === "voting" && !round.votes[actor];
  const showApproval = round && round.status !== "collecting";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <AppBrand />
        <nav className="navigation" aria-label="Main">
          <span className="nav-caption">Workspace</span>
          <Link className="nav-item nav-current" href="/" aria-current="page"><LayoutGrid size={18} /> Circle overview</Link>
          <Link className="nav-item" href="/circles"><Users size={18} /> My circles</Link>
          {snapshot && <Link className="nav-item" href={`/audit/${snapshot.auditId}`}><ListChecks size={18} /> Public audit</Link>}
          <Link className="nav-item" href="/proof"><ShieldCheck size={18} /> Testnet contract proof</Link>
          <Link className="nav-item" href="/status"><Activity size={18} /> System status</Link>
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-note"><CircleHelp size={16} /><span>Try the full round by switching between demo members.</span></div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-inner">
            <span className="topbar-title">My savings circle</span>
            <div className="topbar-actions">
              <span className="badge badge-demo"><FlaskConical size={14} /> Simulation</span>
              <label className="actor-control">
                <Avatar member={actingMember} size="small" />
                <span><small>Acting as</small><strong>{actingMember.name}</strong></span>
                <ChevronDown size={15} />
                <select aria-label="Acting as demo member" value={actor} disabled={busy} onChange={(event) => {
                  if (isMemberId(event.target.value)) {
                    setActor(event.target.value);
                    setError("");
                  }
                }}>
                  {demoMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </label>
            </div>
          </div>
        </header>

        <main className="dashboard">
          <div className="intro">
            <div>
              <div className="intro-meta"><span className="status-dot" /> {activeRound?.status === "paid" ? "Circle completed" : "Demo circle"} <span aria-hidden>·</span> Vietnam</div>
              <h1>{demoTerms.title}</h1>
              <p>{demoMembers.length} members <span aria-hidden>·</span> Weekly contributions <span aria-hidden>·</span> {demoTerms.approvalsRequired} approvals required</p>
            </div>
            {snapshot && <div className="intro-actions">
              {(activeRound?.status === "declined" || activeRound?.status === "paid") && (
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => {
                  void send({ type: "restart" }, "A new demo is ready.");
                }}>Start a new demo</button>
              )}
              <Link className="button button-secondary" href={`/audit/${snapshot.auditId}`}>View public audit <ArrowUpRight size={16} /></Link>
            </div>}
          </div>
          <p className="sr-only" role="status">{announcement}</p>
          {error && <div className="notice notice-error" role="alert">
            {error}
            <button type="button" onClick={() => { setError(""); setReload((value) => value + 1); }}>Refresh circle</button>
          </div>}
          {!round && !error && <p className="notice" role="status">Loading your demo circle…</p>}
          {round && snapshot && (
            <>
              <div className="round-bar">
                <div><strong>Round {round.number} of {demoTerms.payoutOrder.length}</strong><span className="badge badge-status"><span className="status-dot" /> {statusText[round.status]}</span></div>
                {snapshot.rounds.length > 1 && (
                  <label className="round-picker">
                    <span className="sr-only">View round</span>
                    <select value={round.number} onChange={(event) => setSelectedRound(Number(event.target.value))}>
                      {snapshot.rounds.map((entry) => <option key={entry.number} value={entry.number}>Round {entry.number}{entry === activeRound ? " · Latest" : ""}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <div className="overview-grid">
                <section className="card pot-card" aria-labelledby="pot-title">
                  <div className="pot-top"><h2 id="pot-title"><Wallet size={18} /> Round pot</h2><span className="pot-unit">TEST USDC</span></div>
                  <div className="pot-amount">{formatUsdc(total)} <span>USDC</span></div>
                  <p>of {formatUsdc(targetPot)} USDC goal</p>
                  <div className="progress-track" role="progressbar" aria-label="Member contributions" aria-valuemin={0} aria-valuemax={demoMembers.length} aria-valuenow={paidCount}>
                    <span style={{ width: `${(paidCount / demoMembers.length) * 100}%` }} />
                  </div>
                  <div className="pot-bottom"><span>{paidCount} of {demoMembers.length} members contributed</span><span><CalendarDays size={15} /> {round.status === "paid" ? "Round complete" : `Due ${dateTime.format(new Date(round.dueAt))}`}</span></div>
                </section>

                <section className="card contribution-card" aria-labelledby="contribution-title">
                  <span className="tile-icon"><Coins size={21} /></span>
                  <h2 id="contribution-title">Your contribution</h2>
                  <p className="contribution-amount">{formatUsdc(demoTerms.contribution)} <span>USDC</span></p>
                  <p className="muted">{round.contributions[actor] ? "Your contribution is recorded." : "Each member contributes this amount per round."}</p>
                  {isCurrent && canContribute ? (
                    <button type="button" className="button button-primary full-width" disabled={busy} onClick={() => {
                      void send({ type: "contribute", member: actor, round: round.number }, "Demo contribution recorded.");
                    }}>Simulate contribution <ArrowRight size={17} /></button>
                  ) : <span className="action-state">{round.contributions[actor] ? <><Check size={17} /> Contributed</> : "Contributions closed"}</span>}
                </section>
              </div>

              <div className="overview-grid detail-grid">
                <div className="column">
                  <section className="card" aria-labelledby="members-title">
                    <div className="section-heading"><span className="tile-icon"><Users size={20} /></span><div><h2 id="members-title">Members</h2><p>Contributions and payout order</p></div></div>
                    <ul className="member-list">
                      {demoMembers.map((member) => (
                        <li key={member.id}>
                          <Avatar member={member} />
                          <span className="member-name"><strong>{member.name}{actor === member.id && <small> (you)</small>}</strong><span>{member.role} · Turn {demoTerms.payoutOrder.indexOf(member.id) + 1}</span></span>
                          {round.contributions[member.id] ? <span className="badge badge-paid"><Check size={13} /> Paid</span> : <span className="badge badge-waiting">Waiting</span>}
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section className="card" aria-labelledby="activity-title">
                    <div className="section-heading"><span className="tile-icon"><Activity size={20} /></span><div><h2 id="activity-title">Recent activity</h2><p>Recorded events for round {round.number}</p></div></div>
                    <EventList events={snapshot.events.filter((event) => event.round === round.number).slice(-5).reverse()} />
                  </section>
                </div>

                <div className="column">
                  <section className="card" aria-labelledby="payout-title">
                    <div className="section-heading"><span className="tile-icon"><ShieldCheck size={20} /></span><div><h2 id="payout-title">{round.status === "paid" ? "Payout completed" : "Scheduled payout"}</h2><p>Round {round.number} recipient</p></div></div>
                    <div className="recipient"><Avatar member={recipient} /><div><strong>{recipient.name}</strong><small>Vietnam · Demo destination</small></div></div>
                    <div className="mini-stats">
                      <div><span>Expected payout</span><strong>{vnd.format(quote.estimate)} <small>VND</small></strong></div>
                      <div><span>Approvals</span><strong>{approvedCount} <small>/ {demoTerms.approvalsRequired} required</small></strong></div>
                    </div>
                    {showApproval && <dl className="quote-details"><div><dt>Minimum payout</dt><dd>{vnd.format(quote.minimum)} VND</dd></div><div><dt>Estimated fee</dt><dd>{formatUsdc(quote.fee)} USDC</dd></div></dl>}
                    {isCurrent && canVote && <div className="vote-buttons">
                      <button type="button" className="button button-primary" disabled={busy} onClick={() => void send({ type: "vote", member: actor, decision: "approve", round: round.number }, "Approval recorded.")}>Approve payout</button>
                      <button type="button" className="button button-secondary" disabled={busy} onClick={() => void send({ type: "vote", member: actor, decision: "reject", round: round.number }, "Rejection recorded.")}>Reject</button>
                    </div>}
                    {round.status === "collecting" && <p className="section-note">Voting opens once all contributions arrive.</p>}
                    {round.status === "voting" && round.votes[actor] && <p className="section-note">Your vote is recorded. Switch members to continue.</p>}
                    {round.status === "declined" && <p className="section-note">The approval threshold could not be reached.</p>}
                    {isCurrent && round.status === "approved" && (actor === "an" ? (
                      <button type="button" className="button button-primary full-width payout-action" disabled={busy} onClick={() => {
                        void send({ type: "advancePayout", member: actor, round: round.number }, "Simulated payout completed.");
                      }}>Run simulated payout <ArrowRight size={17} /></button>
                    ) : <p className="section-note">Switch to An Nguyen to run the simulated payout.</p>)}
                  </section>
                  {showApproval && <section className="card" aria-labelledby="tracker-title">
                    <div className="section-heading"><span className="tile-icon"><Activity size={20} /></span><div><h2 id="tracker-title">Payout tracker</h2><p>Simulated settlement steps</p></div></div>
                    <ol className="step-list">{payoutSteps.map((step) => (
                      <li key={step.id} className={round.payoutSteps.includes(step.id) ? "step-completed" : ""}>
                        <span className="step-marker">{round.payoutSteps.includes(step.id) ? <Check size={14} /> : <span />}</span>
                        {step.label}<span className="sr-only">{round.payoutSteps.includes(step.id) ? " completed" : " pending"}</span>
                      </li>
                    ))}</ol>
                    {round.status === "paid" && !isCurrent && <button type="button" className="button button-secondary full-width" onClick={() => setSelectedRound(undefined)}>Go to next round <ArrowRight size={17} /></button>}
                  </section>}
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
