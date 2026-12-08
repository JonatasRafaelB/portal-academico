// Attendance page. Unauthenticated users are redirected to /login.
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
import { AttendancePanel } from "@/components/attendance";
import { PageFallback } from "@/components/page-fallback";

export const instant = false;

async function AttendanceContent() {
  await io();
  const session = await getSession();
  if (!session || !session.userId || !session.role) {
    redirect("/login");
  }

  return (
    <main className="flex min-h-screen flex-col">
      <Nav name={session.name ?? "Usuário"} role={session.role} />
      <AttendancePanel />
    </main>
  );
}

export default function AttendancePage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <AttendanceContent />
    </Suspense>
  );
}
