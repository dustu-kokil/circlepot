import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { lt, sql } from "drizzle-orm";
import type { CircleDatabase } from "../db/runtime.ts";
import { requestLimits } from "../db/schema.ts";

const limits = {
  "sign-in-challenge": 12,
  "sign-in-verify": 24,
  "sign-in-challenge-global": 240,
  "sign-in-verify-global": 480,
  "sign-in-challenge-shared": 60,
  "sign-in-verify-shared": 120,
  "wallet-challenge": 12,
  "wallet-verify": 24,
  "circle-invite": 12,
  "circle-join": 20,
  "payout-vote": 40,
  "payment-prepare": 12,
  "payment-submit": 12,
  "wallet-balance": 20,
  "horizon-shared": 120,
} as const;

export type RateLimitScope = keyof typeof limits;

export class RateLimitError extends Error {
  readonly retryAfter = 60;
  constructor() {
    super("Too many requests. Wait a minute and try again.");
  }
}

export async function enforceRateLimit(db: CircleDatabase, scope: RateLimitScope, subject: string) {
  const fingerprint = createHash("sha256").update(scope).update(":").update(subject).digest("hex");
  const { attempts, windowStartedAt } = requestLimits;
  const window = sql`date_trunc('minute', statement_timestamp())`;
  const [allowed] = await db.insert(requestLimits)
    .values({ scope, subjectHash: fingerprint, windowStartedAt: window, attempts: 1 })
    .onConflictDoUpdate({
      target: [requestLimits.scope, requestLimits.subjectHash],
      set: {
        windowStartedAt: sql`excluded.window_started_at`,
        attempts: sql`case when ${windowStartedAt} = excluded.window_started_at then ${attempts} + 1 else 1 end`,
      },
      setWhere: sql`${windowStartedAt} < excluded.window_started_at
        or (${windowStartedAt} = excluded.window_started_at and ${attempts} < ${limits[scope]})`,
    }).returning({ attempts });
  if (!allowed) throw new RateLimitError();
}

export async function limitWalletSignIn(db: CircleDatabase, request: Request, phase: "challenge" | "verify") {
  const scope = `sign-in-${phase}` as const;
  // Vercel overwrites this header. Direct and self-hosted requests share a budget.
  const address = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null;
  if (!address || !isIP(address)) {
    return enforceRateLimit(db, `${scope}-shared`, "all");
  }
  await enforceRateLimit(db, `${scope}-global`, "all");
  await enforceRateLimit(db, scope, address);
}

export async function limitHorizonRequest(db: CircleDatabase, scope: "payment-prepare" | "payment-submit" | "wallet-balance", userId: string) {
  await enforceRateLimit(db, scope, userId);
  await enforceRateLimit(db, "horizon-shared", "all");
}

export async function pruneRateLimits(db: CircleDatabase) {
  await db.delete(requestLimits).where(lt(requestLimits.windowStartedAt, sql`now() - interval '1 day'`));
}
