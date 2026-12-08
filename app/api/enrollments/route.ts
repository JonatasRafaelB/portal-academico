// Student enrollments API — list (GET, role-scoped) and create (POST).
// Teachers (USER) can only see enrollments of their own classes; coordinators
// and administrators see all. Creating an enrollment is restricted to
// coordinators and administrators. Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireUser, requireRole, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { enrollmentCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest, conflict } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const enrollmentSelect = {
  id: true,
  studentId: true,
  student: { select: { id: true, name: true, email: true, role: true } },
  classId: true,
  "class": { select: { id: true, code: true, name: true } },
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
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const where = classIds !== null ? { classId: { in: classIds } } : undefined;

    const enrollments = await prisma.classEnrollment.findMany({
      where,
      select: enrollmentSelect,
      orderBy: { "class": { code: "asc" } },
    });

    return ok(enrollments);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = enrollmentCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { studentId, classId } = parsed.data;

    // The student and the class must exist.
    const student = await prisma.user.findUnique({
      where: { id: studentId },
      select: { id: true, name: true, email: true, isDeleted: true },
    });
    if (!student) return badRequest("Aluno não encontrado.");
    if (student.isDeleted) return badRequest("Usuário desativado.");

    const cls = await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
    if (!cls) return badRequest("Turma não encontrada.");

    const enrollment = await prisma.classEnrollment.create({
      data: { studentId, classId },
      select: enrollmentSelect,
    });

    await logAudit(session.userId!, "ClassEnrollment", enrollment.id, AuditAction.CREATE, {
      studentId,
      classId,
    });

    return created(enrollment);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, ["P1009", "P2002"])) {
      return conflict("Esse aluno já está matriculado nessa turma.");
    }
    throw err;
  }
}
