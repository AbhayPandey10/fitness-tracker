import { GROUP_NAMES } from "@/features/exercises/catalog";
import type { GroupSets } from "./types";

/** Sets for each muscle in one week. The recess is as long as the plan, so a longer one means more work, and the filled part is what is done. */
export function MuscleRows({ rows, most }: { rows: GroupSets[]; /** The longest bar, the same for every week shown */ most: number }) {
  return (
    <dl className="grid gap-y-3.5">
      {rows.map(({ group, done, planned }) => (
        <div key={group} className="muscle-row">
          <dt className="font-medium leading-tight">{GROUP_NAMES[group]}</dt>
          <dd className="text-note leading-tight tabular-nums text-mute"><span className="font-semibold text-ink">{done}</span>{planned > 0 ? ` of ${planned}` : ""}<span className="sr-only"> sets</span></dd>
          <dd aria-hidden="true" className="muscle-track">
            {planned > 0 && <span className="muscle-plan" style={{ width: `${(planned / most) * 100}%` }} />}
            {done > 0 && <span className="muscle-done" style={{ width: `${(done / most) * 100}%` }} />}
            {/* Where the plan ended, when more was done. */}
            {planned > 0 && done > planned && <span className="muscle-mark" style={{ left: `${(planned / most) * 100}%` }} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}
