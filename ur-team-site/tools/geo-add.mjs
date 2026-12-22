// AI 답변 기록: 손님처럼 물어본 답(챗GPT · 구글 AI 모드)에 유어팀이 나오는지 tools/geo-watch.json 에 날짜별로 쌓는다.
// 쓰는 법: node tools/geo-add.mjs            → 물어볼 질문을 그대로 붙여 넣을 수 있는 calls 로 보여 준다
//          node tools/geo-add.mjs <결과.json> [YYYY-MM-DD]   → 결과를 적는다(calls 와 같은 순서여야 함)
import { readFileSync, writeFileSync } from "node:fs";
const F = new URL("./geo-watch.json", import.meta.url);
const W = JSON.parse(readFileSync(F, "utf8"));
const ENG = { gpt: ["answers/chatgpt", { country: "KR" }], ai: ["answers/ai-mode", { gl: "KR", hl: "ko" }] };
const calls = W.questions.flatMap(q => Object.keys(ENG).map(e => ({ q, e })));
const [, , file, date = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)] = process.argv;
if (!file) {
  console.log(JSON.stringify(calls.map(({ q, e }) => ({ provider: "cloro", capability: ENG[e][0], options: { prompt: q.ask, ...ENG[e][1] } }))));
} else {
  const got = JSON.parse(readFileSync(file, "utf8")).data.alexandria, day = (W.history[date] ||= {});
  calls.forEach(({ q, e }, i) => {
    const r = got[i]?.data?.result;
    if (!r) return console.log("못 읽음:", q.id, e); // 못 읽은 것은 '안 나옴'으로 적지 않는다
    const at = (r.sources || []).findIndex(s => /(^|\/\/|\.)ur-team\.com/.test(s.url || ""));
    // 추천: 답 글에 이름이 나옴 · 출처: 근거 목록에만 있음 · 없음
    day[`${q.id}:${e}`] = /유어팀|ur-team/i.test(r.text || "") ? "추천" : at >= 0 ? "출처" : "없음";
  });
  writeFileSync(F, JSON.stringify(W, null, 1) + "\n");
  for (const [k, v] of Object.entries(day)) console.log(k, v);
}
