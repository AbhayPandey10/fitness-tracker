import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

export default function Offline() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-6">
      <h1 className="text-heading">You&apos;re offline</h1>
      <p className="mt-3 text-mute">Reconnect and this page will open again. Nothing you saved is lost.</p>
      {/* A plain link reloads from the network instead of using the router. */}
      <a href="/today" className="pill press mt-7">Try again</a>
    </main>
  );
}
