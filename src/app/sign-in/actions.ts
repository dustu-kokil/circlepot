"use server";

import type { Feedback } from "@/lib/action-feedback";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, workspaceConfigured } from "@/server/auth/config";
import { authPath, authReturnCookie, signInPath, workspaceReturnPath } from "@/server/auth/return-path";
import { authClient, endWorkspaceSession } from "@/server/auth/session";

export async function signInWithGitHub(form: FormData) {
  const next = workspaceReturnPath(form.get("next"));
  let target = `${signInPath(next)}&error=unavailable`;
  try {
    const client = workspaceConfigured() ? await authClient() : null;
    if (client) {
      const origin = appOrigin();
      const { data, error } = await client.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: `${origin}/auth/callback` },
      });
      if (error || !data.url) {
        target = `${signInPath(next)}&error=sign-in`;
      } else {
        (await cookies()).set(authReturnCookie, next, {
          httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/auth/callback", maxAge: 600,
        });
        target = data.url;
      }
    }
  } catch {
    console.error("CirclePot GitHub sign-in could not start");
  }
  redirect(target);
}

export async function signOut(): Promise<Feedback> {
  if (!await endWorkspaceSession().catch(() => false)) return { tone: "error", title: "Could not sign out", detail: "Try again in a moment." };
  redirect(authPath + "?auth=signed-out");
}
