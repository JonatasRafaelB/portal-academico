// Enrollments panel for the admin console (create/delete).
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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

interface StudentRow {
  id: string;
  name: string;
  email: string;
}

interface ClassRow {
  id: string;
  code: string;
  name: string;
}

interface Enrollment {
  id: string;
  studentId: string;
  student: { id: string; name: string; email: string; role: string };
  classId: string;
  "class": { id: string; code: string; name: string };
}

interface EnrollmentForm {
  studentId: string;
  classId: string;
}

const emptyForm: EnrollmentForm = { studentId: "", classId: "" };

export function EnrollmentsPanel() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<EnrollmentForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Enrollment | null>(null);

  useEffect(() => {
    Promise.all([
      api<Enrollment>("/api/enrollments"),
      api<StudentRow>("/api/students"),
      api<ClassRow>("/api/classes"),
    ])
      .then(([e, s, c]) => {
        setEnrollments(e.data);
        setStudents(s.data);
        setClasses(c.data);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setForm(emptyForm);
    setDialogOpen(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await api("/api/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setMessage("Matrícula criada.");
      setDialogOpen(false);
      setForm(emptyForm);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteEnrollment() {
    if (!toDelete) return;
    try {
      await api("/api/enrollments/" + toDelete.id, { method: "DELETE" });
      setMessage("Matrícula excluída.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
      setConfirmOpen(false);
    }
  }

  function reload() {
    Promise.all([api<Enrollment>("/api/enrollments"), api<StudentRow>("/api/students")])
      .then(([e, s]) => {
        setEnrollments(e.data);
        setStudents(s.data);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  return (
    <div>
      <PanelHeader
        title="Matrículas"
        description="Matricule alunos nas turmas."
      >
        <Button onClick={openCreate}>Nova matrícula</Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : enrollments.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhuma matrícula encontrada.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Aluno</TableHeaderCell>
              <TableHeaderCell>Turma</TableHeaderCell>
              <TableHeaderCell>Ações</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {enrollments.map((e) => (
              <TableRow key={e.id}>
                <TableCell>
                  {e.student.name}
                  <span className="block text-xs text-muted-foreground">{e.student.email}</span>
                </TableCell>
                <TableCell>
                  {e["class"].code}
                  <span className="block text-xs text-muted-foreground">{e["class"].name}</span>
                </TableCell>
                <TableCell>
                  <Button
                    variant="danger"
                    className="px-3"
                    onClick={() => {
                      setToDelete(e);
                      setConfirmOpen(true);
                    }}
                  >
                    Excluir
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title="Nova matrícula">
        <div className="space-y-3">
          <FormField label="Aluno">
            <Select
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
            >
              <option value="">Selecione o aluno</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.email}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Turma">
            <Select
              value={form.classId}
              onChange={(e) => setForm({ ...form, classId: e.target.value })}
            >
              <option value="">Selecione a turma</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <DialogFooter onCancel={() => setDialogOpen(false)} onSave={save} saving={saving} submitLabel="Matricular" />
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir matrícula"
        message={
          toDelete
            ? `Desmatricular ${toDelete.student.name} da turma ${toDelete["class"].code}?`
            : ""
        }
        onConfirm={deleteEnrollment}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
