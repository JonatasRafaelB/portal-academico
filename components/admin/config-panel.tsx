// Configuration panel for the admin console (configurable policies).
// Visible only to administrators: the passing threshold and the recovery
// grade formula apply school-wide, so only an admin may change them.
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  PanelHeader,
  ActionError,
  ActionMessage,
  FormField,
  api,
} from "./common";

interface RecoveryRules {
  type: "average" | "weighted";
  weights?: number[];
}

interface ConfigData {
  passingThreshold: number;
  recoveryRules: RecoveryRules;
}

const RULES = [
  { value: "average", label: "Média simples" },
  { value: "weighted", label: "Média ponderada" },
];

export function ConfigPanel() {
  const [config, setConfig] = useState<ConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [threshold, setThreshold] = useState("5");
  const [ruleType, setRuleType] = useState<"average" | "weighted">("average");
  const [weights, setWeights] = useState("");

  // The config endpoint returns a single object (not a list), so fetch it
  // directly (same pattern as the recovery grade in components/grades.tsx).
  async function loadConfig() {
    try {
      const res = await fetch("/api/config");
      const body = (await res.json()) as { ok: boolean; data?: ConfigData; error?: string };
      if (res.ok && body.ok && body.data) {
        setConfig(body.data);
        setThreshold(String(body.data.passingThreshold));
        setRuleType(body.data.recoveryRules.type);
        setWeights(
          body.data.recoveryRules.type === "weighted"
            ? (body.data.recoveryRules.weights ?? []).join(", ")
            : ""
        );
      }
    } catch (e) {
      setError((e as Error).message ?? "Erro ao carregar configurações.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const recoveryRules: RecoveryRules =
        ruleType === "weighted"
          ? {
              type: "weighted",
              weights: weights
                .split(",")
                .map((s) => Number(s.trim()))
                .filter((n) => Number.isFinite(n)),
            }
          : { type: "average" };

      await api<ConfigData>("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passingThreshold: Number(threshold), recoveryRules }),
      });
      setMessage("Configuração atualizada.");
      loadConfig();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PanelHeader
        title="Configurações"
        description="Políticas da escola: nota mínima de aprovação e fórmula da nota de recuperação. As alterações valem para todas as turmas e são registradas no histórico de auditoria."
      />

      {error && <ActionError message={error} />}
      {message && <ActionMessage message={message} />}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div className="mt-4 max-w-xl rounded-md border border-border bg-muted/50 p-4">
          <div className="space-y-3">
            <FormField
              label="Nota mínima de aprovação"
              hint="Aprovado quando a nota bimestral é maior ou igual a este valor."
            >
              <Input
                type="number"
                min="0"
                max="10"
                step="0.5"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </FormField>
            <FormField
              label="Fórmula da nota de recuperação"
              hint="Média das notas do aluno (4 bimestres + avaliação final)."
            >
              <Select
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value as "average" | "weighted")}
              >
                {RULES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </FormField>
            {ruleType === "weighted" && (
              <FormField
                label="Pesos"
                hint="Até 5 pesos separados por vírgula, um para cada nota (ex.: 1, 1, 1, 1, 2)."
              >
                <Input
                  value={weights}
                  placeholder="1, 1, 1, 1, 2"
                  onChange={(e) => setWeights(e.target.value)}
                />
              </FormField>
            )}
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={save} disabled={saving}>
              {saving ? "Salvando…" : "Salvar configurações"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
