// 메타 광고 낮 시간 감시 (metaPulse.js): 멈춤 · 급증 · 계정 막힘을 그날 바로, 같은 일은 한 번만
// 실행: node --experimental-sqlite --test cloudflare/test/metapulse.test.js
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import { pulseMeta, pulseState, judge, localNow } from "../src/metaPulse.js";
import { changeOf, readChanges, causeText, restless, touchedByHand } from "../src/metaChanges.js";
import { startedOn, firstWeek } from "../src/metaStart.js";
import { pace, saveBudget, getBudget, getPace } from "../src/metaPace.js";

const HOUR = "hourly_stats_aggregated_by_advertiser_time_zone", DATE = "2026-12-16";
const at = (h, m = 10, d = DATE) => Date.parse(`${d}T00:00:00Z`) + (h - 9) * 3600000 + m * 60000;
const rowsOf = (date, f) => Array.from({ length: 24 }, (_, h) => ({ date_start: date, spend: String(f(h)), [HOUR]: `${String(h).padStart(2, "0")}:00:00 - ${String(h).padStart(2, "0")}:59:59` })).filter((r) => Number(r.spend));
const past = (f = () => 1000, n = 7) => Array.from({ length: n }, (_, i) => rowsOf(new Date(Date.parse(DATE) - (i + 1) * 86400000).toISOString().slice(0, 10), f)).flat();
const kinds = (today, hour, before = past()) => judge([...before, ...rowsOf(DATE, today)], { date: DATE, hour }).map((x) => x.type);
let env, db, sent;
const send = async (m) => { sent.push(m); return { sent: true }; };
const api = (info, rows, calls = []) => ({ fetchImpl: async (u, i) => { calls.push([i.method, String(u)]);
  if (/activities/.test(String(u))) return Response.json(info.acts ? { data: info.acts } : { error: { code: 10, message: "권한" } }, { status: info.acts ? 200 : 400 });
  if (info.error) return Response.json({ error: info.error }, { status: 400 });
  return Response.json(/insights/.test(String(u)) ? { data: rows } : { account_status: 1, currency: "KRW", timezone_name: "Asia/Seoul", ...info }); } });
beforeEach(async () => {
  env = { ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) }; db = env.DB; sent = [];
  await D.createUser(db, { email: "ops@p.kr", passwordHash: "x", salt: "x", name: "운영자", role: "SUPERADMIN", associationId: null });
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "7771111", name: "가게<b>", margin: "50", managed: "1" })[k]).value);
});

test("평소와 같으면 조용하고, 멈춤과 급증만 말함", () => {
  assert.deepEqual(kinds((h) => (h < 14 ? 1000 : 0), 14), []);
  assert.deepEqual(kinds((h) => (h < 10 ? 1000 : 0), 14), ["stopped"]);
  assert.deepEqual(kinds((h) => (h < 12 ? 1000 : 0), 14), [], "집계가 늦은 것일 수 있어 두 시간은 기다림");
  assert.deepEqual(kinds((h) => (h < 10 ? 2300 : 0), 14), [], "하루치를 이미 다 쓴 것은 멈춤이 아님");
  assert.deepEqual(kinds(() => 0, 14, past((h) => (h < 9 ? 1000 : 0))), [], "원래 그 시간에 안 쓰는 계정");
  assert.deepEqual(kinds((h) => (h < 14 ? 2500 : 0), 14), ["surge"]);
  assert.deepEqual(kinds((h) => (h < 14 ? 1700 : 0), 14), [], "메타가 하루 예산을 조금 넘겨 쓰는 것은 정상");
  assert.deepEqual(kinds((h) => (h < 14 ? 9000 : 0), 14, past(() => 1000, 4)), [], "기록이 닷새가 안 되면 말하지 않음");
  assert.deepEqual(kinds((h) => (h < 14 ? 2500 : 0), 14, [...past(() => 1000, 6), ...rowsOf("2026-12-09", () => 2400)]), [], "지난주에 비슷하게 쓴 날이 있음");
  assert.deepEqual(localNow("America/Los_Angeles", at(14)), { date: "2026-12-15", hour: 21 }); assert.equal(localNow("없는곳", at(14)).hour, 14);
});

