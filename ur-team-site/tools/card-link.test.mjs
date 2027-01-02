// 관리자 '카드 결제 받기': 문의와 상관없는 결제 링크 시험.   실행: node --test ur-team-site/tools/card-link.test.mjs
import { adminKey } from "./admin-key.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, copyFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const exp = String(Date.now() + 1e8), cookie = `ut_admin=${exp}.${createHmac("sha256", adminKey("s".repeat(32))).update("admin|" + exp).digest("base64url")}`;
function box(toss = true, more = {}, conf = {}) {
  const m = new Map(), asked = [], kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  globalThis.fetch = async (u, i) => { asked.push([String(u), i && i.body, i && i.headers && i.headers.authorization]); return /payments\/confirm/.test(u) ? new Response(JSON.stringify({ method: "카드", approvedAt: "2026-12-30T12:00:00+09:00", receipt: { url: "https://r.example/x" }, ...conf })) : new Response("{}"); };
  const env = { ADMIN: kv, SESSION_SECRET: "s".repeat(32), ASSETS: { fetch: async () => new Response("") }, TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ...(toss ? { TOSS_CLIENT_KEY: "test_ck_x", TOSS_SECRET_KEY: "test_sk_x" } : {}), ...more };
  const go = (path, method = "GET", body, admin = true) => worker.fetch(new Request("https://ur-team.com" + path, { method, body: body && JSON.stringify(body), redirect: "manual", headers: admin ? { cookie } : { "cf-connecting-ip": "10.1.0.1" } }), env, { waitUntil() {}, passThroughOnException() {} });
  const post = (path, body) => worker.fetch(new Request("https://ur-team.com" + path, { method: "POST", body: JSON.stringify(body), headers: { origin: "https://ur-team.com", "content-type": "application/json" } }), env, { waitUntil() {}, passThroughOnException() {} });
  return { m, asked, go, post, make: async (o) => (await go("/api/admin/qdocs", "POST", { items: [{ name: "로고 디자인", qty: 1, price: 100000 }], vatIncluded: false, validDays: 14, customer: "홍길동", pl: "mkt", ...o })).json() };
}
test("문의 없이 만들고, 손님 화면에는 카드 결제만 보인다", async () => {
  const b = box(), r = await b.make(); assert.ok(r.ok); assert.equal(r.sum.total, 110000); assert.equal([...b.m.keys()].filter((k) => k.startsWith("lead:")).length, 0);
  const t = await (await b.go("/q/" + r.id, "GET", null, false)).text(); assert.match(t, /110,000원 결제하기/); if (process.env.CARD_OUT) writeFileSync(process.env.CARD_OUT + "/open.html", t); assert.match(t, /홍길동 님이 결제하실 금액/); assert.match(t, /로고 디자인/);
  const seen = t.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ""); assert.doesNotMatch(seen, /견적|계좌이체|제작|undefined|NaN/); for (const [, s] of t.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(s);
  const L = await (await b.go("/api/admin/qdocs?pl=1")).json(); assert.equal(L.rows.length, 1); assert.equal(L.rows[0].id, r.id); assert.ok(L.rows[0].viewedAt);
  for (const p of ["accept", "again", "ask", "biz"]) assert.equal((await b.go(`/q/${r.id}/${p}`, "POST", {}, false)).status, 303); assert.ok(!JSON.parse(b.m.get("qdoc:" + r.id)).acceptedAt); assert.equal([...b.m.keys()].filter((k) => k.startsWith("lead:")).length, 0); });
test("결제하면 고른 분야로 장부에 적고 알림을 보내며, 다른 금액은 승인하지 않는다", async () => {
  const b = box(), r = await b.make(), oid = "Q" + r.id.slice(0, 20) + "-abc", pay = (a) => b.go(`/q/${r.id}/paid?paymentKey=k&orderId=${oid}&amount=${a}`, "GET", null, false);
  await pay(1000); assert.ok(!b.asked.some(([u]) => /confirm/.test(u))); assert.equal((await pay(110000)).status, 303);
  const rows = JSON.parse(b.m.get("admin:ledger")).rows; assert.equal(rows.length, 1); assert.equal(rows[0].biz, "마케팅"); assert.equal(rows[0].supply, 100000); assert.equal(rows[0].vat, 10000); assert.match(rows[0].item, /로고 디자인/); assert.match(rows[0].memo, /^토스 결제 Q/);
  await pay(110000); assert.equal(JSON.parse(b.m.get("admin:ledger")).rows.length, 1);
  assert.match(String(b.asked.find(([u]) => /telegram/.test(u))[1]), /카드 결제 완료 110,000원/);
  const raw = await (await b.go("/q/" + r.id, "GET", null, false)).text(); if (process.env.CARD_OUT) writeFileSync(process.env.CARD_OUT + "/paid.html", raw); const t = raw.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ""); assert.match(t, /결제가 끝났어요/); assert.match(t, /r\.example/); assert.doesNotMatch(t, /견적|제작|id="pay"/);
  assert.equal((await (await b.go("/api/admin/qdocs?id=" + r.id, "DELETE")).json()).error, "paid"); assert.ok(b.m.has("qdoc:" + r.id));
  assert.equal((await (await b.go("/api/admin/qdocs?pl=1")).json()).rows[0].payment, undefined); });
