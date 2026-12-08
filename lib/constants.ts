// Domain constants for grades and attendance (pt-BR requirements).
//
// Passing thresholds:
// - Normal (pre-recovery): a bimester grade is considered "passed" when it is
//   greater than or equal to BIMESTER_PASSING_THRESHOLD. The school's rule is
//   an average of 6 per bimester — 24 points out of 40 across the 4 bimesters.
//   This value is the configurable `passingThreshold` in the DB (SchoolConfig).
// - Recovery (with the final exam): the recovery grade (mean of the 4 bimester
//   grades + the final exam, i.e. 5 grades) must reach RECOVERY_PASSING_THRESHOLD
//   — 25 points out of 50 in total.
export const BIMESTER_PASSING_THRESHOLD = 6.0;
export const RECOVERY_PASSING_THRESHOLD = 5.0;

// Attendance thresholds (percent of expected days present).
// < WARNING => "atentao" (warning); < CRITICAL => "critico" (critical).
export const ATTENDANCE_WARNING_THRESHOLD = 75;
export const ATTENDANCE_CRITICAL_THRESHOLD = 50;
