const { startEdge } = require("./cdp");
async function main() {
  const edge = startEdge();
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch("http://localhost:9335/json/version", { method: "GET" }); if (r.ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log("ready:", ready);
  if (!ready) { edge.kill(); process.exit(1); }
  const listRes = await fetch("http://localhost:9335/json/list");
  const list = await listRes.text();
  console.log("=== /json/list ===\n" + list);
  edge.kill(); process.exit(0);
}
main().catch((e) => { console.error("ERR", e); process.exit(1); });
