export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border-default pt-5 first:border-t-0 first:pt-0">
      <h3 className="font-mono text-label text-fg-subtle uppercase">{title}</h3>
      {children}
    </section>
  );
}
