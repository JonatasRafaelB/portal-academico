// Grades export API — GET /api/grades/export/grid
//
// Downloads the (role-scoped) grade database as an `.xlsx` file built with
// ExcelJS: one worksheet per class. Each worksheet lists, for every enrolled
// student, the bimester grades and the final exam (editable), then the
// per-subject average, the total average and the status — the latter three as
// live formulas that mirror the Grades/Averages pages. Every cell is locked
// except the bimester and final-exam grade cells.
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassIds } from "@/lib/role-scope";
import { getSchoolConfig, SchoolConfigData } from "@/lib/config";
import {
  RECOVERY_PASSING_THRESHOLD,
  RECOVERY_MINIMUM_AVERAGE,
  RecoveryRules,
} from "@/lib/domain";
import { badRequest } from "@/lib/responses";

// Excel column number (1-based) -> letter (A, B, ..., ZZ, ...).
function colLetter(col: number): string {
  let s = "";
  while (col > 0) {
    col -= 1;
    s = String.fromCharCode(65 + (col % 26)) + s;
    col = Math.floor(col / 26);
  }
  return s;
}

// Sanitize a worksheet name: Excel caps it at 31 chars and forbids
// [ ] : * ? / \ as well as leading/trailing spaces.
function sanitizeSheetName(name: string): string {
  const s = name
    .replace(/[\\[\]:*?\/]/g, "")
    .replace(/^\s+|\s+$/g, "")
    .slice(0, 31);
  return s.length > 0 ? s : "Turma";
}

// Worksheet names must be unique; on collision, append the academic year code
// (and a counter if that is still a duplicate).
function uniqueSheetName(base: string, yearCode: string, used: Set<string>): string {
  let name = base;
  if (used.has(name)) name = `${base} (${yearCode})`;
  let n = 2;
  while (used.has(name)) {
    name = `${base} (${yearCode}) ${n}`;
    n += 1;
  }
  return name.slice(0, 31) || "Turma";
}

// The recovery-grade expression for a subject's grade cells (bimesters + final
// exam). Mirrors computeRecoveryGrade: a plain average for the "average" rule,
// or a weighted mean (SUMPRODUCT) for the weighted rule. `fullRange` is the
// contiguous range b1..FE, used by the average rule.
function recoveryGradeExpr(
  bimCells: string[],
  feCell: string,
  fullRange: string,
  rules: RecoveryRules
): string {
  const cells = [...bimCells, feCell];
  if (rules.type === "weighted" && Array.isArray(rules.weights)) {
    const weights = cells.map((_, i) => {
      const w = rules.weights[i];
      return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 1;
    });
    // Blank cells (e.g. a missing final exam or bimester) are excluded from
    // the weighted mean, mirroring computeRecoveryGrade (which filters out
    // missing grades before weighting).
    const cellsExpr = cells.join(",");
    const blankCells = `IF(ISBLANK(${cellsExpr}),0,${cellsExpr})`;
    const blankWeights = `IF(ISBLANK(${cellsExpr}),0,${weights.join(",")})`;
    return `SUMPRODUCT(${blankCells},${blankWeights})/SUM(${blankWeights})`;
  }
  return `AVERAGE(${fullRange})`;
}

// Per-subject average: the recovery grade over the present grades. Guarded so
// an all-empty subject shows an empty cell instead of #DIV/0!.
function avrFormula(bimCells: string[], feCell: string, fullRange: string, rules: RecoveryRules): string {
  return `=IF(COUNT(${fullRange})=0,"",${recoveryGradeExpr(bimCells, feCell, fullRange, rules)})`;
}

