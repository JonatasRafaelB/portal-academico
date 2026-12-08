// Import API — POST /api/import
//
// Imports a SigEduc "Relatório de Acompanhamentos de Notas dos Estudantes"
// (.xlsx) file. The report is one row per (student × subject) and carries the
// bimester grades; from a single file we recover the classes, subjects,
// teachers, students and every filled bimester grade.
//
// Access: coordinators and administrators only.
//
// Body (multipart/form-data):
//   file      — the .xlsx file (required)
//   overwrite — "1"/"true"/"on" to wipe & re-import the academic data
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { badRequest, created, internal } from "@/lib/responses";
import { parseSigEducXlsx } from "@/lib/sigeduc-parser";
import { runImport } from "@/lib/importer";
import { getSchoolConfig } from "@/lib/config";
import { AuditAction } from "@/generated/prisma/enums";

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const overwriteRaw = formData.get("overwrite");
    const overwrite = overwriteRaw === "1" || overwriteRaw === "true" || overwriteRaw === "on";

    if (!file) {
      return badRequest("Informe o arquivo Excel (.xlsx) para importar.");
    }
    if (file.size === 0) {
      return badRequest("O arquivo está vazio.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const importData = await parseSigEducXlsx(buffer);

    const { passingThreshold } = await getSchoolConfig();
    await runImport(importData, overwrite, passingThreshold);

    await logAudit(session.userId!, "Import", file.name ?? "sigeduc.xlsx", AuditAction.CREATE, {
      overwrite,
      source: file.name ?? "sigeduc.xlsx",
      ...importData.totals,
    });

    return created({
      overwritten: overwrite,
      totals: importData.totals,
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (err instanceof Error) {
      console.error("import error:", err);
      return badRequest(err.message);
    }
    return internal();
  }
}
