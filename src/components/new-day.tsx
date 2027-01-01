"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { dayIn } from "@/lib/days";

/**
 * An app left open overnight still shows yesterday. When it comes back into view on another day or in another hour, this gets a fresh page.
 * `home` is where the current day lives. Leave it out when the person chose to look at an earlier day.
 */
export function NewDay({ day, timeZone, home }: { day: string; timeZone: string; home?: "/diet" | "/today" }) {
  const router = useRouter();
  useEffect(() => {
    const hourNow = () => Math.floor(Date.now() / 3_600_000);
    let hour = hourNow();
    const look = () => {
      // A phone often wakes before its connection does. The "online" event tries again.
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const moved = !!home && dayIn(timeZone) !== day;
      if (!moved && hourNow() === hour) return;
      hour = hourNow();
      if (moved) router.replace(home);
      router.refresh();
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => { document.removeEventListener("visibilitychange", look); window.removeEventListener("online", look); };
  }, [day, timeZone, home, router]);
  return null;
}
