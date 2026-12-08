// Attendance export API — GET /api/attendance/export
//
// Downloads the (role-scoped) attendance as an `.xlsx` file built with ExcelJS.
// Optional query params: `studentId`, `classId`, `bimesterId`, `q` (free-text
// search on the student name/email, mirroring the list endpoint).
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { ok, badRequest } from "@/lib/responses";

// Mirrors the select used by GET /api/attendance.
const attendanceSelect = {
  id: true,
  date: true,
  present: true,
  student: { select: { id: true, name: true, email: true } },
  class: { select: { id: true, code: true, name: true } },
  bimester: { select: { id: true, code: true, name: true } },
};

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
    // Respect the same free-text search as the list endpoint so the export
    // matches the filtered view shown on screen.
    if (q) {
      where.student = { OR: [{ name: { contains: q } }, { email: { contains: q } }] };
    }

    const attendances = await prisma.attendance.findMany({
      select: attendanceSelect,
      where,
      orderBy: { date: "desc" },
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Frequência");
    worksheet.columns = [
      { key: "student", header: "Aluno", width: 30 },
      { key: "email", header: "E-mail", width: 30 },
      { key: "class", header: "Turma", width: 15 },
      { key: "bimester", header: "Bimestre", width: 15 },
      { key: "date", header: "Data", width: 15 },
      { key: "present", header: "Presente", width: 15 },
    ];

    for (const a of attendances) {
      worksheet.addRow({
        student: a.student.name ?? "",
        email: a.student.email ?? "",
        class: a.class.name,
        bimester: a.bimester.code,
        date: a.date.toISOString().slice(0, 10),
        present: a.present ? "Sim" : "Não",
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="frequencia.xlsx"`,
      },
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
