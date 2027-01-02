import { tierIndex, tierName, type Tier } from "./difficulty";

/** Each tier has its own cut, so the shape alone tells them apart. Facets are drawn from the outline to the centre. */
const point = (count: number, radius: number, turn = 0) => (index: number) => {
  const angle = ((index / count) * 360 + turn - 90) * (Math.PI / 180);
  // Rounded, because browsers and the server differ in the last digits.
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return [round(12 + radius * Math.cos(angle)), round(12 + radius * Math.sin(angle))] as const;
};
const ring = (count: number, radius: number, turn = 0) => Array.from({ length: count }, (_, index) => point(count, radius, turn)(index));
const star = (count: number, outer: number, inner: number) => Array.from({ length: count * 2 }, (_, index) => point(count * 2, index % 2 ? inner : outer)(index));
export const OUTLINES: Record<Tier, (readonly [number, number])[]> = {
  iron: ring(4, 10.5, 45),
  bronze: ring(3, 11.5),
  silver: ring(4, 11),
  gold: ring(5, 11),
  platinum: ring(6, 10.8),
  diamond: [[6, 4], [18, 4], [22.5, 10], [12, 22], [1.500, 10]],
  master: star(4, 11.5, 5.8),
  legendary: star(8, 11.8, 8),
};

export const centreOf = (tier: Tier): readonly [number, number] => (tier === "diamond" ? [12, 10] : [12, 12]);

export function TierMark({ tier, className = "size-4" }: { tier: Tier; className?: string }) {
  const outline = OUTLINES[tier];
  const centre = centreOf(tier);
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} style={{ color: `var(--tier-${tier})` }}>
      {outline.map((from, index) => {
        const to = outline[(index + 1) % outline.length]!;
        // Light falls from the top left, as it does on the figures.
        const facing = (from[0] + to[0]) / 2 - 12 + ((from[1] + to[1]) / 2 - 12);
        return <path key={index} d={`M${from[0]} ${from[1]}L${to[0]} ${to[1]}L${centre[0]} ${centre[1]}Z`} fill={`color-mix(in oklab, currentColor ${Math.round(78 - facing * 1.6)}%, ${facing > 0 ? "black" : "white"})`} />;
      })}
    </svg>
  );
}

/** Difficulty of an exercise. The name is always shown, so it never depends on colour. `full` also writes "difficulty", for screens where a muscle's rank could be meant. */
export function DifficultyBadge({ tier, full = false }: { tier: Tier; full?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-note font-medium text-mute" title={`Difficulty ${tierIndex(tier) + 1} of 8`}>
      <TierMark tier={tier} />
      {full ? <span>{tierName(tier)} difficulty</span> : <span><span className="sr-only">Difficulty: </span>{tierName(tier)}</span>}
    </span>
  );
}
