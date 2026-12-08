// Docs page. Reads the markdown content files from `docs/content` and renders
// them with the DocsMarkdown client component (which uses `marked`).
//
// Authenticated: the "Documentação" link lives in the top nav, so this page is
// only reachable while logged in. The primary guard is the `proxy.ts` route
// guard (a real HTTP redirect); the session check below is defense-in-depth.
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import fs from "fs";
import path from "path";
import { getSession } from "@/auth/session";
import { Nav } from "@/components/nav";
import { DocsMarkdown, DocSection } from "@/components/docs-markdown";
import { PageFallback } from "@/components/page-fallback";

export const instant = false;

const DOCS_DIR = path.join(process.cwd(), "docs", "content");

const SECTIONS: { id: string; title: string }[] = [
  { id: "installation", title: "Instalação" },
  { id: "first-access", title: "Primeiro acesso" },
  { id: "panels", title: "Painéis" },
  { id: "admin-panels", title: "Painéis administrativos" },
  { id: "guide-professor", title: "Guia do Professor" },
  { id: "guide-student", title: "Guia do Aluno" },
  { id: "guide-coordinator", title: "Guia do Coordenador" },
  { id: "guide-administrator", title: "Guia do Administrador" },
];

function readDoc(id: string): string {
  const file = path.join(DOCS_DIR, `${id}.md`);
  if (!fs.existsSync(file)) {
    return `# ${id}\n\nConteúdo não encontrado.\n`;
  }
  return fs.readFileSync(file, "utf8");
}

async function DocsContent() {
  await io();
  const session = await getSession();
  if (!session || !session.userId || !session.role) {
    redirect("/login");
  }

  const sections: DocSection[] = SECTIONS.map((s) => ({
    id: s.id,
    title: s.title,
    content: readDoc(s.id),
  }));

  return (
    <main className="flex min-h-screen flex-col">
      <Nav name={session.name ?? "Usuário"} role={session.role} />
      <DocsMarkdown sections={sections} />
    </main>
  );
}

export default function DocsPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <DocsContent />
    </Suspense>
  );
}
