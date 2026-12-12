"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FeedbackOnMount } from "./action-feedback";

export function PageRecovery({ reset, title }: { reset: () => void; title: string }) {
  const router = useRouter();
  const detail = "Try again shortly or check system status.";
  return (
    <section className="page-recovery public-site" aria-labelledby="page-recovery-title">
      <FeedbackOnMount tone="error" title={title} detail={detail} />
      <div className="sign-in-panel">
        <h1 id="page-recovery-title">{title}</h1>
        <p className="sign-in-description">{detail}</p>
        <div className="site-actions">
          <button type="button" className="site-button site-button-ink" onClick={() => startTransition(() => {
            router.refresh();
            reset();
          })}>Try again</button>
          <Link className="site-button site-button-outline" href="/status">System status</Link>
        </div>
      </div>
    </section>
  );
}
