// Dashboard API — GET /api/dashboard
//
// Single role-scoped endpoint that returns the aggregate stats and the
// per-bimester breakdowns the home page needs (stat cards + charts). Keeping it
// in one endpoint avoids the client issuing four separate list requests.
// Teachers only see their own classes; coordinators/administrators see all.
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { ok } from "@/lib/responses";

// Sorts bimester codes naturally ("B1" < "B2" < "B10") so the charts line up
// in the expected order regardless of how many bimesters exist.
function bimesterSortKey(code: string): string {
  const m = code.match(/(\d+)$/);
  return m ? `${code.slice(0, m.index)}-${m[1].padStart(3, "0")}` : code;
}

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    // Classes (accessible scope).
    const classes = await prisma.class.findMany({
      where: classIds !== null ? { id: { in: classIds } } : undefined,
      select: { id: true },
    });

    // Students enrolled in the accessible classes.
    const allClassIds =
      classIds !== null
        ? classIds
        : (await prisma.class.findMany({ select: { id: true } })).map((c) => c.id);
    const students = await prisma.user.findMany({
      where: { classes: { some: { classId: { in: allClassIds } } } },
      select: { id: true },
    });

    // Grades in scope, with passed flag and bimester code.
    const grades = await prisma.gradeEntry.findMany({
      where: classIds !== null ? { assessment: { classId: { in: classIds } } } : undefined,
      select: {
        passed: true,
        assessment: { select: { bimester: { select: { code: true } } } },
      },
    });

    // Attendance in scope, with present flag and bimester code.
    const attendances = await prisma.attendance.findMany({
      where: classIds !== null ? { classId: { in: classIds } } : undefined,
      select: {
        present: true,
        bimester: { select: { code: true } },
      },
    });

    // Aggregate grades by bimester.
    const gradesByBimester: Record<string, { code: string; count: number; passed: number }> = {};
    let passedCount = 0;
    for (const g of grades) {
      if (g.passed) passedCount += 1;
      const code = g.assessment.bimester.code;
      const bucket = gradesByBimester[code] ?? { code, count: 0, passed: 0 };
      bucket.count += 1;
      if (g.passed) bucket.passed += 1;
      gradesByBimester[code] = bucket;
    }

    // Aggregate attendance by bimester.
    const attendanceByBimester: Record<string, { code: string; present: number; total: number }> = {};
    let presentCount = 0;
    for (const a of attendances) {
      if (a.present) presentCount += 1;
      const code = a.bimester.code;
      const bucket = attendanceByBimester[code] ?? { code, present: 0, total: 0 };
      bucket.total += 1;
      if (a.present) bucket.present += 1;
      attendanceByBimester[code] = bucket;
    }

    return ok({
      classes: classes.length,
      students: students.length,
      grades: grades.length,
      attendance: attendances.length,
      // Percentages rounded to one decimal place.
      passingRate: grades.length ? Math.round((passedCount / grades.length) * 100 * 10) / 10 : null,
      attendanceRate: attendances.length ? Math.round((presentCount / attendances.length) * 100 * 10) / 10 : null,
      gradesByBimester: Object.values(gradesByBimester).sort((a, b) =>
        bimesterSortKey(a.code) < bimesterSortKey(b.code) ? -1 : 1
      ),
      attendanceByBimester: Object.values(attendanceByBimester).sort((a, b) =>
        bimesterSortKey(a.code) < bimesterSortKey(b.code) ? -1 : 1
      ),
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
