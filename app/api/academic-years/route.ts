// Academic years API — list (GET, any authenticated user) and create (POST).
// The academic year is the top-level container of the school structure, so
// the list is not class scoped; creation is restricted to coordinators and
// administrators. Writes are audited (LGPD).
import { prisma } from "@/lib/prisma";
import { requireUser, requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { academicYearCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest } from "@/lib/responses";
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

export async function GET(request: Request) {
  try {
    await requireUser();

    const years = await prisma.academicYear.findMany({
      select: academicYearSelect,
      orderBy: { startAt: "asc" },
    });

    return ok(years);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = academicYearCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { code, name, startAt, endAt, isActive } = parsed.data;

    const year = await prisma.academicYear.create({
      data: { code, name, startAt: new Date(startAt), endAt: new Date(endAt), isActive },
      select: academicYearSelect,
    });

    await logAudit(session.userId!, "AcademicYear", year.id, AuditAction.CREATE, {
      code,
      name,
      isActive,
    });

    return created(year);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
