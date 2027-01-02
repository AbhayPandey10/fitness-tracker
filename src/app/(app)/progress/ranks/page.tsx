import type { Metadata } from "next";
import Link from "next/link";
import { BackHeader } from "@/components/back-header";
import { AnatomyCredit } from "@/components/credit";
import { Details } from "@/components/details";
import { Icon } from "@/components/icons";
import { TIERS, tierName } from "@/features/exercises/difficulty";
import { PauseCard } from "@/features/pause/pause-card";
import { ranksOrNull } from "@/features/ranks/queries";
import { RankList } from "@/features/ranks/rank-list";
import { RankMap } from "@/features/ranks/rank-map";
import { RankMark } from "@/features/ranks/rank-mark";
import { noteText, tiersByGroup } from "@/features/ranks/text";
import { dayIn, formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your rank" };

const RULES = [
  "A rank needs three different days with that muscle. Your best three days from the last 12 weeks count.",
  "One lucky set can't decide it, and numbers that look mistyped wait until you confirm them.",
  "Heavier people need to lift more, but not in full proportion.",
  "Bands, cables and machines go up to Gold I, because they differ too much to prove more.",
  "Your rank holds for 8 weeks without training that muscle. After that it slowly goes down, and a few good workouts bring it back. Your highest rank stays.",
  "Each tier has three divisions, from III up to I. Legendary has none, and most people never reach it.",
];

export default async function RanksPage() {
  const user = await requireUser();
  const today = dayIn(user.profile.timeZone);
  const ranks = await ranksOrNull(user);
  return (
    <>
      <BackHeader href="/progress" label="Back to Progress" title="Your rank">An estimate for motivation, from the sets you log. It says how strong a muscle is, not how hard an exercise is.</BackHeader>
      {!ranks ? <p className="px-1.5 text-mute">Your ranks can&apos;t be worked out right now. Your workouts are safe, so please try again later.</p> : <>
      <RankMap tiers={tiersByGroup(ranks)} className="mx-auto w-full max-w-md" />
      {ranks.notes.length > 0 && <div className="mt-4 grid gap-2">{ranks.notes.map((note) => <div key={note} className="border-l-2 border-ink pl-4"><p className="text-pretty">{noteText(note)}</p>{note === "sex" && <Link href="/onboarding/you" className="press inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Open your setup</Link>}</div>)}</div>}
      <div className="mt-5"><RankList ranks={ranks} units={user.profile.units} today={today} /></div>
      {ranks.rulesSince && <p className="mt-3 px-1.5 text-note text-mute">The rank rules were updated on {formatDay(ranks.rulesSince, { day: "numeric", month: "long", year: "numeric" })}, so some of your ranks changed then.</p>}
      <div className="mt-6"><PauseCard pause={ranks.pause} pauses={ranks.pauses} today={today} /></div>
      </>}
      <Details className="mt-6 px-1.5" summaryClass="min-h-14 gap-2 font-semibold" summary={<>How ranks work<Icon name="back" className="turn size-4 -rotate-90" /></>}>
        <ol className="grid grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] gap-y-5 py-3">{TIERS.map((tier) => <li key={tier} className="grid justify-items-center gap-1.5 text-note"><RankMark rank={{ tier, division: tier === "legendary" ? null : "II" }} className="w-12" />{tierName(tier)}</li>)}</ol>
        <ul className="grid gap-3 pb-4 pt-3 text-mute">{RULES.map((rule) => <li key={rule}>{rule}</li>)}</ul>
      </Details>
      <AnatomyCredit />
    </>
  );
}
