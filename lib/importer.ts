// Core SigEduc import logic — shared by the admin import endpoint
// (`/api/import`) and the onboarding wizard (`/api/onboarding/import`).
//
// The report is one row per (student × subject) and carries the bimester
// grades; from a single file we recover the classes, subjects, teachers,
// students and every filled bimester grade.
import { parseSigEducXlsx } from "./sigeduc-parser";
import type {
  SigEducImport,
  SigEducClass,
  SigEducSubject,
  SigEducTeacher,
  SigEducStudent,
  SigEducGrade,
} from "./sigeduc-parser";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { hashPassword } from "./password";

// Batches the rows of a single multi-row INSERT. `onConflict` is the full
// `ON CONFLICT (...) DO UPDATE ...` clause (or `DO NOTHING`), when the table has
// a matching unique constraint.
async function batchInsert(
  client: Client,
  table: string,
  columns: string[],
  rows: unknown[][],
  onConflict?: string
): Promise<number> {
  if (!rows.length) return 0;
  const BATCH = 1000;
  const colList = columns.map((c) => `"${c}"`).join(", ");
  let total = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    let paramIdx = 0;
    const valueTuples = batch
      .map((r) => {
        const ph = r.map(() => {
          paramIdx += 1;
          return `$${paramIdx}`;
        });
        return `(${ph.join(",")})`;
      })
      .join(", ");
    let sql = `INSERT INTO "${table}" (${colList}) VALUES ${valueTuples}`;
    if (onConflict) sql += ` ON CONFLICT ${onConflict}`;
    const params: unknown[] = [];
    for (const r of batch) for (const v of r) params.push(v);
    await client.query(sql, params);
    total += batch.length;
  }
  return total;
}

// Resolve the academic year to attach the imported data to, and return the
// ordered list of its bimester ids (1st → 4th by startAt). When no active year
// exists, create one with the four standard bimesters.
async function resolveAcademicYear(client: Client): Promise<{ ayId: string; bimesterIds: string[] }> {
  const yearRes = await client.query(
    `SELECT "id" FROM "AcademicYear" WHERE "isActive" = true ORDER BY "startAt" DESC LIMIT 1`
  );
  let ayId = yearRes.rows[0]?.id as string | undefined;
  if (!ayId) {
    const year = new Date().getFullYear();
    ayId = randomUUID();
    await client.query(
      `INSERT INTO "AcademicYear" ("id","code","name","startAt","endAt","isActive")
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [ayId, String(year), `Ano Letivo ${year}`, `${year}-01-15T00:00:00Z`, `${year}-12-20T00:00:00Z`, true]
    );
    const bimesterDefs = [
      ["B1", `${year}-01-15T00:00:00Z`, `${year}-04-15T00:00:00Z`],
      ["B2", `${year}-04-16T00:00:00Z`, `${year}-07-15T00:00:00Z`],
      ["B3", `${year}-07-16T00:00:00Z`, `${year}-10-15T00:00:00Z`],
      ["B4", `${year}-10-16T00:00:00Z`, `${year}-12-20T00:00:00Z`],
    ];
    for (const [code, startAt, endAt] of bimesterDefs) {
      await client.query(
        `INSERT INTO "Bimester" ("id","academicYearId","code","name","startAt","endAt")
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [randomUUID(), ayId, code, `Bimester ${code}`, startAt, endAt]
      );
    }
  }
  const bRes = await client.query(
    `SELECT "id" FROM "Bimester" WHERE "academicYearId" = $1 ORDER BY "startAt" ASC`,
    [ayId]
  );
  const bimesterIds = bRes.rows.map((r) => r.id);
  return { ayId, bimesterIds };
}

async function upsertClasses(
  client: Client,
  classes: SigEducClass[],
  ayId: string
): Promise<Map<string, string>> {
  if (!classes.length) return new Map();
  const byCode = new Map<string, SigEducClass>();
  for (const c of classes) if (!byCode.has(c.code)) byCode.set(c.code, c);
  const codes = [...byCode.keys()];
  const existing = await client.query(
    `SELECT "code" FROM "Class" WHERE "academicYearId" = $1 AND "code" = ANY($2)`,
    [ayId, codes]
  );
  const present = new Set(existing.rows.map((r) => r.code));
  const missing = codes.filter((c) => !present.has(c));
  if (missing.length) {
    await batchInsert(
      client,
      "Class",
      ["id", "academicYearId", "code", "name"],
      missing.map((c) => [randomUUID(), ayId, c, byCode.get(c)!.name])
    );
  }
  const all = await client.query(
    `SELECT "code", "id" FROM "Class" WHERE "academicYearId" = $1 AND "code" = ANY($2)`,
    [ayId, codes]
  );
  return new Map(all.rows.map((r) => [r.code, r.id]));
}

