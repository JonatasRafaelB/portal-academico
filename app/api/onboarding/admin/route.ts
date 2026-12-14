// POST /api/onboarding/admin — step 1 of the onboarding wizard: create the
// first (administrator) user and the default school configuration.
// Public endpoint: the admin does not exist yet, so there is no session to
// authenticate against.
import { prisma } from "@/lib/prisma";
import { DEFAULT_RECOVERY_RULES } from "@/lib/domain";
import { hashPassword } from "@/lib/password";
import { logAudit } from "@/lib/audit";
import { hasUsers } from "@/lib/init";
import { created, badRequest, conflict, internal } from "@/lib/responses";
import { z } from "zod";
import { AuditAction } from "@/generated/prisma/enums";

// The wizard always creates the administrator account, so `role` is not
// accepted in the body (it is fixed server-side).
const onboardingAdminSchema = z.object({
  email: z.string().min(1).max(255).email(),
  name: z.string().min(1).max(100),
  password: z.string().min(6).max(128),
});

export async function POST(request: Request) {
  try {
    if (await hasUsers()) {
      return conflict("O sistema já foi inicializado. Use a tela de login.");
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return badRequest("Requisito inválido. Verifique os dados enviados.");

    const parsed = onboardingAdminSchema.safeParse(body);
    if (!parsed.success) {
      // zod v4: ZodError exposes `issues` (no `.errors` property).
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido. Verifique os dados enviados.");
    }
    const { email, name, password } = parsed.data;

    // The wizard only ever creates the administrator account.
    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        name,
        role: "ADMINISTRATOR",
        password: hashPassword(password),
      },
    });

    // Default school policies (passing threshold 6.0, recovery formula
    // (2 × yearly average + final exam) / 3). lib/config.ts already falls
    // back to these defaults when the row is absent, but persisting it makes
    // the first run explicit.
    const config = await prisma.schoolConfig.findFirst();
    if (!config) {
      await prisma.schoolConfig.create({
        data: { passingThreshold: 6.0, recoveryRules: DEFAULT_RECOVERY_RULES },
      });
    }

    await logAudit(user.id, "User", user.id, AuditAction.CREATE, { name, email, role: "ADMINISTRATOR" });

    return created({ id: user.id, email: user.email, role: user.role });
  } catch (err) {
    if (err instanceof Error) {
      console.error("onboarding admin error:", err);
      return badRequest(err.message);
    }
    return internal();
  }
}
