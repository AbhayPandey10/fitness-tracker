"use client";
import { useState } from "react";
import { MUSCLES, type Muscle } from "./catalog";

type Media = { kind: string; src: string; frames: number };

/** The moving picture of an exercise: a frame strip or a video. Tap to pause. Without one it names the muscles, and never shows a different exercise. */
export function ExerciseVisual({ name, media, primary, className = "" }: { name: string; media: Media[]; primary: Muscle[]; className?: string }) {
  const [playing, setPlaying] = useState(true);
  const picture = media[0];
  const muscles = primary.map((muscle) => MUSCLES[muscle].name).join(", ");
  if (!picture) {
    return (
      <div className={`grid content-center justify-items-center text-center ${className}`}>
        <p className="text-note text-mute">Works</p>
        <p className="text-heading font-semibold tracking-[-0.04em]">{muscles}</p>
      </div>
    );
  }
  const moves = picture.kind === "video" || picture.frames > 1;
  const label = `${name}. Working muscles in red: ${muscles}.`;
  const body = picture.kind === "video"
    ? <video src={picture.src} autoPlay loop muted playsInline aria-label={label} className="size-full object-contain" ref={(video) => { if (video) void (playing ? video.play().catch(() => {}) : video.pause()); }} />
    : <span role="img" aria-label={label} className={`block size-full bg-no-repeat ${picture.frames > 1 ? "strip" : ""}`} style={{ backgroundImage: `url(${picture.src})`, backgroundSize: `${picture.frames * 100}% 100%`, "--frames": picture.frames, animationPlayState: playing ? "running" : "paused" } as React.CSSProperties} />;
  if (!moves) return <div className={className}>{body}</div>;
  return <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={!playing} aria-label={`${playing ? "Pause" : "Play"} movement. ${label}`} className={className}>{body}</button>;
}
