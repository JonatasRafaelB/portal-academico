"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { ThemeToggle } from "@/components/theme-toggle";

// Login page (pt-BR). The credentials provider is behind NextAuth. Sign-in is
// done with next-auth/react's signIn() (redirect: false), which fetches the CSRF
// token itself and POSTs with `json: true`; the server then answers with a JSON
// body — 200 + { url } on success (session cookie set) and 401 +
// { url: "/api/auth/error?..." } on failure — so we never parse a 302 Location
// header. (The old approach used `redirect: "manual"` and read the Location
// header, but Chromium returns an opaque response — status 0, no headers — for
// those, so the form always showed the generic "failed to log in" error.)
export default function Login() {
  const [email, setEmail] = useState("");

  // First run: when the database is still empty, send the visitor to the
  // onboarding wizard (the admin account does not exist yet).
  useEffect(() => {
    fetch("/api/onboarding/status")
      .then((r) => r.json())
      .then((d) => {
        if (d?.data?.initialized === false) window.location.assign("/onboarding");
      })
      .catch(() => {});
  }, []);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    setError("");
    try {
      // signIn() fetches the CSRF token itself and posts with `json: true`, so
      // the server returns a JSON body (200 on success, 401 on failure) rather
      // than a 302 — reliable across browsers.
      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
        callbackUrl: "/",
      });
      if (res && res.error) {
        setError("Email ou senha inválidos.");
      } else {
        // Success — the session cookie is already set; go to the target page.
        window.location.assign(res?.url ?? "/");
      }
    } catch {
      setError("Não foi possível conectar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 font-sans px-4 dark:bg-black">
      <main className="w-full max-w-md">
        <div className="relative rounded-2xl border border-black/[.08] bg-white p-8 shadow-sm dark:border-white/[.145] dark:bg-black">
          <ThemeToggle className="absolute right-4 top-4" />
          <div className="flex flex-col items-center gap-4 pb-8 text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
              Portal Acadêmico
            </h1>
            <p className="max-w-sm text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              Entre com seu e-mail e senha para acessar o sistema de notas e
              frequência.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-4">
              <div>
                <label
                  htmlFor="email"
                  className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  E-mail
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu.email@escola.com"
                  className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1 block text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  Senha
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  className="w-full rounded-lg border border-black/[.08] bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-black/30 focus:ring-2 focus:ring-black/10 dark:border-white/[.145] dark:bg-black dark:text-zinc-100 dark:focus:border-white/40 dark:focus:ring-white/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#ccc]"
            >
              {loading ? "Entrando…" : "Entrar"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
