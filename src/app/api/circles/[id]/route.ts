import { circleQuery, RequestError, routeCircleId } from "@/server/domain/circles/http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (new URL(request.url).searchParams.get("view") === "progress") {
    return circleQuery(async (service, userId) => {
      const membership = await service.membership(userId, routeCircleId(id));
      if (!membership) throw new RequestError("NOT_FOUND", 404, "This circle could not be found.");
      return membership;
    });
  }
  return circleQuery((service, userId) => service.detail(userId, routeCircleId(id)));
}
