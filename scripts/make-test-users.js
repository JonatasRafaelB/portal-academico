// Generates SQL to create test users for each role, linked to real class data.
// Password hashing must match lib/password.ts (PBKDF2 sha256, 1000 iters, 16B salt, 32B key, "salt:hash").
const crypto = require("node:crypto");
const fs = require("fs");

const ITERATIONS = 1000, SALT_BYTES = 16, KEY_BYTES = 32;
function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_BYTES, "sha256");
  return `${salt}:${hash.toString("hex")}`;
}

const CLASS_ID = "efbbb5d2-998e-4a0c-ad24-cb230847e5be"; // EMPM1B
const SUBJECT_ID = "c7064baf-6cb8-492c-b04c-f95b0d816004"; // Arte
const ASSESSMENT_ID = "9755d681-0caa-4b58-8908-2d9831dff58c"; // Arte — Bimester 1 (in CLASS_ID)

const users = [
  { id: "test-teacher-001", email: "teacher@test.com", password: "teacher123", name: "Prof. Teste", role: "USER" },
  { id: "test-student-001", email: "student@test.com", password: "student123", name: "Aluno Teste", role: "STUDENT" },
  { id: "test-coordinator-001", email: "coordinator@test.com", password: "coordinator123", name: "Coordenador Teste", role: "COORDINATOR" },
  { id: "test-admin-001", email: "admin@test.com", password: "admin123", name: "Admin Teste", role: "ADMINISTRATOR" },
];

const lines = ["BEGIN;", ""];
for (const u of users) {
  const pw = hashPassword(u.password);
  lines.push(`INSERT INTO "User" (id, email, password, name, role, "isDeleted", "createdAt", "updatedAt") VALUES ('${u.id}', '${u.email}', '${pw}', '${u.name}', '${u.role}', false, now(), now());`);
}
lines.push("");
// Teacher assigned to the class (subject Arte).
lines.push(`INSERT INTO "TeacherAssignment" (id, "teacherId", "classId", "subjectId", "createdAt", "updatedAt") VALUES ('test-ta-001', 'test-teacher-001', '${CLASS_ID}', '${SUBJECT_ID}', now(), now());`);
// Student enrolled in the class.
lines.push(`INSERT INTO "ClassEnrollment" (id, "studentId", "classId", "createdAt") VALUES ('test-ce-001', 'test-student-001', '${CLASS_ID}', now());`);
// Student gets one grade in the Arte Bimester 1 assessment.
lines.push(`INSERT INTO "GradeEntry" (id, "assessmentId", "studentId", "bimesterGrade", passed, "createdAt", "updatedAt") VALUES ('test-ge-001', '${ASSESSMENT_ID}', 'test-student-001', 8.0, true, now(), now());`);
lines.push("COMMIT;");

fs.writeFileSync(process.argv[2], lines.join("\n") + "\n");
console.log("Wrote " + process.argv[2]);
console.log("test users created with known passwords:");
for (const u of users) console.log(`  ${u.email} / ${u.password}  -> ${u.role}`);
