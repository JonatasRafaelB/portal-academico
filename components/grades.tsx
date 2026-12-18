// Grades panel — class/subject grade grid (one row per student).
//
// All data comes from the (already role-scoped) REST endpoints, so a teacher
// only ever sees their own classes.
"use client";

import { useEffect, useRef, useState } from "react";
import { Card, CardTitle, CardDescription } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";
import {
  computeRecoveryGrade,
  computeGradeStatus,
  DEFAULT_RECOVERY_RULES,
  GradeStatus,
  RecoveryRules,
} from "@/lib/domain";

interface ClassOption {
  id: string;
  code: string;
  name: string;
}

interface SubjectOption {
  id: string;
  name: string;
}

// A single bimester cell for a student in the grid.
interface BimesterCell {
  bimester: string;
  assessmentId: string;
  gradeId: string | null;
  grade: number | null;
}

interface GridRow {
  id: string;
  name: string | null;
  grades: BimesterCell[];
  finalExam: number | null;
  finalExamGradeId: string | null;
  recoveryGrade: number | null;
  status: GradeStatus;
  passingThreshold: number;
}

interface GridData {
  classId: string;
  subjectId: string;
  bimesters: { code: string; assessmentId: string }[];
  recoveryRules: RecoveryRules;
  students: GridRow[];
}

const STATUS_LABELS: Record<GridRow["status"], string> = {
  approved: "Aprovado",
  recovery: "Recuperação",
  inprogress: "Em andamento",
  failed: "Reprovado",
};

function statusVariant(s: GridRow["status"]) {
  if (s === "approved") return "success";
  if (s === "recovery") return "warning";
  if (s === "failed") return "danger";
  return "neutral";
}

// Whether the final-exam cell is editable for a row: the final exam only
// decides the outcome when the student would be in recovery without it. In
// that case the cell must stay editable — including after the final exam
// itself approved (or failed) the student — so a mistaken grade can still be
// corrected. All bimester grades must be present, and a yearly average below
// 2.5 makes the student "failed" (no final exam allowed), so the cell stays
// locked in that case.
function finalExamEditable(row: GridRow, rules: RecoveryRules): boolean {
  const bimesterGrades = row.grades.map((g) => g.grade);
  if (!bimesterGrades.every((g) => g !== null)) return false;
  const statusWithoutFinal = computeGradeStatus(
    bimesterGrades,
    null,
    row.passingThreshold,
    rules
  );
  return statusWithoutFinal === "recovery";
}

