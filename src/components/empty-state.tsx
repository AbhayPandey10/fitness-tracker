export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-6">
      <h2 className="text-title">{title}</h2>
      <p className="mt-2 max-w-prose text-mute">{children}</p>
    </section>
  );
}