// Per-subject status: the same decision logic as computeGradeStatus. "Em
// andamento" when a bimester grade is missing; the yearly average below 2.5
// fails the subject outright (no final exam); without the final exam the
// bimester average is compared to the passing threshold; with the final exam
// the recovery grade is compared to the recovery threshold (5.0).
function statusFormula(
  bimCells: string[],
  feCell: string,
  bimOnlyRange: string,
  fullRange: string,
  rules: RecoveryRules,
  threshold: number
): string {
  const recovery = recoveryGradeExpr(bimCells, feCell, fullRange, rules);
  const bimAverage = `AVERAGE(${bimOnlyRange})`;
  return `=IF(COUNT(${bimOnlyRange})<${bimCells.length},"Em andamento",IF(${bimAverage}<${RECOVERY_MINIMUM_AVERAGE},"Reprovado",IF(ISBLANK(${feCell}),IF(${bimAverage}>=${threshold},"Aprovado","Recuperação"),IF(${recovery}>=${RECOVERY_PASSING_THRESHOLD},"Aprovado","Reprovado"))))`;
}

// Overall status for a student, from the per-subject status helper cells:
// "Aprovado" when every subject is approved, otherwise a breakdown
// ("Recuperação em N · Reprovado em N · Em andamento em N") — exactly the
// label the Averages page shows.
function overallStatusFormula(helperCells: string[]): string {
  // The helper cells are consecutive columns in the same row, so they form a
  // contiguous range — which COUNTIF can accept (it does not take a list of
  // separate cell references).
  const range = `${helperCells[0]}:${helperCells[helperCells.length - 1]}`;
  const rec = `COUNTIF(${range},"Recuperação")`;
  const failed = `COUNTIF(${range},"Reprovado")`;
  const inprog = `COUNTIF(${range},"Em andamento")`;
  const parts = [
    `IF(${rec}>0," · Recuperação em "&${rec},"")`,
    `IF(${failed}>0," · Reprovado em "&${failed},"")`,
    `IF(${inprog}>0," · Em andamento em "&${inprog},"")`,
  ].join("&");
  // Each part is prefixed with " · " (space, middot, space); MID strips the
  // leading " · " (3 chars) so the result starts at the first label.
  return `=IF(AND(${rec}=0,${failed}=0,${inprog}=0),"Aprovado",MID(${parts},4,1000))`;
}

// Total average: the mean of the per-subject averages (only subjects that have
// at least one grade), guarded against an all-empty row.
function totalAvgFormula(avrCells: string[]): string {
  const all = avrCells.join(",");
  return `=IF(COUNT(${all})=0,"",AVERAGE(${all}))`;
}

interface ClassRow {
  id: string;
  code: string;
  name: string;
  academicYear: { id: string; code: string; name: string };
}

