// First-run initialization checks. The onboarding wizard counts as "completed"
// when an active academic year exists (that is what the rest of the site needs
// to work). The administrator account is created in the first wizard step,
// which is detectable separately so the wizard can skip it on a second visit.
import { prisma } from "@/lib/prisma";

// Wizard complete: the school has at least one active academic year.
export async function isInitialized(): Promise<boolean> {
  const year = await prisma.academicYear.findFirst({ where: { isActive: true } });
  return year !== null;
}

// Wizard step 1 done: at least one user exists (the administrator).
export async function hasUsers(): Promise<boolean> {
  const user = await prisma.user.findFirst();
  return user !== null;
}
