// Classes API — update (PUT) and delete (DELETE) a single class.
// Only coordinators and administrators can modify the school structure.
// Writes are audited (LGPD).
//
// Note: foreign keys are set to `restrict`, so deleting a class that still has
// teacher assignments, student enrollments, assessments or attendance fails.
// The endpoint catches that and returns a conflict (409) with a clear message
// instead of a raw 500.
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { classUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound, conflict } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const classSelect = {
  id: true,
  code: true,
  name: true,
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
    const parsed = classUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const cls = await prisma.class.findUnique({ where: { id }, select: classSelect });
    if (!cls) return notFound("Turma não encontrada.");

    const data: { code?: string; name?: string } = {};
    if (update.code !== undefined) data.code = update.code;
    if (update.name !== undefined) data.name = update.name;

    const updated = await prisma.class.update({
      where: { id: cls.id },
      data,
      select: classSelect,
    });

    await logAudit(
      session.userId!,
      "Class",
      cls.id,
      AuditAction.UPDATE,
      { before: { code: cls.code, name: cls.name }, after: update }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Turma não encontrada.");
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const cls = await prisma.class.findUnique({ where: { id }, select: { id: true, code: true, name: true } });
    if (!cls) return notFound("Turma não encontrada.");

    await prisma.class.delete({ where: { id: cls.id } });

    await logAudit(
      session.userId!,
      "Class",
      cls.id,
      AuditAction.DELETE,
      { code: cls.code, name: cls.name }
    );

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Turma não encontrada.");
    if (isPrismaError(err, ["P2030", "P2003"])) {
      return conflict(
        "Não é possível excluir uma turma com professores, alunos, avaliações ou frequência. Exclua-os primeiro."
      );
    }
    throw err;
  }
}
