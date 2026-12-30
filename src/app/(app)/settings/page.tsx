import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Account } from "@/features/settings/account";
import { Appearance } from "@/features/settings/appearance";
import { ProfileForm } from "@/features/settings/profile-form";
import { allTimeZones } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const { name, email, profile } = await requireUser();
  return (
    <>
      <header className="flex items-center gap-1 pb-4 pt-5">
        <Link href="/today" aria-label="Back to Today" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="text-heading">Settings</h1>
      </header>
      <div className="grid gap-4">
        <ProfileForm initial={{ name, units: profile.units, timeZone: profile.timeZone }} timeZones={allTimeZones()} />
        <Link href="/onboarding/you" className="card press flex min-h-16 items-center px-6 font-semibold">Goals, equipment and diet</Link>
        <Appearance />
        <Account email={email} />
      </div>
    </>
  );
}
