import Link from "next/link";
import { formatDay } from "@/lib/days";
import type { LogLine } from "./server";
import type { Status } from "./types";

export const statusText: Record<Status, string> = { active: "In progress", completed: "Completed", partial: "Partly done", skipped: "Skipped" };

export function LogRow({ log }: { log: LogLine }) {
  const detail = log.status === "skipped" ? "Skipped" : [`${log.sets} ${log.sets === 1 ? "set" : "sets"}`, log.minutes && `${log.minutes} min`, log.status !== "completed" && statusText[log.status].toLowerCase()].filter(Boolean).join(", ");
  return (
    <Link href={`/log/${log.id}`} className="press flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hair py-4 last:border-0">
      <span className="grid size-13 shrink-0 content-center justify-items-center rounded-full bg-well leading-none">
        <span className="text-[0.75rem]">{formatDay(log.day, { month: "short" })}</span>
        <span className="mt-0.5 text-lg font-semibold tabular-nums">{Number(log.day.slice(8))}</span>
      </span>
      <span className="min-w-min flex-1"><span className="block font-semibold leading-snug">{log.title}</span><span className="mt-0.5 block text-note text-mute">{detail}</span></span>
    </Link>
  );
}
