// 1시간마다 읽은 지금 잔액 · 오늘 광고비를 아침 알림에 겹쳐 보기 (이름과 숫자는 지어낸 것)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import { getLive, liveAlerts, liveReport, saveLive } from "../src/adsLive.js";
import { asksOf, contactList } from "../src/contactPlan.js";

const T0 = "2026-12-28T00:00:00.000Z", T1 = "2026-12-28T04:00:00.000Z";
const low = { type: "balance", bizmoney: 2000, daysLeft: 0.2, avgCost: 10000 }, stop = { type: "stopped", cause: "balance", bizmoney: 100, days: 5 };
const row = (biz, cost = 0, at = T1) => ({ at, biz, cost });

test("넉넉히 충전하면 알림을 거두고, 조금 충전하면 새 잔액으로 바꾼다", () => {
  assert.deepEqual(liveAlerts([low], row(50000), T0).alerts, []);
  const a = liveAlerts([low], row(15000), T0);
  assert.equal(a.charged, true); assert.equal(a.alerts[0].bizmoney, 15000); assert.equal(a.alerts[0].daysLeft, 1.5);
  assert.equal(liveAlerts([low], row(500), T0).alerts[0].daysLeft, 0.05);      // 더 줄었으면 더 급하게
  assert.equal(liveAlerts([{ ...low, stoppedDays: 2 }], row(1500, 300), T0).alerts[0].stoppedDays, undefined);
});
test("리포트보다 먼저 읽은 값 · 못 읽은 값은 쓰지 않는다", () => {
  assert.deepEqual(liveAlerts([low], row(50000, 0, "2026-12-27T20:00:00Z"), T0).alerts, [low]);
  assert.deepEqual(liveAlerts([low], undefined, T0).alerts, [low]);
  assert.deepEqual(liveAlerts([low], row(null, null), T0).alerts, [low]);
  assert.deepEqual(liveAlerts(null, row(1), T0).alerts, []);
});
test("멈춘 광고: 오늘 다시 나가면 멈춤이 아니고, 충전만 됐으면 꺼 둔 캠페인을 묻는다", () => {
  const r = liveAlerts([stop], row(50000, 300), T0); assert.equal(r.resumed, true); assert.deepEqual(r.alerts, []);
  const c = liveAlerts([stop], row(50000, 0), T0); assert.equal(c.resumed, false); assert.equal(c.alerts[0].cause, "charged");
  assert.equal(liveAlerts([{ ...stop, cause: "off" }], row(50000, 0), T0).alerts[0].cause, "off");
  const [ask] = asksOf({}, { win: { stopped: 5 }, urgent: { stopped: c.alerts[0] } });
  assert.match(ask.text, /충전하신 것은 확인했습니다/); assert.doesNotMatch(ask.text, /충전하시면|7일치 충전액/);
});
test("아침에는 넉넉했는데 낮에 빨리 줄어든 고객도 찾는다", () => {
  const days = (...n) => n.map((cost, i) => ({ date: `2026-12-2${i}`, cost })), week = days(10000, 0, 10000, 10000);
  const f = (biz, cost, d = week) => liveAlerts([], row(biz, cost), T0, d).alerts;
  assert.deepEqual([f(20000, 3000)[0].daysLeft, f(20000, 3000)[0].avgCost], [2, 10000]);
  assert.equal(f(20000, 40000)[0].daysLeft, 0.5);      // 오늘 벌써 네 배를 씀
  assert.deepEqual(f(30000, 3000), []); assert.deepEqual(f(100, 0, days(10000, 0)), []); assert.deepEqual(f(100, 0, null), []); assert.deepEqual(f(null, 5000), []);
  assert.deepEqual(liveAlerts([{ ...stop, cause: "off" }], row(100, 0), T0, week).alerts.map((a) => a.type), ["stopped"]);
  const l = liveReport({ generatedAt: T0, alerts: [], daily: week, plan: [{ id: "x" }] }, row(5000, 3000)).report;
  assert.equal(l.plan[0].title, "비즈머니 충전, 잔액 5,000원"); assert.match(l.plan[0].why, /하루치가 안 됩니다\. 오늘 안에 광고가 멈출/); assert.equal(l.plan.length, 2);
});
test("고객 리포트: 풀린 할 일만 빠진다", () => {
  const rep = { generatedAt: T0, alerts: [low, { type: "spike" }], plan: [{ id: "money:bizmoney", title: "비즈머니 충전, 잔액 2,000원" }, { id: "x" }] };
  const l = liveReport(rep, row(50000)); assert.deepEqual(l.report.plan, [{ id: "x" }]); assert.deepEqual(l.report.alerts, [{ type: "spike" }]);
  assert.equal(liveReport(rep, row(15000)).report.plan[0].title, "비즈머니 충전, 잔액 15,000원");
  assert.equal(liveReport(rep, row(1900)).report.plan[0].title, "비즈머니 충전, 잔액 1,900원"); assert.equal(liveReport(rep, row(2000)).report, rep); assert.equal(liveReport(null, row(1)).report, null);
});
test("이어진 흐름: 넘겨받은 값으로 연락할 고객에서 빠진다", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  const day = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10), was = new Date(Date.now() - 3600000).toISOString();
  for (const [id, al] of [["1", low], ["2", stop]]) {
    await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_cost,last_at,view_count) VALUES (?,?,?,?,1000,?,1)", id, `가게${id}`, was, `toklive${id}AAAAAAAAAAAAAAAA`, was);
    await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES (?,?,?)", id, JSON.stringify({ generatedAt: was, alerts: [al] }), was);
  }
  for (let n = 1; n <= 9; n++) await D.run(e.DB, "INSERT INTO ads_history (customer_id,date,cost) VALUES ('2',?,?)", day(n), n > 5 ? 10000 : 0);
  const hot = async () => (await contactList(e.DB, await A.listClients(e.DB))).filter((x) => x.asks.some((a) => a.hot)).map((x) => x.c.name).sort();
  assert.deepEqual(await hot(), ["가게1", "가게2"]);
  assert.equal(await saveLive(e.DB, { 1: { biz: 90000, cost: 100 }, 2: { biz: 70000, cost: 500 }, "x;": { biz: 1 }, 3: { biz: "abc" }, 4: null }), 2);
  assert.deepEqual(await hot(), []);
  await saveLive(e.DB, { 1: { biz: 100, cost: 0 } });      // 이번에 못 읽은 2번은 남고, 1번은 다시 급해짐
  assert.deepEqual(Object.keys(await getLive(e.DB)), ["1", "2"]); assert.deepEqual(await hot(), ["가게1"]);
  // 화면
  await D.createUser(e.DB, { email: "s@e.kr", passwordHash: "x", salt: "x", name: "s", role: "SUPERADMIN", associationId: null });
  const { default: worker } = await import("../src/index.js"), ctx = { waitUntil() {}, passThroughOnException() {} };
  const page = await (await worker.fetch(new Request("https://app.ur-team.com/ads/r/toklive2AAAAAAAAAAAAAAAA"), e, ctx)).text();
  // 운영사 콘솔: '멈춘 고객'에서 빠지고 다시 나간다고 알림
  const { superAds } = await import("../src/adsPages.js"), url = new URL("https://app.ur-team.com/super/ads");
  const con = await (await superAds({ db: e.DB, env: e, user: { id: 1, role: "SUPERADMIN", email: "s@e.kr" }, csrf: "c", query: url.searchParams, url, request: new Request(url) })).text();
  assert.match(con, /id="ads-back">오늘 광고가 다시 나가기 시작했습니다: <b>가게2<\/b> \(5일 만에/); assert.doesNotMatch(con, /id="ads-halted"/);
  assert.match(page, /오늘 광고가 다시 나가기 시작했습니다/); assert.match(page, /"resumed":true/);
  assert.equal((await worker.fetch(new Request("https://app.ur-team.com/ads/api/live", { method: "PUT", body: "{}" }), e, ctx)).status, 401);
});
