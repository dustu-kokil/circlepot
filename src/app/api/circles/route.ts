import { circleCommand, circleQuery } from "@/server/domain/circles/http";
import { createCircleCommandSchema } from "@/server/domain/circles/rules";

export function GET() {
  return circleQuery((service, userId) => service.list(userId));
}

export function POST(request: Request) {
  return circleCommand(request, createCircleCommandSchema, (service, userId, { requestId, ...input }) => service.create(userId, input, requestId), 201);
}
