// 연락할 네이버 고객: 고객 한 명에게 할 말을 카톡 한 통으로 (src/contactPlan.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { ensureSchema } from "../src/schema.js";
import { asksOf, contactText, contactList, contactPanel } from "../src/contactPlan.js";
import { superChannels } from "../src/channelsPage.js";
import { startGuide, balanceAsk, reviewAsk, stoppedAsk } from "../src/adsPages.js";

const KAKAO = /https:\/\/pf\.kakao\.com\/_AITdn\/chat/, L = "https://app.ur-team.com/ads/r/tok";
const own = JSON.stringify({ status: "missing", pages: [{ url: "https://shop.example.com", status: 200 }] });
const place = JSON.stringify({ status: "platform", pages: [{ url: "https://map.naver.com/p/entry/place/1", status: 200 }] });
const base = { customer_id: "1", name: "가게", last_at: "2026-12-24", last_mode: "efficiency", last_cost: 1000, last_sales: 0 };
const keys = (a) => a.map((x) => x.k);

test("고객마다 지금 할 말만 고른다", () => {
  assert.deepEqual(keys(asksOf({ ...base, last_tracking: own })), ["추적 코드"]);
  // 매출이 안 잡히는 고객에게는 마진율을 먼저 묻지 않는다
  assert.deepEqual(keys(asksOf({ ...base, last_mode: "profit", last_sales: 5000 })), ["마진율"]);
  assert.deepEqual(asksOf({ ...base, last_mode: "profit", last_sales: 5000, margin_confirmed: 1 }), []);
  assert.deepEqual(asksOf({ ...base, last_mode: "profit", last_sales: 5000, margin_unknown: 1 }), []);
  // 광고비가 없는 곳에는 부탁하지 않는다. 멈춘 곳은 광고비가 0이어도 연락한다
  assert.deepEqual(asksOf({ ...base, last_cost: 0, last_tracking: own }), []);
  assert.deepEqual(keys(asksOf({ ...base, last_cost: 0 }, { win: { stopped: 12 } })), ["광고 12일째 멈춤"]);
});
test("멈춤과 충전은 겹쳐 말하지 않는다", () => {
  const bal = { type: "balance", bizmoney: 611, daysLeft: 0 };
  const a = asksOf(base, { win: { stopped: 5 }, urgent: { balance: bal, stopped: { cause: "balance" } } });
  assert.deepEqual(keys(a), ["광고 5일째 멈춤"]); assert.match(a[0].text, /충전하시면/);
  assert.deepEqual(keys(asksOf(base, { urgent: { balance: { ...bal, stoppedDays: 2 } } })), ["광고 2일째 멈춤"]);
  assert.match(asksOf(base, { urgent: { balance: { ...bal, bizmoney: 84507, daysLeft: 0.4 } } })[0].text, /84,507원 남아 오늘 안에/);
  assert.match(asksOf(base, { urgent: { balance: { ...bal, daysLeft: 2.2 } } })[0].text, /2~3일 안에/);
});
test("전화 건수: 안 물은 달만, 지난달이 남았으면 지난달부터", () => {
  const c = { ...base, last_tracking: place }, cur = { month: "2027-01", through: "2027-01-05", done: false, saved: null }, prev = { month: "2026-12", through: "2026-12-31", done: true, saved: null };
  assert.match(asksOf(c, { months: { open: [cur, prev] } })[0].text, /^12월 한 달 전화/);
  assert.match(asksOf(c, { months: { open: [cur] } })[0].text, /^1월 1일부터 5일까지 전화/);
  assert.deepEqual(asksOf(c, { months: { open: [cur, { ...prev, saved: { n: 3 } }] } }), []);
  assert.deepEqual(asksOf(c, { months: { open: [] } }), []);
});
test("문구: 여럿이면 번호, 하나면 바로, 셋까지만. 카카오 링크는 언제나", () => {
  const one = contactText({ name: "가게" }, [{ k: "a", text: "하나" }], L), many = contactText({ name: "가게" }, ["ㄱ", "ㄴ", "ㄷ", "ㄹ"].map((t) => ({ k: t, text: t })), L);
  assert.match(one, /가게 사장님, 하나\n/); assert.doesNotMatch(one, /1\)/);
  assert.match(many, /3가지만/); assert.match(many, /3\) ㄷ/); assert.doesNotMatch(many, /ㄹ/);
  assert.doesNotMatch(contactText({}, [{ k: "a", text: "하나" }]), /리포트 보기|undefined/);
  const all = [one, many, startGuide(base, L), startGuide({ name: "새 가게" }, L), balanceAsk(base, { bizmoney: 1, daysLeft: 1, avgCost: 1 }, L), balanceAsk(base, { bizmoney: 1, stoppedDays: 2, avgCost: 1 }, L), reviewAsk(base, L), stoppedAsk(base, 4, L)];
  for (const t of all) { assert.match(t, KAKAO); assert.ok(!t.includes("\u2014")); }
});
test("모든 매체 한눈에: 급한 곳이 위, 이름은 안전하게, 복사하면 때를 적는다", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  const add = async (id, name, cost, tr, alerts = []) => {
    await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_at,last_mode,last_cost,last_tracking) VALUES (?,?,'2026-12-01',?,?,'efficiency',?,?)", id, name, "tok" + id, new Date().toISOString(), cost, tr);
    await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES (?,?,?)", id, JSON.stringify({ generatedAt: new Date().toISOString(), mode: "efficiency", totals: { cost, sales: 0 }, alerts }), new Date().toISOString());
  };
  await add("1", "큰 가게<i>", 900000, own);
  await add("2", "급한 가게", 1000, own, [{ type: "balance", daysLeft: 0.3, bizmoney: 500, avgCost: 2000 }]);
  const rows = await contactList(e.DB, await D.all(e.DB, "SELECT * FROM ads_clients"));
  assert.deepEqual(rows.map((r) => r.c.customer_id), ["2", "1"]);
  assert.deepEqual(keys(rows[0].asks), ["충전금 오늘 바닥", "추적 코드"]);
  const page = await (await superChannels({ db: e.DB, env: e, url: new URL("https://app.ur-team.com/super/channels"), user: { name: "운영", role: "SUPERADMIN" }, csrf: "tk", query: new URLSearchParams() })).text();
  assert.match(page, /연락할 네이버 고객 <span[^>]*>2곳/);
  assert.match(page, /data-asked="2" data-csrf="tk" data-copy="\[유어팀 광고 리포트\] 급한 가게 사장님, 2가지만/);
  assert.match(page, /https:\/\/app\.ur-team\.com\/ads\/r\/tok2/);
  assert.match(page, /ads-console\.js/);
  assert.ok(!page.includes("큰 가게<i>"));
  assert.equal(contactPanel([], "", ""), "");
});
