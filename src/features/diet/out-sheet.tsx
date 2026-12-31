"use client";
import { useState } from "react";
import { Field } from "@/components/field";
import { Segmented } from "@/components/segmented";
import { SubmitButton } from "@/components/submit-button";
import { readNumber } from "@/lib/number";
import { ateOut } from "./actions";
import { whole } from "./format";
import { Problem, useSave } from "./use-save";

const SIZES = [{ value: "light", label: "Light" }, { value: "normal", label: "Normal" }, { value: "large", label: "Large" }] as const;
type Size = (typeof SIZES)[number]["value"];
/** Of what was planned. Restaurant meals are often larger than a meal at home. */
const PART: Record<Size, number> = { light: 0.75, normal: 1.15, large: 1.6 };

/** A meal eaten out. The size is enough; a name and energy are there for people who know them. */
export function OutSheet({ day, slot, planned, onLogged }: { day: string; slot: { id: string; name: string }; planned: number; onLogged: (id: string | undefined, name: string) => void }) {
  const [size, setSize] = useState<Size>("normal");
  const [wrong, setWrong] = useState("");
  const { busy, error, save, clear } = useSave();
  const guess = Math.max(200, Math.round((planned * PART[size]) / 10) * 10);
  const submit = (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim() || undefined;
    const kcal = readNumber(String(form.get("kcal") ?? "")) ?? guess;
    if (!(kcal >= 0 && kcal <= 5000)) return setWrong("Enter 0 to 5,000");
    setWrong("");
    save(() => ateOut(slot.id, day, { name, kcal }), (id) => onLogged(id, name ?? "Ate out"));
  };
  return (
    <form onSubmit={submit} onChange={() => { setWrong(""); clear(); }} noValidate className="grid gap-5">
      <div>
        <Segmented legend="How big was it?" name="size" value={size} onChange={setSize} options={SIZES} />
        <p aria-live="polite" className="mt-3 text-pretty text-note text-mute">Counted as about {whole(guess)} kcal. A rough size is enough, and your next meals adjust to it.</p>
      </div>
      <div className="flex flex-wrap items-start gap-3 *:first:grow-[3] *:first:basis-32 *:last:grow *:last:basis-28">
        <Field label="What was it?" name="name" maxLength={80} autoComplete="off" placeholder="Optional" />
        <Field label="kcal, if known" name="kcal" inputMode="numeric" maxLength={5} autoComplete="off" error={wrong || undefined} />
      </div>
      <div>
        <SubmitButton busy={busy}>Log {slot.name.toLowerCase()}</SubmitButton>
        <Problem>{error}</Problem>
      </div>
    </form>
  );
}
