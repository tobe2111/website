// 모든 매체 한눈에 (channelsPage.js): 광고주 한 줄에 네이버 · 구글 · 메타
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as G from "../src/googleAds.js";
import { channelRows } from "../src/channelsPage.js";

let env;
const now = Date.parse("2026-12-14T03:00:00Z");
const at = "2026-12-14T00:00:00Z";
before(async () => {
  env = makeEnv();
  await ensureSchema(env.DB);
  const db = env.DB;
  // 네이버 고객 A: 네이버 + (네이버 리포트 안의) 메타 · 구글은 AI 리포트가 따로 있음
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token, google_customer_id, margin_confirmed) VALUES ('111', '가게A', '2026-12-01', 'tokA', '123-456-7890', 1)");
  await D.run(db, "INSERT INTO ads_reports (customer_id, json) VALUES ('111', ?)", JSON.stringify({ generatedAt: at, mode: "profit", period: { days: 28 },
    totals: { cost: 100000, sales: 400000, profit: 30000 },
    channels: { meta: { mode: "profit", totals: { cost: 50000, sales: 60000, profit: -20000 } },
      google: { mode: "profit", totals: { cost: 999, sales: 0, profit: 0 } } } }));
  // 네이버 고객 B: 이익 계산 전(전환 없음)
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('222', '가게B', '2026-12-01', 'tokB')");
  await D.run(db, "INSERT INTO ads_reports (customer_id, json) VALUES ('222', ?)", JSON.stringify({ generatedAt: "2026-12-01T00:00:00Z", mode: "efficiency", totals: { cost: 20000, sales: 0, profit: 0 } }));
  // 리포트 없는 네이버 고객은 빠짐
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('333', '가게C', '2026-12-01', 'tokC')");
  // 구글 계정: A 와 연결된 것 + 혼자인 것 + 연습용
  for (const [cid, name] of [["1234567890", "A구글"], ["2223334444", "구글만"], ["5556667777", "연습"]])
    await G.saveAccount(db, cid, G.normalizeAccount((k) => ({ name, margin: "30" })[k]));
  await G.saveReport(db, "1234567890", { generatedAt: at, mode: "profit", period: { days: 28 }, totals: { cost: 70000, sales: 300000, profit: 40000 },
    proposals: [{ id: "p1" }, { id: "p2" }, { id: "p3" }] });
  await env.DB.prepare("INSERT INTO gads_actions (customer_id, proposal_id, op, name, target, before_v, after_v, status, done_at) VALUES ('1234567890','p1','bid_down','x','{}','1','1','applied',?)").bind(at).run();
  await G.saveReport(db, "2223334444", { generatedAt: at, mode: "profit", totals: { cost: 300000, sales: 600000, profit: 10000 }, proposals: [] });
  await G.saveReport(db, "5556667777", { generatedAt: at, mode: "profit", account: { demo: true }, totals: { cost: 1, sales: 1, profit: 1 } });
});

