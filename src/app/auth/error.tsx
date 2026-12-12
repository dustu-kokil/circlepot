"use client";

import { PageRecovery } from "@/components/page-recovery";

export default function AuthError({ reset }: { reset: () => void }) {
  return <PageRecovery reset={reset} title="Sign-in is temporarily unavailable" />;
}
