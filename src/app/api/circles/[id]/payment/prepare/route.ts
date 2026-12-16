import { database } from "@/server/db/runtime";
import { limitHorizonRequest } from "@/server/auth/rate-limit";
import { circleCommand, routeCircleId } from "@/server/domain/circles/http";
import { emptyCommandSchema } from "@/server/domain/circles/rules";
import { preparePayment } from "@/server/domain/contributions/payment";
import { HorizonTestnet } from "@/server/integrations/stellar/horizon";

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return circleCommand(request, emptyCommandSchema, async (_, userId) => {
    const circleId = routeCircleId((await params).id);
    const db = database();
    await limitHorizonRequest(db, "payment-prepare", userId);
    return preparePayment(db, new HorizonTestnet(process.env.STELLAR_HORIZON_URL), userId, circleId);
  });
}
