// Students API — list students enrolled in the user's accessible classes
// (role-scoped). Used by the UI for the student dropdown.
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { ok } from "@/lib/responses";

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    // Students are `User` records enrolled (via ClassEnrollment) in one of the
    // accessible classes. For unrestricted roles (coordinator/admin) that is
    // every class; for a teacher it is their own classes. We always filter to
    // *enrolled* users so teachers/admins are never listed as students.
    const ids =
      classIds !== null
        ? classIds
        : (await prisma.class.findMany({ select: { id: true } })).map((c) => c.id);
    const where = { classes: { some: { classId: { in: ids } } } };
    const students = await prisma.user.findMany({
      where,
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    });

    return ok(students);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
