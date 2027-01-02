import { OUTLINES, centreOf } from "@/features/exercises/tier-badge";
import type { Division, Rank } from "./types";

type Point = readonly [number, number];
const STROKES: Record<Division, number> = { III: 3, II: 2, I: 1 };
/** Share of the outline where the setting ends, the stone begins, and its flat top begins. */
const [SETTING, STONE, TOP] = [0.87, 0.79, 0.44];
const mix = (share: number, other: "white" | "black") => `color-mix(in oklab, var(--tier) ${Math.round(Math.min(100, Math.max(0, share)))}%, ${other})`;
const path = (points: Point[]) => `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;

/** The shape in the badge's own box, grown or shrunk around its centre. */
function outlineOf(tier: Rank["tier"], share: number): Point[] {
  const centre = centreOf(tier);
  const fit = (value: number) => Math.round((value * 1.5 + 2) * 100) / 100;
  // A triangle has its centre low, so it would seem to float.
  const drop = tier === "bronze" ? 1.7 : 0;
  return OUTLINES[tier].map(([x, y]) => [fit(centre[0] + (x - centre[0]) * share), fit(centre[1] + (y - centre[1]) * share + drop)]);
}
/** One piece for each side between two outlines, lit from the top left like the figures. */
function band(outer: Point[], inner: Point[], shade: (light: number) => string) {
  return outer.map((from, index) => {
    const next = (index + 1) % outer.length, to = outer[next]!;
    const light = -((from[0] + to[0]) / 2 - 20 + ((from[1] + to[1]) / 2 - 20)) / 22;
    return <path key={index} d={path([from, to, inner[next]!, inner[index]!])} fill={shade(light)} />;
  });
}

/**
 * A muscle's rank: the tier's cut as a stone in a metal setting, with the division as a Roman numeral below.
 * An exercise's difficulty is a bare stone without a numeral, so the two never look alike. Always write the name next to it.
 */
export function RankMark({ rank: { tier, division }, className = "w-10" }: { rank: Pick<Rank, "tier" | "division">; className?: string }) {
  const [edge, setting, stone, top] = [1, SETTING, STONE, TOP].map((share) => outlineOf(tier, share)) as [Point[], Point[], Point[], Point[]];
  const count = division ? STROKES[division] : 0;
  const wide = count * 6 - 3;
  return (
    <svg viewBox="0 0 40 50" aria-hidden="true" className={`block shrink-0 ${className}`} style={{ "--tier": `var(--tier-${tier})` } as React.CSSProperties}>
      <path d={path(edge)} fill={mix(38, "black")} />
      {band(edge, setting, (light) => (light > 0 ? mix(72 - light * 30, "white") : mix(78 + light * 30, "black")))}
      {/* The stone is lit from the other side of its setting, which is what makes it look sunk in. */}
      {band(stone, top, (light) => (light > 0 ? mix(92 - light * 34, "white") : mix(84 + light * 34, "black")))}
      <path d={path(top)} fill={mix(74, "white")} />
      <path d={path([top[0]!, top[1]!, top[Math.floor(top.length / 2)]!])} fill="white" opacity="0.28" />
      {count > 0 ? (
        <g fill="var(--ink)">
          <path d={`M${20 - wide / 2 - 1.5} 40.5h${wide + 3}v1.5h${-wide - 3}zM${20 - wide / 2 - 1.5} 48h${wide + 3}v1.5h${-wide - 3}z`} />
          {Array.from({ length: count }, (_, index) => <path key={index} d={`M${20 - wide / 2 + index * 6} 41h3v8h-3z`} />)}
        </g>
      ) : <path d="M10 44.300h6l4-3.500 4 3.500h6v1.400h-6l-4 3.500-4-3.500h-6z" fill="var(--ink)" />}
    </svg>
  );
}

/** The empty setting, before there is a rank. */
export const NoRankMark = ({ className = "w-10" }: { className?: string }) => (
  <svg viewBox="0 0 40 50" aria-hidden="true" className={`block shrink-0 ${className}`}><circle cx="20" cy="20" r="14.500" fill="var(--well)" stroke="var(--bar-rest)" strokeWidth="1.500" strokeDasharray="3.200 2.860" /></svg>
);
