import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { AnatomyCredit } from "@/components/credit";
import { ExerciseForm } from "@/features/exercises/exercise-form";
import { getExercise, listExercises } from "@/features/exercises/queries";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Edit exercise" };

export default async function Page({ params }: PageProps<"/exercises/[id]/edit">) {
  const { id: userId } = await requireUser();
  const start = await getExercise(userId, (await params).id);
  if (!start?.mine || start.archived) notFound();
  const library = (await listExercises(userId)).filter((row) => !row.archived && row.id !== start.id).map(({ id, name, aliases }) => ({ id, name, aliases }));
  return (
    <>
      <header className="px-1.5 pb-7 pt-3">
        <Link href={`/exercises/${start.id}`} aria-label="Back" className="press -ml-3.5 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 text-heading">Edit exercise</h1>
        <p className="mt-2.5 text-mute">Workouts you&apos;ve already logged stay as they were.</p>
      </header>
      <div className="px-1.5"><ExerciseForm id={start.id} start={start} library={library} /></div>
      <AnatomyCredit className="mt-8 px-1.5" />
    </>
  );
}
