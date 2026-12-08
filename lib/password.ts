// Password hashing/verification using Node's built-in crypto (PBKDF2).
// No external native dependency — stored value is "salt:hash" (hex).
import crypto from "node:crypto";

const ITERATIONS = 1_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
  // digest = "sha256"; output Buffer is converted to hex for storage.
  const hash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_BYTES, "sha256");
  return `${salt}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_BYTES, "sha256");
  // Constant-time comparison to avoid timing attacks.
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), candidate);
}
