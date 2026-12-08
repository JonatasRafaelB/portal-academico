// Academic years API — update (PUT) and delete (DELETE) a single academic year.
// Only coordinators and administrators can modify the school structure.
// Writes are audited (LGPD).
//
// Note: an academic year cannot be deleted while it has bimesters, classes or
// subjects (foreign keys restrict deletion); the endpoint checks up front and
// returns a conflict with a clear message instead of failing mid-transaction.
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { academicYearUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound, conflict } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const academicYearSelect = {
  id: true,
  code: true,
  name: true,
  startAt: true,
  endAt: true,
  isActive: true,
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
    const parsed = academicYearUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const year = await prisma.academicYear.findUnique({ where: { id }, select: academicYearSelect });
    if (!year) return notFound("Ano letivo não encontrado.");

    const data: {
      code?: string;
      name?: string;
      startAt?: Date;
      endAt?: Date;
      isActive?: boolean;
    } = {};
    if (update.code !== undefined) data.code = update.code;
    if (update.name !== undefined) data.name = update.name;
    if (update.startAt !== undefined) data.startAt = new Date(update.startAt);
    if (update.endAt !== undefined) data.endAt = new Date(update.endAt);
    if (update.isActive !== undefined) data.isActive = update.isActive;

    const updated = await prisma.academicYear.update({
      where: { id: year.id },
      data,
      select: academicYearSelect,
    });

    await logAudit(
      session.userId!,
      "AcademicYear",
      year.id,
      AuditAction.UPDATE,
      { before: { code: year.code, name: year.name }, after: update }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Ano letivo não encontrado.");
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const year = await prisma.academicYear.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        name: true,
        bimesters: { select: { id: true } },
        classes: { select: { id: true } },
        subjects: { select: { id: true } },
      },
    });
    if (!year) return notFound("Ano letivo não encontrado.");

    if (year.bimesters.length > 0 || year.classes.length > 0 || year.subjects.length > 0) {
      return conflict(
        "Não é possível excluir um ano letivo com bimestres, turmas ou disciplinas associados."
      );
    }

    await prisma.academicYear.delete({ where: { id: year.id } });

    await logAudit(session.userId!, "AcademicYear", year.id, AuditAction.DELETE, {
      code: year.code,
      name: year.name,
    });

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Ano letivo não encontrado.");
    if (isPrismaError(err, ["P2030", "P2003"])) {
      return conflict(
        "Não é possível excluir um ano letivo com bimestres, turmas ou disciplinas associados."
      );
    }
    throw err;
  }
}
