// Dashboard — role-scoped overview. Fetches aggregate stats and the per-bimester
// breakdowns from /api/dashboard and renders them as stat cards and charts.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardTitle, CardDescription } from "@/components/ui/card";
import { BarChart } from "@/components/ui/bar-chart";

interface BimesterGrade {
  code: string;
  count: number;
  passed: number;
}
interface BimesterAttendance {
  code: string;
  present: number;
  total: number;
}
interface DashboardData {
  classes: number;
  students: number;
  grades: number;
  attendance: number;
  passingRate: number | null;
  attendanceRate: number | null;
  gradesByBimester: BimesterGrade[];
  attendanceByBimester: BimesterAttendance[];
}

async function loadDashboard(): Promise<DashboardData> {
  const res = await fetch("/api/dashboard");
  const body = (await res.json()) as { ok: boolean; data?: DashboardData };
  return body.ok ? (body.data as DashboardData) : ({} as DashboardData);
}

function percent(v: number | null): string {
  return v === null ? "—" : `${v}%`;
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboard()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const s = data ?? {
    classes: 0,
    students: 0,
    grades: 0,
    attendance: 0,
    passingRate: null,
    attendanceRate: null,
    gradesByBimester: [],
    attendanceByBimester: [],
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Bem-vindo</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Visão geral das notas e da frequência.
      </p>

      {loading ? (
        <p className="mt-6 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardTitle>Turmas</CardTitle>
              <div className="mt-1 text-3xl font-semibold">{s.classes}</div>
              <CardDescription>acessíveis</CardDescription>
            </Card>
            <Card>
              <CardTitle>Alunos</CardTitle>
              <div className="mt-1 text-3xl font-semibold">{s.students}</div>
              <CardDescription>matriculados</CardDescription>
            </Card>
            <Card>
              <CardTitle>Notas</CardTitle>
              <div className="mt-1 text-3xl font-semibold">{s.grades}</div>
              <CardDescription>registros</CardDescription>
            </Card>
            <Card>
              <CardTitle>Frequência</CardTitle>
              <div className="mt-1 text-3xl font-semibold">{s.attendance}</div>
              <CardDescription>registros</CardDescription>
            </Card>
            <Card>
              <CardTitle>Aprovação</CardTitle>
              <div className="mt-1 text-3xl font-semibold">{percent(s.passingRate)}</div>
              <CardDescription>nota aprovada</CardDescription>
            </Card>
            <Card>
              <CardTitle>Comparecimento</CardTitle>
              <div className="mt-1 text-3xl font-semibold">{percent(s.attendanceRate)}</div>
              <CardDescription>registro presente</CardDescription>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <CardTitle>Notas por bimestre</CardTitle>
              <CardDescription>Número de registros de nota por bimestre.</CardDescription>
              <div className="mt-4">
                <BarChart
                  bars={s.gradesByBimester.map((g) => ({
                    label: g.code,
                    value: g.count,
                    valueLabel: `${g.count}`,
                    color: "var(--foreground)",
                  }))}
                />
              </div>
            </Card>
            <Card>
              <CardTitle>Frequência por bimestre</CardTitle>
              <CardDescription>Percentual de alunos presentes por bimestre.</CardDescription>
              <div className="mt-4">
                <BarChart
                  max={100}
                  bars={s.attendanceByBimester.map((a) => ({
                    label: a.code,
                    value: a.total ? Math.round((a.present / a.total) * 100) : 0,
                    valueLabel: `${a.total ? Math.round((a.present / a.total) * 100) : 0}%`,
                    color: "var(--muted-foreground)",
                  }))}
                />
              </div>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <CardTitle>Notas</CardTitle>
              <CardDescription>Visualize e exporte as notas das turmas.</CardDescription>
              <div className="mt-4">
                <Link
                  href="/grades"
                  className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
                >
                  Ver notas
                </Link>
              </div>
            </Card>
            <Card>
              <CardTitle>Frequência</CardTitle>
              <CardDescription>Acompanhe e exporte a frequência dos alunos.</CardDescription>
              <div className="mt-4">
                <Link
                  href="/attendance"
                  className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
                >
                  Ver frequência
                </Link>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

export default Dashboard;
