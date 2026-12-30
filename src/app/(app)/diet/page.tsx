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
      <EmptyState title="Not available yet">It will work out your calories, macros and meals from the food answers in your setup.</EmptyState>
    </>
  );
}
