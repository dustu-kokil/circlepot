import { LoaderCircle } from "lucide-react";

export default function WorkspaceLoading() {
  return (
    <div className="workspace-skeleton" role="status">
      <p><LoaderCircle size={17} aria-hidden="true" /> Loading workspace…</p>
      <div aria-hidden="true" /><div aria-hidden="true" />
    </div>
  );
}
