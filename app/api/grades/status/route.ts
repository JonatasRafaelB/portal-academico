// Status API — GET /api/grades/status
//
// Returns, for every class the user can access, each student's failing and
// recovery status (the subjects where the student is "failed" or in
// "recovery"). "inprogress" subjects are intentionally not listed: the status
// focuses on failing and recovery grades.
// Role-scoped:
// - coordinators/administrators: all classes, all students;
// - teachers: only the classes they are assigned to (all subjects in those
//   classes);
// - students: only their own row, in the classes they are enrolled in.
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { computeClassStatuses } from "@/lib/status";
import { ok } from "@/lib/responses";

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const classes = await computeClassStatuses(session.role!, session.userId!);
    return ok({ classes });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
