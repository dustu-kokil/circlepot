import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Bell, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { AuthFeedback } from "@/components/auth-feedback";
import { FeedbackForm } from "@/components/feedback-form";
import { AppBrand } from "@/components/app-brand";
import { ThemeSelect } from "@/components/theme-select";
import { WorkspaceNav } from "@/components/workspace-nav";
import { WorkspaceWalletBanner } from "@/components/workspace-wallet-banner";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { signOut } from "@/app/sign-in/actions";
import { currentUserId } from "@/server/auth/session";
import { getPendingApprovalsCount } from "@/server/db/workspace";
import WorkspaceLoading from "./loading";

export const dynamic = "force-dynamic";

type Pending = Promise<number | null>;

async function SidebarLinks({ pending, mobile = false }: { pending: Pending; mobile?: boolean }) {
  return <WorkspaceNav group="main" pending={(await pending) ?? 0} mobile={mobile} />;
}

function NotificationMenu({ pending }: { pending: number | null }) {
  return (
    <details className="desk-menu" name="workspace-tools">
      <summary aria-label={pending ? `Notifications, ${pending} approvals waiting` : "Notifications"} className="desk-icon-button">
        <Bell size={19} />{Boolean(pending) && <span className="desk-unread" />}
      </summary>
      <div className="desk-menu-panel">
        <strong>Notifications</strong>
        {pending === null ? <p>Open Approvals to check for votes.</p> : pending > 0 ? (
          <Link href="/approvals">{pending} {pending === 1 ? "payout needs" : "payouts need"} your vote</Link>
        ) : <p>You’re caught up.</p>}
        <Link href="/profile#notifications">Notification settings</Link>
      </div>
    </details>
  );
}

async function WorkspaceNotifications({ pending }: { pending: Pending }) {
  return <NotificationMenu pending={await pending} />;
}

export default function AppShell({ children }: { children: ReactNode }) {
  return <Suspense fallback={<WorkspaceLoading />}><SignedInWorkspace>{children}</SignedInWorkspace></Suspense>;
}

async function SignedInWorkspace({ children }: { children: ReactNode }) {
  const userId = await currentUserId();
  if (!userId) return children;
  const pending = getPendingApprovalsCount(userId).catch(() => null);
  return (
    <div className="desk-shell">
      <AuthFeedback signedIn />
      <a className="site-skip" href="#workspace-content">Skip to content</a>
      <aside className="desk-sidebar">
        <AppBrand href="/circles" />
        <Suspense fallback={<WorkspaceNav group="main" pending={0} />}><SidebarLinks pending={pending} /></Suspense>
        <div className="desk-help"><p>Help &amp; proof</p><WorkspaceNav group="help" pending={0} /></div>
      </aside>
      <div className="desk-content">
        <header className="desk-topbar">
          <p className="site-network"><span /> Stellar Testnet</p>
          <div className="desk-top-actions">
            <ThemeSelect />
            <Suspense fallback={<NotificationMenu pending={null} />}><WorkspaceNotifications pending={pending} /></Suspense>
            <details className="desk-menu" name="workspace-tools">
              <summary className="desk-icon-button desk-avatar" aria-label="Account menu"><UserRound size={18} /></summary>
              <div className="desk-menu-panel">
                <Link href="/profile"><UserRound size={16} /> Profile</Link>
                <Link href="/profile#security"><ShieldCheck size={16} /> Security</Link>
                <FeedbackForm action={signOut}><button type="submit"><LogOut size={16} /> Sign out</button></FeedbackForm>
              </div>
            </details>
          </div>
        </header>
        <main id="workspace-content" className="desk-main">
          <Suspense fallback={<section className="wallet-banner"><LoadingSkeleton label="Checking wallet…" layout="field" /></section>}>
            <WorkspaceWalletBanner userId={userId} />
          </Suspense>
          {children}
        </main>
      </div>
      <Suspense fallback={<WorkspaceNav group="main" pending={0} mobile />}><SidebarLinks pending={pending} mobile /></Suspense>
    </div>
  );
}
