import { database } from "@/server/db/runtime";
import { limitHorizonRequest } from "@/server/auth/rate-limit";
import { circleCommand, routeCircleId } from "@/server/domain/circles/http";
import { signedPaymentInput, submitPayment } from "@/server/domain/contributions/payment";
import { HorizonTestnet } from "@/server/integrations/stellar/horizon";

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return circleCommand(request, signedPaymentInput, async (_, userId, { xdr }) => {
    const circleId = routeCircleId((await params).id);
    const db = database();
    await limitHorizonRequest(db, "payment-submit", userId);
    return submitPayment(db, new HorizonTestnet(process.env.STELLAR_HORIZON_URL), userId, circleId, xdr);
  });
}
