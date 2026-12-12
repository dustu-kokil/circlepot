"use client";

import { useSyncExternalStore } from "react";
import { SunMoon } from "lucide-react";
import { appearanceKey, type Appearance } from "@/lib/appearance";

const changed = "circlepot:appearance";

function preference(): Appearance {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : "system";
}

function subscribe(onChange: () => void) {
  window.addEventListener(changed, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(changed, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function ThemeSelect() {
  const theme = useSyncExternalStore(subscribe, preference, () => "system" as const);

  return (
    <label className="appearance-control">
      <SunMoon size={16} aria-hidden="true" />
      <select aria-label="Appearance" value={theme} onChange={({ target }) => {
        const value = target.value as Appearance;
        document.documentElement.dataset.theme = value;
        try { localStorage.setItem(appearanceKey, value); } catch { /* Keep the preference for this page. */ }
        window.dispatchEvent(new Event(changed));
      }}>
        <option value="system">System default</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
