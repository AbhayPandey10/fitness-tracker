import type { Muscle } from "./catalog";
import { MuscleThumb } from "./muscle-map";

type Media = { kind: string; src: string; frames: number };
const frame = "size-24 shrink-0 rounded-[1.375rem] bg-well";

/** Raise the number whenever these pictures are drawn again, so phones fetch the new ones. */
const picture = (src: string, size: "small" | "large") => `url(${src.replace("/exercises/", `/exercises/${size}/`)}?v=6)`;

/** Small finish position for lists. Without a figure it shows the muscles, and never a different exercise. */
export function ExerciseThumb({ media, primary }: { media?: Media; primary: Muscle[] }) {
  if (media?.kind === "image") return <span aria-hidden="true" className={`block bg-cover bg-center ${frame}`} style={{ backgroundImage: `url(${media.src})` }} />;
  if (media?.kind !== "strip") return <MuscleThumb primary={primary} className={frame} />;
  return <span aria-hidden="true" className={`block bg-contain bg-no-repeat ${frame}`} style={{ backgroundImage: picture(media.src, "small") }} />;
}

/** The finish position, large. */
export function ExerciseFigure({ name, media, className }: { name: string; media: Pick<Media, "src" | "frames">; className: string }) {
  return (
    <div role="img" aria-label={`${name}, finish position`} className={`aspect-square bg-no-repeat ${className}`}
      style={{ backgroundImage: picture(media.src, "large"), backgroundSize: "contain" }} />
  );
}
