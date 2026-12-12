"use client";

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Feedback } from "@/lib/action-feedback";

const FeedbackContext = createContext<(message: Feedback) => void>(() => {});

export function useActionFeedback() {
  return useContext(FeedbackContext);
}

export function ActionFeedbackProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Feedback[]>([]);
  const current = queue[0];

  const notify = useCallback((message: Feedback) => {
    setQueue((pending) => pending.some((entry) => entry.tone === message.tone && entry.title === message.title && entry.detail === message.detail)
      ? pending
      : [...pending, message]);
  }, []);

  const dismiss = useCallback(() => {
    setQueue((pending) => pending[0] === current ? pending.slice(1) : pending);
  }, [current]);

  useEffect(() => {
    if (current?.tone !== "success") return;
    const timer = setTimeout(dismiss, 5_000);
    return () => clearTimeout(timer);
  }, [current, dismiss]);

  const Icon = current?.tone === "error" ? CircleAlert : CheckCircle2;
  return (
    <FeedbackContext.Provider value={notify}>
      {children}
      <div className="action-feedback-layer">
        {/* Stable live regions announce updates without moving keyboard focus. */}
        <div className="sr-only" role="status" aria-atomic="true">
          {current?.tone === "success" && [current.title, current.detail].filter(Boolean).join(". ")}
        </div>
        <div className="sr-only" role="alert" aria-atomic="true">
          {current?.tone === "error" && [current.title, current.detail].filter(Boolean).join(". ")}
        </div>
        {current && (
          <section className="action-feedback" data-tone={current.tone} aria-label="Action feedback">
            <Icon size={23} aria-hidden="true" />
            <div><strong>{current.title}</strong>{current.detail && <p>{current.detail}</p>}</div>
            <button type="button" onClick={dismiss} aria-label="Dismiss alert"><X size={17} /></button>
          </section>
        )}
      </div>
    </FeedbackContext.Provider>
  );
}

export function FeedbackOnMount({ tone, title, detail }: Feedback) {
  const notify = useActionFeedback();
  const displayed = useRef(false);
  useEffect(() => {
    if (displayed.current) return;
    displayed.current = true;
    notify({ tone, title, detail });
  }, [notify, tone, title, detail]);
  return null;
}
