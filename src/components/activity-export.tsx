"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useActionFeedback } from "./action-feedback";

export function ActivityExport({ href }: { href: string }) {
  const notify = useActionFeedback();
  const [pending, setPending] = useState(false);

  async function download() {
    setPending(true);
    try {
      const response = await fetch(href);
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/csv")) {
        notify({
          tone: "error", title: "Activity export failed",
          detail: response.status === 401 ? "Sign in to export activity."
            : response.status === 413 ? "Narrow the date range before exporting." : "Try exporting again.",
        });
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "circlepot-activity.csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      notify({ tone: "success", title: "Activity CSV ready", detail: "Your browser is downloading the file." });
    } catch {
      notify({ tone: "error", title: "Activity export failed", detail: "Check your connection and try again." });
    } finally {
      setPending(false);
    }
  }

  return <button className="site-button site-button-outline" type="button" onClick={download} disabled={pending}><Download size={16} /> {pending ? "Exporting…" : "Export CSV"}</button>;
}
