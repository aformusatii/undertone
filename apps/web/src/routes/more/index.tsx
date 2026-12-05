import { createFileRoute, Link } from '@tanstack/react-router';

export const Route = createFileRoute('/more/')({
  component: MoreRoute,
});

function MoreRoute() {
  return (
    <section aria-labelledby="section-title">
      <h1 id="section-title" className="text-lg font-semibold tracking-tight">
        More
      </h1>
      <nav className="mt-4 flex flex-col gap-2" aria-label="More sections">
        <Link
          to="/history"
          className="rounded-lg border border-border bg-surface px-4 py-3 text-[13px] no-underline"
        >
          History
        </Link>
        <Link
          to="/settings"
          className="rounded-lg border border-border bg-surface px-4 py-3 text-[13px] no-underline"
        >
          Settings
        </Link>
      </nav>
    </section>
  );
}
