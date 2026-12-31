// 운영사 콘솔 고객 카드의 윗부분: '지금 할 일'과 '운영 상태'.
// 예전엔 상태 배지 · 점검 기록 · 설정이 한 줄로 이어져, 무엇부터 해야 하는지 보이지 않았음 (12-31)
import { esc } from "./util.js";

const SAY = {
  restplan: (r) => [r.title, r.why.join(" ")],
  stopped: (r) => [`광고가 ${r.label.replace(/\D/g, "")}일째 나가지 않습니다`, "충전금(비즈머니) · 광고 심사 · 꺼 둔 캠페인을 확인해 주세요. 일부러 쉬는 것이면 그대로 두면 됩니다."],
  alerts: (r) => [`이상 신호가 ${r.label.replace(/\D/g, "")}건 있습니다`, "무엇인지는 리포트 맨 위에 적혀 있습니다."],
  loss: () => ["광고비가 남는 돈보다 많습니다", "리포트의 '지금 할 일'을 위에서부터 해 주세요."],
  stale: () => ["리포트가 이틀 넘게 새로 나오지 않았습니다", "아래 '지금 다시 분석'을 눌러 보세요. 그래도 그대로면 네이버 키를 확인해 주세요."],
  churn: (r) => ["고객이 떠날 수 있는 신호가 있습니다", r.why.join(" · ")],
  notrack: () => ["광고로 온 손님이 샀는지 셀 수 없습니다", "'관리' 탭의 '문의 추적'에서 코드를 붙이면 셀 수 있습니다."],
};
const STEP = {
  key: ["네이버 키가 필요합니다", "고객 링크를 보내면 고객이 직접 넣을 수 있습니다. 직접 넣어도 됩니다."],
  margin: ["마진율을 아직 모릅니다", "팔았을 때 남는 비율입니다. 자동 운영을 켜려면 필요합니다. 모르면 '마진율을 몰라요'에 체크하세요."],
  on: ["AI 관리가 꺼져 있습니다", "켜면 매일 아침 이 고객 광고를 분석합니다."],
  email: ["받을 메일이 비어 있습니다", "메일 발송이 켜져 있는데 보낼 주소가 없습니다."],
  report: ["첫 리포트를 기다립니다", "다음 아침에 만들어집니다. 지금 보려면 아래 '지금 다시 분석'을 누르세요."],
  track: ["전환 추적을 확인해 주세요", "광고로 온 손님이 문의 · 구매했는지 세지 못하고 있습니다."],
};
const SEC = { key: ["fine", "설정에서 넣기"], margin: ["basic", "설정에서 넣기"], email: ["basic", "설정에서 넣기"], track: ["lead", "추적 설정 보기"], notrack: ["lead", "추적 설정 보기"] };

// 할 일: 문제(위험 신호) 먼저, 그다음 준비 단계 하나. 같은 말이 두 번 나오지 않게 추적은 한 번만
export function cardTodos(risks, steps) {
  // 광고가 멈췄으면 광고비가 준 것은 같은 이야기라 한 번만
  // 다시 켜기로 한 날이면 '멈춤'도 같은 이야기
  if (risks.some((r) => r.key === "restplan")) risks = risks.filter((r) => r.key !== "stopped");
  const stopped = risks.some((r) => r.key === "stopped");
  const list = risks.map((r) => (r.key === "churn" && stopped ? { ...r, why: (r.why || []).filter((x) => !/광고비가 이전/.test(x)) } : r)).filter((r) => r.key !== "churn" || (r.why || []).length);
  const out = list.sort((a, b) => b.w - a.w).map((r) => {
    const s = SAY[r.key] ? SAY[r.key](r) : [r.label, (r.why || []).join(" · ")];
    return { key: r.key, tone: r.w >= 4 ? "bad" : "warn", title: s[0], how: s[1] };
  });
  const next = steps.find((s) => !s.ok && s.key !== "auto" && !(s.key === "track" && out.some((x) => x.key === "notrack")));
  if (next) { const s = STEP[next.key] || [next.label, next.how]; out.push({ key: next.key, tone: "todo", title: s[0], how: s[1] }); }
  return out;
}
export const secButton = (key) => (SEC[key] ? `<button type="button" class="btn btn-ghost btn-xs" data-open-sec="${SEC[key][0]}">${SEC[key][1]}</button>` : "");

// 설명은 맨 위 하나에만. 나머지는 제목만 보이고, 누르면 설명이 펴짐 (한꺼번에 다 적으면 무엇이 먼저인지 안 보임)
export function todoBox(todos, acts = {}) {
  if (!todos.length) return '<p class="cc-none">지금은 할 일이 없습니다.</p>';
  const act = (t) => acts[t.key] || secButton(t.key), [t, ...rest] = todos;
  return `<section class="cc-first is-${t.tone}"><b>${esc(t.title)}</b>${t.how ? `<p>${esc(t.how)}</p>` : ""}${act(t)}</section>
    ${rest.map((x) => `<details class="cc-more is-${x.tone}"><summary>${esc(x.title)}</summary><p>${esc(x.how || "")}</p>${act(x)}</details>`).join("")}`;
}
// 켜짐 · 꺼짐 한 줄
export function stateBox(rows) {
  return `<div class="cc-state">${rows.map(([name, on]) => `<span class="cc-onoff${on ? " is-on" : ""}">${esc(name)} ${on ? "켜짐" : "꺼짐"}</span>`).join("")}<button type="button" class="cc-link" data-open-sec="run">바꾸기</button></div>`;
}
// 목록에서 접힌 한 줄: 가장 급한 일 하나와 나머지 개수
export function nextLine(todos, auto) {
  const t = todos[0];
  return `<span class="cc-next is-${t ? t.tone : "ok"}">${auto ? '<i class="cc-onoff is-on">자동 운영</i>' : ""}<span>${t ? esc(t.title) : "할 일 없음"}${todos.length > 1 ? ` <em>외 ${todos.length - 1}</em>` : ""}</span></span>`;
}
