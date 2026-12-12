"use client";

import { useActionState, type ReactNode } from "react";
import type { Feedback, FeedbackAction } from "@/lib/action-feedback";
import { useActionFeedback } from "./action-feedback";

export function FeedbackForm({ action, children, className }: {
  action: FeedbackAction; children: ReactNode; className?: string;
}) {
  const notify = useActionFeedback();
  const [, dispatch, pending] = useActionState(async (_: Feedback | null, form: FormData) => {
    const result = await action(form);
    notify(result);
    return result;
  }, null);
  return (
    <form action={dispatch} className={className} aria-busy={pending}>
      <fieldset className="feedback-fields" disabled={pending}>{children}</fieldset>
    </form>
  );
}
