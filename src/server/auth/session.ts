import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { circleIdSchema } from "../domain/circles/rules";
import { authConfig, authCookieOptions, workspaceConfigured } from "./config";
import { signInPath } from "./return-path";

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

export const currentUserId = cache(async () => {
  const client = workspaceConfigured() ? await authClient() : null;
  if (!client) return null;
  const { data, error } = await client.auth.getClaims();
  if (error) return null;
  const user = circleIdSchema.safeParse(data?.claims?.sub);
  return user.success ? user.data : null;
});

export async function requirePageUser(next: string) {
  const userId = await currentUserId();
  if (!userId) redirect(signInPath(next));
  return userId;
}
