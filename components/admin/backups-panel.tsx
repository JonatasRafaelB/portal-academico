// Backup panel for the admin console (database backup / restore).
// Visible only to administrators: backups contain the entire database
// (including student data), and a restore is a destructive operation.
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";
import {
  PanelHeader,
  ConfirmDialog,
  ActionError,
  ActionMessage,
  api,
  formatDate,
} from "./common";

interface BackupRow {
  name: string;
  size: number;
  sizeHuman: string;
  date: string;
}

export function BackupsPanel() {
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [target, setTarget] = useState<BackupRow | null>(null);
  const [confirmAction, setConfirmAction] = useState<"restore" | "delete" | null>(null);

  // The create button is disabled while any operation is in flight so two
  // backups/restores can't run at the same time.
  const busy = creating || restoring;

  function load() {
    api<BackupRow>("/api/backups")
      .then((res) => {
        setBackups(res.data);
        setMessage(null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function createBackup() {
    setCreating(true);
    setError(null);
    setMessage(null);
    try {
      await api("/api/backups", { method: "POST" });
      setMessage("Backup criado.");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirm() {
    if (!target || !confirmAction) return;

    if (confirmAction === "restore") {
      setRestoring(true);
      setError(null);
      setMessage(null);
      try {
        await api("/api/backups/" + target.name, { method: "POST" });
        setMessage(`Banco restaurado a partir de ${target.name}.`);
        load();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setRestoring(false);
      }
    } else {
      try {
        await api("/api/backups/" + target.name, { method: "DELETE" });
        setMessage(`Backup ${target.name} excluído.`);
        load();
      } catch (e) {
        setError((e as Error).message);
      }
    }

    setConfirmOpen(false);
    setTarget(null);
    setConfirmAction(null);
  }

  function openConfirm(b: BackupRow, action: "restore" | "delete") {
    setTarget(b);
    setConfirmAction(action);
    setConfirmOpen(true);
  }

  return (
    <div>
      <PanelHeader
        title="Backups"
        description="Mantenha cópias completas do banco de dados e restaure quando necessário. Uma backup diária é criada automaticamente; esta lista mostra todas."
      >
        <Button onClick={createBackup} disabled={busy}>
          {creating ? "Criando…" : "Criar backup"}
        </Button>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div>
          {backups.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Nenhum backup ainda. Clique em “Criar backup” para gerar o primeiro.
            </p>
          ) : (
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Data</TableHeaderCell>
                  <TableHeaderCell>Arquivo</TableHeaderCell>
                  <TableHeaderCell>Tamanho</TableHeaderCell>
                  <TableHeaderCell>Ações</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {backups.map((b) => (
                  <TableRow key={b.name}>
                    <TableCell>{formatDate(b.date)}</TableCell>
                    <TableCell>
                      <span className="font-mono text-xs break-words">{b.name}</span>
                    </TableCell>
                    <TableCell>{b.sizeHuman}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          className="px-3"
                          onClick={() => openConfirm(b, "restore")}
                          disabled={busy}
                        >
                          Restaurar
                        </Button>
                        <Button
                          variant="danger"
                          className="px-3"
                          onClick={() => openConfirm(b, "delete")}
                          disabled={busy}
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

      <ConfirmDialog
        open={confirmOpen}
        title={confirmAction === "restore" ? "Restaurar banco de dados" : "Excluir backup"}
        message={
          target
            ? confirmAction === "restore"
              ? `Restaurar o banco de dados a partir de "${target.name}"? Isso substitui todos os dados atuais pelos contidos na backup. O site pode ficar momentaneamente indisponível durante a restauração. Essa ação não pode ser desfeita.`
              : `Excluir o backup "${target.name}"? Essa ação não pode ser desfeita.`
            : ""
        }
        onConfirm={handleConfirm}
        onOpenChange={setConfirmOpen}
      />
    </div>
  );
}
