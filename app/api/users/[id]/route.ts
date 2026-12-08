// Users API — update (PUT) and delete (DELETE) a single user.
// Only coordinators and administrators can modify users. Writes are audited
// (LGPD).
//
// Note: deleting a user is a *soft delete* — the user is marked as deleted and
// can no longer log in, but all related records (enrollments, grades,
// attendance, teacher assignments) are preserved for compliance.
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { userUpdateSchema } from "@/lib/schemas";
import { ok, badRequest, notFound } from "@/lib/responses";
import { AuditAction, Role } from "@/generated/prisma/enums";
import { hashPassword } from "@/lib/password";

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isDeleted: true,
  createdAt: true,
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
    const parsed = userUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const update = parsed.data;

    const user = await prisma.user.findUnique({
      where: { id },
      select: userSelect,
    });
    if (!user) return notFound("Usuário não encontrado.");

    const data: { name?: string; email?: string; role?: Role; password?: string } = {};
    if (update.email !== undefined) data.email = update.email.toLowerCase();
    if (update.name !== undefined) data.name = update.name;
    if (update.role !== undefined) data.role = update.role;
    if (update.password !== undefined) data.password = hashPassword(update.password);

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });

    await logAudit(session.userId!, "User", user.id, AuditAction.UPDATE, {
      before: { name: user.name, email: user.email, role: user.role },
      after: { name: updated.name, email: updated.email, role: updated.role },
    });

    return ok(updated);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Usuário não encontrado.");
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true },
    });
    if (!user) return notFound("Usuário não encontrado.");

    await prisma.user.update({
      where: { id },
      data: { isDeleted: true },
    });

    await logAudit(session.userId!, "User", user.id, AuditAction.DELETE, {
      name: user.name,
      email: user.email,
    });

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Usuário não encontrado.");
    throw err;
  }
}
