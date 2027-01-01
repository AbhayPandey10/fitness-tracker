"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Message } from "@/components/collapse";
import { isLive, MODEL_FILES, stillOf } from "@/features/exercises/figure/live";
import { MUSCLE_FILES } from "@/features/exercises/muscle-map";
import { all, remove } from "./store";
import { loadBundle, syncWorkouts } from "./sync";

/** Sends finished workouts and stores the next one, so it opens without a connection. */
export function KeepReady({ owner, workoutKey }: { owner: string; workoutKey?: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    const work = async () => {
      const { sent, left, reason } = await syncWorkouts();
      if (!live) return;
      setNote(left && reason === "refused" ? "A workout on this phone couldn't be saved. It is still here, and we'll keep trying." : left ? "A workout on this phone is waiting to sync." : "");
      if (sent) router.refresh();
      for (const bundle of await all("bundles")) if (bundle.owner !== owner || bundle.key !== workoutKey) await remove("bundles", bundle.key);
      if (!workoutKey) return;
      const { bundle } = await loadBundle(workoutKey);
      // The service worker keeps every figure that passes through it.
      const controller = navigator.serviceWorker?.controller;
      if (!bundle || !controller) return;
      controller.postMessage("keep-workout-page");
      // The player offers the swaps too, and they have to work without a connection as well.
      const cards = bundle.exercises.flatMap((item) => [item, ...item.swaps]);
      // A strip only stands in for a figure that can't be drawn, so swaps with a figure do without. They would triple the download.
      const strips = cards.filter((item) => bundle.exercises.some((planned) => planned === item) || !isLive(item.exerciseId)).flatMap((item) => item.media.filter((media) => media.kind === "strip").map((media) => media.src));
      const moving = cards.map((item) => item.exerciseId).filter(isLive);
      if (moving.length) await Promise.all([import("@/features/exercises/figure/stage"), import("@/features/exercises/figure/moves")]).catch(() => {});
      // Code that loaded before the service worker took over hasn't passed through it yet.
      const code = moving.length ? performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.startsWith(`${location.origin}/_next/static/`)) : [];
      const figures = moving.length ? [...MODEL_FILES, ...moving.flatMap((id) => [stillOf(id, false), stillOf(id, true)])] : [];
      for (const src of new Set([...MUSCLE_FILES, ...code, ...figures, ...strips])) await fetch(src).catch(() => {});
    };
    const start = () => void work().catch(() => {});
    start();
    window.addEventListener("online", start);
    return () => {
      live = false;
      window.removeEventListener("online", start);
    };
  }, [owner, workoutKey, router]);
  return <Message className="px-1.5 pt-4 text-note text-mute">{note}</Message>;
}
