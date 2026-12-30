import { useId } from "react";

type Props = Omit<React.ComponentProps<"input">, "id"> & { label: string; hint?: string; error?: string };

export function Field({ label, hint, error, ...input }: Props) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <input id={id} className="field" aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...input} />
      {note && <p id={`${id}-note`} className={`text-note ${error ? "text-danger" : "text-mute"}`}>{note}</p>}
    </div>
  );
}
