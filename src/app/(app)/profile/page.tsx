import { and, eq, isNotNull } from "drizzle-orm";
import Link from "next/link";
import { StellarWallet } from "@/components/stellar-wallet";
import { FeedbackForm } from "@/components/feedback-form";
import { WorkspaceNav } from "@/components/workspace-nav";
import { WorkspaceHeading, WorkspaceTabs } from "@/components/workspace-ui";
import { formatUsdc } from "@/lib/stellar-amount";
import { appOrigin } from "@/server/auth/config";
import { authClient, currentIdentity, requirePageUser } from "@/server/auth/session";
import { walletAuthSigner } from "@/server/auth/wallet-auth";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { database } from "@/server/db/runtime";
import { members, profiles, walletIdentities } from "@/server/db/schema";
import { getLinkedWallet, getWorkspaceOverview } from "@/server/db/workspace";
import { workspaceTotals } from "@/server/domain/workspace/overview";
import { initialReminders } from "@/server/domain/workspace/profile";
import { changePassport, saveReminders, signOutAllDevices } from "./actions";

const tabs = [
  { id: "overview", label: "Overview" }, { id: "payout", label: "Payout account" },
  { id: "passport", label: "Savings passport" }, { id: "security", label: "Security" },
  { id: "notifications", label: "Notifications" },
] as const;

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const userId = await requirePageUser("/profile");
  const query = await searchParams;
  const selected = tabs.find((tab) => tab.id === query.tab)?.id ?? "overview";
  const db = database();
  const [circles, [profile]] = await Promise.all([
    getWorkspaceOverview(userId), db.select().from(profiles).where(eq(profiles.userId, userId)),
  ]);
  const totals = workspaceTotals(circles);
  const reminders = profile?.emailReminders ?? initialReminders;
  const rate = totals.contributions > 0 ? `${Math.round(totals.onTime * 100 / totals.contributions)}%` : "—";
  const identity = await currentIdentity();
  const client = selected === "overview" && identity?.method === "github" ? await authClient() : null;
  const user = (await client?.auth.getUser())?.data.user;
  const name = user?.user_metadata?.full_name ?? user?.user_metadata?.user_name;
  const [locked] = selected === "payout" ? await db.select({ id: members.id }).from(members)
    .where(and(eq(members.userId, userId), isNotNull(members.destinationLockedAt))).limit(1) : [];
  const passport = profile?.passportSlug ? new URL(`/passport/${profile.passportSlug}`, appOrigin()).href : null;
  const payoutWallet = selected === "payout" ? await getLinkedWallet(userId) : null;
  const [walletLogin] = selected === "security" && walletAuthSigner()
    ? await db.select({ address: walletIdentities.address }).from(walletIdentities).where(eq(walletIdentities.userId, userId)) : [];

  return (
    <>
      <WorkspaceHeading title="Profile" description="Manage your account, savings record, and notification preferences." />
      <WorkspaceTabs path="/profile" selected={selected} tabs={tabs} />
      <section className="desk-panel workspace-profile workspace-stack">
        {selected === "overview" && <>
          <h2>Account details</h2>
          <dl className="workspace-terms">
            <div><dt>Name</dt><dd>{typeof name === "string" ? name : identity?.method === "wallet" ? "Stellar wallet member" : "GitHub member"}</dd></div>
            <div><dt>Email</dt><dd>{user?.email ?? "Unavailable"}</dd></div>
            <div><dt>Circles joined</dt><dd>{circles.length}</dd></div>
            <div><dt>Circles completed</dt><dd>{totals.completed}</dd></div>
            <div><dt>Total contributed</dt><dd>{formatUsdc(totals.saved)} USDC</dd></div>
            <div><dt>Total received</dt><dd>{formatUsdc(totals.received)} test USDC</dd></div>
          </dl>
        </>}
        {selected === "payout" && <>
          <h2>Stellar Testnet wallet</h2>
          <StellarWallet address={payoutWallet} />
          <p>{locked ? "Started circles keep their locked wallet address." : "Your circle wallet is locked when the circle starts."}</p>
        </>}
        {selected === "passport" && <>
          <h2>Savings passport</h2>
          <dl className="workspace-terms">
            <div><dt>Circles completed</dt><dd>{totals.completed}</dd></div>
            <div><dt>On-time payments</dt><dd>{rate}</dd></div>
            <div><dt>Total saved</dt><dd>{formatUsdc(totals.saved)} USDC</dd></div>
          </dl>
          {/* Optional: the member can publish and later revoke a shareable summary. */}
          <p>Anyone with the link can see these totals. The summary excludes your name, email, and circle names.</p>
          {passport && <Link className="site-text-link" href={passport}>Open shareable passport</Link>}
          <FeedbackForm action={changePassport}><input type="hidden" name="share" value={passport ? "off" : "on"} />
            <button type="submit" className="site-button site-button-outline">{passport ? "Disable sharing" : "Create shareable link"}</button>
          </FeedbackForm>
        </>}
        {selected === "security" && <>
          <h2>Sessions</h2>
          <ul className="event-list"><li><strong>Current browser</strong><span className="badge badge-status">{identity?.method === "wallet" ? "Stellar wallet session" : "GitHub session"}</span></li></ul>
          <FeedbackForm action={signOutAllDevices}><button className="site-button site-button-outline" type="submit">{identity?.method === "wallet" ? "Sign out all wallet sessions" : "Sign out all devices"}</button></FeedbackForm>
          {walletLogin && <div><h2>Sign-in wallet</h2><code>{walletLogin.address}</code></div>}
          {walletLogin && identity?.method === "github" && (
            <details><summary>Replace sign-in wallet</summary>
              <p>Replacing this wallet signs out its CirclePot sessions. Your circle payout addresses remain locked.</p>
              <WalletSignIn mode="link" />
            </details>
          )}
          {!walletLogin && identity?.method === "github" && walletAuthSigner() && (
            <div><h2>Enable wallet sign-in</h2><p>Link a wallet to keep this profile, circle memberships, and activity when you sign in with Stellar.</p><WalletSignIn mode="link" /></div>
          )}
          <h2>Passkeys</h2><button type="button" className="site-button site-button-outline" disabled>Coming soon</button>
          <Link className="site-text-link" href="/security">CirclePot security</Link>
        </>}
        {selected === "notifications" && <>
          <h2>Email preferences</h2>
          <p>Preferences are saved to your account. Email delivery is pending.</p>
          <FeedbackForm action={saveReminders}>
            <fieldset><legend className="sr-only">Send me email when</legend>
              <label><input name="due" type="checkbox" defaultChecked={reminders.due} /> A contribution is due</label>
              <label><input name="approval" type="checkbox" defaultChecked={reminders.approval} /> A payout needs my approval</label>
              <label><input name="payout" type="checkbox" defaultChecked={reminders.payout} /> A payout completes</label>
            </fieldset>
            <button type="submit" className="site-button site-button-ink">Save preferences</button>
          </FeedbackForm>
        </>}
      </section>
      <section className="workspace-section workspace-mobile-help"><h2>Help &amp; proof</h2><WorkspaceNav group="help" pending={0} /></section>
    </>
  );
}
