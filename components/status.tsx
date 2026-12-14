// Status panel — per-student failing/recovery summary for every class the
// user can access.
//
// The data comes from the (already role-scoped) /api/grades/status endpoint:
// coordinators/administrators see all classes, teachers only their assigned
// classes, and students only their own row.
//
// Only the "failed" and "recovery" subjects are listed (as requested, the
// "inprogress" status is ignored for now). A student is listed only when they
// have at least one failing or recovery subject.
//
// The failed-subject list is togglable: a global page toggle shows/hides the
// lists for every row, and each row's "Reprovado" label can be clicked to
// expand/collapse that row's list (collapsed it shows the count, e.g.
// "Reprovado em 3"; expanded it lists the subjects, e.g.
// "Reprovado em Química, Biologia, Sociologia"). A student who failed in more
// than FAILED_SUBJECTS_MAX subjects is shown as a flat "Reprovado" (no list,
// and the recovery line is hidden too).
//
// Export to spreadsheet (xlsx) is available to teachers, coordinators and
// administrators (students are not allowed).
"use client";

import { useEffect, useState } from "react";
import type { Role } from "@/generated/prisma/enums";
import { Card, CardTitle, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";

interface SubjectRef {
  id: string;
  name: string;
}

interface StudentStatusRow {
  id: string;
  name: string | null;
  recoverySubjects: SubjectRef[];
  failedSubjects: SubjectRef[];
}

interface ClassStatus {
  id: string;
  code: string;
  name: string;
  academicYear: { id: string; code: string };
  students: StudentStatusRow[];
}

interface StatusData {
  classes: ClassStatus[];
}

// A student who failed in more than this many subjects is shown as a flat
// "Reprovado" — no subject details are shown (or toggleable).
const FAILED_SUBJECTS_MAX = 6;

// The status of a student as colored lines, e.g.:
// "Em recuperação em: Língua Portuguesa, Espanhol, Química."
// "Reprovado em 3 ▸" (collapsed) / "Reprovado em Química, Biologia" (expanded).
function StudentStatusCell({
  row,
  failedExpanded,
  onToggleFailed,
}: {
  row: StudentStatusRow;
  failedExpanded: boolean;
  onToggleFailed: () => void;
}) {
  const { recoverySubjects, failedSubjects } = row;
  const manyFailed = failedSubjects.length > FAILED_SUBJECTS_MAX;
  return (
    <div className="space-y-1 text-sm">
      {/* Students who failed in more than FAILED_SUBJECTS_MAX subjects are
          shown as a flat "Reprovado" — the recovery line is hidden as well. */}
      {!manyFailed && recoverySubjects.length > 0 && (
        <span className="block text-amber-700 dark:text-amber-300">
          Em recuperação em: {recoverySubjects.map((s) => s.name).join(", ")}
        </span>
      )}
      {failedSubjects.length > 0 && (
        <span className="block text-red-700 dark:text-red-300">
          {manyFailed ? (
            <span>Reprovado</span>
          ) : (
            <button
              type="button"
              onClick={onToggleFailed}
              className="cursor-pointer"
            >
              {failedExpanded ? (
                <>Reprovado em {failedSubjects.map((s) => s.name).join(", ")}</>
              ) : (
                <>Reprovado em {failedSubjects.length} ▸</>
              )}
            </button>
          )}
        </span>
      )}
    </div>
  );
}

export function StatusPanel({ role }: { role: Role }) {
  const [data, setData] = useState<StatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Global toggle: show the failed-subject lists of every row.
  const [showFailedLists, setShowFailedLists] = useState(true);
  // Per-row overrides: studentId -> failed list expanded (checked) / collapsed (unchecked).
  const [failedOverrides, setFailedOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/grades/status");
        const body = (await res.json()) as { ok: boolean; data?: unknown; error?: string };
        if (!res.ok || !body.ok) {
          setError(body.error ?? "Erro ao carregar os status.");
          return;
        }
        setData(body.data as StatusData);
      } catch {
        setError("Não foi possível carregar os status.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Whether the failed-subject list is expanded for a given student: the
  // per-row override wins, otherwise the global toggle decides.
  const isFailedExpanded = (studentId: string) =>
    failedOverrides[studentId] ?? showFailedLists;

  const toggleFailed = (studentId: string) => {
    setFailedOverrides((o) => ({ ...o, [studentId]: !isFailedExpanded(studentId) }));
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Status</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Alunos em recuperação e reprovados, por turma.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={showFailedLists}
            onChange={(e) => setShowFailedLists(e.target.checked)}
          />
          Mostrar disciplinas reprovadas
        </label>
        {role !== "STUDENT" && (
          <a
            href="/api/grades/status/export"
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
          >
            Exportar (xlsx)
          </a>
        )}
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-muted-foreground">Carregando…</p>
      ) : error ? (
        <p className="mt-6 text-sm text-red-600">{error}</p>
      ) : data === null ? (
        <p className="mt-6 text-sm text-muted-foreground">Nenhuma turma acessível.</p>
      ) : data.classes.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">Nenhuma turma acessível.</p>
      ) : (
        <div className="mt-6 space-y-6">
          {data.classes.map((cls) => {
            // Only students with at least one failing or recovery subject.
            const students = cls.students.filter(
              (s) => s.recoverySubjects.length > 0 || s.failedSubjects.length > 0
            );
            return (
              <Card key={cls.id}>
                <CardTitle>
                  {cls.code}
                  {cls.name ? <span className="text-muted-foreground"> — {cls.name}</span> : null}
                </CardTitle>
                <CardDescription>Ano letivo {cls.academicYear.code}</CardDescription>

                {students.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Nenhum aluno em recuperação ou reprovado nesta turma.
                  </p>
                ) : (
                  <div className="mt-4">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHeaderCell>Aluno</TableHeaderCell>
                          <TableHeaderCell>Status</TableHeaderCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {students.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>{row.name ?? "—"}</TableCell>
                            <TableCell>
                              <StudentStatusCell
                                row={row}
                                failedExpanded={isFailedExpanded(row.id)}
                                onToggleFailed={() => toggleFailed(row.id)}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default StatusPanel;
