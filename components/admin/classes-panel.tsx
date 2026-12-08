// Classes panel for the admin console (CRUD).
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import {
  PanelHeader,
  ConfirmDialog,
  ActionError,
  ActionMessage,
  FormField,
  DialogFooter,
  api,
} from "./common";

interface AcademicYear {
  id: string;
  code: string;
}

interface ClassRow {
  id: string;
  code: string;
  name: string;
  academicYearId: string;
  academicYear: { id: string; code: string };
}

interface Enrollment {
  classId: string;
}

interface Assignment {
  id: string;
  teacherId: string;
  teacher: { id: string; name: string; email: string };
  classId: string;
  "class": { id: string; code: string; name: string };
  subjectId: string | null;
  subject: { id: string; name: string } | null;
}

interface ClassForm {
  code: string;
  name: string;
  academicYearId: string;
}

const emptyForm: ClassForm = { code: "", name: "", academicYearId: "" };

export function ClassesPanel() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedClass, setSelectedClass] = useState<ClassRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [form, setForm] = useState<ClassForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<ClassRow | null>(null);

  useEffect(() => {
    Promise.all([
      api<ClassRow>("/api/classes"),
      api<AcademicYear>("/api/academic-years"),
      api<Enrollment>("/api/enrollments"),
      api<Assignment>("/api/teacher-assignments"),
    ])
      .then(([c, y, e, a]) => {
        setClasses(c.data);
        setYears(y.data);
        setEnrollments(e.data);
        setAssignments(a.data);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const studentsPerClass = (): Record<string, number> => {
    const counts: Record<string, number> = {};
    for (const e of enrollments) counts[e.classId] = (counts[e.classId] ?? 0) + 1;
    return counts;
  };

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(cls: ClassRow) {
    setEditing(cls);
    setForm({ code: cls.code, name: cls.name, academicYearId: cls.academicYearId });
    setDialogOpen(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (editing) {
        // The academic year is immutable on edit.
        await api("/api/classes/" + editing.id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: form.code, name: form.name }),
        });
        setMessage("Turma atualizada.");
      } else {
        await api("/api/classes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        setMessage("Turma criada.");
      }
      setDialogOpen(false);
      setEditing(null);
      setForm(emptyForm);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteClass() {
    if (!toDelete) return;
    try {
      await api("/api/classes/" + toDelete.id, { method: "DELETE" });
      setMessage("Turma excluída.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
      setConfirmOpen(false);
    }
  }

  function reload() {
    Promise.all([
      api<ClassRow>("/api/classes"),
      api<Enrollment>("/api/enrollments"),
      api<Assignment>("/api/teacher-assignments"),
    ])
      .then(([c, e, a]) => {
        setClasses(c.data);
        setEnrollments(e.data);
        setAssignments(a.data);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  const counts = studentsPerClass();
  const selectedAssignments = selectedClass
    ? assignments.filter((a) => a.classId === selectedClass.id)
    : [];

  return (
    <div>
      <PanelHeader
        title="Turmas"
        description="Turmas pertencem a um ano letivo e contêm professores, alunos, avaliações e frequência."
      >
        <Button onClick={openCreate}>Nova turma</Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : selectedClass ? (
        <div className="mt-4">
          <Button variant="outline" className="px-3" onClick={() => setSelectedClass(null)}>
            ← Voltar
          </Button>
          <h3 className="mt-3 text-lg font-semibold">{selectedClass.code}</h3>
          <p className="text-sm text-muted-foreground">{selectedClass.name}</p>

          <h3 className="mt-6 text-base font-medium">Disciplinas e professores</h3>
          {selectedAssignments.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nenhuma disciplina atribuída a esta turma.</p>
          ) : (
            <Table className="mt-2">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Disciplina</TableHeaderCell>
                  <TableHeaderCell>Professor</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedAssignments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{a.subject?.name ?? "Sem disciplina"}</TableCell>
                    <TableCell>
                      {a.teacher.name}
                      <span className="block text-xs text-muted-foreground">{a.teacher.email}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      ) : classes.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhuma turma encontrada.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Código</TableHeaderCell>
              <TableHeaderCell>Nome</TableHeaderCell>
              <TableHeaderCell>Ano</TableHeaderCell>
              <TableHeaderCell>Alunos</TableHeaderCell>
              <TableHeaderCell>Ações</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {classes.map((cls) => (
              <TableRow key={cls.id}>
                <TableCell>{cls.code}</TableCell>
                <TableCell>{cls.name}</TableCell>
                <TableCell>{cls.academicYear.code}</TableCell>
                <TableCell>{counts[cls.id] ?? 0}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" className="px-3" onClick={() => setSelectedClass(cls)}>
                      Detalhes
                    </Button>
                    <Button variant="outline" className="px-3" onClick={() => openEdit(cls)}>
                      Editar
                    </Button>
                    <Button
                      variant="danger"
                      className="px-3"
                      onClick={() => {
                        setToDelete(cls);
                        setConfirmOpen(true);
                      }}
                    >
                      Excluir
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title={editing ? "Editar turma" : "Nova turma"}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Código">
              <Input
                value={form.code}
                placeholder="ex.: 1A"
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </FormField>
            <FormField label="Nome">
              <Input
                value={form.name}
                placeholder="ex.: Matemática 1"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Ano letivo">
            <Select
              value={form.academicYearId}
              onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}
              disabled={editing !== null}
            >
              <option value="">Selecione o ano letivo</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.code}
                </option>
              ))}
            </Select>
          </FormField>
          {editing !== null && (
            <p className="text-xs text-muted-foreground">
              O ano letivo não pode ser alterado após a criação.
            </p>
          )}
        </div>
        <DialogFooter onCancel={() => setDialogOpen(false)} onSave={save} saving={saving} />
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir turma"
        message={
          toDelete
            ? `Excluir a turma "${toDelete.code}" (${toDelete.name})? Só é possível se não houver professores, alunos, avaliações ou frequência associados.`
            : ""
        }
        onConfirm={deleteClass}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
