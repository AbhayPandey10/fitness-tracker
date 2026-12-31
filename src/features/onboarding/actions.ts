"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Mode } from "@/features/plan/adjust";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { applyAnswers, previewChange } from "./apply";
import { checkStep, crossCheck, isComplete, isStep, nextOpenStep, readDraft, STEPS, type Entries, type Errors } from "./steps";

/** Saves one step, then moves on. The last step builds the first plan. Later edits wait on the overview until they are applied. */
export async function saveStep(step: string, form: Entries): Promise<{ errors: Errors }> {
  const user = await requireUser();
  if (!isStep(step)) return { errors: { form: "That step doesn't exist." } };
  const saved = await db().onboardingDraft.findUnique({ where: { userId: user.id } });
  const draft = readDraft(saved?.answers);
  const result = checkStep(step, form, draft);
  if (!result.ok) return { errors: result.errors };
  const answers = { ...draft, [step]: result.value };
  await db().onboardingDraft.upsert({ where: { userId: user.id }, create: { userId: user.id, answers }, update: { answers } });

  const editing = !!saved?.applied && isComplete(answers);
  const next = STEPS[STEPS.indexOf(step) + 1];
  if (next && !editing) redirect(`/onboarding/${next}`);
  if (!isComplete(answers)) redirect(`/onboarding/${nextOpenStep(answers)}`);
  const problem = crossCheck(answers);
  if (problem) redirect(`/onboarding/${problem.step}`);
  if (editing) redirect("/onboarding");

  await applyAnswers(user.id, dayIn(user.profile.timeZone), answers, "restart");
  revalidatePath("/", "layout");
  redirect("/plan/ready");
}

/** `none` saves the answers and leaves the plan alone. */
export async function applyChanges(mode: Mode | "none"): Promise<{ note: string }> {
  const user = await requireUser();
  const today = dayIn(user.profile.timeZone);
  const [draft, preview] = await Promise.all([db().onboardingDraft.findUnique({ where: { userId: user.id } }), previewChange(user.id, today)]);
  const answers = readDraft(draft?.answers);
  if (!preview || !isComplete(answers)) redirect("/onboarding");
  const problem = crossCheck(answers);
  if (problem) redirect(`/onboarding/${problem.step}`);
  if (!["none", "adjust", "rebuild", "restart"].includes(mode)) return { note: "Choose what to do with your plan." };
  // Answers may have changed in another tab. A plan must never keep exercises that no longer fit.
  if (mode === "none" && preview.mode !== "none") return { note: "These answers change your plan. Reload to see how." };
  await applyAnswers(user.id, today, answers, preview.mode === "restart" ? "restart" : mode);
  revalidatePath("/", "layout");
  redirect(mode === "restart" ? "/plan/ready" : mode === "none" ? "/settings" : "/plan");
}

/** Puts the answers back to the ones the plan was made from. */
export async function discardChanges() {
  const user = await requireUser();
  const draft = await db().onboardingDraft.findUnique({ where: { userId: user.id } });
  if (draft?.applied) await db().onboardingDraft.update({ where: { userId: user.id }, data: { answers: draft.applied } });
  revalidatePath("/", "layout");
  redirect("/settings");
}
