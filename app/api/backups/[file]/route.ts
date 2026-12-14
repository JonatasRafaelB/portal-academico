// Backup file API — restore and delete a specific backup.
//
// The backup filename is the URL path segment ([file]) and is validated to
// match the backup naming convention (lib/backup.ts) to prevent path traversal.
// Restricted to administrators. All operations are audited (LGPD).
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { restoreBackup, deleteBackup } from "@/lib/backup";
import { ok, deleted, badRequest, notFound } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

type RouteContext = { params: Promise<{ file: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { file } = await params;
    const session = await requireRole("ADMINISTRATOR");

    await restoreBackup(file);

    await logAudit(
      session.userId!,
      "Database",
      file,
      AuditAction.UPDATE,
      { restored: true, restoredFrom: file }
    );

    return ok({ restoredFrom: file });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (err instanceof Error && err.message === "Arquivo de backup inválido.") {
      return badRequest("Arquivo de backup inválido.");
    }
    if (err instanceof Error && err.message === "Arquivo de backup não encontrado.") {
      return notFound("Arquivo de backup não encontrado.");
    }
    throw err;
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { file } = await params;
    const session = await requireRole("ADMINISTRATOR");

    await deleteBackup(file);

    await logAudit(
      session.userId!,
      "Backup",
      file,
      AuditAction.DELETE,
      { deleted: true }
    );

    return deleted();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (err instanceof Error && err.message === "Arquivo de backup inválido.") {
      return badRequest("Arquivo de backup inválido.");
    }
    if (err instanceof Error && err.message === "Arquivo de backup não encontrado.") {
      return notFound("Arquivo de backup não encontrado.");
    }
    throw err;
  }
}
