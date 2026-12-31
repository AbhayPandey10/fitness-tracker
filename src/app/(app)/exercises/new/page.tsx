import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { AnatomyCredit } from "@/components/credit";
import { ExerciseForm } from "@/features/exercises/exercise-form";
import { listExercises } from "@/features/exercises/queries";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Add an exercise" };

export default async function Page({ searchParams }: PageProps<"/exercises/new">) {
  const { id: userId } = await requireUser();
  const { name } = await searchParams;
  const start = { name: typeof name === "string" ? name.slice(0, 60).replace(/^./, (letter) => letter.toUpperCase()) : "" };
  const library = (await listExercises(userId)).filter((row) => !row.archived).map(({ id, name, aliases }) => ({ id, name, aliases }));
  return (
    <>
      <header className="px-1.5 pb-7 pt-3">
        <Link href="/exercises" aria-label="Back" className="press -ml-3.5 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 text-heading">Add an exercise</h1>
        <p className="mt-2.5 text-mute">Once it&apos;s saved, plans, swaps and logging can all use it. Only you can see it.</p>
      </header>
      <div className="px-1.5"><ExerciseForm start={start} library={library} /></div>
      <AnatomyCredit className="mt-8 px-1.5" />
    </>
  );
}
