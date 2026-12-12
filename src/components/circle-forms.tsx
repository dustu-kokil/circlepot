"use client";

import { ArrowRight, Copy, Link as LinkIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useActionFeedback } from "./action-feedback";
import { readError, submitCircle } from "@/lib/workspace-request";
import { invitePath } from "@/server/auth/return-path";
import { StellarWallet } from "./stellar-wallet";

type Invite = { token: string; expiresAt: string };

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
  const [created, setCreated] = useState<{ id: string; invitation: Invite }>();

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      setCreated(await submitCircle("/api/circles", {
        name: form.get("name"),
        contribution: form.get("contribution"),
        memberCount: Number(form.get("memberCount")),
        approvalThreshold: Number(form.get("approvalThreshold")),
        graceDays: Number(form.get("graceDays")),
        period: form.get("period"),
        timeZone: form.get("timeZone"),
        destination: address,
      }));
      notify({ tone: "success", title: "Circle created", detail: "Share the invitation to fill the member slots." });
    } catch (cause) {
      const message = readError(cause);
      setError(message);
      notify({ tone: "error", title: "Circle action failed", detail: message });
    } finally {
      setPending(false);
    }
  }

  if (created) {
    return (
      <section className="card">
        <h2>Circle created</h2>
        <InviteLink circleId={created.id} invitation={created.invitation} />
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
      <div className="form-wide"><button type="submit" className="button button-primary" disabled={pending || !address}>{pending ? "Creating circle…" : "Create circle"} <ArrowRight size={16} /></button></div>
    </form>
  );
}

export function CircleJoinForm({ circleId, token, address }: { circleId: string; token: string; address: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const notify = useActionFeedback();
  const [error, setError] = useState("");

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await submitCircle(`/api/circles/${circleId}/join`, { token, destination: address });
      notify({ tone: "success", title: "Joined the circle" });
      router.replace(`/circles/${circleId}`);
    } catch (cause) {
      const message = readError(cause);
      setError(message);
      notify({ tone: "error", title: "Circle action failed", detail: message });
      setPending(false);
    }
  }

  return (
    <form className="workspace-action" onSubmit={join}>
      <DestinationConfirmation address={address} />
      {error && <p className="notice notice-error">{error}</p>}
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

  async function run(action: "invite" | "start") {
    setPending(true);
    setError("");
    try {
      if (action === "invite") {
        setInvitation(await submitCircle<Invite>(`/api/circles/${circleId}/invite`, {}));
        notify({ tone: "success", title: "Invitation generated" });
        setPending(false);
      } else {
        await submitCircle(`/api/circles/${circleId}/start`, {});
        notify({ tone: "success", title: "Circle started", detail: "The Testnet wallet check is queued." });
        router.refresh();
      }
    } catch (cause) {
      const message = readError(cause);
      setError(message);
      notify({ tone: "error", title: "Circle action failed", detail: message });
      setPending(false);
    }
  }

  return (
    <div className="workspace-action">
      {error && <p className="notice notice-error">{error}</p>}
      {isFull ? (
        <>
          <p className="workspace-description">Starting locks the circle’s terms and destinations and queues wallet setup.</p>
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
