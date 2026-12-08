// Attendance API — list (GET) and create (POST).
// Role-based: teachers see/edit only their own classes; coordinators and
// administrators see and edit all. Writes are audited (LGPD).
import { prisma, isPrismaError } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { logAudit } from "@/lib/audit";
import { attendanceCreateSchema } from "@/lib/schemas";
import { created, badRequest, conflict, okPaginated } from "@/lib/responses";
import { AuditAction } from "@/generated/prisma/enums";

const attendanceSelect = {
  id: true,
  date: true,
  present: true,
  createdAt: true,
  student: { select: { id: true, name: true, email: true } },
  class: { select: { id: true, code: true, name: true } },
  bimester: { select: { id: true, code: true, name: true } },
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
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const url = new URL(request.url);
    const studentId = url.searchParams.get("studentId");
    const classId = url.searchParams.get("classId");
    const bimesterId = url.searchParams.get("bimesterId");
    const q = url.searchParams.get("q");

    const where: Record<string, unknown> = {};
    if (classIds !== null || classId) {
      let ids: string[];
      if (classIds !== null) {
        ids = classId ? classIds.filter((c) => c === classId) : classIds;
      } else {
        ids = [classId!];
      }
      where.classId = { in: ids };
    }
    if (studentId) where.studentId = studentId;
    if (bimesterId) where.bimesterId = bimesterId;
    // Free-text search on the student's name or email.
    if (q) {
      where.student = {
        OR: [{ name: { contains: q } }, { email: { contains: q } }],
      };
    }

    // A student only ever sees their own attendance.
    if (session.role === "STUDENT") {
      where.studentId = session.userId;
    }

    // Pagination: `page` (1-based) and `pageSize` (capped to keep list queries
    // bounded). Defaults to page 1 with 10 items per page.
    const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get("pageSize") ?? "10", 10) || 1));
    const skip = (page - 1) * pageSize;

    const [total, attendances] = await Promise.all([
      prisma.attendance.count({ where }),
      prisma.attendance.findMany({
        select: attendanceSelect,
        where,
        orderBy: { date: "desc" },
        skip,
        take: pageSize,
      }),
    ]);

    const totalPages = total > 0 ? Math.ceil(total / pageSize) : 0;
    return okPaginated(attendances, { total, page, pageSize, totalPages });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    // Students can only view their own attendance — no write access.
    if (session.role === "STUDENT") {
      return authErrorResponse({
        status: 403,
        message: "Acesso negado. Alunos não podem registrar frequência.",
      } as any);
    }
    const classIds = await accessibleClassIds(session.role!, session.userId!);

    const body = await readBody(request);
    const parsed = attendanceCreateSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Requisito inválido.");
    }
    const { studentId, classId, bimesterId, date, present } = parsed.data;

    if (classIds !== null && !classIds.includes(classId)) {
      return authErrorResponse({ status: 403, message: "Acesso negado. Você só pode registrar a frequência das suas próprias turmas." } as any);
    }

    // The class must exist.
    const cls = await prisma.class.findUnique({ where: { id: classId }, select: { id: true, code: true, name: true } });
    if (!cls) return badRequest("Turma não encontrada.");

    // The student must be enrolled in the class.
    const enrollment = await prisma.classEnrollment.findMany({
      where: { studentId, classId },
      take: 1,
    });
    if (enrollment.length === 0) {
      return badRequest("Aluno não matriculado nesta turma.");
    }

    const attendance = await prisma.attendance.create({
      data: {
        studentId,
        classId,
        bimesterId,
        date: new Date(date),
        present,
      },
      select: attendanceSelect,
    });

    await logAudit(
      session.userId!,
      "Attendance",
      attendance.id,
      AuditAction.CREATE,
      { studentId, classId, bimesterId, date, present }
    );

    return created(attendance);
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (isPrismaError(err, ["P1009", "P2002"])) {
      return conflict("Frequência já registrada para este aluno, turma e data.");
    }
    throw err;
  }
}
