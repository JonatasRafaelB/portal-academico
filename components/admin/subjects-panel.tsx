// Subjects panel for the admin console (CRUD).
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

interface Subject {
  id: string;
  name: string;
  academicYearId: string;
  academicYear: { id: string; code: string };
}

interface SubjectForm {
  name: string;
  academicYearId: string;
}

const emptyForm: SubjectForm = { name: "", academicYearId: "" };

export function SubjectsPanel() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [form, setForm] = useState<SubjectForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Subject | null>(null);

  useEffect(() => {
    Promise.all([api<Subject>("/api/subjects"), api<AcademicYear>("/api/academic-years")])
      .then(([s, y]) => {
        setSubjects(s.data);
        setYears(y.data);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(subject: Subject) {
    setEditing(subject);
    setForm({ name: subject.name, academicYearId: subject.academicYearId });
    setDialogOpen(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (editing) {
        // Only the name is mutable.
        await api("/api/subjects/" + editing.id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: form.name }),
        });
        setMessage("Disciplina atualizada.");
      } else {
        await api("/api/subjects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        setMessage("Disciplina criada.");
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

  async function deleteSubject() {
    if (!toDelete) return;
    try {
      await api("/api/subjects/" + toDelete.id, { method: "DELETE" });
      setMessage("Disciplina excluída.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
      setConfirmOpen(false);
    }
  }

  function reload() {
    api<Subject>("/api/subjects")
      .then((res) => setSubjects(res.data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  return (
    <div>
      <PanelHeader
        title="Disciplinas"
        description="Disciplinas pertencem a um ano letivo e podem ser atribuídas a professores."
      >
        <Button onClick={openCreate}>Nova disciplina</Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : subjects.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhuma disciplina encontrada.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Nome</TableHeaderCell>
              <TableHeaderCell>Ano</TableHeaderCell>
              <TableHeaderCell>Ações</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {subjects.map((s) => (
              <TableRow key={s.id}>
                <TableCell>{s.name}</TableCell>
                <TableCell>{s.academicYear.code}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" className="px-3" onClick={() => openEdit(s)}>
                      Editar
                    </Button>
                    <Button
                      variant="danger"
                      className="px-3"
                      onClick={() => {
                        setToDelete(s);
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title={editing ? "Editar disciplina" : "Nova disciplina"}>
        <div className="space-y-3">
          <FormField label="Nome">
            <Input
              value={form.name}
              placeholder="ex.: Matemática"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </FormField>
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
        title="Excluir disciplina"
        message={
          toDelete
            ? `Excluir a disciplina "${toDelete.name}"? As atribuições de professores e avaliações associadas perderão a referência a essa disciplina.`
            : ""
        }
        onConfirm={deleteSubject}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
