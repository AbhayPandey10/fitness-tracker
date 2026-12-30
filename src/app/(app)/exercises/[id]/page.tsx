import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnatomyCredit } from "@/components/credit";
import { Icon } from "@/components/icons";
import { EQUIPMENT, JOINTS, muscleList, type Equipment } from "@/features/exercises/catalog";
import { LEVELS } from "@/features/exercises/difficulty";
import { ExerciseThumb } from "@/features/exercises/exercise-thumb";
import { ExerciseVisual } from "@/features/exercises/exercise-visual";
import { neighbours } from "@/features/exercises/ladder";
import { OwnTools } from "@/features/exercises/own-tools";
import { getExercise, listExercises } from "@/features/exercises/queries";
import { DifficultyBadge } from "@/features/exercises/tier-badge";
import { loadLibrary } from "@/features/plan/save";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Exercise" };
const need = (item: string) => item.split("/").map((part, index) => { const { name } = EQUIPMENT[part as Equipment]; return index ? name.toLowerCase() : name; }).join(" or ");
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default async function ExercisePage({ params, searchParams }: PageProps<"/exercises/[id]">) {
  const { id: userId } = await requireUser();
  const exercise = await getExercise(userId, (await params).id);
  if (!exercise) notFound();
  const [library, rows, planned] = await Promise.all([loadLibrary(db(), userId), listExercises(userId), db().plan.count({ where: { userId } })]);
  const steps = neighbours(exercise, library);
  const row = (id?: string) => rows.find((item) => item.id === id);
  const [easier, harder] = [row(steps.easier?.id), row(steps.harder?.id)];
  const { saved } = await searchParams;
  const own = exercise.media[0] && exercise.media[0].kind !== "strip";
  return (
    <>
      <header className="pt-3">
        <Link href="/exercises" aria-label="Back to exercises" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        {saved && <p role="status" className="mt-2 border-l-2 border-ink pl-4">{saved === "new" ? "Saved. It's in your library, and it can now be used in plans and swaps." : "Your changes are saved."}</p>}
        <h1 className="mt-3 px-1.5 text-heading">{exercise.name}</h1>
        <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 px-1.5"><DifficultyBadge tier={exercise.tier} />{exercise.mine && <span className="text-note font-medium">Added by you</span>}{exercise.archived && <span className="text-note font-medium">Archived</span>}</p>
      </header>
      <ExerciseVisual id={exercise.id} name={exercise.name} media={exercise.media} primary={exercise.primary} secondary={exercise.secondary} className={`mx-auto my-4 aspect-square w-full max-w-sm ${exercise.mine ? "short:my-2 short:max-w-52" : ""}`} />
      {planned > 0 && !exercise.archived && <Link href={`/exercises/${exercise.id}/add`} className="pill press">Add to my plan</Link>}

      <section className="card mt-6 grid gap-4 p-6">
        <h2 className="text-title">How to do it</h2>
        <p>{exercise.instructions}</p>
        <div>
          <h3 className="font-semibold tracking-normal">Avoid</h3>
          <ul className="mt-1.5 grid gap-1.5 text-mute">{exercise.mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}</ul>
        </div>
      </section>

      <dl className="mt-7 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 px-1.5">
        <dt className="text-mute">Works</dt><dd className="font-medium">{muscleList(exercise.primary)}</dd>
        {exercise.secondary.length > 0 && <><dt className="text-mute">Helps</dt><dd>{muscleList(exercise.secondary)}</dd></>}
        <dt className="text-mute">Usual sets</dt><dd>{exercise.low === exercise.high ? exercise.low : `${exercise.low} to ${exercise.high}`} {exercise.timed ? "seconds" : "reps"}{exercise.perSide ? " each side" : ""}</dd>
        <dt className="text-mute">You need</dt><dd>{exercise.needs.length ? exercise.needs.map(need).join(", ") : "Nothing"}</dd>
        {exercise.joints.length > 0 && <><dt className="text-mute">Loads your</dt><dd>{sentence(exercise.joints.map((joint) => JOINTS[joint].toLowerCase()).join(", "))}</dd></>}
        {exercise.aliases.length > 0 && <><dt className="text-mute">Also called</dt><dd>{sentence(exercise.aliases.join(", "))}</dd></>}
      </dl>

      <details className="group mt-6 px-1.5">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">Why this difficulty<Icon name="back" className="size-4 -rotate-90 transition-transform group-open:rotate-90" /></summary>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 pb-2">
          {(Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map((part) => <div key={part} className="contents"><dt className="text-mute">{LEVELS[part].name}</dt><dd>{LEVELS[part].steps[exercise[part]]}</dd></div>)}
        </dl>
        <p className="text-note text-mute">This is how demanding the movement is with the lightest sensible weight, not how much you lift.</p>
      </details>

      {(easier || harder) && (
        <section className="mt-7">
          <h2 className="px-1.5 text-title">Easier and harder</h2>
          <ul className="card mt-3 px-5">
            {([["Easier", easier], ["Harder", harder]] as const).map(([label, item]) => item && (
              <li key={label} className="border-b border-hair last:border-0">
                <Link href={`/exercises/${item.id}`} className="press flex items-center gap-4 py-3">
                  <ExerciseThumb media={item.media} primary={item.primary} />
                  <span><span className="block text-note text-mute">{label}</span><span className="block font-semibold leading-snug">{item.name}</span><DifficultyBadge tier={item.tier} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {exercise.mine && <OwnTools id={exercise.id} archived={exercise.archived} hasMedia={exercise.media.length > 0} />}
      {(!own || easier || harder) && <AnatomyCredit className="mt-8 px-1.5" />}
    </>
  );
}
