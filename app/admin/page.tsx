// Admin console page. Unauthenticated users are redirected to /login.
// Only coordinators and administrators may access the admin console; teachers
// and students are redirected back to the dashboard.
//
// The primary auth guard is the `proxy.ts` route guard (a real HTTP redirect),
// so anonymous visitors never reach this render. The session check below is
// kept as defense-in-depth. The session read performs crypto at request time,
// so `await io()` marks the page a dynamic region: it's generated on every
// request, while the static shell (the `<Suspense>` fallback) stays
// prerendered.
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { Nav } from "@/components/nav";
import { AdminConsole } from "@/components/admin/admin-console";
import { PageFallback } from "@/components/page-fallback";

export const instant = false;

async function AdminContent() {
  await io();
  const session = await getSession();
  if (!session || !session.userId || !session.role) {
    redirect("/login");
  }
  if (session.role === "USER" || session.role === "STUDENT") {
    redirect("/");
  }

  return (
    <main className="flex min-h-screen flex-col">
      <Nav name={session.name ?? "Usuário"} role={session.role} />
      <AdminConsole role={session.role} />
    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <AdminContent />
    </Suspense>
  );
}
