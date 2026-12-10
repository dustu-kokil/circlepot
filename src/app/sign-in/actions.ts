"use server";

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

export async function signOut() {
  const client = await authClient();
  await client?.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
