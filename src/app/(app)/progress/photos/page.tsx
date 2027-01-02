import type { Metadata } from "next";
import { BackHeader } from "@/components/back-header";
import { PhotosView } from "@/features/progress/photos-view";
import { getPhotos } from "@/features/progress/queries";
import { dayIn } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Progress photos" };

export default async function PhotosPage() {
  const { id, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  const photos = await getPhotos(id, today);
  return (
    <>
      <BackHeader href="/progress" label="Back to Progress" title="Progress photos" />
      {photos.allowed ? <PhotosView photos={photos} today={today} /> : <p className="px-1.5 text-mute">{photos.note}</p>}
    </>
  );
}
