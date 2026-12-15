// Grades API — update (PUT) and delete (DELETE) a single grade entry.
// Role-based: teachers edit only their own classes; coordinators/administrators
// edit all. Writes are audited (LGPD).
import { prisma, isPrismaError, isPrismaTransientError } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassSubjectPairs, isClassSubjectAccessible } from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { gradeUpdateSchema } from "@/lib/schemas";
import { getSchoolConfig } from "@/lib/config";
import { ok, badRequest, notFound, internal } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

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

type RouteContext = { params: Promise<{ id: string }> };

async function loadGradeWithClass(id: string) {
  return prisma.gradeEntry.findUnique({
    where: { id },
    select: {
      id: true,
      bimesterGrade: true,
      assessmentAvg: true,
      finalExam: true,
      passed: true,
      createdAt: true,
      updatedAt: true,
      assessment: { select: { id: true, classId: true, subjectId: true, name: true } },
    },
  });
}

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireUser();
    // Students can only view their own grades — no write access.
    if (session.role === "STUDENT") {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Alunos não podem editar notas.",
      } as any);
    }
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const body = await readBody(request);
    const parsed = gradeUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const grade = await loadGradeWithClass(id);
    if (!grade) return notFound("Nota não encontrada.");
    if (!isClassSubjectAccessible(pairs, grade.assessment.classId, grade.assessment.subjectId)) {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Você só pode editar as notas das disciplinas que leciona.",
      } as any);
    }

    // When the bimester grade changes, `passed` is recomputed from it. A direct
    // `passed` override is only honored when the grade itself is not changed.
    // Shape matches the Zod update schema so it's assignable to Prisma input.
    const data: {
      bimesterGrade?: number;
      assessmentAvg?: number | null;
      finalExam?: number | null;
      passed?: boolean;
    } = {};
    if (update.bimesterGrade !== undefined) {
      data.bimesterGrade = update.bimesterGrade;
      // `passed` is recomputed against the threshold from the school config.
      const { passingThreshold } = await getSchoolConfig();
      data.passed = update.bimesterGrade >= passingThreshold;
    }
    if (update.assessmentAvg !== undefined) {
      data.assessmentAvg = update.assessmentAvg;
    }
    if (update.finalExam !== undefined) {
      data.finalExam = update.finalExam;
    }
    if (update.passed !== undefined && update.bimesterGrade === undefined) {
      data.passed = update.passed;
    }

    const updated = await prisma.gradeEntry.update({
      where: { id: grade.id },
      data,
      select: gradeSelect,
    });

    await logAudit(
      session.userId!,
      "GradeEntry",
      grade.id,
      AuditAction.UPDATE,
      {
        before: { bimesterGrade: grade.bimesterGrade, assessmentAvg: grade.assessmentAvg, finalExam: grade.finalExam, passed: grade.passed },
        after: update,
      }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) {
      return notFound("Nota não encontrada.");
    }
    if (isPrismaTransientError(err)) {
      return internal("Não foi possível salvar. Tente novamente.");
    }
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireUser();
    // Students can only view their own grades — no write access.
    if (session.role === "STUDENT") {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Alunos não podem excluir notas.",
      } as any);
    }
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const grade = await loadGradeWithClass(id);
    if (!grade) return notFound("Nota não encontrada.");
    if (!isClassSubjectAccessible(pairs, grade.assessment.classId, grade.assessment.subjectId)) {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Você só pode editar as notas das disciplinas que leciona.",
      } as any);
    }

    await prisma.gradeEntry.delete({ where: { id: grade.id } });

    await logAudit(
      session.userId!,
      "GradeEntry",
      grade.id,
      AuditAction.DELETE,
      { bimesterGrade: grade.bimesterGrade, assessmentAvg: grade.assessmentAvg, passed: grade.passed }
    );

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) {
      return notFound("Nota não encontrada.");
    }
    if (isPrismaTransientError(err)) {
      return internal("Não foi possível salvar. Tente novamente.");
    }
    throw err;
  }
}
