// Upgrade (self-update) logic for the admin console.
//
// The administrator uploads a zip that contains a *new full version* of the
// project. This module validates the archive, reports its version, and extracts
// it over the current project — preserving directories that must not be touched
// (node_modules, .next, .env, the stored releases, .git, the Prisma client).
//
// All filesystem work here is server-side (Node runtime). The rebuild + restart
// is handled separately (see app/api/upgrade/route.ts) because it depends on how
// the server is deployed (Docker vs. a host process manager).

import JSZip from "jszip";
import { execFileSync } from "child_process";
import fs from "fs/promises";
import path from "path";

// The project root is the working directory of the running server (Next.js sets
// `process.cwd()` to the project root).
export const APP_ROOT = process.cwd();

// Release zips are stored here so they can be re-applied or inspected later.
export const RELEASES_DIR = path.join(APP_ROOT, "releases");

// Paths that must never be overwritten when applying an upgrade. The uploaded zip
// is the full project source; these either already exist (node_modules, .next),
// hold local configuration (.env), hold stored release zips (releases), or are VCS
// metadata (.git).
const EXCLUDED = new Set([
  "node_modules",
  ".next",
  ".env",
  ".env.example",
  "releases",
  ".git",
]);

// Maximum upload size (bytes). A full project source zip is a few MB, but we
// allow plenty of headroom.
export const MAX_UPLOAD_SIZE = 200 * 1024 * 1024; // 200 MB

/** A valid zip starts with the local file header signature PK\x03\x04. */
export function isZipBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 && // P
    buffer[1] === 0x4b && // K
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

export interface UpgradeInfo {
  version: string;
  fileNames: string[];
  /** Path prefix to strip so entries become relative to the project root.
   *  Empty when the zip was created from the project root itself. */
  root: string;
}

/** Parse a zip buffer, validate its structure, and report the project version.
 *
 *  - The zip must contain a package.json (used to read the new version).
 *  - It must look like the project (has `app/` and `prisma/`).
 *  - The version is read from the zip's package.json, so an upgrade always
 *    reports the version it is about to install.
 */
export async function parseUpgradeZip(buffer: Buffer): Promise<UpgradeInfo> {
  const zip = new JSZip();
  await zip.loadAsync(buffer);
  const fileNames = Object.keys(zip.files);

  const pkgName =
    fileNames.find((n) => n === "package.json") ??
    fileNames.find((n) => n.endsWith("/package.json"));
  if (!pkgName) {
    throw new Error(
      "O zip não contém um package.json. Envie o arquivo inteiro do projeto."
    );
  }

  let version = "";
  try {
    const raw = await zip.files[pkgName]!.async("string");
    const pkg = JSON.parse(raw);
    version = pkg.version ?? "";
  } catch {
    throw new Error("O package.json dentro do zip está inválido.");
  }

  const root = pkgName.includes("/") ? pkgName.slice(0, -"package.json".length) : "";

  const hasApp = fileNames.some((n) => n === "app/" || n.includes("/app/"));
  const hasPrisma = fileNames.some((n) => n === "prisma/" || n.includes("/prisma/"));
  if (!hasApp || !hasPrisma) {
    throw new Error(
      "O zip não parece ser o projeto (faltam as pastas app/ e prisma/)."
    );
  }

  return { version, fileNames, root };
}

/**
 * Extract the zip over the project root, overwriting existing files and skipping
 * the excluded paths. Entries containing path traversal (`..`) are rejected, and
 * any resolved path that escapes the project root is rejected too.
 */
export async function extractUpgradeZip(zip: JSZip, root: string): Promise<void> {
  for (const name of Object.keys(zip.files)) {
    if (name.endsWith("/")) continue; // directories are created implicitly
    const rel = root ? name.slice(root.length) : name;
    if (!rel || rel === root) continue;

    const parts = rel.split("/");
    if (parts.some((p) => p === ".." || p === ".")) {
      throw new Error(`Arquivo inválido no zip: ${name}`);
    }
    const fullPath = path.join(/*turbopackIgnore: true*/ APP_ROOT, ...parts);
    if (!fullPath.startsWith(APP_ROOT + path.sep)) {
      throw new Error(`Caminho inválido no zip: ${name}`);
    }
    if (parts[0] && EXCLUDED.has(parts[0])) continue;

    const entry = zip.files[name];
    if (!entry) continue;
    const data = await entry.async("nodebuffer");
    const dir = path.dirname(fullPath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(fullPath, data);
  }
}

/** Persist the uploaded zip so it can be re-applied or inspected later. Returns
 *  the saved file path. */
export async function storeRelease(
  buffer: Buffer,
  version: string,
  originalName: string
): Promise<string> {
  await fs.mkdir(RELEASES_DIR, { recursive: true });
  const ts = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace("T", "-");
  const safeName = (originalName || "project")
    .replace(/[^a-z0-9._-]/gi, "_")
    .toLowerCase();
  const fileName = `release-${version || "unknown"}-${ts}-${safeName}.zip`;
  const fullPath = path.join(RELEASES_DIR, fileName);
  await fs.writeFile(fullPath, buffer);
  return fullPath;
}

/** Whether the server is running inside a Docker container. Inside a container
 *  the `containers` env var is set; the app is restarted by the container runtime. */
export function isDocker(): boolean {
  return Boolean(process.env.containers);
}

/**
 * Rebuild the application in place: install dependencies, regenerate the Prisma
 * client (best-effort), and run `next build`. Used on the Docker path, where the
 * server builds in the same process and then exits so the container runtime
 * restarts it with the fresh build. Blocking (sync exec).
 */
export function buildApp(): void {
  // npm install: a no-op when package.json is unchanged, picks up new deps otherwise.
  execFileSync("npm", ["install"], { cwd: APP_ROOT, stdio: "inherit", shell: true });
  // Regenerate the Prisma client from the new schema. Not fatal if it fails — the
  // zip ships its own generated client, so the app still builds.
  try {
    execFileSync("npx", ["prisma", "generate"], { cwd: APP_ROOT, stdio: "inherit", shell: true });
  } catch (e) {
    console.warn("[upgrade] prisma generate failed (continuing):", (e as Error).message);
  }
  // Rebuild the app so `next start` serves the new version.
  execFileSync("npx", ["next", "build"], { cwd: APP_ROOT, stdio: "inherit", shell: true });
}
