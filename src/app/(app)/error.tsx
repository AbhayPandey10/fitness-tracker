"use client";

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <section role="alert" className="card mt-16 p-6">
      <h1 className="text-title">This page didn&apos;t load</h1>
      <p className="mt-2 text-mute">Your data is safe. Try again in a moment.</p>
      <button type="button" onClick={reset} className="pill press mt-5">Try again</button>
    </section>
  );
}
