// Attendance panel — role-scoped attendance records and per-student status,
// plus Excel export. All data comes from the (already role-scoped) REST
// endpoints, so a teacher only ever sees their own classes.
"use client";

import { useEffect, useState } from "react";
import { Card, CardTitle, CardDescription } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";

interface ClassOption {
  id: string;
  code: string;
  name: string;
}

interface BimesterOption {
  id: string;
  code: string;
  name: string;
  academicYear: { code: string };
}

interface StudentOption {
  id: string;
  name: string | null;
  email: string | null;
}

interface Attendance {
  id: string;
  date: string;
  present: boolean;
  student: { id: string; name: string | null; email: string | null };
  class: { id: string; code: string; name: string };
  bimester: { id: string; code: string; name: string };
}

interface AttendanceStatus {
  student: { id: string; name: string | null; email: string | null };
  presentDays: number;
  totalDays: number;
  expectedDays: number;
  percent: number;
  status: "ok" | "warning" | "critical";
  label: string;
}

function statusVariant(s: AttendanceStatus["status"]) {
  return s === "ok" ? "success" : s === "warning" ? "warning" : "danger";
}

function formatDay(date: string) {
  return date ? date.slice(0, 10) : "—";
}

interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Items per page for the attendance records list.
const PAGE_SIZE = 10;

