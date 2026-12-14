// Admin console — tabbed panel for school structure management.
// Accessible only to coordinators and administrators (the page guards the
// role; this component is the client-side UI).
"use client";

import { useState } from "react";
import { Tabs } from "./common";
import { AcademicYearsPanel } from "./academic-years-panel";
import { BimestersPanel } from "./bimesters-panel";
import { ClassesPanel } from "./classes-panel";
import { SubjectsPanel } from "./subjects-panel";
import { TeacherAssignmentsPanel } from "./teacher-assignments-panel";
import { EnrollmentsPanel } from "./enrollments-panel";
import { UsersPanel } from "./users-panel";
import { AuditLogPanel } from "./audit-log-panel";
import { ConfigPanel } from "./config-panel";
import { ImportPanel } from "./import-panel";
import { UpgradePanel } from "./upgrade-panel";
import { BackupsPanel } from "./backups-panel";
import type { Role } from "@/generated/prisma/enums";

const TABS = [
  { id: "years", label: "Anos" },
  { id: "bimesters", label: "Bimestres" },
  { id: "classes", label: "Turmas" },
  { id: "subjects", label: "Disciplinas" },
  { id: "teachers", label: "Professores" },
  { id: "enrollments", label: "Matrículas" },
  { id: "import", label: "Importar" },
  { id: "users", label: "Usuários" },
];

export function AdminConsole({ role }: { role: Role }) {
  const [active, setActive] = useState("years");
  // The audit log, configuration and upgrade tabs are administrator-only (compliance
  // data, school-wide policies and the ability to replace the running system).
  const tabs =
    role === "ADMINISTRATOR"
      ? [
          ...TABS,
          { id: "config", label: "Configurações" },
          { id: "audit", label: "Auditoria" },
          { id: "backups", label: "Backups" },
          { id: "upgrade", label: "Atualizar" },
        ]
      : TABS;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Console administrativo</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gerencie a estrutura escolar: anos letivos, bimestres, turmas, disciplinas,
            atribuições de professores e matrículas.
          </p>
        </div>
        <a
          href="/api/grades/export/grid"
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
        >
          Exportar banco (xlsx)
        </a>
      </div>

      <div className="mt-6">
        <Tabs active={active} onChange={setActive} items={tabs} />
      </div>

      <div className="mt-6">
        {active === "years" && <AcademicYearsPanel />}
        {active === "bimesters" && <BimestersPanel />}
        {active === "classes" && <ClassesPanel />}
        {active === "subjects" && <SubjectsPanel />}
        {active === "teachers" && <TeacherAssignmentsPanel />}
        {active === "enrollments" && <EnrollmentsPanel />}
        {active === "import" && <ImportPanel />}
        {active === "users" && <UsersPanel />}
        {active === "config" && <ConfigPanel />}
        {active === "audit" && <AuditLogPanel />}
        {active === "backups" && <BackupsPanel />}
        {active === "upgrade" && <UpgradePanel />}
      </div>
    </div>
  );
}
