import type { Metadata } from "next";
import Link from "next/link";
import { AnatomyCredit } from "@/components/credit";
import { NewDay } from "@/components/new-day";
import { PageHeader } from "@/components/page-header";
import { WeekStrip } from "@/components/week-strip";
import { FoodCard } from "@/features/diet/food-card";
import { ExerciseFigure } from "@/features/exercises/exercise-thumb";
import { getPlan } from "@/features/plan/queries";
import { SetupCard } from "@/features/plan/setup-card";
import { WorkoutRow } from "@/features/plan/workout-row";
import { getWeek } from "@/features/progress/queries";
import { streakText } from "@/features/progress/text";
import { KeepReady } from "@/features/workout/keep-ready";
import { logsByKey } from "@/features/workout/server";
import { addDays, dayIn, formatDay } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Today" };

export default async function Today() {
  const { id, name, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  const [plan, logs, { streak }] = await Promise.all([getPlan(id), logsByKey(id), getWeek(id, today)]);
  const workouts = plan?.workouts ?? [];
  const status = (key: string) => logs.get(key)?.status;
  const finished = workouts.find((workout) => logs.get(workout.key)?.day === today && ["completed", "partial"].includes(status(workout.key) ?? ""));
  const next = workouts.find((workout) => status(workout.key) === "active") ?? workouts.find((workout) => workout.day >= today && !logs.has(workout.key));
  const training = next && (next.day === today || status(next.key) === "active");
  const missed = workouts.findLast((workout) => workout.day < today && workout.day >= addDays(today, -4) && !logs.has(workout.key));
  return (
    <>
      <NewDay day={today} timeZone={profile.timeZone} home="/today" />
      <PageHeader title={formatDay(today, { weekday: "long" })} note={[formatDay(today, { day: "numeric", month: "long" }), streakText(streak)].filter(Boolean).join(", ")} initial={name.charAt(0).toUpperCase()} />
      <WeekStrip today={today} training={workouts.map((workout) => workout.day)} done={[...logs.values()].filter((log) => ["completed", "partial"].includes(log.status)).map((log) => log.day)} />
      <div className="mt-4 grid gap-4">
        {finished && (
          <section className="card p-[min(1.5rem,7vw)]">
            <h2 className="text-title">{finished.title}, done</h2>
            <p className="mt-2 text-mute">Your numbers are saved for next time.</p>
            <Link href={`/log/${logs.get(finished.key)!.id}`} className="pill-quiet press mt-4">See what you did</Link>
          </section>
        )}
        {!plan ? <SetupCard started={(await db().onboardingDraft.count({ where: { userId: id } })) > 0} /> : !next ? (
          <section className="card p-[min(1.5rem,7vw)]"><h2 className="text-title">Plan complete</h2><p className="mt-2 text-mute">You reached the end of this plan. Check your answers and build the next one.</p><Link href="/onboarding" className="pill press mt-5">Build my next plan</Link></section>
        ) : finished ? (
          <section className="card px-[min(1.25rem,6vw)] pb-1 pt-5"><h2 className="text-title">Next up</h2><WorkoutRow workout={next} today={today} status={status(next.key)} /></section>
        ) : (
          <section className="card @container relative flex min-h-[27rem] flex-col overflow-hidden p-[min(1.375rem,7vw)] short:min-h-[21.75rem]">
            {/* A figure from this very workout, so the muscles shown are always the ones being trained. Very large text leaves no room for it. */}
            {next.figure && <ExerciseFigure name={next.figure.name} media={next.figure.media[0]!} className="absolute -right-10 top-12 @max-[13rem]:hidden w-[19rem] short:-right-8 short:top-10 short:w-[13.5rem]" />}
            <p className="relative text-note font-medium text-mute">{training ? `Week ${next.week}` : `Rest day. Next up ${formatDay(next.day, { weekday: "long" })}`}</p>
            <h2 className="relative mt-1.5 max-w-[8ch] text-[min(2.125rem,12vw)] leading-[0.98] short:text-[min(1.75rem,12vw)]">{next.title}</h2>
            <div className="relative mt-auto pt-6">
              <Link href={`/plan/${next.key}`} aria-label="See the exercises" className="press mb-3 block rounded-3xl bg-card p-3.5 shadow-float">
                <dl className="grid grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-y-2 text-center">
                  {[["minutes", next.minutes], ["exercises", next.names.length], ["sets", next.sets]].map(([label, value]) => <div key={label} className="flex flex-col-reverse"><dt className="text-[0.8125rem] text-mute">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
                </dl>
              </Link>
              {training ? <Link href={`/workout?key=${next.key}`} className="pill press">{status(next.key) === "active" ? "Continue workout" : "Start workout"}</Link> : <Link href={`/plan/${next.key}`} className="pill press">See workout</Link>}
            </div>
          </section>
        )}
        {plan && <FoodCard userId={id} today={today} />}
        {missed && missed.key !== next?.key && <section className="card px-[min(1.25rem,6vw)] pb-1 pt-5"><h2 className="text-title">Missed</h2><p className="mt-1 text-note text-mute">Move it to a free day, do it now, or skip it.</p><WorkoutRow workout={missed} today={today} /></section>}
      </div>
      <KeepReady owner={id} workoutKey={next?.key} />
      {(!plan || (next?.figure && !finished)) && <AnatomyCredit className="mt-6 px-1.5" />}
    </>
  );
}
