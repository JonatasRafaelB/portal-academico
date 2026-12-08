// POST /api/onboarding/school — step 2 of the onboarding wizard (manual mode):
// creates the minimal school structure to start the site: one academic year
// with the four standard bimesters, plus the classes and subjects typed by
// the administrator.
// Public endpoint: the wizard runs before any user exists.
import { prisma } from "@/lib/prisma";
import { isInitialized } from "@/lib/init";
import { created, badRequest, conflict, internal } from "@/lib/responses";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { AuditAction } from "@/generated/prisma/enums";

const onboardingSchoolSchema = z.object({
  academicYear: z.object({
    code: z.string().min(1).max(20),
    name: z.string().min(1).max(100),
  }),
  classes: z
    .array(z.object({ code: z.string().min(1).max(30), name: z.string().min(1).max(100) }))
    .min(1),
  subjects: z.array(z.object({ name: z.string().min(1).max(100) })).min(1),
});

// The year number for the bimester dates: the numeric academic year code
// (e.g. "2026"), or the current year when the code is not numeric.
function yearFromCode(code: string): number {
  const n = Number(code);
  return Number.isInteger(n) && n > 0 ? n : new Date().getFullYear();
}

export async function POST(request: Request) {
  try {
    // The wizard ends when the academic year is created; do not create it twice.
    if (await isInitialized()) {
      return conflict("O sistema já foi inicializado. Use a tela de login.");
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return badRequest("Requisito inválido. Verifique os dados enviados.");

    const parsed = onboardingSchoolSchema.safeParse(body);
    if (!parsed.success) {
      // zod v4: ZodError exposes `issues` (no `.errors` property).
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido. Verifique os dados enviados.");
    }
    const { academicYear, classes, subjects } = parsed.data;

    const year = yearFromCode(academicYear.code);
    const bimesterDefs = [
      ["B1", `${year}-01-15T00:00:00Z`, `${year}-04-15T00:00:00Z`],
      ["B2", `${year}-04-16T00:00:00Z`, `${year}-07-15T00:00:00Z`],
      ["B3", `${year}-07-16T00:00:00Z`, `${year}-10-15T00:00:00Z`],
      ["B4", `${year}-10-16T00:00:00Z`, `${year}-12-20T00:00:00Z`],
    ];

    const admin = await prisma.user.findFirst({ where: { role: "ADMINISTRATOR" } });

    await prisma.$transaction(async (tx) => {
      const ay = await tx.academicYear.create({
        data: {
          code: academicYear.code,
          name: academicYear.name,
          startAt: `${year}-01-15T00:00:00Z`,
          endAt: `${year}-12-20T00:00:00Z`,
          isActive: true,
        },
      });

      for (const [code, startAt, endAt] of bimesterDefs) {
        await tx.bimester.create({
          data: { academicYearId: ay.id, code, name: `Bimester ${code}`, startAt, endAt },
        });
      }

      for (const c of classes) {
        await tx.class.create({
          data: { academicYearId: ay.id, code: c.code, name: c.name },
        });
      }

      for (const s of subjects) {
        await tx.subject.create({ data: { name: s.name, academicYearId: ay.id } });
      }
    });

    if (admin) {
      await logAudit(admin.id, "School", academicYear.code, AuditAction.CREATE, {
        classes: classes.map((c) => c.code),
        subjects: subjects.map((s) => s.name),
      });
    }

    return created({ academicYear: academicYear.code, classes: classes.length, subjects: subjects.length });
  } catch (err) {
    if (err instanceof Error) {
      console.error("onboarding school error:", err);
      return badRequest(err.message);
    }
    return internal();
  }
}