test("새 일은 한 번만 메일로, 밤에는 쉬고, 읽기만 함", async () => {
  const stop = [...past(), ...rowsOf(DATE, (h) => (h < 9 ? 1000 : 0))], calls = [];
  assert.equal((await pulseMeta(env, at(3), send, api({}, stop))).skipped, "night");
  const r = await pulseMeta(env, at(14), send, api({}, stop, calls));
  assert.deepEqual([r.items, r.fresh, r.mailed], [1, 1, 1]); assert.match(sent[0].subject, /광고 멈춤/); assert.match(sent[0].html, /가게&lt;b&gt;/); assert.doesNotMatch(sent[0].html, /undefined|—|가게<b>/);
  assert.ok(calls.length === 3 && calls.every(([m, u]) => m === "GET" && !/EAAB/.test(u)));
  assert.equal((await pulseMeta(env, at(15), send, api({}, stop))).skipped, "done");
  assert.equal((await pulseMeta(env, at(16), send, api({}, stop))).mailed, 0, "이어지는 일로 다시 보내지 않음");
  assert.equal((await pulseState(db, at(17))).items.length, 1);
  const ok = [...past(), ...rowsOf(DATE, (h) => (h < 18 ? 1000 : 0))];
  await pulseMeta(env, at(18), send, api({}, ok)); assert.equal((await pulseState(db, at(18))).items.length, 0, "풀리면 화면에서 사라짐");
  await pulseMeta(env, at(20), send, api({ account_status: 3 }, ok)); assert.equal(sent.length, 2); assert.match(sent[1].subject, /계정 상태/);
  assert.equal(await pulseState(db, at(20) + 15 * 3600000), null, "오래된 결과는 화면에 두지 않음");
});

test("낮에 끄고 '쉬는 중'으로 표시한 계정은 멈춤 메일을 보내지 않고, 다시 켠 뒤의 멈춤은 알림", async () => {
  const { setRest } = await import("../src/adsRest.js"), stop = [...past(), ...rowsOf(DATE, (h) => (h < 9 ? 1000 : 0))], n = sent.length;
  await setRest(db, "m7771111", true, at(11));
  const r = await pulseMeta(env, at(14), send, api({}, stop)); assert.deepEqual([r.items, sent.length], [0, n]);
  await setRest(db, "m7771111", true, at(11) - 5 * 86400000);
  await M.saveReport(db, "7771111", { generatedAt: new Date(at(8)).toISOString(), daily: [{ date: "2026-12-14", cost: 24000 }] });
  assert.equal((await pulseMeta(env, at(16), send, api({}, stop))).mailed, 1, "표시한 뒤 다시 나가던 광고가 멈춤");
  await setRest(db, "m7771111", false); await db.prepare("DELETE FROM meta_reports WHERE account_id='7771111'").run().catch(() => {});
});

test("메일이 실패하면 다음에 다시, 못 읽은 계정은 지난 결과 그대로, 토큰이 끊기면 한 줄만", async () => {
  const stop = [...past(), ...rowsOf(DATE, (h) => (h < 7 ? 1000 : 0))];
  await pulseMeta(env, at(12), async () => ({ sent: false }), api({}, stop));
  assert.equal((await pulseMeta(env, at(14), send, api({ error: { code: 2, message: "잠깐 오류" } }, []))).mailed, 1, "못 보낸 것을 다시");
  assert.equal((await pulseState(db, at(14))).items.length, 1);
  await pulseMeta(env, at(16), send, api({ error: { code: 190, message: "expired" } }, []));
  assert.deepEqual((await pulseState(db, at(16))).items.map((x) => x.type), ["token"]); assert.match(sent.at(-1).subject, /연결 끊김/);
});

test("아침 메일에 이미 실린 계정 상태는 다시 보내지 않고, 지출 한도는 알림", async () => {
  await M.saveReport(db, "7771111", { generatedAt: new Date(at(8)).toISOString(), diagnosis: { todo: [{ type: "health", title: "광고 계정 상태: 결제 문제", how: "" }] } });
  const r = await pulseMeta(env, at(10), send, api({ account_status: 3 }, [])); assert.deepEqual([r.items, r.fresh], [1, 0]);
  await M.saveReport(db, "7771111", { generatedAt: new Date(at(8)).toISOString() });
  await pulseMeta(env, at(12), send, api({ spend_cap: "100000", amount_spent: "100000" }, [])); assert.match(sent[0].subject, /지출 한도/);
  await M.saveIdle(db, "7771111", at(13)); assert.equal((await pulseMeta(env, at(14), send, api({ account_status: 3 }, []))).items, 0, "쉬는 계정은 보지 않음");
});

