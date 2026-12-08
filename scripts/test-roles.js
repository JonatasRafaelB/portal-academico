// End-to-end role/authorization test via CDP.
// Each role runs in a fresh browser (own port + user-data-dir => isolated cookies),
// logs in, then hits the key endpoints and checks the expected status codes.
const { startEdge, newPage, login, BASE } = require("./cdp");

// Role hierarchy: USER/STUDENT=0 < COORDINATOR=1 < ADMINISTRATOR=2.
// requireRole(min) passes when level >= min.
const ROLES = [
  {
    name: "ADMINISTRATOR",
    email: "admin@test.com",
    password: "admin123",
    upgrade: 200,
    dashboard: 200,
    classes: 200,
    users: 200,
    config: 200,
    audit: 200,
  },
  {
    name: "COORDINATOR",
    email: "coordinator@test.com",
    password: "coordinator123",
    upgrade: 403,
    dashboard: 200,
    classes: 200,
    users: 200,
    config: 403,
    audit: 403,
  },
  {
    name: "USER (Teacher)",
    email: "teacher@test.com",
    password: "teacher123",
    upgrade: 403,
    dashboard: 200,
    classes: 200,
    users: 403,
    config: 403,
    audit: 403,
  },
  {
    name: "STUDENT",
    email: "student@test.com",
    password: "student123",
    upgrade: 403,
    dashboard: 200,
    classes: 200,
    users: 403,
    config: 403,
    audit: 403,
  },
];

// Endpoint path -> label (checked for every role).
const ENDPOINTS = [
  { path: "/api/upgrade", label: "upgrade" },
  { path: "/api/dashboard", label: "dashboard" },
  { path: "/api/classes", label: "classes" },
  { path: "/api/users", label: "users" },
  { path: "/api/config", label: "config" },
  { path: "/api/audit-logs", label: "audit" },
];

async function getStatusCode(cdp, path) {
  return cdp.eval(`(async () => {
    const res = await fetch(${JSON.stringify(path)});
    return res.status;
  })()`);
}

async function testRole(role, port) {
  const edge = startEdge(port);
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(`http://localhost:${port}/json/version`);
      ready = true;
      break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!ready) {
    edge.kill();
    throw new Error("Edge did not start on port " + port + " for " + role.name);
  }
  const cdp = await newPage(port);
  const href = await login(cdp, role.email, role.password);
  const loggedIn = href !== BASE + "/login";
  const results = { name: role.name, email: role.email, loggedIn, landing: href, checks: {} };
  for (const ep of ENDPOINTS) {
    const status = await getStatusCode(cdp, ep.path);
    results.checks[ep.label] = { got: status, expected: role[ep.label], pass: status === role[ep.label] };
  }
  cdp.close();
  edge.kill();
  return results;
}

(async () => {
  let allPass = true;
  const ports = [9335, 9336, 9337, 9338];
  for (let i = 0; i < ROLES.length; i++) {
    const role = ROLES[i];
    const r = await testRole(role, ports[i]);
    console.log(`\n=== ${role.name} (${r.email}) ===`);
    console.log(`  logged in: ${r.loggedIn} | landing: ${r.landing}`);
    if (!r.loggedIn) allPass = false;
    for (const [label, c] of Object.entries(r.checks)) {
      if (!c.pass) allPass = false;
      console.log(`  [${c.pass ? "PASS" : "FAIL"}] ${label}: got ${c.got}, expected ${c.expected}`);
    }
  }
  console.log("\n" + (allPass ? "ALL ROLE TESTS PASSED" : "SOME ROLE TESTS FAILED"));
  process.exit(allPass ? 0 : 1);
})().catch((e) => {
  console.error("ERR", e);
  process.exit(1);
});
