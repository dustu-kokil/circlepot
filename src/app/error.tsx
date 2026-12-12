"use client";

import { PageRecovery } from "@/components/page-recovery";

export default function AppError({ reset }: { reset: () => void }) {
  return <PageRecovery reset={reset} title="CirclePot hit a problem" />;
}
