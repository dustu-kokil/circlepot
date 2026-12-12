import { ArrowRight, Github } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFeedback } from "@/components/auth-feedback";
import { FeedbackOnMount } from "@/components/action-feedback";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { workspaceConfigured } from "@/server/auth/config";
import { workspaceReturnPath } from "@/server/auth/return-path";
import { currentUserId } from "@/server/auth/session";
import { walletAuthSigner } from "@/server/auth/wallet-auth";
import { signInWithGitHub } from "../sign-in/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in - CirclePot" };

export default async function AuthPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const query = await searchParams;
  const next = workspaceReturnPath(query.next);
  const configured = workspaceConfigured();
  const walletEnabled = configured && Boolean(walletAuthSigner());
  if (configured && !query.error && await currentUserId()) redirect(next);

  return (
    <main className="site-boundary sign-in-layout">
      <AuthFeedback signedIn={false} />
      {query.error && (
        <FeedbackOnMount tone="error" title={query.error === "sign-in" ? "GitHub sign-in could not complete" : "Sign-in is temporarily unavailable"}
          detail={query.error === "sign-in" ? "Try again or choose another sign-in option." : "Try again shortly or check system status."} />
      )}
      <section className="sign-in-panel" aria-labelledby="sign-in-title">
        <p className="site-network"><span /> Stellar Testnet</p>
        <h1 id="sign-in-title">Sign in to CirclePot</h1>
        <p className="sign-in-description">{next.includes("/join?") ? "Sign in to accept your circle invitation." : "Create a savings circle or join one you have been invited to."}</p>
        {configured ? (
          <>
            {walletEnabled && <WalletSignIn mode="sign-in" next={next} />}
            <form className="sign-in-form" action={signInWithGitHub}>
              <input type="hidden" name="next" value={next} />
              {walletEnabled && <p className="sign-in-description">Existing account? Sign in with GitHub to link your wallet from Profile → Security.</p>}
              <button className={`site-button ${walletEnabled ? "site-button-outline" : "site-button-ink"}`} type="submit"><Github size={19} aria-hidden="true" /> Continue with GitHub</button>
            </form>
          </>
        ) : (
          <div className="sign-in-setup">
            <h2>Workspace setup required</h2>
            <p>Configure Supabase Auth and Postgres to create or join a circle.</p>
            <Link className="site-button site-button-ink" href="/guide">Open the walkthrough <ArrowRight size={16} /></Link>
          </div>
        )}
        <nav className="sign-in-help" aria-label="Sign-in help">
          {configured && <Link href="/guide">First time here?</Link>}
          <Link href="/status">System status</Link>
        </nav>
      </section>
    </main>
  );
}