test("광고주별로 매체를 모으고, 구글은 AI 리포트를 우선 · 연습용 · 리포트 없는 곳은 뺀다", async () => {
  const rows = await channelRows(env.DB, now);
  assert.deepEqual(rows.map((r) => r.name), ["구글만", "가게A", "가게B"]);     // 광고비 큰 순
  const a = rows[1];
  assert.equal(a.google.cost, 70000);            // 네이버 리포트 속 999 가 아니라 AI 리포트
  assert.equal(a.google.pending, 2);             // 3건 중 1건 반영
  assert.match(a.google.link, /\/super\/gads#g-1234567890/);
  assert.equal(a.meta.cost, 50000);
  assert.equal(a.cost, 220000);
  assert.equal(a.profit, 50000);                 // 30000 + 40000 − 20000
  assert.equal(a.stale, false);
  const b = rows[2];
  assert.equal(b.profit, null);                  // 한 칸이라도 이익 계산 전이면 합계를 비움
  assert.equal(b.stale, true);
});

test("화면: 운영사만 · 긴 줄표 없음 · 사이드 메뉴에서 갈 수 있음", async () => {
  const worker = (await import("../src/index.js")).default;
  const r = await worker.fetch(new Request("https://x.test/super/channels", { redirect: "manual" }), env, { waitUntil() {}, passThroughOnException() {} });
  assert.equal(r.status >= 300 && r.status < 400, true);
  const { superChannels } = await import("../src/channelsPage.js");
  const page = await (await superChannels({ db: env.DB, user: { name: "운영", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(page, /모든 매체 한눈에/);
  assert.match(page, /가게A/);
  assert.match(page, /제안 2건/);
  assert.match(page, /매출 기록 없음/);
  assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")));
  const { superGads } = await import("../src/gadsPages.js");
  assert.ok(typeof superGads === "function");
});

test("따로 떨어진 구글 계정을 네이버 고객에 한 줄로 묶고, 다시 풀 수 있다", async () => {
  const { superChannels, superChannelsLink } = await import("../src/channelsPage.js");
  const ctx = (form) => ({ db: env.DB, user: { id: 1, name: "운영", role: "SUPERADMIN" }, form: new URLSearchParams(form) });
  const page = await (await superChannels({ db: env.DB, user: { name: "운영" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(page, /따로 떨어진 계정 1개/);
  assert.match(page, /name="id" value="2223334444"[\s\S]*한 줄로 묶기/);
  assert.match(page, /묶음: 네이버 · 구글/, "이미 묶인 가게A 는 묶음 표시");
  assert.match(page, /href="\/super\/ads">네이버 광고/, "공통 메뉴");
  // 잘못된 값은 거절
  assert.match((await superChannelsLink(ctx({ kind: "x", id: "1" }))).headers.get("location"), /err=1/);
  assert.match((await superChannelsLink(ctx({ kind: "google", id: "9999999999", client: "222" }))).headers.get("location"), /err=1/);
  assert.match((await superChannelsLink(ctx({ kind: "google", id: "2223334444", client: "" }))).headers.get("location"), /err=1/);
  // 묶기: 가게B 에 붙으면 한 줄이 줄어듦
  assert.doesNotMatch((await superChannelsLink(ctx({ kind: "google", id: "2223334444", client: "222" }))).headers.get("location"), /err=1/);
  assert.equal((await D.first(env.DB, "SELECT google_customer_id g FROM ads_clients WHERE customer_id='222'")).g, "222-333-4444");
  let rows = await channelRows(env.DB, now);
  assert.deepEqual(rows.map((r) => r.name).sort(), ["가게A", "가게B"]);
  assert.equal(rows.find((r) => r.name === "가게B").google.cost, 300000);
  // 다른 고객으로 옮기면 앞 고객에서는 빠짐
  await superChannelsLink(ctx({ kind: "google", id: "2223334444", client: "333" }));
  assert.equal((await D.first(env.DB, "SELECT google_customer_id g FROM ads_clients WHERE customer_id='222'")).g, "");
  // 풀기
  await superChannelsLink(ctx({ kind: "google", id: "2223334444", unlink: "1" }));
  assert.equal((await D.first(env.DB, "SELECT google_customer_id g FROM ads_clients WHERE customer_id='333'")).g, "");
  rows = await channelRows(env.DB, now);
  assert.ok(rows.some((r) => r.name === "구글만" && r.unlinked));
});

test("진단 목록은 앞 3개만 펴고 나머지는 접는다", async () => {
  const { insightsBlock } = await import("../src/gadsPages.js");
  assert.equal(insightsBlock([]), "");
  const five = insightsBlock(Array.from({ length: 5 }, (_, i) => ({ title: `제목${i}`, detail: "설명" })));
  assert.match(five, /제목2<\/b>[\s\S]*진단 2건 더 보기[\s\S]*제목3/);
  assert.doesNotMatch(insightsBlock([{ title: "하나" }]), /더 보기/);
});

test("네이버 고객에서 구매 추적 점검으로: 묶인 구글 · 메타 계정까지 골라 둔 주소", async () => {
  const { trackUrl } = await import("../src/adsPages.js");
  assert.equal(trackUrl({ customer_id: "111", google_customer_id: "123-456-7890", meta_account_id: "act_1234567" }), "/super/track?naver=111&gads=1234567890&meta=1234567");
  assert.equal(trackUrl({ customer_id: "222" }), "/super/track?naver=222");
});

test("구글도 며칠째 멈췄는지 · 매출이 안 잡히면 점검표로", async () => {
  const { todoItems, superChannels } = await import("../src/channelsPage.js");
  const e = makeEnv();
  await G.saveAccount(e.DB, "3334445555", G.normalizeAccount((k) => ({ name: "멈춘집" })[k]));
  await G.saveReport(e.DB, "3334445555", { generatedAt: new Date().toISOString(), mode: "efficiency", totals: { cost: 1585738, sales: 0, profit: 0 }, proposals: [], alerts: [{ type: "stopped", days: 10 }] });
  const t = todoItems(await channelRows(e.DB)).join("\n");
  assert.match(t, /광고가 멈춘 광고주 1곳/);
  assert.match(t, /매출이 안 잡히는데 고칠 수 있는 광고주 1곳.*\/super\/track\?gads=3334445555/);
  const page = await (await superChannels({ db: e.DB, user: { name: "운영", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(page, /광고 10일째 멈춤/);
});

test("오늘 할 일: 나빠진 변경부터, 승인 대기 · 손해 · 멈춘 분석", async () => {
  const { todoItems } = await import("../src/channelsPage.js");
  const cell = (o) => ({ cost: 1, sales: 1, profit: 1, at, link: "/super/gads#g-1", pending: 0, worse: 0, ...o });
  const rows = [
    { name: "가게<X>", google: cell({ worse: 2 }), naver: null, meta: null, worse: 2, pending: 0, profit: 5, stale: false },
    { name: "메타집", meta: cell({ pending: 3, link: "/super/meta#m-9" }), naver: null, google: null, worse: 0, pending: 3, profit: -10, stale: true },
  ];
  const t = todoItems(rows);
  assert.equal(t.length, 4);
  assert.match(t[0], /되돌릴지 볼 변경 2건.*href="\/super\/gads#g-1">가게&lt;X&gt;/);
  assert.match(t[1], /승인 기다리는 제안 3건.*\/super\/meta#m-9/);
  assert.match(t[2], /손해 보는 광고주 1곳/);
  assert.match(t[3], /사흘 넘게/);
  assert.deepEqual(todoItems([]), []);
  // 리포트의 '나빠짐' 효과가 칸에 세어진다
  await G.saveReport(env.DB, "2223334444", { generatedAt: at, mode: "profit", totals: { cost: 300000, sales: 600000, profit: 10000 }, proposals: [],
    effects: [{ verdict: "나빠짐" }, { verdict: "좋아짐" }] });
  const r = (await channelRows(env.DB, now)).find((x) => x.name === "구글만");
  assert.equal(r.worse, 1);
  const { superChannels } = await import("../src/channelsPage.js");
  const page = await (await superChannels({ db: env.DB, user: { name: "운영", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(page, /오늘 할 일/);
  assert.match(page, /나빠짐 1건/);
});

test("구매 추적 점검: 네이버 고객만 골라도 묶인 구글 계정까지 함께 본다", async () => {
  const { superTrack } = await import("../src/gadsPages.js");
  const run = async (q) => (await superTrack({ db: env.DB, env, user: { name: "운영", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams(q) })).text();
  const h = await run("naver=111&gads=&meta=");
  assert.match(h, /묶인 구글 계정도 함께 봤습니다/);
  assert.match(h, /<option value="1234567890" selected>/);
  const solo = await run("naver=222&gads=");
  assert.doesNotMatch(solo, /함께 봤습니다/);
});

test("마진율을 모르는 네이버 고객은 손해라고 하지 않고, 멈춤 · 충전 · 마진 물어보기를 먼저 보여 준다", async () => {
  const { superChannels, todoItems, todoCounts, TODO_LABELS } = await import("../src/channelsPage.js");
  const e = makeEnv(); await ensureSchema(e.DB);
  const add = async (id, name, rep, mc = 0) => {
    await D.run(e.DB, "INSERT INTO ads_clients (customer_id, name, added_at, token, margin_confirmed) VALUES (?, ?, '2026-12-01', ?, ?)", id, name, "t" + id, mc);
    await D.run(e.DB, "INSERT INTO ads_reports (customer_id, json) VALUES (?, ?)", id, JSON.stringify({ generatedAt: new Date().toISOString(), ...rep }));
  };
  await add("1", "마진모름", { mode: "profit", totals: { cost: 1000000, sales: 2000000, profit: -500000 }, alerts: [{ type: "balance", daysLeft: 0.3 }] });
  await add("2", "기록없음", { mode: "efficiency", totals: { cost: 1000000, sales: 0, profit: 0 } });
  await add("3", "멈춘곳", { mode: "efficiency", totals: { cost: 5000, sales: 0, profit: 0 }, alerts: [{ type: "stopped" }] });
  await add("4", "쉬는곳", { mode: "efficiency", totals: { cost: 0, sales: 0, profit: 0 } });
  await add("5", "옛알림", { generatedAt: new Date(Date.now() - 2.5 * 86400000).toISOString(), mode: "efficiency", totals: { cost: 10, sales: 0, profit: 0 }, alerts: [{ type: "stopped" }] });
  const rows = await channelRows(e.DB);
  assert.equal(rows.find((r) => r.name === "마진모름").profit, null);
  const todo = todoItems(rows).join("\n");
  assert.doesNotMatch(todo, /손해 보는/);
  assert.match(todo, /멈춘 광고주 1곳[\s\S]*멈춘곳[\s\S]*곧 떨어질 광고주 1곳[\s\S]*마진모름[\s\S]*마진율을 물어볼 광고주 1곳/);
  assert.deepEqual(todoCounts(rows), [2, 0, 0, 0]);
  assert.equal(TODO_LABELS.length, 4);
  const page = await (await superChannels({ db: e.DB, user: { name: "운영" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(page, /매출이 잡히는 1곳<\/span><b class="kpi-v">200%/, "매출 기록이 없는 광고비는 수익률에 넣지 않음");
  assert.doesNotMatch(page, /-500,000원/);
  assert.match(page, /마진 확인 전/);
  assert.match(page, /최근 광고비가 없는 광고주 1곳:[^\n]*쉬는곳/);
  assert.doesNotMatch(page, /<th scope="col">구글/, "결과가 없는 매체는 칸을 만들지 않음");
  assert.match(page, /구글 · 메타 칸은 첫 분석/);
});

test("구매 추적 점검: 고칠 수 있는 고객만 할 일로, 플레이스로 가는 고객에게 코드를 붙이라고 하지 않음", async () => {
  const { superTrack } = await import("../src/gadsPages.js"), A = await import("../src/ads.js");
  const e = makeEnv(); await ensureSchema(e.DB);
  const page = (url, wcs = false) => ({ url, ok: wcs, wcs, status: 200 });
  const add = async (id, name, tracking, sales = 0) => {
    await D.run(e.DB, "INSERT INTO ads_clients (customer_id, name, added_at, token, last_at, last_mode, last_cost, last_sales, last_tracking) VALUES (?, ?, '2026-12-01', ?, ?, 'efficiency', 5000, ?, ?)", id, name, "t" + id, new Date().toISOString(), sales, JSON.stringify(tracking));
    await D.run(e.DB, "INSERT INTO ads_reports (customer_id, json) VALUES (?, ?)", id, JSON.stringify({ generatedAt: new Date().toISOString(), mode: "efficiency", totals: { cost: 5000, sales }, tracking }));
  };
  await add("1", "식당", { status: "platform", pages: [page("https://map.naver.com/p/entry/place/1")] });
  await add("2", "골프", { status: "missing", pages: [page("https://map.naver.com/p/entry/place/2"), page("https://golf.example.com/")] });
  await add("3", "학원", { status: "ok", pages: [page("https://study.example.com/", true)] }, 1000);
  await add("4", "조용", { status: "ok", pages: [page("https://quiet.example.com/", true)] });
  await add("5", "모름", { status: "unknown", summary: "x", pages: [] });
  const cs = await A.listClients(e.DB);
  assert.deepEqual(["1", "2", "3", "4", "5"].map((id) => A.trackState(cs.find((c) => c.customer_id === id)).key), ["platform", "install", "ok", "silent", "unknown"]);
  const seen = [];
  const run = async (q) => (await superTrack({ db: e.DB, env: e, user: { name: "운영" }, csrf: "c", query: new URLSearchParams(q),
    fetchImpl: async (u) => { seen.push(String(u)); return new Response("<html></html>", { status: 200 }); } })).text();
  const all = await run("");
  assert.match(all, /고치면 되는 곳 2곳/);
  assert.match(all, /물어봐야 하는 곳 1곳[\s\S]*>식당</);
  assert.match(all, /건수는 다음 달부터/, "이 달 1일부터의 광고비 기록이 없으면 넣는 칸 대신 안내");
  assert.match(all, /data-copy="\[유어팀 광고 리포트\] 골프 사장님/);
  assert.match(all, /https:\/\/ads\.ur-team\.com\/ads\/guide\/tracking/, "고객이 열 수 있는 주소");
  const place = await run("naver=1");
  assert.match(place, /네이버 플레이스로 바로 갑니다/);
  assert.doesNotMatch(place, /고칠 것 \d|고치는 법/);
  assert.deepEqual(seen, [], "네이버 화면은 읽지 않음");
  const golf = await run("naver=2");
  assert.deepEqual(seen, ["https://golf.example.com/"], "플레이스가 아닌 홈페이지를 골라 읽음");
  assert.match(golf, /고칠 것 2개/);
  assert.doesNotMatch(golf, /메타 픽셀|구글 태그/, "광고하지 않는 매체는 고칠 것으로 세지 않음");
  const { todoItems } = await import("../src/channelsPage.js");
  const rows = await channelRows(e.DB), why = (n) => rows.find((r) => r.name === n).naver.why;
  assert.deepEqual([why("식당"), why("골프"), why("학원")], ["네이버 플레이스라 매출 못 봄", "매출 기록 없음", "마진 확인 전"]);
  assert.match(todoItems(rows).join(" "), /고칠 수 있는 광고주 2곳/);
});

test("전화 · 예약 건수: 광고비가 1일부터 다 쌓인 달만 받고, 넣은 날까지의 광고비로 1건당 비용을 고정", async () => {
  const A = await import("../src/ads.js");
  const e = makeEnv(); await ensureSchema(e.DB);
  const hist = async (from, to, cost) => { for (let d = Date.parse(from); d <= Date.parse(to); d += 86400000) await D.run(e.DB, "INSERT INTO ads_history (customer_id, date, cost) VALUES ('1', ?, ?)", new Date(d).toISOString().slice(0, 10), cost); };
  await hist("2026-11-17", "2026-12-23", 1000);
  const at = Date.parse("2026-12-24T03:00:00Z");
  const a = await A.callMonths(e.DB, "1", at);
  assert.deepEqual(a.open.map((x) => [x.month, x.cost, x.through, x.done]), [["2026-12", 23000, "2026-12-23", false]], "11월은 17일부터라 뺌");
  assert.equal(a.open[0].idle, 0);
  assert.match((await A.saveCalls(e.DB, "1", "2026-11", "5", at)).error, /넣을 수 없/);
  assert.match((await A.saveCalls(e.DB, "1", "2026-12", "-3", at)).error, /숫자/);
  assert.equal((await A.saveCalls(e.DB, "1", "2026-12", "10건", at)).n, 10);
  await hist("2026-12-24", "2026-12-31", 1000);
  await hist("2027-01-01", "2027-01-02", 500);
  const b = await A.callMonths(e.DB, "1", Date.parse("2027-01-03T03:00:00Z"));
  assert.deepEqual(b.open.map((x) => x.month), ["2027-01", "2026-12"]);
  assert.deepEqual(b.open[1].saved, { n: 10, cost: 23000, through: "2026-12-23" }, "광고비가 더 쌓여도 넣은 날 기준 그대로");
  assert.equal(b.open[1].done, true);
  assert.equal((await A.callMonths(e.DB, "1", Date.parse("2027-02-02T03:00:00Z"))).past[0].month, "2026-12");
  await A.saveCalls(e.DB, "1", "2026-12", "", Date.parse("2027-01-03T03:00:00Z"));
  assert.equal((await A.callMonths(e.DB, "1", Date.parse("2027-01-03T03:00:00Z"))).open[1].saved, null, "비우면 지움");
});

test("전화 · 예약 건수 묻기: 점검 화면에서 문구 복사 · 답장 숫자 저장, 할 일에서 빠짐", async () => {
  const { superTrack, superTrackCalls, callsAsk } = await import("../src/gadsPages.js"), { todoItems } = await import("../src/channelsPage.js");
  const e = makeEnv(); await ensureSchema(e.DB);
  const tr = JSON.stringify({ status: "platform", pages: [{ url: "https://map.naver.com/p/entry/place/1", status: 200 }] });
  await D.run(e.DB, "INSERT INTO ads_clients (customer_id, name, added_at, token, last_at, last_mode, last_cost, last_tracking) VALUES ('1','식당<b>','2026-12-01','tok1',?,'efficiency',5000,?)", new Date().toISOString(), tr);
  await D.run(e.DB, "INSERT INTO ads_reports (customer_id, json) VALUES ('1', ?)", JSON.stringify({ generatedAt: new Date().toISOString(), mode: "efficiency", totals: { cost: 5000, sales: 0 }, tracking: JSON.parse(tr) }));
  // 지난달을 통째로 채움 (오늘이 며칠이든 넣을 달이 있게)
  const k = new Date(Date.now() + 9 * 3600000), a = Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - 1, 1), b = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1), ym = new Date(a).toISOString().slice(0, 7);
  for (let d = a; d < b; d += 86400000) await D.run(e.DB, "INSERT INTO ads_history (customer_id, date, cost) VALUES ('1', ?, 1000)", new Date(d).toISOString().slice(0, 10));
  const url = new URL("https://app.ur-team.com/super/track"), user = { id: 1, name: "운영" };
  const view = async () => (await superTrack({ db: e.DB, env: e, url, user, csrf: "c", query: new URLSearchParams("") })).text();
  const p = await view();
  assert.match(p, /data-copy="\[유어팀 광고 리포트\] 식당&lt;b&gt; 사장님, \d+월 한 달 전화/);
  assert.match(p, /https:\/\/app\.ur-team\.com\/ads\/r\/tok1/);
  assert.match(p, new RegExp(`name="month" value="${ym}"`));
  assert.match(todoItems(await channelRows(e.DB)).join(" "), /물어볼 광고주 1곳/);
  const post = (o, h = {}) => superTrackCalls({ db: e.DB, env: e, url, user, form: new URLSearchParams(o), request: new Request(url, { headers: h }) });
  assert.match(decodeURIComponent((await post({ customer_id: "1", month: ym, n: "3" }, { "sec-fetch-site": "cross-site" })).headers.get("location")), /다른 사이트/);
  assert.match(decodeURIComponent((await post({ customer_id: "9", month: ym, n: "3" })).headers.get("location")), /찾지 못/);
  assert.match(decodeURIComponent((await post({ customer_id: "1", month: ym, n: "많이" })).headers.get("location")), /숫자/);
  assert.match(decodeURIComponent((await post({ customer_id: "1", month: ym, n: "10건" })).headers.get("location")), /10건으로/);
  assert.match(await view(), /10건, 1건에 광고비 약/);
  assert.doesNotMatch(todoItems(await channelRows(e.DB)).join(" "), /물어볼 광고주 1곳/);
  const ask = callsAsk("식당", { month: "2026-12", through: "2026-12-23", done: false }, "https://x/ads/r/t");
  assert.match(ask, /12월 1일부터 23일까지 전화/);
  assert.match(ask, /pf\.kakao\.com\/_AITdn\/chat/);
  assert.ok(!ask.includes("\u2014"));
});

test("묶을 고객 추천: 이름이 하나만 맞을 때만, 이미 묶인 고객 · 애매하면 고르지 않음", async () => {
  const { guessClient: g, superChannels } = await import("../src/channelsPage.js");
  const cs = [{ customer_id: "1", name: "가상꽃집", naver_name: "flower01" }, { customer_id: "2", name: "가상 분식 본점" }, { customer_id: "3", name: "가상 분식 역삼점" }, { customer_id: "4", name: "지은학원", google_customer_id: "123-456-7890" }];
  const id = (n, k = "google") => (g(n, cs, k) || {}).customer_id;
  assert.equal(id("(주)가상 꽃집 구글 광고"), "1"); assert.equal(id("가상꽃집 계정 B"), "1"); assert.equal(id("Flower01"), "1");
  assert.equal(id("가상분식"), undefined, "두 곳이 비슷하면 고르지 않음"); assert.equal(id("가상분식 본점"), "2");
  assert.equal(id("지은학원"), undefined, "이미 구글이 묶임"); assert.equal(id("지은학원", "meta"), "4");
  for (const n of ["", "구글 광고", "가", "딴가게", "가상"]) assert.equal(id(n), undefined);
  await D.run(env.DB, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('444', '구글만(주)', '2026-12-01', 'tokD')");
  await G.saveAccount(env.DB, "8889990000", G.normalizeAccount((k) => ({ name: "새봄<b>공방" })[k]));
  await G.saveReport(env.DB, "8889990000", { generatedAt: at, mode: "profit", totals: { cost: 5, sales: 0, profit: 0 } });
  await D.run(env.DB, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('555', '새봄b공방', '2026-12-01', 'tokE')");
  const h = await (await superChannels({ db: env.DB, user: { name: "운영" }, csrf: "c", query: new URLSearchParams() })).text();
  assert.match(h, /value="555" selected/); assert.match(h, /같은 업체가 맞나요/); assert.match(h, /이름이 비슷한 고객/); assert.doesNotMatch(h, /새봄<b>/);
});
test("리포트를 묶어 읽어도 하나씩 읽은 것과 같고, 고객이 늘어도 묻는 횟수는 그대로", async () => {
  const A = await import("../src/ads.js"), { channelRows } = await import("../src/channelsPage.js"), e = makeEnv(); await ensureSchema(e.DB);
  const now = new Date().toISOString(), rep = (i) => JSON.stringify({ generatedAt: now, mode: "profit", period: { days: 28 }, totals: { cost: 1000 * i, sales: 0 }, daily: [] });
  const add = async (a, b) => { for (let i = a; i <= b; i++) { await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_at,last_cost) VALUES (?,?,'2026-12-01',?,?,1000)", String(i), `가상${i}`, `t${i}`, now); await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES (?,?,?)", String(i), i === 3 ? "{깨짐" : rep(i), now); } };
  const count = async () => { let n = 0; const db = new Proxy(e.DB, { get(t, k) { const v = t[k]; if (k === "prepare") return (s) => { n++; return t.prepare(s); }; return typeof v === "function" ? v.bind(t) : v; } }); const rows = await channelRows(db); return [n, rows.length]; };
  await add(1, 5); const [n1, r1] = await count(); assert.equal(r1, 4, "깨진 리포트는 빠지고 나머지는 보임");
  await add(6, 30); const [n2, r2] = await count(); assert.equal(r2, 29); assert.ok(n2 - n1 <= 5, `${n1} → ${n2}`);
  const all = await A.getReports(e.DB, ["1", "7", "3", "없음"]); assert.deepEqual([...all.keys()].sort(), ["1", "7"]);
  const { halted, zeroDays, ...one } = await A.getReport(e.DB, "7"); assert.deepEqual(all.get("7"), one); assert.deepEqual([halted, zeroDays], [[], []]);
  assert.equal((await A.getReports(e.DB, [])).size, 0);
});

test("묶은 짝 확인: 이름이 비슷하거나 홈페이지가 같으면 조용하고, 다르거나 여러 고객에게 묶이면 묻는다", async () => {
  const { siteKey, linkDoubt } = await import("../src/linkCheck.js");
  assert.deepEqual(["https://www.a-shop.kr/x", "https://m.a-shop.kr", "https://smartstore.naver.com/Flower/products/1", "https://smartstore.naver.com/", "https://naver.me/abc", "https://map.naver.com/p/1", "javascript:alert(1)", "", null].map(siteKey),
    ["a-shop.kr", "a-shop.kr", "smartstore.naver.com/flower", "", "", "", "", "", ""]);
  const d = (o) => linkDoubt({ names: ["가상꽃집", ""], acct: "딴이름", ...o });
  assert.equal(d({ acct: "가상 꽃집 구글 광고" }), ""); assert.equal(d({ a: ["x.kr"], b: ["x.kr"] }), ""); assert.equal(d({ a: ["x.kr"], b: ["y.kr"] }), "site"); assert.equal(d({}), "name"); assert.equal(d({ ok: 1 }), "");
  assert.equal(d({ acct: "가상꽃집", owners: 2 }), "dup"); assert.equal(d({ owners: 2, ok: 1 }), "dup", "한 곳일 때 확인한 것은 두 곳이 되면 다시 물음"); assert.equal(d({ owners: 2, ok: 2 }), "");

  const e = makeEnv(), C = await import("../src/channelsPage.js"), now = new Date().toISOString(); await ensureSchema(e.DB);
  const url = new URL("http://localhost/super/channels"), post = (o) => C.superChannelsLink({ db: e.DB, form: new URLSearchParams(o), url, user: { id: null, name: "운영" }, request: new Request(url, { method: "POST" }) });
  const nv = (host) => JSON.stringify({ generatedAt: now, mode: "profit", totals: { cost: 1000, sales: 0 }, daily: [], tracking: { status: "ok", pages: [{ url: `https://${host}/`, status: 200 }] } });
  const add = async (id, name, host, g) => { await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,google_customer_id) VALUES (?,?,'2026-12-01',?,?)", id, name, `tk${id}`, g); await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES (?,?,?)", id, nv(host), now); };
  const goog = async (id, name, host) => { await G.saveAccount(e.DB, id, G.normalizeAccount((k) => ({ name })[k])); await G.saveReport(e.DB, id, { generatedAt: now, mode: "profit", totals: { cost: 5, sales: 0, profit: 0 }, landing: [{ url: `https://www.${host}/a` }] }); };
  await goog("1111111111", "내부이름<b>", "same.kr"); await goog("2222222222", "엉뚱한곳", "other.kr");
  await add("1", "가상안경", "same.kr", "111-111-1111"); await add("2", "가상치과", "mine.kr", "222-222-2222");
  const doubt = async () => Object.fromEntries((await C.channelRows(e.DB)).filter((r) => r.client).map((r) => [r.client, r.doubt.google]));
  assert.deepEqual(await doubt(), { 1: "", 2: "site" });
  const view = async () => (await C.superChannels({ db: e.DB, user: { name: "운영" }, csrf: "c", query: new URLSearchParams() })).text();
  const h = await view(); assert.match(h, /같은 업체인지 볼 광고주 1곳/); assert.match(h, /id="doubt-google-2"/); assert.match(h, /홈페이지 주소도 다릅니다/); assert.doesNotMatch(h, /내부이름<b>|\u2014/);
  await post({ kind: "google", id: "2222222222", client: "2", ok: "1" }); assert.deepEqual(await doubt(), { 1: "", 2: "" }); assert.doesNotMatch(await view(), /같은 업체인지 볼/);
  await post({ kind: "google", id: "2222222222", client: "1", ok: "1" }); assert.equal(Object.keys(JSON.parse(await D.getSetting(e.DB, "ads_link_ok"))).length, 1, "묶이지 않은 짝은 확인해 주지 않음");
  await D.run(e.DB, "UPDATE ads_clients SET google_customer_id='222-222-2222' WHERE customer_id='1'"); assert.deepEqual(await doubt(), { 1: "dup", 2: "dup" });
  await post({ kind: "google", id: "2222222222", client: "1", unlink: "1" }); assert.equal((await D.first(e.DB, "SELECT google_customer_id AS g FROM ads_clients WHERE customer_id='2'")).g, "222-222-2222", "누른 고객의 묶음만 풂"); assert.deepEqual(await doubt(), { 1: "", 2: "" });
  await post({ kind: "google", id: "2222222222", client: "2", unlink: "1" }); assert.deepEqual(JSON.parse(await D.getSetting(e.DB, "ads_link_ok")), {}, "풀면 확인도 지움");
  await post({ kind: "google", id: "2222222222", client: "2" }); assert.equal((await doubt())[2], "", "묻고 묶은 것은 다시 묻지 않음");
});
