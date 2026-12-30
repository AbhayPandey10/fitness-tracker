import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Coach" };

export default async function Page() {
  const { name } = await requireUser();
  return (
    <>
      <PageHeader title="Coach" initial={name.charAt(0).toUpperCase()} />
      <EmptyState title="The coach isn't available yet">It will answer questions and suggest changes to your plan, and never change anything without asking you.</EmptyState>
    </>
  );
}
