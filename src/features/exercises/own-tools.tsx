"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Collapse, Message } from "@/components/collapse";
import { archiveExercise, restoreExercise } from "./actions";

const MAX_BYTES = 20 * 1024 * 1024;

/** For exercises the person added: a picture or video, changes, and archiving. */
export function OwnTools({ id, archived, hasMedia }: { id: string; archived: boolean; hasMedia: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [reply, setReply] = useState<{ ok: boolean; note: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const run = (task: () => Promise<{ ok: boolean; note: string }>) =>
    start(async () => {
      setReply(null);
      setReply(await task().catch(() => ({ ok: false, note: "That didn't work. Check your connection and try again." })));
      setAsking(false);
      router.refresh();
    });
  const send = (file: File) =>
    run(async () => {
      if (file.size > MAX_BYTES) return { ok: false, note: "That file is over 20 MB. Choose a smaller one or trim the video." };
      const response = await fetch(`/api/exercises/${id}/media`, { method: "POST", body: file });
      return response.ok ? { ok: true, note: "Your picture is saved. Only you can see it." } : { ok: false, note: ((await response.json()) as { error: string }).error };
    });
  return (
    <section className="mt-8 px-1.5">
      <h2 className="text-title">Your exercise</h2>
      <p className="mt-2 text-mute">Only you can see it. {hasMedia ? "" : "Until you add a photo or video, it shows the muscles it works."}</p>
      <input ref={input} type="file" hidden aria-label="Photo or video" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) send(file); }} />
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" disabled={busy} className="pill-quiet press bg-card shadow-float disabled:opacity-60" onClick={() => input.current?.click()}>{hasMedia ? "Change photo or video" : "Add a photo or video"}</button>
        {hasMedia && <button type="button" disabled={busy} className="pill-quiet press bg-card shadow-float disabled:opacity-60" onClick={() => run(async () => ((await fetch(`/api/exercises/${id}/media`, { method: "DELETE" })).ok ? { ok: true, note: "Removed." } : { ok: false, note: "That didn't work. Try again." }))}>Remove it</button>}
        {!archived && <Link href={`/exercises/${id}/edit`} className="pill-quiet press bg-card shadow-float">Edit</Link>}
        {archived ? <button type="button" disabled={busy} className="pill-quiet press bg-card shadow-float disabled:opacity-60" onClick={() => run(() => restoreExercise(id))}>Bring it back</button>
          : !asking && <button type="button" disabled={busy} className="pill-quiet press bg-card shadow-float disabled:opacity-60" onClick={() => { setReply(null); setAsking(true); }}>Archive</button>}
      </div>
      <Collapse open={asking}>{asking && <div className="pt-4">
        <div className="border-l-2 border-ink pl-4">
          <p>It leaves your library, and upcoming workouts that use it get the closest match. Past workouts keep it, and you can bring it back.</p>
          <div className="mt-3 flex gap-2.5"><button type="button" disabled={busy} className="pill-quiet press disabled:opacity-60" onClick={() => run(() => archiveExercise(id))}>Archive it</button><button type="button" className="press min-h-12 px-3 font-semibold" onClick={() => setAsking(false)}>Keep it</button></div>
        </div>
      </div>}</Collapse>
      <Message role={reply?.ok === false ? "alert" : "status"} className={`pt-4 ${reply?.ok === false ? "text-danger" : "text-mute"}`}>{busy ? "Saving" : reply?.note}</Message>
    </section>
  );
}
