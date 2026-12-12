import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { authConfig, authCookieOptions } from "@/server/auth/config";
import { authPath, signInPath } from "@/server/auth/return-path";
import { walletSessionCookie, walletTokenPattern } from "@/server/auth/wallet-session-cookie";

export async function proxy(request: NextRequest) {
  const config = authConfig();
  if (!config) return NextResponse.next();
  let response = NextResponse.next({ request });
  const client = createServerClient(config.url, config.key, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (updates, headers) => {
        for (const { name, value } of updates) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of updates) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });
  const session = await client.auth.getClaims().catch(() => null);
  const { pathname, search } = request.nextUrl;
  // Protected pages and APIs resolve the wallet session against Postgres.
  const walletCookie = walletTokenPattern.test(request.cookies.get(walletSessionCookie)?.value ?? "");
  if (!session?.data?.claims.sub && !walletCookie && !pathname.startsWith("/api/") && pathname !== authPath) {
    const signIn = NextResponse.redirect(new URL(signInPath(pathname + search), request.url));
    for (const cookie of response.cookies.getAll()) signIn.cookies.set(cookie);
    signIn.headers.set("Cache-Control", "private, no-store");
    return signIn;
  }
  return response;
}

export const config = { matcher: ["/circles/:path*", "/approvals", "/activity", "/explore", "/profile", "/api/activity/:path*", "/api/circles/:path*", "/api/intents/:path*", "/auth"] };
