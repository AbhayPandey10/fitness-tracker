"use client";
import { useState, useTransition } from "react";
import { Message, Swap } from "@/components/collapse";
import type { Mode } from "@/features/plan/adjust";
import { applyChanges, discardChanges } from "./actions";

type Choice = Mode | "none";
const LABELS: Record<Choice, string> = { none: "Save changes", adjust: "Apply to my plan", rebuild: "Rebuild upcoming workouts", restart: "Start a new plan" };

/** Apply, choose a bigger change, or go back to how things were. */
export function ChangeButtons({ main, others, waiting }: { main: Choice; others: Choice[]; waiting: boolean }) {
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const failed = "That didn't work. Check your connection and try again.";
  // A successful change moves to another page, so there is only a reply when something is wrong.
  const run = (task: () => Promise<{ note: string } | void>) => start(async () => { const reply = await task().catch((error: unknown) => { if (error instanceof Error && error.message.includes("NEXT_REDIRECT")) throw error; return { note: failed }; }); if (reply) setNote(reply.note); });
  return (
    <div className="mt-8 grid gap-2">
      <button type="button" disabled={busy} aria-busy={busy} className="pill press aria-busy:opacity-60" onClick={() => run(() => applyChanges(main))}>{LABELS[main]}</button>
      {others.map((choice) => (
        <button key={choice} type="button" disabled={busy} className="press min-h-12 font-semibold" onClick={() => (choice === "restart" && !sure ? setSure(true) : run(() => applyChanges(choice)))}>
          <Swap id={`${sure}`}>{choice === "restart" ? (sure ? "Tap again to go back to week 1" : "Start a new plan from week 1") : `${LABELS[choice]} instead`}</Swap>
        </button>
      ))}
      {waiting && <button type="button" disabled={busy} className="press min-h-12 font-semibold text-mute" onClick={() => run(discardChanges)}>Keep my old answers</button>}
      <Message role="alert" className="text-center text-danger">{note}</Message>
    </div>
  );
}
