// Grades export API — GET /api/grades/export
//
// Downloads the (role-scoped) grades as an `.xlsx` workbook built with ExcelJS,
// with one worksheet per (class, subject) pair visible to the user:
//   - No selection: one sheet per accessible (class, subject) pair
//     (teachers: the classes/subjects they teach; students: their own classes).
//   - `classId` (and optionally `subjectId`): only that class/subject.
// Each sheet is formatted for printing (A4 portrait, 1 cm margins):
//   row 1: merged title "CLASS CODE - SUBJECT - YEAR"
//   row 2: headers Aluno | B1 | B2 | B3 | B4 | Exame Final | Status
//   row 3+: one row per enrolled student; the Status column holds a live
//   formula that implements the school's approval rules (same logic as
//   `computeGradeStatus` in lib/domain.ts), colored by conditional
//   formatting (Aprovado green, Recuperação orange, Reprovado red,
//   Em andamento gray).
import ExcelJS from "exceljs";
import { prisma, isPrismaTransientError } from "@/lib/prisma";
import { requireUser, authErrorResponse } from "@/auth/authorize";
import { accessibleClassSubjectPairs, type ClassSubjectPair } from "@/lib/role-scope";
import {
  RECOVERY_MINIMUM_AVERAGE,
  RECOVERY_PASSING_THRESHOLD,
} from "@/lib/constants";
import { getSchoolConfig, type SchoolConfigData } from "@/lib/config";
import { GRADE_STATUS_LABELS, type RecoveryRules } from "@/lib/domain";
import { internal } from "@/lib/responses";

