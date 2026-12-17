import { LoadingSkeleton } from "@/components/loading-skeleton";
import { BackToCircles } from "@/components/workspace-ui";

export default function CircleLoading() {
  return (
    <>
      <BackToCircles />
      <LoadingSkeleton label="Opening circle…" />
    </>
  );
}
