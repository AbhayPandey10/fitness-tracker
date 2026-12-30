import type { Metadata } from "next";
import Link from "next/link";
import { AnatomyCredit } from "@/components/credit";
import { PageHeader } from "@/components/page-header";
import { WeekStrip } from "@/components/week-strip";
import { ExerciseFigure } from "@/features/exercises/exercise-thumb";
import { getPlan } from "@/features/plan/queries";
import { SetupCard } from "@/features/plan/setup-card";
import { dayIn, formatDay } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Today" };

export default async function Today() {
  const { id, name, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  const plan = await getPlan(id);
  const next = plan?.workouts.find((workout) => workout.day >= today);
  const training = next?.day === today;
  return (
    <>
      <PageHeader title={formatDay(today, { weekday: "long" })} note={formatDay(today, { day: "numeric", month: "long" })} initial={name.charAt(0).toUpperCase()} />
      <WeekStrip today={today} training={plan?.workouts.map((workout) => workout.day)} />
      <div className="mt-4">
        {!plan ? <SetupCard started={(await db().onboardingDraft.count({ where: { userId: id } })) > 0} /> : !next ? (
          <section className="card p-6"><h2 className="text-title">Plan complete</h2><p className="mt-2 text-mute">You reached the end of this plan. Check your answers and build the next one.</p><Link href="/onboarding/you" className="pill press mt-5">Build my next plan</Link></section>
        ) : (
          <section className="card relative h-[27rem] overflow-hidden p-[1.375rem]">
            {/* A figure from this very workout, so the muscles shown are always the ones being trained. */}
            {next.figure && <ExerciseFigure name={next.figure.name} media={next.figure.media[0]!} className="absolute -right-10 top-12 w-[19rem]" />}
            <p className="relative text-note font-medium text-mute">{training ? `Week ${next.week}` : `Rest day. Next up ${formatDay(next.day, { weekday: "long" })}`}</p>
            <h2 className="relative mt-1.5 max-w-[8ch] text-[2.125rem] leading-[0.98]">{next.title}</h2>
            <div className="absolute inset-x-[1.375rem] bottom-[1.375rem]">
              <dl className="mb-3 grid grid-cols-3 rounded-3xl bg-card p-3.5 text-center shadow-float">
                {[["minutes", next.minutes], ["exercises", next.names.length], ["sets", next.sets]].map(([label, value]) => <div key={label} className="flex flex-col-reverse"><dt className="text-[0.8125rem] text-mute">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
              </dl>
              <Link href={`/plan/${next.id}`} className="pill press">See workout</Link>
            </div>
          </section>
        )}
      </div>
      <AnatomyCredit className="mt-6 px-1.5" />
    </>
  );
}
