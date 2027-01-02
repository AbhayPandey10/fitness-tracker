import type { Metadata } from "next";
import { BackHeader } from "@/components/back-header";
import { getRecords } from "@/features/progress/queries";
import { RecordList } from "@/features/progress/record-list";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Records" };

export default async function RecordsPage() {
  const { id, profile } = await requireUser();
  const records = await getRecords(id, 200);
  return (
    <>
      <BackHeader href="/progress" label="Back to Progress" title="Records">{records.length ? "Your best so far, newest first. One-rep maxes are estimates." : "Nothing to show yet. The first time you do an exercise sets the starting point."}</BackHeader>
      {records.length > 0 && <div className="card px-5 py-1"><RecordList records={records} units={profile.units} year from="records" /></div>}
    </>
  );
}
