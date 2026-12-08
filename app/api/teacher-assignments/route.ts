// Teacher assignments API — list (GET) and create (POST).
// Teachers (USER) can only see their own assignments; coordinators and
// administrators see all. Creating an assignment is restricted to coordinators
// and administrators. Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireUser, requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { teacherAssignmentCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest, conflict } from "@/lib/responses";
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

export async function GET(request: Request) {
  try {
    const session = await requireUser();

    // Teachers only see their own assignments.
    const where =
      session.role === "USER" ? { teacherId: session.userId } : undefined;

    const assignments = await prisma.teacherAssignment.findMany({
      where,
      select: teacherAssignmentSelect,
      orderBy: { "class": { code: "asc" } },
    });

    return ok(assignments);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = teacherAssignmentCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { teacherId, classId, subjectId } = parsed.data;

    // The teacher, class and (optionally) the subject must exist.
    const teacher = await prisma.user.findUnique({
      where: { id: teacherId },
      select: { id: true, name: true, email: true, isDeleted: true },
    });
    if (!teacher) return badRequest("Professor não encontrado.");
    if (teacher.isDeleted) return badRequest("Usuário desativado.");

    const cls = await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
    if (!cls) return badRequest("Turma não encontrada.");

    if (subjectId) {
      const subject = await prisma.subject.findUnique({ where: { id: subjectId }, select: { id: true } });
      if (!subject) return badRequest("Disciplina não encontrada.");
    }

    let assignment;
    if (subjectId) {
      assignment = await prisma.teacherAssignment.create({
        data: { teacherId, classId, subjectId },
        select: teacherAssignmentSelect,
      });
    } else {
      // A "class-only" assignment (no specific subject) is unique per teacher
      // + class: with the (teacherId, classId, subjectId) unique constraint,
      // NULL subjects are treated as distinct, so check for an existing
      // null-subject row before creating to avoid duplicates.
      const existing = await prisma.teacherAssignment.findFirst({
        where: { teacherId, classId, subjectId: null },
        select: { id: true },
      });
      if (existing) {
        return conflict("Esse professor já está atribuído a essa turma.");
      }
      assignment = await prisma.teacherAssignment.create({
        data: { teacherId, classId, subjectId: null },
        select: teacherAssignmentSelect,
      });
    }

    await logAudit(session.userId!, "TeacherAssignment", assignment.id, AuditAction.CREATE, {
      teacherId,
      classId,
      subjectId,
    });

    return created(assignment);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, ["P1009", "P2002"])) {
      return conflict("Esse professor já está atribuído a essa turma.");
    }
    throw err;
  }
}
