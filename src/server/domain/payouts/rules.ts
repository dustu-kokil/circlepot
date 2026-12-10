import { z } from "zod";

export const payoutVoteSchema = z.strictObject({
  revision: z.number().int().positive(),
  decision: z.enum(["APPROVE", "REJECT"]),
});

export type PayoutVoteInput = z.output<typeof payoutVoteSchema>;
