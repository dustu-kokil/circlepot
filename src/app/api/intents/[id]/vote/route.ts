import { circleCommand } from "@/server/domain/circles/http";
import { CircleFailure, circleIdSchema } from "@/server/domain/circles/rules";
import { payoutVoteSchema } from "@/server/domain/payouts/rules";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return circleCommand(request, payoutVoteSchema, (service, userId, input) => {
    if (!circleIdSchema.safeParse(id).success) throw new CircleFailure("NOT_FOUND", "This payout proposal could not be found.");
    return service.votePayout(userId, id, input);
  }, 200, "payout-vote");
}
