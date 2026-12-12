"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { Check, ChevronDown, Monitor, Moon, Sun } from "lucide-react";
import { appearanceKey, type Appearance } from "@/lib/appearance";

const changed = "circlepot:appearance";
const options = {
  light: { label: "Light", shortLabel: "Light", icon: Sun },
  dark: { label: "Dark", shortLabel: "Dark", icon: Moon },
  system: { label: "System default", shortLabel: "System", icon: Monitor },
};

function setPreference(value: Appearance) {
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem(appearanceKey, value); } catch { /* Keep the preference for this page. */ }
  window.dispatchEvent(new Event(changed));
}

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
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const group = useId();
  const { label, shortLabel, icon: ThemeIcon } = options[theme];

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      const details = menu.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, []);

  return (
    <details className="appearance-control" name="workspace-tools" ref={menu}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        trigger.current?.focus();
      }}>
      <summary className="appearance-trigger" ref={trigger} aria-label={`Appearance: ${label}`}>
        <ThemeIcon size={16} aria-hidden="true" />
        <span className="appearance-trigger-label">{shortLabel}</span>
        <ChevronDown className="appearance-chevron" size={13} aria-hidden="true" />
      </summary>
      <fieldset className="appearance-panel">
        <legend className="sr-only">Appearance</legend>
        <p className="appearance-panel-title" aria-hidden="true">Appearance</p>
        {(Object.keys(options) as Appearance[]).map((value) => {
          const { icon: OptionIcon, label: optionLabel } = options[value];
          return (
            <label className="appearance-option" key={value}>
              <input type="radio" name={group} value={value} checked={theme === value} onChange={() => setPreference(value)} />
              <OptionIcon size={16} aria-hidden="true" />
              <span>{optionLabel}</span>
              {theme === value && <Check className="appearance-check" size={16} aria-hidden="true" />}
            </label>
          );
        })}
      </fieldset>
    </details>
  );
}
