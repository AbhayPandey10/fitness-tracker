import { FieldError } from "./step-form";

type Option = { value: string | number; label: string; hint?: string };

export const optionsOf = (from: Record<string, { name: string; hint?: string }>): Option[] => Object.entries(from).map(([value, { name, hint }]) => ({ value, label: name, hint }));

export function Question({ title, hint, name, children, className = "" }: { title: string; hint?: string; name: string; children: React.ReactNode; className?: string }) {
  return (
    <fieldset className={className}>
      <legend className="text-title font-semibold tracking-[-0.03em]">{title}</legend>
      {hint && <p className="mt-1 text-note text-mute">{hint}</p>}
      <div className="mt-3">{children}</div>
      <FieldError name={name} />
    </fieldset>
  );
}

/** One choice from a few, as rows of a single card. */
export function Rows({ name, options, value }: { name: string; options: Option[]; value?: string | number }) {
  return (
    <div className="card overflow-hidden">
      {options.map((option) => (
        <label key={option.value} className="group flex min-h-15 cursor-pointer items-center gap-4 border-b border-hair px-5 py-3 last:border-0 has-focus-visible:outline-3 has-focus-visible:-outline-offset-4 has-focus-visible:outline-ink">
          <span className="grow">
            <span className="block font-medium group-has-checked:font-semibold">{option.label}</span>
            {option.hint && <span className="block text-note text-mute">{option.hint}</span>}
          </span>
          <input type="radio" name={name} value={option.value} defaultChecked={value === option.value} className="size-6 shrink-0 appearance-none rounded-full border-[1.5px] transition-[border-width,border-color] duration-(--quick) border-(--field-edge) outline-none checked:border-[7px] checked:border-action" />
        </label>
      ))}
    </div>
  );
}

/** Short options that wrap. Use `radio` when only one can be chosen. */
export function Chips({ name, options, values, radio = false }: { name: string; options: Option[]; values: readonly (string | number)[]; radio?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <label key={option.value} className="press relative inline-flex min-h-12 cursor-pointer items-center rounded-3xl bg-card px-4.5 font-medium shadow-float has-checked:bg-action has-checked:text-on-action has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
          <input type={radio ? "radio" : "checkbox"} name={name} value={option.value} defaultChecked={values.includes(option.value)} className="absolute inset-0 cursor-pointer appearance-none outline-none" />
          {option.label}
        </label>
      ))}
    </div>
  );
}

export function NumberInput({ label, name, unit, value, decimal = true, hint, showError = true }: { label: string; name: string; unit?: string; value?: number | null; decimal?: boolean; hint?: string; showError?: boolean }) {
  return (
    <div data-question>
      <label className="block">
        <span className="font-semibold">{label}</span>
        <span className="relative mt-2 block">
          <input name={name} inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" defaultValue={value ?? ""} className="field pr-14 text-xl font-medium tabular-nums" />
          {unit && <span className="pointer-events-none absolute inset-y-0 right-4.5 grid place-items-center text-mute">{unit}</span>}
        </span>
      </label>
      {hint && <p className="mt-2 text-note text-mute">{hint}</p>}
      {showError && <FieldError name={name} />}
    </div>
  );
}
