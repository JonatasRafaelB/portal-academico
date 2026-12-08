"use client";

// Onboarding wizard (pt-BR), shown on the first run, when the database is
// empty: (1) create the administrator account, (2) import a SigEduc report or
// type the basic school data, (3) go to the login screen.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Step = "admin" | "data" | "done";

export default function Onboarding() {
  const [step, setStep] = useState<Step>("admin");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Step 1 — administrator credentials.
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState("");

  // Step 2 — school data.
  const [source, setSource] = useState<"import" | "manual">("import");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [yearCode, setYearCode] = useState("");
  const [yearName, setYearName] = useState("");
  const [classes, setClasses] = useState<{ code: string; name: string }[]>([{ code: "", name: "" }]);
  const [subjects, setSubjects] = useState<{ name: string }[]>([{ name: "" }]);

  // If the system is already initialized, the wizard is not needed. If the
  // administrator was already created (step 1 done), start at step 2.
  useEffect(() => {
    fetch("/api/onboarding/status")
      .then((r) => r.json())
      .then((d) => {
        const status = d?.data;
        if (status?.initialized) window.location.assign("/login");
        if (status?.adminExists) setStep("data");
      })
      .catch(() => {});
  }, []);

  // The academic-year defaults are set in an effect: Next.js 16 forbids reading
  // `new Date()` in the render phase of a Client Component (it would be frozen
  // at prerender time instead of reflecting the current year).
  useEffect(() => {
    const year = String(new Date().getFullYear());
    setYearCode(year);
    setYearName(`Ano Letivo ${year}`);
  }, []);

  async function postJSON(url: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  async function createAdmin() {
    setError("");
    setLoading(true);
    try {
      if (adminPassword !== adminPasswordConfirm) throw new Error("As senhas não coincidem.");
      const { status, json } = await postJSON("/api/onboarding/admin", {
        name: adminName,
        email: adminEmail,
        password: adminPassword,
      });
      if (status !== 201) throw new Error(json?.error ?? "Não foi possível criar o administrador.");
      setStep("data");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function submitData() {
    setError("");
    setLoading(true);
    try {
      if (source === "import") {
        if (!file) throw new Error("Selecione um arquivo .xlsx para importar.");
        // Manual multipart body (Node's File() mangles binary buffers).
        const boundary = "----onboardingImport";
        const enc = new TextEncoder();
        const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`;
        const tail = `\r\n--${boundary}--\r\n`;
        const body = new Uint8Array([...enc.encode(head), ...new Uint8Array(await file.arrayBuffer()), ...enc.encode(tail)]);
        const res = await fetch("/api/onboarding/import", {
          method: "POST",
          headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
          body,
        });
        const json = await res.json().catch(() => null);
        if (res.status !== 201) throw new Error(json?.error ?? "Não foi possível importar o arquivo.");
      } else {
        const validClasses = classes.filter((c) => c.code.trim() && c.name.trim());
        const validSubjects = subjects.filter((s) => s.name.trim());
        if (validClasses.length === 0) throw new Error("Adicione pelo menos uma turma.");
        if (validSubjects.length === 0) throw new Error("Adicione pelo menos uma disciplina.");
        const { status, json } = await postJSON("/api/onboarding/school", {
          academicYear: { code: yearCode.trim(), name: yearName.trim() },
          classes: validClasses.map((c) => ({ code: c.code.trim(), name: c.name.trim() })),
          subjects: validSubjects.map((s) => ({ name: s.name.trim() })),
        });
        if (status !== 201) throw new Error(json?.error ?? "Não foi possível criar os dados da escola.");
      }
      setStep("done");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 font-sans px-4 dark:bg-black">
      <main className="w-full max-w-md">
        <div className="rounded-2xl border border-black/[.08] bg-white p-8 shadow-sm dark:border-white/[.145] dark:bg-black">
          <div className="flex flex-col items-center gap-4 pb-8 text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
              Portal Acadêmico
            </h1>
            <p className="max-w-sm text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              Primeira configuração: crie o administrador e defina os dados da escola.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* Step 1 — administrator credentials */}
          {step === "admin" && (
            <form onSubmit={(e) => { e.preventDefault(); createAdmin(); }} noValidate>
              <div className="flex flex-col gap-4">
                <div>
                  <label htmlFor="onb-name" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Nome
                  </label>
                  <Input
                    id="onb-name"
                    name="name"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Seu nome"
                    className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                  />
                </div>

                <div>
                  <label htmlFor="onb-email" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    E-mail
                  </label>
                  <Input
                    id="onb-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@escola.com"
                    className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                  />
                </div>

                <div>
                  <label htmlFor="onb-password" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Senha
                  </label>
                  <Input
                    id="onb-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Sua senha"
                    className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                  />
                </div>

                <div>
                  <label htmlFor="onb-password-confirm" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Confirmar senha
                  </label>
                  <Input
                    id="onb-password-confirm"
                    name="passwordConfirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={adminPasswordConfirm}
                    onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                    placeholder="Repita a senha"
                    className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#ccc]"
              >
                {loading ? "Criando…" : "Criar administrador"}
              </button>
            </form>
          )}

          {/* Step 2 — school data */}
          {step === "data" && (
            <form onSubmit={(e) => { e.preventDefault(); submitData(); }} noValidate>
              <div className="mb-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setSource("import")}
                  className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    source === "import"
                      ? "bg-foreground text-background"
                      : "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-300"
                  }`}
                >
                  Importar SigEduc (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => setSource("manual")}
                  className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    source === "manual"
                      ? "bg-foreground text-background"
                      : "bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-300"
                  }`}
                >
                  Digitar dados básicos
                </button>
              </div>

              {source === "import" ? (
                <div className="flex flex-col gap-4">
                  <label htmlFor="onb-file" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Relatórios de Acompanhamentos de Notas dos Estudantes
                  </label>
                  <input
                    id="onb-file"
                    ref={fileRef}
                    type="file"
                    accept=".xlsx"
                    className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none dark:border-white/[.145] dark:bg-black dark:text-zinc-100"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    O arquivo deve conter as colunas "ID TURMA", "COMPONENTE CURRICULAR" e "NOME PESSOA".
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-4">
                    <div>
                      <label htmlFor="onb-year-code" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        Código do ano letivo
                      </label>
                      <Input
                        id="onb-year-code"
                        name="yearCode"
                        required
                        value={yearCode}
                        onChange={(e) => {
                          setYearCode(e.target.value);
                          if (yearName.trim() === `Ano Letivo ${yearCode}`) setYearName(`Ano Letivo ${e.target.value}`);
                        }}
                        placeholder="2026"
                        className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                      />
                    </div>
                    <div>
                      <label htmlFor="onb-year-name" className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        Nome do ano letivo
                      </label>
                      <Input
                        id="onb-year-name"
                        name="yearName"
                        required
                        value={yearName}
                        onChange={(e) => setYearName(e.target.value)}
                        placeholder="Ano Letivo 2026"
                        className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Turmas</label>
                      <button
                        type="button"
                        onClick={() => setClasses((c) => [...c, { code: "", name: "" }])}
                        className="text-sm font-medium text-blue-600 dark:text-blue-400"
                      >
                        + Turma
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {classes.map((c, i) => (
                        <div key={i} className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            <Input
                              placeholder="Código (ex.: 1A)"
                              value={c.code}
                              onChange={(e) => setClasses((cs) => cs.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))}
                              className="w-1/3 rounded-lg border border-black/[.08] bg-white px-2 py-1.5 text-sm text-zinc-900 outline-none dark:border-white/[.145] dark:bg-black dark:text-zinc-100"
                            />
                            <Input
                              placeholder="Nome (ex.: 1º Ano A)"
                              value={c.name}
                              onChange={(e) => setClasses((cs) => cs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                              className="flex-1 rounded-lg border border-black/[.08] bg-white px-2 py-1.5 text-sm text-zinc-900 outline-none dark:border-white/[.145] dark:bg-black dark:text-zinc-100"
                            />
                            <button
                              type="button"
                              onClick={() => setClasses((cs) => cs.filter((_, j) => j !== i))}
                              className="text-sm text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Disciplinas</label>
                      <button
                        type="button"
                        onClick={() => setSubjects((s) => [...s, { name: "" }])}
                        className="text-sm font-medium text-blue-600 dark:text-blue-400"
                      >
                        + Disciplina
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {subjects.map((s, i) => (
                        <div key={i} className="flex gap-2">
                          <Input
                            placeholder="Ex.: Matemática"
                            value={s.name}
                            onChange={(e) => setSubjects((ss) => ss.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                            className="flex-1 rounded-lg border border-black/[.08] bg-white px-2 py-1.5 text-sm text-zinc-900 outline-none dark:border-white/[.145] dark:bg-black dark:text-zinc-100"
                          />
                          <button
                            type="button"
                            onClick={() => setSubjects((ss) => ss.filter((_, j) => j !== i))}
                            className="text-sm text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Os 4 bimestres são criados automaticamente. Professores, alunos e matrículas podem ser
                    adicionados depois, pelo console administrativo.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#ccc]"
              >
                {loading ? "Salvando…" : "Continuar"}
              </button>
            </form>
          )}

          {/* Step 3 — done */}
          {step === "done" && (
            <div className="flex flex-col items-center gap-4 text-center">
              <p className="text-lg font-semibold text-black dark:text-zinc-50">
                Escola configurada!
              </p>
              <p className="max-w-sm text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                Entre com o e-mail e a senha que você criou.
              </p>
              <button
                onClick={() => window.location.assign("/login")}
                className="mt-2 flex h-12 w-full max-w-xs items-center justify-center rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] dark:hover:bg-[#ccc]"
              >
                Ir para o login
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
