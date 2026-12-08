// End-to-end upgrade POST test via the CDP browser (admin session).
// Builds a small, safe zip from the real project files (package.json + schema,
// so extraction is a no-op for those) plus a marker file, then POSTs it to
// /api/upgrade and verifies the response + that the release was stored.
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const { startEdge, newPage, login, BASE } = require("./cdp");

const ROOT = path.join(__dirname, "..");

async function buildZip() {
  const zip = new JSZip();
  zip.file("package.json", fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  zip.file("prisma/schema.prisma", fs.readFileSync(path.join(ROOT, "prisma", "schema.prisma"), "utf8"));
  zip.file("app/_upgrade_test_marker.txt", "upgrade test marker");
  return zip.generateAsync({ type: "nodebuffer" });
}

async function main() {
  const buf = await buildZip();
  const b64 = buf.toString("base64");
  console.log("Zip size:", buf.length, "bytes; base64 length:", b64.length);

  const edge = startEdge();
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { await fetch("http://localhost:9335/json/version"); ready = true; break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!ready) { edge.kill(); process.exit(1); }
  const cdp = await newPage();
  const href = await login(cdp, "admin@escola.com", "admin123");
  console.log("Logged in, URL:", href);

  // POST the upgrade via the page's fetch (carries the admin session cookie).
  const result = await cdp.eval(`
    (async () => {
      const b64 = ${JSON.stringify(b64)};
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([new Blob([bytes])], "upgrade-test.zip", { type: "application/zip" });
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upgrade", { method: "POST", body: fd });
      return { status: res.status, text: await res.text() };
    })()
  `);
  console.log("POST /api/upgrade:", JSON.stringify(result));

  // Verify the release was stored (GET lists releases).
  const getRes = await cdp.eval(`fetch("/api/upgrade").then(r => r.text().then(t => "STATUS:" + r.status + " TEXT:[" + t + "]"))`);
  console.log("GET /api/upgrade after POST:", getRes);

  cdp.close();
  edge.kill();
  process.exit(0);
}

main().catch((e) => { console.error("ERR", e); process.exit(1); });
