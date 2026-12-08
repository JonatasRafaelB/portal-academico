// Upgrade panel — upload a zip with a new full version of the project and apply
// it (validate, extract, rebuild and restart). Accessible only to administrators
// (the page guards the role).
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PanelHeader, ActionError, ActionMessage } from "./common";
import { APP_VERSION } from "@/lib/version";

interface UpgradeResult {
  currentVersion: string;
  newVersion: string;
  releaseFile: string;
  restart: boolean;
}

export function UpgradePanel() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UpgradeResult | null>(null);
  const [releases, setReleases] = useState<string[]>([]);

  // Load the list of previously applied releases (informational).
  useEffect(() => {
    fetch("/api/upgrade")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (body?.ok) setReleases(body.data.releases ?? []);
      })
      .catch(() => {});
  }, []);

  async function handleUpgrade() {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upgrade", { method: "POST", body: formData });
      const body = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error(body.error ?? `Erro no servidor (status ${res.status})`);
      }
      setResult(body.data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <PanelHeader
        title="Atualizar sistema"
        description="Envie um zip com uma nova versão completa do projeto. O servidor valida o arquivo, aplica os novos códigos e reinicia com a nova versão."
      />

      {error && <ActionError message={error} />}

      <div className="mt-4 rounded-md border border-border p-4">
        <p className="text-sm text-muted-foreground">
          Versão atual: <strong className="text-foreground">{APP_VERSION}</strong>
        </p>

        <label className="mt-4 block text-sm font-medium" htmlFor="upgrade-file">
          Arquivo zip do projeto
        </label>
        <input
          id="upgrade-file"
          type="file"
          accept=".zip,application/zip"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="mt-1"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          O zip deve conter o projeto inteiro (com package.json, app/ e prisma/). As
          pastas node_modules, .next e os arquivos .env são preservados automaticamente.
        </p>

        <div className="mt-5">
          <Button
            onClick={handleUpgrade}
            disabled={!file || loading}
            variant="danger"
          >
            {loading ? "Atualizando…" : "Atualizar sistema"}
          </Button>
        </div>
      </div>

      {result && (
        <div className="mt-4 rounded-md border border-green-400 bg-green-50 p-4">
          <h3 className="text-sm font-semibold text-green-700">Atualização aplicada</h3>
          <ul className="mt-2 space-y-1 text-sm text-green-700">
            <li>Versão anterior: <strong>{result.currentVersion}</strong></li>
            <li>Versão nova: <strong>{result.newVersion}</strong></li>
            <li>
              Release salvo: <code className="text-xs">{result.releaseFile}</code>
            </li>
          </ul>
          {result.restart && (
            <p className="mt-2 text-sm text-green-700">
              O servidor está reiniciando com a nova versão. Aguarde alguns segundos e
              recarregue a página.
            </p>
          )}
        </div>
      )}

      {result && <ActionMessage message="A atualização foi aplicada com sucesso." />}

      {releases.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Releases aplicados</h3>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {releases.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
