// Server-only session helper. Works in both Route Handlers and Server
// Components. next-auth's getServerSession reads the session cookie via the
// async `cookies()`/`headers()` APIs (compatible with Next.js 16).
import "server-only";
import { getServerSession } from "next-auth/next";
import authOptions from "@/auth/options";
import type { Session } from "./types";

export async function getSession(): Promise<Session | null> {
  return getServerSession(authOptions);
}
