// POST /api/onboarding/import — step 2 of the onboarding wizard (import mode):
// imports a SigEduc "Relatório de Acompanhamentos de Notas dos Estudantes"
// (.xlsx) file, creating the classes, subjects, teachers, students and every
// filled bimester grade. The academic year is created automatically when it
// does not exist yet.
// Public endpoint: the wizard runs before any user exists.
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { badRequest, created, internal } from "@/lib/responses";
import { parseSigEducXlsx } from "@/lib/sigeduc-parser";
import { runImport } from "@/lib/importer";
import { getSchoolConfig } from "@/lib/config";
import { AuditAction } from "@/generated/prisma/enums";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return badRequest("Informe o arquivo Excel (.xlsx) para importar.");
    }
    if (file.size === 0) {
      return badRequest("O arquivo está vazio.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const importData = await parseSigEducXlsx(buffer);

    const { passingThreshold } = await getSchoolConfig();
    await runImport(importData, false, passingThreshold);

    const admin = await prisma.user.findFirst({ where: { role: "ADMINISTRATOR" } });
    if (admin) {
      await logAudit(admin.id, "Import", file.name ?? "sigeduc.xlsx", AuditAction.CREATE, {
        source: file.name ?? "sigeduc.xlsx",
        ...importData.totals,
      });
    }

    return created({
      overwritten: false,
      totals: importData.totals,
    });
  } catch (err) {
    if (err instanceof Error) {
      console.error("onboarding import error:", err);
      return badRequest(err.message);
    }
    return internal();
  }
}
