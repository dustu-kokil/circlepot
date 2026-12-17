import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { appOrigin, workspaceConfigured } from "@/server/auth/config";
import { enforceRateLimit, RateLimitError, type RateLimitScope } from "@/server/auth/rate-limit";
import { currentUserId } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";
import { database } from "@/server/db/runtime";
import { HorizonFailure } from "@/server/integrations/stellar/horizon";
import { CircleFailure, circleIdSchema } from "./rules";
import type { CircleService } from "./service";

type Handler = (service: CircleService, userId: string) => unknown | Promise<unknown>;
const headers = { "Cache-Control": "private, no-store" };
const databaseTimeoutCodes = new Set(["CONNECT_TIMEOUT", "QUERY_TIMEOUT", "QUEUE_TIMEOUT", "57014"]);

function databaseTimeout(error: unknown) {
  const source = error instanceof Error ? error.cause ?? error : error;
  return typeof source === "object" && source !== null && "code" in source &&
    typeof source.code === "string" && databaseTimeoutCodes.has(source.code) ? source.code : null;
}

export class RequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function routeCircleId(value: string) {
  const id = circleIdSchema.safeParse(value);
  if (!id.success) throw new CircleFailure("NOT_FOUND", "This circle could not be found.");
  return id.data;
}

export async function readBody(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError("JSON_REQUIRED", 415, "Send a JSON request.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError("INVALID_JSON", 400, "Enter the requested information.");
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4_096) {
        await reader.cancel();
        throw new RequestError("BODY_TOO_LARGE", 413, "The request is too large.");
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("INVALID_JSON", 400, "Enter valid JSON.");
  } finally {
    reader.releaseLock();
  }
}

async function withUser(handler: Handler, status: number) {
  try {
    if (!workspaceConfigured()) throw new RequestError("WORKSPACE_UNAVAILABLE", 503, "The CirclePot workspace needs to be configured.");
    const userId = await currentUserId();
    if (!userId) throw new RequestError("SIGN_IN_REQUIRED", 401, "Sign in to use this workspace.");
    return NextResponse.json(await handler(circleService(), userId), { status, headers });
  } catch (error) {
    if (error instanceof RateLimitError) {
      return NextResponse.json({ code: "RATE_LIMITED", message: error.message }, {
        status: 429, headers: { ...headers, "Retry-After": String(error.retryAfter) },
      });
    }
    if (error instanceof RequestError) {
      return NextResponse.json({ message: error.message, code: error.code }, { status: error.status, headers });
    }
    if (error instanceof CircleFailure) {
      const status = ["NOT_FOUND", "INVITE_UNAVAILABLE"].includes(error.code) ? 404 : 409;
      return NextResponse.json({ message: error.message, code: error.code }, { status, headers });
    }
    if (error instanceof HorizonFailure) {
      const historyGap = error.code === "LEDGER_HISTORY_GAP";
      return NextResponse.json({
        code: historyGap ? "LEDGER_HISTORY_GAP" : "STELLAR_UNAVAILABLE",
        message: historyGap ? "Stellar history is incomplete. Ask the organizer to reconcile the existing payment."
          : "Stellar Testnet is temporarily unavailable. Check your payment status before trying again.",
      }, { status: 503, headers });
    }
    const timeout = databaseTimeout(error);
    if (timeout) {
      console.error("CirclePot workspace database timed out", timeout);
      return NextResponse.json({ message: "The workspace took too long to respond. Check status before retrying.", code: "WORKSPACE_TIMEOUT" },
        { status: 503, headers });
    }
    console.error("CirclePot workspace request failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ message: "The workspace could not complete that request.", code: "INTERNAL_ERROR" }, { status: 500, headers });
  }
}

export function circleQuery(handler: Handler) {
  return withUser(handler, 200);
}

export function circleCommand<T>(
  request: Request, schema: ZodType<T>, handler: (service: CircleService, userId: string, data: T) => unknown, status = 200,
  limit?: RateLimitScope,
) {
  return withUser(async (service, userId) => {
    if (request.headers.get("origin") !== appOrigin()) {
      throw new RequestError("ORIGIN_FORBIDDEN", 403, "Open the CirclePot workspace to send this request.");
    }
    const result = schema.safeParse(await readBody(request));
    if (!result.success) throw new RequestError("INVALID_INPUT", 400, result.error.issues[0].message);
    if (limit) await enforceRateLimit(database(), limit, userId);
    return handler(service, userId, result.data);
  }, status);
}