async function buildClassWorksheet(
  workbook: ExcelJS.Workbook,
  cls: ClassRow,
  config: SchoolConfigData,
  usedNames: Set<string>
): Promise<void> {
  const ws = workbook.addWorksheet(uniqueSheetName(sanitizeSheetName(cls.name), cls.academicYear.code, usedNames));
  usedNames.add(ws.name);

  // Bimesters of the academic year, ordered by start date (the column set).
  const bimesters = await prisma.bimester.findMany({
    where: { academicYearId: cls.academicYear.id },
    orderBy: { startAt: "asc" },
    select: { code: true, startAt: true },
  });
  const nB = bimesters.length;

  // Assessments for the class tied to a subject, ordered by bimester.
  const assessments = await prisma.assessment.findMany({
    where: { classId: cls.id, subjectId: { not: null } },
    select: {
      id: true,
      subjectId: true,
      subject: { select: { name: true } },
      bimester: { select: { id: true, code: true, startAt: true } },
    },
    orderBy: { bimester: { startAt: "asc" } },
  });

  // Students enrolled in the class.
  const students = await prisma.user.findMany({
    where: { classes: { some: { classId: cls.id } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  // Grade entries for these students against these assessments.
  const gradeIds = assessments.map((a) => a.id);
  const studentIds = students.map((s) => s.id);
  const entries = await prisma.gradeEntry.findMany({
    where: { assessmentId: { in: gradeIds }, studentId: { in: studentIds } },
    select: { id: true, studentId: true, assessmentId: true, bimesterGrade: true, finalExam: true },
  });
  const entryMap = new Map<string, { bimesterGrade: number; finalExam: number | null }>();
  for (const e of entries) {
    entryMap.set(`${e.studentId}::${e.assessmentId}`, {
      bimesterGrade: Number(e.bimesterGrade),
      finalExam: e.finalExam === null ? null : Number(e.finalExam),
    });
  }

  // Group assessments by subject (bimester order preserved by the query).
  const subjectMap = new Map<string, { id: string; name: string; assessments: typeof assessments }>();
  for (const a of assessments) {
    if (!a.subjectId) continue;
    const existing = subjectMap.get(a.subjectId);
    if (!existing) subjectMap.set(a.subjectId, { id: a.subjectId, name: a.subject?.name ?? "", assessments: [] });
    subjectMap.get(a.subjectId)!.assessments.push(a);
  }
  const subjects = [...subjectMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  // subjectId -> bimester code -> assessmentId (for the bimester cells), and
  // subjectId -> last assessment id (where the final exam lives).
  const subjectBimMap = new Map<string, Map<string, string>>();
  const subjectLast = new Map<string, string>();
  for (const subj of subjects) {
    const bimMap = new Map<string, string>();
    for (const a of subj.assessments) bimMap.set(a.bimester.code, a.id);
    subjectBimMap.set(subj.id, bimMap);
    subjectLast.set(subj.id, subj.assessments[subj.assessments.length - 1].id);
  }

  // ---- Column layout -------------------------------------------------------
  const numPer = nB + 2; // bimesters + FE + AVR
  const firstSubjectCol = 3;
  const totalAvgCol = firstSubjectCol + subjects.length * numPer;
  const statusCol = totalAvgCol + 1;

  const bimCols: number[][] = subjects.map((_, i) =>
    Array.from({ length: nB }, (_, j) => firstSubjectCol + i * numPer + j)
  );
  const feCols = subjects.map((_, i) => firstSubjectCol + i * numPer + nB);
  const avrCols = subjects.map((_, i) => firstSubjectCol + i * numPer + nB + 1);
  const helperCols = subjects.map((_, i) => statusCol + 1 + i);

  // ---- Title row (row 1) ---------------------------------------------------
  ws.getCell(1, 1).value = cls.name;
  ws.getCell(1, 2).value = cls.academicYear.code;
  for (let i = 0; i < subjects.length; i++) {
    ws.mergeCells({ top: 1, left: bimCols[i][0], bottom: 1, right: avrCols[i] });
    ws.getCell(1, bimCols[i][0]).value = subjects[i].name;
  }

  // ---- Header row (row 2) --------------------------------------------------
  ws.getCell(2, 1).value = "TURMA";
  ws.getCell(2, 2).value = "NOME";
  for (let i = 0; i < subjects.length; i++) {
    for (let j = 0; j < nB; j++) ws.getCell(2, bimCols[i][j]).value = bimesters[j].code;
    ws.getCell(2, feCols[i]).value = "EX";
    ws.getCell(2, avrCols[i]).value = "MÉD";
  }
  ws.getCell(2, totalAvgCol).value = "MÉDIA TOTAL";
  ws.getCell(2, statusCol).value = "SITUAÇÃO";

  // ---- Data rows (row 3+) --------------------------------------------------
  for (let sIdx = 0; sIdx < students.length; sIdx++) {
    const student = students[sIdx];
    const row = 3 + sIdx;
    ws.getCell(row, 1).value = cls.name;
    ws.getCell(row, 2).value = student.name ?? "";

    for (let i = 0; i < subjects.length; i++) {
      const subj = subjects[i];
      const bimMap = subjectBimMap.get(subj.id);
      const lastAssessmentId = subjectLast.get(subj.id);

      const bimCells: string[] = [];
      for (let j = 0; j < nB; j++) {
        const col = bimCols[i][j];
        const cell = ws.getCell(row, col);
        const assessmentId = bimMap?.get(bimesters[j].code);
        const entry = assessmentId ? entryMap.get(`${student.id}::${assessmentId}`) : undefined;
        if (entry) cell.value = entry.bimesterGrade; // editable
        cell.protection = { locked: false };
        bimCells.push(`${colLetter(col)}${row}`);
      }

      const feCol = feCols[i];
      const feCell = ws.getCell(row, feCol);
      const feEntry = lastAssessmentId ? entryMap.get(`${student.id}::${lastAssessmentId}`) : undefined;
      if (feEntry && feEntry.finalExam != null) feCell.value = feEntry.finalExam; // editable
      feCell.protection = { locked: false };

      const feAddress = `${colLetter(feCol)}${row}`;
      const fullRange = `${bimCells[0]}:${feAddress}`;
      const bimOnlyRange = `${bimCells[0]}:${bimCells[bimCells.length - 1]}`;
      ws.getCell(row, avrCols[i]).value = {
        formula: avrFormula(bimCells, feAddress, fullRange, config.recoveryRules),
      };
      ws.getCell(row, helperCols[i]).value = {
        formula: statusFormula(bimCells, feAddress, bimOnlyRange, fullRange, config.recoveryRules, config.passingThreshold),
      };
    }

    const avrCells = avrCols.map((c) => `${colLetter(c)}${row}`);
    const helperCells = helperCols.map((c) => `${colLetter(c)}${row}`);
    ws.getCell(row, totalAvgCol).value = {
      formula: totalAvgFormula(avrCells),
    };
    ws.getCell(row, statusCol).value = {
      formula: overallStatusFormula(helperCells),
    };
  }

  // ---- Column widths (hidden helper columns at the end) --------------------
  const colDefs: { key: string; width: number; hidden?: boolean }[] = [
    { key: "A", width: 18 },
    { key: "B", width: 24 },
  ];
  for (let i = 0; i < subjects.length; i++) {
    for (let j = 0; j < nB; j++) colDefs.push({ key: colLetter(bimCols[i][j]), width: 8 });
    colDefs.push({ key: colLetter(feCols[i]), width: 8 });
    colDefs.push({ key: colLetter(avrCols[i]), width: 8 });
  }
  colDefs.push({ key: colLetter(totalAvgCol), width: 12 });
  colDefs.push({ key: colLetter(statusCol), width: 26 });
  for (let i = 0; i < subjects.length; i++) colDefs.push({ key: colLetter(helperCols[i]), width: 20, hidden: true });
  ws.columns = colDefs;

  // ---- Freeze header rows & format the header / title ----------------------
  // ExcelJS serializes frozen panes from the worksheet views (xSplit/ySplit).
  ws.views[0] = { state: "frozen", ySplit: 2 };
  for (let c = 1; c <= totalAvgCol; c++) {
    const h = ws.getCell(2, c);
    h.style.font = { bold: true };
    h.style.alignment = { vertical: "middle" };
  }
  ws.getCell(1, 1).style.font = { bold: true, size: 12 };

  // ---- Protection: lock everything except the bimester + final-exam cells --
  await ws.protect("", {});
}

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const classIds = await accessibleClassIds(session.role!, session.userId!);
    const config = await getSchoolConfig();

    const classes = await prisma.class.findMany({
      where: classIds !== null ? { id: { in: classIds } } : undefined,
      select: {
        id: true,
        code: true,
        name: true,
        academicYear: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ academicYear: { code: "asc" } }, { code: "asc" }],
    });
    if (classes.length === 0) {
      return badRequest("Nenhuma turma acessível para exportar.");
    }

    const workbook = new ExcelJS.Workbook();
    const usedNames = new Set<string>();
    for (const cls of classes) {
      await buildClassWorksheet(workbook, cls, config, usedNames);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="notas-turmas.xlsx"`,
      },
    });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    throw err;
  }
}
