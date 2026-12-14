// Averages panel — per-student averages across all subjects for a class, with
// the total average and an overall status breakdown.
//
// All data comes from the (already role-scoped) REST endpoint, so a teacher
// only ever sees their own classes.
"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardTitle, CardDescription } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";
import { GradeStatus } from "@/lib/domain";

interface YearOption {
  id: string;
  code: string;
  name: string;
}

interface ClassOption {
  id: string;
  code: string;
  name: string;
  academicYear: { id: string; code: string };
}

interface SubjectRow {
  subjectId: string;
  subjectName: string;
  average: number | null;
  status: GradeStatus;
}

interface StudentRow {
  id: string;
  name: string | null;
  subjects: SubjectRow[];
  totalAverage: number | null;
  counts: { approved: number; recovery: number; inprogress: number; failed: number };
}

interface AveragesData {
  classId: string;
  subjects: { id: string; name: string }[];
  students: StudentRow[];
}

// Color of a subject cell, keyed by its status (yearly avg < 2.5 → failed;
// with final exam → recovery grade >= 5; otherwise avg >= 6, exactly as
// computeGradeStatus decides).
const SUBJECT_STATUS_COLOR: Record<GradeStatus, string> = {
  approved: "text-green-700 dark:text-green-300",
  recovery: "text-amber-700 dark:text-amber-300",
  failed: "text-red-700 dark:text-red-300",
  inprogress: "text-muted-foreground",
};

// Legend for the status colors (shown below the grid).
const STATUS_LEGEND: { label: string; color: string }[] = [
  { label: "Aprovado", color: SUBJECT_STATUS_COLOR.approved },
  { label: "Recuperação", color: SUBJECT_STATUS_COLOR.recovery },
  { label: "Reprovado", color: SUBJECT_STATUS_COLOR.failed },
  { label: "Em andamento", color: SUBJECT_STATUS_COLOR.inprogress },
];

// Format a grade for display (0–10), trimming trailing zeros.
function fmtGrade(n: number | null): string {
  if (n === null || Number.isNaN(n)) return "";
  return n.toFixed(2).replace(/\.?0+$/, "");
}

// Overall status label for a student: "Aprovado" when every subject is
// approved, otherwise a breakdown of the non-approved subjects.
function overallStatusLabel(row: StudentRow): string {
  const { counts } = row;
  if (row.subjects.length === 0) return "—";
  if (counts.recovery === 0 && counts.failed === 0 && counts.inprogress === 0) {
    return "Aprovado";
  }
  const parts: string[] = [];
  if (counts.recovery > 0) parts.push(`Recuperação em ${counts.recovery}`);
  if (counts.failed > 0) parts.push(`Reprovado em ${counts.failed}`);
  if (counts.inprogress > 0) parts.push(`Em andamento em ${counts.inprogress}`);
  return parts.join(" · ");
}

// Sortable columns: "name", "total", "status" or a subject id.
type SortKey = "name" | "total" | "status" | string;
type SortDir = "asc" | "desc";

// Status order for sorting the Status column: best to worst.
const STATUS_SORT_ORDER: Record<GradeStatus, number> = {
  approved: 0,
  recovery: 1,
  inprogress: 2,
  failed: 3,
};

// Sort score of a row's overall status: the best status present on the row.
function overallStatusScore(row: StudentRow): number {
  const { counts } = row;
  if (counts.failed > 0) return STATUS_SORT_ORDER.failed;
  if (counts.recovery > 0) return STATUS_SORT_ORDER.recovery;
  if (counts.inprogress > 0) return STATUS_SORT_ORDER.inprogress;
  return STATUS_SORT_ORDER.approved;
}

// Sort value of a row for a given column key (null when there is no value).
function sortValue(row: StudentRow, key: SortKey): number | null {
  if (key === "total") return row.totalAverage;
  if (key === "status") return overallStatusScore(row);
  const cell = row.subjects.find((sr) => sr.subjectId === key);
  return cell ? cell.average : null;
}

