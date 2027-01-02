// '쉬는 중' 표시: 일부러 멈춘 광고는 알림을 거두고, 다시 나가면 저절로 풀린다 (src/adsRest.js)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as G from "../src/googleAds.js";
import * as M from "../src/metaAds.js";
import { ensureSchema } from "../src/schema.js";
import { restMap, setRest, restingOf, quietReport, dropRest, kstDay, restPlans, setRestPlan, checkPlan, planStep } from "../src/adsRest.js";
import { superMetaFound } from "../src/metaPages.js";
import { superGadsFound } from "../src/gadsPages.js";
import { restPanel } from "../src/contactPlan.js";
import { superChannels, channelRows } from "../src/channelsPage.js";
import { superRest } from "../src/contactPlan.js";
import { superGads, alertsBlock } from "../src/gadsPages.js";
import { superMeta } from "../src/metaPages.js";
import { superAds } from "../src/adsPages.js";

const DAY = 86400000, now = Date.now(), day = (n) => kstDay(now - n * DAY);
const daily = (from) => Array.from({ length: 14 }, (_, i) => ({ date: day(14 - i), cost: 14 - i > from ? 5000 : 0 }));
const stop = { type: "stopped", level: "높음", days: 5, title: "광고가 5일째 나가지 않고 있습니다", detail: "확인" };
let db, env;
const ctx = (form) => ({ db, env, user: { id: "u", name: "운영", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams(), url: new URL("https://x.test/super/channels"), request: new Request("https://x.test/super/channels", { headers: { origin: "https://x.test", host: "x.test" } }), form: form && new URLSearchParams(form) });
const page = async (f) => (await (await f(ctx())).text());
before(async () => {
  env = makeEnv(); db = env.DB; await ensureSchema(db);
  const rep = { generatedAt: new Date(now).toISOString(), mode: "efficiency", period: { days: 28 }, totals: { cost: 45000, sales: 0, clk: 90 }, daily: daily(5), alerts: [stop], plan: [{ id: "stopped", title: "광고가 멈춘 까닭 확인하기" }, { id: "x", title: "다른 일" }] };
  await D.run(db, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_at,last_mode,last_cost,last_alerts) VALUES ('1','가상 꽃집','2026-01-01','tok1',?,'efficiency',45000,1)", rep.generatedAt);
  await D.run(db, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES ('1',?,?)", JSON.stringify(rep), rep.generatedAt);
  for (const d of daily(5)) await D.run(db, "INSERT INTO ads_history (customer_id,date,cost) VALUES ('1',?,?)", d.date, d.cost);
  await G.saveAccount(db, "1234567890", G.normalizeAccount((k) => ({ name: "가상 학원" })[k]));
  await G.saveReport(db, "1234567890", { ...rep, proposals: [] });
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "777777", name: "가상 카페", managed: "1" })[k]).value);
  await M.saveReport(db, "777777", { ...rep, proposals: [] });
});