test("한 달 예산: 넘길 속도 · 다 씀 · 남을 속도를 가르고, 하루 튄 것으로는 말하지 않음", () => {
  const p = (o) => pace({ budget: 3100000, spent: 1500000, past: Array(7).fill(100000), today: 50000, date: "2026-12-16", hour: 12, ...o });
  assert.equal(p({}).state, "ok"); assert.ok(Math.abs(p({}).forecast - 3050000) < 1);
  const f = p({ past: Array(7).fill(200000) }); assert.equal(f.state, "fast"); assert.equal(f.outDay, 24); assert.ok(Math.abs(f.perDay - 1600000 / 15.5) < 1);
  assert.equal(p({ past: [400000, 100000, 100000, 50000, 50000, 50000, 50000] }).state, "ok", "어제 하루 튐");
  assert.equal(p({ spent: 3100000 }).state, "over"); assert.equal(p({ past: Array(7).fill(30000) }).state, "slow");
  assert.equal(p({ past: Array(7).fill(200000), today: 0 }).state, "slow", "오늘 멈춘 광고는 넘긴다고 하지 않음");
  assert.equal(p({ date: "2026-02-28", hour: 23, spent: 3000000 }).days, 28);
  assert.equal(p({ date: "2026-12-05", spent: 10000, past: [1000] }).state, "ok", "월초에는 '남는다'고 하지 않음");
});

test("한 달 예산: 넣은 계정만 한 번 더 묻고, 한 달에 한 번만 메일", async () => {
  const day = (d) => [...Array.from({ length: 7 }, (_, i) => rowsOf(new Date(Date.parse(d) - (i + 1) * 86400000).toISOString().slice(0, 10), () => 10000)).flat(), ...rowsOf(d, (h) => (h < 18 ? 10000 : 0))];
  const run = (d, h, spent, calls = []) => pulseMeta(env, at(h, 10, d), send, { fetchImpl: async (u, i) => { u = String(u); if (/activities/.test(u)) return Response.json({ data: [] }); calls.push(i.method); if (/insights/.test(u) && !/breakdowns/.test(u)) assert.match(decodeURIComponent(u), new RegExp(`"since":"${d.slice(0, 7)}-01"`));
    return Response.json(!/insights/.test(u) ? { account_status: 1, currency: "KRW", timezone_name: "Asia/Seoul" } : { data: /breakdowns/.test(u) ? day(d) : [{ spend: String(spent) }] }); } });
  const c0 = []; await run(DATE, 14, 1, c0); assert.equal(c0.length, 2, "예산을 안 넣으면 묻지 않음");
  assert.equal(await saveBudget(db, "7771111", "4,000,000원"), 4000000);
  const c1 = []; assert.equal((await run(DATE, 16, 3000000, c1)).mailed, 1); assert.deepEqual(c1, ["GET", "GET", "GET"]); assert.match(sent[0].subject, /예산을 넘길 속도/); assert.match(sent[0].html, /4,000,000원/);
  assert.equal((await getPace(db, "7771111", at(17))).state, "fast"); assert.equal(await getPace(db, "7771111", at(17, 0, "2027-01-02")), null, "달이 바뀌면 지난달 것을 보이지 않음");
  await run(DATE, 18, 500000); assert.equal((await getPace(db, "7771111", at(18))).state, "ok");
  assert.equal((await run("2026-12-18", 14, 3000000)).mailed, 0, "풀렸다 다시 생겨도 이번 달에는 한 번");
  assert.equal((await run("2026-12-20", 14, 4000000)).mailed, 1, "다 쓴 것은 따로 알림"); assert.match(sent[1].subject, /예산 소진/);
  const { paceBlock } = await import("../src/metaPages.js"), h = paceBlock(4000000, await getPace(db, "7771111", at(14, 30, "2026-12-20")));
  assert.match(h, /다 씀/); assert.doesNotMatch(h, /undefined|NaN|—/); assert.doesNotMatch(paceBlock(4000000, null), /undefined|NaN/);
  await saveBudget(db, "7771111", "5000000"); assert.equal(await getPace(db, "7771111", at(14, 30, "2026-12-20")), null, "예산을 바꾸면 다시 셈할 때까지 비움");
  await M.deleteAccount(db, "7771111"); assert.equal(await getBudget(db, "7771111"), 0);
});

