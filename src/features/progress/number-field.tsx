import { readNumber } from "@/lib/number";

/** A typed number with its unit inside the field. Empty is null, and anything that is not a number is NaN. */
export function NumberField({ label, unit, value, onChange, autoFocus }: { label: string; unit: string; value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  return (
    <label className="block">
      <span className="font-semibold">{label}</span>
      <span className="relative mt-2 block">
        <input inputMode="decimal" autoComplete="off" autoFocus={autoFocus} value={value} onChange={(event) => onChange(event.target.value)} className="field pr-14 text-xl font-medium tabular-nums" />
        <span className="pointer-events-none absolute inset-y-0 right-4.5 grid place-items-center text-mute">{unit}</span>
      </span>
    </label>
  );
}
export const readField = (text: string) => readNumber(text);
