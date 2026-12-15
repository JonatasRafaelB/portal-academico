// Audit log panel for the admin console (read-only compliance view).
// Visible only to administrators: the audit trail records every write in
// the system, which is the most sensitive data under LGPD.
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import {
  PanelHeader,
  ActionError,
  ActionMessage,
  FormField,
  api,
  formatDate,
  PaginationMeta,
} from "./common";

interface AuditEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  userId: string;
  user: { id: string; name: string; email: string } | null;
  payload: unknown;
  createdAt: string;
}

const ENTITY_TYPES: { value: string; label: string }[] = [
  { value: "GradeEntry", label: "Notas" },
  { value: "Attendance", label: "Frequência" },
  { value: "User", label: "Usuários" },
  { value: "Assessment", label: "Avaliações" },
  { value: "AcademicYear", label: "Anos letivos" },
  { value: "Bimester", label: "Bimestres" },
  { value: "Class", label: "Turmas" },
  { value: "Subject", label: "Disciplinas" },
  { value: "TeacherAssignment", label: "Atribuições" },
  { value: "ClassEnrollment", label: "Matrículas" },
  { value: "SchoolConfig", label: "Configurações" },
];

function entityLabel(entityType: string): string {
  return ENTITY_TYPES.find((t) => t.value === entityType)?.label ?? entityType;
}

// Items per page for the audit log list.
const PAGE_SIZE = 50;

function actionVariant(action: string): "success" | "warning" | "danger" | "neutral" {
  if (action === "CREATE") return "success";
  if (action === "UPDATE") return "warning";
  if (action === "DELETE") return "danger";
  return "neutral";
}

export function AuditLogPanel() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, pageSize: PAGE_SIZE, totalPages: 0 });
  const [expanded, setExpanded] = useState<AuditEntry | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filter) params.set("entityType", filter);
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    api<AuditEntry>("/api/audit-logs?" + params.toString())
      .then((res) => {
        setEntries(res.data);
        if (res.meta) setMeta(res.meta);
        setMessage(null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [filter, page]);

  return (
    <div>
      <PanelHeader
        title="Registro de auditoria"
        description="Histórico de todas as alterações no sistema (LGPD). Visão de somente leitura."
      >
        <FormField label="Entidade">
          <Select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas as entidades</option>
            {ENTITY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </FormField>
      </PanelHeader>

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : entries.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhum registro de auditoria encontrado.</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Quando</TableHeaderCell>
              <TableHeaderCell>Entidade</TableHeaderCell>
              <TableHeaderCell>ID</TableHeaderCell>
              <TableHeaderCell>Ação</TableHeaderCell>
              <TableHeaderCell>Usuário</TableHeaderCell>
              <TableHeaderCell>Payload</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => (
              <TableRow key={e.id}>
                <TableCell>{formatDate(e.createdAt)}</TableCell>
                <TableCell>{entityLabel(e.entityType)}</TableCell>
                <TableCell>{e.entityId}</TableCell>
                <TableCell>
                  <Badge variant={actionVariant(e.action)}>{e.action}</Badge>
                </TableCell>
                <TableCell>{e.user?.email ?? "—"}</TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    className="text-left"
                    onClick={() => setExpanded(e)}
                  >
                    {JSON.stringify(e.payload).slice(0, 80)}
                    {JSON.stringify(e.payload).length > 80 ? "…" : ""}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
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
          <p className="text-sm text-muted-foreground">
            Página {meta.page} de {meta.totalPages} — {meta.total} registro(s)
          </p>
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

      <Dialog
        open={expanded !== null}
        onOpenChange={(open) => setExpanded(open ? expanded : null)}
        title="Payload"
      >
        <pre className="overflow-x-auto rounded-md border border-border bg-muted/50 p-3 text-xs">
          {expanded ? JSON.stringify(expanded.payload, null, 2) : ""}
        </pre>
      </Dialog>
    </div>
  );
}
