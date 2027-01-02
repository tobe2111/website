// 적용 효과: 상담 신청 광고는 신청 수로 보이고, 이익 금액은 마진율과 신청 1건 가치를 아는 곳에만 적음 (모두 지어낸 숫자)
// 실행: node --experimental-sqlite --test cloudflare/test/metaeffect.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as M from "../src/metaAds.js";
import { effectsBlock } from "../src/metaPages.js";

const eff = (more = {}) => ({ actionId: 1, kind: "budget", level: "adset", name: "가상 세트", from: 40000, to: 44000, doneAt: "2026-07-01T00:00:00Z", days: 8, before: { cost: 300000, sales: 1200000, clk: 400, leads: 20 }, after: { cost: 330000, sales: 1560000, clk: 430, leads: 26 }, gain: 111000, verdict: "좋아짐", ...more });
const rep = (effects, more = {}) => ({ mode: "profit", generatedAt: new Date().toISOString(), period: { days: 28 }, totals: { cost: 600000, clk: 900 }, plan: [], ads: [], effects, effectsSummary: { measured: effects.length, better: effects.length, worse: 0, profitGain: 111000 }, ...more });
const acct = { account_id: "1260001", name: "가상 상담소", margin: 40, margin_confirmed: 1 };

test("상담 신청 광고는 매출 대신 신청 수", () => {
  const l = effectsBlock(acct, rep([eff({ lead: true })], { leads: { count: 50, valueSource: "manual" } }));
  assert.match(l, /20건 → 26건/); assert.match(l, /<th>상담 신청 전 → 후/); assert.match(l, /\+111,000원/); assert.doesNotMatch(l, /1,200,000/);
  assert.match(effectsBlock(acct, rep([eff({ days: 9, halted: 5 })])), /앞뒤 9일씩 · 쉰 5일 빼고/); assert.doesNotMatch(effectsBlock(acct, rep([eff()])), /쉰 /);
  const s = effectsBlock(acct, rep([eff()])); assert.match(s, /1,200,000원 → 1,560,000원/); assert.match(s, /<th>매출 전 → 후/); assert.doesNotMatch(s, /신청/);
  assert.match(effectsBlock(acct, rep([eff(), eff({ lead: true })])), /<th>매출 · 신청 전 → 후/);
});

test("마진율이나 신청 1건 가치를 모르면 이익 금액을 말하지 않음 (화면 · 주간 메일)", async () => {
  const db = makeEnv().DB, mail = async (a, r) => (await M.weeklyMail(db, a, r)).html;
  const lead = (valueSource) => rep([eff({ lead: true })], { leads: { count: 50, cost: 600000, cpl: 12000, valueSource } });
  assert.match(await mail(acct, lead("manual")), /남는 돈이 바꾸기 전보다 <b>111,000원<\/b> 늘었습니다/);
  for (const [a, r] of [[acct, lead("implied")], [{ ...acct, margin_confirmed: 0 }, rep([eff()])]]) {
    const h = await mail(a, r); assert.match(h, /1건이 좋아졌습니다/); assert.doesNotMatch(h, /111,000/); assert.doesNotMatch(effectsBlock(a, r), /111,000/);
  }
  assert.match(await mail({ ...acct, margin_confirmed: 0 }, rep([eff()], { mode: "efficiency" })), /광고비를 바꾸기 전보다 <b>111,000원<\/b> 아꼈습니다/);
});

test("우연일 수 있는 차이는 좋아졌다고 말하지 않고 따로 셈 (화면 · 주간 메일 · 셈)", async () => {
  const db = makeEnv().DB, mail = async (r) => (await M.weeklyMail(db, acct, r)).html;
  const mix = rep([eff({ gain: 90000 }), eff({ actionId: 2, luck: true, gain: 21000 }), eff({ actionId: 3, luck: true, verdict: "나빠짐", gain: -5000 })]);
  assert.deepEqual(M.effectCount(mix), { measured: 3, better: 1, worse: 0, luck: 2, gain: 90000 });
  let h = await mail(mix); assert.match(h, /3건을 바꾸기 전과 비교했더니 <b>1건이 좋아졌습니다<\/b>\. 2건은 차이가 작아/); assert.match(h, /<b>90,000원<\/b> 늘었습니다/);
  h = effectsBlock(acct, mix); assert.match(h, /좋아짐 1건 · 우연일 수 있음 2건 · 실제 이익 \+90,000원/); assert.equal((h.match(/차이가 작아 우연일 수 있음/g) || []).length, 2); assert.match(h, /v-wait">나빠짐\?/);
  const all = rep([eff({ luck: true })]); h = await mail(all);
  assert.match(h, /아직 차이가 작아 좋아졌는지 말하기 이릅니다/); assert.doesNotMatch(h, /좋아졌습니다|늘었습니다/); assert.doesNotMatch(effectsBlock(acct, all), /좋아짐 1건/);
  const old = rep([eff()]); assert.deepEqual(M.effectCount(old), { measured: 1, better: 1, worse: 0, luck: 0, gain: 111000 }, "표시가 없는 리포트는 예전과 같음");
});
