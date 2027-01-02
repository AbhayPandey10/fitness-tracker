"use client";
import { NewRecords } from "@/features/progress/new-records";
import { OfferCard } from "@/features/progress/offer-card";
import { SetChecks } from "@/features/progress/set-checks";
import type { Offer, PersonalRecord, SetCheck } from "@/features/progress/types";
import { RankUps } from "@/features/ranks/rank-up";
import type { RankUp } from "@/features/ranks/types";
import type { Units } from "@/lib/units";

export type Result = { records: PersonalRecord[]; checks: SetCheck[]; offers: Offer[]; /** Muscles whose rank went up with this workout. Only the server knows. */ ranks?: RankUp[] };

/** After saving, only when there is something to see: what was beaten, numbers to check, and a next step to decide on. */
export function SavedView({ result: { records, checks, offers, ranks = [] }, kept, units, onDone }: { result: Result; /** Still only on this phone */ kept: boolean; units: Units; onDone: () => void }) {
  return (
    <main className="arrive mx-auto max-w-lg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+3.5rem)]">
      <h1 className="px-1.5 text-heading">{ranks.length ? (ranks.length === 1 ? "A new rank" : `${ranks.length} new ranks`) : records.length ? (records.length === 1 ? "A new record" : `${records.length} new records`) : kept ? "Saved on this phone" : "Workout saved"}</h1>
      <p role="status" className="mt-3 px-1.5 text-mute">{kept ? "There is no connection right now. Your workout will sync by itself the next time you open the app online." : records.length || ranks.length ? "Your workout is saved." : checks.length ? "One number needs a look." : "There is a next step for your plan."}</p>
      <div className="mt-6 grid gap-4 empty:hidden">
        {ranks.length > 0 && <RankUps ups={ranks} />}
        {records.length > 0 && ranks.length > 0 && <h2 className="px-1.5 pt-3 text-title">{records.length === 1 ? "A new record" : `${records.length} new records`}</h2>}
        {records.length > 0 && <NewRecords records={records} units={units} grow />}
        {checks.length > 0 && <div className="-mb-4"><SetChecks checks={checks} units={units} /></div>}
        {offers.map((offer) => <OfferCard key={`${offer.from}-${offer.to}`} offer={offer} />)}
      </div>
      {/* Without a connection only a full page load reaches the copy of Today that the phone keeps. */}
      {kept ? <a href="/today" className="pill press mt-6">Done</a> : <button type="button" onClick={onDone} className="pill press mt-6">Done</button>}
    </main>
  );
}
