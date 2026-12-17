"use client";

import { ArrowRight, Copy, Link as LinkIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useActionFeedback } from "./action-feedback";
import { CircleCommandUnconfirmed, circleProgress, readError, submitCircle, submitTrackedCircle } from "@/lib/workspace-request";
import { invitePath } from "@/server/auth/return-path";
import { StellarWallet } from "./stellar-wallet";

type Invite = { token: string; expiresAt: string };
type CreatedCircle = { id: string; invitation: Invite | null };
type CreateAttempt = { draft: string; id: string };
const createDraftKey = "circlepot-create-attempt";

function creationAttempt(draft: string, previous?: CreateAttempt): CreateAttempt {
  if (previous?.draft === draft) return previous;
  const attempt = { draft, id: crypto.randomUUID() };
  try {
    const saved = sessionStorage.getItem(createDraftKey);
    if (saved) {
      const persisted: CreateAttempt = JSON.parse(saved);
      if (persisted.draft === draft && typeof persisted.id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(persisted.id)) return persisted;
    }
    sessionStorage.setItem(createDraftKey, JSON.stringify(attempt));
  } catch {
    // The mounted form can still reuse its request ID when browser storage is unavailable.
  }
  return attempt;
}

function CheckCircleResult<T>({ recover, onConfirmed }: { recover: () => Promise<T | null>; onConfirmed: (result: T) => void }) {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");

  async function check() {
    setChecking(true);
    try {
      const result = await recover();
      if (result) onConfirmed(result);
      else setMessage("The change hasn’t appeared yet. You can check again or retry the same request.");
    } catch {
      setMessage("Status is temporarily unavailable. Check again before starting a new request.");
    } finally {
      setChecking(false);
    }
  }

  return <div className="workspace-action form-wide">
    <button type="button" className="button button-secondary" onClick={() => void check()} disabled={checking}>
      {checking ? "Checking status…" : "Check status"}
    </button>
    {message && <p role="status">{message}</p>}
  </div>;
}

function DestinationConfirmation({ address }: { address: string | null }) {
  if (!address) return <StellarWallet address={null} />;
  return (
    <label className="workspace-confirmation">
      <input type="checkbox" name="walletConfirmed" required />
      <span><strong>Use my verified Stellar Testnet wallet</strong><small><code>{address}</code></small></span>
    </label>
  );
}

function InviteLink({ circleId, invitation }: { circleId: string; invitation: Invite }) {
  const notify = useActionFeedback();
  const [copied, setCopied] = useState(false);
  const path = invitePath(circleId, invitation.token);
  const link = new URL(path, window.location.origin).toString();
  const expiry = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(invitation.expiresAt));
  return (
    <div className="invite-box">
      <label htmlFor="circle-invite">Invitation link</label>
      <div className="invite-input">
        <input id="circle-invite" value={link} readOnly onFocus={(event) => event.target.select()} />
        <button type="button" className="button button-secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
            notify({ tone: "success", title: "Invitation copied" });
          } catch {
            notify({ tone: "error", title: "Could not copy invitation", detail: "Select and copy the link manually." });
            document.getElementById("circle-invite")?.focus();
          }
        }}><Copy size={16} /> {copied ? "Copied" : "Copy"}</button>
      </div>
      <p>Share with the people you want to join. Expires {expiry}.</p>
    </div>
  );
}

export function CircleCreateForm({ address }: { address: string | null }) {
  const [pending, setPending] = useState(false);
  const notify = useActionFeedback();
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedCircle>();
  const [unconfirmed, setUnconfirmed] = useState(false);
  const attempt = useRef<CreateAttempt>(undefined);

  async function recover() {
    if (!attempt.current) return null;
    const result = await circleProgress(attempt.current.id);
    return result?.slot === 1 ? { id: result.id, invitation: null } : null;
  }

  function confirm(result: CreatedCircle) {
    setCreated(result);
    try {
      const saved = sessionStorage.getItem(createDraftKey);
      if (saved && JSON.parse(saved).id === result.id) sessionStorage.removeItem(createDraftKey);
    } catch {
      // The confirmed circle is still available from My circles.
    }
    notify({ tone: "success", title: "Circle created", detail: "Share an invitation to fill the member slots." });
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setUnconfirmed(false);
    const form = new FormData(event.currentTarget);
    const input = {
      name: form.get("name"), contribution: form.get("contribution"), memberCount: Number(form.get("memberCount")),
      approvalThreshold: Number(form.get("approvalThreshold")), graceDays: Number(form.get("graceDays")),
      period: form.get("period"), timeZone: form.get("timeZone"), destination: address,
    };
    try {
      attempt.current = creationAttempt(JSON.stringify(input), attempt.current);
      confirm(await submitTrackedCircle<CreatedCircle>("/api/circles", { ...input, requestId: attempt.current.id }, recover));
    } catch (cause) {
      const message = readError(cause);
      setError(message);
      setUnconfirmed(cause instanceof CircleCommandUnconfirmed);
      notify({ tone: "error", title: "Circle action failed", detail: message });
    } finally {
      setPending(false);
    }
  }

  if (created) {
    return (
      <section className="card">
        <h2>Circle created</h2>
        {created.invitation ? <InviteLink circleId={created.id} invitation={created.invitation} />
          : <p>Open your circle to generate an invitation for the remaining slots.</p>}
        <Link className="button button-primary" href={`/circles/${created.id}`}>Open circle <ArrowRight size={16} /></Link>
      </section>
    );
  }

  return (
    <form className="card workspace-form" onSubmit={create}>
      <label className="form-wide">Circle name<input name="name" minLength={3} maxLength={70} placeholder="Mekong Savings Circle" required /></label>
      <label>Members<input name="memberCount" type="number" min={2} max={12} defaultValue={3} required /></label>
      <label>Contribution per round (USDC)<input name="contribution" inputMode="decimal" defaultValue="20.00" maxLength={20} required /></label>
      <label>Approvals required<input name="approvalThreshold" type="number" min={2} max={12} defaultValue={2} required /></label>
      <label>Frequency<select name="period" defaultValue="WEEKLY"><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>
      <label>Grace period (days)<input name="graceDays" type="number" min={0} max={30} defaultValue={2} required /></label>
      <label>Time zone<input name="timeZone" defaultValue="Asia/Ho_Chi_Minh" maxLength={64} required /></label>
      <div className="form-wide">
        <p className="workspace-description">Approvals require a strict majority. You take the first payout slot, and invited members fill the remaining slots as they join.</p>
        <DestinationConfirmation address={address} />
      </div>
      {error && <p className="notice notice-error form-wide">{error}</p>}
      {unconfirmed && !pending && <CheckCircleResult recover={recover} onConfirmed={confirm} />}
      <div className="form-wide"><button type="submit" className="button button-primary" disabled={pending || !address}>{pending ? "Creating circle…" : "Create circle"} <ArrowRight size={16} /></button></div>
    </form>
  );
}

