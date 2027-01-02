// 꺼 둔 고객은 결제하지 않고, 대량 발송은 한 줄을 한 창만 보낸다 (2027-01-02)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as B from "../src/billing.js";

const site = (await import(new URL("../../ur-team-site/dist/_worker.js", import.meta.url))).default;
const KEYS = { TOSS_CLIENT_KEY: "test_ck_abcdefgh12345678", TOSS_SECRET_KEY: "test_sk_abcdefgh12345678" };
const at = (d) => Date.parse(d + "T00:30:00Z");

async function toss(fn) { // 토스로 나가는 요청을 센다
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (u) => { const s = String(u); if (!s.includes("tosspayments")) return new Response("ok");
    if (s.includes("/orders/")) return Response.json({ code: "NOT_FOUND_PAYMENT" }, { status: 404 });
    sent.push(s); return Response.json({ status: "DONE", paymentKey: "pk", receipt: { url: "https://x" } }); };
  try { await fn(sent); } finally { globalThis.fetch = real; }
}

for (const status of ["active", "past_due"]) test(`꺼 둔 고객사(${status}): 결제하지 않고 날짜만 밀며, 다시 켜도 밀린 달이 한꺼번에 빠지지 않는다`, async () => {
  const env = makeEnv(KEYS), a = await D.createAssociation(env.DB, { slug: "brand", name: "가게", kind: "franchise" });
  const key = await B.sealBillingKey(env, "bk_1");
  await D.run(env.DB, `INSERT INTO subscriptions (association_id, plan, monthly_amount, billing_day, billing_key, customer_key, status, next_charge_on, retry_on, fail_count)
    VALUES (?,?,?,?,?,?,?,?,?,?)`, a.id, "pro", 55000, 5, key, "ck_1", status, "2026-11-05", status === "past_due" ? "2026-11-07" : "", status === "past_due" ? 1 : 0);
  await D.setAssociationActive(env.DB, a.id, false);
  await toss(async (sent) => {
    const r = await B.runBilling(env, { now: at("2027-01-10") });
    assert.deepEqual([r.charged, r.paused, sent.length], [0, 1, 0]);
    assert.equal((await B.getSubscription(env.DB, a.id)).next_charge_on, "2027-02-05");
    await D.setAssociationActive(env.DB, a.id, true);
    await B.runBilling(env, { now: at("2027-01-11") }); assert.equal(sent.length, 0);
    assert.equal((await B.runBilling(env, { now: at("2027-02-05") })).charged, 1); assert.equal(sent.length, 1);
  });
});

test("대량 발송: 같은 줄은 먼저 집은 쪽만 보낸다", async () => {
  const env = makeEnv(), a = await D.createAssociation(env.DB, { slug: "law", name: "법인", kind: "esign" });
  const d = await D.createDocument(env.DB, { associationId: a.id, title: "t", body: "b", contentHash: "h", createdBy: null, draft: 1 });
  await D.run(env.DB, "INSERT INTO doc_batches (association_id, source_id, title) VALUES (?,?,?)", a.id, d.id, "t");
  const b = (await D.listBatches(env.DB, a.id))[0]; await D.addBatchRow(env.DB, b.id, { seq: 1, name: "가", phone: "01011112222" });
  const [row] = await D.nextBatchRows(env.DB, b.id, 5);
  assert.equal(await D.claimBatchRow(env.DB, row.id), true);
  assert.equal(await D.claimBatchRow(env.DB, row.id), false);
  const c = await D.batchCounts(env.DB, b.id); assert.deepEqual([c.pending, c.sending, c.sent], [0, 1, 0]);
});

test("3D 견적: 서버가 다시 계산할 수 없는 줄로는 주문서를 만들지 않는다", async () => {
  const m = new Map(), kv = { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async () => {}, list: async () => ({ keys: [], list_complete: true }) };
  for (const mode of ["pay", "quote"]) {
    const f = new FormData(); for (const [k, v] of Object.entries({ name: "시험", phone: "01000000000", email: "t@example.com", agree: "1", mode, lines: JSON.stringify([{ item: "a", qty: 1, krw: 1000, kind: "own" }]) })) f.set(k, v);
    const r = await (await site.fetch(new Request("https://ur-team.com/api/p3/instant", { method: "POST", body: f, headers: { origin: "https://ur-team.com" } }),
      { ADMIN: kv, VIEWS: kv, LEADS: kv, ASSETS: { fetch: async () => new Response("x") } }, { waitUntil() {}, passThroughOnException() {} })).json();
    assert.equal(r.ok, false); assert.match(r.message, /견적 요청으로 접수/);
  }
  assert.equal([...m.keys()].filter((k) => /^(quote|lead)/.test(k)).length, 0);
});

test("멈춘 출력소: 정기 작업이 입점 이용료를 빼지 않고 날짜만 민다", async () => {
  const m = new Map([["acct:k1", JSON.stringify({ id: "k1", uid: "u1", ven: { name: "출력소", status: "off" }, vsub: { key: "sealed", status: "active", next: "2026-11-05", day: 5 } })]]);
  const kv = { get: async (k, t) => { const v = m.get(k); return v == null ? null : t === "json" || t?.type === "json" ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); },
    list: async ({ prefix }) => ({ keys: prefix === "vsub:" ? [{ name: "vsub:k1", metadata: { d: "2026-11-05" } }] : [], list_complete: true }) };
  await toss(async (sent) => {
    const r = await site.fetch(new Request("https://ur-team.com/api/sub/renew", { method: "POST", headers: { "x-cron-key": "ck" } }),
      { ACCOUNTS: kv, VIEWS: kv, CRON_KEY: "ck", SESSION_SECRET: "s", KAKAO_REST_KEY: "k", KAKAO_CLIENT_ID: "k", GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g", ...KEYS, TOSS_BILLING: "1", ASSETS: { fetch: async () => new Response("x") } }, { waitUntil() {}, passThroughOnException() {} });
    const out = await r.json(); assert.equal(out.ven?.paused, 1, JSON.stringify(out).slice(0, 300)); assert.equal(sent.length, 0);
    assert.ok(JSON.parse(m.get("acct:k1")).vsub.next > new Date().toISOString().slice(0, 10));
  });
});
