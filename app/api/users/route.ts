// Users API — list (GET) and create (POST) users.
// Used by the admin console to populate the teacher/student dropdowns and to
// manage teachers, students, coordinators and administrators.
// Restricted to coordinators and administrators (see-all scope).
// Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { userCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest, conflict } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";
import { hashPassword } from "@/lib/password";

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isDeleted: true,
  createdAt: true,
};

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null as unknown as Record<string, unknown>;
  }
}

export async function GET(request: Request) {
  try {
    await requireRole("COORDINATOR");

    const users = await prisma.user.findMany({
      select: userSelect,
      orderBy: { name: "asc" },
    });

    return ok(users);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = userCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { email, name, role, password } = parsed.data;

    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        name,
        role,
        password: hashPassword(password),
      },
      select: userSelect,
    });

    await logAudit(session.userId!, "User", user.id, AuditAction.CREATE, {
      email,
      name,
      role,
    });

    return created(user);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, ["P1009", "P2002"])) {
      return conflict("Esse e-mail já está registrado.");
    }
    throw err;
  }
}
