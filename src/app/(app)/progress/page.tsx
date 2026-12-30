import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Progress" };

export default async function Page() {
  const { name } = await requireUser();
  return (
    <>
      <PageHeader title="Progress" initial={name.charAt(0).toUpperCase()} />
      <EmptyState title="Nothing logged yet">Your history, records and muscle ranks build up here from the workouts you finish.</EmptyState>
    </>
  );
}
