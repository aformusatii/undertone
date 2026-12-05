/** Temporary content for a section whose feature arrives in a later story. */
export function SectionStub({ title, description }: { title: string; description: string }) {
  return (
    <section aria-labelledby="section-title">
      <h1 id="section-title" className="text-lg font-semibold tracking-tight">
        {title}
      </h1>
      <p className="mt-1 max-w-prose text-[13px] text-text-muted">{description}</p>
      <div className="mt-6 rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
        Nothing here yet.
      </div>
    </section>
  );
}
