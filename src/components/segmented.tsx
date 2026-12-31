"use client";

type Props<T extends string> = { legend: string; name: string; disabled?: boolean; options: readonly { value: T; label: string }[] } & (
  | { value: T; onChange: (value: T) => void }
  | { defaultValue: T }
);

/**
 * A short choice shown as one sliding control. Radio buttons underneath, so it works with a keyboard.
 * Pass `value` to control it, or `defaultValue` inside a form that reads its own fields.
 */
export function Segmented<T extends string>({ legend, name, options, disabled, ...state }: Props<T>) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="flex flex-wrap rounded-[1.625rem] bg-well p-1 shadow-[inset_0_1px_3px_var(--shade-1)]">
        {options.map((option) => (
          <label key={option.value} className="relative grid min-h-11 min-w-max flex-1 place-items-center px-2 rounded-[1.375rem] text-mute has-checked:bg-raised has-checked:font-semibold has-checked:text-ink has-checked:shadow-float has-focus-visible:outline-3 has-focus-visible:outline-ink">
            <input type="radio" name={name} value={option.value} {...("value" in state ? { checked: state.value === option.value, onChange: () => state.onChange(option.value) } : { defaultChecked: state.defaultValue === option.value })} className="absolute inset-0 cursor-pointer appearance-none outline-none" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
