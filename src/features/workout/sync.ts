import { mergeSessions } from "./session";
import { all, get, put, replaceSession, settle } from "./store";
import type { Bundle, Session } from "./types";

/** Tells an open player that its workout was merged with a newer copy, so its next set doesn't undo that. */
export const MERGED = "workout-merged";
export type Merged = { /** editedAt of the copy it replaces */ from: string; session: Session };

export type SyncResult = { sent: number; left: number; reason: "" | "offline" | "signed-out" | "refused" };
let running: Promise<SyncResult> | undefined;

const timeout = (ms: number) => { const stop = new AbortController(); setTimeout(() => stop.abort(), ms); return stop.signal; };

/** Sends every changed workout. The phone's copy is only let go once the server has the same one. */
export function syncWorkouts(): Promise<SyncResult> {
  // A pass that already started may have missed the newest change, so another one follows it.
  const pass = (running ? running.catch(() => {}).then(send) : send()).finally(() => { if (running === pass) running = undefined; });
  return (running = pass);
}

async function send(): Promise<SyncResult> {
  const waiting = (await all("sessions")).filter((record) => record.dirty);
  const result: SyncResult = { sent: 0, left: waiting.length, reason: "" };
  for (const { id, owner, session: first } of waiting) {
    let session = first;
    let response: Response;
    let newer: Session | undefined;
    const push = async () => {
      response = await fetch(`/api/workouts/${id}`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Owner": owner }, body: JSON.stringify(session), signal: timeout(15_000) });
      newer = response.ok ? ((await response.json()) as { session?: Session }).session : undefined;
      return response;
    };
    try {
      response = await push();
      // The server has a newer copy, such as a correction made elsewhere. Both are kept together and sent again.
      if (newer) {
        const both = mergeSessions(newer, session);
        if (!(await replaceSession(id, session.editedAt, both))) continue;
        window.dispatchEvent(new CustomEvent<Merged>(MERGED, { detail: { from: session.editedAt, session: both } }));
        session = both;
        response = await push();
      }
    } catch {
      return { ...result, reason: "offline" };
    }
    if (response.status === 401 || response.status === 409) return { ...result, reason: "signed-out" };
    if (!response.ok || newer) {
      result.reason = "refused";
      continue;
    }
    if (await settle(id, session.editedAt)) result.left--;
    result.sent++;
  }
  return result;
}

/** The planned workout: fresh from the server when it answers quickly, otherwise the copy on this phone. */
export async function loadBundle(key: string): Promise<{ bundle: Bundle | null; signedOut: boolean }> {
  const local = await get("bundles", key).catch(() => undefined);
  try {
    if (!navigator.onLine && local) return { bundle: local, signedOut: false };
    const response = await fetch(`/api/workouts/plan/${encodeURIComponent(key)}`, { signal: timeout(local ? 2500 : 15_000) });
    if (response.status === 401) return { bundle: null, signedOut: true };
    if (response.ok) {
      const bundle = (await response.json()) as Bundle;
      await put("bundles", bundle).catch(() => {});
      return { bundle, signedOut: false };
    }
    if (response.status === 404) return { bundle: null, signedOut: false };
  } catch {
    // Fall through to the copy on this phone.
  }
  return { bundle: local ?? null, signedOut: false };
}
