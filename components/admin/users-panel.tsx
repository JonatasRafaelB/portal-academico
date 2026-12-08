// Users panel for the admin console (user management).
// Coordinators and administrators can create, edit and (soft) delete users.
"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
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

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isDeleted: boolean;
  createdAt: string;
}

interface UserForm {
  name: string;
  email: string;
  role: string;
  password: string;
}

const emptyForm: UserForm = { name: "", email: "", role: "USER", password: "" };

const ROLES = [
  { value: "USER", label: "Professor" },
  { value: "STUDENT", label: "Aluno" },
  { value: "COORDINATOR", label: "Coordenador" },
  { value: "ADMINISTRATOR", label: "Administrador" },
];

function roleLabel(role: string): string {
  return ROLES.find((r) => r.value === role)?.label ?? role;
}

function roleVariant(role: string): "success" | "warning" | "danger" | "neutral" {
  if (role === "ADMINISTRATOR") return "success";
  if (role === "COORDINATOR") return "warning";
  return "neutral";
}

const SORTS = [
  { value: "name", label: "Nome (A–Z)" },
  { value: "name-desc", label: "Nome (Z–A)" },
  { value: "role", label: "Papel (A–Z)" },
  { value: "role-desc", label: "Papel (Z–A)" },
  { value: "createdAt", label: "Mais recente" },
  { value: "createdAt-asc", label: "Mais antigo" },
];

export function UsersPanel() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("name");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toDelete, setToDelete] = useState<UserRow | null>(null);

  // Search by name / e-mail / role label, then sort (default: name A–Z).
  const visibleUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = users.filter((u) => {
      if (!q) return true;
      return (
        (u.name ?? "").toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        roleLabel(u.role).toLowerCase().includes(q)
      );
    });
    const dir = sort.endsWith("-desc") ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (sort === "name" || sort === "name-desc") {
        return (a.name ?? "").localeCompare(b.name ?? "") * dir;
      }
      if (sort === "role" || sort === "role-desc") {
        return a.role.localeCompare(b.role) * dir;
      }
      return (a.createdAt ?? "").localeCompare(b.createdAt ?? "") * dir;
    });
  }, [users, search, sort]);

  useEffect(() => {
    api<UserRow>("/api/users")
      .then((res) => setUsers(res.data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(user: UserRow) {
    setEditing(user);
    setForm({ name: user.name, email: user.email, role: user.role, password: "" });
    setDialogOpen(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (editing) {
        await api("/api/users/" + editing.id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            role: form.role,
            password: form.password || undefined,
          }),
        });
        setMessage("Usuário atualizado.");
      } else {
        await api("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        setMessage("Usuário criado.");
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

  async function deleteUser() {
    if (!toDelete) return;
    try {
      await api("/api/users/" + toDelete.id, { method: "DELETE" });
      setMessage("Usuário excluído.");
      setConfirmOpen(false);
      setToDelete(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
      setConfirmOpen(false);
    }
  }

  function reload() {
    api<UserRow>("/api/users")
      .then((res) => setUsers(res.data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  return (
    <div>
      <PanelHeader
        title="Usuários"
        description="Gerencie professores, alunos e administrativos. A exclusão é lógica: o usuário fica fora do login, mas os registros históricos permanecem."
      >
        <Button onClick={openCreate}>Novo usuário</Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div>
          <div className="mt-4 flex flex-wrap gap-3">
            <div className="flex-1 min-w-[220px]">
              <Input
                value={search}
                placeholder="Pesquisar por nome ou papel…"
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex-1 min-w-[180px]">
              <Select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {visibleUsers.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Nenhum usuário encontrado.</p>
          ) : (
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Nome</TableHeaderCell>
                  <TableHeaderCell>E-mail</TableHeaderCell>
                  <TableHeaderCell>Papel</TableHeaderCell>
                  <TableHeaderCell>Registro</TableHeaderCell>
                  <TableHeaderCell>Criado em</TableHeaderCell>
                  <TableHeaderCell>Ações</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleUsers.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>{u.name}</TableCell>
                    <TableCell>{u.email}</TableCell>
                    <TableCell>
                      <Badge variant={roleVariant(u.role)}>{roleLabel(u.role)}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={u.isDeleted ? "danger" : "success"}>
                        {u.isDeleted ? "Excluído" : "Ativo"}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatDate(u.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button variant="outline" className="px-3" onClick={() => openEdit(u)}>
                          Editar
                        </Button>
                        <Button
                          variant="danger"
                          className="px-3"
                          onClick={() => {
                            setToDelete(u);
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
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? "Editar usuário" : "Novo usuário"}
      >
        <div className="space-y-3">
          <FormField label="Nome">
            <Input
              value={form.name}
              placeholder="ex.: Maria Silva"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </FormField>
          <FormField label="E-mail">
            <Input
              value={form.email}
              placeholder="ex.: maria@escola.com"
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </FormField>
          <FormField label="Papel">
            <Select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField
            label="Senha"
            hint={editing ? "Deixe em branco para manter a senha atual." : "Mínimo de 6 caracteres."}
          >
            <Input
              type="password"
              value={form.password}
              placeholder="Senha"
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </FormField>
        </div>
        <DialogFooter onCancel={() => setDialogOpen(false)} onSave={save} saving={saving} />
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir usuário"
        message={
          toDelete
            ? `Excluir o usuário "${toDelete.name}" (${toDelete.email})? A exclusão é lógica: o usuário não poderá mais entrar, mas matrículas, notas e frequências associadas permanecem.`
            : ""
        }
        onConfirm={deleteUser}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
