import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Diet" };

export default async function Page() {
  const { name } = await requireUser();
  return (
    <>
      <PageHeader title="Diet" initial={name.charAt(0).toUpperCase()} />
      <EmptyState title="No targets yet">Your calories, macros and meal options will show here once your diet is set up.</EmptyState>
    </>
  );
}
