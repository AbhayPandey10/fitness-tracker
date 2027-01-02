import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackHeader } from "@/components/back-header";
import { Icon } from "@/components/icons";
import { getExercise } from "@/features/exercises/queries";
import { LineChart } from "@/features/progress/line-chart";
import { getExerciseHistory } from "@/features/progress/queries";
import { RecordList } from "@/features/progress/record-list";
import { measureText, measureValue, numbersText } from "@/features/progress/text";
import type { Measure } from "@/features/progress/types";
import { formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";
import { toShown, unitName } from "@/lib/units";

export const metadata: Metadata = { title: "Exercise history" };
const LEAST: Record<Measure, number> = { oneRepMax: 5, load: 5, help: 5, reps: 5, hold: 15 };

export default async function HistoryPage({ params, searchParams }: PageProps<"/exercises/[id]/history">) {
  const { id: userId, profile: { units } } = await requireUser();
  const exercise = await getExercise(userId, (await params).id);
  if (!exercise) notFound();
  const { from } = await searchParams;
  const back = from === "progress" ? { href: "/progress", label: "Back to Progress" } as const : from === "records" ? { href: "/progress/records", label: "Back to records" } as const : null;
  const history = await getExerciseHistory(userId, exercise.id);
  const heavy = history && ["oneRepMax", "load", "help"].includes(history.measure);
  const points = [...(history?.points ?? [])].sort((a, b) => a.day.localeCompare(b.day));
  // The chart needs one point a day, and two workouts on one day keep the better one.
  const daily = [...new Map([...points].sort((a, b) => (history!.measure === "help" ? b.value - a.value : a.value - b.value)).map((point) => [point.day, point])).values()].sort((a, b) => a.day.localeCompare(b.day));
  return (
    <>
      <BackHeader {...(back ?? { href: `/exercises/${exercise.id}` as Route, label: "Back to the exercise" })} title={exercise.name} />
      {history && points.length ? (
        <>
          <section className="card p-5 pt-6">
            <h2 className="text-title">{measureText[history.measure].title}</h2>
            <div className="mt-3">
              <LineChart label={measureText[history.measure].title} least={LEAST[history.measure] * (heavy && units === "IMPERIAL" ? 2 : 1)} gap={28}
                points={daily.map(({ day, value, best }) => ({ day, value: heavy ? toShown(value, units) : value, text: measureValue(history.measure, value, units), ...(history.measure !== "reps" && history.measure !== "hold" && { more: numbersText(best, exercise.timed, units) }) }))} />
            </div>
            <p className="mt-4 text-note text-mute">{measureText[history.measure].note}{heavy ? ` In ${unitName(units)}.` : ""}</p>
          </section>
          {history.records.length > 0 && <section className="mt-8 px-1.5"><h2 className="text-title">Records</h2><RecordList records={history.records} units={units} year /></section>}
          <section className="mt-8 px-1.5">
            <h2 className="text-title">Every time</h2>
            <ul className="mt-1">
              {[...points].reverse().map(({ workoutId, day, best, sets }) => (
                <li key={workoutId} className="border-b border-hair last:border-0"><Link href={`/log/${workoutId}`} className="press flex min-h-16 items-center gap-4 py-2.5"><span className="grow"><span className="block font-semibold tabular-nums">{numbersText(best, exercise.timed, units)}{exercise.perSide ? " each side" : ""}</span><span className="block text-note text-mute">{formatDay(day, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}, {sets} {sets === 1 ? "set" : "sets"}</span></span><Icon name="back" className="size-5 shrink-0 rotate-180 text-mute" /></Link></li>
              ))}
            </ul>
          </section>
        </>
      ) : <p className="px-1.5 text-mute">Nothing logged with this exercise yet. After a workout with it, your numbers and records appear here.</p>}
    </>
  );
}
