"use client";
import { useState, useTransition } from "react";
import { Swap } from "@/components/collapse";
import { undoPlanChange } from "./actions";

/** What last changed in the plan, with a way back. */
export function UndoChange({ reason }: { reason: string }) {
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  return (
    <div className="mt-5 flex items-center justify-between gap-3 px-1.5 text-note text-mute">
      <p role="status"><Swap id={note || reason}>{note || `Last change: ${reason}.`}</Swap></p>
      <button type="button" disabled={busy} className="press min-h-11 min-w-11 shrink-0 font-semibold text-ink" onClick={() => start(async () => { const reply = await undoPlanChange().catch(() => null); setNote(reply?.note ?? "That didn't work. Check your connection."); })}>Undo</button>
    </div>
  );
}
