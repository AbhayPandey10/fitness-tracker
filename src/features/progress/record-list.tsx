import Link from "next/link";
import { formatDay } from "@/lib/days";
import type { Units } from "@/lib/units";
import { recordText } from "./text";
import type { DatedRecord } from "./types";

/** Records like a scoreboard: the exercise on the left, its best number on the right. With large text the number moves below. */
export function RecordList({ records, units, year = false, from }: { records: DatedRecord[]; units: Units; year?: boolean; /** Links each record to its history, which then leads back here. Without it nothing is linked. */ from?: "progress" | "records" }) {
  return (
    <ul>
      {records.map((record) => {
        const { value, what } = recordText(record, units);
        const day = formatDay(record.day, { day: "numeric", month: year ? "short" : "long", ...(year && { year: "numeric" }) });
        const inside = (
          <>
            <span className="grow basis-36">{from ? <><span className="block font-semibold leading-snug">{record.name}</span><span className="mt-0.5 block text-note text-mute">{what}. {day}</span></> : <><span className="block font-semibold leading-snug">{what}</span><span className="mt-0.5 block text-note text-mute">{day}</span></>}</span>
            <span className="shrink-0 whitespace-nowrap text-[1.5rem] font-semibold leading-tight tracking-[-0.045em] tabular-nums">{value}</span>
          </>
        );
        const row = "flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 py-3";
        return <li key={`${record.exerciseId}-${record.kind}`} className="border-b border-hair last:border-0">{from ? <Link href={`/exercises/${record.exerciseId}/history?from=${from}`} className={`press ${row}`}>{inside}</Link> : <div className={row}>{inside}</div>}</li>;
      })}
    </ul>
  );
}
