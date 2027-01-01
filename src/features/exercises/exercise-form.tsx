"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Collapse } from "@/components/collapse";
import { Details } from "@/components/details";
import { SubmitButton } from "@/components/submit-button";
import { Chips, NumberInput, optionsOf, Question } from "@/features/onboarding/inputs";
import { ErrorContext, FieldError } from "@/features/onboarding/step-form";
import { saveExercise, type SaveErrors } from "./actions";
import { EQUIPMENT, JOINTS, MUSCLES, PATTERN_NAMES, type Equipment, type Muscle } from "./catalog";
import { difficultyTier, LEVELS, type DifficultyScores } from "./difficulty";
import { MuscleMap } from "./muscle-map";
import type { ExerciseInput } from "./schema";
import { sameExercise, similarExercises } from "./search";
import { DifficultyBadge } from "./tier-badge";

type Known = { id: string; name: string; aliases: string[] };
const PARTS = Object.keys(LEVELS) as (keyof DifficultyScores)[];
const muscles = optionsOf(MUSCLES);
const [HOME, GYM] = [true, false].map((home) => optionsOf(EQUIPMENT).filter(({ value }) => (EQUIPMENT[value as Equipment].where as readonly string[]).includes("home") === home)) as [typeof muscles, typeof muscles];

/** One form for adding and changing an exercise. The muscle map and difficulty update while it is filled in. */
export function ExerciseForm({ id = null, start: first, library }: { id?: string | null; start: Partial<ExerciseInput>; library: Known[] }) {
  const [errors, setErrors] = useState<SaveErrors>({});
  const [busy, begin] = useTransition();
  const [name, setName] = useState(first.name ?? "");
  const [picked, setPicked] = useState({ primary: first.primary ?? [], secondary: first.secondary ?? [] });
  const chosen = (options: typeof muscles) => needs.filter((need) => options.some((option) => option.value === need)).length;
  const [needs, setNeeds] = useState<string[]>(first.needs ?? []);
  const [scores, setScores] = useState<DifficultyScores>({ strength: first.strength ?? 1, skill: first.skill ?? 1, stability: first.stability ?? 1, mobility: first.mobility ?? 0 });
  const ref = useRef<HTMLFormElement>(null);
  const twin = sameExercise(name, library);
  const alike = twin ? [twin] : similarExercises(name, library);

  useEffect(() => {
    const problem = ref.current?.querySelector<HTMLElement>("[data-open] [data-error]");
    problem?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    problem?.closest("fieldset, [data-question]")?.querySelector<HTMLElement>("input, select, textarea")?.focus({ preventScroll: true });
  }, [errors]);

  return (
    <form
      ref={ref}
      method="post"
      noValidate
      className="grid gap-8"
      onChange={() => {
        const data = new FormData(ref.current!);
        setNeeds(data.getAll("needs") as string[]);
        const primary = data.getAll("primary") as Muscle[];
        setPicked({ primary, secondary: (data.getAll("secondary") as Muscle[]).filter((muscle) => !primary.includes(muscle)) });
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const entries: Record<string, string[]> = {};
        for (const [key, value] of new FormData(event.currentTarget)) if (typeof value === "string") (entries[key] ??= []).push(value);
        begin(async () => {
          // Saving opens the exercise, so there is only a result when something needs fixing.
          const result = await saveExercise(id, entries).catch((error: unknown) => { if (String((error as { digest?: string })?.digest).startsWith("NEXT_REDIRECT")) throw error; return { errors: { form: "Not saved. Check your connection and try again." } }; });
          if (result) setErrors(result.errors);
        });
      }}
    >
      <ErrorContext value={errors}>
        <div data-question>
          <label className="block"><span className="text-title font-semibold tracking-[-0.03em]">Name</span><input name="name" className="field mt-3" maxLength={60} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} placeholder="Cable lateral raise" /></label>
          <div aria-live="polite">
            <Collapse open={alike.length > 0}>{alike.length > 0 && (
              <div className="pt-3"><div className="border-l-2 border-ink pl-4">
                <p className="text-note">{twin ? "This one is already in the library:" : "Is it one of these?"}</p>
                <ul>{alike.map((item) => <li key={item.id}><Link href={`/exercises/${item.id}`} className="press inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{item.name}</Link></li>)}</ul>
              </div></div>
            )}</Collapse>
          </div>
          <FieldError name="name" />
        </div>

        <div>
          <div className="grid grid-cols-[1fr_auto] items-center gap-4">
            <div><h2 className="text-title">What it works</h2><p className="mt-1 text-note text-mute">The muscles you choose turn red.</p></div>
            <MuscleMap primary={picked.primary} secondary={picked.secondary} className="aspect-[13/12] w-32" />
          </div>
          <div className="mt-4 grid gap-6">
            <Fold title="Main muscles" name="primary" open count={picked.primary.length}><Chips name="primary" options={muscles} values={first.primary ?? []} /></Fold>
            <Fold title="Muscles that help" name="secondary" count={picked.secondary.length}><Chips name="secondary" options={muscles.filter((option) => !picked.primary.includes(option.value as Muscle))} values={picked.secondary} /></Fold>
          </div>
        </div>

        <div data-question>
          <label className="block"><span className="text-title font-semibold tracking-[-0.03em]">Closest movement</span><span className="mt-1 block text-note text-mute">This decides what it can be swapped with.</span>
            <select name="pattern" defaultValue={first.pattern ?? ""} className="field mt-3"><option value="" disabled>Choose one</option>{Object.entries(PATTERN_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <FieldError name="pattern" />
        </div>

        <div>
          <h2 className="text-title">Equipment</h2>
          <p className="mt-1 text-note text-mute">Choose everything it needs. Leave empty for none.</p>
          {/* An either-or choice from the starter library is kept as it is. */}
          {(first.needs ?? []).filter((need) => need.includes("/")).map((need) => <input key={need} type="hidden" name="needs" value={need} />)}
          <div className="mt-3 grid gap-4">
            <Fold title="At home" name="needs" open count={chosen(HOME)}><Chips name="needs" options={HOME} values={first.needs ?? []} /></Fold>
            <Fold title="Gym machines" name="machines" open={chosen(GYM) > 0} count={chosen(GYM)}><Chips name="needs" options={GYM} values={first.needs ?? []} /></Fold>
          </div>
        </div>

        <div data-question className="grid gap-4">
          <h2 className="text-title">How much in one set</h2>
          <Chips radio name="timed" options={[{ value: "no", label: "Reps" }, { value: "yes", label: "Seconds" }]} values={[first.timed ? "yes" : "no"]} />
          <div className="grid grid-cols-2 gap-3"><NumberInput label="From" name="low" decimal={false} value={first.low ?? 8} showError={false} /><NumberInput label="To" name="high" decimal={false} value={first.high ?? 12} showError={false} /></div>
          <FieldError name="low" />
          <Chips name="perSide" options={[{ value: "yes", label: "One side at a time" }]} values={[first.perSide ? "yes" : ""]} />
        </div>

        <div data-question>
          <label className="block"><span className="text-title font-semibold tracking-[-0.03em]">How to do it</span><textarea name="instructions" rows={4} maxLength={600} defaultValue={first.instructions} className="field mt-3 py-3.5" placeholder="Start position, the movement, and how to finish." /></label>
          <FieldError name="instructions" />
        </div>
        <div data-question>
          <label className="block"><span className="text-title font-semibold tracking-[-0.03em]">Common mistakes</span><span className="mt-1 block text-note text-mute">One on each line.</span><textarea name="mistakes" rows={3} defaultValue={first.mistakes?.join("\n")} className="field mt-3 py-3.5" placeholder="Swinging the weight" /></label>
          <FieldError name="mistakes" />
        </div>

        <div>
          <div className="flex items-center justify-between gap-4"><h2 className="text-title">How hard it is</h2><span aria-live="polite"><DifficultyBadge tier={difficultyTier(scores)} /></span></div>
          <p className="mt-1 text-note text-mute">Judge the movement with the lightest weight that makes sense. The tier comes from these four answers.</p>
          <div className="card mt-4 px-5 py-1">
            {PARTS.map((part) => (
              <label key={part} className="block border-b border-hair py-4 last:border-0">
                <span className="flex items-baseline justify-between gap-4"><span className="shrink-0 font-semibold">{LEVELS[part].name}</span><span className="text-right text-note text-mute">{LEVELS[part].steps[scores[part]]}</span></span>
                <input type="range" name={part} min={0} max={5} step={1} value={scores[part]} aria-valuetext={LEVELS[part].steps[scores[part]]} onChange={(event) => setScores({ ...scores, [part]: Number(event.target.value) })} className="slider mt-2" />
              </label>
            ))}
          </div>
        </div>

        <Question title="Joints it loads" name="joints" hint="It's left out of plans for anyone who marks one of these as sore.">
          <Chips name="joints" options={Object.entries(JOINTS).map(([value, label]) => ({ value, label }))} values={first.joints ?? []} />
        </Question>
        <div data-question>
          <label className="block"><span className="text-title font-semibold tracking-[-0.03em]">Other names</span><span className="mt-1 block text-note text-mute">Optional. Separate them with commas, so search finds them.</span><input name="aliases" className="field mt-3" autoComplete="off" defaultValue={first.aliases?.join(", ")} /></label>
          <FieldError name="aliases" />
        </div>

        <div><FieldError name="form" /><div className="mt-2"><SubmitButton busy={busy}>{busy ? "Saving" : id ? "Save changes" : "Save exercise"}</SubmitButton></div></div>
      </ErrorContext>
    </form>
  );
}

/** A long list of choices that stays short until it is needed. */
function Fold({ title, name, count, open = false, children }: { title: string; name: string; count: number; open?: boolean; children: React.ReactNode }) {
  // Only the starting state. After that the person opens and closes it.
  const [first] = useState(open);
  return (
    <fieldset>
      <legend className="sr-only">{title}</legend>
      <Details open={first} summaryClass="min-h-11 justify-between gap-2 font-semibold" summary={<><span>{title}{count > 0 && <span className="font-normal text-mute">, {count} chosen</span>}</span><span aria-hidden="true" className="turn-over size-6 bg-(image:--chevron) bg-contain" /></>}>
        <div className="pt-2">{children}</div>
      </Details>
      <FieldError name={name} />
    </fieldset>
  );
}
