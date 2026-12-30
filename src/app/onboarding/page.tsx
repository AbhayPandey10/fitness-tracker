import { redirect } from "next/navigation";
import { isComplete, nextOpenStep, readDraft } from "@/features/onboarding/steps";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

/** Picks up where the person stopped. Once everything is answered, it starts from the top so answers can be changed. */
export default async function Onboarding() {
  const user = await requireUser();
  const draft = readDraft((await db().onboardingDraft.findUnique({ where: { userId: user.id } }))?.answers);
  redirect(`/onboarding/${isComplete(draft) ? "you" : nextOpenStep(draft)}`);
}
