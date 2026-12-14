// Backup API — list, create, restore and delete database backups.
//
// Used by the admin console to keep full copies of the database and to restore
// them if needed. Restricted to administrators (backups contain the entire
// database, including student data). All operations are audited (LGPD).
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { listBackups, createBackup } from "@/lib/backup";
import { ok, created } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

export async function GET(request: Request) {
  try {
    await requireRole("ADMINISTRATOR");
    const backups = await listBackups();
    return ok(backups);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("ADMINISTRATOR");

    const backup = await createBackup();

    await logAudit(
      session.userId!,
      "Backup",
      backup.name,
      AuditAction.CREATE,
      { size: backup.size, sizeHuman: backup.sizeHuman, date: backup.date }
    );

    return created(backup);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
