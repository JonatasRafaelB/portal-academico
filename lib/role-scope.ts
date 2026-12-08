// Role-based scoping. Teachers (USER) can only see/edit the classes and
// subjects they teach; Students (STUDENT) can only see their own classes
// (and, in the grade endpoints, only their own rows); Coordinators and
// Administrators see and edit all. The helpers below return the set of
// accessible (class, subject) pairs, or `null` when there is no restriction
// (coordinator/admin), so callers can build a `where` filter accordingly.
import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma/enums";

// A (classId, subjectId) pair the user may access. `subjectId` is `null` when
// the access is at the class level (the whole class, any subject) — e.g. a
// teacher assigned to a class without a specific subject, or a student.
export interface ClassSubjectPair {
  classId: string;
  subjectId: string | null;
}

/**
 * Returns the class IDs accessible to the user, or `null` for unrestricted
 * roles (COORDINATOR, ADMINISTRATOR). For a USER (teacher) this is the list of
 * classes they are assigned to via TeacherAssignment; for a STUDENT this is
 * the list of classes they are enrolled in via ClassEnrollment.
 */
export async function accessibleClassIds(role: Role, userId: string): Promise<string[] | null> {
  const pairs = await accessibleClassSubjectPairs(role, userId);
  if (pairs === null) return null;
  return [...new Set(pairs.map((p) => p.classId))];
}

/**
 * Returns the (classId, subjectId) pairs accessible to the user, or `null` for
 * unrestricted roles (COORDINATOR, ADMINISTRATOR). For a USER (teacher) this is
 * the set of (class, subject) they are assigned to via TeacherAssignment — a
 * null subjectId means the teacher is assigned to the whole class. For a
 * STUDENT this is the list of classes they are enrolled in via
 * ClassEnrollment (subjectId null, i.e. all subjects in each class).
 */
export async function accessibleClassSubjectPairs(
  role: Role,
  userId: string
): Promise<ClassSubjectPair[] | null> {
  if (role === "USER") {
    const assignments = await prisma.teacherAssignment.findMany({
      where: { teacherId: userId },
      select: { classId: true, subjectId: true },
    });
    return assignments.map((a) => ({ classId: a.classId, subjectId: a.subjectId }));
  }
  if (role === "STUDENT") {
    const enrollments = await prisma.classEnrollment.findMany({
      where: { studentId: userId },
      select: { classId: true },
    });
    return enrollments.map((e) => ({ classId: e.classId, subjectId: null }));
  }
  return null;
}

// Whether the user can access a specific (class, subject) pair. A null-subject
// assignment grants access to every subject in that class.
export function isClassSubjectAccessible(
  pairs: ClassSubjectPair[] | null,
  classId: string,
  subjectId: string | null
): boolean {
  if (pairs === null) return true;
  return pairs.some(
    (p) => p.classId === classId && (p.subjectId === null || p.subjectId === subjectId)
  );
}

// Whether the user can access the class at all (any subject).
export function isClassAccessible(pairs: ClassSubjectPair[] | null, classId: string): boolean {
  if (pairs === null) return true;
  return pairs.some((p) => p.classId === classId);
}

// The set of subject IDs the user may access in a given class. Returns:
//   null  -> every subject in the class (unrestricted, or a class-level assignment)
//   []    -> none (the class is not accessible)
//   array -> the specific subject IDs
export function accessibleSubjectIdsForClass(
  pairs: ClassSubjectPair[] | null,
  classId: string
): string[] | null {
  if (pairs === null) return null;
  const inClass = pairs.filter((p) => p.classId === classId);
  if (!inClass.length) return [];
  if (inClass.some((p) => p.subjectId === null)) return null;
  return inClass.map((p) => p.subjectId as string);
}

// Builds a Prisma `where` fragment that restricts an assessment to the user's
// accessible (class, subject) pairs, optionally intersected with a single
// `classId`. For unrestricted roles only an explicit `classId` is honored.
// Returns `{}` when there is no restriction. A scoped user with no matching
// pair gets an always-false filter (`classId: { in: [] }`).
export function accessibleAssessmentWhere(
  pairs: ClassSubjectPair[] | null,
  classId?: string
): Record<string, unknown> {
  if (pairs === null) {
    return classId ? { assessment: { classId } } : {};
  }
  const scoped = classId ? pairs.filter((p) => p.classId === classId) : pairs;
  if (!scoped.length) return { assessment: { classId: { in: [] } } };
  const or = scoped.map((p) =>
    p.subjectId ? { classId: p.classId, subjectId: p.subjectId } : { classId: p.classId }
  );
  return { assessment: { OR: or } };
}
