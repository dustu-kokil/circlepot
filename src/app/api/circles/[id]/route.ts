import { circleQuery, routeCircleId } from "@/server/domain/circles/http";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return circleQuery((service, userId) => service.detail(userId, routeCircleId(id)));
}
