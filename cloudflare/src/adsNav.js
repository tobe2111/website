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

export function adsSide(on) {
  const items = ITEMS.map(([k, href, label]) => `<a href="${href}"${k === on ? ON : ""}>${label}</a>`).join("\n  ");
  return `<aside class="console-side"><nav>
  <a href="/super#s-home">고객사</a><a href="/super#s-sales">영업</a><a href="/super#s-money">알림톡·정산</a><a href="/super#s-settings">설정·보안</a>
  <span class="side-sep" aria-hidden="true"></span>
  <span class="side-label">광고</span>
  ${items}
  <a href="/ads/tool" class="side-ext" target="_blank" rel="noopener">무료 분석 도구 ↗</a>
  <a href="/ads" class="side-ext" target="_blank" rel="noopener">서비스 소개 ↗</a></nav></aside>`;
}
