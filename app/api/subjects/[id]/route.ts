// Subjects API — update (PUT) and delete (DELETE) a single subject.
// Only coordinators and administrators can modify the school structure.
// Writes are audited (LGPD).
//
// Note: the subject references are nullable with `setNull`, so deleting a
// subject succeeds and the teacher assignments / assessments lose their
// reference to it (subjectId is set to null).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { subjectUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const subjectSelect = {
  id: true,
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
    const parsed = subjectUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const subject = await prisma.subject.findUnique({ where: { id }, select: subjectSelect });
    if (!subject) return notFound("Disciplina não encontrada.");

    const data: { name?: string } = {};
    if (update.name !== undefined) data.name = update.name;

    const updated = await prisma.subject.update({
      where: { id: subject.id },
      data,
      select: subjectSelect,
    });

    await logAudit(
      session.userId!,
      "Subject",
      subject.id,
      AuditAction.UPDATE,
      { before: { name: subject.name }, after: update }
    );

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Disciplina não encontrada.");
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const subject = await prisma.subject.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!subject) return notFound("Disciplina não encontrada.");

    await prisma.subject.delete({ where: { id: subject.id } });

    await logAudit(session.userId!, "Subject", subject.id, AuditAction.DELETE, {
      name: subject.name,
    });

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Disciplina não encontrada.");
    throw err;
  }
}
