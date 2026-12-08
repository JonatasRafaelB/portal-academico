// Audit log API — read-only view of the audit trail (LGPD compliance).
//
// Every write in the system is logged to the AuditLog table (see lib/audit.ts);
// this endpoint is the only way to read it. Restricted to administrators:
// compliance data about users and their actions is the most sensitive record
// in the system.
import { prisma } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { ok } from "@/lib/responses";

export async function GET(request: Request) {
  try {
    await requireRole("ADMINISTRATOR");

    const url = new URL(request.url);
    const entityType = url.searchParams.get("entityType") || undefined;

    const where = entityType ? { entityType } : undefined;

    const entries = await prisma.auditLog.findMany({
      where,
      select: {
        id: true,
        userId: true,
        entityType: true,
        entityId: true,
        action: true,
        payload: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    // Resolve user IDs to names/emails for readability (no FK on AuditLog).
    const users = await prisma.user.findMany({
      select: { id: true, name: true, email: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));

    return ok(
      entries.map((e) => ({
        id: e.id,
        entityType: e.entityType,
        entityId: e.entityId,
        action: e.action,
        userId: e.userId,
        user: userMap.get(e.userId) ?? null,
        payload: e.payload,
        createdAt: e.createdAt,
      }))
    );
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
