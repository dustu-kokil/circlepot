import { z } from "zod";
import { fitsStellarAmount, parseUsdc } from "../../../lib/stellar-amount.ts";

export const demoDestination = "vietqr-demo";
export const circleIdSchema = z.uuid();
export const inviteTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
const destination = z.literal(demoDestination);

function isTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return !/^[+-]/.test(timeZone);
  } catch {
    return false;
  }
}

const newCircle = z.strictObject({
  name: z.string().trim().min(3).max(70),
  memberCount: z.number().int().min(2).max(12),
  contribution: z.string().trim().max(20).transform((value, context) => {
    const amount = parseUsdc(value);
    if (amount !== null) return amount;
    context.addIssue({ code: "custom", message: "Enter a positive USDC amount with up to seven decimal places." });
    return z.NEVER;
  }),
  period: z.enum(["WEEKLY", "MONTHLY"]),
  timeZone: z.string().min(1).max(64).refine(isTimeZone, "Enter a valid time zone, such as Asia/Ho_Chi_Minh."),
  graceDays: z.number().int().min(0).max(30),
  approvalThreshold: z.number().int().min(2).max(12),
  destination,
});

export const createCircleSchema = newCircle.superRefine((data, context) => {
  if (data.approvalThreshold <= data.memberCount / 2 || data.approvalThreshold > data.memberCount) {
    context.addIssue({ code: "custom", path: ["approvalThreshold"], message: "Set an approval threshold that is a strict majority of the members." });
  }
  if (!fitsStellarAmount(data.contribution * BigInt(data.memberCount))) {
    context.addIssue({ code: "custom", path: ["contribution"], message: "The full pot exceeds Stellar’s supported amount." });
  }
});

export const joinCircleSchema = z.strictObject({ token: inviteTokenSchema, destination });
export const emptyCommandSchema = z.strictObject({});

export type CreateCircleInput = z.output<typeof createCircleSchema>;
export type JoinCircleInput = z.output<typeof joinCircleSchema>;

export type CircleFailureCode =
  | "NOT_FOUND" | "INVITE_UNAVAILABLE" | "CIRCLE_FULL" | "CIRCLE_LOCKED" | "CIRCLE_NOT_READY"
  | "PAYOUT_STALE" | "PAYOUT_CLOSED" | "PAYOUT_VOTE_CONFLICT";

export class CircleFailure extends Error {
  readonly code: CircleFailureCode;

  constructor(code: CircleFailureCode, message: string) {
    super(message);
    this.code = code;
  }
}
