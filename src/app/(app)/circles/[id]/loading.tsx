import { LoaderCircle } from "lucide-react";
import { BackToCircles } from "@/components/workspace-ui";

export default function CircleLoading() {
  return (
    <>
      <BackToCircles />
      <div className="workspace-skeleton" role="status">
        <p><LoaderCircle size={17} aria-hidden="true" /> Opening circle…</p>
        <div aria-hidden="true" /><div aria-hidden="true" />
      </div>
    </>
  );
}
