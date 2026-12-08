// Domain / business logic for grades and attendance.
//
// Every function here is pure (no database, no auth, no I/O) so it can be
// unit-tested directly and reused by the route handlers. The database stores
// raw values; the *derived* figures — the recovery grade and the attendance
// status — are always computed in this module so they cannot drift out of
// sync with the source data.
//
// User-facing status labels are in Brazilian Portuguese (pt-BR).
import {
  BIMESTER_PASSING_THRESHOLD,
  RECOVERY_PASSING_THRESHOLD,
  ATTENDANCE_WARNING_THRESHOLD,
  ATTENDANCE_CRITICAL_THRESHOLD,
} from "./constants";

// Re-exported so route handlers and the client can import the thresholds from
// the domain module in a single place.
export { BIMESTER_PASSING_THRESHOLD, RECOVERY_PASSING_THRESHOLD } from "./constants";

// ---------------------------------------------------------------------------
// Recovery rule
// ---------------------------------------------------------------------------
// The recovery (final) grade formula is configurable per school (see
// `SchoolConfig.recoveryRules`). The default rule is the arithmetic mean of
// the student's 5 grades — the 4 bimester grades plus the final assessment
// grade. The schema stores one GradeEntry per assessment (there is no
// dedicated "final" bimester), so the 5th value is simply the grade of the
// final assessment.
export type RecoveryRules =
  | { type: "average" }
  | { type: "weighted"; weights: number[] };

// Default recovery formula: plain arithmetic mean.
export const DEFAULT_RECOVERY_RULES: RecoveryRules = { type: "average" };

export function computeRecoveryGrade(
  gradeValues: Array<number | null | undefined>,
  rules: RecoveryRules = DEFAULT_RECOVERY_RULES
): number | null {
  const values = gradeValues.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (values.length === 0) return null;

  if (rules.type === "weighted" && Array.isArray(rules.weights)) {
    // Effective weights: one per grade; missing or non-positive entries
    // default to 1. A weighted mean needs a strictly positive weight sum.
    const weights = values.map((_, i) => {
      const w = rules.weights[i];
      return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 1;
    });
    const weightSum = weights.reduce((acc, w) => acc + w, 0);
    if (weightSum > 0) {
      const weightedSum = values.reduce((acc, v, i) => acc + v * weights[i], 0);
      return Math.round((weightedSum / weightSum) * 100) / 100;
    }
  }

  const sum = values.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / values.length) * 100) / 100;
}

// Whether the recovery grade clears the recovery threshold (>= threshold).
// The recovery threshold is fixed by school policy (5.0 per grade — 25 points
// out of 50 across the 4 bimesters + final exam). Returns `null` when there
// is no grade to evaluate.
export function recoveryGradePassed(
  grade: number | null,
  threshold: number = RECOVERY_PASSING_THRESHOLD
): boolean | null {
  if (grade === null) return null;
  return grade >= threshold;
}

// ---------------------------------------------------------------------------
// Per-student subject status (used by the grade grid).
//
// "inprogress" — not every bimester grade is present yet.
// Otherwise the status depends on whether the final exam is stored:
// - Without the final exam: the average of the 4 bimester grades is compared
//   against the passing threshold (default 6.0 — 24 points out of 40):
//   "approved" when it reaches the threshold, "recovery" when it is below
//   (the student must take the final exam to pass).
// - With the final exam: the final outcome is decided. The recovery grade
//   (4 bimesters + final, i.e. 5 grades) is compared against the recovery
//   threshold (5.0 — 25 points out of 50): "approved" when it reaches the
//   threshold, "failed" when it is below. A student with the final exam
//   never stays in "recovery": below 25 points they have failed the subject.
// ---------------------------------------------------------------------------
export type GradeStatus = "approved" | "recovery" | "inprogress" | "failed";

export function computeGradeStatus(
  bimesterGrades: Array<number | null | undefined>,
  finalExam: number | null | undefined,
  threshold: number = BIMESTER_PASSING_THRESHOLD,
  rules: RecoveryRules = DEFAULT_RECOVERY_RULES
): GradeStatus {
  const filled = bimesterGrades.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (filled.length < bimesterGrades.length || filled.length === 0) {
    return "inprogress";
  }

  const hasFinalExam = typeof finalExam === "number" && Number.isFinite(finalExam);
  if (!hasFinalExam) {
    // Normal rule: the average of the bimester grades must reach the passing
    // threshold (default 6.0 -> 24 points across the 4 bimesters).
    const average = filled.reduce((acc, v) => acc + v, 0) / filled.length;
    return average >= threshold ? "approved" : "recovery";
  }

  // Final-exam rule: with the final exam the student needs 25 points in total
  // (average of 5.0 across the 4 bimesters + final exam). Below that the
  // subject is failed — the recovery phase is over.
  const recoveryGrade = computeRecoveryGrade([...filled, finalExam], rules);
  const passed = recoveryGradePassed(recoveryGrade, RECOVERY_PASSING_THRESHOLD);
  if (passed === null) return "inprogress";
  return passed ? "approved" : "failed";
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------
export type AttendanceStatus = "ok" | "warning" | "critical";

export interface AttendanceStatusResult {
  percent: number;
  status: AttendanceStatus;
}

// Attendance percentage: present days / expected (operating) days.
// Status thresholds (pt-BR): "critical" when < 50%, "warning" when < 75%,
// otherwise "ok".
export function computeAttendanceStatus(
  presentDays: number,
  expectedDays: number
): AttendanceStatusResult {
  if (expectedDays <= 0) return { percent: 0, status: "ok" };
  const percent = Math.round(((presentDays / expectedDays) * 100) * 100) / 100;
  let status: AttendanceStatus = "ok";
  if (percent < ATTENDANCE_CRITICAL_THRESHOLD) status = "critical";
  else if (percent < ATTENDANCE_WARNING_THRESHOLD) status = "warning";
  return { percent, status };
}

// pt-BR labels for the attendance status, used by the API responses and the UI.
export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  ok: "Regular",
  warning: "Atenção",
  critical: "Crítico",
};
