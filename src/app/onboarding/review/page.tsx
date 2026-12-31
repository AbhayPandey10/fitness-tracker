import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { previewChange } from "@/features/onboarding/apply";
import { ChangeButtons } from "@/features/onboarding/change-buttons";
import { HEADINGS } from "@/features/onboarding/questions";
import { dayIn, formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "What changes" };

export default async function Review() {
  const { id, profile } = await requireUser();
  const preview = await previewChange(id, dayIn(profile.timeZone));
  if (!preview) redirect("/onboarding");
  const { changed, mode, notes, before, after } = preview;
  const old = new Map(before.map((workout) => [workout.day, new Set(workout.exercises)]));
  const newPlan = mode === "restart" || (mode === "none" && !changed.length);
  const title = newPlan ? "Start a new plan?" : mode === "none" ? "Your workouts stay the same" : "What changes";
  return (
    <main className="mx-auto min-h-dvh max-w-lg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Link href="/onboarding" aria-label="Back to your answers" className="press -ml-1 grid size-11 place-items-center"><Icon name="back" /></Link>
      <h1 className="mt-2 px-1.5 text-heading">{title}</h1>
      {changed.length > 0 && <p className="mt-2.5 px-1.5 text-mute">You changed: {changed.map((step) => HEADINGS[step].title.replace("?", "").toLowerCase()).join(", ")}.</p>}
      <p className="mt-4 border-l-2 border-ink pl-4">{newPlan ? "It begins again at week 1 with your current answers. Every workout you logged stays in your history." : "Workouts you've logged stay as they are, and you stay in the same week."}</p>
      {!newPlan && notes.length > 0 && <ul className="mt-6 grid gap-2.5 px-1.5">{notes.map((note) => <li key={note}>{note}.</li>)}</ul>}
      {!newPlan && after.length > 0 && (
        <section className="card mt-6 px-5 pb-2 pt-5">
          <h2 className="text-title">Your next workouts</h2>
          <ul className="mt-1">
            {after.map((workout) => (
              <li key={workout.day} className="border-b border-hair py-4 last:border-0">
                <p className="font-semibold leading-snug">{workout.title}</p>
                <p className="text-note text-mute">{formatDay(workout.day, { weekday: "long", day: "numeric", month: "short" })}, {workout.minutes} min</p>
                <ul className="mt-2 grid gap-1 text-note">
                  {workout.exercises.map((name) => <li key={name} className={old.get(workout.day)?.has(name) === false ? "font-semibold" : "text-mute"}>{name}{old.get(workout.day)?.has(name) === false && <span className="ml-1.5 font-medium text-mute">(new)</span>}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ChangeButtons main={newPlan ? "restart" : mode} others={newPlan ? [] : mode === "none" ? [] : mode === "adjust" ? ["rebuild", "restart"] : ["restart"]} waiting={changed.length > 0} />
    </main>
  );
}
