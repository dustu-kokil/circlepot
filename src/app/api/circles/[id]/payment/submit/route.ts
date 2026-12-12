import { database } from "@/server/db/runtime";
import { circleCommand, routeCircleId } from "@/server/domain/circles/http";
import { signedPaymentInput, submitPayment } from "@/server/domain/contributions/payment";
import { HorizonTestnet } from "@/server/integrations/stellar/horizon";

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return circleCommand(request, signedPaymentInput, async (_, userId, { xdr }) =>
    submitPayment(database(), new HorizonTestnet(process.env.STELLAR_HORIZON_URL), userId, routeCircleId((await params).id), xdr));
}
