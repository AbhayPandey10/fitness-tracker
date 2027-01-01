import { EQUIPMENT, EQUIPMENT_IDS, GROUP_NAMES, JOINTS, MUSCLE_GROUPS } from "@/features/exercises/catalog";
import { DAY_NAMES, EXPERIENCE, GOALS, MINUTES } from "@/features/plan/options";
import { AvoidPicker } from "./avoid-picker";
import { BodyShape } from "./body-shape";
import { Chips, NumberInput, optionsOf, Question, Rows } from "./inputs";
import { ACTIVITY, ALLERGIES, BUDGETS, COOKING_MINUTES, CUISINES, DIETS, LOCATIONS, PHYSIQUES } from "./options";
import { FieldError } from "./step-form";
import { toInches, toLb, type Draft, type StepId } from "./steps";

export const HEADINGS: Record<StepId, { title: string; note?: string }> = {
  you: { title: "About you", note: "Used to work out your plan and calories. Only you can see it." },
  shape: { title: "Where you are now", note: "Pick the closest. There is no wrong answer." },
  goal: { title: "Where you want to go" },
  level: { title: "Your starting point" },
  week: { title: "Your training week" },
  place: { title: "Where you train" },
  limits: { title: "Anything to work around?", note: "Skip this if nothing applies." },
  food: { title: "What you eat", note: "Allergies and diet type are never ignored, whatever else changes." },
  meals: { title: "How you like to eat" },
};

type Library = { id: string; name: string; aliases: string[] }[];
const labels = (from: Record<string, string>) => Object.entries(from).map(([value, label]) => ({ value, label }));
const place = (where: "home" | "gym") => EQUIPMENT_IDS.filter((item) => (EQUIPMENT[item].where as readonly string[]).includes(where)).map((value) => ({ value, label: EQUIPMENT[value].name }));

