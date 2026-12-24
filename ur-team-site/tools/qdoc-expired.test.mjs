// 유효 기간이 지난 견적서(/q/…)에서 '새 견적 받기' 시험.   실행: node --test ur-team-site/tools/qdoc-expired.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default, ID = "abcdefghijklmnop1234", DAY = 86400e3;
let ip = 0;
function box(ago, more = {}) {
  const m = new Map(), kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  m.set("lead:L1", JSON.stringify({ status: "quoted", at: 1, name: "홍길동", phone: "010-0000-0000", email: "a@b.co", page: "/3d-printing/" }));
  m.set("qdoc:" + ID, JSON.stringify({ no: "Q-1", at: Date.now() - ago * DAY, validDays: 7, customer: "홍길동", lead: "L1", items: [{ name: "케이스 · 흰색 레진", qty: 2, price: 10000 }], ...more }));
  const go = (path, body) => worker.fetch(new Request("https://ur-team.com/q/" + ID + path, { method: body ? "POST" : "GET", body, redirect: "manual", headers: { "cf-connecting-ip": "10.1.0." + ++ip } }), { ADMIN: kv, ASSETS: { fetch: async () => new Response("") } }, { waitUntil() {}, passThroughOnException() {} });
  return { go, leads: () => [...m].filter(([k]) => /^lead:\d/.test(k)).map(([, v]) => JSON.parse(v)) };
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
test("기간이 남은 견적서에는 '새 견적 받기'가 없고, 요청해도 만들지 않는다", async () => {
  const b = box(1), t = await (await b.go("")).text(); assert.doesNotMatch(t, /새 견적 받기/); assert.match(t, /이 견적으로 주문 확정/);
  await b.go("/again", form({ memo: "" })); assert.equal(b.leads().length, 0); });
test("기간이 지나면 단추가 보이고, 누르면 연락처가 붙은 새 문의가 한 건 생긴다", async () => {
  const b = box(8), t = await (await b.go("")).text(); assert.match(t, /새 견적 받기/); assert.doesNotMatch(t, /주문 확정<\/button>/);
  const r = await b.go("/again", form({ memo: "수량 20개로" })); assert.equal(r.status, 303);
  await b.go("/again", form({ memo: "" }));
  const L = b.leads(); assert.equal(L.length, 1); assert.equal(L[0].phone, "010-0000-0000"); assert.equal(L[0].status, "new"); assert.match(L[0].message, /새 견적 요청[\s\S]*케이스 · 흰색 레진 × 2[\s\S]*수량 20개로/);
  const after = await (await b.go("")).text(); assert.match(after, /새 견적 요청을 받았습니다/); assert.doesNotMatch(after, /<button type="submit">새 견적 받기/); });
test("확정한 견적은 기간이 지나도 예전처럼 '같은 걸로 다시 주문'", async () => {
  const b = box(30, { acceptedAt: 1 }), t = await (await b.go("")).text(); assert.match(t, /같은 걸로 다시 주문/); assert.doesNotMatch(t, /유효 기간이 지났습니다/);
  await b.go("/again", form({ qty: "50개" })); assert.match(b.leads()[0].message, /같은 걸로 다시 주문\][\s\S]*50개/); });
