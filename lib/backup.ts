// Backup / restore operations for the admin panel.
//
// The app image ships with the PostgreSQL 16 client tools (postgresql16-client,
// see Dockerfile), so it can run pg_dump / pg_restore directly against the
// database. Backups live in the shared `backup_data` volume (mounted at
// /var/backups), the same volume the scheduled backup service writes to — so the
// admin panel sees and manages every backup (manual + daily) in one place.
//
// The restore is run with `--single-transaction` so it is atomic: if anything
// fails mid-restore the whole operation rolls back and the database is left
// exactly as it was.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

// The backup volume is mounted here in the app container (see docker-compose.yml).
export const BACKUP_DIR: string = process.env.BACKUP_DIR ?? "/var/backups";

// Backups always follow this pattern (matches scripts/backup.sh):
//   escola_backup_<YYYYMMDD_HHMMSS>.dump
const BACKUP_FILE_RE = /^escola_backup_\d{8}_\d{6}\.dump$/;

export interface BackupFile {
  name: string;
  size: number;
  sizeHuman: string;
  // ISO (UTC) timestamp embedded in the filename, "" if it cannot be parsed.
  date: string;
}

/** Only accept files that match the backup naming convention (path-traversal guard). */
export function isBackupFile(name: string): boolean {
  return BACKUP_FILE_RE.test(path.basename(name));
}

/** Parse DATABASE_URL into the pieces pg_dump / pg_restore need. */
function pgCredentials(): {
  host: string;
  port: string;
  user: string;
  password: string;
  db: string;
} {
  const url = new URL(process.env.DATABASE_URL as string);
  return {
    host: url.hostname,
    port: url.port || "5432",
    user: url.username,
    password: url.password,
    db: url.pathname.replace(/^\//, ""),
  };
}

/** Run a command with an argument array; resolve with stdout, reject with stderr. */
function run(
  file: string,
  args: string[],
  env?: Record<string, string>
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env: { ...process.env, ...env } }, (err, stdout, stderr) => {
      if (err) {
        const detail = stderr?.trim();
        reject(
          new Error(detail ? `${file} failed: ${detail}` : `${file} failed`)
        );
      } else {
        resolve(stdout);
      }
    });
  });
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Format a date as a UTC timestamp matching the backup filename (YYYYMMDD_HHMMSS). */
function formatTs(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`
  );
}

/** Parse the embedded UTC timestamp from a backup filename into an ISO string. */
function dateFromName(name: string): string {
  const m = name.match(/escola_backup_(\d{8})_(\d{6})\.dump/);
  if (!m) return "";
  const [y, mo, d, h, mi, s] = [
    m[1].slice(0, 4),
    m[1].slice(4, 6),
    m[1].slice(6, 8),
    m[2].slice(0, 2),
    m[2].slice(2, 4),
    m[2].slice(4, 6),
  ];
  return `${y}-${mo}-${d}T${h}:${mi}:${s}Z`;
}

/** List every backup file (manual + daily) in the volume, newest first. */
export async function listBackups(): Promise<BackupFile[]> {
  const entries = await fs.readdir(
    /*turbopackIgnore: true*/ BACKUP_DIR,
    { withFileTypes: true }
  ).catch(() => []);
  const backups: BackupFile[] = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const name = e.name;
    if (!isBackupFile(name)) continue;
    const stat = await fs.stat(
      /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ BACKUP_DIR, name)
    );
    backups.push({
      name,
      size: stat.size,
      sizeHuman: humanSize(stat.size),
      date: dateFromName(name),
    });
  }
  backups.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return backups;
}

/**
 * Create a backup (pg_dump, custom format). Returns the new backup's info.
 * Uses a fresh second-precision timestamp and, to never overwrite an existing
 * backup, waits and retries if the target file already exists.
 */
export async function createBackup(): Promise<BackupFile> {
  const creds = pgCredentials();
  await fs.mkdir(/*turbopackIgnore: true*/ BACKUP_DIR, { recursive: true });

  let file = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = path.join(
      /*turbopackIgnore: true*/ BACKUP_DIR,
      `escola_backup_${formatTs(new Date())}.dump`
    );
    try {
      await fs.access(/*turbopackIgnore: true*/ candidate);
      // File already exists — wait ~1.1s for a new second, then retry.
      await new Promise((r) => setTimeout(r, 1100));
      continue;
    } catch {
      file = candidate;
      break;
    }
  }
  if (!file) {
    throw new Error("Não foi possível gerar um nome de backup livre.");
  }

  await run("pg_dump", [
    "-h", creds.host,
    "-p", creds.port,
    "-U", creds.user,
    "-d", creds.db,
    "-Fc",
    "-f", file,
  ], { PGPASSWORD: creds.password });

  const stat = await fs.stat(/*turbopackIgnore: true*/ file);
  return {
    name: path.basename(file),
    size: stat.size,
    sizeHuman: humanSize(stat.size),
    date: dateFromName(path.basename(file)),
  };
}

/**
 * Restore the database from a backup file. This is destructive: `--clean`
 * drops and recreates every table. It is atomic (`--single-transaction`), so a
 * failure rolls back and leaves the database unchanged.
 */
export async function restoreBackup(file: string): Promise<void> {
  if (!isBackupFile(file)) {
    throw new Error("Arquivo de backup inválido.");
  }
  const filePath = path.join(/*turbopackIgnore: true*/ BACKUP_DIR, file);
  await fs.access(/*turbopackIgnore: true*/ filePath).catch(() => {
    throw new Error("Arquivo de backup não encontrado.");
  });

  const creds = pgCredentials();
  await run("pg_restore", [
    "-h", creds.host,
    "-p", creds.port,
    "-U", creds.user,
    "-d", creds.db,
    "--clean",
    "--no-owner",
    "--no-privileges",
    "--single-transaction",
    filePath,
  ], { PGPASSWORD: creds.password });
}

/** Delete a single backup file. */
export async function deleteBackup(file: string): Promise<void> {
  if (!isBackupFile(file)) {
    throw new Error("Arquivo de backup inválido.");
  }
  const filePath = path.join(/*turbopackIgnore: true*/ BACKUP_DIR, file);
  await fs.unlink(/*turbopackIgnore: true*/ filePath).catch(() => {
    throw new Error("Arquivo de backup não encontrado.");
  });
}
