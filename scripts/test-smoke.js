// Post-reset smoke test: confirm the dev server is healthy and can connect to the
// freshly reset (empty) database.
const { startEdge, newPage, BASE } = require("./cdp");

(async () => {
  const edge = startEdge(9339);
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      await fetch("http://localhost:9339/json/version");
      ready = true;
      break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!ready) {
    edge.kill();
    throw new Error("Edge did not start on port 9339");
  }
  const cdp = await newPage(9339);
  await cdp.eval(`window.location.assign(${JSON.stringify(BASE + "/")}); true`);
  await new Promise((r) => setTimeout(r, 1500));
  // Give the page time to render (dev server may recompile on first hit).
  const deadline = Date.now() + 30000;
  let bodyLen = 0;
  while (Date.now() < deadline) {
    bodyLen = await cdp.eval("document.body ? document.body.innerHTML.length : 0");
    if (bodyLen > 0) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log("home page body length:", bodyLen, bodyLen > 0 ? "(renders)" : "(EMPTY - possible issue)");
  const dash = await cdp.eval(`(async () => { const r = await fetch('/api/dashboard'); return r.status; })()`);
  console.log("GET /api/dashboard (unauthenticated):", dash, "(expect 401)");
  const login = await cdp.eval(`(async () => { const r = await fetch('/login', { method: 'GET' }); return r.status; })()`);
  console.log("GET /login:", login, "(expect 200)");
  cdp.close();
  edge.kill();
  process.exit(0);
})().catch((e) => {
  console.error("ERR", e);
  process.exit(1);
});
