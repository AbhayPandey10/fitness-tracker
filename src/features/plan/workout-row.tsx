import Link from "next/link";
import { Icon } from "@/components/icons";
import { statusText } from "@/features/workout/log-row";
import type { Status } from "@/features/workout/types";
import { formatDay } from "@/lib/days";
import type { PlanView } from "./queries";

/** One workout in a week list: the date leads, because that is what people look for. With very large text it moves above the title. */
export function WorkoutRow({ workout, today, status }: { workout: PlanView["workouts"][number]; today: string; status?: Status }) {
  const isToday = workout.day === today;
  return (
    <Link href={`/plan/${workout.key}`} className="press flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hair py-4 last:border-0">
      <span className={`grid size-13 shrink-0 content-center justify-items-center rounded-full leading-none ${isToday ? "bg-action text-on-action" : "bg-well"}`}>
        <span className="text-[0.75rem]">{formatDay(workout.day, { weekday: "short" })}</span>
        <span className="mt-0.5 text-lg font-semibold tabular-nums">{Number(workout.day.slice(8))}</span>
      </span>
      <span className="min-w-0 flex-1 basis-32">
        <span className="block font-semibold leading-snug">{workout.title}</span>
        <span className="mt-0.5 block text-note text-mute">{status ? statusText[status] : <>{isToday ? "Today, " : workout.day < today ? "Missed, " : ""}{workout.minutes} min, {workout.names.length} exercises{workout.location === "gym" ? ", gym" : ""}</>}</span>
      </span>
      {(status === "completed" || status === "partial") && <Icon name="check" className="size-5 shrink-0" />}
    </Link>
  );
}
