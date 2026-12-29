// 토스 시크릿 키가 틀렸을 때: 손님 카드 실패로 세지 않고, 키 확인은 맞음 · 거절 · 모름을 가려낸다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const s = readFileSync(new URL("../static/_worker.js", import.meta.url), "utf8");
const cut = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
const src = cut("const tossKeyBad =", "const TG_ERR = {") + cut("async function tgCharge(", "const tgLog =") + cut("async function tgRenewOne(", "// ── 구글");
function make(status, body) {
  const calls = [], saved = [], alerts = [], mem = {}, kv = { get: async (k) => mem[k] || null, put: async (k, v) => { mem[k] = v; } };
  const fetch = async (u, o) => { calls.push({ u, m: o.method || "GET" }); return { ok: status < 300, status, json: async () => body }; };
  const f = new Function("fetch", "TG_TOSS", "TG", "ownerAlert", "tgToday", "tgOpen", "tgSave", "tgLog", "tgWhy", "tgMD", "tgAddDays", "tgNextMonth", "store", src + "\nreturn { tossKeyCheck, tossKeyDaily, tgToss, tgRenewOne };")(
    fetch, "https://toss.test", { PREFIX: "tg-", PRICE: 5900, ITEM: "구독", MAX_TRIES: 3, RETRY_DAYS: 3 }, async (e, m) => alerts.push(m), () => "2026-12-30", async () => "billing", async (e, a) => saved.push(a), () => {}, (r) => r.message, (d) => d, (d) => d, () => "2027-01-30", () => kv);
  return { ...f, calls, saved, alerts };
}
const env = { TOSS_SECRET_KEY: "live_sk_abcdefghijklmnop1234", SHOP_TOSS_WIDGET_SECRET_KEY: "live_gsk_abcdefghijklmnop5678" };
test("키 확인: 없는 주문이라는 답은 정상, 조회만 하고 키 전체는 돌려주지 않는다", async () => {
  const t = make(404, { code: "NOT_FOUND_PAYMENT" }), r = await t.tossKeyCheck(env);
  assert.deepEqual(r.map((x) => x.st), ["ok", "ok", "none"]); assert.deepEqual(r.map((x) => x.tail), ["1234", "5678", undefined]);
  assert.ok(t.calls.every((c) => c.m === "GET")); assert.ok(!JSON.stringify(r).includes("abcdefgh"));
  assert.equal(await t.tossKeyDaily(env), "ok"); assert.equal(t.alerts.length, 0);
});
test("키 확인: 토스가 거절하면 알리고, 토스 장애는 거절로 치지 않는다", async () => {
  for (const [st, code] of [[401, "UNAUTHORIZED_KEY"], [400, "INVALID_API_KEY"]]) { const t = make(st, { code }); assert.equal((await t.tossKeyCheck(env))[0].st, "bad"); await t.tossKeyDaily(env); assert.equal(t.alerts.length, 1); }
  const t = make(500, { code: "FAILED_INTERNAL_SYSTEM_PROCESSING" }); assert.equal((await t.tossKeyCheck(env))[0].st, "unknown"); await t.tossKeyDaily(env); assert.equal(t.alerts.length, 0);
});
test("자동결제: 키가 틀리면 손님 구독은 그대로, 카드 거절은 원래대로 실패 1번", async () => {
  const sub = () => ({ uid: "u", ck: "c", sub: { status: "active", next: "2026-12-30", day: 30, tries: 0, key: "k" } });
  let a = sub(), t = make(401, { code: "UNAUTHORIZED_KEY" }); assert.equal(await t.tgRenewOne(env, a, 0), "unknown"); assert.deepEqual(a, sub()); assert.equal(t.saved.length, 0);
  a = sub(); t = make(400, { code: "REJECT_CARD_PAYMENT", message: "거절" }); assert.equal(await t.tgRenewOne(env, a, 0), "failed"); assert.equal(a.sub.tries, 1); assert.equal(a.sub.status, "past_due");
  a = sub(); t = make(200, { status: "DONE", paymentKey: "p" }); assert.equal(await t.tgRenewOne(env, a, 0), "charged");
});
test("결제 · 환불 도중 키가 거절되면 바로 한 번만 알리고, 카드 거절에는 알리지 않는다", async () => {
  let t = make(401, { code: "UNAUTHORIZED_KEY" });
  for (let i = 0; i < 3; i++) assert.equal((await t.tgToss(env, "/v1/payments/confirm", {}, "x")).keyBad, true);
  assert.equal(t.alerts.length, 1); assert.ok(!t.alerts[0].includes("live_"));
  t = make(400, { code: "REJECT_CARD_PAYMENT" }); assert.equal((await t.tgToss(env, "/v1/payments/confirm", {}, "x")).keyBad, undefined); assert.equal(t.alerts.length, 0);
});
