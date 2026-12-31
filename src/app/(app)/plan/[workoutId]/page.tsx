import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnatomyCredit } from "@/components/credit";
import { Icon } from "@/components/icons";
import { muscleList } from "@/features/exercises/catalog";
import { ExerciseThumb } from "@/features/exercises/exercise-thumb";
import { DifficultyBadge } from "@/features/exercises/tier-badge";
import { effortText, formatDose, restText } from "@/features/plan/format";
import { freeDays, getWorkout } from "@/features/plan/queries";
import { Reschedule } from "@/features/plan/reschedule";
import { logsByKey } from "@/features/workout/server";
import { dayIn, formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Workout" };

export default async function WorkoutPage({ params }: PageProps<"/plan/[workoutId]">) {
  const { id, profile } = await requireUser();
  const workout = await getWorkout(id, (await params).workoutId);
  if (!workout) notFound();
  const today = dayIn(profile.timeZone);
  const [log, free] = [(await logsByKey(id)).get(workout.key), await freeDays(id, today)];
  return (
    <>
      <header className="pb-5 pt-3">
        <Link href={{ pathname: "/plan", query: { week: workout.week } }} aria-label="Back to the plan" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 px-1.5 text-heading">{workout.title}</h1>
        <p className="mt-2 px-1.5 text-mute">{formatDay(workout.day, { weekday: "long", day: "numeric", month: "long" })}. About {workout.minutes} minutes{workout.location === "gym" ? " at the gym" : ""}, with a 5 minute warm-up.</p>
        {workout.recovery && <p className="mt-3 border-l-2 border-ink pl-4">Recovery week: fewer sets and easier effort on purpose.</p>}
      </header>
      <div className="mb-5">
        {log && log.status !== "skipped" && log.status !== "active" ? <Link href={`/log/${log.id}`} className="pill press">See what you did</Link>
          : log?.status !== "skipped" && <Link href={`/workout?key=${workout.key}`} className="pill press">{log ? "Continue workout" : workout.day === today ? "Start workout" : "Do it today"}</Link>}
        {(!log || log.status === "skipped") && <Reschedule workoutKey={workout.key} days={free} today={today} skipped={log?.status === "skipped"} />}
      </div>
      <ol className="card px-5">
        {workout.exercises.map((item) => {
          const { exercise } = item;
          const dose = formatDose(item);
          return (
            <li key={item.id} className="border-b border-hair last:border-0">
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 py-4 [&::-webkit-details-marker]:hidden">
                  <ExerciseThumb media={exercise.media[0]} primary={exercise.primary} />
                  <span className="min-w-0 grow">
                    <span className="block font-semibold leading-snug">{exercise.name}</span>
                    <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5"><span className="whitespace-nowrap text-xl font-semibold tabular-nums tracking-tight">{dose.amount}</span> <span className="whitespace-nowrap text-note text-mute">{dose.unit}</span></span>
                    <span className="mt-1 block"><DifficultyBadge tier={exercise.tier} /></span>
                  </span>
                  <Icon name="back" className="size-4 shrink-0 -rotate-90 text-mute transition-transform group-open:rotate-90" />
                </summary>
                <div className="grid gap-3 pb-5">
                  <p>{exercise.instructions}</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-note">
                    <dt className="text-mute">Works</dt><dd>{muscleList(exercise.primary)}</dd>
                    {exercise.secondary.length > 0 && <><dt className="text-mute">Helps</dt><dd>{muscleList(exercise.secondary)}</dd></>}
                    <dt className="text-mute">Rest</dt><dd>{restText(item.restSec)}</dd>
                    <dt className="text-mute">Effort</dt><dd>{exercise.timed ? "Stop before your form slips" : effortText(item.inReserve)}</dd>
                    <dt className="text-mute">Avoid</dt><dd>{exercise.mistakes.join(". ")}</dd>
                  </dl>
                  <Link href={`/exercises/${exercise.id}`} className="press inline-flex min-h-11 items-center justify-self-start font-semibold underline underline-offset-4">More about this exercise</Link>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      <AnatomyCredit className="mt-6 px-1.5" />
    </>
  );
}
