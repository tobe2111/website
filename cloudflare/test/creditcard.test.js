// 카드로 바로 충전 (전자계약 · 알림톡 잔액) + 계약 1건 요금
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";
import { contractPriceOf, DEFAULT_CONTRACT_PRICE } from "../src/notify.js";

const BASE = "http://localhost";
const KEYS = { TOSS_CLIENT_KEY: "test_ck_abcdefgh12345678", TOSS_SECRET_KEY: "test_sk_abcdefgh12345678", TOSS_TEST_CREDIT: "1" };
const jar = () => ({ c: {} });
const ch = (j) => Object.entries(j.c).map(([k, v]) => `${k}=${v}`).join("; ");
const absorb = (j, r) => { for (const s of r.headers.getSetCookie?.() || []) { const kv = s.split(";")[0]; const i = kv.indexOf("="); j.c[kv.slice(0, i)] = kv.slice(i + 1); } };
async function get(env, j, p) { const r = await worker.fetch(new Request(BASE + p, { headers: { cookie: ch(j) }, redirect: "manual" }), env); absorb(j, r); return r; }
async function login(env, email, pass) {
  const j = jar();
  const t = (/name="_csrf" value="([^"]+)"/.exec(await (await get(env, j, "/login")).text()) || [])[1];
  const r = await worker.fetch(new Request(BASE + "/login", { method: "POST", headers: { cookie: ch(j), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: t, email, password: pass }).toString() }), env);
  absorb(j, r); return j;
}
// 토스 승인 요청을 붙잡는다
function intercept(answer = (b) => ({ status: 200, body: { status: "DONE", paymentKey: b.paymentKey, totalAmount: b.amount, cardCompany: "신한", card: { number: "43301234****123*" } } })) {
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith("https://api.tosspayments.com/")) return new Response("ok");
    const body = JSON.parse(init.body || "{}");
    calls.push({ url: u, body, idem: new Headers(init.headers).get("idempotency-key") || "" });
    const r = answer(body);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
async function seed(extra = KEYS) {
  const env = makeEnv(extra);
  const a = await D.createAssociation(env.DB, { slug: "sign", name: "계약하는회사", kind: "esign" });
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "boss@sign.kr", passwordHash: pw.hash, salt: pw.salt, name: "대표", role: "ADMIN", associationId: a.id });
  return { env, a, j: await login(env, "boss@sign.kr", "pass1234") };
}

test("충전 화면: 카드 묶음 단추가 있고, 토스 창은 이 화면에서만 허용한다", async () => {
  const { env, a, j } = await seed();
  await D.setSetting(env.DB, "billing_mode", "per_doc"); // 계약당 과금(1건 100원)
  const r = await get(env, j, "/t/sign/admin/credit");
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /data-toss-pay/);
  assert.match(h, /data-amount="1000"/, "1,000원부터");
  assert.match(h, /<b>10건<\/b> <small>1,000원<\/small>/, "계약당 100원이면 1,000원 = 10건");
  assert.match(h, new RegExp(`data-order="ec-${a.id}-[a-z0-9]+"`), "주문번호는 이 조직 것");
  assert.match(h, /js\.tosspayments\.com\/v2\/standard/);
  assert.match(r.headers.get("content-security-policy"), /script-src[^;]*tosspayments\.com/);
  const dash = await get(env, j, "/t/sign/admin");
  assert.ok(!/tosspayments/.test(dash.headers.get("content-security-policy") || ""), "관리자 첫 화면은 그대로");
});

test("키가 없으면 카드 단추 대신 안내만", async () => {
  const { env, j } = await seed({});
  const h = await (await get(env, j, "/t/sign/admin/credit")).text();
  assert.ok(!h.includes("data-toss-pay") && !h.includes("js.tosspayments.com"));
});