const act = (event_type, h, extra, o = {}) => ({ event_type, event_time: new Date(at(h)).toISOString().replace(".000Z", "+0000"), extra_data: JSON.stringify(extra || {}), object_id: "9001", object_name: "봄세트<i>", ...o });
const won = (a, b) => ({ old_value: { type: "payment_amount", currency: "KRW", old_value: a }, new_value: { type: "payment_amount", currency: "KRW", new_value: b } });
const run = (a, b) => ({ run_status: { old_value: a, new_value: b } });

test("메타 변경 기록: 예산 · 켜고 끔 · 결제 실패를 사람 말로, 이름 없는 잡음은 뺌", () => {
  const f = (...a) => { const x = changeOf(act(...a)); return x && [x.level, x.type, x.text]; };
  assert.deepEqual(f("update_ad_set_budget", 9, won(24000, 240000)), ["광고세트", "budget", "예산 24,000원 → 240,000원"]);
  assert.deepEqual(f("update_campaign_budget", 9, { old_value: { currency: "USD", old_value: 1000 }, new_value: { currency: "USD", new_value: 500 } }), ["캠페인", "budget", "예산 50% 줄임"]);
  assert.deepEqual(f("update_ad_set_run_status", 9, run(1, 7)), ["광고세트", "status", "끔"]); assert.equal(f("update_ad_run_status", 9, run(7, 9)), null);
  assert.deepEqual(f("ad_account_billing_charge_failed", 9), ["", "pay", "결제 실패"]); assert.equal(f("ad_account_billing_charge", 9), null);
  assert.equal(f("update_ad_run_status_to_be_set_after_review", 9, run(7, 1)), null); assert.equal(f("first_delivery_event", 9), null); assert.equal(changeOf({ event_type: "update_ad_set_budget", event_time: "x" }), null);
  assert.deepEqual(f("update_ad_set_target_spec", 9), ["광고세트", "edit", "타겟 바꿈"]); assert.equal(changeOf({ ...act("update_ad_set_budget", 9), extra_data: "{깨짐" }), null);
});

test("알림에 원인을 붙이고, 사람이 직접 손댄 것과 콘솔에서 바꾼 것을 가름", async () => {
  const acts = [act("update_ad_set_run_status", 9, run(1, 7)), act("update_ad_set_budget", 8, won(10000, 90000), { object_id: "9002", object_name: "여름" }), act("create_ad_set", 1, {}, { object_id: "9003" }), act("ad_account_billing_decline", 0)];
  await pulseMeta(env, at(14), send, api({ acts }, [...past(), ...rowsOf(DATE, (h) => (h < 9 ? 1000 : 0))]));
  assert.match(sent[0].html, /그 무렵 메타 기록에 있는 것: 오늘 09:10 광고세트 &#39;봄세트&lt;i&gt;&#39; 끔, 오늘 00:10 결제 실패\./); assert.doesNotMatch(sent[0].html, /여름/);
  const items = acts.map(changeOf); assert.match(causeText("surge", items, "Asia/Seoul", at(14)), /여름' 예산 10,000원 → 90,000원/); assert.equal(causeText("stopped", [], "", at(14)), "");
  await D.run(db, "INSERT INTO meta_actions (account_id, level, obj_id, name, kind, before_v, after_v, by_name, done_at) VALUES ('7771111','adset','9002','여름','budget','10000','90000','운영자',?)", new Date(at(8, 12)).toISOString());
  const st = await readChanges(env, db, { account_id: "7771111" }, api({ acts }, []), at(15));
  assert.equal(touchedByHand(st.items, "9002"), undefined, "콘솔에서 바꾼 것"); assert.equal(touchedByHand(st.items, "9001").text, "끔");
  assert.deepEqual(restless([1, 2, 3].map((h) => changeOf(act("update_ad_set_budget", h, won(h, h + 1))))).map((x) => x.n), [3]);
  const { changesBlock } = await import("../src/metaPages.js"), h = changesBlock(st, at(15)); assert.match(h, /4건 · 메타에서 직접 2건/); assert.match(h, /봄세트&lt;i&gt;/); assert.doesNotMatch(h, /undefined|Invalid|—/); assert.equal(changesBlock(null), "");
});

test("첫 주 지킴이: 새로 시작한 날 · 도착이 적음 · 결과가 안 잡힘을 가름", () => {
  const d = (...x) => x.map((date_start) => ({ date_start, spend: "100" }));
  assert.deepEqual(startedOn(d("2026-12-15", "2026-12-16"), DATE), { date: "2026-12-15", age: 1 });
  assert.equal(startedOn([], DATE), null); assert.equal(startedOn([{ date_start: DATE, spend: "0" }], DATE), null);
  assert.equal(startedOn(d("2026-12-09", DATE), DATE), null, "일주일 간격으로 도는 광고는 새 시작이 아님");
  assert.equal(startedOn(d("2026-12-03", "2026-12-15"), DATE), null, "지난 2주 안에 광고가 있었음");
  const t = (clicks, views, res = 0, extra = {}) => ({ spend: "50000", inline_link_clicks: String(clicks), actions: [{ action_type: "landing_page_view", value: String(views) }, { action_type: "lead", value: String(res) }], ...extra });
  const k = (age, x) => firstWeek({ date: "2026-12-10", age }, x).map((y) => y.type);
  assert.deepEqual(k(0, t(500, 0)), ["start"], "시작한 날은 집계가 늦어 시작만 알림");
  assert.deepEqual(k(1, t(60, 10)), ["start", "arrive"]); assert.deepEqual(k(2, t(60, 40)), []); assert.deepEqual(k(2, t(40, 0)), [], "누름이 적으면 말하지 않음");
  assert.deepEqual(k(3, t(150, 120)), ["result"]); assert.deepEqual(k(2, t(150, 120)), []); assert.deepEqual(k(5, t(500, 0, 3)), [], "신청이 들어오면 문제 없음");
  assert.deepEqual(k(4, { spend: "1", inline_link_clicks: "300", actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "2" }] }), [], "메시지 광고");
  assert.match(firstWeek({ date: DATE, age: 2 }, t(60, 0))[0].text, /픽셀이 없거나/); assert.deepEqual(firstWeek(null, null), []);
});

