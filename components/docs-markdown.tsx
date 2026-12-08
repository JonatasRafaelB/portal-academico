// Documentation viewer (client component). The raw markdown is read from
// disk server-side and passed here; each section is rendered to HTML with
// `marked` and injected via dangerouslySetInnerHTML. A sidebar lets the reader
// jump between sections.
"use client";

import { useMemo, useState } from "react";
import { marked } from "marked";

export interface DocSection {
  id: string;
  title: string;
  content: string;
}

export function DocsMarkdown({ sections }: { sections: DocSection[] }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const section = sections.find((s) => s.id === active) ?? sections[0];

  const html = useMemo(
    () => (section ? marked.parse(section.content) : ""),
    [section]
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Documentação</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Instalação, primeiro acesso, painéis e guias organizados por papel.
      </p>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        {/* Sidebar navigation */}
        <aside className="w-full shrink-0 lg:w-64 lg:shrink-0">
          <nav className="rounded-md border border-border bg-muted/50 p-1">
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActive(s.id)}
                className={`block w-full rounded-md px-3 py-1.5 text-left text-sm font-medium transition-colors ${
                  active === s.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                }`}
              >
                {s.title}
              </button>
            ))}
          </nav>
        </aside>

        {/* Rendered markdown */}
        <div className="min-w-0 flex-1">
          <div
            className="docs-markdown"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </div>
    </div>
  );
}

export default DocsMarkdown;
