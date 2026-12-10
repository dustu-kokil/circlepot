import { circleCommand, circleQuery } from "@/server/domain/circles/http";
import { createCircleSchema } from "@/server/domain/circles/rules";

export function GET() {
  return circleQuery((service, userId) => service.list(userId));
}

export function POST(request: Request) {
  return circleCommand(request, createCircleSchema, (service, userId, input) => service.create(userId, input), 201);
}