/** The questions work without scripts: anything that depends on another answer is shown and hidden by CSS. */
export function Questions({ step, draft, library }: { step: StepId; draft: Draft; library: Library }) {
  const imperial = draft.you?.units === "IMPERIAL";
  switch (step) {
    case "you": {
      const { you } = draft;
      const inches = you ? Math.round(you.heightCm / 2.54) : null;
      return (
        <div className="group/units grid gap-7">
          <Question title="Units" name="units"><Chips radio name="units" options={[{ value: "METRIC", label: "kg and cm" }, { value: "IMPERIAL", label: "lb and feet" }]} values={[you?.units ?? "METRIC"]} /></Question>
          <NumberInput label="Age" name="age" decimal={false} unit="years" value={you?.age} />
          <div className="grid grid-cols-2 gap-3 group-has-[[value=IMPERIAL]:checked]/units:hidden">
            <NumberInput label="Height" name="heightCm" unit="cm" value={you?.heightCm} />
            <NumberInput label="Weight" name="weightKg" unit="kg" value={you?.weightKg} />
          </div>
          <div className="hidden gap-3 group-has-[[value=IMPERIAL]:checked]/units:grid">
            <div className="grid grid-cols-2 gap-3">
              <NumberInput label="Height" name="feet" unit="ft" decimal={false} value={inches === null ? null : Math.floor(inches / 12)} />
              <NumberInput label="Inches" name="inches" unit="in" decimal={false} value={inches === null ? null : inches % 12} />
            </div>
            <FieldError name="heightCm" />
            <NumberInput label="Weight" name="weightLb" unit="lb" value={you ? toLb(you.weightKg) : null} />
            <FieldError name="weightKg" />
          </div>
          <Question title="Sex" name="sex" hint="Only for the calorie formula and fair strength comparisons."><Chips radio name="sex" options={[{ value: "MALE", label: "Male" }, { value: "FEMALE", label: "Female" }]} values={[you?.sex ?? ""]} /></Question>
        </div>
      );
    }
    case "shape":
      return (
        <>
          <Question title="Your build today" name="physique">
            <div className="grid grid-cols-3 gap-x-2 gap-y-4">
              {(Object.keys(PHYSIQUES) as (keyof typeof PHYSIQUES)[]).map((kind) => (
                <label key={kind} className="press relative grid cursor-pointer justify-items-center rounded-[1.625rem] pb-3 pt-2 text-center has-checked:bg-card has-checked:font-semibold has-checked:shadow-card has-focus-visible:outline-3 has-focus-visible:outline-ink">
                  <input type="radio" name="physique" value={kind} defaultChecked={draft.shape?.physique === kind} className="absolute inset-0 cursor-pointer appearance-none outline-none" />
                  <BodyShape kind={kind} className="h-38 w-full" />
                  <span className="px-1 text-note leading-tight">{PHYSIQUES[kind].name}</span>
                </label>
              ))}
            </div>
          </Question>
          <div className="grid grid-cols-2 items-start gap-3">
            <NumberInput label="Waist" name="waistCm" unit={imperial ? "in" : "cm"} value={draft.shape?.waistCm && imperial ? toInches(draft.shape.waistCm) : draft.shape?.waistCm} hint="Optional. Measure at your navel." />
            <NumberInput label="Body fat" name="bodyFatPct" unit="%" value={draft.shape?.bodyFatPct} hint="Optional. Leave empty if unsure." />
          </div>
        </>
      );
    case "goal":
      return (
        <>
          <Question title="Main goal" name="goal"><Rows name="goal" options={optionsOf(GOALS)} value={draft.goal?.goal} /></Question>
          <Question title="Muscles to bring up" hint="Up to 3. They get extra work each week." name="priorityGroups"><Chips name="priorityGroups" options={MUSCLE_GROUPS.map((value) => ({ value, label: GROUP_NAMES[value] }))} values={draft.goal?.priorityGroups ?? []} /></Question>
          <NumberInput label="Target weight" name="targetWeightKg" unit={imperial ? "lb" : "kg"} value={draft.goal?.targetWeightKg && imperial ? toLb(draft.goal.targetWeightKg) : draft.goal?.targetWeightKg} hint="Optional" />
        </>
      );
    case "level":
      return (
        <>
          <Question title="Training experience" name="experience"><Rows name="experience" options={optionsOf(EXPERIENCE)} value={draft.level?.experience} /></Question>
          <Question title="Your days outside training" name="activity"><Rows name="activity" options={optionsOf(ACTIVITY)} value={draft.level?.activity} /></Question>
        </>
      );
    case "week":
      return (
        <>
          <Question title="Which days can you train?" hint="Three to five days suits most people." name="days"><DayPicker name="days" values={draft.week?.days ?? []} /></Question>
          <Question title="Time for each session" name="minutes"><Chips radio name="minutes" options={MINUTES.map((value) => ({ value, label: `${value} min` }))} values={[draft.week?.minutes ?? 0]} /></Question>
        </>
      );
    case "place": {
      const kg = draft.place?.kg;
      const amounts = (item: "band" | "dumbbells" | "kettlebell", label: string, example: string) => (
        <div data-question>
          <label className="block"><span className="font-semibold">{label}</span><input name={`kg.${item}`} inputMode="text" autoComplete="off" placeholder={example} defaultValue={kg?.[item].join(", ")} className="field mt-2" /></label>
          <FieldError name={`kg.${item}`} />
        </div>
      );
      return (
        <div className="group/place">
          <Question title="I train" name="location"><Chips radio name="location" options={optionsOf(LOCATIONS)} values={[draft.place?.location ?? ""]} /></Question>
          <When className="group-has-[[value=both]:checked]/place:unfold"><Question title="Which days are at the gym?" name="gymDays"><DayPicker name="gymDays" values={draft.place?.gymDays ?? []} only={draft.week?.days} /></Question></When>
          <When className="group-has-[[value=home]:checked]/place:unfold group-has-[[value=both]:checked]/place:unfold"><Question title="What do you have at home?" hint="Leave everything off for bodyweight only." name="home" className="group/home">
            <Chips name="home" options={place("home")} values={draft.place?.home ?? []} />
            <When near className="group-has-[[value=band]:checked]/home:unfold">{amounts("band", "Band resistances in kg", "Such as 5, 15, 25")}</When>
            <When near className="group-has-[[value=dumbbells]:checked]/home:unfold">{amounts("dumbbells", "Dumbbell weights in kg", "Such as 5, 10")}</When>
            <When near className="group-has-[[value=kettlebell]:checked]/home:unfold">{amounts("kettlebell", "Kettlebell weights in kg", "Such as 12, 16")}</When>
          </Question></When>
          <When className="group-has-[[value=gym]:checked]/place:unfold group-has-[[value=both]:checked]/place:unfold"><Question title="What does your gym have?" hint="A full gym is selected. Turn off anything it lacks." name="gym">
            <Chips name="gym" options={place("gym")} values={draft.place && draft.place.gym.length ? draft.place.gym : place("gym").map((item) => item.value)} />
          </Question></When>
        </div>
      );
    }
    case "limits":
      return (
        <>
          <Question title="Injured or sensitive areas" hint="Exercises that load these most are left out." name="limitations"><Chips name="limitations" options={labels(JOINTS)} values={draft.limits?.limitations ?? []} /></Question>
          <Question title="Exercises to avoid" name="avoid"><AvoidPicker library={library} initial={draft.limits?.avoid ?? []} /></Question>
          <p className="text-note text-mute">This app gives general fitness guidance, not medical advice. If you have a health condition, a recent injury or chest pain, talk to a doctor before you start.</p>
        </>
      );
    case "food":
      return (
        <div className="group/diet grid gap-7">
          <Question title="Diet" name="dietType"><Rows name="dietType" options={optionsOf(DIETS)} value={draft.food?.dietType} /></Question>
          <div className="collapse-y -mt-7 unfold group-has-[[value=vegan]:checked]/diet:fold"><div className="-mx-5 -mb-5 px-5 pb-5"><div className="grid gap-7 pt-7">
            <Question title="Eggs" name="eggs"><Chips radio name="eggs" options={[{ value: "yes", label: "I eat eggs" }, { value: "no", label: "No eggs" }]} values={[draft.food && !draft.food.eggs ? "no" : "yes"]} /></Question>
            <Question title="Milk, curd, paneer and cheese" name="dairy"><Chips radio name="dairy" options={[{ value: "yes", label: "I have dairy" }, { value: "no", label: "No dairy" }]} values={[draft.food && !draft.food.dairy ? "no" : "yes"]} /></Question>
          </div></div></div>
          <Question title="Allergies" name="allergies"><Chips name="allergies" options={labels(ALLERGIES)} values={draft.food?.allergies ?? []} /></Question>
          <div data-question>
            <label className="block"><span className="font-semibold">Other foods to leave out</span><textarea name="dislikes" rows={2} defaultValue={draft.food?.dislikes.join(", ")} placeholder="Such as mushrooms, okra" className="field mt-2 min-h-20 py-3.5" /></label>
            <FieldError name="dislikes" />
          </div>
        </div>
      );
    case "meals":
      return (
        <>
          <Question title="Favourite kinds of food" name="cuisines"><Chips name="cuisines" options={labels(CUISINES)} values={draft.meals?.cuisines ?? []} /></Question>
          <Question title="Meals a day, with snacks" name="mealsPerDay"><Chips radio name="mealsPerDay" options={[3, 4, 5, 6].map((value) => ({ value, label: String(value) }))} values={[draft.meals?.mealsPerDay ?? 4]} /></Question>
          <Question title="Time to cook a meal" name="cookingMinutes"><Chips radio name="cookingMinutes" options={COOKING_MINUTES.map((value) => ({ value, label: `${value} min` }))} values={[draft.meals?.cookingMinutes ?? 0]} /></Question>
          <Question title="Food budget" name="budget"><Chips radio name="budget" options={optionsOf(BUDGETS)} values={[draft.meals?.budget ?? ""]} /></Question>
        </>
      );
  }
}

