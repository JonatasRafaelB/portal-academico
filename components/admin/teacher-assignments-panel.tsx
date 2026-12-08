// Teachers panel for the admin console.
// Lists all teachers (role USER). Clicking a teacher shows the classes they
// are assigned to (with their subject) and lets the admin assign the teacher
// to a class + subject, edit the subject or remove an assignment.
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

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isDeleted: boolean;
}

interface ClassRow {
  id: string;
  code: string;
  name: string;
  academicYear: { id: string; code: string };
}

interface SubjectRow {
  id: string;
  name: string;
  academicYearId: string;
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

interface AssignForm {
  classId: string;
  subjectId: string;
}

const emptyForm: AssignForm = { classId: "", subjectId: "" };

export function TeacherAssignmentsPanel() {
  const [teachers, setTeachers] = useState<UserRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<AssignForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Assignment | null>(null);
  const [editSubject, setEditSubject] = useState<Assignment | null>(null);
  const [subjectId, setSubjectId] = useState("");

  useEffect(() => {
    Promise.all([
      api<UserRow>("/api/users"),
      api<ClassRow>("/api/classes"),
      api<SubjectRow>("/api/subjects"),
      api<Assignment>("/api/teacher-assignments"),
    ])
      .then(([u, c, s, a]) => {
        setTeachers(u.data.filter((x) => x.role === "USER" && !x.isDeleted));
        setClasses(c.data);
        setSubjects(s.data);
        setAssignments(a.data);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const selected = selectedId ? teachers.find((t) => t.id === selectedId) ?? null : null;
  const selectedAssignments = assignments.filter((a) => a.teacherId === selectedId);

  // Subjects allowed in the assignment form: those of the same academic year
  // as the selected class (fall back to all subjects when no class is picked).
  const selectedClass = form.classId ? classes.find((c) => c.id === form.classId) : undefined;
  const classSubjects = selectedClass
    ? subjects.filter((s) => s.academicYearId === selectedClass.academicYear.id)
    : subjects;

  function saveAssignment() {
    if (!selectedId || !form.classId) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    (async () => {
      try {
        await api("/api/teacher-assignments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teacherId: selectedId,
            classId: form.classId,
            subjectId: form.subjectId === "" ? undefined : form.subjectId,
          }),
        });
        setMessage("Professor atribuído à turma.");
        setForm(emptyForm);
        reload();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setSaving(false);
      }
    })();
  }

  function openEditSubject(a: Assignment) {
    setEditSubject(a);
    setSubjectId(a.subjectId ?? "");
  }

  function saveSubject() {
    if (!editSubject) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    (async () => {
      try {
        await api("/api/teacher-assignments/" + editSubject.id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subjectId: subjectId === "" ? null : subjectId }),
        });
        setMessage("Disciplina atualizada.");
        setEditSubject(null);
        reload();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setSaving(false);
      }
    })();
  }

  async function deleteAssignment() {
    if (!toDelete) return;
    try {
      await api("/api/teacher-assignments/" + toDelete.id, { method: "DELETE" });
      setMessage("Atribuição excluída.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function reload() {
    api<Assignment>("/api/teacher-assignments")
      .then((res) => setAssignments(res.data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  return (
    <div>
      <PanelHeader
        title="Professores"
        description="Liste os professores e atribua-os a turmas, vinculando uma disciplina."
      />

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : selected ? (
        <div className="mt-4">
          <Button variant="outline" className="px-3" onClick={() => setSelectedId(null)}>
            ← Voltar
          </Button>
          <h3 className="mt-3 text-lg font-semibold">{selected.name}</h3>
          <p className="text-sm text-muted-foreground">{selected.email}</p>

          <h3 className="mt-6 text-base font-medium">Turmas atribuídas</h3>
          {selectedAssignments.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nenhuma turma atribuída ainda.</p>
          ) : (
            <Table className="mt-2">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Turma</TableHeaderCell>
                  <TableHeaderCell>Disciplina</TableHeaderCell>
                  <TableHeaderCell>Ações</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedAssignments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      {a["class"].code}
                      <span className="block text-xs text-muted-foreground">{a["class"].name}</span>
                    </TableCell>
                    <TableCell>{a.subject?.name ?? "—"}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button variant="outline" className="px-3" onClick={() => openEditSubject(a)}>
                          Disciplina
                        </Button>
                        <Button
                          variant="danger"
                          className="px-3"
                          onClick={() => {
                            setToDelete(a);
                            setConfirmOpen(true);
                          }}
                        >
                          Remover
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <h3 className="mt-6 text-base font-medium">Atribuir turma</h3>
          <div className="mt-2 flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[200px]">
              <FormField label="Turma">
                <Select
                  value={form.classId}
                  onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value, subjectId: "" }))}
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
            <div className="flex-1 min-w-[200px]">
              <FormField
                label="Disciplina"
                hint="Opcional. A disciplina precisa pertencer ao mesmo ano letivo da turma."
              >
                <Select
                  value={form.subjectId}
                  onChange={(e) => setForm((f) => ({ ...f, subjectId: e.target.value }))}
                >
                  <option value="">Sem disciplina</option>
                  {classSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <Button onClick={saveAssignment} disabled={!form.classId || saving}>
              {saving ? "Atribuindo…" : "Atribuir"}
            </Button>
          </div>
        </div>
      ) : teachers.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhum professor encontrado.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Professor</TableHeaderCell>
              <TableHeaderCell>Turmas</TableHeaderCell>
              <TableHeaderCell>Ações</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teachers.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  {t.name}
                  <span className="block text-xs text-muted-foreground">{t.email}</span>
                </TableCell>
                <TableCell>{assignments.filter((a) => a.teacherId === t.id).length}</TableCell>
                <TableCell>
                  <Button variant="outline" className="px-3" onClick={() => setSelectedId(t.id)}>
                    Detalhes
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog
        open={editSubject !== null}
        onOpenChange={(open) => {
          if (!open) setEditSubject(null);
        }}
        title="Editar disciplina"
      >
        <div className="space-y-3">
          {editSubject && (
            <p className="text-sm text-muted-foreground">
              Professor: {editSubject.teacher.name}
              <span className="block text-xs text-muted-foreground">{editSubject.teacher.email}</span>
              Turma: {editSubject["class"].code} ({editSubject["class"].name})
            </p>
          )}
          <FormField label="Disciplina">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Sem disciplina</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <DialogFooter onCancel={() => setEditSubject(null)} onSave={saveSubject} saving={saving} />
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Remover atribuição"
        message={
          toDelete
            ? `Remover ${toDelete.teacher.name} da turma ${toDelete["class"].code}?`
            : ""
        }
        onConfirm={deleteAssignment}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
