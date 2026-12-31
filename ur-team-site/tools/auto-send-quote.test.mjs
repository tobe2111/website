// 견적 자동 보내기(/api/quote/auto) 시험: 부탁한 손님에게만, 공장 소재만, 평소 수준 이상으로, 한 번만. 실제 공장 · 메일 · 문자 없이 흉내 낸 답으로 확인한다.   실행: node --test ur-team-site/tools/auto-send-quote.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-")); copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default, CTX = { waitUntil() {}, passThroughOnException() {} };
const MAT = (id, name, tech, usd, color = "White") => ({ materialAccessId: id, materialName: name, materialTechnicsName: tech, enableFlag: true, materialColorList: [{ materialColorAccessId: "c" + id, materialColor: color }], materialDeliveryVOList: [{ deliveryType: 2, price: usd, startPrice: usd, deliveryDate: 72, openFlag: true }] });
const MATS = [MAT("1", "9600 Resin", "SLA", 3), MAT("2", "Black Resin", "SLA", 2, "Black"), MAT("3", "ABS", "FDM", .5), MAT("4", "PA12-HP Nylon", "MJF", .6, "Black"), MAT("5", "Any Resin", "SLA", .1, "Random"), MAT("6", "316L", "SLM", 9, "Stainless Steel")], USD = { 1: 10, 2: 8, 3: 1, 4: 12, 5: 1, 6: 40 };
let run = 0;
function setup(cfg = {}) {
  const m = new Map(), asked = [], out = [], n = ++run;
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v instanceof ArrayBuffer ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  const env = { ADMIN: kv, ADMIN_PASSWORD: "pw-for-test-only", SESSION_SECRET: "s".repeat(32), JLC_APP_ID: "a", JLC_ACCESS_KEY: "b", JLC_SECRET_KEY: "c", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ALIGO_API_KEY: "k", ALIGO_USER_ID: "u", ALIGO_SENDER: "0200000000", ASSETS: { fetch: async () => new Response("") } };
  m.set("admin:quote", JSON.stringify({ on: true, margin: 1.5, customs: 18, ship: 25, min: 10000, fx: 1400, fxPad: 2, auto: true, autoUp: 20, autoBase: 5000, ...cfg })); m.set("mailead:cfg", JSON.stringify({ hash: "h", seen: Date.now(), v: 9 }));
  globalThis.fetch = async (u, i = {}) => { u = String(u); const R = (data) => new Response(JSON.stringify({ code: 200, data })), b = i.body && typeof i.body === "string" && i.body[0] === "{" ? JSON.parse(i.body) : {};
    if (/telegram/.test(u)) { out.push("tg " + b.text); return new Response('{"ok":true}'); } if (/aligo/.test(u)) { out.push("sms " + i.body.get("receiver") + " " + i.body.get("msg")); return new Response("{}"); }
    if (/order\/create|create/.test(u)) out.push("ORDER");
    if (/file\/result/.test(u)) return R({ finishFlag: true, fileName: "model.stl", modelAccessId: "m", threeDimensionsMaterials: MATS });
    if (/calculate/.test(u)) { asked.push(b.materialAccessId); return R({ tdpTotalMoney: USD[b.materialAccessId] * b.itemCount, expressDetailResults: [{ expressName: "DHL", expressDate: "3-5 days", shippingMoney: 20, support: true }] }); }
    return new Response("{}"); };
  const H = { origin: "https://ur-team.com", "cf-connecting-ip": "10.1.0." + n };
  const lead = async (x = {}, file = true) => { const f = new FormData(); for (const [k, v] of Object.entries({ message: "[견적 요청] a.stl", funnel: "quote-gate", email: "sample@example.com", ...x })) if (v) f.set(k, v); if (file) f.set("attachment", new Blob(["x"]), "a.3mf"); return (await worker.fetch(new Request("https://ur-team.com/api/lead", { method: "POST", body: f, headers: H }), env, CTX)).json(); };
  const auto = async (l, lines, x = {}) => (await worker.fetch(new Request("https://ur-team.com/api/quote/auto", { method: "POST", body: JSON.stringify({ lead: l.lead, key: l.key, lines: lines.map((v, i) => ({ fid: String(n * 1e7 + i), qty: 1, name: "a", color: "", ...v })), ...x }), headers: { ...H, "content-type": "application/json" } }), env, CTX)).json();
  return { m, asked, out, lead, auto, get: (k) => JSON.parse(m.get(k)), find: (p) => [...m.keys()].filter((k) => k.startsWith(p)) };
}
const raw = (usd) => (usd + 20) * 1.18 * 1400 * 1.02 * 1.5, up = (v, st = 100) => Math.ceil(v / st - 1e-6) * st;

