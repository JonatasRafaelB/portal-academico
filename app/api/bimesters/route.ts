// Bimesters API — list (GET, any authenticated user) and create (POST).
// Bimesters are year-level (shared by all classes), so the list is not class
// scoped; creation is restricted to coordinators and administrators.
// Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireUser, requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { bimesterCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest } from "@/lib/responses";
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

export async function GET(request: Request) {
  try {
    await requireUser();

    const bimesters = await prisma.bimester.findMany({
      select: bimesterSelect,
      orderBy: { code: "asc" },
    });

    return ok(bimesters);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = bimesterCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { code, name, academicYearId, startAt, endAt } = parsed.data;

    // The academic year must exist.
    const year = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: { id: true },
    });
    if (!year) return badRequest("Ano letivo não encontrado.");

    const bimester = await prisma.bimester.create({
      data: { code, name, academicYearId, startAt: new Date(startAt), endAt: new Date(endAt) },
      select: bimesterSelect,
    });

    await logAudit(session.userId!, "Bimester", bimester.id, AuditAction.CREATE, {
      code,
      name,
      academicYearId,
    });

    return created(bimester);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