test("표시한 날 뒤로 돈이 나가면 쉬는 것이 아니다. 끄기 전 그날 아침에 쓴 돈으로는 풀리지 않는다", () => {
  const map = { g1: new Date(now).toISOString() }, was = { g1: new Date(now - DAY).toISOString() };
  assert.equal(restingOf(map, "g1", daily(5)), true);
  assert.equal(restingOf(map, "g2", daily(5)), false);
  assert.equal(restingOf(map, "g1", [...daily(5), { date: day(0), cost: 9000 }]), true, "표시한 그날 쓴 돈");
  assert.equal(restingOf(map, "g1", daily(5), { at: new Date(now + 1).toISOString(), cost: 300 }), true);
  assert.equal(restingOf(was, "g1", [...daily(5), { date: day(0), cost: 1 }]), false, "다음 날 다시 나감");
  assert.equal(restingOf(was, "g1", daily(5), { at: new Date(now).toISOString(), cost: 300 }), false);
  const cut = new Map([["1", { spent: day(0), stopped: 0 }]]);
  assert.equal(dropRest({ n1: map.g1 }, cut, new Map()).size, 1);
  assert.equal(restingOf(map, "g1", daily(5), { at: new Date(now - DAY).toISOString(), cost: 300 }), true);
  const r = quietReport(map, "g1", { daily: daily(5), alerts: [stop, { type: "spike" }], plan: [{ id: "stopped" }, { id: "x" }] });
  assert.deepEqual([r.alerts.length, r.plan.length, r.resting], [1, 1, true]);
  const wins = new Map([["1", { spent: day(6), stopped: 5 }]]), back = new Map([["1", { resumed: true, stopped: stop }]]);
  assert.equal(dropRest({ n1: map.g1 }, wins, back).size, 0, "오늘 다시 나간 곳은 그대로");
  assert.equal(wins.get("1").stopped, 5);
});
test("단추를 누르면 세 매체 모두 알림이 사라지고, 풀면 돌아온다", async () => {
  const before = await page(superChannels);
  for (const k of ["n1", "g1234567890", "m777777"]) assert.ok(before.includes(`name="key" value="${k}"`), k);
  assert.match(before, /광고가 멈춘 광고주 3곳/); assert.doesNotMatch(before, /id="rest"/);
  assert.match(await page(superAds), /id="ads-halted"/);
  assert.match(await page(superGads), /나가지 않고 있습니다/);
  for (const k of ["n1", "g1234567890", "m777777"]) assert.match(decodeURIComponent((await superRest(ctx({ key: k }))).headers.get("location")), /쉬는 중으로 표시했습니다/);
  const h = await page(superChannels);
  assert.doesNotMatch(h, /광고가 멈춘 광고주|일째 멈춤|일부러 쉬는 중/); assert.match(h, /쉬는 중으로 표시한 광고 <span class="badge badge-muted">3곳/);
  assert.ok((await channelRows(db)).every((r) => !r.stopped));
  const n = await page(superAds); assert.doesNotMatch(n, /id="ads-halted"/); assert.match(n, /알림을 뺀 고객 1곳: 가상 꽃집/);
  for (const f of [superGads, superMeta]) { const t = await page(f); assert.doesNotMatch(t, /나가지 않고 있습니다|멈춘 까닭/); assert.match(t, /표시해 둔 계정이라/); }
  await superRest(ctx({ key: "g1234567890", undo: "1" }));
  assert.deepEqual(Object.keys(await restMap(db)).sort(), ["m777777", "n1"]);
  assert.match(await page(superChannels), /광고가 멈춘 광고주 1곳/);
});
test("없는 고객 · 이상한 값은 저장하지 않는다. 저장된 원본 리포트는 그대로", async () => {
  for (const key of ["n999", "g999", "x1", "", "n1;"]) assert.match(decodeURIComponent((await superRest(ctx({ key }))).headers.get("location")), /찾지 못했습니다/);
  assert.equal(Object.keys(await restMap(db)).length, 2);
  assert.equal((await M.getReport(db, "777777")).alerts.length, 1);
  assert.match(alertsBlock({ resting: true, alerts: [] }), /저절로 풀립니다/);
  assert.equal(A.STOP_DAYS, 3);
});
test("한 달 넘게 쉰 곳은 다시 물어보게", () => {
  const row = (n) => [{ name: "가<i>", google: { resting: "g1", restAt: new Date(now - n * DAY).toISOString() } }];
  assert.match(restPanel(row(3), "c"), /표시한 지 3일/); assert.doesNotMatch(restPanel(row(3), "c"), /한 달이/);
  assert.match(restPanel(row(31), "c"), /한 달이 넘었습니다/); assert.match(restPanel(row(0), "c"), /오늘 표시함/); assert.doesNotMatch(restPanel(row(3), "c"), /<i>/);
});
test("분석하지 않는 계정: 할 일에 뜨고, 빼면 사라지고, 되돌릴 수 있다", async () => {
  await M.saveFound(db, [{ id: "888881", name: "새 카페<i>", status: 1, active: true }, { id: "888882", name: "쉬는 카페", status: 1, active: false }]);
  await D.setSetting(db, G.GADS_WATCH_KEY, JSON.stringify({ at: new Date(now).toISOString(), problems: [], found: [{ id: "2223334444", name: "새 학원" }] }));
  const msg = async (f, form) => decodeURIComponent((await f(ctx(form))).headers.get("location"));
  assert.match(await page(superChannels), /분석하지 않는 광고 계정 2곳.*구글 1곳.*메타 1곳 \(광고 중\)/);
  assert.match(await msg(superMetaFound, [["id", "888881"], ["skip", "1"]]), /1곳을 목록에서 뺐습니다/);
  assert.match(await msg(superGadsFound, [["id", "2223334444"], ["skip", "1"]]), /1곳을 목록에서 뺐습니다/);
  assert.doesNotMatch(await page(superChannels), /분석하지 않는 광고 계정/);
  const m = await page(superMeta); assert.match(m, /추가하지 않은 광고 계정 <span class="badge badge-wait">1곳/); assert.match(m, /목록에서 뺀 계정 1곳/); assert.doesNotMatch(m, /새 카페<i>/);
  const g = await page(superGads); assert.doesNotMatch(g, /id="gads-found"/); assert.match(g, /목록에서 뺀 계정 1곳/);
  assert.equal(await G.getAccount(db, "2223334444"), null, "빼기는 추가가 아님");
  assert.match(await msg(superMetaFound, [["id", "999"], ["skip", "1"]]), /먼저 골라/); assert.match(await msg(superMetaFound, [["skip", "1"]]), /먼저 골라/);
  assert.match(await msg(superMetaFound, [["id", "888881"], ["skip", "0"]]), /다시 넣었습니다/);
  assert.match(await page(superChannels), /분석하지 않는 광고 계정 1곳/);
  assert.match(await msg(superGadsFound, [["id", "2223334444"]]), /1곳을 추가/);
});
test("매시간 점검 · 고객 리포트 · 이상 신호 메일도 쉬는 중을 안다", async () => {
  const worker = (await import("../src/index.js")).default, T = "T".repeat(24);
  await D.run(db, "UPDATE ads_clients SET token=? WHERE customer_id='1'", T);
  await D.createUser(db, { email: "op@example.com", passwordHash: "x", salt: "x", name: "운영", role: "SUPERADMIN", associationId: null });   // 없으면 모든 주소가 /setup 으로
  const key = await A.issueSyncToken(db), conf = async () => (await (await worker.fetch(new Request("https://app.ur-team.com/ads/api/configs", { headers: { authorization: `Bearer ${key}` } }), env, { waitUntil() {}, passThroughOnException() {} })).json()).clients["1"];
  const open = async () => (await (await worker.fetch(new Request(`https://app.ur-team.com/ads/r/${T}`, { headers: { "user-agent": "facebookexternalhit/1.1" } }), env, { waitUntil() {}, passThroughOnException() {} })).text());
  const has = (h) => JSON.parse(h.split('id="adsData">')[1].split("</script>")[0]);
  await setRest(db, "n1", true);
  assert.equal((await conf()).resting, true);
  const h = await open(); assert.match(h, /쉬는 중으로 알고/); assert.ok(!JSON.stringify(has(h)).includes("5일째 나가지"));
  await setRest(db, "n1", false);
  assert.equal((await conf()).resting, undefined);
  const n = await open(); assert.doesNotMatch(n, /쉬는 중으로 알고/); assert.ok(JSON.stringify(has(n)).includes("5일째 나가지"));
  let sent = 0; const send = async () => { sent++; return { sent: true }; }, rep = { generatedAt: new Date(now).toISOString(), daily: daily(5), alerts: [{ ...stop, date: day(5) }] };
  await setRest(db, "g77", true);
  assert.equal(await G.sendAlertMail(env, db, { customer_id: "77", managed: 1, report_email: "a@example.com" }, rep, send), false); assert.equal(sent, 0);
  await setRest(db, "g77", false);
  assert.equal(await G.sendAlertMail(env, db, { customer_id: "77", managed: 1, report_email: "a@example.com" }, rep, send), true); assert.equal(sent, 1);
});

