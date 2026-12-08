// Import panel — upload a SigEduc ".xlsx" report and populate the school data
// (classes, subjects, teachers, students and bimester grades). Accessible only
// to coordinators/administrators (the page guards the role).
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PanelHeader, ActionError, ActionMessage } from "./common";

interface ImportTotals {
  dataRows: number;
  classes: number;
  subjects: number;
  teachers: number;
  students: number;
  teacherAssignments: number;
  enrollments: number;
  classSubjects: number;
  grades: number;
}

export function ImportPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ overwritten: boolean; totals: ImportTotals } | null>(null);

  async function handleImport() {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (overwrite) formData.append("overwrite", "1");
      const res = await fetch("/api/import", { method: "POST", body: formData });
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

  const totals = result?.totals;

  return (
    <div>
      <PanelHeader
        title="Importação (SigEduc)"
        description="Importe um relatório SigEduc de acompanhamento de notas (.xlsx) para criar turmas, disciplinas, professores, alunos e as notas dos bimestres."
      />

      {error && <ActionError message={error} />}

      <div className="mt-4 rounded-md border border-border p-4">
        <label className="block text-sm font-medium" htmlFor="import-file">
          Arquivo Excel
        </label>
        <input
          id="import-file"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="mt-1"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Formato: relatório &ldquo;Acompanhamentos de Notas dos Estudantes&rdquo; (uma linha por
          aluno × disciplina, com as notas dos bimestres).
        </p>

        <label className="mt-4 flex items-center gap-2">
          <input
            type="checkbox"
            checked={overwrite}
            onChange={(e) => setOverwrite(e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          <span className="text-sm">Sobrescrever todo o banco</span>
        </label>
        <p className="mt-1 text-xs text-muted-foreground">
          Quando marcado, apaga turmas, disciplinas, professores, alunos e notas existentes antes de
          importar. Se não marcado, os dados são somados ao que já existe.
        </p>

        <div className="mt-5">
          <Button onClick={handleImport} disabled={!file || loading}>
            {loading ? "Importando…" : "Importar"}
          </Button>
        </div>
      </div>

      {result && (
        <div className="mt-4 rounded-md border border-green-400 bg-green-50 p-4">
          <h3 className="text-sm font-semibold text-green-700">
            {result.overwritten ? "Importação concluída (banco sobrescrito)" : "Importação concluída"}
          </h3>
          {totals && (
            <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm text-green-700 sm:grid-cols-4">
              <li>Turmas: <strong>{totals.classes}</strong></li>
              <li>Disciplinas: <strong>{totals.subjects}</strong></li>
              <li>Professores: <strong>{totals.teachers}</strong></li>
              <li>Alunos: <strong>{totals.students}</strong></li>
              <li>Atribuições: <strong>{totals.teacherAssignments}</strong></li>
              <li>Matrículas: <strong>{totals.enrollments}</strong></li>
              <li>Turmas × Disciplinas: <strong>{totals.classSubjects}</strong></li>
              <li>Notas: <strong>{totals.grades}</strong></li>
              <li>Linhas lidas: <strong>{totals.dataRows}</strong></li>
            </ul>
          )}
        </div>
      )}

      {result && <ActionMessage message="Dados importados com sucesso." />}
    </div>
  );
}