// One column letter per 1-based column index (A, B, C, ...).
function columnLetter(index: number): string {
  let s = "";
  let n = index;
  while (n > 0) {
    n -= 1;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

// Excel expression for the recovery grade (weighted or average rule),
// mirroring `computeRecoveryGrade` in lib/domain.ts.
function recoveryGradeFormula(
  bCols: string[],
  feCol: string,
  row: number,
  rules: RecoveryRules,
): string {
  if (rules.type === "weighted" && Array.isArray(rules.weights)) {
    const cells = [...bCols, feCol];
    const parts: string[] = [];
    let weightSum = 0;
    cells.forEach((cell, i) => {
      const w = rules.weights[i];
      const eff = typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 1;
      parts.push(eff === 1 ? `${cell}${row}` : `${eff} * ${cell}${row}`);
      weightSum += eff;
    });
    return `(${parts.join(" + ")}) / ${weightSum}`;
  }
  const avgRange = `${bCols[0]}${row}:${bCols[bCols.length - 1]}${row}`;
  return `AVERAGE(${avgRange},${feCol}${row})`;
}

// Status formula for a student row: the bimester grades are in columns `bCols`
// and the final exam in `feCol`. Mirrors `computeGradeStatus` in
// lib/domain.ts:
//   - missing bimester grade(s)                          -> "Em andamento"
//   - yearly average < RECOVERY_MINIMUM_AVERAGE          -> "Reprovado"
//   - no final exam: average >= passing threshold        -> "Aprovado"
//     otherwise                                          -> "Recuperação"
//   - with final exam: recovery grade >= 5.0             -> "Aprovado"
//     otherwise                                          -> "Reprovado"
function statusFormula(
  row: number,
  bCols: string[],
  feCol: string,
  config: SchoolConfigData,
): string {
  const labels = GRADE_STATUS_LABELS;
  const orEmpty = bCols.map((c) => `${c}${row}=""`).join(",");
  const avgRange = `${bCols[0]}${row}:${bCols[bCols.length - 1]}${row}`;
  const recoveryExpr = recoveryGradeFormula(bCols, feCol, row, config.recoveryRules);
  return (
    `=IF(OR(${orEmpty}),` +
    `"${labels.inprogress}",` +
    `IF(AVERAGE(${avgRange}) < ${RECOVERY_MINIMUM_AVERAGE},` +
    `"${labels.failed}",` +
    `IF(${feCol}${row}="",` +
    `IF(AVERAGE(${avgRange}) >= ${config.passingThreshold}, "${labels.approved}", "${labels.recovery}"),` +
    `IF(${recoveryExpr} >= ${RECOVERY_PASSING_THRESHOLD}, "${labels.approved}", "${labels.failed}"))))`
  );
}

// ExcelJS's runtime bundle does not export the PaperSize enum, so the A4
// paper size is used by its numeric value (OOXML standard: 9 = A4).
const PAPER_SIZE_A4 = 9 as ExcelJS.PaperSize;

// Excel worksheet names are limited to 31 characters and cannot contain
// [ \ / ? * : ]. Truncation can create collisions (e.g. long subject names
// such as "Componente Curricular 04" all mapping to the same 31-char string),
// so a numeric suffix is appended to keep every sheet name unique.
function sanitizeSheetName(name: string, used: Set<string>): string {
  const cleaned = name.replace(/[\\/:*?"]/g, "_").slice(0, 31).replace(/\s+$/, "");
  let candidate = cleaned || "Notas";
  let n = 2;
  while (used.has(candidate)) {
    const suffix = `_${n}`;
    candidate = cleaned.slice(0, Math.max(1, 31 - suffix.length)) + suffix;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

// Builds a Prisma `where` fragment for the **Assessment** model, restricted to
// the user's accessible (class, subject) pairs and optionally a single
// `classId`. This mirrors `accessibleAssessmentWhere` in lib/role-scope.ts, but
// targets the Assessment model's scalar `classId`/`subjectId` fields instead of
// the `GradeEntry.assessment` relation (that helper is for GradeEntry queries).
function accessibleAssessmentModelWhere(
  pairs: ClassSubjectPair[] | null,
  classId?: string,
): Record<string, unknown> {
  if (pairs === null) {
    return classId ? { classId } : {};
  }
  const scoped = classId ? pairs.filter((p) => p.classId === classId) : pairs;
  if (!scoped.length) return { classId: { in: [] } };
  const or = scoped.map((p) =>
    p.subjectId ? { classId: p.classId, subjectId: p.subjectId } : { classId: p.classId }
  );
  return { OR: or };
}

interface ClassSubjectGroup {
  classId: string;
  subjectId: string;
  classCode: string;
  subjectName: string;
  yearCode: string;
  assessments: { id: string; bimesterCode: string; startAt: string }[];
}

// Builds one print-ready worksheet for a (class, subject) pair.
function addClassSubjectSheet(
  workbook: ExcelJS.Workbook,
  group: ClassSubjectGroup,
  students: { id: string; name: string | null }[],
  entryMap: Map<string, { bimesterGrade: number; finalExam: number | null }>,
  config: SchoolConfigData,
  usedSheetNames: Set<string>,
) {
  const sheet = workbook.addWorksheet(
    sanitizeSheetName(`${group.classCode} - ${group.subjectName}`, usedSheetNames)
  );

  const bCols = group.assessments.map((_, i) => columnLetter(2 + i));
  const feCol = columnLetter(2 + group.assessments.length);
  const statusCol = columnLetter(3 + group.assessments.length);
  const lastAssessment = group.assessments[group.assessments.length - 1];

  // Title row, merged across all columns.
  sheet.getCell("A1").value = `${group.classCode} - ${group.subjectName} - ${group.yearCode}`;
  sheet.mergeCells(`A1:${statusCol}1`);
  sheet.getCell("A1").style = { font: { bold: true, size: 14 } };

  // Header row.
  const headerRow = sheet.getRow(2);
  const headers = [
    "Aluno",
    ...group.assessments.map((a) => a.bimesterCode),
    "Exame Final",
    "Status",
  ];
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.style = { font: { bold: true }, border: { bottom: { style: "thin" } } };
  });

  // Data rows: one per enrolled student (missing grades stay as empty cells).
  let row = 2;
  for (const s of students) {
    row += 1;
    const values: (string | number | undefined | { formula: string })[] = [s.name ?? ""];
    for (const a of group.assessments) {
      const e = entryMap.get(`${s.id}::${a.id}`);
      values.push(e ? e.bimesterGrade : undefined);
    }
    const lastEntry = lastAssessment ? entryMap.get(`${s.id}::${lastAssessment.id}`) : undefined;
    values.push(lastEntry ? lastEntry.finalExam ?? undefined : undefined);
    // The status cell is a live formula (not a static string) so Excel
    // re-evaluates it whenever a grade changes; conditional formatting colors
    // it (see below).
    values.push({ formula: statusFormula(row, bCols, feCol, config) });
    sheet.getRow(row).values = values;
  }

  // Color the Status text according to the student's status (the rules match
  // the live formula, so the color follows the value at all times).
  if (row > 2) {
    sheet.addConditionalFormatting({
      ref: `${statusCol}3:${statusCol}${row}`,
      rules: [
        {
          type: "containsText",
          operator: "containsText",
          text: GRADE_STATUS_LABELS.approved,
          priority: 1,
          style: { font: { color: { argb: "00008000" } } }, // green
        },
        {
          type: "containsText",
          operator: "containsText",
          text: GRADE_STATUS_LABELS.failed,
          priority: 2,
          style: { font: { color: { argb: "00FF0000" } } }, // red
        },
        {
          type: "containsText",
          operator: "containsText",
          text: GRADE_STATUS_LABELS.recovery,
          priority: 3,
          style: { font: { color: { argb: "00FFA500" } } }, // orange
        },
        {
          type: "containsText",
          operator: "containsText",
          text: GRADE_STATUS_LABELS.inprogress,
          priority: 4,
          style: { font: { color: { argb: "00808080" } } }, // gray
        },
      ],
    });
  }

  // Print setup: A4 portrait, 1 cm margins, print area limited to the table.
  sheet.pageSetup = {
    paperSize: PAPER_SIZE_A4,
    orientation: "portrait",
    margins: {
      top: 0.3937,
      left: 0.3937,
      bottom: 0.3937,
      right: 0.3937,
      header: 0.3937,
      footer: 0.3937,
    },
    printArea: `A1:${statusCol}${Math.max(row, 2)}`,
  };

  // Column widths.
  sheet.getColumn("A").width = 30;
  for (const c of bCols) sheet.getColumn(c).width = 10;
  sheet.getColumn(feCol).width = 14;
  sheet.getColumn(statusCol).width = 16;
}

export async function GET(request: Request) {
  try {
    const session = await requireUser();
    const pairs = await accessibleClassSubjectPairs(session.role!, session.userId!);

    const url = new URL(request.url);
    const classId = url.searchParams.get("classId");
    const subjectId = url.searchParams.get("subjectId");

    const config = await getSchoolConfig();

    // Assessments in the user's scope (optionally narrowed to one class and
    // subject), joined with class/subject for the sheet titles.
    const assessments = await prisma.assessment.findMany({
      where: {
        ...accessibleAssessmentModelWhere(pairs, classId ?? undefined),
        ...(subjectId ? { subjectId } : {}),
      },
      select: {
        id: true,
        classId: true,
        subjectId: true,
        class: { select: { id: true, code: true, name: true, academicYear: { select: { code: true } } } },
        subject: { select: { id: true, name: true } },
        bimester: { select: { code: true, startAt: true } },
      },
    });

    // Group the assessments into (class, subject) pairs.
    const groups = new Map<string, ClassSubjectGroup>();
    for (const a of assessments) {
      const key = `${a.classId}::${a.subjectId}`;
      const g = groups.get(key);
      if (!g) {
        groups.set(key, {
          classId: a.classId,
          subjectId: a.subjectId ?? "",
          classCode: a.class.code,
          subjectName: a.subject?.name ?? "",
          yearCode: a.class.academicYear.code,
          assessments: [],
        });
      }
      groups
        .get(key)!
        .assessments.push({
          id: a.id,
          bimesterCode: a.bimester.code,
          startAt: a.bimester.startAt.toISOString(),
        });
    }
    // Deterministic order: class code, then subject name; bimesters by start date.
    const sortedGroups = [...groups.values()].sort(
      (x, y) => x.classCode.localeCompare(y.classCode) || x.subjectName.localeCompare(y.subjectName)
    );
    for (const g of sortedGroups) {
      g.assessments.sort((a, b) => a.startAt.localeCompare(b.startAt));
    }

    // Students enrolled in the in-scope classes (a student only ever sees
    // their own row — never the rest of the class). Each enrollment's classId
    // is kept so every (class, subject) sheet only lists the students enrolled
    // in that specific class.
    const classIds = sortedGroups.map((g) => g.classId);
    const students = await prisma.user.findMany({
      where: {
        classes: { some: { classId: { in: classIds } } },
        ...(session.role === "STUDENT" ? { id: session.userId } : {}),
      },
      select: { id: true, name: true, classes: { select: { classId: true } } },
      orderBy: { name: "asc" },
    });

    // Index students by the class they are enrolled in, so each sheet only
    // shows the students of that class (a teacher may have several classes).
    const studentsByClass = new Map<string, { id: string; name: string | null }[]>();
    for (const s of students) {
      for (const c of s.classes) {
        if (!studentsByClass.has(c.classId)) studentsByClass.set(c.classId, []);
        studentsByClass.get(c.classId)!.push({ id: s.id, name: s.name });
      }
    }

    // Grade entries for these students against these assessments.
    const assessmentIds = assessments.map((a) => a.id);
    const studentIds = students.map((s) => s.id);
    const entries = await prisma.gradeEntry.findMany({
      where: { assessmentId: { in: assessmentIds }, studentId: { in: studentIds } },
      select: { studentId: true, assessmentId: true, bimesterGrade: true, finalExam: true },
    });

    // Index the grade entries by (studentId, assessmentId), normalizing the
    // Prisma Decimal values to numbers.
    const entryMap = new Map<string, { bimesterGrade: number; finalExam: number | null }>();
    for (const e of entries) {
      entryMap.set(`${e.studentId}::${e.assessmentId}`, {
        bimesterGrade: Number(e.bimesterGrade),
        finalExam: e.finalExam === null ? null : Number(e.finalExam),
      });
    }

    const workbook = new ExcelJS.Workbook();
    if (!sortedGroups.length) {
      // Nothing in scope (e.g. a student not enrolled in any class) — an
      // empty sheet so the download is not broken.
      workbook.addWorksheet("Notas");
    }
    const usedSheetNames = new Set<string>();
    for (const g of sortedGroups) {
      addClassSubjectSheet(workbook, g, studentsByClass.get(g.classId) ?? [], entryMap, config, usedSheetNames);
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
    if (isPrismaTransientError(err)) {
      return internal("Não foi possível exportar as notas. Tente novamente.");
    }
    throw err;
  }
}
