import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, workspaceConfigured } from "@/server/auth/config";
import { authReturnCookie, signInPath, workspaceReturnPath } from "@/server/auth/return-path";
import { authClient } from "@/server/auth/session";

export async function GET(request: NextRequest) {
  const next = workspaceReturnPath(request.cookies.get(authReturnCookie)?.value);
  let origin = request.nextUrl.origin;
  let error = "unavailable";
  try {
    if (workspaceConfigured()) {
      origin = appOrigin();
      const code = request.nextUrl.searchParams.get("code");
      const client = code && code.length < 1_024 ? await authClient() : null;
      const result = client && code ? await client.auth.exchangeCodeForSession(code) : null;
      if (result && !result.error) {
        const target = new URL(next, origin);
        target.searchParams.set("auth", "signed-in");
        return callbackResponse(target);
      }
      error = "sign-in";
    }
  } catch {
    console.error("CirclePot GitHub callback could not complete");
  }
  return callbackResponse(new URL(`${signInPath(next)}&error=${error}`, origin));
}

function callbackResponse(target: URL) {
  const response = NextResponse.redirect(target);
  response.cookies.set(authReturnCookie, "", {
    path: "/auth/callback", maxAge: 0, httpOnly: true, sameSite: "lax", secure: target.protocol === "https:",
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
