// Parser for the SigEduc "Relatório de Acompanhamentos de Notas dos Estudantes"
// (.xlsx) export.
//
// The report is laid out as:
//   row 1  — report title (merged cells)
//   row 2  — "Gerado em <data>"
//   row 3  — column headers (Portuguese)
//   row 4+ — one row per (student × subject); each row carries the bimester
//            grades (1º–4º bimestre) for that student in that subject.
//
// From a single file we can therefore recover the classes (turmas), the
// subjects (componentes curriculares), the teachers, the students and every
// filled bimester grade. This module is pure (no DB, no auth, no I/O beyond
// reading the in-memory buffer) so it can be unit-tested directly.
import ExcelJS from "exceljs";

// Column headers (Portuguese) in the SigEduc report. Matched by name (trimmed
// + upper-cased), not by position, so the parser is robust to column order.
const HEADER: Record<string, string> = {
  idTurma: "ID TURMA",
  turma: "TURMA",
  serie: "SÉRIE",
  turno: "TURNO",
  etapa: "ETAPA ENSINO",
  idComponente: "ID COMPONENTE CURRICULAR",
  componente: "COMPONENTE CURRICULAR",
  idProfessor: "ID PESSOA (PROFESSOR)",
  nomeProfessor: "NOME DO PROFESSOR",
  matriculaProfessor: "MATRICULA (PROFESSOR)",
  idPessoa: "ID PESSOA",
  nomePessoa: "NOME PESSOA",
  matricula: "MATRÍCULA ESTUDANTE",
  nota1: "NOTA 1º BIMESTRE",
  nota2: "NOTA 2º BIMESTRE",
  nota3: "NOTA 3º BIMESTRE",
  nota4: "NOTA 4º BIMESTRE",
};

export interface SigEducClass {
  code: string; // TURMA, e.g. "EMPM1B"
  name: string; // human readable, e.g. "1ª SÉRIE — EMPM1B (MATUTINO)"
  serie: string;
  turno: string;
  etapa: string;
}

export interface SigEducSubject {
  name: string; // COMPONENTE CURRICULAR, e.g. "Biologia"
}

export interface SigEducTeacher {
  email: string; // generated: <primeiro nome>.<matricula>@educar.rn.gov.br
  name: string;
  idPessoa: string;
  matricula: string; // MATRICULA (PROFESSOR), fallback: ID PESSOA (PROFESSOR)
  password: string; // the matrícula (fallback: id pessoa)
}

export interface SigEducStudent {
  email: string; // generated: <matricula>@estudante.rn.gov.br
  name: string;
  matricula: string; // MATRÍCULA ESTUDANTE, fallback: ID PESSOA
  password: string; // the matrícula (fallback: id pessoa)
  idPessoa: string;
}

export interface SigEducGrade {
  studentEmail: string;
  classCode: string;
  subjectName: string;
  bimesterIndex: number; // 0 = 1º bimestre ... 3 = 4º bimestre
  grade: number;
}

export interface SigEducImport {
  classes: SigEducClass[];
  subjects: SigEducSubject[];
  teachers: SigEducTeacher[];
  students: SigEducStudent[];
  // One entry per (teacher, class, subject) the teacher gives grades in — the
  // importer uses this to assign a teacher to the specific subject(s) they
  // teach in each class.
  teacherAssignments: Array<{ teacherEmail: string; classCode: string; subjectName: string }>;
  enrollments: Array<{ studentEmail: string; classCode: string }>;
  // Every (class, subject) pair present in the report — including pairs with
  // no grades yet. Used by the importer to create an assessment for ALL
  // bimesters of each pair, so the grid always shows every bimester column.
  classSubjects: Array<{ classCode: string; subjectName: string }>;
  grades: SigEducGrade[];
  totals: {
    dataRows: number;
    classes: number;
    subjects: number;
    teachers: number;
    students: number;
    teacherAssignments: number;
    enrollments: number;
    classSubjects: number;
    grades: number;
  };
}

