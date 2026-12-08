// Bimesters API — update (PUT) and delete (DELETE) a single bimester.
// Only coordinators and administrators can modify the school structure.
// Writes are audited (LGPD).
//
// Note: foreign keys are set to `restrict`, so deleting a bimester that still
// has assessments or attendance fails. The endpoint catches that and returns
// a conflict (409) with a clear message instead of a raw 500.
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { bimesterUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound, conflict } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const bimesterSelect = {
  id: true,
  code: true,
  name: true,
  academicYearId: true,
  academicYear: { select: { id: true, code: true } },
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
    const parsed = bimesterUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const bimester = await prisma.bimester.findUnique({ where: { id }, select: bimesterSelect });
    if (!bimester) return notFound("Bimestre não encontrado.");

    const data: { code?: string; name?: string; startAt?: Date; endAt?: Date } = {};
    if (update.code !== undefined) data.code = update.code;
    if (update.name !== undefined) data.name = update.name;
    if (update.startAt !== undefined) data.startAt = new Date(update.startAt);
    if (update.endAt !== undefined) data.endAt = new Date(update.endAt);

    const updated = await prisma.bimester.update({
      where: { id: bimester.id },
      data,
      select: bimesterSelect,
    });

    await logAudit(
      session.userId!,
      "Bimester",
      bimester.id,
      AuditAction.UPDATE,
      { before: { code: bimester.code, name: bimester.name }, after: update }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Bimestre não encontrado.");
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const bimester = await prisma.bimester.findUnique({
      where: { id },
      select: { id: true, code: true, name: true },
    });
    if (!bimester) return notFound("Bimestre não encontrado.");

    await prisma.bimester.delete({ where: { id: bimester.id } });

    await logAudit(
      session.userId!,
      "Bimester",
      bimester.id,
      AuditAction.DELETE,
      { code: bimester.code, name: bimester.name }
    );

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Bimestre não encontrado.");
    if (isPrismaError(err, ["P2030", "P2003"])) {
      return conflict(
        "Não é possível excluir um bimestre com avaliações ou registros de frequência. Exclua-os primeiro."
      );
    }
    throw err;
  }
}
