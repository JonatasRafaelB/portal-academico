// Grades API — list (GET) and create (POST).
// Role-based: teachers see/edit only their own classes; coordinators and
// administrators see and edit all. Writes are audited (LGPD).
import { prisma, isPrismaError, isPrismaTransientError } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import {
  accessibleClassSubjectPairs,
  accessibleAssessmentWhere,
  isClassSubjectAccessible,
} from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { gradeCreateSchema } from "@/lib/schemas";
import { getSchoolConfig } from "@/lib/config";
import { ok, created, badRequest, notFound, conflict, internal, okPaginated } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

// Shared grade select for rich list responses.
const gradeSelect = {
  id: true,
  bimesterGrade: true,
  assessmentAvg: true,
  passed: true,
  createdAt: true,
  updatedAt: true,
  student: { select: { id: true, name: true, email: true } },
  assessment: {
    select: {
      id: true,
      name: true,
      class: { select: { id: true, code: true, name: true } },
      bimester: { select: { id: true, code: true, name: true } },
    },
  },
};

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null as unknown as Record<string, unknown>;
  }
}

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const url = new URL(request.url);
    const studentId = url.searchParams.get("studentId");
    const classId = url.searchParams.get("classId");
    const q = url.searchParams.get("q");

    const where: Record<string, unknown> = {};
    // Role scope: only grades whose assessment belongs to the (class, subject)
    // pairs the user may access. Intersect with an optional `classId` query
    // param if provided.
    Object.assign(where, accessibleAssessmentWhere(pairs, classId ?? undefined));
    if (studentId) {
      where.studentId = studentId;
    }
    // Free-text search on the student's name or email.
    if (q) {
      where.student = {
        OR: [{ name: { contains: q } }, { email: { contains: q } }],
      };
    }

    // A student only ever sees their own grades.
    if (session.role === "STUDENT") {
      where.studentId = session.userId;
    }

    // Pagination: `page` (1-based) and `pageSize` (capped to keep list queries
    // bounded). Defaults to page 1 with 10 items per page.
    const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get("pageSize") ?? "10", 10) || 1));
    const skip = (page - 1) * pageSize;

    const [total, grades] = await Promise.all([
      prisma.gradeEntry.count({ where }),
      prisma.gradeEntry.findMany({
        select: gradeSelect,
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
    ]);

    const totalPages = total > 0 ? Math.ceil(total / pageSize) : 0;
    return okPaginated(grades, { total, page, pageSize, totalPages });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    // Students can only view their own grades — no write access.
    if (session.role === "STUDENT") {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Alunos não podem registrar notas.",
      } as any);
    }
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const body = await readBody(request);
    const parsed = gradeCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { assessmentId, studentId, bimesterGrade, assessmentAvg } = parsed.data;
    // `passed` is derived from the bimester grade vs the passing threshold,
    // which comes from the school configuration in the DB.
    const { passingThreshold } = await getSchoolConfig();
    const passed = bimesterGrade >= passingThreshold;

    // Resolve the assessment to enforce (class, subject) scoping: a teacher
    // may only register grades for a subject they are assigned to.
    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      select: { id: true, classId: true, subjectId: true, name: true },
    });
    if (!assessment) return notFound("Avaliação não encontrada.");

    if (!isClassSubjectAccessible(pairs, assessment.classId, assessment.subjectId)) {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Você só pode registrar notas das disciplinas que leciona.",
      } as any);
    }

    // Data integrity: the student must be enrolled in the assessment's class.
    const enrollment = await prisma.classEnrollment.findMany({
      where: { studentId, classId: assessment.classId },
      take: 1,
    });
    if (enrollment.length === 0) {
      return badRequest("Aluno não matriculado nesta turma.");
    }

    const grade = await prisma.gradeEntry.create({
      data: {
        assessmentId,
        studentId,
        bimesterGrade,
        assessmentAvg,
        passed,
      },
      select: gradeSelect,
    });

    await logAudit(
      session.userId!,
      "GradeEntry",
      grade.id,
      AuditAction.CREATE,
      { bimesterGrade, assessmentAvg, passed, studentId, assessmentId }
    );

    return created(grade);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, ["P1009", "P2002"])) {
      return conflict("Nota já registrada para este aluno e avaliação.");
    }
    if (isPrismaTransientError(err)) {
      return internal("Não foi possível salvar. Tente novamente.");
    }
    throw err;
  }
}
