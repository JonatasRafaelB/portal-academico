// Grades grid API — GET /api/grades/grid
//
// Returns, for a given class + subject, one row per enrolled student with their
// bimester grades (ordered by bimester), the final exam, the computed recovery
// grade and the grade status (approved / recovery / inprogress / failed).
// Role-scoped:
// teachers only their own classes; coordinators/administrators see all.
import { prisma, isPrismaTransientError } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassSubjectPairs, isClassSubjectAccessible } from "@/lib/role-scope";
import {
  computeRecoveryGrade,
  computeGradeStatus,
  GradeStatus,
} from "@/lib/domain";
import { getSchoolConfig } from "@/lib/config";
import { ok, badRequest, notFound, internal } from "@/lib/responses";

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const url = new URL(request.url);
    const classId = url.searchParams.get("classId");
    const subjectId = url.searchParams.get("subjectId");
    if (!classId || !subjectId) {
      return badRequest("Informe os parâmetros classId e subjectId.");
    }

    // Role scoping: the (class, subject) must be one the user is assigned to.
    // A teacher may only view the subjects they teach; a student may only view
    // the classes they are enrolled in.
    if (!isClassSubjectAccessible(pairs, classId, subjectId)) {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Você só pode acessar as disciplinas que leciona.",
      } as any);
    }

    const cls = await prisma.class.findUnique({
      where: { id: classId },
      select: { id: true },
    });
    if (!cls) return notFound("Turma não encontrada.");

    const config = await getSchoolConfig();

    // Assessments for this class + subject, ordered by bimester start date.
    const assessments = await prisma.assessment.findMany({
      where: { classId, subjectId },
      select: {
        id: true,
        bimester: { select: { code: true, startAt: true } },
      },
      orderBy: { bimester: { startAt: "asc" } },
    });

    // Students enrolled in this class. A student (STUDENT) only ever sees
    // their own row — never the rest of the class.
    const students = await prisma.user.findMany({
      where: {
        classes: { some: { classId } },
        ...(session.role === "STUDENT" ? { id: session.userId } : {}),
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });

    // Grade entries for these students against these assessments.
    const gradeIds = assessments.map((a) => a.id);
    const studentIds = students.map((s) => s.id);
    const entries = await prisma.gradeEntry.findMany({
      where: { assessmentId: { in: gradeIds }, studentId: { in: studentIds } },
      select: {
        id: true,
        studentId: true,
        assessmentId: true,
        bimesterGrade: true,
        finalExam: true,
      },
    });

    // Index the grade entries by (studentId, assessmentId), normalizing the
    // Prisma Decimal values to numbers.
    const entryMap = new Map<
      string,
      { id: string; bimesterGrade: number; finalExam: number | null }
    >();
    for (const e of entries) {
      entryMap.set(`${e.studentId}::${e.assessmentId}`, {
        id: e.id,
        bimesterGrade: Number(e.bimesterGrade),
        finalExam: e.finalExam === null ? null : Number(e.finalExam),
      });
    }

    // The final exam lives on the last bimester's grade entry (canonical row).
    const lastAssessmentId = assessments.length
      ? assessments[assessments.length - 1].id
      : null;

    const rows = students.map((s) => {
      const grades = assessments.map((a) => {
        const e = entryMap.get(`${s.id}::${a.id}`);
        return {
          bimester: a.bimester.code,
          assessmentId: a.id,
          gradeId: e ? e.id : null,
          grade: e ? Number(e.bimesterGrade) : null,
        };
      });

      const bimesterGrades = grades.map((g) => g.grade);
      const lastEntry = lastAssessmentId
        ? entryMap.get(`${s.id}::${lastAssessmentId}`)
        : undefined;
      // `lastEntry.finalExam` is already normalized to `number | null` above —
      // an explicit null check so a stored 0.0 is not lost to truthiness.
      const finalExam = lastEntry ? lastEntry.finalExam : null;
      const finalExamGradeId = lastEntry ? lastEntry.id : null;

      const recoveryGrade = computeRecoveryGrade(
        [...bimesterGrades, finalExam],
        config.recoveryRules
      );
      const status: GradeStatus = computeGradeStatus(
        bimesterGrades,
        finalExam,
        config.passingThreshold,
        config.recoveryRules
      );

      return {
        id: s.id,
        name: s.name,
        grades,
        finalExam,
        finalExamGradeId,
        recoveryGrade,
        status,
        passingThreshold: config.passingThreshold,
      };
    });

    return ok({
      classId,
      subjectId,
      bimesters: assessments.map((a) => ({ code: a.bimester.code, assessmentId: a.id })),
      // Recovery formula from the school configuration — sent so the client
      // can recompute the recovery grade / status locally after each edit.
      recoveryRules: config.recoveryRules,
      students: rows,
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaTransientError(err)) {
      return internal("Não foi possível carregar as notas. Tente novamente.");
    }
    throw err;
  }
}
