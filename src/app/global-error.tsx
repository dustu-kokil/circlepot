"use client";

import { ActionFeedbackProvider } from "@/components/action-feedback";
import { PageRecovery } from "@/components/page-recovery";
import "./globals.css";
import "./feedback.css";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <ActionFeedbackProvider>
          <PageRecovery reset={reset} title="CirclePot hit a problem" />
        </ActionFeedbackProvider>
      </body>
    </html>
  );
}
