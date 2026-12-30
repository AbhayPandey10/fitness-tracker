import { MUSCLES, type Muscle } from "./catalog";

/** The picture layer for each muscle, and where to look for it. Hip flexors sit too deep to show. */
const LAYERS: Record<Muscle, { file: string; back?: boolean; legs?: boolean } | null> = {
  chest: { file: "chest" }, upper_chest: { file: "chest" }, lats: { file: "lats", back: true }, mid_back: { file: "midback", back: true }, traps: { file: "traps", back: true }, lower_back: { file: "lback", back: true },
  front_delts: { file: "fdelt" }, side_delts: { file: "sdelt" }, rear_delts: { file: "rdelt", back: true }, biceps: { file: "biceps" }, triceps: { file: "triceps", back: true }, forearms: { file: "forearms" },
  abs: { file: "abs" }, obliques: { file: "obliques" }, hip_flexors: null, glutes: { file: "glutes", back: true }, abductors: { file: "glutes", back: true }, quads: { file: "quads", legs: true }, adductors: { file: "adductors", legs: true },
  hamstrings: { file: "hams", back: true, legs: true }, calves: { file: "calves", back: true, legs: true },
};
/** Raise this whenever scripts/figure-pictures.mts draws new pictures, so phones fetch them. */
const fileOf = (name: string) => `/figures/muscles/${name}.webp?v=3`;
/** Every layer, so the phone can store them all for use without a connection. */
export const MUSCLE_FILES = ["body", ...new Set(Object.values(LAYERS).flatMap((layer) => layer?.file ?? []))].map(fileOf);
/** The parts of the 3D figure to light up. */
export const partsOf = (muscles: Muscle[]) => [...new Set(muscles.flatMap((muscle) => LAYERS[muscle]?.file ?? []))];
const names = (muscles: Muscle[]) => muscles.map((muscle) => MUSCLES[muscle].name.toLowerCase()).join(", ");

function Layers({ primary, secondary, style }: { primary: Muscle[]; secondary: Muscle[]; style: React.CSSProperties }) {
  const main = partsOf(primary);
  const layer = (file: string, opacity = 1) => <span key={file} className="absolute inset-0 bg-no-repeat" style={{ ...style, opacity, backgroundImage: `url(${fileOf(file)})` }} />;
  return <>{layer("body")}{partsOf(secondary).filter((file) => !main.includes(file)).map((file) => layer(file, 0.45))}{main.map((file) => layer(file))}</>;
}

/** Front and back of the body with the working muscles in red and helpers in lighter red. */
export function MuscleMap({ primary, secondary = [], className = "" }: { primary: Muscle[]; secondary?: Muscle[]; className?: string }) {
  return (
    <span role="img" aria-label={`Muscle map. Works ${names(primary)}.${secondary.length ? ` Helps: ${names(secondary)}.` : ""}`} className={`relative block ${className}`}>
      <Layers primary={primary} secondary={secondary} style={{ backgroundSize: "contain", backgroundPosition: "center" }} />
    </span>
  );
}

/** The part of the body that matters, close up. */
export function MuscleThumb({ primary, className = "" }: { primary: Muscle[]; className?: string }) {
  const at = primary.map((muscle) => LAYERS[muscle]).find(Boolean) ?? { file: "abs" };
  return <span aria-hidden="true" className={`relative block overflow-hidden ${className}`}><Layers primary={primary} secondary={[]} style={{ backgroundSize: "200% auto", backgroundPosition: `${at.back ? 100 : 0}% ${at.legs ? 100 : at.file === "glutes" ? 52 : 4}%` }} /></span>;
}
