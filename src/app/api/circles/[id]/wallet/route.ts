import { circleCommand, routeCircleId } from "@/server/domain/circles/http";
import { emptyCommandSchema } from "@/server/domain/circles/rules";

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return circleCommand(request, emptyCommandSchema, async (service, userId) => service.bindWallet(userId, routeCircleId((await params).id)));
}
