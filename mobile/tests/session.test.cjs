const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
function fixture() {
  let saved = null;
  const calls = [];
  const queue = [];
  const secure = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: async () => saved,
    setItemAsync: async (k, v) => {
      saved = v;
    },
    deleteItemAsync: async () => {
      saved = null;
    },
  };
  const exports = {};
  const compiled = ts.transpileModule(fs.readFileSync("src/api.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => {
      assert.equal(name, "expo-secure-store");
      return secure;
    },
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url, options) => {
      calls.push({ url, options });
      const next = queue.shift();
      assert.ok(next, "unexpected request");
      if (typeof next === "function") return next();
      return {
        ok: next.status < 400,
        status: next.status,
        json: async () => next.data,
      };
    },
  });
  return {
    api: exports,
    calls,
    queue,
    get saved() {
      return saved;
    },
    set saved(v) {
      saved = v;
    },
  };
}
async function login(f) {
  f.queue.push(
    {
      status: 200,
      data: { session_token: "secret-token", csrf: "csrf-value" },
    },
    { status: 200, data: { name: "tester", csrf: "csrf-value" } },
  );
  await f.api.signIn("tester", "password-only-in-login", false, "");
}
test("sign-in stores only session credentials and sends authenticated CSRF requests", async () => {
  const f = fixture();
  await login(f);
  assert.deepEqual(JSON.parse(f.saved), {
    token: "secret-token",
    csrf: "csrf-value",
  });
  assert.ok(!f.saved.includes("password"));
  f.queue.push({ status: 200, data: { items: [] } });
  await f.api.request("/api/items", "POST", { name: "Beans" });
  assert.equal(f.calls[2].options.headers.Authorization, "Bearer secret-token");
  assert.equal(f.calls[2].options.headers["X-CSRF-Token"], "csrf-value");
  assert.equal(
    f.calls[2].options.headers.Origin,
    "https://www.pantriportal.com",
  );
  assert.equal(f.calls[2].options.credentials, "omit");
});
test("approval-pending signup stores no session", async () => {
  const f = fixture();
  f.queue.push({
    status: 202,
    data: { pending: true, message: "Waiting for household approval" },
  });
  await assert.rejects(
    f.api.signIn("tester", "long-password", true, "INVITE"),
    /Waiting for household approval/,
  );
  assert.equal(f.saved, null);
});
test("expired session clears secure storage and notifies the app", async () => {
  const f = fixture();
  await login(f);
  let notified = false;
  f.api.onExpired(() => {
    notified = true;
  });
  f.queue.push({ status: 401, data: { error: "Sign in again" } });
  await assert.rejects(f.api.request("/api/items"), /Sign in again/);
  assert.equal(f.saved, null);
  assert.equal(notified, true);
});
test("server revocation must succeed before local sign-out", async () => {
  const f = fixture();
  await login(f);
  f.queue.push({ status: 503, data: { error: "Offline" } });
  await assert.rejects(f.api.signOut(), /Offline/);
  assert.ok(f.saved);
  f.queue.push({ status: 200, data: { ok: true } });
  await f.api.signOut();
  assert.equal(f.saved, null);
});
test("images attach credentials only to private first-party media", async () => {
  const f = fixture();
  await login(f);
  assert.equal(
    f.api.photoSource("/media/photo.jpg").headers.Authorization,
    "Bearer secret-token",
  );
  assert.equal(
    f.api.photoSource("https://images.openfoodfacts.org/test.jpg").headers,
    undefined,
  );
  assert.equal(f.api.photoSource("http://insecure.example/a.jpg"), undefined);
});
test("requests cannot escape the API origin", async () => {
  const f = fixture();
  await assert.rejects(
    f.api.request("https://evil.example/api/"),
    /Invalid API route/,
  );
  await assert.rejects(f.api.request("/api/../media/a"), /Invalid API route/);
  assert.equal(f.calls.length, 0);
});
test("late results are rejected after account cleanup", async () => {
  const f = fixture();
  await login(f);
  let resolve;
  f.queue.push(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const pending = f.api.request("/api/items");
  await f.api.clearSession();
  resolve({
    ok: true,
    status: 200,
    json: async () => ({ items: ["private"] }),
  });
  await assert.rejects(pending, /Account changed/);
});
test("server errors are surfaced without saving optimistic changes", async () => {
  const f = fixture();
  f.queue.push({
    status: 409,
    data: { error: "This record changed. Reload it." },
  });
  await assert.rejects(
    f.api.request("/api/medicine/records/123", "PUT", {}),
    /This record changed/,
  );
});
