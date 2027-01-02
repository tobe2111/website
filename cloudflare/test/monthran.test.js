// 많이 쉰 달: 월간 보고서의 ▲▼ 아래에 광고가 나간 날 수를 밝힘 (지어낸 이름과 숫자)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ranLine } from "../src/adsPages.js";
import { monthBody as google } from "../src/gadsMonth.js";
import { monthBody as meta } from "../src/metaPages.js";

const run = (ran, rested) => ({ days: 30, ran, rested, line: "" });
test("나간 날 수는 많이 쉰 달이 있을 때만", () => {
  assert.match(ranLine({ run: run(12, true), prevMonth: { run: run(30, false) } }), /이번 달 12일, 지난달 30일입니다\. 쉰 날이 있어/);
  assert.match(ranLine({ run: run(30, false), prevMonth: { run: run(9, true) } }), /지난달에 쉰 날이 있어/);
  assert.match(ranLine({ run: run(12, true), prevMonth: {} }), /이번 달 12일입니다/);
  for (const m of [{}, { prevMonth: null }, { run: run(30, false), prevMonth: { run: run(30, false) } }]) assert.equal(ranLine(m), "");
  assert.doesNotMatch(ranLine({ run: { ran: "<b>", rested: true } }), /<b>/);
});

test("구글 · 메타 보고서 화면에 보이고, 옛 보고서는 그대로", () => {
  const base = { month: "2026-11", mode: "profit", basis: "purchase", period: { since: "2026-11-01", until: "2026-11-30", days: 30 }, settings: {}, totals: { cost: 90000, clk: 90, sales: 0, conv: 0, leads: 0 },
    daily: [], good: [], weak: [], next: [], summary: ["요약"] }, prev = { month: "2026-10", days: 31, cost: 310000, clk: 300 };
  for (const [draw, acct] of [[google, { customer_id: "1234567890", name: "가상몰" }], [meta, { account_id: "777777", name: "가상몰" }]]) {
    assert.match(draw(acct, { ...base, run: run(9, true), prevMonth: { ...prev, run: run(31, false) } }, [], "11월"), /광고가 나간 날은 이번 달 9일, 지난달 31일/);
    assert.doesNotMatch(draw(acct, { ...base, prevMonth: prev }, [], "11월"), /광고가 나간 날은/);
  }
});
