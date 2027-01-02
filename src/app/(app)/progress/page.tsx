import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Details } from "@/components/details";
import { EmptyState } from "@/components/empty-state";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { getPlan } from "@/features/plan/queries";
import { paceText, weightPoints } from "@/features/progress/body-text";
import { Calendar } from "@/features/progress/month-calendar";
import { LineChart } from "@/features/progress/line-chart";
import { monthOf, shiftMonth } from "@/features/progress/month-grid";
import { MuscleWeeks } from "@/features/progress/muscle-weeks";
import { getBody, getChecks, getMonth, getPhotos, getRecords, getWeek, getWeeklySets } from "@/features/progress/queries";
import { RankTeaser, RankTeaserWaiting } from "@/features/ranks/rank-teaser";
import { RecordList } from "@/features/progress/record-list";
import { SetChecks } from "@/features/progress/set-checks";
import { WeekHero } from "@/features/progress/week-hero";
import { LogRow } from "@/features/workout/log-row";
import { listLogs } from "@/features/workout/server";
import { addDays, dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Progress" };
const FEW = 4;

/** In the order people look: this week, the month, what got better, where the work went, the body, and then the whole list. */
export default async function Progress() {
  const user = await requireUser();
  const { id, name, profile } = user;
  const today = dayIn(profile.timeZone), month = monthOf(today), units = profile.units;
  const [plan, oldest, logs, checks, week, weeks, records, body, photos, ...months] = await Promise.all([
    getPlan(id), db().workoutLog.findFirst({ where: { userId: id }, orderBy: { day: "asc" }, select: { day: true } }), listLogs(id), getChecks(id), getWeek(id, today), getWeeklySets(id, today), getRecords(id, FEW + 1), getBody(id, today), getPhotos(id, today),
    ...[-1, 0, 1].map((by) => getMonth(id, shiftMonth(month, by), today)),
  ]);
  const begun = [month, oldest && monthOf(oldest.day.toISOString()), plan && monthOf(plan.startsOn)].filter((text) => !!text).sort()[0]!;
  const ends = [month, plan && monthOf(plan.workouts.at(-1)?.day ?? today)].filter((text) => !!text).sort().at(-1)!;
  // Weeks before the first workout would only be a row of zeros.
  const first = oldest?.day.toISOString().slice(0, 10) ?? today;
  const trained = weeks.filter(({ start }, index) => index === weeks.length - 1 || addDays(start, 6) >= first);
  const weight = weightPoints(body, units);
  const recent = weight.filter(({ day }) => day >= addDays(today, -90));
  const pace = paceText(body, units);
  return (
    <>
      <PageHeader title="Progress" initial={name.charAt(0).toUpperCase()} />
      <SetChecks checks={checks} units={units} />
      {plan || logs.length ? (
        <>
          <WeekHero week={week} />
          <div className="mt-9"><Calendar today={today} months={months} first={begun} last={ends} /></div>
          <section aria-labelledby="records" className="mt-10">
            <h2 id="records" className="px-1.5 text-title">Records</h2>
            {records.length ? (
              <div className="card mt-3 px-5 py-1">
                <RecordList records={records.slice(0, FEW)} units={units} from="progress" />
                {records.length > FEW && <Link href="/progress/records" className="press flex min-h-14 items-center justify-between border-t border-hair font-semibold">All records<Icon name="back" className="size-5 rotate-180 text-mute" /></Link>}
              </div>
            ) : <p className="mt-2 px-1.5 text-mute">Your first workout with an exercise sets the starting point. Whatever you beat after that shows up here.</p>}
          </section>
          <Suspense fallback={<RankTeaserWaiting />}><RankTeaser user={user} /></Suspense>
          <section className="mt-10 px-1.5">
            <h2 className="mb-4 text-title">Sets for each muscle</h2>
            <MuscleWeeks weeks={trained} />
          </section>
        </>
      ) : <EmptyState title="Nothing here yet">Set up your plan from Today. Your weeks, records and sets for each muscle build up here from the workouts you finish.</EmptyState>}
      <section className="card mt-10 p-5 pt-6">
        <h2 className="text-title">Body weight</h2>
        {weight.length ? <div className="mt-3"><LineChart points={recent.length ? recent : weight} label="Body weight" least={units === "IMPERIAL" ? 6 : 3} gap={21} />{pace && <p className="mt-4 text-pretty">{pace}</p>}</div> : <p className="mt-2 text-mute">Log it a few mornings a week to see the trend.</p>}
        <div className="mt-4 border-t border-hair">
          <Link href="/progress/body" className="press flex min-h-14 items-center justify-between font-semibold">Weight and waist<Icon name="back" className="size-5 rotate-180 text-mute" /></Link>
          {photos.allowed && <Link href="/progress/photos" className="press flex min-h-14 items-center justify-between border-t border-hair font-semibold"><span>Progress photos<span className="block text-note font-normal text-mute">{photos.photos.length ? `${photos.photos.length} ${photos.photos.length === 1 ? "photo" : "photos"}, only for you` : "Private, only for you"}</span></span><Icon name="back" className="size-5 rotate-180 text-mute" /></Link>}
        </div>
      </section>
      {logs.length > 0 && (
        <section className="mt-10 px-1.5">
          <h2 className="text-title">Workouts</h2>
          <div className="mt-1">{logs.slice(0, FEW).map((log) => <LogRow key={log.id} log={log} />)}</div>
          {logs.length > FEW && <Details summaryClass="min-h-14 gap-2 font-semibold" summary={<>Earlier workouts<Icon name="back" className="turn size-4 -rotate-90" /></>}>{logs.slice(FEW).map((log) => <LogRow key={log.id} log={log} />)}</Details>}
        </section>
      )}
    </>
  );
}
