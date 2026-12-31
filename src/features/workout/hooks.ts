"use client";
import { useEffect, useState } from "react";

export const timeNow = () => Date.now();

/** The current time, ticking only while something on screen needs it. Real clock time, so it is right after the phone was locked. */
export function useClock(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick);
    const timer = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active]);
  return now;
}

/** Keeps the screen on where the browser allows it. The lock is lost whenever the app is hidden, so it is asked for again. */
export function useAwake() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | undefined;
    let live = true;
    const ask = async () => {
      if (document.visibilityState !== "visible" || !navigator.wakeLock) return;
      const next = await navigator.wakeLock.request("screen").catch(() => undefined);
      if (live) lock = next;
      else void next?.release();
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/** iPhones slide the keyboard over the page. This shrinks the screen to what is really visible, so the main button stays above it. */
export function useVisibleHeight() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    const fit = () => {
      if (view.scale > 1.01) return;
      root.style.setProperty("--view-height", `${view.height}px`);
      root.style.setProperty("--view-top", `${view.offsetTop}px`);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
      root.style.removeProperty("--view-height");
      root.style.removeProperty("--view-top");
    };
  }, []);
}

let sound: AudioContext | undefined;
/** Browsers only allow sound that was prepared by a tap, so call this from one. */
export function prepareSound() {
  try {
    sound ??= new AudioContext();
    void sound.resume();
  } catch {
    // No sound on this device. The buzz and the screen still tell.
  }
}
export function signal() {
  navigator.vibrate?.([180, 90, 180]);
  if (!sound || sound.state !== "running") return;
  for (const [delay, pitch] of [[0, 660], [0.16, 880]] as const) {
    const tone = sound.createOscillator();
    const volume = sound.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.18, sound.currentTime + delay);
    volume.gain.exponentialRampToValueAtTime(0.001, sound.currentTime + delay + 0.22);
    tone.connect(volume).connect(sound.destination);
    tone.start(sound.currentTime + delay);
    tone.stop(sound.currentTime + delay + 0.24);
  }
}

export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
