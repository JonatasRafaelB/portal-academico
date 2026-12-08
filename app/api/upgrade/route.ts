// Upgrade API — POST /api/upgrade (and GET for version info).
//
// The administrator uploads a zip that contains a *new full version* of the
// project. The server validates the archive, stores it under releases/, extracts
// it over the current project, and rebuilds + restarts the server.
//
// Restart semantics (depend on the deployment):
//   - Docker: the server builds in-process, then exits; the container runtime
//     restarts it with the fresh build (requires `restart: always`).
//   - Host: a detached child process builds and starts the new server while the
//     current server exits.
//   - Development: the dev server recompiles automatically, so no build/restart.
//
// Access: administrators only.
import { requireRole, authErrorResponse } from "@/auth/authorize";
import { logAudit } from "@/lib/audit";
import { badRequest, created, ok, internal } from "@/lib/responses";
import { APP_VERSION } from "@/lib/version";
import {
  APP_ROOT,
  RELEASES_DIR,
  MAX_UPLOAD_SIZE,
  isZipBuffer,
  parseUpgradeZip,
  extractUpgradeZip,
  storeRelease,
  isDocker,
  buildApp,
} from "@/lib/upgrade";
import JSZip from "jszip";
import fs from "fs/promises";
import path from "path";
import { spawn } from "child_process";

export async function GET() {
  try {
    await requireRole("ADMINISTRATOR");
    let releases: string[] = [];
    try {
      releases = await fs.readdir(RELEASES_DIR);
    } catch {
      releases = [];
    }
    return ok({ currentVersion: APP_VERSION, releases });
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    return internal();
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole("ADMINISTRATOR");

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return badRequest("Informe o arquivo zip do projeto para atualizar.");
    }
    if (file.size === 0) {
      return badRequest("O arquivo está vazio.");
    }
    if (file.size > MAX_UPLOAD_SIZE) {
      return badRequest("O arquivo excede o tamanho máximo permitido (200 MB).");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isZipBuffer(buffer)) {
      return badRequest("O arquivo não é um zip válido. Envie um arquivo .zip.");
    }

    const info = await parseUpgradeZip(buffer);
    const zip = new JSZip();
    await zip.loadAsync(buffer);

    // Persist the release, then apply it over the current project.
    const releaseFile = await storeRelease(buffer, info.version, file.name ?? "project.zip");
    await extractUpgradeZip(zip, info.root);

    await logAudit(
      session.userId!,
      "Upgrade",
      releaseFile,
      "CREATE",
      {
        from: APP_VERSION,
        to: info.version,
        releaseFile,
        fileName: file.name ?? "project.zip",
      }
    );

    const payload = {
      currentVersion: APP_VERSION,
      newVersion: info.version,
      releaseFile,
      restart: process.env.NODE_ENV !== "development",
    };

    // In development the dev server recompiles on its own — nothing to restart.
    if (process.env.NODE_ENV === "development") {
      return created(payload);
    }

    // Production: the server restarts after this response is sent.
    const res = created(payload);
    if (isDocker()) {
      // Build in-process, then exit only on success so a failed build keeps the
      // currently running (old) version up. The container runtime restarts the
      // app with the fresh build.
      setTimeout(() => {
        try {
          buildApp();
          process.exit(0);
        } catch (e) {
          console.error("[upgrade] build failed; keeping the previous version.", e);
        }
      }, 1000);
    } else {
      // Host: spawn a detached child that builds and starts the new server, then
      // exit the current server.
      setTimeout(() => {
        const child = spawn(
          process.execPath,
          [path.join(APP_ROOT, "scripts", "upgrade-restart.js")],
          { cwd: APP_ROOT, detached: true, stdio: "ignore" }
        );
        child.unref();
        process.exit(0);
      }, 1000);
    }
    return res;
  } catch (err) {
    if (err instanceof Error && "status" in err) return authErrorResponse(err as any);
    if (err instanceof Error) {
      console.error("upgrade error:", err);
      return badRequest(err.message);
    }
    return internal();
  }
}
