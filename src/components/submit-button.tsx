"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * Stays disabled until the page's scripts are running. Before that, the browser would submit the form itself
 * and skip our handler. A disabled submit button also stops the Enter key from doing so.
 */
export function SubmitButton({ busy = false, className = "pill", children }: { busy?: boolean; className?: string; children: React.ReactNode }) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return <button type="submit" disabled={!ready || busy} aria-busy={busy} className={`${className} press aria-busy:opacity-60`}>{children}</button>;
}