export function GradesPanel() {
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");

  const [grid, setGrid] = useState<GridData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Inline-edit drafts: cell key -> raw typed text.
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [cellError, setCellError] = useState<Record<string, string>>({});

  // Save retries: one pending timer per cell key, plus a generation counter
  // that invalidates a pending retry when the cell is edited or cleared again
  // before the retry fires.
  const retryTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const saveGenerations = useRef<Record<string, number>>({});

  // Cancel any pending save retries (grid changed or the component unmounts).
  const cancelPendingRetries = () => {
    Object.values(retryTimers.current).forEach((id) => clearTimeout(id));
    retryTimers.current = {};
  };

  useEffect(() => () => cancelPendingRetries(), []);

  // Load dropdown options.
  useEffect(() => {
    (async () => {
      const c = await fetch("/api/classes");
      const cBody = (await c.json()) as { ok: boolean; data?: unknown };
      setClasses(Array.isArray(cBody.data) ? cBody.data : []);
    })();
  }, []);

  // Load the subjects that have assessments in the selected class.
  useEffect(() => {
    if (!classId) {
      setSubjects([]);
      return;
    }
    (async () => {
      try {
        const res = await fetch(`/api/subjects?classId=${classId}`);
        const body = (await res.json()) as { ok: boolean; data?: unknown };
        setSubjects(Array.isArray(body.data) ? body.data : []);
      } catch {
        setSubjects([]);
      }
    })();
  }, [classId]);

  // Load the grade grid whenever the class + subject change.
  const loadGrid = async () => {
    if (!classId || !subjectId) {
      setGrid(null);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/grades/grid?classId=${classId}&subjectId=${subjectId}`);
      const body = (await res.json()) as { ok: boolean; data?: unknown; error?: string };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "Erro ao carregar as notas.");
        setGrid(null);
        return;
      }
      setGrid(body.data as GridData);
      // Reset any stale drafts (and pending retries) when the grid changes.
      cancelPendingRetries();
      setDraft({});
      setCellError({});
    } catch {
      setError("Não foi possível carregar as notas.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGrid();
  }, [classId, subjectId]);

  // Apply a saved change to the grid locally and recompute the derived values
  // (recovery grade + status) with the same pure domain functions the API uses.
  // This keeps the grid in sync without re-fetching — no loading flash.
  const applyGridChange = (
    studentId: string,
    mutate: (row: GridRow) => GridRow
  ) => {
    setGrid((prev) => {
      if (!prev) return prev;
      const students = prev.students.map((row) => {
        if (row.id !== studentId) return row;
        const next = mutate(row);
        const bimesterGrades = next.grades.map((g) => g.grade);
        const rules = prev.recoveryRules ?? DEFAULT_RECOVERY_RULES;
        return {
          ...next,
          recoveryGrade: computeRecoveryGrade(
            [...bimesterGrades, next.finalExam],
            rules
          ),
          status: computeGradeStatus(
            bimesterGrades,
            next.finalExam,
            row.passingThreshold,
            rules
          ),
        };
      });
      return { ...prev, students };
    });
  };

  // Persist a bimester grade: create the entry when it doesn't exist, update
  // it otherwise.
  const saveBimester = async (
    studentId: string,
    assessmentId: string,
    gradeId: string | null,
    value: number
  ): Promise<boolean> => {
    const body = gradeId
      ? { bimesterGrade: value }
      : { assessmentId, studentId, bimesterGrade: value };
    const res = await fetch(gradeId ? `/api/grades/${gradeId}` : "/api/grades", {
      method: gradeId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null) as { ok?: boolean; error?: string };
    // A 409 on create means the entry already exists — the first attempt went
    // through and the response was lost. The value is persisted, so treat it
    // as a success (avoids a "stuck" cell that keeps returning a conflict).
    const createConflict = !gradeId && res.status === 409;
    if (!createConflict && (!res.ok || !data?.ok)) {
      return false;
    }
    applyGridChange(studentId, (row) => ({
      ...row,
      grades: row.grades.map((g) =>
        g.assessmentId === assessmentId ? { ...g, grade: value } : g
      ),
    }));
    return true;
  };

  // Persist the final exam (stored on the last bimester's grade entry).
  const saveFinalExam = async (studentId: string, finalExamGradeId: string | null, value: number): Promise<boolean> => {
    if (!finalExamGradeId) return false;
    const res = await fetch(`/api/grades/${finalExamGradeId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ finalExam: value }),
    });
    const data = await res.json().catch(() => null) as { ok?: boolean; error?: string };
    if (!res.ok || !data?.ok) {
      return false;
    }
    applyGridChange(studentId, (row) => ({ ...row, finalExam: value }));
    return true;
  };

  const clearDraft = (key: string) => {
    setDraft((d) => {
      const nd = { ...d };
      delete nd[key];
      return nd;
    });
  };

  // Start a new save attempt for a cell: invalidates any pending retry so a
  // stale retry can never write an old value over the user's newer edit.
  const bumpGeneration = (key: string) => {
    saveGenerations.current[key] = (saveGenerations.current[key] ?? 0) + 1;
    const id = retryTimers.current[key];
    if (id !== undefined) {
      clearTimeout(id);
      delete retryTimers.current[key];
    }
  };

  // Retry a failed save once, after a short delay (to let a network blip
  // recover). On success the error disappears and the value is committed to
  // the grid (status badge recomputed); on failure the error stays and the
  // teacher can retry by blurring the cell again — the value stays in the
  // field, so nothing is lost.
  const scheduleRetry = (key: string, value: number, save: (v: number) => Promise<boolean>) => {
    setCellError((e) => ({ ...e, [key]: "Não foi possível salvar. Retentando..." }));
    const generation = saveGenerations.current[key];
    const id = setTimeout(async () => {
      // Bail out if the cell was edited or cleared while we were retrying.
      if (saveGenerations.current[key] !== generation) return;
      try {
        const ok = await save(value);
        if (ok) {
          clearDraft(key);
          setCellError((e) => ({ ...e, [key]: "" }));
        } else {
          setCellError((e) => ({ ...e, [key]: "Não foi possível salvar. Tente novamente." }));
        }
      } catch {
        setCellError((e) => ({ ...e, [key]: "Não foi possível salvar. Tente novamente." }));
      }
    }, 1500);
    retryTimers.current[key] = id;
  };

  // Shared blur handler for inline-editable cells.
  const onCellBlur = async (key: string, raw: string, current: number | null, save: (v: number) => Promise<boolean>) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      // Empty: revert to the committed value (we don't delete by clearing).
      bumpGeneration(key);
      clearDraft(key);
      return;
    }
    const value = parseFloat(trimmed);
    if (Number.isNaN(value) || value < 0 || value > 10) {
      setCellError((e) => ({ ...e, [key]: "Informe uma nota válida (0 a 10)." }));
      return;
    }
    if (current !== null && Math.abs(value - current) < 1e-9) {
      // No change.
      clearDraft(key);
      return;
    }
    bumpGeneration(key);
    setCellError((e) => ({ ...e, [key]: "" }));
    try {
      const ok = await save(value);
      if (ok) clearDraft(key);
      else scheduleRetry(key, value, save);
    } catch {
      scheduleRetry(key, value, save);
    }
  };

  const exportParams = new URLSearchParams();
  if (classId) exportParams.set("classId", classId);
  if (subjectId) exportParams.set("subjectId", subjectId);
  const exportUrl = exportParams.toString()
    ? `/api/grades/export?${exportParams.toString()}`
    : "/api/grades/export";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Notas</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Notas bimestrais, exame final e status de cada aluno.
      </p>

      <Card className="mt-6">
        <CardTitle>Notas por aluno</CardTitle>
        <CardDescription>
          Uma linha por aluno da turma para a disciplina selecionada. Aprovado com
          média de {grid?.students[0]?.passingThreshold ?? "6"} por bimestre (24 pts).
          Média anual abaixo de 2,5: reprovado (sem exame final). Com exame final, a
          média final é (2 × média anual + exame final) / 3 — 5,0 aprova, abaixo reprova.
        </CardDescription>

        <div className="mt-4 flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="grid-class" className="mb-1 block text-sm font-medium">
              Turma
            </label>
            <Select
              id="grid-class"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSubjectId("");
              }}
            >
              <option value="">Selecionar turma</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="grid-subject" className="mb-1 block text-sm font-medium">
              Disciplina
            </label>
            <Select
              id="grid-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              disabled={!classId}
            >
              <option value="">Selecionar disciplina</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <a
            href={exportUrl}
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
          >
            Exportar (xlsx)
          </a>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
        ) : error ? (
          <p className="mt-4 text-sm text-red-600">{error}</p>
        ) : grid === null ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Selecione uma turma e uma disciplina para ver as notas.
          </p>
        ) : grid.students.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Nenhum aluno matriculado nesta turma.</p>
        ) : (
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Aluno</TableHeaderCell>
                  {grid.bimesters.map((b) => (
                    <TableHeaderCell key={b.code}>{b.code}</TableHeaderCell>
                  ))}
                  <TableHeaderCell>Exame final</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grid.students.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.name ?? "—"}</TableCell>
                    {row.grades.map((g) => {
                      const key = `b:${row.id}:${g.bimester}`;
                      return (
                        <TableCell key={g.bimester}>
                          <div className="w-16">
                            <Input
                              type="number"
                              min="0"
                              max="10"
                              step="0.1"
                              value={draft[key] ?? (g.grade ?? "")}
                              onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                              onBlur={(e) => onCellBlur(key, e.target.value, g.grade, (v) => saveBimester(row.id, g.assessmentId, g.gradeId, v))}
                            />
                          </div>
                          {cellError[key] && (
                            <p className="mt-0.5 text-xs text-red-600">{cellError[key]}</p>
                          )}
                        </TableCell>
                      );
                    })}
                    <TableCell>
                      {finalExamEditable(row, grid.recoveryRules ?? DEFAULT_RECOVERY_RULES) ? (
                        <>
                          <div className="w-16">
                            <Input
                              type="number"
                              min="0"
                              max="10"
                              step="0.1"
                              value={draft[`f:${row.id}`] ?? (row.finalExam ?? "")}
                              onChange={(e) => setDraft((d) => ({ ...d, [`f:${row.id}`]: e.target.value }))}
                              onBlur={(e) => onCellBlur(`f:${row.id}`, e.target.value, row.finalExam, (v) => saveFinalExam(row.id, row.finalExamGradeId, v))}
                            />
                          </div>
                          {cellError[`f:${row.id}`] && (
                            <p className="mt-0.5 text-xs text-red-600">{cellError[`f:${row.id}`]}</p>
                          )}
                        </>
                      ) : (
                        <span className="text-sm">{row.finalExam ?? "—"}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(row.status)}>
                        {STATUS_LABELS[row.status]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

export default GradesPanel;
