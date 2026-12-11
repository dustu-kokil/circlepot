import { ArrowLeft, ArrowRight, Github } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppBrand } from "@/components/app-brand";
import { workspaceConfigured } from "@/server/auth/config";
import { workspaceReturnPath } from "@/server/auth/return-path";
import { currentUserId } from "@/server/auth/session";
import { signInWithGitHub } from "./actions";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const query = await searchParams;
  const next = workspaceReturnPath(query.next);
  const configured = workspaceConfigured();
  if (configured && !query.error && await currentUserId()) redirect(next);

  return (
    <main className="standalone auth-page">
      <div className="standalone-bar"><AppBrand /><Link className="button button-secondary" href="/"><ArrowLeft size={16} /> Home</Link></div>
      <div className="standalone-heading">
        <h1>Sign in to CirclePot</h1>
        <p>{next.includes("/join?") ? "Sign in to accept your circle invitation." : "Create a savings circle or join one you’ve been invited to."}</p>
      </div>
      <section className="card">
        {query.error && <p className="notice notice-error" role="alert">GitHub sign-in didn’t complete. Try again.</p>}
        {configured ? (
          <form action={signInWithGitHub}>
            <input type="hidden" name="next" value={next} />
            <button className="button button-primary full-width" type="submit"><Github size={17} /> Continue with GitHub</button>
          </form>
        ) : (
          <>
            <h2>Workspace setup required</h2>
            <p className="workspace-description">Configure Supabase Auth and Postgres to create or join a circle.</p>
            <Link className="button button-primary" href="/guide">Open the walkthrough <ArrowRight size={16} /></Link>
          </>
        )}
      </section>
    </main>
  );
}
