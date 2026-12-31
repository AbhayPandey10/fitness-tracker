import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AnatomyCredit } from "@/components/credit";
import { GROUP_NAMES, type MuscleGroup } from "@/features/exercises/catalog";
import { getPlan } from "@/features/plan/queries";
import { WeekChart } from "@/features/plan/week-chart";
import { formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your plan is ready" };

export default async function PlanReady() {
  const { id, name } = await requireUser();
  const plan = await getPlan(id);
  if (!plan) redirect("/onboarding");
  const { summary, workouts } = plan;
  const first = workouts[0];
  const middle = summary.weeklySets[1] ?? {};
  const top = (Object.entries(middle) as [MuscleGroup, number][]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <div>
      <section className="relative -mx-4 h-[25rem] overflow-hidden px-5">
        <div role="img" aria-label="Back view of a muscular figure with the back muscles in red" className="torso absolute left-1/2 top-6 w-[27rem] -translate-x-1/2" />
        <h1 className="absolute bottom-0 pb-3 text-display">{name}, it’s ready.</h1>
      </section>
      <p className="mt-4 px-1.5 text-mute">{workouts.length} workouts over {plan.weeks.length} weeks. It builds up in three phases, with an easier week after each of the first two.</p>
      <section className="mt-7 px-1.5"><h2 className="mb-4 text-title">Sets each week</h2><WeekChart plan={plan} grow /></section>
      <section className="mt-9 px-1.5">
        <h2 className="text-title">Where the work goes</h2>
        <p className="mt-1 text-note text-mute">Sets each week in the Build phase. Helping muscles count as half.</p>
        <dl className="mt-3">
          {top.map(([group, sets]) => (
            <div key={group} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 py-1.5">
              <dt>{GROUP_NAMES[group]}</dt>
              <dd aria-hidden="true" className="h-2.5"><span className="block h-full rounded-r bg-action" style={{ width: `${(sets / top[0]![1]) * 100}%` }} /></dd>
              <dd className="text-right font-semibold tabular-nums">{Math.round(sets)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="mt-9 px-1.5"><h2 className="text-title">Why it suits you</h2><ul className="mt-3 grid gap-3 text-mute">{summary.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></section>
      <section className="card mt-9 p-6">
        <h2 className="text-title">What to expect</h2>
        <dl className="mt-4 grid gap-4">{summary.timeline.map(({ when, what }) => <div key={when}><dt className="font-semibold">{when}</dt><dd className="mt-0.5 text-mute">{what}</dd></div>)}</dl>
      </section>
      {summary.notes.length > 0 && <section className="mt-9 px-1.5"><h2 className="text-title">Good to know</h2>{summary.notes.map((note) => <p key={note} className="mt-3 text-mute">{note}</p>)}</section>}
      {first && <Link href={`/plan/${first.key}`} className="pill press mt-9">See {formatDay(first.day, { weekday: "long" })}&apos;s workout</Link>}
      <Link href="/plan" className="press mt-2 grid min-h-13 place-items-center font-semibold">Browse the whole plan</Link>
      <p className="mt-6 px-1.5 text-xs text-mute">General fitness guidance, not medical advice.</p>
      <AnatomyCredit className="mt-1.5 px-1.5" />
    </div>
  );
}
