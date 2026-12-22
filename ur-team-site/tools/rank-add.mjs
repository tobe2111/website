// 구글 순위 기록: 주간 점검에서 받은 검색 결과(JSON)를 tools/rank-watch.json 에 날짜별로 쌓고, 지난번과 비교한 표를 보여 준다.
// 쓰는 법: node tools/rank-add.mjs <결과.json> [YYYY-MM-DD]   (결과 = dataforseo serp/google-organic 여러 개, depth 100)
import { readFileSync, writeFileSync } from "node:fs";
const F = new URL("./rank-watch.json", import.meta.url);
const W = JSON.parse(readFileSync(F, "utf8"));
const [, , file, date = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)] = process.argv;
if (file) {
  const now = (W.history[date] ||= {});
  for (const c of JSON.parse(readFileSync(file, "utf8")).data.alexandria) {
    const t = c.data?.tasks?.[0], r = t?.result?.[0];
    if (!r) { console.log("못 읽음:", c.error?.code || t?.status_message || "?"); continue; } // 못 읽은 것은 '순위 없음'으로 적지 않는다
    const me = (r.items || []).find(i => i.type === "organic" && /(^|\.)ur-team\.com$/.test((i.domain || "").replace(/^www\./, "")));
    now[r.keyword] = me ? [me.rank_group, /^https:\/\/ur-team\.com/.test(me.url) ? new URL(me.url).pathname : ""] : [0, ""];
  }
  writeFileSync(F, JSON.stringify(W, null, 1).replace(/\[\n\s+(\d+),\n\s+("[^"]*")\n\s+\]/g, "[$1, $2]") + "\n");
}
const days = Object.keys(W.history).sort(), cur = W.history[days.at(-1)] || {}, prev = {};
for (const d of days.slice(0, -1)) Object.assign(prev, W.history[d]); // 검색어마다 가장 최근에 잰 값과 비교(그날 일부만 쟀어도 비교가 됨)
const say = v => !v ? "-" : v[0] ? v[0] + "위" : "100위 밖";
console.log(`순위 ${days.at(-1)} (지난번 ${days.at(-2) || "없음"})`);
for (const t of W.targets) {
  const c = cur[t.kw], p = prev[t.kw], wrong = c?.[1] && c[1] !== t.url ? ` · 다른 페이지가 나옴 ${c[1]}` : "";
  const drop = c && p && (p[0] || 101) + 5 <= (c[0] || 101) ? " · 떨어짐" : "";
  console.log(`${t.kw} | ${say(p)} → ${say(c)} | ${t.url}${wrong}${drop}`);
}
const v = W.targets.map(t => cur[t.kw]?.[0]).filter(x => x !== undefined);
console.log(`한 자리 ${v.filter(x => x > 0 && x < 10).length}개 · 10~30위 ${v.filter(x => x >= 10 && x <= 30).length}개 · 잰 것 ${v.length}개`);
