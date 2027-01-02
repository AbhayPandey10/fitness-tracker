import { GROUP_NAMES, MUSCLE_GROUPS, MUSCLE_IDS, MUSCLES, type MuscleGroup } from "@/features/exercises/catalog";
import { TIERS, tierName, type Tier } from "@/features/exercises/difficulty";
import { PaintedMap } from "@/features/exercises/muscle-map";

/** The approved figure from the front and the back, each muscle in the colour of its rank and striped without one, with a key. */
export function RankMap({ tiers, className = "" }: { tiers: Record<MuscleGroup, Tier | null>; className?: string }) {
  const of = (tier: Tier | null) => MUSCLE_IDS.filter((id) => tiers[MUSCLES[id].group] === tier);
  const used = TIERS.filter((tier) => of(tier).length);
  const empty = of(null);
  const ranked = MUSCLE_GROUPS.filter((group) => tiers[group]);
  const words = ranked.length ? ranked.map((group) => `${GROUP_NAMES[group]} ${tierName(tiers[group]!)}`).join(", ") : "No muscle has a rank yet";
  return (
    <span className={`block ${className}`}>
      <PaintedMap paint={[...(empty.length ? [{ colour: "transparent", muscles: empty, empty: true }] : []), ...used.map((tier) => ({ colour: `var(--map-${tier}, var(--tier-${tier}))`, muscles: of(tier) }))]} label={`Your ranks on the body, front and back. ${words}.`} />
      <span aria-hidden="true" className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 px-1.5 text-note text-mute">
        {used.toReversed().map((tier) => <span key={tier} className="flex items-center gap-1.5"><i className="map-key" style={{ backgroundColor: `var(--map-${tier}, var(--tier-${tier}))` }} />{tierName(tier)}</span>)}
        {empty.length > 0 && <span className="flex items-center gap-1.5"><i className="map-key empty" />Unranked</span>}
      </span>
    </span>
  );
}
