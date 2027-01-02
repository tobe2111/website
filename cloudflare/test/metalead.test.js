// 상담 신청만 받는 메타 계정: '매출 0원 · 수익률 0%' 대신 신청 수와 1건 비용. 원이 아닌 계정은 그 돈 이름으로
// 실행: node --experimental-sqlite --test cloudflare/test/metalead.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as M from "../src/metaAds.js";
import { reportBlock, monthBody } from "../src/metaPages.js";
import { mediaHome, superShare, shareState } from "../src/mediaShare.js";

const ACC = { account_id: "1230001", name: "가상 상담", vat: 1, margin_confirmed: 0, lead_value: 0, basis: "click" };
const REP = (x = {}) => ({ channel: "meta", mode: "profit", generatedAt: new Date().toISOString(), account: { currency: "KRW" }, period: { since: "2026-01-01", until: "2026-01-28", days: 28 },
  totals: { cost: 300000, clk: 400, sales: 0, metaSales: 0, realRoas: 0, metaRoas: 0, profit: 0, leadCost: 300000, buyCost: 0 }, leads: { count: 20, cost: 300000, cpl: 15000, valueSource: "implied" },
  adsets: [{ name: "세트", campaign: "상담", cost: 300000, isLead: true, leads: 20, cpl: 15000, conv: 20, realRoas: 3.33, verdict: "유지" }], comment: [], plan: [], ...x });
const SHOP = () => REP({ totals: { cost: 300000, clk: 400, sales: 900000, metaSales: 900000, realRoas: 3, metaRoas: 3, profit: 1, leadCost: 0, buyCost: 300000 }, leads: null, adsets: [{ name: "판매", cost: 300000, conv: 9, realRoas: 3, verdict: "유지" }] });

test("결과 세기: 신청 계정 · 쇼핑몰 · 섞인 계정 · 월간", () => {
  assert.deepEqual(M.resultsOf(REP()), { leads: 20, conv: 0, cpl: 15000, leadOnly: true, valued: false });
  const s = M.resultsOf(SHOP()); assert.equal(s.leadOnly, false); assert.equal(s.conv, 9); assert.equal(s.leads, 0);
  assert.equal(M.resultsOf(REP({ totals: { cost: 300000, sales: 0, metaSales: 0 }, leads: { count: 2, cost: 50000, cpl: 25000 } })).leadOnly, false, "대부분 판매 광고인데 안 팔렸으면 0원을 그대로 말함");
  assert.equal(M.resultsOf({ totals: { cost: 10, leads: 3, cpl: 3, leadCost: 10, sales: 0 } }).leadOnly, true);
  assert.equal(M.resultsOf(null).leadOnly, false);
});

test("콘솔 · 결산: 신청 계정에는 매출 0원을 말하지 않음", () => {
  const h = reportBlock(ACC, REP(), "c");
  assert.match(h, /상담 신청<\/span><b class="kpi-v">20건/); assert.match(h, /15,000원/); assert.doesNotMatch(h, /인정 매출|333%|>0원</);
  assert.match(reportBlock(ACC, REP({ leads: { count: 0, cost: 300000, cpl: 0 }, mode: "efficiency" }), "c"), /아직 잡힌 신청이 없습니다/);
  assert.match(reportBlock(ACC, SHOP(), "c"), /인정 매출/);
  const m = monthBody(ACC, { month: "2026-01", mode: "profit", period: { days: 31 }, totals: { cost: 300000, clk: 400, sales: 0, conv: 0, leads: 20, cpl: 15000, leadCost: 300000, buyCost: 0 } }, [], "결산");
  assert.match(m, /상담 신청/); assert.doesNotMatch(m, /누르고 산 매출|매출 ÷ 광고비/);
});

test("주간 메일 · 고객 화면: 신청 수가 들어가고, 쇼핑몰은 구매 수가 맞음", async () => {
  const env = makeEnv(), db = env.DB, g = (f) => (n) => f[n] ?? null;
  await M.saveAccount(db, M.normalizeAccount(g({ account_id: "1230001", name: "가상 상담", margin: "", managed: "1", vat: "1" })).value);
  const a = await M.getAccount(db, "1230001");
  const w = (await M.weeklyMail(db, a, REP())).html; assert.match(w, /상담 신청 \(메타가 센 것\)[\s\S]*20건[\s\S]*15,000원/); assert.doesNotMatch(w, /광고로 생긴 매출|수익률/);
  assert.match((await M.weeklyMail(db, a, SHOP())).html, /광고로 생긴 매출/);
  const ctx = (f = {}, params = {}) => ({ env, db, user: { id: null, name: "운영", role: "SUPERADMIN" }, params, form: { get: (k) => f[k] ?? null }, query: new URLSearchParams(), url: new URL("http://localhost/"), request: new Request("http://localhost/") });
  await M.saveReport(db, "1230001", REP()); await superShare(ctx({ key: "m1230001", to: "/super/meta" }));
  const token = (await shareState(db)).tokens.get("m1230001"), page = async () => (await mediaHome(ctx({}, { token }))).text();
  let h = await page(); assert.match(h, /20건/); assert.match(h, /1건에 15,000원/); assert.doesNotMatch(h, /광고로 생긴 매출/);
  await M.saveReport(db, "1230001", SHOP()); h = await page(); assert.match(h, /구매 9건/);
});

test("달러 계정: 원이라고 적지 않음. 원 계정과 이상한 값은 그대로", () => {
  assert.equal(M.inCurrency("1,191원 · 21원", "USD"), "1,191 USD · 21 USD");
  for (const c of ["KRW", "", undefined, "<b>", "usd$&"]) assert.equal(M.inCurrency("1,191원", c), "1,191원");
  assert.match(reportBlock(ACC, { ...SHOP(), account: { currency: "USD" } }, "c"), /300,000 USD/);
});
