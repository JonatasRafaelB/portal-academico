// Attendance status API — GET /api/attendance/status
//
// Computes each student's attendance percentage and status (ok / warning /
// critical) for a class in a bimester. The expected number of days is the
// count of distinct attendance dates recorded for the class in that bimester
// (i.e. the school's operating days). A student with no record on a day is not
// counted as present. Role-scoped: teachers only their own classes.
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { computeAttendanceStatus, ATTENDANCE_STATUS_LABELS } from "@/lib/domain";
import { ok, badRequest } from "@/lib/responses";

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const url = new URL(request.url);
    const classId = url.searchParams.get("classId");
    const bimesterId = url.searchParams.get("bimesterId");
    if (!classId || !bimesterId) {
      return badRequest("Informe os parâmetros classId e bimesterId.");
    }

    if (classIds !== null && !classIds.includes(classId)) {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Você só pode acessar as suas próprias turmas.",
      } as any);
    }

    const records = await prisma.attendance.findMany({
      where: { classId, bimesterId },
      select: {
        date: true,
        present: true,
        student: { select: { id: true, name: true, email: true } },
      },
    });

    // Expected days = distinct dates that have at least one record for the
    // class in this bimester.
    const expectedDays = new Set(records.map((r) => r.date.toISOString().slice(0, 10))).size;

    // Group by student, counting present days.
    const byStudent: Record<
      string,
      { student: { id: string; name: string | null; email: string | null }; presentDays: number; totalDays: number }
    > = {};
    for (const r of records) {
      const s = byStudent[r.student.id] ?? { student: r.student, presentDays: 0, totalDays: 0 };
      s.totalDays += 1;
      if (r.present) s.presentDays += 1;
      byStudent[r.student.id] = s;
    }

    const data = Object.values(byStudent).map((s) => {
      const { percent, status } = computeAttendanceStatus(s.presentDays, expectedDays);
      return {
        student: s.student,
        presentDays: s.presentDays,
        totalDays: s.totalDays,
        expectedDays,
        percent,
        status,
        label: ATTENDANCE_STATUS_LABELS[status],
      };
    });

    return ok(data);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
