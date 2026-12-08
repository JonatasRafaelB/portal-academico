import type { Session as BaseSession } from "next-auth";
import type { JWT as BaseToken } from "next-auth/jwt";
import type { Role } from "@/generated/prisma/enums";

// Extend the global next-auth types so the user's role travels through the JWT
// token and the session. This keeps the authorize / jwt / session callbacks
// type-safe without fighting the base interfaces.
//
// Note: the base JWT type already declares `email?: string | null`, so the
// `email` we add here must stay nullable to remain assignable to the base.
declare module "next-auth" {
  interface User {
    role?: Role;
  }
  interface Session {
    userId?: string;
    role?: Role;
    email?: string | null;
    name?: string | null;
  }
}

// Convenience types used by route handlers and the session helper.
export type Token = BaseToken & {
  id?: string;
  role?: Role;
  email?: string | null;
};

export type Session = BaseSession & {
  userId?: string;
  role?: Role;
  email?: string | null;
};
