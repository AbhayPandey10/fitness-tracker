"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Insert } from "@/features/plan/insert";
import { addToPlan } from "./actions";

export function AddButtons({ choice, title, count }: { choice: Omit<Insert, "rest">; title: string; count: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const add = (rest: boolean) =>
    start(async () => {
      const reply = await addToPlan({ ...choice, rest }).catch(() => ({ ok: false, note: "Not saved. Check your connection and try again." }));
      if (reply.ok) router.push(`/plan/${choice.key}`);
      else setNote(reply.note);
    });
  return (
    <div className="mt-7 grid gap-2.5">
      <p role="alert" className="px-1.5 text-danger empty:hidden">{note}</p>
      {count > 1 && <button type="button" disabled={busy} className="pill press disabled:opacity-60" onClick={() => add(true)}>Every {title} workout ({count})</button>}
      <button type="button" disabled={busy} className={`${count > 1 ? "pill-quiet min-h-15 bg-card shadow-float" : "pill"} press w-full disabled:opacity-60`} onClick={() => add(false)}>Only this workout</button>
      <p className="px-1.5 pt-1 text-note text-mute">You can undo it from the Plan screen.</p>
    </div>
  );
}
