import { MUSCLES, type Muscle } from "./catalog";

type Media = { kind: string; src: string; frames: number };

/** Small finish position for lists. Without a figure it names the muscles, and never shows a different exercise. */
export function ExerciseThumb({ media, primary }: { media?: Media; primary: Muscle[] }) {
  if (media?.kind !== "strip") {
    return <span aria-hidden="true" className="grid size-24 shrink-0 place-items-center rounded-[1.375rem] bg-well p-2 text-center text-[0.8125rem] font-medium leading-tight text-mute">{MUSCLES[primary[0]!].name}</span>;
  }
  return (
    <span aria-hidden="true" className="block size-24 shrink-0 rounded-[1.375rem] bg-well bg-no-repeat"
      style={{ backgroundImage: `url(${media.src.replace("/exercises/", "/exercises/small/")})`, backgroundSize: "contain" }} />
  );
}

/** The finish position, large. */
export function ExerciseFigure({ name, media, className }: { name: string; media: Pick<Media, "src" | "frames">; className: string }) {
  return (
    <div role="img" aria-label={`${name}, finish position`} className={`aspect-square bg-no-repeat ${className}`}
      style={{ backgroundImage: `url(${media.src.replace("/exercises/", "/exercises/large/")})`, backgroundSize: "contain" }} />
  );
}
