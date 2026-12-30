import { formatDay, weekOf, type Day } from "@/lib/days";

/** Monday to Sunday, with a dot under training days. */
export function WeekStrip({ today, training = [] }: { today: Day; training?: Day[] }) {
  return (
    <ol className="grid grid-cols-7 text-center text-sm text-mute">
      {weekOf(today).map((day) => {
        const current = day === today;
        const planned = training.includes(day);
        return (
          <li key={day} aria-current={current ? "date" : undefined} className={current ? "font-semibold text-ink" : ""}>
            <span className="sr-only">{formatDay(day, { weekday: "long" })}{planned ? ", training day" : ""}</span>
            <span aria-hidden="true">{formatDay(day, { weekday: "narrow" })}</span>
            <span className={`mx-auto mt-1 grid size-10 max-w-full place-items-center rounded-full text-base font-semibold ${current ? "bg-action text-on-action" : "text-ink"}`}>{Number(day.slice(8))}</span>
            <span aria-hidden="true" className={`mx-auto mt-1 block size-1.5 rounded-full ${planned ? "bg-ink" : ""}`} />
          </li>
        );
      })}
    </ol>
  );
}
