-- DropIndex
DROP INDEX "TeacherAssignment_teacherId_classId_key";

-- CreateIndex
CREATE UNIQUE INDEX "TeacherAssignment_teacherId_classId_subjectId_key" ON "TeacherAssignment"("teacherId", "classId", "subjectId");