async function upsertSubjects(
  client: Client,
  subjects: SigEducSubject[],
  ayId: string
): Promise<Map<string, string>> {
  if (!subjects.length) return new Map();
  const byName = new Map<string, SigEducSubject>();
  for (const s of subjects) if (!byName.has(s.name)) byName.set(s.name, s);
  const names = [...byName.keys()];
  const existing = await client.query(
    `SELECT "name" FROM "Subject" WHERE "academicYearId" = $1 AND "name" = ANY($2)`,
    [ayId, names]
  );
  const present = new Set(existing.rows.map((r) => r.name));
  const missing = names.filter((n) => !present.has(n));
  if (missing.length) {
    await batchInsert(
      client,
      "Subject",
      ["id", "name", "academicYearId"],
      missing.map((n) => [randomUUID(), n, ayId])
    );
  }
  const all = await client.query(
    `SELECT "name", "id" FROM "Subject" WHERE "academicYearId" = $1 AND "name" = ANY($2)`,
    [ayId, names]
  );
  return new Map(all.rows.map((r) => [r.name, r.id]));
}

async function upsertUsers(
  client: Client,
  users: Array<SigEducTeacher | SigEducStudent>,
  role: string
): Promise<Map<string, string>> {
  if (!users.length) return new Map();
  await batchInsert(
    client,
    "User",
    ["id", "email", "name", "role", "password", "updatedAt"],
    users.map((u) => [randomUUID(), u.email, u.name, role, hashPassword(u.password), new Date()]),
    `("email") DO UPDATE SET "name" = EXCLUDED."name", "role" = EXCLUDED."role", "updatedAt" = now()`
  );
  const emails = users.map((u) => u.email);
  const res = await client.query(`SELECT "email", "id" FROM "User" WHERE "email" = ANY($1)`, [emails]);
  return new Map(res.rows.map((r) => [r.email, r.id]));
}

async function upsertTeacherAssignments(
  client: Client,
  assignments: Array<{ teacherEmail: string; classCode: string; subjectName: string }>,
  teacherIds: Map<string, string>,
  classIds: Map<string, string>,
  subjectIds: Map<string, string>
): Promise<void> {
  const rows = assignments
    .map((a) => {
      const teacherId = teacherIds.get(a.teacherEmail);
      const classId = classIds.get(a.classCode);
      const subjectId = subjectIds.get(a.subjectName);
      if (!teacherId || !classId || !subjectId) return null;
      return [randomUUID(), teacherId, classId, subjectId, new Date()];
    })
    .filter(Boolean) as unknown[][];
  if (!rows.length) return;
  await batchInsert(
    client,
    "TeacherAssignment",
    ["id", "teacherId", "classId", "subjectId", "updatedAt"],
    rows,
    `("teacherId","classId","subjectId") DO UPDATE SET "updatedAt" = now()`
  );
}

async function upsertEnrollments(
  client: Client,
  enrollments: Array<{ studentEmail: string; classCode: string }>,
  studentIds: Map<string, string>,
  classIds: Map<string, string>
): Promise<void> {
  const rows = enrollments
    .map((e) => {
      const studentId = studentIds.get(e.studentEmail);
      const classId = classIds.get(e.classCode);
      if (!studentId || !classId) return null;
      return [randomUUID(), studentId, classId];
    })
    .filter(Boolean) as unknown[][];
  if (!rows.length) return;
  await batchInsert(client, "ClassEnrollment", ["id", "studentId", "classId"], rows, `("studentId","classId") DO NOTHING`);
}

