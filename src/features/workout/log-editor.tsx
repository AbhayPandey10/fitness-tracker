"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Message, Swap } from "@/components/collapse";
import { Sheet } from "@/components/sheet";
import type { Units } from "@/lib/units";
import { setText } from "./finish-view";
import { editSet, finalStatus, removeSet, stampAfter } from "./session";
import { SetsEditor } from "./sets-editor";
import type { Session } from "./types";

/** A finished workout. Tap an exercise to correct it. */
export function LogEditor({ owner, start, units }: { owner: string; start: Session; units: Units }) {
  const router = useRouter();
  const [saved, setSaved] = useState(start);
  const [draft, setDraft] = useState(start);
  const [at, setAt] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  // A check answered above this changes the workout too. Saving an old copy later would undo that.
  const [seen, setSeen] = useState(start.editedAt);
  if (seen !== start.editedAt) {
    setSeen(start.editedAt);
    setSaved(start);
    setDraft(start);
  }
  const failed = "That didn't save. Check your connection and try again.";
  const chosen = at === undefined ? undefined : draft.exercises[at];

  async function save(next: Session, message: string) {
    setBusy(true);
    const changed: Session = { ...next, status: next.status === "active" || next.status === "skipped" ? next.status : finalStatus(next), editedAt: stampAfter(saved.editedAt) };
    const response = await fetch(`/api/workouts/${next.id}`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Owner": owner }, body: JSON.stringify(changed) }).catch(() => null);
    const reply = response?.ok ? ((await response.json().catch(() => null)) as { session?: Session } | null) : null;
    setBusy(false);
    if (!reply) return setNote(failed);
    const newer = reply.session;
    setSaved(newer ?? changed);
    setDraft(newer ?? changed);
    setAt(undefined);
    setNote(newer ? "This workout was changed on another device. Here is the newest version, so make your change again." : message);
    router.refresh();
  }
  async function destroy() {
    setBusy(true);
    const response = await fetch(`/api/workouts/${start.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setNote(failed);
    router.replace("/progress");
    router.refresh();
  }
  return (
    <>
      {draft.status === "active" && draft.plannedKey && <Link href={`/workout?key=${draft.plannedKey}`} className="pill press mb-5">Continue workout</Link>}
      {saved.exercises.length > 0 && (
        <ul className="card px-5">
          {saved.exercises.map((exercise, index) => (
            <li key={index} className="border-b border-hair last:border-0">
              <button type="button" disabled={!exercise.sets.length} onClick={() => { setNote(""); setDraft(saved); setAt(index); }} aria-label={`Edit ${exercise.name}`} className="press min-h-14 w-full py-3.5 text-left">
                <span className="block font-semibold leading-snug">{exercise.name}</span>
                <span className="mt-0.5 block tabular-nums text-mute">{exercise.sets.length ? setText(exercise, units) : "Not done"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="mt-5" onSubmit={(event) => { event.preventDefault(); void save({ ...saved, notes: String(new FormData(event.currentTarget).get("notes")).slice(0, 2000) }, "Notes saved."); }}>
        <label className="block"><span className="mb-2 block px-1.5 font-semibold">Notes</span><textarea name="notes" defaultValue={start.notes} maxLength={2000} rows={3} className="field py-3.5" /></label>
        <button type="submit" disabled={busy} className="pill-quiet press mt-3 bg-card shadow-float">Save notes</button>
      </form>
      <Message className="px-1.5 pt-3 text-note text-mute">{note}</Message>
      <button type="button" disabled={busy} className="press mt-3 min-h-12 px-1.5 font-semibold text-danger" onClick={() => (sure ? void destroy() : setSure(true))}><Swap id={`${sure}`}>{sure ? "Tap again to delete for good" : "Delete this workout"}</Swap></button>
      <Sheet open={!!chosen} onClose={() => setAt(undefined)} title={chosen?.name ?? ""}>
        {chosen && at !== undefined && (
          <>
            <SetsEditor exercise={chosen} units={units} onEdit={(index, change) => setDraft((now) => editSet(now, at, index, change))} onRemove={(index) => setDraft((now) => removeSet(now, at, index))} />
            <button type="button" disabled={busy} aria-busy={busy} className="pill press mt-5" onClick={() => save(draft, "Workout updated.")}>Save changes</button>
          </>
        )}
      </Sheet>
    </>
  );
}
