// Bimesters panel for the admin console (CRUD).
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
  formatDate,
} from "./common";

interface AcademicYear {
  id: string;
  code: string;
}

interface Bimester {
  id: string;
  code: string;
  name: string;
  academicYearId: string;
  startAt: string;
  endAt: string;
  academicYear: { id: string; code: string };
}

interface BimesterForm {
  code: string;
  name: string;
  academicYearId: string;
  startAt: string;
  endAt: string;
}

const emptyForm: BimesterForm = { code: "", name: "", academicYearId: "", startAt: "", endAt: "" };

export function BimestersPanel() {
  const [bimesters, setBimesters] = useState<Bimester[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Bimester | null>(null);
  const [form, setForm] = useState<BimesterForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Bimester | null>(null);

  useEffect(() => {
    Promise.all([
      api<Bimester>("/api/bimesters"),
      api<AcademicYear>("/api/academic-years"),
    ])
      .then(([b, y]) => {
        setBimesters(b.data);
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

  function openEdit(bimester: Bimester) {
    setEditing(bimester);
    setForm({
      code: bimester.code,
      name: bimester.name,
      academicYearId: bimester.academicYearId,
      startAt: bimester.startAt.slice(0, 10),
      endAt: bimester.endAt.slice(0, 10),
    });
    setDialogOpen(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (editing) {
        // The academic year is immutable on edit.
        await api("/api/bimesters/" + editing.id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: form.code,
            name: form.name,
            startAt: form.startAt,
            endAt: form.endAt,
          }),
        });
        setMessage("Bimestre atualizado.");
      } else {
        await api("/api/bimesters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        setMessage("Bimestre criado.");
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

  async function deleteBimester() {
    if (!toDelete) return;
    try {
      await api("/api/bimesters/" + toDelete.id, { method: "DELETE" });
      setMessage("Bimestre excluído.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
      setConfirmOpen(false);
    }
  }

  function reload() {
    api<Bimester>("/api/bimesters")
      .then((res) => setBimesters(res.data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  return (
    <div>
      <PanelHeader
        title="Bimestres"
        description="Bimestres pertencem a um ano letivo e contêm avaliações e frequência."
      >
        <Button onClick={openCreate}>Novo bimestre</Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : bimesters.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhum bimestre encontrado.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Código</TableHeaderCell>
              <TableHeaderCell>Nome</TableHeaderCell>
              <TableHeaderCell>Ano</TableHeaderCell>
              <TableHeaderCell>Início</TableHeaderCell>
              <TableHeaderCell>Fim</TableHeaderCell>
              <TableHeaderCell>Ações</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bimesters.map((b) => (
              <TableRow key={b.id}>
                <TableCell>{b.code}</TableCell>
                <TableCell>{b.name}</TableCell>
                <TableCell>{b.academicYear.code}</TableCell>
                <TableCell>{formatDate(b.startAt)}</TableCell>
                <TableCell>{formatDate(b.endAt)}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" className="px-3" onClick={() => openEdit(b)}>
                      Editar
                    </Button>
                    <Button
                      variant="danger"
                      className="px-3"
                      onClick={() => {
                        setToDelete(b);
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title={editing ? "Editar bimestre" : "Novo bimestre"}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Código">
              <Input
                value={form.code}
                placeholder="ex.: 1"
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </FormField>
            <FormField label="Nome">
              <Input
                value={form.name}
                placeholder="ex.: Primeiro bimestre"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Ano letivo">
            <Select value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}>
              <option value="">Selecione o ano letivo</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.code}
                </option>
              ))}
            </Select>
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
        </div>
        <DialogFooter onCancel={() => setDialogOpen(false)} onSave={save} saving={saving} />
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir bimestre"
        message={
          toDelete
            ? `Excluir o bimestre "${toDelete.code}" (${toDelete.name})? Só é possível se não houver avaliações ou registros de frequência associados.`
            : ""
        }
        onConfirm={deleteBimester}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
