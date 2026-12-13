import { circleCommand, routeCircleId } from "@/server/domain/circles/http";
import { joinCircleSchema } from "@/server/domain/circles/rules";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return circleCommand(request, joinCircleSchema, (service, userId, input) => service.join(userId, routeCircleId(id), input), 200, "circle-join");
}
