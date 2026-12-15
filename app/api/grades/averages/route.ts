// Averages API — GET /api/grades/averages
//
// Returns, for a given class, one row per enrolled student with their average
// per subject (recovery-grade formula over the present grades), the total
// average (average of the per-subject averages) and the per-subject status
// (approved / recovery / inprogress / failed).
// Role-scoped: teachers only their own classes; coordinators/administrators see all.
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import {
  accessibleClassSubjectPairs,
  accessibleSubjectIdsForClass,
  isClassAccessible,
} from "@/lib/role-scope";
import {
  computeRecoveryGrade,
  computeGradeStatus,
  GradeStatus,
} from "@/lib/domain";
import { getSchoolConfig } from "@/lib/config";
import { ok, badRequest, notFound } from "@/lib/responses";

interface SubjectRow {
  subjectId: string;
  subjectName: string;
  average: number | null;
  status: GradeStatus;
}

interface StudentRow {
  id: string;
  name: string | null;
  subjects: SubjectRow[];
  totalAverage: number | null;
  counts: { approved: number; recovery: number; inprogress: number; failed: number };
}

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const url = new URL(request.url);
    const classId = url.searchParams.get("classId");
    if (!classId) {
      return badRequest("Informe o parâmetro classId.");
    }

    // Role scoping: the class must be accessible to the user.
    if (!isClassAccessible(pairs, classId)) {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Você só pode acessar as suas próprias turmas.",
      } as any);
    }

    const cls = await prisma.class.findUnique({
      where: { id: classId },
      select: { id: true },
    });
    if (!cls) return notFound("Turma não encontrada.");

    const config = await getSchoolConfig();

    // The subjects the user may access in this class (null = all subjects). A
    // teacher only sees the subjects they teach; a student sees every subject
    // in the classes they are enrolled in.
    const subjectIds = accessibleSubjectIdsForClass(pairs, classId);
    const assessmentWhere: Record<string, unknown> = {
      classId,
      subjectId: { not: null },
    };
    if (subjectIds !== null) {
      assessmentWhere.subjectId = { in: subjectIds, not: null };
    }

    // Assessments for this class that are tied to a subject, ordered by bimester.
    const assessments = await prisma.assessment.findMany({
      where: assessmentWhere,
      select: {
        id: true,
        subjectId: true,
        subject: { select: { name: true } },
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
    const entryMap = new Map<string, { bimesterGrade: number; finalExam: number | null }>();
    for (const e of entries) {
      entryMap.set(`${e.studentId}::${e.assessmentId}`, {
        bimesterGrade: Number(e.bimesterGrade),
        finalExam: e.finalExam === null ? null : Number(e.finalExam),
      });
    }

    // Group the assessments by subject (bimester order preserved by the query).
    const subjectMap = new Map<
      string,
      { id: string; name: string; assessments: typeof assessments }
    >();
    for (const a of assessments) {
      if (!a.subjectId) continue;
      const existing = subjectMap.get(a.subjectId);
      if (!existing) {
        subjectMap.set(a.subjectId, {
          id: a.subjectId,
          name: a.subject?.name ?? "",
          assessments: [],
        });
      }
      subjectMap.get(a.subjectId)!.assessments.push(a);
    }
    const subjects = [...subjectMap.values()].sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    const rows: StudentRow[] = students.map((s) => {
      const studentSubjects: SubjectRow[] = subjects.map((subj) => {
        const grades = subj.assessments.map((a) => {
          const e = entryMap.get(`${s.id}::${a.id}`);
          return e ? Number(e.bimesterGrade) : null;
        });

        // The final exam lives on the last bimester's grade entry for the subject.
        const lastAssessmentId = subj.assessments[subj.assessments.length - 1].id;
        const lastEntry = lastAssessmentId
          ? entryMap.get(`${s.id}::${lastAssessmentId}`)
          : undefined;
        const finalExam = lastEntry ? lastEntry.finalExam : null;

        return {
          subjectId: subj.id,
          subjectName: subj.name,
          // Average of all present grades in the subject (recovery-grade formula).
          average: computeRecoveryGrade([...grades, finalExam], config.recoveryRules),
          status: computeGradeStatus(
            grades,
            finalExam,
            config.passingThreshold,
            config.recoveryRules
          ),
        };
      });

      // Total average: average of the per-subject averages (only subjects that
      // have at least one grade).
      const averages = studentSubjects
        .map((sr) => sr.average)
        .filter((a): a is number => a !== null);
      const totalAverage = averages.length
        ? Math.round((averages.reduce((acc, v) => acc + v, 0) / averages.length) * 100) / 100
        : null;

      const counts: StudentRow["counts"] = {
        approved: 0,
        recovery: 0,
        inprogress: 0,
        failed: 0,
      };
      for (const sr of studentSubjects) counts[sr.status]++;

      return { id: s.id, name: s.name, subjects: studentSubjects, totalAverage, counts };
    });

    return ok({
      classId,
      subjects: subjects.map((s) => ({ id: s.id, name: s.name })),
      students: rows,
      // Recovery formula + threshold from the school configuration — sent so
      // the client can recompute locally if needed.
      recoveryRules: config.recoveryRules,
      passingThreshold: config.passingThreshold,
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
