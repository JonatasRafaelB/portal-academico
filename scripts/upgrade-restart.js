// Detached child process that takes over the server after an upgrade when the
// app runs on a host (not in Docker). The parent (current) server has already
// exited, so this process can safely rewrite .next and bind the port.
//
// It installs dependencies, regenerates the Prisma client, rebuilds the app, and
// starts the production server — which then becomes the new, running server.
"use strict";

const { execFileSync, spawn } = require("child_process");
const path = require("path");

const APP_ROOT = process.cwd();

function run(cmd, args) {
  console.log(`[upgrade] ${cmd} ${args.join(" ")}`);
  try {
    execFileSync(cmd, args, { cwd: APP_ROOT, stdio: "inherit", shell: true });
  } catch (e) {
    console.error(`[upgrade] failed: ${cmd} ${args.join(" ")}`);
    if (e && e.stderr) console.error(e.stderr.toString());
    process.exit(1);
  }
}

(async () => {
  // Install dependencies (no-op when package.json is unchanged).
  run("npm", ["install"]);

  // Regenerate the Prisma client from the new schema (best-effort).
  try {
    execFileSync("npx", ["prisma", "generate"], { cwd: APP_ROOT, stdio: "inherit", shell: true });
  } catch (e) {
    console.warn("[upgrade] prisma generate failed (continuing):", e && e.message);
  }

  // Rebuild the app.
  run("npx", ["next", "build"]);

  // Start the production server — this process becomes the new server.
  const server = spawn("npx", ["next", "start"], { cwd: APP_ROOT, stdio: "inherit", shell: true });
  server.on("exit", (code) => process.exit(code ?? 0));
})();
