"use client";
import { useEffect, useRef, useState } from "react";
import type { Muscle } from "./catalog";
import { ahead, settle, type Touch } from "./figure/ahead";
import { stillOf, type LiveId } from "./figure/live";
import type { MOVES } from "./figure/moves";
import type { Stage } from "./figure/stage";
import { partsOf } from "./muscle-map";

type Drawing = { stage: Stage; moves: typeof MOVES };
/** One stage for the whole app. It loads when the first figure appears. */
let shared: Promise<Drawing> | null = null;
/** Tells the figure on the page why it can't go on: another figure took the stage, the phone took the drawing surface back, or drawing is too slow. */
type Reason = "taken" | "lost" | "slow";
let holding: ((reason: Reason) => void) | null = null;
/** Set once a phone has shown it can't draw smoothly, so it isn't asked again until the app reopens. */
let tooSlow = false;
/** The drawing surface went while the model was loading. */
const LOST = new Error("The drawing surface was lost");
const openStage = () => (shared ??= Promise.all([import("./figure/stage"), import("./figure/moves")]).then(async ([{ Stage: Kind }, { MOVES: moves }]) => {
  const stage = await Kind.open();
  if (stage.lost) { stage.close(); throw LOST; }
  const end = (reason: Reason) => { shared = null; stage.close(); holding?.(reason); };
  stage.onLost = () => end("lost");
  stage.onSlow = () => { tooSlow = true; end("slow"); };
  return { stage, moves };
}).catch((error: unknown) => { shared = null; throw error; }));

/** Without a graphics chip the processor would draw every picture, and the whole page would crawl. */
function hasGraphicsChip() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
const isDark = () => { const chosen = document.documentElement.dataset.theme; return chosen ? chosen === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };

const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Degrees turned for each pixel dragged, so the near side of the figure keeps up with the finger. */
const TURN = 1;

