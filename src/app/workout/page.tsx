import type { Metadata } from "next";
import { Suspense } from "react";
import { Player, PlayerLoading } from "@/features/workout/player";

export const metadata: Metadata = { title: "Workout" };

/** An empty page that holds nothing private, so the phone can keep it for offline use. The workout is loaded in the browser. */
export default function WorkoutPlayer() {
  return <Suspense fallback={<PlayerLoading />}><Player /></Suspense>;
}
