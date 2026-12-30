"use client";
import { useEffect, useRef, useState } from "react";
import type { Muscle } from "./catalog";
import { MOVES, stillOf } from "./figure/moves";
import type { Stage } from "./figure/stage";
import { partsOf } from "./muscle-map";

/** One stage for the whole app. It loads when the first figure appears. */
let shared: Promise<Stage> | null = null;
/** Without a graphics chip the processor would draw every picture, and the whole page would crawl. */
function hasGraphicsChip() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
const openStage = () => (shared ??= import("./figure/stage").then(({ Stage: Kind }) => Kind.open()).catch((error: unknown) => { shared = null; throw error; }));
/** Set once a phone has shown it can't draw smoothly, so it isn't asked again until the app reopens. */
let tooSlow = false;
const isDark = () => { const chosen = document.documentElement.dataset.theme; return chosen ? chosen === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };

/** Degrees turned for each pixel dragged, so the near side of the figure keeps up with the finger. */
const TURN = 0.7;

/** An exercise performed live in 3D. Tap to pause, drag sideways to turn. A still picture stands in until it is ready. */
export function LiveFigure({ id, label, primary, secondary, onFail, className = "" }: { id: string; label: string; primary: Muscle[]; secondary: Muscle[]; onFail: () => void; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const drag = useRef<{ x: number; at: number; speed: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const fail = useRef(onFail);
  const wanted = useRef(true);
  useEffect(() => { fail.current = onFail; });
  const [main, help] = [partsOf(primary).join(), partsOf(secondary).join()];

  useEffect(() => {
    const holder = box.current!;
    let live = true;
    const undo: (() => void)[] = [];
    void (async () => {
      if (!shared && !tooSlow) tooSlow = !hasGraphicsChip();
      if (tooSlow) throw new Error("This phone draws too slowly");
      const own = await openStage();
      if (!live) return;
      own.stop();
      own.show(MOVES[id]!, { main: main.split(","), help: help.split(",") });
      own.size(holder.clientWidth, holder.clientHeight);
      own.theme(isDark());
      await own.warm();
      if (!live) return;
      stage.current = own;
      own.canvas.className = "absolute inset-0 size-full";
      holder.append(own.canvas);
      own.onLost = () => { shared = null; stage.current = null; setReady(false); if (attempt < 3) setAttempt(attempt + 1); else fail.current(); };
      own.onSlow = () => { own.stop(); tooSlow = true; fail.current(); };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { wanted.current = false; setPlaying(false); }
      own.play(false);

      // It only draws while someone can see it, which saves battery.
      let seen = true;
      const update = () => { if (seen && !document.hidden) own.play(wanted.current); else own.stop(); };
      const sight = new IntersectionObserver(([entry]) => { seen = entry!.isIntersecting; update(); });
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
    })().catch(() => { if (live) fail.current(); });
    return () => {
      live = false;
      undo.forEach((step) => step());
      const own = stage.current;
      stage.current = null;
      if (own?.canvas.parentNode === holder) { own.stop(); own.canvas.remove(); }
    };
  }, [id, main, help, attempt]);

  const toggle = () => {
    if (dragged.current) { dragged.current = false; return; }
    wanted.current = !playing;
    setPlaying(!playing);
    stage.current?.play(!playing);
  };
  const still = (dark: boolean) => <span className={`absolute inset-0 bg-contain bg-center bg-no-repeat ${dark ? "still-dark" : "still-light"}`} style={{ backgroundImage: `url(${stillOf(id, dark)})` }} />;
  return (
    <button
      type="button" onClick={toggle} aria-pressed={!playing} aria-label={`${playing ? "Pause" : "Play"} movement. ${label} Drag, or use the arrow keys, to turn the figure.`} data-figure={ready ? "live" : "still"}
      onPointerDown={(event) => { drag.current = { x: event.clientX, at: event.timeStamp, speed: 0, moved: false }; dragged.current = false; }}
      onPointerMove={(event) => {
        const now = drag.current;
        if (!now) return;
        const by = event.clientX - now.x;
        if (!now.moved && Math.abs(by) < 4) return;
        if (!now.moved) { now.moved = dragged.current = true; event.currentTarget.setPointerCapture(event.pointerId); }
        now.speed = now.speed * 0.6 + ((by * TURN) / Math.max(1, event.timeStamp - now.at)) * 1000 * 0.4;
        stage.current?.rotate(by * TURN);
        now.x = event.clientX;
        now.at = event.timeStamp;
      }}
      onPointerUp={(event) => { const now = drag.current; drag.current = null; if (now?.moved && event.timeStamp - now.at < 80) stage.current?.rotate(0, now.speed); }}
      onPointerCancel={() => { drag.current = null; dragged.current = false; }}
      onKeyDown={(event) => { const by = { ArrowLeft: -20, ArrowRight: 20 }[event.key]; if (by) { event.preventDefault(); stage.current?.rotate(by); } }}
      className={`select-none ${className.includes("touch-") ? "" : "touch-pan-y"} ${className}`}
    >
      <span ref={box} className="relative block size-full">{!ready && <>{still(false)}{still(true)}</>}</span>
    </button>
  );
}
