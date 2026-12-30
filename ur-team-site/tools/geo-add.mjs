// AI 답변 기록: 손님처럼 물어본 답(챗GPT · 구글 AI 모드 · 제미나이 · 메타 AI)에 유어팀이 나오는지 tools/geo-watch.json 에 날짜별로 쌓는다.
// 쓰는 법: node tools/geo-add.mjs            → 물어볼 질문을 그대로 붙여 넣을 수 있는 calls 로 보여 준다
//          node tools/geo-add.mjs <결과.json> [YYYY-MM-DD]   → 결과를 적는다(calls 와 같은 순서여야 함)
//          GEO_ENG=gemini,meta GEO_ASK=8 처럼 AI 와 질문 수를 고른다(질문은 가장 오래전에 잰 것부터). 두 번 모두 같은 값으로 부른다
//          클로드 · 그록 · 퍼플렉시티 · 코파일럿(한국 지원 안 됨, bing 이라고 적으면 메타 AI 로 잰다)은 재는 도구가 없어 손으로 물어보고 docs/SEO-GEO-매일-개선.md 의 순서를 따른다
import { readFileSync, writeFileSync } from "node:fs";
const F = new URL("./geo-watch.json", import.meta.url);
const W = JSON.parse(readFileSync(F, "utf8"));
const ENG = { gpt: ["answers/chatgpt", { country: "KR" }], ai: ["answers/ai-mode", { gl: "KR", hl: "ko" }], gemini: ["answers/gemini", { country: "KR" }], meta: ["answers/meta-ai", { country: "KR" }] };
const pick = (process.env.GEO_ENG || "gpt,ai").split(",").map(e => e === "bing" ? "meta" : e).filter(e => ENG[e]);
const last = q => Object.keys(W.history).filter(d => pick.some(e => W.history[d][`${q.id}:${e}`])).sort().pop() || ""; // 이 AI 로 마지막에 잰 날
const asks = W.questions.map((q, i) => [last(q), i, q]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]).map(x => x[2]).slice(0, +process.env.GEO_ASK || W.questions.length);
const calls = asks.flatMap(q => pick.map(e => ({ q, e })));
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