test("쉬는 기간: 끌 때 · 새는 돈 · 켤 때를 때맞춰 말하고, 다시 나가면 조용해진다", () => {
  const p = { from: "2020-01-01", to: "2020-01-04T08:30" }, at = (s) => Date.parse(`${s}:00+09:00`);
  const say = (when, x) => (planStep(p, x, at(when)) || {}).label || "";
  assert.equal(say("2019-12-30T12:00"), "");
  assert.equal(say("2019-12-31T21:00", { spent: "2019-12-31" }), "오늘 밤 끄기");
  assert.equal(say("2020-01-02T09:00", { spent: "2020-01-01" }), "");
  assert.equal(say("2020-01-02T09:00", { live: { cost: 100, at: new Date(at("2020-01-02T08:10")).toISOString() } }), "쉬는 날 광고 나감");
  assert.equal(say("2020-01-04T07:00", { spent: "2019-12-31" }), "오늘 다시 켜기");
  assert.equal(say("2020-01-04T09:00", { spent: "2019-12-31" }), "다시 켤 때 지남");
  assert.equal(say("2020-01-04T11:00", { live: { cost: 100, at: new Date(at("2020-01-04T10:10")).toISOString() } }), "");
  assert.equal(say("2020-01-05T09:00", { spent: "2020-01-04" }), "");
  assert.equal(say("2020-01-20T09:00", { spent: "2019-12-31" }), "");
  const n = at("2019-12-31T21:00");
  assert.deepEqual(checkPlan("2020-01-01", "2020-01-04", "08:30", n).value, p);
  for (const a of [["", "2020-01-04", "08:30"], ["2020-02-31", "2020-03-04", "08:30"], ["2020-01-04", "2020-01-04", "08:30"], ["2019-01-01", "2019-01-04", "08:30"], ["2020-01-01", "2020-12-04", "08:30"], ["2020-01-01", "2020-01-04", "25:00"]]) assert.ok(checkPlan(...a, n).error, a.join());
});
test("쉬는 기간 안에서는 알림을 거두고, 어제 조금 샌 돈으로 풀리지 않으며, 지우면 돌아온다", async () => {
  await setRest(db, "n1", false);
  const back = new Date(now + 9 * 3600e3 + 3 * DAY).toISOString().slice(0, 10), form = (o) => ({ ...ctx(o), params: { id: "1" } });
  assert.match(decodeURIComponent((await A.superAdsRestPlan(form({ from: day(1), to: back, time: "08:30" }))).headers.get("location")), /저장했습니다/);
  assert.equal(restingOf(await restMap(db), "n1", [{ date: day(1), cost: 500 }]), true);
  assert.equal(restingOf(await restMap(db), "n1", [{ date: day(0), cost: 500 }]), false);
  const h = await page(superAds); assert.doesNotMatch(h, /id="ads-halted"/); assert.match(h, /에 다시 켜기<\/span>/);
  assert.match(await page(superChannels), /부터 쉬고/);
  await setRestPlan(db, "n1", { from: day(4), to: `${day(1)}T08:30` });
  assert.match(await page(superAds), /다시 켜기로 한 때가 지났습니다/);
  assert.equal("n1" in (await restMap(db)), false, "켤 때가 지나면 멈춤 알림도 돌아온다");
  assert.match(decodeURIComponent((await A.superAdsRestPlan(form({ clear: "1" }))).headers.get("location")), /지웠습니다/);
  assert.deepEqual(await restPlans(db), {});
  assert.match(decodeURIComponent((await A.superAdsRestPlan(form({ from: "x" }))).headers.get("location")), /모두 골라/);
});
