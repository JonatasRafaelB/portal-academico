// Shared helpers for the admin console panels: date formatting, a small fetch
// wrapper that surfaces server error messages, and a confirm dialog for
// destructive actions.
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/** Format an ISO date as dd/mm/yyyy (pt-BR). */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ListResponse<T> {
  ok: true;
  data: T[];
  meta?: PaginationMeta;
}

/**
 * Fetch a JSON API endpoint. Success responses are `{ ok: true, data }`;
 * failures throw an Error carrying the server's message (if any).
 */
export async function api<T>(url: string, options?: RequestInit): Promise<ListResponse<T>> {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => ({} as unknown as ListResponse<T>));
  if (!res.ok) {
    const error =
      (body as { error?: string })?.error ?? `Erro no servidor (status ${res.status})`;
    throw new Error(error);
  }
  return body as ListResponse<T>;
}

/** Simple confirm dialog for destructive actions. */
export function ConfirmDialog({
  open,
  title,
  message,
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}>
      <p className="text-sm text-muted-foreground">{message}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            onOpenChange(false);
            onConfirm();
          }}
        >
          Confirmar
        </Button>
      </div>
    </Dialog>
  );
}

/** Panel header: title, description and an optional action row. */
export function PanelHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </div>
  );
}

/** Small "status" toast shown after an action. */
export function ActionMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="status"
      className="mt-3 rounded-md border border-green-400 bg-green-50 px-3 py-2 text-sm text-green-700"
    >
      {message}
    </p>
  );
}

/** Simple inline alert for validation/server errors. */
export function ActionError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mt-3 rounded-md border border-red-400 bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {message}
    </p>
  );
}

/** Form field: label + input, compact. */
export function FormField({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Dialog footer with cancel/save buttons. */
export function DialogFooter({
  onCancel,
  onSave,
  saving = false,
  submitLabel = "Salvar",
}: {
  onCancel: () => void;
  onSave: () => void;
  saving?: boolean;
  submitLabel?: string;
}) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <Button variant="ghost" onClick={onCancel} disabled={saving}>
        Cancelar
      </Button>
      <Button onClick={onSave} disabled={saving}>
        {saving ? "Salvando…" : submitLabel}
      </Button>
    </div>
  );
}

/** Tabs for the admin console. */
export function Tabs({
  active,
  onChange,
  items,
}: {
  active: string;
  onChange: (id: string) => void;
  items: { id: string; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-md border border-border bg-muted/50 p-1">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            active === item.id
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
