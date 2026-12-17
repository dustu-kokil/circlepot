"use client";

import { LoaderCircle } from "lucide-react";
import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

export function WorkspaceLinkIcon({ children, size = 16 }: { children: ReactNode; size?: number }) {
  const { pending } = useLinkStatus();
  return pending
    ? <LoaderCircle className="workspace-link-opening" size={size} aria-hidden="true" />
    : children;
}
