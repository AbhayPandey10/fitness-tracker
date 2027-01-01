"use client";
import { useState, useTransition } from "react";
import { Collapse } from "@/components/collapse";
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
        // In one step with the new day that comes back, so nothing is shown half changed.
        if (reply.ok) start(() => done?.(reply.id, reply.removed));
        else setError(reply.message);
      } catch {
        setError(LOST);
      }
    });
  return { busy, error, save, clear: () => setError(null) };
}

export const Problem = ({ children }: { children: string | null }) => <Collapse open={!!children}>{children && <p role="alert" className="pt-3 text-note text-danger">{children}</p>}</Collapse>;