// Create an assessment for EVERY bimester of every (class, subject) pair in
// the report — even pairs where no bimester grade is filled yet. This makes
// sure the grade grid always shows all bimester columns for every student
// (missing grades simply render as empty/null cells).
async function upsertAssessments(
  client: Client,
  classSubjects: Array<{ classCode: string; subjectName: string }>,
  classIds: Map<string, string>,
  subjectIds: Map<string, string>,
  bimesterIds: string[]
): Promise<Map<string, string>> {
  if (!classSubjects.length) return new Map();
  const needed = new Set<string>();
  for (const p of classSubjects) {
    const classId = classIds.get(p.classCode);
    const subjectId = subjectIds.get(p.subjectName);
    if (!classId || !subjectId) continue;
    for (const bimesterId of bimesterIds) needed.add(`${classId}|${subjectId}|${bimesterId}`);
  }
  const classIdsArr = [...new Set(classSubjects.map((p) => classIds.get(p.classCode)))].filter(Boolean);
  const subjectIdsArr = [...new Set(classSubjects.map((p) => subjectIds.get(p.subjectName)))].filter(Boolean);
  const bimesterIdsArr = [...new Set(bimesterIds)].filter(Boolean);

  const map = new Map<string, string>();
  const existing = await client.query(
    `SELECT "id","classId","subjectId","bimesterId" FROM "Assessment"
     WHERE "classId" = ANY($1) AND "subjectId" = ANY($2) AND "bimesterId" = ANY($3)`,
    [classIdsArr, subjectIdsArr, bimesterIdsArr]
  );
  for (const r of existing.rows) map.set(`${r.classId}|${r.subjectId}|${r.bimesterId}`, r.id);

  const missing = [...needed].filter((k) => !map.has(k));
  if (missing.length) {
    const subjectNameById = new Map<string, string>();
    for (const [name, id] of subjectIds) subjectNameById.set(id, name);
    const rows = missing.map((k) => {
      const [classId, subjectId, bimesterId] = k.split("|");
      const bimesterIndex = bimesterIds.indexOf(bimesterId);
      const name = `${subjectNameById.get(subjectId) ?? "Disciplina"} — Bimester ${bimesterIndex + 1}`;
      return [randomUUID(), name, bimesterId, classId, subjectId];
    });
    await batchInsert(client, "Assessment", ["id", "name", "bimesterId", "classId", "subjectId"], rows);
    const res = await client.query(
      `SELECT "id","classId","subjectId","bimesterId" FROM "Assessment"
       WHERE "classId" = ANY($1) AND "subjectId" = ANY($2) AND "bimesterId" = ANY($3)`,
      [classIdsArr, subjectIdsArr, bimesterIdsArr]
    );
    for (const r of res.rows) map.set(`${r.classId}|${r.subjectId}|${r.bimesterId}`, r.id);
  }
  return map;
}

async function upsertGrades(
  client: Client,
  grades: SigEducGrade[],
  studentIds: Map<string, string>,
  classIds: Map<string, string>,
  subjectIds: Map<string, string>,
  bimesterIds: string[],
  assessmentIds: Map<string, string>,
  passingThreshold: number
): Promise<void> {
  const rows = grades
    .map((g) => {
      const studentId = studentIds.get(g.studentEmail);
      const classId = classIds.get(g.classCode);
      const subjectId = subjectIds.get(g.subjectName);
      const bimesterId = bimesterIds[g.bimesterIndex];
      const assessmentId = assessmentIds.get(`${classId}|${subjectId}|${bimesterId}`);
      if (!studentId || !assessmentId) return null;
      return [randomUUID(), assessmentId, studentId, null, g.grade, g.grade >= passingThreshold, new Date()];
    })
    .filter(Boolean) as unknown[][];
  if (!rows.length) return;
  await batchInsert(
    client,
    "GradeEntry",
    ["id", "assessmentId", "studentId", "assessmentAvg", "bimesterGrade", "passed", "updatedAt"],
    rows,
    `("studentId","assessmentId") DO UPDATE SET "bimesterGrade" = EXCLUDED."bimesterGrade", "passed" = EXCLUDED."passed", "assessmentAvg" = EXCLUDED."assessmentAvg", "updatedAt" = now()`
  );
}

export type ImportTotals = SigEducImport["totals"];

// Run the import inside a single transaction. `overwrite` wipes the academic
// data (and the USER/STUDENT-role accounts) before re-importing.
export async function runImport(
  data: SigEducImport,
  overwrite: boolean,
  passingThreshold: number
): Promise<ImportTotals> {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    try {
      const { ayId, bimesterIds } = await resolveAcademicYear(client);

      if (overwrite) {
        await client.query(
          `TRUNCATE "GradeEntry","Attendance","Assessment","ClassEnrollment","TeacherAssignment","Subject","Class" RESTART IDENTITY CASCADE`
        );
        await client.query(`DELETE FROM "User" WHERE "role" = 'USER' OR "role" = 'STUDENT'`);
      }

      const classIds = await upsertClasses(client, data.classes, ayId);
      const subjectIds = await upsertSubjects(client, data.subjects, ayId);
      const teacherIds = await upsertUsers(client, data.teachers, "USER");
      const studentIds = await upsertUsers(client, data.students, "STUDENT");
      await upsertTeacherAssignments(client, data.teacherAssignments, teacherIds, classIds, subjectIds);
      await upsertEnrollments(client, data.enrollments, studentIds, classIds);
      const assessmentIds = await upsertAssessments(client, data.classSubjects, classIds, subjectIds, bimesterIds);
      await upsertGrades(client, data.grades, studentIds, classIds, subjectIds, bimesterIds, assessmentIds, passingThreshold);

      await client.query("COMMIT");
      return data.totals;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
  } finally {
    await client.end();
  }
}
