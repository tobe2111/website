// 운영사 콘솔 왼쪽 메뉴: 모든 콘솔 화면이 이 한 벌을 쓴다. 화면마다 따로 적어 두면 한 곳에만 새 메뉴가 생겨 길을 잃는다(실제로 그랬음).
// 큰 메뉴 다섯(오늘 · 고객사 · 광고 · 상담 · 키와 연결)과 나머지 묶음. 폰에서는 큰 메뉴가 화면 아래 줄로 선다(console.css).
import { esc } from "./util.js";

const ICONS = {
  "house": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" /> <path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />",
  "building-2": "<path d=\"M10 12h4\" /> <path d=\"M10 8h4\" /> <path d=\"M14 21v-3a2 2 0 0 0-4 0v3\" /> <path d=\"M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2\" /> <path d=\"M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16\" />",
  "chart-column": "<path d=\"M3 3v16a2 2 0 0 0 2 2h16\" /> <path d=\"M18 17V9\" /> <path d=\"M13 17V5\" /> <path d=\"M8 17v-3\" />",
  "messages-square": "<path d=\"M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\" /> <path d=\"M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1\" />",
  "key-round": "<path d=\"M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z\" /> <circle cx=\"16.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\" />",
  "search": "<path d=\"m21 21-4.34-4.34\" /> <circle cx=\"11\" cy=\"11\" r=\"8\" />",
  "circle-check": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m16 9-5.5 5.5L8 12\" />",
  "circle-alert": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <line x1=\"12\" x2=\"12\" y1=\"8\" y2=\"12\" /> <line x1=\"12\" x2=\"12.01\" y1=\"16\" y2=\"16\" />",
  "triangle-alert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\" /> <path d=\"M12 9v4\" /> <path d=\"M12 17h.01\" />",
  "chevron-right": "<path d=\"m9 18 6-6-6-6\" />",
  "battery-low": "<path d=\"M22 14v-4\" /> <path d=\"M6 14v-4\" /> <rect x=\"2\" y=\"6\" width=\"16\" height=\"12\" rx=\"2\" />",
  "handshake": "<path d=\"m11 17 2 2a1 1 0 1 0 3-3\" /> <path d=\"m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4\" /> <path d=\"m21 3 1 11h-2\" /> <path d=\"M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3\" /> <path d=\"M3 4h8\" />",
  "wallet": "<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\" /> <path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\" />",
  "unplug": "<path d=\"m19 5 3-3\" /> <path d=\"m2 22 3-3\" /> <path d=\"M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z\" /> <path d=\"M7.5 13.5 10 11\" /> <path d=\"M10.5 16.5 13 14\" /> <path d=\"m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z\" />",
  "arrow-right": "<path d=\"M5 12h14\" /> <path d=\"m12 5 7 7-7 7\" />",
  "check": "<path d=\"M20 6 9 17l-5-5\" />",
  "external-link": "<path d=\"M15 3h6v6\" /> <path d=\"M10 14 21 3\" /> <path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />",
  "trending-down": "<path d=\"M16 17h6v-6\" /> <path d=\"m22 17-8.5-8.5-5 5L2 7\" />",
  "undo-2": "<path d=\"M9 14 4 9l5-5\" /> <path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11\" />",
  "list-checks": "<path d=\"M13 5h8\" /> <path d=\"M13 12h8\" /> <path d=\"M13 19h8\" /> <path d=\"m3 17 2 2 4-4\" /> <path d=\"m3 7 2 2 4-4\" />",
  "clock-3": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M12 6v6h4\" />",
  "circle-user": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <circle cx=\"12\" cy=\"10\" r=\"3\" /> <path d=\"M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662\" />"
};
export const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

