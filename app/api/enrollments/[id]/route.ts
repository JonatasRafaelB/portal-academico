// Student enrollments API — delete (DELETE) a single enrollment.
// Enrollments have no mutable fields (the student/class pair is the identity),
// so there is no update endpoint. Only coordinators and administrators can
// remove an enrollment. Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { ok, notFound } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await requireRole("COORDINATOR");

    const enrollment = await prisma.classEnrollment.findUnique({
      where: { id },
      select: { id: true, studentId: true, classId: true },
    });
    if (!enrollment) return notFound("Matrícula não encontrada.");

    await prisma.classEnrollment.delete({ where: { id: enrollment.id } });

    await logAudit(session.userId!, "ClassEnrollment", enrollment.id, AuditAction.DELETE, {
      studentId: enrollment.studentId,
      classId: enrollment.classId,
    });

    return ok();
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, "P2025")) return notFound("Matrícula não encontrada.");
    throw err;
  }
}
