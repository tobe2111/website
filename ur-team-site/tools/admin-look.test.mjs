// 점검용 열쇠: 보기만 되고, 저장 · 바깥 연결 · 연락처가 새지 않는지.   실행: node --test ur-team-site/tools/admin-look.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, copyFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-")), SRC = new URL("../static/_worker.js", import.meta.url);
copyFileSync(SRC, join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const V = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c", exp = String(Date.now() + 1e8), cookie = `ut_admin=${exp}.${createHmac("sha256", Buffer.from(V, "hex")).update("admin|" + exp).digest("base64url")}`;
function box() {
  const m = new Map(), asked = [], writes = [];
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : (t === "json" || t?.type === "json") ? JSON.parse(v) : v; }, async getWithMetadata(k, t) { return { value: await kv.get(k, t), metadata: null }; }, async put(k, v) { writes.push(k); m.set(k, String(v)); }, async delete(k) { writes.push(k); m.delete(k); },
    async list({ prefix = "" } = {}) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: null })), list_complete: true }; } };
  globalThis.fetch = async (u) => { asked.push(String(u)); return new Response(JSON.stringify({ ok: true, rows: [], chat: { t: "abcdEFGH0123456789abcdEFGH" } }), { headers: { "content-type": "application/json" } }); };
  const env = { ADMIN: kv, ACCOUNTS: kv, ASSETS: { fetch: async () => new Response("<html>관리자", { headers: { "content-type": "text/html" } }) }, TELEGRAM_BOT_TOKEN: "tg", TELEGRAM_CHAT_ID: "1", TOSS_SECRET_KEY: "test_sk_x", JLC_APP_ID: "a", JLC_ACCESS_KEY: "b", JLC_SECRET_KEY: "c", SESSION_SECRET: "s", TRACKER_CLIENT_ID: "x", TRACKER_CLIENT_SECRET: "y" };
  const go = (path, { method = "GET", key, own, body } = {}) => worker.fetch(new Request("https://ur-team.com" + path, { method, body, headers: { ...(own ? { cookie } : {}), ...(key ? { "x-check-token": key } : {}) } }), env, { waitUntil() {}, passThroughOnException() {} });
  return { m, asked, writes, go, make: async () => (await (await go("/api/admin/look", { method: "POST", own: 1 })).json()).key };
}
const PATHS = [...readFileSync(SRC, "utf8").match(/const LOOK_GET = new Set\(\[([^\]]+)\]/)[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
assert.ok(PATHS.length > 25);
test("열쇠는 사장님만 만들고, 없거나 틀리거나 끄거나 기한이 지나면 못 들어온다", async () => {
  const b = box(), st = async (key) => (await b.go("/api/admin/me", { key })).status;
  assert.equal((await b.go("/api/admin/look", { method: "POST" })).status, 401);
  const key = await b.make(); assert.match(key, /^utlook_[0-9a-f]{48}$/); assert.ok(!b.m.get("admin:look").includes(key.slice(7)));
  assert.equal(await st(key), 200); assert.equal(await st(), 401); assert.equal(await st("utlook_" + "0".repeat(48)), 401);
  const k2 = await b.make(); assert.equal(await st(key), 401); assert.equal(await st(k2), 200);
  await b.go("/api/admin/look", { method: "DELETE", own: 1 }); assert.equal(await st(k2), 401);
  const k3 = await b.make(), c = JSON.parse(b.m.get("admin:look")); b.m.set("admin:look", JSON.stringify({ ...c, exp: Date.now() - 1 })); assert.equal(await st(k3), 401);
  const k4 = await b.make(); b.m.set("admin:cred", JSON.stringify({ salt: "00", verify: "ab".repeat(32) })); assert.equal(await st(k4), 401, "비밀번호를 바꾸면 못 쓴다"); });
test("보기 말고는 모두 막는다: 저장, 파일, 백업 내려받기, 광고 서버 입장, 새 열쇠", async () => {
  const b = box(), key = await b.make(); b.m.set("bk:2026-12-28", '{"k":{}}'); const had = b.m.get("admin:look");
  for (const p of [...PATHS, "/api/admin/shop/refund", "/api/admin/password", "/admin/login"]) for (const method of ["POST", "PUT", "DELETE"]) { const r = await b.go(p, { method, key, body: method === "DELETE" ? undefined : "{}" }); assert.ok([401, 403, 429].includes(r.status) && !r.headers.get("set-cookie"), `${method} ${p} ${r.status}`); }
  for (const p of ["/admin/ads-go", "/admin/ads-go?to=/super", "/api/admin/backup?d=2026-12-28", "/api/admin/lead-file?id=a", "/api/admin/vault-file?id=a", "/api/admin/archive", "/api/admin/jlczip?code=a", "/admin/mk/", "/admin/archive/", "/api/admin/kitcost/refresh"]) assert.equal((await b.go(p, { key })).status, 403, p);
  assert.equal(b.m.get("admin:look"), had); assert.ok(b.m.has("bk:2026-12-28")); });
test("화면 자료를 열어도 아무것도 저장하지 않고 바깥(토스, 문자, JLC)을 부르지 않는다", async () => {
  const b = box(), key = await b.make(); b.m.set("shop:o:261201-0001", JSON.stringify({ id: "261201-0001", at: Date.now() - 9e8, st: "shipped", ship: { co: "cj", no: "123456789012" }, to: { name: "홍길동", phone: "010-1234-5678" }, items: [], total: 1000 })); b.writes.length = b.asked.length = 0;
  const page = await b.go("/admin/", { key }); assert.match(await page.text(), /관리자/); assert.equal(page.headers.get("set-cookie"), null);
  for (const p of PATHS) { const r = await b.go(p, { key }); assert.ok(r.status === 200, `${p} ${r.status} ${await r.clone().text()}`); }
  assert.deepEqual(b.writes.filter((k) => k !== "admin:look:seen"), []); assert.deepEqual(b.asked.filter((u) => !/\/super\/bridge|open\.er-api\.com/.test(u)), [], "공개 환율 말고는 없다"); });
test("연락처, 주소, 계좌, 링크 열쇠는 가리고 나머지는 그대로 보인다", async () => {
  const b = box(), key = await b.make(), at = Date.now();
  b.m.set("lead:x1", JSON.stringify({ id: "x1", at, name: "홍길동", phone: "010-1234-5678", email: "gildong@example.com", message: "제 번호는 01098765432, 메일 kim.a@test.co.kr, 계좌 110-123-456789, 납기 2026-12-30", status: "new" }));
  b.m.set("admin:bank", JSON.stringify({ bank: "하나은행", no: "110-123-456789", holder: "정" }));
  const t = await (await b.go("/api/admin/leads", { key })).text(); assert.match(t, /홍길동/); assert.match(t, /2026-12-30/); for (const x of ["1234-5678", "98765432", "gildong", "kim.a", "123-456789"]) assert.ok(!t.includes(x), x);
  assert.ok(!(await (await b.go("/api/admin/bank", { key })).text()).includes("456789")); assert.ok(!(await (await b.go("/api/admin/eng", { key })).text()).includes("abcdEFGH0123"));
  for (const n of ["A", "B"]) b.m.set("lead:20261230abcdefgh123" + n, JSON.stringify({ id: "20261230abcdefgh123" + n, at, name: n, message: "m", status: "new" }));
  const ids = (await (await b.go("/api/admin/leads", { key })).json()).rows.map((r) => r.id); assert.equal(new Set(ids).size, 3, "가린 번호가 겹치면 다른 문의가 열린다"); assert.ok(!ids.some((x) => x.includes("abcdefgh")));
  assert.match(await (await b.go("/api/admin/leads", { own: 1 })).text(), /010-1234-5678/, "사장님 화면은 그대로"); });
test("즉시 견적 설정: 자동 견적 칸이 없는 예전 화면에서 저장해도 켜 둔 값이 남고, 끄면 꺼진다", async () => {
  const b = box(), put = async (body) => (await b.go("/api/admin/quote", { method: "PUT", own: true, body: JSON.stringify({ on: true, margin: 1.5, ...body }) })).json();
  let c = (await put({ auto: true, autoUp: "7", autoBase: "3000" })).cfg; assert.deepEqual([c.auto, c.autoUp, c.autoBase], [true, 7, 3000]);
  c = (await put({ margin: 2 })).cfg; assert.deepEqual([c.auto, c.autoUp, c.autoBase, c.margin], [true, 7, 3000, 2]); assert.equal((await put({ auto: false })).cfg.auto, false); });