// [이름, 주소, 글자, 아이콘]. tab 이 있으면 운영사 첫 화면(/super)의 묶음이다.
const MAIN = [
  ["today", "today", "오늘", "house"],
  ["home", "home", "고객사", "building-2"],
  ["channels", "", "광고", "chart-column", "/super/channels"],
  ["chat", "", "상담", "messages-square", "/super/chat"],
  ["keys", "keys", "키와 연결", "key-round"],
];
const ADS = [
  ["channels", "/super/channels", "모든 매체 한눈에"],
  ["naver", "/super/ads", "네이버 광고"],
  ["gads", "/super/gads", "구글 광고"],
  ["meta", "/super/meta", "메타 광고"],
  ["track", "/super/track", "구매 추적 점검"],
];
const MORE = [
  ["sales", "sales", "영업"],
  ["money", "money", "알림톡·정산"],
  ["powerlink", "", "파워링크 광고주", "/super/powerlink"],
  ["settings", "settings", "설정·보안"],
];
const ON = ' class="on" aria-current="page"';
const badge = (n) => (n ? `<span class="side-badge">${esc(String(n))}</span>` : "");

// on: 지금 화면. here: 운영사 첫 화면이면 true (주소를 바꾸지 않고 묶음만 바꾼다). badges: { sales: 2, … }
export function consoleSide(on = "", { here = false, badges = {} } = {}) {
  const at = (k, tab, href) => (tab ? `href="${here ? "" : "/super"}#s-${tab}"${here ? ` data-tab="${tab}"` : ""}` : `href="${href}"`) + (!here && k === on ? ON : "");
  const inAds = ADS.some(([k]) => k === on);
  return `<aside class="console-side"><nav${here ? ` id="superNav"` : ""} aria-label="콘솔 메뉴">
  <a class="nx-logo" href="/super${here ? "#s-today" : ""}"${here ? ` data-goto="today"` : ""}><img src="/img/urteam-logo.png" width="83" height="20" alt="유어팀 운영사 콘솔" /></a>
  <button type="button" class="nx-find" data-find hidden>${icon("search", 16)}<span>빠른 찾기</span><kbd>/</kbd></button>
  <div class="nx-main">${MAIN.map(([k, tab, label, ic, href]) => `<a ${k === "channels" && inAds ? `href="${href}" class="on"${on === k ? ` aria-current="page"` : ""}` : at(k, tab, href)}>${icon(ic)}<span>${label}</span>${badge(badges[k])}</a>`).join("")}</div>
  <div class="nx-more">
  <span class="side-label">광고 매체</span>
  ${ADS.map(([k, href, label]) => `<a href="${href}"${k === on ? ON : ""}>${label}</a>`).join("\n  ")}
  <span class="side-sep" aria-hidden="true"></span><span class="side-label">더 보기</span>
  ${MORE.map(([k, tab, label, href]) => `<a ${at(k, tab, href)}>${label}${badge(badges[k])}</a>`).join("\n  ")}
  <a href="/ads/tool" class="side-ext" target="_blank" rel="noopener">무료 분석 도구 ↗</a>
  <a href="/ads" class="side-ext" target="_blank" rel="noopener">서비스 소개 ↗</a>
  </div>
  <div class="nx-foot"><a href="/account">${icon("circle-user", 18)}<span>내 계정</span></a><a href="/" target="_blank" rel="noopener">랜딩페이지 ↗</a>
    <form method="post" action="/logout"><button class="nx-out">로그아웃</button></form></div></nav></aside>`;
}
export const adsSide = (on) => consoleSide(on);

// 메타 캠페인 화면만 쓰는 예전 메뉴. 메타 앱 검수 영상을 찍는 동안 그 화면의 모습을 바꾸지 않기 위해 남겨 둔다.
// 검수가 끝나면 이 함수와 metaPages.js 의 classic 표시를 함께 지우면 된다.
export function classicSide(on) {
  const link = ([k, href, label]) => `<a href="${href}"${k === on ? ON : ""}>${label}</a>`;
  return `<aside class="console-side"><nav>
  <a href="/super#s-home">고객사</a><a href="/super#s-sales">영업</a><a href="/super#s-money">알림톡·정산</a><a href="/super#s-settings">설정·보안</a>
  <span class="side-sep" aria-hidden="true"></span>
  <span class="side-label">광고</span>
  ${ADS.map(link).join("\n  ")}
  <span class="side-sep" aria-hidden="true"></span><span class="side-label">도구</span>
  ${[["chat", "/super/chat", "챗봇 상담함"], ["powerlink", "/super/powerlink", "파워링크 광고주"]].map(link).join("")}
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
