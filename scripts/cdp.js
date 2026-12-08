// CDP (Chrome DevTools Protocol) client for driving headless Edge to test the app.
// Uses Node 26's built-in WebSocket. Connects to the browser, creates a fresh page
// target, and attaches to it (with a sessionId). Page-context fetches carry the
// browser's session cookies automatically.
const { spawn } = require("child_process");
const os = require("os");
const path = require("path");

const EDGE = "C:\\Program Files (x86)\\Microsoft\\EdgeCore\\158.0.4370.61\\msedge.exe";
const PORT = 9335;
const BASE = "http://localhost:3000";

function startEdge(port = PORT) {
  const userDir = path.join(os.tmpdir(), "edge-cdp-" + Date.now());
  const proc = spawn(EDGE, [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    `--user-data-dir=${userDir}`,
    "about:blank",
  ], { stdio: "ignore" });
  proc.on("error", (e) => { console.error("Edge spawn error:", e.message); process.exit(1); });
  return proc;
}

async function fetchJson(url) {
  const res = await fetch(url);
  return { status: res.status, body: await res.json().catch(() => null) };
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.sessionId = null; // set after attaching to a page target
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onclose = () => reject(new Error("ws closed"));
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        } else if (msg.method && this.handlers.has(msg.method)) {
          this.handlers.get(msg.method)(msg.params);
        }
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    const msg = { id, method };
    if (params && Object.keys(params).length) msg.params = params;
    if (this.sessionId) msg.sessionId = this.sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(msg));
    });
  }
  on(method, cb) { this.handlers.set(method, cb); }
  async eval(expression) {
    const { result } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error("Page eval error: " + JSON.stringify(result.exceptionDetails));
    return result?.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

// Connect to the browser, create a fresh page target, attach to it. Returns a CDP
// client bound to that page session.
async function newPage(port = PORT) {
  const list = (await fetchJson(`http://localhost:${port}/json/list`)).body;
  const anyPage = list.find((p) => p.type === "page") || list.find((p) => p.webSocketDebuggerUrl);
  if (!anyPage || !anyPage.webSocketDebuggerUrl) {
    throw new Error("No CDP target found: " + JSON.stringify(list.map((p) => p.type)));
  }
  const cdp = new CDP(anyPage.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  return cdp;
}

// Navigate by setting location.href (Runtime only — Page.goto is unavailable on
// this page-target connection, and the connection persists across navigations).
async function go(cdp, url) {
  await cdp.eval(`window.location.assign(${JSON.stringify(url)}); true`);
  await new Promise((r) => setTimeout(r, 1500));
}

async function login(cdp, email, password) {
  await go(cdp, BASE + "/login");
  // Wait until the login form is rendered (dev server compiles on first hit).
  const deadline = Date.now() + 45000;
  let hasForm = false;
  while (Date.now() < deadline) {
    hasForm = await cdp.eval(`!!document.getElementById("email")`);
    if (hasForm) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!hasForm) throw new Error("Login form did not appear");
  await cdp.eval(`
    (() => {
      const email = document.getElementById("email");
      const password = document.getElementById("password");
      const setter = (el, value) => {
        const proto = Object.getPrototypeOf(el);
        const desc = Object.getOwnPropertyDescriptor(proto, "value");
        desc.set.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      setter(email, ${JSON.stringify(email)});
      setter(password, ${JSON.stringify(password)});
      document.querySelector("form").requestSubmit();
      return true;
    })()
  `);
  const start = Date.now();
  let href;
  while (Date.now() - start < 20000) {
    href = await cdp.eval("location.href");
    if (href !== BASE + "/login") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  return href;
}

module.exports = { startEdge, newPage, login, CDP, fetchJson, BASE, PORT };
