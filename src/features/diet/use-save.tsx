"use client";
import { useState, useTransition } from "react";
import type { RemovedLog, Reply } from "./view";

export const LOST = "Not saved. Check your connection, then try again.";

/** Runs a save and keeps what went wrong, so the screen can say it and nothing that was typed is lost. */
export function useSave() {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (work: () => Promise<Reply>, done?: (id?: string, removed?: RemovedLog) => void) =>
    start(async () => {
      setError(null);
      try {
        const reply = await work();
        if (reply.ok) done?.(reply.id, reply.removed);
        else setError(reply.message);
      } catch {
        setError(LOST);
      }
    });
  return { busy, error, save, clear: () => setError(null) };
}

export const Problem = ({ children }: { children: string | null }) => (children ? <p role="alert" className="mt-3 text-note text-danger">{children}</p> : null);
