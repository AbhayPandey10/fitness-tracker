import { Count } from "./count";

/** Energy, protein and time, with the unit always beside the number. Very large text moves them onto more lines. */
export function Facts({ kcal, protein, minutes }: { kcal: number; protein: number; minutes?: number }) {
  const facts = [
    { label: "kcal", value: <Count value={kcal} /> },
    { label: "protein", value: <><Count value={protein} /> g</> },
    ...(minutes === undefined ? [] : [{ label: minutes === 1 ? "minute" : "minutes", value: minutes }]),
  ];
  return (
    // The first line of every row sits just outside, where it is cut off, so lines only show between facts.
    <div className="overflow-hidden">
      <dl className="-ml-[0.9375rem] grid grid-cols-[repeat(auto-fit,minmax(min(5rem,100%),1fr))] gap-y-3">
        {facts.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse justify-end border-l border-hair pl-3.5">
            <dt className="text-note text-mute short:leading-tight">{label}</dt>
            <dd className="whitespace-nowrap text-[1.625rem] font-semibold leading-tight tracking-[-0.045em] short:text-[1.375rem]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