export function AttendancePanel() {
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [bimesters, setBimesters] = useState<BimesterOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [classId, setClassId] = useState("");
  const [bimesterId, setBimesterId] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, pageSize: PAGE_SIZE, totalPages: 0 });

  const [records, setRecords] = useState<Attendance[]>([]);
  const [status, setStatus] = useState<AttendanceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Attendance create/edit dialog.
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRec, setEditRec] = useState<Attendance | null>(null);
  const [formStudentId, setFormStudentId] = useState("");
  const [formClassId, setFormClassId] = useState("");
  const [formBimesterId, setFormBimesterId] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formPresent, setFormPresent] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState("");

  // Load dropdown options.
  useEffect(() => {
    (async () => {
      const [c, b, s] = await Promise.all([fetch("/api/classes"), fetch("/api/bimesters"), fetch("/api/students")]);
      const cBody = (await c.json()) as { ok: boolean; data?: unknown };
      const bBody = (await b.json()) as { ok: boolean; data?: unknown };
      const sBody = (await s.json()) as { ok: boolean; data?: unknown };
      setClasses(Array.isArray(cBody.data) ? cBody.data : []);
      setBimesters(Array.isArray(bBody.data) ? bBody.data : []);
      setStudents(Array.isArray(sBody.data) ? sBody.data : []);
    })();
  }, []);

  // Load records + status whenever the filters change. The record list is
  // paginated and search-able; the status view is class/bimester-scoped only.
  const loadRecords = async () => {
    setLoading(true);
    setError("");
    const statusParams = new URLSearchParams();
    if (classId) statusParams.set("classId", classId);
    if (bimesterId) statusParams.set("bimesterId", bimesterId);
    const statusUrl = `/api/attendance/status?${statusParams.toString()}`;

    const params = new URLSearchParams();
    if (classId) params.set("classId", classId);
    if (bimesterId) params.set("bimesterId", bimesterId);
    if (q) params.set("q", q);
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    const recordsUrl = `/api/attendance?${params.toString()}`;
    try {
      const [r, s] = await Promise.all([fetch(recordsUrl), fetch(statusUrl)]);
      const rBody = (await r.json()) as { ok: boolean; data?: unknown; meta?: unknown; error?: string };
      const sBody = (await s.json()) as { ok: boolean; data?: unknown; error?: string };
      if (!r.ok || !rBody.ok) {
        setError(rBody.error ?? "Erro ao carregar a frequência.");
        return;
      }
      setRecords(Array.isArray(rBody.data) ? rBody.data : []);
      if (rBody.meta) setMeta(rBody.meta as PaginationMeta);
      if (s.ok && sBody.ok) setStatus(Array.isArray(sBody.data) ? sBody.data : []);
    } catch {
      setError("Não foi possível carregar a frequência.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, [classId, bimesterId, q, page]);

  const exportParams = new URLSearchParams();
  if (classId) exportParams.set("classId", classId);
  if (bimesterId) exportParams.set("bimesterId", bimesterId);
  if (q) exportParams.set("q", q);
  const exportUrl = exportParams.toString()
    ? `/api/attendance/export?${exportParams.toString()}`
    : "/api/attendance/export";

  const openCreate = () => {
    setEditRec(null);
    setFormStudentId("");
    setFormClassId(classId);
    setFormBimesterId(bimesterId);
    setFormDate("");
    setFormPresent(true);
    setDialogError("");
    setDialogOpen(true);
  };

  const openEdit = (r: Attendance) => {
    setEditRec(r);
    setFormStudentId(r.student.id);
    setFormClassId(r.class.id);
    setFormBimesterId(r.bimester.id);
    setFormDate(r.date.slice(0, 10));
    setFormPresent(r.present);
    setDialogError("");
    setDialogOpen(true);
  };

  const saveAttendance = async () => {
    if (!formDate || !/^\d{4}-\d{2}-\d{2}$/.test(formDate)) {
      setDialogError("Informe uma data válida (AAAA-MM-DD).");
      return;
    }
    if (!editRec && (!formStudentId || !formClassId || !formBimesterId)) {
      setDialogError("Selecione o aluno, a turma e o bimestre.");
      return;
    }

    setSaving(true);
    setDialogError("");
    try {
      const body = editRec
        ? { date: formDate, present: formPresent }
        : { studentId: formStudentId, classId: formClassId, bimesterId: formBimesterId, date: formDate, present: formPresent };
      const res = await fetch(editRec ? `/api/attendance/${editRec.id}` : "/api/attendance", {
        method: editRec ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null) as { ok?: boolean; error?: string };
      if (!res.ok || !data?.ok) {
        setDialogError(data?.error ?? "Erro ao salvar a frequência.");
        return;
      }
      setDialogOpen(false);
      loadRecords();
    } catch {
      setDialogError("Não foi possível salvar a frequência.");
    } finally {
      setSaving(false);
    }
  };

  const deleteAttendance = async (r: Attendance) => {
    const label = r.student.name ?? "aluno";
    if (!confirm(`Excluir a frequência de ${label} em ${r.class.code} (${formatDay(r.date)})?`)) return;
    try {
      const res = await fetch(`/api/attendance/${r.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => null) as { ok?: boolean; error?: string };
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? "Erro ao excluir a frequência.");
        return;
      }
      loadRecords();
    } catch {
      setError("Não foi possível excluir a frequência.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Frequência</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Registro e acompanhamento da frequência dos alunos.
      </p>

      <div className="mt-6 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="class-filter" className="mb-1 block text-sm font-medium">
            Turma
          </label>
          <Select id="class-filter" value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">Todas as turmas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="bimester-filter" className="mb-1 block text-sm font-medium">
            Bimestre
          </label>
          <Select
            id="bimester-filter"
            value={bimesterId}
            onChange={(e) => setBimesterId(e.target.value)}
          >
            <option value="">Todos os bimestres</option>
            {bimesters.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name} ({b.academicYear.code})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="attendance-search" className="mb-1 block text-sm font-medium">
            Buscar aluno
          </label>
          <Input
            id="attendance-search"
            type="text"
            placeholder="Nome ou e-mail"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Button variant="primary" onClick={openCreate}>
          Novo registro
        </Button>
        <a
          href={exportUrl}
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
        >
          Exportar (xlsx)
        </a>
      </div>

      <Card className="mt-6">
        <CardTitle>Status de frequência</CardTitle>
        <CardDescription>
          Situação por aluno: Regular (≥75%), Atenção (&lt;75%), Crítico (&lt;50%).
        </CardDescription>

        {loading ? (
          <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
        ) : error ? (
          <p className="mt-4 text-sm text-red-600">{error}</p>
        ) : status.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Nenhum registro encontrado.</p>
        ) : (
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Aluno</TableHeaderCell>
                  <TableHeaderCell>Presentes</TableHeaderCell>
                  <TableHeaderCell>Total</TableHeaderCell>
                  <TableHeaderCell>%</TableHeaderCell>
                  <TableHeaderCell>Situação</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {status.map((s) => (
                  <TableRow key={s.student.id}>
                    <TableCell>{s.student.name ?? "—"}</TableCell>
                    <TableCell>{s.presentDays}</TableCell>
                    <TableCell>{s.expectedDays}</TableCell>
                    <TableCell>{s.percent}%</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(s.status)}>{s.label}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card className="mt-6">
        <CardTitle>Registros de frequência</CardTitle>
        <CardDescription>Um registro por aluno, turma, bimestre e data.</CardDescription>

        {!loading && records.length === 0 && (
          <p className="mt-4 text-sm text-muted-foreground">Nenhum registro encontrado.</p>
        )}

        {!loading && records.length > 0 && (
          <div className="mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Aluno</TableHeaderCell>
                  <TableHeaderCell>Turma</TableHeaderCell>
                  <TableHeaderCell>Bimestre</TableHeaderCell>
                  <TableHeaderCell>Data</TableHeaderCell>
                  <TableHeaderCell>Presente</TableHeaderCell>
                  <TableHeaderCell>Ações</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.student.name ?? "—"}</TableCell>
                    <TableCell>{r.class.code}</TableCell>
                    <TableCell>{r.bimester.code}</TableCell>
                    <TableCell>{formatDay(r.date)}</TableCell>
                    <TableCell>
                      <Badge variant={r.present ? "success" : "danger"}>
                        {r.present ? "Sim" : "Não"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => openEdit(r)}>
                          Editar
                        </Button>
                        <Button variant="danger" className="px-2 py-1 text-xs" onClick={() => deleteAttendance(r)}>
                          Excluir
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {!loading && meta.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <Button
              variant="ghost"
              className="px-3 py-1 text-xs"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
            >
              Anterior
            </Button>
            <span className="text-sm text-muted-foreground">
              Página {meta.page} de {meta.totalPages} — {meta.total} registro(s)
            </span>
            <Button
              variant="ghost"
              className="px-3 py-1 text-xs"
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              disabled={page >= meta.totalPages}
            >
              Próxima
            </Button>
          </div>
        )}
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editRec ? "Editar frequência" : "Novo registro"}
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="att-student">Aluno</Label>
            {editRec ? (
              <p className="text-sm text-muted-foreground">{editRec.student.name ?? "—"}</p>
            ) : (
              <Select
                id="att-student"
                value={formStudentId}
                onChange={(e) => setFormStudentId(e.target.value)}
              >
                <option value="">Selecionar aluno</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name ?? s.email ?? s.id}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label htmlFor="att-class">Turma</Label>
            {editRec ? (
              <p className="text-sm text-muted-foreground">{editRec.class.code} — {editRec.class.name}</p>
            ) : (
              <Select
                id="att-class"
                value={formClassId}
                onChange={(e) => setFormClassId(e.target.value)}
              >
                <option value="">Selecionar turma</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label htmlFor="att-bimester">Bimestre</Label>
            {editRec ? (
              <p className="text-sm text-muted-foreground">{editRec.bimester.code} — {editRec.bimester.name}</p>
            ) : (
              <Select
                id="att-bimester"
                value={formBimesterId}
                onChange={(e) => setFormBimesterId(e.target.value)}
              >
                <option value="">Selecionar bimestre</option>
                {bimesters.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name} ({b.academicYear.code})
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label htmlFor="att-date">Data</Label>
            <Input
              id="att-date"
              type="date"
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="att-present">Presente</Label>
            <div className="flex items-center gap-2">
              <Checkbox
                id="att-present"
                checked={formPresent}
                onChange={(e) => setFormPresent(e.target.checked)}
              />
              <span className="text-sm text-muted-foreground">
                {formPresent ? "Presente" : "Ausente"}
              </span>
            </div>
          </div>

          {dialogError && <p className="text-sm text-red-600">{dialogError}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={saveAttendance} disabled={saving}>
              {saving ? "Salvando…" : editRec ? "Salvar" : "Adicionar"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

export default AttendancePanel;