// Parse a single grade cell. SigEduc uses the Brazilian decimal separator (comma)
// and represents "no grade" as "-", ".", null or empty.
export function parseGrade(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const s = String(value).trim();
  if (s === "" || s === "-" || s === "." || s.toLowerCase() === "n/a" || s.toLowerCase() === "na") {
    return null;
  }
  const num = Number(s.replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(num) ? num : null;
}

function norm(s: string): string {
  return s.trim().toUpperCase();
}

// Lowercase and strip diacritics (Portuguese accents) so generated e-mails
// stay ASCII-safe (e.g. "MARIA" -> "maria").
function stripDiacritics(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// `Row.values` is typed as an array or a sparse record; normalize to an array
// so cells can be accessed by column index.
function rowValues(row: ExcelJS.Row): ExcelJS.CellValue[] {
  const values = row.values;
  return Array.isArray(values) ? values : Object.values(values);
}

/**
 * Parse a SigEduc .xlsx buffer into a flat, import-ready structure.
 *
 * @param buffer — the raw `.xlsx` file contents.
 */
export async function parseSigEducXlsx(buffer: Buffer): Promise<SigEducImport> {
  const workbook = new ExcelJS.Workbook();
  // `load` reads straight from an in-memory Buffer (this exceljs build only
  // exposes `readFile` for on-disk paths). The exceljs type declarations use
  // their own `Buffer extends ArrayBuffer`, so cast the Node Buffer.
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

  // `workbook.sheets` can be empty depending on the ExcelJS interop layer;
  // fall back to the internal `_worksheets` array (populated after readFile).
  const sheets = ((workbook as any).sheets ?? (workbook as any)._worksheets ?? []).filter(Boolean);
  if (!sheets.length) {
    throw new Error("O arquivo não contém nenhuma planilha.");
  }

  // Locate the header row: the first row that carries the known column names.
  let ws: ExcelJS.Worksheet | null = null;
  let headerRow = -1;
  for (const sheet of sheets) {
    for (let i = 1; i <= 50 && headerRow === -1; i++) {
      const vals = rowValues(sheet.getRow(i)).map((v) => (v == null ? "" : String(v).trim()).toUpperCase());
      if (
        vals.includes(norm(HEADER.idTurma)) &&
        vals.includes(norm(HEADER.componente)) &&
        vals.includes(norm(HEADER.nomePessoa))
      ) {
        ws = sheet;
        headerRow = i;
        break;
      }
    }
  }
  if (!ws || headerRow === -1) {
    throw new Error(
      "Cabeçalho do relatório SigEduc não encontrado. O arquivo deve conter as colunas \"ID TURMA\", \"COMPONENTE CURRICULAR\" e \"NOME PESSOA\"."
    );
  }

  // Map header name (upper-cased) -> column index.
  const headerVals = rowValues(ws.getRow(headerRow));
  const colIndex: Record<string, number> = {};
  headerVals.forEach((v, idx) => {
    if (v != null && String(v).trim() !== "") colIndex[String(v).trim().toUpperCase()] = idx;
  });

  // Columns that may be absent from the report — the parser falls back to the
  // person id when they are missing.
  const optionalHeaders: string[] = [HEADER.matriculaProfessor];
  const missing = Object.values(HEADER).filter(
    (h) => !optionalHeaders.includes(h) && colIndex[h] === undefined
  );
  if (missing.length) {
    throw new Error(`Colunas obrigatórias não encontradas no arquivo: ${missing.join(", ")}`);
  }

  const classes = new Map<string, SigEducClass>(); // keyed by TURMA
  const subjects = new Map<string, SigEducSubject>(); // keyed by subject name
  const teachers = new Map<string, SigEducTeacher>(); // keyed by teacher id
  const students = new Map<string, SigEducStudent>(); // keyed by student id
  const teacherSubjectAssign = new Set<string>(); // "teacherEmail|classCode|subjectName"
  const enrollments = new Set<string>(); // "studentEmail|classCode"
  const classSubjects = new Set<string>(); // "classCode|subjectName"
  const grades = new Map<string, SigEducGrade>(); // "studentEmail|classCode|subject|bimester"

  let dataRows = 0;
  for (let i = headerRow + 1; i <= ws.rowCount; i++) {
    const row = rowValues(ws.getRow(i));
    const turma = String(row[colIndex[HEADER.turma]] ?? "").trim();
    if (turma === "") continue;
    dataRows++;

    const serie = String(row[colIndex[HEADER.serie]] ?? "").trim();
    const turno = String(row[colIndex[HEADER.turno]] ?? "").trim();
    const etapa = String(row[colIndex[HEADER.etapa]] ?? "").trim();

    // Class (dedup by TURMA).
    if (!classes.has(turma)) {
      classes.set(turma, {
        code: turma,
        name: [serie, turma, turno].filter(Boolean).join(" — "),
        serie,
        turno,
        etapa,
      });
    }

    // Subject (dedup by name).
    const componente = String(row[colIndex[HEADER.componente]] ?? "").trim();
    if (componente && !subjects.has(componente)) {
      subjects.set(componente, { name: componente });
    }
    // Track every (class, subject) pair in the report, even when none of the
    // bimester grades are filled — the importer needs it to create assessments
    // for all bimesters (so every bimester column is shown in the grid).
    if (componente) classSubjects.add(`${turma}|${componente}`);

    // Teacher (dedup by person id) + class + subject assignment.
    const idProfessor = String(row[colIndex[HEADER.idProfessor]] ?? "").trim();
    const nomeProfessor = String(row[colIndex[HEADER.nomeProfessor]] ?? "").trim();
    const matriculaProfessor = String(row[colIndex[HEADER.matriculaProfessor]] ?? "").trim();
    if (idProfessor && nomeProfessor) {
      if (!teachers.has(idProfessor)) {
        // E-mail: <first name (ASCII-safe)>.<matricula>@educar.rn.gov.br
        // (matricula falls back to the person id when the column is missing).
        const matricula = matriculaProfessor || idProfessor;
        const firstName = stripDiacritics(
          nomeProfessor.split(/\s+/).find((w) => w.trim()) ?? nomeProfessor
        );
        teachers.set(idProfessor, {
          email: `${firstName}.${matricula}@educar.rn.gov.br`,
          name: nomeProfessor,
          idPessoa: idProfessor,
          matricula,
          password: matricula,
        });
      }
      // A teacher is assigned to the subject they give grades in for this
      // class: the (teacher, class, subject) triple appears on every grade row
      // for that combination. Recording it (deduped) lets the importer link
      // the teacher to the specific subject(s) they teach in each class.
      if (componente) {
        teacherSubjectAssign.add(`${teachers.get(idProfessor)!.email}|${turma}|${componente}`);
      }
    }

    // Student (dedup by person id) + class enrollment.
    const idPessoa = String(row[colIndex[HEADER.idPessoa]] ?? "").trim();
    const nomePessoa = String(row[colIndex[HEADER.nomePessoa]] ?? "").trim();
    const matricula = String(row[colIndex[HEADER.matricula]] ?? "").trim();
    if (idPessoa && nomePessoa) {
      if (!students.has(idPessoa)) {
        // E-mail: <matricula>@estudante.rn.gov.br (matricula falls back to the
        // person id when the column is missing).
        const studentMatricula = matricula || idPessoa;
        students.set(idPessoa, {
          email: `${studentMatricula}@estudante.rn.gov.br`,
          name: nomePessoa,
          matricula: studentMatricula,
          password: studentMatricula,
          idPessoa,
        });
      }
      enrollments.add(`${students.get(idPessoa)!.email}|${turma}`);
    }

    // Bimester grades (1º–4º).
    const gradeCells = [
      row[colIndex[HEADER.nota1]],
      row[colIndex[HEADER.nota2]],
      row[colIndex[HEADER.nota3]],
      row[colIndex[HEADER.nota4]],
    ];
    for (let b = 0; b < 4; b++) {
      const grade = parseGrade(gradeCells[b]);
      if (grade != null && componente && idPessoa) {
        const student = students.get(idPessoa)!;
        grades.set(
          `${student.email}|${turma}|${componente}|${b}`,
          { studentEmail: student.email, classCode: turma, subjectName: componente, bimesterIndex: b, grade }
        );
      }
    }
  }

  if (dataRows === 0) {
    throw new Error("Nenhuma linha de dados encontrada no arquivo.");
  }

  return {
    classes: [...classes.values()],
    subjects: [...subjects.values()],
    teachers: [...teachers.values()],
    students: [...students.values()],
    teacherAssignments: [...teacherSubjectAssign].map((s) => {
      const [teacherEmail, classCode, subjectName] = s.split("|");
      return { teacherEmail, classCode, subjectName };
    }),
    enrollments: [...enrollments].map((s) => {
      const [studentEmail, classCode] = s.split("|");
      return { studentEmail, classCode };
    }),
    classSubjects: [...classSubjects].map((s) => {
      const [classCode, subjectName] = s.split("|");
      return { classCode, subjectName };
    }),
    grades: [...grades.values()],
    totals: {
      dataRows,
      classes: classes.size,
      subjects: subjects.size,
      teachers: teachers.size,
      students: students.size,
      teacherAssignments: teacherSubjectAssign.size,
      enrollments: enrollments.size,
      classSubjects: classSubjects.size,
      grades: grades.size,
    },
  };
}
