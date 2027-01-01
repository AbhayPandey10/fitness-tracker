"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { still } from "@/components/collapse";
import { Field } from "@/components/field";
import { Icon } from "@/components/icons";
import { Segmented } from "@/components/segmented";
import { SubmitButton } from "@/components/submit-button";
import { readNumber } from "@/lib/number";
import { Drum } from "@/features/workout/drum";
import { Facts } from "./facts";
import { commonFoods, logFood, logQuick, searchFoods } from "./actions";
import { FoodList } from "./food-list";
import { plural, scaled, whole } from "./format";
import { Problem, useSave } from "./use-save";
import type { CommonGroup, FoundFood } from "./view";

type Props = { day: string; slot: { id: string; name: string }; onLogged: (id: string | undefined, name: string) => void };
type Step = { kind: "list" } | { kind: "amount"; food: FoundFood; grams?: number } | { kind: "own" };

type Results = { text: string; foods: FoundFood[] | null };
/** After a step changes, its Add button can appear under a thumb that is tapping twice. */
const QUIET_MS = 500;

/** What was fetched for each meal time, so the list is there at once the next time. It goes with the screen. */
export type FoodCache = Map<string, CommonGroup[]>;

/** Any food: pick an everyday one, search for it, or type its numbers. */
export function FoodSheet({ day, slot, onLogged, cache }: Props & { cache: FoodCache }) {
  const [step, setStep] = useState<Step>({ kind: "list" });
  const [moved, setMoved] = useState("");
  const [text, setText] = useState("");
  const [group, setGroup] = useState("all");
  const [groups, setGroups] = useState<CommonGroup[] | null | undefined>(() => cache.get(slot.id));
  const [tries, setTries] = useState(0);
  // Kept here, so the results are still there after looking at one of them.
  const [found, setFound] = useState<Results>({ text: "", foods: [] });
  const quietUntil = useRef(0);
  const ready = () => performance.now() > quietUntil.current;
  const root = useRef<HTMLDivElement>(null);
  const was = useRef({ height: 0, scroll: 0, chosen: "" });
  const asked = text.trim();

  const known = cache.has(slot.id);
  useEffect(() => {
    if (known) return;
    let live = true;
    commonFoods(slot.id).then((found) => { cache.set(slot.id, found); if (live) setGroups(found); }, () => { if (live) setGroups(null); });
    return () => { live = false; };
  }, [cache, known, slot.id, tries]);

  const go = (next: Step) => {
    const sheet = root.current?.closest("dialog");
    was.current.height = sheet?.offsetHeight ?? 0;
    if (step.kind === "list") was.current = { ...was.current, scroll: sheet?.scrollTop ?? 0, chosen: next.kind === "amount" ? `[data-food="${next.food.id}"]` : "[data-own]" };
    setMoved(next.kind === "list" ? "step-back" : "step-on");
    setStep(next);
  };
  // The sheet takes the height of its new step smoothly, and the list comes back where it was left.
  useLayoutEffect(() => {
    const sheet = root.current?.closest("dialog");
    if (!sheet || !moved) return;
    quietUntil.current = performance.now() + QUIET_MS;
    const { height, scroll, chosen } = was.current;
    sheet.scrollTop = step.kind === "list" ? scroll : 0;
    if (step.kind === "list" && chosen) sheet.querySelector<HTMLElement>(chosen)?.focus({ preventScroll: true });
    if (!still() && Math.abs(height - sheet.offsetHeight) > 1) sheet.animate([{ height: `${height}px` }, { height: `${sheet.offsetHeight}px` }], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }, [step, moved]);

  const searching = asked.length > 1;
  return (
    <div ref={root}>
      <div key={step.kind} className={moved}>
        {step.kind === "amount" ? <Amount food={step.food} start={step.grams} ready={ready} day={day} slot={slot} onBack={() => go({ kind: "list" })} onLogged={onLogged} />
        : step.kind === "own" ? <Own name={asked} ready={ready} day={day} slot={slot} onBack={() => go({ kind: "list" })} onLogged={onLogged} /> : (
          // Always the full height, so the sheet doesn't jump under the keyboard as results change.
          <div className="flex min-h-[calc(92dvh-8rem)] flex-col">
            <Search text={text} onText={setText} />
            {searching ? <Found asked={asked} found={found} onFound={setFound} onFood={(food) => go({ kind: "amount", food })} />
            : groups ? (groups.length ? <FoodList groups={groups} group={group} onGroup={setGroup} onFood={(food) => go({ kind: "amount", food, grams: food.serving.grams })} /> : <p className="mt-4 text-mute">Search for a food, or type its numbers.</p>)
            : groups === null ? <p role="alert" className="mt-4 text-note text-danger">Couldn&apos;t load the foods. Check your connection. <button type="button" onClick={() => { setGroups(undefined); setTries(tries + 1); }} className="min-h-11 font-semibold underline underline-offset-4">Try again</button></p>
            : <Waiting />}
            <div className="mt-auto pt-4"><button type="button" data-own onClick={() => go({ kind: "own" })} className="pill-quiet press w-full">Type my own</button></div>
          </div>
        )}
      </div>
    </div>
  );
}

/** The list's own shape while it loads. */
const Waiting = () => (
  <div role="status" className="grid gap-5 pt-5"><span className="sr-only">Loading foods</span>{[0, 1, 2, 3, 4].map((line) => <span key={line} className="flex justify-between gap-8"><span className="h-10 w-2/5 rounded-xl bg-well" /><span className="h-10 w-1/5 rounded-xl bg-well" /></span>)}</div>
);

function Search({ text, onText }: { text: string; onText: (text: string) => void }) {
  const id = useId();
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">Search foods</label>
      <Icon name="search" className="pointer-events-none absolute left-[4%] top-1/2 h-5 w-[min(1.25rem,10%)] -translate-y-1/2 text-mute" />
      <input id={id} value={text} onChange={(event) => onText(event.target.value)} autoComplete="off" autoCapitalize="none" enterKeyHint="search" placeholder="Search all foods" maxLength={60} className="field pl-[min(3rem,16%)] placeholder:text-mute" />
    </div>
  );
}

