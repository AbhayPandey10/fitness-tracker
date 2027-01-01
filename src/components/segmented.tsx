"use client";
import { useEffect, useRef } from "react";
import { MOVE_MS, still } from "./collapse";

type Props<T extends string> = { legend: string; name: string; disabled?: boolean; options: readonly { value: T; label: string }[] } & (
  | { value: T; onChange: (value: T) => void }
  | { defaultValue: T }
);

/**
 * A short choice shown as one sliding control. Radio buttons underneath, so it works with a keyboard.
 * Pass `value` to control it, or `defaultValue` inside a form that reads its own fields.
 */
export function Segmented<T extends string>({ legend, name, options, disabled, ...state }: Props<T>) {
  const row = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLElement | null>(null);

  /** Every option has its own thumb. The new one starts where the old one is now, so wrapped rows and quick changes work too. */
  const slide = () => {
    const to = row.current?.querySelector<HTMLElement>("input:checked + span") ?? null;
    const from = last.current;
    last.current = to;
    if (!to || !from || to === from || still()) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    if (!b.width || !b.height) return;
    to.animate(
      [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transform: "none" }],
      { duration: MOVE_MS, easing: "cubic-bezier(0.3, 0.1, 0.1, 1)" },
    );
  };
  useEffect(slide);

  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div ref={row} onChange={slide} className="isolate flex flex-wrap rounded-[1.625rem] bg-well p-1 shadow-[inset_0_1px_3px_var(--shade-1)]">
        {options.map((option) => (
          <label key={option.value} className="shift relative grid min-h-11 min-w-max flex-1 place-items-center rounded-[1.375rem] px-2 text-mute has-checked:font-semibold has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-ink">
            <input type="radio" name={name} value={option.value} {...("value" in state ? { checked: state.value === option.value, onChange: () => state.onChange(option.value) } : { defaultChecked: state.defaultValue === option.value })} className="peer absolute inset-0 cursor-pointer appearance-none outline-none" />
            <span aria-hidden="true" className="invisible absolute inset-0 -z-1 origin-top-left rounded-[1.375rem] bg-raised shadow-float peer-checked:visible" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
