import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { LogRow } from "@/features/workout/log-row";
import { listLogs } from "@/features/workout/server";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Progress" };

export default async function Page() {
  const { id, name } = await requireUser();
  const logs = await listLogs(id);
  return (
    <>
      <PageHeader title="Progress" initial={name.charAt(0).toUpperCase()} />
      {logs.length ? (
        <section className="card px-5 pb-2 pt-5">
          <h2 className="text-title">Workouts</h2>
          <div className="mt-1">{logs.map((log) => <LogRow key={log.id} log={log} />)}</div>
        </section>
      ) : <EmptyState title="Nothing logged yet">Your history, records and muscle ranks build up here from the workouts you finish.</EmptyState>}
    </>
  );
}
