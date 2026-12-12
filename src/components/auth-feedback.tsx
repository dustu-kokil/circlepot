"use client";

import { useEffect } from "react";
import { useActionFeedback } from "./action-feedback";

export function AuthFeedback({ signedIn }: { signedIn: boolean }) {
  const notify = useActionFeedback();
  useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get("auth");
    if (signedIn && outcome === "signed-in") {
      notify({ tone: "success", title: "Signed in to CirclePot" });
    } else if (!signedIn && outcome === "signed-out") {
      notify({ tone: "success", title: "Signed out" });
    } else if (!signedIn && outcome === "signed-out-all") {
      notify({ tone: "success", title: "Signed out on all devices" });
    } else if (!signedIn && outcome === "signed-out-wallets") {
      notify({ tone: "success", title: "Signed out of all wallet sessions" });
    } else {
      return;
    }
    url.searchParams.delete("auth");
    window.history.replaceState(window.history.state, "", url);
  }, [notify, signedIn]);
  return null;
}
