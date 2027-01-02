import type { Units } from "@/lib/units";
import { beforeText, recordText } from "./text";
import type { PersonalRecord } from "./types";

/** What was beaten. Each bar is as long as the earlier best, then grows to the new one, so the celebration is the gain itself. */
export function NewRecords({ records, units, grow = false }: { records: PersonalRecord[]; units: Units; grow?: boolean }) {
  return (
    <ul className="card px-5">
      {records.map((record) => {
        const { value, what } = recordText(record, units);
        const gain = record.before !== null && record.before > 0 && !record.help && record.before < record.value;
        return (
          <li key={`${record.exerciseId}-${record.kind}`} className="border-b border-hair py-4 last:border-0">
            <p className="font-semibold leading-snug">{record.name}</p>
            <p className="mt-1 text-[2rem] font-semibold leading-tight tracking-[-0.05em] tabular-nums">{value}</p>
            {gain && <span aria-hidden="true" className={`gain my-2 ${grow ? "gain-grow" : ""}`} style={{ "--was": `${(record.before! / record.value) * 100}%` } as React.CSSProperties} />}
            <p className="mt-0.5 text-note text-mute">{[what, beforeText(record, units)].filter(Boolean).join(". ")}</p>
          </li>
        );
      })}
    </ul>
  );
}
