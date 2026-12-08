-- DropIndex
DROP INDEX "GradeEntry_studentId_assessmentId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "GradeEntry_studentId_assessmentId_key" ON "GradeEntry"("studentId", "assessmentId");
