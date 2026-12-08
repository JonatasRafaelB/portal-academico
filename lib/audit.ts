// Audit logging (LGPD compliance). Every write to grades/attendance is logged
// to the AuditLog table with the acting user, the entity, the action, and the
// before/after payload. The AuditLog model has no relations, so this is a
// plain insert — no FK concerns.
import { prisma } from "@/lib/prisma";
import type { AuditAction } from "@/generated/prisma/enums";

export async function logAudit(
  userId: string,
  entityType: string, // e.g. "GradeEntry", "Attendance"
  entityId: string,
  action: AuditAction,
  payload: unknown // before/after values for compliance
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId,
      entityType,
      entityId,
      action,
      payload: payload as any,
    },
  });
}
