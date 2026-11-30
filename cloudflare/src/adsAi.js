// 광고 리포트 대시보드의 "궁금한 걸 물어보세요" — 고객사가 자기 리포트에 대해 묻는다.
//
// 이 저장소는 외부 의존성이 0개라 SDK 대신 HTTP 로 Messages API 를 직접 부른다.
// 리포트 숫자만 근거로 짧고 쉬운 한국어로 답하게 하고, 광고 계정을 바꾸지 않는다(추천만).
// 열쇠(ANTHROPIC_API_KEY)는 워커 Secret 또는 운영사 콘솔에서 붙여넣은 값(keys.js). 없으면 칸 자체를 감춘다.
import { cap } from "./util.js";

export const ASK_MAX_CHARS = 300;
export const ASK_PER_DAY = 20;
const API = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-opus-5-5";
const SYSTEM = [
  "너는 유어팀 광고 분석 도우미다. 사장님(광고주)이 자기 광고 리포트에 대해 묻는다.",
  "아래 리포트 데이터 안의 숫자만 근거로 답한다. 데이터에 없으면 모른다고 말하고 추측하지 않는다.",
  "광고 계정을 직접 바꾸지 않는다. 할 일은 추천으로만 말하고, 바꾸는 건 사장님이나 담당자가 한다.",
  "짧고 쉬운 한국어로 답한다. 전문 용어는 처음 쓸 때 풀어 쓴다. 다섯 문장 안팎.",
].join("\n");

export const askEnabled = (env) => !!String((env && env.ANTHROPIC_API_KEY) || "").trim();

// 모델에 보낼 리포트 요약 — 큰 목록은 광고비 상위 50개로 줄인다
export const CONTEXT_MAX_CHARS = 100_000;
export function compactContext(report, coupang, monthly) {
  const top = (list, n = 50) => (Array.isArray(list) ? list.slice().sort((a, b) => (Number(b && b.cost) || 0) - (Number(a && a.cost) || 0)).slice(0, n) : undefined);
  const out = {};
  if (report) {
    const r = { ...report };
    delete r.diagnostics;
    r.items = top(r.items);
    r.shoppingProducts = top(r.shoppingProducts);
    r.adCopy = Array.isArray(r.adCopy) ? r.adCopy.slice(0, 10) : undefined;
    out.naver = r;
  }
  if (coupang) out.coupang = { period: coupang.period, settings: coupang.settings, totals: coupang.totals, summary: coupang.summary, byVerdict: coupang.byVerdict,
    campaigns: top(coupang.campaigns, 20), products: top(coupang.products, 30), keywords: top(coupang.keywords, 50) };
  if (monthly) out.monthly = { month: monthly.month, totals: monthly.totals, prevMonth: monthly.prevMonth, summary: monthly.summary };
  // 질문 1번에 보내는 양을 제한 (비용 상한) — 넘치면 큰 목록부터 줄임
  let text = JSON.stringify(out);
  for (const cut of [() => { if (out.coupang) { out.coupang.keywords = top(out.coupang.keywords, 10); out.coupang.products = top(out.coupang.products, 10); } },
                     () => { if (out.naver) out.naver.items = top(out.naver.items, 20); },
                     () => { delete out.coupang; }, () => { delete out.monthly; }]) {
    if (text.length <= CONTEXT_MAX_CHARS) break;
    cut();
    text = JSON.stringify(out);
  }
  return text.length <= CONTEXT_MAX_CHARS ? text : text.slice(0, CONTEXT_MAX_CHARS);
}

export async function askClaude(env, question, context, { fetchImpl = fetch, timeoutMs = 60000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(API, {
      method: "POST", signal: ctl.signal,
      headers: { "x-api-key": String(env.ANTHROPIC_API_KEY).trim(), "anthropic-version": "2023-06-01",
        "anthropic-beta": "server-side-fallback-2026-07-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL, max_tokens: 2000, output_config: { effort: "low" }, fallbacks: "default", system: SYSTEM,
        messages: [{ role: "user", content: `${context}\n\n질문: ${cap(String(question), ASK_MAX_CHARS)}` }],
      }),
    });
    if (!res.ok) {
      console.error("ads ask: api status", res.status); // 질문 · 리포트 내용은 로그에 남기지 않는다
      return { error: res.status === 429 || res.status === 529 ? "지금 질문이 많습니다. 잠시 뒤 다시 물어봐 주세요." : "지금은 답을 드릴 수 없습니다. 잠시 뒤 다시 해 주세요." };
    }
    const j = await res.json();
    if (j.stop_reason === "refusal") return { error: "이 질문에는 답을 드릴 수 없습니다. 광고 성과에 대해 다시 물어봐 주세요." };
    const text = (Array.isArray(j.content) ? j.content : []).filter((b) => b && b.type === "text").map((b) => b.text).join("\n").trim();
    return text ? { answer: cap(text, 4000) } : { error: "답을 만들지 못했습니다. 다시 물어봐 주세요." };
  } catch (e) {
    return { error: e && e.name === "AbortError" ? "답이 너무 오래 걸립니다. 질문을 짧게 줄여 다시 해 주세요." : "지금은 답을 드릴 수 없습니다. 잠시 뒤 다시 해 주세요." };
  } finally {
    clearTimeout(timer);
  }
}