/** An exercise performed live in 3D. Tap to pause, drag sideways to turn. A still picture stands in until it is ready. */
export function LiveFigure({ id, label, primary, secondary, onFail, className = "" }: { id: LiveId; label: string; primary: Muscle[]; secondary: Muscle[]; onFail: () => void; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const drag = useRef<{ finger: number; last: [Touch, Touch, Touch]; speed: number; moved: boolean; guess: number; resting: boolean } | null>(null);
  const dragged = useRef(false);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const fail = useRef(onFail);
  const wanted = useRef(true);
  /** Quick losses in a row. A few mean this phone can't keep a figure going. */
  const losses = useRef(0);
  const taken = useRef(false);
  /** Once someone has pressed play or pause, that decides, not the phone's setting for less motion. */
  const chosen = useRef(false);
  useEffect(() => { fail.current = onFail; });
  const [main, help] = [partsOf(primary).join(), partsOf(secondary).join()];

  useEffect(() => {
    const holder = box.current!;
    let live = true;
    let since = Infinity;
    const undo: (() => void)[] = [];
    const release = () => {
      undo.splice(0).forEach((step) => step());
      if (holding === stopped) holding = null;
      stage.current = null;
      setReady(false);
    };
    const stopped = (reason: Reason) => {
      release();
      if (reason === "taken") { taken.current = true; wanted.current = false; setPlaying(false); }
      if (reason === "lost") losses.current = performance.now() - since < 10_000 ? losses.current + 1 : 0;
      if (reason === "slow" || losses.current > 2) fail.current();
      else if (reason === "lost") setAttempt((count) => count + 1);
    };
    void (async () => {
      // Drawing surfaces are taken from pages in the background, so wait until someone looks.
      if (document.hidden) await new Promise((done) => document.addEventListener("visibilitychange", done, { once: true }));
      if (!live) return;
      if (!shared && !tooSlow) tooSlow = !hasGraphicsChip();
      if (tooSlow) throw new Error("This phone draws too slowly");
      const { stage: own, moves } = await openStage();
      if (!live) return;
      holding?.("taken");
      holding = stopped;
      undo.push(() => { own.stop(); own.canvas.remove(); });
      own.show(moves[id], { main: main.split(","), help: help.split(",") });
      own.size(holder.clientWidth, holder.clientHeight);
      own.theme(isDark());
      await own.warm();
      if (!live || holding !== stopped) return;
      stage.current = own;
      since = performance.now();
      own.canvas.className = "absolute inset-0 size-full";
      holder.append(own.canvas);
      if (isCalm() && !chosen.current) { wanted.current = false; setPlaying(false); }
      own.play(false);

      // It only draws while someone can see it, which saves battery.
      let seen = true;
      const update = () => { if (seen && !document.hidden) own.play(wanted.current); else own.stop(); };
      const sight = new IntersectionObserver((entries) => { seen = entries.at(-1)!.isIntersecting; update(); });
      sight.observe(holder);
      const shape = new ResizeObserver(() => own.size(holder.clientWidth, holder.clientHeight));
      shape.observe(holder);
      const colours = () => own.theme(isDark());
      const theme = new MutationObserver(colours);
      theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
      const system = matchMedia("(prefers-color-scheme: dark)");
      system.addEventListener("change", colours);
      document.addEventListener("visibilitychange", update);
      undo.push(() => { sight.disconnect(); shape.disconnect(); theme.disconnect(); system.removeEventListener("change", colours); document.removeEventListener("visibilitychange", update); });
      update();
      setReady(true);
    })().catch((error: unknown) => { if (live) { if (error === LOST) stopped("lost"); else fail.current(); } });
    return () => { live = false; release(); };
  }, [id, main, help, attempt]);

  const toggle = () => {
    if (dragged.current) { dragged.current = false; return; }
    chosen.current = true;
    wanted.current = !playing;
    setPlaying(!playing);
    if (taken.current) { taken.current = false; setAttempt((count) => count + 1); } else stage.current?.play(!playing);
  };
  /** Turns to where the finger is, plus a guess of where it is going. The guess is always given back, so the figure ends exactly under the finger. */
  const follow = (by: number, guess: number) => {
    const now = drag.current!;
    const change = by + guess - now.guess;
    if (change) stage.current?.rotate(change * TURN);
    now.guess = guess;
  };
  const rest = (time: number) => {
    const now = drag.current;
    if (!now) return;
    const guess = settle(now.guess, time - now.last[2].at);
    if (guess !== now.guess) follow(0, guess);
    now.resting = guess !== 0;
    if (guess) requestAnimationFrame(rest);
  };
  const still = (dark: boolean) => <span className={`absolute inset-0 bg-contain bg-center bg-no-repeat ${dark ? "still-dark" : "still-light"}`} style={{ backgroundImage: `url(${stillOf(id, dark)})` }} />;
  return (
    <button
      type="button" onClick={toggle} aria-pressed={!playing} aria-label={`${playing ? "Pause" : "Play"} movement. ${label} Drag, or use the arrow keys, to turn the figure.`} data-figure={ready ? "live" : "still"}
      onPointerDown={(event) => {
        if (drag.current && !event.isPrimary) return;
        // A new press after a lift nobody told us about.
        if (drag.current) follow(0, 0);
        const start = { x: event.clientX, at: event.timeStamp };
        drag.current = { finger: event.pointerId, last: [start, start, start], speed: 0, moved: false, guess: 0, resting: false };
        // Touching a gliding figure catches it, which is not a tap to pause.
        dragged.current = stage.current?.hold() ?? false;
      }}
      onPointerMove={(event) => {
        const now = drag.current;
        if (now?.finger !== event.pointerId) return;
        // Let go outside the figure, so nobody told us.
        if (!event.buttons) { follow(0, 0); drag.current = null; stage.current?.letGo(); return; }
        const [, before, last] = now.last;
        const touch = { x: event.clientX, at: event.timeStamp };
        const by = touch.x - last.x;
        if (!now.moved && Math.abs(by) < 3) return;
        if (!now.moved) { now.moved = dragged.current = true; event.currentTarget.setPointerCapture(event.pointerId); }
        now.speed = now.speed * 0.6 + ((by * TURN) / Math.max(1, touch.at - last.at)) * 1000 * 0.4;
        now.last = [before, last, touch];
        follow(by, ahead(before, last, touch));
        if (now.guess && !now.resting) { now.resting = true; requestAnimationFrame(rest); }
      }}
      onPointerUp={(event) => {
        const now = drag.current;
        if (now?.finger !== event.pointerId) return;
        const speed = now.moved && event.timeStamp - now.last[2].at < 80 && !isCalm() ? now.speed : 0;
        // A glide carries straight on from the guess.
        if (!speed) follow(0, 0);
        drag.current = null;
        stage.current?.letGo(speed);
      }}
      onPointerCancel={() => { if (drag.current) follow(0, 0); drag.current = null; dragged.current = false; stage.current?.letGo(); }}
      onKeyDown={(event) => { dragged.current = false; const by = { ArrowLeft: -20, ArrowRight: 20 }[event.key]; if (by) { event.preventDefault(); stage.current?.rotate(by); } }}
      className={`select-none ${className.includes("touch-") ? "" : "touch-pan-y"} ${className}`}
    >
      <span ref={box} className="relative block size-full">{!ready && <>{still(false)}{still(true)}</>}</span>
    </button>
  );
}
