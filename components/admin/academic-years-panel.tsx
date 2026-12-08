// Academic years panel for the admin console (CRUD).
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import {
  PanelHeader,
  ConfirmDialog,
  ActionError,
  ActionMessage,
  FormField,
  DialogFooter,
  api,
  formatDate,
} from "./common";

interface AcademicYear {
  id: string;
  code: string;
  name: string;
  startAt: string;
  endAt: string;
  isActive: boolean;
}

interface YearForm {
  code: string;
  name: string;
  startAt: string;
  endAt: string;
  isActive: boolean;
}

const emptyForm: YearForm = { code: "", name: "", startAt: "", endAt: "", isActive: true };

export function AcademicYearsPanel() {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicYear | null>(null);
  const [form, setForm] = useState<YearForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<AcademicYear | null>(null);

  useEffect(() => {
    api<AcademicYear>("/api/academic-years")
      .then((res) => setYears(res.data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(year: AcademicYear) {
    setEditing(year);
    setForm({ ...year, isActive: year.isActive });
    setDialogOpen(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (editing) {
        await api("/api/academic-years/" + editing.id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        setMessage("Ano letivo atualizado.");
      } else {
        await api("/api/academic-years", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        setMessage("Ano letivo criado.");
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

  async function deleteYear() {
    if (!toDelete) return;
    try {
      await api("/api/academic-years/" + toDelete.id, { method: "DELETE" });
      setMessage("Ano letivo excluído.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
      setConfirmOpen(false);
    }
  }

  function reload() {
    api<AcademicYear>("/api/academic-years")
      .then((res) => setYears(res.data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  return (
    <div>
      <PanelHeader
        title="Anos letivos"
        description="Anos letivos contêm bimestres, turmas e disciplinas."
      >
        <Button onClick={openCreate}>Novo ano letivo</Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : years.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhum ano letivo encontrado.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Código</TableHeaderCell>
              <TableHeaderCell>Nome</TableHeaderCell>
              <TableHeaderCell>Início</TableHeaderCell>
              <TableHeaderCell>Fim</TableHeaderCell>
              <TableHeaderCell>Ativo</TableHeaderCell>
              <TableHeaderCell>Ações</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {years.map((y) => (
              <TableRow key={y.id}>
                <TableCell>{y.code}</TableCell>
                <TableCell>{y.name}</TableCell>
                <TableCell>{formatDate(y.startAt)}</TableCell>
                <TableCell>{formatDate(y.endAt)}</TableCell>
                <TableCell>
                  <Badge variant={y.isActive ? "success" : "neutral"}>
                    {y.isActive ? "Ativo" : "Inativo"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" className="px-3" onClick={() => openEdit(y)}>
                      Editar
                    </Button>
                    <Button
                      variant="danger"
                      className="px-3"
                      onClick={() => {
                        setToDelete(y);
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title={editing ? "Editar ano letivo" : "Novo ano letivo"}>
        <div className="space-y-3">
          <FormField label="Código">
            <Input
              value={form.code}
              placeholder="ex.: 2026-2027"
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </FormField>
          <FormField label="Nome">
            <Input
              value={form.name}
              placeholder="ex.: Ano Letivo 2026-2027"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Data de início">
              <Input
                type="date"
                value={form.startAt}
                onChange={(e) => setForm({ ...form, startAt: e.target.value })}
              />
            </FormField>
            <FormField label="Data de fim">
              <Input
                type="date"
                value={form.endAt}
                onChange={(e) => setForm({ ...form, endAt: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Ano ativo">
            <Checkbox
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
          </FormField>
        </div>
        <DialogFooter onCancel={() => setDialogOpen(false)} onSave={save} saving={saving} />
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir ano letivo"
        message={
          toDelete
            ? `Excluir o ano letivo "${toDelete.code}" (${toDelete.name})? Bimestres, turmas e disciplinas associados impedem a exclusão.`
            : ""
        }
        onConfirm={deleteYear}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
