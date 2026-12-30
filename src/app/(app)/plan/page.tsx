import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Plan" };

export default async function Page() {
  const { name } = await requireUser();
  return (
    <>
      <PageHeader title="Plan" initial={name.charAt(0).toUpperCase()} />
      <EmptyState title="No plan yet">Your weeks, phases and workouts will be laid out here once your plan is set up.</EmptyState>
    </>
  );
}
