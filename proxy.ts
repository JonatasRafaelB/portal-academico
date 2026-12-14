import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextProxy, NextRequest } from "next/server";

// Auth guard for the protected pages.
//
// Next.js 16 renamed the `middleware` file convention to `proxy` (same
// functionality, new file + export name), so this is `proxy.ts` exporting a
// `proxy` function and a `config` object.
//
// The guard runs before the page is rendered. Unauthenticated visitors to the
// protected routes are redirected to /login with a real HTTP redirect. Running
// the check here — instead of only inside each page — also means the page's
// getServerSession() is never invoked for anonymous requests, which avoids
// next-auth generating a CSRF token via randomBytes() during prerendering, an
// "unstable value" that Next.js rejects when cacheComponents is enabled.
//
// The page-level session checks are kept as defense-in-depth, and the API
// routes enforce their own authorization (intentionally not matched here).
const PROTECTED_PATHS = ["/", "/grades", "/averages", "/status", "/attendance", "/admin", "/docs"];

export const proxy: NextProxy = async (request: NextRequest) => {
  const pathname = request.nextUrl.pathname;
  if (!PROTECTED_PATHS.includes(pathname)) return;

  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  const token = await getToken({ req: request, secret });

  if (!token || !token.id) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
};

export const config = {
  matcher: ["/", "/grades", "/averages", "/status", "/attendance", "/admin", "/docs"],
};