test("쉬는 계정도 낮에 봄: 켜면 그날 한 번 알리고, 계속 쉬거나 계정이 막힌 것은 조용히", async () => {
  await M.saveIdle(db, "7771111", at(8));
  const calls = [], none = await pulseMeta(env, at(10), send, api({}, [], calls));
  assert.deepEqual([none.items, sent.length, calls.length], [0, 0, 2]);
  await pulseMeta(env, at(12), send, api({ account_status: 3 }, [])); assert.equal(sent.length, 0);
  const on = rowsOf(DATE, (h) => (h > 11 && h < 14 ? 5000 : 0));
  assert.equal((await pulseMeta(env, at(14), send, api({}, on))).mailed, 1); assert.match(sent[0].subject, /광고 시작/); assert.match(sent[0].html, /오늘 시작됐습니다/); assert.doesNotMatch(sent[0].html, /undefined|NaN|—/);
  await pulseMeta(env, at(16), send, api({}, on)); await pulseMeta(env, at(10, 10, "2026-12-17"), send, api({}, on)); assert.equal(sent.length, 1, "다음 날까지 다시 보내지 않음");
});

test("등록하지 않은 계정에서 광고비가 나가면 할 일로, 뺀 곳과 쉬는 곳은 조용히", async () => {
  await M.saveFound(db, [{ id: "8880001", name: "새가게", status: 1, active: true }, { id: "8880002", name: "쉬는곳", status: 1, active: false }, { id: "7771111", name: "등록됨", status: 1, active: true }]);
  const t = async () => (await M.watchNews(db, [], at(10) - 86400000, at(10))).todo;
  const a = await t(); assert.equal(a.length, 1); assert.match(a[0], /계정 1곳.*새가게\./); assert.doesNotMatch(a[0], /쉬는곳|등록됨/);
  await D.setSetting(db, "ads_found_skip", JSON.stringify(["m8880001"])); assert.deepEqual(await t(), []);
});

test("화면: 쉬던 계정이 시작하면 '광고가 없다'는 말 대신 시작했다고 보임", async () => {
  const { superMeta } = await import("../src/metaPages.js"), now = Date.now();
  await M.saveIdle(db, "7771111", now);
  const page = async () => (await superMeta({ db, env, user: { name: "운영자", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(await page(), /광고 쉬는 중/);
  await D.setSetting(db, "meta_pulse", JSON.stringify({ at: new Date(now).toISOString(), items: [{ key: "k", id: "7771111", name: "가게", type: "start", text: "시작" }] }));
  const h = await page(); assert.match(h, /광고 시작함/); assert.match(h, /쉬던 광고가 시작됐습니다/); assert.doesNotMatch(h, /광고 쉬는 중|나간 광고가 없어/);
});
