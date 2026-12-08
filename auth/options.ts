// NextAuth configuration: credentials provider (email + password) backed by
// PostgreSQL via Prisma. The session uses the JWT strategy so it is fully
// stateless and works for both the UI and the REST API route handlers.
//
// Note: this file exports the *options object only*. The actual NextAuth
// instance is created in the route handler (`app/api/auth/[...nextauth]/route.ts`),
// and the session helper uses `getServerSession(authOptions)` directly.
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import type { Role } from "@/generated/prisma/enums";
import type { Token, Session } from "./types";

export const authOptions = {
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase() },
          select: { id: true, email: true, name: true, role: true, password: true, isDeleted: true },
        });

        // Soft-deleted users can no longer log in.
        if (!user || user.isDeleted || !user.password || !verifyPassword(credentials.password, user.password)) {
          return null;
        }

        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  session: {
    strategy: "jwt" as const,
    maxAge: 1000 * 60 * 60 * 24, // 1 day
  },
  callbacks: {
    jwt: async ({ token, user }: { token: Token; user: { id: string; email?: string | null; name?: string | null; role?: Role } | null }) => {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.email = user.email;
        token.name = user.name;
      }
      return token;
    },
    session: async ({ session, token }: { session: Session; token: Token }) => {
      if (token.id) session.userId = token.id;
      if (token.role) session.role = token.role;
      if (token.email) session.email = token.email;
      if (token.name) session.name = token.name;
      return session;
    },
  },
};

export default authOptions;