// Sortable header cell: clicking toggles asc → desc on the same column.
function SortHeader({
  label,
  sortKey,
  activeKey,
  sortDir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const active = activeKey === sortKey;
  return (
    <TableHeaderCell>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title="Ordenar"
        className={`flex w-full items-center gap-1 text-left text-sm font-medium transition-colors ${
          active ? "text-primary" : "hover:text-primary"
        }`}
      >
        <span>{label}</span>
        {active && <span className="text-xs">{sortDir === "asc" ? "▲" : "▼"}</span>}
      </button>
    </TableHeaderCell>
  );
}

export function AveragesPanel() {
  const [years, setYears] = useState<YearOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");

  const [averages, setAverages] = useState<AveragesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Subject columns currently visible (checkbox filter).
  const [selectedSubjects, setSelectedSubjects] = useState<Set<string>>(new Set());
  // Active column sort: key + direction.
  const [sortKey, setSortKey] = useState<SortKey>("");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Load the dropdown options.
  useEffect(() => {
    (async () => {
      const [y, c] = await Promise.all([fetch("/api/academic-years"), fetch("/api/classes")]);
      const yBody = (await y.json()) as { ok: boolean; data?: unknown };
      const cBody = (await c.json()) as { ok: boolean; data?: unknown };
      setYears(Array.isArray(yBody.data) ? yBody.data : []);
      setClasses(Array.isArray(cBody.data) ? cBody.data : []);
    })();
  }, []);

  // Load the averages whenever the selected class changes.
  useEffect(() => {
    if (!classId) {
      setAverages(null);
      setError("");
      setLoading(false);
      setSortKey("");
      setSelectedSubjects(new Set());
      return;
    }
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/grades/averages?classId=${classId}`);
        const body = (await res.json()) as { ok: boolean; data?: unknown; error?: string };
        if (!res.ok || !body.ok) {
          setError(body.error ?? "Erro ao carregar as médias.");
          setAverages(null);
          return;
        }
        const data = body.data as AveragesData;
        setAverages(data);
        // Default: all subject columns visible, no active sort.
        setSelectedSubjects(new Set(data.subjects.map((s) => s.id)));
        setSortKey("");
      } catch {
        setError("Não foi possível carregar as médias.");
      } finally {
        setLoading(false);
      }
    })();
  }, [classId]);

  // Classes belonging to the selected year.
  const yearClasses = yearId ? classes.filter((c) => c.academicYear.id === yearId) : [];

  // Subject columns currently visible.
  const visibleSubjects = averages
    ? averages.subjects.filter((s) => selectedSubjects.has(s.id))
    : [];

  // Rows sorted by the active column (null values always sort to the end).
  const sortedStudents = useMemo(() => {
    if (!averages || !sortKey) return averages ? averages.students : [];
    const dir = sortDir === "asc" ? 1 : -1;
    return [...averages.students].sort((a, b) => {
      if (sortKey === "name") {
        return (a.name ?? "").localeCompare(b.name ?? "") * dir;
      }
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * dir;
    });
  }, [averages, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const toggleSubject = (id: string) => {
    setSelectedSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Médias</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Média de cada aluno em todas as disciplinas da turma, média geral e status.
      </p>

      <Card className="mt-6">
        <CardTitle>Médias por aluno</CardTitle>
        <CardDescription>
          Uma linha por aluno da turma: média em cada disciplina, média geral em todas as
          disciplinas e status.
        </CardDescription>

        <div className="mt-4 flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="avg-year" className="mb-1 block text-sm font-medium">
              Ano letivo
            </label>
            <Select
              id="avg-year"
              value={yearId}
              onChange={(e) => {
                setYearId(e.target.value);
                setClassId("");
              }}
            >
              <option value="">Selecionar ano letivo</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.code} — {y.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="avg-class" className="mb-1 block text-sm font-medium">
              Turma
            </label>
            <Select
              id="avg-class"
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              disabled={!yearId}
            >
              <option value="">Selecionar turma</option>
              {yearClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
        ) : error ? (
          <p className="mt-4 text-sm text-red-600">{error}</p>
        ) : averages === null ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Selecione um ano letivo e uma turma para ver as médias.
          </p>
        ) : averages.students.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Nenhum aluno matriculado nesta turma.</p>
        ) : (
          <>
            {/* Subject column filter. */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={selectedSubjects.size === averages.subjects.length}
                  onChange={() => {
                    const all = new Set(averages.subjects.map((s) => s.id));
                    setSelectedSubjects(
                      selectedSubjects.size === averages.subjects.length ? new Set() : all
                    );
                  }}
                />
                Todas as disciplinas
              </label>
              {averages.subjects.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedSubjects.has(s.id)}
                    onChange={() => toggleSubject(s.id)}
                  />
                  {s.name}
                </label>
              ))}
            </div>

            {/* Table: vertically + horizontally scrollable. */}
            <div className="mt-4 max-h-[520px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortHeader label="Aluno" sortKey="name" activeKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                    {visibleSubjects.map((s) => (
                      <SortHeader
                        key={s.id}
                        label={s.name}
                        sortKey={s.id}
                        activeKey={sortKey}
                        sortDir={sortDir}
                        onSort={handleSort}
                      />
                    ))}
                    <SortHeader label="Média geral" sortKey="total" activeKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                    <SortHeader label="Status" sortKey="status" activeKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedStudents.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{row.name ?? "—"}</TableCell>
                      {visibleSubjects.map((s) => {
                        const cell = row.subjects.find((sr) => sr.subjectId === s.id);
                        return (
                          <TableCell key={s.id}>
                            <span
                              className={`text-sm font-medium ${
                                cell ? SUBJECT_STATUS_COLOR[cell.status] : ""
                              }`}
                            >
                              {cell ? fmtGrade(cell.average) : ""}
                            </span>
                          </TableCell>
                        );
                      })}
                      <TableCell>
                        <span className="text-sm font-medium">
                          {fmtGrade(row.totalAverage)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm">{overallStatusLabel(row)}</span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        <div className="mt-4 flex flex-wrap gap-4 text-xs">
          {STATUS_LEGEND.map((l) => (
            <span key={l.label} className={`inline-flex items-center ${l.color}`}>
              {l.label}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}

export default AveragesPanel;
