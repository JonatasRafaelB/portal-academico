// GET /api/onboarding/status — tells the login page and the wizard whether the
// system has already been initialized:
//   initialized — an active academic year exists (wizard complete);
//   adminExists — the administrator account was created (skip wizard step 1).
// Public endpoint: it is called by anonymous users.
import { isInitialized, hasUsers } from "@/lib/init";
import { ok } from "@/lib/responses";

export async function GET() {
  const [initialized, adminExists] = await Promise.all([isInitialized(), hasUsers()]);
  return ok({ initialized, adminExists });
}
