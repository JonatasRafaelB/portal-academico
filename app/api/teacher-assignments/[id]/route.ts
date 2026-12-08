// Teacher assignments API — update (PUT) and delete (DELETE) a single assignment.
// Only coordinators and administrators can modify assignments.
// Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { teacherAssignmentUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const teacherAssignmentSelect = {
  id: true,
  teacherId: true,
  teacher: { select: { id: true, name: true, email: true } },
  classId: true,
  "class": { select: { id: true, code: true, name: true } },
  subjectId: true,
  subject: { select: { id: true, name: true } },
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

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = teacherAssignmentUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const assignment = await prisma.teacherAssignment.findUnique({
      where: { id },
      select: teacherAssignmentSelect,
    });
    if (!assignment) return notFound("Atribuição de professor não encontrada.");

    const data: { subjectId?: string | null } = {};
    if (update.subjectId !== undefined) {
      if (update.subjectId === null) {
        data.subjectId = null;
      } else {
        const subject = await prisma.subject.findUnique({
          where: { id: update.subjectId },
          select: { id: true, academicYearId: true },
        });
        if (!subject) return badRequest("Disciplina não encontrada.");

        // The subject must belong to the same academic year as the class.
        const cls = await prisma.class.findUnique({
          where: { id: assignment.classId },
          select: { academicYearId: true },
        });
        if (cls && subject.academicYearId !== cls.academicYearId) {
          return badRequest("Disciplina pertence a outro ano letivo.");
        }
        data.subjectId = update.subjectId;
      }
    }

    const updated = await prisma.teacherAssignment.update({
      where: { id: assignment.id },
      data,
      select: teacherAssignmentSelect,
    });

    await logAudit(
      session.userId!,
      "TeacherAssignment",
      assignment.id,
      AuditAction.UPDATE,
      { before: { subjectId: assignment.subjectId }, after: update }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Atribuição de professor não encontrada.");
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const assignment = await prisma.teacherAssignment.findUnique({
      where: { id },
      select: { id: true, teacherId: true, classId: true, subjectId: true },
    });
    if (!assignment) return notFound("Atribuição de professor não encontrada.");

    await prisma.teacherAssignment.delete({ where: { id: assignment.id } });

    await logAudit(
      session.userId!,
      "TeacherAssignment",
      assignment.id,
      AuditAction.DELETE,
      { teacherId: assignment.teacherId, classId: assignment.classId, subjectId: assignment.subjectId }
    );

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Atribuição de professor não encontrada.");
    throw err;
  }
}
