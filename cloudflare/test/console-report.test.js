// 새 콘솔 틀과 고객 보고서 첫 장(한 쪽 요약)이 실제 화면에 실리는지, 바꾸지 않기로 한 화면은 그대로인지
// 실행: node --experimental-sqlite --test cloudflare/test/console-report.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as M from "../src/metaAds.js";
import { hashPassword } from "../src/crypto.js";

const BASE = "http://localhost";
let env, jar;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
const page = async (p) => (await f(p, { headers: { cookie: jar } })).text();
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

before(async () => {
  env = makeEnv();
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const g = await f("/login"), seed = jarOf(g);
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(await g.text()), email: "super@p.kr", password: "pass1234" }) });
  jar = [seed, jarOf(r)].filter(Boolean).join("; ");
  await A.syncClients(env.DB, [{ id: "3131", name: "가나 꽃집" }]);
  await M.saveAccount(env.DB, M.normalizeAccount((k) => ({ account_id: "7654321", name: "가나 꽃집", margin: "30", managed: "1" })[k]).value);
});

test("콘솔 화면은 모두 새 틀을 쓰고, 메타 검수에 쓰는 화면만 예전 모습을 지킨다", async () => {
  for (const p of ["/super", "/super/channels", "/super/ads", "/super/gads", "/super/meta", "/super/track", "/super/powerlink"]) {
    const h = await page(p);
    assert.match(h, /css\/console\.css/, p); assert.match(h, /js\/console\.js/, p); assert.match(h, /<body[^>]*class="[^"]*\bnx\b/, p);
  }
  // 메타 검수 영상에 나오는 두 화면
  for (const p of ["/super/meta/7654321/campaigns", "/super/meta/leads"]) {
    const old = await page(p);
    assert.match(old, /Meta Ads/, p); assert.doesNotMatch(old, /console\.css|console\.js/, p);
  }
});

test("빠른 찾기 목록은 운영사만 받고, 열쇠 값은 싣지 않는다", async () => {
  assert.notEqual((await f("/super/find")).status, 200);
  const r = await f("/super/find", { headers: { cookie: jar } });
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /가나 꽃집/);
  assert.doesNotMatch(t, /key_|SECRET|TOKEN/);
});

test("고객 보고서와 예시에는 종이 모양과 한 쪽 요약이 실리고, 소개 화면에는 실리지 않는다", async () => {
  const h = await (await f("/ads/demo")).text();
  assert.match(h, /css\/report\.css/);
  assert.ok(h.indexOf("/js/ads-report.js") < h.indexOf("/js/ads-brief.js"), "자세한 보고서가 먼저 그려져야 요약이 얹힌다");
  assert.doesNotMatch(await (await f("/ads")).text(), /report\.css|ads-brief/);
});

test("예시 보고서의 날짜별 숫자는 28일 합계와 맞는다", async () => {
  const { DEMO_REPORT, demoDaily, demoDevice } = await import("../src/adsDemo.js");
  const d = demoDaily(DEMO_REPORT.totals, DEMO_REPORT.period.until);
  assert.equal(d.length, 56); assert.equal(d[55].date, DEMO_REPORT.period.until); assert.equal(d[28].date, DEMO_REPORT.period.since);
  for (const k of ["cost", "sales", "clk", "conv", "profit"]) assert.equal(+d.slice(28).reduce((s, x) => s + x[k], 0).toFixed(2), DEMO_REPORT.totals[k], k);
  assert.equal(demoDevice(DEMO_REPORT.breakdown.device, DEMO_REPORT.totals.cost).reduce((s, r) => s + r.cost, 0), DEMO_REPORT.totals.cost);
});

