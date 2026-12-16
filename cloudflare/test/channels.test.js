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
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token, google_customer_id) VALUES ('111', '가게A', '2026-12-01', 'tokA', '123-456-7890')");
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
  assert.match(page, /이익 계산 전/);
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
