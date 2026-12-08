// Static shell used as the <Suspense> fallback for the authenticated pages.
//
// The authenticated pages are rendered dynamically (the session read performs
// crypto at request time), so while the content streams in the browser shows
// this shell. It mirrors the final layout (header bar + content container) so
// the resolved content doesn't cause a layout shift.
import Link from "next/link";

export function PageFallback() {
  return (
    <main className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-background">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            Portal Acadêmico
          </Link>
        </nav>
      </header>
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <p className="text-sm text-muted-foreground">Carregando…</p>
      </div>
    </main>
  );
}

export default PageFallback;
