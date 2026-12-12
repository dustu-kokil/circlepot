import type { ReactNode } from "react";
import Link from "next/link";
import { Bell, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { AuthFeedback } from "@/components/auth-feedback";
import { FeedbackForm } from "@/components/feedback-form";
import { AppBrand } from "@/components/app-brand";
import { ThemeSelect } from "@/components/theme-select";
import { WorkspaceNav } from "@/components/workspace-nav";
import { signOut } from "@/app/sign-in/actions";
import { currentUserId } from "@/server/auth/session";
import { getPendingApprovalsCount } from "@/server/db/workspace";

export const dynamic = "force-dynamic";

export default async function AppShell({ children }: { children: ReactNode }) {
  const userId = await currentUserId();
  if (!userId) return children;
  const pending = await getPendingApprovalsCount(userId);
  return (
    <div className="desk-shell">
      <AuthFeedback signedIn />
      <a className="site-skip" href="#workspace-content">Skip to content</a>
      <aside className="desk-sidebar">
        <AppBrand href="/circles" />
        <WorkspaceNav group="main" pending={pending} />
        <div className="desk-help"><p>Help &amp; proof</p><WorkspaceNav group="help" pending={0} /></div>
      </aside>
      <div className="desk-content">
        <header className="desk-topbar">
          <p className="site-network"><span /> Stellar Testnet</p>
          <div className="desk-top-actions">
            <ThemeSelect />
            <details className="desk-menu" name="workspace-tools">
              <summary aria-label={pending ? `Notifications, ${pending} approvals waiting` : "Notifications"} className="desk-icon-button">
                <Bell size={19} />{pending > 0 && <span className="desk-unread" />}
              </summary>
              <div className="desk-menu-panel">
                <strong>Notifications</strong>
                {pending > 0 ? <Link href="/approvals">{pending} {pending === 1 ? "payout needs" : "payouts need"} your vote</Link> : <p>You’re caught up.</p>}
                <Link href="/profile?tab=notifications">Notification settings</Link>
              </div>
            </details>
            <details className="desk-menu" name="workspace-tools">
              <summary className="desk-icon-button desk-avatar" aria-label="Account menu"><UserRound size={18} /></summary>
              <div className="desk-menu-panel">
                <Link href="/profile"><UserRound size={16} /> Profile</Link>
                <Link href="/profile?tab=security"><ShieldCheck size={16} /> Security</Link>
                <FeedbackForm action={signOut}><button type="submit"><LogOut size={16} /> Sign out</button></FeedbackForm>
              </div>
            </details>
          </div>
        </header>
        <main id="workspace-content" className="desk-main">{children}</main>
      </div>
      <WorkspaceNav group="main" pending={pending} mobile />
    </div>
  );
}
