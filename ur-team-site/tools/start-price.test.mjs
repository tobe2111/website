// 홈페이지 시작 금액(/api/quote/from) 시험: 손님에게는 레진 시작 금액 하나만 나가고 소재별 금액 · 바로 결제는 막힌다. 실제 JLC 없이 흉내 낸 답으로 확인한다.   실행: node --test ur-team-site/tools/start-price.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-")); copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default, CTX = { waitUntil() {}, passThroughOnException() {} };
const MAT = (id, name, tech, usd, x = {}) => ({ materialAccessId: id, materialName: name, materialTechnicsName: tech, enableFlag: true, materialColorList: [{ materialColorAccessId: "c" + id, materialColor: x.color || "White" }], materialDeliveryVOList: [{ deliveryType: 2, price: usd, startPrice: usd, deliveryDate: 72, openFlag: true }] });
const MATS = [MAT("1", "9600 Resin", "SLA", 3), MAT("2", "8228 Resin", "SLA", 2), MAT("3", "ABS", "FDM", .5), MAT("4", "PA12-HP Nylon", "MJF", .6), MAT("5", "Any Resin", "SLA", .1, { color: "Random" })];
const USD = { 1: 10, 2: 8, 3: 1, 4: 2, 5: 1 };
let run = 0;
function setup(cfg = {}, mats = MATS) {
  const m = new Map(), asked = [], id = String(++run * 1e7);
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  const env = { ADMIN: kv, ADMIN_PASSWORD: "pw-for-test-only", SESSION_SECRET: "s".repeat(32), JLC_APP_ID: "a", JLC_ACCESS_KEY: "b", JLC_SECRET_KEY: "c", ASSETS: { fetch: async () => new Response("") } };
  m.set("admin:quote", JSON.stringify({ on: true, margin: 1.5, customs: 18, ship: 25, min: 10000, fx: 1400, fxPad: 2, ...cfg }));
  globalThis.fetch = async (u, i = {}) => { u = String(u); const R = (data) => new Response(JSON.stringify({ code: 200, data })), b = i.body && typeof i.body === "string" ? JSON.parse(i.body) : {};
    if (/file\/result/.test(u)) return R({ finishFlag: true, fileName: "model.stl", modelAccessId: "m", threeDimensionsMaterials: mats });
    if (/calculate/.test(u)) { asked.push(b.materialAccessId); return R({ tdpTotalMoney: USD[b.materialAccessId], expressDetailResults: [{ expressName: "DHL", expressDate: "3-5 days", shippingMoney: 20, support: true }] }); }
    return new Response("{}"); };
  const call = (p, body) => worker.fetch(new Request("https://ur-team.com" + p, body ? { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "https://ur-team.com", "cf-connecting-ip": "10.0.0." + run } } : {}), env, CTX);
  return { m, id, asked, call };
}
const krw = (usd) => Math.ceil((usd + 20) * 1.18 * 1400 * 1.02 * 1.5 / 100) * 100;

test("따로 정하지 않은 설정이면 시작 금액 방식이고, 유어팀 장비 가격도 보이지 않는다", async () => {
  const w = setup({ own: true }), j = await (await w.call("/api/quote/status")).json(); assert.equal(j.from, true); assert.equal(j.on, true); assert.equal(j.own, false); });

test("시작 금액은 색을 고를 수 있는 레진 가운데 가장 싼 값 하나. FDM · 나일론 가격은 묻지도 않는다", async () => {
  const w = setup(), j = await (await w.call("/api/quote/from", { id: w.id, qty: 1, name: "a.stl" })).json();
  assert.equal(j.krw, krw(8)); assert.equal(j.qty, 1); assert.deepEqual(Object.keys(j).sort(), ["days", "krw", "qty"]); assert.deepEqual([...new Set(w.asked)].sort(), ["1", "2"]);
  const log = [...w.m].find(([k]) => k.startsWith("q:")); assert.match(log[1], /시작 금액/);
  const n = w.asked.length; await w.call("/api/quote/from", { id: w.id, qty: 1 }); assert.equal(w.asked.length, n); assert.equal([...w.m.keys()].filter((k) => k.startsWith("q:")).length, 1); });

test("레진으로 못 만드는 모델은 0 을 돌려줘 견적 요청으로 넘어간다", async () => {
  const w = setup({}, MATS.filter((x) => +x.materialAccessId > 2)); assert.equal((await (await w.call("/api/quote/from", { id: w.id })).json()).krw, 0); });

test("소재별 금액은 막히고, 소재 목록에는 번호가 없다", async () => {
  const w = setup(), r = await w.call("/api/quote/price", { id: w.id, mat: "3", color: "c3", qty: 1 }); assert.equal(r.status, 403); assert.equal(w.asked.length, 0);
  const o = await (await w.call("/api/quote/options", { id: w.id })).json(); assert.ok(o.options.length); assert.ok(o.options.every((x) => !("mat" in x) && !("color" in x) && !("krw" in x))); });

test("관리자에서 끄면 예전처럼 소재별 금액이 나온다", async () => {
  const w = setup({ from: false }); assert.equal((await (await w.call("/api/quote/status")).json()).from, false);
  assert.equal((await (await w.call("/api/quote/price", { id: w.id, mat: "1", color: "c1", qty: 1 })).json()).krw, krw(10)); });

test("시작 금액 화면의 요청은 휴대폰 없이 이메일만으로도 받는다", async () => {
  const send = async (x) => { const w = setup(), f = new FormData(); for (const [k, v] of Object.entries({ name: "김샘플", message: "[견적 요청] 레진", funnel: "quote-gate", ab: "from", ...x })) f.set(k, v);
    const r = await worker.fetch(new Request("https://ur-team.com/api/lead", { method: "POST", body: f, headers: { origin: "https://ur-team.com" } }), w.env || { ...w, ADMIN: { get: async (k, t) => null, put: async (k, v) => w.m.set(k, v), delete: async () => {}, list: async () => ({ keys: [], list_complete: true }) }, SESSION_SECRET: "s".repeat(32) }, CTX);
    return [r.status, [...w.m.keys()].some((k) => k.startsWith("lead:"))]; };
  assert.equal((await send({ email: "a@example.com" }))[1], true); assert.equal((await send({}))[1], false); });