test("없애기: 결제 전 링크만, 로그인한 사람만. 견적서는 지우지 않는다", async () => {
  const b = box(), r = await b.make(), q = await b.make({ pl: undefined }); await b.go("/api/admin/qdocs?id=" + r.id, "DELETE", null, false); assert.ok(b.m.has("qdoc:" + r.id));
  assert.equal((await (await b.go("/api/admin/qdocs?id=" + q.id, "DELETE")).json()).error, "none"); assert.ok(b.m.has("qdoc:" + q.id));
  assert.ok((await (await b.go("/api/admin/qdocs?id=" + r.id, "DELETE")).json()).ok); assert.equal((await b.go("/q/" + r.id, "GET", null, false)).status, 404); assert.equal((await (await b.go("/api/admin/qdocs?pl=1")).json()).rows.length, 0); });
test("열쇠가 없거나 너무 적은 금액이면 만들지 않고, 기간이 지나면 결제할 수 없다", async () => {
  assert.equal((await box(false).make()).error, "nopay"); assert.equal((await box().make({ items: [{ name: "a", qty: 1, price: 10 }] })).error, "items");
  const b = box(), r = await b.make(), q = JSON.parse(b.m.get("qdoc:" + r.id)); q.at -= 15 * 864e5; b.m.set("qdoc:" + r.id, JSON.stringify(q)); const t = await (await b.go("/q/" + r.id, "GET", null, false)).text(); assert.match(t, /기간이 지났어요/); assert.doesNotMatch(t, /id="pay"/); });
