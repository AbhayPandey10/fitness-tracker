import type { Metadata } from "next";
import Link from "next/link";
import { AnatomyCredit } from "@/components/credit";
import { Icon } from "@/components/icons";
import { Library } from "@/features/exercises/library";
import { listExercises } from "@/features/exercises/queries";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Exercises" };

export default async function ExercisesPage() {
  const { id } = await requireUser();
  const rows = await listExercises(id);
  return (
    <>
      <header className="pb-4 pt-3">
        <Link href="/plan" aria-label="Back to the plan" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <div className="mt-2 flex items-center justify-between gap-4 px-1.5">
          <h1 className="text-heading">Exercises</h1>
          <Link href="/exercises/new" className="pill-quiet press shrink-0 bg-card shadow-float">Add yours</Link>
        </div>
      </header>
      <Library rows={rows} />
      <AnatomyCredit className="mt-8 px-1.5" />
    </>
  );
}
