import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { circleIdSchema } from "../../lib/circle-identifiers";
import { authConfig, authCookieOptions, hasAuthSessionCookies, workspaceConfigured } from "./config";
import { signInPath } from "./return-path";
import { database } from "../db/runtime";
import { findWalletSession, revokeWalletSessions } from "./wallet-auth";
import { walletSessionCookie, walletTokenPattern } from "./wallet-session-cookie";

export async function authClient() {
  const config = authConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (updates) => {
        try {
          for (const { name, value, options } of updates) cookieStore.set(name, value, options);
        } catch {
          // Server Components are read-only. Proxy refreshes their cookies.
        }
      },
    },
  });
}

export const currentIdentity = cache(async () => {
  if (!workspaceConfigured()) return null;
  const store = await cookies();
  const token = store.get(walletSessionCookie)?.value;
  if (token && walletTokenPattern.test(token)) {
    const userId = await findWalletSession(database(), token);
    if (userId) return { userId, method: "wallet" as const };
  }
  const config = authConfig();
  const client = config && hasAuthSessionCookies(config, store.getAll()) ? await authClient() : null;
  if (!client) return null;
  const { data, error } = await client.auth.getClaims();
  if (error) return null;
  const user = circleIdSchema.safeParse(data?.claims?.sub);
  return user.success ? { userId: user.data, method: "github" as const } : null;
});

export const currentUserId = cache(async () => (await currentIdentity())?.userId ?? null);

export async function endWorkspaceSession(all = false) {
  const identity = await currentIdentity();
  if (!identity) return false;
  const cookieStore = await cookies();
  const token = cookieStore.get(walletSessionCookie)?.value;
  if (identity.method === "github") {
    const client = await authClient();
    const result = await client?.auth.signOut({ scope: all ? "global" : "local" }).catch(() => null);
    if (!result || result.error) return false;
  }
  if (all) await revokeWalletSessions(database(), { userId: identity.userId });
  else if (identity.method === "wallet" && token) await revokeWalletSessions(database(), { token });
  cookieStore.set(walletSessionCookie, "", { ...authCookieOptions(), path: "/", maxAge: 0 });
  return identity.method;
}

export async function requirePageUser(next: string) {
  const userId = await currentUserId();
  if (!userId) redirect(signInPath(next));
  return userId;
}
