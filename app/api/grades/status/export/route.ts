// Status export API — GET /api/grades/status/export
//
// Downloads the (role-scoped) status summary as an `.xlsx` file built with
// ExcelJS. One worksheet per class (named by the short class code, e.g.
// EMPM1A), mirroring the Status page, which only lists students with at
// least one subject in recovery or failed. When a student has failed more
// than 6 subjects, both subject columns show the flat status "Reprovado"
// instead of listing each subject — consistent with the Status page. Sheets
// are styled to be print-ready (bold filled header, borders, repeated header
// row, fit-to-width page setup).
// Available to teachers, coordinators and administrators — students are not
// allowed to export (the UI hides the button for them, but the API rejects
// the request as well).
import ExcelJS from "exceljs";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { computeClassStatuses } from "@/lib/status";
import { badRequest } from "@/lib/responses";

// More than this many failed subjects → flat "Reprovado" (no subject list).
const MAX_FAILED_BEFORE_FLAT = 6;
const FLAT_LABEL = "Reprovado";

// Column layout (no "Turma" column — the class is the sheet name).
const COLUMNS = [
  { key: "student", width: 35 },
  { key: "recovery", width: 45 },
  { key: "failed", width: 45 },
];
const HEADER_ROW = ["Aluno", "Em recuperação", "Reprovado"];

// Print-ready styling shared across all worksheets.
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFB0B0B0" } },
  bottom: { style: "thin", color: { argb: "FFB0B0B0" } },
  left: { style: "thin", color: { argb: "FFB0B0B0" } },
  right: { style: "thin", color: { argb: "FFB0B0B0" } },
};
const HEADER_FONT = { bold: true, color: { argb: "FFFFFFFF" } };
const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF2F549E" },
};

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    if (session.role === "STUDENT") {
      return badRequest(
        "A exportação de status é reservada a professores, coordenadores e administradores."
      );
    }

    const classes = await computeClassStatuses(session.role!, session.userId!);

    const workbook = new ExcelJS.Workbook();
    workbook.title = "Status";

    const usedSheetNames = new Set<string>();
    for (const cls of classes) {
      // Sheet name = short class code (e.g. EMPM1A). Guard against duplicate
      // codes by appending a "(N)" suffix.
      const worksheet = workbook.addWorksheet(uniqueName(cls.code, usedSheetNames));
      worksheet.columns = COLUMNS;
      worksheet.addRow(HEADER_ROW);

      for (const s of cls.students) {
        // Only export students with at least one subject in recovery or
        // failed — same filter as the Status page.
        if (s.recoverySubjects.length === 0 && s.failedSubjects.length === 0) continue;
        const flat = s.failedSubjects.length > MAX_FAILED_BEFORE_FLAT;
        worksheet.addRow({
          student: s.name ?? "",
          recovery: flat ? FLAT_LABEL : s.recoverySubjects.map((x) => x.name).join(", "),
          failed: flat ? FLAT_LABEL : s.failedSubjects.map((x) => x.name).join(", "),
        });
      }

      const lastRow = worksheet.rowCount;
      styleWorksheet(worksheet, lastRow);

      // Page setup: landscape, fit to one page wide, repeat the header row
      // on every printed page.
      worksheet.pageSetup = {
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1000,
        printArea: `A1:C${lastRow}`,
        printTitlesRow: "1:1",
      };
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="status.xlsx"`,
      },
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}

// Return a unique worksheet name: the short class code, or the code with a
// "(N)" suffix if another class already uses it.
function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  let i = 2;
  while (used.has(`${name} (${i})`)) i++;
  const candidate = `${name} (${i})`;
  used.add(candidate);
  return candidate;
}

// Apply print-ready styling: bold filled header, bordered cells, wrapped
// subject columns, top alignment.
function styleWorksheet(worksheet: ExcelJS.Worksheet, lastRow: number) {
  const colCount = COLUMNS.length;
  const header = worksheet.getRow(1);
  for (let c = 1; c <= colCount; c++) {
    const cell = header.getCell(c);
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.border = BORDER;
    cell.alignment = { horizontal: "left", vertical: "middle" };
  }
  for (let r = 2; r <= lastRow; r++) {
    const row = worksheet.getRow(r);
    for (let c = 1; c <= colCount; c++) {
      const cell = row.getCell(c);
      cell.border = BORDER;
      cell.alignment =
        c >= 2
          ? { wrapText: true, horizontal: "left", vertical: "top" }
          : { horizontal: "left", vertical: "top" };
    }
  }
}
