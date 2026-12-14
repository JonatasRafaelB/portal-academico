// Navigation bar for the authenticated area. Client component so the logout
// button can call the signout endpoint. Role-aware: shows the user's role as a
// badge and their e-mail.
"use client";

import Link from "next/link";
import type { Role } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";

const ROLES: Record<Role, string> = {
  USER: "Professor",
  STUDENT: "Aluno",
  COORDINATOR: "Coordenador",
  ADMINISTRATOR: "Administrador",
};

const LINKS = [
  { href: "/", label: "Início" },
  { href: "/grades", label: "Notas" },
  { href: "/averages", label: "Médias" },
  { href: "/status", label: "Status" },
  { href: "/attendance", label: "Frequência" },
];

// The admin console is only visible to coordinators and administrators.
function AdminLink({ role }: { role: Role }) {
  if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return null;
  return (
    <Link
      href="/admin"
      className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      Admin
    </Link>
  );
}

function LogoutButton() {
  const handleLogout = async () => {
    await fetch("/api/auth/signout", { method: "POST" });
    window.location.assign("/login");
  };
  return (
    <button
      type="button"
      onClick={handleLogout}
      className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      Sair
    </button>
  );
}

export function Nav({ name, role }: { name: string; role: Role }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Portal Acadêmico
        </Link>
        <div className="flex flex-wrap items-center gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {l.label}
            </Link>
          ))}
          <AdminLink role={role} />
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="neutral">{ROLES[role]}</Badge>
          <span className="hidden text-sm text-muted-foreground sm:block">{name}</span>
          <Link
            href="/docs"
            className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Documentação
          </Link>
          <ThemeToggle />
          <LogoutButton />
        </div>
      </nav>
    </header>
  );
}

export default Nav;
