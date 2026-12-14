// School configuration (configurable policies) — the passing threshold and
// the recovery-grade formula are read from the DB (`SchoolConfig`) instead of
// hardcoded constants. When no configuration row exists yet, the built-in
// defaults (see lib/constants.ts and lib/domain.ts) are used so the system
// keeps working before an administrator sets the policies explicitly.
import { prisma } from "@/lib/prisma";
import { BIMESTER_PASSING_THRESHOLD } from "./constants";
import { DEFAULT_RECOVERY_RULES, type RecoveryRules } from "./domain";

export interface SchoolConfigData {
  passingThreshold: number;
  recoveryRules: RecoveryRules;
}

export const DEFAULT_PASSING_THRESHOLD = BIMESTER_PASSING_THRESHOLD;

// Load the current school configuration (DB row, or defaults when absent).
export async function getSchoolConfig(): Promise<SchoolConfigData> {
  const row = await prisma.schoolConfig.findFirst();
  if (!row) {
    return {
      passingThreshold: DEFAULT_PASSING_THRESHOLD,
      recoveryRules: DEFAULT_RECOVERY_RULES,
    };
  }
  return {
    passingThreshold: Number(row.passingThreshold),
    recoveryRules: row.recoveryRules
      ? (row.recoveryRules as RecoveryRules)
      : DEFAULT_RECOVERY_RULES,
  };
}

// Persist the school configuration (upsert: creates the single config row if
// it does not exist yet). Returns the full configuration as stored.
export async function saveSchoolConfig(
  data: SchoolConfigData
): Promise<SchoolConfigData> {
  const existing = await prisma.schoolConfig.findFirst();
  if (existing) {
    await prisma.schoolConfig.update({
      where: { id: existing.id },
      data: {
        passingThreshold: data.passingThreshold,
        recoveryRules: data.recoveryRules,
      },
    });
  } else {
    await prisma.schoolConfig.create({
      data: {
        passingThreshold: data.passingThreshold,
        recoveryRules: data.recoveryRules,
      },
    });
  }
  return getSchoolConfig();
}
