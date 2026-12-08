// Zod validation schemas for the grade and attendance API. All user-facing
// messages are in pt-BR.
import { z } from "zod";

// Grades -----------------------------------------------------------------
// bimesterGrade is the official manual bimester grade (0 to 10).
// Note: `passed` is NOT accepted on create — it is computed server-side from
// `bimesterGrade` vs PASSING_THRESHOLD (see the grades route).
export const gradeCreateSchema = z.object({
  assessmentId: z.string().min(1),
  studentId: z.string().min(1),
  bimesterGrade: z.number().min(0).max(10),
  assessmentAvg: z.number().min(0).max(10).optional(),
});

// Grade update: any of the mutable fields.
export const gradeUpdateSchema = z.object({
  bimesterGrade: z.number().min(0).max(10).optional(),
  assessmentAvg: z.number().min(0).max(10).optional(),
  finalExam: z.number().min(0).max(10).optional(),
  passed: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Attendance -------------------------------------------------------------
// date is an ISO date (YYYY-MM-DD) for a specific attendance day.
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: "Data inválida. Use o formato AAAA-MM-DD.",
});

export const attendanceCreateSchema = z.object({
  studentId: z.string().min(1),
  classId: z.string().min(1),
  bimesterId: z.string().min(1),
  date: dateSchema,
  present: z.boolean(),
});

// Attendance update: any of the mutable fields.
export const attendanceUpdateSchema = z.object({
  date: dateSchema.optional(),
  present: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Assessments --------------------------------------------------------------
// name: free-text label for the assessment; classId + bimesterId are required.
// subjectId is optional (not every assessment is tied to a discipline).
export const assessmentCreateSchema = z.object({
  name: z.string().min(1).max(200),
  classId: z.string().min(1),
  bimesterId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
});

// Assessment update: any of the mutable fields.
export const assessmentUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  classId: z.string().min(1).optional(),
  bimesterId: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Academic calendar / reference data -------------------------------------------
// Dates are accepted as ISO 8601 strings (e.g. "2026-01-15" or
// "2026-01-15T00:00:00Z") and converted to Date on the server side.
const isoDateSchema = z.string().min(1).refine((v) => !Number.isNaN(Date.parse(v)), {
  message: "Data inválida. Use o formato AAAA-MM-DD ou ISO 8601.",
});

// Academic year -----------------------------------------------------------------
export const academicYearCreateSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(100),
  startAt: isoDateSchema,
  endAt: isoDateSchema,
  isActive: z.boolean().default(true),
});

// The academic year is immutable once set (changing it would cascade to bimesters,
// classes and subjects), so only these fields are editable.
export const academicYearUpdateSchema = z.object({
  code: z.string().min(1).max(20).optional(),
  name: z.string().min(1).max(100).optional(),
  startAt: isoDateSchema.optional(),
  endAt: isoDateSchema.optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Bimester ----------------------------------------------------------------------
export const bimesterCreateSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(100),
  academicYearId: z.string().min(1),
  startAt: isoDateSchema,
  endAt: isoDateSchema,
});

// The academic year is immutable once set (changing it would cascade to the
// bimester's assessments and attendance), so only these fields are editable.
export const bimesterUpdateSchema = z.object({
  code: z.string().min(1).max(20).optional(),
  name: z.string().min(1).max(100).optional(),
  startAt: isoDateSchema.optional(),
  endAt: isoDateSchema.optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Class --------------------------------------------------------------------------
export const classCreateSchema = z.object({
  code: z.string().min(1).max(30),
  name: z.string().min(1).max(100),
  academicYearId: z.string().min(1),
});

// The academic year is immutable once set (changing it would cascade to teachers,
// students, assessments and attendance), so only these fields are editable.
export const classUpdateSchema = z.object({
  code: z.string().min(1).max(30).optional(),
  name: z.string().min(1).max(100).optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Subject -------------------------------------------------------------------------
export const subjectCreateSchema = z.object({
  name: z.string().min(1).max(100),
  academicYearId: z.string().min(1),
});

// The academic year is immutable once set (changing it would cascade to the
// subject's assignments and assessments), so only the name is editable.
export const subjectUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Teacher assignment (teacher <-> class, optionally a subject) ---------------------
export const teacherAssignmentCreateSchema = z.object({
  teacherId: z.string().min(1),
  classId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
});

// Only the (optional) subject reference is mutable: the teacher/class pair is
// the identity of the assignment (unique [teacherId, classId]).
export const teacherAssignmentUpdateSchema = z.object({
  subjectId: z.string().min(1).optional().nullable(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// Student enrollment (student <-> class) -------------------------------------------
export const enrollmentCreateSchema = z.object({
  studentId: z.string().min(1),
  classId: z.string().min(1),
});

// User (user management) ---------------------------------------------------------------
// email is the login identity (stored in lowercase); password is hashed server-side.
export const userCreateSchema = z.object({
  email: z.string().min(1).max(255).email(),
  name: z.string().min(1).max(100),
  role: z.enum(["USER", "STUDENT", "COORDINATOR", "ADMINISTRATOR"]),
  password: z.string().min(6).max(128),
});

// User update: any of the mutable fields (name, email, role, password).
export const userUpdateSchema = z.object({
  email: z.string().min(1).max(255).email().optional(),
  name: z.string().min(1).max(100).optional(),
  role: z.enum(["USER", "STUDENT", "COORDINATOR", "ADMINISTRATOR"]).optional(),
  password: z.string().min(6).max(128).optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});

// School configuration (configurable policies) ---------------------------------
// The passing threshold is 0..10; the recovery rules choose the formula used
// to compute the recovery (final) grade: "average" (arithmetic mean) or
// "weighted" (mean weighted by up to 5 positive weights — one per grade).
const recoveryRulesSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("average"),
  }),
  z.object({
    type: z.literal("weighted"),
    weights: z
      .array(z.number().min(0.1).max(10))
      .min(1)
      .max(5),
  }),
]);

export const configUpdateSchema = z.object({
  passingThreshold: z.number().min(0).max(10).optional(),
  recoveryRules: recoveryRulesSchema.optional(),
}).refine((v) => Object.keys(v).length > 0, {
  message: "Forneça pelo menos um campo para atualização.",
});
