import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { NewRecords } from "@/features/progress/new-records";
import { getWorkoutResult } from "@/features/progress/queries";
import { SetChecks } from "@/features/progress/set-checks";
import { LogEditor } from "@/features/workout/log-editor";
import { statusText } from "@/features/workout/log-row";
import { getLog } from "@/features/workout/server";
import { dayIn, formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Logged workout" };

export default async function LogPage({ params }: PageProps<"/log/[id]">) {
  const { id, profile } = await requireUser();
  const log = await getLog(id, (await params).id);
  if (!log) notFound();
  const result = await getWorkoutResult({ id, units: profile.units, today: dayIn(profile.timeZone) }, log.id);
  return (
    <>
      <header className="pb-5 pt-3">
        <Link href="/progress" aria-label="Back to Progress" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 px-1.5 text-heading">{log.title}</h1>
        <p className="mt-2 px-1.5 text-mute">{formatDay(log.day, { weekday: "long", day: "numeric", month: "long" })}. {statusText[log.status]}.</p>
      </header>
      {result && <SetChecks checks={result.checks} units={profile.units} />}
      <LogEditor owner={id} start={log} units={profile.units} />
      {result && result.records.length > 0 && <section className="mt-8"><h2 className="mb-3 px-1.5 text-title">Records from this workout</h2><NewRecords records={result.records} units={profile.units} /></section>}
    </>
  );
}
