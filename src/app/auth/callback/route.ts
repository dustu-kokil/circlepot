import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, workspaceConfigured } from "@/server/auth/config";
import { authReturnCookie, signInPath, workspaceReturnPath } from "@/server/auth/return-path";
import { authClient } from "@/server/auth/session";

export async function GET(request: NextRequest) {
  if (!workspaceConfigured()) return NextResponse.redirect(new URL("/sign-in", request.url));
  const origin = appOrigin();
  const next = workspaceReturnPath((await cookies()).get(authReturnCookie)?.value);
  const code = request.nextUrl.searchParams.get("code");
  const client = code && code.length < 1_024 ? await authClient() : null;
  const result = client && code ? await client.auth.exchangeCodeForSession(code) : null;
  const target = new URL(result && !result.error ? next : `${signInPath(next)}&error=sign-in`, origin);
  if (result && !result.error) target.searchParams.set("auth", "signed-in");
  const response = NextResponse.redirect(target);
  response.cookies.set(authReturnCookie, "", {
    path: "/auth/callback", maxAge: 0, httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"),
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
