"use server";

import type { Feedback } from "@/lib/action-feedback";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, workspaceConfigured } from "@/server/auth/config";
import { authReturnCookie, signInPath, workspaceReturnPath } from "@/server/auth/return-path";
import { authClient } from "@/server/auth/session";

export async function signInWithGitHub(form: FormData) {
  const next = workspaceReturnPath(form.get("next"));
  const client = workspaceConfigured() ? await authClient() : null;
  if (!client) redirect(signInPath(next));
  const origin = appOrigin();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) redirect(`${signInPath(next)}&error=sign-in`);
  (await cookies()).set(authReturnCookie, next, {
    httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/auth/callback", maxAge: 600,
  });
  redirect(data.url);
}

export async function signOut(): Promise<Feedback> {
  const client = await authClient();
  const result = await client?.auth.signOut({ scope: "local" }).catch(() => null);
  if (!result || result.error) return { tone: "error", title: "Could not sign out", detail: "Try again in a moment." };
  redirect("/sign-in?auth=signed-out");
}