test("지난달과 견준 표시: 비용은 내려가면 초록, 광고비는 중립, 손해가 끼면 % 대신 금액", async () => {
  const { delta } = await import("../src/adsPages.js");
  assert.match(delta(310, 362, "low"), /ads-delta-up">▼ 14%/);
  assert.match(delta(362, 310, "low"), /ads-delta-down">▲ 17%/);
  assert.match(delta(120, 100, true), /ads-delta-flat">▲ 20%/);
  assert.match(delta(11088, -2700, false, "하루 "), /ads-delta-up">▲ 하루 \+13,788원/);
  assert.match(delta(-500, 1000), /ads-delta-down">▼ -1,500원/);
  assert.match(delta(120, 100), /ads-delta-up">▲ 20%/);
});

test("한 쪽 요약도 자세한 보고서와 같은 때에만 이익을 말한다", () => {
  const brief = src("../public/js/ads-brief.js"), full = src("../public/js/ads-report.js");
  assert.match(brief, /R\.mode === "profit" && !!S\.marginConfirmed && n\(ST\.margin\) === n\(S\.margin\)/);
  for (const k of ["fewConv", "noBaseline", "noValue"]) { assert.ok(brief.includes(`${k}: 1`), k); assert.ok(full.includes(`${k}: "`), k); }
});

test("날마다 쓴 돈 그래프: 휴대폰에서는 최근 14일만 보이게 앞날을 표시한다", async () => {
  const { dayChart } = await import("../src/consoleHome.js");
  const days = Array.from({ length: 28 }, (_, i) => ({ d: `2026-12-${String(i + 1).padStart(2, "0")}`, n: 1000 + i, g: 500, m: 0 }));
  const h = dayChart(days);
  assert.equal(h.split('class="nx-old"').length - 1, 14);
  assert.match(h, /nx-ax-s"><span>12월 15일<\/span>/);
  assert.doesNotMatch(dayChart(days.slice(0, 10)), /nx-old|nx-ax-s/);
});

test("네이버 연결 표시: 대행사 키가 비어 있어도 매일 분석이 돌고 있으면 '안 넣음'이라고 하지 않는다", async () => {
  const { connections } = await import("../src/consoleHome.js");
  const now = Date.parse("2026-12-30T00:00:00Z"), get = (raw) => connections({}, raw, now).find((c) => c.id === "nads").label;
  assert.equal(get({ naverRun: "2026-12-29T17:10:00Z" }), "잘 돌아요");
  assert.equal(get({ naverRun: "2026-12-20T17:10:00Z" }), "안 넣음");
  assert.equal(get({}), "안 넣음");
});

test("눈에 보이면 안 되는 글자를 숨기는 규칙이 콘솔 스타일에 있다 (첫 화면 위에 제목이 떠 있던 일)", () => {
  assert.match(src("../public/css/console.css"), /\.nx\[data-console\] \.sr-only\{position:absolute/);
});

test("날마다 쓴 돈: 네이버 리포트에 없는 앞날은 쌓아 둔 기록으로 채우고, 끝난 매체는 날짜를 적는다", async () => {
  const { makeEnv } = await import("./shim.js"), { ensureSchema } = await import("../src/schema.js"), D = await import("../src/db.js");
  const { channelRows, homeSummary } = await import("../src/channelsPage.js"), { chartNote } = await import("../src/consoleHome.js");
  const env = makeEnv(); await ensureSchema(env.DB); const db = env.DB, now = Date.parse("2026-12-29T03:00:00Z");
  const day = (n) => `2026-12-${String(n).padStart(2, "0")}`;
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('111', '가게A', '2026-12-01', 'tokA')");
  await D.run(db, "INSERT INTO ads_reports (customer_id, json) VALUES ('111', ?)", JSON.stringify({ generatedAt: "2026-12-29T00:00:00Z", mode: "efficiency", totals: { cost: 1000, sales: 0 },
    daily: Array.from({ length: 14 }, (_, i) => ({ date: day(15 + i), cost: 100 })) }));
  for (let i = 1; i <= 16; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES ('111', ?, 70, 0, 0, 0, 0)", day(i));
  const days = homeSummary(await channelRows(db, now)).days;
  assert.equal(days.length, 28);
  assert.equal(days[0].n, 70); assert.equal(days[14].n, 100);      // 겹치는 15일은 리포트 값
  assert.equal(chartNote(days), "");
  assert.match(chartNote(days.map((d, i) => ({ ...d, g: i < 13 ? 5 : 0 }))), /구글 광고비는 12월 13일까지 나갔어요/);
});

test("연결 점검 표: '매일 자동 실행' 줄은 예전 결과가 아니라 마지막 실행 시각으로 보인다", async () => {
  const { dailyRunRow } = await import("../src/ads.js"), now = Date.parse("2026-12-30T00:00:00Z");
  assert.equal(dailyRunRow("2026-12-29T17:10:00Z", now).s, "ok");
  assert.match(dailyRunRow("2026-12-20T00:00:00Z", now).msg, /10일 전/);
  assert.match(dailyRunRow("", now).msg, /한 번도/);
});

test("네이버 광고 화면: 연결 점검은 접히는 줄로, 고객 카드의 덜 쓰는 설정은 '설정 열기' 안에 그대로 있다", async () => {
  await D.setSetting(env.DB, A.CONNCHECK_KEY, JSON.stringify({ at: new Date().toISOString(), rows: [{ s: "ok", label: "네이버 키", msg: "됩니다" }, { s: "fail", label: "메일", msg: "안 됩니다" }] }));
  const h = await page("/super/ads");
  assert.match(h, /<details class="ads-conn" open>[\s\S]*?볼 것 1개[\s\S]*?안 됩니다/);
  const more = h.indexOf("data-client-more"), reg = h.indexOf("/super/ads/client/3131/regulated");
  assert.ok(more > 0 && reg > more, "심의 업종은 설정 열기 안");
  await D.setSetting(env.DB, A.CONNCHECK_KEY, JSON.stringify({ at: "2026-01-01T00:00:00Z", rows: [{ s: "fail", label: "메일", msg: "안 됩니다" }] }));
  assert.match(await page("/super/ads"), /<details class="ads-conn"><summary>[\s\S]*?오래된 결과라/);
});

test("일별 광고비 그래프: 마지막 두 날짜가 겹치지 않고 월/일로 적는다", async () => {
  const { svgDaily } = await import("../src/adsPages.js");
  const s = svgDaily(Array.from({ length: 30 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, cost: 1000, profit: 0 })), true);
  assert.match(s, />11\/1</); assert.match(s, />11\/30</); assert.doesNotMatch(s, />11\/28</);
});

test("메타 광고 화면의 단추마다 한 줄 설명이 붙고, 메뉴에서 갈 수 있던 화면은 그대로 있다", async () => {
  const m = src("../src/metaPages.js");
  for (const u of ["check", "leads", "alerts", "clients", "catalog"]) assert.match(m, new RegExp(`\\["${u}", "[^"]+", "[^"]+"\\]`));
});

test("고객 카드: 접는 줄에 이름과 광고비가 있고, 접기는 스크립트가 켠 목록에만 걸린다", async () => {
  const h = await page("/super/ads"), css = src("../public/css/console.css"), js = src("../public/js/ads-console.js");
  assert.match(h, /<button type="button" class="ads-client-fold" data-client-fold aria-expanded="false"><b>가나 꽃집<\/b>/);
  assert.doesNotMatch(h, /class="ads-clients[^"]*is-fold/);
  assert.match(css, /\.is-fold \.ads-client:not\(\.is-open\)>:not\(\.ads-client-fold\)\{display:none\}/);
  assert.match(h, /<span class="cc-next is-\w+">/);      // 접힌 줄에도 가장 급한 일이 보임
  assert.ok(h.indexOf('id="clients"') < h.indexOf('id="board"'), "고객 목록이 비교표보다 먼저");
  assert.match(js, /window\.adsFoldCard\(card, true\)/);      // 다른 판에서 고객 이름을 누르면 펼쳐서 보여 줌
});

test("고객 보고서: 리포트 앞날을 쌓아 둔 기록으로 이어 붙이고, 빠진 날을 만나면 멈춘다", async () => {
  const env2 = makeEnv(), { ensureSchema } = await import("../src/schema.js"); await ensureSchema(env2.DB); const db = env2.DB;
  const day = (n) => new Date(Date.parse("2026-12-01T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  for (let i = -40; i < 14; i++) if (i !== -30) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES ('77', ?, ?, 0, 3, 1, 500)", day(i), 100 + i);
  const daily = Array.from({ length: 14 }, (_, i) => ({ date: day(i), cost: 1 }));
  const got = await A.earlierDays(db, "77", daily);
  assert.equal(got.length, 29); assert.equal(got[0].date, day(-29)); assert.equal(got.at(-1).date, day(-1)); assert.equal(got.at(-1).sales, 500);
  assert.equal((await A.earlierDays(db, "77", daily, 20)).length, 6);
  assert.deepEqual(await A.earlierDays(db, "77", []), []);
  // 돈은 나갔는데 클릭이 0인 날은 클릭을 쌓기 전 기록이라 거기서 멈춘다. 광고를 쉰 날(0원)은 그대로 잇는다
  await D.run(db, "UPDATE ads_history SET clk=0 WHERE customer_id='77' AND date<?", day(-6)); await D.run(db, "UPDATE ads_history SET cost=0, clk=0 WHERE customer_id='77' AND date=?", day(-3));
  assert.equal((await A.earlierDays(db, "77", daily)).length, 6);
  const { periodKo } = await import("../src/util.js");
  assert.equal(periodKo("2026-11-01", "2026-11-30"), "2026년 11월 1일부터 30일까지"); assert.equal(periodKo("2026-12-30", "2027-01-02"), "2026년 12월 30일부터 2027년 1월 2일까지"); assert.equal(periodKo("", ""), "");
});

test("추천 적중률은 맞춰 본 추천이 다섯 건은 되어야 고객에게 보인다", () => {
  assert.equal(A.backtestCount({ windows: [{ stop: { n: 0 }, up: { n: 1 } }], summary: "" }), 1);
  assert.equal(A.backtestCount({ windows: [], summary: "'증액' 추천 1건 중 0건(0%)" }), 1);
  assert.ok(A.backtestCount({ windows: [{ stop: { n: 11 }, up: { n: 4 } }] }) >= A.BACKTEST_MIN);
  assert.equal(A.backtestCount(null), 0);
});

test("모든 매체 화면: 멈춘 날 수가 14일에서 끊기지 않고 네이버 광고 화면과 같다", async () => {
  const env2 = makeEnv(), { ensureSchema } = await import("../src/schema.js"), { channelRows } = await import("../src/channelsPage.js"); await ensureSchema(env2.DB); const db = env2.DB, now = Date.now();
  const day = (k) => new Date(now + 9 * 3600000 - k * 86400000).toISOString().slice(0, 10);
  await A.syncClients(db, [{ id: "88", name: "가게B" }]);
  for (let k = 40; k >= 1; k--) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES ('88', ?, ?, 0, 0, 0, 0)", day(k), k > 20 ? 1000 : 0);
  await D.run(db, "INSERT INTO ads_reports (customer_id, json) VALUES ('88', ?)", JSON.stringify({ generatedAt: new Date(now).toISOString(), mode: "efficiency", totals: { cost: 8000, sales: 0 },
    daily: Array.from({ length: 14 }, (_, i) => ({ date: day(14 - i), cost: 0 })), alerts: [{ type: "stopped", days: 14, title: "멈춤" }] }));
  const want = (await A.costWindows(db)).get("88").stopped, [row] = await channelRows(db, now);
  assert.ok(want > 14, String(want)); assert.equal(row.naver.alert.days, want);
});

test("오늘 화면: 멈춘 광고는 며칠째인지 말하고, 닫아 둔 고객사의 결제 안내는 구독 표에서 뺀다", async () => {
  const { homeSummary } = await import("../src/channelsPage.js"), { customerRows } = await import("../src/consoleHome.js");
  const row = (days) => ({ name: "가상 꽃집", cost: 1000, profit: null, stopped: true, waits: {}, google: null, meta: null, naver: { link: "/l", cost: 1000, daily: [], alert: { type: "stopped", days } } });
  const h = customerRows(homeSummary([row(9), row(1)]).list);
  assert.match(h, /광고가 9일째 멈춰 있어요/); assert.match(h, /광고가 멈췄어요/); assert.equal((h.match(/>멈춤</g) || []).length, 2);
  const env2 = makeEnv(), { ensureSchema } = await import("../src/schema.js"), { superBillingList } = await import("../src/pages.js"), B = await import("../src/billing.js"); await ensureSchema(env2.DB); const db = env2.DB;
  const id = await D.createAssociation(db, { name: "닫은상회", slug: "shut-a" }), id2 = await D.createAssociation(db, { name: "열린상회", slug: "open-a" });
  const num = (x) => Number((x && x.id) || x);
  for (const i of [id, id2]) await B.saveOffer(db, num(i), { plan: "상인회", monthly: 90000, setup: 0 });
  await D.setAssociationActive(db, num(id), false);
  const t = await superBillingList(db, env2), rows = t.split("<tbody>")[1].split("</tbody>")[0];
  assert.match(rows, /열린상회/); assert.doesNotMatch(rows, /닫은상회/); assert.match(t, /닫아 둔 곳 1곳은 뺐어요/);
});

test("고객 카드: 문제가 먼저, 준비 단계는 하나만, 같은 말을 두 번 하지 않는다", async () => {
  const { cardTodos, todoBox } = await import("../src/adsCard.js");
  const steps = [{ key: "key", ok: true }, { key: "margin", ok: false, label: "마진" }, { key: "track", ok: false, label: "추적" }];
  const t = cardTodos([{ key: "churn", label: "이탈 위험", w: 3, why: ["최근 4주 광고비가 이전 4주보다 30% 넘게 줄었음"] }, { key: "stopped", label: "광고 멈춤 8일", w: 5 }], steps);
  assert.deepEqual(t.map((x) => x.key), ["stopped", "margin"]);
  assert.match(t[0].title, /8일째/);
  assert.equal(cardTodos([{ key: "notrack", label: "전환 추적 없음", w: 2 }], [steps[2]]).length, 1);
  assert.match(todoBox([]), /할 일이 없습니다/);
  const two = todoBox([{ key: "a", tone: "bad", title: "먼저", how: "이렇게" }, { key: "b", tone: "todo", title: "나중", how: "저렇게" }]);
  assert.match(two, /<section class="cc-first is-bad"><b>먼저<\/b><p>이렇게/); assert.match(two, /<details class="cc-more is-todo"><summary>나중/);      // 설명은 급한 하나만 펴 둠
  assert.match(todoBox([{ key: "x", tone: "bad", title: "<b>", how: "" }]), /&lt;b&gt;/);
});

test("고객 카드의 설정 칸은 모두 한 양식 안에 그대로 있다 (빠지면 저장할 때 값이 지워진다)", async () => {
  const h = await page("/super/ads"), at = h.indexOf('class="ads-client-form cc-set"'), form = h.slice(at, h.indexOf("</form>", at));
  for (const n of ["name", "email", "margin", "margin_confirmed", "margin_unknown", "brand_terms", "frequency", "goal", "conv_basis", "enabled", "autopilot", "autopilot_plus", "organic", "min_clicks", "refund_rate", "started_at",
    "max_bid", "spend_guard", "max_daily_cost", "target_roas", "phone", "manager", "meta_account_id", "google_customer_id", "memo", "vat", "alimtalk", "experiment", "naver_api_key", "naver_secret"])
    assert.equal(form.split(`name="${n}"`).length, 2, n);
});

test("한 쪽 요약 그래프: 구매를 세는 고객만 최근 이틀을 빼고, 뺐으면 까닭을 그래프 아래에 적는다 (12-31)", () => {
  const s = src("../public/js/ads-brief.js"), cut = s.slice(s.indexOf("var LATE ="), s.indexOf("var SPANS ="));
  assert.ok(cut.length > 100);
  const run = new Function("MET", "DAYS", cut + "return [FULL.length, SKIP.map(function (d) { return d.date; })];");
  const days = ["2026-12-30", "2026-12-31", "2027-01-01"].map((date, i) => ({ date, ...(i ? { partial: true } : {}) }));
  assert.deepEqual(run([["cost"], ["clk"], ["sales"]], days), [1, ["2026-12-31", "2027-01-01"]]);
  assert.deepEqual(run([["cost"], ["clk"]], days), [3, []], "광고비 · 누른 횟수는 어제 것까지 다 잡혀 있다");
  assert.deepEqual(run([], []), [0, []]);
  assert.match(s, /구매가 아직 덜 잡혀 뺐습니다/);
});

test("유난히 돈이 많이 나간 날: 일부러 눌렀다고 단정하지 않고 까닭과 자료를 보여 줌", () => {
  const js = src("../public/js/ads-report.js");
  assert.match(js, /fold\("유난히 돈이 많이 나간 날"/);
  assert.match(js, /일부러 누른 것이라고 단정할 수는 없지만/);
  assert.match(js, /if \(B\) why = \["확인이 필요합니다/);                       // 한 시간에 몰린 날은 '신호가 보이지 않는다'고 말하지 않음
  assert.match(js, /x\.why === "odd"\) && data\.operator/);                    // 조사 요청 글은 담당자 화면에만
  for (const k of ["odd", '"new"', "seen", "price", "clicks"]) assert.ok(js.includes(`${k}: ["`), k);      // 분석이 주는 까닭 다섯 가지에 모두 말이 있음
});

test("하루 예산 낮추기 권유는 돈이 튄 날이 있을 때만, 자동 운영이 아닐 때만", () => {
  const js = src("../public/js/ads-report.js");
  assert.match(js, /var bgd = AUTOPILOT \? \[\]/);
  assert.match(js, /if \(spikes && bgd\.length\)/);
});
