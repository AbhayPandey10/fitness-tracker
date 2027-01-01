"use client";
import { useSyncExternalStore } from "react";
import { still } from "@/components/collapse";
import { Segmented } from "@/components/segmented";
import { THEME_KEY, THEMES, type Theme } from "@/lib/theme";

const labels: Record<Theme, string> = { system: "Auto", light: "Light", dark: "Dark" };
const options = THEMES.map((value) => ({ value, label: labels[value] }));
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** The screen takes the new colours a moment after the choice, which must show at once. */
let chosen: Theme | null = null;
const read = (): Theme => {
  if (chosen) return chosen;
  const set = document.documentElement.dataset.theme;
  return set === "light" || set === "dark" ? set : "system";
};

export function Appearance() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  // A tap before the scripts run would be thrown away, so the choice waits for them.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  function choose(next: Theme) {
    chosen = next;
    const page = document.documentElement;
    const apply = () => { if (next === "system") delete page.dataset.theme; else page.dataset.theme = next; };
    // The old screen fades away as one picture, which is far cheaper than changing every colour step by step.
    if (document.startViewTransition && !still()) document.startViewTransition(apply);
    else apply();
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // Private browsing can block storage. The choice still applies until the page closes.
    }
    listeners.forEach((listener) => listener());
  }
  return (
    <div className="card p-6">
      <Segmented legend="Appearance on this device" name="theme" disabled={!ready} value={theme} options={options} onChange={choose} />
    </div>
  );
}
