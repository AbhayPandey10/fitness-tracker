import { Count } from "./count";

/** Energy, protein and time, with the unit always beside the number. */
export function Facts({ kcal, protein, minutes }: { kcal: number; protein: number; minutes?: number }) {
  const facts = [
    { label: "kcal", value: <Count value={kcal} /> },
    { label: "protein", value: <><Count value={protein} /> g</> },
    ...(minutes === undefined ? [] : [{ label: minutes === 1 ? "minute" : "minutes", value: minutes }]),
  ];
  return (
    <dl className="grid auto-cols-fr grid-flow-col">
      {facts.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse justify-end border-l border-hair pl-3.5 first:border-0 first:pl-0">
          <dt className="text-note text-mute">{label}</dt>
          <dd className="whitespace-nowrap text-[1.625rem] font-semibold leading-tight tracking-[-0.045em]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
