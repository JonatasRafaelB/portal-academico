// Classes API — list (GET, role-scoped) and create (POST).
// The list is visible to every authenticated user (teachers see only their own
// classes); creation is restricted to coordinators and administrators.
// Writes are audited (LGPD).
import { prisma } from "@/lib/prisma";
import { requireUser, requireRole, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { classCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest } from "@/lib/responses";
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

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const where = classIds !== null ? { id: { in: classIds } } : {};
    const classes = await prisma.class.findMany({
      where,
      select: classSelect,
      orderBy: { code: "asc" },
    });

    return ok(classes);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = classCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { code, name, academicYearId } = parsed.data;

    // The academic year must exist.
    const year = await prisma.academicYear.findUnique({ where: { id: academicYearId }, select: { id: true } });
    if (!year) return badRequest("Ano letivo não encontrado.");

    const cls = await prisma.class.create({
      data: { code, name, academicYearId },
      select: classSelect,
    });

    await logAudit(session.userId!, "Class", cls.id, AuditAction.CREATE, { code, name, academicYearId });

    return created(cls);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
