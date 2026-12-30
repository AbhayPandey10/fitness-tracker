import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { AddButtons } from "@/features/exercises/add-buttons";
import { GROUP_NAMES } from "@/features/exercises/catalog";
import { getExercise, planInputOf } from "@/features/exercises/queries";
import { isAllowed } from "@/features/plan/engine";
import { insertExercise, suggestPlace } from "@/features/plan/insert";
import { loadLibrary, readVersion } from "@/features/plan/save";
import { logsByKey } from "@/features/workout/server";
import { dayIn, formatDay } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Add to my plan" };
const sets = (value: number) => `${value}`.replace(".5", "½").replace(/^0½/, "½");

export default async function AddPage({ params, searchParams }: PageProps<"/exercises/[id]/add">) {
  const { id: userId, profile } = await requireUser();
  const exercise = await getExercise(userId, (await params).id);
  if (!exercise || exercise.archived) notFound();
  const today = dayIn(profile.timeZone);
  const [plan, input, library, logs] = await Promise.all([readVersion(db(), userId), planInputOf(userId, today), loadLibrary(db(), userId), logsByKey(userId)]);
  if (!plan || !input) notFound();
  const logged = new Set(logs.keys());
  const situation = { workouts: plan.workouts, library, input, logged };
  const upcoming = plan.workouts.filter((workout) => workout.day >= today && !logged.has(workout.key));
  // The next of each kind of workout, which is the coming week for most plans.
  const next = upcoming.filter((workout, index) => upcoming.findIndex((other) => other.title === workout.title && other.place === workout.place) === index);
  const options = next.filter((workout) => isAllowed(exercise, input, new Set(input.equipment[workout.place])) && !workout.exercises.some((item) => item.exerciseId === exercise.id));
  const back = <Link href={`/exercises/${exercise.id}`} aria-label="Back to the exercise" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>;
  const best = suggestPlace(situation, exercise.id, options, input.minutes);
  if (!best) {
    const why = next.length === 0 ? "There are no upcoming workouts in your plan." : next.every((workout) => workout.exercises.some((item) => item.exerciseId === exercise.id)) ? "It’s already in all your upcoming workouts."
      : exercise.joints.some((joint) => input.limitations.includes(joint)) ? "It loads something you asked to work around, so it stays out of your plan." : input.avoid.includes(exercise.id) ? "You asked to leave this exercise out of your plan." : "It needs equipment you haven’t listed.";
    return <header className="pt-3">{back}<h1 className="mt-2 px-1.5 text-heading">It doesn’t fit your plan</h1><p className="mt-3 px-1.5 text-mute">{why}</p><Link href="/onboarding" className="pill press mt-6">Change my answers</Link></header>;
  }

  const asked = await searchParams;
  const day = options.find((workout) => workout.key === asked.day) ?? options.find((workout) => workout.key === best.key)!;
  const usual = day.key === best.key ? best.replace : (suggestPlace(situation, exercise.id, [day], input.minutes)?.replace ?? null);
  const replace = asked.instead === "extra" ? null : (day.exercises.find((item) => item.exerciseId === asked.instead)?.exerciseId ?? usual);
  const choice = { exerciseId: exercise.id, key: day.key, replace };
  const [once, always] = [insertExercise(situation, { ...choice, rest: false })!, insertExercise(situation, { ...choice, rest: true })!];
  const nameOf = (id: string) => library.find((item) => item.id === id)?.name ?? "An archived exercise";
  const link = (key: string, instead?: string) => ({ pathname: `/exercises/${exercise.id}/add`, query: { day: key, ...(instead && { instead }) } }) as const;
  const row = "press relative flex min-h-14 items-center justify-between gap-4 py-3 aria-[current]:font-semibold";
  const tick = (on: boolean) => <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full ${on ? "bg-action text-on-action" : "border-[1.5px] border-(--field-edge)"}`}>{on && <Icon name="check" className="size-4" />}</span>;
  return (
    <>
      <header className="pt-3">
        {back}
        <h1 className="mt-2 px-1.5 text-heading">Add to my plan</h1>
        <p className="mt-2.5 px-1.5 text-mute">{exercise.name}</p>
      </header>
      <section className="mt-6">
        <h2 className="px-1.5 text-title">Which workout</h2>
        <ul className="card mt-3 px-5">
          {options.map((workout) => <li key={workout.key} className="border-b border-hair last:border-0"><Link href={link(workout.key)} replace scroll={false} aria-current={workout.key === day.key || undefined} className={row}><span>{workout.title}<span className="block text-note font-normal text-mute">{formatDay(workout.day, { weekday: "long", day: "numeric", month: "short" })}{workout.place === "gym" ? ", gym" : ""}, {workout.minutes} min</span></span>{tick(workout.key === day.key)}</Link></li>)}
        </ul>
      </section>
      <section className="mt-7">
        <h2 className="px-1.5 text-title">In place of</h2>
        <ul className="card mt-3 px-5">
          <li className="border-b border-hair last:border-0"><Link href={link(day.key, "extra")} replace scroll={false} aria-current={replace === null || undefined} className={row}>Nothing, add it as an extra{tick(replace === null)}</Link></li>
          {day.exercises.map((item) => <li key={item.exerciseId} className="border-b border-hair last:border-0"><Link href={link(day.key, item.exerciseId)} replace scroll={false} aria-current={replace === item.exerciseId || undefined} className={row}>{nameOf(item.exerciseId)}{tick(replace === item.exerciseId)}</Link></li>)}
        </ul>
      </section>
      <section className="mt-7 px-1.5" aria-live="polite">
        <h2 className="text-title">What changes</h2>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
          <dt className="text-mute">Workout length</dt><dd className="text-right font-medium">{once.minutes[0] === once.minutes[1] ? `${once.minutes[0]} min, no change` : `${once.minutes[0]} to ${once.minutes[1]} min`}</dd>
          {once.sets.map(({ group, from, to }) => <div key={group} className="contents"><dt className="text-mute">{GROUP_NAMES[group]} sets that week</dt><dd className="text-right font-medium">{sets(from)} to {sets(to)}</dd></div>)}
        </dl>
        {once.minutes[1] > input.minutes + 2 && <p className="mt-3 border-l-2 border-ink pl-4">That’s longer than the {input.minutes} minutes you asked for.</p>}
      </section>
      <AddButtons choice={choice} title={day.title} count={always.count} />
    </>
  );
}
