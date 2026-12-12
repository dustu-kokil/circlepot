"use client";

import { WorkspaceEmpty } from "@/components/workspace-ui";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <WorkspaceEmpty title="Could not load this page" message="Try again to reconnect to the workspace." action={<button type="button" className="site-button site-button-ink" onClick={reset}>Try again</button>} />;
}
