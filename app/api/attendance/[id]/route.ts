// Attendance API — update (PUT) and delete (DELETE) a single attendance record.
// Role-based: teachers edit only their own classes; coordinators/administrators
// edit all. Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { attendanceUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const attendanceSelect = {
  id: true,
  date: true,
  present: true,
  createdAt: true,
  student: { select: { id: true, name: true, email: true } },
  class: { select: { id: true, code: true, name: true } },
  bimester: { select: { id: true, code: true, name: true } },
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

async function loadAttendance(id: string) {
  return prisma.attendance.findUnique({
    where: { id },
    select: {
      id: true,
      date: true,
      present: true,
      createdAt: true,
      classId: true,
    },
  });
}

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireUser();
    // Students can only view their own attendance — no write access.
    if (session.role === "STUDENT") {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Alunos não podem editar frequência.",
      } as any);
    }
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const body = await readBody(request);
    const parsed = attendanceUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const attendance = await loadAttendance(id);
    if (!attendance) return notFound("Frequência não encontrada.");
    if (classIds !== null && !classIds.includes(attendance.classId)) {
      return authErrorResponse({ status: 403, message: "Acesso negado. Você só pode registrar a frequência das suas próprias turmas." } as any);
    }

    const data: {
      date?: Date;
      present?: boolean;
    } = {};
    if (update.date) {
      data.date = new Date(update.date);
    }
    if (update.present !== undefined) {
      data.present = update.present;
    }

    const updated = await prisma.attendance.update({
      where: { id: attendance.id },
      data,
      select: attendanceSelect,
    });

    await logAudit(
      session.userId!,
      "Attendance",
      attendance.id,
      AuditAction.UPDATE,
      {
        before: { date: attendance.date, present: attendance.present },
        after: update,
      }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) {
      return notFound("Frequência não encontrada.");
    }
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireUser();
    // Students can only view their own attendance — no write access.
    if (session.role === "STUDENT") {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Alunos não podem excluir frequência.",
      } as any);
    }
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const attendance = await loadAttendance(id);
    if (!attendance) return notFound("Frequência não encontrada.");
    if (classIds !== null && !classIds.includes(attendance.classId)) {
      return authErrorResponse({ status: 403, message: "Acesso negado. Você só pode registrar a frequência das suas próprias turmas." } as any);
    }

    await prisma.attendance.delete({ where: { id: attendance.id } });

    await logAudit(
      session.userId!,
      "Attendance",
      attendance.id,
      AuditAction.DELETE,
      { date: attendance.date, present: attendance.present }
    );

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) {
      return notFound("Frequência não encontrada.");
    }
    throw err;
  }
}