test("레진: 고른 색의 소재로 계산하고, 정한 만큼 올려 견적서를 만들고, 메일은 회사 Gmail 로 보낼 줄에 한 번만 선다", async () => {
  const w = setup(), l = await w.lead(), j = await w.auto(l, [{ kind: "resin", color: "흰색", name: "http://x.example 상자" }]); assert.equal(j.ok, true); assert.deepEqual([...new Set(w.asked)], ["1"]);
  const q = w.get("qdoc:" + j.url.slice(3)), base = up(raw(10)); assert.equal(q.items[0].price, up(base * 1.2 + 5000)); assert.equal(q.vatIncluded, false); assert.equal(j.total, Math.round(q.items[0].price * 1.1)); assert.ok(j.total > base); assert.equal(q.validDays, 7);
  const o = w.find("mailead:o:"); assert.equal(o.length, 1); const mail = w.get(o[0]); assert.equal(mail.to, "sample@example.com"); assert.match(mail.body, /ur-team\.com\/q\//); assert.match(mail.body, /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(mail.body, /x\.example|JLC/i); assert.equal(j.via, "mail");
  const L = w.get("lead:" + l.lead); assert.equal(L.status, "quoted"); assert.equal(L.amount, j.total); assert.equal((await w.auto(l, [{ kind: "resin" }])).error, "done"); assert.equal(w.find("mailead:o:").length, 1); assert.ok(!w.out.includes("ORDER")); assert.ok(w.out.some((x) => /자동 견적 보냄/.test(x))); });
test("휴대폰만 적은 손님은 문자로 받는다", async () => {
  const w = setup(), l = await w.lead({ email: "", phone: "010-0000-0001" }), j = await w.auto(l, [{ kind: "nylon", color: "흰색" }]); assert.equal(j.via, "sms"); assert.match(w.get("qdoc:" + j.url.slice(3)).items[0].name, /나일론 PA12 \(검정\)/); assert.ok(w.out.some((x) => x.startsWith("sms 01000000001") && x.includes("/q/"))); assert.equal(w.find("mailead:o:").length, 0); });
test("여러 모델: 기본 작업비와 국제 배송비는 한 번만", async () => {
  const w = setup(), one = await w.auto(await w.lead(), [{ kind: "metal" }]), two = await w.auto(await w.lead(), [{ kind: "metal" }, { kind: "metal" }]); assert.ok(two.ok && two.total < one.total * 2 && two.total > one.total); });
test("FDM · 추천 · 다른 색 · 큰 금액 · 고칠 곳 · 파일 없음은 견적서도 메일도 만들지 않고 사람에게 남긴다", async () => {
  for (const [ln, x, cfg, file] of [[{ kind: "" }], [{ kind: "fdm" }], [{ kind: "eng" }], [{ kind: "resin", color: "그 밖의 색" }], [{ kind: "resin", color: "회색" }], [{ kind: "metal" }, {}, { autoMax: 20000 }], [{ kind: "resin" }, { fix: true }], [{ kind: "resin" }, {}, {}, false], [{ kind: "constructor" }]]) {
    const w = setup(cfg), l = await w.lead({}, file !== false), j = await w.auto(l, [ln], x); assert.equal(j.person, 1, JSON.stringify([ln, j])); assert.equal(w.find("qdoc:").length + w.find("mailead:o:").length, 0); assert.equal(w.get("lead:" + l.lead).status, "new"); } });
test("스위치를 켜지 않으면 아무것도 보내지 않는다 (처음 값은 꺼짐)", async () => { const w = setup({ auto: undefined }), l = await w.lead(); assert.equal((await w.auto(l, [{ kind: "resin" }])).off, 1); assert.equal(w.find("qdoc:").length, 0); });
test("남의 문의 번호로는 부를 수 없고, 하루 40통에서 멈춘다", async () => {
  const w = setup(), l = await w.lead(); assert.equal((await w.auto({ ...l, key: "x".repeat(20) }, [{ kind: "resin" }])).error, "lead"); assert.equal(w.find("qdoc:").length, 0);
  w.m.set("aq:day:" + new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), "40"); assert.equal((await w.auto(l, [{ kind: "resin" }])).person, 1); });
