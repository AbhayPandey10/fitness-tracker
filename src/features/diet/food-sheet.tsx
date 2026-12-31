"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Field } from "@/components/field";
import { Icon } from "@/components/icons";
import { Segmented } from "@/components/segmented";
import { SubmitButton } from "@/components/submit-button";
import { readNumber } from "@/lib/number";
import { Drum } from "@/features/workout/drum";
import { Facts } from "./facts";
import { logFood, logQuick, searchFoods } from "./actions";
import { plural, scaled, whole } from "./format";
import { Problem, useSave } from "./use-save";
import type { FoundFood } from "./view";

type Props = { day: string; slot: { id: string; name: string }; onLogged: (id: string | undefined, name: string) => void };

/** Any food: find it, or type its numbers. */
export function FoodSheet({ day, slot, onLogged }: Props) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ text: string; foods: FoundFood[] | null }>({ text: "", foods: [] });
  const [food, setFood] = useState<FoundFood | null>(null);
  const [own, setOwn] = useState(false);
  const [tries, setTries] = useState(0);
  const id = useId();
  const asked = text.trim();
  useEffect(() => {
    if (asked.length < 2) return;
    let live = true;
    const answer = (foods: FoundFood[] | null) => { if (live) setFound({ text: asked, foods }); };
    const timer = setTimeout(() => searchFoods(asked).then(answer, () => answer(null)), 220);
    return () => { live = false; clearTimeout(timer); };
  }, [asked, tries]);

  if (food) return <Amount food={food} day={day} slot={slot} onBack={() => setFood(null)} onLogged={onLogged} />;
  if (own) return <Own name={asked} day={day} slot={slot} onBack={() => setOwn(false)} onLogged={onLogged} />;
  const shown = asked.length < 2 ? null : found;
  return (
    // A steady height, so the sheet doesn't jump under the keyboard as results change.
    <div className="min-h-[19rem]">
      <label htmlFor={id} className="sr-only">Search foods</label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-[4%] top-1/2 h-5 w-[min(1.25rem,10%)] -translate-y-1/2 text-mute" />
        <input id={id} autoFocus data-autofocus value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" autoCapitalize="none" enterKeyHint="search" placeholder="Such as banana or curd" maxLength={60} className="field pl-[min(3rem,16%)] placeholder:text-mute" />
      </div>
      <div aria-live="polite">
        {shown?.foods === null && <p className="mt-4 text-note text-danger">Couldn&apos;t search. Check your connection. <button type="button" onClick={() => setTries(tries + 1)} className="min-h-11 font-semibold underline underline-offset-4">Try again</button></p>}
        {shown?.foods?.length === 0 && shown.text === asked && <p className="mt-4 text-mute">No food called “{asked}”.</p>}
        {!!shown?.foods?.length && <p className="sr-only">{shown.foods.length === 1 ? "1 food" : `${shown.foods.length} foods`} found</p>}
      </div>
      {!!shown?.foods?.length && (
        <ul className="mt-2">
          {shown.foods.map((item) => (
            <li key={item.id} className="border-b border-hair last:border-0">
              <button type="button" onClick={() => setFood(item)} className="press flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 py-2.5 text-left">
                <span className="grow basis-32"><span className="block font-semibold leading-snug">{item.name}</span>{item.conflict && <span className="block text-note text-mute">{item.conflict}</span>}</span>
                <span className="shrink-0 text-note tabular-nums text-mute">{whole(item.per100.kcal)} kcal in 100 g</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => setOwn(true)} className="pill-quiet press mt-4 w-full">Type my own</button>
    </div>
  );
}

const Back = ({ onClick, children }: { onClick: () => void; children: string }) => <button type="button" onClick={onClick} className="press -ml-1 flex min-h-11 items-center gap-1 text-note font-medium text-mute"><Icon name="back" className="size-4" />{children}</button>;

function Amount({ food, day, slot, onBack, onLogged }: Props & { food: FoundFood; onBack: () => void }) {
  const piece = food.unitName && food.unitGrams ? { name: food.unitName, grams: food.unitGrams } : null;
  const [grams, setGrams] = useState<number | null>(piece ? Math.max(1, Math.round(piece.grams)) : 100);
  const { busy, error, save, clear } = useSave();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const change = (value: number | null) => { clear(); setGrams(value); };
  const amount = scaled(food.per100, (grams ?? 0) / 100);
  const count = piece && grams !== null ? Math.round((grams / piece.grams) * 10) / 10 : null;
  return (
    <div>
      <Back onClick={onBack}>Other foods</Back>
      <h3 ref={title} tabIndex={-1} className="mb-4 mt-1 text-title outline-none">{food.name}</h3>
      {food.conflict && <p role="note" className="mb-4 border-l-2 border-ink pl-4">{food.conflict.replace(/\.$/, "")}. You can still log it if you ate it.</p>}
      <Facts kcal={amount.kcal} protein={amount.protein} />
      <div className={`mt-4 grid gap-2.5 ${piece ? "grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))]" : ""}`}>
        {piece && <Drum label={plural(piece.name)} note={plural(piece.name)} decimal most={200} value={count} onChange={(value) => change(value === null ? null : Math.max(1, Math.round(value * piece.grams)))} step={(value, by) => Math.max(0.5, Math.round(((value ?? 0) + by * 0.5) * 2) / 2)} />}
        <Drum label="grams" note="grams" most={3000} value={grams} onChange={change} step={(value, by) => Math.max(5, Math.round(((value ?? 0) + by * 10) / 5) * 5)} />
      </div>
      <button type="button" disabled={busy || !grams} aria-busy={busy} onClick={() => save(() => logFood(slot.id, food.id, grams!, day), (id) => onLogged(id, food.name))} className="pill press mt-4 disabled:opacity-60">Add to {slot.name.toLowerCase()}</button>
      <Problem>{error}</Problem>
    </div>
  );
}

const PARTS = ["protein", "carbs", "fat", "fibre"] as const;

function Own({ name, day, slot, onBack, onLogged }: Props & { name: string; onBack: () => void }) {
  const { busy, error, save, clear } = useSave();
  const [by, setBy] = useState<"eaten" | "per100">("eaten");
  const [wrong, setWrong] = useState<Partial<Record<string, string>>>({});
  /** A message goes as soon as its own field is touched. */
  const touched = (event: React.SyntheticEvent<HTMLFormElement>) => {
    const { name: field } = event.target as unknown as HTMLInputElement;
    clear();
    setWrong((now) => (field === "by" ? {} : { ...now, [field]: undefined }));
  };
  // The browser holds the values, so a failed save keeps everything that was typed.
  const submit = (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => readNumber(String(form.get(key) ?? ""));
    const title = String(form.get("name") ?? "").trim();
    const [kcal, grams] = [read("kcal"), read("grams")];
    const most = by === "eaten" ? 5000 : 902;
    const problems: typeof wrong = {};
    if (!title) problems.name = "Give it a name";
    if (kcal === null || !(kcal >= 0 && kcal <= most)) problems.kcal = `Enter 0 to ${whole(most)}`;
    for (const key of PARTS) if (!((read(key) ?? 0) >= 0)) problems[key] = "Enter a number";
    if (by === "per100" && !(grams && grams >= 1 && grams <= 3000)) problems.grams = "Enter 1 to 3,000";
    setWrong(problems);
    const [bad] = Object.keys(problems);
    if (bad) return void event.currentTarget.querySelector<HTMLInputElement>(`[name=${bad}]`)?.focus();
    const amounts = { kcal: kcal!, protein: read("protein") ?? 0, carbs: read("carbs") ?? 0, fat: read("fat") ?? 0, fibre: read("fibre") ?? 0 };
    save(() => (by === "eaten" ? logQuick(slot.id, { name: title, ...amounts }, day) : logFood(slot.id, { name: title, per100: amounts }, grams!, day)), (id) => onLogged(id, title));
  };
  const input = { inputMode: "decimal", autoComplete: "off", maxLength: 6 } as const;
  return (
    <form onSubmit={submit} onChange={touched} noValidate>
      <Back onClick={onBack}>Search foods</Back>
      <div className="mt-1 grid gap-4">
        <Field label="Name" name="name" autoFocus defaultValue={name} maxLength={80} autoComplete="off" error={wrong.name} />
        <Segmented legend="The numbers are for" name="by" value={by} onChange={setBy} options={[{ value: "eaten", label: "What I ate" }, { value: "per100", label: "100 g" }]} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(7.5rem,100%),1fr))] items-start gap-3">
          <Field label="Energy, kcal" name="kcal" {...input} error={wrong.kcal} />
          <Field label="Protein, g" name="protein" {...input} error={wrong.protein} />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(4.9rem,100%),1fr))] items-start gap-3">
          <Field label="Carbs, g" name="carbs" {...input} error={wrong.carbs} />
          <Field label="Fat, g" name="fat" {...input} error={wrong.fat} />
          <Field label="Fibre, g" name="fibre" {...input} error={wrong.fibre} />
        </div>
        {by === "per100" && <Field label="How much you ate, g" name="grams" {...input} hint="Saved with these numbers, so you can search for it next time." error={wrong.grams} />}
      </div>
      <div className="mt-5"><SubmitButton busy={busy}>Add to {slot.name.toLowerCase()}</SubmitButton></div>
      <Problem>{error}</Problem>
      <p className="mt-3 text-note text-mute">Only the name and energy are needed.</p>
    </form>
  );
}
