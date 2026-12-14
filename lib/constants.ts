// Domain constants for grades and attendance (pt-BR requirements).
//
// Passing thresholds:
// - Normal (pre-recovery): a bimester grade is considered "passed" when it is
//   greater than or equal to BIMESTER_PASSING_THRESHOLD. The school's rule is
//   an average of 6 per bimester — 24 points out of 40 across the 4 bimesters.
//   This value is the configurable `passingThreshold` in the DB (SchoolConfig).
// - Recovery eligibility: a yearly average (mean of the 4 bimester grades)
//   below RECOVERY_MINIMUM_AVERAGE (2.5) fails the subject outright — the
//   student is not eligible for the final exam.
// - Recovery (with the final exam): the recovery grade (default:
//   (2 × yearly average + final exam) / 3) must reach RECOVERY_PASSING_THRESHOLD
//   — 5.0 per grade.
export const BIMESTER_PASSING_THRESHOLD = 6.0;
export const RECOVERY_PASSING_THRESHOLD = 5.0;
export const RECOVERY_MINIMUM_AVERAGE = 2.5;

// Attendance thresholds (percent of expected days present).
// < WARNING => "atentao" (warning); < CRITICAL => "critico" (critical).
export const ATTENDANCE_WARNING_THRESHOLD = 75;
export const ATTENDANCE_CRITICAL_THRESHOLD = 50;
