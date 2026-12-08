// Grades export API — GET /api/grades/export
//
// Downloads the (role-scoped) grades as an `.xlsx` file built with ExcelJS.
// Optional query params: `studentId`, `classId`, `q` (free-text search on the
// student name/email, mirroring the list endpoint) — when omitted, the user's
// whole scope is exported.
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassSubjectPairs, accessibleAssessmentWhere } from "@/lib/role-scope";
import { ok, badRequest } from "@/lib/responses";

// Mirrors the select used by GET /api/grades so the export has the same shape.
const gradeSelect = {
  id: true,
  bimesterGrade: true,
  assessmentAvg: true,
  passed: true,
  student: { select: { id: true, name: true, email: true } },
  assessment: {
    select: {
      id: true,
      name: true,
      class: { select: { id: true, code: true, name: true } },
      bimester: { select: { id: true, code: true, name: true } },
    },
  },
};

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const url = new URL(request.url);
    const studentId = url.searchParams.get("studentId");
    const classId = url.searchParams.get("classId");
    const q = url.searchParams.get("q");

    const where: Record<string, unknown> = {};
    // Role scope: mirror the list endpoint — only grades whose assessment
    // belongs to the (class, subject) pairs the user may access, intersected
    // with an optional `classId` if provided.
    Object.assign(where, accessibleAssessmentWhere(pairs, classId ?? undefined));
    if (studentId) where.studentId = studentId;
    // Respect the same free-text search as the list endpoint so the export
    // matches the filtered view shown on screen.
    if (q) {
      where.student = { OR: [{ name: { contains: q } }, { email: { contains: q } }] };
    }

    // A student only ever exports their own grades.
    if (session.role === "STUDENT") {
      where.studentId = session.userId;
    }

    const grades = await prisma.gradeEntry.findMany({
      select: gradeSelect,
      where,
      orderBy: { createdAt: "desc" },
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Notas");
    worksheet.columns = [
      { key: "student", header: "Aluno", width: 30 },
      { key: "email", header: "E-mail", width: 30 },
      { key: "class", header: "Turma", width: 15 },
      { key: "assessment", header: "Avaliação", width: 35 },
      { key: "bimester", header: "Bimestre", width: 15 },
      { key: "bimesterGrade", header: "Nota Bimestral", width: 15 },
      { key: "assessmentAvg", header: "Média da Avaliação", width: 15 },
      { key: "passed", header: "Aprovado", width: 15 },
    ];

    for (const g of grades) {
      worksheet.addRow({
        student: g.student.name ?? "",
        email: g.student.email ?? "",
        class: g.assessment.class.name,
        assessment: g.assessment.name,
        bimester: g.assessment.bimester.code,
        bimesterGrade: Number(g.bimesterGrade),
        assessmentAvg: g.assessmentAvg != null ? Number(g.assessmentAvg) : null,
        passed: g.passed,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="notas.xlsx"`,
      },
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
