// 유어팀 관리자 로그인 표시(쿠키): 서버에만 있는 값으로 서명하고, 비밀번호를 바꾸면 모두 풀린다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";

const SRC = new URL("../../ur-team-site/dist/_worker.js", import.meta.url);
const worker = (await import(SRC)).default;
const text = readFileSync(SRC, "utf8");
const inCode = text.match(/const ADMIN_VERIFY = "([0-9a-f]{64})"/)?.[1];
const O = "https://ur-team.com";
const kv = (init = {}) => { const m = new Map(Object.entries(init)); return { m,
  get: async (k, t) => { const v = m.get(k); return v == null ? null : t === "json" || (t && t.type === "json") ? JSON.parse(v) : v; },
  put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [], list_complete: true }) }; };
const cred = (pw, salt = "ab".repeat(16)) => JSON.stringify({ salt, verify: createHash("sha256").update(pbkdf2Sync(pw, Buffer.from(salt, "hex"), 100000, 32, "sha256")).digest("hex") });
const ctx = { waitUntil() {}, passThroughOnException() {} };
const call = (env, path, init = {}) => worker.fetch(new Request(O + path, init), { ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) }, ...env }, ctx);
const me = async (env, cookie) => (await call(env, "/api/admin/me", { headers: { cookie } })).status;
const login = async (env, pw) => { const r = await call(env, "/admin/login", { method: "POST", body: new URLSearchParams({ id: "tobe2111", pw }), headers: { "content-type": "application/x-www-form-urlencoded" } });
  return { status: r.status, cookie: (r.headers.getSetCookie().find((c) => c.startsWith("ut_admin=")) || "").split(";")[0] }; };
const made = (key, exp = Date.now() + 3600e3) => `ut_admin=${exp}.${createHmac("sha256", key).update("admin|" + exp).digest("base64url")}`;

test("맞는 비밀번호로 들어간 표시는 통하고, 비밀번호가 바뀌면 풀린다", async () => {
  const env = { ADMIN: kv({ "admin:cred": cred("pw-for-test-1") }), SESSION_SECRET: "server-only" };
  assert.equal((await login(env, "wrong-password")).status, 401);
  const a = await login(env, "pw-for-test-1");
  assert.equal(a.status, 303);
  assert.equal(await me(env, a.cookie), 200);
  env.ADMIN.m.set("admin:cred", cred("pw-for-test-2"));
  assert.equal(await me(env, a.cookie), 401);
});

test("저장된 확인 값만 알아서는 표시를 못 만든다", async () => {
  const c = cred("pw-for-test-1"), key = Buffer.from(JSON.parse(c).verify, "hex");
  for (const env of [{ ADMIN: kv({ "admin:cred": c }), SESSION_SECRET: "server-only" }, { ADMIN: kv({ "admin:cred": c }), TOSS_SECRET_KEY: "server-only" }]) assert.equal(await me(env, made(key)), 401);
});

test("코드에 적힌 값으로는 어떤 경우에도 못 들어간다", async () => {
  if (!inCode) return; // 지워졌으면 볼 것이 없다
  const key = Buffer.from(inCode, "hex");
  for (const env of [{ ADMIN: kv(), SESSION_SECRET: "server-only" }, { ADMIN: kv(), TOSS_SECRET_KEY: "server-only" }, { ADMIN: kv() }, {}]) assert.equal(await me(env, made(key)), 401);
});