/** Follow-up questions that open by height when `className` unfolds them. CSS alone decides, so they also work before scripts run. The side and bottom room keeps shadows from being cut off. */
function When({ className, near = false, children }: { className: string; near?: boolean; children: React.ReactNode }) {
  return <div className={`collapse-y ${className}`}><div className="-mx-5 -mb-5 px-5"><div className={`pb-5 ${near ? "pt-4" : "pt-7"}`}>{children}</div></div></div>;
}

function DayPicker({ name, values, only }: { name: string; values: readonly number[]; only?: readonly number[] }) {
  return (
    <div className="grid grid-cols-4 gap-1.5 min-[380px]:grid-cols-7 min-[380px]:gap-1">
      {DAY_NAMES.map((day, index) => {
        const off = only && !only.includes(index + 1);
        return (
          <label key={day} className="press relative grid h-16 cursor-pointer content-center justify-items-center rounded-2xl bg-card font-semibold shadow-float has-checked:bg-action has-checked:text-on-action has-disabled:opacity-35 has-focus-visible:outline-3 has-focus-visible:outline-ink">
            <input type="checkbox" name={name} value={index + 1} defaultChecked={values.includes(index + 1)} disabled={off} aria-label={day} className="absolute inset-0 cursor-pointer appearance-none outline-none" />
            <span aria-hidden="true" className="text-note">{day.slice(0, 3)}</span>
          </label>
        );
      })}
    </div>
  );
}
