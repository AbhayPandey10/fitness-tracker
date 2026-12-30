import Link from "next/link";
import { formatDay } from "@/lib/days";
import type { PlanView } from "./queries";

/** One workout in a week list: the date leads, because that is what people look for. */
export function WorkoutRow({ workout, today }: { workout: PlanView["workouts"][number]; today: string }) {
  const isToday = workout.day === today;
  return (
    <Link href={`/plan/${workout.id}`} className="press flex items-center gap-4 border-b border-hair py-4 last:border-0">
      <span className={`grid size-13 shrink-0 content-center justify-items-center rounded-full leading-none ${isToday ? "bg-action text-on-action" : "bg-well"}`}>
        <span className="text-[0.75rem]">{formatDay(workout.day, { weekday: "short" })}</span>
        <span className="mt-0.5 text-lg font-semibold tabular-nums">{Number(workout.day.slice(8))}</span>
      </span>
      <span className="min-w-0 grow">
        <span className="block font-semibold leading-snug">{workout.title}</span>
        <span className="mt-0.5 block text-note text-mute">{isToday ? "Today, " : ""}{workout.minutes} min, {workout.names.length} exercises{workout.location === "gym" ? ", gym" : ""}</span>
      </span>
    </Link>
  );
}
