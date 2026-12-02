const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModule } = require("./helpers/load-ts-module.cjs");
const guard = loadModule("apps/web/src/lib/admin-api-guard.ts");

const env = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service-role",
};
function request(token = "access-token") {
  return new Request("http://localhost/api/admin/post-artwork", token ? { headers: { Authorization: `Bearer ${token}` } } : {});
}
function fetchSequence(...responses) {
  let index = 0;
  return async (url, options) => {
    const response = responses[Math.min(index++, responses.length - 1)];
    assert.match(url, index === 1 ? /auth\/v1\/user$/ : /rest\/v1\/user_roles\?/);
    if (index === 1) {
      assert.equal(options.headers.Authorization, "Bearer access-token");
      assert.equal(options.headers.apikey, "anon");
    }
    if (index === 2) {
      assert.equal(options.headers.Authorization, "Bearer service-role");
      assert.equal(options.headers.apikey, "service-role");
      const query = new URL(url).searchParams;
      assert.equal(query.get("user_id"), "eq.u1");
      assert.equal(query.get("select"), "role");
      assert.equal(query.get("limit"), "1");
    }
    return new Response(JSON.stringify(response.body), { status: response.status ?? 200 });
  };
}

for (const role of ["super_admin", "admin", "post_admin"]) {
  test(`${role} is allowed from user_roles`, async () => {
    const decision = await guard.authorizeAdmin(request(), { env, fetchImpl: fetchSequence({ body: { id: "u1" } }, { body: [{ role }] }) });
    assert.deepEqual(decision, { allowed: true, via: "supabase", role });
  });
}

test("print_admin is refused for the default admin guard", async () => {
  const decision = await guard.authorizeAdmin(request(), { env, fetchImpl: fetchSequence({ body: { id: "u1", app_metadata: { role: "admin" } } }, { body: [{ role: "print_admin" }] }) });
  assert.deepEqual(decision, { allowed: false, status: 403, reason: "not-staff" });
});

test("allowedRoles overrides the default role allowlist for a route", async () => {
  const decision = await guard.authorizeAdmin(request(), {
    env,
    allowedRoles: ["print_admin"],
    fetchImpl: fetchSequence({ body: { id: "u1" } }, { body: [{ role: "print_admin" }] }),
  });
  assert.deepEqual(decision, { allowed: true, via: "supabase", role: "print_admin" });
});

test("browser metadata cannot promote a user without a user_roles row", async () => {
  const decision = await guard.authorizeAdmin(request(), { env, fetchImpl: fetchSequence({ body: { id: "u1", app_metadata: { role: "admin" }, user_metadata: { role: "admin" } } }, { body: [] }) });
  assert.deepEqual(decision, { allowed: false, status: 403, reason: "not-staff" });
});

test("an invalid Supabase token is 401 and anonymous is 401", async () => {
  const invalid = await guard.authorizeAdmin(request(), { env, fetchImpl: fetchSequence({ body: { message: "invalid" }, status: 401 }) });
  assert.deepEqual(invalid, { allowed: false, status: 401, reason: "bad-token" });
  const anonymous = await guard.authorizeAdmin(request(null), { env });
  assert.deepEqual(anonymous, { allowed: false, status: 401, reason: "no-credentials" });
});

test("a user_roles endpoint failure is a stable 401 and never trusts metadata", async () => {
  const decision = await guard.authorizeAdmin(request(), {
    env,
    fetchImpl: fetchSequence(
      { body: { id: "u1", app_metadata: { role: "admin" }, user_metadata: { role: "admin" } } },
      { body: { message: "temporary database failure" }, status: 503 },
    ),
  });
  assert.deepEqual(decision, { allowed: false, status: 401, reason: "bad-token" });
});

test("an empty or invalid role row is refused", async () => {
  for (const row of [{ role: "" }, { role: "owner" }, {}]) {
    const decision = await guard.authorizeAdmin(request(), {
      env,
      fetchImpl: fetchSequence({ body: { id: "u1" } }, { body: [row] }),
    });
    assert.deepEqual(decision, { allowed: false, status: 403, reason: "not-staff" });
  }
});

test("missing server configuration is 503", async () => {
  const decision = await guard.authorizeAdmin(request(), { env: { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY } });
  assert.deepEqual(decision, { allowed: false, status: 503, reason: "not-configured" });
});

test("unauthorized response is cache-free and preserves the reason", async () => {
  const response = guard.unauthorizedResponse({ allowed: false, status: 403, reason: "not-staff" });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { error: "unauthorized", reason: "not-staff" });
});

test("live anonymous guard endpoint refuses access when a server is available", async (t) => {
  const origin = process.env.MH_TEST_ORIGIN ?? "http://127.0.0.1:3000";
  try {
    const response = await fetch(`${origin}/api/admin/search-misses`);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).error, "unauthorized");
  } catch {
    t.skip(`no server on ${origin}`);
  }
});
