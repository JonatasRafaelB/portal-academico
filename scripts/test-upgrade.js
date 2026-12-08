// Test: log in as admin via CDP browser, verify session + upgrade GET endpoint.
const { startEdge, newPage, login, fetchJson, BASE } = require("./cdp");

async function main() {
  const edge = startEdge();
  // Wait for the CDP endpoint to come up.
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      await fetchJson(`http://localhost:9335/json/version`);
      ready = true;
      break;
    } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!ready) { console.error("Edge CDP never came up"); edge.kill(); process.exit(1); }
  console.log("Edge CDP up");

  const cdp = await newPage();
  const href = await login(cdp, "admin@escola.com", "admin123");
  console.log("After login URL:", href);

  const session = await cdp.eval(`fetch("/api/auth/session").then(r=>r.json()).then(d=>JSON.stringify(d))`);
  console.log("Session:", session);

  const upgrade = await cdp.eval(`fetch("/api/upgrade").then(r => r.text().then(t => "STATUS:" + r.status + " LEN:" + t.length + " TEXT:[" + t + "]"))`);
  console.log("GET /api/upgrade:", upgrade);

  cdp.close();
  edge.kill();
  process.exit(0);
}

main().catch((e) => { console.error("ERR", e); process.exit(1); });
