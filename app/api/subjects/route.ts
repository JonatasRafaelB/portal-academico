// Subjects API — list (GET, any authenticated user) and create (POST).
// Subjects belong to an academic year; the list is not class scoped.
// Creation is restricted to coordinators and administrators.
// Writes are audited (LGPD).
import { prisma } from "@/lib/prisma";
import { requireUser, requireRole, authErrorResponse } from "@/auth/authorize";
import {
  accessibleClassSubjectPairs,
  accessibleSubjectIdsForClass,
  isClassAccessible,
} from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { subjectCreateSchema } from "@/lib/schemas";
import { ok, created, badRequest } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const subjectSelect = {
  id: true,
  name: true,
  academicYearId: true,
  academicYear: { select: { id: true, code: true } },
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
    const session = await requireUser();
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const url = new URL(request.url);
    const classId = url.searchParams.get("classId");

    const where: Record<string, unknown> = {};
    if (classId) {
      if (!isClassAccessible(pairs, classId)) {
        return authErrorResponse({
          status: 403,
          message: "Acesso negado. Você só pode acessar as suas próprias turmas.",
        } as any);
      }
      // Only subjects that have at least one assessment in this class.
      where.assessments = { some: { classId } };
      // A teacher only sees the subjects they teach in this class (null means
      // all subjects — either an unrestricted role or a class-level assignment).
      const subjectIds = accessibleSubjectIdsForClass(pairs, classId);
      if (subjectIds !== null) {
        where.id = { in: subjectIds };
      }
    }

    const subjects = await prisma.subject.findMany({
      select: subjectSelect,
      where,
      orderBy: { name: "asc" },
    });

    return ok(subjects);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("COORDINATOR");

    const body = await readBody(request);
    const parsed = subjectCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { name, academicYearId } = parsed.data;

    // The academic year must exist.
    const year = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: { id: true },
    });
    if (!year) return badRequest("Ano letivo não encontrado.");

    const subject = await prisma.subject.create({
      data: { name, academicYearId },
      select: subjectSelect,
    });

    await logAudit(session.userId!, "Subject", subject.id, AuditAction.CREATE, {
      name,
      academicYearId,
    });

    return created(subject);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
