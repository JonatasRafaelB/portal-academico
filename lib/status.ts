// Shared status computation for the Status page (GET /api/grades/status) and
// its Excel export (GET /api/grades/status/export).
//
// For every class the user can access, returns each student's failing and
// recovery status (the subjects where the student is "failed" or in
// "recovery"). "inprogress" subjects are intentionally not listed: the status
// focuses on failing and recovery grades.
// Role-scoped:
// - coordinators/administrators: all classes, all students;
// - teachers: only the classes they are assigned to (all subjects in those
//   classes);
// - students: only their own row, in the classes they are enrolled in.
import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma/enums";
import { accessibleClassSubjectPairs } from "@/lib/role-scope";
import { computeGradeStatus } from "@/lib/domain";
import { getSchoolConfig } from "@/lib/config";

export interface SubjectRef {
  id: string;
  name: string;
}

export interface StudentStatusRow {
  id: string;
  name: string | null;
  recoverySubjects: SubjectRef[];
  failedSubjects: SubjectRef[];
}

export interface ClassStatus {
  id: string;
  code: string;
  name: string;
  academicYear: { id: string; code: string };
  students: StudentStatusRow[];
}

export async function computeClassStatuses(role: Role, userId: string): Promise<ClassStatus[]> {
  const pairs = await accessibleClassSubjectPairs(role, userId);
  const classIds = pairs === null ? null : [...new Set(pairs.map((p) => p.classId))];

  const config = await getSchoolConfig();

  // All classes the user can access (null = unrestricted).
  const classes = await prisma.class.findMany({
    where: classIds !== null ? { id: { in: classIds } } : {},
    select: {
      id: true,
      code: true,
      name: true,
      academicYear: { select: { id: true, code: true } },
    },
    orderBy: { code: "asc" },
  });
  const classIdList = classes.map((c) => c.id);
  if (classIdList.length === 0) return [];

  // Assessments (with subject) of those classes, ordered by bimester.
  const assessments = await prisma.assessment.findMany({
    where: { classId: { in: classIdList }, subjectId: { not: null } },
    select: {
      id: true,
      classId: true,
      subjectId: true,
      subject: { select: { id: true, name: true } },
      bimester: { select: { startAt: true } },
    },
    orderBy: [{ classId: "asc" }, { subjectId: "asc" }, { bimester: { startAt: "asc" } }],
  });

  // Students enrolled in those classes. A student (STUDENT) only ever sees
  // their own row — never the rest of the class.
  const students = await prisma.user.findMany({
    where: {
      classes: { some: { classId: { in: classIdList } } },
      ...(role === "STUDENT" ? { id: userId } : {}),
    },
    select: {
      id: true,
      name: true,
      classes: { select: { classId: true } },
    },
    orderBy: { name: "asc" },
  });

  // Grade entries for these students against these assessments.
  const gradeIds = assessments.map((a) => a.id);
  const studentIds = students.map((s) => s.id);
  const entries = await prisma.gradeEntry.findMany({
    where: { assessmentId: { in: gradeIds }, studentId: { in: studentIds } },
    select: {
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

  // Group the assessments by class -> subject (bimester order preserved).
  const classSubjects = new Map<string, Map<string, { assessments: typeof assessments }>>();
  for (const a of assessments) {
    if (!a.subjectId) continue;
    const byClass = classSubjects.get(a.classId) ?? new Map<string, { assessments: typeof assessments }>();
    const existing = byClass.get(a.subjectId);
    if (!existing) {
      byClass.set(a.subjectId, { assessments: [] });
    }
    byClass.get(a.subjectId)!.assessments.push(a);
    classSubjects.set(a.classId, byClass);
  }

  // Group the students by the classes they are enrolled in.
  const studentsByClass = new Map<string, typeof students>();
  for (const s of students) {
    for (const c of s.classes) {
      const existing = studentsByClass.get(c.classId);
      if (!existing) {
        studentsByClass.set(c.classId, [s]);
      } else {
        existing.push(s);
      }
    }
  }

  const classStatuses: ClassStatus[] = classes.map((cls) => {
    const classStudents = studentsByClass.get(cls.id) ?? [];
    const subjects = classSubjects.get(cls.id);

    const students: StudentStatusRow[] = classStudents.map((s) => {
      const recoverySubjects: SubjectRef[] = [];
      const failedSubjects: SubjectRef[] = [];

      if (subjects) {
        for (const [subjectId, subj] of subjects) {
          const grades = subj.assessments.map((a) => {
            const e = entryMap.get(`${s.id}::${a.id}`);
            return e ? Number(e.bimesterGrade) : null;
          });

          // The final exam lives on the last bimester's grade entry for the
          // subject.
          const lastAssessmentId = subj.assessments[subj.assessments.length - 1].id;
          const lastEntry = lastAssessmentId
            ? entryMap.get(`${s.id}::${lastAssessmentId}`)
            : undefined;
          const finalExam = lastEntry ? lastEntry.finalExam : null;

          const status = computeGradeStatus(
            grades,
            finalExam,
            config.passingThreshold,
            config.recoveryRules
          );

          const subject: SubjectRef = {
            id: subjectId,
            name: subj.assessments[0]?.subject?.name ?? subjectId,
          };
          if (status === "recovery") recoverySubjects.push(subject);
          else if (status === "failed") failedSubjects.push(subject);
        }
      }

      return { id: s.id, name: s.name, recoverySubjects, failedSubjects };
    });

    return { id: cls.id, code: cls.code, name: cls.name, academicYear: cls.academicYear, students };
  });

  return classStatuses;
}
