/* eslint-disable @next/next/no-img-element -- Private pictures never go through an image service. */
"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Message, Swap } from "@/components/collapse";
import { Segmented } from "@/components/segmented";
import { Sheet } from "@/components/sheet";
import { formatDay, type Day } from "@/lib/days";
import { dayNumber } from "./chart-math";
import { smaller } from "./photo-file";
import { PHOTO_VIEWS, type Photo, type Photos, type PhotoView } from "./types";

const VIEWS: Record<PhotoView, string> = { front: "Front", side: "Side", back: "Back" };
const options = PHOTO_VIEWS.map((value) => ({ value, label: VIEWS[value] }));
const long = (day: Day) => formatDay(day, { day: "numeric", month: "long", year: "numeric" });
const srcOf = (photo: Photo, small = false) => `/api/photos/${photo.id}${small ? "?size=small" : ""}`;
const nameOf = (photo: Photo) => `${VIEWS[photo.view]}, ${long(photo.day)}`;
const LOST = "That didn't work. Check your connection, then try again.";
const apart = (a: Day, b: Day) => {
  const days = Math.abs(dayNumber(a) - dayNumber(b));
  const weeks = Math.round(days / 7);
  return days < 14 ? `${days} ${days === 1 ? "day" : "days"} apart` : `${weeks} weeks apart`;
};

export function PhotosView({ photos: { photos, most }, today }: { photos: Photos; today: Day }) {
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Photo | null>(null);
  const [shown, setShown] = useState<Photo | null>(null);
  const days = [...new Set(photos.map(({ day }) => day))].sort().reverse();
  const look = (photo: Photo) => { setShown(photo); setOpen(photo); };
  return (
    <>
      <button type="button" disabled={photos.length >= most} onClick={() => setAdding(true)} className="pill press disabled:opacity-60">Add a photo</button>
      <p className="mt-3 px-1.5 text-note text-mute">{photos.length >= most ? `You have ${most} photos, which is the most there is room for. Delete one to add another.` : "Only you can see these, after signing in. They aren't shared or used for anything else. The place and camera details phones hide in pictures are removed, and deleting a photo removes it for good."}</p>
      <Compare photos={photos} />
      {days.length > 0 ? days.map((day) => (
        <section key={day} className="mt-8">
          <h2 className="px-1.5 text-title">{long(day)}</h2>
          <ul className="mt-3 grid grid-cols-3 gap-2">
            {photos.filter((photo) => photo.day === day).sort((a, b) => PHOTO_VIEWS.indexOf(a.view) - PHOTO_VIEWS.indexOf(b.view)).map((photo) => (
              <li key={photo.id}><button type="button" onClick={() => look(photo)} className="press block w-full text-left"><img src={srcOf(photo, true)} alt={nameOf(photo)} loading="lazy" className="aspect-3/4 w-full rounded-[1.25rem] bg-well object-cover" /><span aria-hidden="true" className="mt-1.5 block px-1 text-note text-mute">{VIEWS[photo.view]}</span></button></li>
            ))}
          </ul>
        </section>
      )) : <section className="mt-8 px-1.5"><h2 className="text-title">No photos yet</h2><p className="mt-2 text-mute">With two photos of the same view you can compare them side by side. The same place and light make that easier.</p></section>}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a photo"><AddPhoto today={today} onDone={() => setAdding(false)} /></Sheet>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={shown ? nameOf(shown) : ""}>{shown && <OnePhoto key={shown.id} photo={shown} onDone={() => setOpen(null)} />}</Sheet>
    </>
  );
}

