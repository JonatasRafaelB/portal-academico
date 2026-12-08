// School configuration API — configurable policies (LGPD/audit).
//
// `passingThreshold` (the minimum grade to pass) and `recoveryRules` (the
// formula used to compute the recovery grade) live in the DB (`SchoolConfig`)
// instead of hardcoded constants. Changing the threshold backfills the
// stored `passed` flag on every grade entry so the data never drifts.
// Admin-only: policies are school-wide and affect every student's records.
import { prisma } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { getSchoolConfig, saveSchoolConfig } from "@/lib/config";
import { configUpdateSchema } from "@/lib/schemas";
import { ok, badRequest } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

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
    await requireRole("ADMINISTRATOR");
    const config = await getSchoolConfig();
    return ok(config);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireRole("ADMINISTRATOR");

    const body = await readBody(request);
    const parsed = configUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }

    const before = await getSchoolConfig();
    const existed = (await prisma.schoolConfig.findFirst()) !== null;
    const next = await saveSchoolConfig({
      passingThreshold: parsed.data.passingThreshold ?? before.passingThreshold,
      recoveryRules: parsed.data.recoveryRules ?? before.recoveryRules,
    });

    // The stored `passed` flag is derived from the threshold; when the
    // threshold changes, recompute it for every grade entry (bimesterGrade
    // is non-nullable in the schema, so the comparison is always defined).
    await prisma.$queryRaw`
      UPDATE "GradeEntry" SET "passed" = ("bimesterGrade" >= ${next.passingThreshold})
    `;

    const configRow = await prisma.schoolConfig.findFirst();
    await logAudit(
      session.userId!,
      "SchoolConfig",
      configRow?.id ?? "",
      existed ? AuditAction.UPDATE : AuditAction.CREATE,
      { before, after: next }
    );

    return ok(next);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
