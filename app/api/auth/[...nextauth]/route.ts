// NextAuth route handler (Next.js 16).
//
// Next.js 16 requires named exports per HTTP method — a single `export const
// handler = auth` is NOT supported (every method would resolve to a 405).
// next-auth@4.24.15's `auth` function dispatches on `req.method` internally, so
// we can wire the same handler to GET and POST. Next.js auto-implements HEAD
// (delegated to GET) and OPTIONS (204 + Allow header) for us.
import NextAuth from "next-auth";
import authOptions from "@/auth/options";

const auth = NextAuth(authOptions);

type RouteContext = { params: Promise<{ nextauth: string[] } | undefined> };

const handler = (request: Request, context: RouteContext) => auth(request, context);

// All next-auth endpoints (session, signIn, signOut, account, …) use GET or POST.
export const GET = handler;
export const POST = handler;