function Found({ asked, found, onFound, onFood }: { asked: string; found: Results; onFound: (found: Results) => void; onFood: (food: FoundFood) => void }) {
  const [tries, setTries] = useState(0);
  const known = found.text === asked && found.foods !== null;
  useEffect(() => {
    if (known) return;
    let live = true;
    const answer = (foods: FoundFood[] | null) => { if (live) onFound({ text: asked, foods }); };
    const timer = setTimeout(() => searchFoods(asked).then(answer, () => answer(null)), 220);
    return () => { live = false; clearTimeout(timer); };
  }, [asked, known, onFound, tries]);
  const { foods } = found;
  return (
    <div>
      <div aria-live="polite">
        {foods === null && <p className="mt-4 text-note text-danger">Couldn&apos;t search. Check your connection. <button type="button" onClick={() => setTries(tries + 1)} className="min-h-11 font-semibold underline underline-offset-4">Try again</button></p>}
        {foods?.length === 0 && found.text === asked && <p className="mt-4 text-mute">No food called “{asked}”.</p>}
        {!!foods?.length && <p className="sr-only">{foods.length === 1 ? "1 food" : `${foods.length} foods`} found</p>}
      </div>
      {!!foods?.length && (
        <ul className="mt-2">
          {foods.map((item) => (
            <li key={item.id} className="border-b border-hair last:border-0">
              <button type="button" data-food={item.id} onClick={() => onFood(item)} className="press flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 py-2.5 text-left">
                <span className="grow basis-32"><span className="block font-semibold leading-snug">{item.name}</span>{item.conflict && <span className="block text-note text-mute">{item.conflict}</span>}</span>
                <span className="shrink-0 text-note tabular-nums text-mute">{whole(item.per100.kcal)} kcal in 100 g</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const Back = ({ onClick, children }: { onClick: () => void; children: string }) => <button type="button" onClick={onClick} className="press -ml-1 flex min-h-11 items-center gap-1 text-note font-medium text-mute"><Icon name="back" className="size-4" />{children}</button>;

/** `start` is the usual serving, when the food came from the list. */
function Amount({ food, start, ready, day, slot, onBack, onLogged }: Props & { food: FoundFood; start?: number; ready: () => boolean; onBack: () => void }) {
  const piece = food.unitName && food.unitGrams ? { name: food.unitName, grams: food.unitGrams } : null;
  const [grams, setGrams] = useState<number | null>(start ?? (piece ? Math.max(1, Math.round(piece.grams)) : 100));
  const { busy, error, save, clear } = useSave();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const change = (value: number | null) => { clear(); setGrams(value); };
  const amount = scaled(food.per100, (grams ?? 0) / 100);
  const count = piece && grams !== null ? Math.round((grams / piece.grams) * 10) / 10 : null;
  return (
    <div>
      <Back onClick={onBack}>All foods</Back>
      <h3 ref={title} tabIndex={-1} className="mb-4 mt-1 text-title outline-none">{food.name}</h3>
      {food.conflict && <p role="note" className="mb-4 border-l-2 border-ink pl-4">{food.conflict.replace(/\.$/, "")}. You can still log it if you ate it.</p>}
      <Facts kcal={amount.kcal} protein={amount.protein} />
      <div className={`mt-4 grid gap-2.5 ${piece ? "grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))]" : ""}`}>
        {piece && <Drum label={plural(piece.name)} note={plural(piece.name)} decimal most={200} value={count} onChange={(value) => change(value === null ? null : Math.max(1, Math.round(value * piece.grams)))} step={(value, by) => Math.max(0.5, Math.round(((value ?? 0) + by * 0.5) * 2) / 2)} />}
        <Drum label="grams" note="grams" most={3000} value={grams} onChange={change} step={(value, by) => Math.max(5, Math.round(((value ?? 0) + by * 10) / 5) * 5)} />
      </div>
      <button type="button" disabled={busy || !grams} aria-busy={busy} onClick={() => { if (ready()) save(() => logFood(slot.id, food.id, grams!, day), (id) => onLogged(id, food.name)); }} className="pill press mt-4 disabled:opacity-60">Add to {slot.name.toLowerCase()}</button>
      <Problem>{error}</Problem>
    </div>
  );
}

const PARTS = ["protein", "carbs", "fat", "fibre"] as const;

function Own({ name, ready, day, slot, onBack, onLogged }: Props & { name: string; ready: () => boolean; onBack: () => void }) {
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
    if (!ready()) return;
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
      <Back onClick={onBack}>All foods</Back>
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
