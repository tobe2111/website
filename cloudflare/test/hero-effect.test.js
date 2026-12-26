// 리포트 맨 위의 '모두 하면 한 달 …' 은 메일 제목(revate mailer.HEAD_SHARE)과 같은 기준이어야 한다. 화면에 그려지는 것은 실제 브라우저로 따로 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../public/js/ads-report.js", import.meta.url), "utf8");
const from = src.indexOf("var planTotal = "), to = src.indexOf("var todoPanel", from);
const calc = new Function("plan", "t", "days", "EFF", "NOMARGIN", "HALT", "SMALL", "n", src.slice(from, to) + "return { BIG: BIG, CUT: CUT, RISK: RISK, cutSales: cutSales };");
const run = (plan, t, o = {}) => calc(plan, t, 30, !!o.eff, !!o.nomargin, o.halt || 0, 10000, (v) => Number(v) || 0);

test("작은 효과는 내세우지 않고, 아끼는 것뿐이면 '+' 로 말하지 않는다", () => {
  assert.equal(run([{ saveDay: 500 }], { cost: 600000 }, { eff: 1 }).BIG, false);      // 1만 5천 원 / 60만 원
  assert.equal(run([{ saveDay: 1000 }], { cost: 600000 }, { eff: 1 }).BIG, true);
  assert.equal(run([{ saveDay: 1000 }], { cost: 600000 }, { halt: 5 }).BIG, false);
  assert.equal(run([{ saveDay: 1000 }], { cost: 600000 }, { eff: 1 }).CUT, true);
  assert.equal(run([{ gainDay: 1000 }], { cost: 600000 }).CUT, false);
});
test("매출을 많이 내는 광고를 낮추라고 할 때는 매출도 줄 수 있다고 말한다", () => {
  const r = run([{ saveDay: 5000, salesDay: 10000 }], { cost: 600000, sales: 600000 }, { nomargin: 1 });
  assert.equal(r.RISK, true); assert.equal(Math.round(r.cutSales * 100), 50);
  assert.equal(run([{ saveDay: 5000, salesDay: 1000 }], { cost: 600000, sales: 600000 }, { nomargin: 1 }).RISK, false);
  assert.equal(run([{ saveDay: 5000 }], { cost: 600000, sales: 0 }, { eff: 1 }).RISK, false);
});
