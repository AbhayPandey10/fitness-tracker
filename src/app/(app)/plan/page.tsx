import type { Metadata } from "next";
import Link from "next/link";
import { Swap } from "@/components/collapse";
import { AnatomyCredit } from "@/components/credit";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { weekNumber } from "@/features/plan/format";
import { getPlan } from "@/features/plan/queries";
import { SetupCard } from "@/features/plan/setup-card";
import { WeekChart } from "@/features/plan/week-chart";
import { WorkoutRow } from "@/features/plan/workout-row";
import { UndoChange } from "@/features/plan/undo-change";
import { logsByKey } from "@/features/workout/server";
import { addDays, dayIn, formatDay } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({ searchParams }: PageProps<"/plan">) {
  const { id, name, profile } = await requireUser();
  const initial = name.charAt(0).toUpperCase();
  const plan = await getPlan(id);
  if (!plan) {
    const started = (await db().onboardingDraft.count({ where: { userId: id } })) > 0;
    return <><PageHeader title="Plan" initial={initial} /><SetupCard started={started} /><AnatomyCredit className="mt-6 px-1.5" /></>;
  }
  const today = dayIn(profile.timeZone);
  const logs = await logsByKey(id);
  const asked = Number((await searchParams).week);
  const week = Number.isInteger(asked) && asked >= 1 && asked <= plan.weeks.length ? asked : weekNumber(plan.startsOn, today, plan.weeks.length);
  const phase = plan.phases.find((item) => week <= item.lastWeek)!;
  const from = addDays(plan.startsOn, (week - 1) * 7);
  const workouts = plan.workouts.filter((workout) => workout.week === week);
  const step = (to: number, label: string, flip = "") =>
    to >= 1 && to <= plan.weeks.length ? (
      <Link href={{ pathname: "/plan", query: { week: to } }} scroll={false} aria-label={label} className="press grid size-11 place-items-center rounded-full bg-well"><Icon name="back" className={`size-5 ${flip}`} /></Link>
    ) : <span className="size-11" />;
  return (
    <>
      <PageHeader title="Plan" note={`${plan.weeks.length} weeks from ${formatDay(plan.startsOn, { day: "numeric", month: "long" })}`} initial={initial} />
      <div className="px-1.5"><WeekChart plan={plan} selected={week} /></div>
      {plan.number > 1 && <UndoChange reason={plan.reason} />}
      <section className="card mt-6 px-5 pb-2 pt-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-title">Week {week}{plan.weeks[week - 1]!.recovery ? ", recovery" : ""}</h2>
            <p className="mt-1 text-note text-mute">{formatDay(from, { day: "numeric", month: "short" })} to {formatDay(addDays(from, 6), { day: "numeric", month: "short" })}</p>
          </div>
          <div className="flex gap-2">{step(week - 1, "Previous week")}{step(week + 1, "Next week", "rotate-180")}</div>
        </div>
        <p className="mt-3 text-note text-mute">{plan.weeks[week - 1]!.recovery ? "Half the sets and easier effort, so your body can catch up. Don't skip it." : phase.aim}</p>
        <Swap as="div" id={week} className="mt-1">{workouts.map((workout) => <WorkoutRow key={workout.key} workout={workout} today={today} status={logs.get(workout.key)?.status} />)}</Swap>
      </section>
      <section className="mt-8 px-1.5">
        <h2 className="text-title">Why this suits you</h2>
        <ul className="mt-3 grid gap-3 text-mute">{plan.summary.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        {plan.summary.notes.map((note) => <p key={note} className="mt-3 border-l-2 border-ink pl-4">{note}</p>)}
        <div className="mt-6 flex flex-wrap gap-2.5"><Link href="/exercises" className="pill-quiet press bg-card shadow-float">All exercises</Link><Link href="/onboarding" className="pill-quiet press bg-card shadow-float">Change my answers</Link></div>
      </section>
    </>
  );
}
