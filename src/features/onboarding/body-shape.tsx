import type { PHYSIQUES } from "./options";

type Shape = { shoulder: number; chest: number; waist: number; hip: number; arm: number; neck: number; belly: number };
const SHAPES: Record<keyof typeof PHYSIQUES, Shape> = {
  slim: { shoulder: 28, chest: 20, waist: 16, hip: 19, arm: 8, neck: 5.5, belly: 0 },
  slim_belly: { shoulder: 28, chest: 20.5, waist: 23.500, hip: 21.5, arm: 8, neck: 5.5, belly: 0.75 },
  average: { shoulder: 31, chest: 24, waist: 21, hip: 23, arm: 10, neck: 6.500, belly: 0 },
  heavier: { shoulder: 34, chest: 30, waist: 35, hip: 32, arm: 13, neck: 8, belly: 1 },
  muscular: { shoulder: 39, chest: 31, waist: 21, hip: 23.5, arm: 14.5, neck: 9, belly: 0 },
};

/** A plain mannequin seen from the front. Deliberately faceless and without judgement. */
export function BodyShape({ kind, className }: { kind: keyof typeof PHYSIQUES; className?: string }) {
  const { shoulder: s, chest: c, waist: w, hip: h, arm: a, neck: n, belly } = SHAPES[kind];
  const at = (x: number, y: number) => `${60 + x} ${y}`;
  const outline = [
    `M ${at(n, 28)} L ${at(n, 37)}`,
    `C ${at(n + 1, 43)} ${at(s * 0.55, 44)} ${at(s - 6, 48)} C ${at(s + 1, 51)} ${at(s, 64)} ${at(c + 1, 74)}`,
    `C ${at(c, 90)} ${at(w, 98)} ${at(w, 114)} C ${at(w, 127)} ${at(h, 132)} ${at(h, 146)} C ${at(h + 1, 166)} ${at(h - 2, 184)} ${at(h - 5, 206)}`,
    `L ${at(3, 206)} C ${at(3, 186)} ${at(1.5, 164)} ${at(0, 158)} C ${at(-1.5, 164)} ${at(-3, 186)} ${at(-3, 206)} L ${at(5 - h, 206)}`,
    `C ${at(2 - h, 184)} ${at(-h - 1, 166)} ${at(-h, 146)} C ${at(-h, 132)} ${at(-w, 127)} ${at(-w, 114)} C ${at(-w, 98)} ${at(-c, 90)} ${at(-c - 1, 74)}`,
    `C ${at(-s, 64)} ${at(-s - 1, 51)} ${at(6 - s, 48)} C ${at(-s * 0.55, 44)} ${at(-n - 1, 43)} ${at(-n, 37)} L ${at(-n, 28)} Z`,
  ].join(" ");
  const wide = Math.max(s, w + a / 2, h + a / 2);
  const arm = (sign: 1 | -1) => `M ${at(sign * (s - a / 2 - 0.5), 53 + a / 2)} C ${at(sign * (s + 2), 78)} ${at(sign * (wide + 2), 100)} ${at(sign * (wide + 3), 138)}`;
  const id = (name: string) => `${name}-${kind}`;
  return (
    <svg viewBox="0 0 120 200" aria-hidden="true" className={className}>
      <defs>
        {/* Light from the upper left, across the whole body. */}
        <linearGradient id={id("body")} gradientUnits="userSpaceOnUse" x1="26" y1="30" x2="100" y2="60">
          <stop stopColor="var(--body-light)" />
          <stop offset="1" stopColor="var(--body-shade)" />
        </linearGradient>
        <radialGradient id={id("belly")}>
          <stop stopColor="var(--body-light)" />
          <stop offset="1" stopColor="var(--body-light)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("fade")} x2="0" y2="1"><stop offset="0.7" stopColor="#fff" /><stop offset="0.97" /></linearGradient>
        <mask id={id("mask")}><rect width="120" height="200" fill={`url(#${id("fade")})`} /></mask>
      </defs>
      <g mask={`url(#${id("mask")})`} fill={`url(#${id("body")})`}>
        <path d={arm(-1)} fill="none" stroke={`url(#${id("body")})`} strokeWidth={a} strokeLinecap="round" />
        <path d={arm(1)} fill="none" stroke={`url(#${id("body")})`} strokeWidth={a} strokeLinecap="round" />
        <path d={outline} stroke="var(--body-gap)" strokeWidth="1.2" />
        {belly > 0 && <ellipse cx="57" cy="117" rx={w * 0.95} ry="27" fill={`url(#${id("belly")})`} opacity={belly} />}
        {kind === "muscular" && (
          <g fill="none" stroke="var(--body-shade)" strokeWidth="1.3" strokeLinecap="round" opacity="0.8">
            <path d={`M ${at(-24, 72)} Q ${at(-14, 82)} ${at(-1.5, 76)} M ${at(24, 72)} Q ${at(14, 82)} ${at(1.5, 76)}`} />
            <path d={`M ${at(0, 82)} L ${at(0, 124)} M ${at(-9, 93)} Q ${at(0, 96)} ${at(9, 93)} M ${at(-8, 107)} Q ${at(0, 110)} ${at(8, 107)}`} opacity="0.7" />
          </g>
        )}
        <ellipse cx="60" cy="17.5" rx="10" ry="13" stroke="var(--body-gap)" strokeWidth="1.2" />
      </g>
    </svg>
  );
}
