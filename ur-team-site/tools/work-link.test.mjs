// 맡기는 곳 작업 요청서 (/w/<문의>-<열쇠>): 맡기면 링크가 생기고, 손님 이름 · 연락처 · 금액은 안 나가고, 고른 파일만 열리고, 누른 것이 업무 화면에 온다
import { adminKey } from "./admin-key.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
const st = new URL("../static/", import.meta.url), dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("_worker.js", st), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const V = "ab".repeat(32), exp = String(Date.now() + 1e8), boss = `ut_admin=${exp}.${createHmac("sha256", adminKey("s".repeat(32), V)).update("admin|" + exp).digest("base64url")}`;

function setup() {
  const m = new Map(), meta = new Map(), tg = [];
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v, o) { m.set(k, v instanceof ArrayBuffer ? v : String(v)); if (o && o.metadata) meta.set(k, o.metadata); }, async delete(k) { m.delete(k); },
    async getWithMetadata(k) { return { value: m.get(k) ?? null, metadata: meta.get(k) || null }; }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  const env = { ADMIN: kv, SESSION_SECRET: "s".repeat(32), TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ASSETS: { fetch: async () => new Response("") } };
  globalThis.fetch = async (u, i) => { if (String(u).includes("api.telegram.org")) tg.push(JSON.parse(i.body).text); return new Response("{}"); };
  m.set("admin:cred", JSON.stringify({ salt: "00", verify: V })); const enc = (s) => new TextEncoder().encode(s).buffer; m.set("lead:abc_def-123", JSON.stringify({ at: 1, no: "1230-0001", status: "paid", name: "홍길동", phone: "010-1234-5678", email: "hong@example.com", message: "[관심 분야] 3D프린팅 제작\n[만들 물건] 키링 2개", amount: 90000, file: { name: "a.stl", size: 3 }, files: [{ n: 2, name: "private.pdf", size: 3 }] }));
  m.set("leadfile:abc_def-123", enc("STL")); m.set("leadfile:abc_def-123-2", enc("PDF"));
  const call = (p, method = "GET", body, h = {}) => worker.fetch(new Request("https://ur-team.com" + p, { method, body, headers: h, redirect: "manual" }), env, { waitUntil() {}, passThroughOnException() {} });
  const put = async (b) => (await call("/api/admin/leads", "PUT", JSON.stringify({ id: "abc_def-123", ...b }), { cookie: boss, "content-type": "application/json" })).json();
  const press = (l, go, say = "") => call(`/w/${l.id || "abc_def-123"}-${l.sub.key}/did`, "POST", new URLSearchParams({ go, say }).toString(), { "content-type": "application/x-www-form-urlencoded" });
  const lead = () => JSON.parse(m.get("lead:abc_def-123"));
  return { m, tg, call, put, press, lead };
}
const SUB = { v: "○○대학교 ○○○ 선생님", st: "make", due: "2027-01-05", req: "만들 것: 키링\n수량: 2개", fl: [1] };

