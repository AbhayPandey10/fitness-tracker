"use client";
import { Icon } from "@/components/icons";
import { portions, portionText } from "./format";

type Props = { least: number; most: number; step: number; text: string; value: number; onChange: (value: number) => void; disabled?: boolean };

/** Large minus and plus around the portion, in the same recess as the workout drums. */
export function Portion({ least, most, step, text, value, onChange, disabled }: Props) {
  const move = (by: number) => onChange(Math.round((value + by) * 100) / 100);
  const button = (by: number, name: string, off: boolean) => (
    <button type="button" onClick={() => move(by)} disabled={off || disabled} aria-label={name} className="press grid h-full min-h-[4.75rem] place-items-center disabled:opacity-30"><Icon name={by > 0 ? "plus" : "minus"} /></button>
  );
  return (
    <div role="group" aria-label="Portion" className="drum grid grid-cols-[3.5rem_1fr_3.5rem] items-center rounded-[1.625rem]">
      {button(-step, "Smaller portion", value - step < least - 0.001)}
      <p aria-live="polite" className="py-2.5 text-center">
        <span className="block text-title font-semibold tracking-[-0.03em]">{portions(value)}</span>
        <span className="mt-1 block text-balance text-sm leading-tight text-mute">{portionText(text, value) ?? `One is ${text}`}</span>
      </p>
      {button(step, "Larger portion", value + step > most + 0.001)}
    </div>
  );
}