test("결제 승인 → 잔액이 그 금액만큼 늘고, 새로고침해도 두 번 충전되지 않는다", async () => {
  const { env, a, j } = await seed();
  const t = intercept();
  try {
    const q = `?paymentKey=pk_abc&orderId=ec-${a.id}-abc123xyz&amount=30000`;
    const r1 = await get(env, j, "/t/sign/admin/credit/card/success" + q);
    assert.equal(r1.status, 303);
    assert.equal(await D.getBalance(env.DB, a.id), 30000);
    assert.equal(t.calls.length, 1);
    assert.match(t.calls[0].url, /\/v1\/payments\/confirm$/);
    assert.deepEqual(t.calls[0].body, { paymentKey: "pk_abc", orderId: `ec-${a.id}-abc123xyz`, amount: 30000 });
    assert.equal(t.calls[0].idem, `ec-${a.id}-abc123xyz`, "같은 주문은 토스도 한 번만 처리");
    await get(env, j, "/t/sign/admin/credit/card/success" + q);
    assert.equal(await D.getBalance(env.DB, a.id), 30000, "두 번째는 충전하지 않는다");
    assert.equal(t.calls.length, 1, "이미 충전된 주문은 토스에 다시 묻지도 않는다");
  } finally { t.restore(); }
});

test("같은 결제가 동시에 두 번 와도 한 번만 충전된다", async () => {
  const { env, a, j } = await seed(), t = intercept();
  try {
    const q = `/t/sign/admin/credit/card/success?paymentKey=pk_abc&orderId=ec-${a.id}-same12345&amount=30000`;
    await Promise.all([1, 2, 3].map(() => get(env, { c: { ...j.c } }, q)));
    assert.equal(await D.getBalance(env.DB, a.id), 30000);
  } finally { t.restore(); }
});

test("연습용 열쇠로는 실제 잔액이 늘지 않는다", async () => {
  const { env, a, j } = await seed({ ...KEYS, TOSS_TEST_CREDIT: "" }), t = intercept();
  try {
    await get(env, j, `/t/sign/admin/credit/card/success?paymentKey=pk&orderId=ec-${a.id}-abc123xyz&amount=30000`);
    assert.equal(t.calls.length, 0); assert.equal(await D.getBalance(env.DB, a.id), 0);
  } finally { t.restore(); }
});

test("입금 충전 신청은 두 번 승인해도 한 번만 처리된다", async () => {
  const { env, a } = await seed(), o = await D.createCreditOrder(env.DB, { associationId: a.id, amount: 5000, depositor: "홍" });
  assert.equal(await D.settleCreditOrder(env.DB, o.id, "approved"), true);
  assert.equal(await D.settleCreditOrder(env.DB, o.id, "approved"), false);
  assert.equal(await D.settleCreditOrder(env.DB, o.id, "rejected"), false);
});

test("요금을 받지 못한 계약서는 남지 않는다", async () => {
  const { env, a } = await seed(), d = await D.createDocument(env.DB, { associationId: a.id, title: "t", body: "b", contentHash: "h", createdBy: null, ordered: 0, dueDate: "" });
  await D.undoDocument(env.DB, d.id, a.id); assert.equal(await D.getDocument(env.DB, d.id), null);
});

test("남의 조직 주문번호 · 범위 밖 금액 · 토스 거절은 충전하지 않는다", async () => {
  const { env, a, j } = await seed();
  const t = intercept(() => ({ status: 400, body: { code: "REJECT_CARD_COMPANY", message: "카드사 거절" } }));
  try {
    await get(env, j, `/t/sign/admin/credit/card/success?paymentKey=pk&orderId=ec-${a.id + 99}-abc123xyz&amount=30000`);
    await get(env, j, `/t/sign/admin/credit/card/success?paymentKey=pk&orderId=ec-${a.id}-abc123xyz&amount=500`);
    assert.equal(t.calls.length, 0, "토스에 묻기 전에 막는다");
    await get(env, j, `/t/sign/admin/credit/card/success?paymentKey=pk&orderId=ec-${a.id}-zzz999abc&amount=10000`);
    assert.equal(t.calls.length, 1);
    assert.equal(await D.getBalance(env.DB, a.id), 0);
  } finally { t.restore(); }
});