test("맡기면 요청서가 열리고, 손님 정보와 고르지 않은 파일은 나가지 않는다", async () => {
  const { call, put, lead } = setup(), j = await put({ sub: SUB }); assert.equal(j.lead.status, "making"); assert.match(j.lead.sub.key, /^[A-Za-z0-9]{23}$/);
  const u = `/w/abc_def-123-${lead().sub.key}`, r = await call(u), t = await r.text(); assert.equal(r.status, 200); assert.match(r.headers.get("x-robots-tag"), /noindex/);
  assert.match(t, /키링/); assert.match(t, /1월 5일/); assert.match(t, /a\.stl/); for (const x of ["홍길동", "1234", "hong@", "90000", "90,000", "private.pdf"]) assert.ok(!t.includes(x), x);
  assert.equal(await (await call(u + "/f/1")).text(), "STL"); assert.equal((await call(u + "/f/2")).status, 404); assert.equal((await call(u.slice(0, -1) + "0")).status, 404);
  assert.match(t, /og:title" content="작업 요청서"/); const k = await (await call(u, "GET", undefined, { "user-agent": "Mozilla/5.0 KAKAOTALK 11" })).text(); assert.ok(k.includes("kakaotalk://web/openExternal?url=" + encodeURIComponent("https://ur-team.com" + u + "/f/1")), "카톡 안에서는 바깥 브라우저로 파일을 연다"); assert.ok(!t.includes("kakaotalk:"));
  assert.equal((await call("/api/admin/lead-file?id=abc_def-123")).status, 401);
});

test("맡았어요 · 다 만들었어요 · 남긴 말이 적히고 사장님께 알린다. 다른 저장이 그것을 지우지 않는다", async () => {
  const { put, press, lead, tg } = setup(); await put({ sub: SUB }); const key = lead().sub.key;
  assert.equal((await press(lead(), "ack")).status, 303); assert.ok(lead().sub.ack); await press(lead(), "say", "색은 <b>무엇</b>?"); assert.ok(!/[<>]/.test(lead().sub.say[0].t)); await press(lead(), "fin"); assert.ok(lead().sub.fin);
  assert.ok(tg.some((x) => x.includes("다 만들었대요"))); assert.ok(tg.some((x) => x.includes("맡긴 곳에서 온 말")));
  await put({ sub: { v: SUB.v, st: "make", due: "", cost: 80000 } }); const s = lead().sub; assert.equal(s.key, key); assert.equal(s.req, SUB.req); assert.ok(s.fin && s.ack && s.say.length === 1); assert.equal(s.cost, 80000);
  await press(lead(), "un"); assert.ok(!lead().sub.fin);
});

test("받았거나 다른 곳으로 바꾸면 옛 링크로는 파일을 못 받고 아무것도 못 바꾼다", async () => {
  const { call, put, press, lead } = setup(); await put({ sub: SUB }); const old = lead(); await put({ sub: { ...SUB, st: "got" } });
  assert.match(await (await call(`/w/abc_def-123-${old.sub.key}`)).text(), /끝난 작업/); assert.equal((await call(`/w/abc_def-123-${old.sub.key}/f/1`)).status, 404); await press(old, "fin"); assert.ok(!lead().sub.fin);
  await put({ sub: { ...SUB, v: "다른 곳", key: old.sub.key } }); assert.notEqual(lead().sub.key, old.sub.key); assert.equal((await call(`/w/abc_def-123-${old.sub.key}`)).status, 404);
  await put({ sub: null }); assert.equal((await call(`/w/abc_def-123-${old.sub.key}`)).status, 404);
});

test("우리가 만든 파일 여러 개를 의뢰에 붙여 같이 보낸다. 손님 파일과 번호가 안 겹친다", async () => {
  const { m, call, put, lead } = setup(), up = async (h, ...F) => { const fd = new FormData(); F.forEach(([n, b]) => fd.append("file", new File([b], n))); const r = new Response(fd); return call("/api/admin/lead-file?id=abc_def-123&min=2", "POST", await r.arrayBuffer(), { ...h, "content-type": r.headers.get("content-type") }); };
  const r = await (await up({ cookie: boss }, ["final.stl", "NEW"], ["도면.pdf", "PDF2"])).json(); assert.deepEqual(r.ns, [101, 102]); assert.ok(m.has("leadfile:abc_def-123-101")); assert.ok(lead().files.find((f) => f.n === 101 && f.own && f.at)); assert.ok(lead().files.find((f) => f.n === 2), "손님 파일은 그대로");
  await put({ sub: { ...SUB, fl: [101, 102] } }); const u = `/w/abc_def-123-${lead().sub.key}`; assert.equal(await (await call(u + "/f/101")).text(), "NEW"); assert.match(await (await call(u)).text(), /도면\.pdf/); assert.equal((await call(u + "/f/1")).status, 404);
  assert.deepEqual((await (await up({ cookie: boss }, ["final.stl", "V2"])).json()).ns, [103]); assert.equal((await (await up({ cookie: boss }, ["빈.stl", ""])).json()).error, "size"); assert.equal((await up({}, ["x.stl", "NEW"])).status, 401);
  const P = await (await up({ cookie: boss }, ["참고.png", "\x89PNG\r\n\x1a\n"], ["가짜.png", "<script>"])).json(); m.set("leadfile:abc_def-123-104", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]).buffer); await put({ sub: { ...SUB, fl: P.ns } });
  assert.match(await (await call(u)).text(), /<img src="[^"]+\/f\/104\?show=1"/); assert.equal((await call(u + "/f/104?show=1")).headers.get("content-type"), "image/png"); assert.equal((await call(u + "/f/105?show=1")).headers.get("content-type"), "application/octet-stream", "그림인 척하는 파일은 열지 않는다");
});
