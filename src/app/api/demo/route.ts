import { NextRequest, NextResponse } from "next/server";
import { getDemoStore, isDemoId } from "@/server/db/demo-store";
import { DemoConflict, parseDemoCommand } from "@/server/domain/demo";

export const runtime = "nodejs";
const cookieName = "circlepot_demo";
const headers = { "Cache-Control": "no-store" };

function startSession(request: NextRequest) {
  const created = getDemoStore().createSession(new Date().toISOString());
  const response = NextResponse.json(created.snapshot, { headers });
  response.cookies.set(cookieName, created.sessionId, {
    httpOnly: true,
    sameSite: "strict",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

export function GET(request: NextRequest) {
  const sessionId = request.cookies.get(cookieName)?.value;
  const current = isDemoId(sessionId) ? getDemoStore().readSession(sessionId) : null;
  return current ? NextResponse.json(current, { headers }) : startSession(request);
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && (!host || ![`http://${host}`, `https://${host}`].includes(origin))) {
    return errorResponse("Open the local dashboard to update this demo.", 403);
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!isDemoId(sessionId)) return errorResponse("Reload the dashboard to start a demo session.", 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return errorResponse("Send a JSON demo command.", 415);
  }
  const body = await request.text();
  if (body.length > 1_024) return errorResponse("The demo command is too large.", 413);
  const data: unknown = await Promise.resolve().then(() => JSON.parse(body)).catch(() => null);
  if (typeof data === "object" && data !== null && "type" in data && data.type === "restart") {
    return getDemoStore().readSession(sessionId)
      ? startSession(request)
      : errorResponse("Reload the dashboard to start a demo session.", 401);
  }
  const command = parseDemoCommand(data);
  if (!command) return errorResponse("This demo action is invalid.", 400);

  try {
    const updated = getDemoStore().apply(sessionId, command, new Date().toISOString());
    if (!updated) return errorResponse("Reload the dashboard to start a demo session.", 401);
    return NextResponse.json(updated, { headers });
  } catch (error) {
    if (error instanceof DemoConflict) return errorResponse(error.message, 409);
    throw error;
  }
}
