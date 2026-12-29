// 상태 바뀜 시험: 계정 상태(마진 앎 · 모름 · 기준선 있음/없음) × 리포트 종류(전환 없음 · 매출 · 문의)를 모두 조합해
// 자동 운영 8가지 일을 돌려 보고, 어느 조합에서도 '조용히 통째로 멈춤'이 없는지 본다.
// 12-07~19 스타라이트에서 실제로 난 멈춤(제외 키워드 10일 · 새 키워드 0개 · 전환이 잡힌 날 8가지 모두 멈춤)은
// 모두 '상태가 바뀌는 순간'이나 '평범하지 않은 상태'에서 났다. 새 쉼 조건을 넣으면 아래 목록에 이름을 붙여야 이 시험이 통과한다.
// 실행: node --experimental-sqlite --test cloudflare/test/ads-states.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";

let env, envKeys;
const MONDAY = "2026-12-21";                        // 월요일에만 하는 일(새 문구 · 예산)도 돌게
const okFetch = async (u, init) => ({ ok: true, status: 200, json: async () => (init && init.method === "GET" ? [] : []) });
before(async () => {
  env = makeEnv();
  await ensureSchema(env.DB);
  envKeys = { ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" };
});
const run = async (c, task) => {
  await env.DB.prepare("DELETE FROM ads_limits WHERE k LIKE 'autoday:%'").run();
  return A.autopilotRun(envKeys, env.DB, c, task, { fetchImpl: okFetch }, MONDAY);
};
const EFF_BASE = JSON.stringify({ mode: "efficiency", roas: 0, ctr: 2, cvr: 0, cpa: 0, cpc: 500, since: "2026-11-01", until: "2026-11-28", at: "2026-11-29" });
const PROFIT_BASE = JSON.stringify({ mode: "profit", roas: 300, ctr: 2, cvr: 2, cpa: 20000, cpc: 500, since: "2026-11-01", until: "2026-11-28", at: "2026-11-29" });
const CLIENT_STATES = {
  "마진 확인함": { margin_confirmed: 1, margin_unknown: 0, baseline: "" },
  "마진 모름 · 기준선 없음": { margin_confirmed: 0, margin_unknown: 1, baseline: "" },
  "마진 모름 · 클릭 기준선": { margin_confirmed: 0, margin_unknown: 1, baseline: EFF_BASE },
  "마진 모름 · 매출 기준선": { margin_confirmed: 0, margin_unknown: 1, baseline: PROFIT_BASE },
  "마진 확인 전 (아무것도 안 고름)": { margin_confirmed: 0, margin_unknown: 0, baseline: "" },
};
const REPORT_KINDS = {
  "전환 없음": { mode: "efficiency" },
  "매출 있음": { mode: "profit" },
  "문의 기준": { mode: "leads" },
};
// 일을 통째로 쉬게 하는 이유 중 허용되는 것: 예정된 쉼, 할 일이 없음, 사람이 할 일이 이름 붙은 것(마진율 확인 필요)
const ALLOWED_TASK_SKIP = /월요일에만|지금은 없음|오늘 이미 했음|마진율 확인 필요|리포트 없음|꺼져 있음|흑자일 때만|이번 주에 이미 바꿈|일 뒤 다시|예산을 바꾸지 않음/;
const MARGIN_GATE = /마진율|기준선/;

let n = 0;
for (const [sName, st] of Object.entries(CLIENT_STATES)) for (const [rName, rk] of Object.entries(REPORT_KINDS)) {
  test(`상태 조합: ${sName} × ${rName}`, async () => {
    const id = String(7100 + n++);
    await A.syncClients(env.DB, [{ id, name: `상태${id}` }]);
    await D.run(env.DB, `UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, autopilot_on_at='2026-01-01', started_at='2026-01-01',
      margin_confirmed=?, margin_unknown=?, baseline=? WHERE customer_id=?`, st.margin_confirmed, st.margin_unknown, st.baseline, id);
    const settings = { step: 0.2, marginConfirmed: !!st.margin_confirmed, baselineRoas: st.baseline === PROFIT_BASE ? 300 : 0 };
    const rep = { generatedAt: new Date().toISOString(), mode: rk.mode, settings, alerts: [],
      items: [{ id: "nkw-s1", name: "키워드", adgroupId: "grp-s1", campaign: "c", cost: 30000, clk: 40, verdict: "판단 보류" }],
      period: { since: "2026-11-23", until: "2026-12-20", days: 28 }, totals: {} };
    await D.run(env.DB, `INSERT INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,datetime('now'))
      ON CONFLICT(customer_id) DO UPDATE SET json=excluded.json`, id, JSON.stringify(rep));
    const c = await A.getClient(env.DB, id);
    const out = {};
    for (const task of A.AUTOPILOT_TASKS) {
      const r = await run(c, task);
      out[task] = r;
      assert.ok(r && !r.error, `${task}: 오류 ${r && r.error}`);
      if (typeof r.skipped === "string") assert.match(r.skipped, ALLOWED_TASK_SKIP, `${task}: 이름 없는 쉼 '${r.skipped}' (새 쉼 조건이면 ALLOWED_TASK_SKIP 에 분류)`);
      // 아무것도 안 했으면 반드시 이유가 있어야 함. 이유가 없으면 3일 뒤 '멈춤 의심'이 잘못 울림 (12-23 세 가지 · 12-24 예산 옮기기)
      assert.ok((r.done || []).length || (typeof r.skipped === "string" ? r.skipped : (r.skipped || []).some((x) => x && x.reason)), `${task}: 아무것도 안 했는데 이유가 없음`);
    }
    // 마진을 몰라도 할 수 있는 일은 어떤 상태에서도 마진 · 기준선 때문에 쉬지 않음
    for (const task of A.MARGIN_FREE_TASKS)
      assert.doesNotMatch(String(out[task].skipped || ""), MARGIN_GATE, `${task} 가 마진 · 기준선 때문에 쉼`);
    // 8가지가 모두 같은 이유로 쉬는 '통째 멈춤'은 없음
    const all = A.AUTOPILOT_TASKS.map((t) => out[t].skipped).filter((x) => typeof x === "string");
    assert.ok(!(all.length === A.AUTOPILOT_TASKS.length && new Set(all).size === 1), `8가지가 모두 '${all[0]}' 로 멈춤`);
  });
}

test("상태 바뀜: 전환 없음(클릭 기준선) → 매출이 충분히 쌓이면 매출 기준선으로 바뀌고 입찰가도 다시 움직임", async () => {
  const id = "7199";
  await A.syncClients(env.DB, [{ id, name: "바뀜" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_on_at='2026-01-01', margin_confirmed=0, margin_unknown=1, baseline=? WHERE customer_id=?", EFF_BASE, id);
  const eff = { generatedAt: new Date().toISOString(), mode: "efficiency", settings: {}, alerts: [], items: [], period: { since: "2026-11-23", until: "2026-12-20", days: 28 },
    totals: { cost: 300000, clk: 600, imp: 30000 } };
  await A.saveReport(env.DB, id, eff, JSON.stringify(eff));
  assert.equal(A.parseBaseline((await A.getClient(env.DB, id)).baseline).mode, "efficiency");
  // 매출이 잡히기 시작 (충분히: 전환 20건 · ROAS 300%) → 기준선을 매출로 다시 잡음
  const prof = { ...eff, mode: "profit", totals: { cost: 400000, sales: 1200000, real: 1200000, imp: 40000, clk: 800, conv: 20 } };
  await A.saveReport(env.DB, id, prof, JSON.stringify(prof));
  const b = A.parseBaseline((await A.getClient(env.DB, id)).baseline);
  assert.equal(b.mode, "profit");
  assert.equal(b.roas, 300);
  // 그 기준선으로 판단한 다음 리포트에서는 입찰가도 '마진율 확인 필요'로 쉬지 않음
  const next = { ...prof, settings: { baselineRoas: 300, marginConfirmed: false } };
  await A.saveReport(env.DB, id, next, JSON.stringify(next));
  const c = await A.getClient(env.DB, id);
  assert.doesNotMatch(String((await run(c, "bids")).skipped || ""), MARGIN_GATE);
  // 매출이 아직 적으면(전환 2건) 기준선을 바꾸지 않음, 그래도 마진이 필요 없는 일은 계속
  const id2 = "7198";
  await A.syncClients(env.DB, [{ id: id2, name: "바뀜2" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_on_at='2026-01-01', margin_confirmed=0, margin_unknown=1, baseline=? WHERE customer_id=?", EFF_BASE, id2);
  const few = { ...eff, mode: "profit", totals: { cost: 400000, sales: 100000, real: 100000, imp: 40000, clk: 800, conv: 2 } };
  await A.saveReport(env.DB, id2, few, JSON.stringify(few));
  const c2 = await A.getClient(env.DB, id2);
  assert.equal(A.parseBaseline(c2.baseline).mode, "efficiency");
  assert.match(String((await run(c2, "bids")).skipped || ""), /마진율 확인 필요/);
  assert.doesNotMatch(String((await run(c2, "negatives")).skipped || ""), MARGIN_GATE);
});

test("판단 기준이 바뀌면(효율 → 이익) 기록되고 콘솔에 7일 보임, 같은 기준이면 기록 없음", async () => {
  assert.equal(await A.noteModeChange(env.DB, "7301", { last_mode: "efficiency", last_at: "2026-12-18" }, { mode: "efficiency" }), null);
  assert.equal(await A.noteModeChange(env.DB, "7301", null, { mode: "profit" }), null);          // 첫 리포트는 바뀜이 아님
  const v = await A.noteModeChange(env.DB, "7301", { last_mode: "efficiency", last_at: "2026-12-18" }, { mode: "profit" });
  assert.equal(v.from, "efficiency"); assert.equal(v.to, "profit");
  const list = await A.recentModeChanges(env.DB);
  assert.ok(list.some((x) => x.customerId === "7301" && /효율/.test(x.fromName) && /이익/.test(x.toName)));
});

test("약속: 엔진(revate analyze.baseline_possible)과 같은 기준선 조건 · 마진 확인 필요 멈춤은 첫날부터 콘솔에", async () => {
  const A2 = await import("../src/ads.js");
  // 엔진의 SITE_BASELINE_MIN_COST · SITE_BASELINE_MIN_CONV · BASELINE_MIN/MAX 와 같아야 함 (바꾸면 revate BaselineContractTest 도 함께)
  assert.deepEqual([A2.BASELINE_MIN_COST, A2.BASELINE_MIN_CONV, A2.BASELINE_ROAS_MIN, A2.BASELINE_ROAS_MAX, A2.BASELINE_MIN_DAYS], [100000, 5, 100, 1500, 14]);
  // 엔진이 '이익'으로 낸 리포트(기준선 조건을 넘는 숫자)라면 홈페이지는 반드시 기준선을 잡을 수 있어야 함
  const ok = A2.baselineFromReport({ mode: "profit", totals: { cost: 150000, sales: 300000, conv: 6, clk: 400, imp: 9000 }, period: { days: 28, since: "2026-11-23", until: "2026-12-20" } });
  assert.ok(ok && ok.mode === "profit" && ok.roas === 200, JSON.stringify(ok));
  assert.ok(A2.NEEDS_HUMAN.test("마진율 확인 필요: 고객 링크에서 마진을 넣거나"));
  assert.ok(!A2.NEEDS_HUMAN.test("켠 뒤 14일은 손해 줄이기만"));
});

test("사람 결정이 필요한 멈춤은 하루만 지나도 '멈춤 의심'에 뜸, 다른 이유는 3일부터", async () => {
  const A2 = await import("../src/ads.js");
  const db = makeEnv().DB;
  await A2.noteTaskState(db, "82001", "bids", { ok: true, skipped: "마진율 확인 필요: 고객 링크에서 마진을 넣거나", done: [] }, "2026-12-21");
  await A2.noteTaskState(db, "82001", "copy", { ok: true, skipped: "새 문구 후보가 없음", done: [] }, "2026-12-21");
  const s = await A2.stuckTasks(db, "2026-12-21");
  assert.deepEqual(s.map((x) => [x.task, x.human]), [["bids", true]]);
});

test("광고가 며칠째 멈춘 고객을 콘솔에서 알림 (12-23, 멈춘 6곳 중 5곳이 경고 없음)", async () => {
  const day = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  await A.syncClients(env.DB, [{ id: "7501", name: "멈춘가게" }, { id: "7502", name: "도는가게" }, { id: "7503", name: "주말쉼" }, { id: "7504", name: "원래쉼" }]);
  const put = (id, f) => Promise.all(Array.from({ length: 14 }, (_, i) => env.DB.prepare("INSERT INTO ads_history (customer_id, date, cost, profit) VALUES (?,?,?,0)").bind(id, day(i + 1), f(i)).run()));
  await put("7501", (i) => (i < 10 ? 0 : 5000)); await put("7502", () => 5000); await put("7503", (i) => (i < 2 ? 0 : 5000)); await put("7504", () => 0);
  const w = await A.costWindows(env.DB);
  assert.deepEqual(["7501", "7502", "7503", "7504"].map((id) => w.get(id).stopped), [10, 0, 0, 0]);
  // 공휴일 · 늘 쉬던 요일이라 쉰 곳은 멈춤이 아님. 쉬는 날이 지나도 0원이면 그때부터 멈춤
  const rest = (n) => env.DB.prepare("INSERT OR REPLACE INTO ads_reports (customer_id, json, updated_at) VALUES ('7501', ?, ?)").bind(JSON.stringify({ rest: { days: n } }), new Date().toISOString()).run();
  await rest(10); assert.equal((await A.costWindows(env.DB)).get("7501").stopped, 0);
  await rest(9); assert.equal((await A.costWindows(env.DB)).get("7501").stopped, 10);
  assert.equal(A.stoppedDays({ last: day(9), spent: day(20), recent: 1 }), 0);          // 기록이 끊긴 곳은 멈춤이라 단정하지 않음
  assert.ok(A.risksOf({ last_at: "x" }, w.get("7501")).some((r) => r.key === "stopped" && /10일/.test(r.label)));
  const { stoppedAsk } = await import("../src/adsPages.js"), c = { name: "멈춘가게" };
  assert.match(stoppedAsk(c, 10, "L", { type: "stopped", cause: "balance" }), /10일째.*충전/s);
  assert.match(stoppedAsk(c, 10, "L"), /떨어졌거나/); assert.match(stoppedAsk(c, 10, "L"), /일부러 끄신/);
});

test("플레이스 · 블로그로 가는 광고: 코드를 설치하라고 하지 않음 (12-23, 추적 없음 10곳 중 8곳)", async () => {
  const page = (url) => ({ url, status: 200, ok: false, notes: ["네이버 공통 스크립트(wcslog.js)가 없음"] });
  const t = (...u) => ({ status: "missing", summary: "설치되어 있지 않습니다", pages: u.map(page) });
  const place = "https://map.naver.com/p/entry/place/1", blog = "https://blog.naver.com/a", own = "https://shop.kr/";
  assert.equal(A.platformLanding(t(place, blog)), "플레이스 · 블로그");
  assert.equal(A.platformLanding({ status: "platform", pages: [] }), "플레이스");      // 플레이스 광고만 하는 계정
  for (const x of [t(place, own), t(), t("https://map.naver.com.evil.kr/"), null]) assert.equal(A.platformLanding(x), "");
  const h = A.honestTracking(t(place)); assert.equal(h.status, "platform"); assert.deepEqual(h.pages[0].notes, []); assert.match(h.summary, /붙일 수 없어/);
  assert.equal(A.honestTracking({ ...t(place), status: "ok" }).status, "ok"); assert.equal(A.honestTracking(t(own)).status, "missing"); assert.equal(A.honestTracking(null), null);
  assert.equal(JSON.parse(A.trackingOf({ tracking: t(place) })).status, "platform");
  const c = { name: "가게", last_at: new Date().toISOString(), last_mode: "efficiency", last_sales: 0, last_tracking: JSON.stringify(t(place)) };
  assert.ok(!A.risksOf(c).some((r) => r.key === "notrack")); assert.ok(!A.clientTodo(c).includes("track"));
  assert.ok(!A.readinessOf(c).steps.some((s) => s.key === "track"));
  const { startGuide } = await import("../src/adsPages.js");
  assert.doesNotMatch(startGuide(c, "https://x/ads/r/t"), /코드 한 줄/);
  assert.match(startGuide({ ...c, last_tracking: JSON.stringify(t(own)) }, "https://x/ads/r/t"), /코드 한 줄/);
});

test("전환이 잡히는데 클릭 효율로 판단하는 고객에게 '전환 추적 없음'이라고 말하지 않음 (12-22)", async () => {
  const prev = { last_mode: "profit", last_at: "2026-12-21" };
  const v = await A.noteModeChange(env.DB, "7401", prev, { mode: "efficiency", effReason: "noBaseline" });
  assert.match(v.toName, /마진율을 모르고/); assert.doesNotMatch(v.toName, /추적이 없/);
  assert.match((await A.noteModeChange(env.DB, "7402", prev, { mode: "efficiency", effReason: "noTracking" })).toName, /전환 추적이 없/);
  assert.match(A.stopPlan({ mode: "efficiency", effReason: "fewConv" }).reason, /전환이 아직 적어/);
  assert.match(A.stopPlan({ mode: "efficiency" }).reason, /전환 추적이 없어/);            // 까닭이 없는 옛 리포트
  const c = { last_at: new Date().toISOString(), last_mode: "efficiency", last_sales: 50000 };
  assert.ok(!A.risksOf(c).some((r) => r.key === "notrack"));
  assert.ok(A.risksOf({ ...c, last_sales: 0 }).some((r) => r.key === "notrack"));
  const step = (x) => A.readinessOf(x).steps.find((s) => s.key === "track").ok;
  assert.equal(step(c), true); assert.equal(step({ ...c, last_sales: 0 }), false);
  // 화면 스크립트의 까닭 이름이 서버와 같은지
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../public/js/ads-report.js", import.meta.url), "utf8");
  for (const [k, t] of Object.entries(A.EFF_REASON)) assert.ok(js.includes(`${k}: "${t}"`), k);
});

test("새 키워드 시험: 효율 기준 계정은 줄인 광고비 안에서, 비싼 후보는 건너뛰고 들어가는 후보를 등록 (12-22 확장 운영 0개)", async () => {
  const id = "7501";
  await A.syncClients(env.DB, [{ id, name: "시험" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, autopilot_on_at='2026-01-01', margin_confirmed=1 WHERE customer_id=?", id);
  // 키워드 100개가 하루 3만원: 하나 평균 300원 → 새 키워드 하한 600원
  const items = Array.from({ length: 100 }, (_, i) => ({ id: `nkw-${i}`, name: `k${i}`, level: "keyword", cost: 8400, clk: 5, verdict: "판단 보류" }));
  const pk = (term, estDaily) => ({ term, adgroupId: "grp-1", campaign: "c", cost: 0, source: "ai", estDaily });
  const rep = { generatedAt: new Date().toISOString(), mode: "efficiency", effReason: "noBaseline", totals: { cost: 840000, sales: 500000 }, alerts: [], items,
    period: { since: "2026-11-20", until: "2026-12-17", days: 28 }, settings: {},
    positiveKeywords: [...[1, 2, 3, 4, 5, 6].map((i) => pk(`비싼${i}`, 9000)), pk("알맞은", 50), pk("하나더", 50)] };
  assert.equal(A.newKeywordFloor(rep), 600);
  assert.equal(A.newKeywordFloor({ ...rep, mode: "profit" }), 1000);
  assert.equal(A.newKeywordFloor({ ...rep, items: items.slice(0, 5) }), 1000);
  await A.saveReport(env.DB, id, rep, JSON.stringify(rep));
  const posted = [];
  const fetchImpl = async (u, init) => { if (init && init.method === "POST") posted.push(JSON.parse(init.body)[0].keyword); return { ok: true, status: 200, json: async () => [{ nccKeywordId: `nkw-new${posted.length}` }] }; };
  const go = async () => { await env.DB.prepare("DELETE FROM ads_limits WHERE k LIKE 'autoday:%'").run(); return A.autopilotRun(envKeys, env.DB, await A.getClient(env.DB, id), "expand", { fetchImpl }, MONDAY); };
  // 줄인 광고비가 없으면 하나도 안 넣음 (총액은 늘지 않게)
  const none = await go();
  assert.equal(none.done.length, 0); assert.equal(posted.length, 0); assert.match(JSON.stringify(none.skipped), /줄인 광고비만큼만/);
  assert.ok(none.skipped.length <= 5);
  // 미리보기(읽기만)도 같은 답, 네이버를 부르지 않고 금액은 가림
  const cl = await A.getClient(env.DB, id);
  const p0 = await A.expandPreview(env.DB, cl, MONDAY);
  assert.equal(p0.candidates, 8); assert.equal(p0.fits, 0); assert.match(p0.why, /줄인 광고비만큼만.* 8개/);
  // 하루 1,000원을 줄였으면 600원짜리 하나만, 둘째는 넘어서 안 됨
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES (?,'naver','nkw-1','k1','감액',?,?,'auto','bid_down',1,?)`, id, new Date().toISOString(), JSON.stringify({ perDay: { cost: 5000 } }), JSON.stringify({ beforeValue: 1000, afterValue: 800 }));
  assert.equal((await A.expandPreview(env.DB, cl, MONDAY)).fits, 1); assert.equal(posted.length, 0);
  const one = await go();
  assert.deepEqual(posted, ["알맞은"], JSON.stringify(one));
  // 새 키워드가 어림보다 많이 쓰면 실제 광고비로 셈
  const used = async (r) => (await A.spendGuard(env.DB, await A.getClient(env.DB, id), r)).used.up;
  assert.equal(await used(rep), 600);
  assert.equal(await used({ ...rep, items: [...items, { id: "nkw-new1", name: "알맞은", level: "keyword", cost: 56000, clk: 40 }] }), 2000);
});

test("멈춤 감지: 막힌 이유가 날마다 바뀌어도 오래 한 일이 없으면 알림 (12-22 새 키워드 0개를 못 알아챔)", async () => {
  const db = env.DB, id = "7601";
  await db.prepare("DELETE FROM settings WHERE key LIKE 'apstate:%'").run();
  const day = (n) => new Date(Date.UTC(2027, 2, 1 + n)).toISOString().slice(0, 10);
  const skip = (reason) => ({ ok: true, done: [], skipped: reason });
  let r;
  for (let i = 0; i < 10; i++) { r = await A.noteTaskState(db, id, "expand", skip(i % 2 ? "마진율 확인" : "줄인 광고비만큼만"), day(i)); assert.ok(!r.stuck, String(i)); }
  r = await A.noteTaskState(db, id, "expand", skip("줄인 광고비만큼만"), day(10));
  assert.equal(r.stuck.days, 10); assert.match(r.stuck.reason, /줄인 광고비만큼만/);
  assert.equal((await A.stuckTasks(db, day(10))).filter((x) => x.task === "expand").length, 1);
  // 하나라도 하면 다시 셈, 꺼 둔 동안은 세지 않음
  r = await A.noteTaskState(db, id, "expand", { ok: true, done: [{ name: "x" }], skipped: [] }, day(11));
  assert.ok(!r.stuck); assert.equal((await A.stuckTasks(db, day(12))).length, 0);
  assert.ok(!(await A.noteTaskState(db, id, "expand", skip("확장 운영이 꺼져 있음"), day(30))).stuck);
  assert.ok(!(await A.noteTaskState(db, id, "expand", skip("a"), day(31))).stuck);
  // 할 일이 없는 게 정상인 일(되돌리기)은 오래돼도 알리지 않음
  await A.noteTaskState(db, id, "undo", skip("a"), day(0));
  assert.ok(!(await A.noteTaskState(db, id, "undo", skip("b"), day(40))).stuck);
  await db.prepare("DELETE FROM settings WHERE key LIKE 'apstate:%'").run();
});

test("새 문구: 반응형 광고(RSA_AD)는 기존 제목 · 설명에 새 것을 더해 만들고, 모자라거나 겹치면 보내지 않음", async () => {
  const N = await import("../src/naverAds.js");
  const as = (linkType, text, inspectStatus = "ELIGIBLE") => ({ linkType, assetType: "TEXT", assetData: { text }, inspectStatus, nccAssetId: "ast-1" });
  const d1 = "튼튼한 원목으로 만든 침대를 만나 보세요", d2 = "주문하면 바로 준비해 보내 드리는 침대입니다";
  const base = { type: "RSA_AD", nccAdgroupId: "grp-a", ad: { pc: { final: "https://x", display: "https://x", punyCode: "x" }, mobile: { final: "https://m" } },
    assets: [as("HEADLINE", "하나"), as("HEADLINE", "둘"), as("HEADLINE", "막힘", "REJECTED"), as("DESCRIPTION", d1), as("DESCRIPTION", d2)] };
  const sent = [];
  const opts = { fetchImpl: async (u, i) => { sent.push(JSON.parse(i.body)); return { ok: true, status: 200, json: async () => ({ nccAdId: "nad-n" }) }; } };
  const nd = "새로 쓴 설명은 스무 글자가 넘어야 등록이 됩니다";
  const r = await N.createAdLike(envKeys, "1", base, "새 제목", nd, opts, [{ headline: "다른 제목", description: "짧음" }]);
  assert.ok(r.ok, JSON.stringify(r));
  const texts = (k) => sent[0].assets.filter((x) => x.linkType === k).map((x) => x.assetData.text);
  assert.deepEqual(texts("HEADLINE"), ["새 제목", "다른 제목", "하나", "둘"]);
  assert.deepEqual(texts("DESCRIPTION"), [nd, d1, d2]);
  assert.deepEqual(sent[0].ad, { pc: { final: "https://x" }, mobile: { final: "https://m" } });
  assert.ok(!JSON.stringify(sent[0]).includes("ast-1"));
  // 이미 있는 제목 · 설명이 모자란 광고는 네이버에 보내지 않음
  assert.match((await N.createAdLike(envKeys, "1", base, "하나", nd, opts)).error, /이미 있는 제목/);
  assert.match((await N.createAdLike(envKeys, "1", { ...base, assets: [] }, "새", nd, opts)).error, /모자랍니다/);
  assert.equal(sent.length, 1);
  // 많아도 네이버 한도(제목 15 · 설명 4)를 넘지 않음
  const many = N.rsaAssets({ assets: [...Array.from({ length: 15 }, (_, i) => as("HEADLINE", `h${i}`)), ...[1, 2, 3, 4].map((i) => as("DESCRIPTION", d1 + i))] }, [{ headline: "새", description: nd }]).assets;
  assert.equal(many.length, 19);
});

test("리허설: 새 문구로 보낼 내용을 실제 광고로 만들어만 봄 (네이버를 바꾸지 않음) · 거절 이유는 자세한 쪽까지", async () => {
  const N = await import("../src/naverAds.js");
  await A.syncClients(env.DB, [{ id: "7990", name: "cp" }]);
  const c = await A.getClient(env.DB, "7990");
  const as = (linkType, text) => ({ linkType, assetType: "TEXT", assetData: { text } });
  const rsa = { nccAdId: "nad-1", nccAdgroupId: "grp-1", type: "RSA_AD", ad: { pc: { final: "https://x.kr" }, mobile: { final: "https://x.kr" } },
    assets: [as("HEADLINE", "하나"), as("HEADLINE", "둘"), as("HEADLINE", "셋"), as("DESCRIPTION", "설명 문구는 스무 글자가 넘어야 하는 첫째 설명"), as("DESCRIPTION", "설명 문구는 스무 글자가 넘어야 하는 둘째 설명")] };
  const store = { "nad-1": rsa, "nad-2": { ...rsa, nccAdId: "nad-2", ad: {} } }, methods = [];
  const fetchImpl = async (u, init) => { methods.push(init.method); const o = store[new URL(String(u)).pathname.split("/").pop()];
    return { ok: !!o, status: o ? 200 : 404, json: async () => o || {} }; };
  const r = await A.copyPreview(envKeys, env.DB, c, ["nad-1", "nad-2", "nad-3", "grp-9"], { fetchImpl });
  assert.equal(r.checked, 3); assert.equal(r.ok, 1);
  assert.deepEqual(r.why, ["연결 주소 없음", "광고를 읽지 못함"]);
  assert.match(r.shape, /RSA_AD · 연결 칸 pc\+mobile .*제목 4개/);
  assert.ok(methods.every((m) => m === "GET"), methods.join());
  assert.match(N.naverError(400, { title: "Invalid type", detail: "비즈채널이 연결될 수 없음", code: 4003 }), /Invalid type · 비즈채널이 연결될 수 없음.*코드 4003/);
});

test("홍보문구 모양: 파워링크 = DESCRIPTION + 채널 번호, 쇼핑검색 = PROMOTION (채널 없음), 못 받는 글자 · 유형은 보내지 않음", async () => {
  const N = await import("../src/naverAds.js");
  const web = { nccAdgroupId: "grp-1", adgroupType: "WEB_SITE", pcChannelId: "bsn-1", mobileChannelId: "bsn-1" };
  assert.deepEqual(N.promoBody("1", web, ["원목 · 침대", "원목 침대"]).body.adExtension, { description: "원목 침대" });      // 가운뎃점은 네이버가 받지 않음
  const shop = N.promoBody("1", { ...web, adgroupType: "SHOPPING" }, ["원목 침대", "퀸 사이즈"]).body;
  assert.deepEqual(shop, { customerId: 1, ownerId: "grp-1", type: "PROMOTION", adExtension: { basicText: "원목 침대", additionalText: "퀸 사이즈" } });
  assert.match(N.promoBody("1", { ...web, pcChannelId: null }, ["원목 침대"]).error, /채널/);
  assert.match(N.promoBody("1", { ...web, adgroupType: "PLACE" }, ["원목 침대"]).error, /유형/);
  assert.match(N.promoBody("1", web, ["이건 열네 글자를 훌쩍 넘는 문구"]).error, /14자/);
});

test("리허설: 홍보문구로 보낼 내용도 실제 광고그룹으로 만들어만 봄", async () => {
  await A.syncClients(env.DB, [{ id: "7991", name: "pp" }]);
  const rep = { ...REPORT_KINDS[Object.keys(REPORT_KINDS)[0]], extensionIdeas: [
    { adgroup: "가", adgroupId: "grp-1", promo: ["원목 침대"], sublinks: [] }, { adgroup: "나", adgroupId: "grp-2", promo: ["원목 침대"], sublinks: [] }] };
  await A.saveReport(env.DB, "7991", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "7991"), methods = [];
  const fetchImpl = async (u, init) => { methods.push(init.method);
    const ok = String(u).includes("grp-1");
    return { ok, status: ok ? 200 : 404, json: async () => (ok ? { nccAdgroupId: "grp-1", adgroupType: "WEB_SITE", pcChannelId: "bsn-1", mobileChannelId: "bsn-1" } : {}) }; };
  const r = await A.promoPreview(envKeys, env.DB, c, { fetchImpl });
  assert.deepEqual([r.checked, r.ok, r.why, r.shape], [2, 1, ["광고그룹을 읽지 못함"], "DESCRIPTION · 채널 있음"]);
  assert.ok(methods.every((m) => m === "GET"));
});

test("멈춤 감지: 할 일이 없는 게 정상인 날은 멈춤으로 세지 않고, 앞서 잘못 센 것도 지움", async () => {
  const q = { ok: true, done: [] };
  for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"]) await A.noteTaskState(env.DB, "7992", "undo", q, d);
  assert.ok((await A.stuckTasks(env.DB, "2026-12-03")).some((x) => x.customerId === "7992"));
  const r = await A.noteTaskState(env.DB, "7992", "undo", { ...q, skipped: [{ name: "오늘", reason: "되돌릴 만큼 나빠진 조치가 지금은 없음" }] }, "2026-12-04");
  assert.ok(!r.stuck);
  assert.ok(!(await A.stuckTasks(env.DB, "2026-12-04")).some((x) => x.customerId === "7992"));
});

test("반응형 광고: 새로 넣은 제목이 모두 반려됐을 때만 시험 실패로 봄 · 등록한 것의 검수 상태는 이름 없이 개수만", async () => {
  const h = (text, inspectStatus) => ({ linkType: "HEADLINE", assetData: { text }, inspectStatus });
  const ad = { inspectStatus: "APPROVED", assets: [h("예전", "APPROVED"), h("새것", "REJECTED"), h("다른 새것", "APPROVED")] };
  assert.equal(A.newTextsRejected(ad, ["새것"]), true);
  assert.equal(A.newTextsRejected(ad, ["새것", "다른 새것"]), false);     // 하나라도 살아 있으면 시험은 계속
  assert.equal(A.newTextsRejected(ad, ["모르는 제목"]), false);
  assert.equal(A.newTextsRejected(ad, undefined), false);                  // 기록이 없는 예전 등록
  await A.syncClients(env.DB, [{ id: "7993", name: "st" }]);
  const ins = (op, level, objId, afterValue) => D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, op, done_at, by_who, applied, undone_at, apply_json) VALUES ('7993','naver',?,?,'x',?,?,'auto',1,'',?)`,
    objId, afterValue, op, new Date().toISOString(), JSON.stringify({ level, objId, afterValue }));
  await ins("add_ad", "ad", "nad-9", "새것"); await ins("add_keyword", "keyword", "nkw-9", "비밀키워드");
  const methods = [];
  const fetchImpl = async (u, i) => { methods.push(i.method); return { ok: true, status: 200, json: async () => (String(u).includes("nad-9") ? { status: "ELIGIBLE", ...ad } : { status: "PAUSED", inspectStatus: "UNDER_REVIEW", statusReason: "KEYWORD_UNDER_REVIEW" }) }; };
  const st = await A.addedStatus(envKeys, env.DB, await A.getClient(env.DB, "7993"), { fetchImpl });
  assert.deepEqual(st, { add_keyword: { "PAUSED/UNDER_REVIEW/KEYWORD_UNDER_REVIEW": 1 }, add_ad: { "ELIGIBLE/APPROVED": 1 }, "새 제목": { REJECTED: 1 } });
  assert.ok(methods.every((m) => m === "GET")); assert.doesNotMatch(JSON.stringify(st), /비밀키워드/);
});

test("추가제목 · 추가설명: 네이버 공식 모양 그대로 · 빠진 종류만 · 한 주에 광고그룹 2곳", async () => {
  const N = await import("../src/naverAds.js");
  const web = { nccAdgroupId: "grp-1", adgroupType: "WEB_SITE", pcChannelId: "bsn-1", mobileChannelId: "bsn-1" };
  const base = { ownerId: "grp-1", pcChannelId: "bsn-1", mobileChannelId: "bsn-1", userLock: false };
  assert.deepEqual(N.extBody("1", web, "HEADLINE", ["원목 · 침대", "퀸 원목 침대"]).body, { type: "HEADLINE", ...base, adExtension: { headline: "퀸 원목 침대" } });
  assert.deepEqual(N.extBody("1", web, "DESCRIPTION_EXTRA", ["원목으로 만든 퀸 침대입니다."]).body, { type: "DESCRIPTION_EXTRA", ...base, adExtension: { description: "원목으로 만든 퀸 침대입니다." } });
  assert.match(N.extBody("1", { ...web, adgroupType: "SHOPPING" }, "HEADLINE", ["침대"]).error, /파워링크/);
  assert.match(N.extBody("1", web, "HEADLINE", ["열다섯 글자를 훌쩍 넘는 추가 제목"]).error, /15자/);

  await A.syncClients(env.DB, [{ id: "7994", name: "ext" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='7994'");
  const idea = (g) => ({ adgroup: g, adgroupId: g, promo: ["원목 침대"], titles: ["퀸 원목 침대"], extras: ["원목으로 만든 퀸 침대입니다."], sublinks: [] });
  const rep = { ...REPORT_KINDS[Object.keys(REPORT_KINDS)[0]], generatedAt: new Date().toISOString(), adCopy: [], alerts: [], extensionIdeas: [idea("grp-1"), idea("grp-2"), idea("grp-3")] };
  await A.saveReport(env.DB, "7994", rep, JSON.stringify(rep));
  const posted = [];
  const fetchImpl = async (u, i) => {
    const url = new URL(String(u)), g = url.searchParams.get("ownerId") || url.pathname.split("/").pop();
    if (i.method === "POST") { posted.push(JSON.parse(i.body)); return { ok: true, status: 200, json: async () => ({ nccAdExtensionId: `ext-${posted.length}` }) }; }
    if (url.pathname === "/ncc/ad-extensions") return { ok: true, status: 200, json: async () => (g === "grp-1" ? [{ type: "HEADLINE", status: "ELIGIBLE" }] : []) };   // 1번 그룹엔 추가제목이 이미 있음
    return { ok: true, status: 200, json: async () => ({ ...web, nccAdgroupId: g }) };
  };
  const c = await A.getClient(env.DB, "7994");
  const pv = await A.promoPreview(envKeys, env.DB, c, { fetchImpl });
  assert.equal(pv.checked, 9); assert.equal(pv.ok, 9); assert.equal(posted.length, 0);
  const r = await A.autopilotRun(envKeys, env.DB, c, "copy", { fetchImpl }, "2026-12-01");
  assert.deepEqual(posted.map((x) => `${x.ownerId} ${x.type}`), ["grp-1 DESCRIPTION", "grp-1 DESCRIPTION_EXTRA", "grp-2 DESCRIPTION", "grp-2 HEADLINE", "grp-2 DESCRIPTION_EXTRA"], JSON.stringify(r));
});

test("미리 연락할 고객: 잔액이 곧 떨어질 곳 · 심사 반려를 리포트에서 골라 안내 문구까지", async () => {
  const { balanceAsk, reviewAsk } = await import("../src/adsPages.js"), { makeEnv } = await import("./shim.js"), db = makeEnv().DB;
  const put = (id, json, at = new Date().toISOString()) => db.prepare("INSERT INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,?)").bind(id, json, at).run();
  const bal = { type: "balance", bizmoney: 84507, daysLeft: 0.34, avgCost: 246237 };
  await put("1", JSON.stringify({ alerts: [bal], setupPlan: { items: [{ area: "광고 심사", status: "todo", title: "막힌 항목 2개" }] } }));
  await put("2", JSON.stringify({ alerts: [bal] }), new Date(Date.now() - 5 * 86400000).toISOString());     // 오래된 잔액은 쓰지 않음
  await put("3", "깨진 글"); await put("4", "{}");
  const u = await A.urgentOf(db);
  assert.equal(u.get("1").balance.bizmoney, 84507); assert.equal(u.get("1").review.title, "막힌 항목 2개");
  assert.equal(u.has("2"), false); assert.equal(u.get("3").balance, null); assert.equal(u.get("4").review, null);
  assert.match(balanceAsk({ name: "가게" }, bal, "L"), /84,507원 남았습니다.*오늘 안에.*충전/s);
  assert.match(balanceAsk({ name: "가게" }, { ...bal, daysLeft: 2.2 }, "L"), /2~3일 안에/);
  const gone = balanceAsk({ name: "가게" }, { ...bal, bizmoney: 611, daysLeft: 0, stoppedDays: 2 }, "L");      // 이미 멈춘 고객에게 '멈출 수 있습니다'라고 하지 않음
  assert.match(gone, /611원 남아 광고가 2일째 나가지 않고/); assert.doesNotMatch(gone, /멈출 수 있습니다|—/);
  assert.match(reviewAsk({ name: "가게" }, "L"), /반려 사유/);
});

test("콘솔: 마진율을 모르는 고객의 임시 손익은 '손해 중'으로 치지 않고, 빈칸 마진은 확인 처리하지 않음", async () => {
  const c = { last_at: new Date().toISOString(), last_mode: "profit", last_cost: 100, last_profit: -50 };
  const has = (x, k) => A.risksOf({ ...c, ...x }).some((r) => r.key === k);
  assert.equal(has({}, "loss"), false); assert.equal(has({ margin_confirmed: 1 }, "loss"), true);
  assert.equal(has({ last_mode: "efficiency", last_cost: 0 }, "notrack"), false);      // 광고를 안 하는 곳에 추적 설치를 권하지 않음
  const { makeEnv } = await import("./shim.js"), db = makeEnv().DB;
  await A.syncClients(db, [{ id: "9101", name: "빈칸" }, { id: "9102", name: "적음" }]);
  const form = new URLSearchParams([["id", "9101"], ["id", "9102"], ["confirmed", "1"], ["email_9101", "a@example.com"], ["on_9101", "1"], ["margin_9101", ""],
    ["email_9102", "b@example.com"], ["on_9102", "1"], ["margin_9102", "40"]]);
  await A.superAdsQuickStart({ db, form, env: {}, user: { id: 1, email: "s@e.kr" }, req: new Request("http://localhost/"), query: new URLSearchParams() });
  const a = await A.getClient(db, "9101"), b = await A.getClient(db, "9102");
  assert.deepEqual([a.enabled, a.margin_confirmed, b.margin, b.margin_confirmed], [1, 0, 40, 1]);
});
