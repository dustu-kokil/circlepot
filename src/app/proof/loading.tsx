import { LoadingSkeleton } from "@/components/loading-skeleton";
import { PublicFrame } from "@/components/public-frame";

export default function ProofLoading() {
  return <PublicFrame><LoadingSkeleton label="Loading proof and status…" /></PublicFrame>;
}
