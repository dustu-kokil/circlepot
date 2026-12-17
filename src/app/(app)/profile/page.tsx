import { eq } from "drizzle-orm";
import { Bell, IdCard, ShieldCheck, UserRound, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { StellarWallet } from "@/components/stellar-wallet";
import { FeedbackForm } from "@/components/feedback-form";
import { ProfileDetailsForm } from "@/components/profile-details-form";
import { WorkspaceNav } from "@/components/workspace-nav";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { formatUsdc } from "@/lib/stellar-amount";
import { appOrigin } from "@/server/auth/config";
import { authClient, currentIdentity, requirePageUser } from "@/server/auth/session";
import { walletAuthSigner } from "@/server/auth/wallet-auth";
import { database } from "@/server/db/runtime";
import { profiles, walletIdentities } from "@/server/db/schema";
import { getLinkedWallet, getWorkspaceOverview } from "@/server/db/workspace";
import { workspaceTotals } from "@/server/domain/workspace/overview";
import { initialReminders } from "@/server/domain/workspace/profile";
import { changePassport, saveProfileDetails, saveReminders, signOutAllDevices } from "./actions";

const legacySections = new Map([
  ["overview", "personal"], ["payout", "wallet"], ["passport", "passport"],
  ["security", "security"], ["notifications", "notifications"],
]);

function ProfileCard({ id, title, icon: Icon, children }: {
  id: string; title: string; icon: LucideIcon; children: ReactNode;
}) {
  return (
    <section id={id} className="desk-panel profile-card" aria-labelledby={id + "-title"}>
      <header><span className="landing-icon"><Icon size={17} aria-hidden="true" /></span><h2 id={id + "-title"}>{title}</h2></header>
      {children}
    </section>
  );
}

async function PersonalDetails({ profile, github }: { profile?: typeof profiles.$inferSelect; github: boolean }) {
  const client = github && (profile?.displayName == null || profile?.contactEmail == null) ? await authClient() : null;
  const user = (await client?.auth.getUser().catch(() => null))?.data.user;
  const providerName = user?.user_metadata?.full_name ?? user?.user_metadata?.user_name;
  return <ProfileDetailsForm action={saveProfileDetails}
    displayName={profile?.displayName ?? (typeof providerName === "string" ? providerName.slice(0, 80) : "")}
    contactEmail={profile?.contactEmail ?? user?.email ?? ""} />;
}

type Overview = Promise<Awaited<ReturnType<typeof getWorkspaceOverview>> | null>;

async function ProfileTotals({ overview }: { overview: Overview }) {
  const circles = await overview;
  const totals = circles ? workspaceTotals(circles) : null;
  return (
    <dl className="profile-totals">
      <div><dt>Circles joined</dt><dd>{circles?.length ?? "—"}</dd></div>
      <div><dt>Total contributed</dt><dd>{totals ? formatUsdc(totals.saved) + " USDC" : "—"}</dd></div>
      <div><dt>Total received</dt><dd>{totals ? formatUsdc(totals.received) + " USDC" : "—"}</dd></div>
    </dl>
  );
}

async function PassportTotals({ overview }: { overview: Overview }) {
  const circles = await overview;
  const totals = circles ? workspaceTotals(circles) : null;
  const rate = totals?.contributions ? Math.round(totals.onTime * 100 / totals.contributions) + "%" : "—";
  return <dl className="workspace-terms"><div><dt>Circles completed</dt><dd>{totals?.completed ?? "—"}</dd></div><div><dt>On-time payments</dt><dd>{rate}</dd></div></dl>;
}

async function ProfileWallet({ userId }: { userId: string }) {
  return <StellarWallet address={await getLinkedWallet(userId)} />;
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const userId = await requirePageUser("/profile");
  const { tab } = await searchParams;
  const section = legacySections.get(tab ?? "");
  if (section) redirect(`/profile#${section}`);

  const db = database();
  const overview = getWorkspaceOverview(userId).catch(() => null);
  const identity = await currentIdentity();
  const github = identity?.method === "github";
  const [account] = await db.select({ profile: profiles, signInWallet: walletIdentities.address }).from(profiles)
    .leftJoin(walletIdentities, eq(walletIdentities.userId, profiles.userId)).where(eq(profiles.userId, userId));
  const profile = account?.profile;
  const signInWallet = account?.signInWallet;
  const reminders = profile?.emailReminders ?? initialReminders;
  const passport = profile?.passportSlug ? new URL(`/passport/${profile.passportSlug}`, appOrigin()).href : null;

  return (
    <>
      <header className="profile-hero">
        <div><h1>Profile</h1><p>Manage your personal details and account settings.</p></div>
        <Suspense fallback={<LoadingSkeleton label="Loading savings totals…" layout="field" />}><ProfileTotals overview={overview} /></Suspense>
      </header>
      <div className="profile-grid">
        <div className="profile-column">
          <ProfileCard id="personal" title="Personal information" icon={UserRound}>
            <Suspense fallback={<LoadingSkeleton label="Loading contact details…" layout="form" />}><PersonalDetails profile={profile} github={github} /></Suspense>
          </ProfileCard>
          <ProfileCard id="wallet" title="Stellar Testnet wallet" icon={Wallet}>
            <p>Manage the wallet you use for circle contributions and payouts. Started circles keep their locked wallet address.</p>
            <Suspense fallback={<LoadingSkeleton label="Checking wallet…" layout="field" />}><ProfileWallet userId={userId} /></Suspense>
          </ProfileCard>
          <ProfileCard id="security" title="Security" icon={ShieldCheck}>
            <div className="profile-session"><span>Current session</span><strong>{github ? "GitHub session" : "Stellar wallet session"}</strong></div>
            {signInWallet && <p>Sign-in wallet <code>{signInWallet}</code></p>}
            {github && walletAuthSigner() && (
              <div className="profile-security-wallet">
                <h3>{signInWallet ? "Replace sign-in wallet" : "Enable wallet sign-in"}</h3>
                <p>{signInWallet ? "Replacing this wallet signs out its CirclePot sessions." : "Link a wallet to keep this profile and its circle memberships when you sign in with Stellar."}</p>
                <WalletSignIn mode="link" />
              </div>
            )}
            <FeedbackForm action={signOutAllDevices}><button className="site-button site-button-outline" type="submit">{github ? "Sign out all devices" : "Sign out all wallet sessions"}</button></FeedbackForm>
          </ProfileCard>
        </div>
        <div className="profile-column">
          <ProfileCard id="identity-verification" title="Identity verification" icon={IdCard}>
            <span className="badge badge-waiting">Coming later</span>
            <p>Know Your Customer (KYC) verification will be available here.</p>
          </ProfileCard>
          <ProfileCard id="passport" title="Savings passport" icon={IdCard}>
            <Suspense fallback={<LoadingSkeleton label="Loading savings record…" layout="field" />}><PassportTotals overview={overview} /></Suspense>
            <p>Share a summary of your confirmed Testnet contributions. Your name and email stay private.</p>
            {passport && <Link className="site-text-link" href={passport}>Open shareable passport</Link>}
            <FeedbackForm action={changePassport}>
              <input type="hidden" name="share" value={passport ? "off" : "on"} />
              <button type="submit" className="site-button site-button-outline">{passport ? "Disable sharing" : "Create shareable link"}</button>
            </FeedbackForm>
          </ProfileCard>
          <ProfileCard id="notifications" title="Email preferences" icon={Bell}>
            <p>CirclePot saves these preferences. Email delivery is pending.</p>
            <FeedbackForm action={saveReminders}>
              <label className="profile-check"><input name="due" type="checkbox" defaultChecked={reminders.due} /> A contribution is due</label>
              <label className="profile-check"><input name="approval" type="checkbox" defaultChecked={reminders.approval} /> A payout needs my approval</label>
              <label className="profile-check"><input name="payout" type="checkbox" defaultChecked={reminders.payout} /> A payout completes</label>
              <button type="submit" className="site-button site-button-outline">Save preferences</button>
            </FeedbackForm>
          </ProfileCard>
        </div>
      </div>
      <section className="workspace-section workspace-mobile-help"><h2>Help &amp; proof</h2><WorkspaceNav group="help" pending={0} /></section>
    </>
  );
}