export function CircleJoinForm({ circleId, token, address }: { circleId: string; token: string; address: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const notify = useActionFeedback();
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const recover = () => circleProgress(circleId);

  function confirm() {
    notify({ tone: "success", title: "Joined the circle" });
    router.replace(`/circles/${circleId}`);
  }

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setUnconfirmed(false);
    try {
      await submitTrackedCircle(`/api/circles/${circleId}/join`, { token, destination: address }, recover);
      confirm();
    } catch (cause) {
      const message = readError(cause);
      setError(message);
      setUnconfirmed(cause instanceof CircleCommandUnconfirmed);
      notify({ tone: "error", title: "Circle action failed", detail: message });
      setPending(false);
    }
  }

  return (
    <form className="workspace-action" onSubmit={join}>
      <DestinationConfirmation address={address} />
      {error && <p className="notice notice-error">{error}</p>}
      {unconfirmed && !pending && <CheckCircleResult recover={recover} onConfirmed={confirm} />}
      <button className="button button-primary" type="submit" disabled={pending || !address}>{pending ? "Joining circle…" : "Accept terms and join"} <ArrowRight size={16} /></button>
    </form>
  );
}

export function CircleOrganizerActions({ circleId, isFull }: { circleId: string; isFull: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const notify = useActionFeedback();
  const [error, setError] = useState("");
  const [invitation, setInvitation] = useState<Invite>();
  const [unconfirmed, setUnconfirmed] = useState(false);

  async function recoverStart() {
    const result = await circleProgress(circleId);
    return result?.started ? result : null;
  }

  function confirmStart() {
    setUnconfirmed(false);
    setError("");
    notify({ tone: "success", title: "Circle started", detail: "Share the circle ID with the operator to register the Testnet pot." });
    router.refresh();
  }

  async function run(action: "invite" | "start") {
    setPending(true);
    setError("");
    setUnconfirmed(false);
    try {
      if (action === "invite") {
        setInvitation(await submitCircle<Invite>(`/api/circles/${circleId}/invite`, {}));
        notify({ tone: "success", title: "Invitation generated" });
        setPending(false);
      } else {
        await submitTrackedCircle(`/api/circles/${circleId}/start`, {}, recoverStart);
        confirmStart();
      }
    } catch (cause) {
      const message = readError(cause);
      setError(message);
      setUnconfirmed(cause instanceof CircleCommandUnconfirmed);
      notify({ tone: "error", title: "Circle action failed", detail: message });
      setPending(false);
    }
  }

  return (
    <div className="workspace-action">
      {error && <p className="notice notice-error">{error}</p>}
      {unconfirmed && !pending && <CheckCircleResult recover={recoverStart} onConfirmed={confirmStart} />}
      {isFull ? (
        <>
          <p className="workspace-description">Starting locks the terms and destinations. The pot operator then registers the Testnet wallet before contributions open.</p>
          <button className="button button-primary" type="button" disabled={pending} onClick={() => void run("start")}>{pending ? "Starting circle…" : "Start circle"} <ArrowRight size={16} /></button>
        </>
      ) : (
        <>
          <p className="workspace-description">All slots must be filled to start. Generating a new link replaces the previous invitation.</p>
          {invitation && <InviteLink key={invitation.token} circleId={circleId} invitation={invitation} />}
          <div className="intro-actions">
            <button className="button button-secondary" type="button" disabled={pending} onClick={() => void run("invite")}><LinkIcon size={16} /> {pending ? "Generating…" : "Generate invitation"}</button>
            <button className="button button-secondary" type="button" disabled={pending} onClick={() => router.refresh()}>Refresh members</button>
          </div>
        </>
      )}
    </div>
  );
}

export function CircleWalletUpdate({ circleId }: { circleId: string }) {
  const router = useRouter();
  const notify = useActionFeedback();
  const [pending, setPending] = useState(false);
  async function bind() {
    setPending(true);
    try {
      await submitCircle(`/api/circles/${circleId}/wallet`, {});
      notify({ tone: "success", title: "Circle wallet updated" });
      router.refresh();
    } catch (cause) {
      notify({ tone: "error", title: "Circle wallet could not be updated", detail: readError(cause) });
    } finally {
      setPending(false);
    }
  }
  return <button className="site-button site-button-outline" type="button" disabled={pending} onClick={() => void bind()}>Use my verified wallet</button>;
}
