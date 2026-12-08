// Minimal HTTP client for testing the app's REST API (NextAuth JWT session).
// Usage: node api-test.js <email> <password>
// Prints the login result and, if logged in, runs a few checks.
const BASE = "http://localhost:3000";

class Client {
  constructor() { this.cookies = {}; }
  setCookies(res) {
    const raw = res.headers.getSetCookie?.();
    if (!raw) return;
    for (const c of raw) {
      const pair = c.split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) {
        let value = pair.slice(i + 1).trim();
        try { value = decodeURIComponent(value); } catch { /* keep raw */ }
        this.cookies[pair.slice(0, i).trim()] = value;
      }
    }
  }
  async request(url, opts = {}) {
    const headers = { ...opts.headers };
    const cookieStr = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
    if (cookieStr) headers["Cookie"] = cookieStr;
    if (url.includes("signin") || url.includes("callback")) {
      console.log("  [req] Cookie header:", headers["Cookie"]);
      console.log("  [req] body:", opts.body);
    }
    const res = await fetch(BASE + url, opts);
    this.setCookies(res);
    return res;
  }
  async json(url, opts = {}) {
    const res = await this.request(url, opts);
    let body = null;
    try { body = await res.json(); } catch {}
    return { res, body };
  }
  async login(email, password) {
    const { body: csrfBody } = await this.json("/api/auth/csrf");
    const csrfToken = csrfBody?.csrfToken;
    console.log("  [login] csrfToken from body:", csrfToken);
    console.log("  [login] csrf cookie:", this.cookies["next-auth.csrf-token"]);
    const body = JSON.stringify({
      provider: "credentials",
      email,
      password,
      csrfToken,
      callbackUrl: "/",
    });
    const res = await this.request("/api/auth/signin/credentials", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      redirect: "manual",
    });
    console.log("  [login] Location:", res.headers.get("location"));
    console.log("  [login] Set-Cookie:", JSON.stringify(res.headers.getSetCookie?.() || []));
    return res;
  }
  cookieNames() { return Object.keys(this.cookies); }
}

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) { console.log("usage: node api-test.js <email> <password>"); process.exit(2); }
  const c = new Client();
  const loginRes = await c.login(email, password);
  console.log("LOGIN status:", loginRes.status);
  console.log("cookies after login:", c.cookieNames());
  // Check session
  const { res: sessRes, body: sessBody } = await c.json("/api/auth/session");
  console.log("SESSION status:", sessRes.status, "body:", JSON.stringify(sessBody));
}

main().catch((e) => { console.error("ERR", e); process.exit(1); });
