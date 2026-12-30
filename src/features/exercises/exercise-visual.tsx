"use client";
import { useState } from "react";
import { MUSCLES, type Muscle } from "./catalog";
import { isLive } from "./figure/live";
import { LiveFigure } from "./live-figure";
import { MuscleMap } from "./muscle-map";

type Media = { kind: string; src: string; frames: number };

/** The moving picture of an exercise: a live 3D figure, a frame strip, a video or a photo. Tap to pause. Without one it shows a muscle map, never a different exercise. */
export function ExerciseVisual({ id, name, media, primary, secondary = [], className = "" }: { id?: string; name: string; media: Media[]; primary: Muscle[]; secondary?: Muscle[]; className?: string }) {
  const [playing, setPlaying] = useState(true);
  const [broken, setBroken] = useState(false);
  const [flat, setFlat] = useState(false);
  const picture = media[0];
  const muscles = `Working muscles in red: ${primary.map((muscle) => MUSCLES[muscle].name.toLowerCase()).join(", ")}.`;
  if (isLive(id) && (!picture || picture.kind === "strip") && !flat) return <LiveFigure id={id} label={`${name}. ${muscles}`} primary={primary} secondary={secondary} onFail={() => setFlat(true)} className={className} />;
  // People's own files aren't stored on the phone, so without a connection the muscle map stands in.
  if (!picture || broken) return <MuscleMap primary={primary} secondary={secondary} className={className} />;
  const label = picture.kind === "strip" ? `${name}. ${muscles}` : name;
  // eslint-disable-next-line @next/next/no-img-element -- private and already the right size
  if (picture.kind === "image") return <img src={picture.src} alt={label} loading="lazy" onError={() => setBroken(true)} className={`rounded-card object-contain ${className}`} />;
  const body = picture.kind === "video"
    ? <video src={picture.src} autoPlay loop muted playsInline onError={() => setBroken(true)} aria-label={label} className="size-full rounded-card object-contain" ref={(video) => { if (video) void (playing ? video.play().catch(() => {}) : video.pause()); }} />
    : <span role="img" aria-label={label} className={`block size-full bg-no-repeat ${picture.frames > 1 ? "strip" : ""}`} style={{ backgroundImage: `url(${picture.src})`, backgroundSize: `${picture.frames * 100}% 100%`, "--frames": picture.frames, animationPlayState: playing ? "running" : "paused" } as React.CSSProperties} />;
  if (picture.kind === "strip" && picture.frames === 1) return <div className={className}>{body}</div>;
  return <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={!playing} aria-label={`${playing ? "Pause" : "Play"} movement. ${label}`} className={className}>{body}</button>;
}
