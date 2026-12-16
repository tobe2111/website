// 광고 콘솔 왼쪽 메뉴: 네이버 · 구글 · 메타 · 구매 추적 · 모든 매체를 한 메뉴로.
// 화면마다 따로 적어 두면 한 곳에만 새 메뉴가 생겨 길을 잃는다(실제로 그랬음). 그래서 여기 한 곳에만 둔다.
const ITEMS = [
  ["channels", "/super/channels", "모든 매체 한눈에"],
  ["naver", "/super/ads", "네이버 광고"],
  ["gads", "/super/gads", "구글 광고"],
  ["meta", "/super/meta", "메타 광고"],
  ["track", "/super/track", "구매 추적 점검"],
];
const ON = ' class="on" aria-current="page"';
// 도구: 광고 말고 운영사가 매일 여는 화면. 왼쪽 메뉴 맨 아래 한 묶음.
const TOOLS = [["chat", "/super/chat", "챗봇 상담함"], ["powerlink", "/super/powerlink", "파워링크 광고주"]];
export const toolLinks = (on = "") => `<span class="side-sep" aria-hidden="true"></span><span class="side-label">도구</span>
  ${TOOLS.map(([k, href, label]) => `<a href="${href}"${k === on ? ON : ""}>${label}</a>`).join("")}`;

export function adsSide(on) {
  const items = ITEMS.map(([k, href, label]) => `<a href="${href}"${k === on ? ON : ""}>${label}</a>`).join("\n  ");
  return `<aside class="console-side"><nav>
  <a href="/super#s-home">고객사</a><a href="/super#s-sales">영업</a><a href="/super#s-money">알림톡·정산</a><a href="/super#s-settings">설정·보안</a>
  <span class="side-sep" aria-hidden="true"></span>
  <span class="side-label">광고</span>
  ${items}
  ${toolLinks(on)}
  <a href="/ads/tool" class="side-ext" target="_blank" rel="noopener">무료 분석 도구 ↗</a>
  <a href="/ads" class="side-ext" target="_blank" rel="noopener">서비스 소개 ↗</a></nav></aside>`;
}

// 준비 순서: 매체마다 '무엇이 끝났고 다음에 무엇을 하면 되는지'를 같은 모양으로 (빨간 경고 문단 대신).
// steps: [[끝났나, 제목, 할 일 한 줄(HTML 허용, 부르는 쪽이 이스케이프)], ...]. 다 끝나면 빈 문자열.
export function prepList(steps) {
  const done = steps.filter((x) => x[0]).length;
  if (done === steps.length) return "";
  const next = steps.findIndex((x) => !x[0]);
  return `<ol class="ads-prep">${steps.map(([ok, t, how], i) => `<li class="${ok ? "is-done" : i === next ? "is-next" : ""}"><span class="ads-prep-n" aria-hidden="true">${ok ? "✓" : i + 1}</span>
      <div><b>${t}</b>${ok ? ` <span class="ads-muted ads-small">끝남</span>` : `<span class="ads-small ads-muted">${how}</span>`}</div></li>`).join("")}</ol>`;
}
export const prepBadge = (steps) => { const d = steps.filter((x) => x[0]).length;
  return d === steps.length ? `<span class="badge badge-ok">준비 끝</span>` : `<span class="badge badge-wait">준비 ${d}/${steps.length}</span>`; };
