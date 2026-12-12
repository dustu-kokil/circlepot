"use client";

import { PageRecovery } from "@/components/page-recovery";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <PageRecovery reset={reset} title="The workspace is temporarily unavailable" />;
}