/** Two dates of the same view next to each other. */
function Compare({ photos }: { photos: Photo[] }) {
  const daysOf = (view: PhotoView) => [...new Map(photos.filter((photo) => photo.view === view).sort((a, b) => a.day.localeCompare(b.day)).map((photo) => [photo.day, photo])).values()];
  const views = options.filter(({ value }) => daysOf(value).length > 1);
  const [picked, setPicked] = useState<PhotoView>("front");
  const [from, setFrom] = useState<Day | null>(null);
  const [to, setTo] = useState<Day | null>(null);
  if (!views.length) return null;
  const view = views.some(({ value }) => value === picked) ? picked : views[0]!.value;
  const choices = daysOf(view);
  const a = choices.find(({ day }) => day === from) ?? choices[0]!;
  const b = choices.find(({ day }) => day === to) ?? choices.at(-1)!;
  const side = (photo: Photo, label: string, set: (day: Day) => void) => (
    <div>
      <Swap as="div" id={photo.id}><img src={srcOf(photo)} alt={nameOf(photo)} className="aspect-3/4 w-full rounded-[1.25rem] bg-well object-cover" /></Swap>
      <label className="mt-2 block"><span className="sr-only">{label}</span>
        <select value={photo.day} onChange={(event) => set(event.target.value)} className="field px-3 text-base">{choices.map(({ day }) => <option key={day} value={day}>{formatDay(day, { day: "numeric", month: "short", year: "numeric" })}</option>)}</select>
      </label>
    </div>
  );
  return (
    <section aria-labelledby="compare" className="card mt-6 p-4 pt-5">
      <h2 id="compare" className="px-2 text-title">Compare</h2>
      {views.length > 1 && <div className="mt-4 [&_legend]:sr-only"><Segmented legend="View" name="compare-view" options={views} value={view} onChange={setPicked} /></div>}
      <div className="mt-4 grid grid-cols-2 gap-2">{side(a, "Left photo", setFrom)}{side(b, "Right photo", setTo)}</div>
      <p role="status" className="mt-3 px-2 text-note text-mute">{a.day === b.day ? "The same day on both sides." : apart(a.day, b.day)}</p>
    </section>
  );
}

function AddPhoto({ today, onDone }: { today: Day; onDone: () => void }) {
  const router = useRouter();
  const [view, setView] = useState<PhotoView>("front");
  const [day, setDay] = useState(today);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useTransition();
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const send = () => run(async () => {
    setError(null);
    try {
      const response = await fetch(`/api/photos?${new URLSearchParams({ day, view })}`, { method: "POST", body: await smaller(file!) });
      const reply = (await response.json()) as { id: string } | { error: string };
      if ("error" in reply) return setError(reply.error);
      router.refresh();
      onDone();
    } catch { setError(LOST); }
  });
  return (
    <div className="grid gap-4">
      <Segmented legend="View" name="view" options={options} value={view} onChange={setView} />
      <label className="flex min-h-14 items-center justify-between gap-4"><span className="font-semibold">Day</span><input type="date" required value={day} max={today} onChange={(event) => { if (event.target.value) setDay(event.target.value); }} className="field w-auto px-3.5" /></label>
      {preview && <img src={preview} alt="The photo you chose" className="mx-auto max-h-[38dvh] rounded-[1.25rem] object-contain" />}
      <label className={`${file ? "pill-quiet" : "pill"} press cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-ink`}>
        {file ? "Choose another" : "Choose a photo"}
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { const next = event.target.files?.[0]; if (next) { setError(null); setFile(next); setPreview(URL.createObjectURL(next)); } }} />
      </label>
      {file && <button type="button" disabled={busy} aria-busy={busy} onClick={send} className="pill press aria-busy:opacity-60"><Swap id={`${busy}`}>{busy ? "Saving" : "Save photo"}</Swap></button>}
      <Message role="alert" className="text-note text-danger">{error}</Message>
    </div>
  );
}

function OnePhoto({ photo, onDone }: { photo: Photo; onDone: () => void }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const remove = () => run(async () => {
    setError(null);
    const response = await fetch(`/api/photos/${photo.id}`, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) { setSure(false); return setError(LOST); }
    router.refresh();
    onDone();
  });
  return (
    <>
      <img src={srcOf(photo)} alt={nameOf(photo)} width={photo.width} height={photo.height} className="mx-auto h-auto max-h-[62dvh] w-auto max-w-full rounded-[1.25rem] bg-well object-contain" />
      <button type="button" disabled={busy} aria-busy={busy} className="press mt-3 min-h-12 w-full font-semibold text-danger" onClick={() => (sure ? remove() : setSure(true))}><Swap id={`${sure}`}>{sure ? "Tap again to delete for good" : "Delete this photo"}</Swap></button>
      <Message role="alert" className="pt-2 text-note text-danger">{error}</Message>
    </>
  );
}
