"use client";
import { useSyncExternalStore } from "react";
import { Segmented } from "@/components/segmented";
import { THEME_KEY, THEMES, type Theme } from "@/lib/theme";

const labels: Record<Theme, string> = { system: "Auto", light: "Light", dark: "Dark" };
const options = THEMES.map((value) => ({ value, label: labels[value] }));
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = (): Theme => {
  const set = document.documentElement.dataset.theme;
  return set === "light" || set === "dark" ? set : "system";
};

export function Appearance() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  // A tap before the scripts run would be thrown away, so the choice waits for them.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  function choose(next: Theme) {
    if (next === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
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
