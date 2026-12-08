const { startEdge } = require("./cdp");
const { CDP, fetchJson } = require("./cdp");
async function main() {
  const edge = startEdge();
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { await fetchJson("http://localhost:9335/json/version"); ready = true; break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!ready) { edge.kill(); process.exit(1); }
  const list = (await fetchJson("http://localhost:9335/json/list")).body;
  const page = list.find((p) => p.type === "page") || list.find((p) => p.webSocketDebuggerUrl);
  console.log("Connecting to:", page.type, page.url, page.webSocketDebuggerUrl);
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  for (const method of ["Target.enable", "Page.enable", "Runtime.enable"]) {
    try {
      await cdp.send(method);
      console.log(method, "-> OK");
    } catch (e) {
      console.log(method, "-> ERR:", e.message);
    }
  }
  try {
    const raw = await cdp.send("Runtime.evaluate", { expression: "1+1", awaitPromise: true, returnByValue: true });
    console.log("raw eval result:", JSON.stringify(raw));
  } catch (e) {
    console.log("eval raw -> ERR:", e.message);
  }
  cdp.close(); edge.kill(); process.exit(0);
}
main().catch((e) => { console.error("ERR", e); process.exit(1); });
