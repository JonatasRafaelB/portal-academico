// Server-only Prisma client (singleton).
// The generated client lives in `generated/prisma` (see prisma/schema.prisma
// generator block). The connection string comes from .env (loaded by Next.js
// for server code).
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  // Fail fast with a clear message when the DB is misconfigured. Prisma itself
  // would only surface this on the first query.
  throw new Error("DATABASE_URL is not set. Check your .env file.");
}

const adapter = new PrismaPg({ connectionString });

export const prisma = new PrismaClient({ adapter });

export default prisma;

// Guard that checks whether an error is a Prisma error with a given code
// (e.g. "P1009" = unique constraint violation, "P2025" = record not found).
// A list of codes is accepted so that the driver adapter aliases can be
// matched alongside the legacy ones: with @prisma/adapter-pg the client
// reports "P2002" for unique violations and "P2003" for foreign-key
// violations (instead of "P1009" / "P2030").
// This avoids importing the concrete PrismaClientError class, which is not
// re-exported by the generated client's `Prisma` namespace.
export function isPrismaError(err: unknown, code: string | string[]): boolean {
  if (!(err instanceof Error) || !("code" in err)) return false;
  const actual = (err as { code?: string }).code;
  if (!actual) return false;
  return Array.isArray(code) ? code.includes(actual) : code === actual;
}

// Prisma error codes for transient connection problems: database unreachable
// (P1001), socket timeout (P1008), server closed the connection (P1017),
// connection pool exhaustion (P2037) and transaction write conflict (P2034).
// With @prisma/adapter-pg these are the codes reported for those failures.
// They are worth retrying on the client side and surfacing to the user as
// "try again" instead of a raw internal error.
export const TRANSIENT_PRISMA_CODES = ["P1001", "P1008", "P1017", "P2037", "P2034"];

export function isPrismaTransientError(err: unknown): boolean {
  return isPrismaError(err, TRANSIENT_PRISMA_CODES);
}
