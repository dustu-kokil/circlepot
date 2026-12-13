import { circleCommand, routeCircleId } from "@/server/domain/circles/http";
import { emptyCommandSchema } from "@/server/domain/circles/rules";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return circleCommand(request, emptyCommandSchema, (service, userId) => service.issueInvite(userId, routeCircleId(id)), 201, "circle-invite");
}
