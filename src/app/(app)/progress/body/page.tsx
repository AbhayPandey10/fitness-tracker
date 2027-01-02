import type { Metadata } from "next";
import { BackHeader } from "@/components/back-header";
import { BodyView } from "@/features/progress/body-view";
import { getBody } from "@/features/progress/queries";
import { dayIn } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Weight and waist" };

export default async function BodyPage() {
  const { id, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  return (
    <>
      <BackHeader href="/progress" label="Back to Progress" title="Weight and waist" />
      <BodyView body={await getBody(id, today)} today={today} units={profile.units} />
    </>
  );
}
