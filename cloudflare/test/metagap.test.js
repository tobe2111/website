// 구매 · 신청이 기록되지 않은 기간: 고객이 보는 곳에 까닭을 밝히고, 급한 신호는 운영사에게도 알림 (모두 지어낸 숫자)
// 실행: node --experimental-sqlite --test cloudflare/test/metagap.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import { monthBody } from "../src/metaPages.js";

const ID = "1250001", GAP = [{ since: "2026-07-03", until: "2026-07-10", days: 8, lead: false }];
const rep = (more = {}) => ({ channel: "meta", mode: "profit", generatedAt: new Date().toISOString(), period: { since: "2026-07-01", until: "2026-07-28", days: 28 }, totals: { cost: 500000, sales: 900000, clk: 900, realRoas: 1.8 }, plan: [], ads: [], alerts: [], ...more });
const high = (type, date, more = {}) => ({ type, date, level: "높음", title: `${type} 신호 123`, detail: "자세히", ...more });
async function setup() {
  const db = makeEnv().DB, g = (f) => (k) => f[k] ?? null;
  await M.saveAccount(db, M.normalizeAccount(g({ account_id: ID, name: "가상 가게", margin: "40", managed: "1", vat: "1", report_email: "shop@example.com" })).value);
  return { db, a: await M.getAccount(db, ID) };
}

test("기록되지 않은 기간을 고객 말로 적음 · 없으면 빈 글자", () => {
  assert.equal(M.gapNote([]), ""); assert.equal(M.gapNote(undefined, { suspect: false }), "");
  assert.match(M.gapNote(GAP), /2026년 7월 3일부터 10일까지 광고를 .*구매가 기록되지 않았습니다.*실제 결과는/);
  assert.match(M.gapNote([], { suspect: true, lead: true, ratio: 0, since: "2026-07-26" }), /요즘 상담 신청이 2026년 7월 26일부터 기록되지 않고 있어/);
  assert.match(M.gapNote([], { suspect: true, ratio: 0.1, since: "2026-07-26" }), /요즘 구매가 평소보다 훨씬 적게 기록되고 있어/);
});

test("주간 메일 · 월간 보고서에 까닭이 실리고, 멀쩡한 달에는 없음", async () => {
  const { db, a } = await setup();
  assert.match((await M.weeklyMail(db, a, rep({ tracking: { suspect: false, gaps: GAP } }))).html, /구매가 기록되지 않았습니다/);
  assert.doesNotMatch((await M.weeklyMail(db, a, rep({ tracking: { suspect: false, gaps: [] } }))).html, /기록되지/);
  assert.match(monthBody(a, { ...rep(), month: "2026-07", gaps: GAP, good: [], weak: [] }, [], "7월"), /구매가 기록되지 않았습니다/);
  assert.doesNotMatch(monthBody(a, { ...rep(), month: "2026-07" }, [], "7월"), /기록되지/);
});

test("추적 고장 메일은 날짜가 밀려도 한 번만, 고쳐졌다가 또 나면 다시", async () => {
  const { db, a } = await setup(); let n = 0;
  const go = (alerts) => M.sendAlertMail({ DB: db }, db, a, rep({ alerts }), async () => { n++; return { sent: true }; });
  await go([high("tracking", "2026-07-26")]); await go([high("tracking", "2026-07-27")]); assert.equal(n, 1);
  await go([]); await go([high("tracking", "2026-08-20")]); assert.equal(n, 2);
  await go([high("spike", "2026-08-21")]); await go([]); await go([high("spike", "2026-08-21")]); assert.equal(n, 3, "급증은 전과 같이 같은 날 한 번");
});

test("급한 신호는 운영사 아침 소식에도: 낮에 알린 것 · 원인이 이미 적힌 멈춤은 겹치지 않음", async () => {
  const { db, a } = await setup();
  const todo = async (r) => { await M.saveReport(db, ID, rep(r)); return (await M.watchNews(db, [a], Date.now() - 86400000)).todo; };
  const one = await todo({ alerts: [high("tracking", "2026-07-26")], tracking: { suspect: true, lead: true } });
  assert.equal(one.length, 1); assert.match(one[0], /가상 가게: 상담 신청이 갑자기 잡히지 않습니다/);
  assert.deepEqual(await todo({ alerts: [high("tracking", "2026-07-27")], tracking: { suspect: true, lead: true } }), one, "날이 바뀌어도 같은 글이라 다시 보내지 않음");
  const both = [high("stopped", "2026-07-25"), high("spike", "2026-07-26"), high("drop", "2026-07-26", { level: "주의" })];
  assert.equal((await todo({ alerts: both })).length, 2);
  assert.doesNotMatch((await todo({ alerts: both, diagnosis: { todo: [{ type: "health", title: "결제 실패", how: "카드 확인" }] } })).join(), /나가지 않고/);
  await D.setSetting(db, "meta_pulse", JSON.stringify({ told: { [`${ID}:stopped`]: "x", [`${ID}:surge`]: "x" } }));
  assert.deepEqual(await todo({ alerts: both }), []);
});
