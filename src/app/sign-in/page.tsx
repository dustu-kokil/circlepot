import { ArrowLeft, ArrowRight, CircleAlert, Github } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ThemeSelect } from "@/components/theme-select";
import { AuthFeedback } from "@/components/auth-feedback";
import { FeedbackOnMount } from "@/components/action-feedback";
import { AppBrand } from "@/components/app-brand";
import { CircleFlowArt } from "@/components/circle-flow-art";
import { workspaceConfigured } from "@/server/auth/config";
import { workspaceReturnPath } from "@/server/auth/return-path";
import { currentUserId } from "@/server/auth/session";
import { walletAuthSigner } from "@/server/auth/wallet-auth";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { signInWithGitHub } from "./actions";
import { SignInPanels } from "./sign-in-panels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in - CirclePot" };

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const query = await searchParams;
  const next = workspaceReturnPath(query.next);
  const configured = workspaceConfigured();
  const walletEnabled = configured && Boolean(walletAuthSigner());
  if (configured && !query.error && await currentUserId()) redirect(next);

  return (
    <div className="public-site sign-in-site">
      <AuthFeedback signedIn={false} />
      {query.error && <FeedbackOnMount tone="error" title="GitHub sign-in could not complete" detail="Try signing in again." />}
      <header className="site-boundary sign-in-header">
        <Link className="site-button site-button-outline" href="/"><ArrowLeft size={16} /> Home</Link>
        <div className="sign-in-tools"><ThemeSelect /><AppBrand /></div>
      </header>
      <main className="site-boundary sign-in-layout">
        <SignInPanels artwork={<CircleFlowArt />}>
          <section className="sign-in-panel" aria-labelledby="sign-in-title">
            <p className="site-network"><span /> Stellar Testnet</p>
            <h1 id="sign-in-title">Sign in to CirclePot</h1>
            <p className="sign-in-description">{next.includes("/join?") ? "Sign in to accept your circle invitation." : "Create a savings circle or join one you have been invited to."}</p>
            {configured ? (
              <>
              {walletEnabled && <WalletSignIn mode="sign-in" next={next} />}
              <form className="sign-in-form" action={signInWithGitHub}>
                {query.error && <p className="sign-in-error"><CircleAlert size={17} aria-hidden="true" /> <span>GitHub sign-in did not complete. Try again.</span></p>}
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
        </SignInPanels>
      </main>
    </div>
  );
}
