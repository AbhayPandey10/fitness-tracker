"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Message } from "@/components/collapse";
import { Sheet } from "@/components/sheet";
import { formatDay } from "@/lib/days";
import { moveWorkout, skipWorkout, unskipWorkout, type Reply } from "./actions";

/** For a day that doesn't go to plan: move the workout or skip it. */
export function Reschedule({ workoutKey, days, today, skipped }: { workoutKey: string; days: string[]; today: string; skipped: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const run = (task: () => Promise<Reply>) =>
    start(async () => {
      const reply = await task().catch(() => null);
      setNote(reply?.note ?? "That didn't work. Check your connection and try again.");
      if (reply?.ok) {
        setOpen(false);
        router.refresh();
      }
    });
  return (
    <>
      <Message className="px-1.5 pt-3 text-note text-mute">{open ? "" : note}</Message>
      {skipped ? <button type="button" disabled={busy} className="pill press" onClick={() => run(() => unskipWorkout(workoutKey))}>Do it after all</button>
        : <button type="button" className="press mt-1 min-h-12 w-full font-semibold" onClick={() => { setNote(""); setOpen(true); }}>Move or skip</button>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Move or skip">
        <p className="mb-3 text-mute">Pick a free day. The rest of your plan stays the same.</p>
        <div className="grid grid-cols-4 gap-2">
          {days.map((day) => (
            <button key={day} type="button" disabled={busy} onClick={() => run(() => moveWorkout(workoutKey, day))} aria-label={formatDay(day, { weekday: "long", day: "numeric", month: "long" })}
              className="press grid min-h-16 content-center justify-items-center rounded-[1.25rem] bg-well leading-tight disabled:opacity-60"><span className="text-sm text-mute">{day === today ? "Today" : formatDay(day, { weekday: "short" })}</span><span className="text-xl font-semibold tabular-nums">{Number(day.slice(8))}</span></button>
          ))}
        </div>
        <button type="button" disabled={busy} className="pill-quiet press mt-4 w-full" onClick={() => run(() => skipWorkout(workoutKey))}>Skip this workout</button>
        <Message role="alert" className="pt-3 text-danger">{note}</Message>
      </Sheet>
    </>
  );
}