test("토스가 승인한 금액이 다르면 충전하지 않는다", async () => {
  const { env, a, j } = await seed();
  const t = intercept((b) => ({ status: 200, body: { status: "DONE", paymentKey: b.paymentKey, totalAmount: 100 } }));
  try {
    await get(env, j, `/t/sign/admin/credit/card/success?paymentKey=pk&orderId=ec-${a.id}-abc123xyz&amount=50000`);
    assert.equal(await D.getBalance(env.DB, a.id), 0);
  } finally { t.restore(); }
});

test("계약 1건 요금: 기본 100원, 운영 설정으로 바꾼다 · 알림톡 단가와 따로", async () => {
  const env = makeEnv();
  assert.equal(DEFAULT_CONTRACT_PRICE, 100);
  assert.equal(await contractPriceOf(env.DB), 100);
  await D.setSetting(env.DB, "price_contract", "150");
  assert.equal(await contractPriceOf(env.DB), 150);
});

// ---------- 누구에게 계약 1건 100원인가 (2026-12 결정) ----------
import { billingMode, ESIGN_TRIAL_DEFAULT } from "../src/notify.js";
test("전자계약 조직은 늘 계약당, 상인회 · 모집 랜딩은 운영 설정(기본 발송당)을 따른다", async () => {
  const env = makeEnv();
  const es = await D.createAssociation(env.DB, { slug: "es", name: "전자계약", kind: "esign" });
  const mc = await D.createAssociation(env.DB, { slug: "mc", name: "상인회" });
  const fr = await D.createAssociation(env.DB, { slug: "fr", name: "모집", kind: "franchise" });
  assert.equal(await billingMode(env.DB, es), "per_doc");
  assert.equal(await billingMode(env.DB, mc), "per_send");
  assert.equal(await billingMode(env.DB, fr), "per_send");
  await D.setSetting(env.DB, "billing_mode", "per_send");
  assert.equal(await billingMode(env.DB, es), "per_doc", "운영 설정이 발송당이어도 전자계약은 계약당");
  assert.equal(ESIGN_TRIAL_DEFAULT, 100, "가입 체험 = 첫 계약 1건");
});

test("전자계약: 잔액이 100원보다 적으면 계약서를 만들지 않고, 만들면 100원이 한 번 빠진다", async () => {
  const { env, a, j } = await seed();
  const { newApiKey, hashApiKey, KEY_PREFIX } = await import("../src/apiv1.js");
  const key = newApiKey();
  await D.createApiKey(env.DB, { associationId: a.id, name: "k", prefix: key.slice(0, KEY_PREFIX.length + 6), keyHash: await hashApiKey(key), webhookUrl: "", webhookSecret: "w" });
  const make = () => worker.fetch(new Request(BASE + "/api/v1/documents", { method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ title: "임대차", template: "b-lease", signers: [{ name: "이을", email: "eul@example.com" }], send: false }) }), env);
  await D.setSetting(env.DB, `esign_transition_${a.id}`, "1"); // 전환 체험 크레딧을 이미 받은 조직으로
  assert.equal((await make()).status, 402, "잔액 0원");
  await D.addCredit(env.DB, a.id, 1000, { memo: "충전" });
  assert.equal((await make()).status, 201);
  assert.equal(await D.getBalance(env.DB, a.id), 900, "계약 1건 100원");
});

test("전환 전에 가입한 전자계약 조직은 첫 계약 1건(100원)을 한 번만 받는다", async () => {
  const env = makeEnv();
  const old = await D.createAssociation(env.DB, { slug: "old", name: "예전 가입", kind: "esign" });
  const rich = await D.createAssociation(env.DB, { slug: "rich", name: "잔액 있음", kind: "esign" });
  await D.addCredit(env.DB, rich.id, 5000, { memo: "충전" });
  await billingMode(env.DB, old); await billingMode(env.DB, old);
  await billingMode(env.DB, rich);
  assert.equal(await D.getBalance(env.DB, old.id), 100, "한 번만 · 1건");
  assert.equal(await D.getBalance(env.DB, rich.id), 5000, "이미 잔액이 있으면 주지 않는다");
  const mc = await D.createAssociation(env.DB, { slug: "mc2", name: "상인회" });
  await billingMode(env.DB, mc);
  assert.equal(await D.getBalance(env.DB, mc.id), 0, "전자계약이 아닌 조직은 해당 없음");
});
