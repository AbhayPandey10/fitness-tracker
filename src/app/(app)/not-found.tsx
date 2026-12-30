import Link from "next/link";

export default function NotFound() {
  return (
    <section className="card mt-16 p-6">
      <h1 className="text-title">Not found</h1>
      <p className="mt-2 text-mute">It may have been replaced when your plan changed.</p>
      <Link href="/plan" className="pill press mt-5">Go to your plan</Link>
    </section>
  );
}
