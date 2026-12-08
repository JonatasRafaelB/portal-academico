// Authorization helpers for route handlers (and server actions).
//
// Role hierarchy (lowest → highest):
//   USER (Teacher) / STUDENT < COORDINATOR < ADMINISTRATOR
//
// Teachers see/edit only their own classes; Students see only their own
// grades and averages; Coordinators see and edit all; Administrators have
// full access. These helpers centralize that check so every endpoint can
// call `requireUser()` or `requireRole(...)` and return early.
import { getSession } from "./session";
import type { Role } from "@/generated/prisma/enums";
import type { Session } from "./types";

const LEVEL: Record<Role, number> = {
  USER: 0,
  STUDENT: 0,
  COORDINATOR: 1,
  ADMINISTRATOR: 2,
};

export interface AuthError extends Error {
  status: number;
  message: string;
}

function unauthorized(): AuthError {
  const e = new Error("Unauthorized") as AuthError;
  e.status = 401;
  e.message = "Unauthorized";
  return e;
}

function forbidden(): AuthError {
  const e = new Error("Forbidden") as AuthError;
  e.status = 403;
  e.message = "Forbidden";
  return e;
}

/** Require any authenticated user. Returns the session or throws. */
export async function requireUser(): Promise<Session> {
  const session = await getSession();
  if (!session || !session.userId) {
    throw unauthorized();
  }
  return session;
}

/** Require the given minimum role (e.g. COORDINATOR allows coordinator + admin). */
export async function requireRole(minimum: Role): Promise<Session> {
  const session = await getSession();
  if (!session || !session.role) {
    throw unauthorized();
  }
  if (LEVEL[session.role] < LEVEL[minimum]) {
    throw forbidden();
  }
  return session;
}

/** Require the exact role. */
export async function requireExactRole(role: Role): Promise<Session> {
  const session = await requireUser();
  if (session.role !== role) {
    throw forbidden();
  }
  return session;
}

/** Convert an auth error into a JSON response (401/403) for route handlers. */
export function authErrorResponse(error: AuthError): Response {
  return Response.json({ ok: false, error: error.message }, { status: error.status });
}
