// 고객 리포트 그래프: 뜻 없는 0 은 그리지 않는다 (public/js/ads-chart.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../public/js/ads-chart.js", import.meta.url), "utf8");
const win = {}; new Function("window", src)(win);

test("광고비가 어디로 가나: 0원인 칸은 목록에 넣지 않음", () => {
  const el = {};
  win.AdsChart.donut(el, [{ label: "올리기", value: 0, color: "#111" }, { label: "유지", value: 70, color: "#222" }, { label: "낮추기", value: 30, color: "#333" }]);
  assert.match(el.innerHTML, /유지<b>70% · /); assert.match(el.innerHTML, /낮추기<b>30% · /); assert.doesNotMatch(el.innerHTML, /올리기|0% · 0원<\/b><\/li><li><i[^>]*><\/i>올리기/);
  win.AdsChart.donut(el, [{ label: "유지", value: 0, color: "#222" }]);
  assert.match(el.innerHTML, /광고비 자료가 없습니다/);
});
