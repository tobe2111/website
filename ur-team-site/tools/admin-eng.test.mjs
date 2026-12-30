// 유어팀 관리자 ↔ 광고 서버 창구 (/api/admin/eng · /admin/ads-go): 사장님만, 입장권은 우리 확인 주소를 통과하고, 광고 서버가 안 되면 안 된다고 말한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
const st = new URL("../static/", import.meta.url), dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("_worker.js", st), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const V = "ab".repeat(32), exp = String(Date.now() + 1e8), sign = (s) => createHmac("sha256", Buffer.from(V, "hex")).update(s).digest("base64url");
const boss = `ut_admin=${exp}.${sign("admin|" + exp)}`, mech = `ut_admin=${exp}.helper.${sign("admin|" + exp + "|helper")}`;
const kv = { async get(k, t) { const v = { "admin:cred": { salt: "00", verify: V }, "admin:users": { list: [{ id: "helper", perms: ["dash", "inbox"] }] } }[k]; return v == null ? null : t === "json" ? v : JSON.stringify(v); }, async put() {}, async list() { return { keys: [], list_complete: true }; } };
const env = { ADMIN: kv, SESSION_SECRET: "s".repeat(32), ASSETS: { fetch: async () => new Response("") } };
const call = (path, cookie = "", body) => worker.fetch(new Request("https://ur-team.com" + path, { method: body ? "POST" : "GET", headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {}, passThroughOnException() {} });
let asked = [], answer = () => new Response('{"ok":true,"ads":null}');
globalThis.fetch = async (u, o) => { asked.push([String(u), o]); return answer(); };

test("사장님만 자료를 받고, 들고 간 입장권은 우리 확인 주소를 통과한다", async () => {
  assert.equal((await call("/api/admin/eng")).status, 401);
  assert.equal((await call("/api/admin/eng", mech)).status, 403, "추가 관리자는 못 본다");
  assert.equal(asked.length, 0, "권한이 없으면 광고 서버에 묻지도 않는다");
  assert.equal((await call("/api/admin/eng?fresh=1", boss)).status, 200);
  const [u, o] = asked[0]; assert.equal(u, "https://app.ur-team.com/super/bridge?fresh=1"); assert.equal(o.headers["x-ur-origin"], "https://ads.ur-team.com"); assert.equal(o.headers.cookie, undefined, "관리자 로그인 쿠키는 넘기지 않는다");
  assert.equal((await (await call("/api/sso-check?t=" + encodeURIComponent(o.headers["x-ur-ticket"]))).json()).id, "tobe2111");
  await call("/api/admin/eng", boss, { op: "sent", key: "n1", ym: "2026-11" }); assert.equal(asked[1][1].method, "POST"); assert.match(asked[1][1].body, /"sent"/);
});
test("광고 서버가 말한 까닭은 그대로, 고장이면 502", async () => {
  answer = () => new Response('{"error":"주소가 없습니다"}', { status: 400 }); let r = await call("/api/admin/eng", boss, { op: "mail", key: "n1" }); assert.equal(r.status, 400); assert.equal((await r.json()).error, "주소가 없습니다");
  for (const a of [() => new Response("<html>", { status: 200 }), () => new Response('{"error":"ticket"}', { status: 403 }), () => { throw new Error("끊김"); }]) { answer = a; r = await call("/api/admin/eng", boss); assert.equal(r.status, 502); }
});
test("바로 열기: 정해진 모양의 주소만 넘긴다", async () => {
  const go = async (to, c = boss) => { const r = await call("/admin/ads-go" + to, c); return r.status === 303 ? new URL(r.headers.get("location")) : r.status; };
  assert.equal(await go("", mech), 403);
  let u = await go("?to=" + encodeURIComponent("/super/gads#g-1")); assert.equal(u.host, "ads.ur-team.com"); assert.equal(u.searchParams.get("to"), "/super/gads#g-1");
  for (const x of ["https://evil.com", "//evil.com", "/account"]) assert.equal((await go("?to=" + encodeURIComponent(x))).searchParams.get("to"), null);
});
test("상담창과 광고 주소는 새 엔진으로 바로 간다 (옛 주소로 돌려보내지 않음)", async () => {
  asked = []; answer = () => new Response("{}");
  await call("/chat/config?site=urteam"); await call("/chat/ask", "", { q: "a" });
  assert.deepEqual(asked.map((x) => x[0]), ["https://app.ur-team.com/chat/config?site=urteam", "https://app.ur-team.com/chat/ask"]); assert.equal(asked[1][1].method, "POST");
});