const WK = { SHOP_TOSS_WIDGET_CLIENT_KEY: "test_gck_y", SHOP_TOSS_WIDGET_SECRET_KEY: "test_gsk_y" };
test("위젯 열쇠가 있으면 간편결제가 함께 나오는 결제위젯으로, 승인도 위젯 열쇠로 한다", async () => {
  const b = box(true, WK), r = await b.make({ customer: "홍길동 고객님" }), t = await (await b.go("/q/" + r.id, "GET", null, false)).text(); if (process.env.CARD_OUT) { writeFileSync(process.env.CARD_OUT + "/w.html", t);
    const q = await b.make({ pl: undefined }); writeFileSync(process.env.CARD_OUT + "/wq.html", await (await b.go("/q/" + q.id, "GET", null, false)).text()); const o = JSON.parse(b.m.get("qdoc:" + q.id)); o.acceptedAt = 1; b.m.set("qdoc:" + q.id, JSON.stringify(o)); writeFileSync(process.env.CARD_OUT + "/wa.html", await (await b.go("/q/" + q.id, "GET", null, false)).text()); }
  assert.match(t, /id="twm"/); assert.match(t, /test_gck_y/); assert.match(t, /홍길동 고객님이 결제하실/); assert.doesNotMatch(t, /고객님 님|gsk|test_sk/); for (const [, s] of t.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(s);
  const pay = (id, x) => b.go(`/q/${id}/paid?paymentKey=k&orderId=Q${id.slice(0, 20)}-${x}&amount=110000`, "GET", null, false), key = () => atob(b.asked.filter(([u]) => /confirm/.test(u)).at(-1)[2].slice(6));
  await pay(r.id, "Wmya1"); assert.equal(key(), "test_gsk_y:"); assert.equal(JSON.parse(b.m.get("qdoc:" + r.id)).payment.w, 1);
  const o = await b.make(); await pay(o.id, "mya1"); assert.equal(key(), "test_sk_x:"); assert.ok(JSON.parse(b.m.get("qdoc:" + o.id)).paidAt); });
test("위젯 열쇠만 있어도 되고, 입금 전 가상계좌는 결제 완료로 적지 않는다", async () => {
  const b = box(false, WK, { status: "WAITING_FOR_DEPOSIT", virtualAccount: { accountNumber: "000111" } }), r = await b.make(); assert.ok(r.ok);
  const t = await (await b.go(`/q/${r.id}/paid?paymentKey=k&orderId=Q${r.id.slice(0, 20)}-Wa1&amount=110000`, "GET", null, false)).text(); assert.match(t, /아직 입금 전/); assert.ok(!JSON.parse(b.m.get("qdoc:" + r.id)).paidAt); assert.ok(!b.m.has("admin:ledger")); });
const hook = (b, id, x, P) => { const f = globalThis.fetch; globalThis.fetch = async (u, i) => (/payments\/k$/.test(u) ? (b.asked.push([String(u), null, i.headers.authorization]), new Response(JSON.stringify(P))) : f(u, i)); return b.go("/api/shop/toss-hook", "POST", { eventType: "PAYMENT_STATUS_CHANGED", data: { paymentKey: "k", orderId: x, status: "DONE" } }, false); };
test("손님이 결제 뒤 창을 닫아도 토스 웹훅으로 한 번만 확정하고, 금액이 다르면 받지 않는다", async () => {
  const b = box(true, WK, { status: "DONE" }), r = await b.make(), x = `Q${r.id.slice(0, 20)}-Wa1`, st = () => JSON.parse(b.m.get("qdoc:" + r.id));
  await hook(b, r.id, x, { orderId: x, totalAmount: 500, status: "DONE" }); assert.ok(!st().paidAt);
  await hook(b, r.id, x, { orderId: x, totalAmount: 110000, status: "IN_PROGRESS" }); assert.ok(st().paidAt); assert.equal(atob(b.asked.find(([u]) => /confirm/.test(u))[2].slice(6)), "test_gsk_y:");
  await hook(b, r.id, x, { orderId: x, totalAmount: 110000, status: "DONE" }); assert.equal(JSON.parse(b.m.get("admin:ledger")).rows.length, 1);
  const o = st(); delete o.paidAt; delete o.payment; b.m.set("qdoc:" + r.id, JSON.stringify(o)); assert.match(await (await b.go("/q/" + r.id, "GET", null, false)).text(), /결제가 끝났어요/); assert.ok(st().paidAt); });
test("작가 모델 파일도 위젯(-W)으로 사고, 위젯 열쇠로 승인한다. 예전 창 주문은 예전 열쇠로", async () => {
  for (const [more, tail, key] of [[WK, "-W", "test_gsk_y:"], [{}, "", "test_sk_x:"]]) { const b = box(true, more); b.m.set("mkm:abcdef1", JSON.stringify({ id: "abcdef1", owner: "z", name: "고양이", by: "작가", status: "on", price: 3000, files: [], imgs: [], at: 1 }));
    const j = await (await b.post("/api/mk/buy", { id: "abcdef1", name: "홍", phone: "01000000000", email: "a@b.co", agree: true })).json(); assert.ok(j.ok, JSON.stringify(j)); assert.equal(!!j.w, !!tail); assert.doesNotMatch(JSON.stringify(j), /gsk|_sk_/);
    const r = await b.go(`/api/mk/paid?paymentKey=k&orderId=${j.orderId}${tail}&amount=3000`, "GET", null, false); assert.match(r.headers.get("location"), new RegExp("\\?o=" + j.orderId + "\\.")); const c = b.asked.find(([u]) => /confirm/.test(u));
    assert.equal(atob(c[2].slice(6)), key); assert.equal(JSON.parse(c[1]).orderId, j.orderId + tail); assert.equal(!!JSON.parse(b.m.get("mko:" + j.orderId)).w, !!tail); } });
test("쇼핑몰 주문이 아직 입금 전이면 결제 완료로 바꾸지 않는다", async () => {
  const b = box(true, WK, { status: "WAITING_FOR_DEPOSIT" }); b.m.set("shop:o:261230-ABCD", JSON.stringify({ status: "pending", tok: "t", oid: "SHOP-261230-ABCD-x", total: 1000, w: 1, items: [], buyer: { name: "홍" }, at: 1 }));
  const t = await (await b.go("/api/shop/paid?o=261230-ABCD&t=t&paymentKey=k&orderId=SHOP-261230-ABCD-x&amount=1000", "GET", null, false)).text(); assert.match(t, /입금을 기다리고/); assert.equal(JSON.parse(b.m.get("shop:o:261230-ABCD")).status, "pending"); });
