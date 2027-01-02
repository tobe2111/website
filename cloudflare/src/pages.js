// 공개/인증 페이지 핸들러 (async). ctx = { env, db, assoc, base, user, url, query, csrf, params }
import { consoleSide as superMenu } from "./adsNav.js";
import { connections, todayTab, keysTab } from "./consoleHome.js";
import * as D from "./db.js";
import { esc, cap, clip, openBadge, openNow, hoursLine, shortAddr, fmtBytes, kstStamp, kstDate, prettyPath, prettyDomain, safeNext, parseCookies, decomposeHours, orgShortName } from "./util.js";
import { parseMemberRoster, markExisting, guessPrefix, describeColumns, IMPORT_MAX, mapCategory } from "./roster.js";
import { STORED_KEYS, storedKeyHint } from "./keys.js";
import { layout, flash, statusBadge, pager, mediaUrl, STOREFRONT_SVG, ORIGIN, assetUrl, brandLogo } from "./render.js";
import { kakaoReady } from "./kakao.js";
// 카카오 말풍선 -- 공식 로고 파일을 재배포하지 않고 같은 모양의 도형만 그린다.
const KAKAO_MARK = `<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3C6.9 3 2.8 6.2 2.8 10.2c0 2.6 1.7 4.8 4.3 6.1l-1 3.6c-.1.3.2.6.5.4l4.3-2.8c.4 0 .7.1 1.1.1 5.1 0 9.2-3.2 9.2-7.4S17.1 3 12 3z"/></svg>`;
import { verifyInviteToken, verifyPhotoToken, verifyVoteToken, makeVoteToken, makeRosterVoteToken, verifyRosterVoteToken, SALES_STAGES, otpRequired, selfSignupOn, MAX_SLOTS, BULK_MAX, BULK_CHUNK, docOf, isPlaceholderEmail, importMemberRows, autoLinkChunk, farFromStreet, unlinkFar, photoChunk, makePhotoToken, mapKeys, MAP_CHUNK, PHOTO_CHUNK } from "./api.js"; // 초대 링크 검증 (api ↔ pages 순환 없음: api 는 pages 를 임포트하지 않음)
import { html, notFoundResponse, back, redirect } from "./http.js";
import { deals as urdealDeals, urdealProductUrl, urdealSellerUrl, sellerPhotos, urdealBase, urdealSignupUrl, urdealSellerLoginUrl } from "./urdeal.js";
import { placeSourceOf } from "./placePhoto.js";
import * as storage from "./storage.js";
import { NEAR_KM } from "./placeMatch.js";
import { countable, countHomeGoal, homeVariantCookie } from "./traffic.js";
import { galleryItem } from "./media-render.js";
import { priceOf, costOf, jeonToWon, notifyEnabled, autoNotifyOn, canAutoSend, templateCodeFor, ALIGO_VARS, hasCfg, TEMPLATE_KEYS, TEMPLATES, billingMode, BILLING_MODES, contractPriceOf, ESIGN_TRIAL_DEFAULT } from "./notify.js";
import { providerLabel } from "./embed.js";
import { docVersion, verifySignature, publicKeyJwk, publicKeyFingerprint, keyStorage, algorithm, verifyChain, verifyAnchor } from "./esign.js";
import { renderPaper, fieldBox, FIELD_KINDS, paginate, pageCount } from "./paper.js";
import { BUILTIN, builtinsFor, builtinById, isBuiltinId, isLibId, normalizeTemplate, extractVars, applyVars, resolveFieldPages } from "./templates.js";
import { libById, libIndex } from "./formsLib.js";
import { buildEvidence } from "./evidence.js";
import { resolveExtToken, makeExtToken, extSignUrl } from "./extsign.js";
import { KEY_PREFIX } from "./apiv1.js";
import { text } from "./http.js";
import { CHAT_TAG } from "./homepageSite.js";
import { parseLayout, renderHome, SECTION_CATALOG, HOME_PRESETS, pressLead, pressRow } from "./homeLayout.js";
import { parseLandingLayout, renderLanding, LANDING_CATALOG, safeSrc } from "./franchise.js";
import { KINDS, KIND_KEYS, PRESETS, PRESET_KEYS, kindOf, kindById, assocTerms, leadLabels, dashTitleOf, AREA_THEMES } from "./kinds.js";
import { bundledBrand } from "./brandAssets.js";
import { turnstileWidget, turnstileScript } from "./turnstile.js";
import { otpauthUri } from "./totp.js";
import { PLANS, PLAN_KEYS, planPrices, planOf } from "./plans.js";
import * as B from "./billing.js";
import { emailEnabled as emailOn } from "./email.js";
import { CRON, CRON_JOBS, cronRunKey } from "./scheduled.js";

const DOC_EVENT_LABEL = { created: "문서 생성", viewed: "계약서 열람", otp_sent: "인증번호 발송", otp_ok: "휴대폰 본인확인", signed: "전자서명 완료", declined: "서명 거절", reminded: "재알림 발송", notified: "알림 발송", edited: "문서 수정", sealed: "직인 날인 (보내는 쪽)", expired: "기한 경과로 마감" };
// 콘솔 v6 아이콘, 레퍼런스의 '자동 입력' 반짝임, '직접 입력' 사람, 완성도 사람들, 확인, 화살표
const SPARK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></svg>';
const PERSON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
const PEOPLE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="3"/><path d="M15.5 14.2c3.3.3 6 2.6 6 5.8"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="14" height="14"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.3 2.3L15.5 10"/></svg>';
const ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>';
const CATEGORIES = ["음식점", "카페·디저트", "생활·서비스", "패션·잡화", "농수축산", "교육·문화", "기타"];
// 업종마다 고정된 색. 레퍼런스(카카오임팩트)의 카드처럼 **본문을 색으로 채우기** 위한 것이다.
//
// 색을 무작위로 돌리지 않고 업종에 묶는 이유: 색이 정보가 되어야 하기 때문이다.
// 같은 업종은 언제 어느 화면에서 봐도 같은 색이라, 손님이 두 번째 방문부터는
// 색만 보고 "저건 카페" 를 안다. 무작위면 색은 그냥 소음이다.
//
// 일곱 색 모두 흰 글자를 얹어 WCAG AA(4.5:1)를 넘는지 재 뒀다, scripts/a11y.mjs 가 매번 다시 잰다.
const NOTICE_CATEGORIES = ["안내", "공지", "소식", "행사", "혜택", "긴급"];
const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v != null && v !== "" && !(k === "page" && v === 1)) p.set(k, v); const s = p.toString(); return s ? "?" + s : ""; };
const canModerate = (user, assoc) => user && (user.role === "SUPERADMIN" || (user.role === "ADMIN" && user.association_id === assoc.id));
// 쪽 번호, 앞뒤 1·2쪽과 현재 주변만 내고 나머지는 '…' 로 접는다.
// 쪽이 서른 개인데 서른 개를 다 그리면 그 줄을 읽는 데 또 시간이 든다.
function pageLinks(cur, total) {
  const out = [];
  for (let i = 1; i <= total; i++) {
    if (i === 1 || i === total || Math.abs(i - cur) <= 1) out.push(i);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
}

// 카테고리 SVG 라인 아이콘 (디자인 시스템: brand-700 stroke, 이모지 대체)
const _ic = (inner) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const CAT_SVG = {
  "음식점": _ic('<path d="M4 3v7a2 2 0 0 0 2 2h1V3M7 3v9M7 12v9M17 3c-2 1.5-3 3.8-3 6v3h3v9M17 12V3"/>'),
  "카페·디저트": _ic('<path d="M4 9h12v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M7 5.5c0-1 .8-1 .8-2M11 5.5c0-1 .8-1 .8-2"/>'),
  "생활·서비스": _ic('<path d="M14.7 6.3a4.5 4.5 0 0 0-6 5.6L3 17.6V21h3.4l5.7-5.7a4.5 4.5 0 0 0 5.6-6L14.5 12l-2.5-2.5 2.7-3.2z"/>'),
  "의류·잡화": _ic('<path d="M9 4 5 7l1.5 3L9 8.7V20h6V8.7l2.5 1.3L19 7l-4-3a3 3 0 0 1-6 0z"/>'),
  "패션·잡화": _ic('<path d="M9 4 5 7l1.5 3L9 8.7V20h6V8.7l2.5 1.3L19 7l-4-3a3 3 0 0 1-6 0z"/>'),
  "뷰티·건강": _ic('<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.7 8.5 20 20M8.7 15.5 20 4"/>'),
  "농수축산": _ic('<path d="M7 21h10M12 21c0-6 0-8 0-10M12 11C12 7 9 5 4 5c0 5 3 7 8 7M12 13c0-3 2-5 6-5 0 4-2 6-6 6"/>'),
  "학원·교육": _ic('<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 0 2 2h13"/><path d="M9 7h6"/>'),
  "교육·문화": _ic('<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 0 2 2h13"/><path d="M9 7h6"/>'),
  "의료": _ic('<path d="M12 4v16M4 12h16"/><rect x="3" y="3" width="18" height="18" rx="4"/>'),
  "기타": _ic('<path d="M4 9l1.2-4.2A1 1 0 0 1 6.2 4h11.6a1 1 0 0 1 1 .8L20 9"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M9 20v-5h6v5"/>'),
  "전체": _ic('<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>'),
};
const catIcon = (cat) => CAT_SVG[cat] || CAT_SVG["기타"];
const PIN_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="2.6"/></svg>';
const PHONE_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.7a16 16 0 0 0 6 6l1.2-1.1a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7A2 2 0 0 1 22 16.9z"/></svg>';
const CLOCK_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const TAG_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 12 22 2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/></svg>';
// 업체 SNS 원형 버튼 (시안: 히어로의 반투명 원형 아이콘 버튼)
const SNS_DEFS = [
  ["sns_naver", "네이버 플레이스", '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><text x="12" y="17" text-anchor="middle" font-size="15" font-weight="800" font-family="sans-serif">N</text></svg>'],
  ["sns_instagram", "인스타그램", '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/></svg>'],
  ["sns_youtube", "유튜브", '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M23 12s0-3.8-.5-5.6a2.9 2.9 0 0 0-2-2C18.7 4 12 4 12 4s-6.7 0-8.5.4a2.9 2.9 0 0 0-2 2C1 8.2 1 12 1 12s0 3.8.5 5.6a2.9 2.9 0 0 0 2 2C5.3 20 12 20 12 20s6.7 0 8.5-.4a2.9 2.9 0 0 0 2-2C23 15.8 23 12 23 12z" opacity=".9"/><path d="M10 15.5l6-3.5-6-3.5z" fill="var(--brand-800,#083f2b)"/></svg>'],
  ["sns_blog", "네이버 블로그", '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><text x="12" y="17" text-anchor="middle" font-size="15" font-weight="800" font-family="sans-serif">b</text></svg>'],
  ["sns_kakao", "카카오톡 채널", '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.2 4.6 6.6L5.5 21l4-2.3c.8.2 1.6.3 2.5.3 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg>'],
];
function snsButtons(b) {
  const btns = SNS_DEFS.filter(([k]) => b[k]).map(([k, label, ico]) =>
    `<a class="sns-btn" href="${esc(b[k])}" target="_blank" rel="noopener" aria-label="${label}" title="${label}">${ico}</a>`).join("");
  return btns ? `<span class="sns-row">${btns}</span>` : "";
}

// 영업 상태 배지: 오늘 임시휴무 > 영업시간 계산
function bizStatusBadge(b) {
  if (D.isDayOff(b)) return '<span class="badge badge-dayoff">오늘 휴무</span>';
  return openBadge(b.hours);
}
// 카드 아래 두 줄. 한 줄에 주소와 영업시간을 이어 붙이면 좁은 칸에서 한가운데가 잘린다.
// 첫 줄은 "지금 갈 수 있나"(닫는 시각 / 여는 시각), 둘째 줄은 "어느 동네냐".
function bizLines(b) {
  // 오늘 임시휴무면 좌상단 배지가 이미 "오늘 휴무" 라고 말한다, 바로 아래 같은 말을 또 쓰지 않는다.
  const dayOff = D.isDayOff(b);
  const h = dayOff ? { state: "", label: "" } : hoursLine(b.hours);
  return { h, dong: shortAddr(b.address), dayOff };
}
// 업체 카드 (시안: 영업중 dot pill 좌상단 · 본문 = 카테고리 라벨/이름/두 줄 메타)
function businessCard(base, b, cover) {
  const thumb = cover
    ? `<img src="${esc(mediaUrl(cover.thumb || cover.filename))}" alt="" loading="lazy" />`
    : `<span class="thumb-ico" aria-hidden="true">${catIcon(b.category)}</span>`;
  const open = bizStatusBadge(b);
  const { h, dong } = bizLines(b);
  return `<article class="market-card" data-slug="${esc(b.slug)}">
    <button type="button" class="fav-btn" data-fav="${esc(b.slug)}" aria-label="찜하기" hidden>♥</button>
    <a href="${base}/business/${esc(b.slug)}" class="market-thumb${cover ? " has-img" : ""}">
      ${thumb}
      ${open ? `<span class="market-open">${open}</span>` : ""}
    </a>
    <div class="market-body">
      <span class="mc-cat">${esc(b.category)}</span>
      <h3><a href="${base}/business/${esc(b.slug)}">${esc(b.name)}</a></h3>
      ${h.label ? `<p class="mc-when mc-${h.state}">${esc(h.label)}</p>` : ""}
      ${dong ? `<p class="mc-meta">${PIN_SVG}<span>${esc(dong)}</span></p>` : ""}
    </div></article>`;
}

// 한 줄 목록 (시안 B, 사진 없이 한 화면에 더 많이). 같은 데이터를 카드 대신 행으로 그린다.
function businessRow(base, b) {
  // 카드와 달리 이 줄에는 배지가 없다, 휴무도 여기서 말해야 한다.
  const { h, dong, dayOff } = bizLines(b);
  const when = dayOff ? { state: "shut", label: "오늘 휴무" } : h;
  const sub = [b.category, dong].filter(Boolean).join(" · ");
  return `<li class="biz-row">
    <a href="${base}/business/${esc(b.slug)}">
      <span class="br-main"><strong>${esc(b.name)}</strong>${sub ? `<span class="br-sub">${esc(sub)}</span>` : ""}</span>
      ${when.label ? `<span class="br-when mc-${when.state}">${esc(when.label)}</span>` : ""}
    </a></li>`;
}

// D-day 계산 (KST 기준): 오늘=D-DAY, 미래=D-n, 과거=null(공개 홈은 예정 행사만 노출)
function dDayLabel(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) return "";
  const day = 86400000;
  const diff = Math.round((Date.parse(dateStr + "T00:00:00Z") - Date.parse(D.kstToday() + "T00:00:00Z")) / day);
  if (isNaN(diff) || diff < 0) return "";
  return diff === 0 ? "D-DAY" : "D-" + diff;
}
// '10월 17일 토요일', 대문에 적는 날짜.
//
// 숫자만("2026-10-17") 적으면 손님이 그게 무슨 요일인지 세어 봐야 한다. 동네 축제에서
// 사람이 실제로 묻는 것은 "그게 토요일이야?" 다. 날짜 문자열은 이미 KST 달력 날짜라
// UTC 로 읽어도 요일이 어긋나지 않는다.
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
function festWhen(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) return "";
  const t = Date.parse(dateStr + "T00:00:00Z");
  if (isNaN(t)) return "";
  return `${Number(dateStr.slice(5, 7))}월 ${Number(dateStr.slice(8, 10))}일 ${WEEK[new Date(t).getUTCDay()]}요일`;
}
// 행사 카드 (시안: 이미지 16:10 + 오버레이 + 날짜 칩 / 이미지 없으면 날짜 사각형형)
//
// 카드 전체가 행사 상세로 가는 링크다. 예전에는 카드를 눌러도 아무 데도 안 갔다,
// 손님은 사진과 제목을 보고 당연히 누르는데 아무 일이 없으면 "고장" 으로 읽는다.
//
// '캘린더에 추가' 도 상세로 보낸다. 예전에는 여기서 바로 .ics 파일이 떨어졌는데,
// 이 화면을 여는 사람은 동네 손님과 40~60대 사장님이다. 폰에 정체 모를 파일이
// 하나 생기면 그걸로 뭘 해야 하는지 모른다. 무엇이 열릴지 고른 다음에 누르게 한다.
function eventCard(base, e) {
  const d = e.event_date.slice(8, 10), mo = Number(e.event_date.slice(5, 7)) + "월";
  const dd = dDayLabel(e.event_date);
  const ddBadge = dd ? `<span class="dday${dd === "D-DAY" ? " is-today" : ""}">${dd}</span>` : "";
  const href = `${base}/events/${e.id}`;
  // 링크가 아니라 **표시**다. 카드를 누르면 상세로 가고, 거기서 어느 캘린더에 넣을지 고른다.
  // (링크 안에 링크를 넣을 수 없기도 하지만, 그보다 여기서 바로 파일이 떨어지면 안 된다.)
  const calHint = `<span class="event-cal">${CAL_SVG} 캘린더에 넣기</span>`;
  // 제목은 **사진 아래**에 둔다. 예전에는 사진 위에 얹었는데, 올라오는 사진이
  // 풍경이 아니라 **포스터**인 경우가 많다, 포스터는 그 자체가 글자와 네온으로 가득 차
  // 있어서, 그 위에 흰 글자를 얹으면 어느 쪽도 안 읽힌다. 검은 막을 덧씌워 글자를 살리면
  // 이번엔 포스터가 안 보인다. 포스터를 보여주려고 올린 것인데 말이다.
  // 날짜 칩만 사진 위에 남긴다(자기 배경이 있어 어떤 사진에서도 읽힌다).
  if (e.image) return `<article class="event-photo-card">
    <a class="epc-link" href="${href}">
      <span class="epc-photo">
        <img src="${esc(mediaUrl(e.image))}" alt="" loading="lazy" />
        <span class="epc-overlay" aria-hidden="true"></span>
        <span class="epc-date">${Number(e.event_date.slice(5, 7))}.${Number(d)}</span>
      </span>
      <span class="epc-body"><strong>${esc(e.title)}</strong>${e.time_text ? `<span class="epc-place">${CAL_SVG}${esc(e.time_text)}</span>` : ""}${e.place ? `<span class="epc-place">${PIN_SVG}${esc(e.place)}</span>` : ""}${calHint}</span>
    </a>
    ${ddBadge ? `<span class="dday dday-corner${dd === "D-DAY" ? " is-today" : ""}">${dd}</span>` : ""}
  </article>`;
  return `<article class="event-card"><a class="event-link" href="${href}">
      <div class="event-date"><span class="d">${d}</span><span class="m">${mo}</span></div>
      <div class="event-info">${ddBadge ? `<div class="ev-head"><h3>${esc(e.title)}</h3>${ddBadge}</div>` : `<h3>${esc(e.title)}</h3>`}<p>${esc(e.description)}</p>${e.time_text ? `<span class="event-place">${CAL_SVG}${esc(e.time_text)}</span>` : ""}${e.place ? `<span class="event-place">${PIN_SVG}${esc(e.place)}</span>` : ""}${calHint}</div>
    </a></article>`;
}

// ── 캘린더에 넣기 ──────────────────────────────────────────────────────────
//
// 예전에는 단추 하나가 곧바로 .ics 파일을 내려받게 했다. 그건 개발자에게만 자연스럽다.
// 안드로이드·데스크톱에서는 '다운로드 폴더에 파일 하나'로 끝나고, 받은 사람은
// 그게 뭔지도 모른 채 지운다. 그러면 캘린더에 아무것도 안 들어간다.
//
// 그래서 **무엇이 열릴지 고른 다음** 누르게 한다:
//   · 구글 캘린더 , 새 창에서 구글이 열린다. 안드로이드·컴퓨터 이용자 대부분이 여기다.
//   · 아이폰 캘린더, .ics 를 inline 으로 준다. 아이폰 사파리는 이걸 캘린더 앱으로 넘긴다.
//   · 그리고 **날짜를 큰 글씨로 그냥 적어 둔다.** 종이 달력에 옮겨 적는 분이 제일 많다.
function googleCalUrl(assoc, e) {
  const day = String(e.event_date || "").slice(0, 10).replace(/-/g, "");
  const next = new Date(String(e.event_date).slice(0, 10) + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `${e.title}, ${assoc.name}`,
    dates: `${day}/${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
  });
  if (e.place) p.set("location", e.place);
  const det = calDetails(e);
  if (det) p.set("details", det.slice(0, 1000));
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
const CAL_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 9h18M12 13v5M9.5 15.5h5"/></svg>';

// 캘린더에 들어갈 설명문. 시간·접수·주최를 설명 맨 앞에 붙인다.
//
// 일정 자체는 **종일**로 넣는다. time_text 는 '15:00 ~ 20:00 (개회식 18:00)' 처럼
// 사람이 읽는 문장이라 시각으로 바꾸려면 추측이 들어간다, 포스터에 없는 시각을
// 캘린더에 적어 놓으면 그 시각에 맞춰 온 분이 헛걸음한다. 그래서 글자 그대로 옮긴다.
const calDetails = (e) => [
  e.time_text ? `시간: ${e.time_text}` : "",
  e.signup ? `접수: ${e.signup}` : "",
  e.host ? `주최: ${e.host}` : "",
  e.contact ? `문의: ${e.contact}` : "",
  e.description || "",
].filter(Boolean).join("\n");

// 행사 → iCalendar 파일 (아이폰·구글·네이버 캘린더 공통 규격)
export async function eventIcs(ctx) {
  const { db, assoc, params } = ctx;
  const e = await D.getEvent(db, Number(params.id));
  if (!e || e.association_id !== assoc.id || !/^\d{4}-\d{2}-\d{2}/.test(e.event_date || "")) return notFoundResponse(ctx);
  const day = e.event_date.slice(0, 10);
  const next = new Date(day + "T00:00:00Z"); next.setUTCDate(next.getUTCDate() + 1);
  const icsEsc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//sanginhoe-platform//ko", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:event-${e.id}@${assoc.slug}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`,
    `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
    `SUMMARY:${icsEsc(e.title)}, ${icsEsc(assoc.name)}`,
    e.place ? `LOCATION:${icsEsc(e.place)}` : "",
    (() => { const d = calDetails(e); return d ? `DESCRIPTION:${icsEsc(d)}` : ""; })(),
    "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  // inline 으로 준다. attachment 를 붙이면 아이폰 사파리도 '파일'로 받아 버려
  // 캘린더 앱이 안 열린다, 정체 모를 파일 하나가 생기고 행사는 캘린더에 안 들어간다.
  // inline 이면 아이폰은 이걸 캘린더로 넘겨 "추가하시겠습니까" 를 띄운다.
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `inline; filename="event-${e.id}.ics"`, "cache-control": "public, max-age=600" } });
}

// ================= 행사 상세 =================
//
// 손님은 홈에서 사진과 제목을 보고 카드를 누른다. 예전에는 눌러도 아무 데도 가지 않았다.
// 공지는 상세가 있는데 행사만 없었다, 정작 "언제 어디로 가면 되나" 를 알아야 하는 쪽이다.
export async function eventDetail(ctx) {
  const { db, assoc, base, user, params, csrf, query } = ctx;
  const e = await D.getEvent(db, Number(params.id));
  if (!e || e.association_id !== assoc.id) return notFoundResponse(ctx);
  const isMember = !!user && (user.association_id === assoc.id || user.role === "SUPERADMIN");
  const [count, mine] = await Promise.all([
    D.listRsvps(db, e.id).then((r) => r.length).catch(() => 0),
    isMember ? D.userRsvped(db, e.id, user.id).catch(() => false) : Promise.resolve(false),
  ]);
  const dd = dDayLabel(e.event_date);
  const past = !dd;                         // 지난 행사는 숨기지 않고 '끝났습니다' 로 적는다
  const day = String(e.event_date || "").slice(0, 10);

  const rsvpBlock = !D.eventTakesRsvp(e)
    ? (past ? `<p class="panel-hint">이미 지난 행사입니다.</p>` : "")   // 그냥 와서 즐기는 행사, 신청 자리를 두지 않는다
    : past
    ? `<p class="panel-hint">이미 지난 행사입니다.</p>`
    : `<div class="ed-rsvp">
        ${count ? `<span class="rsvp-count">참가 신청 ${count}곳</span>` : ""}
        ${isMember ? (mine
          ? `<form method="post" action="${base}/events/${e.id}/rsvp/cancel" class="inline-form"><input type="hidden" name="_csrf" value="${csrf}" /><button class="btn btn-ghost">✓ 신청함 (취소하기)</button></form>`
          : `<form method="post" action="${base}/events/${e.id}/rsvp" class="inline-form"><input type="hidden" name="_csrf" value="${csrf}" /><button class="btn btn-primary">참가 신청하기</button></form>`)
          : `<p class="panel-hint">참가 신청은 ${esc(assoc.name)} 회원만 할 수 있습니다.
             <a href="${base}/login">로그인</a> 후 신청해 주세요.</p>`}
      </div>`;

  const body = `<section class="section page-top"><div class="container narrow">
    <a href="${base}/events" class="back-link">← 행사 목록</a>
    <div class="article-head">
      ${dd ? `<span class="dday${dd === "D-DAY" ? " is-today" : ""}">${dd}</span>` : `<span class="badge badge-muted">지난 행사</span>`}
      <time datetime="${esc(day)}">${esc(ymdDow(day))}</time></div>
    <h1 class="article-title">${esc(e.title)}</h1>
    ${e.image ? `<img class="article-image" src="${esc(mediaUrl(e.image))}" alt="${esc(e.title)}" />` : ""}

    <dl class="ed-facts">
      <div><dt>언제</dt><dd>${esc(ymdDow(day))}${e.time_text ? `<span class="ed-time">${esc(e.time_text)}</span>` : ""}</dd></div>
      ${e.place ? `<div><dt>어디서</dt><dd>${esc(e.place)}
        <a class="ed-map" href="https://map.naver.com/p/search/${encodeURIComponent(e.place)}" target="_blank" rel="noopener">지도에서 보기 ↗</a></dd></div>` : ""}
      ${e.signup ? `<div><dt>접수</dt><dd>${esc(e.signup)}</dd></div>` : ""}
      ${(() => { const tel = e.contact || assoc.phone; return tel ? `<div><dt>문의</dt><dd><a href="tel:${esc(tel)}">${esc(tel)}</a></dd></div>` : ""; })()}
      ${e.host ? `<div class="ed-host"><dt>주최</dt><dd>${esc(e.host)}</dd></div>` : ""}
    </dl>

    ${e.description ? `<div class="article-body">${esc(e.description).replace(/\n/g, "<br />")}</div>` : ""}

    ${rsvpBlock}

    ${past ? "" : `<section class="ed-cal" id="cal">
      <h2 class="ed-cal-h">${CAL_SVG} 캘린더에 넣기</h2>
      <p class="ed-cal-date"><b>${esc(ymdDow(day))}</b>${e.time_text ? ` ${esc(e.time_text)}` : ""}${e.place ? ` · ${esc(e.place)}` : ""}</p>
      <p class="panel-hint">쓰시는 캘린더를 골라 주세요. 종이 달력에 적으실 거면 위 날짜만 보시면 됩니다.</p>
      <div class="ed-cal-row">
        <a class="btn btn-ghost" href="${esc(googleCalUrl(assoc, e))}" target="_blank" rel="noopener">구글 캘린더에 넣기</a>
        <a class="btn btn-ghost" href="${base}/events/${e.id}/calendar.ics">아이폰 캘린더에 넣기</a>
      </div>
      <p class="panel-hint">구글 쪽은 새 창이 열립니다. 아이폰 쪽은 캘린더 앱이 열리면서
        "추가하시겠습니까" 가 뜹니다 (네이버 캘린더도 같은 방식으로 열립니다).</p>
    </section>`}

    <div class="article-actions">
      <button type="button" class="btn btn-share" data-share data-share-title="${esc(e.title)}, ${esc(assoc.name)}">${SHARE_SVG} 행사 공유하기</button>
    </div>
    ${flashOf(query)}
  </div></section>`;

  const eventLd = {
    "@context": "https://schema.org", "@type": "Event",
    name: e.title, startDate: day,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    ...(e.place ? { location: { "@type": "Place", name: e.place, address: { "@type": "PostalAddress", streetAddress: e.place, addressCountry: "KR" } } } : {}),
    ...(e.description ? { description: e.description } : {}),
    ...(e.image ? { image: /^https?:\/\//.test(mediaUrl(e.image)) ? mediaUrl(e.image) : ORIGIN + mediaUrl(e.image) } : {}),
    organizer: { "@type": "Organization", name: assoc.name, url: `${ORIGIN}${base}/` },
    mainEntityOfPage: `${ORIGIN}${base}/events/${e.id}`,
  };
  return html(layout({ title: e.title, assoc, base, user, body, activeNav: `${base}/notices`, csrf,
    description: clip(e.description) || `${ymdDow(day)} · ${e.place || assoc.name}`,
    ogImage: e.image || "", jsonLd: eventLd,
    scripts: `<script src="${assetUrl("/js/share.js")}" defer></script>` }));
}

export async function home(ctx, opts = {}) {
  const { db, assoc, base, user, csrf } = ctx;
  // 어떤 홈을 그릴지는 제품 유형 레지스트리가 정한다 (kinds.js). 새 제품을 더해도 이 분기는 그대로다.
  //   esign   = 계약 창구(점포·지도 대신 서명 입구), landing = 한 장짜리 모집 화면
  const home = kindOf(assoc).home;
  if (home === "esign") return esignHome(ctx);
  if (home === "landing") return franchiseHome(ctx);
  // A/B 사본이면 그 사본의 구성으로 그리고, 방문을 사본 이름으로 센다.
  // 기본 홈은 variant "" 로 세므로 둘을 나란히 비교할 수 있다.
  const variant = String(opts.variant || "");
  const lay = parseLayout(opts.layoutJson || assoc.home_layout, assoc.name);
  // 방문 세기는 화면 그리기와 상관없으니 띄워만 두고 끝에서 받는다(기다리는 차례 하나를 아낀다)
  const bump = countable(ctx, variant, "view") ? D.bumpLandingView(db, assoc.id, variant).catch(() => {}) : null;
  // 이 방문이 어느 사본에서 시작됐는지 30분만 기억한다. 손님은 홈에서 곧장 신청하지 않고
  // 가게를 눌러 보고 검색해 본 뒤에 움직이므로, 그 여정을 이어 붙이지 않으면
  // "어느 홈이 실제로 입점 신청을 만들었나" 를 영원히 알 수 없다.
  // 개인을 식별하는 값이 아니라 사본 이름 한 조각이고, 30분 뒤 스스로 사라진다.
  if (ctx.addCookie) ctx.addCookie(homeVariantCookie(variant, base, ctx.isProd));
  // 독립 쿼리는 병렬로, D1 은 쿼리마다 네트워크 왕복이라 직렬 대기가 TTFB 로 직결됨
  // 한 줄 목록 구성은 한 화면에 12곳을 담는다. 12곳을 받아 두고 사진 카드 구성에서만 8곳으로 자른다
  // (4열 그리드는 8이라야 마지막 줄이 꽉 찬다).
  // 팝업 · 대문 행사 · 언론 구역도 함께 띄운다(예전엔 아래에서 하나씩 차례로 물었다)
  const coverOn = lay.some((x) => x.type === "festcover" && x.enabled !== false);
  const pressOn = lay.some((x) => x.type === "press" && x.enabled !== false);
  const popupsP = D.listActivePopups(db, assoc.id, 3).catch(() => []);
  const coverP = coverOn ? D.coverEvent(db, assoc.id).catch(() => null) : Promise.resolve(null);
  const coverAlsoP = coverP.then((ev) => (ev ? D.sameDayEvents(db, assoc.id, ev.event_date, ev.id).catch(() => []) : []));
  const pressP = pressOn ? D.listPressLive(db, assoc.id, 11).catch(() => []) : Promise.resolve([]);
  // 대표 사진은 목록이 오자마자 이어서 묻는다(다른 질문이 끝나기를 기다리지 않게)
  const listP = D.listBusinessesPaged(db, assoc.id, { perPage: 12 });
  const coversP = listP.then(({ items: it }) => D.coverImagesFor(db, it.slice(0, 8).map((b) => b.id)));
  coversP.catch(() => {});
  const [{ items }, notices, events, stats, cats, names, recentUpdates, hourRows] = await Promise.all([
    listP,
    // 공지는 10건 받는다. 사진 있는 공지 셋이 카드로 서고 나머지가 한 줄 목록이 되는데,
    // 5건만 받으면 사진 있는 것 셋을 빼고 두 줄만 남아 구역이 비어 보인다(실제로 그랬다).
    D.listNotices(db, assoc.id, 10),
    D.listEvents(db, assoc.id, true),
    D.stats(db, assoc.id),
    D.distinctCategories(db, assoc.id),
    D.listBusinessNames(db, assoc.id),
    D.listAssocUpdates(db, assoc.id, 6),
    D.listBusinessHours(db, assoc.id),
  ]);
  // 홈 팝업, 관리자가 띄운 안내창. 기간이 지난 것은 질의에서 이미 빠집니다.
  const popups = await popupsP;
  // 대문 행사, 관리자가 체크한 한 건. **날짜가 지난 것은 질의가 주지 않아** 구역이 스스로 사라진다.
  // 구역을 껐으면 묻지도 않는다(질의 한 번을 아낀다).
  const coverEv = await coverP;
  const coverAlso = await coverAlsoP;
  // 언론 속 우리 골목, **관리자가 고른 것(live)만** 가져온다. 구역을 껐으면 묻지도 않는다.
  // 7건을 가져온다, 6건을 보여주고, 일곱 번째가 있으면 '전체보기' 를 띄운다.
  // 홈이 거는 열 건 + 한 건. 한 건 더 받아 와야 '전체보기' 를 띄울지 말지를 알 수 있다
  // (열 건 이하인데 링크가 있으면 눌러도 더 없는 링크가 된다).
  const pressRows = await pressP;
  const cardItems = items.slice(0, 8);
  const covers = await coversP;
  const businessesHtml = cardItems.map((b) => businessCard(base, b, covers.get(b.id))).join("");
  const businessRowsHtml = items.map((b) => businessRow(base, b)).join("");
  // "지금 문 연 곳 24곳", 영업시간은 자유 입력 문자열이라 SQL 로는 못 세고 여기서 센다.
  const openCount = hourRows.filter((r) => openNow(r.hours) === true && !D.isDayOff(r)).length;
  // 업종 줄, 아이콘 아홉 개가 붙으면 도구모음처럼 보인다. 여기는 사실상 이 사이트의 주 메뉴이므로
  // 글자만 남기고, 맨 앞에 손님이 가장 자주 쓸 "지금 문 연 곳"을 둔다.
  const catTiles = cats.length ? `<nav class="cat-tabs" aria-label="업종별 보기">
    ${openCount > 0 ? `<a class="cat-tab cat-tab-open" href="${base}/businesses?open=1">지금 문 연 곳 ${openCount}</a>` : ""}
    ${cats.map((c) => `<a class="cat-tab" href="${base}/businesses?category=${encodeURIComponent(c.category)}">${esc(c.category)}</a>`).join("")}
    <a class="cat-tab cat-tab-all" href="${base}/businesses">전체 ${Number(stats.businesses) || 0}곳</a>
  </nav>` : "";
  const eventsHtml = events.map((e) => eventCard(base, e)).join("");
  // ── 활동사진 -- 사진이 붙은 공지를 사진판으로 보여준다.
  // 상인회가 실제로 무엇을 하는 곳인지는 문장보다 사진이 빨리 말한다.
  // 다만 같은 공지를 사진판과 공지 목록에 두 번 늘어놓지는 않는다, 사진판이 켜져 있으면
  // 그 공지는 사진판 몫이고, 아래 공지 목록에는 사진 없는 것만 남는다.
  const photoOn = lay.some((s) => s.type === "photos" && s.enabled !== false);
  // 같은 사진을 한 페이지에 두 번 깔지 않는다.
  //
  // 축제 포스터를 행사에도 올리고 공지에도 붙이면(그게 맞는 운영이다) 바로 위 '다가오는 행사'
  // 카드와 활동사진이 **똑같은 그림 세 장**이 된다. 길이만 늘고 알려 주는 것은 하나도 안 는다.
  // 행사 카드가 이미 보여 준 사진은 사진판에서 뺀다, 그래서 남는 게 없으면 구역이 통째로
  // 사라지고, 다른 활동 사진을 올리는 순간 다시 켜진다.
  const shownImages = new Set(events.filter((e) => e.image).map((e) => e.image));
  // 공지 한 건에 사진이 여러 장이면 그 장들도 사진판에 선다. 다만 **한 건이 판을 독차지하지
  // 않게** 건당 셋까지만 올린다, 지정식 다섯 장으로 여섯 칸이 다 차면 다른 활동이 안 보인다.
  const withPhoto = photoOn
    ? notices.flatMap((n) => D.noticeImages(n).filter((k) => !shownImages.has(k)).slice(0, 3).map((k) => ({ n, k })))
    : [];
  const textNotices = photoOn ? notices.filter((n) => !D.noticeImages(n).length) : notices;
  // ── 공지 구역이 사진을 되찾는다 ─────────────────────────────────────────
  //
  // 활동사진 구역이 꺼져 있으면(기본값) 사진 있는 공지는 **공지 구역의 카드**로 선다.
  // 예전에는 사진 있는 공지가 활동사진 몫이라 공지 구역에 글만 남았는데, 그 사진들이
  // 행사 카드와 겹친다는 이유로 활동사진에서도 빠져 **어디에도 안 보였다.**
  // 실제 라이브에서 공지 여덟 건 중 홈에 두 줄만 뜨고 있었다.
  //
  // 셋까지만 카드로 세운다, 넷을 세우면 한 줄에 안 들어가고, 둘이면 격자가 어색하다.
  // 나머지는 전부 아래 한 줄 목록으로 간다. **어느 공지도 사라지지 않는다.**
  const cardNotices = photoOn ? [] : textNotices.filter((n) => D.noticeImages(n).length).slice(0, 3);
  const cardIds = new Set(cardNotices.map((n) => n.id));
  const rowNotices = textNotices.filter((n) => !cardIds.has(n.id));
  const photosHtml = withPhoto.slice(0, 6).map(({ n, k }) => `<a class="pb-card" href="${base}/notices/${n.id}">
    <span class="pb-shot"><img src="${esc(mediaUrl(k))}" alt="" loading="lazy" />
      <span class="pb-view" aria-hidden="true">view <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span></span>
    <time>${esc(kstDate(n.created_at))}</time>
    <strong>${esc(n.title)}</strong></a>`).join("");
  // ── 우리 골목 이용권 (유어딜) -- 유어딜 가게 번호를 넣어 둔 점포의 이용권을 가져온다.
  //
  // 남의 서비스라 죽거나 느려질 수 있다. 실패하면 빈 목록으로 두고 넘어간다,
  // 유어딜이 안 된다고 상인회 홈이 같이 죽으면 안 된다. (섹션은 사장님을 부르는 칸으로 남는다.)
  const dealsOn = lay.some((x) => x.type === "deals" && x.enabled !== false);
  const dealRows = dealsOn
    ? await urdealDeals(ctx.env, await D.urdealSellerIds(db, assoc.id).catch(() => [])).catch(() => [])
    : [];
  const dealCards = dealRows.map((d) => ({ ...d, url: urdealProductUrl(ctx.env, d.id) }));

  const body = renderHome(lay, {
    assoc, base, stats, businessesHtml, businessRowsHtml, openCount, catTiles, eventsHtml, loggedIn: !!user,
    deals: dealCards,
    // 홈의 '이용권 만들러 가기' 는 유어딜 판매자 가입으로 곧장 간다, 목표는 유어딜 유입이다.
    urdealSignup: urdealSignupUrl(ctx.env, assoc.slug),
    heroImage: assoc.hero_image ? mediaUrl(assoc.hero_image) : "",
    // 맨 아래 '연락처·오시는 길' 의 오른쪽 기둥, 간판·SNS 는 이미 가진 값이다.
    // 관리자가 올린 로고가 언제나 이긴다. 없을 때만 꾸러미의 **조직 표장**(상가연합회 로고)이
    // 그 자리를 채운다, 머리말의 거리 간판과는 다른 것이라 둘이 겹치지 않는다.
    logoUrl: assoc.logo ? mediaUrl(assoc.logo) : ((bundledBrand(assoc) || {}).union || ""),
    assocSns: D.assocSnsLinks(assoc),
    heroVideo: assoc.hero_video ? mediaUrl(assoc.hero_video) : "",
    photosHtml,
    coverEvent: coverEv,
    coverAlso,
    coverImage: coverEv && coverEv.image ? mediaUrl(coverEv.image) : "",
    // 'D-11' · '오늘', 숫자를 화면에서 다시 세지 않게 여기서 한 번 만든다
    coverDday: coverEv ? dDayLabel(coverEv.event_date) : "",
    coverWhen: coverEv ? festWhen(coverEv.event_date) : "",
    press: pressRows,
    noticesHtml: rowNotices.length ? noticeRows(base, rowNotices) : "",
    noticeCardsHtml: cardNotices.length ? noticeCards(base, cardNotices) : "",
    counts: { businesses: items.length, notices: notices.length, events: events.length },
    // 사진 카드 구성은 8곳, 한 줄 목록 구성은 12곳을 보여준다
    suggestNames: names.map((r) => r.name),
    // 소식 카드 -- 가게 이름을 작은 알약으로 먼저 보여주고, 소식 문장을 제목처럼 크게 두고,
    // 사진은 **맨 아래**에 깝니다. 사진을 위에 두면 사진 없는 소식(대부분입니다)이
    // 회색 빈 칸으로 시작해 버립니다. 글이 먼저면 사진이 있든 없든 카드가 성립합니다.
    updatesHtml: recentUpdates.map((u) => `<a class="update-card" href="${base}/business/${esc(u.biz_slug)}">
      <span class="uc-body">
        <span class="uc-tag">${esc(u.biz_name)}</span>
        <strong class="uc-text">${esc(u.body)}</strong>
        <time>${esc(kstDate(u.created_at, ".").slice(5))}</time>
      </span>
      ${u.image ? `<span class="uc-shot"><img src="${esc(mediaUrl(u.image))}" alt="" loading="lazy" /></span>` : ""}</a>`).join(""),
  });
  // 검색엔진 구조화 데이터: 상인회 = 조직 + 사이트 검색액션(사이트링크 검색창)
  const homeUrl = `${ORIGIN}${base}/`;
  const orgLd = {
    "@context": "https://schema.org", "@type": "Organization",
    name: assoc.name, url: homeUrl,
    ...(assoc.tagline ? { description: assoc.tagline } : {}),
    ...(assoc.logo ? { logo: /^https?:\/\//.test(mediaUrl(assoc.logo)) ? mediaUrl(assoc.logo) : ORIGIN + mediaUrl(assoc.logo) } : {}),
    ...(assoc.phone ? { telephone: assoc.phone } : {}),
    ...(assoc.address ? { address: { "@type": "PostalAddress", streetAddress: assoc.address, addressCountry: "KR" } } : {}),
  };
  const siteLd = {
    "@context": "https://schema.org", "@type": "WebSite",
    name: assoc.name, url: homeUrl,
    // 구글 사이트링크 검색창: 브랜드 검색 시 결과에 점포 검색 입력창 노출
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${ORIGIN}${base}/businesses?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
  if (bump) await bump;
  return html(layout({ title: "", assoc, base, user, body: body + popupLayer(popups), activeNav: `${base}/`, csrf, description: assoc.tagline, jsonLd: [orgLd, siteLd],
    scripts: `${names.length ? `<script src="${assetUrl("/js/suggest.js")}" defer></script>` : ""}${popups.length ? `<script src="${assetUrl("/js/popup.js")}" defer></script>` : ""}${cardItems.length ? `<script src="${assetUrl("/js/rail.js")}" defer></script>` : ""}` }));
}

// 홈 팝업 마크업.
//
// 처음에는 아무것도 보이지 않게 두고(hidden), 자바스크립트가 '오늘 안 봤다'를 확인한 뒤에만 엽니다.
// 그래서 자바스크립트가 꺼진 브라우저에서는 팝업이 아예 뜨지 않습니다, 화면을 가로막아 놓고
// 닫을 수단이 없는 상태가 되는 것보다, 안 뜨는 편이 낫습니다.
// 읽어 주는 프로그램(스크린리더)에는 창으로 알려야 하므로 role="dialog" + aria-modal 을 답니다.
function popupLayer(popups) {
  if (!popups || !popups.length) return "";
  const cards = popups.map((p) => `<div class="popup-card" role="dialog" aria-modal="true" aria-labelledby="popupTitle${p.id}" data-popup="${p.id}" hidden>
    <div class="popup-head"><h2 class="popup-title" id="popupTitle${p.id}">${esc(p.title)}</h2>
      <button type="button" class="popup-x" data-popup-close aria-label="팝업 닫기">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    ${p.image ? `<img class="popup-img" src="${esc(mediaUrl(p.image))}" alt="" />` : ""}
    ${p.body ? `<p class="popup-body">${esc(p.body).replace(/\n/g, "<br />")}</p>` : ""}
    ${p.link_url ? `<a class="btn btn-primary btn-sm popup-go" href="${esc(p.link_url)}">${esc(p.link_label || "자세히 보기")}</a>` : ""}
    <div class="popup-foot">
      <label class="check popup-today"><input type="checkbox" data-popup-today /> 오늘 하루 보지 않기</label>
      <button type="button" class="btn btn-ghost btn-xs" data-popup-close>닫기</button>
    </div>
  </div>`).join("");
  return `<div class="popup-layer" id="popupLayer" hidden><div class="popup-dim" data-popup-close></div>${cards}</div>`;
}

// 섹션 편집기, 상인회 홈(SECTION_CATALOG)과 프랜차이즈 랜딩(LANDING_CATALOG)이 같은 편집기를 쓴다.
// 카탈로그 정의만 보고 입력칸을 만들므로, 섹션을 늘려도 이 함수는 그대로다.
function layoutEditor(base, layoutArr, opts = {}) {
  const catalog = opts.catalog || SECTION_CATALOG;
  const action = opts.action || `${base}/admin/layout`;
  const resetAction = opts.resetAction || `${base}/admin/layout/reset`;
  const submitLabel = opts.submitLabel || "홈페이지 구성 저장";
  const rows = layoutArr.map((sec, i) => {
    const cat = catalog[sec.type];
    const fields = cat.fields.map((f) => {
      const val = sec[f.key], name = `f_${i}_${f.key}`;
      if (f.type === "bool") return `<label class="check"><input type="checkbox" name="${name}" value="1"${val ? " checked" : ""} /> ${esc(f.label)}</label>`;
      // lines: 한 줄에 한 항목, 칸은 | 로 나눈 반복 입력 (표 편집기 없이 목록을 다루는 가장 싼 방법)
      if (f.type === "lines") return `<label class="mini-label">${esc(f.label)}<textarea name="${name}" rows="5" class="lines-input" spellcheck="false"${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ""}>${esc(val || "")}</textarea></label>`;
      if (f.type === "textarea") return `<label class="mini-label">${esc(f.label)}<textarea name="${name}" rows="2">${esc(val || "")}</textarea></label>`;
      if (f.type === "select") {
        const cur = val || (f.options[0] && f.options[0][0]);
        return `<label class="mini-label">${esc(f.label)}<select name="${name}">${f.options.map(([ov, ol]) => `<option value="${esc(ov)}"${cur === ov ? " selected" : ""}>${esc(ol)}</option>`).join("")}</select></label>`;
      }
      // image: 주소를 직접 넣어도 되고, 파일을 고르면 올린 뒤 그 주소로 채워 넣는다.
      // "사진을 어디에 올려서 주소를 따오지?" 에서 막히는 것이 편집기의 가장 큰 마찰이었다.
      if (f.type === "image") return `<div class="img-field"><label class="mini-label">${esc(f.label)}
        <input type="text" name="${name}" value="${esc(val || "")}" placeholder="https://… 또는 아래에서 파일 선택" /></label>
        <label class="mini-label">파일 올리기<input type="file" name="file_${i}_${f.key}" accept="image/*" /></label>
        ${safeSrc(val) ? `<span class="img-field-preview"><img src="${esc(safeSrc(val))}" alt="" loading="lazy" /></span>` : ""}</div>`;
      return `<label class="mini-label">${esc(f.label)}<input type="text" name="${name}" value="${esc(val || "")}" /></label>`;
    }).join("");
    // 한 구역 = 한 줄. 예전에는 열여섯 구역의 입력칸이 한꺼번에 펼쳐져 있어
    // 화면이 8,000px 이 넘었고, 무엇을 고치는 중인지 알 수 없었다.
    // 켜고 끄기와 순서는 줄에서 바로, 문구는 그 줄을 열어야 나온다.
    const cur = String(sec.title || sec.eyebrow || "").trim();
    // 꺼 둔 구역은 처음부터 흐리게 찍는다, 스위치를 누르면 layout-editor.js 가 바꾼다
    return `<details class="layout-row${sec.enabled ? "" : " is-off"}" data-index="${i}"><summary class="layout-row-head">
      <label class="switch" title="${sec.enabled ? "지금 켜져 있습니다" : "지금 꺼져 있습니다"}"><input type="checkbox" name="en_${i}" value="1"${sec.enabled ? " checked" : ""} aria-label="${esc(cat.label)} 켜고 끄기" /><span class="track"></span></label>
      <span class="lname"><strong>${esc(cat.label)}</strong>${cur ? `<small>${esc(cur)}</small>` : ""}</span>
      <span class="lstate">${sec.enabled ? "켜짐" : "꺼짐"}</span>
      <span class="lopen">문구 고치기</span>
      <span class="layout-move"><button type="button" class="move-btn" data-dir="up" aria-label="위로">▲</button><button type="button" class="move-btn" data-dir="down" aria-label="아래로">▼</button></span>
    </summary>
      <input type="hidden" name="ty_${i}" value="${esc(sec.type)}" />
      <div class="layout-fields">${fields}</div></details>`;
  }).join("");
  return `<form method="post" action="${action}" class="layout-editor" id="layoutEditor"${opts.upload ? ' enctype="multipart/form-data"' : ""}>
    <input type="hidden" name="order" id="layoutOrder" value="${layoutArr.map((_, i) => i).join(",")}" />
    <div id="layoutRows">${rows}</div>
    <div class="layout-actions"><button type="submit" class="btn btn-primary btn-sm">${esc(submitLabel)}</button>
      ${opts.extra || ""}
      <button type="submit" formaction="${resetAction}" class="btn btn-ghost btn-sm" data-confirm="기본 구성으로 되돌릴까요?">기본 구성으로 초기화</button></div></form>`;
}

// ================= 프랜차이즈 가맹점 모집 랜딩 =================
// 방문자가 이 화면에서 할 일은 하나다, 연락처를 남기는 것. 나머지 섹션은 그 결심을 돕는 근거다.

// 광고 주소에 붙어 오는 값. 신청자 자기신고(유입 경로)와 달리 거짓말을 하지 않는다.
const utmOf = (query) => ({
  source: cap(query.get("utm_source") || "", 60),
  medium: cap(query.get("utm_medium") || "", 60),
  campaign: cap(query.get("utm_campaign") || "", 60),
  content: cap(query.get("utm_content") || "", 100),
  adId: /^\d{5,25}$/.test(query.get("ad_id") || "") ? query.get("ad_id") : "",
});

// 랜딩 한 장을 그린다. 기본 랜딩과 캠페인 사본, 편집 미리보기가 모두 이 함수를 지난다.
// layoutJson 이 지정되면 그것을, 아니면 조직의 발행본을 쓴다.
async function renderFranchisePage(ctx, { layoutJson, variant = "", preview = false, countView = true }) {
  const { db, env, assoc, base, user, csrf, query } = ctx;
  const lay = parseLandingLayout(layoutJson, assoc.name, assoc.preset);
  const [{ items }, notices, stats] = await Promise.all([
    D.listBusinessesPaged(db, assoc.id, { perPage: 8 }),
    D.listNotices(db, assoc.id, 4),
    D.stats(db, assoc.id),
  ]);
  const covers = await D.coverImagesFor(db, items.map((b) => b.id));
  // 방문 수, 신청 수만 알면 "많이 왔는데 안 남긴 건지"를 영원히 구분할 수 없다.
  // 미리보기는 관리자 자신의 조회라 세지 않는다.
  if (countView && countable(ctx, variant, "view")) await D.bumpLandingView(db, assoc.id, variant).catch(() => {});
  const heroImage = assoc.hero_image ? mediaUrl(assoc.hero_image) : "";
  const heroVideo = assoc.hero_video ? mediaUrl(assoc.hero_video) : "";
  // 메타 픽셀, 손님에게만. 미리보기와 로그인한 직원의 방문이 섞이면 메타가 엉뚱한 사람을 배운다.
  const pixel = !preview && !user && /^\d{8,20}$/.test(assoc.meta_pixel_id || "") ? assoc.meta_pixel_id : "";
  const body = renderLanding(lay, {
    assoc, base, variant, pixel,
    storesHtml: items.map((b) => businessCard(base, b, covers.get(b.id))).join(""),
    storeCount: stats.businesses,
    heroImage,
    heroVideo,
    noticesHtml: notices.length ? noticeRows(base, notices) : "",
    turnstile: turnstileWidget(env),
    flash: flashOf(query),
    utm: utmOf(query),
  });
  const homeUrl = `${ORIGIN}${base}/`;
  const orgLd = {
    "@context": "https://schema.org", "@type": "Organization",
    name: assoc.name, url: homeUrl,
    ...(assoc.tagline ? { description: assoc.tagline } : {}),
    ...(assoc.logo ? { logo: /^https?:\/\//.test(mediaUrl(assoc.logo)) ? mediaUrl(assoc.logo) : ORIGIN + mediaUrl(assoc.logo) } : {}),
    ...(assoc.phone ? { telephone: assoc.phone } : {}),
    ...(assoc.address ? { address: { "@type": "PostalAddress", streetAddress: assoc.address, addressCountry: "KR" } } : {}),
  };
  // 카톡·SNS 공유 미리보기: 로고보다 첫 화면 사진이 훨씬 잘 먹힌다.
  // 히어로 섹션에 따로 넣은 사진이 있으면 그걸, 없으면 브랜딩의 히어로 배경을 쓴다.
  const heroSec = lay.find((s) => s.type === "hero" && s.enabled);
  const ogImage = (heroSec && safeSrc(heroSec.image)) || heroImage || "";
  const banner = preview
    ? `<div class="preview-bar">미리보기, 아직 발행되지 않은 초안입니다. 손님에게는 보이지 않습니다.
        <a href="${base}/admin/landing${variant ? `?v=${encodeURIComponent(variant)}` : ""}">편집으로 돌아가기</a></div>`
    : "";
  // 히어로 사진은 CSS background-image 라 브라우저의 preload 스캐너가 발견하지 못한다.
  // CSS 파싱과 레이아웃을 기다린 뒤에야 받기 시작하는데, 광고로 들어온 사람에게는 그 지연이
  // 곧 이탈이다. 이 사진이 첫 화면의 가장 큰 그림(LCP)이라 HTML 과 동시에 받게 한다.
  return html(layout({ title: "", assoc, base, user, body: banner + body, activeNav: `${base}/`, csrf, jsonLd: orgLd, ogImage, preloadImage: ogImage,
    description: assoc.tagline || `${assoc.name}, ${assocTerms(assoc).process} 안내와 ${assocTerms(assoc).consult} 신청.`,
    scripts: `${turnstileScript(env)}<script src="${assetUrl("/js/lead-track.js")}" defer></script>${pixel ? `<script src="${assetUrl("/js/meta-pixel.js")}" data-pixel-id="${pixel}" defer></script>` : ""}` }),
    200, pixel ? { "x-allow-pixel": "1" } : {});
}

async function franchiseHome(ctx) {
  return renderFranchisePage(ctx, { layoutJson: ctx.assoc.landing_layout });
}

// 캠페인 사본, /l/:slug. 인스타용·검색광고용 문구를 따로 두고 전환율을 비교한다.
// 사본 주소, 같은 조직의 다른 구성. 모집 랜딩과 상인회 홈이 같은 표(landing_variants)를 쓴다.
// 무엇을 사본으로 두느냐만 다르다: 모집형은 랜딩 구성, 상인회는 홈 구성.
export async function tenantVariant(ctx) {
  const { db, assoc, params } = ctx;
  const v = await D.getLandingVariant(db, assoc.id, String(params.slug || "").slice(0, 40));
  if (!v) return notFoundResponse(ctx);
  if (assoc.kind === "franchise")
    return renderFranchisePage(ctx, { layoutJson: v.layout || assoc.landing_layout, variant: v.slug });
  // 상인회 홈, 전자계약 조직은 홈에 비교할 구성이 없으므로 사본을 두지 않는다
  if (kindOf(assoc).home !== "merchant") return notFoundResponse(ctx);
  return home(ctx, { layoutJson: v.layout || assoc.home_layout, variant: v.slug });
}
export const franchiseVariant = tenantVariant; // 예전 이름 (라우트 표에서 참조)

// 발행 전 초안 미리보기, 관리자만.
export async function adminLandingPreview(ctx) {
  const { db, assoc, query } = ctx;
  const slug = cap(query.get("v") || "", 40);
  if (slug) {
    const v = await D.getLandingVariant(db, assoc.id, slug);
    if (!v) return notFoundResponse(ctx);
    return renderFranchisePage(ctx, { layoutJson: v.draft || v.layout || assoc.landing_layout, variant: v.slug, preview: true, countView: false });
  }
  return renderFranchisePage(ctx, { layoutJson: assoc.landing_draft || assoc.landing_layout, preview: true, countView: false });
}

// 랜딩 편집 화면, 관리자가 문구·순서·표시 여부를 직접 바꾼다.
// 상인회 관리자 콘솔(/admin)에 끼워 넣지 않고 따로 둔다: 프랜차이즈 관리자에게 회비·투표는 남의 화면이다.
export async function adminLanding(ctx) {
  const { db, assoc, base, user, csrf, query } = ctx;
  const slug = cap(query.get("v") || "", 40);
  const [variants, assets, stats] = await Promise.all([
    D.listLandingVariants(db, assoc.id),
    D.listLandingAssets(db, assoc.id),
    D.leadStats(db, assoc.id),
  ]);
  const cur = slug ? variants.find((v) => v.slug === slug) : null;
  if (slug && !cur) return notFoundResponse(ctx);
  // 편집기는 항상 초안을 연다. 초안이 없으면 발행본을 복사해 온 것처럼 보여 준다.
  const source = cur ? (cur.draft || cur.layout) : (assoc.landing_draft || assoc.landing_layout);
  const hasDraft = cur ? !!cur.draft : !!assoc.landing_draft;
  const lay = parseLandingLayout(source, assoc.name, assoc.preset);
  const qv = cur ? `?v=${encodeURIComponent(cur.slug)}` : "";
  const { URL_PARAMS } = await import("./metaPages.js");
  // 바깥 홈페이지(병원 사이트 등)에서 상담 받기, 등록된 주소에서 온 신청만 받는다 (api.externalLead)
  const leadOriginsRaw = (await D.getSetting(db, `lead_origins:${assoc.id}`)) || "";
  const leadInUrl = `${ctx.url ? ctx.url.origin : ""}/lead-in/${assoc.slug}`;
  const publicUrl = cur ? `${base}/l/${encodeURIComponent(cur.slug)}` : `${base}/`;
  const retention = parseInt((await D.getSetting(db, `lead_retention:${assoc.id}`)) || String(D.LEAD_RETENTION_DEFAULT), 10);

  const variantTabs = [`<a class="pill${cur ? "" : " pill-on"}" href="${base}/admin/landing">기본 랜딩</a>`,
    ...variants.map((v) => `<a class="pill${cur && cur.slug === v.slug ? " pill-on" : ""}" href="${base}/admin/landing?v=${encodeURIComponent(v.slug)}">${esc(v.name || v.slug)}${v.draft ? " •" : ""}</a>`)].join("");
  const assetCards = assets.length ? assets.map((a) => `<li class="asset-card">
    <img src="${esc(mediaUrl(a.filename))}" alt="" loading="lazy" />
    <input type="text" class="asset-url" value="${esc(mediaUrl(a.filename))}" readonly data-select-all />
    <form method="post" action="${base}/admin/landing/asset/${a.id}/delete" data-confirm="이 사진을 지울까요?&#10;섹션에 넣어 둔 곳이 있으면 사진이 사라집니다."><button class="link-danger">삭제</button></form>
  </li>`).join("") : `<li class="empty">아직 올린 사진이 없습니다.</li>`;

  const inner = `
    ${flashOf(query)}
    ${assoc.kind === "franchise" ? "" : `<div class="flash flash-warn">이 조직의 유형이 <b>프랜차이즈</b>가 아니라서, 발행해도 공개 홈에는 이 랜딩이 아닌 기존 홈페이지가 나옵니다.
      유형은 플랫폼 운영자가 바꿔 드립니다.</div>`}

    <section class="panel" id="lead-in"><h2 class="panel-title">다른 홈페이지에서 상담 받기</h2>
      <p class="panel-hint">병원 홈페이지처럼 이 랜딩 밖에 있는 사이트의 상담 신청서도 이 상담 DB 로 모을 수 있습니다.
        ① 그 홈페이지 주소를 아래에 등록하고 ② 신청서가 보낼 곳을 <code>${esc(leadInUrl)}</code> 로 정하면 됩니다.
        등록하지 않은 주소에서 온 신청은 받지 않습니다.</p>
      <form method="post" action="${base}/admin/landing/origins" class="stack-form compact">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <label>상담을 받을 홈페이지 주소 <small>(한 줄에 하나, https:// 로 시작 · 최대 10개)</small>
          <textarea name="origins" rows="3" placeholder="https://www.example-clinic.kr">${esc(leadOriginsRaw)}</textarea></label>
        <button class="btn btn-primary btn-sm" type="submit">주소 저장</button>
      </form></section>

    <section class="panel"><div class="panel-head"><h2 class="panel-title">편집할 랜딩</h2>
      <span class="pill-row">${variantTabs}</span></div>
      <p class="panel-hint">광고 소재마다 다른 문구를 쓰고 싶으면 <b>사본</b>을 만드세요. 사본은 <code>${esc(prettyPath(base))}/l/주소</code> 로 열리고,
        상담 신청도 사본별로 따로 집계됩니다. <b>•</b> 표시는 발행되지 않은 수정본이 있다는 뜻입니다.</p>
      <div class="form-two">
        <form method="post" action="${base}/admin/landing/variant" class="stack-form compact">
          <div class="form-two"><label>사본 이름<input type="text" name="name" required maxlength="40" placeholder="예: 인스타 광고용" autocomplete="name" /></label>
            <label>주소<input type="text" name="slug" required maxlength="40" pattern="[a-z0-9\-]+" placeholder="instagram" /></label></div>
          <button class="btn btn-primary btn-sm">현재 내용으로 사본 만들기</button></form>
        ${cur ? `<form method="post" action="${base}/admin/landing/variant/${encodeURIComponent(cur.slug)}/delete" class="stack-form compact"
            data-confirm="'${esc(cur.name || cur.slug)}' 사본을 지울까요?&#10;이미 받은 상담 신청은 그대로 남습니다.">
          <p class="panel-hint">지금 <b>${esc(cur.name || cur.slug)}</b> 사본을 편집 중입니다.</p>
          <button class="btn btn-ghost btn-sm">이 사본 삭제</button></form>` : ""}
      </div></section>

    <section class="panel"><h2 class="panel-title">사진 보관함</h2>
      <p class="panel-hint">여기에 올린 뒤 주소를 복사해 섹션에 붙여 넣습니다. 메뉴처럼 여러 장이 필요한 칸은 이 주소를 씁니다.</p>
      <form method="post" action="${base}/admin/landing/asset" enctype="multipart/form-data" class="stack-form compact">
        <label class="mini-label">사진 올리기 <small>(여러 장 선택 가능 · 장당 8MB 이하)</small>
          <input type="file" name="images" accept="image/*" multiple required /></label>
        <button class="btn btn-primary btn-sm">올리기</button></form>
      <ul class="asset-grid">${assetCards}</ul></section>

    <section class="panel">
      <div class="panel-head"><h2 class="panel-title">섹션 구성 ${cur ? `<span class="badge badge-info">${esc(cur.name || cur.slug)}</span>` : ""}</h2>
        <span class="pill-row"><a class="btn btn-xs btn-ghost" href="${base}/admin/landing/preview${qv}" target="_blank">미리보기</a></span></div>
      <p class="panel-hint">스위치로 켜고 끄고, ▲▼ 로 순서를 바꾸고, 문구를 직접 고칩니다.
        <b>한 줄에 하나</b>라고 적힌 칸은 줄바꿈으로 항목을 나누고 <code>|</code> 로 칸을 나눕니다, 예: <code>가맹비 | 1,000만원 | 부가세 별도</code>.</p>
      <p class="panel-hint"><b>저장</b>은 초안에만 반영됩니다. 손님에게 보이려면 <b>발행</b>을 눌러야 합니다.</p>
      ${layoutEditor(base, lay, { catalog: LANDING_CATALOG, action: `${base}/admin/landing${qv}`,
        resetAction: `${base}/admin/landing/reset${qv}`, submitLabel: "초안 저장", upload: true,
        extra: `${hasDraft ? `<button type="submit" formaction="${base}/admin/landing/publish${qv}" class="btn btn-primary btn-sm">발행하기</button>
          <button type="submit" formaction="${base}/admin/landing/discard${qv}" class="btn btn-ghost btn-sm" data-confirm="편집한 초안을 버리고 발행본으로 되돌릴까요?">초안 버리기</button>` : ""}` })}
      <p class="panel-hint">저장과 동시에 발행하려면 <b>저장 → 발행하기</b> 순서로 두 번 누르세요.</p>
    </section>

    <section class="panel" id="pixel"><h2 class="panel-title">메타 광고 연결 (픽셀) ${assoc.meta_pixel_id ? `<span class="badge badge-ok">켜짐</span>` : `<span class="badge badge-muted">꺼짐</span>`}</h2>
      <p class="panel-hint">픽셀을 넣으면 "광고를 보고 온 사람이 신청했다"를 메타가 알게 되어, 잘 누르는 사람 대신 <b>신청할 만한 사람</b>을 찾는 데 도움이 됩니다.
        방문 · 상담 신청 완료 · 전화 누름만 알리고, <b>성함 · 연락처 · 문의 내용은 보내지 않습니다.</b> 모든 사본에 함께 적용됩니다.</p>
      <form method="post" action="${base}/admin/landing/pixel" class="stack-form compact">
        <label>픽셀 번호 <small>(메타 이벤트 관리자 → 데이터 세트 ID, 숫자만 · 비우면 꺼짐)</small>
          <input type="text" name="meta_pixel_id" value="${esc(assoc.meta_pixel_id || "")}" placeholder="예: 123456789012345" autocomplete="off" /></label>
        <button class="btn btn-primary btn-sm">저장</button></form>
      <p class="panel-hint">① 메타 광고를 만들 때 목표를 <b>잠재 고객</b>, 전환 위치를 <b>웹사이트</b>, 전환 이벤트를 <b>잠재 고객(Lead)</b>으로 고릅니다.
        ② 광고의 'URL 매개변수' 칸에 아래를 그대로 붙이면, 상담 DB 에서 <b>어느 광고가 계약까지 갔는지</b> 보입니다.</p>
      <input type="text" class="asset-url" value="${esc(URL_PARAMS)}" readonly data-select-all aria-label="광고에 붙일 URL 매개변수" />
      <p class="panel-hint">로그인한 상태에서는 픽셀이 나가지 않습니다. 확인할 때는 시크릿 창으로 랜딩을 열고 이벤트 관리자의 '이벤트 테스트'를 보세요.
        이벤트 관리자의 '자동 고급 매칭'은 신청자 연락처를 읽을 수 있으니 <b>꺼 두세요</b>.</p></section>

    <section class="panel"><h2 class="panel-title">상담 정보 보관 기간</h2>
      <p class="panel-hint">처리가 끝난 건(<b>계약</b>·<b>보류·종료</b>)은 이 기간이 지나면 매일 자동으로 지웁니다.
        진행 중인 건은 지우지 않습니다. 개인정보처리방침의 "상담 종료 시 파기" 약속을 사람 손이 아니라 시스템이 지키게 하는 장치입니다.</p>
      <form method="post" action="${base}/admin/landing/retention" class="stack-form compact">
        <label>보관 기간 <small>(일)</small><input type="number" name="days" value="${retention}" min="30" max="3650" required /></label>
        <button class="btn btn-primary btn-sm">저장</button></form></section>
  `;
  const body = await consoleShell(ctx, { title: "랜딩페이지 편집", sub: `공개 주소: <a href="${publicUrl}" target="_blank">${esc(prettyPath(publicUrl))}</a>${hasDraft ? ` · <b class="draft-mark">발행되지 않은 수정본 있음</b>` : ""}`, actions: `<a href="${base}/admin/leads" class="btn btn-primary btn-sm">상담 DB ${stats.total}건</a>`, active: "landing", body: inner });
  return html(layout({ title: "랜딩페이지 편집", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/layout-editor.js")}" defer></script><script src="${assetUrl("/js/upload-resize.js")}" defer></script>` }));
}

// 업종별 추가 질문의 답, 조직마다 항목이 달라 고정 열로 둘 수 없다. 이름 칸 아래에 함께 보여준다.
function parseExtra(l) {
  try { const o = JSON.parse(l.extra || ""); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function extraSummary(l) {
  const e = Object.entries(parseExtra(l));
  if (!e.length) return "";
  return `<ul class="lead-extra">${e.map(([k, v]) => `<li><span>${esc(k)}</span> ${esc(v)}</li>`).join("")}</ul>`;
}

const LEAD_BADGE = { new: "badge-wait", contacted: "badge-info", visit: "badge-brand", contract: "badge-ok", drop: "badge-neutral" };
const LEAD_PER_PAGE = 50;

// 상담 신청 DB, 이 제품이 파는 것의 실체. 목록·상태·메모·내보내기가 전부 여기 있다.
export async function adminLeads(ctx) {
  const { db, assoc, base, user, csrf, query } = ctx;
  const status = D.LEAD_STATUSES.includes(query.get("status")) ? query.get("status") : "";
  const page = Math.max(1, parseInt(query.get("page") || "1", 10) || 1);
  const [stats, funnels, utms, views, calls, byVariant, viewsByVariant, variants, since30] = await Promise.all([
    D.leadStats(db, assoc.id),
    D.leadFunnelStats(db, assoc.id),
    D.leadUtmStats(db, assoc.id, 90),
    D.landingViewsSince(db, assoc.id, 30),
    D.landingCallsSince(db, assoc.id, 30),
    D.leadCountsByVariant(db, assoc.id, 30),
    D.landingViewsByVariant(db, assoc.id, 30),
    D.listLandingVariants(db, assoc.id),
    D.countLeadsSince(db, assoc.id, 30),
  ]);
  const total = status ? null : stats.total;
  const leads = await D.listLeads(db, assoc.id, { status, limit: LEAD_PER_PAGE, offset: (page - 1) * LEAD_PER_PAGE });
  const pages = total != null ? Math.max(1, Math.ceil(total / LEAD_PER_PAGE)) : (leads.length === LEAD_PER_PAGE ? page + 1 : page);
  const rate = (n, d) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "-");

  const tab = (v, label, n) => `<a class="pill${status === v ? " pill-on" : ""}" href="${base}/admin/leads${v ? `?status=${v}` : ""}">${esc(label)}${n != null ? ` <b>${n}</b>` : ""}</a>`;
  const srcLabel = (l) => {
    const parts = [l.utm_source && `${l.utm_source}${l.utm_medium ? `/${l.utm_medium}` : ""}`, l.utm_campaign, l.utm_content].filter(Boolean);
    if (parts.length) return `<b>${esc(parts.join(" · "))}</b>`;
    if (l.referrer) { try { return esc(new URL(l.referrer).hostname); } catch { return esc(clip(l.referrer, 30)); } }
    return "직접·기타";
  };
  const rows = leads.length ? leads.map((l) => `<tr>
    <td><time>${esc(kstStamp(l.created_at, { year: false }))}</time>${l.variant ? `<br /><small class="badge badge-muted">${esc(l.variant)}</small>` : ""}</td>
    <td><strong>${esc(l.name)}</strong>${l.agree_marketing ? ` <span class="badge badge-muted">수신동의</span>` : ""}
      ${extraSummary(l)}
      ${l.message ? `<details class="lead-msg"><summary>문의 내용</summary><p>${esc(l.message)}</p></details>` : ""}</td>
    <td>${l.phone ? `<a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>` : "-"}</td>
    <td>${esc(l.region || "-")}<br /><small>${esc(l.budget || "")}</small></td>
    <td>${srcLabel(l)}${l.funnel ? `<br /><small>신고: ${esc(l.funnel)}</small>` : ""}</td>
    <td><span class="badge ${LEAD_BADGE[l.status] || "badge-muted"}">${esc(D.LEAD_STATUS_LABEL[l.status] || l.status)}</span>
      <form method="post" action="${base}/admin/leads/${l.id}/status" class="inline-form">
        <select name="status" data-autosubmit aria-label="${esc(l.name)} 상담 상태">${D.LEAD_STATUSES.map((s) => `<option value="${s}"${s === l.status ? " selected" : ""}>${esc(D.LEAD_STATUS_LABEL[s])}</option>`).join("")}</select>
        <button class="btn btn-xs btn-ghost">변경</button></form></td>
    <td><form method="post" action="${base}/admin/leads/${l.id}/memo" class="inline-form">
        <input type="text" name="memo" value="${esc(l.memo || "")}" maxlength="500" placeholder="상담 메모" aria-label="${esc(l.name)} 상담 메모" />
        <button class="btn btn-xs btn-ghost">저장</button></form>
      <span class="pill-row">
        <a class="btn btn-xs btn-ghost" href="${base}/admin/templates?lead=${l.id}">계약서 만들기</a>
        <form method="post" action="${base}/admin/leads/${l.id}/delete" class="inline-form" data-confirm="이 신청 건을 지울까요?&#10;개인정보는 복구할 수 없습니다."><button class="link-danger">삭제</button></form></span></td>
  </tr>`).join("") : `<tr><td colspan="7" class="empty">${status ? "해당 상태의 신청이 없습니다." : "아직 신청이 없습니다. 랜딩페이지를 알리면 여기에 쌓입니다."}</td></tr>`;

  const funnelRows = funnels.length
    ? funnels.map((f) => `<li><span>${esc(f.funnel)}</span><b>${f.n}건</b></li>`).join("")
    : `<li class="empty">집계할 기록이 없습니다.</li>`;
  const utmRows = utms.length
    ? utms.map((u) => {
      const done = u.n - u.fresh;   // 아직 연락하지 않은 신청은 계약이 될지 모르므로 판단에서 뺀다
      const note = done < 20 ? `<small class="thin-warn" title="연락한 신청이 20건 미만입니다. 우연히 높거나 낮게 나올 수 있어 아직 비교하지 마세요.">표본 부족</small>`
        : !u.contract && u.source !== "직접·기타" ? `<span class="badge badge-no">계약 없음, 점검</span>` : "";
      return `<tr><td>${esc(u.source)}${u.campaign ? ` · ${esc(u.campaign)}` : ""}${u.ad ? `<br /><small>${esc(u.ad)}</small>` : ""}</td>
        <td>${u.n}</td><td>${u.contract}</td><td><b>${rate(u.contract, done)}</b> ${note}</td><td>${u.visit}</td><td>${u.fresh}</td></tr>`;
    }).join("")
    : `<tr><td colspan="6" class="empty">아직 신청이 없습니다.</td></tr>`;
  // 사본별 전환율, 어느 문구가 실제로 신청을 만들었는지
  const leadByV = new Map(byVariant.map((r) => [r.variant, r.n]));
  const viewByV = new Map(viewsByVariant.map((r) => [r.variant, r.n]));
  const callByV = new Map(viewsByVariant.map((r) => [r.variant, r.calls || 0]));
  const variantRows = [{ slug: "", name: "기본 랜딩" }, ...variants.map((v) => ({ slug: v.slug, name: v.name || v.slug }))]
    .map((v) => {
      const n = leadByV.get(v.slug) || 0, w = viewByV.get(v.slug) || 0, c = callByV.get(v.slug) || 0;
      const thin = w < 100; // 표본이 얇으면 전환율은 우연이다
      return `<tr><td>${esc(v.name)}${v.slug ? `<br /><small>/l/${esc(v.slug)}</small>` : ""}</td>
        <td>${w.toLocaleString()}</td><td>${n.toLocaleString()}</td><td>${c.toLocaleString()}</td>
        <td><b>${rate(n + c, w)}</b>${thin ? ` <small class="thin-warn" title="방문 100회 미만입니다. 우연히 높거나 낮게 나올 수 있어 아직 비교하지 마세요.">표본 부족</small>` : ""}</td></tr>`;
    }).join("");

  const inner = `
    ${flashOf(query)}
    <div class="stat-cards">
      <div class="stat-card"><span class="stat-num">${stats.total}</span><span class="stat-label">전체 신청</span></div>
      <div class="stat-card${stats.fresh ? " stat-alert" : ""}"><span class="stat-num">${stats.fresh}</span><span class="stat-label">미처리(신규)</span></div>
      <div class="stat-card"><span class="stat-num">${stats.today}</span><span class="stat-label">오늘</span></div>
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">30일 전환율</span></div><span class="stat-num">${rate(since30 + calls, views)}</span>
        <div class="stat-delta mut">방문 ${views.toLocaleString()} · 신청 ${since30.toLocaleString()} · 전화 ${calls.toLocaleString()}</div></div>
      <div class="stat-card"><span class="stat-num">${stats.contract}</span><span class="stat-label">계약 성사</span></div>
    </div>
    <section class="panel"><div class="panel-head"><h2 class="panel-title">신청 목록 <span class="badge badge-muted">${leads.length}건</span></h2>
      <span class="pill-row">${tab("", "전체", stats.total)}${D.LEAD_STATUSES.map((s) => tab(s, D.LEAD_STATUS_LABEL[s])).join("")}</span></div>
      <div class="table-scroll"><table class="admin-table lead-table"><thead><tr>
        <th>신청 시각</th><th>성함</th><th>연락처</th><th>지역 · 예산</th><th>유입</th><th>상태</th><th>메모 · 처리</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      ${pager((p) => `${base}/admin/leads${qs({ status, page: p })}`, page, pages)}
      <p class="panel-hint">연락처는 개인정보입니다. 상담이 끝난 건은 보관 기간이 지나면 자동으로 지워집니다,
        기간은 <a href="${base}/admin/landing">랜딩 편집</a> 화면에서 바꿉니다.</p></section>
    <section class="panel" id="ads"><h2 class="panel-title">광고별 신청과 계약 <small>(최근 90일)</small></h2>
      <p class="panel-hint">신청은 많은데 계약이 없는 광고를 가려냅니다. 위 목록에서 <b>상태</b>를 바꿔 주셔야 맞게 나옵니다.
        계약률은 <b>계약 ÷ 연락을 시작한 신청</b>입니다. 광고비는 들어 있지 않으니 광고 관리 화면의 1건 비용과 함께 보세요.</p>
      <div class="table-scroll"><table class="admin-table"><thead><tr><th>광고</th><th>신청</th><th>계약</th><th>계약률</th><th>상담·방문까지</th><th>연락 전</th></tr></thead>
        <tbody>${utmRows}</tbody></table></div>
      <p class="panel-hint">링크에 <code>?utm_source=naver&amp;utm_campaign=봄모집&amp;utm_content=소재이름</code> 처럼 붙여 두면 광고마다 나뉩니다.
        메타 광고에 붙일 값은 <a href="${base}/admin/landing#pixel">랜딩 편집</a>에 있습니다.</p></section>
    <div class="dash-grid">
      <section class="panel"><h2 class="panel-title">유입 경로 <small>(신청자 자기신고)</small></h2>
        <p class="panel-hint">신청자가 직접 고른 값이라 참고용입니다. 정확한 판단은 위의 광고별 표로 하세요.</p>
        <ul class="funnel-list">${funnelRows}</ul></section>
    </div>
    <section class="panel"><h2 class="panel-title">랜딩별 성과 <small>(최근 30일)</small></h2>
      <p class="panel-hint">전환율은 <b>신청 + 전화</b>를 방문으로 나눈 값입니다. 모바일에서는 폼을 채우기보다 그냥 거는 사람이 많아,
        전화를 빼고 보면 실제보다 낮게 나옵니다. 방문 100회가 넘기 전에는 사본끼리 비교하지 마세요.</p>
      <div class="table-scroll"><table class="admin-table"><thead><tr><th>랜딩</th><th>방문</th><th>신청</th><th>전화</th><th>전환율</th></tr></thead>
        <tbody>${variantRows}</tbody></table></div></section>
  `;
  const body = await consoleShell(ctx, { title: `${assocTerms(assoc).consult} DB`, sub: `랜딩페이지로 들어온 상담 신청입니다. 연락 결과를 상태로 남기면 어디까지 진행됐는지 한눈에 보입니다.`, actions: `<a href="${base}/admin/leads.csv" class="btn btn-ghost btn-sm">CSV 내려받기</a><a href="${base}/admin/landing" class="btn btn-primary btn-sm">랜딩 편집</a>`, active: "leads", body: inner });
  return html(layout({ title: `${assocTerms(assoc).consult} DB`, assoc, base, user, body, csrf }));
}

export async function adminLeadsCsv(ctx) {
  const { db, assoc } = ctx;
  const leads = await D.listLeads(db, assoc.id, { limit: 5000 });
  // 추가 질문은 조직마다 다르다, 실제로 답이 들어온 질문만 열로 편다
  const extraKeys = [...new Set(leads.flatMap((l) => Object.keys(parseExtra(l))))].slice(0, 12);
  const LL = leadLabels(assoc);
  const rows = [["신청시각", "성함", "연락처", "이메일", LL.region, LL.budget, ...extraKeys, "유입경로", "광고출처", "매체", "캠페인", "광고", "유입페이지", "랜딩", "문의내용", "상태", "메모", "마케팅수신"],
    ...leads.map((l) => { const ex = parseExtra(l);
      return [kstStamp(l.created_at), l.name, l.phone, l.email, l.region, l.budget, ...extraKeys.map((k) => ex[k] || ""), l.funnel,
        l.utm_source, l.utm_medium, l.utm_campaign, l.utm_content, l.referrer, l.variant || "기본", l.message,
        D.LEAD_STATUS_LABEL[l.status] || l.status, l.memo, l.agree_marketing ? "동의" : ""]; })];
  const csv = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return text(csv, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads_${assoc.slug}.csv"`, "cache-control": "no-store" });
}
export async function businesses(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  const cat = query.get("category"), q = (query.get("q") || "").trim().slice(0, 60);
  const openOnly = query.get("open") === "1";
  const page = parseInt(query.get("page") || "1", 10) || 1;
  // A/B, 손님이 실제로 '찾는' 행동을 했을 때만 센다. 목록을 그냥 연 것은 찾기가 아니다.
  // 분류 칩 · 지도 점 수는 목록과 상관없어 처음부터 함께 묻는다(차례로 물으면 DB 왕복이 그만큼 쌓인다)
  const catsP = D.distinctCategories(db, assoc.id), mapNP = D.countBusinessMarkers(db, assoc.id);
  catsP.catch(() => {}); mapNP.catch(() => {});
  if (q || cat || openOnly) await countHomeGoal(ctx, "find");
  // "지금 영업중" 필터: 영업시간 문자열 기반이라 서버에서 계산, 페이지네이션 대신 넉넉히 가져와 거른다
  let { items, total, page: cur, pages } = await D.listBusinessesPaged(db, assoc.id, { category: cat, q, page: openOnly ? 1 : page, perPage: openOnly ? 1000 : 12 }); // open 필터는 서버 계산이라 넉넉히 (1000곳 초과 상권은 현실적으로 없음)
  if (openOnly) { items = items.filter((b) => openNow(b.hours) === true && !D.isDayOff(b)); total = items.length; cur = 1; pages = 1; }
  const cats = await catsP;
  const chips = `<a href="${base}/businesses${qs({ q })}" class="chip-filter${!cat && !openOnly ? " active" : ""}">전체</a>` +
    `<a href="${base}/businesses${qs({ q, open: "1" })}" class="chip-filter chip-open${openOnly ? " active" : ""}">지금 문 연 곳</a>` +
    `<button type="button" class="chip-filter chip-fav" id="favFilter" hidden>찜한 가게</button>` +
    cats.map((c) => `<a href="${base}/businesses${qs({ category: c.category, q })}" class="chip-filter${cat === c.category ? " active" : ""}">${esc(c.category)} <em>${c.n}</em></a>`).join("");
  const [mapN, covers] = await Promise.all([mapNP, D.coverImagesFor(db, items.map((b) => b.id))]);
  const cards = items.map((b) => businessCard(base, b, covers.get(b.id))).join("") || `<p class="empty">${openOnly ? "지금 문 연 가게가 없습니다." : q ? "검색 결과가 없습니다." : "등록된 점포가 없습니다."}</p>`;
  const body = `<section class="section page-top"><div class="container">
    <div class="section-head"><h1 class="section-title">가입 점포 안내</h1><p class="section-lead">총 ${total}곳</p></div>
    <form method="get" action="${base}/businesses" class="board-search"><input type="search" name="q" value="${esc(q)}" placeholder="점포·업종 검색" aria-label="점포·업종 검색" /><button class="btn btn-ghost btn-sm">검색</button></form>
    <div class="pg-switch">${viewSwitch(base, { on: "list", category: cat, q, mapN })}</div>
    <div class="chip-filters">${chips}</div>
    <!-- 눈에는 안 보이지만 읽어 주는 프로그램에는 들리는 제목.
         페이지 제목(h1) 다음에 가게 이름(h3)이 바로 오면 단계를 하나 건너뛴 것이 되어,
         목차만 훑어 내려가는 이용자가 "여기부터 목록" 이라는 신호를 못 받습니다. -->
    <h2 class="a11y-only">점포 목록</h2>
    <div class="market-grid" id="bizGrid">${cards}</div>
    ${openOnly ? "" : pager((i) => `${base}/businesses${qs({ category: cat, q, page: i })}`, cur, pages)}
  </div></section>`;
  // 구조화 데이터: 점포 목록(ItemList) + 빵부스러기 → 검색엔진이 디렉터리 구조·구성원 인식
  const startPos = openOnly ? 0 : (cur - 1) * 12;
  const listLd = {
    "@context": "https://schema.org", "@type": "ItemList",
    itemListElement: items.map((b, i) => ({ "@type": "ListItem", position: startPos + i + 1, url: `${ORIGIN}${base}/business/${encodeURIComponent(b.slug)}`, name: b.name })),
  };
  const crumbLd = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: assoc.name, item: `${ORIGIN}${base}/` },
      { "@type": "ListItem", position: 2, name: "가입 점포", item: `${ORIGIN}${base}/businesses` },
    ],
  };
  const desc = `${assoc.name} 가입 점포 ${total}곳${cat ? ` · ${cat}` : ""}, 우리 동네 상권을 업종별로 한눈에.`;
  return html(layout({ title: cat ? `가입 점포 · ${cat}` : "가입 점포", assoc, base, user, body, activeNav: `${base}/businesses`, csrf, description: desc, jsonLd: [listLd, crumbLd], scripts: `<script src="${assetUrl("/js/fav.js")}" defer></script>` }));
}

export async function businessDetail(ctx) {
  const { db, env, assoc, base, user, params, csrf } = ctx;
  // A/B, 이 방문이 어느 홈 사본에서 시작됐는지 세어 둔다. "그 홈이 가게를 보게 만드는가".
  await countHomeGoal(ctx, "bizview");
  const b = await D.getBusinessBySlug(db, assoc.id, params.slug);
  // 이 가게가 몇 번 보였는지도 따로 센다, 상인회가 사장님께 보여 줄 숫자다.
  // 봇·연타를 거르는 잣대는 위 홈 성과와 같은 것을 써야 숫자끼리 비교가 된다.
  if (b && b.status === "approved" && countable(ctx, "biz:" + b.id, "bizview"))
    await D.bumpBusinessView(db, b.id, assoc.id).catch(() => {});
  const canSee = b && (b.status === "approved" || (user && (user.id === b.owner_id || user.role === "SUPERADMIN" || (user.role === "ADMIN" && user.association_id === assoc.id))));
  if (!canSee) return notFoundResponse(ctx);
  const [media, prods, coupons, updates, others] = await Promise.all([
    D.listMedia(db, b.id), D.listProducts(db, b.id), D.listActiveCoupons(db, b.id), D.listUpdates(db, b.id, 5),
    D.listSameCategory(db, assoc.id, b.category, b.id, 3), // 같은 업종 추천 (상권 내 순환)
  ]);
  const otherCovers = others.length ? await D.coverImagesFor(db, others.map((x) => x.id)) : new Map();
  const images = media.filter((m) => m.kind === "image");
  const vids = media.filter((m) => m.kind === "video" || m.kind === "embed");
  const gallery = (arr) => arr.length ? `<div class="gallery">${arr.map((m) => galleryItem(m)).join("")}</div>` : "";
  const productGrid = prods.length ? `<h2 class="biz-section-title">제품·메뉴</h2>
    <div class="product-grid">${prods.map((p) => `<figure class="product-card${p.sold_out ? " is-sold" : ""}">
      <div class="product-photo">${p.image ? `<img src="${esc(mediaUrl(p.image))}" alt="${esc(p.name)}" loading="lazy" />` : `<span class="product-noimg">${TAG_SVG}</span>`}${p.sold_out ? `<span class="product-sold">품절</span>` : ""}</div>
      <figcaption><div class="product-caption-top"><strong class="product-name">${esc(p.name)}</strong>${p.price ? `<span class="product-price">${esc(p.price)}</span>` : ""}</div>${p.description ? `<p class="product-desc">${esc(p.description)}</p>` : ""}</figcaption>
    </figure>`).join("")}</div>` : "";
  const pending = b.status !== "approved" ? `<div class="flash flash-warn">이 페이지는 ${statusBadge(b.status)} 상태입니다.</div>` : "";
  // 가게 소식 (한 줄 피드)
  const updateFeed = updates.length ? `<h2 class="biz-section-title">가게 소식</h2>
    <ul class="update-feed">${updates.map((u) => `<li class="update-item">
      ${u.image ? `<img class="update-img" src="${esc(mediaUrl(u.image))}" alt="" loading="lazy" />` : ""}
      <div class="update-body"><p>${esc(u.body)}</p><time>${esc(kstDate(u.created_at, "."))}</time></div></li>`).join("")}</ul>` : "";
  // 이런 가게는 어때요 (같은 업종)
  const recommend = others.length ? `<h2 class="biz-section-title">이런 가게는 어때요</h2>
    <div class="market-grid recommend-grid">${others.map((x) => businessCard(base, x, otherCovers.get(x.id))).join("")}</div>` : "";
  // 쿠폰: 매장에서 화면 제시 방식 (결제·발급 없음)
  const couponSection = coupons.length ? `<h2 class="biz-section-title">쿠폰·혜택</h2>
    <div class="coupon-grid">${coupons.map((c) => `<div class="coupon-card">
      <span class="coupon-punch" aria-hidden="true"></span>
      <strong class="coupon-title">${esc(c.title)}</strong>
      ${c.terms ? `<span class="coupon-terms">${esc(c.terms)}</span>` : ""}
      <span class="coupon-meta">${c.valid_until ? `${esc(c.valid_until.replace(/-/g, "."))}까지` : "기한 없음"} · 매장에서 이 화면을 보여주세요</span>
    </div>`).join("")}</div>` : "";
  // 오시는 길: 좌표가 있으면 미니 지도 (브랜드 핀 재사용)
  const naverKey = assoc.map_client_id || env.NAVER_MAP_CLIENT_ID;
  const hasGeo = b.lat != null && b.lng != null && naverKey;
  // 네이버 플레이스 링크가 있으면 검색 대신 그 가게 페이지로 직행 (리뷰·길찾기 정확)
  const naverLink = b.sns_naver || `https://map.naver.com/p/search/${encodeURIComponent(b.address || b.name)}`;
  const wayToCome = b.lat != null && b.lng != null ? `<h2 class="biz-section-title">오시는 길</h2>
    ${hasGeo ? `<div id="bizMap" class="biz-map" data-lat="${b.lat}" data-lng="${b.lng}" data-name="${esc(b.name)}">${mapSkeleton(1)}</div>` : ""}
    <p class="biz-way">${b.address ? `${PIN_SVG} ${esc(b.address)} · ` : ""}<a href="${esc(naverLink)}" target="_blank" rel="noopener">네이버 지도에서 길찾기 →</a></p>` : "";
  // 대표 사진, 맨 앞 사진 한 장을 이름 위에 크게. 없으면 이 자리가 아예 없다.
  // 회색 상자를 남기면 '아직 아무것도 없는 가게' 라고 먼저 말하는 셈이다.
  const coverShot = images[0]
    ? `<span class="biz-cover"><img src="${esc(mediaUrl(images[0].filename))}" alt="${esc(b.name)} 대표 사진" /></span>`
    : "";
  // 손님 화면을 보다가 빈 데를 발견했을 때, 관리 화면을 다시 찾아 들어가야 하면 아무도 안 고친다.
  // 그래서 **로그인한 관리자·그 가게 사장님에게만** 고치러 가는 줄을 여기 붙인다.
  // 손님에게는 이 줄이 아예 그려지지 않는다, 권한은 화면이 아니라 여기서 정한다.
  const isOwnerOfBiz = !!(user && b.owner_id && user.id === b.owner_id);
  const canEditBiz = !!(user && (user.role === "ADMIN" || user.role === "SUPERADMIN" || isOwnerOfBiz));
  const missingHere = canEditBiz ? [
    !images.length && "사진", !b.description && "소개", !b.address && "주소",
    !b.phone && "전화", !b.hours && "영업시간",
  ].filter(Boolean) : [];
  const body = `
  <section class="biz-hero"><div class="container biz-hero-inner">${pending}
    <div class="biz-hero-lead">
      ${coverShot}
      <span class="chip chip-light">${esc(b.category)}</span>${bizStatusBadge(b)}<h1>${esc(b.name)}</h1>
      <p class="biz-desc">${esc(b.description || "소개가 곧 등록됩니다.")}</p>
      <div class="biz-actions">
        <button type="button" class="btn btn-share" data-share data-share-title="${esc(b.name)}, ${esc(assoc.name)}">${SHARE_SVG} 가게 공유하기</button>
        ${snsButtons(b)}
      </div>
      ${canEditBiz ? `<p class="owner-edit"><a class="btn btn-outline btn-sm" href="${base}/admin/business/${b.id}">${
        isOwnerOfBiz ? "내 가게 정보 고치기" : "이 가게 정보 고치기"} →</a>
        <span class="owner-edit-why">${missingHere.length
          ? `${esc(missingHere.slice(0, 3).join(" · "))}${missingHere.length > 3 ? ` 외 ${missingHere.length - 3}개` : ""} 가 비어 있습니다`
          : "손님에게 보이는 화면입니다"}</span></p>` : ""}
    </div>
    <aside class="biz-panel">
      <ul class="biz-contact">
        ${b.address ? `<li>${PIN_SVG}<span class="bc-label">주소</span><span class="bc-val">${esc(b.address)}</span></li>` : ""}${b.phone ? `<li>${PHONE_SVG}<span class="bc-label">전화</span><a class="bc-val" href="tel:${esc(b.phone)}">${esc(b.phone)}</a></li>` : ""}${b.hours ? `<li>${CLOCK_SVG}<span class="bc-label">영업시간</span><span class="bc-val">${esc(b.hours)}</span></li>` : ""}
      </ul>
      <div class="biz-panel-actions">
        ${b.phone ? `<a class="btn btn-primary btn-block" href="tel:${esc(b.phone)}">전화 걸기</a>` : ""}
        ${b.address || b.lat != null ? `<a class="btn btn-ghost btn-block" href="${esc(b.sns_naver || `https://map.naver.com/p/search/${encodeURIComponent(b.address || b.name)}`)}" target="_blank" rel="noopener">길찾기</a>` : ""}
      </div>
    </aside></div></section>
  <section class="section"><div class="container">
    ${updateFeed}
    ${couponSection}
    ${productGrid}
    ${images.length ? `<h2 class="biz-section-title">사진</h2>${gallery(images)}` : ""}
    ${vids.length ? `<h2 class="biz-section-title">영상</h2>${gallery(vids)}` : ""}
    ${!media.length && !prods.length ? `<p class="empty">아직 등록된 제품·사진이 없습니다.</p>` : ""}
    ${wayToCome}
    ${recommend}
    <div class="section-more"><a href="${base}/businesses" class="btn btn-ghost btn-sm">← 다른 점포 보기</a></div>
  </div></section>`;
  const cover = images[0] || null; // 카톡 공유 미리보기용 대표 사진
  // 검색엔진 구조화 데이터: 네이버·구글이 가게 정보(주소·전화·좌표)를 리치 결과로 노출
  const pageUrl = `${ORIGIN}${base}/business/${encodeURIComponent(b.slug)}`;
  const coverUrl = cover ? mediaUrl(cover.thumb || cover.filename) : "";
  const ld = [{
    "@context": "https://schema.org", "@type": "LocalBusiness",
    name: b.name, url: pageUrl,
    ...(b.description ? { description: b.description } : {}),
    ...(b.phone ? { telephone: b.phone } : {}),
    ...(b.address ? { address: { "@type": "PostalAddress", streetAddress: b.address, addressCountry: "KR" } } : {}),
    ...(b.lat != null && b.lng != null ? { geo: { "@type": "GeoCoordinates", latitude: b.lat, longitude: b.lng } } : {}),
    ...(b.hours ? { openingHours: b.hours } : {}),
    ...(coverUrl ? { image: /^https?:\/\//.test(coverUrl) ? coverUrl : ORIGIN + coverUrl } : {}),
    // sameAs: 네이버 플레이스·SNS, 검색엔진이 동일 가게임을 인식 (지역 검색 신뢰도)
    ...((() => { const s = [b.sns_naver, b.sns_instagram, b.sns_youtube, b.sns_blog, b.sns_kakao].filter(Boolean); return s.length ? { sameAs: s } : {}; })()),
    parentOrganization: { "@type": "Organization", name: assoc.name, url: `${ORIGIN}${base}/` },
  }, {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: assoc.name, item: `${ORIGIN}${base}/` },
      { "@type": "ListItem", position: 2, name: "가입 점포", item: `${ORIGIN}${base}/businesses` },
      { "@type": "ListItem", position: 3, name: b.name, item: pageUrl },
    ],
  }];
  return html(layout({ title: b.name, assoc, base, user, body, activeNav: `${base}/businesses`, csrf,
    description: clip(b.description) || `${assoc.name} · ${b.category} · ${b.name}`,
    ogImage: cover ? (cover.thumb || cover.filename) : "",
    jsonLd: ld,
    scripts: `${media.length ? `<script src="${assetUrl("/js/viewer.js")}" defer></script>` : ""}<script src="${assetUrl("/js/share.js")}" defer></script>${hasGeo ? `<script defer src="https://oapi.map.naver.com/openapi/v3/maps.js?${esc(env.NAVER_MAP_PARAM || "ncpClientId")}=${esc(naverKey)}"></script><script src="${assetUrl("/js/map.js")}" defer></script>` : ""}` }));
}

export function loginForm(ctx) {
  // 카카오 로그인은 열쇠가 등록된 때에만 보인다, 없는데 단추만 있으면 눌러도 막다른 길이다.
  const kakaoOn = kakaoReady(ctx.env);
  const nextQ = safeNext(ctx.query && ctx.query.get ? ctx.query.get("next") : "") ? `?next=${encodeURIComponent(ctx.query.get("next"))}` : "";
  const { env, query, csrf, assoc, base = "" } = ctx;
  // 전자계약만 쓰는 조직·플랫폼 전역에서 "상인회 회원 로그인"은 남의 옷이다
  const esign = assoc && assoc.kind === "esign";
  const sub = esign ? "계약서를 만들고 보내는 분들의 로그인" : assoc ? "상인회 회원·관리자 로그인" : "로그인 후 이용하실 수 있습니다";
  // 서명 링크를 눌렀다가 로그인 화면으로 온 사람은, 로그인이 끝나면 그 문서로 돌아가야 한다
  const nextTo = safeNext(query.get("next") || "");
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead("로그인", sub, assoc)}
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <form method="post" action="${base}/login" class="stack-form">
      ${nextTo ? `<input type="hidden" name="next" value="${esc(nextTo)}" />` : ""}
      <label>이메일 또는 휴대폰 번호
        <input type="text" name="login" required autocomplete="username" inputmode="email"
          placeholder="${esign ? "name@company.co.kr" : "name@example.com"}" />
        ${esign ? "" : `<small class="txt-muted">이메일이 없으시면 상인회에 등록된 휴대폰 번호로 들어오세요.</small>`}</label>
      <label>비밀번호<input type="password" name="password" required autocomplete="current-password" /></label>
      <details class="totp-login"><summary>2단계 인증을 쓰고 계신가요?</summary>
        <label>인증 앱의 6자리 코드<input type="text" name="totp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" placeholder="000000" /></label></details>
      ${turnstileWidget(env)}
      <button class="btn btn-primary btn-block">로그인</button>
    </form>
    ${kakaoOn ? `<div class="kko-wrap">
      <a class="btn-kakao" href="${base}/auth/kakao${nextQ}">${KAKAO_MARK}카카오로 로그인</a>
      <p class="kko-note">비밀번호 없이 들어옵니다. 상인회에 등록된 번호와 카카오 번호가 같으면 바로 연결됩니다.</p>
    </div>` : ""}
    <p class="auth-note"><a href="${base}/forgot">비밀번호를 잊으셨나요?</a></p>
    ${assoc && assoc.kind === "merchant" ? `<p class="auth-note">아직 회원이 아니신가요? <a href="${base}/register">회원 신청하기</a></p>`
      : assoc ? "" : `<p class="auth-note">계정이 없으신가요? <a href="/esign/signup">전자계약 시작하기</a></p>`}
    </div></div></section>`;
  return html(layout({ title: "로그인", assoc: ctx.assoc, base: ctx.base, body, csrf, scripts: turnstileScript(env), authScreen: true, noIndex: true }));
}

// 카카오로 들어왔는데 2단계 인증을 켠 계정일 때, 6자리 코드만 묻는 화면
export function loginCodeForm(ctx) {
  const { query, csrf, assoc, base = "" } = ctx;
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead("2단계 인증", "카카오 확인이 끝났습니다. 인증 앱의 6자리 코드를 넣어 주세요.", assoc)}
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <form method="post" action="${base}/login/code" class="stack-form">
      <label>인증 앱의 6자리 코드<input type="text" name="totp" required autofocus inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="000000" /></label>
      <button class="btn btn-primary btn-block">확인하고 들어가기</button>
    </form>
    <p class="auth-note"><a href="${base}/login">다른 방법으로 로그인</a></p>
    </div></div></section>`;
  return html(layout({ title: "2단계 인증", assoc: ctx.assoc, base: ctx.base, body, csrf, authScreen: true, noIndex: true }));
}

const flashOf = (q) => flash(q.get("msg") || "", q.get("err") ? "err" : "ok");
// '2026.09.21 (월)', 티켓 카드 머리띠의 날짜 표기 (레퍼런스와 같은 꼴)
const DOW = "일월화수목금토";
export function ymdDow(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ""));
  if (!m) return String(ymd || "");
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${m[1]}.${m[2]}.${m[3]} (${DOW[d.getUTCDay()]})`;
}
// 'N일 남음' · '오늘까지' · 'N일 지남', 기한을 오늘과 견줘 사람 말로
export function daysLeftText(due, today) {
  const a = Date.parse(String(due).slice(0, 10) + "T00:00:00Z"), b = Date.parse(String(today).slice(0, 10) + "T00:00:00Z");
  if (!(a >= 0) || !(b >= 0)) return "";
  const n = Math.round((a - b) / 86400000);
  return n > 0 ? `${n}일 남음` : n === 0 ? "오늘까지" : `${-n}일 지남`;
} // get() 이 이미 디코드, 이중 디코드는 %25 등에서 URIError
// 디자인 v2: 인증 카드 브랜드 아이콘 헤더
// 로그인·가입·비밀번호 찾기 카드의 머리. 상인회 화면이면 그 상인회의 간판을 쓴다,
// 여기만 회색 상자 아이콘이면, 사장님은 "여기가 우리 상인회 맞나" 하는 화면에서
// 비밀번호를 넣게 된다. 간판이 없는 플랫폼 화면에서만 기본 아이콘으로 돌아간다.
const authHead = (title, sub, assoc = null) => {
  const logo = brandLogo(assoc, { wide: true, cls: "auth-logo", w: 108, h: 44 });
  return `<div class="auth-head">${logo
    ? `<span class="auth-brand">${logo}</span>`
    : `<span class="mark auth-mark">${STOREFRONT_SVG}</span>`}
    <h1 class="auth-title">${esc(title)}</h1><p class="auth-sub">${esc(sub)}</p></div>`;
};

// 목록과 지도는 **같은 것을 다르게 보는 것**이지 다른 화면이 아니다.
// 그래서 두 화면 위에 같은 자리, 같은 모양의 전환 단추를 둔다. 지금 고른 업종과 검색어를
// 그대로 들고 넘어간다, 넘어갈 때마다 조건이 풀리면 손님은 두 번째부터는 안 누른다.
//
// 지도 쪽에는 찍히는 가게 수를 함께 적는다. 좌표가 아직 없는 가게는 지도에 못 나오는데,
// 그걸 말 안 하고 빈 지도를 보여 주면 손님은 '고장' 으로 읽는다.
function viewSwitch(base, { on, category = "", q = "", mapN = null }) {
  const keep = qs({ category, q });
  const tab = (href, label, active, extra = "") =>
    `<a href="${href}" class="view-tab${active ? " active" : ""}"${active ? ' aria-current="page"' : ""}>${label}${extra}</a>`;
  return `<div class="view-switch" role="group" aria-label="보기 방식">
    ${tab(`${base}/businesses${keep}`, "목록", on === "list")}
    ${tab(`${base}/map${keep}`, "지도", on === "map", mapN == null ? "" : ` <em>${mapN}</em>`)}
  </div>`;
}

// ================= 점포 지도 =================
export async function mapPage(ctx) {
  const { db, env, assoc, base, user, query, csrf } = ctx;
  await countHomeGoal(ctx, "find"); // 지도를 여는 것 자체가 '가까운 가게 찾기' 다
  const cat = query.get("category");
  // 목록에서 검색해 두고 지도로 넘어오면 그 검색어가 살아 있어야 한다.
  // 여기서 풀어 버리면 손님은 "지도로 보기" 를 한 번 눌러 보고 다시는 안 누른다.
  const q = (query.get("q") || "").trim().slice(0, 60);
  let markers = await D.listBusinessMarkers(db, assoc.id);
  if (cat) markers = markers.filter((m) => m.category === cat);
  if (q) {
    const k = q.replace(/\s+/g, "").toLowerCase();
    const has = (v) => String(v || "").replace(/\s+/g, "").toLowerCase().includes(k);
    markers = markers.filter((m) => has(m.name) || has(m.category) || has(m.address));
  }
  const cats = await D.distinctCategories(db, assoc.id);
  const naver = assoc.map_client_id || env.NAVER_MAP_CLIENT_ID; // 상인회 전용 지도 키 우선
  const chips = `<a href="${base}/map${qs({ q })}" class="chip-filter${!cat ? " active" : ""}">전체</a>` +
    cats.map((c) => `<a href="${base}/map${qs({ category: c.category, q })}" class="chip-filter${cat === c.category ? " active" : ""}">${esc(c.category)}</a>`).join("");
  const listRows = markers.length ? markers.map((m) => `<li class="map-store scard" data-lat="${m.lat}" data-lng="${m.lng}">
      <a href="${base}/business/${esc(m.slug)}" class="map-store-name">${esc(m.name)}</a><span class="chip s-cat">${esc(m.category)}</span>
      ${m.address ? `<span class="map-store-addr">${PIN_SVG} ${esc(m.address)}</span>` : ""}
      <a class="map-store-link" href="${esc(m.sns_naver || `https://map.naver.com/p/search/${encodeURIComponent(m.address || m.name)}`)}" target="_blank" rel="noopener">네이버 지도에서 열기 →</a></li>`).join("")
    : `<li class="empty">지도에 표시할 좌표가 등록된 점포가 없습니다.</li>`;
  // 키가 없을 때의 자리는 아래 mapCanvas 가 맡는다, 여기서는 실제 지도만 만든다.
  // (예전에는 이 삼항의 else 쪽에도 안내 상자가 있었는데, mapArea 가 갈라지면서
  //  영영 그려지지 않는 죽은 가지가 됐다. 죽은 가지를 남겨 두면 다음 사람이 그걸 고친다.)
  //
  // 자리를 **빈 채로 두지 않는다.** 네이버 지도 스크립트가 안 실리면 높이 60vh 짜리
  // 흰 네모가 휴대폰 화면을 거의 다 덮는다, 손님에게는 '고장' 으로 읽힌다.
  // 지도가 그려지면 map.js 가 이 안을 비운다.
  const mapEl = `<div id="storeMap" class="store-map" data-center-lat="${assoc.map_lat}" data-center-lng="${assoc.map_lng}" data-zoom="${assoc.map_zoom}" data-base="${esc(base)}">${mapSkeleton(markers.length)}</div>`;
  // defer 를 빼면 남의 서버 스크립트 하나가 우리 화면의 자바스크립트를 **전부** 붙잡는다
  // (6초 늦은 스크립트로 실측: 6,055ms → 0ms).
  const loader = naver ? `<script defer src="https://oapi.map.naver.com/openapi/v3/maps.js?${esc(env.NAVER_MAP_PARAM || "ncpClientId")}=${esc(naver)}"></script><script src="${assetUrl("/js/map.js")}" defer></script>` : "";
  const markerData = markers.map((m) => ({ name: m.name, slug: m.slug, category: m.category, lat: m.lat, lng: m.lng, address: m.address || "", phone: m.phone || "" }));
  // 지도 키가 없으면 예전에는 안내 줄 하나와 카드 목록뿐이라, 지도 화면인데 지도가 없었다.
  // 골목과 위치를 그린 자리를 두어 '여기가 지도' 임을 보이게 한다, 키를 넣으면 그 자리에 실제 지도가 들어온다.
  const mapArea = naver ? mapEl : mapCanvas(markers.length);
  const body = `<section class="section pubpage"><div class="container">
    <div class="pg-head"><div><h1 class="pg-title">가입 점포 지도</h1>
      <p class="pg-sub">${esc(assoc.name)} 가입 점포 ${markers.length}곳${q ? ` · ‘${esc(q)}’ 검색 결과` : ""}</p></div></div>
    <div class="pg-switch">${viewSwitch(base, { on: "map", category: cat || "", q })}</div>
    <div class="pg-tools"><div class="chip-filters">${chips}</div></div>${mapArea}
    <ul class="map-list sgrid grow">${listRows}</ul>
    <script type="application/json" id="mapData">${JSON.stringify(markerData).replace(/</g, "\\u003c")}</script>
  </div></section>`;
  return html(layout({ title: "점포 지도", assoc, base, user, body, activeNav: `${base}/map`, csrf, scripts: loader }));
}

// ================= 공지 =================
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.5" r="2.6"/><circle cx="17.5" cy="18.5" r="2.6"/><path d="M8.4 10.8l6.8-4M8.4 13.2l6.8 4"/></svg>';
const CHEV_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
const BELL_SVG = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 20a2 2 0 0 1-3.4 0"/></svg>';
const SEND_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>';
const DOC_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></svg>';
const noticeIco = (n) => n.pinned ? BELL_SVG : (/모집|참여|이벤트/.test(n.tag) ? SEND_SVG : DOC_SVG);
// pick 을 주면 각 줄 앞에 고르기 칸이 붙는다, 관리자가 목록을 보다가 그 자리에서
// 지우거나 고정할 수 있게. 손님에게는 이 칸이 아예 그려지지 않는다.
// 사진이 붙은 공지, 카드로 선다. 포스터는 **자르지 않고 가운데를 맞춰** 담는다.
//
// 상인회가 올리는 사진은 대부분 포스터다. 4:3 으로 깎으면 날짜와 장소가 날아가는데,
// 그걸 보여주려고 올린 것이다. 그래서 사진 칸은 비율만 잡아 두고 contain 으로 넣는다,
// 가로 사진은 좌우가, 세로 포스터는 위아래가 바탕색으로 남는다. 잘리는 것보다 낫다.
function noticeCards(base, list) {
  return list.map((n) => {
    const img = D.noticeImages(n)[0] || "";
    const lead = clip(String(n.body || "").replace(/\s+/g, " ").trim(), 70);
    return `<a class="nc-card" href="${base}/notices/${n.id}">
      <span class="nc-shot"><img src="${esc(mediaUrl(img))}" alt="" loading="lazy" /></span>
      <span class="nc-body">
        <span class="nc-meta"><b class="nc-tag">${esc(n.tag)}</b><time>${esc(kstDate(n.created_at, "."))}</time></span>
        <strong class="nc-title">${n.pinned ? '<em class="pin-mini">고정</em>' : ""}${esc(n.title)}</strong>
        ${lead ? `<span class="nc-lead">${esc(lead)}</span>` : ""}
      </span></a>`;
  }).join("");
}
// 분류마다 색 한 쌍. 분류는 상인회가 직접 적는 자유 글자라 무엇이 올지 모른다,
// 자주 쓰는 넷만 알아보고, 나머지는 기본색(소식)으로 둔다. 색을 못 찾아도 화면은 선다.
const tagTone = (t) => /행사|축제|장터/.test(t) ? "t-ev"
  : /안내|모집|참여|이벤트/.test(t) ? "t-in"
  : /교육|강좌|설명회/.test(t) ? "t-ed" : "t-nw";
// 공지 목록 화면(/notices)의 한 줄, 홈의 줄보다 크게 본다.
//
// 홈은 "그런 공지가 있다"만 알리면 되지만, 이 화면은 손님이 **무엇을 열어 볼지 고르는**
// 자리다. 그런데 여덟 건 중 넷은 회색 서류 아이콘이라 눌러 보기 전엔 무슨 글인지 알 수
// 없었고, 사진이 붙은 넷도 썸네일이 92px 이라 포스터 글씨가 안 읽혔다. 그래서 셋을 고친다,
// 사진을 136px 로 키우고(세로 포스터도 contain 이라 안 잘린다), 사진이 없는 공지는
// 분류 색 타일로 세우고, 제목 아래에 본문 첫 줄을 한 줄 붙인다.
function noticeRowsBig(base, list, pick = false) {
  if (!list.length) return `<li class="empty">등록된 공지가 없습니다.</li>`;
  return list.map((n) => {
    const img = D.noticeImages(n)[0] || "";
    const tone = tagTone(n.tag);
    const sum = clip(String(n.body || "").replace(/\s+/g, " ").trim(), 62);
    return `<li${pick ? ' class="has-pick"' : ""}>${pick
      ? `<label class="rowpick"><input type="checkbox" name="ids" value="${n.id}" form="noticePick" aria-label="${esc(n.title)} 고르기" /></label>`
      : ""}<a href="${base}/notices/${n.id}">
      ${img
        ? `<span class="nl-th"><img src="${esc(mediaUrl(img))}" alt="" loading="lazy" /></span>`
        : `<span class="nl-th nl-flat ${tone}"><b>${esc(n.tag)}</b></span>`}
      <span class="notice-main">
        <span class="nl-head"><b class="nl-chip ${tone}">${esc(n.tag)}</b><time>${esc(kstDate(n.created_at, "."))}</time></span>
        <span class="notice-title">${n.pinned ? '<em class="pin-mini">고정</em>' : ""}${esc(n.title)}</span>
        ${sum ? `<span class="nl-sum">${esc(sum)}</span>` : ""}
      </span>
      <span class="notice-chev">${CHEV_SVG}</span></a></li>`;
  }).join("");
}
function noticeRows(base, list, pick = false) {
  return list.length ? list.map((n) => `<li${pick ? ' class="has-pick"' : ""}>${pick
    ? `<label class="rowpick"><input type="checkbox" name="ids" value="${n.id}" form="noticePick" aria-label="${esc(n.title)} 고르기" /></label>`
    : ""}<a href="${base}/notices/${n.id}">
    ${n.image ? `<img class="notice-ico notice-thumb-img" src="${esc(mediaUrl(n.image))}" alt="" loading="lazy" />` : `<span class="notice-ico${n.pinned ? " is-pinned" : ""}${/모집|참여|이벤트/.test(n.tag) ? " is-recruit" : ""}">${noticeIco(n)}</span>`}
    <span class="notice-main">
      <span class="notice-title">${n.pinned ? '<em class="pin-mini">고정</em>' : ""}${esc(n.title)}</span>
      <span class="notice-meta">${esc(n.tag)} · ${esc(kstDate(n.created_at, "."))}</span>
    </span>
    <span class="notice-chev">${CHEV_SVG}</span></a></li>`).join("")
    : `<li class="empty">등록된 공지가 없습니다.</li>`;
}
// 공지 RSS 피드, 구독기·네이버 수집용 (layout 의 rel=alternate 로 자동 발견)
export async function noticesFeed(ctx) {
  const { db, assoc, base } = ctx;
  const items = await D.listNotices(db, assoc.id, 20);
  const x = (s) => String(s == null ? "" : s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
  const link = ORIGIN + base;
  const rfc822 = (t) => new Date(String(t).replace(" ", "T") + "Z").toUTCString();
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${x(assoc.name)} 공지·소식</title>
<link>${x(link + "/notices")}</link>
<description>${x(assoc.tagline || assoc.name + " 공지사항")}</description>
<language>ko</language>
${items.map((n) => `<item><title>${x(n.title)}</title><link>${x(`${link}/notices/${n.id}`)}</link><guid isPermaLink="true">${x(`${link}/notices/${n.id}`)}</guid><pubDate>${rfc822(n.created_at)}</pubDate><category>${x(n.tag)}</category><description>${x(clip(n.body, 300))}</description></item>`).join("\n")}
</channel></rss>`;
  return new Response(rss, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=600" } });
}
export async function notices(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  // 공지를 올리는 자리는 관리 화면이다, 관리자에게만 그 길을 보여 준다
  const canAdmin = !!user && (user.role === "ADMIN" || user.role === "SUPERADMIN");
  const page = parseInt(query.get("page") || "1", 10) || 1;
  const q = (query.get("q") || "").trim().slice(0, 60), tag = (query.get("tag") || "").trim().slice(0, 20);
  const { items, total, page: cur, pages } = await D.listNoticesPaged(db, assoc.id, { page, q: q || null, tag: tag || null });
  const tags = await D.distinctNoticeTags(db, assoc.id);
  const chips = `<a href="${base}/notices${qs({ q })}" class="chip-filter${!tag ? " active" : ""}">전체</a>` +
    tags.map((t) => `<a href="${base}/notices${qs({ tag: t.tag, q })}" class="chip-filter${tag === t.tag ? " active" : ""}">${esc(t.tag)} <em>${t.n}</em></a>`).join("");
  // 검색·거르기를 먼저, 목록이 그다음. 아무것도 없을 때는 회색 한 줄 대신 안내 카드.
  const emptyNote = q || tag
    ? emptyCard("notice", "조건에 맞는 공지가 없습니다", "검색어나 분류를 바꿔 보세요.",
        `<a class="btn btn-ghost" href="${base}/notices">전체 공지 보기</a>`)
    : emptyCard("notice", "아직 올라온 공지가 없습니다",
        "총회 안내·행사·휴무처럼 손님과 회원이 알아야 할 소식이 여기에 쌓입니다.",
        canAdmin ? `<a class="btn btn-primary" href="${base}/admin#s-content">공지 올리러 가기</a>` : "");
  const body = `<section class="section pubpage"><div class="container">
    <div class="pg-head"><div><h1 class="pg-title">공지·소식</h1>
      <p class="pg-sub">상인회가 알리는 소식입니다. 누구나 볼 수 있습니다. 총 ${total}건</p></div>
      ${canAdmin ? `<a class="btn btn-primary btn-sm" href="${base}/admin#s-content">＋ 새 공지 쓰기</a>` : ""}</div>
    <div class="pg-tools"><form method="get" action="${base}/notices" class="srch" role="search">
      ${tag ? `<input type="hidden" name="tag" value="${esc(tag)}">` : ""}
      <input type="search" name="q" value="${esc(q)}" placeholder="제목·내용 검색" aria-label="공지 검색" />
      <button class="btn btn-ghost">검색</button></form></div>
    ${tags.length > 1 ? `<div class="chip-filters">${chips}</div>` : ""}
    ${canAdmin && items.length ? `<form method="post" action="${base}/admin/notices/bulk" id="noticePick" class="pick-bar" data-bulk>
      <input type="hidden" name="_csrf" value="${csrf}" />
      <input type="hidden" name="back" value="${esc(base)}/notices" />
      <label class="pick-all"><input type="checkbox" data-bulk-all aria-label="전체 고르기" /><span>전체</span></label>
      <span class="pick-count" data-bulk-count>고른 것 없음</span>
      <button name="act" value="pin" class="btn btn-xs btn-ghost">상단 고정</button>
      <button name="act" value="unpin" class="btn btn-xs btn-ghost">고정 해제</button>
      <button name="act" value="delete" class="btn btn-xs btn-danger"
        data-confirm="고른 공지를 지울까요?&#10;이미 돌린 링크가 죽습니다, 되돌릴 수 없습니다.">선택 삭제</button>
    </form>` : ""}
    <div class="grow">${items.length
      ? `<ul class="notice-list nl-big${canAdmin ? " list-pick" : ""}">${noticeRowsBig(base, items, canAdmin)}</ul>${pager((i) => `${base}/notices${qs({ q, tag, page: i })}`, cur, pages)}`
      : emptyNote}</div>
  </div></section>`;
  return html(layout({ title: "공지사항", assoc, base, user, body, activeNav: `${base}/notices`, csrf,
    description: `${assoc.name} 공지사항, 안내·행사·혜택 등 우리 동네 상권 소식 ${total}건.`,
    // 고른 건수를 세는 것은 관리자에게만 필요하다, 손님 화면에 스크립트를 하나 더 얹지 않는다
    scripts: canAdmin ? `<script src="${assetUrl("/js/bulk-select.js")}" defer></script>` : "" }));
}
export async function noticeDetail(ctx) {
  const { db, assoc, base, user, params, csrf } = ctx;
  const n = await D.getNotice(db, Number(params.id));
  if (!n || n.association_id !== assoc.id) return notFoundResponse(ctx);
  const body = `<section class="section page-top"><div class="container narrow">
    <a href="${base}/notices" class="back-link">← 공지 목록</a>
    <div class="article-head"><span class="notice-tag${n.pinned ? " tag-important" : ""}">${esc(n.tag)}</span><time>${esc(kstDate(n.created_at, "."))}</time></div>
    <h1 class="article-title">${esc(n.title)}</h1>
    ${(() => {
      // 사진이 한 장이면 예전 그대로 한 장. 여러 장이면 아래로 이어 붙인다,
      // 격자로 쪼개면 단체사진 속 얼굴이 작아져 누가 누군지 안 보인다.
      const imgs = D.noticeImages(n);
      if (!imgs.length) return "";
      if (imgs.length === 1) return `<img class="article-image" src="${esc(mediaUrl(imgs[0]))}" alt="${esc(n.title)}" />`;
      return `<div class="article-shots">${imgs.map((k, i) =>
        `<img class="article-image" src="${esc(mediaUrl(k))}" alt="${esc(n.title)} 사진 ${i + 1}"${i ? ' loading="lazy"' : ""} />`).join("")}</div>`;
    })()}
    <div class="article-body">${esc(n.body).replace(/\n/g, "<br />")}</div>
    <div class="article-actions"><button type="button" class="btn btn-share" data-share data-share-title="${esc(n.title)}, ${esc(assoc.name)}">${SHARE_SVG} 공지 공유하기</button></div></div></section>`;
  // 구조화 데이터: Article, 공지/소식 리치 결과(제목·발행일·발행처)
  const artLd = {
    "@context": "https://schema.org", "@type": "Article",
    headline: clip(n.title, 110) || n.title, datePublished: n.created_at.slice(0, 10),
    ...(n.image ? { image: /^https?:\/\//.test(mediaUrl(n.image)) ? mediaUrl(n.image) : ORIGIN + mediaUrl(n.image) } : {}),
    author: { "@type": "Organization", name: assoc.name },
    publisher: { "@type": "Organization", name: assoc.name, ...(assoc.logo ? { logo: { "@type": "ImageObject", url: /^https?:\/\//.test(mediaUrl(assoc.logo)) ? mediaUrl(assoc.logo) : ORIGIN + mediaUrl(assoc.logo) } } : {}) },
    mainEntityOfPage: `${ORIGIN}${base}/notices/${n.id}`,
  };
  return html(layout({ title: n.title, assoc, base, user, body, activeNav: `${base}/notices`, csrf, description: clip(n.body) || n.title, ogImage: n.image || "", jsonLd: artLd, scripts: `<script src="${assetUrl("/js/share.js")}" defer></script>` }));
}

// ================= 행사 =================
export async function events(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  const list = await D.listEvents(db, assoc.id);
  const isMember = !!user && (user.association_id === assoc.id || user.role === "SUPERADMIN");
  // 행사 수와 무관하게 1쿼리 (건별 카운트·내 신청 조회의 N+1 제거)
  const rsvpMap = new Map((await D.eventRsvpSummary(db, assoc.id, isMember ? user.id : 0)).map((r) => [r.event_id, r]));
  const cards = [];
  for (const e of list) {
    const count = rsvpMap.get(e.id)?.n || 0;
    const mine = isMember ? !!rsvpMap.get(e.id)?.mine : false;
    // 신청을 안 받는 행사는 숫자도 단추도 두지 않는다
    const rsvp = !D.eventTakesRsvp(e) ? "" : `<div class="event-rsvp">
      ${count ? `<span class="rsvp-count">참가 신청 ${count}곳</span>` : ""}
      ${isMember ? (mine
        ? `<form method="post" action="${base}/events/${e.id}/rsvp/cancel" class="inline-form"><button class="btn btn-xs btn-ghost">✓ 신청됨 (취소)</button></form>`
        : `<form method="post" action="${base}/events/${e.id}/rsvp" class="inline-form"><button class="btn btn-xs btn-primary">참가 신청</button></form>`) : ""}
    </div>`;
    cards.push(rsvp ? eventCard(base, e).replace("</article>", rsvp + "</article>") : eventCard(base, e));
  }
  const body = `<section class="section page-top"><div class="container">
    <div class="section-head"><h1 class="section-title">행사·소식</h1>
      ${isMember ? `<p class="section-lead">회원은 행사별로 참가 신청을 할 수 있습니다. 명단은 관리자에게 전달됩니다.</p>` : ""}</div>
    ${flashOf(query)}
    <h2 class="a11y-only">행사 목록</h2>
    <div class="event-grid">${cards.join("") || `<p class="empty">예정된 행사가 없습니다.</p>`}</div></div></section>`;
  // 구조화 데이터: Event, 구글/네이버 행사 리치 결과(날짜·장소·주최)
  const eventLd = list.map((e) => ({
    "@context": "https://schema.org", "@type": "Event",
    name: e.title, startDate: e.event_date,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    ...(e.place ? { location: { "@type": "Place", name: e.place, address: { "@type": "PostalAddress", streetAddress: e.place, addressCountry: "KR" } } } : {}),
    ...(e.description ? { description: e.description } : {}),
    ...(e.image ? { image: /^https?:\/\//.test(mediaUrl(e.image)) ? mediaUrl(e.image) : ORIGIN + mediaUrl(e.image) } : {}),
    organizer: { "@type": "Organization", name: assoc.name, url: `${ORIGIN}${base}/` },
  }));
  return html(layout({ title: "행사", assoc, base, user, body, activeNav: `${base}/notices`, csrf,
    description: `${assoc.name} 행사·이벤트 안내, 골목축제·정기총회 등 우리 동네 소식.`,
    jsonLd: eventLd.length ? eventLd : null }));
}

// ================= 총회 안건 투표 =================
// 안건마다 "표를 넣으려면 어디까지 확인해야 하나" 를 고르는 칸.
// 회식 날짜를 묻는 일에까지 확인을 걸면 아무도 투표하지 않는다. 그래서 기본은 '확인 없음' 이고,
// 총회 안건처럼 표가 근거로 남아야 하는 건만 관리자가 올려 둔다.
// 단톡방에 링크 하나를 뿌릴지, 그리고 비밀투표로 할지, 안건을 올릴 때 정하는 둘.
//
// 체크상자로 두는 이유: 기본값이 '끔' 이어야 지금까지 쓰시던 분들의 화면이 한 글자도
// 안 바뀐다. 그리고 비밀은 표가 들어온 뒤에는 잠근다, 그때는 상자를 잠그고 왜인지 적는다.
const pollExtraPick = (p, cast = 0) => {
  const roster = p ? D.pollRosterLink(p) : false;
  const secret = p ? D.pollIsSecret(p) : false;
  const opts = p ? D.pollOptionLines(p).join("\n") : "";
  return `<label>고를 것, 한 줄에 하나 (비워 두면 찬성·반대·기권)
    <textarea name="options" rows="3" maxlength="800"${cast ? " readonly" : ""}
      placeholder="기호 1번 김정숙&#10;기호 2번 이영수">${esc(opts)}</textarea></label>
  <p class="panel-hint">회장 선출처럼 <b>여럿 중 하나</b>를 고르는 투표는 여기에 후보를 적으세요
    (최대 ${D.POLL_MAX_OPTIONS}명). 안건 찬반이면 비워 두시면 됩니다.${
      cast ? ` <b>이미 ${cast}명이 투표하셔서 지금은 고칠 수 없습니다</b>, 줄을 바꾸면 들어온 표가
      다른 후보의 표가 됩니다. 바꾸시려면 새 안건을 올려 주세요.` : ""}</p>
  <label class="check-line"><input type="checkbox" name="roster_link" value="1"${roster ? " checked" : ""} />
    <span><b>단톡방에 링크 하나로 받기</b>, 받으신 분이 상호·대표자 성함·전화번호 뒷 네 자리를
      넣으면 명부와 맞춰 보고 투표하게 합니다. 가입도 비밀번호도 필요 없습니다.</span></label>
  <label class="check-line"><input type="checkbox" name="secret" value="1"${secret ? " checked" : ""}${cast ? " disabled" : ""} />
    <span><b>비밀투표</b>, 누가 무엇을 골랐는지 어디에도 적지 않습니다. 참여하신 분 명단은
      남아 미투표자께 연락하실 수 있지만, <b>한 번 넣으면 바꿀 수 없습니다.</b>${
        cast ? ` (이미 ${cast}명이 투표하셔서 지금은 바꿀 수 없습니다, 바꾸시려면 새 안건을 올려 주세요)` : ""}</span></label>`;
};

const verifyPick = (cur) => `<label>투표 자격
  <select name="verify">
    ${[[0, "확인 없음, 로그인한 회원 누구나"],
       [1, "본인확인을 마친 분만 (추가 비용 없음)"],
       [2, "투표할 때마다 휴대폰 인증번호 (건당 발송비)"]].map(([v, l]) =>
      `<option value="${v}"${Number(cur) === v ? " selected" : ""}>${l}</option>`).join("")}
  </select></label>`;

export async function polls(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  // 회원에게 보낼 안내문. 화면이 만들어 주지 않으면 회장님이 매번 손으로 쓰는데,
  // 그러면 링크를 빼먹거나 마감일을 잘못 적는다, 둘 다 표가 안 들어오는 결과로 끝난다.
  const tellText = (p) => `[${assoc.name}] 안건 투표 안내\n\n`
    + `'${p.title}' 안건에 대한 의견을 받습니다.\n`
    + `▶ 마감: ${p.closes_at || "마감일 없음 (마감 안내 시까지)"}\n`
    + `▶ 투표: ${ORIGIN}${base}/polls\n\n`
    + `위 링크를 누르고 로그인하신 뒤 찬성·반대·기권 중 하나를 눌러 주세요.\n`
    + (D.pollIsSecret(p)
      ? `비밀투표라 누가 무엇을 고르셨는지는 상인회도 볼 수 없습니다. 대신 한 번 넣으면 바꾸실 수 없습니다.`
      : `마감 전까지는 다시 눌러 바꾸실 수 있습니다.`);
  const isAdmin = user.role === "ADMIN" || user.role === "SUPERADMIN";
  // 안건 수와 무관하게 몇 개의 질문을, 모두 한꺼번에 (건별 결과·내 표 조회의 N+1 제거, 차례 기다림도 없앰)
  // 관리자 화면에 "지금 몇 명이 확인됐나" 를 붙이려면 두 숫자가 필요하다.
  // 이 숫자가 없으면 관리자는 확인 등급을 올린 뒤에야 몇 명이 투표할 수 없는지 알게 된다.
  const [list, resultsMap, votesMap, otpDone, vTotal, vDone] = await Promise.all([
    D.listPolls(db, assoc.id),
    D.pollResultsBulk(db, assoc.id), D.userVotesBulk(db, assoc.id, user.id), D.pollOtpVerifiedSet(db, assoc.id, user.id),
    isAdmin ? D.listMembersVerify(db, assoc.id).then((r) => r.length) : 0,
    isAdmin ? D.countVerified(db, assoc.id) : 0,
  ]);
  const meVerified = D.isVerified(user);
  const cards = [];
  for (const p of list) {
    const open = D.isPollOpen(p);
    const r = resultsMap.get(p.id) || { yes: 0, no: 0, abstain: 0, total: 0 };
    const mine = votesMap.get(p.id) || null;
    // 비밀 안건에서는 내 표도 빈 칸으로 적힌다(무엇을 골랐는지는 어디에도 없다).
    // 그래서 '넣었나' 는 값이 아니라 줄이 있는지로 본다, 없으면 이미 넣으신 분께
    // 투표 단추가 다시 보이고, 눌러 보면 "이미 투표하셨습니다" 만 뜬다.
    const didVote = votesMap.has(p.id);
    const isSecret = D.pollIsSecret(p);
    const pct = (n) => (r.total ? Math.round((n / r.total) * 100) : 0);
    // 고를 것들은 안건마다 다르다, 후보를 적어 둔 안건이면 그 줄들이, 아니면 찬성·반대·기권.
    const choices = D.pollChoices(p);
    const nOf = (k) => Number(r[k]) || 0;
    const bar = (label, key, cls) => `<div class="poll-bar"><span class="pb-label">${esc(label)} <b>${nOf(key)}표</b></span>
      <span class="pb-track"><span class="pb-fill ${cls}" style="width:${pct(nOf(key))}%"></span></span><span class="pb-pct">${pct(nOf(key))}%</span></div>`;
    // 이 안건이 요구하는 확인을 내가 통과했는가. 통과하지 못했으면 버튼을 아예 만들지 않는다,
    // 눌러 놓고 거절당하는 것보다, 무엇을 해야 열리는지를 그 자리에서 보여 주는 편이 낫다.
    const lv = D.pollVerifyLevel(p);
    const passed = lv === 0 || (lv === 1 ? meVerified : otpDone.has(p.id));
    const gate = !open || passed ? "" : lv === 1
      ? `<div class="poll-gate"><p class="pg-need"><b>본인확인을 마친 분만</b> 투표하실 수 있는 안건입니다.</p>
          <p class="panel-hint">카카오 계정을 연결하시면 그 자리에서 끝납니다(무료). 카카오를 쓰지 않으시면
            상인회 관리자에게 본인확인을 요청해 주세요.</p>
          <a class="btn btn-outline btn-sm" href="${base}/account">카카오 연결하러 가기</a></div>`
      : `<div class="poll-gate"><p class="pg-need"><b>휴대폰 인증번호</b>로 본인확인을 한 뒤에 투표하실 수 있는 안건입니다.</p>
          ${D.isValidPhone(user.phone || "")
            ? `<p class="panel-hint">계정에 등록된 ${esc(D.maskPhone(user.phone))} 으로 여섯 자리 번호를 보냅니다.</p>
          <form method="post" action="${base}/polls/${p.id}/otp" class="inline-form">
            <button class="btn btn-outline btn-sm">인증번호 받기</button></form>
          <form method="post" action="${base}/polls/${p.id}/otp/verify" class="otp-form">
            <label class="otp-label">받은 번호<input type="text" name="code" inputmode="numeric" autocomplete="one-time-code"
              pattern="[0-9]*" maxlength="6" required placeholder="000000" /></label>
            <button class="btn btn-primary btn-sm">확인</button></form>`
            : `<p class="panel-hint">계정에 휴대폰 번호가 없어 인증번호를 보낼 수 없습니다. 상인회 관리자에게 번호 등록을 요청해 주세요.</p>`}
        </div>`;
    const voteBtns = open && passed
      ? (isSecret && didVote
        ? `<p class="poll-ok">투표하셨습니다. <b>비밀투표라 무엇을 고르셨는지는 어디에도 남지 않고,
            그래서 바꾸실 수도 없습니다.</b></p>`
        : `<form method="post" action="${base}/polls/${p.id}/vote" class="poll-actions">
        ${choices.map((c) =>
          `<button name="choice" value="${c.key}" class="btn btn-sm ${mine === c.key ? "btn-primary" : "btn-ghost"}">${esc(c.label)}${mine === c.key ? " ✓" : ""}</button>`).join("")}
      </form>${mine ? `<p class="panel-hint">내 투표: <b>${esc(D.pollChoiceLabel(p, mine))}</b>, 마감 전까지 변경할 수 있습니다.</p>`
        : isSecret ? `<p class="panel-hint"><b>비밀투표입니다.</b> 한 번 누르면 바꾸실 수 없으니 천천히 고르세요.</p>` : ""}`)
      : "";
    cards.push(`<section class="panel poll-card${open ? "" : " is-closed"}">
      <div class="panel-head"><h2 class="panel-title">${esc(p.title)}</h2>
        ${lv ? `<span class="badge badge-lock">${lv === 1 ? "본인확인 필요" : "인증번호 필요"}</span>` : ""}
        ${isSecret ? '<span class="badge badge-lock">비밀투표</span>' : ""}
        ${D.pollIsElection(p) ? `<span class="badge badge-muted">후보 ${choices.length}명 중 하나</span>` : ""}
        ${D.pollRosterLink(p) ? '<span class="badge badge-muted">단톡방 링크</span>' : ""}
        <span class="badge ${open ? "badge-open" : "badge-muted"}">${open ? (p.closes_at ? `~${esc(p.closes_at)}` : "진행 중") : "마감"}</span></div>
      ${p.body ? `<p class="poll-body">${esc(p.body).replace(/\n/g, "<br />")}</p>` : ""}
      ${lv && passed && open ? `<p class="poll-ok">본인확인을 마치셨습니다${
        lv === 1 && user.verified_how ? ` (${esc(D.verifyHowLabel(user.verified_how))})` : ""}, 투표하실 수 있습니다.</p>` : ""}
      ${gate}
      ${voteBtns}
      <div class="poll-results">${choices.map((c) => bar(c.label, c.key, c.cls)).join("")}
        <p class="panel-hint">총 ${r.total}명 참여</p></div>
      ${isAdmin ? `<span class="pill-row poll-admin-row">
        <a class="btn btn-primary btn-sm" href="${base}/admin/polls/${p.id}/links">투표 링크 보내기</a>
        <a class="btn btn-outline btn-sm" href="${base}/admin/polls/${p.id}/minutes">표결 결과 · 의사록</a>
      </span>
      <details class="mini-edit poll-tell"><summary>
        <span class="mini-edit-hint">회원에게 알리기, 카톡·문자로 (0원)</span></summary>
        ${D.pollRosterLink(p) ? `<p class="panel-hint">이 안건은 <b>단톡방에 링크 하나로</b> 받습니다,
          그 링크와 함께 붙일 글은 <a href="${base}/admin/polls/${p.id}/links">투표 링크 보내기</a>
          화면에 있습니다. 아래 글은 <b>로그인해서 투표하실 분</b>께 보내는 글입니다.</p>`
        : `<p class="panel-hint">아래 글은 <b>단톡방에 통째로</b> 붙이는 글입니다, 받으신 분은 로그인을 거쳐
          투표하십니다. 로그인이 어려우신 분들껜 <b>투표 링크 보내기</b>로 한 분씩 보내시면
          비밀번호 없이 바로 투표하십니다. 둘 다 문자 요금 말고는 돈이 들지 않습니다.</p>`}
        <div class="stack-form"><label>보낼 글
          <textarea rows="7" readonly data-select-all>${esc(tellText(p))}</textarea></label></div>
        <span class="pill-row">
          <button type="button" class="btn btn-primary btn-sm" data-copy="${esc(tellText(p))}">이 글 복사</button>
          <a class="btn btn-outline btn-sm" href="sms:?&body=${encodeURIComponent(tellText(p))}">문자로 보내기</a>
        </span>
      </details>
      <details class="mini-edit poll-edit"><summary>
        <span class="mini-edit-hint">안건 고치기${r.total ? ` · 이미 ${r.total}명 투표함` : ""}</span></summary>
        ${r.total ? `<p class="panel-hint">이미 <b>${r.total}명</b>이 투표했습니다.
          오타나 날짜를 고치는 것은 괜찮지만, <b>묻는 내용 자체를 바꾸면 그분들은 다른 질문에 답한 것이 됩니다.</b>
          내용을 바꾸실 거면 새 안건을 올리시는 편이 맞습니다.</p>` : ""}
        <form method="post" action="${base}/admin/polls/${p.id}" class="stack-form compact">
          <input type="hidden" name="_csrf" value="${csrf}" />
          <label>안건 제목<input type="text" name="title" value="${esc(p.title)}" required maxlength="200" /></label>
          <label>설명 <small>(선택)</small><textarea name="body" rows="3" maxlength="2000">${esc(p.body || "")}</textarea></label>
          <label>마감일 <small>(선택·비우면 수동 마감)</small><input type="date" name="closes_at" value="${esc(String(p.closes_at || "").slice(0, 10))}" /></label>
          ${verifyPick(lv)}
          ${pollExtraPick(p, r.total)}
          <button class="btn btn-primary btn-sm">고친 내용 저장</button></form>
          ${r.total && lv ? `<p class="panel-hint">확인 등급을 올리면 <b>이미 들어온 표는 그대로 남습니다.</b>
            다만 그 표들은 새 등급을 통과하고 들어온 표가 아닙니다, 등급은 안건을 올릴 때 정하는 편이 맞습니다.</p>` : ""}
        <span class="pill-row">
          ${open ? `<form method="post" action="${base}/admin/polls/${p.id}/close" data-confirm="이 투표를 마감할까요?&#10;마감해도 다시 열 수 있습니다."><input type="hidden" name="_csrf" value="${csrf}" /><button class="btn btn-ghost btn-sm">투표 마감</button></form>`
            : `<form method="post" action="${base}/admin/polls/${p.id}/reopen"><input type="hidden" name="_csrf" value="${csrf}" /><button class="btn btn-ghost btn-sm">다시 열기</button></form>`}
        </span>
        <form method="post" action="${base}/admin/polls/${p.id}/delete" class="mini-del"
          data-confirm="'${esc(p.title)}' 안건을 지울까요?&#10;${r.total ? `들어와 있는 표 ${r.total}개도 함께 사라집니다. ` : ""}내용만 고치실 거면 위에서 고치세요."><input type="hidden" name="_csrf" value="${csrf}" /><button class="link-danger">이 안건 지우기</button></form>
      </details>` : ""}
    </section>`);
  }
  const createForm = isAdmin ? `<details class="fold-write"><summary>새 안건 올리기</summary><div class="fold-body">
    <form method="post" action="${base}/admin/polls" class="stack-form compact">
      <label>안건 제목<input name="title" required maxlength="200" placeholder="예: 가을 골목축제 공동 부스 운영 여부" /></label>
      <label>설명 (선택)<textarea name="body" rows="3" maxlength="2000"></textarea></label>
      <label>마감일 (선택·비우면 수동 마감)<input type="date" name="closes_at" /></label>
      ${verifyPick(0)}
      ${pollExtraPick(null, 0)}
      <button class="btn btn-primary btn-sm">투표 시작</button></form></div></details>
    <p class="panel-hint"><a href="${base}/admin/polls/verify">투표 자격 대장 보기</a>,
      지금 ${vTotal}명 중 <b>${vDone}명</b>이 본인확인을 마쳤습니다.</p>` : "";
  // 목록이 먼저, 글쓰기는 접어 둔다, 예전에는 '새 안건 올리기' 폼이 화면을 다 먹고
  // 정작 안건 목록은 그 아래 회색 한 줄이었다.
  const pollList = cards.join("") || emptyCard("poll", "진행 중인 안건이 없습니다",
    isAdmin ? "회비 인상, 축제 참가처럼 회원 뜻을 물어야 하는 일을 안건으로 올리면 결과가 숫자로 남습니다."
      : "상인회에서 물어볼 일이 생기면 여기에 올라옵니다. 올라오면 알림으로 알려 드립니다.");
  const inner = `${flashOf(query)}${createForm}<div class="grow">${pollList}</div>`;
  // 관리자는 콘솔 차림표를 달고 온다, 콘솔에서 건너온 화면이라 길이 끊기면 안 된다.
  const body = isAdmin
    ? await consoleShell(ctx, { title: "안건 투표",
        sub: "총회에 못 오셔도 폰에서 의견을 남길 수 있습니다. 1인 1표, 마감 전 변경 가능.",
        active: "polls", body: inner })
    : `<section class="section pubpage"><div class="container narrow">
        <div class="pg-head"><div><h1 class="pg-title">안건 투표</h1>
          <p class="pg-sub">총회에 못 오셔도 폰에서 의견을 남길 수 있습니다. 1인 1표, 마감 전 변경 가능.</p></div></div>
        ${inner}</div></section>`;
  return html(layout({ title: "안건 투표", assoc, base, user, body, activeNav: `${base}/polls`, csrf,
    // '이 글 복사' 는 이 스크립트가 붙어야 동작한다, 없으면 눌려도 아무 일이 없다.
    scripts: isAdmin ? `<script src="${assetUrl("/js/super-tabs.js")}" defer></script>` : "" }));
}

// ================= 투표 자격 대장 =================
//
// 총회 안건을 표결에 올릴 때 가장 먼저 나오는 걱정은 하나다, "그 표를 그 사람이 넣었나".
// 본인확인기관(PASS 등)에 붙이면 건당 수십 원에 사업자 심사까지 필요하다. 그래서 여기서는
// 돈과 심사가 들지 않는 길 셋을 두고, 어느 길로 확인됐는지를 이 대장에 그대로 적는다.
//
// ⚠️ 이것은 법이 정한 본인확인이 아니다. 화면에 그렇게 적는다,
//    관리자가 이걸 "법적 본인인증" 으로 알고 총회 결의의 근거로 삼으면 나중에 다투게 된다.
export async function adminPollVerify(ctx) {
  const { db, assoc, base, user, csrf, query } = ctx;
  if (assoc.kind !== "merchant") return notFoundResponse(ctx);

  const rows = await D.listMembersVerify(db, assoc.id);
  const done = rows.filter((m) => m.verified_at);
  const pct = rows.length ? Math.round((done.length / rows.length) * 100) : 0;
  const byHow = { kakao: 0, otp: 0, admin: 0 };
  for (const m of done) if (byHow[m.verified_how] !== undefined) byHow[m.verified_how]++;

  const roleLabel = (r) => (r === "ADMIN" ? "관리자" : r === "STAFF" ? "담당자" : "");
  const table = rows.length ? `<div class="table-scroll"><table class="admin-table vf-table">
    <thead><tr><th>회원</th><th>가게</th><th>확인 상태</th><th>처리</th></tr></thead>
    <tbody>${rows.map((m) => `<tr${m.verified_at ? "" : ' class="vf-none"'}>
      <td><b>${esc(m.name)}</b>${roleLabel(m.role) ? ` <span class="badge badge-muted">${roleLabel(m.role)}</span>` : ""}
        ${m.phone ? `<br /><small>${esc(D.formatPhone(m.phone))}</small>` : '<br /><small class="muted">번호 없음</small>'}</td>
      <td>${esc(m.business_name || "")}</td>
      <td>${m.verified_at
        ? `<span class="badge badge-ok">확인됨</span> <small>${esc(D.verifyHowLabel(m.verified_how))} · ${esc(kstDate(m.verified_at, "."))}</small>`
        : `<span class="badge badge-wait">확인 안 됨</span>${m.kakao_id ? ' <small class="muted">카카오는 연결됨 (번호가 명부와 달라 확인으로 인정되지 않음)</small>' : ""}`}</td>
      <td><form method="post" action="${base}/admin/member/${m.id}/verify" class="inline-form"${m.verified_at
        ? ` data-confirm="${esc(m.name)}님의 본인확인을 내릴까요?&#10;이미 넣은 표는 그대로 남습니다."` : ""}>
        <input type="hidden" name="on" value="${m.verified_at ? "0" : "1"}" />
        <button class="btn btn-xs ${m.verified_at ? "btn-ghost" : "btn-outline"}">${m.verified_at ? "확인 내리기" : "확인 처리"}</button></form></td>
    </tr>`).join("")}</tbody></table></div>`
    : `<p class="panel-hint">아직 회원이 없습니다.</p>`;

  const inner = `${flashOf(query)}
    <section class="panel">
      <div class="panel-head"><h2 class="panel-title">${rows.length}명 중 ${done.length}명 확인됨</h2>
        <span class="badge ${pct >= 100 ? "badge-ok" : "badge-muted"}">${pct}%</span></div>
      <p class="panel-hint">확인을 마친 분만 투표할 수 있는 안건에서, 지금 <b>${rows.length - done.length}명</b>이
        투표하실 수 없습니다. 아래에서 확인 처리하시거나, 그분들께 카카오 연결을 부탁하시면 됩니다.</p>
      <ul class="vf-sum">
        <li>카카오 연결로 확인 <b>${byHow.kakao}명</b></li>
        <li>휴대폰 인증번호로 확인 <b>${byHow.otp}명</b></li>
        <li>관리자가 확인 <b>${byHow.admin}명</b></li>
      </ul>
    </section>
    <section class="panel">
      <h2 class="panel-title">확인이 붙는 세 가지 길</h2>
      <ol class="vf-ways">
        <li><b>카카오 계정 연결</b>, 회원이 직접 연결합니다. 카카오 계정은 만들 때 통신사 휴대폰
          인증을 거치므로, 그 번호가 명부의 번호와 같으면 확인으로 인정됩니다.
          <span class="muted">돈이 들지 않고, 관리자가 할 일도 없습니다.</span></li>
        <li><b>휴대폰 인증번호</b>, 전자계약 서명이나 인증번호 등급 안건에서 여섯 자리 번호를
          입력해 통과한 분은 자동으로 확인됩니다. <span class="muted">보낼 때만 건당 발송비가 듭니다.</span></li>
        <li><b>관리자 확인</b>, 총회 접수대에서 얼굴을 보고 확인하신 뒤 아래에서 눌러 주시면 됩니다.
          <span class="muted">누가 언제 확인했는지 기록에 남습니다.</span></li>
      </ol>
      <p class="honest-line">이 확인은 법이 정한 본인확인기관(PASS·아이핀 등)의 인증이 아닙니다.
        총회 결의의 근거로 쓰실 때는 서면 위임장·참석 명부를 함께 갖추시는 편이 안전합니다.</p>
      <p class="panel-hint"><b>단톡방 링크로 받는 안건</b>은 이 확인과 별개입니다, 그 길은
        아래 표의 <b>가게 상호 · 회원 성함 · 번호 뒷 네 자리</b> 셋이 맞는지만 봅니다.
        "명부와 맞지 않는다" 는 연락을 받으시면 그분 줄의 상호와 성함이 간판과 같은지 보세요.</p>
    </section>
    ${table ? `<section class="panel"><h2 class="panel-title">회원 ${rows.length}명</h2>
      <p class="panel-hint">확인 안 된 분이 위로 올라옵니다.</p>${table}</section>` : ""}`;

  const body = await consoleShell(ctx, {
    title: "투표 자격 대장", active: "polls",
    eyebrow: `<a href="${base}/polls">← 안건 투표</a>`,
    sub: "누구를 본인확인했는지 한 곳에서 봅니다. 확인된 분만 투표할 수 있는 안건에 쓰입니다.",
    body: inner,
  });
  return html(layout({ title: "투표 자격 대장", assoc, base, user, body, csrf }));
}


// ================= 투표 링크 (로그인 없이 한 표) =================
//
// 총회 안건을 폰으로 받기로 해 놓고 정작 막히는 곳은 늘 로그인이다. 임시 비밀번호를 만들어
// 카톡으로 보내고, 잃어버리셨다고 다시 요청이 오고, 그러는 사이 마감이 지난다.
// 회원이 100곳이면 그 왕복이 100번이라 결국 아무도 투표하지 않는다.
//
// 그래서 사진 요청 링크와 같은 방식을 쓴다, **그 사람의 그 안건 한 표만** 여는 서명된 링크.
// 카카오 설정도, 알림톡 심사도, 비밀번호도 필요 없다. 문자 한 통이면 끝난다.
// ── 단톡방 링크 하나: 먼저 명부와 맞는지 본다 ────────────────────────────
//
// 왜 이 화면이 생겼나. 지금까지 투표 링크는 **사람마다 달랐다.** 125곳이면 회장님이
// 문자를 125번 보내야 했고, 실제로는 그래서 안 보내셨다. 그렇다고 단톡방에 하나 올리면
// 그 링크가 곧 한 사람의 표라서 아무나 남의 표를 누를 수 있었다.
//
// 그래서 링크에서 **사람을 뺐다.** 단톡방 링크에는 안건만 들어 있고, 누르면 이 화면이 뜬다.
// 여기서 상호 · 대표자 성함 · 전화번호 뒷 네 자리를 상인회 명부와 맞춰 보고, 셋이 다 맞는
// 분께만 그 자리에서 **두 시간짜리** 표 링크를 드린다.
//
// 정직한 한계, 이것은 법이 정한 본인확인이 아니다. 간판을 보고 상호와 성함을 알아낸 사람이
// 번호 뒷자리를 맞히면 들어올 수 있다(그래서 틀린 횟수를 세어 여덟 번에서 잠근다).
// 다툴 안건이면 종이 투표와 참석 명부를 함께 갖추셔야 한다. 화면에 그대로 적는다.
export async function rosterVotePage(ctx) {
  const { db, env, assoc, base, query, csrf } = ctx;
  const token = String(ctx.params.token || "");
  const shell = (inner, title) => html(layout({ title, assoc, base, csrf, body:
    `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">${inner}</div></div></section>` }));

  const t = await verifyRosterVoteToken(env.SESSION_SECRET, token, assoc.id);
  if (!t) return shell(`${authHead("링크가 만료되었습니다", "이 투표 링크는 더 이상 열리지 않습니다.", assoc)}
    <p class="auth-note">${esc(assoc.name)}에 연락해 새 링크를 요청해 주세요.</p>`, "안건 투표");

  const p = await D.getPoll(db, t.p);
  if (!p || p.association_id !== assoc.id) return notFoundResponse(ctx);
  const open = D.isPollOpen(p);
  const here = `${base}/vote/g/${encodeURIComponent(token)}`;
  const secret = D.pollIsSecret(p);

  if (!D.pollRosterLink(p))
    return shell(`${authHead(esc(p.title), `${esc(assoc.name)} 안건 투표`, assoc)}
      <p class="auth-note">이 안건은 <b>명부 대조로 투표하지 않습니다.</b> 상인회에서 보내 드린
        개인 링크로 투표하시거나, 로그인 후 투표해 주세요.</p>
      <p class="pill-row"><a class="btn btn-primary" href="${base}/login?next=${encodeURIComponent(base + "/polls")}">로그인하고 투표하기</a></p>`,
      `${p.title} · 안건 투표`);

  // 확인 등급이 걸려 있으면 칸을 아예 만들지 않는다. 채우게 해 놓고 마지막에 막으면
  // 그분은 "내 상호가 틀렸나" 로 읽고 상인회에 전화를 거신다.
  const lv = D.pollVerifyLevel(p);
  const form = lv >= 1
    ? `<p class="auth-note">이 안건은 <b>${lv === 2 ? "휴대폰 인증번호로 본인확인" : "본인확인을 마친 분"}</b>만
        투표하실 수 있습니다. 명부 대조는 본인확인이 아니라서 이 길로는 열리지 않습니다.</p>
      <p class="pill-row"><a class="btn btn-primary" href="${base}/login?next=${encodeURIComponent(base + "/polls")}">로그인하고 투표하기</a></p>`
    : !open
    ? `<p class="auth-note">이 안건은 <b>마감되었습니다.</b></p>`
    : `<form method="post" action="${here}" class="stack-form">
        <input type="hidden" name="_csrf" value="${csrf}" />
        <label>가게 상호
          <input type="text" name="shop" required maxlength="80" autocomplete="organization"
            placeholder="예: 버들카페" />
          <small>간판에 적힌 그대로 넣어 주세요. 띄어쓰기는 달라도 됩니다.</small></label>
        <label>대표자 성함
          <input type="text" name="name" required maxlength="40" autocomplete="name" placeholder="예: 김방배" /></label>
        <label>전화번호 뒷 네 자리
          <input type="tel" name="last4" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4"
            autocomplete="off" placeholder="예: 5678" />
          <small>상인회에 등록하신 번호의 마지막 네 자리입니다.</small></label>
        <button class="btn btn-primary btn-block">확인하고 투표하기</button></form>`;

  return shell(`${authHead(esc(p.title), `${esc(assoc.name)} 안건 투표`, assoc)}
    ${flashOf(query)}
    ${p.body ? `<p class="vl-body">${esc(p.body).replace(/\n/g, "<br />")}</p>` : ""}
    ${p.closes_at ? `<p class="auth-note">마감: <b>${esc(p.closes_at)}</b></p>` : ""}
    ${secret ? `<p class="auth-note"><b>비밀투표입니다.</b> 누가 무엇을 골랐는지는 상인회도 볼 수 없고,
      그래서 한 번 넣으면 바꾸실 수 없습니다.</p>` : ""}
    ${lv >= 1 ? "" : `<p class="auth-note">가입하거나 비밀번호를 만드실 필요가 없습니다.
      아래 세 칸이 상인회 명부와 맞으면 바로 투표 화면이 열립니다.</p>`}
    ${form}
    <p class="honest-line">이것은 <b>법이 정한 본인확인이 아닙니다.</b> 상인회 명부와 맞는지만 봅니다,
      다투게 될 안건이라면 종이 투표와 참석 명부를 함께 갖추셔야 합니다.
      명부와 다르면 상인회에 연락해 등록된 상호·성함·번호를 확인해 주세요.</p>`,
    `${p.title} · 안건 투표`);
}

export async function votePage(ctx) {
  const { db, env, assoc, base, query, csrf } = ctx;
  const token = String(ctx.params.token || "");
  const shell = (inner, title) => html(layout({ title, assoc, base, csrf, body:
    `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">${inner}</div></div></section>` }));

  const t = await verifyVoteToken(env.SESSION_SECRET, token, assoc.id);
  if (!t) return shell(`${authHead("링크가 만료되었습니다", "투표 링크는 30일 동안만 열려 있습니다.", assoc)}
    <p class="auth-note">${esc(assoc.name)}에 연락해 새 링크를 요청해 주세요.</p>`, "안건 투표");

  const [p, u] = await Promise.all([D.getPoll(db, t.p), D.getUserById(db, t.u)]);
  if (!p || p.association_id !== assoc.id || !u || u.association_id !== assoc.id) return notFoundResponse(ctx);

  const open = D.isPollOpen(p);
  const mine = await D.userVote(db, p.id, u.id);
  const here = `${base}/vote/${encodeURIComponent(token)}`;
  const lv = D.pollVerifyLevel(p);
  // 비밀 안건은 '무엇' 이 아니라 '넣으셨나' 만 안다, 그 줄의 choice 는 빈 칸이다.
  const secret = D.pollIsSecret(p);
  const didVote = secret ? await D.userHasVoted(db, p.id, u.id) : !!mine;

  // 인증번호 등급은 이 길로 열지 않는다. 단추를 만들지 않고, 왜 안 되는지를 적는다,
  // 없는 단추는 고장으로 보이고, 고장으로 보이면 그분은 전화를 건다.
  const body = lv === 2
    ? `<p class="auth-note">이 안건은 <b>휴대폰 인증번호로 본인확인</b>을 하셔야 투표하실 수 있습니다.
        아래에서 로그인하신 뒤 투표 화면에서 인증번호를 받아 주세요.</p>
      <p class="pill-row"><a class="btn btn-primary" href="${base}/login?next=${encodeURIComponent(base + "/polls")}">로그인하고 투표하기</a></p>`
    : !open
      ? `<p class="auth-note">이 안건은 <b>마감되었습니다.</b>${
          secret ? (didVote ? " 넣으신 표는 비밀투표라 여기에 뜨지 않습니다." : "")
            : mine ? ` 넣으셨던 표는 <b>${esc(D.pollChoiceLabel(p, mine))}</b> 입니다.` : ""}</p>`
      : secret && didVote
      ? `<p class="auth-note">이미 <b>투표하셨습니다.</b> 비밀투표라 무엇을 고르셨는지는 어디에도
          남지 않고, 그래서 바꾸실 수도 없습니다.</p>`
      : `<form method="post" action="${here}" class="vl-pick">
          ${D.pollChoices(p).map((c) =>
            `<button name="choice" value="${c.key}" class="btn ${mine === c.key ? "btn-primary" : "btn-outline"}">${esc(c.label)}${mine === c.key ? " ✓" : ""}</button>`).join("")}
        </form>
        ${mine ? `<p class="auth-note">지금 <b>${esc(D.pollChoiceLabel(p, mine))}</b> 로 되어 있습니다, 마감 전까지 다시 눌러 바꾸실 수 있습니다.</p>`
          : secret ? `<p class="auth-note"><b>비밀투표입니다.</b> 하나를 누르시면 그 자리에서 기록되고,
              누가 무엇을 골랐는지는 어디에도 남지 않습니다. 대신 <b>바꾸실 수 없으니</b> 천천히 고르세요.</p>`
          : `<p class="auth-note">하나를 눌러 주시면 그 자리에서 기록됩니다. 마감 전까지 바꾸실 수 있습니다.</p>`}`;

  return shell(`${authHead(esc(p.title), `${esc(assoc.name)} 안건 투표`, assoc)}
    ${flashOf(query)}
    <p class="vl-who"><b>${esc(u.name)}</b>님으로 투표하십니다${u.phone ? ` · ${esc(D.maskPhone(u.phone))}` : ""}</p>
    ${p.body ? `<p class="vl-body">${esc(p.body).replace(/\n/g, "<br />")}</p>` : ""}
    ${p.closes_at ? `<p class="auth-note">마감: <b>${esc(p.closes_at)}</b></p>` : ""}
    ${body}
    <p class="honest-line"><b>이 링크는 ${esc(u.name)}님 한 분의 표입니다.</b> 다른 분께 넘기시면
      그분이 대신 누를 수 있으니, 단톡방에 올리지 말아 주세요.${
        t.h === "roster" ? " 명부를 맞춰 보고 열어 드린 주소라 <b>두 시간 뒤에는 저절로 닫힙니다.</b>" : ""}
      이 링크로는 투표만 되고 게시판·계약서 같은 다른 화면은 열리지 않습니다.</p>`, `${p.title} · 안건 투표`);
}

// ── 관리자: 사람마다 링크를 만들어 문자로 보낸다 ──────────────────────────
//
// 한 곳당 한 줄. 휴대폰에서 열면 '문자로 보내기' 가 문자 앱을 글과 링크가 채워진 채로 연다,
// 복사도 심사도 필요 없고, 문자 요금만 회장님 휴대폰으로 나간다.
// 여기에 '모두 복사' 를 두지 않는 이유가 있다: 링크는 사람마다 다르고, 한 덩어리로 복사하면
// 단톡방에 통째로 붙이게 된다. 그러면 아무나 남의 표를 누를 수 있다.
export async function adminPollLinks(ctx) {
  const { db, env, assoc, base, user, csrf, query } = ctx;
  const p = await D.getPoll(db, Number(ctx.params.id) || 0);
  if (!p || p.association_id !== assoc.id) return notFoundResponse(ctx);
  const lv = D.pollVerifyLevel(p);

  const rows = await D.listPollRecipients(db, p.id, assoc.id);
  const made = await Promise.all(rows.map(async (m) => ({
    ...m,
    url: `${ORIGIN}${base}/vote/${encodeURIComponent(await makeVoteToken(env.SESSION_SECRET, assoc.id, p.id, m.id))}`,
  })));
  const msgOf = (m) => `[${assoc.name}] ${m.name}님, 안건 투표를 부탁드립니다.\n\n`
    + `▶ 안건: ${p.title}\n`
    + `▶ 마감: ${p.closes_at || "마감 안내 시까지"}\n\n`
    + `아래 링크를 누르시면 로그인 없이 바로 투표하실 수 있습니다.\n${m.url}\n\n`
    + `이 링크는 ${m.name}님 한 분의 표이니 다른 분께 넘기지 말아 주세요.`;

  const done = made.filter((m) => m.voted).length;
  const table = made.length ? `<div class="table-scroll"><table class="admin-table vl-table">
    <thead><tr><th>회원 · 보내기</th><th>연락처</th><th>표</th></tr></thead>
    <tbody>${made.map((m) => `<tr${m.voted ? "" : ' class="vl-todo"'}>
      <td><b>${esc(m.name)}</b>${m.business_name ? ` <small>${esc(m.business_name)}</small>` : ""}
        <div class="act-two">${m.phone
          ? `<a class="btn btn-xs btn-primary" href="sms:${esc(String(m.phone).replace(/\D/g, ""))}?&body=${encodeURIComponent(msgOf(m))}">문자로 보내기</a>`
          : ""}<button type="button" class="btn btn-xs btn-outline" data-copy="${esc(msgOf(m))}">이 글 복사</button></div></td>
      <td>${m.phone ? `<a href="tel:${esc(m.phone)}">${esc(D.formatPhone(m.phone))}</a>` : '<span class="muted">번호 없음</span>'}</td>
      <td>${m.voted
        ? `<span class="badge badge-ok">${m.choice ? esc(D.pollChoiceLabel(p, m.choice)) : "넣음"}</span>`
        : '<span class="badge badge-wait">아직</span>'}</td>
    </tr>`).join("")}</tbody></table></div>` : `<p class="panel-hint">아직 회원이 없습니다.</p>`;

  // 단톡방에 뿌리는 링크 하나. 안건에 그 길을 켜 두셨을 때만 보인다,
  // 안 켠 안건에 링크를 보여 주면 올리시고, 올린 링크는 "명부 대조로 투표하지 않습니다" 만 띄운다.
  const rosterOn = D.pollRosterLink(p);
  const groupUrl = rosterOn
    ? `${ORIGIN}${base}/vote/g/${encodeURIComponent(await makeRosterVoteToken(env.SESSION_SECRET, assoc.id, p.id))}`
    : "";
  const groupMsg = rosterOn ? `[${assoc.name}] 안건 투표를 부탁드립니다.\n\n`
    + `▶ 안건: ${p.title}\n`
    + `▶ 마감: ${p.closes_at || "마감 안내 시까지"}\n\n`
    + `아래 링크를 누르시고 가게 상호 · 대표자 성함 · 전화번호 뒷 네 자리만 넣어 주시면 바로 투표하실 수 있습니다. 가입도 비밀번호도 필요 없습니다.\n${groupUrl}\n\n`
    + (D.pollIsSecret(p) ? `비밀투표라 누가 무엇을 고르셨는지는 상인회도 볼 수 없습니다. 대신 한 번 넣으면 바꾸실 수 없습니다.` : `마감 전까지는 다시 눌러 바꾸실 수 있습니다.`) : "";
  const groupPanel = rosterOn ? `<section class="panel panel-accent">
      <div class="panel-head"><h2 class="panel-title">단톡방에 올릴 링크 하나</h2>
        ${D.pollIsSecret(p) ? '<span class="badge badge-lock">비밀투표</span>' : ""}</div>
      <p class="panel-hint">이 링크에는 <b>사람이 들어 있지 않습니다.</b> 누르면 투표 화면이 아니라
        명부 대조 화면이 뜨고, 상호·대표자 성함·전화번호 뒷 네 자리가 명부와 맞는 분께만
        그 자리에서 두 시간짜리 표가 열립니다. <b>단톡방에 올리셔도 됩니다.</b></p>
      <div class="stack-form"><label>보낼 글
        <textarea rows="8" readonly data-select-all>${esc(groupMsg)}</textarea></label></div>
      <span class="pill-row">
        <button type="button" class="btn btn-primary btn-sm" data-copy="${esc(groupMsg)}">이 글 복사</button>
        <button type="button" class="btn btn-outline btn-sm" data-copy="${esc(groupUrl)}">주소만 복사</button>
        <a class="btn btn-outline btn-sm" href="sms:?&body=${encodeURIComponent(groupMsg)}">문자로 보내기</a>
      </span>
      ${lv >= 1 ? `<p class="honest-line"><b>이 링크는 지금 아무도 통과하지 못합니다.</b>
        이 안건은 '${esc(D.POLL_VERIFY[lv].label)}' 로 올리셨는데, 명부 대조는 본인확인이 아니라
        그 등급을 대신할 수 없습니다. 단톡방 링크로 받으시려면 <a href="${base}/polls">안건 고치기</a>에서
        투표 자격을 '확인 없음' 으로 내리셔야 합니다.</p>` : ""}
      <p class="honest-line">명부와 맞는지만 봅니다, <b>법이 정한 본인확인이 아닙니다.</b>
        간판을 보고 상호와 성함을 아는 사람이 번호 뒷자리를 맞히면 들어올 수 있어, 여덟 번 틀리면
        한 시간 잠깁니다. 다툴 안건이면 종이 투표와 참석 명부를 함께 갖추셔야 합니다.</p>
      <p class="panel-hint">명부에 상호나 성함이 간판과 다르게 적혀 있으면 그분은 못 들어오십니다,
        <a href="${base}/admin/polls/verify">투표 자격 대장</a>에서 지금 적혀 있는 상호·성함·번호를
        보실 수 있습니다.</p>
    </section>` : `<section class="panel">
      <h2 class="panel-title">단톡방에 링크 하나로 받기, 꺼져 있습니다</h2>
      <p class="panel-hint">지금은 사람마다 다른 링크를 1:1 로 보내셔야 합니다.
        <a href="${base}/polls">안건 투표</a> 화면의 '안건 고치기' 에서
        <b>단톡방에 링크 하나로 받기</b>를 켜시면 여기에 올릴 링크가 생깁니다.</p>
    </section>`;

  const inner = `${flashOf(query)}
    ${groupPanel}
    <section class="panel">
      <div class="panel-head"><h2 class="panel-title">${made.length}명 중 ${done}명 투표함</h2>
        <span class="badge ${done >= made.length ? "badge-ok" : "badge-muted"}">${made.length ? Math.round((done / made.length) * 100) : 0}%</span></div>
      <p class="panel-hint">아래 표의 링크는 <b>사람마다 다릅니다</b>${rosterOn
        ? ", 위의 단톡방 링크와 다른 것입니다." : "."} 그 링크를 누른 분은 로그인 없이 바로
        투표하십니다, 비밀번호를 만들어 드리거나 카카오를 설정할 필요가 없습니다.
        <b>문자 요금 말고는 돈이 들지 않습니다.</b></p>
      <p class="honest-line"><b>아래 링크들은 단톡방에 올리지 마세요.</b> 하나가 한 사람의 표라서,
        여럿이 보는 곳에 올리면 아무나 남의 표를 누를 수 있습니다. 1:1 카톡이나 문자로
        한 분씩 보내 주세요. 링크는 30일 뒤에 스스로 닫힙니다.${rosterOn
        ? " (단톡방에 올리실 것은 <b>위의 링크 하나</b>입니다)" : ""}</p>
      ${lv === 2 ? `<p class="honest-line">이 안건은 <b>인증번호 등급</b>이라 링크로는 투표되지 않습니다.
        링크를 누르면 로그인하라는 안내가 뜹니다, 등급을 내리시거나 이 화면을 쓰지 마세요.</p>` : ""}
    </section>
    <section class="panel"><h2 class="panel-title">회원 ${made.length}명</h2>
      <p class="panel-hint">아직 안 넣으신 분이 위로 올라옵니다.</p>${table}</section>`;

  const body = await consoleShell(ctx, {
    title: "투표 링크 보내기", active: "polls",
    eyebrow: `<a href="${base}/polls">← 안건 투표</a>`,
    sub: `${esc(p.title)} · ${made.length}명 중 ${done}명 투표함`,
    body: inner,
  });
  return html(layout({ title: "투표 링크 보내기", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/super-tabs.js")}" defer></script>` }));
}

// ================= 투표 결의서 · 명세 (의사록에 붙이는 종이) =================
//
// 왜 필요한가 -- 화면에는 합계만 있었다. "찬성 12표 · 반대 3표 · 총 15명".
// 그런데 총회 의사록에 붙는 것은 합계가 아니라 **명세**다. 누가, 무엇에, 어떻게 확인된
// 상태로 표를 넣었는지가 줄로 적혀 있어야 나중에 "그 표결은 유효했나" 에 답할 수 있다.
// 데이터는 처음부터 갖고 있었는데 꺼내 놓지 않아서, 총무가 쓸 수 없는 상태였다.
//
// 장 구성 -- 세 덩어리를 각각 완결된 A4 로 찍는다. 흩어져도 장마다 안건 이름이 붙는다.
//   ① 결의서 한 장, 숫자와 과반 계산, 확인 내역, 고지, 서명란
//   ② 투표 명세, 사람마다 한 줄
//   ③ 미투표자 명단, 총무가 전화를 돌릴 종이 (전화번호 포함)
const MN_VOTE_ROWS = 18;      // 명세 한 장에 들어가는 줄
const MN_LEFT_ROWS = 24;      // 미투표자 한 장에 들어가는 줄 (칸이 적어 더 들어간다)

// 장마다 다시 얹는 머리. 장이 흩어져도 이 장이 무슨 안건의 몇째 장인지 알 수 있어야 한다.
const mnHead = (assoc, p, label, n, of) => `<div class="mn-head">
  <div class="mn-org">${esc(assoc.name)}</div>
  <h2 class="mn-title">${esc(p.title)}</h2>
  <div class="mn-sub"><span>${esc(label)}</span><span>${n} / ${of} 장</span></div>
</div>`;

export async function adminPollMinutes(ctx) {
  const { db, assoc, base, user, csrf } = ctx;
  const p = await D.getPoll(db, Number(ctx.params.id) || 0);
  if (!p || p.association_id !== assoc.id) return notFoundResponse(ctx);

  const [votes, left, breakdown] = await Promise.all([
    D.listPollVotes(db, p.id),
    D.listPollNonVoters(db, p.id, assoc.id),
    D.pollVerifyBreakdown(db, p.id),
  ]);
  const eligible = votes.length + left.length;          // 투표권자 = 넣은 사람 + 안 넣은 사람
  // 비밀 안건은 사람 줄에 선택이 없다, 숫자는 이름 없는 표에서 센다.
  // (그래서 이 종이에는 합계만 적히고, 누가 무엇을 골랐는지 적을 줄이 아예 없다)
  const secret = D.pollIsSecret(p);
  const r = await D.pollResults(db, p.id, p);
  // 후보를 적어 둔 안건(선거)은 찬성·반대·기권이 아니라 **후보별 득표**로 적는다.
  // 같은 종이에 "찬성 0표 / 반대 0표" 를 찍으면 읽는 사람이 부결로 오해한다.
  const choices = D.pollChoices(p);
  const isElection = D.pollIsElection(p);
  const tally = { yes: r.yes, no: r.no, abstain: r.abstain };
  const cast = votes.length;
  const pctOf = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  // 과반은 '넘는 것' 이다, 10명 중 5표는 과반이 아니다. 여기서 반올림하면 부결이 가결이 된다.
  const majorityOf = (n, d) => d > 0 && n * 2 > d;

  const lv = D.pollVerifyLevel(p);
  const open = D.isPollOpen(p);

  // ── ① 결의서 ───────────────────────────────────────────────────────────
  const numRow = (label, value, note = "") =>
    `<tr><th>${label}</th><td class="mn-num">${value}</td><td class="mn-note">${note}</td></tr>`;
  const resolution = `<div class="paper mn-paper" style="width:794px;height:1123px">
    ${mnHead(assoc, p, "안건 표결 결과", 1, 1)}
    ${p.body ? `<div class="mn-body">${esc(p.body).replace(/\n/g, "<br />")}</div>` : ""}
    <table class="mn-tbl mn-sum">
      ${numRow("투표권자", `${eligible}명`, "명부에 오른 계정 수. 정관상 재적 회원 수와 다를 수 있으니 확인해 주세요")}
      ${numRow("투표 참여", `${cast}명`, `참여율 ${pctOf(cast, eligible)}%`)}
      ${choices.map((c) => numRow(esc(c.label), `${Number(r[c.key]) || 0}표`,
        `참여자의 ${pctOf(Number(r[c.key]) || 0, cast)}%`)).join("")}
      ${numRow("미투표", `${left.length}명`, left.length ? "명단은 뒤 장에 있습니다" : "")}
    </table>
    ${isElection ? (() => {
      // 최다 득표. 같은 표가 둘 이상이면 **고르지 않는다**, 종이가 한 사람을 적으면
      // 그게 곧 결정으로 읽히는데, 동점은 정관이 정한 방법으로 가려야 하는 일이다.
      const top = Math.max(0, ...choices.map((c) => Number(r[c.key]) || 0));
      const tops = choices.filter((c) => (Number(r[c.key]) || 0) === top && top > 0);
      return `<table class="mn-tbl mn-maj">
      <tr><th>최다 득표</th><td>${tops.length === 1
        ? `<b>${esc(tops[0].label)}</b> ${top}표 / 참여 ${cast}명`
        : tops.length > 1 ? `<b>동점</b>, ${esc(tops.map((c) => c.label).join(" · "))} 각 ${top}표`
        : "들어온 표가 없습니다"}</td></tr>
      <tr><th>참여자 과반</th><td>${tops.length === 1
        ? `${esc(tops[0].label)} ${top}표 / 참여 ${cast}명, <b>${majorityOf(top, cast) ? "넘었습니다" : "넘지 못했습니다"}</b>`
        : "최다 득표가 가려지지 않아 판단하지 않습니다"}</td></tr>
    </table>`;
    })() : `<table class="mn-tbl mn-maj">
      <tr><th>참여자 과반</th><td>찬성 ${tally.yes}표 / 참여 ${cast}명,
        <b>${majorityOf(tally.yes, cast) ? "넘었습니다" : "넘지 못했습니다"}</b></td></tr>
      <tr><th>투표권자 과반</th><td>찬성 ${tally.yes}표 / 투표권자 ${eligible}명,
        <b>${majorityOf(tally.yes, eligible) ? "넘었습니다" : "넘지 못했습니다"}</b></td></tr>
    </table>`}
    <p class="mn-line">${isElection ? "당선·낙선" : "가결·부결"}은 <b>상인회 정관이 정한 기준</b>으로 판단해 주세요.
      이 종이는 숫자와 과반 여부만 적습니다, 어느 기준을 쓰는지는 정관에 있습니다.</p>
    <table class="mn-tbl mn-vf">
      <thead><tr><th>표를 받을 때의 본인확인</th><th>표 수</th></tr></thead>
      <tbody>
        <tr><td>카카오 계정 연결로 확인</td><td class="mn-num">${breakdown.kakao}표</td></tr>
        <tr><td>휴대폰 인증번호로 확인</td><td class="mn-num">${breakdown.otp}표</td></tr>
        <tr><td>관리자가 확인</td><td class="mn-num">${breakdown.admin}표</td></tr>
        <tr><td>문자로 보낸 링크로 투표</td><td class="mn-num">${breakdown.link}표</td></tr>
        <tr><td>단톡방 링크 + 명부 대조</td><td class="mn-num">${breakdown.roster}표</td></tr>
        <tr><td>확인 없음 (로그인만)</td><td class="mn-num">${breakdown.none}표</td></tr>
      </tbody>
    </table>
    <p class="mn-line mn-warn">이 확인은 <b>법이 정한 본인확인기관(PASS·아이핀 등)의 인증이 아닙니다.</b>
      카카오 계정의 번호가 명부와 맞는지, 휴대폰으로 보낸 번호를 실제로 받았는지, 관리자가
      얼굴을 보고 확인했는지, 셋뿐입니다.${breakdown.link ? ` 그중 <b>문자 링크로 들어온 ${breakdown.link}표</b>는
      가장 약합니다: 링크를 받은 번호는 그분의 번호이지만, 링크 자체는 남에게 넘길 수 있습니다.` : ""}${
      breakdown.roster ? ` <b>명부 대조로 들어온 ${breakdown.roster}표</b>는 상호·대표자 성함·전화번호 뒷
      네 자리가 명부와 맞은 표입니다, 간판을 보고 상호와 성함을 아는 사람이 뒷자리를 맞히면
      통과할 수 있으니, 이것도 본인확인이 아닙니다.` : ""}
      결의의 근거로 쓰실 때는 서면 위임장·참석 명부를 함께 갖추시는 편이 안전합니다.</p>
    <table class="mn-tbl mn-meta">
      <tr><th>투표 기간</th><td>${esc(kstDate(p.created_at, "."))} ~ ${p.closes_at ? esc(p.closes_at) : "마감일 없음"}${
        open ? " <b>(진행 중)</b>" : " (마감)"}</td></tr>
      <tr><th>투표 자격</th><td>${esc(D.POLL_VERIFY[lv].label)}${
        D.pollRosterLink(p) ? " · 단톡방 링크 + 명부 대조" : ""}</td></tr>
      <tr><th>표결 방식</th><td>${secret
        ? "<b>비밀투표</b>, 누가 무엇을 골랐는지는 기록에 없습니다. 참여하신 분 명단만 남습니다."
        : "공개투표, 누가 무엇을 골랐는지 뒤 장의 명세에 적혀 있습니다."}</td></tr>
      <tr><th>뽑은 시각</th><td>${esc(kstStamp(new Date().toISOString()))}</td></tr>
    </table>
    ${open ? `<p class="mn-line mn-warn">아직 <b>마감하지 않은</b> 안건입니다, 지금 뽑은 숫자는 바뀔 수 있습니다.</p>` : ""}
    ${secret ? `<p class="mn-line mn-warn"><b>비밀에도 한계가 있습니다.</b> 참여하신 분이 한두 분일 때에는
      숫자만으로 그분의 선택이 드러나고, 마감 전에 이 화면을 자꾸 열어 숫자가 늘어나는 것을
      지켜보면 누가 무엇을 넣었는지 짐작할 수 있습니다. <b>마감한 뒤에 한 번만 뽑으시고</b>,
      다툴 안건이라면 종이 투표와 참관인을 함께 두십시오.</p>` : ""}
    <div class="mn-sign"><div><span>의　장</span><i>(서명)</i></div><div><span>간　사</span><i>(서명)</i></div></div>
  </div>`;

  // ── ② 투표 명세 ────────────────────────────────────────────────────────
  const voteSheets = [];
  const votePages = Math.max(1, Math.ceil(votes.length / MN_VOTE_ROWS));
  for (let i = 0; i < votePages; i++) {
    const part = votes.slice(i * MN_VOTE_ROWS, (i + 1) * MN_VOTE_ROWS);
    const rows = part.map((v, k) => `<tr>
      <td>${i * MN_VOTE_ROWS + k + 1}</td>
      <td>${esc(v.name || "(탈퇴)")}</td>
      <td>${esc(v.business_name || "")}</td>
      ${secret ? "" : `<td class="mn-ch mn-ch-${esc(v.choice)}">${esc(D.pollChoiceLabel(p, v.choice))}</td>`}
      <td>${esc(D.verifyHowLabel(v.verify) || "확인 없음")}</td>
      <td>${esc(kstStamp(v.created_at))}</td></tr>`).join("");
    const cols = secret ? 5 : 6;
    voteSheets.push(`<div class="paper mn-paper" style="width:794px;height:1123px">
      ${mnHead(assoc, p, secret ? "투표 참여자 명단" : "투표 명세", i + 1, votePages)}
      ${secret ? `<p class="mn-line"><b>비밀투표입니다.</b> 누가 무엇을 골랐는지는 적지 않습니다,
        이 장은 <b>누가 참여했는지</b>만 남기는 종이입니다. 찬반 숫자는 앞 장에 있습니다.</p>` : ""}
      <table class="mn-tbl mn-list"><thead><tr>
        <th>연번</th><th>성명</th><th>가게</th>${secret ? "" : "<th>선택</th>"}<th>본인확인</th><th>투표 시각</th>
      </tr></thead><tbody>${rows || `<tr><td colspan="${cols}" class="mn-none">들어온 표가 없습니다.</td></tr>`}</tbody></table>
    </div>`);
  }

  // ── ③ 미투표자 ─────────────────────────────────────────────────────────
  const leftSheets = [];
  const leftPages = Math.ceil(left.length / MN_LEFT_ROWS);
  for (let i = 0; i < leftPages; i++) {
    const part = left.slice(i * MN_LEFT_ROWS, (i + 1) * MN_LEFT_ROWS);
    const rows = part.map((m, k) => `<tr>
      <td>${i * MN_LEFT_ROWS + k + 1}</td>
      <td>${esc(m.name || "")}</td>
      <td>${esc(m.business_name || "")}</td>
      <td>${m.phone ? esc(D.formatPhone(m.phone)) : "<span class=\"muted\">번호 없음</span>"}</td>
      <td>${m.verified_at ? esc(D.verifyHowLabel(m.verified_how)) : "<b>확인 안 됨</b>"}</td></tr>`).join("");
    leftSheets.push(`<div class="paper mn-paper" style="width:794px;height:1123px">
      ${mnHead(assoc, p, "아직 투표하지 않은 분", i + 1, leftPages)}
      <p class="mn-line">전화를 돌리실 명단입니다. <b>확인 안 됨</b>인 분은 재촉하기 전에
        본인확인을 먼저 해 드려야 투표하실 수 있습니다.</p>
      <table class="mn-tbl mn-list"><thead><tr>
        <th>연번</th><th>성명</th><th>가게</th><th>연락처</th><th>본인확인</th>
      </tr></thead><tbody>${rows}</tbody></table>
    </div>`);
  }

  const sheets = [resolution, ...voteSheets, ...leftSheets];
  const body = await consoleShell(ctx, {
    title: "표결 결과 · 의사록",
    eyebrow: `<a href="${base}/polls">← 안건 투표</a>`,
    sub: `투표권자 ${eligible}명 중 ${cast}명 참여 · 종이 ${sheets.length}장`,
    active: "polls",
    body: `
    <div class="dash-head no-print">
      <p class="panel-hint">총회 의사록에 붙이는 종이입니다. <b>결의서 한 장 · 투표 명세 · 미투표자 명단</b>
        순서로 찍히고, 장마다 안건 이름이 다시 붙어 흩어져도 무엇인지 알 수 있습니다.</p>
      <span class="pill-row">
        <button type="button" class="btn btn-primary btn-sm" data-print>인쇄 · PDF로 저장</button>
        <a class="btn btn-outline btn-sm" href="${base}/admin/polls/${p.id}/minutes.csv">명세 파일로 내려받기</a>
      </span>
    </div>
    <div class="paper-wrap"><div class="paper-stack">${sheets.join("")}</div></div>` });
  return html(layout({ title: "표결 결과 · 의사록", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script>` })
    + `<style>@media print{@page{size:A4;margin:0}body{background:#fff}}</style>`);
}

// 엑셀에서 정리하실 분을 위해, 명세와 미투표자를 한 파일에 담는다.
// 두 파일로 나누면 둘 중 하나를 잃어버린 채로 정리하게 된다.
export async function adminPollMinutesCsv(ctx) {
  const { db, assoc } = ctx;
  const p = await D.getPoll(db, Number(ctx.params.id) || 0);
  if (!p || p.association_id !== assoc.id) return notFoundResponse(ctx);
  const [votes, left] = await Promise.all([
    D.listPollVotes(db, p.id), D.listPollNonVoters(db, p.id, assoc.id),
  ]);
  // 비밀 안건이면 '선택' 칸을 빈 칸으로 둔다, 칸을 지우면 엑셀에서 열이 밀려 미투표자
  // 줄과 어긋나고, 채우면 비밀이 아니다. 머리글에 왜 비었는지를 적는다.
  const secret = D.pollIsSecret(p);
  const lines = [
    ["구분", "연번", "성명", "가게", secret ? "선택(비밀투표라 비움)" : "선택", "본인확인", "투표 시각", "연락처"],
    ...votes.map((v, i) => ["투표", String(i + 1), v.name || "(탈퇴)", v.business_name || "",
      secret ? "" : D.pollChoiceLabel(p, v.choice), D.verifyHowLabel(v.verify) || "확인 없음",
      kstStamp(v.created_at), v.phone ? D.formatPhone(v.phone) : ""]),
    ...left.map((m, i) => ["미투표", String(i + 1), m.name || "", m.business_name || "",
      "", m.verified_at ? D.verifyHowLabel(m.verified_how) : "확인 안 됨", "",
      m.phone ? D.formatPhone(m.phone) : ""]),
  ];
  const csv = "﻿" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n");
  // 파일 이름에 안건 제목을 넣지 않는다, 한글 파일명은 브라우저마다 처리가 갈려 깨진다.
  return text(csv, 200, { "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="poll_${assoc.slug}_${p.id}.csv"`,
    "cache-control": "no-store" });
}

// ================= 회원 게시판 =================
export async function board(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  const page = parseInt(query.get("page") || "1", 10) || 1;
  const q = (query.get("q") || "").trim().slice(0, 60);
  // 임원인가, 회장은 표시가 없어도 늘 임원으로 본다
  const officer = D.canSeeOfficer(user);
  const { items, total, page: cur, pages } = await D.listPostsPaged(db, assoc.id, { page, q: q || null, officer });
  const rows = items.length ? items.map((p) => {
    const thumb = p.pi_thumb || p.pi_file || p.image;
    const cnt = (p.image_count || 0) + (p.image ? 1 : 0);
    return `<li class="board-row${p.pinned ? " pinned" : ""}">${p.pinned ? `<span class="board-pin">고정</span>` : ""}
      ${thumb ? `<a href="${base}/board/${p.id}" class="board-thumb"><img src="${esc(mediaUrl(thumb))}" alt="" loading="lazy" /></a>` : ""}
      <a href="${base}/board/${p.id}" class="board-title">${p.audience === "officer" ? `<span class="board-only">임원</span> ` : ""}${esc(p.title)}${cnt ? ` <span class="board-clip">사진 ${cnt}</span>` : ""}</a>
      <span class="board-meta">${esc(p.author_name || "(탈퇴)")} · ${esc(kstDate(p.created_at, "."))}${p.comment_count ? ` · 댓글 ${p.comment_count}` : ""}</span></li>`;
  }).join("") : `<li class="empty">${q ? "검색 결과가 없습니다." : "아직 게시글이 없습니다."}</li>`;
  // 목록이 먼저, 글쓰기는 접어 둔다, 예전에는 폼이 화면을 다 먹고 목록은 그 아래 한 줄이었다.
  const body = `<section class="section pubpage"><div class="container">
    <div class="pg-head"><div><h1 class="pg-title">회원 게시판</h1>
      <p class="pg-sub">상인회 회원끼리 쓰는 공간입니다. 글 ${total}개${officer ? " · <b>임원 전용 글까지 보고 있습니다</b>" : ""}</p></div></div>
    ${flashOf(query)}
    <div class="pg-tools"><form method="get" action="${base}/board" class="srch" role="search">
      <input type="search" name="q" value="${esc(q)}" placeholder="제목·내용 검색" aria-label="게시글 검색" />
      <button class="btn btn-ghost btn-sm">검색</button></form></div>
    <details class="fold-write"><summary>새 글 쓰기</summary><div class="fold-body">
      <form method="post" action="${base}/board" class="stack-form compact" enctype="multipart/form-data">
        <input type="text" name="title" placeholder="제목" required maxlength="200" />
        <textarea name="body" rows="4" placeholder="내용" required></textarea>
        <label class="file-inline">사진 첨부 <small>(선택 · 최대 6장)</small><input type="file" name="images" accept="image/*" multiple /><span class="fi-btn">사진 고르기<span class="fi-name"></span></span></label>
        ${officer ? `<fieldset class="aud-pick"><legend>누가 볼 수 있나요?</legend>
          <label class="aud-opt"><input type="radio" name="audience" value="all" checked />
            <span><b>회원 전체</b><small>상인회 회원 누구나 봅니다</small></span></label>
          <label class="aud-opt"><input type="radio" name="audience" value="officer" />
            <span><b>임원만</b><small>일반 회원에게는 목록에도 안 보입니다</small></span></label>
        </fieldset>` : ""}
        <button class="btn btn-primary btn-sm">등록</button></form></div></details>
    <div class="grow">${items.length
      ? `<ul class="board-list">${rows}</ul>${pager((i) => `${base}/board${qs({ q, page: i })}`, cur, pages)}`
      : q
        ? emptyCard("board", "조건에 맞는 글이 없습니다", "검색어를 바꿔 보세요.",
            `<a class="btn btn-ghost" href="${base}/board">전체 글 보기</a>`)
        : emptyCard("board", "아직 올라온 글이 없습니다",
            "회원끼리 나눌 이야기를 첫 글로 남겨 보세요. 사진을 함께 올릴 수 있고, 임원끼리만 볼 글로 지정할 수도 있습니다.")}</div>
  </div></section>`;
  return html(layout({ title: "회원 게시판", assoc, base, user, body, activeNav: `${base}/board`, csrf, scripts: `<script src="${assetUrl("/js/upload-resize.js")}" defer></script><script src="${assetUrl("/js/paste-upload.js")}" defer></script><script src="${assetUrl("/js/file-preview.js")}" defer></script>` }));
}
export async function postDetail(ctx) {
  const { db, assoc, base, user, params, query, csrf } = ctx;
  const p = await D.getPost(db, Number(params.id));
  if (!p || p.association_id !== assoc.id) return notFoundResponse(ctx);
  // 목록에서 걸러 냈어도 주소를 직접 치면 열린다, 여기서 한 번 더 막는다.
  // 없는 글처럼 답한다: "임원 전용입니다" 라고 알려 주면 '무슨 글이 있다' 는 사실이 새어 나간다.
  if (p.audience === "officer" && !D.canSeeOfficer(user)) return notFoundResponse(ctx);
  const comments = await D.listComments(db, p.id);
  const imgs = await D.listPostImages(db, p.id);
  const mod = canModerate(user, assoc), isAuthor = user && p.author_id === user.id;
  const tiles = [...(p.image ? [{ filename: p.image, thumb: "" }] : []), ...imgs].map((im) => {
    const full = mediaUrl(im.filename), th = im.thumb ? mediaUrl(im.thumb) : full;
    return `<button type="button" class="gallery-item" data-src="${esc(full)}" data-kind="image" data-poster="" data-caption="" aria-label="사진"><img src="${esc(th)}" alt="" loading="lazy" /></button>`;
  }).join("");
  const cRows = comments.length ? comments.map((c) => `<li class="comment"><div class="comment-head"><strong>${esc(c.author_name || "(탈퇴)")}</strong>
      <time>${esc(kstStamp(c.created_at))}</time>
      ${(mod || (user && c.author_id === user.id)) ? `<form method="post" action="${base}/board/${p.id}/comment/${c.id}/delete" data-confirm="댓글 삭제?"><button class="link-danger">삭제</button></form>` : ""}</div>
      <div class="comment-body">${esc(c.body).replace(/\n/g, "<br />")}</div></li>`).join("") : `<li class="empty">첫 댓글을 남겨보세요.</li>`;
  const body = `<section class="section page-top"><div class="container narrow">
    <a href="${base}/board" class="back-link">← 게시판</a>
    <div class="article-head">${p.pinned ? `<span class="notice-tag tag-important">고정</span>` : ""}<time>${esc(kstStamp(p.created_at))}</time></div>
    ${p.audience === "officer" ? `<p class="post-only">임원만 볼 수 있는 글입니다, 일반 회원에게는 목록에도 안 보입니다.</p>` : ""}
    <h1 class="article-title">${esc(p.title)}</h1>
    <p class="post-author">작성자: ${esc(p.author_name || "(탈퇴)")}${p.updated_at ? ` · <span class="post-edited">수정됨</span>` : ""}</p>
    <div class="article-body">${esc(p.body).replace(/\n/g, "<br />")}</div>
    ${tiles ? `<div class="gallery post-gallery">${tiles}</div>` : ""}
    <div class="post-actions">
      ${(mod || isAuthor) ? `<a href="${base}/board/${p.id}/edit" class="btn btn-ghost btn-xs">수정</a>` : ""}
      ${mod ? `<form method="post" action="${base}/board/${p.id}/pin"><button class="btn btn-ghost btn-xs">${p.pinned ? "고정 해제" : "상단 고정"}</button></form>` : ""}
      ${(mod || isAuthor) ? `<form method="post" action="${base}/board/${p.id}/delete" data-confirm="게시글 삭제?"><button class="btn btn-ghost btn-xs link-danger">삭제</button></form>` : ""}</div>
    <h2 class="biz-section-title" style="margin-top:32px">댓글 (${comments.length})</h2>
    <ul class="comment-list">${cRows}</ul>
    <form method="post" action="${base}/board/${p.id}/comment" class="stack-form compact comment-form"><textarea name="body" rows="3" placeholder="댓글" required maxlength="3000"></textarea><button class="btn btn-primary btn-sm">댓글 등록</button></form>
  </div></section>`;
  return html(layout({ title: p.title, assoc, base, user, body, activeNav: `${base}/board`, csrf, scripts: tiles ? `<script src="${assetUrl("/js/viewer.js")}" defer></script>` : "" }));
}
export async function editPost(ctx) {
  const { db, assoc, base, user, params, query, csrf } = ctx;
  const p = await D.getPost(db, Number(params.id));
  if (!p || p.association_id !== assoc.id) return notFoundResponse(ctx);
  if (p.audience === "officer" && !D.canSeeOfficer(user)) return notFoundResponse(ctx);
  if (!(canModerate(user, assoc) || (user && p.author_id === user.id))) return notFoundResponse(ctx);
  const imgs = await D.listPostImages(db, p.id);
  const existing = (imgs.length || p.image) ? `<div class="edit-images"><p class="mini-label">현재 사진 <small>(삭제할 사진 체크)</small></p><div class="edit-thumbs">
      ${p.image ? `<label class="edit-thumb"><img src="${esc(mediaUrl(p.image))}" alt="" /><span class="check"><input type="checkbox" name="remove_image" value="1" /> 삭제</span></label>` : ""}
      ${imgs.map((im) => `<label class="edit-thumb"><img src="${esc(mediaUrl(im.thumb || im.filename))}" alt="" /><span class="check"><input type="checkbox" name="del_${im.id}" value="1" /> 삭제</span></label>`).join("")}
    </div></div>` : "";
  const body = `<section class="section page-top"><div class="container narrow">
    <a href="${base}/board/${p.id}" class="back-link">← 게시글로</a><h1 class="article-title">글 수정</h1>${flashOf(query)}
    <form method="post" action="${base}/board/${p.id}/edit" class="stack-form" enctype="multipart/form-data">
      <label>제목<input type="text" name="title" value="${esc(p.title)}" required maxlength="200" /></label>
      <label>내용<textarea name="body" rows="8" required>${esc(p.body)}</textarea></label>
      ${existing}
      <label class="file-inline">사진 추가 <small>(총 6장까지)</small><input type="file" name="images" accept="image/*" multiple /><span class="fi-btn">사진 고르기<span class="fi-name"></span></span></label>
      ${D.canSeeOfficer(user) ? `<fieldset class="aud-pick"><legend>누가 볼 수 있나요?</legend>
        <label class="aud-opt"><input type="radio" name="audience" value="all"${p.audience === "officer" ? "" : " checked"} />
          <span><b>회원 전체</b><small>상인회 회원 누구나 봅니다</small></span></label>
        <label class="aud-opt"><input type="radio" name="audience" value="officer"${p.audience === "officer" ? " checked" : ""} />
          <span><b>임원만</b><small>일반 회원에게는 목록에도 안 보입니다</small></span></label>
      </fieldset>` : ""}
      <div class="post-actions"><button class="btn btn-primary">저장</button><a href="${base}/board/${p.id}" class="btn btn-ghost">취소</a></div>
    </form></div></section>`;
  return html(layout({ title: "글 수정", assoc, base, user, body, activeNav: `${base}/board`, csrf, scripts: `<script src="${assetUrl("/js/upload-resize.js")}" defer></script><script src="${assetUrl("/js/paste-upload.js")}" defer></script><script src="${assetUrl("/js/file-preview.js")}" defer></script>` }));
}

// 뿌릴 링크·QR 에 쓸 **절대** 주소.
//
// 상대 주소("/t/…")를 QR 에 넣으면 카메라로 비춰도 아무 데도 가지 않는다. 그런데 화면에는
// 멀쩡한 QR 이 그려지므로 아무도 눈치채지 못한다, 종이를 다 인쇄해 붙인 뒤에야 안다.
// 그래서 모르면 비워 두지 않고, 지금 들어온 요청의 주소를 쓴다. 그건 언제나 맞는 값이다.
//   ① 상인회 개별 도메인 → ② 운영사가 정해 둔 PUBLIC_ORIGIN → ③ 지금 이 요청의 주소
function consentOrigin(ctx) {
  const { assoc, env, request, url } = ctx;
  if (assoc && assoc.custom_domain) return `https://${assoc.custom_domain}`;
  if (env && env.PUBLIC_ORIGIN) return String(env.PUBLIC_ORIGIN).replace(/\/+$/, "");
  try { return new URL(request ? request.url : url).origin; } catch { return ""; }
}

// ================= 간편동의서 (공개) =================
//
// 로그인도 사전 등록도 없다. 링크(또는 QR)를 받은 사장님이 그 자리에서 적고 서명한다.
//
// 이 화면을 여는 사람은 가게에서 일하다 단톡방 링크를 누른 40~60대 사장님이다.
// 그래서 한 화면에 한 가지만 묻고, 설명을 길게 쓰지 않는다, 길면 그 자리에서 닫는다.
export async function consentForm(ctx) {
  const { db, env, assoc, base, params, query, csrf } = ctx;
  const f = await D.getConsentFormByToken(db, params.token, assoc.id);
  if (!f) return notFoundResponse(ctx);
  const opts = CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

  // 닫아 둔 링크. 404 로 보내지 않는다, 사장님은 자기가 잘못 눌렀다고 생각하게 된다.
  if (!f.enabled) {
    const shut = `<section class="section page-top"><div class="container narrow">
      <div class="empty-card"><b>지금은 동의서를 받지 않습니다</b>
        <p>접수가 끝났거나 잠시 닫아 둔 상태입니다. ${assoc.phone
          ? `상인회 사무실(<a href="tel:${esc(assoc.phone)}">${esc(assoc.phone)}</a>)로 문의해 주세요.`
          : "상인회 사무실로 문의해 주세요."}</p></div></div></section>`;
    return html(layout({ title: f.title, assoc, base, body: shut, csrf, noIndex: true }));
  }

  const body = `<section class="section page-top"><div class="container narrow">
    <div class="section-head"><h1 class="section-title">${esc(f.title)}</h1>
      <p class="section-lead">${esc(assoc.name)}</p></div>
    ${flashOf(query)}

    <section class="consent-doc" aria-label="동의 내용">
      <div class="consent-body">${esc(f.body).replace(/\n/g, "<br />")}</div>
    </section>

    <form method="post" action="${base}/consent/${esc(f.token)}" class="stack-form consent-form" id="signForm">
      <input type="hidden" name="_csrf" value="${csrf}" />
      <p class="consent-step">아래 칸을 채우고 맨 아래에 서명해 주세요.</p>
      <label>상호 <small>(가게 이름)</small><input type="text" name="biz_name" required maxlength="100"
        autocomplete="organization" placeholder="예: 방배 커피" /></label>
      <label>사장님 성함<input type="text" name="name" required maxlength="60" autocomplete="name" /></label>
      <label>휴대폰 번호<input type="tel" name="phone" required maxlength="13" inputmode="numeric"
        placeholder="010-1234-5678" autocomplete="tel" /></label>
      <label>업종<select name="category">${opts}</select></label>
      ${f.ask_address ? `<label>가게 주소<input type="text" name="address" maxlength="200"
        autocomplete="street-address" placeholder="예: 서울 서초구 방배로 42" /></label>` : ""}
      <label>이메일 <small>(선택 · 없으셔도 됩니다)</small><input type="email" name="email" maxlength="120"
        autocomplete="email" /></label>

      <label class="check check-tap"><input type="checkbox" name="agree" value="1" required />
        위 내용을 모두 읽었으며, 개인정보 수집·이용에 동의합니다.</label>

      <label>서명 <small>(네모 칸 안에 손가락으로 쓰세요)</small>
        <div class="sign-pad-wrap"><canvas id="signPad" class="sign-pad" width="600" height="200"></canvas>
          <button type="button" class="btn btn-ghost btn-xs sign-clear" id="signClear">지우기</button></div></label>
      <input type="hidden" name="signature" id="signatureData" />

      <div class="hp-field" aria-hidden="true"><label>이 칸은 비워 두세요<input type="text" name="website" tabindex="-1" autocomplete="off" /></label></div>
      ${turnstileWidget(env)}
      <button class="btn btn-primary btn-block">동의하고 보내기</button>
    </form>
    <p class="auth-note">보내 주신 내용은 ${esc(assoc.name)}의 회원 관리에만 쓰입니다.
      상인회에서 확인한 뒤 가게 페이지를 열어 드립니다.</p>
  </div></section>`;

  // noIndex: 검색엔진에 올릴 화면이 아니다. 링크를 받은 분만 쓰는 자리다.
  return html(layout({ title: f.title, assoc, base, body, csrf, noIndex: true,
    scripts: `${turnstileScript(env)}<script src="${assetUrl("/js/sign.js")}" defer></script>` }));
}

// ================= 회원가입 =================
export function registerForm(ctx) {
  // 셀프 가입을 받지 않는 제품에서는 URL 도 닫는다. 메뉴에서만 감추면 업체 레코드가 생겨
  // 쓰지도 않을 대시보드가 딸려 오고, 모집형에서는 아무나 '가맹점'을 자칭해 목록에 오른다.
  if (ctx.assoc && !kindOf(ctx.assoc).selfRegister) return notFoundResponse(ctx);
  const { env, assoc, base, query, csrf } = ctx;
  const opts = CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead(assoc.name + " 가입", "점포 정보를 등록하고 사진·소식을 공유하세요.", assoc)}${flashOf(query)}
    <form method="post" action="${base}/register" class="stack-form">
      <label>대표자 성함<input type="text" name="name" required maxlength="60" autocomplete="name" /></label>
      <label>휴대폰 <small>(선택 · 계약서 서명 요청을 카카오 알림톡으로 받습니다)</small><input type="tel" name="phone" maxlength="13" inputmode="numeric" placeholder="010-1234-5678" autocomplete="tel" /></label>
      <label>이메일<input type="email" name="email" required autocomplete="email" /></label>
      <label>비밀번호 (8자 이상)<input type="password" name="password" required minlength="8" autocomplete="new-password" /></label>
      <label>점포명<input type="text" name="business_name" required maxlength="100" autocomplete="organization" /></label>
      <label>업종<select name="category">${opts}</select></label>
      <label class="check check-tap"><input type="checkbox" name="agree" value="1" required /> <a href="/privacy" target="_blank">개인정보 수집·이용</a>에 동의합니다.</label>
      ${turnstileWidget(env)}
      <button class="btn btn-primary btn-block">가입 신청</button>
    </form><p class="auth-note">가입 후 관리자 승인 시 일반에 공개됩니다.</p></div></div></section>`;
  return html(layout({ title: "가입", assoc, base, body, csrf, scripts: turnstileScript(env), authScreen: true }));
}

// ================= 명부 붙여넣기로 회원 한 번에 등록 =================
//
// GET 과 POST 를 **둘 다 여기서** 받습니다. 이 화면의 본체가 '미리보기' 이기 때문입니다,
// 붙여넣은 명부를 어떻게 읽었는지(전화번호를 어떻게 고쳤는지, 업종을 어디로 묶었는지)를
// 표로 보여 준 다음에 넣습니다. 미리보기는 아무것도 바꾸지 않으므로 화면 쪽 일이고,
// 실제로 쓰는 일(importMemberRows)만 api.js 가 합니다. 두 파일의 방향은 그대로입니다.
export async function adminMembersImport(ctx) {
  const { db, assoc, base, user, csrf, form } = ctx;
  if (assoc.kind === "esign") return notFoundResponse(ctx);

  const posted = !!form;   // ctx.form 은 POST 일 때만 채워집니다
  const text = posted ? String(form.get("roster") || "") : "";
  const prefix = posted ? cap(String(form.get("prefix") || "").trim(), 40) : guessPrefix(assoc.address);
  const confirm = posted && form.get("confirm") === "1";

  let err = "", rows = null, done = null, guessed = null;
  if (posted && !text.trim()) err = "명부를 붙여넣어 주세요.";
  else if (posted) {
    const parsed = parseMemberRoster(text, { prefix });
    if (parsed.error) err = parsed.error;
    else {
      // 머리글 없이 붙여넣어 칸을 내용으로 알아낸 경우, 표 위에 적어 줍니다.
      guessed = parsed.inferred ? describeColumns(parsed.inferred) : null;
      rows = markExisting(parsed.rows, (await D.listAllBusinesses(db, assoc.id)).map((b) => b.name));
      // 미리보기에서 본 것과 넣는 것이 같은 줄이어야 합니다. 그래서 넣을 때도 같은 글자를
      // 다시 읽습니다, 화면이 보낸 '이미 해석된 값' 을 믿지 않습니다.
      if (confirm) done = await importMemberRows(ctx, rows);
    }
  }

  // 지금 이 상인회에 몇 곳이 들어와 있는지를 늘 적어 둡니다. 명부가 두 번 들어가
  // 목록이 두 배가 된 상태는 오류로 보이지 않아서, 숫자를 보여 주지 않으면 아무도 모릅니다.
  const haveN = (await D.listAllBusinesses(db, assoc.id)).length;
  const okN = rows ? rows.filter((r) => r.status === "ok").length : 0;
  const dupN = rows ? rows.filter((r) => r.status === "dup").length : 0;
  const badN = rows ? rows.filter((r) => r.status === "bad").length : 0;
  const fixedN = rows ? rows.filter((r) => r.phoneFixed).length : 0;

  const mark = { ok: ["badge-ok", "등록합니다"], made: ["badge-ok", "등록했습니다"],
    dup: ["badge-muted", "이미 있음"], bad: ["badge-wait", "확인 필요"] };
  const table = rows ? `<div class="table-scroll"><table class="admin-table roster-table">
    <thead><tr><th>#</th><th>상호</th><th>대표자</th><th>휴대폰</th><th>주소</th><th>업종 → 분류</th><th>상태</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="rs-${r.status}">
      <td>${r.seq}</td><td><b>${esc(r.name) || "<i>비었음</i>"}</b></td>
      <td>${esc(r.owner) || '<span class="muted">모름</span>'}</td>
      <td>${r.phone ? `${esc(D.formatPhone(r.phone))}${r.phoneFixed ? ' <span class="badge badge-info">0 붙임</span>' : ""}` : '<span class="muted">없음</span>'}</td>
      <td class="rs-addr">${esc(r.address) || '<span class="muted">없음</span>'}</td>
      <td>${r.rawCat ? `${esc(r.rawCat)} → ` : ""}<b>${esc(r.category)}</b>${r.catGuessed ? ' <span class="badge badge-info">상호로 짐작</span>' : ""}</td>
      <td><span class="badge ${mark[r.status][0]}">${mark[r.status][1]}</span>${
        r.note ? `<br /><small>${esc(r.note)}</small>` : ""}</td></tr>`).join("")}</tbody></table></div>` : "";

  const inner = `
    ${done ? `<div class="flash flash-ok"><b>${done.made}곳을 등록했습니다.</b>
      ${done.skipped ? `이미 있던 ${done.skipped}곳은 건너뛰었습니다. ` : ""}${done.failed ? `${done.failed}곳은 넣지 못했습니다, 아래 표에서 확인해 주세요. 그대로 다시 붙여넣으면 그 줄부터 들어갑니다. ` : ""}이제 모두 <b>${haveN}곳</b>입니다.</div>
      <p class="panel-hint"><b>다음은 지도 연결입니다.</b> 한 번 붙여 두면 지도 위 핀·가게 대표번호·도로명주소·
        대표사진 가져오기가 함께 열립니다. <a class="btn btn-sm btn-cta" href="${base}/admin/members/map">지도에 한꺼번에 연결 →</a></p>
      <p class="panel-hint">그다음은 사진과 영업시간입니다, 사장님께 요청 링크를 보내면 로그인 없이 폰에서 직접 올려 주십니다.</p>` : ""}

    <section class="panel">
      <h2 class="panel-title">엑셀 명부를 그대로 붙여넣기</h2>
      <p class="panel-hint">엑셀에서 칸을 통째로 복사(Ctrl+C)한 뒤 아래에 붙여넣으세요(Ctrl+V).
        <b>머리글 줄은 없어도 됩니다</b>, 없으면 칸의 내용을 보고 무슨 칸인지 알아내고, 어떻게 읽었는지
        미리보기 위에 적어 드립니다. 머리글을 넣으면 <b>상호 · 대표자 · 전화번호 · 주소 · 업종</b> 순서가
        아니어도 되고, 없는 칸이 있어도 됩니다, <b>상호</b> 한 칸만 있으면 넣을 수 있습니다.
        한 번에 ${IMPORT_MAX}줄까지.</p>
      ${err ? `<div class="flash flash-err">${esc(err)}</div>` : ""}
      <form method="post" action="${base}/admin/members/import" class="stack-form" data-once>
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <label>주소 앞에 붙일 말 <small>비워 두면 명부에 적힌 주소를 그대로 씁니다</small>
          <input type="text" name="prefix" maxlength="40" value="${esc(prefix)}" placeholder="예: 서울 서초구" /></label>
        <label>명부
          <textarea name="roster" rows="10" required placeholder="상호&#9;대표자&#9;전화번호&#9;주소&#9;업종&#10;버들카페&#9;김방배&#9;010-1234-5678&#9;방배중앙로 174&#9;카페">${esc(text)}</textarea></label>
        <div class="finish-acts">
          <button class="btn btn-primary">${rows ? "다시 읽기" : "미리보기"}</button>
          ${rows && okN ? `<button class="btn btn-cta" name="confirm" value="1">${okN}곳 등록하기</button>` : ""}
        </div>
      </form>
    </section>

    ${rows ? `<section class="panel">
      <h2 class="panel-title">이렇게 읽었습니다
        <span class="badge badge-ok">${done ? `${done.made}곳 등록` : `${okN}곳 등록 예정`}</span>
        ${dupN ? `<span class="badge badge-muted">${dupN}곳 이미 있음</span>` : ""}
        ${badN ? `<span class="badge badge-wait">${badN}곳 확인 필요</span>` : ""}</h2>
      <ul class="roster-notes">
        ${guessed ? `<li><b>머리글이 없어서 칸의 내용을 보고 읽었습니다, ${esc(guessed.join(" · "))}.</b>
          맞는지 아래 표를 한 번만 훑어 주세요. 틀렸으면 명부 맨 위에
          <code>상호&#9;대표자&#9;전화번호&#9;주소&#9;업종</code> 한 줄을 넣고 다시 붙여넣으면 그대로 읽습니다.</li>` : ""}
        ${fixedN ? `<li><b>전화번호 ${fixedN}개의 맨 앞 0 을 되살렸습니다.</b>
          엑셀은 <code>01012345678</code> 을 숫자로 보고 <code>1012345678</code> 로 저장합니다.
          그대로 두면 저장은 되는데 <b>손님이 걸었을 때만 안 걸립니다</b>.</li>` : ""}
        <li><b>휴대폰은 사장님 계정에만 넣고, 가게 페이지에는 안 띄웁니다.</b>
          명부의 번호는 대표자 개인 번호입니다. 손님 화면에 그대로 걸면 개인 번호를 인터넷에 올리는 것이 됩니다.
          손님이 볼 가게 대표번호는 나중에 <b>지도에서 찾아</b> 채웁니다, 그건 원래 공개된 번호입니다.</li>
        <li><b>업종은 손님 화면의 일곱 분류로 묶었습니다.</b> 위 표의 <code>원래 업종 → 분류</code> 를 봐 주세요.
          다르게 하고 싶은 곳은 등록한 뒤 그 가게 화면에서 고치면 됩니다.</li>
        <li><b>같은 명부를 다시 넣어도 중복이 안 생깁니다.</b> 이미 있는 상호는 건너뜁니다,
          중간에 끊겨도 그대로 다시 붙여넣으면 못 들어간 것만 들어갑니다.</li>
        <li><b>임시 비밀번호는 만들지 않습니다.</b> ${rows.length}개를 화면에 쏟아 봐야 옮겨 적을 수 없습니다.
          사장님이 직접 로그인해야 할 때만 회원 목록에서 비밀번호를 정해 주세요.
          사진은 <b>로그인 없이</b> 요청 링크로 받습니다.</li>
      </ul>
      ${table}
    </section>` : ""}`;

  const body = await consoleShell(ctx, {
    title: "명부로 한 번에 등록", active: "people",
    eyebrow: `<a href="${base}/admin#s-people">← 회원·점포</a>`,
    sub: `상인회가 이미 갖고 있는 엑셀 명부를 붙여넣으면 가게가 한 번에 등록됩니다. 지금 ${haveN}곳이 등록돼 있습니다.`,
    body: inner,
  });
  return html(layout({ title: "명부로 한 번에 등록", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/submit-once.js")}" defer></script>` }));
}

// ================= 사진 요청 링크를 한 번에 뽑기 =================
//
// 지도가 못 주는 것이 둘 있습니다: **영업시간**과 **사장님이 직접 찍은 사진**.
// 결국 사장님께 여쭤야 하는데, 링크는 가게 화면에 들어가야 하나씩 만들어졌습니다.
// 114곳이면 화면을 114번 열어야 하고, 그러면 아무도 안 합니다.
//
// 그래서 여기서 **보낼 글까지 통째로** 만들어 줍니다. 회장님은 복사해서 카톡에 붙이기만
// 하면 됩니다. 링크만 주면 "뭐라고 써서 보내지" 에서 또 한 번 멈춥니다.
const ASK_PER = 40;
export async function adminMembersLinks(ctx) {
  const { db, env, assoc, base, user, csrf, query } = ctx;
  if (assoc.kind === "esign") return notFoundResponse(ctx);

  const page = Math.max(1, parseInt(query.get("p") || "1", 10) || 1);
  const [total, rows] = await Promise.all([
    D.countBusinessesToAsk(db, assoc.id).catch(() => 0),
    D.listBusinessesToAsk(db, assoc.id, ASK_PER, (page - 1) * ASK_PER).catch(() => []),
  ]);
  const pages = Math.max(1, Math.ceil(total / ASK_PER));
  // 알림톡 단추는 세 가지가 다 있어야 열린다: 발송 열쇠 · 조직 스위치 · 심사 통과한 문구.
  // 하나라도 없으면 단추 대신 **왜 안 되는지** 를 적는다, 없는 단추는 고장으로 보인다.
  const talkTpl = await templateCodeFor(db, "photo_ask").catch(() => "");
  const talkReady = canAutoSend(env, assoc) && !!talkTpl;
  const talkWhy = !notifyEnabled(env) ? "발송 열쇠가 없어 아직 안 됩니다 (운영사 설정)"
    : !autoNotifyOn(assoc) ? "설정에서 알림톡 발송을 켜면 열립니다"
    : "'가게 사진·영업시간 요청' 문구가 카카오 심사를 통과하면 열립니다 (아래 '나에게 할 일' 참고)";
  const withPhone = (await D.listBusinessesToAsk(db, assoc.id, 500, 0).catch(() => [])).filter((b) => b.owner_phone).length;

  // 링크는 서명이 붙은 값이라 한 곳당 한 번 만들어야 합니다. 한 쪽에 40곳까지만 만드는 이유입니다.
  const made = await Promise.all(rows.map(async (b) => ({
    ...b,
    url: `${ORIGIN}${base}/photos/${encodeURIComponent(await makePhotoToken(env.SESSION_SECRET, assoc.id, b.id))}`,
  })));
  const msgOf = (b) => `[${assoc.name}] ${b.owner_name ? b.owner_name + " 사장님, " : ""}안녕하세요. `
    + `홈페이지에 올릴 가게 사진을 부탁드립니다.\n`
    + `아래 링크를 누르시면 로그인 없이 휴대폰에서 바로 올리실 수 있습니다. (2주 안에 열어 주세요)\n${b.url}`;

  const needWhat = () => "사진";
  const table = made.length ? `<div class="table-scroll"><table class="admin-table roster-table">
    <thead><tr><th>가게 · 보내기</th><th>사장님</th><th>없는 것</th></tr></thead>
    <tbody>${made.map((b) => `<tr>
      <td><a href="${base}/admin/business/${b.id}"><b>${esc(b.name)}</b></a>
        <div class="act-two">${b.owner_phone ? `<a class="btn btn-xs btn-primary" href="sms:${esc(String(b.owner_phone).replace(/\D/g, ""))}?&body=${encodeURIComponent(msgOf(b))}">문자로 보내기</a>` : ""}<button type="button" class="btn btn-xs btn-outline" data-copy="${esc(msgOf(b))}">이 글 복사</button></div></td>
      <td>${esc(b.owner_name || "")}${b.owner_phone ? `<br /><small><a href="tel:${esc(b.owner_phone)}">${esc(D.formatPhone(b.owner_phone))}</a></small>` : '<br /><small class="muted">번호 없음</small>'}</td>
      <td><span class="badge badge-wait">${esc(needWhat(b))}</span></td>
    </tr>`).join("")}</tbody></table></div>` : "";

  const allText = made.map(msgOf).join("\n\n");
  const inner = `
    <section class="panel">
      <h2 class="panel-title">사진 요청 링크
        <span class="badge ${total ? "badge-wait" : "badge-ok"}">${total}곳에 부탁드릴 것이 있습니다</span></h2>
      <p class="panel-hint">지도가 못 주는 것이 둘 있습니다, <b>영업시간</b>과 <b>사장님이 직접 찍은 사진</b>.
        아래 글을 복사해 카톡으로 보내시면, 사장님은 <b>로그인 없이</b> 휴대폰에서 바로 올리십니다.</p>
      <ul class="roster-notes">
        <li><b>링크는 2주 동안만 열립니다.</b> 지나면 이 화면에서 다시 뽑으시면 됩니다.</li>
        <li><b>사장님이 올리면 회장님께 알림이 남습니다.</b> 안 들어온 곳만 챙기시면 됩니다.</li>
        <li><b>이미 다 갖춘 가게는 여기 안 나옵니다.</b> 사진도 있고 영업시간도 있는 곳은 부탁드릴 것이 없습니다.</li>
        <li><b>휴대폰에서 이 화면을 열면 '문자로 보내기' 가 문자 앱을 바로 엽니다.</b> 글과 링크가 채워진 채 열리니 보내기만 누르시면 됩니다. 카카오 심사도, 복사도 필요 없습니다(문자 요금은 회장님 휴대폰 요금제로 나갑니다).</li>
        <li><b>영업시간을 회장님이 아시는 곳</b>은 <a href="${base}/admin/members/hours">영업시간 한꺼번에 적기</a>에서 직접 적으셔도 됩니다.</li>
      </ul>
      ${total === 0 ? `<p class="panel-hint"><b>부탁드릴 곳이 없습니다.</b> 모든 가게에 사진이 있습니다.</p>` : ""}
      ${total > 0 ? (talkReady
        ? `<form method="post" action="${base}/admin/members/links/alimtalk" class="inline-form" data-once>
            <input type="hidden" name="_csrf" value="${esc(csrf)}" />
            <button class="btn btn-cta">휴대폰 번호 있는 ${withPhone}곳에 알림톡으로 한 번에 부탁하기</button>
            <span class="panel-hint">한 건씩 요금이 듭니다. 보내기 전에 아래 명단을 한 번 훑어 주세요.</span></form>`
        : `<p class="panel-hint"><b>알림톡으로 한 번에 보내기</b>는 ${talkWhy}.
            그때까지는 아래 글을 복사해 카톡으로 보내 주세요.</p>`) : ""}
    </section>

    ${made.length ? `<section class="panel">
      <h2 class="panel-title">이 쪽 ${made.length}곳 <span class="badge badge-muted">${page} / ${pages}쪽</span></h2>
      <p class="panel-hint">한 곳씩 복사하거나, 아래 칸을 통째로 복사해 나눠 보내셔도 됩니다.</p>
      <div class="stack-form"><label>이 쪽 ${made.length}곳 보낼 글 모두
        <textarea rows="8" readonly data-select-all>${esc(allText)}</textarea></label></div>
      ${table}
      ${pages > 1 ? `<nav class="pager" aria-label="쪽 이동">${
        Array.from({ length: pages }, (_, i) => i + 1).map((n) => n === page
          ? `<span class="on" aria-current="page">${n}</span>`
          : `<a href="${base}/admin/members/links?p=${n}">${n}</a>`).join("")}</nav>` : ""}
    </section>` : ""}`;

  const body = await consoleShell(ctx, {
    title: "사진 요청 링크", active: "people",
    eyebrow: `<a href="${base}/admin#s-people">← 회원·점포</a>`,
    sub: "사장님께 보낼 글과 링크를 한 번에 만듭니다. 복사해서 카톡에 붙이시면 됩니다.",
    body: inner,
  });
  return html(layout({ title: "사진 요청 링크", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/super-tabs.js")}" defer></script>` }));
}

// ================= 지도 사진을 한꺼번에 가져오기 =================
//
// 한 곳씩 누르는 단추는 원래 있었다. 그런데 가게가 114곳이면 114번 눌러야 하고,
// 그 화면을 114번 열고 닫는 사람은 없다. 기능이 있는데도 사진이 한 장도 안 들어온
// 이유가 그것이다. 여기서는 여섯 곳씩 끊어 스스로 돌린다.
export async function adminMembersPhotos(ctx) {
  const { db, env, assoc, base, user, csrf, form } = ctx;
  if (assoc.kind === "esign") return notFoundResponse(ctx);

  const storeOn = storage.enabled(env);
  let run = null;
  if (form && storeOn) run = await photoChunk(ctx, { after: Number(form.get("after")) || 0 });

  const [total, left, withPhoto] = await Promise.all([
    D.listAllBusinesses(db, assoc.id).then((l) => l.length).catch(() => 0),
    D.countBusinessesForPlacePhoto(db, assoc.id).catch(() => 0),
    D.countBusinessesWithImage(db, assoc.id).catch(() => 0),
  ]);
  const pct = total ? Math.round((withPhoto / total) * 100) : 0;

  const runTable = run && run.rows.length ? `<div class="table-scroll"><table class="admin-table roster-table">
    <thead><tr><th>가게</th><th>결과</th></tr></thead>
    <tbody>${run.rows.map((r) => `<tr class="rs-${r.ok ? "ok" : "dup"}">
      <td><a href="${base}/admin/business/${r.id}"><b>${esc(r.name)}</b></a></td>
      <td><span class="badge ${r.ok ? "badge-ok" : "badge-muted"}">${r.ok ? "담았습니다" : "없습니다"}</span>
        <br /><small>${esc(r.why)}</small></td></tr>`).join("")}</tbody></table></div>` : "";

  const goForm = (label, after, auto) => `<form method="post" action="${base}/admin/members/photos" class="inline-form"${
    auto ? " data-auto-next" : ""} data-once>
    <input type="hidden" name="_csrf" value="${esc(csrf)}" />
    <input type="hidden" name="after" value="${after}" />
    <button class="btn btn-${auto ? "outline" : "cta"}">${label}</button></form>`;

  const inner = `
    <section class="panel">
      <h2 class="panel-title">지도 사진 한꺼번에 가져오기
        <span class="badge ${withPhoto === total && total ? "badge-ok" : "badge-wait"}">사진 있는 곳 ${withPhoto} / ${total}곳</span></h2>
      <div class="done-bar${pct < 60 ? " is-low" : ""}"><i style="width:${pct}%"></i></div>
      <p class="panel-hint">지도에 연결된 가게의 <b>대표 사진 한 장</b>을 담습니다.
        사진이 없으면 목록에서 회색 상자로 보이고, 그러면 손님이 누를 이유가 없습니다.</p>
      ${storeOn ? "" : `<div class="flash flash-warn">사진 저장소(R2)가 아직 연결되지 않았습니다. 운영사에 문의해 주세요.</div>`}
      ${run && run.error ? `<div class="flash flash-err">${esc(run.error)}</div>` : ""}
      <ul class="roster-notes">
        <li><b>이 사진은 남이 찍은 것입니다.</b> 지도의 대표 사진은 대개 손님이 올린 후기 사진이라,
          담을 때 <b>어디서 왔는지를 함께 저장</b>합니다. 내려 달라는 요청이 오면 어느 사진인지 찾을 수 있어야 하기 때문입니다.
          <b>사장님이 보내 주신 사진이 들어오면 그걸로 바꾸는 것이 가장 좋습니다.</b></li>
        <li><b>이미 사진이 있는 가게는 건너뜁니다.</b> 남의 후기 사진이 사장님 사진 옆에 쌓이지 않게 합니다.</li>
        <li><b>지도에 사진이 없는 가게도 많습니다.</b> 그건 실패가 아니라 그 가게 지도에 아직 사진이 없는 것입니다,
          그런 곳은 사장님께 요청 링크를 보내는 쪽이 빠릅니다.</li>
        <li><b>${PHOTO_CHUNK}곳씩 끊어 돌립니다.</b> 중간에 멈춰도 눌렀던 자리부터 이어지고, 담은 곳은 다시 묻지 않습니다.</li>
      </ul>
      ${total === 0
        ? `<p class="panel-hint">아직 등록된 가게가 없습니다. 먼저 <a href="${base}/admin/members/import">명부로 한 번에 등록</a>해 주세요.</p>`
        : left === 0
          ? `<p class="panel-hint"><b>더 가져올 곳이 없습니다.</b> 지도에 연결됐고 사진이 없는 가게가 없습니다.
              ${withPhoto < total ? `사진이 없는 나머지는 <a href="${base}/admin/members/map">지도에 먼저 연결</a>하거나,
              <a href="${base}/admin/members/links">사장님께 요청 링크 보내기</a>로 부탁드리세요.` : ""}</p>`
          : storeOn ? goForm(run ? `다음 ${PHOTO_CHUNK}곳 가져오기` : `자동으로 가져오기 시작 (남은 ${left}곳)`,
              run && !run.error ? run.cursor : 0, !!(run && !run.error && !run.done)) : ""}
    </section>

    ${run ? `<section class="panel"><h2 class="panel-title">이번에 돌린 ${run.rows.length}곳
      ${run.got ? `<span class="badge badge-ok">${run.got}장 담음</span>` : ""}</h2>
      ${runTable || `<p class="panel-hint">더 돌릴 가게가 없습니다.</p>`}</section>` : ""}`;

  const body = await consoleShell(ctx, {
    title: "지도 사진 한꺼번에 가져오기", active: "people",
    eyebrow: `<a href="${base}/admin#s-people">← 회원·점포</a>`,
    sub: "지도에 연결된 가게의 대표 사진을 한 장씩 담아 옵니다.",
    body: inner,
  });
  return html(layout({ title: "지도 사진 한꺼번에 가져오기", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/auto-next.js")}" defer></script><script src="${assetUrl("/js/submit-once.js")}" defer></script>` }));
}

// ================= 영업시간 한꺼번에 적기 =================
//
// 네 숫자(등록·지도·사진·영업시간) 가운데 영업시간만 지도가 못 준다. 사장님께 여쭤보는
// 링크는 있지만 답은 며칠 뒤에 오고 반은 안 온다. 회장님은 골목 가게가 몇 시에 여닫는지
// 대개 안다, 한 화면에서 쭉 적게 한다. 비슷한 가게가 많으니 "빈 칸 모두 채우기" 와
// "위와 같게" 두 단추로 대부분은 두세 번 눌러 끝난다.
export async function adminMembersHours(ctx) {
  const { db, assoc, base, user, csrf } = ctx;
  if (assoc.kind === "esign") return notFoundResponse(ctx);
  const rows = await D.listBusinessesNoHours(db, assoc.id, 300).catch(() => []);
  const total = await D.countBusinessesWithHours(db, assoc.id).catch(() => 0);
  const inner = `
    <section class="panel">
      <h2 class="panel-title">영업시간 한꺼번에 적기 ${rows.length ? `<span class="badge badge-wait">${rows.length}곳 비어 있음</span>` : `<span class="badge badge-ok">다 채워짐</span>`}</h2>
      <p class="panel-hint">영업시간이 없는 가게는 홈 첫 화면의 <b>'지금 문 연 곳'</b> 에 안 뜹니다. 사장님께 여쭤보는 것이
        가장 정확하지만(<a href="${base}/admin/members/links">요청 링크</a>), 회장님이 아시는 곳은 여기서 한 번에 적으시면 됩니다.
        사장님이 나중에 보내시면 그 값으로 바뀝니다.</p>
      <ul class="roster-notes">
        <li><b>적는 법</b>-<code>10:00-22:00</code>, <code>10시~22시 일요일 휴무</code>, <code>오전 11시 - 오후 9시 · 월 휴무</code>
          처럼 적으면 알아서 정리합니다. 여는 시각과 닫는 시각 둘이 있어야 합니다.</li>
        <li><b>골목 가게는 시간이 비슷합니다.</b> 맨 위 칸에 한 번 적고 <b>빈 칸 모두 채우기</b> 를 누른 뒤, 다른 곳만 고치세요.
          모르는 가게는 비워 두면 됩니다, 빈 칸은 저장하지 않습니다.</li>
      </ul>
      ${rows.length ? `<form method="post" action="${base}/admin/members/hours" class="stack-form" data-once>
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <div class="hours-fill">
          <label>빈 칸에 한 번에 넣을 값 <input type="text" id="hours-fill" placeholder="예: 10:00-22:00 · 일요일 휴무" autocomplete="off" /></label>
          <button type="button" class="btn btn-outline" data-fill-empty="hours-fill">빈 칸 모두 채우기</button>
        </div>
        <div class="table-scroll"><table class="admin-table roster-table hours-table">
          <thead><tr><th>가게</th><th>영업시간</th></tr></thead>
          <tbody>${rows.map((b, i) => `<tr>
            <td><b>${esc(b.name)}</b><br /><small>${esc(b.category || "")}</small></td>
            <td class="hours-cell">
              <input type="text" name="h_${b.id}" data-hours-input placeholder="10:00-22:00" autocomplete="off" aria-label="${esc(b.name)} 영업시간" />
              ${i ? `<button type="button" class="btn btn-xs btn-ghost" data-same-as-above>위와 같게</button>` : ""}</td>
          </tr>`).join("")}</tbody></table></div>
        <div class="finish-acts"><button class="btn btn-cta">적은 것 모두 저장</button>
          <span class="panel-hint">지금까지 ${total}곳에 영업시간이 있습니다.</span></div>
      </form>` : `<p class="panel-hint"><b>비어 있는 가게가 없습니다.</b> ${total}곳 모두 영업시간이 있습니다.</p>`}
    </section>`;
  const body = await consoleShell(ctx, {
    title: "영업시간 한꺼번에 적기", active: "people",
    eyebrow: `<a href="${base}/admin#s-people">← 회원·점포</a>`,
    sub: "회장님이 아시는 가게의 영업시간을 한 화면에서 적습니다.",
    body: inner,
  });
  return html(layout({ title: "영업시간 한꺼번에 적기", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/hours-bulk.js")}" defer></script><script src="${assetUrl("/js/submit-once.js")}" defer></script>` }));
}

// ================= 명부의 가게들을 지도에 한꺼번에 연결 =================
//
// 상호만 있어도 지도에는 그 가게가 거의 다 있습니다. 한 번 연결해 두면 그 하나에
// 좌표(지도 핀) · 가게 대표번호 · 도로명주소 · 대표사진 가져오기 · 검색 노출이 전부
// 딸려 옵니다. 명부를 넣은 다음에 할 일은 사실상 이것 하나입니다.
//
// 여덟 곳씩 끊어 돌립니다(워커가 한 요청에서 바깥에 보낼 수 있는 수가 정해져 있습니다).
// 어디까지 했는지는 가게 번호로 넘기므로, 중간에 끊겨도 그 번호부터 이어집니다.
export async function adminMembersMap(ctx) {
  const { db, env, assoc, base, user, csrf, form } = ctx;
  if (assoc.kind === "esign") return notFoundResponse(ctx);

  const keys = mapKeys(env);
  const kakaoOn = keys.any;

  let run = null, unlinked = null;
  if (form && form.get("unlink") === "1") unlinked = await unlinkFar(ctx);
  else if (form && kakaoOn) run = await autoLinkChunk(ctx, { after: Number(form.get("after")) || 0 });

  // 골목에서 멀리 찍힌 가게. 잘못 붙은 것을 화면이 먼저 말해 줘야 회장님이 알 수 있습니다,
  // 지도를 열어 핀이 흩어진 것을 눈으로 보고서야 아는 것은 너무 늦습니다.
  const far = kakaoOn ? await farFromStreet(ctx).catch(() => ({ rows: [], center: null })) : { rows: [], center: null };

  // **목표가 둘입니다. 예전에는 하나로만 셌습니다.**
  //   ① 지도에 보이는가 (좌표), 손님이 핀을 보고 찾아온다
  //   ② 가게를 특정했는가 (지도 주소), 사진·대표번호가 여기에 딸려 온다
  // ②만 세면, 네이버로만 찾아지는 상인회에서는 ①이 아무리 늘어도 숫자가 안 움직입니다.
  // 실제로 "35곳에서 더 안 늘어난다" 가 그 뜻이었습니다.
  const [total, left, pinnedN] = await Promise.all([
    D.listAllBusinesses(db, assoc.id).then((l) => l.length).catch(() => 0),
    D.countUnlinkedBusinesses(db, assoc.id).catch(() => 0),
    D.countBusinessMarkers(db, assoc.id).catch(() => 0),
  ]);
  const linkedN = Math.max(0, total - left);
  const pct = total ? Math.round((pinnedN / total) * 100) : 0;
  // 아직 못 붙인 가게는 회장님이 그 화면에서 눈으로 고릅니다. 자동이 손드는 자리를 숨기지 않습니다.
  const rest = left ? await D.listUnlinkedBusinesses(db, assoc.id, 0, 60).catch(() => []) : [];

  const mark = {
    linked: ["badge-ok", "연결했습니다"],
    filled: ["badge-ok", "정보만 채웠습니다"],
    coord: ["badge-info", "지도 핀만 찍었습니다"],
    choose: ["badge-wait", "직접 고르세요"],
    none: ["badge-muted", "지도에 없습니다"],
  };
  const runTable = run && run.rows.length ? `<div class="table-scroll"><table class="admin-table roster-table">
    <thead><tr><th>우리 명부</th><th>지도에서 찾은 곳</th><th>주소</th><th>결과</th></tr></thead>
    <tbody>${run.rows.map((r) => `<tr class="rs-${r.status === "choose" ? "bad" : r.status === "none" ? "dup" : "ok"}">
      <td><b>${esc(r.name)}</b></td>
      <td>${esc(r.found) || '<span class="muted">-</span>'}</td>
      <td class="rs-addr">${esc(r.address) || '<span class="muted">-</span>'}</td>
      <td><span class="badge ${mark[r.status][0]}">${mark[r.status][1]}</span><br /><small>${esc(r.why)}</small>
        ${r.status === "choose" ? ` <a href="${base}/admin/business/${r.id}#p-info">고르러 가기 →</a>` : ""}</td>
    </tr>`).join("")}</tbody></table></div>` : "";

  const goForm = (label, after, auto) => `<form method="post" action="${base}/admin/members/map" class="inline-form"${
    auto ? ' data-auto-next' : ""}>
    <input type="hidden" name="_csrf" value="${esc(csrf)}" />
    <input type="hidden" name="after" value="${after}" />
    <button class="btn btn-${auto ? "outline" : "cta"}">${label}</button></form>`;

  const inner = `
    <section class="panel">
      <h2 class="panel-title">지도에 연결하기
        <span class="badge ${pinnedN >= total && total ? "badge-ok" : "badge-wait"}">지도에 보이는 곳 ${pinnedN} / ${total}</span>
        <span class="badge ${left ? "badge-muted" : "badge-ok"}">사진 가져올 수 있는 곳 ${linkedN} / ${total}</span></h2>
      <div class="done-bar${pct < 60 ? " is-low" : ""}"><i style="width:${pct}%"></i></div>
      <p class="panel-hint">상호와 주소로 카카오맵·네이버지도에 물어 그 가게를 찾아 붙입니다.
        <b>여기서 하는 일은 둘입니다.</b>
        <b>①</b> 지도에 보이게 하기, 주소만 있으면 됩니다. 손님이 핀을 보고 찾아옵니다.
        <b>②</b> 가게를 특정하기, 그 가게의 지도 페이지를 찾는 것입니다.
        여기에 <b>사진 가져오기·대표번호·도로명주소</b>가 딸려 옵니다.
        ①은 거의 다 되지만 ②는 지도에 그 가게가 없으면 안 됩니다, 두 숫자가 다른 것이 정상입니다.</p>
      <!-- 카카오와 네이버가 여는 문이 다르다. 예전에는 둘 중 하나만 있어도 '열쇠 있음' 으로
           쳐서, 네이버만 있는 조직은 아무것도 안 붙는데 화면이 아무 말도 하지 않았다. -->
      ${keys.any ? "" : `<div class="flash flash-warn">지도 검색 열쇠가 아직 등록되지 않았습니다. 운영사에 문의해 주세요.</div>`}
      ${keys.any && !keys.kakao ? `<div class="flash flash-warn"><b>지금은 네이버로만 찾고 있습니다.</b>
        <b>지도에 보이게 하는 것(①)은 됩니다</b>, 네이버 검색이 좌표를 주므로 핀은 찍힙니다.
        그런데 <b>가게를 특정하는 것(②)은 거의 안 됩니다.</b> 네이버 검색이 주는 링크는 그 가게
        <b>홈페이지</b>지 지도 페이지가 아니라서, 사진을 가져올 자리가 없습니다.
        <b>지도 사진은 카카오 열쇠가 있어야 됩니다</b>, 운영사에 카카오 REST 열쇠를 요청해 주세요.
        그때까지 사진은 <a href="${base}/admin/members/links">사장님께 요청 링크</a>로 받는 쪽이 빠릅니다.</div>` : ""}
      <p class="panel-hint">지도 열쇠: 카카오 <b>${keys.kakao ? "있음" : "없음"}</b> ·
        네이버 검색 <b>${keys.naver ? "있음" : "없음"}</b> ·
        네이버 클라우드 좌표 <b>${keys.ncp ? "있음" : "없음"}</b>
        <small>(카카오 = 지도 주소·사진·좌표 / 네이버 검색 = 가게 찾기·좌표 / 네이버 클라우드 = 주소→좌표)</small>
        ${!keys.kakao && !keys.ncp ? `<br /><small>네이버만으로 주소→좌표까지 하려면 지도 키(NAVER_MAP_CLIENT_ID)와
          짝인 비밀키 <code>NAVER_MAP_CLIENT_SECRET</code> 을 운영사에 넣어 달라고 하세요.</small>` : ""}</p>
      ${run && run.error ? `<div class="flash flash-err">${esc(run.error)}</div>` : ""}
      <!-- 기준점이 틀리면 멀쩡한 우리 가게가 전부 거부된다(실제로 45곳에서 멈췄다).
           그런데 그건 화면에 오류로 안 뜬다, "그냥 더 안 늘어나네" 로만 보인다.
           그래서 무엇을 기준으로 삼았는지를 반드시 적어 보여 준다. -->
      ${kakaoOn ? (far.center
        ? `<p class="panel-hint"><b>우리 골목 기준점:</b> ${esc(far.center.how)}
            <small>(${far.center.lat.toFixed(4)}, ${far.center.lng.toFixed(4)})</small>
           , 여기서 ${NEAR_KM}km 안에 있는 곳만 자동으로 붙입니다.
            엉뚱한 자리면 <a href="${base}/admin#s-settings">설정</a>에서 상인회 주소를 고쳐 주세요.</p>`
        : `<div class="flash flash-warn"><b>우리 골목이 어디인지 몰라 상당수가 안 붙습니다.</b>
            상호가 같기만 한 곳은 다른 동네 지점일 수 있어 자동으로 붙이지 않는데, 기준점이 없으면
            그 판단을 할 수가 없습니다. <a href="${base}/admin#s-settings">설정</a>에서
            <b>상인회 주소</b>를 넣어 주시면 그때부터 훨씬 많이 붙습니다.</div>`) : ""}
      <ul class="roster-notes">
        <li><b>우리 골목 안에서만 찾습니다.</b> 상가연합회는 한 골목이라, 상호가 똑같아도
          골목에서 ${NEAR_KM}km 넘게 떨어진 곳은 자동으로 붙이지 않습니다. 우리 골목이 어디인지는
          <b>상인회 주소</b>로 정합니다, 설정에 주소를 적어 두셔야 이 판정이 됩니다.</li>
        <li><b>확실할 때만 붙입니다.</b> 전화번호가 같거나, 도로명·번지가 맞거나, 상호가 정확히 같고 골목 안일 때입니다.
          애매한 곳은 그대로 두고 아래 목록에 남깁니다, <b>틀리게 붙는 것이 안 붙는 것보다 훨씬 나쁩니다.</b>
          엉뚱한 가게에 연결되면 손님이 그 핀을 보고 다른 가게로 걸어가는데, 화면에는 멀쩡해 보여 아무도 모릅니다.</li>
        <li><b>회장님이 채워 둔 값은 안 건드립니다.</b> 빈 칸만 지도가 메웁니다.
          가게 대표번호는 지도에 올라와 있는 <b>공개된 번호</b>라 손님 화면에 띄워도 됩니다.</li>
        <li><b>가게를 못 특정해도 주소가 있으면 지도 핀은 찍습니다.</b>
          가게를 특정하는 것(사진·대표번호가 딸려 옵니다)과 지도에 보이는 것은 다른 일입니다.
          핀만 찍힌 곳은 손님 지도에는 나오지만 <b>사진 가져오기는 안 됩니다</b>, 그건 장소 페이지가 있어야 합니다.</li>
        <li><b>${MAP_CHUNK}곳씩 끊어 돌립니다.</b> 중간에 멈춰도 눌렀던 자리부터 이어지고, 이미 붙은 곳은 건너뜁니다.</li>
      </ul>
      ${pinnedN >= total && total > 0 && left > 0
        ? `<p class="panel-hint"><b>${total}곳이 모두 지도에 보입니다.</b> 아직 가게를 특정하지 못한 ${left}곳은
            사진을 가져올 수 없습니다, <a href="${base}/admin/members/links">사장님께 요청 링크</a>로 받으시면 됩니다.</p>` : ""}
      ${left === 0 && total > 0
        ? `<p class="panel-hint"><b>${total}곳이 모두 지도에 연결됐습니다.</b> 다음은 사진입니다,
              한 곳씩 누르지 마시고 한 번에 가져오세요.
              <a class="btn btn-sm btn-cta" href="${base}/admin/members/photos">지도 사진 한꺼번에 가져오기 →</a></p>`
        : total === 0
          ? `<p class="panel-hint">아직 등록된 가게가 없습니다. 먼저 <a href="${base}/admin/members/import">명부로 한 번에 등록</a>해 주세요.</p>`
          : kakaoOn ? goForm(run ? `다음 ${MAP_CHUNK}곳 찾기` : `자동으로 찾기 시작 (남은 ${left}곳)`,
              run && !run.error ? run.cursor : 0, !!(run && !run.error && !run.done)) : ""}
    </section>

    ${unlinked != null ? `<div class="flash flash-ok"><b>${unlinked}곳의 잘못된 지도 연결을 풀었습니다.</b>
      이제 위에서 <b>자동으로 찾기</b>를 다시 돌리면, 우리 골목 안에서만 찾아 붙입니다.</div>` : ""}

    ${far.rows.length ? `<section class="panel"><h2 class="panel-title">우리 골목에서 멀리 찍힌 가게
      <span class="badge badge-wait">${far.rows.length}곳</span></h2>
      <p class="panel-hint"><b>상호가 같은 다른 동네 지점에 붙은 것입니다.</b>
        "노브랜드버거" 처럼 전국에 같은 이름이 있는 가게에서 일어납니다. 지도를 열면 핀이
        엉뚱한 동네에 찍히고, 손님이 그 핀을 보고 다른 가게로 걸어갑니다.
        연결을 풀면 좌표·지도주소와 <b>그 지점에서 딸려 온 대표번호</b>도 함께 지웁니다,
        남의 가게 번호를 우리 화면에 걸어 두는 것이 가장 나쁩니다. 명부에서 온 주소는 그대로 둡니다.</p>
      <div class="table-scroll"><table class="admin-table roster-table">
        <thead><tr><th>상호</th><th>지금 찍힌 주소</th><th>골목에서</th></tr></thead>
        <tbody>${far.rows.slice(0, 60).map((r) => `<tr class="rs-bad">
          <td><b>${esc(r.name)}</b></td><td class="rs-addr">${esc(r.address) || '<span class="muted">-</span>'}</td>
          <td>${Math.round(r.km)}km</td></tr>`).join("")}</tbody></table></div>
      ${far.rows.length > 60 ? `<p class="panel-hint">외 ${far.rows.length - 60}곳</p>` : ""}
      <form method="post" action="${base}/admin/members/map" class="inline-form" data-once>
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <input type="hidden" name="unlink" value="1" />
        <button class="btn btn-cta">${far.rows.length}곳 연결 풀고 다시 찾기</button></form></section>` : ""}

    <section class="panel">
      <h2 class="panel-title">네이버 플레이스 주소 여러 개 한 번에 붙이기</h2>
      <p class="panel-hint">카카오 열쇠 없이 <b>지도 사진을 받는 유일한 길</b>입니다. 네이버지도에서 그 가게를 열고
        <b>공유 → 링크 복사</b>한 주소를, 한 줄에 <code>상호 [탭] 주소</code> 로 붙여넣으세요.
        상호로 맞춰 붙이고, 지도 페이지가 아닌 주소는 받지 않습니다. 붙이고 나면
        <a href="${base}/admin/members/photos">지도 사진 한꺼번에</a>가 그 가게들을 가져옵니다.</p>
      <form method="post" action="${base}/admin/members/map/naver" class="stack-form" data-once>
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <label>상호와 네이버 플레이스 주소
          <textarea name="naver_links" rows="5" placeholder="버들카페&#9;https://naver.me/xxxx&#10;옹심이감자탕&#9;https://m.place.naver.com/restaurant/123456"></textarea></label>
        <div class="finish-acts"><button class="btn btn-outline">붙이기</button></div>
      </form>
    </section>

    ${run ? `<section class="panel"><h2 class="panel-title">이번에 돌린 ${run.rows.length}곳
      ${run.linked ? `<span class="badge badge-ok">${run.linked}곳 연결</span>` : ""}
      ${run.pinned ? `<span class="badge badge-info">${run.pinned}곳 핀만</span>` : ""}</h2>
      ${runTable || `<p class="panel-hint">더 돌릴 가게가 없습니다.</p>`}</section>` : ""}

    ${rest.length ? `<section class="panel"><h2 class="panel-title">아직 지도에 없는 가게
      <span class="badge badge-wait">${left}곳</span></h2>
      <p class="panel-hint">자동으로는 확신이 서지 않은 가게들입니다. 이름을 눌러 그 화면에서 직접 고르시면 됩니다,
        지도 검색칸에 상호가 미리 적혀 있습니다.</p>
      <ul class="pill-list">${rest.map((b) => `<li><a href="${base}/admin/business/${b.id}#p-info">${esc(b.name)}</a></li>`).join("")}</ul>
      ${left > rest.length ? `<p class="panel-hint">외 ${left - rest.length}곳</p>` : ""}</section>` : ""}`;

  const body = await consoleShell(ctx, {
    title: "지도에 한꺼번에 연결", active: "people",
    eyebrow: `<a href="${base}/admin#s-people">← 회원·점포</a>`,
    sub: "상호와 주소로 카카오맵·네이버지도에서 그 가게를 찾아 붙입니다.",
    body: inner,
  });
  return html(layout({ title: "지도에 한꺼번에 연결", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/auto-next.js")}" defer></script><script src="${assetUrl("/js/submit-once.js")}" defer></script>` }));
}

// ================= 사장님 사진 보내기 (로그인 없이, 링크 하나로) =================
//
// 이 화면을 여는 사람은 카톡으로 링크를 받은 40~60대 사장님이고, 폰으로 한 손에 들고 봅니다.
// 그래서 **한 화면에 단추 하나**입니다. 설명을 길게 쓰면 그 자리에서 닫습니다.
// 로그인도, 앱 설치도, 회원가입도 없습니다, 사진을 모으는 데 그 셋이 전부 걸림돌이었습니다.
export async function ownerPhotoPage(ctx) {
  const { db, env, assoc, base, query, csrf } = ctx;
  const token = String(ctx.params.token || "");
  const t = await verifyPhotoToken(env.SESSION_SECRET, token, assoc.id);
  const shell = (inner, title) => html(layout({ title, assoc, base, body:
    `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">${inner}</div></div></section>`,
    csrf, scripts: `<script src="${assetUrl("/js/upload-resize.js")}" defer></script><script src="${assetUrl("/js/paste-upload.js")}" defer></script><script src="${assetUrl("/js/file-preview.js")}" defer></script>` }));

  if (!t) return shell(`${authHead("링크가 만료되었습니다", "사진 보내기 링크는 2주 동안만 열려 있습니다.", assoc)}
    <p class="auth-note">${esc(assoc.name)}에 연락해 새 링크를 요청해 주세요.</p>`, "사진 보내기");

  const b = await D.getBusinessById(db, t.b);
  if (!b || b.association_id !== assoc.id) return notFoundResponse(ctx);
  const here = `${base}/photos/${encodeURIComponent(token)}`;

  // ── 영업시간 여쭙기 ──────────────────────────────────────────────────
  //
  // 상호·주소·전화·좌표·대표사진은 지도에서 딸려 오는데 **영업시간만 안 옵니다.**
  // 가게 수만큼 누군가 손으로 적어야 하는 유일한 값이고, 홈페이지의 '지금 문 연 곳' 이
  // 여기에 걸려 있어 비어 있으면 그 가게는 그 목록에서 계속 빠집니다.
  //
  // 그래서 사진을 부탁하는 이 자리에서 함께 여쭙습니다, 사장님은 자기 가게 시간을
  // 이미 알고 계시니 회장님이 130번 물어보고 다니는 것보다 압도적으로 쌉니다.
  //
  // 글로 적어 달라고 하지 않습니다. 폰 자판으로 "09:00-21:30" 을 정확히 치는 일이고,
  // 콜론 하나가 어긋나면 저장은 되는데 '지금 문 연 곳' 에서만 조용히 빠집니다.
  // 시각은 폰이 띄워 주는 시계로 고르고, 쉬는 날은 요일을 눌러 고릅니다.
  const cur = decomposeHours(b.hours);
  const pick = cur || { open: "09:00", close: "21:00", off: [] };
  const days = ["월", "화", "수", "목", "금", "토", "일"].map((d) =>
    `<label><input type="checkbox" name="off" value="${d}"${pick.off.includes(d) ? " checked" : ""} /><span>${d}</span></label>`).join("");
  const hoursForm = (btn) => `<form method="post" action="${base}/photos/hours" class="stack-form">
      <input type="hidden" name="token" value="${esc(token)}" />
      <div class="form-two">
        <label>여는 시각<input type="time" name="open" value="${esc(pick.open)}" required /></label>
        <label>닫는 시각<input type="time" name="close" value="${esc(pick.close)}" required /></label>
      </div>
      <fieldset class="day-off"><legend>쉬는 날 <small>(없으면 그냥 두세요)</small></legend>
        <div class="day-pick">${days}</div></fieldset>
      <button class="btn btn-primary btn-block">${btn}</button></form>
    <details class="ask-alt"><summary>요일마다 달라요, 제가 직접 적을게요</summary>
      <form method="post" action="${base}/photos/hours" class="stack-form compact">
        <input type="hidden" name="token" value="${esc(token)}" />
        <label>영업시간<input type="text" name="raw" maxlength="120" required
          placeholder="예: 평일 09:00-21:00 · 주말 11:00-20:00 · 월요일 휴무"
          value="${esc(cur ? "" : (b.hours || ""))}" /></label>
        <button class="btn btn-outline btn-block">이대로 보내기</button></form></details>`;

  // 사장님이 영업시간을 보내 주신 직후
  if (query.get("hours")) return shell(`${authHead("고맙습니다. 적어 두었습니다!", `${esc(b.name)} 영업시간이 ${esc(assoc.name)} 홈페이지에 올라갔습니다.`, assoc)}
    <p class="auth-note">이제 손님이 첫 화면의 <b>'지금 문 연 곳'</b> 에서 우리 가게를 찾을 수 있습니다.
      적어 주신 시간은 <b>${esc(b.hours)}</b> 입니다.</p>
    <a class="btn btn-primary btn-block" href="${here}">사진도 보내기</a>
    <p class="auth-note"><a href="${base}/business/${esc(b.slug)}">내 가게 페이지 보기 →</a></p>`, "영업시간을 보냈습니다");

  const done = Number(query.get("done") || 0);
  // 사진을 막 보내신 참이다. 이미 한 번 손을 대셨으니 지금이 영업시간을 여쭙기
  // 가장 좋은 순간이다, 처음부터 두 가지를 나란히 놓으면 둘 다 안 하고 닫으신다.
  if (done > 0) return shell(`${authHead("보냈습니다. 감사합니다!", `사진 ${done}장이 ${esc(assoc.name)}에 전달됐습니다.`, assoc)}
    <p class="auth-note">가게 페이지에 올라가면 손님이 보게 됩니다. 더 보내실 사진이 있으면 아래에서 이어서 보내셔도 됩니다.</p>
    ${b.hours ? "" : `<div class="ask-hours">
      <p class="ask-title">한 가지만 더, 영업시간</p>
      <p class="auth-note">이것만 있으면 손님이 첫 화면의 <b>'지금 문 연 곳'</b> 에서 우리 가게를 찾습니다.
        비어 있으면 그 목록에 안 뜹니다. 10초면 됩니다.</p>
      ${hoursForm("영업시간 보내기")}</div>`}
    <a class="btn btn-outline btn-block" href="${here}">사진 더 보내기</a>
    <p class="auth-note"><a href="${base}/business/${esc(b.slug)}">내 가게 페이지 보기 →</a></p>`, "사진을 보냈습니다");

  const have = (await D.listMedia(db, b.id)).filter((m) => m.kind === "image").length;
  const plan = planOf(assoc);
  const room = Math.max(0, plan.maxPhotos - have);

  return shell(`${authHead(`${esc(b.name)} 사장님`, `${esc(assoc.name)} 홈페이지에 올릴 가게 사진을 보내 주세요.`, assoc)}${flashOf(query)}
    <p class="auth-note">가게 바깥 모습, 안쪽 자리, 대표 메뉴, <b>세 장만 있어도 충분합니다.</b>
      폰에 있는 사진을 그대로 고르시면 됩니다. ${have ? `지금까지 ${have}장 올라가 있습니다.` : ""}</p>
    ${room === 0
      ? `<p class="auth-note"><b>사진이 가득 찼습니다.</b> ${esc(assoc.name)}에 문의해 주세요.</p>`
      : `<form method="post" action="${base}/photos/upload" enctype="multipart/form-data" class="stack-form">
      <input type="hidden" name="token" value="${esc(token)}" />
      <label class="file-drop file-drop-lg"><input type="file" name="files" accept="image/*" multiple required />
        <span class="file-drop-text">📷 사진 고르기<small>여러 장 한 번에 고를 수 있습니다 (최대 ${Math.min(room, 10)}장)</small></span></label>
      <button class="btn btn-primary btn-lg btn-block">보내기</button></form>
    <p class="auth-note">보내신 사진은 ${esc(assoc.name)} 홈페이지의 <b>내 가게 페이지</b>에만 쓰입니다.
      마음에 안 드는 사진은 상인회에 말씀하시면 내려 드립니다.</p>`}
    <div class="ask-hours">
      <p class="ask-title">영업시간도 알려 주세요${b.hours ? "" : ` <span class="badge badge-wait">아직 비어 있습니다</span>`}</p>
      ${b.hours
        ? `<p class="auth-note">지금 홈페이지에는 <b>${esc(b.hours)}</b> 로 올라가 있습니다. 바뀌었으면 여기서 고쳐 주세요.</p>`
        : `<p class="auth-note">손님은 첫 화면에서 <b>'지금 문 연 곳'</b> 으로 가게를 고릅니다.
            영업시간이 비어 있으면 우리 가게는 그 목록에 안 뜹니다.</p>`}
      ${hoursForm(b.hours ? "영업시간 고치기" : "영업시간 보내기")}</div>`,
    `${b.name} 사진 보내기`);
}

// ================= 초대 링크 가입 (관리자가 가게 정보를 미리 채움) =================
export async function invitePage(ctx) {
  if (ctx.assoc && ctx.assoc.kind === "esign") return notFoundResponse(ctx);
  const { env, assoc, base, query, csrf } = ctx;
  const inv = await verifyInviteToken(env.SESSION_SECRET, query.get("t"), assoc.id);
  if (!inv) {
    const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
      ${authHead("초대 링크 만료", "링크가 만료되었거나 올바르지 않습니다.", assoc)}
      <p class="auth-note">상인회 관리자에게 새 초대 링크를 요청해 주세요. 직접 가입하려면 <a href="${base}/register">가입 신청</a>을 이용할 수 있습니다.</p></div></div></section>`;
    return html(layout({ title: "초대", assoc, base, body, csrf }));
  }
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead(`${inv.b} 사장님, 환영합니다!`, `${assoc.name}에서 초대했습니다. 아래만 입력하면 가게 페이지가 바로 열립니다.`, assoc)}${flashOf(query)}
    <div class="invite-summary"><span class="chip">${esc(inv.c || "기타")}</span> <strong>${esc(inv.b)}</strong></div>
    <form method="post" action="${base}/invite" class="stack-form">
      <input type="hidden" name="token" value="${esc(query.get("t") || "")}" />
      <label>사장님 성함<input type="text" name="name" required maxlength="60" autocomplete="name" /></label>
      <label>이메일<input type="email" name="email" required autocomplete="email" /></label>
      <label>비밀번호 (8자 이상)<input type="password" name="password" required minlength="8" autocomplete="new-password" /></label>
      <label class="check check-tap"><input type="checkbox" name="agree" value="1" required /> <a href="/privacy" target="_blank">개인정보 수집·이용</a>에 동의합니다.</label>
      <button class="btn btn-primary btn-block">가게 열기</button>
    </form><p class="auth-note">관리자 초대라 승인 절차 없이 바로 공개됩니다.</p></div></div></section>`;
  return html(layout({ title: "초대 가입", assoc, base, body, csrf, authScreen: true, noIndex: true }));
}

// ================= 유어딜 연동 안내 =================
export function urdealPage(ctx) {
  const { assoc, base, user, csrf, env } = ctx;
  // 사장님이 여기 오는 이유는 하나, '이용권 만들러 가기' 를 눌렀다. 그러면 첫 단추가 **판매자 가입**이어야
  // 한다. 예전에는 "운영사에 문의하세요" 였는데, 그러면 아무도 안 한다. 유어딜은 판매자 가입을 스스로
  // 받으므로(urdeal.kr/seller/signup) 그리로 보내고, 가입 뒤에 우리 홈과 잇는 데 필요한 것(가게 번호
  // 하나)을 여기서 설명한다.
  const signup = urdealSignupUrl(env, assoc && assoc.slug);
  const login = urdealSellerLoginUrl(env);
  const isOwner = user && user.role === "MERCHANT";
  const steps = [
    ["1", "유어딜 판매자 가입 (5분)", `사업자등록증과 정산 계좌만 있으면 됩니다. <a href="${signup}" target="_blank" rel="noopener">유어딜 판매자 가입하기 ↗</a>`],
    ["2", "가게 번호를 여기 알려주기", `가입하면 유어딜의 내 가게 화면 주소가 <code>urdeal.kr/seller/<b>번호</b></code> 모양입니다. 그 번호를
      ${isOwner ? `<a href="${base}/dashboard#d-urdeal">내 가게 관리 → 유어딜 가게 번호</a>` : "<b>내 가게 관리 → 유어딜 가게 번호</b>"} 칸에 넣으세요.
      회장님께 번호를 알려 주셔도 됩니다.`],
    ["3", "유어딜에서 이용권 만들기", "예: '2만원 식사권을 1만 8천원에', 손님은 할인가로 사고, 가게는 선결제 매출이 생깁니다. 결제·정산은 유어딜이 합니다."],
    ["4", "상인회 홈에 자동으로 걸림", "번호가 연결된 가게의 이용권은 상인회 홈 '우리 골목 이용권' 자리에 자동으로 올라옵니다. 손님이 폰으로 이용권을 보여주면 확인 후 사용 처리, 끝."],
  ];
  const body = `<section class="section page-top"><div class="container narrow">
    <div class="section-head"><h1 class="section-title">유어딜로 매출 만들기</h1>
      <p class="section-lead">이 홈페이지는 우리 가게를 <b>알리는 곳</b>, 유어딜은 <b>파는 곳</b>입니다. 판매자 가입은 유어딜에서 직접 하고, 가게 번호 하나만 여기 적으면 이어집니다.</p></div>
    <div class="urdeal-hero">
      <span class="fb-badge">FAMILY SERVICE</span>
      <h3>유어딜, 돈버는 쇼핑</h3>
      <p>할인가로 사서 매장에서 바로 쓰는 <b>이용권</b>, 기프티콘 <b>교환권</b>, 내 주변 <b>동네딜</b>. 결제·정산은 유어딜이 처리하니 가게는 쿠폰 확인만 하면 됩니다.</p>
      <p class="pill-row" style="justify-content:center">
        <a class="btn btn-primary" href="${signup}" target="_blank" rel="noopener">유어딜 판매자 가입하기 ↗</a>
        <a class="btn btn-ghost" href="${login}" target="_blank" rel="noopener">이미 판매자예요, 로그인 ↗</a></p>
    </div>
    <div class="urdeal-steps">${steps.map(([n, t, d]) => `<div class="us-step"><span class="us-num">${n}</span><div><strong>${t}</strong><p>${d}</p></div></div>`).join("")}</div>
    <div class="urdeal-vs">
      <div class="uv-col"><h4>이 홈페이지 (무료)</h4><ul><li>가게 소개·사진·소식</li><li>보여주기 쿠폰 (결제 없음)</li><li>지도·검색 노출</li></ul></div>
      <div class="uv-col is-urdeal"><h4>유어딜 (판매 채널)</h4><ul><li>이용권·교환권 실제 판매</li><li>동네딜로 신규 손님 유입</li><li>결제·정산 대행</li></ul></div>
    </div>
    <p class="panel-hint">가입이 막히거나 번호를 모르겠으면 <a href="${base}/contact">상인회에 문의</a>하세요. <a href="${urdealBase(env)}/" target="_blank" rel="noopener">유어딜 구경하기 ↗</a></p>
  </div></section>`;
  return html(layout({ title: "유어딜 연동", assoc, base, user, body, csrf, description: "이용권·교환권·동네딜, 유어딜로 우리 가게 매출 만들기" }));
}

// ================= 방문자 문의 =================
export function contactForm(ctx) {
  const { env, assoc, base, query, csrf, user } = ctx;
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead(`${assoc.name}에 문의`, "가입·행사·제휴 등 무엇이든 남겨주세요. 확인 후 연락드립니다.", assoc)}${flashOf(query)}
    <form method="post" action="${base}/contact" class="stack-form">
      <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px" />
      <div class="form-two"><label>성함<input type="text" name="name" required maxlength="60" autocomplete="name" /></label>
        <label>연락처 (전화 또는 이메일)<input type="text" name="contact" required maxlength="120" /></label></div>
      <label>문의 내용<textarea name="message" rows="6" required maxlength="2000"></textarea></label>
      <label class="check check-tap"><input type="checkbox" name="agree" value="1" required /> 회신 목적의 <a href="/privacy" target="_blank">개인정보 수집·이용</a>에 동의합니다.</label>
      ${turnstileWidget(env)}
      <button class="btn btn-primary btn-block">문의 보내기</button>
    </form>${assoc.phone ? `<p class="auth-note">급하신 경우 전화 ${esc(assoc.phone)}</p>` : ""}</div></div></section>`;
  return html(layout({ title: "문의", assoc, base, user, body, csrf, scripts: turnstileScript(env) }));
}

// ================= 대시보드 (내 업체) =================
export async function dashboard(ctx) {
  const { db, env, assoc, base, user, query, csrf } = ctx;
  // 전자계약 전용 조직에는 '내 업체'가 없다, 빈 화면 대신 할 일이 있는 곳으로 보낸다
  if (assoc.kind === "esign") return redirect(`${base}/sign`);
  const b = await D.getBusinessByOwner(db, user.id);
  if (!b || b.association_id !== assoc.id) return html(layout({ title: "대시보드", assoc, base, user, body: `<section class="section page-top"><div class="container"><p class="empty">연결된 업체가 없습니다.</p></div></section>`, csrf }));
  const media = await D.listMedia(db, b.id);
  const products = await D.listProducts(db, b.id, { includeHidden: true });
  const coupons = await D.listCoupons(db, b.id);
  const couponUses = await D.couponUseCounts(db, assoc.id).catch(() => new Map());
  const updates = await D.listUpdates(db, b.id, 10);
  const dayOff = D.isDayOff(b);
  const plan = PLANS[assoc.plan] || PLANS.free;
  const prodMax = plan.maxProducts === Infinity ? "무제한" : plan.maxProducts;
  const productRows = products.length ? products.map((p) => `<div class="prod-row${p.sold_out ? " sold" : ""}">
      <div class="prod-thumb">${p.image ? `<img src="${esc(mediaUrl(p.image))}" alt="" loading="lazy" />` : `<span class="prod-noimg">사진 없음</span>`}</div>
      <div class="prod-info"><div class="prod-line"><strong>${esc(p.name)}</strong>${p.price ? `<span class="prod-price">${esc(p.price)}</span>` : ""}${p.sold_out ? `<span class="badge badge-no">품절</span>` : `<span class="badge badge-ok">판매중</span>`}${p.hidden ? `<span class="badge badge-neutral">관리자 숨김</span>` : ""}</div>
        ${p.description ? `<p class="prod-desc">${esc(p.description)}</p>` : ""}
        <div class="prod-actions">
          <form method="post" action="${base}/dashboard/products/${p.id}/move" class="inline-form"><input type="hidden" name="dir" value="up"><button class="move-btn" title="위로">▲</button></form>
          <form method="post" action="${base}/dashboard/products/${p.id}/move" class="inline-form"><input type="hidden" name="dir" value="down"><button class="move-btn" title="아래로">▼</button></form>
          <form method="post" action="${base}/dashboard/products/${p.id}/soldout" class="inline-form"><button class="btn btn-xs btn-ghost">${p.sold_out ? "판매중으로" : "품절로"}</button></form>
          <details class="prod-edit"><summary class="btn btn-xs btn-ghost">수정</summary>
            <form method="post" action="${base}/dashboard/products/${p.id}" class="stack-form compact">
              <label>이름<input name="name" value="${esc(p.name)}" required autocomplete="name"></label>
              <label>가격 <small>(선택)</small><input name="price" value="${esc(p.price)}" placeholder="예: 8,000원 · 시가 · 미표기"></label>
              <label>한 줄 설명<textarea name="description" rows="2">${esc(p.description)}</textarea></label>
              <label class="check"><input type="checkbox" name="sold_out" value="1"${p.sold_out ? " checked" : ""}> 품절</label>
              <button class="btn btn-primary btn-sm">저장</button></form></details>
          <form method="post" action="${base}/dashboard/products/${p.id}/delete" class="inline-form" data-confirm="이 제품을 삭제할까요?"><button class="link-danger">삭제</button></form>
        </div></div></div>`).join("") : `<p class="empty">아직 등록한 제품이 없습니다. 아래에서 추가해 보세요.</p>`;
  const productPanel = `<section class="panel" id="d-products"><div class="panel-head"><h2 class="panel-title">제품·메뉴 진열 <span class="badge badge-muted">${products.length}/${prodMax}</span></h2></div>
    <p class="panel-hint">가게에서 파는 제품·메뉴를 사진과 함께 진열합니다. <strong>전시 전용</strong>이라 결제·주문 기능은 없습니다.</p>
    <div class="prod-list">${productRows}</div>
    <h3 class="panel-subtitle">제품 추가</h3>
    <form method="post" action="${base}/dashboard/products" enctype="multipart/form-data" class="stack-form compact">
      <label class="file-drop"><input type="file" name="image" accept="image/*" /><span class="file-drop-text">제품 사진 (선택·최대 8MB)</span></label>
      <div class="form-two"><label>제품 이름<input name="name" required autocomplete="name" /></label><label>가격 <small>(선택)</small><input name="price" placeholder="예: 8,000원 · 시가 · 미표기" /></label></div>
      <label>한 줄 설명 <small>(선택)</small><input name="description" maxlength="300" /></label>
      <button class="btn btn-primary btn-sm">제품 추가</button></form></section>`;
  const updatePanel = `<section class="panel" id="d-updates"><h2 class="panel-title">가게 소식 <span class="badge badge-muted">${updates.length}</span></h2>
      <p class="panel-hint">"오늘 딸기 들어왔어요" 같은 한 줄 소식을 올리면 <strong>가게 페이지와 상인회 홈 첫 화면</strong>에 바로 노출됩니다. 자주 올릴수록 손님이 자주 봅니다.</p>
      <form method="post" action="${base}/dashboard/updates" enctype="multipart/form-data" class="stack-form compact">
        <label>오늘의 소식<input name="body" required maxlength="300" placeholder="예: 오늘 생딸기 크레페 한정 20개!" /></label>
        <label class="file-inline">사진 1장 <small>(선택)</small><input type="file" name="image" accept="image/*" /><span class="fi-btn">사진 고르기<span class="fi-name"></span></span></label>
        <button class="btn btn-primary btn-sm">소식 올리기</button></form>
      ${updates.length ? `<ul class="update-feed compact">${updates.map((u) => `<li class="update-item">
        ${u.image ? `<img class="update-img" src="${esc(mediaUrl(u.image))}" alt="" loading="lazy" />` : ""}
        <div class="update-body"><p>${esc(u.body)}</p><time>${esc(kstDate(u.created_at, "."))}</time></div>
        <form method="post" action="${base}/dashboard/updates/${u.id}/delete" data-confirm="이 소식을 삭제할까요?"><button class="link-danger">삭제</button></form></li>`).join("")}</ul>` : ""}</section>`;
  const couponPanel = `<section class="panel" id="d-coupons"><h2 class="panel-title">쿠폰·혜택 <span class="badge badge-muted">${coupons.length}/5</span></h2>
      <p class="panel-hint">손님이 매장에서 <strong>이 화면을 보여주면</strong> 제공하는 혜택입니다. 결제·발급 기능이 없어 부담 없이 운영할 수 있어요. 기한이 지나면 자동으로 내려갑니다.
        손님이 쓰실 때마다 <strong>사용 처리</strong>를 눌러 주세요, 몇 번 쓰였는지가 상인회 성과 숫자로 잡힙니다.</p>
      ${coupons.length ? `<ul class="coupon-admin-list">${coupons.map((c) => {
        const expired = c.valid_until && c.valid_until < new Date().toISOString().slice(0, 10);
        const u = couponUses.get(c.id) || { total: 0, today: 0 };
        return `<li class="coupon-admin${expired ? " is-expired" : ""}"><div class="ca-text"><strong>${esc(c.title)}</strong>${c.terms ? `<small>${esc(c.terms)}</small>` : ""}<small>${c.valid_until ? `~${esc(c.valid_until)}` : "무기한"}${expired ? " · 기간 종료(비노출)" : ""} · 지금까지 ${u.total}번 사용${u.today ? ` (오늘 ${u.today}번)` : ""}</small></div>
          <div class="ca-acts">${expired ? "" : `<form method="post" action="${base}/dashboard/coupons/${c.id}/use"><input type="hidden" name="_csrf" value="${csrf}" /><button class="btn btn-primary btn-xs">사용 처리</button></form>
          ${u.today ? `<form method="post" action="${base}/dashboard/coupons/${c.id}/use"><input type="hidden" name="_csrf" value="${csrf}" /><input type="hidden" name="undo" value="1" /><button class="btn btn-ghost btn-xs">되돌리기</button></form>` : ""}`}
          <form method="post" action="${base}/dashboard/coupons/${c.id}/delete" data-confirm="이 쿠폰을 삭제할까요?"><button class="link-danger">삭제</button></form></div></li>`;
      }).join("")}</ul>` : `<p class="empty">등록한 쿠폰이 없습니다. 첫 쿠폰으로 손님을 맞아보세요.</p>`}
      <h3 class="panel-subtitle">쿠폰 추가</h3>
      <form method="post" action="${base}/dashboard/coupons" class="stack-form compact">
        <label>혜택 내용<input name="title" required maxlength="80" placeholder="예: 어묵 1개 서비스" /></label>
        <div class="form-two"><label>조건 <small>(선택)</small><input name="terms" maxlength="120" placeholder="예: 2만원 이상 주문 시" /></label>
          <label>유효기한 <small>(선택·비우면 무기한)</small><input type="date" name="valid_until" /></label></div>
        <button class="btn btn-primary btn-sm">쿠폰 등록</button></form></section>`;
  const urdealPanel = `<section class="panel urdeal-promo">
      <span class="up-badge">운영사 서비스</span>
      <h2 class="panel-title">이용권·동네딜을 온라인으로 팔고 싶다면</h2>
      <p class="panel-hint">이곳의 쿠폰은 보여주기 혜택(결제 없음)입니다. 할인 이용권·기프티콘 교환권을 <strong>실제로 판매</strong>하려면 운영사의 커머스 <strong>유어딜</strong>과 함께하세요.</p>
      <span class="pill-row"><a class="btn btn-primary btn-sm" href="${base}/urdeal">연동 방법 보기</a>
      <a class="btn btn-ghost btn-sm" href="${urdealSignupUrl(env, assoc.slug)}" target="_blank" rel="noopener">유어딜 판매자 가입 ↗</a></span>
      <form method="post" action="${base}/dashboard/urdeal" class="stack-form compact" id="d-urdeal" style="margin-top:14px">
        <label>유어딜 가게 번호 <small>(가입 뒤 내 가게 화면 주소 끝의 숫자 · 예: urdeal.kr/seller/<b>128</b> → 128)</small>
          <input type="text" name="urdeal_seller_id" inputmode="numeric" maxlength="120" value="${b.urdeal_seller_id ? esc(String(b.urdeal_seller_id)) : ""}" placeholder="예: 128 (주소를 통째로 붙여도 됩니다)" /></label>
        <button class="btn btn-primary btn-sm">${b.urdeal_seller_id ? "번호 바꾸기" : "연결하기"}</button>
        ${b.urdeal_seller_id ? `<span class="panel-hint">연결됨, 유어딜에 올린 이용권이 상인회 홈에 걸립니다. 비우고 누르면 풉니다.</span>` : ""}</form></section>`;
  const qrPanel = `<section class="panel"><h2 class="panel-title">가게 QR 코드</h2>
      <p class="panel-hint">인쇄해서 계산대·출입문에 붙여보세요. 손님이 스캔하면 우리 가게 페이지가 열립니다.</p>
      <div id="qrWidget" class="qr-widget" data-url="${base}/business/${esc(b.slug)}" data-name="${esc(b.name)}">
        <div class="qr-img" aria-label="가게 QR 코드"></div>
        <div class="qr-actions">
          <button type="button" class="btn btn-primary btn-sm" data-qr-png>PNG 저장 (인쇄용)</button>
          <button type="button" class="btn btn-ghost btn-sm" data-qr-copy>링크 복사</button>
        </div>
      </div></section>`;
  // 사장님 온보딩 체크리스트 (콘텐츠 채움 유도, 셀프 등록률 핵심 장치)
  const imgCount = media.filter((m) => m.kind === "image").length;
  // 영업 시간이 맨 앞이다. 상인회 홈 첫 화면이 "지금 문 연 곳"으로 가게를 고르는데,
  // 영업 시간이 비어 있으면 우리 가게는 그 목록에 아예 뜨지 않는다,
  // 사진을 아무리 올려도 손님이 도달하지 못한다. 그래서 무엇을 잃는지까지 적는다.
  const mSteps = [
    { done: !!(b.hours || "").trim(), label: "영업 시간 적기", why: "비어 있으면 홈의 '지금 문 연 곳'에 우리 가게가 안 뜹니다", href: "#d-info" },
    { done: !!(b.phone || "").trim(), label: "전화번호 적기", why: "손님이 가게 페이지에서 바로 걸 수 있습니다", href: "#d-info" },
    { done: !!(b.description || "").trim(), label: "가게 소개 쓰기", why: "검색 결과에 이 문장이 함께 나옵니다", href: "#d-info" },
    { done: imgCount >= 3, label: `가게 사진 3장 올리기 (${Math.min(imgCount, 3)}/3)`, why: "사진이 없으면 카드가 회색으로 나옵니다", href: "#d-media" },
    { done: products.length >= 1, label: "제품·메뉴 1개 올리기", why: "가격을 보고 오는 손님이 가장 많습니다", href: "#d-products" },
    { done: b.lat != null && b.lng != null, label: "지도에 위치 찍기", why: "점포 지도에 우리 가게가 표시됩니다", href: "#d-info" },
  ];
  // 끝난 항목까지 줄줄이 늘어놓고 취소선을 그으면 '다 지워진 목록' 처럼 보여
  // 정작 남은 하나가 묻힙니다. 남은 것만 적고, 끝난 것은 숫자 한 줄로 셉니다.
  const mLeft = mSteps.filter((x) => !x.done);
  const mDone = mSteps.length - mLeft.length;
  const merchantOnboard = mLeft.length ? `<section class="panel onboard"><h2 class="panel-title">아직 덜 채운 것 <span class="badge badge-wait">${mLeft.length}가지</span></h2>
    <p class="panel-hint">채우면 손님이 보는 가게 페이지가 완성됩니다. 못 채우면 무엇을 잃는지 옆에 적었습니다.${
      mDone ? ` 나머지 ${mDone}가지는 이미 채우셨습니다.` : ""}</p>
    <ul class="onboard-list">${mLeft.map((x) => `<li><a href="${x.href}">${x.label}</a><span class="ob-why">${x.why}</span></li>`).join("")}</ul></section>` : "";
  const approveBanner = b.status === "approved" ? `<div class="approve-banner" data-dismiss-key="approved-${b.id}" hidden>
    <div class="ab-text"><strong>가게가 공개되었습니다!</strong><p>아래 QR을 인쇄해 계산대에 붙이고, 가게 페이지의 공유 버튼으로 카톡방에 알려보세요.</p></div>
    <span class="ab-actions"><a class="btn btn-sm btn-primary" href="${base}/business/${esc(b.slug)}" target="_blank">내 가게 보기</a><button type="button" class="btn btn-sm btn-ghost" data-dismiss>닫기</button></span>
  </div>` : "";
  const opts = CATEGORIES.map((c) => `<option value="${esc(c)}"${c === b.category ? " selected" : ""}>${esc(c)}</option>`).join("");
  const grid = media.length ? media.map((m) => `<figure class="media-tile">${galleryItem(m, { showCaption: false })}<figcaption>
      <span class="media-kind">${m.kind === "image" ? "사진" : (m.kind === "embed" ? "" + esc(providerLabel(m.provider)) : "🎬 영상")}</span>
      <form method="post" action="${base}/dashboard/media/${m.id}/delete" data-confirm="삭제?"><button class="link-danger">삭제</button></form></figcaption></figure>`).join("") : `<p class="empty">아직 등록한 사진·영상이 없습니다.</p>`;
  const naver = assoc.map_client_id || env.NAVER_MAP_CLIENT_ID; // 상인회 전용 지도 키 우선
  const infoPanel = `  <section class="panel" id="d-info"><h2 class="panel-title">업체 정보</h2>
    <form method="post" action="${base}/dashboard/business" class="stack-form">
      <label>업체명<input type="text" name="name" value="${esc(b.name)}" required autocomplete="name" /></label>
      <label>업종<select name="category">${opts}</select></label>
      <label>소개<textarea name="description" rows="4">${esc(b.description)}</textarea></label>
      <div class="form-two"><label>전화<input type="tel" name="phone" value="${esc(b.phone)}" autocomplete="tel" /></label><label>영업시간<input type="text" name="hours" value="${esc(b.hours)}" /></label></div>
      <label>주소<input type="text" name="address" value="${esc(b.address)}" autocomplete="street-address" /></label>
      <div class="form-divider">SNS 링크 <small style="font-weight:400;color:var(--muted)">(선택 · 가게 페이지에 버튼으로 표시)</small></div>
      <div class="form-two"><label>인스타그램<input type="url" name="sns_instagram" value="${esc(b.sns_instagram || "")}" placeholder="instagram.com/가게계정" /></label>
        <label>유튜브<input type="url" name="sns_youtube" value="${esc(b.sns_youtube || "")}" placeholder="youtube.com/@채널" /></label></div>
      <div class="form-two"><label>네이버 블로그<input type="url" name="sns_blog" value="${esc(b.sns_blog || "")}" placeholder="blog.naver.com/아이디" /></label>
        <label>카카오톡 채널<input type="url" name="sns_kakao" value="${esc(b.sns_kakao || "")}" placeholder="pf.kakao.com/_채널" /></label></div>
      <label>네이버 플레이스 <small>(내 가게 네이버 지도 페이지, 리뷰·길찾기 연결)</small><input type="url" name="sns_naver" value="${esc(b.sns_naver || "")}" placeholder="naver.me/… 또는 map.naver.com/p/entry/place/…" /></label>
      <input type="hidden" name="map_url" data-place="map_url" value="${esc(b.map_url || "")}" />
      <div class="form-divider">지도 위치</div>
      ${naver ? `<div class="geo-search"><input type="text" id="geoQuery" value="${esc(b.address)}" placeholder="도로명 주소 (예: 서초대로 123)" aria-label="주소로 좌표 찾기" /><button type="button" class="btn btn-ghost btn-sm" id="geoBtn">주소로 찾기</button></div>
      <p class="geo-msg panel-hint" id="geoMsg" hidden></p>
      <div id="pickMap" class="pick-map" data-center-lat="${b.lat ?? assoc.map_lat}" data-center-lng="${b.lng ?? assoc.map_lng}" data-zoom="16"></div><p class="panel-hint">주소로 찾거나, 지도를 직접 클릭하면 좌표가 입력됩니다.</p>` : `<p class="panel-hint">위도·경도를 입력하면 지도에 표시됩니다.</p>`}
      <div class="form-two form-two-tight"><label>위도<input type="text" inputmode="decimal" name="lat" id="latInput" value="${b.lat != null ? esc(String(b.lat)) : ""}" /></label><label>경도<input type="text" inputmode="decimal" name="lng" id="lngInput" value="${b.lng != null ? esc(String(b.lng)) : ""}" /></label></div>
      <button class="btn btn-primary">정보 저장</button></form></section>`;
  const mediaPanel = `  <section class="panel" id="d-media"><h2 class="panel-title">사진 업로드</h2>
    <form method="post" action="${base}/dashboard/media" enctype="multipart/form-data" class="upload-form">
      <label class="file-drop"><input type="file" name="files" accept="image/*" multiple /><span class="file-drop-text">사진 선택 (최대 8MB)</span></label>
      <input type="text" name="caption" placeholder="설명 (선택)" class="caption-input" />
      <button class="btn btn-primary btn-block">업로드</button></form>
    <h3 class="panel-subtitle">영상 링크 추가</h3>
    <p class="panel-hint">유튜브·쇼츠·인스타 릴스·네이버TV 주소를 붙여넣으세요. <small>단축 주소(naver.me/…)는 안 됩니다, 영상을 열어 주소창의 원래 주소를 복사해 주세요.</small></p>
    <form method="post" action="${base}/dashboard/media/embed" class="stack-form compact">
      <input type="url" name="url" placeholder="영상 주소(링크)" required /><input type="text" name="caption" placeholder="설명 (선택)" maxlength="200" />
      <button class="btn btn-primary btn-sm">영상 링크 추가</button></form>
    <h3 class="panel-subtitle">등록된 미디어 (${media.length})</h3><div class="media-grid">${grid}</div></section>`;
  const body = `<section class="dash dash-shell"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">${esc(b.name)} ${statusBadge(b.status)}</h1>
      <p class="dash-sub">공개 주소: <a href="${base}/business/${esc(b.slug)}" target="_blank">${esc(prettyPath(base))}/business/${esc(b.slug)}</a></p></div>
      <div class="dash-head-actions">
        <form method="post" action="${base}/dashboard/dayoff" class="inline-form">
          <button class="btn btn-sm ${dayOff ? "btn-primary" : "btn-ghost"}" title="가게 카드에 '오늘 휴무'로 표시됩니다. 내일 자동 해제.">${dayOff ? "오늘 휴무 중 (해제)" : "오늘 임시휴무"}</button></form>
        <a href="${base}/sign" class="btn btn-ghost btn-sm">전자서명</a></div></div>
    ${flashOf(query)}
    ${approveBanner}
    ${merchantOnboard}
    <div class="console-grid"><aside class="console-side"><nav id="consoleNav">
      ${[["shop", "가게 정보"], ["photo", "사진·영상"], ["sell", "메뉴·쿠폰"], ["tell", "알리기"]]
        .map(([id, label]) => `<a href="#s-${id}" data-tab="${id}">${label}</a>`).join("")}
    </nav></aside><div class="console-main">
      <div class="sgroup" id="s-shop" data-tab="shop">${infoPanel}</div>
      <div class="sgroup" id="s-photo" data-tab="photo">${mediaPanel}</div>
      <div class="sgroup" id="s-sell" data-tab="sell">${productPanel}${couponPanel}</div>
      <div class="sgroup" id="s-tell" data-tab="tell">${updatePanel}${qrPanel}${urdealPanel}</div>
    </div></div>
    </div></section>`;
  const picker = naver ? `<script defer src="https://oapi.map.naver.com/openapi/v3/maps.js?${esc(env.NAVER_MAP_PARAM || "ncpClientId")}=${esc(naver)}&submodules=geocoder"></script><script src="${assetUrl("/js/map.js")}" defer></script>` : "";
  return html(layout({ title: "내 업체 관리", assoc, base, user, body, csrf, scripts: `<script src="${assetUrl("/js/viewer.js")}" defer></script><script src="${assetUrl("/js/upload-resize.js")}" defer></script><script src="${assetUrl("/js/qr.js")}" defer></script><script src="${assetUrl("/js/qr-widget.js")}" defer></script><script src="${assetUrl("/js/super-tabs.js")}" defer></script><script src="${assetUrl("/js/file-preview.js")}" defer></script>${picker}` }));
}

const docBody = (b) => esc(b).replace(/\n/g, "<br />");
// 휴대폰에서는 A4 지면이 화면 폭에 맞춰 절반 이하로 줄어들어 본문 글자가 6px 남짓이 된다.
// 임대차계약서를 읽지 못하는 채로 서명하게 두는 것은, 그 기능이 없는 것과 같다.
// 지면은 서명 자리를 누르는 데 쓰고, 읽기는 이 블록에서 한다, 글자 하나까지 같은 본문이다.
// 좁은 화면에서는 스크립트가 이 블록을 펴 둔 채로 시작한다(paper.js). 그래서 제목은
// 접혀 있을 때만 말이 되는 문장("글씨가 작으면, ")이 아니라, 펴져 있어도 읽히는 이름이어야 한다.
const plainRead = (body) => `<details class="read-plain">
  <summary>계약서 본문 크게 읽기</summary>
  <p class="rp-note">아래 계약서 지면과 <b>글자 하나까지 같은 내용</b>입니다. 서명·날인 자리는 지면에서 눌러 주세요.</p>
  <div class="rp-body">${docBody(body)}</div></details>`;

// CSV 셀: 따옴표 이스케이프 + 수식 인젝션 방지(= + - @ 로 시작하면 \' 접두)
const csvCell = (v) => {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ================= 관리자 =================
// ── 공개 목록 화면의 빈 상태 ────────────────────────────────────────────────
// "등록된 공지가 없습니다" 회색 한 줄은 화면이 덜 만들어진 것처럼 보인다.
// 무엇을 올리는 자리인지, 누가 올리는지까지 적어 준다.
const EMPTY_ICO = {
  board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h7"/></svg>',
  notice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>',
  poll: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 20V12M12 20V5M18 20v-6"/></svg>',
  // '아무것도 없다' 가 아니라 '다 처리했다' 는 뜻의 빈 자리, 체크 표시를 쓴다
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.6-4.9"/></svg>',
};
const emptyCard = (ico, title, note, action = "") =>
  `<div class="empty-card"><div class="ec-ico">${EMPTY_ICO[ico]}</div>
    <b>${esc(title)}</b><p>${note}</p>${action}</div>`;

// 지도 자리, 지도 키가 없어도 '지도 화면' 으로 읽히도록 골목과 위치를 그린다.
// 예전에는 안내 줄 하나와 카드 목록뿐이라, 지도 페이지인데 지도가 어디에도 없었다.
// 지도 자리에 깔아 두는 그림. 두 곳에서 쓴다,
//   ① 지도 키가 아예 없을 때 (mapCanvas)
//   ② 키는 있지만 아직 지도가 안 그려졌을 때 (mapSkeleton), 네이버 스크립트가 느리거나 막혀도
//      **빈 흰 상자**가 남지 않게. 실제로 라이브에서 이 상자가 화면을 가득 채운 채 흰색으로 떴다.
const mapArt = (n) => `<svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="800" height="400" fill="var(--bg-alt)"/>
    <path d="M0 250 H800" stroke="var(--line)" stroke-width="26" fill="none"/>
    <path d="M300 0 V400" stroke="var(--line)" stroke-width="18" fill="none"/>
    <path d="M560 0 V400" stroke="var(--line)" stroke-width="12" fill="none"/>
    <path d="M0 110 H800" stroke="var(--line-soft)" stroke-width="10" fill="none"/>
    ${[[180,180],[360,160],[250,300],[470,290],[620,200],[700,320]].slice(0, Math.max(1, Math.min(6, n)))
      .map(([x,y])=>`<g><circle cx="${x}" cy="${y}" r="13" fill="var(--brand)"/><circle cx="${x}" cy="${y}" r="4.5" fill="#fff"/></g>`).join("")}
  </svg>`;
const mapCanvas = (n) => `<div class="mapbox">${mapArt(n)}
  <div class="mapbox-note"><b>지도 키를 넣으면 여기에 실제 지도가 뜹니다</b>
    <span>지금은 위치만 표시한 그림입니다 · 아래 목록에서 각 가게의 지도를 열 수 있습니다</span></div>
</div>`;
// 지도가 들어올 자리를 미리 채워 둔다. 네이버 지도가 그려지면 map.js 가 이 안을 비운다.
// 안 그려지면 이 그림이 그대로 남는다, 손님이 흰 상자를 보고 "고장 났나" 하지 않게.
const mapSkeleton = (n) => `${mapArt(n)}<p class="map-skel-note">
  <b class="ms-load">지도를 불러오는 중입니다…</b><b class="ms-fail">지도를 불러오지 못했습니다</b>
  <span>아래 목록에서 각 가게의 네이버 지도를 열 수 있습니다.</span></p>`;

// ── 콘솔 왼쪽 차림표 ──────────────────────────────────────────────────────────
// 관리 화면(/admin)과 그 곁가지(투표·계약서·서식·API·상담 DB)가 같은 차림표를 쓴다.
// 곁가지에서 차림표가 사라지면 다른 탭으로 가려고 브라우저 뒤로 가기를 눌러야 한다,
// 하루에 수십 번 오가는 화면에서 그건 길이 끊긴 것과 같다.
const CI = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TAB_ICO = {
  home: CI('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  people: CI('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M17.5 14a5 5 0 0 1 4 5.5"/>'),
  content: CI('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  inbox: CI('<path d="M3 13l2.5-8h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 13h5l1.5 3h5L16 13h5"/>'),
  stats: CI('<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'),
  notify: CI('<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21a2 2 0 0 0 4 0"/>'),
  // 회비 장부, 지갑. 돈을 세는 자리라는 뜻이 한눈에 와야 한다.
  dues: CI('<rect x="2.5" y="6" width="19" height="13" rx="2"/><path d="M2.5 10h19"/><circle cx="17" cy="14.5" r="1.4"/>'),
  settings: CI('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
};

// 이용료 결제 칸은 운영사가 결제 안내를 연 조직에만 선다, 지자체 예산으로 쓰는 상인회처럼
// 카드로 낼 일이 없는 곳에 결제 메뉴가 있으면 "돈을 내야 하나" 하고 운영사에 전화가 온다.
// 결제가 밀렸으면 빨간 배지 1 을 단다.
const billingCounts = (sub) => (sub ? { billing: 1, billingAlert: sub.status === "past_due" ? 1 : 0 } : {});

// 탭 목록, 제품 유형마다 있는 탭이 다르다. counts 는 배지(승인 대기·안 읽은 문의 등).
function consoleTabs(kind, counts = {}) {
  const isEsign = kind === "esign", isFranchise = kind === "franchise";
  return [
    ["home", "현황", TAB_ICO.home, counts.unread || 0],
    ["people", isEsign ? "담당자" : "회원·점포", TAB_ICO.people, isEsign ? 0 : (counts.pending || 0)],
    // 회비 장부는 '회원 관리' 가 아니라 **돈 세는 일**이다. 같은 탭에 두면 회원 표 아래로
    // 또 한 벌의 긴 표가 붙어, 가게 125곳에서 이 탭 하나가 다른 탭의 열 배가 된다(실측 14,299px).
    // 회비를 걷지 않는 상인회에는 탭 자체를 세우지 않는다, 안 쓰는 칸은 찾는 데 방해만 된다.
    ...(counts.dues ? [["dues", "회비", TAB_ICO.dues, 0]] : []),
    ...(isEsign ? [] : [["content", isFranchise ? `${counts.unit || "가맹점"}·콘텐츠` : "콘텐츠", TAB_ICO.content, 0]]),
    ...(isEsign || isFranchise ? [] : [["inbox", "문의", TAB_ICO.inbox, counts.inbox || 0]]),
    ...(isEsign || isFranchise ? [] : [["stats", "성과", TAB_ICO.stats, 0]]),
    ["notify", "알림톡", TAB_ICO.notify, 0],
    ["settings", "설정", TAB_ICO.settings, 0],
  ];
}

// inPage=true 면 관리 화면 자기 안의 탭(#s-…), 아니면 관리 화면으로 건너간다(/admin#s-…).
// active 는 곁가지 화면 이름(polls·documents·templates·api·leads·landing).
function consoleSide({ base, kind, counts = {}, active = "", inPage = false }) {
  const isEsign = kind === "esign", isFranchise = kind === "franchise";
  const ext = (href, label, key, badge = 0) =>
    `<a href="${href}" class="side-ext${active === key ? " on" : ""}"${active === key ? ' aria-current="page"' : ""}>${esc(label)}${badge ? ` <span class="side-badge">${badge}</span>` : ""}</a>`;
  return `<aside class="console-side"><nav id="consoleNav">
    ${consoleTabs(kind, counts).map(([id, label, ico, badge]) =>
      `<a href="${inPage ? "" : `${base}/admin`}#s-${id}"${inPage ? ` data-tab="${id}"` : ""}>${ico} ${esc(label)}${badge ? ` <span class="side-badge">${badge}</span>` : ""}</a>`).join("")}
    <span class="side-sep"></span>
    ${isFranchise ? ext(`${base}/admin/leads`, "상담 DB", "leads", counts.leads || 0) + ext(`${base}/admin/landing`, "랜딩페이지", "landing") : ""}
    ${isEsign || isFranchise ? "" : ext(`${base}/polls`, "안건 투표", "polls")}
    ${isEsign || isFranchise ? "" : ext(`${base}/admin/press`, "언론 보도", "press", counts.press || 0)}
    ${ext(`${base}/admin/documents`, "계약서", "documents")}
    ${ext(`${base}/admin/templates`, "서식", "templates")}
    ${ext(`${base}/admin/api`, "API 연동", "api")}
    ${counts.billing ? ext(`${base}/admin/billing`, "이용료 결제", "billing", counts.billingAlert || 0) : ""}
    <a href="${base}" target="_blank" class="side-ext">사이트 보기 ↗</a>
  </nav></aside>`;
}

// 곁가지 화면을 콘솔 껍데기(제목줄 + 왼쪽 차림표 + 본문)에 담는다.
//
// 관리자가 들어가는 화면은 **하나도 빠짐없이** 이 껍데기를 쓴다. 한 화면만 차림표가
// 없으면 회장님은 거기서 길을 잃는다, 뒤로 가기를 눌러야 다른 메뉴로 갈 수 있고,
// 그 화면만 다른 사이트처럼 보인다. 실제로 "여기도 또 왼쪽 카테고리가 안 보이네" 라는
// 말을 여러 번 들었다. 새 관리자 화면을 만들 때는 `<section class="dash">` 를 직접
// 쓰지 말고 이 함수를 부른다.
//
// `title` 은 글자 그대로 넣으므로 이스케이프한다. 배지·상태처럼 표시가 붙는 제목은
// `titleHtml` 로 준다(부르는 쪽이 이미 이스케이프했다는 뜻이다).
async function consoleShell(ctx, { title, titleHtml = "", eyebrow = "", sub = "", actions = "", active = "", body }) {
  const { db, assoc, base, query } = ctx;
  const kind = assoc.kind;
  // 배지는 두 번의 조회로 끝난다, 없으면 다른 탭으로 옮길 때 숫자가 사라져 보인다
  const [s, unread, press, subscription] = await Promise.all([
    D.stats(db, assoc.id).catch(() => ({})),
    D.unreadCount(db, assoc.id).catch(() => 0),
    // 언론 보도 대기 건수. 표가 없는 옛 DB 에서도 화면이 죽지 않게 0 으로 받는다.
    kind !== "esign" && kind !== "franchise" ? D.countPressPending(db, assoc.id).catch(() => 0) : 0,
    B.getSubscription(db, assoc.id).catch(() => null),
  ]);
  // 회비 탭은 회비를 걷는 상인회에만 선다, 곁가지 화면에서도 차림표가 같아야,
  // 계약서 화면에 갔다 왔더니 탭 하나가 사라져 보이는 일이 없다.
  const counts = { pending: s.pending || 0, unread: unread || 0, press: press || 0, dues: D.usesDues(assoc) ? 1 : 0, unit: assocTerms(assoc).unit, ...billingCounts(subscription) };
  return `<section class="dash dash-shell"><div class="container">
    <div class="dash-head"><div>${eyebrow ? `<p class="section-eyebrow">${eyebrow}</p>` : ""}<h1 class="dash-title">${titleHtml || esc(title)}</h1>${sub ? `<p class="dash-sub">${sub}</p>` : ""}</div>
      ${actions ? `<div class="dash-head-actions">${actions}</div>` : ""}</div>
    ${query ? flashOf(query) : ""}
    <div class="console-grid">${consoleSide({ base, kind, counts, active })}
    <div class="console-main">${body}</div></div>
  </div></section>`;
}

export async function admin(ctx) {
  const { db, env, assoc, base, user, query, csrf } = ctx;
  // 독립 쿼리 병렬화, D1 은 쿼리마다 왕복이라 직렬 대기가 관리자 TTFB 의 주범이었음
  const duePeriod0 = /^\d{4}-\d{2}$/.test(query.get("due_period") || "") ? query.get("due_period") : D.kstToday().slice(0, 7);
  // 점포 목록은 찾기·거르개·쪽수로 끊어 가져온다. 전부 뽑아 한 화면에 늘어놓으면
  // 300곳짜리 상인회에서 화면이 8만 픽셀이 된다.
  const bizQ = (query.get("bq") || "").trim().slice(0, 60);
  const bizStatus = ["pending", "approved", "rejected"].includes(query.get("bs")) ? query.get("bs") : "";
  const BIZ_PER = 50;
  const bizPage = Math.max(1, parseInt(query.get("bp") || "1", 10) || 1);
  const inboxStatus = D.LEAD_STATUSES.includes(query.get("is")) ? query.get("is") : "";
  // 아래에서 하나씩 차례로 기다리던 조회를 미리 한꺼번에 띄워 둔다(쓰는 자리에서 받는다).
  // 실패 처리는 원래 자리 그대로 둔다, 여기서는 '처리 안 된 실패' 경고만 막는다.
  const early = (p) => { p.catch(() => {}); return p; };
  const isMerchantKind = kindOf(assoc).id === "merchant";
  const pre = {
    press: isMerchantKind ? early(D.countPressPending(db, assoc.id)) : null,
    pinned: early(D.countBusinessMarkers(db, assoc.id)), photo: early(D.countBusinessesWithImage(db, assoc.id)),
    noPin: early(D.listBusinessesNoPin(db, assoc.id, 8)), noImage: early(D.listBusinessesNoImage(db, assoc.id, 8)),
    others: assoc.kind === "esign" ? null : early(D.listBusinessesOther(db, assoc.id)),
    staff: early(D.listUsersByAssociation(db, assoc.id, "STAFF")), teams: early(D.listTeams(db, assoc.id)), teamCount: early(D.teamCounts(db, assoc.id)),
    wallet: early(Promise.all([D.getBalance(db, assoc.id), D.messageStats(db, assoc.id), D.listMessages(db, assoc.id, 10),
      D.listCreditOrders(db, assoc.id, 5), priceOf(db, "alimtalk", assoc.id)])),
    otp: early(otpRequired(db)), docs: early(D.listDocuments(db, assoc.id)),
  };
  const [s, all, notices, events, members, admins, notifs, unread, auditLog, met, assocProducts, allRsvps, dueRowsRaw, visitsRaw, popupList, bizPageData, bizCounts, inbox, inboxCounts, topBiz, outcomes, byDay, assocCoupons, couponUses, couponUsed30, consentForms, consents, consentCounts] = await Promise.all([
    D.stats(db, assoc.id),
    D.listAllBusinesses(db, assoc.id),
    D.listNotices(db, assoc.id),
    D.listEvents(db, assoc.id),
    D.listUsersByAssociation(db, assoc.id, "MERCHANT"),
    D.listUsersByAssociation(db, assoc.id, "ADMIN"),
    D.listNotifications(db, assoc.id, 15),
    D.unreadCount(db, assoc.id),
    D.listAudit(db, assoc.id, 12),
    D.engagementMetrics(db, assoc.id),
    D.listAssocProducts(db, assoc.id),
    D.listRsvpsByAssoc(db, assoc.id),
    D.listDuesForPeriod(db, assoc.id, duePeriod0),
    D.visitTrend(db, assoc.id).catch(() => ({ cur: 0, prev: 0 })),
    D.listPopups(db, assoc.id).catch(() => []),
    D.listBusinessesPage(db, assoc.id, { q: bizQ, status: bizStatus, limit: BIZ_PER, offset: (bizPage - 1) * BIZ_PER }),
    D.businessStatusCounts(db, assoc.id),
    D.listLeads(db, assoc.id, { source: "contact", status: inboxStatus, limit: 100 }).catch(() => []),
    D.leadStatusCounts(db, assoc.id, "contact").catch(() => ({ all: 0 })),
    D.topBusinesses(db, assoc.id, { days: 30, limit: 8 }).catch(() => []),
    D.homeOutcomes(db, assoc.id, 30).catch(() => ({ views: 0, bizviews: 0, finds: 0, signups: 0, calls: 0 })),
    D.visitsByDay(db, assoc.id, 30).catch(() => []),
    D.listAssocCoupons(db, assoc.id).catch(() => []),
    D.couponUseCounts(db, assoc.id).catch(() => new Map()),
    D.couponUseTotal(db, assoc.id, 30).catch(() => 0),
    D.listConsentForms(db, assoc.id).catch(() => []),
    D.listConsents(db, assoc.id, { limit: 200 }).catch(() => []),
    D.consentStatusCounts(db, assoc.id).catch(() => ({ all: 0, new: 0, approved: 0, rejected: 0 })),
  ]);
  const visits = { cur: Number(visitsRaw && visitsRaw.cur) || 0, prev: Number(visitsRaw && visitsRaw.prev) || 0 };
  const lay = parseLayout(assoc.home_layout, assoc.name);
  // 언론 보도, 고를 기사가 쌓여 있는지. 배지가 없으면 회장님이 그 화면을 다시 안 여신다.
  const pressPending = pre.press ? await pre.press.catch(() => 0) : 0;

  // ── 홈 A/B, 같은 상인회의 다른 홈 구성을 나란히 놓고 무엇이 실제로 통했는지 본다.
  // 성공을 하나로 합치지 않는다. 상인회에는 목적이 둘이다,
  // 점주를 늘리는 것(입점 신청)과 손님을 가게로 보내는 것(가게 열람·찾기).
  // 하나의 '전환율' 로 뭉개면 어느 쪽이 좋아졌는지 알 수 없다.
  const isMerchant = kindOf(assoc).home === "merchant";
  // 핵심 가설 계측: "회원이 스스로 채운다"가 성립하는가. 셀프 등록률 30% 이상이면 성립 신호.
  const selfOk = met.total >= 5 && met.selfRate >= 30;
  const productModPanel = assocProducts.length ? `<section class="panel"><h2 class="panel-title">제품 진열 관리 <span class="badge badge-muted">${assocProducts.length}</span></h2>
    <p class="panel-hint">부적절한 제품은 숨길 수 있습니다. (사장님 화면에는 '관리자 숨김'으로 표시됩니다)</p>
    <div class="table-scroll"><table class="admin-table"><thead><tr><th>제품</th><th>점포</th><th>상태</th><th>처리</th></tr></thead><tbody>
    ${assocProducts.map((p) => `<tr><td>${esc(p.name)}${p.price ? `<br /><small>${esc(p.price)}</small>` : ""}</td>
      <td><a href="${base}/business/${esc(p.biz_slug)}" target="_blank">${esc(p.biz_name)}</a></td>
      <td>${p.hidden ? '<span class="badge badge-neutral">숨김</span>' : (p.sold_out ? '<span class="badge badge-no">품절</span>' : '<span class="badge badge-ok">노출</span>')}</td>
      <td class="actions-cell"><form method="post" action="${base}/admin/product/${p.id}/hide"><button class="btn btn-xs btn-ghost">${p.hidden ? "다시 노출" : "숨기기"}</button></form></td></tr>`).join("")}
    </tbody></table></div></section>` : "";
  const auditPanel = `<details class="panel panel-fold"><summary class="panel-title">감사 로그 <span class="badge badge-muted">최근 ${auditLog.length}</span></summary>
    <ul class="audit-list">${auditLog.length ? auditLog.map((a) => `<li><span class="audit-action">${esc(a.action)}</span> <span class="audit-detail">${esc(a.detail)}</span><span class="audit-meta">${esc(a.actor_name)} · ${esc(kstStamp(a.created_at, { year: false }))}</span></li>`).join("") : `<li class="empty">기록이 없습니다.</li>`}</ul></details>`;

  // ── 점포·회원 표 ────────────────────────────────────────────────
  //
  // 예전에는 같은 사람이 '회원 목록' 과 '업체 관리' 에 두 번 나왔다. 상인회에서 회원과
  // 점포는 같은 것이므로 표도 하나다, 두 벌이면 화면만 두 배로 길어지고, 어느 쪽에서
  // 손대야 하는지도 헷갈린다.
  const bizLink = (extra) => `${base}/admin${qs({ bq: bizQ, bs: bizStatus, bp: 1, ...extra })}#s-people`;
  const bizChips = [["", "전체", bizCounts.all], ["pending", "승인 대기", bizCounts.pending],
    ["approved", "공개 중", bizCounts.approved], ["rejected", "반려", bizCounts.rejected]]
    .map(([v, label, n]) => `<a class="tbar-chip${bizStatus === v ? " on" : ""}" href="${bizLink({ bs: v })}">${label} <b>${n}</b></a>`).join("");
  const bizToolbar = `<div class="tbar">
    <form method="get" action="${base}/admin" class="tbar-search" role="search">
      ${bizStatus ? `<input type="hidden" name="bs" value="${esc(bizStatus)}" />` : ""}
      <input type="search" name="bq" value="${esc(bizQ)}" placeholder="가게 이름 · 사장님 · 업종 · 전화번호" aria-label="점포 찾기" />
      <button class="btn btn-ghost btn-sm">찾기</button>
    </form>
    <div class="tbar-chips">${bizChips}</div>
    <span class="tbar-count">${bizQ || bizStatus ? `${bizCounts.all}곳 중 <b>${bizPageData.total}</b>곳` : `모두 <b>${bizPageData.total}</b>곳`}</span>
  </div>`;
  // "지금 어디까지 왔나" 한 줄. 화면 넷을 따로 열어야 알 수 있던 것을 숫자 넷으로 모은다.
  const mk = mapKeys(env);
  const setup = {
    total: all.length,
    pinned: await pre.pinned.catch(() => 0),
    photo: await pre.photo.catch(() => 0),
    noPin: await pre.noPin.catch(() => []),
    noImage: await pre.noImage.catch(() => []),
  };
  {
    const others = pre.others ? await pre.others.catch(() => []) : [];
    setup.other = others.length;
    setup.guessable = others.filter((b) => mapCategory(b.name) !== "기타").length;
  }
  const loginCell = (b) => !isPlaceholderEmail(b.owner_email) ? esc(b.owner_email)
    : b.owner_phone ? `<span class="badge badge-ok">휴대폰</span> ${esc(D.maskPhone(b.owner_phone))}`
    : '<span class="badge badge-wait">로그인 수단 없음</span>';
  const bizRows = bizPageData.rows.map((b) => `<tr>
    <td data-th="가게"><a class="dt-main" href="${base}/admin/business/${b.id}">${esc(b.name)}</a>
      <span class="dt-sub">${esc(b.category || "업종 미지정")}${b.address ? " · " + esc(String(b.address).split(" ").slice(0, 3).join(" ")) : ' · <span class="txt-muted">주소 없음</span>'}</span></td>
    <td data-th="사장님">${esc(b.owner_name)}<span class="dt-sub">${loginCell(b)}</span></td>
    <td data-th="상태" class="st">${statusBadge(b.status)}</td>
    <td data-th="등록" class="num"><span class="dt-sub">${esc(kstDate(b.created_at))}</span></td>
    <td class="act">
      ${b.status === "pending" ? `<form method="post" action="${base}/admin/business/${b.id}/status"><input type="hidden" name="status" value="approved"><button class="btn btn-xs btn-primary">승인</button></form>
        <form method="post" action="${base}/admin/business/${b.id}/status"><input type="hidden" name="status" value="rejected"><button class="btn btn-xs btn-ghost">반려</button></form>`
        : `<a class="btn btn-xs btn-ghost" href="${base}/admin/business/${b.id}">정보 채우기</a>
           ${b.status === "approved" ? `<a class="btn btn-xs btn-ghost" href="${base}/business/${esc(b.slug)}" target="_blank" rel="noopener">가게 보기 ↗</a>` : ""}`}
    </td></tr>`).join("");
  const bizPages = Math.max(1, Math.ceil(bizPageData.total / BIZ_PER));
  const bizPager = bizPages < 2 ? "" : `<nav class="pager" aria-label="점포 목록 쪽 이동">${
    pageLinks(bizPage, bizPages).map((p) => p === "…" ? '<span class="gap">…</span>'
      : p === bizPage ? `<span class="on" aria-current="page">${p}</span>`
      : `<a href="${base}/admin${qs({ bq: bizQ, bs: bizStatus, bp: p })}#s-people">${p}</a>`).join("")}</nav>`;
  const bizTable = `${bizToolbar}<div class="dtable-wrap"><table class="dtable">
    <thead><tr><th>가게</th><th>사장님 · 로그인</th><th>상태</th><th class="num">등록</th><th class="act">관리</th></tr></thead>
    <tbody>${bizRows}</tbody></table>${bizPageData.rows.length ? "" : `<div class="dt-empty">
      <b>${bizQ || bizStatus ? "찾는 조건에 맞는 가게가 없습니다" : "아직 등록된 가게가 없습니다"}</b>
      ${bizQ || bizStatus ? `<a href="${base}/admin#s-people">조건 지우기</a>` : "아래 <b>회원 추가</b>에서 상호만 치면 주소·전화가 자동으로 채워집니다."}</div>`}</div>${bizPager}`;
  // 전자계약 조직은 '담당자'(관리자·담당자)를 관리한다, 목록·권한회수·비번 재발급이 필요하다.
  // 한 번 발급한 계정을 회수할 방법이 없으면 퇴사자가 계약을 계속 만들 수 있다.
  const staffList = [...admins, ...(await pre.staff)];
  const roleLabel = (r) => (r === "ADMIN" ? '<span class="badge badge-brand">관리자</span>' : '<span class="badge badge-info">담당자</span>');
  // 부서, 만들어 두면 담당자 표에 배정 칸이 생긴다. 하나도 없으면 칸 자체를 그리지 않는다.
  const teams = await pre.teams;
  const teamOf = (id) => (teams.find((t) => t.id === id) || {}).name || "";
  const teamCell = (m) => !teams.length ? "" : `<td class="team-cell">${m.role === "ADMIN"
    ? '<small class="txt-muted">전부 봅니다</small>'
    : `<form method="post" action="${base}/admin/user/${m.id}/team" class="inline-form"><select name="team">
        <option value="0"${m.team_id ? "" : " selected"}>, 부서 없음, </option>
        ${teams.map((t) => `<option value="${t.id}"${m.team_id === t.id ? " selected" : ""}>${esc(t.name)}</option>`).join("")}
      </select><button class="btn btn-xs btn-ghost">저장</button></form>`}</td>`;
  const staffRows = staffList.length ? staffList.map((m) => `<tr><td>${esc(m.name)}<br /><small>${esc(m.email)}</small></td>
    <td>${roleLabel(m.role)}<br /><small>${m.role === "ADMIN" ? "설정·API·과금 포함" : "계약서 작성·발송"}</small></td>
    ${teamCell(m)}
    <td class="actions-cell">
      ${m.id === user.id ? '<small class="txt-muted">본인</small>' : `
      <form method="post" action="${base}/admin/user/${m.id}/reset-password" class="inline-form" data-confirm="${esc(m.name)}님의 임시 비밀번호를 발급할까요?&#10;기존 비밀번호는 즉시 무효가 됩니다."><button class="btn btn-xs btn-ghost">임시 비밀번호</button></form>
      <form method="post" action="${base}/admin/user/${m.id}/revoke" class="inline-form" data-confirm="${esc(m.name)}님의 권한을 회수할까요?&#10;계정과 서명 이력은 그대로 남고, 계약을 만들 수 없게 됩니다."><button class="btn btn-xs btn-ghost">권한 회수</button></form>`}
    </td></tr>`).join("") : `<tr><td colspan="${teams.length ? 4 : 3}" class="empty">담당자가 없습니다.</td></tr>`;
  // ---- 부서 패널 ----
  // 왜 '켜기' 를 따로 두는가: 부서를 만들자마자 화면이 나뉘면, 시험 삼아 하나 만들어 본
  // 관리자가 담당자들의 계약 목록을 통째로 비워 버린다. 만드는 것과 켜는 것을 갈라 둔다.
  const teamCount = await pre.teamCount;
  const unassigned = staffList.filter((m) => m.role !== "ADMIN" && !m.team_id).length;
  const teamRows = teams.length ? teams.map((t) => `<tr>
      <td><form method="post" action="${base}/admin/teams/${t.id}/rename" class="inline-form team-rename">
        <input type="text" name="team_name" value="${esc(t.name)}" maxlength="40" aria-label="부서 이름" autocomplete="off" />
        <button class="btn btn-xs btn-ghost">이름 바꾸기</button></form></td>
      <td>${teamCount[t.id] || 0}명</td>
      <td class="actions-cell"><form method="post" action="${base}/admin/teams/${t.id}/delete" class="inline-form"
        data-confirm="'${esc(t.name)}' 부서를 없앨까요?&#10;그 부서의 계약과 담당자는 '부서 없음' 이 되어 조직 전체가 다시 봅니다.&#10;계약이 지워지지는 않습니다."><button class="btn btn-xs btn-ghost">없애기</button></form></td>
    </tr>`).join("") : `<tr><td colspan="3" class="empty">부서가 없습니다.</td></tr>`;
  const teamsPanel = `<section class="panel" id="p-teams"><div class="panel-head">
      <h2 class="panel-title">부서 <span class="badge badge-${assoc.team_scope ? "ok" : "muted"}">${assoc.team_scope ? "나눠 보는 중" : "아직 안 나눔"}</span></h2></div>
    <p class="panel-hint">인사팀의 근로계약서가 영업팀 화면에 그대로 뜨는 것을 막습니다.
      <b>지금은 ${assoc.team_scope ? "부서별로 나눠 봅니다" : "담당자가 조직의 계약을 모두 봅니다"}.</b></p>
    <div class="table-scroll"><table class="admin-table"><thead><tr><th>부서</th><th>담당자</th><th>관리</th></tr></thead><tbody>${teamRows}</tbody></table></div>
    <form method="post" action="${base}/admin/teams/add" class="inline-form team-add">
      <input type="text" name="team_name" maxlength="40" placeholder="예: 인사팀" aria-label="새 부서 이름" autocomplete="off" required />
      <button class="btn btn-primary btn-sm">부서 추가</button></form>
    <div class="form-divider">부서별로 나눠 보기</div>
    <p class="panel-hint">켜면 담당자는 <b>자기 부서의 계약</b>과 <b>자기가 만든 계약</b>만 봅니다.
      관리자는 늘 전부 봅니다. <b>부서를 정하지 않은 계약(지난 계약 포함)은 그대로 모두가 봅니다</b>,
      켠다고 지난 계약이 사라지지 않습니다.</p>
    ${assoc.team_scope && unassigned ? `<div class="flash flash-warn">부서를 정하지 않은 담당자가 ${unassigned}명 있습니다.
      이분들은 자기가 만든 계약만 보게 됩니다.</div>` : ""}
    <form method="post" action="${base}/admin/teams/scope">
      <input type="hidden" name="on" value="${assoc.team_scope ? "0" : "1"}" />
      <button class="btn btn-${assoc.team_scope ? "ghost" : "primary"} btn-sm"${teams.length ? "" : " disabled"}
        ${assoc.team_scope ? 'data-confirm="부서 경계를 끌까요?&#10;담당자가 조직의 계약을 다시 모두 보게 됩니다."' : ""}>${assoc.team_scope ? "끄기" : "켜기"}</button>
      ${teams.length ? "" : `<small class="txt-muted">부서를 먼저 하나 만들어 주세요.</small>`}</form></section>`;

  // (회원 목록은 위 점포 표 하나로 합쳤다, 상인회에서 회원과 점포는 같은 것이다.
  //  비밀번호 발급처럼 한 사람에 대한 일은 그 가게 화면의 [사장님 로그인] 에 모여 있다.)
  // ── 회원 추가 -- 예전에는 접힌 상자 안 맨 아래에 있어 아무도 못 찾았다.
  // 상인회장이 명단을 먼저 넣는 것이 실제 시작 방식이므로, 이건 눈에 보이는 자리에 있어야 한다.
  // 가게 찾기는 카카오·네이버 **둘 중 하나만** 있어도 된다, 소상공인은 네이버에만
  // 등록한 경우가 흔해, 카카오만 보면 "우리 가게가 없다" 가 된다.
  const kakaoReady = !!(String(env.KAKAO_REST_KEY || "").trim()
    || (String(env.NAVER_SEARCH_ID || "").trim() && String(env.NAVER_SEARCH_SECRET || "").trim()));
  const addMemberPanel = `<section class="panel panel-accent" id="p-addmember">
    <h2 class="panel-title">회원 추가</h2>
    ${kakaoReady ? `<p class="panel-hint"><b>지도에서 가게를 고르는 것으로 시작합니다.</b>
      한 번 고르면 업체명·업종·주소·전화·지도 위치가 다 들어오고, <b>지도 연결</b>까지 함께 남습니다,
      그래야 나중에 <b>지도의 사진 가져오기</b>·지도 노출·검색 노출이 그대로 열립니다.
      <b>사장님 성함·휴대폰은 몰라도 됩니다</b>, 비워 두고 등록한 뒤 나중에 채우면 그때 로그인이 열립니다.
      <b>이메일도 없어도 되고</b>, 성함·휴대폰을 함께 적으시면 임시 비밀번호가 바로 나옵니다.</p>
    <p class="col-head">${SPARK_SVG} <b>1.</b> 지도에서 가게 찾기 <span class="ai">자동</span></p>
    <div class="auto-box" data-place-find>
      <div class="place-find">
        <input type="text" data-place-q placeholder="가게 이름 (예: 방배 버들카페)" aria-label="가게 이름으로 찾기" autocomplete="off" />
        <button type="button" class="btn btn-ghost btn-sm" data-place-go>찾기</button>
      </div>
      <p data-place-msg hidden></p>
      <ul class="place-list" data-place-list hidden></ul>
    </div>
    <p class="col-head funnel-step2">${PERSON_SVG} <b>2.</b> 사장님 연락처 <span class="tag opt">나중에 채워도 됨</span></p>`
      // 키가 없다고 이 자리를 통째로 지우면, 이런 기능이 있다는 것 자체를 관리자가 알 수 없다.
      // 꺼져 있다는 사실과 켜는 방법을 한 줄로 남긴다, 없는 것과 꺼진 것은 다르다.
      : `<p class="panel-hint">가게 이름만으로 주소·전화·업종·지도 위치를 채워 넣는 <b>지도에서 찾기</b>는 지금 꺼져 있습니다,
      운영사가 카카오 또는 네이버 지도 키를 등록하면 이 자리에 검색 칸이 생깁니다. 그때까지는 아래에 직접 적어 주세요.
      <b>이메일은 없어도 되고</b>, 등록을 마치면 임시 비밀번호가 바로 나옵니다.</p>`}
    <form method="post" action="${base}/admin/members/add" class="stack-form${kakaoReady ? " is-funnel" : ""}">
      <div class="form-two"><label>업체명 <em class="tag req">필수</em><input type="text" name="business_name" data-place="name" required maxlength="100" autocomplete="organization" /></label>
        <label>사장님 성함 <em class="tag opt">선택</em><input type="text" name="name" maxlength="60" autocomplete="name" placeholder="모르면 비워 두세요" /></label></div>
      <label>휴대폰 <em class="tag opt">선택</em> <small>넣으면 이 번호가 곧 아이디가 됩니다 · 알림톡도 이리로 갑니다</small>
        <input type="tel" name="phone" maxlength="13" inputmode="numeric" placeholder="010-0000-0000"
          autocomplete="tel" data-phone-help="id" aria-describedby="addMemberPhoneHelp" />
        <span class="field-help" id="addMemberPhoneHelp" aria-live="polite">숫자만 눌러도 자동으로 끊어집니다. 모르면 비워 두고 나중에 채우셔도 됩니다.</span></label>
      <details class="more-fields"><summary>${kakaoReady ? "지도에 없는 가게예요, 직접 적을게요" : "업종·주소·이메일을 지금 적기"}</summary>
        <div class="more-body">
          <div class="form-two"><label>업종 <em class="tag opt">선택</em><select name="category" data-place="category">${CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></label>
            <label>가게 전화 <em class="tag opt">선택</em><input type="tel" name="biz_phone" data-place="phone" maxlength="40" /></label></div>
          <label>가게 주소 <em class="tag opt">선택</em> <small>지도에 뜨려면 필요합니다</small><input type="text" name="address" data-place="address" maxlength="200" autocomplete="street-address" /></label>
          <label>이메일 <em class="tag opt">선택</em> <small>있으면 사장님이 이메일로도 로그인할 수 있습니다</small><input type="email" name="email" maxlength="120" autocomplete="email" /></label>
        </div></details>
      <input type="hidden" name="lat" data-place="lat" /><input type="hidden" name="lng" data-place="lng" />
      <!-- 지도에서 고른 '그 장소' 의 주소. 이 칸이 없어서 지도로 찾아 등록해도 연결이 안 남았고,
           그래서 [지도의 대표 사진 담기] 단추가 영영 안 떴다. 화면이 값을 버리고 있었던 것이다. -->
      <input type="hidden" name="map_url" data-place="map_url" />
      <button class="btn btn-primary">회원 추가</button></form>
    <p class="panel-hint">${kakaoReady ? `지도에 없는 가게는 위 <b>[지도에 없는 가게예요]</b> 를 펼쳐 직접 적으시면 됩니다.
      다만 그렇게 넣은 가게는 <b>지도 사진 가져오기가 안 열립니다</b>, 나중에 [정보 채우기] 에서
      지도로 한 번 찾아 주시면 그때 열립니다. ` : ""}등록을 마치면 임시 비밀번호가 바로 나옵니다.
      사장님이 직접 채우시게 하려면 아래 <b>초대 링크</b>를 카톡으로 보내세요.</p></section>`;
  // 고치기는 그 줄 안에서 펼쳐진다.
  //
  // 예전에는 만들기와 지우기만 있었다. 오타 하나를 고치려면 지우고 다시 써야 했는데,
  // 그러면 글 주소가 바뀌어 이미 카톡으로 돌린 링크가 죽는다. 매주 쓰는 기능에서
  // 그건 그냥 못 쓰는 것이다.
  const imgSwap = (cur, label, multi = false) => `<label class="mini-label">${label}
      <input type="file" name="image" accept="image/*"${multi ? " multiple" : ""} /></label>
    ${cur ? `<label class="check"><input type="checkbox" name="drop_image" value="1" /> 지금 사진 지우기</label>` : ""}
    <p class="panel-hint">${multi
      ? "새로 고른 사진은 <b>뒤에 더해집니다</b>, 이미 올린 사진은 그대로 남습니다. 전부 지우려면 위를 체크하세요."
      : "사진을 새로 고르지 않으면 지금 사진이 그대로 남습니다."}</p>`;
  // 표 한 장으로, 체크해서 여러 건을 한 번에 지우거나 상단에 고정한다.
  // 예전에는 한 건씩 펼쳐 삭제를 눌러야 해서, 지난 안내가 계속 쌓이기만 했다.
  const noticeRows2 = notices.map((n) => `<tr>
    <td class="nc"><label class="rowpick"><input type="checkbox" name="ids" value="${n.id}" form="noticeBulk" aria-label="${esc(n.title)} 고르기" /></label></td>
    <td class="nt">
      <details class="mini-edit"><summary>${n.pinned ? '<em class="pin-mini">고정</em>' : ""}<span class="notice-title">${esc(n.title)}</span><span class="mini-edit-hint">고치기</span></summary>
        <form method="post" action="${base}/admin/notice/${n.id}" enctype="multipart/form-data" class="stack-form compact">
          <input type="text" name="title" value="${esc(n.title)}" required maxlength="200" aria-label="공지 제목" />
          <textarea name="body" rows="4" aria-label="공지 내용">${esc(n.body || "")}</textarea>
          <div class="form-two"><label class="mini-label">카테고리<select name="tag">${
            NOTICE_CATEGORIES.map((c) => `<option value="${esc(c)}"${c === n.tag ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
            <label class="check"><input type="checkbox" name="pinned" value="1"${n.pinned ? " checked" : ""} /> 상단 고정</label></div>
          ${imgSwap(D.noticeImages(n).length, `사진 더 붙이기 <small>(여러 장 · 지금 ${D.noticeImages(n).length}장)</small>`, true)}
          <span class="pill-row"><button class="btn btn-primary btn-sm">고친 내용 저장</button>
            <a class="btn btn-ghost btn-sm" href="${base}/notices/${n.id}" target="_blank" rel="noopener">공지 보기 ↗</a></span>
        </form>
      </details></td>
    <td><span class="notice-tag${n.pinned ? " tag-important" : ""}">${esc(n.tag)}</span></td>
    <td class="nd">${esc(kstDate(n.created_at, "."))}</td></tr>`).join("");
  const rsvpsByEvent = new Map();
  for (const r of allRsvps) { if (!rsvpsByEvent.has(r.event_id)) rsvpsByEvent.set(r.event_id, []); rsvpsByEvent.get(r.event_id).push(r); }
  let eventRows = "";
  for (const e of events) {
    const rsvps = rsvpsByEvent.get(e.id) || [];
    // 참가 신청은 숫자만 보여 주면 쓸모가 없다, 회장님이 필요한 건 누가 오는지와 연락처다.
    // (자리·다과·상품권을 그 명단으로 준비한다.)
    const rsvpBlock = !rsvps.length ? `<p class="panel-hint">아직 참가 신청이 없습니다.</p>`
      : `<div class="dtable-wrap"><table class="dtable"><thead><tr><th>가게</th><th>사장님</th><th>연락처</th></tr></thead><tbody>${
          rsvps.map((r) => `<tr><td data-th="가게">${esc(r.biz_name || "-")}</td><td data-th="사장님">${esc(r.user_name || "-")}</td>
            <td data-th="연락처">${r.phone ? esc(D.formatPhone(r.phone)) : '<span class="txt-muted">번호 없음</span>'}</td></tr>`).join("")
        }</tbody></table></div>
        <span class="pill-row"><a class="btn btn-ghost btn-sm" href="${base}/admin/event/${e.id}/rsvps.csv">참가자 명단 CSV</a></span>`;
    eventRows += `<tr>
      <td class="nc"><label class="rowpick"><input type="checkbox" name="ids" value="${e.id}" form="eventBulk" aria-label="${esc(e.title)} 고르기" /></label></td>
      <td class="nt">
        <details class="mini-edit"><summary>
          <span class="notice-title">${esc(e.title)}</span>
          <span class="mini-edit-hint">${rsvps.length ? `참가 ${rsvps.length}곳 · 고치기` : "고치기"}</span></summary>
          <form method="post" action="${base}/admin/event/${e.id}" enctype="multipart/form-data" class="stack-form compact">
            <input type="text" name="title" value="${esc(e.title)}" required maxlength="200" aria-label="행사명" />
            <div class="form-two"><label class="mini-label">날짜<input type="date" name="event_date" value="${esc(String(e.event_date || "").slice(0, 10))}" required /></label>
              <label class="mini-label">시간<input type="text" name="time_text" value="${esc(e.time_text || "")}" maxlength="80" placeholder="예: 15:00 ~ 20:00" /></label></div>
            <label class="mini-label">장소<input type="text" name="place" value="${esc(e.place || "")}" maxlength="120" /></label>
            <textarea name="description" rows="3" aria-label="행사 설명">${esc(e.description || "")}</textarea>
            <label class="mini-label">접수 안내 <small>(신청을 받는 행사일 때)</small><input type="text" name="signup" value="${esc(e.signup || "")}" maxlength="300" /></label>
            <div class="form-two"><label class="mini-label">주최·주관<input type="text" name="host" value="${esc(e.host || "")}" maxlength="200" /></label>
              <label class="mini-label">문의 <small>(비우면 대표번호)</small><input type="text" name="contact" value="${esc(e.contact || "")}" maxlength="60" /></label></div>
            <label class="check"><input type="checkbox" name="rsvp" value="1"${D.eventTakesRsvp(e) ? " checked" : ""} /> 회원 참가 신청을 받습니다</label>
            <label class="check"><input type="checkbox" name="cover" value="1"${e.cover ? " checked" : ""} /> 홈 첫 화면을 이 행사로
              <small>(포스터와 함께 대문이 됩니다 · 한 번에 한 행사만 · <b>날짜가 지나면 스스로 내려갑니다</b>)</small></label>
            ${imgSwap(e.image, "대표 이미지 바꾸기 <small>(선택 · 홈에 포스터형 카드로 표시)</small>")}
            <span class="pill-row"><button class="btn btn-primary btn-sm">고친 내용 저장</button>
              <a class="btn btn-ghost btn-sm" href="${base}/events" target="_blank" rel="noopener">행사 보기 ↗</a></span>
          </form>
          <div class="form-divider">참가 신청 ${rsvps.length}곳</div>
          ${rsvpBlock}
        </details></td>
      <td class="nd">${esc(String(e.event_date || "").slice(0, 10))}</td>
      <td class="nd">${rsvps.length ? `${rsvps.length}곳` : "-"}</td></tr>`;
  }
  const eventCount = events.length;
  // ── 홈 팝업 -- 목록에는 "지금 뜨는가"를 상태로 적습니다.
  // 켜 두고 기간이 지난 것과, 아예 내려 둔 것은 다릅니다. 둘을 같은 회색으로 그리면
  // 왜 안 뜨는지 관리자가 화면만 보고는 알 수 없습니다.
  const todayKst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const popupRows = popupList.length ? popupList.map((p) => {
    const notYet = p.start_date && p.start_date > todayKst;
    const over = p.end_date && p.end_date < todayKst;
    const state = !p.enabled ? ['<span class="badge badge-muted">내림</span>', "내려 둔 팝업입니다"]
      : notYet ? [`<span class="badge badge-wait">대기</span>`, `${p.start_date}부터 뜹니다`]
      : over ? [`<span class="badge badge-muted">기간 끝</span>`, `${p.end_date}에 끝났습니다`]
      : ['<span class="badge badge-ok">노출 중</span>', "지금 홈에서 뜹니다"];
    const term = p.start_date || p.end_date ? `${esc(p.start_date || "즉시")} ~ ${esc(p.end_date || "끌 때까지")}` : "기간 제한 없음";
    return `<li>${state[0]}<span class="notice-title">${esc(p.title)}</span>
      <small class="txt-muted">${esc(term)} · ${esc(state[1])}</small>
      <form method="post" action="${base}/admin/popup/${p.id}/toggle" class="inline-form"><button class="btn btn-xs btn-ghost">${p.enabled ? "내리기" : "다시 띄우기"}</button></form>
      <form method="post" action="${base}/admin/popup/${p.id}/delete" data-confirm="팝업을 삭제할까요?"><button class="link-danger">삭제</button></form></li>`;
  }).join("") : `<li class="empty">팝업이 없습니다.</li>`;
  const popupPanel = `<section class="panel" id="p-popup"><h2 class="panel-title">홈 팝업 <span class="badge badge-muted">${popupList.filter((p) => p.enabled).length}개 켜짐</span></h2>
      <p class="panel-hint">홈 첫 화면에 안내창을 띄웁니다. 손님이 보는 화면을 가로막는 유일한 기능이라,
        <b>노출 기간을 정해 두면 그날이 지나 자동으로 내려갑니다</b>, 내리는 것을 잊어 지난 행사 안내가 몇 달씩 뜨는 일이 없습니다.
        방문자는 <b>오늘 하루 보지 않기</b>로 닫을 수 있고, 그 선택은 그 사람 휴대폰에만 남습니다.</p>
      <form method="post" action="${base}/admin/popup" enctype="multipart/form-data" class="stack-form compact">
        <input type="text" name="title" placeholder="팝업 제목 (예: 여름 골목 야시장 안내)" aria-label="팝업 제목" maxlength="100" required />
        <textarea name="body" rows="3" maxlength="500" placeholder="내용 (선택)" aria-label="팝업 내용"></textarea>
        <div class="form-two"><label class="mini-label">노출 시작 <small>(비우면 즉시)</small><input type="date" name="start_date" /></label>
          <label class="mini-label">노출 종료 <small>(비우면 끌 때까지)</small><input type="date" name="end_date" /></label></div>
        <div class="form-two"><label class="mini-label">누르면 갈 주소 <small>(선택)</small><input type="text" name="link_url" placeholder="https:// 또는 /t/…" maxlength="300" /></label>
          <label class="mini-label">버튼 문구 <small>(선택)</small><input type="text" name="link_label" placeholder="자세히 보기" maxlength="30" /></label></div>
        <label class="mini-label">이미지 <small>(선택)</small><input type="file" name="image" accept="image/*" /></label>
        <button class="btn btn-primary btn-sm">팝업 등록</button></form>
      <ul class="admin-mini-list">${popupRows}</ul></section>`;
  // 회비 장부: ?due_period=YYYY-MM (기본 이번 달)
  const duePeriod = duePeriod0;
  const paidSet = new Set(dueRowsRaw.map((r) => r.user_id));
  const paidAmt = new Map(dueRowsRaw.map((r) => [r.user_id, Number(r.amount) || 0]));
  const won = (v) => (Number(v) || 0).toLocaleString("ko-KR");
  const dueRows = members.map((m) => {
    const on = paidSet.has(m.id);
    const amt = paidAmt.get(m.id) || 0;
    return `<tr>
      <td data-th="회원"><span class="dt-main">${esc(m.name)}</span><span class="dt-sub">${esc(m.business_name || "-")}</span></td>
      <td data-th="상태" class="st">${on ? '<span class="badge badge-ok">납부</span>' : '<span class="badge badge-wait">미납</span>'}</td>
      <td data-th="금액" class="num">${on ? (amt ? `<b>${won(amt)}원</b>` : '<span class="txt-muted">금액 없음</span>') : ""}</td>
      <td class="act"><form method="post" action="${base}/admin/dues" class="inline-form due-form">
        <input type="hidden" name="period" value="${esc(duePeriod)}" /><input type="hidden" name="user_id" value="${m.id}" />
        <input type="hidden" name="on" value="${on ? "0" : "1"}" />
        ${on ? "" : `<input type="text" name="amount" inputmode="numeric" class="due-amt" aria-label="${esc(m.name)}님이 낸 금액"
            value="${assoc.dues_amount ? won(assoc.dues_amount) : ""}" placeholder="금액" maxlength="11" />`}
        <button class="btn btn-xs ${on ? "btn-ghost" : "btn-primary"}">${on ? "납부 취소" : "납부 체크"}</button></form></td></tr>`;
  }).join("") || `<tr><td colspan="4" class="empty">회원이 없습니다.</td></tr>`;
  // 회비 요약, 임원이 총회에서 읽는 것은 두 줄이다: 얼마 걷혔나 / 누가 안 냈나.
  // 예전에는 '냈다/안 냈다' 체크뿐이라 그 두 줄을 만들 수 없었고, 결국 엑셀을 따로 썼다.
  // 장부가 둘이면 반드시 어긋난다.
  const collected = dueRowsRaw.reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const expected = (assoc.dues_amount || 0) * members.length;
  const unpaidN = Math.max(0, members.length - paidSet.size);
  // ── 미납 독촉 ────────────────────────────────────────────────────
  // 명단만 뽑히고 사람이 하나씩 보내야 하면, 총무는 결국 단톡방에 "회비 내세요" 한 줄을
  // 던지고 만다, 그러면 이미 낸 사람도 같이 읽는다. 그게 상인회에서 실제로 감정이 상하는 자리다.
  //
  // 다만 **보낼 수 없는 상태를 숨기지 않는다.** 조용히 "보냈습니다" 라고 하면 총무는
  // 회원들이 받은 줄 알고 기다린다. 그게 가장 나쁜 실패다.
  const duesTplCode = unpaidN ? await D.getSetting(db, "tpl_dues_remind").catch(() => "") : "";
  const duesRemindBox = (() => {
    if (!unpaidN) return "";
    const tplCode = duesTplCode;
    const talkReady = notifyEnabled(env) && autoNotifyOn(assoc) && !!tplCode;
    const mailReady = emailOn(env);
    const blockers = [];
    if (!notifyEnabled(env)) blockers.push("운영사에 알림톡 발송 키가 아직 등록되지 않았습니다");
    else if (!autoNotifyOn(assoc)) blockers.push("이 상인회의 알림 발송 스위치가 꺼져 있습니다 (알림톡 탭에서 켜세요)");
    else if (!tplCode) blockers.push("회비 안내 문구가 카카오 심사에 아직 올라가지 않았습니다");
    if (!mailReady) blockers.push("이메일 발송이 연결되지 않았습니다");
    const canSend = talkReady || mailReady;
    // 몇 명에게 실제로 닿는지를 미리 센다. "20명에게 보냈습니다" 라고 해 놓고 12명만 받는 것이
    // 이 화면에서 가장 나쁜 실패다, 총무는 나머지 8명이 읽고도 안 낸 줄 안다.
    const unpaidList = members.filter((m) => !paidSet.has(m.id));
    const reach = unpaidList.filter((m) => (talkReady && m.phone) || (mailReady && m.email)).length;
    const miss = unpaidList.length - reach;
    const csvLink = `<a href="${base}/admin/dues/unpaid.csv?period=${encodeURIComponent(duePeriod)}">명단 CSV</a>`;
    return `<div class="due-remind">
      <form method="post" action="${base}/admin/dues/remind" class="inline-form"
        data-confirm="${esc(duePeriod)} 미납자 ${reach}명에게 회비 안내를 보낼까요?&#10;이미 내신 분께는 가지 않습니다.">
        <input type="hidden" name="_csrf" value="${csrf}" />
        <input type="hidden" name="period" value="${esc(duePeriod)}" />
        <button class="btn btn-primary btn-sm"${canSend && reach ? "" : " disabled"}>미납 ${unpaidN}명에게 안내 보내기</button>
      </form>
      <p class="panel-hint">${canSend
        ? `${talkReady ? "휴대폰 번호가 있는 분께는 알림톡" : ""}${talkReady && mailReady ? ", " : ""}${mailReady ? `${talkReady ? "나머지는 " : ""}이메일` : ""}로 나갑니다.
           금액과 계좌는 위에 적어 두신 값이 그대로 들어갑니다.
           ${miss ? `<br /><b>${miss}명은 연락처가 없어 닿지 않습니다</b>, ${csvLink}로 받아 직접 연락해 주세요.` : ""}`
        : `지금은 보낼 수 있는 길이 없습니다, ${csvLink}를 받아 직접 연락해 주세요.
           <br /><span class="txt-muted">막고 있는 것: ${blockers.map(esc).join(" · ")}</span>`}</p>
    </div>`;
  })();
  // ── 간편동의서 ────────────────────────────────────────────────────────
  //
  // 새 상인회를 열면 점포 명단을 만들어야 하는데, 명단을 만들려면 개인정보 동의가 필요하고,
  // 동의를 받으려면 누구에게 보낼지 명단이 먼저 있어야 한다, 닭과 달걀이다.
  //
  // 전자계약으로는 이 고리를 못 끊는다. 받는 사람을 한 명씩 등록해야 링크가 나오기 때문이다.
  // 그래서 반대로 간다: 링크 하나를 단톡방에 뿌리면 사장님이 자기 손으로 적는다.
  // 들어온 것은 여기 명단으로 쌓이고, [점포로 등록] 한 번이면 끝난다.
  const consentPanel = (() => {
    const siteOrigin = consentOrigin(ctx);
    const linkFor = (f) => `${siteOrigin}${base}/consent/${f.token}`;
    const n = (v) => (Number(v) || 0).toLocaleString("ko-KR");

    const formRows = consentForms.map((f) => {
      const url = linkFor(f);
      return `<li class="mini-item"><details class="mini-edit">
        <summary><span class="notice-tag${f.enabled ? "" : " tag-off"}">${f.enabled ? "받는 중" : "닫힘"}</span>
          <span class="notice-title">${esc(f.title)}</span>
          <span class="mini-edit-hint">링크·문구 보기</span></summary>

        <div class="consent-link">
          <b>이 주소를 단톡방에 올리시면 됩니다</b>
          <code class="id-cell">${esc(url)}</code>
          <span class="pill-row">
            <button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(url)}">주소 복사</button>
            <a class="btn btn-ghost btn-xs" href="${base}/consent/${esc(f.token)}" target="_blank" rel="noopener">열어 보기 ↗</a>
            <a class="btn btn-ghost btn-xs" href="${base}/admin/consent-form/${f.id}/qr" target="_blank" rel="noopener">QR 인쇄</a>
          </span>
        </div>

        <form method="post" action="${base}/admin/consent-form/${f.id}" class="stack-form compact">
          <input type="hidden" name="_csrf" value="${csrf}" />
          <label>제목<input type="text" name="title" value="${esc(f.title)}" required maxlength="120" /></label>
          <label>동의 문구 <small>(사장님 화면에 이 글이 그대로 보입니다)</small>
            <textarea name="body" rows="10" required maxlength="8000">${esc(f.body)}</textarea></label>
          <label class="check"><input type="checkbox" name="ask_address" value="1"${f.ask_address ? " checked" : ""} /> 가게 주소도 받기</label>
          <button class="btn btn-primary btn-sm">고친 내용 저장</button>
        </form>
        <span class="pill-row">
          <form method="post" action="${base}/admin/consent-form/${f.id}/toggle"><input type="hidden" name="_csrf" value="${csrf}" />
            <input type="hidden" name="on" value="${f.enabled ? "0" : "1"}" />
            <button class="btn btn-ghost btn-sm">${f.enabled ? "링크 닫기" : "링크 다시 열기"}</button></form>
        </span>
        <form method="post" action="${base}/admin/consent-form/${f.id}/delete" class="mini-del"
          data-confirm="'${esc(f.title)}' 동의서를 지울까요?&#10;받아 둔 동의가 있으면 지워지지 않습니다, 그때는 [링크 닫기] 를 쓰세요."><input type="hidden" name="_csrf" value="${csrf}" />
          <button class="link-danger">이 동의서 지우기</button></form>
      </details></li>`;
    }).join("");

    const rows = consents.map((c) => `<tr>
      <td data-th="가게"><b>${esc(c.biz_name)}</b><span class="dt-sub">${esc(c.name)}${c.category ? ` · ${esc(c.category)}` : ""}</span></td>
      <td data-th="연락처">${esc(D.formatPhone(c.phone))}${c.email ? `<span class="dt-sub">${esc(c.email)}</span>` : ""}</td>
      <td data-th="받은 때">${esc(kstStamp(c.created_at, { year: false }))}</td>
      <td data-th="상태">${c.status === "approved" ? '<span class="badge badge-ok">점포 등록됨</span>'
        : c.status === "rejected" ? '<span class="badge badge-no">반려</span>'
        : '<span class="badge badge-wait">확인 전</span>'}</td>
      <td class="act">${c.status === "new" ? `
        <form method="post" action="${base}/admin/consent/${c.id}/approve"><input type="hidden" name="_csrf" value="${csrf}" />
          <button class="btn btn-primary btn-xs">점포로 등록</button></form>
        <form method="post" action="${base}/admin/consent/${c.id}/reject"
          data-confirm="'${esc(c.biz_name)}' 을 반려할까요?&#10;동의 기록 자체는 증거로 남습니다."><input type="hidden" name="_csrf" value="${csrf}" />
          <button class="btn btn-ghost btn-xs">반려</button></form>` : ""}</td></tr>`).join("");

    return `<section class="panel" id="p-consent"><div class="panel-head">
        <h2 class="panel-title">간편동의서 ${consentCounts.new ? `<span class="badge badge-wait">확인 전 ${consentCounts.new}</span>` : ""}</h2>
        ${consentCounts.all ? `<a class="btn btn-xs btn-ghost" href="${base}/admin/consents.csv">명단 CSV</a>` : ""}</div>
      <p class="panel-hint">링크 하나를 단톡방에 올리거나 QR을 인쇄해 붙이면, 사장님이 열어서
        <b>상호·성함·연락처를 직접 적고 동의·서명</b>합니다. 사장님은 가입도 비밀번호도 필요 없습니다.
        들어온 것을 [점포로 등록] 하면 가게가 그 자리에서 열립니다.</p>

      <ul class="admin-mini-list">${formRows || `<li class="empty">아직 동의서가 없습니다. 아래에서 하나 만드세요.</li>`}</ul>

      <details class="mini-edit consent-new"${consentForms.length ? "" : " open"}><summary>
        <span class="notice-title">＋ 동의서 새로 만들기</span><span class="mini-edit-hint">펼치기</span></summary>
        <form method="post" action="${base}/admin/consent-form" class="stack-form compact">
          <input type="hidden" name="_csrf" value="${csrf}" />
          <label>제목<input type="text" name="title" required maxlength="120" placeholder="예: 상인회 가입 신청 및 개인정보 수집·이용 동의서" /></label>
          <label>동의 문구<textarea name="body" rows="8" required maxlength="8000" placeholder="사장님 화면에 그대로 보일 글입니다."></textarea></label>
          <label class="check"><input type="checkbox" name="ask_address" value="1" checked /> 가게 주소도 받기</label>
          <button class="btn btn-primary btn-sm">동의서 만들기</button></form></details>

      <div class="form-divider">들어온 동의 ${consentCounts.all ? `<span class="badge badge-muted">${n(consentCounts.all)}건</span>` : ""}</div>
      ${consents.length ? `<div class="dtable-wrap"><table class="dtable">
          <thead><tr><th>가게 · 사장님</th><th>연락처</th><th>받은 때</th><th>상태</th><th class="act"></th></tr></thead>
          <tbody>${rows}</tbody></table></div>`
        : `<div class="dt-empty"><b>아직 들어온 동의가 없습니다</b>
           위 링크를 단톡방에 올리시거나 QR을 인쇄해 가게에 붙여 보세요.</div>`}
    </section>`;
  })();

  const duesPanel = `<section class="panel" id="p-dues"><div class="panel-head">
      <h2 class="panel-title">회비 장부 <span class="badge badge-muted">${paidSet.size}/${members.length} 납부</span></h2>
      <form method="get" action="${base}/admin" class="inline-form"><input type="month" name="due_period" value="${esc(duePeriod)}" aria-label="회비를 볼 월" data-autosubmit /><button class="btn btn-xs btn-ghost">이동</button></form></div>
    <p class="panel-hint">납부 <b>기록</b>만 남기는 장부입니다(결제 아님, 돈은 계좌로 받으시고 여기에 적으세요).
      월을 바꿔 지난 달 현황도 볼 수 있습니다.</p>

    <ul class="st-acts due-sum">
      <li><b>${won(collected)}원</b><span class="st-act-l">${esc(duePeriod)} 걷힘</span>
        <span class="st-act-w">${assoc.dues_amount ? `받을 것 ${won(expected)}원 중` : "기본 회비를 정하면 받을 금액도 함께 나옵니다"}</span></li>
      <li><b>${unpaidN}명</b><span class="st-act-l">미납</span>
        <span class="st-act-w">${unpaidN ? `<a href="${base}/admin/dues/unpaid.csv?period=${encodeURIComponent(duePeriod)}">명단 CSV로 받기</a>` : "모두 내셨습니다"}</span></li>
    </ul>

    <form method="post" action="${base}/admin/dues/amount" class="inline-form due-set">
      <label class="mini-label">기본 월 회비
        <input type="text" name="dues_amount" inputmode="numeric" maxlength="11"
          value="${assoc.dues_amount ? won(assoc.dues_amount) : ""}" placeholder="예: 30000" /></label>
      <button class="btn btn-ghost btn-sm">저장</button>
      <span class="panel-hint">한 번 정해 두면 납부 체크할 때 이 금액이 자동으로 들어갑니다. 사람마다 다르면 그 자리에서 고치면 됩니다.</span>
    </form>

    <form method="post" action="${base}/admin/dues/account" class="inline-form due-set">
      <label class="mini-label">입금 계좌
        <input type="text" name="dues_account" maxlength="120"
          value="${esc(assoc.dues_account || "")}" placeholder="예: 국민 123456-01-789012 (방배카페골목상인회)" /></label>
      <button class="btn btn-ghost btn-sm">저장</button>
      <span class="panel-hint">독촉 안내에 이 문구가 그대로 들어갑니다. 없으면 받는 분이 총무님께 전화해서 물어야 합니다.</span>
    </form>

    ${duesRemindBox}

    <div class="dtable-wrap"><table class="dtable">
      <thead><tr><th>회원</th><th>${esc(duePeriod)}</th><th class="num">금액</th><th class="act">처리</th></tr></thead>
      <tbody>${dueRows}</tbody></table></div>

    <form method="post" action="${base}/admin/dues/enabled" class="panel-foot-act"
      data-confirm="회비 장부를 감출까요?&#10;적어 두신 기록은 지워지지 않고, 설정에서 언제든 다시 켤 수 있습니다.">
      <input type="hidden" name="on" value="0" />
      <button class="btn-linkish">우리 상인회는 회비를 걷지 않습니다, 이 표 감추기</button>
    </form></section>`;
  // ----- 알림톡: 잔액·충전 신청·발송 이력 -----
  const [balance, msgStats, msgs, orders, unitPrice] = await pre.wallet;
  const withPhone = members.filter((m) => m.phone).length;
  const sendable = unitPrice > 0 ? Math.floor(balance / unitPrice) : 0;
  const orderRows = orders.length ? orders.map((o) => `<li>${o.amount.toLocaleString()}원 · ${esc(kstStamp(o.created_at, { year: false }))}
    ${o.status === "approved" ? '<span class="badge badge-ok">충전 완료</span>' : o.status === "rejected" ? '<span class="badge badge-no">반려</span>' : '<span class="badge badge-wait">입금 확인 중</span>'}</li>`).join("") : "";
  const msgRows = msgs.length ? msgs.map((m) => `<tr><td>${esc(kstStamp(m.created_at, { year: false }))}</td><td>${esc(m.kind || "-")}</td>
    <td>${esc(m.recipient)}</td><td>${m.status === "sent" ? '<span class="badge badge-ok">발송</span>' : `<span class="badge badge-no">실패</span>`}</td>
    <td>${m.cost ? m.cost.toLocaleString() + "원" : "-"}</td></tr>`).join("") : `<tr><td colspan="5" class="empty">발송 내역이 없습니다.</td></tr>`;
  // 알림 자동화가 꺼져 있으면(기본) 이 패널은 '잔액'이 아니라 '켜시겠습니까'가 주제다.
  const autoOn = autoNotifyOn(assoc);
  const platformReady = notifyEnabled(env);
  const otpOn = await pre.otp;
  const notifyOpen = autoOn ? balance < unitPrice : true;
  const autoSwitch = `<form method="post" action="${base}/admin/notify-auto" class="stack-form compact">
      <input type="hidden" name="on" value="${autoOn ? "0" : "1"}" />
      <div class="row-toggle"><label class="switch"><input type="checkbox" ${autoOn ? "checked " : ""}disabled aria-hidden="true" tabindex="-1" /><span class="track"></span></label>
        <span><b>알림 자동화 ${autoOn ? "켜짐" : "꺼짐"}</b>
          <small style="color:var(--muted)">${autoOn
            ? "서명 요청 · 미서명 재알림 · 완료 안내가 카카오톡으로 자동 발송됩니다"
            : "지금은 한 통도 자동으로 나가지 않습니다, 서명 링크를 직접 보내 계약을 진행합니다"}</small></span></div>
      <button class="btn ${autoOn ? "btn-ghost" : "btn-primary"} btn-sm"${!autoOn && !platformReady ? " disabled" : ""}>${autoOn ? "자동화 끄기" : "자동화 켜기"}</button>
      ${!autoOn && !platformReady ? `<p class="panel-hint">아직 운영사 쪽 발송 준비(알림톡 심사)가 끝나지 않아 켤 수 없습니다. 끝나면 이 버튼이 열립니다.</p>` : ""}
      ${autoOn && otpOn ? "" : otpOn ? `<p class="panel-hint"><b>본인확인(휴대폰 인증)이 켜져 있습니다.</b> 자동화가 꺼져 있으면 인증번호를 보낼 수 없어 서명이 완료되지 않습니다, 운영사에 본인확인 해제를 요청하거나 자동화를 켜 주세요.</p>` : ""}
    </form>`;
  const notifyPanel = `<${notifyOpen ? "section" : "details"} class="panel${notifyOpen ? "" : " panel-fold"}${autoOn ? "" : " panel-accent"}" id="p-notify">
      <${notifyOpen ? "h2" : "summary"} class="panel-title">알림 자동화 <span class="badge ${autoOn ? "badge-ok" : "badge-muted"}">${autoOn ? "켜짐" : "꺼짐"}</span>${
        autoOn ? ` <span class="badge ${balance > 0 ? "badge-ok" : "badge-wait"}">잔액 ${balance.toLocaleString()}원</span>` : ""}</${notifyOpen ? "h2" : "summary"}>
    ${autoSwitch}
    <div class="form-divider">알림톡 요금</div>
    <p class="panel-hint">서명 요청·리마인더를 카카오톡으로 보냅니다. 건당 <b>${unitPrice.toLocaleString()}원</b>, 지금 잔액으로 <b>약 ${sendable.toLocaleString()}건</b> 보낼 수 있습니다.
      알림 받을 회원은 <b>${withPhone}명</b>(휴대폰 등록 기준 · 전체 ${members.length}명)입니다.</p>
    ${autoOn && balance < unitPrice ? `<div class="flash flash-warn"><b>잔액이 부족해 알림톡이 발송되지 않습니다.</b> 아래에서 충전을 신청해 주세요.<br />
      그동안에도 계약은 진행할 수 있습니다, 문서 화면의 <b>[보내기 · 복사]</b> 로 서명 링크를 카톡·문자로 직접 보내시면 됩니다.</div>` : ""}
    <div class="form-two">
      <form method="post" action="${base}/admin/credit/order" class="stack-form compact">
        <label>충전 금액 <small>(1만원 이상 · 1,000원 단위)</small>
          <input type="number" name="amount" value="50000" min="10000" max="5000000" step="1000" required list="chargePresets" />
          <datalist id="chargePresets"><option value="30000"></option><option value="50000"></option><option value="100000"></option><option value="300000"></option></datalist></label>
        <p class="panel-hint">건당 ${unitPrice.toLocaleString()}원 기준, 5만원이면 약 ${Math.floor(50000 / unitPrice).toLocaleString()}건입니다.</p>
        <label>입금자명<input type="text" name="depositor" maxlength="40" placeholder="${esc(assoc.name)}" autocomplete="name" /></label>
        <button class="btn btn-primary btn-sm">충전 신청</button></form>
      <div>${orderRows ? `<p class="mini-label">최근 충전 신청</p><ul class="admin-mini-list">${orderRows}</ul>` : `<p class="panel-hint">충전을 신청하면 운영사가 입금을 확인한 뒤 잔액에 반영합니다.</p>`}</div>
    </div>
    ${B.tossKeys(env).ready ? `<div class="form-divider">카드로 바로 충전</div>
    <p class="panel-hint">계좌이체 확인을 기다리지 않고 카드로 결제하면 바로 잔액에 들어갑니다. <a class="btn btn-primary btn-sm" href="${base}/admin/credit">카드로 충전하기</a></p>` : ""}
    <div class="form-divider">발송 이력 <span class="badge badge-muted">누적 ${(msgStats.n || 0).toLocaleString()}건 · ${(msgStats.spent || 0).toLocaleString()}원${msgStats.failed ? ` · 실패 ${msgStats.failed}` : ""}</span></div>
    <div class="table-scroll"><table class="admin-table"><thead><tr><th>시각</th><th>종류</th><th>수신</th><th>상태</th><th>차감</th></tr></thead><tbody>${msgRows}</tbody></table></div>
    <p class="panel-hint">실패한 건은 자동으로 환불되어 잔액이 복구됩니다. 수신번호는 개인정보 보호를 위해 가려서 저장합니다.</p>
    </${balance < unitPrice ? "section" : "details"}>`;

  const noticeCats = NOTICE_CATEGORIES.map((c) => `<option value="${esc(c)}"${c === "안내" ? " selected" : ""}>${esc(c)}</option>`).join("");
  // 어떤 패널을 띄울지는 제품 유형 레지스트리가 정한다 (kinds.js console 스위치).
  // 안 쓰는 화면을 띄우면 콘솔이 어지럽고, 새 제품마다 여기에 if 를 더하면 금세 손을 못 댄다.
  const K = kindOf(assoc);
  const C = K.console;
  const T = assocTerms(assoc);
  const isEsign = K.id === "esign";
  const isFranchise = C.landing;
  const docs = await pre.docs;
  // 최근 활동, 알림함이 비어도 "요즘 무슨 일이 있었나" 는 보여야 한다.
  // 알림(사람이 한 일에 대한 통지)에 가입·공지·행사·계약 기록을 시간순으로 섞는다. 알림이 하나도 없는
  // 새 상인회에서 "알림이 없습니다" 한 줄만 뜨면 화면 반이 비고, 회장님은 홈페이지가 죽은 줄 안다.
  const feed = [
    ...notifs.map((n) => ({ t: n.created_at, msg: n.message, link: n.link || base + "/admin", unread: !n.is_read })),
    ...all.filter((b) => b.status === "approved").map((b) => ({ t: b.created_at, msg: `${b.name} 점포가 가입했습니다`, link: `${base}/admin/business/${b.id}` })),
    ...notices.map((n) => ({ t: n.created_at, msg: `공지 「${n.title}」 을 올렸습니다`, link: `${base}/notices/${n.id}` })),
    ...events.map((e) => ({ t: e.created_at, msg: `행사 「${e.title}」 을 열었습니다`, link: `${base}/events` })),
    // 받는 분을 아직 안 넣은 계약서를 '서명 요청' 이라고 적으면, 보낸 적 없는 것을 보냈다고 말하는 셈이다.
    ...docs.map((d) => ({ t: d.created_at, link: `${base}/admin/documents`,
      msg: `계약서 「${d.title}」 ${d.closed ? "체결 완료"
        : (Number(d.signer_count) || 0) + (Number(d.ext_count) || 0) > 0 ? "서명 요청" : "만들어 둠"}` })),
  ].filter((x) => x.t && x.msg).sort((a, b) => String(b.t).localeCompare(String(a.t))).slice(0, 8);
  const notifRows = feed.length ? feed.map((n) => `<li class="${n.unread ? "unread" : ""}"><span class="notif-dot"></span><a href="${esc(n.link)}" class="notif-msg">${esc(n.msg)}</a><time>${esc(kstStamp(n.t, { year: false }))}</time></li>`).join("") : `<li class="empty">알림이 없습니다.</li>`;
  const docCount = docs.length;
  const leads = isFranchise ? await D.leadStats(db, assoc.id) : null;
  // 아직 연락하지 않은 상담, 현황 화면에서 이름·연락처까지 보여야 그 자리에서 전화를 건다
  const freshLeads = isFranchise && leads.fresh ? await D.listLeads(db, assoc.id, { status: "new", limit: 6 }) : [];

  // 한 화면에 열두 덩어리가 쏟아지던 것을 하는 일별로 묶는다.
  // 처음 보는 사람이 "여기서 뭘 해야 하나"를 훑지 않고 고를 수 있어야 한다.
  // ── 손님 문의함 ─────────────────────────────────────────────────
  //
  // 예전에는 문의가 알림함에 한 줄로만 남았다. 회장님이 그 줄을 한 번 읽고 지나가면
  // 그 문의는 사실상 사라졌다, 누가 물었는지, 답을 했는지, 언제 왔는지를 나중에 알
  // 방법이 없었다. 홈페이지에 문의 칸을 두고 답을 못 하면 안 두느니만 못하다.
  const INBOX_LABEL = { new: "안 읽음", contacted: "답변함", visit: "만나기로", contract: "해결", drop: "보류·종결" };
  const inboxLink = (v) => `${base}/admin${qs({ is: v })}#s-inbox`;
  const inboxChips = [["", "전체", inboxCounts.all], ...D.LEAD_STATUSES.map((k) => [k, INBOX_LABEL[k], inboxCounts[k] || 0])]
    .map(([v, label, n]) => `<a class="tbar-chip${inboxStatus === v ? " on" : ""}${v === "new" && n ? " is-alert" : ""}" href="${inboxLink(v)}">${esc(label)} <b>${n}</b></a>`).join("");
  const inboxRows = inbox.map((l) => `<li class="mini-item">
    <details class="mini-edit"${l.status === "new" ? " open" : ""}><summary>
      <span class="badge ${l.status === "new" ? "badge-wait" : l.status === "drop" ? "badge-neutral" : "badge-ok"}">${esc(INBOX_LABEL[l.status] || l.status)}</span>
      <span class="notice-title">${esc(l.name)}${l.phone || l.email ? ` · ${esc(l.phone ? D.formatPhone(l.phone) : l.email)}` : ""}</span>
      <span class="mini-edit-hint">${esc(kstStamp(l.created_at, { year: false }))}</span></summary>
      <p class="inbox-msg">${esc(l.message || "")}</p>
      <div class="form-two">
        <form method="post" action="${base}/admin/leads/${l.id}/status" class="stack-form compact">
          <label class="mini-label">처리 상태<select name="status" data-autosubmit>${
            D.LEAD_STATUSES.map((k) => `<option value="${k}"${k === l.status ? " selected" : ""}>${esc(INBOX_LABEL[k])}</option>`).join("")}</select></label>
          <noscript><button class="btn btn-ghost btn-sm">상태 저장</button></noscript></form>
        <form method="post" action="${base}/admin/leads/${l.id}/memo" class="stack-form compact">
          <label class="mini-label">우리 메모 <small>(손님에게는 안 보입니다)</small>
            <input type="text" name="memo" value="${esc(l.memo || "")}" maxlength="500" placeholder="예: 3/5 전화 드림, 주차 안내" /></label>
          <button class="btn btn-ghost btn-sm">메모 저장</button></form>
      </div>
      ${l.phone ? `<span class="pill-row"><a class="btn btn-primary btn-sm" href="tel:${esc(D.normalizePhone(l.phone))}">전화 걸기</a></span>` : ""}
      <form method="post" action="${base}/admin/leads/${l.id}/delete" class="mini-del"
        data-confirm="이 문의를 지울까요?&#10;되돌릴 수 없습니다."><button class="link-danger">이 문의 지우기</button></form>
    </details></li>`).join("");
  const inboxPanel = `<section class="panel" id="p-inbox"><div class="panel-head">
      <h2 class="panel-title">손님 문의 <span class="badge badge-muted">${inboxCounts.all}건</span></h2>
      <span class="pill-row"><a class="btn btn-xs btn-ghost" href="${base}/admin/leads.csv">전체 CSV</a>
        <a class="btn btn-xs btn-ghost" href="${base}/contact" target="_blank" rel="noopener">문의 화면 보기 ↗</a></span></div>
    <p class="panel-hint">홈페이지 <b>문의하기</b> 로 들어온 것입니다. 답을 하신 뒤 상태를 바꿔 두면 무엇이 남았는지 한눈에 보입니다.</p>
    <div class="tbar"><div class="tbar-chips">${inboxChips}</div></div>
    ${inbox.length ? `<ul class="admin-mini-list">${inboxRows}</ul>`
      : `<div class="dt-empty"><b>${inboxStatus ? "그 상태인 문의가 없습니다" : "아직 들어온 문의가 없습니다"}</b>
         ${inboxStatus ? `<a href="${base}/admin#s-inbox">전체 보기</a>` : "홈페이지 아래 <b>문의하기</b> 로 들어옵니다."}</div>`}</section>`;

  // ── 성과 화면 ───────────────────────────────────────────────────
  //
  // 상인회가 재계약할 때 실제로 묻는 것은 "그래서 우리한테 뭐가 좋았냐" 다.
  // 지금까지는 그 답이 화면 어디에도 없었다, 회장님이 총회에서 보여 줄 것이 없으면
  // 홈페이지는 '작년에 만든 것' 이 되고, 다음 해 예산에서 빠진다.
  //
  // 숫자를 늘어놓지 않는다. 세 가지만 답한다:
  //   ① 사람이 오긴 오나 (방문, 지난주 대비)
  //   ② 와서 가게를 보나 (가게 열람·찾기·전화·입점 신청)
  //   ③ 어느 가게가 잘 됐나 (사장님께 그대로 보여 줄 수 있는 줄)
  // ── 쿠폰 사용 처리 ────────────────────────────────────────────────
  //
  // 쿠폰을 걸어 두기만 하면 "그래서 몇 명이나 썼어요?" 에 답할 수가 없습니다.
  // 그 질문에 답하지 못하면 상인회는 다음 해 총회에서 홈페이지 예산을 못 지킵니다.
  //
  // 결제가 아니라 **세는 장부**입니다. 손님이 매장에서 화면을 보여 주면 한 번 누릅니다.
  // 가게 사장님이 로그인을 안 쓰는 곳이 많아, 총무가 대신 누르는 길을 여기 둡니다.
  // 손이 미끄러졌을 때를 대비해 '되돌리기' 가 반드시 함께 있어야 합니다,
  // 고칠 수 없는 숫자는 아무도 믿지 않고, 못 믿는 숫자는 총회에서 못 씁니다.

  const statsPanel = (() => {
    const n = (v) => (Number(v) || 0).toLocaleString("ko-KR");
    const delta = visits.prev > 0
      ? Math.round(((visits.cur - visits.prev) / visits.prev) * 100)
      : (visits.cur > 0 ? null : 0);
    const deltaTxt = delta === null ? '<span class="st-new">첫 주</span>'
      : delta === 0 ? '<span class="st-flat">지난주와 같음</span>'
      : `<span class="${delta > 0 ? "st-up" : "st-down"}">지난주보다 ${delta > 0 ? "+" : ""}${delta}%</span>`;

    // 막대, 빈 날도 자리를 차지해야 '며칠 쉬었는지' 가 보인다
    const days = 30;
    const byDayMap = new Map(byDay.map((r) => [r.day, Number(r.views) || 0]));
    const bars = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() + 9 * 3600 * 1000 - i * 86400000).toISOString().slice(0, 10);
      bars.push([d, byDayMap.get(d) || 0]);
    }
    const peak = Math.max(1, ...bars.map(([, v]) => v));
    const chart = `<div class="spark" role="img" aria-label="최근 30일 방문, 하루 최대 ${peak}회">
      ${bars.map(([d, v]) => `<span class="spark-bar" style="height:${Math.max(2, Math.round((v / peak) * 100))}%" title="${esc(d)} · ${n(v)}회"></span>`).join("")}
    </div><div class="spark-axis"><span>30일 전</span><span>오늘</span></div>`;

    // 손님이 한 일, '몇 %' 로 뭉개지 않는다. 홈을 연 사람 중 몇 명이 그걸 했는지로 적는다.
    const rate = (v) => (outcomes.views > 0 ? `홈을 연 ${Math.round((v / outcomes.views) * 100)}%` : "");
    const acts = [
      ["가게를 열어 봤다", outcomes.bizviews, "홈이 가게를 보게 만들었는가"],
      ["검색·지도를 썼다", outcomes.finds, "찾는 것을 도왔는가"],
      ["전화를 걸었다", outcomes.calls, "손님이 실제로 가게에 닿았는가"],
      ["입점 신청을 했다", outcomes.signups, "새 회원이 들어오는 길"],
    ];
    const thin = outcomes.views < 30;

    const topRows = topBiz.map((b, i) => `<tr>
      <td data-th="순위" class="num rank"><b>${i + 1}</b></td>
      <td data-th="가게"><a class="dt-main" href="${base}/business/${esc(b.slug)}" target="_blank" rel="noopener">${esc(b.name)}</a>
        <span class="dt-sub">${esc(b.category || "업종 미지정")}</span></td>
      <td data-th="열람" class="num"><b>${n(b.views)}</b>회</td>
    </tr>`).join("");

    return `<section class="panel" id="p-stats"><div class="panel-head">
        <h2 class="panel-title">성과 <span class="badge badge-muted">최근 30일</span></h2></div>
      <p class="panel-hint">총회에서 그대로 보여 주실 수 있는 숫자입니다. 방문은 검색 로봇과 새로고침 연타를 뺀 것입니다.</p>

      <div class="st-head">
        <div class="st-big"><b>${n(visits.cur)}</b><span>이번 주 방문</span>${deltaTxt}</div>
        ${chart}
      </div>

      <div class="form-divider">손님이 무엇을 했나</div>
      ${thin ? `<p class="panel-hint">아직 방문이 ${n(outcomes.views)}회라 비율은 우연일 수 있습니다, 숫자만 보세요.</p>` : ""}
      <ul class="st-acts">${acts.map(([label, v, why]) => `<li>
        <b>${n(v)}</b><span class="st-act-l">${label}</span>
        <span class="st-act-w">${esc(why)}${thin || !v ? "" : " · " + rate(v)}</span></li>`).join("")}</ul>

      ${assocCoupons.length || couponUsed30 ? `<div class="form-divider">쿠폰</div>
        <ul class="st-acts"><li>
          <b>${n(couponUsed30)}</b><span class="st-act-l">쿠폰이 쓰였다</span>
          <span class="st-act-w">지금 걸려 있는 쿠폰 ${n(assocCoupons.length)}장 · 매장에서 사용 처리한 횟수</span></li></ul>
        ${couponUsed30 ? "" : `<p class="panel-hint">쿠폰은 걸려 있는데 아직 사용 처리가 한 건도 없습니다.
          사장님들께 <b>콘텐츠 → 쿠폰 사용 처리</b>에서 눌러 달라고 안내하시거나, 총무님이 대신 눌러 주세요.
          누르지 않으면 이 숫자는 계속 0입니다.</p>`}` : ""}

      <div class="form-divider">많이 본 가게</div>
      ${topBiz.length ? `<div class="dtable-wrap"><table class="dtable">
          <thead><tr><th class="num rank">순위</th><th>가게</th><th class="num">열람</th></tr></thead>
          <tbody>${topRows}</tbody></table></div>
        <p class="panel-hint">사장님께 그대로 보여 드릴 수 있는 줄입니다. 열람이 0인 가게는 넣지 않습니다.</p>`
        : `<div class="dt-empty"><b>아직 열람 기록이 없습니다</b>
           손님이 가게 페이지를 열면 여기에 쌓입니다.</div>`}
    </section>`;
  })();

  // 왼쪽 메뉴 아이콘, 글자만 일곱 줄이면 눈이 훑을 자리가 없다. 16px 선 아이콘 하나씩.
  const ADMIN_TABS = consoleTabs(assoc.kind, { unread: unread || 0, pending: s.pending || 0, inbox: inboxCounts.new || 0, dues: D.usesDues(assoc) ? 1 : 0, unit: assocTerms(assoc).unit });

  // ── 며칠 기다렸는지 -- "승인 대기 3" 을 보고도 오늘 온 것인지 일주일 묵은 것인지
  // 알 수 없으면, 그 숫자는 아무 결정도 만들지 못한다.
  const daysSince = (v) => {
    const t = Date.parse(String(v || "").replace(" ", "T") + "Z");
    return isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000));
  };
  const pendingBiz = all.filter((b) => b.status === "pending");
  // 25 라는 숫자만으로는 좋은지 나쁜지 알 수 없다. 늘고 있는지가 실제로 궁금한 것이다.
  // 다만 없는 변화를 지어내지 않는다, 0 이면 아예 표시하지 않는다.
  const newBiz30 = all.filter((b) => b.status === "approved" && daysSince(b.created_at) <= 30).length;
  const openDocs = docs.filter((d) => !d.closed);
  const lateDocs = openDocs.filter((d) => isOverdue(d));
  // ── 숫자 줄 -- 숫자는 "결정을 만드는 것" 만 남긴다.
  // 예전에는 승인업체·승인대기·공지·행사·미디어 다섯 개였는데,
  //   · 승인 대기는 바로 위 할 일 상자가 이미 말하고 있었고 (같은 말 두 번),
  //   · 공지 6 · 행사 3 · 미디어 25 는 세어 봐야 아무것도 달라지지 않는 숫자였다.
  // 대신 상인회장이 실제로 궁금해하던 것을 넣는다, 사람이 오고 있나.
  const visitPct = visits.prev > 0 ? Math.round(((visits.cur - visits.prev) / visits.prev) * 100) : null;
  // ── 참고 숫자 -- 매일 볼 필요 없는 것들. 예전에는 이 넷이 카드로 화면 맨 위를 차지했는데,
  // 넷이 같은 크기라 그중 손이 필요한 하나가 묻혔다. 알약 한 줄로 맨 아래로 내린다.
  const fact = (label, num, up = "") =>
    `<div class="kpi"><span class="kpi-l">${esc(label)}</span><b class="kpi-v">${num}</b>${up ? `<u class="kpi-d">${esc(up)}</u>` : ""}</div>`;
  // 제품마다 궁금한 숫자가 다르다, 모집 랜딩에 '가입 점포' 를 보여 줘도 쓸모가 없다
  const factRow = `<div class="kpi-sec" id="p-stats"><p class="quiet-h">이번 주</p><div class="kpi-grid">${isEsign
    ? fact("진행 중", `${openDocs.length}건`) + fact("체결 완료", `${docCount - openDocs.length}건`)
      + fact("기한 지남", `${lateDocs.length}건`) + fact("담당자", `${staffList.length}명`)
    : isFranchise
      ? fact("상담 신청", `${leads.total.toLocaleString()}건`, leads.week ? `+${leads.week}` : "")
        + fact("아직 연락 못 함", `${leads.fresh}건`) + fact("계약까지 간 건", `${leads.contract}건`)
        + fact("방문", `${visits.cur.toLocaleString()}회`, visitPct !== null ? `${visitPct >= 0 ? "+" : ""}${visitPct}%` : "")
      : fact("방문", `${visits.cur.toLocaleString()}회`, visitPct !== null ? `${visitPct >= 0 ? "+" : ""}${visitPct}%` : "")
        + fact("가입 점포", `${Number(s.businesses).toLocaleString()}곳`, newBiz30 ? `+${newBiz30}` : "")
        + fact("올린 소식", `${(Number(s.notices) + Number(s.events)).toLocaleString()}건`)
        + fact("체결 완료", `${docCount - openDocs.length}건`)
  }</div></div>`;

  // ── 왼쪽 칸 = 처리할 것 · 오른쪽 칸 = 지나간 것.
  //
  // 예전에는 맨 위에 "오늘 처리할 일" 상자가 따로 있었는데, 그 상자와 가입 신청 표와
  // 알림함이 **같은 사건을 세 번** 말하고 있었다, "입점 신청 2건" · "모둠분식(표)" ·
  // "모둠분식, 입점 신청이 들어왔습니다(알림)". 세 번 말하면 한눈에 안 들어온다.
  //
  // 그래서 축을 하나로 했다. 처리해야 하는 것은 전부 왼쪽 한 칸에 모으고, 거기서 바로 처리한다.
  // 예전에는 "검토하기 →" 를 눌러 회원·점포 탭으로 넘어가야 승인 단추가 나왔다,
  // 매일 하는 일이 두 번 클릭이면, 그 화면은 매일 쓰라고 만든 화면이 아니다.
  // ── 손이 필요한 것은 '면' 으로 가른다.
  //
  // 예전에는 급한 것도 흰 패널, 안 급한 것도 흰 패널이라 화면에서 구별이 되지 않았다.
  // 연한 배경색(#EDF2FF)으로 칠해 봤자 흰 바탕과 명도 차가 3% 라 눈에는 같은 흰색이다.
  // 대비를 만드는 것은 셋뿐이다, ① 면을 채우고 ② 숫자를 키우고 ③ 나머지를 죽인다.
  //
  // 그래서 처리할 것이 있을 때만 브랜드색 블록이 뜬다. 없으면 블록 자체가 사라지므로
  // **파란 덩어리가 보이는 것 자체가 신호**가 된다. 0 이라는 숫자를 읽을 필요가 없다.
  const hotBlock = ({ n, title, note, href, hrefLabel, rows, more }) => `<section class="hot">
    <div class="hot-h"><span class="hot-n">${n}</span>
      <h2>${esc(title)}${note ? `<small>${note}</small>` : ""}</h2>
      ${href ? `<a class="hot-all" href="${href}">${esc(hrefLabel || "전체 보기")} <span aria-hidden="true">→</span></a>` : ""}</div>
    ${rows.join("")}
    ${more ? `<a class="hot-more" href="${href}">${esc(more)} <span aria-hidden="true">→</span></a>` : ""}</section>`;
  const hotRow = (title, sub, acts) => `<div class="hot-row">
    <div class="hot-m"><b>${esc(title)}</b><small>${esc(sub)}</small></div>
    <div class="hot-acts">${acts}</div></div>`;

  // '서명을 기다리는 중' 은 **보낸 뒤에만** 참이다. 받는 분을 아직 아무도 넣지 않은 계약서는
  // 기다리는 게 아니라 **안 보낸 것**이다. 개설 직후 화면에서 이 구분이 특히 중요하다,
  // 시작 세트가 넣어 주는 가입 동의서는 일부러 서명 요청을 걸지 않는데(누구에게 돌릴지는
  // 상인회가 정할 일이라서), 그걸 "상대방이 아직 서명하지 않았습니다" 로 적으면
  // 아무에게도 보낸 적 없는 문서를 두고 상대방을 탓하는 셈이 된다.
  const sentOut = (d) => (Number(d.signer_count) || 0) + (Number(d.ext_count) || 0) > 0;
  const waiting = openDocs.filter(sentOut);
  const signHot = openDocs.length ? hotBlock({
    n: openDocs.length, title: waiting.length ? "서명 대기" : "아직 안 보낸 계약서",
    note: lateDocs.length ? `${lateDocs.length}건은 기한이 지났습니다`
      : waiting.length ? "상대방이 아직 서명하지 않았습니다" : "받는 분을 넣어야 서명 요청이 나갑니다",
    href: `${base}/admin/documents`, hrefLabel: "계약서 전체",
    // 기한 지난 것이 위로, 오늘 손이 갈 곳이 맨 앞에 있어야 한다
    rows: [...openDocs].sort((a, b) => (isOverdue(b) ? 1 : 0) - (isOverdue(a) ? 1 : 0)).slice(0, 5).map((d) => {
      const late = isOverdue(d);
      if (!sentOut(d)) {
        return hotRow(d.title, "받는 분을 아직 넣지 않았습니다, 넣으면 서명 요청이 나갑니다",
          `<a class="btn btn-sm" href="${base}/admin/documents/${d.id}">받는 분 넣기</a>`);
      }
      return hotRow(d.title,
        `${late ? `기한 ${daysSince(d.due_date + " 00:00:00")}일 지남` : "서명을 기다리는 중"}${d.due_date && !late ? ` · 기한 ${d.due_date}` : ""}`,
        `<a class="btn btn-sm" href="${base}/admin/documents/${d.id}">${late ? "링크 다시 보내기" : "진행 보기"}</a>`);
    }),
    more: openDocs.length > 5 ? `진행 중인 계약 ${openDocs.length}건 전체 보기` : "",
  }) : "";

  // 가입 신청은 이 자리에서 바로 승인한다, 매일 하는 일이 '탭 옮겨 가서 누르기' 면 안 된다.
  const applyHot = pendingBiz.length ? hotBlock({
    n: pendingBiz.length, title: "가입 신청", note: "승인하면 그 자리에서 가게 페이지가 열립니다",
    href: `${base}/admin#s-people`, hrefLabel: "회원·점포",
    // 오래 기다린 순, 3일째 묵은 신청이 오늘 것 아래에 있으면 그 사장님만 계속 밀린다
    rows: [...pendingBiz].sort((a, b) => daysSince(b.created_at) - daysSince(a.created_at)).slice(0, 5).map((b) => {
      const d = daysSince(b.created_at);
      return hotRow(`${b.name} · ${b.owner_name}`,
        `${b.category || "업종 미기재"} · ${d === 0 ? "오늘 신청" : `${d}일째 기다리는 중`}`,
        `<form method="post" action="${base}/admin/business/${b.id}/status" class="inline-form"><input type="hidden" name="status" value="approved"><button class="btn btn-sm">승인</button></form>
         <form method="post" action="${base}/admin/business/${b.id}/status" class="inline-form"><input type="hidden" name="status" value="rejected"><button class="btn btn-sm is-ghost">반려</button></form>`);
    }),
    more: pendingBiz.length > 5 ? `가입 신청 ${pendingBiz.length}건 전체 보기` : "",
  }) : "";

  // 모집 랜딩은 '상담 신청' 이 곧 할 일이다, 오늘 전화해야 하는 사람.
  const leadHot = isFranchise && leads && leads.fresh ? hotBlock({
    n: leads.fresh, title: "새 상담 신청", note: "아직 연락하지 않은 건입니다",
    href: `${base}/admin/leads`, hrefLabel: "상담 DB",
    rows: freshLeads.slice(0, 5).map((l) => hotRow(`${l.name}${l.company ? ` · ${l.company}` : ""}`,
      `${l.phone || l.email || "연락처 없음"} · ${daysSince(l.created_at) === 0 ? "오늘 접수" : `${daysSince(l.created_at)}일 전 접수`}`,
      `<a class="btn btn-sm" href="${base}/admin/leads">상담 보기</a>`)),
    more: leads.fresh > 5 ? `새 상담 ${leads.fresh}건 전체 보기` : "",
  }) : "";

  // 상인회 홈페이지가 아직 안 채워졌으면 그것도 '처리할 것' 이다. 가게 123곳을 넣어 놓고
  // 지도에 45곳만 보이면, 손님이 지도를 열었을 때 골목의 절반이 없다. 화면 넷을 따로 열어야
  // 알던 것을 첫 화면에 세운다, 다 채워지면 이 블록은 사라진다.
  const nameChips = (rows, total, href) => rows.length
    ? `<span class="hot-names">${rows.map((r) => `<a href="${base}/admin/business/${r.id}">${esc(r.name)}</a>`).join("")}${
        total > rows.length ? `<a class="hot-names-more" href="${href}">외 ${total - rows.length}곳 →</a>` : ""}</span>` : "";
  const gaps = !isEsign && !isFranchise && setup.total > 0 ? [
    setup.pinned < setup.total && { title: "지도에 안 보이는 가게", n: setup.total - setup.pinned,
      sub: "손님 지도에 핀이 없습니다, 상호로 찾아 한꺼번에 붙입니다", href: `${base}/admin/members/map`, label: "지도에 한꺼번에 연결",
      names: nameChips(setup.noPin, setup.total - setup.pinned, `${base}/admin/members/map#no-pin`) },
    setup.photo < setup.total && { title: "사진 없는 가게", n: setup.total - setup.photo,
      sub: "목록에서 회색 상자로 보입니다, 지도 사진을 담거나 사장님께 부탁합니다", href: `${base}/admin/members/photos`, label: "지도 사진 한꺼번에",
      href2: `${base}/admin/members/links`, label2: "사장님께 부탁",
      names: nameChips(setup.noImage, setup.total - setup.photo, `${base}/admin/members/links`) },
  ].filter(Boolean) : [];
  const setupHot = gaps.length ? hotBlock({
    n: gaps.length, title: "홈페이지 채우기", note: `가게 ${setup.total}곳 중 아직 비어 있는 것`,
    href: `${base}/admin#s-people`, hrefLabel: "회원·점포",
    rows: gaps.map((g) => hotRow(`${g.title} · ${g.n}곳`, g.sub,
      `<a class="btn btn-sm" href="${g.href}">${esc(g.label)}</a>${g.href2 ? `<a class="btn btn-sm is-ghost" href="${g.href2}">${esc(g.label2)}</a>` : ""}`) + (g.names || "")),
  }) : "";
  // 들어온 간편동의서, 사장님이 적어 보낸 것이 쌓여 있는데 첫 화면이 조용하면,
  // 총무는 그게 와 있는 줄도 모른다. [점포로 등록] 한 번이면 가게가 열리는 일이므로
  // 오늘 손이 갈 곳 중 가장 값이 싸고 효과가 크다.
  // 승인 버튼은 여기 두지 않는다, 서명 그림과 적어 보낸 내용을 보고 눌러야 하는 일이라,
  // 첫 화면에서 눈 감고 누르게 만들면 안 된다. 그 화면으로 보내 준다.
  const freshConsents = (consents || []).filter((c) => c.status === "new");
  const consentHot = !isEsign && !isFranchise && freshConsents.length ? hotBlock({
    n: freshConsents.length, title: "들어온 간편동의서", note: "사장님이 직접 적어 보낸 것입니다, 확인하고 점포로 등록하면 됩니다",
    href: `${base}/admin#p-consent`, hrefLabel: "간편동의서",
    rows: freshConsents.slice(0, 5).map((c) => hotRow(c.biz_name,
      `${c.name}${c.phone ? ` · ${D.formatPhone(c.phone)}` : ""} · ${daysSince(c.created_at) === 0 ? "오늘 접수" : `${daysSince(c.created_at)}일 전 접수`}`,
      `<a class="btn btn-sm" href="${base}/admin#p-consent">확인하고 등록</a>`)),
    more: freshConsents.length > 5 ? `들어온 동의 ${freshConsents.length}건 전체 보기` : "",
  }) : "";

  // 문을 막 연 상인회, 점포가 한 곳도 없다.
  // 이때 "지금 처리할 일이 없습니다" 가 뜨는 것이 이 화면의 가장 큰 거짓말이었다.
  // 할 일이 없는 게 아니라 **가장 중요한 일이 아직 시작도 안 된** 상태다.
  // 첫 단추는 점포 명단이고, 그 명단을 만드는 가장 빠른 길이 간편동의서 링크다.
  const openForm = (consentForms || []).find((f) => f.enabled);
  const firstStepHot = !isEsign && !isFranchise && setup.total === 0 && !freshConsents.length
    ? hotBlock({
      n: 1, title: "첫 단추, 점포 명단 만들기", note: "아직 등록된 가게가 없습니다",
      href: `${base}/admin#p-consent`, hrefLabel: "간편동의서",
      rows: [openForm
        ? hotRow("링크 하나를 단톡방에 올리세요",
          "사장님이 열어서 상호·성함·연락처를 직접 적고 서명합니다. 가입도 비밀번호도 필요 없습니다.",
          `<a class="btn btn-sm" href="${base}/admin#p-consent">링크·QR 보기</a>`)
          + `<span class="hot-names hot-link"><a href="${consentOrigin(ctx)}${base}/consent/${esc(openForm.token)}" target="_blank" rel="noopener">${esc(consentOrigin(ctx) + base + "/consent/" + openForm.token)}</a></span>`
        : hotRow("간편동의서를 먼저 만드세요",
          "링크를 하나 만들어 두면 사장님들이 직접 적어 보냅니다, 명단을 손으로 칠 일이 없습니다.",
          `<a class="btn btn-sm" href="${base}/admin#p-consent">간편동의서 만들기</a>`),
        hotRow("아는 가게는 직접 넣어도 됩니다", "지도에서 상호로 찾아 바로 등록합니다, 사장님 연락 없이도 됩니다",
          `<a class="btn btn-sm is-ghost" href="${base}/admin#p-addmember">점포 직접 추가</a>`)],
    }) : "";

  const hotPanels = [applyHot, leadHot, signHot, consentHot, firstStepHot, setupHot].filter(Boolean).join("");
  const queuePanel = hotPanels || `<p class="all-clear">지금 처리할 일이 없습니다</p>`;

  // 바로 가기, 매일 하는 일 네댓 개. 탭을 뒤지지 않고 첫 화면에서 바로 간다.
  const quick = (href, label, sub) => `<li><a href="${href}"><b>${esc(label)}</b><small>${esc(sub)}</small></a></li>`;
  const quickLinks = (isEsign
    ? [quick(`${base}/admin/documents`, "계약서 만들기", "서식을 골라 바로 보냅니다"),
       quick("#p-members", "담당자 추가", "계약을 만들 수 있는 사람"),
       quick(`${base}/admin/templates`, "서식 관리", "자주 쓰는 계약서 틀"),
       quick("#p-brand", "조직 정보", "이름·로고·색")]
    : isFranchise
      ? [quick(`${base}/admin/leads`, "상담 DB", `아직 연락 못 한 ${leads.fresh}건`),
         quick(`${base}/admin/landing`, "랜딩페이지 편집", "문구·순서·표시 여부"),
         quick("#p-addmember", `${assocTerms(assoc).unit} 추가`, "지도에서 찾아 바로 등록"),
         quick("#p-brand", "브랜드 정보", "이름·로고·색")]
      : [quick("#p-content", "공지 올리기", "회원 모두에게 알립니다"),
         quick("#p-addmember", "회원·점포 추가", "지도에서 찾아 바로 등록"),
         quick("#p-popup-wrap", "홈 팝업", "기간을 정해 첫 화면에 띄웁니다"),
         quick(`${base}/admin/press`, "언론 보도", pressPending ? `고를 기사 ${pressPending}건` : "포털에 올라온 우리 골목 기사"),
         ...(D.usesDues(assoc) ? [quick("#p-dues", "회비 장부", "이번 달 납부 체크")] : []),
         quick("#p-brand", "상인회 정보", "이름·로고·색·검색 등록")]).join("");

  const body = `<section class="dash dash-shell"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">${esc(dashTitleOf(assoc))}</h1></div>
      <div class="dash-head-actions">${isFranchise ? `<a href="${base}/admin/leads" class="btn btn-primary btn-sm">상담 DB ${leads.total}건</a>
        <a href="${base}/admin/landing" class="btn btn-ghost btn-sm">랜딩 편집</a>`
        : `<a href="${base}/admin/documents" class="btn btn-primary btn-sm">계약서 만들기</a>`}</div></div>
    ${flashOf(query)}
    <div class="console-grid">
    ${consoleSide({ base, kind: assoc.kind, counts: { unread: unread || 0, pending: s.pending || 0, inbox: inboxCounts.new || 0, press: pressPending, dues: D.usesDues(assoc) ? 1 : 0, unit: assocTerms(assoc).unit, ...billingCounts(await B.getSubscription(db, assoc.id).catch(() => null)) }, inPage: true })}
    <div class="console-main">
    <div class="sgroup" id="s-home" data-tab="home">
    <div class="home-sheet">
      ${queuePanel}
      ${factRow}
      <div class="home-grid">
      <section class="panel panel-quiet" id="p-notif">
        <div class="panel-head"><h2 class="panel-title">최근 활동${unread ? ` <span class="side-badge">${unread}</span>` : ""}</h2>
          ${unread ? `<form method="post" action="${base}/admin/notifications/read" class="inline-form"><button class="btn-linkish">모두 읽음</button></form>` : ""}</div>
        <ul class="notif-list">${notifRows}</ul></section>
      <section class="panel panel-quiet" id="p-quick">
        <div class="panel-head"><h2 class="panel-title">바로 가기</h2></div>
        <ul class="quick-list">${quickLinks}</ul></section>
      </div>
    </div></div>

    <div class="sgroup" id="s-people" data-tab="people">
    <section class="panel" id="p-members"><div class="panel-head"><h2 class="panel-title">${isEsign ? "담당자 관리" : `${isFranchise ? assocTerms(assoc).unit : "회원·점포"}`} <span class="badge badge-muted">${isEsign ? staffList.length + "명" : bizCounts.all + "곳"}</span></h2>
      <span class="pill-row">${isEsign ? "" : `<a class="btn btn-xs btn-primary" href="${base}/admin/members/import">명부로 한 번에 등록</a><a class="btn btn-xs btn-outline" href="${base}/admin/members/map">지도에 한꺼번에 연결</a><a class="btn btn-xs btn-outline" href="${base}/admin/members/photos">지도 사진 한꺼번에</a><a class="btn btn-xs btn-outline" href="${base}/admin/members/links">사진 요청 링크</a>`}${members.length && !isEsign ? `<a class="btn btn-xs btn-ghost" href="${base}/admin/members.csv">명단 CSV</a>` : ""}<a class="btn btn-xs btn-ghost" href="${base}/admin/export.json">전체 백업(JSON)</a></span></div>
      ${isEsign ? "" : `<p class="setup-strip"><b>지금 어디까지 왔나</b>
        <a href="${base}/admin/members/import">등록 <em>${setup.total}</em></a>
        <a href="${base}/admin/members/map">지도 <em>${setup.pinned}</em></a>
        <a href="${base}/admin/members/photos">사진 <em>${setup.photo}</em></a>
        <small>, 숫자를 누르면 그 일을 하는 화면으로 갑니다. 왼쪽부터 차례로 채우면 됩니다.
          지도 열쇠: 카카오 <b>${mk.kakao ? "있음" : "없음"}</b> · 네이버 검색 <b>${mk.naver ? "있음" : "없음"}</b></small></p>
      ${setup.guessable ? `<form method="post" action="${base}/admin/members/guess-categories" class="setup-guess" data-once>
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <span>업종이 '기타' 인 가게 ${setup.other}곳 중 <b>${setup.guessable}곳</b>은 상호로 업종을 짐작할 수 있습니다, '기타' 는 손님 화면의 분류 단추에서 빠집니다.</span>
        <button class="btn btn-xs btn-outline">상호로 짐작해 채우기</button></form>` : ""}`}
      ${isEsign ? `<p class="panel-hint">계약서를 만들고 보내는 사람들입니다. <b>담당자</b>는 계약 업무만 하고 설정·API 키·과금은 볼 수 없습니다.
        권한을 회수해도 계정과 서명 이력은 남습니다, 지우면 증거가 사라지기 때문입니다.</p>
      <div class="table-scroll"><table class="admin-table"><thead><tr><th>이름</th><th>권한</th>${teams.length ? "<th>부서</th>" : ""}<th>관리</th></tr></thead><tbody>${staffRows}</tbody></table></div>
      ${members.length ? `<div class="form-divider">내부 서명자 <span class="badge badge-muted">${members.length}명</span></div>
        <p class="panel-hint">사내에서 로그인해 서명하는 분들입니다(계약을 만들지는 않습니다).</p>
        <div class="table-scroll"><table class="admin-table"><thead><tr><th>이름</th><th>비밀번호</th></tr></thead><tbody>${members.map((m) => `<tr><td>${esc(m.name)}<br /><small>${esc(m.email)}</small></td>
          <td class="actions-cell"><form method="post" action="${base}/admin/user/${m.id}/reset-password" data-confirm="임시 비밀번호를 발급할까요?"><button class="btn btn-xs btn-ghost">임시 비밀번호</button></form></td></tr>`).join("")}</tbody></table></div>` : ""}`
      : bizTable}
      ${query.get("invite") ? `<div class="invite-box">
        <p class="invite-box-title">초대 링크가 만들어졌습니다 <small>(7일 유효)</small></p>
        <input type="text" class="invite-url" value="${esc(`${ORIGIN}${base}/invite?t=${encodeURIComponent(query.get("invite"))}`)}" readonly data-select-all />
        <span class="pill-row"><button type="button" class="btn btn-sm btn-primary" data-share data-share-url="${esc(`${ORIGIN}${base}/invite?t=${encodeURIComponent(query.get("invite"))}`)}" data-share-title="${esc(assoc.name)} 입점 초대">카톡으로 보내기 / 복사</button></span>
        <p class="panel-hint">사장님이 링크를 열어 이메일·비밀번호만 정하면 가게가 <b>승인 절차 없이 바로 공개</b>됩니다.</p></div>` : ""}
      ${isEsign ? "" : `<details class="help-box" style="margin-top:14px"${query.get("invite") || s.businesses ? "" : " open"}><summary>사장님 초대 링크 만들기 (가장 쉬운 온보딩)</summary>
        <div class="help-body"><p class="help-lead">가게 이름만 입력해 링크를 만들고 카톡으로 보내세요. 사장님은 이메일·비밀번호만 정하면 끝, 가게가 바로 공개됩니다.</p>
        <form method="post" action="${base}/admin/invite" class="stack-form compact">
          <div class="form-two"><label>가게 이름<input type="text" name="biz_name" required maxlength="100" /></label><label>업종<select name="category">${CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></label></div>
          <button class="btn btn-primary btn-sm">초대 링크 만들기</button></form></div></details>`}
      ${isEsign ? `<details class="help-box" style="margin-top:14px" open><summary>담당자 추가</summary>
        <div class="help-body"><p class="help-lead">계약서를 만들고 보낼 사람에게 계정을 발급합니다.
          <b>담당자</b>는 계약 업무만 하고 설정·API 키·과금은 볼 수 없습니다. <b>관리자</b>는 이 콘솔 전부를 함께 씁니다, 믿을 수 있는 분에게만 주세요.</p>
        <form method="post" action="${base}/admin/admins/add" class="stack-form compact">
          <div class="form-two"><label>성함<input type="text" name="name" required maxlength="60" autocomplete="name" /></label><label>이메일<input type="email" name="email" required maxlength="120" autocomplete="email" /></label></div>
          <div class="form-two"><label>휴대폰 <small>(선택 · 본인확인용)</small><input type="tel" name="phone" maxlength="13" inputmode="numeric" placeholder="010-1234-5678" autocomplete="tel" /></label>
            <label>권한<select name="role">
              <option value="STAFF">담당자, 계약서 작성·발송만</option>
              <option value="ADMIN">관리자, 설정·API·과금 포함</option></select></label></div>
          <button class="btn btn-primary btn-sm">계정 발급 + 임시 비번</button></form></div></details>`
      // '부관리자' 는 우리끼리 쓰는 말이다. 회장님이 찾는 것은 "관리자 계정 하나 더" 이고,
      // 그 말로 적혀 있지 않으면 못 찾는다, 실제로 "그런 계정 만드는 건 어디서 하냐" 는
      // 질문을 받았다. 이름을 사람 말로 바꾸고, 관리자가 아직 한 명뿐이면 펼쳐 둔다.
      // 누가 이 홈페이지를 관리하는지는 늘 보여 준다, 한 명일 때가 더 알아야 할 때다.
      : `<details class="help-box" style="margin-top:14px"${admins.length > 1 ? "" : " open"}><summary>관리자 계정 만들기 <span class="panel-sub">회장·총무가 함께 쓰려면</span>
        <span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
        <div class="help-body"><p class="help-lead">이 상인회를 함께 관리할 계정을 발급합니다. 승인·공지·브랜딩 등
          이 콘솔의 모든 기능을 함께 쓰니 <b>믿을 수 있는 분에게만</b> 주세요.
          비밀번호를 <b>직접 정해 주시면</b> 그대로 알려 드리면 됩니다. 비우면 임시 비밀번호를 만들어
          화면에 한 번 보여 드리는데, <b>그 줄을 놓치면 다시 발급해야 합니다.</b></p>
        <div class="form-divider">지금 이 상인회의 관리자 <span class="badge badge-muted">${admins.length}명</span></div>
        ${admins.length <= 1 ? `<p class="panel-hint">한 분뿐입니다. 그분이 못 들어오면 아무도 못 들어옵니다.</p>` : ""}
        <p class="panel-hint">로그인할 때 쓰는 <b>아이디는 이메일 주소</b>입니다. 아래에 그대로 적혀 있습니다.
          비밀번호를 잊으셨으면 여기서 <b>직접 정해</b> 주시거나, 비우고 누르면 임시 비밀번호를 만들어 드립니다.</p>
        <div class="table-scroll"><table class="admin-table"><thead><tr>
          <th>성함</th><th>아이디 (이메일)</th><th>비밀번호 바꾸기</th></tr></thead><tbody>
          ${admins.map((u) => `<tr>
            <td>${esc(u.name || "-")}${u.id === user.id ? ' <span class="badge badge-ok">나</span>' : ""}</td>
            <td><code class="id-cell">${esc(u.email)}</code></td>
            <td class="actions-cell">${u.id === user.id
              ? `<a class="btn btn-xs btn-ghost" href="/account">내 계정에서 변경</a>`
              : `<form method="post" action="${base}/admin/user/${u.id}/reset-password" class="pw-set">
                  <input type="hidden" name="back" value="${esc(base)}/admin#s-people" />
                  <input type="password" name="password" minlength="8" autocomplete="new-password"
                    placeholder="새 비밀번호 (8자 이상 · 비우면 임시 발급)" aria-label="${esc(u.name || u.email)}님의 새 비밀번호" />
                  <button class="btn btn-xs btn-primary">바꾸기</button></form>`}</td></tr>`).join("")}
        </tbody></table></div>
        <div class="form-divider">관리자 한 명 더 만들기</div>
        <form method="post" action="${base}/admin/admins/add" class="stack-form compact">
          <div class="form-two"><label>성함<input type="text" name="name" required autocomplete="name" placeholder="예: 김총무" /></label>
            <label>이메일 <small>(이 주소가 아이디가 됩니다)</small><input type="email" name="email" required autocomplete="email" placeholder="chong@example.com" /></label></div>
          <label>비밀번호 <small>(8자 이상 · 비우면 임시 비밀번호를 만들어 드립니다)</small>
            <input type="password" name="password" minlength="8" autocomplete="new-password" placeholder="직접 정하시면 바로 알려 드릴 수 있습니다" /></label>
          <button class="btn btn-primary btn-sm">관리자 계정 만들기</button></form></div></details>`}
      </section>
    ${isEsign ? "" : addMemberPanel}
    ${isEsign || isFranchise ? "" : consentPanel}
    ${isEsign ? teamsPanel : ""}
    </div>
    ${isEsign || isFranchise || !D.usesDues(assoc) ? "" : `<div class="sgroup" id="s-dues" data-tab="dues">${duesPanel}</div>`}

${isEsign ? "" : `<div class="sgroup" id="s-content" data-tab="content">`}
${isFranchise ? `    <section class="panel panel-accent" id="p-home"><h2 class="panel-title">랜딩페이지</h2>
      <p class="panel-hint">랜딩페이지의 문구·순서·표시 여부는 전용 편집기에서 바꿉니다. 들어온 상담 신청은 상담 DB 에 쌓입니다.</p>
      <span class="pill-row"><a href="${base}/admin/landing" class="btn btn-primary btn-sm">랜딩페이지 편집</a>
        <a href="${base}/admin/leads" class="btn btn-ghost btn-sm">상담 DB (신규 ${leads.fresh}건)</a>
        <a href="${base}" target="_blank" class="btn btn-ghost btn-sm">공개 화면 보기</a></span></section>`
  : isEsign ? "" : `    <details class="panel panel-fold" id="p-home"><summary class="panel-title">홈페이지 구성 편집 <span class="badge badge-muted">한 번 정해 두는 것</span></summary>
      <p class="panel-hint">섹션을 켜고 끄거나 순서(▲▼)를 바꾸고 문구를 직접 수정할 수 있습니다.</p>
      ${layoutEditor(base, lay)}</details>
`}
    ${isEsign ? "" : `<div id="p-products">${productModPanel}</div>`}
    ${isEsign ? "" : `<div class="dash-grid" id="p-content">
      <section class="panel"><div class="panel-head"><h2 class="panel-title">공지·소식 <span class="badge badge-muted">${notices.length}건</span></h2></div>
        <details class="fold-write"><summary>새 공지 쓰기</summary><div class="fold-body">
          <form method="post" action="${base}/admin/notice" enctype="multipart/form-data" class="stack-form compact">
            <input type="text" name="title" placeholder="제목" aria-label="새 공지 제목" required /><textarea name="body" rows="3" placeholder="내용" aria-label="새 공지 내용"></textarea>
            <div class="form-two"><label class="mini-label">카테고리<select name="tag">${noticeCats}</select></label><label class="check"><input type="checkbox" name="pinned" value="1" /> 상단 고정</label></div>
            <label class="mini-label">사진 <small>(선택 · 여러 장 고를 수 있습니다 · 첫 장이 목록에 나옵니다)</small>
              <input type="file" name="image" accept="image/*" multiple /></label>
            <button class="btn btn-primary btn-sm">등록</button></form></div></details>
        ${notices.length ? `<form method="post" action="${base}/admin/notices/bulk" id="noticeBulk" class="pick-bar" data-bulk>
            <input type="hidden" name="_csrf" value="${csrf}" />
            <label class="pick-all"><input type="checkbox" data-bulk-all aria-label="전체 고르기" /><span>전체</span></label>
            <span class="pick-count" data-bulk-count>고른 것 없음</span>
            <button name="act" value="pin" class="btn btn-xs btn-ghost">상단 고정</button>
            <button name="act" value="unpin" class="btn btn-xs btn-ghost">고정 해제</button>
            <button name="act" value="delete" class="btn btn-xs btn-danger"
              data-confirm="고른 공지를 지울까요?&#10;이미 돌린 링크가 죽습니다, 되돌릴 수 없습니다.">선택 삭제</button>
          </form>
          <div class="table-scroll"><table class="notice-table">
            <thead><tr><th class="nc"></th><th>제목</th><th>분류</th><th class="nd">올린 날</th></tr></thead>
            <tbody>${noticeRows2}</tbody></table></div>`
          : `<p class="dt-empty"><b>아직 올린 공지가 없습니다</b>위 [새 공지 쓰기] 로 첫 소식을 올려 보세요.</p>`}</section>
      <section class="panel"><div class="panel-head"><h2 class="panel-title">행사 <span class="badge badge-muted">${eventCount}건</span></h2></div>
        <details class="fold-write"><summary>새 행사 열기</summary><div class="fold-body">
          <form method="post" action="${base}/admin/event" enctype="multipart/form-data" class="stack-form compact">
            <input type="text" name="title" placeholder="행사명" aria-label="새 행사명" required />
            <div class="form-two"><input type="date" name="event_date" aria-label="행사 날짜" required />
              <input type="text" name="time_text" placeholder="시간 (예: 15:00 ~ 20:00)" aria-label="행사 시간" maxlength="80" /></div>
            <input type="text" name="place" placeholder="장소" aria-label="행사 장소" /><textarea name="description" rows="2" placeholder="설명" aria-label="행사 설명"></textarea>
            <details class="fold-write"><summary>접수·주최·문의 <small>(선택)</small></summary><div class="fold-body">
              <input type="text" name="signup" placeholder="접수 안내 (예: 9월 23일까지 · 방배본동 주민센터 1층)" aria-label="접수 안내" maxlength="300" />
              <input type="text" name="host" placeholder="주최·주관 (예: 주최 ○○ · 주관 △△)" aria-label="주최·주관" maxlength="200" />
              <input type="text" name="contact" placeholder="문의 전화 (비우면 상인회 대표번호)" aria-label="문의 전화" maxlength="60" />
            </div></details>
            <label class="check"><input type="checkbox" name="rsvp" value="1" checked /> 회원 참가 신청을 받습니다
              <small>(끄면 신청 단추가 사라집니다, 그냥 오시면 되는 동네 축제라면 꺼 두세요)</small></label>
            <label class="check"><input type="checkbox" name="cover" value="1" /> 홈 첫 화면을 이 행사로
              <small>(포스터와 함께 대문이 됩니다 · 한 번에 한 행사만 · <b>날짜가 지나면 스스로 내려갑니다</b>)</small></label>
            <label class="mini-label">대표 이미지 <small>(선택 · 홈에 포스터형 카드로 표시)</small><input type="file" name="image" accept="image/*" /></label>
            <button class="btn btn-primary btn-sm">등록</button></form></div></details>
        ${eventCount ? `<form method="post" action="${base}/admin/events/bulk" id="eventBulk" class="pick-bar" data-bulk>
            <input type="hidden" name="_csrf" value="${csrf}" />
            <label class="pick-all"><input type="checkbox" data-bulk-all aria-label="전체 고르기" /><span>전체</span></label>
            <span class="pick-count" data-bulk-count>고른 것 없음</span>
            <button name="act" value="delete" class="btn btn-xs btn-danger"
              data-confirm="고른 행사를 지울까요?&#10;참가 신청도 함께 사라집니다, 되돌릴 수 없습니다.">선택 삭제</button>
          </form>
          <div class="table-scroll"><table class="notice-table">
            <thead><tr><th class="nc"></th><th>행사</th><th class="nd">날짜</th><th class="nd">참가</th></tr></thead>
            <tbody>${eventRows}</tbody></table></div>`
          : `<p class="dt-empty"><b>아직 연 행사가 없습니다</b>위 [새 행사 열기] 로 첫 행사를 올려 보세요.</p>`}</section></div>`}
    ${isEsign || isFranchise ? "" : `<div id="p-popup-wrap">${popupPanel}</div>`}
    ${isEsign ? "" : "</div>"}

    ${isEsign || isFranchise ? "" : `<div class="sgroup" id="s-inbox" data-tab="inbox">${inboxPanel}</div>`}
    ${isEsign || isFranchise ? "" : `<div class="sgroup" id="s-stats" data-tab="stats">${statsPanel}</div>`}

    <div class="sgroup" id="s-notify" data-tab="notify">${notifyPanel}</div>

    <div class="sgroup" id="s-settings" data-tab="settings">
    <section class="panel" id="p-brand"><h2 class="panel-title">${isEsign ? "조직 정보 · 브랜딩" : isFranchise ? "브랜드 정보 · 브랜딩" : "상인회 정보 · 브랜딩"}</h2>
      <form method="post" action="${base}/admin/settings" enctype="multipart/form-data" class="stack-form">
        <div class="form-two"><label>${isEsign ? "조직" : isFranchise ? "브랜드" : "상인회"} 이름<input type="text" name="name" value="${esc(assoc.name)}" required autocomplete="name" /></label><label>대표 색상<input type="color" name="brand_color" id="brandColor" value="${esc(assoc.brand_color)}" /></label></div>
        ${isEsign ? "" : `<fieldset class="theme-pick"><legend>우리 상권에 어울리는 색 <small>(눌러서 위 색상에 적용)</small></legend>
          <div class="theme-swatches">${[
            // 우리가 그 상인회의 로고를 갖고 있으면 **로고에서 뽑은 색**을 맨 앞에 둔다.
            // 회장님이 색을 눈으로 맞춰 고를 이유가 없다, 간판 색이 정답이다.
            ...(bundledBrand(assoc) && bundledBrand(assoc).brand
              ? [{ color: bundledBrand(assoc).brand, label: "우리 로고 색",
                   hint: "우리 로고에서 뽑은 색입니다. 흰 글자가 읽히도록 로고보다 아주 조금 어둡습니다." }] : []),
            ...AREA_THEMES,
          ].map((t) => `<button type="button" class="theme-sw${t.color.toLowerCase() === String(assoc.brand_color).toLowerCase() ? " is-on" : ""}" data-theme-color="${t.color}"
            style="--sw:${t.color}" title="${esc(t.hint)}"><span class="theme-dot" aria-hidden="true"></span><span class="theme-name">${esc(t.label)}</span></button>`).join("")}</div>
          <p class="panel-hint">여기 있는 색은 모두 <b>흰 글자를 얹어도 읽히는지</b> 미리 재 둔 것입니다.
            나머지 밝기 단계와 글자색은 이 색에서 자동으로 만들어집니다. 원하는 색이 따로 있으면 위 색상 네모에서 직접 고르셔도 됩니다.</p>
        </fieldset>`}
        <label>한 줄 소개<input type="text" name="tagline" value="${esc(assoc.tagline)}" /></label>
        <div class="form-two"><label>대표 전화<input type="text" name="phone" value="${esc(assoc.phone)}" autocomplete="tel" /></label><label>이메일<input type="email" name="email" value="${esc(assoc.email)}" autocomplete="email" /></label></div>
        <label>주소<input type="text" name="address" value="${esc(assoc.address)}" autocomplete="street-address" /></label>
        <fieldset class="sns-set"><legend>상인회 SNS <small>(적은 것만 모든 화면 맨 아래에 아이콘으로 붙습니다)</small></legend>
          <div class="form-two"><label>인스타그램<input type="url" name="sns_instagram" value="${esc(assoc.sns_instagram || "")}" placeholder="instagram.com/계정" /></label>
            <label>유튜브<input type="url" name="sns_youtube" value="${esc(assoc.sns_youtube || "")}" placeholder="youtube.com/@채널" /></label></div>
          <div class="form-two"><label>블로그<input type="url" name="sns_blog" value="${esc(assoc.sns_blog || "")}" placeholder="blog.naver.com/계정" /></label>
            <label>네이버 플레이스<input type="url" name="sns_naver" value="${esc(assoc.sns_naver || "")}" placeholder="naver.me/… 또는 map.naver.com/…" /></label></div>
          <p class="panel-hint">가게마다 따로 적는 SNS 와는 다릅니다, 여기는 <b>골목 전체의 계정</b>입니다.
            비워 두면 그 아이콘은 나오지 않습니다.</p>
        </fieldset>
        <label class="mini-label">로고 <small>(선택·이미지)</small><input type="file" name="logo" accept="image/*" /></label>
        <label class="mini-label">홈 첫 화면 배경 사진 <small>(가로 사진 권장 · 비우면 먹빛 바탕만 남습니다)</small><input type="file" name="hero_image" accept="image/*" /></label>
        <label class="mini-label">홈 히어로 배경 영상 <small>(선택·MP4 또는 WebM·8MB 이하)</small><input type="file" name="hero_video" accept="video/mp4,video/webm" /></label>
        <p class="panel-hint"><b>영상을 넣으실 거면 배경 사진도 함께 올려 주세요.</b> 그 사진이 영상이 뜨기 전 화면이 되고,
          데이터를 아끼거나 움직임을 꺼 둔 방문자에게는 사진만 보입니다. 소리는 나가지 않습니다(무음 자동재생).
          10~15초짜리 짧은 반복 영상이 가장 잘 어울립니다, 길고 무거운 영상은 첫 화면이 늦게 뜹니다.</p>
        ${assoc.hero_video ? `<div class="hero-img-cur"><video src="${esc(mediaUrl(assoc.hero_video))}" muted playsinline preload="metadata" style="max-width:220px;border-radius:8px"></video>
          <label class="check"><input type="checkbox" name="hero_video_clear" value="1" /> 현재 영상 제거</label></div>` : ""}
        ${assoc.hero_image ? `<div class="hero-img-cur"><img src="${esc(mediaUrl(assoc.hero_image))}" alt="현재 히어로 배경" loading="lazy" /><label class="check"><input type="checkbox" name="hero_image_clear" value="1" /> 현재 사진 제거하고 그라데이션으로</label></div>` : ""}
        <div class="form-divider">검색 노출 (선택), 네이버·구글에 사이트를 등록할 때 발급받는 소유 확인 코드</div>
        <div class="form-two"><label>네이버 서치어드바이저 코드<input type="text" name="naver_verification" value="${esc(assoc.naver_verification || "")}" placeholder="content=&quot;…&quot; 안의 값만" /></label>
          <label>구글 서치콘솔 코드<input type="text" name="google_verification" value="${esc(assoc.google_verification || "")}" placeholder="content=&quot;…&quot; 안의 값만" /></label></div>
        <label>구글 애널리틱스 측정 ID <small>(선택 · 방문자 통계)</small><input type="text" name="ga_measurement_id" value="${esc(assoc.ga_measurement_id || "")}" placeholder="G-XXXXXXXXXX" maxlength="30" /></label>
        <p class="panel-hint">구글 애널리틱스에서 <b>데이터 스트림</b>을 만들면 나오는 <code>G-</code> 로 시작하는 값입니다.
          넣으면 이 상인회의 모든 화면에서 방문자 수·유입 경로가 집계됩니다. 비우면 아무것도 보내지 않습니다.
          방문자 IP 는 익명화해서 보냅니다.</p>
        <p class="panel-hint">입력하면 모든 페이지에 확인 메타 태그가 자동 삽입됩니다. 등록 후 사이트맵 <code>/sitemap.xml</code> 과 RSS <code>${esc(prettyPath(base))}/feed.xml</code> 을 제출하세요.</p>
        <button class="btn btn-primary btn-sm">브랜딩 저장</button></form></section>
    ${isEsign || isFranchise || D.usesDues(assoc) ? "" : `<section class="panel" id="p-off"><h2 class="panel-title">쓰지 않기로 한 것</h2>
      <p class="panel-hint">감춰 둔 화면입니다. 적어 두신 기록은 지워지지 않았습니다, 다시 켜면 있던 그대로 보입니다.</p>
      <ul class="wire-list"><li><div><b>회비 장부</b><p>납부 기록·기본 회비·입금 계좌</p></div>
        <form method="post" action="${base}/admin/dues/enabled" class="inline-form">
          <input type="hidden" name="on" value="1" />
          <button class="btn btn-sm btn-ghost">다시 켜기</button></form></li></ul></section>`}
    ${auditPanel}
    </div>
        </div></div></div></section>`;
  return html(layout({ title: "관리자", assoc, base, user, body, activeNav: `${base}/admin`, csrf,
    scripts: `<script src="${assetUrl("/js/layout-editor.js")}" defer></script><script src="${assetUrl("/js/upload-resize.js")}" defer></script><script src="${assetUrl("/js/paste-upload.js")}" defer></script><script src="${assetUrl("/js/file-preview.js")}" defer></script><script src="${assetUrl("/js/share.js")}" defer></script><script src="${assetUrl("/js/super-tabs.js")}" defer></script><script src="${assetUrl("/js/bulk-select.js")}" defer></script>${kakaoReady ? `<script src="${assetUrl("/js/place.js")}" defer></script>` : ""}` }));
}

// 카드로 바로 충전, 계좌이체(운영사 승인)를 기다리지 않고 그 자리에서 잔액이 늘어난다.
// 단추마다 주문번호를 새로 만든다('ec-{조직}-{임의}'). 결제창 · 승인은 public/js/credit-card.js → /admin/credit/card/success.
// 금액을 고정 묶음으로 두는 이유: 결제 1번마다 카드 수수료가 붙으므로 1건씩 긁지 않고 묶어서 충전한다.
export const CARD_PACKS = [1000, 5000, 10000, 30000]; // 1,000원 = 10건부터(계약 1건 100원 기준), 처음 쓰는 손님이 부담 없이 시작하게
function cardChargeBox(env, assoc, base, user, unitPrice) {
  const keys = B.tossKeys(env);
  if (!keys.ready) return "";
  const rand = () => [...crypto.getRandomValues(new Uint8Array(9))].map((b) => (b % 36).toString(36)).join("");
  const per = Math.max(1, unitPrice || 1);
  const btn = (amt) => `<button type="button" class="btn btn-ghost btn-sm" data-toss-pay data-ck="${esc(keys.ck)}" data-amount="${amt}"
      data-order="${B.CREDIT_ORDER_PREFIX}${assoc.id}-${rand()}" data-order-name="${esc(`${assoc.name} 충전 ${amt.toLocaleString()}원`.slice(0, 90))}"
      data-success="${esc(`${base}/admin/credit/card/success`)}" data-fail="${esc(`${base}/admin/credit/card/fail`)}"
      data-email="${esc(user && user.email && !isPlaceholderEmail(user.email) ? user.email : "")}" data-name="${esc((user && user.name) || "")}"><b>${Math.floor(amt / per).toLocaleString()}건</b> <small>${amt.toLocaleString()}원</small></button>`;
  return `<div class="form-divider">카드로 바로 충전 ${keys.test ? '<span class="badge badge-wait">시험 결제</span>' : ""}</div>
    <p class="panel-hint">카드로 결제하면 <b>바로</b> 잔액에 들어갑니다. 건당 ${per.toLocaleString()}원 기준입니다.</p>
    <div class="inline-form" style="flex-wrap:wrap;gap:8px">${CARD_PACKS.map(btn).join("")}</div>`;
}

// 카드 충전 화면, 결제창(토스)은 결제하는 화면에서만 연다(관리자 첫 화면의 보안 정책은 그대로).
export async function adminCreditPage(ctx) {
  const { db, env, assoc, base, user, csrf } = ctx;
  const perDoc = (await billingMode(db, assoc)) === "per_doc";
  const [balance, price, orders] = await Promise.all([D.getBalance(db, assoc.id),
    perDoc ? contractPriceOf(db) : priceOf(db, "alimtalk", assoc.id), D.listCreditOrders(db, assoc.id, 5)]);
  const keys = B.tossKeys(env);
  const recent = orders.length ? `<ul class="admin-mini-list">${orders.map((o) => `<li>${o.amount.toLocaleString()}원 · ${esc(kstStamp(o.created_at, { year: false }))}
    ${String(o.depositor || "").startsWith("card:") ? '<span class="badge badge-ok">카드 충전</span>' : o.status === "approved" ? '<span class="badge badge-ok">충전 완료</span>' : o.status === "rejected" ? '<span class="badge badge-no">반려</span>' : '<span class="badge badge-wait">입금 확인 중</span>'}</li>`).join("")}</ul>` : "";
  const inner = `<section class="panel panel-accent"><h2 class="panel-title">잔액 <span class="badge badge-ok">${balance.toLocaleString()}원</span></h2>
      <p class="panel-hint">${perDoc ? `전자계약 <b>1건에 ${price.toLocaleString()}원</b>씩 빠집니다(서명 요청 · 인증 · 완료 알림 포함)` : `알림톡 <b>1건에 ${price.toLocaleString()}원</b>씩 빠집니다`}, 지금 잔액으로 약 <b>${Math.floor(balance / Math.max(1, price)).toLocaleString()}건</b>입니다.</p>
      ${keys.ready ? cardChargeBox(env, assoc, base, user, price) : `<p class="panel-hint">카드 결제는 운영사가 연결을 마무리하는 중입니다. 그동안은 <a href="${base}/admin#s-notify">계좌이체 충전 신청</a>을 써 주세요.</p>`}
      <p class="panel-hint">계좌이체로 충전하려면 <a href="${base}/admin#s-notify">관리자 화면 → 알림 · 충전</a>에서 신청하세요(입금 확인 뒤 반영).</p>
      ${recent ? `<p class="mini-label">최근 충전</p>${recent}` : ""}</section>`;
  const body = await consoleShell(ctx, { title: "충전", actions: `<a href="${base}/admin" class="btn btn-ghost btn-sm">관리자 화면</a>`, active: "", body: inner });
  const res = html(layout({ title: "충전", assoc, base, user, body, csrf, noIndex: true,
    scripts: keys.ready ? `<script src="${B.TOSS_SDK}"></script><script src="${assetUrl("/js/credit-card.js")}" defer></script>` : "" }));
  if (keys.ready) res.headers.set("x-allow-toss", "1");
  return res;
}

// 기한이 지났는가, due_date 는 'YYYY-MM-DD' 이고 그날 자정까지로 본다(KST 기준).
export function isOverdue(d, now = Date.now()) {
  if (d.closed || !d.due_date) return false;
  return d.due_date < D.kstToday(now);
}

// 진행 중인 계약, 전자계약 조직 관리자가 매일 확인하는 유일한 것.
// 예전엔 이걸 보려면 계약서 화면으로 따로 들어가야 했고, 대시보드 첫 화면은
// 알림함·담당자·브랜딩이 차지하고 있었다. 매일 하는 일이 맨 앞에 와야 한다.
function inFlightPanel(base, docs) {
  const open = docs.filter((d) => !d.closed);
  if (!open.length) {
    return `<section class="panel"><h2 class="panel-title">진행 중인 계약</h2>
      <p class="panel-hint">${docs.length ? "서명을 기다리는 계약이 없습니다. 모두 체결됐습니다." : "아직 만든 계약이 없습니다."}
        <a href="${base}/admin/documents">계약서 만들기 →</a></p></section>`;
  }
  // 급한 것이 위로, 기한 지난 것, 그다음 기한 가까운 것, 기한 없는 것은 뒤로
  const sorted = [...open].sort((a, b) => {
    const A = a.due_date || "9999-99-99", B = b.due_date || "9999-99-99";
    return A < B ? -1 : A > B ? 1 : 0;
  });
  const overdue = sorted.filter((d) => isOverdue(d)).length;
  const rows = sorted.slice(0, 8).map((d) => {
    const late = isOverdue(d);
    return `<tr class="${late ? "row-late" : ""}">
      <td><a href="${base}/admin/documents/${d.id}">${esc(d.title)}</a></td>
      <td>${Number(d.signer_count) > 0 ? `${d.sign_count}/${d.signer_count}명` : `${d.sign_count}명`}</td>
      <td>${d.due_date
        ? `${esc(d.due_date)} ${late ? '<span class="badge badge-no">기한 지남</span>' : ""}`
        : '<span class="muted">기한 없음</span>'}</td>
      <td class="actions-cell"><a class="btn btn-xs btn-ghost" href="${base}/admin/documents/${d.id}">열기</a></td></tr>`;
  }).join("");
  return `<section class="panel ${overdue ? "panel-warn" : ""}"><div class="panel-head">
      <h2 class="panel-title">진행 중인 계약 <span class="badge ${overdue ? "badge-no" : "badge-wait"}">${open.length}건${overdue ? ` · 기한 지남 ${overdue}` : ""}</span></h2>
      <span class="pill-row"><a class="btn btn-xs btn-ghost" href="${base}/admin/documents">전체 보기</a></span></div>
    <div class="table-scroll"><table class="admin-table"><thead><tr><th>계약서</th><th>서명</th><th>기한</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    ${open.length > 8 ? `<p class="panel-hint">기한이 급한 8건만 보여 드립니다. 나머지는 <a href="${base}/admin/documents">전체 보기</a>에서.</p>` : ""}
    ${overdue ? `<p class="panel-hint"><b>기한이 지난 계약이 ${overdue}건 있습니다.</b> 계약서를 열어 <b>미서명자 재알림</b>을 보내거나, 상대방에게 직접 연락하세요.</p>` : ""}
  </section>`;
}


// 상인회 전체 데이터 내보내기 (백업·이전용 JSON)
export async function adminExportAll(ctx) {
  const { db, assoc } = ctx;
  const [members, businesses, notices, events] = await Promise.all([
    D.listUsersByAssociation(db, assoc.id, "MERCHANT"),
    D.listBusinessesPaged(db, assoc.id, { perPage: 100000 }).then((r) => r.items),
    D.listNotices(db, assoc.id, 100000),
    D.listEvents(db, assoc.id, false),
  ]);
  const products = await D.listAssocProducts(db, assoc.id);
  const dump = {
    exported_at: new Date().toISOString(),
    association: { name: assoc.name, slug: assoc.slug, tagline: assoc.tagline, phone: assoc.phone, email: assoc.email, address: assoc.address },
    counts: { members: members.length, businesses: businesses.length, products: products.length, notices: notices.length, events: events.length },
    members: members.map((m) => ({ name: m.name, email: m.email, business: m.business_name || "" })),
    businesses: businesses.map((b) => ({ name: b.name, category: b.category, description: b.description, phone: b.phone, address: b.address, hours: b.hours, status: b.status })),
    products: products.map((p) => ({ business: p.biz_name, name: p.name, price: p.price, description: p.description, sold_out: !!p.sold_out, hidden: !!p.hidden })),
    notices: notices.map((n) => ({ title: n.title, tag: n.tag, body: n.body, pinned: !!n.pinned, created_at: n.created_at })),
    events: events.map((e) => ({ title: e.title, date: e.event_date, place: e.place, description: e.description })),
  };
  return text(JSON.stringify(dump, null, 2), 200, { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="backup_${assoc.slug}.json"`, "cache-control": "no-store" });
}

export async function adminExportMembers(ctx) {
  const { db, assoc } = ctx;
  const members = await D.listSignerCandidates(db, assoc.id, assoc.kind);
  const lines = [["이름", "이메일", "업체명", "역할"], ...members.map((m) => [m.name, m.email, m.business_name || "", m.role])];
  const csv = "﻿" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return text(csv, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="members_${assoc.slug}.csv"`, "cache-control": "no-store" });
}

// 미납 명단, 임원이 실제로 하는 일은 이 명단을 들고 전화를 도는 것이다.
// 화면에서 세는 것만으로는 그 일을 못 한다.
export async function adminExportUnpaid(ctx) {
  const { db, assoc, query } = ctx;
  const period = /^\d{4}-\d{2}$/.test(query.get("period") || "") ? query.get("period") : D.kstToday().slice(0, 7);
  const rows = await D.unpaidMembers(db, assoc.id, period);
  const lines = [["가게", "사장님", "연락처"],
    ...rows.map((r) => [r.business_name || "", r.name || "", D.formatPhone(r.phone)])];
  const csv = "\ufeff" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return text(csv, 200, { "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="unpaid_${assoc.slug}_${period}.csv"`, "cache-control": "no-store" });
}

// 들어온 간편동의 명단. 화면에도 표로 보이지만, 총무가 실제로 하는 일은 이걸 엑셀로 열어
// 전화를 돌리며 표시하는 것이다. 동의 시각과 문구 지문을 함께 내보낸다, 나중에
// "언제 무엇에 동의했나" 를 묻는 사람에게 이 파일 하나로 답할 수 있어야 한다.
export async function adminExportConsents(ctx) {
  const { db, assoc } = ctx;
  const rows = await D.listConsents(db, assoc.id, { limit: 5000 });
  const label = { new: "확인 전", approved: "점포 등록됨", rejected: "반려" };
  const lines = [["동의서", "가게", "사장님", "연락처", "이메일", "주소", "업종", "동의 시각", "상태", "문구 지문"],
    ...rows.map((r) => [r.form_title || "", r.biz_name, r.name, D.formatPhone(r.phone), r.email || "",
      r.address || "", r.category || "", kstStamp(r.created_at), label[r.status] || r.status,
      String(r.body_hash || "").slice(0, 16)])];
  const csv = "﻿" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return text(csv, 200, { "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="consents_${assoc.slug}.csv"`, "cache-control": "no-store" });
}

// 동의서 QR, 가게 문에 붙이거나 총회 자료에 넣는 종이 한 장.
// 단톡방에 안 들어오신 사장님이 실제로 있고, 그분들께 닿는 길은 종이뿐이다.
export async function adminConsentQr(ctx) {
  const { db, assoc, base, params, csrf, user } = ctx;
  const f = await D.getConsentForm(db, Number(params.id), assoc.id);
  if (!f) return notFoundResponse(ctx);
  const url = `${consentOrigin(ctx)}${base}/consent/${f.token}`;
  const body = `<section class="section page-top"><div class="container narrow">
    <a href="${base}/admin#p-consent" class="back-link">← 관리 화면</a>
    <div class="qr-sheet">
      <h1 class="qr-sheet-title">${esc(assoc.name)}</h1>
      <p class="qr-sheet-sub">${esc(f.title)}</p>
      <div id="qrWidget" class="qr-widget" data-url="${esc(url)}" data-name="${esc(f.title)}">
        <div class="qr-img" aria-label="동의서 QR 코드"></div>
        <div class="qr-actions no-print">
          <button type="button" class="btn btn-primary btn-sm" data-qr-png>PNG 저장 (인쇄용)</button>
          <button type="button" class="btn btn-ghost btn-sm" data-qr-copy>링크 복사</button>
        </div>
      </div>
      <p class="qr-sheet-note">휴대폰 카메라로 비추시면 동의서가 열립니다.<br />
        상호·성함·연락처를 적고 서명하시면 끝납니다, 가입이나 비밀번호는 필요 없습니다.</p>
      ${assoc.phone ? `<p class="qr-sheet-call">문의 ${esc(assoc.phone)}</p>` : ""}
    </div>
    <p class="panel-hint no-print">이 화면을 그대로 인쇄하시거나, [PNG 저장] 으로 그림만 받아
      안내문에 붙이셔도 됩니다.</p>
  </div></section>`;
  return html(layout({ title: `${f.title} QR`, assoc, base, user, body, csrf, noIndex: true,
    scripts: `<script src="${assetUrl("/js/qr.js")}" defer></script><script src="${assetUrl("/js/qr-widget.js")}" defer></script>` }));
}

// 행사 참가자 명단, 자리·다과·상품권을 이 명단으로 준비한다.
// 화면의 표로도 보이지만, 총무가 실제로 하는 일은 이걸 엑셀로 열어 표시해 가며 부르는 것이다.
export async function adminExportRsvps(ctx) {
  const { db, assoc, params } = ctx;
  const e = await D.getEvent(db, Number(params.id) || 0);
  if (!e || e.association_id !== assoc.id) return notFoundResponse(ctx);
  const rsvps = await D.listRsvps(db, e.id);
  const lines = [["가게", "사장님", "연락처", "신청일시"],
    ...rsvps.map((r) => [r.biz_name || "", r.user_name || "", D.formatPhone(r.phone), kstStamp(r.created_at)])];
  const csv = "﻿" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n");
  // 파일 이름에 행사명을 넣지 않는다, 한글 파일명은 브라우저마다 처리가 갈려 깨진다.
  return text(csv, 200, { "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="rsvps_${assoc.slug}_${String(e.event_date || "").slice(0, 10)}.csv"`,
    "cache-control": "no-store" });
}

// ================= 전자서명 =================
export async function signList(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  const todo = await D.listDocumentsToSign(db, assoc.id, user.id, user.role);
  const all = await D.listDocuments(db, assoc.id);
  const signedFlags = await Promise.all(all.map((d) => D.hasSigned(db, d.id, user.id)));
  const todoRows = todo.length ? todo.map((d) => `<li><a href="${base}/sign/${d.id}"><span class="notice-tag tag-important">서명 필요</span>
    <span class="notice-title">${esc(d.title)}${d.ordered ? ' <span class="badge badge-info">순차</span>' : ""}${d.due_date ? ` <span class="badge badge-wait">~${esc(d.due_date)}</span>` : ""}</span><time>${esc(kstDate(d.created_at, "."))}</time></a></li>`).join("") : `<li class="empty">서명하실 문서가 없습니다. 계약서를 받으시면 카카오톡·문자로 링크가 옵니다.</li>`;
  const doneRows = all.filter((_, i) => signedFlags[i]).map((d) => `<li><span class="notice-tag badge-ok">서명 완료</span><span class="notice-title">${esc(d.title)}</span></li>`).join("") || `<li class="empty">아직 서명하신 계약이 없습니다.</li>`;
  const body = `<section class="section page-top"><div class="container narrow">
    <a href="${assoc.kind === "esign" ? base + "/" : base + "/dashboard"}" class="back-link">← ${assoc.kind === "esign" ? "홈" : "내 업체"}</a>
    <div class="section-head" style="text-align:left"><h1 class="section-title">전자서명</h1></div>${flashOf(query)}
    <h2 class="biz-section-title">서명 대기 (${todo.length})</h2><ul class="notice-list">${todoRows}</ul>
    <h2 class="biz-section-title" style="margin-top:32px">서명 완료</h2><ul class="notice-list">${doneRows}</ul></div></section>`;
  return html(layout({ title: "전자서명", assoc, base, user, body, csrf }));
}
export async function signForm(ctx) {
  const { db, assoc, base, user, params, query, csrf } = ctx;
  const d = await D.getDocument(db, Number(params.id));
  if (!d || d.association_id !== assoc.id) return notFoundResponse(ctx);
  if (await D.hasSigned(db, d.id, user.id)) return back(base + "/sign", "이미 서명한 문서입니다.");
  if (d.closed) return back(base + "/sign", "마감된 문서입니다.", true);
  if (D.isPastDue(d)) return back(base + "/sign", "서명 기한이 지난 문서입니다.", true);
  if (!(await D.canReceiveSign(db, d.id, user.id, user.role))) return back(base + "/sign", "이 문서의 서명 대상이 아닙니다.", true);
  const meta = `${d.ordered ? '<span class="badge badge-info">순차 서명</span>' : ""}${d.due_date ? `<span class="badge badge-wait">기한 ${esc(d.due_date)}</span>` : ""}`;
  if (!(await D.canSignNow(db, d, user.id))) {
    const wb = `<section class="section page-top"><div class="container narrow"><a href="${base}/sign" class="back-link">← 서명 목록</a>
      <h1 class="article-title">${esc(d.title)}</h1><p>${meta}</p><div class="doc-body">${docBody(d.body)}</div>
      <div class="flash flash-warn">순차 서명 문서입니다. 앞 순번의 서명이 완료되면 서명하실 수 있습니다.</div></div></section>`;
    return html(layout({ title: d.title, assoc, base, user, body: wb, csrf }));
  }
  // 본인확인(OTP), 켜져 있으면 인증 전에는 서명 폼을 내주지 않는다
  const needOtp = await otpRequired(db);
  const otpDone = needOtp ? await D.otpVerifiedRecently(db, d.id, user.id) : true;
  const hasPhone = D.isValidPhone(user.phone || "");
  const otpBlock = !needOtp || otpDone ? "" : `<section class="panel panel-accent otp-gate">
      <h2 class="panel-title">휴대폰 본인확인</h2>
      ${hasPhone
        ? `<p class="panel-hint">본인 확인을 위해 <b>${esc(D.maskPhone(user.phone))}</b> 으로 인증번호를 보냅니다. 확인 후 서명할 수 있습니다.</p>
           <div class="form-two">
             <form method="post" action="${base}/sign/${d.id}/otp" class="stack-form compact"><button class="btn btn-ghost btn-sm">인증번호 받기</button></form>
             <form method="post" action="${base}/sign/${d.id}/otp/verify" class="stack-form compact">
               <label>인증번호 6자리<input type="text" name="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="one-time-code" /></label>
               <button class="btn btn-primary btn-sm">확인</button></form></div>`
        : `<div class="flash flash-warn">본인확인용 휴대폰이 등록되어 있지 않습니다. <a href="/account">계정 설정</a>에서 번호를 등록한 뒤 다시 시도해 주세요.</div>`}
    </section>`;
  // 열람 기록, "못 봤다"는 항변을 막는 증거. 연타로 기록이 폭주하지 않게 10분에 한 번만 남긴다.
  await D.logDocEvent(db, { documentId: d.id, userId: user.id, actorName: user.name, kind: "viewed",
    ip: ctx.ip || "", userAgent: ctx.request.headers.get("user-agent") || "", dedupeMin: 10 });
  // 지면에 배치된 필드가 있으면 "계약서 위에서 직접 채우는" 방식으로, 없으면 종래의 단일 서명란으로.
  const scans = await D.listDocPages(db, d.id);   // 올린 양식이면 이 그림들이 지면이다
  const fields = await D.listFieldsWithValues(db, d.id);
  const docVer = await docVersion(d, fields);
  const reqs = fields.length ? await D.listRequestStatus(db, d.id) : [];
  const extNames2 = fields.length ? await D.listExternalSigners(db, d.id) : [];
  const nameOf = (ref) => { if (ref < 0) { const e = extNames2.find((x) => x.id === -ref); return e ? e.name : ""; }
    const u = reqs.find((r) => r.id === ref); return u ? u.name : ""; };
  const myFields = fields.filter((f) => !f.value && !f.image && (f.assignee === user.id || f.assignee === 0));
  const hasSignField = myFields.some((f) => f.kind === "sign");
  const docView = fields.length
    ? `<div class="paper-wrap">${renderPaper(d.body, { scans, mediaUrl, mode: otpDone ? "fill" : "view", fieldsFor: fieldsRenderer(fields, { mode: otpDone ? "fill" : "view", myId: user.id, nameOf }) })}</div>`
    : `<div class="doc-body">${docBody(d.body)}</div>`;
  const fillBar = fields.length && otpDone ? `<div class="field-progress" id="fieldProgress"></div>
    <button type="button" class="btn btn-ghost btn-sm field-jump" id="fieldJump" hidden>다음 항목으로 이동 ↓</button>` : "";
  const padBlock = hasSignField ? "" : `<label>서명<div class="sign-pad-wrap"><canvas id="signPad" class="sign-pad" width="600" height="200"></canvas><button type="button" class="btn btn-ghost btn-xs sign-clear" id="signClear">지우기</button></div></label>`;
  const dialog = fields.length && otpDone ? `<div class="fd-back" id="fieldDialog" hidden><div class="fd-box">
      <h3 class="fd-title" id="fdTitle"></h3><div id="fdBody"></div>
      <div class="fd-actions"><button type="button" class="btn btn-ghost btn-sm" id="fdCancel">취소</button>
        <button type="button" class="btn btn-primary btn-sm" id="fdOk">확인</button></div></div></div>` : "";
  const body = `<section class="section page-top"><div class="container${fields.length ? "" : " narrow"}"><a href="${base}/sign" class="back-link">← 서명 목록</a>
    <h1 class="article-title">${esc(d.title)}</h1>${meta ? `<p>${meta}</p>` : ""}
    ${flashOf(query)}
    ${otpBlock}
    ${fillBar}
    ${fields.length ? plainRead(d.body) : ""}
    ${docView}
    ${d.attachment ? `<p class="doc-attach">계약서 원문: <a href="${esc(mediaUrl(d.attachment))}" target="_blank" rel="noopener">${esc(d.attachment_name || "계약서.pdf")}</a> <small>, 이 파일의 내용도 해시에 포함되어 봉인됩니다</small></p>` : ""}
    <details class="doc-hash"><summary>문서 지문 <code>${esc(String(d.content_hash).slice(0, 8))}…${esc(String(d.content_hash).slice(-8))}</code></summary>
      <p>이 계약서 내용으로 계산한 값입니다. 글자 하나만 바뀌어도 값이 달라지므로, 나중에 문서가 바뀌지 않았는지 이 값으로 확인할 수 있습니다.</p>
      <code>${esc(d.content_hash)}</code></details>
    ${otpDone ? `${needOtp ? '<p class="otp-ok">휴대폰 본인확인 완료, 이 서명에는 본인확인 기록이 함께 남습니다.</p>' : ""}
    <form method="post" action="${base}/sign/${d.id}" class="stack-form sign-form" id="signForm" enctype="multipart/form-data">
      ${padBlock}
      <input type="hidden" name="signature" id="signatureData" />
      <input type="hidden" name="fields" id="fieldValues" />
      ${fileInputs(myFields)}
      <label>서명자 성명<input type="text" name="signer_name" id="signerName" value="${esc(user.name)}" required autocomplete="name" /></label>
      <label class="check check-tap"><input type="checkbox" name="consent" value="1" required id="signConsent" /><input type="hidden" name="doc_version" value="${docVer}" /> 위 내용을 확인했으며 본인이 전자서명하는 데 동의합니다.</label>
      <button class="btn btn-primary btn-block" id="signSubmit">전자서명 제출</button>
      <p class="sign-why" id="signWhy">위 <b>동의</b>에 체크하면 제출할 수 있습니다.</p></form>` : ""}
    ${dialog}
    <p class="auth-note">서명 시 서명자·시각·IP·기기·문서해시가 기록되고 Ed25519 디지털 서명으로 봉인됩니다.</p>
    <details class="decline-box"><summary>이 문서에 동의할 수 없습니다 (거절)</summary>
      <form method="post" action="${base}/sign/${d.id}/decline" class="stack-form compact" data-confirm="거절하면 이 문서는 서명 목록에서 사라집니다. 계속할까요?">
        <label>거절 사유<textarea name="reason" rows="3" required maxlength="300" placeholder="예: 3조 임대료 조항에 동의하기 어렵습니다"></textarea></label>
        <button class="btn btn-ghost btn-sm">서명 거절</button></form>
      <p class="panel-hint">사유는 상인회 관리자에게 그대로 전달됩니다.</p></details></div></section>`;
  const scripts = `<script src="${assetUrl("/js/sign.js")}" defer></script>` +
    (fields.length ? `<script src="${assetUrl("/js/paper.js")}" defer></script>` : "");
  return html(layout({ title: `서명: ${d.title}`, assoc, base, user, body, csrf, scripts }));
}

export async function adminDocuments(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  // 담당자(STAFF)는 /admin·/admin/api 가 403 이다, 못 가는 곳으로 가는 링크를 그리면 안 된다
  const canAdmin = user.role === "ADMIN" || user.role === "SUPERADMIN";
  const today = D.kstToday();   // UTC 로 세면 한국 0~9시에 '오늘까지' 가 '1일 남음' 으로 보인다

  // ---- 목록: 찾을 수 있어야 목록이다 ----
  // 계약이 쌓이면 날짜순 한 덩어리로는 아무것도 못 한다. 상태 칩 · 검색 · 쪽 나눔.
  const q = cap((query.get("q") || "").trim(), 60);
  const stat = D.DOC_STATUSES.includes(query.get("stat") || "") ? query.get("stat") : "";
  const page = Math.max(1, Number(query.get("p") || 1) | 0);
  const PER = 20;
  // 서로 기다릴 필요 없는 다섯 가지를 처음부터 한꺼번에 묻는다(차례로 물으면 DB 왕복 5번)
  const early = (p) => { p.catch(() => {}); return p; };
  const membersP = early(D.listSignerCandidates(db, assoc.id, assoc.kind));
  const draftsP = early(D.listDrafts(db, assoc.id, { assoc, user }));
  const tplsP = early(D.listTemplates(db, assoc.id));
  const [counts, docs] = await Promise.all([D.documentCounts(db, assoc.id, q, { assoc, user }),
    D.listDocumentsPage(db, assoc.id, { q, status: stat, limit: PER, offset: (page - 1) * PER, assoc, user })]);
  const shown = stat ? counts[stat] : counts.all;
  const pages = Math.max(1, Math.ceil(shown / PER));
  const qs = (over = {}) => {
    const v = { q, stat, p: page, ...over };
    const u = new URLSearchParams();
    if (v.q) u.set("q", v.q);
    if (v.stat) u.set("stat", v.stat);
    if (v.p && v.p > 1) u.set("p", String(v.p));
    const t = u.toString();
    return `${base}/admin/documents${t ? "?" + t : ""}`;
  };
  const chip = (key, label, n) => `<a class="doc-chip${stat === key ? " on" : ""}${n && (key === "overdue" || key === "declined") ? " is-alert" : ""}" href="${qs({ stat: key, p: 1 })}">${esc(label)} <b>${n}</b></a>`;
  const chips = `<div class="doc-chips">${chip("", "전체", counts.all)}${D.DOC_STATUSES.map((k) => chip(k, D.DOC_STATUS_LABEL[k], counts[k])).join("")}</div>`;

  // '전체 회원' 으로 보낸 계약은 서명 요청 줄을 만들지 않는다, 그래서 목록에서 늘
  // "전체, " 로 나왔다. 몇 명 앞으로 간 것인지는 지금 회원 수가 답이므로 미리 세어 둔다.
  const members = await membersP;
  const memberCount = members.length;
  // 받는 사람 한 줄. 이름이 많으면 앞 셋만 쓰고 "외 N명" 으로 접는다,
// 스무 명을 다 늘어놓으면 카드가 이름표가 되어 정작 제목이 안 읽힌다.
// 아무도 지정하지 않은 계약은 '전체 회원' 이다: 그때는 몇 명 앞으로 열려 있는지를 말한다.
function signerLine(d, memberCount) {
  const names = [d.signer_names, d.ext_names].filter(Boolean).join(", ").split(", ").map((x) => x.trim()).filter(Boolean);
  if (!names.length) return `<span class="tk-who-all">전체 회원</span>${memberCount ? ` <span class="tk-who-n">${memberCount}명</span>` : ""}`;
  const head = names.slice(0, 3).map(esc).join(" · ");
  return head + (names.length > 3 ? ` <span class="tk-who-n">외 ${names.length - 3}명</span>` : "");
}
// 계약 한 건 = 티켓 카드 한 장 (디자인 시스템 v3 · 레퍼런스 '나의 티켓').
  // 머리띠에 기한과 '며칠 남음', 이름표 줄에 제목과 서명자 수, 큰 숫자 두 개로 서명 진행.
  // 표를 버린 이유: 휴대폰에서 다섯 칸 표는 가로로 넘치고, 관리자는 대부분 휴대폰으로 확인한다.
  const rows = docs.length ? `<div class="tk-list">${docs.map((d) => {
    const when = d.due_date || String(d.created_at || "").slice(0, 10);
    const right = d.status === "done" ? "체결 완료" : d.status === "closed" ? "마감"
      : d.status === "declined" ? "반려 있음"
      : d.due_date ? daysLeftText(d.due_date, today) : "진행 중";
    const tone = d.status === "overdue" || d.status === "declined" ? " is-alert" : d.status === "done" ? " is-done" : "";
    return `<article class="tk-card${tone}">
      <div class="tk-band"><span>${esc(ymdDow(when))}${d.due_date ? "" : " 보냄"}</span><b>${esc(right)}</b></div>
      <div class="tk-body">
        <div class="tk-row"><span>${esc(d.title)}${d.ordered ? " · 순차" : ""}</span><small>${d.author_name ? `${esc(d.author_name)} 보냄` : ""}</small></div>
        <p class="tk-who"><span class="tk-who-k">받는 사람</span>${signerLine(d, memberCount)}</p>
        <div class="tk-route">
          <div class="tk-pt"><small>서명함</small><b>${d.signed}</b></div>
          <div class="tk-arrow" aria-hidden="true"><svg viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h20"/><path d="M17 2l5 5-5 5"/></svg></div>
          <div class="tk-pt"><small>전체</small><b>${d.total || memberCount || "-"}</b></div>
        </div>
      </div>
      <div class="tk-actions"><a class="btn btn-outline" href="${base}/admin/documents/${d.id}">계약서 확인</a></div>
    </article>`;
  }).join("")}</div>`
    : `<div class="tk-empty">${q || stat ? "찾는 계약이 없습니다." : "아직 보낸 계약이 없습니다."}</div>`;
  const pager = pages > 1 ? `<div class="doc-pager">
    ${page > 1 ? `<a class="btn btn-ghost btn-sm" href="${qs({ p: page - 1 })}">← 이전</a>` : ""}
    <span>${page} / ${pages}</span>
    ${page < pages ? `<a class="btn btn-ghost btn-sm" href="${qs({ p: page + 1 })}">다음 →</a>` : ""}</div>` : "";

  const checks = members.length ? members.map((m) => `<label class="check member-check"><input type="checkbox" name="members" value="${m.id}" /> ${esc(m.name)} <small>${esc(m.email)}</small></label>`).join("") : `<p class="empty">회원이 없습니다.</p>`;
  // 작성 중(초안), 아직 계약이 아니다. 보내는 순간 비로소 계약이 된다.
  const drafts = await draftsP;
  const draftRows = drafts.length ? `<ul class="queue-list">${drafts.map((d) => `<li class="queue-item">
      <a class="q-main" href="${base}/admin/documents/write?doc=${d.id}"><b>${esc(d.title)}</b>
        <span>작성 중 · ${d.body ? `${String(d.body).length.toLocaleString()}자` : "아직 비어 있음"}</span></a>
      <a class="q-go" href="${base}/admin/documents/write?doc=${d.id}">이어 쓰기 <span aria-hidden="true">→</span></a></li>`).join("")}</ul>` : "";
  const myTpls = (await tplsP).filter((t) => t.association_id === assoc.id).map(normalizeTemplate);
  const card = (t) => `<a class="tpl-card" href="${base}/admin/documents/new?tpl=${encodeURIComponent(t.id)}">
    <span class="tpl-title">${esc(t.title)}</span>
    <span class="tpl-sum">${esc(t.summary || `${t.vars.length}개 빈칸`)}</span>
    <span class="tpl-meta">${t.vars.length ? `빈칸 ${t.vars.length}` : "빈칸 없음"} · 자리 ${t.fields.length}개${t.ordered ? " · 순차" : ""}</span></a>`;
  const tplCards = builtinsFor(assoc.kind).map(normalizeTemplate).map(card).join("");
  const myCards = myTpls.map(card).join("");
  // 관리자는 콘솔에서 이 화면으로 건너온다, 왼쪽 차림표가 사라지면 길이 끊긴다.
  // 담당자(STAFF)는 /admin 에 못 들어가므로 차림표를 주면 눌러도 403 이다. 그분들께는 지금 그대로.
  const inner = `    <section class="panel panel-accent"><h2 class="panel-title">서식으로 만들기</h2>
      <p class="panel-hint">표준 서식을 고르면 본문과 <b>서명·도장 자리까지</b> 그대로 들어옵니다. 빈칸만 채우면 끝입니다.</p>
      <div class="tpl-grid">${tplCards}</div>
      ${myTpls.length ? `<div class="form-divider">${assoc.kind === "esign" ? "우리 서식" : "우리 상인회 서식"}</div><div class="tpl-grid">${myCards}</div>` : ""}
    </section>
    <section class="panel panel-accent"><div class="panel-head"><h2 class="panel-title">계약서 쓰기</h2>
      <a class="btn btn-primary btn-sm" href="${base}/admin/documents/write">새로 쓰기</a></div>
      <p class="panel-hint">조·항·호를 버튼으로 넣고 오른쪽에서 <b>실제 지면</b>을 보며 씁니다.
        쓰다 말면 <b>임시저장</b>해 두고 다음에 이어 쓰면 됩니다, 보내기 전에는 서명 요청도 과금도 없습니다.</p>
      ${draftRows}</section>
    <details class="panel" id="pdfPanel"><summary class="panel-title">받은 PDF 양식으로 만들기<span class="panel-sub">상대방이 보낸 PDF 를 옮겨 적지 않고 그대로 쓰고, 그 위에 서명 자리만 놓습니다</span><span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
      <p class="panel-hint">상대방이 보낸 <b>표준근로계약서·정부 서식·회사 양식</b>을 옮겨 적지 않고 그대로 씁니다.
        PDF 를 고르면 이 화면에서 쪽마다 지면으로 만들고, 그 위에 서명·도장 자리를 놓습니다.
        <b>계약 원문은 올리신 PDF 그대로</b>이며, 그 파일의 해시가 봉인에 들어갑니다.</p>
      <form method="post" action="${base}/admin/documents" class="stack-form" enctype="multipart/form-data">
        <div id="pdfForm">
          <label class="mini-label">PDF 양식 <small>(10MB · 30쪽 이하)</small>
            <input type="file" id="pdfPick" accept="application/pdf" /></label>
          <input type="hidden" name="scan_pages" id="pdfPages" value="" />
          <p class="pdf-status" id="pdfStatus">PDF 를 고르면 여기서 지면으로 만듭니다. 파일은 고르기 전까지 어디에도 올라가지 않습니다.</p>
          <div class="pdf-preview" id="pdfPreview"></div>
        </div>
        <label>제목<input type="text" name="title" required placeholder="예: 2026년 표준근로계약서" autocomplete="off" /></label>
        <div class="form-two"><label>서명 기한 (선택)<input type="date" name="due_date" /></label><label class="check check-inline"><input type="checkbox" name="ordered" value="1" /> 순차 서명</label></div>
        <div class="form-divider">서명 대상</div>
        <label class="check"><input type="radio" name="target" value="all" checked /> 전체 회원</label>
        <label class="check"><input type="radio" name="target" value="select" /> 특정 회원</label>
        <div class="member-picker">${checks}</div>
        <p class="panel-hint">만든 뒤 <b>서명 자리 배치</b> 화면에서 서명·도장 자리를 놓습니다. 놓기 전에는 아무도 서명할 수 없습니다.</p>
        <button class="btn btn-primary" id="pdfSubmit" disabled>이 양식으로 계약서 만들기</button></form></details>
    <details class="panel"><summary class="panel-title">직접 입력해서 만들기<span class="panel-sub">본문을 붙여넣거나 직접 씁니다, 제N조·①·1. 로 시작하는 줄은 자동으로 조판됩니다</span><span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
      <p class="panel-hint">본문을 붙여넣거나 직접 씁니다. <b>제N조</b>·<b>①</b>·<b>1.</b> 로 시작하는 줄은 계약서 조판으로 자동 정리되고,
        그 규칙을 안 따르는 글은 그대로 문단으로 나옵니다.</p>
      <form method="post" action="${base}/admin/documents" class="stack-form" enctype="multipart/form-data">
        <label>제목<input type="text" name="title" required placeholder="예: 2026 가입 동의서" /></label>
        <label>본문<textarea name="body" rows="8" required></textarea></label>
        <label class="mini-label">계약서 PDF 첨부 <small>(선택 · 10MB 이하 · 첨부 내용도 해시에 포함되어 봉인됩니다)</small><input type="file" name="attachment" accept="application/pdf" /></label>
        <div class="form-two"><label>서명 기한 (선택)<input type="date" name="due_date" /></label><label class="check check-inline"><input type="checkbox" name="ordered" value="1" /> 순차 서명</label></div>
        <div class="form-divider">서명 대상</div>
        <label class="check"><input type="radio" name="target" value="all" checked /> 전체 회원</label>
        <label class="check"><input type="radio" name="target" value="select" /> 특정 회원</label>
        <div class="member-picker">${checks}</div>
        <p class="panel-hint">순차 서명 시 위 목록 순서대로 서명 요청이 진행됩니다.</p>
        <button class="btn btn-primary">문서 생성 및 서명 요청</button></form></details>
    <section class="panel"><div class="panel-head"><h2 class="panel-title">보낸 계약</h2>
        <form method="get" action="${base}/admin/documents" class="doc-search" role="search">
          ${stat ? `<input type="hidden" name="stat" value="${esc(stat)}" />` : ""}
          <input type="search" name="q" value="${esc(q)}" placeholder="제목 또는 서명자 이름" aria-label="계약 검색" />
          <button class="btn btn-ghost btn-sm">찾기</button>
          ${q ? `<a class="btn btn-ghost btn-sm" href="${qs({ q: "", p: 1 })}">지우기</a>` : ""}
        </form></div>
      ${chips}
      ${rows}
      ${pager}</section>
    ${canAdmin ? `<details class="panel"${assoc.seal_media ? "" : " open"}><summary class="panel-title">우리 직인 ${assoc.seal_media ? "<span class=\"badge badge-ok\">등록됨</span>" : "<span class=\"badge badge-wait\">없음</span>"}<span class="panel-sub">계약마다 서명하는 대신, 도장 자리에 자동으로 찍히는 우리 쪽 표시</span><span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
      <p class="panel-hint">회사는 계약마다 서명하지 않습니다, <b>직인이 이미 찍힌 계약서</b>를 보내고 상대방만 서명합니다.
        여기에 한 번 올려 두면, 도장 자리를 <b>우리 직인</b>으로 지정할 때마다 자동으로 찍힙니다.
        직인은 서명이 아니라 <b>보내는 쪽이 미리 찍는 표시</b>입니다, 상대방의 전자서명과 같은 것으로 취급하지 않습니다.</p>
      ${assoc.seal_media ? `<div class="seal-now"><img src="${esc(mediaUrl(assoc.seal_media))}" alt="등록된 직인" />
        <form method="post" action="${base}/admin/seal/delete" data-confirm="직인을 지울까요? 이미 보낸 계약서의 도장은 그대로 남습니다.">
          <button class="btn btn-ghost btn-sm">직인 지우기</button></form></div>` : ""}
      <form method="post" action="${base}/admin/seal" class="stack-form" enctype="multipart/form-data">
        <label class="mini-label">직인 이미지 <small>(PNG 권장 · 배경이 투명하면 글자를 가리지 않습니다 · 8MB 이하)</small>
          <input type="file" name="seal" accept="image/*" required /></label>
        <button class="btn btn-primary btn-sm">${assoc.seal_media ? "직인 바꾸기" : "직인 등록"}</button></form></details>` : ""}`;
  const body = canAdmin
    ? await consoleShell(ctx, { title: "전자서명 문서", sub: esc(assoc.name),
        actions: `<a href="${base}/admin/templates" class="btn btn-ghost btn-sm">서식 관리</a>`,
        active: "documents", body: inner })
    : `<section class="dash"><div class="container">
        <div class="dash-head"><div><p class="section-eyebrow">전자계약 · ${esc(assoc.name)}</p><h1 class="dash-title">전자서명 문서</h1>
          <p class="dash-sub">담당자 · ${esc(user.name)}</p></div>
          <div class="dash-head-actions"><a href="${base}/admin/templates" class="btn btn-ghost btn-sm">서식 관리</a></div></div>${flashOf(query)}
        ${inner}</div></section>`;
  return html(layout({ title: "전자서명 문서", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/pdf-form.js")}" defer></script>` }));
}
export async function adminDocumentDetail(ctx) {
  const { db, env, assoc, base, user, params, csrf, query } = ctx;
  // 상담 DB 에서 이어진 계약이면 신청자를 외부 서명자 폼에 미리 채운다 (이름·번호를 다시 옮겨 적지 않게)
  const lead = Number(query.get("lead")) ? await D.getLead(db, Number(query.get("lead")), assoc.id) : null;
  const d = await docOf(ctx, params.id);
  if (!d || d.association_id !== assoc.id) return notFoundResponse(ctx);
  const sigs = await D.listSignatures(db, d.id);
  const verds = await Promise.all(sigs.map((sig) => verifySignature(env, sig, d)));
  const rows = sigs.length ? sigs.map((sig, i) => { const v = verds[i]; const badge = v.valid ? '<span class="badge badge-ok">유효</span>' : '<span class="badge badge-no">위변조 의심</span>';
    return `<tr><td>${esc(sig.signer_name)}${sig.signer_kind === "external" ? ' <span class="badge badge-info">외부</span>' : ""}<br /><small>${esc(sig.signer_email)}${sig.signer_org ? ` · ${esc(sig.signer_org)}` : ""}</small></td>
      <td>${sig.signature_image ? `<img src="${esc(mediaUrl(sig.signature_image))}" alt="서명" class="sig-thumb" />` : "-"}</td>
      <td><small>${esc(kstStamp(sig.signed_at))} <span class="tz">KST</span><br />IP ${esc(sig.ip)}</small></td>
      <td>${badge}<br /><a href="/certificate/${esc(sig.verify_code)}" target="_blank"><small>확인서</small></a> · <a href="/verify/${esc(sig.verify_code)}" target="_blank"><small>검증</small></a></td></tr>`; }).join("") : `<tr><td colspan="4" class="empty">아직 서명이 없습니다.</td></tr>`;
  const rc = await D.requestCounts(db, d.id);
  const reqStatus = await D.listRequestStatus(db, d.id);
  const fieldN = await D.countFields(db, d.id);
  const events = await D.listDocEvents(db, d.id);
  const pct = rc.total ? Math.round((rc.signed / rc.total) * 100) : 0;
  const nextTurn = d.ordered ? reqStatus.find((u) => !u.signed && !u.declined_at) : null;
  const exts = await D.listExternalSigners(db, d.id);
  const extToken = query && query.get ? query.get("extlink") : "";
  // 링크는 언제든 다시 꺼내 볼 수 있어야 한다.
  // 예전에는 발급 직후 한 번만 보여 주고 사라져서, 창을 닫으면 같은 사람을 또 등록하는 수밖에 없었다.
  // 토큰은 서명값(HMAC)이라 같은 서명자·같은 문서면 늘 같은 값이 나온다, 다시 계산하면 그만이다.
  const linkOrigin = assoc.custom_domain ? `https://${assoc.custom_domain}` : ORIGIN;
  const extTokens = await Promise.all(exts.map((e) => makeExtToken(env.SESSION_SECRET, e.id, d.id)));
  const canTalk = canAutoSend(env, assoc);
  const otpOn = await otpRequired(db);
  // 카톡·문자에 그대로 붙여 넣을 수 있는 한 통. 모바일은 공유 시트, PC 는 복사된다.
  const shareMsg = (who) => `${who ? who + "님, " : ""}${assoc.name} 「${d.title}」 전자서명 요청입니다.`
    + `${d.due_date ? ` (기한 ${d.due_date})` : ""} 아래 링크에서 내용 확인 후 서명해 주세요.`;
  const linkRow = (url, who) => `<span class="link-row">
      <input type="text" class="invite-url" value="${esc(url)}" readonly data-select-all aria-label="${esc(who || "")} 서명 링크" />
      <button type="button" class="btn btn-xs btn-primary" data-share data-share-url="${esc(url)}"
        data-share-title="${esc(d.title)} 전자서명" data-share-text="${esc(shareMsg(who))}">보내기 · 복사</button></span>`;
  const extRows = exts.length ? exts.map((e, i) => `<li${extToken && extTokens[i] === extToken ? ' class="is-new"' : ""}><span class="req-order">${e.sign_order}</span>
      <span class="req-name">${esc(e.name)}</span> <small>${esc(e.org || "")}${e.email ? ` · ${esc(e.email)}` : ""}${e.phone ? ` · ${esc(D.maskPhone(e.phone))}` : ""}</small>
      <span class="badge badge-info">외부</span>
      ${e.signed ? '<span class="badge badge-ok">완료</span>' : e.declined_at ? `<span class="badge badge-no">거절</span><br /><small class="decline-why">사유: ${esc(e.decline_reason || "")}</small>`
        : `<span class="badge badge-wait">${e.opened_at ? "열람함 · 미서명" : "미열람"}</span>`}
      ${e.signed ? "" : `<form method="post" action="${base}/admin/documents/${d.id}/external/${e.id}/delete" class="inline-form" data-confirm="${esc(e.name)}님을 서명자에서 빼시겠습니까?"><button class="btn btn-xs btn-ghost">삭제</button></form>`}
      ${e.signed || e.declined_at ? "" : linkRow(`${linkOrigin}/esign/${extTokens[i]}`, e.name)}
    </li>`).join("") : "";
  const extPanel = `<section class="panel"><h2 class="panel-title">외부 서명자 <span class="badge badge-muted">${exts.length}</span></h2>
    <p class="panel-hint">회원이 아닌 계약 상대방(임차인·거래처 등)에게 <b>가입 없이 서명할 수 있는 링크</b>를 보냅니다.
      링크는 위조할 수 없는 서명값이 붙어 있어 다른 사람이 열 수 없습니다.
      ${canTalk ? "연락처를 넣으면 알림톡으로 자동 발송되고, 아래 링크로 직접 보내셔도 됩니다."
        : "<b>지금은 자동 발송이 꺼져 있습니다, 아래 링크를 복사해 카톡·문자로 직접 보내세요.</b> 링크만으로 서명까지 다 됩니다."}</p>
    ${extRows ? `<ul class="req-list">${extRows}</ul>` : ""}
    ${d.closed ? "" : `<form method="post" action="${base}/admin/documents/${d.id}/external" class="stack-form compact">
      <div class="form-two"><label>이름<input type="text" name="name" required maxlength="60" placeholder="예: 홍길동" value="${esc(lead ? lead.name : "")}" autocomplete="name" /></label>
        <label>소속·상호 (선택)<input type="text" name="org" maxlength="80" placeholder="예: ○○상사" autocomplete="organization" /></label></div>
      <div class="form-two"><label>이메일 ${otpOn ? "" : "<small>(선택)</small>"}<input type="email" name="email" maxlength="120" placeholder="link@example.com" value="${esc(lead ? lead.email : "")}" autocomplete="email" /></label>
        <label>휴대폰 ${otpOn ? "" : "<small>(선택)</small>"}<input type="tel" name="phone" maxlength="13" inputmode="numeric" placeholder="010-1234-5678" value="${esc(lead ? lead.phone : "")}" autocomplete="tel" /></label></div>
      <p class="panel-hint">${otpOn
        ? "본인확인(휴대폰 인증)이 켜져 있어 <b>연락처가 반드시 필요합니다</b>, 그 번호로 인증번호가 갑니다."
        : "연락처는 <b>비워 두셔도 됩니다.</b> 넣으면 알림톡으로 자동 발송되고, 비우면 발급된 링크를 직접 전달하시면 됩니다."}</p>
      <button class="btn btn-primary btn-sm">서명 링크 발급</button></form>`}</section>`;
  const reqPanel = rc.total ? `<section class="panel"><h2 class="panel-title">서명 현황 <span class="badge ${rc.signed === rc.total ? "badge-ok" : "badge-wait"}">${rc.signed}/${rc.total} (${pct}%)</span>${d.ordered ? ' <span class="badge badge-info">순차</span>' : ""}</h2>
    <div class="progress"><span style="width:${pct}%"></span></div>
    <ul class="req-list">${reqStatus.map((u) => `<li>${d.ordered ? `<span class="req-order">${u.sign_order}</span>` : ""}<span class="req-name">${esc(u.name)}</span> <small>${esc(u.email)}</small> ${u.signed ? '<span class="badge badge-ok">완료</span>' : u.declined_at ? `<span class="badge badge-no">거절</span><br /><small class="decline-why">사유: ${esc(u.decline_reason || "")}</small>` : (d.ordered ? (nextTurn && nextTurn.id === u.id ? '<span class="badge badge-wait">서명 차례</span>' : '<span class="badge badge-muted">대기</span>') : '<span class="badge badge-wait">미서명</span>')}</li>`).join("")}</ul>
    ${d.ordered && nextTurn ? `<p class="panel-hint">현재 <b>${esc(nextTurn.name)}</b>님 차례입니다.</p>` : ""}
    ${rc.signed === rc.total ? "" : `<div class="form-divider">회원에게 보낼 링크</div>
      <p class="panel-hint">회원(가입한 사람)은 이 주소에서 서명합니다, <b>로그인이 필요합니다.</b>
        ${canTalk ? "" : "지금은 자동 발송이 꺼져 있으니 이 링크를 카톡·문자로 직접 보내 주세요."}</p>
      ${linkRow(`${linkOrigin}${base}/sign/${d.id}`, "")}`}</section>` : `<section class="panel"><p class="panel-hint">전체 공개 문서(누구나 서명 가능).</p></section>`;
  const body = await consoleShell(ctx, { title: d.title, active: "documents",
    titleHtml: `${esc(d.title)} ${d.closed ? '<span class="badge badge-no">마감</span>' : ""}${d.ordered ? ' <span class="badge badge-info">순차</span>' : ""}${d.due_date ? `<span class="badge ${D.isPastDue(d) ? "badge-no" : "badge-wait"}">기한 ${esc(d.due_date)}</span>` : ""}`,
    sub: `<a href="${base}/admin/documents">← 문서 목록</a> · 서명 ${sigs.length}명`,
    actions: `
        ${d.closed || !canTalk ? "" : `<form method="post" action="${base}/admin/documents/${d.id}/remind" class="inline-form" data-confirm="미서명자에게 알림톡으로 리마인더를 보낼까요? (잔액이 차감됩니다)"><button class="btn btn-primary btn-sm">미서명자 재알림</button></form>`}
        ${d.closed || (rc.total > 0 && rc.signed === rc.total) ? "" : `<form method="post" action="${base}/admin/documents/${d.id}/close" class="inline-form" data-confirm="마감할까요? 남은 사람은 더 이상 서명할 수 없습니다."><button class="btn btn-ghost btn-sm">마감</button></form>`}
        <a href="${base}/documents/${d.id}/paper" class="btn btn-ghost btn-sm">완성본 보기</a>
        <a href="${base}/documents/${d.id}/evidence" class="btn btn-ghost btn-sm">증적 패키지</a>
        <a href="${base}/admin/documents/${d.id}/fields" class="btn btn-ghost btn-sm">필드 배치${fieldN ? ` (${fieldN})` : ""}</a>
        <button type="button" class="btn btn-ghost btn-sm" data-print>인쇄 · PDF</button>`,
    body: `
    ${reqPanel}
    ${extPanel}
    ${sigs.length || d.closed ? "" : `<details class="panel"><summary class="panel-title">문서 수정 <small>(아직 아무도 서명하지 않았습니다)</small></summary>
      <p class="panel-hint">서명이 시작되면 잠깁니다. 본문을 고치면 문서 해시가 다시 계산되고, 쪽수가 줄면 마지막 쪽 밖의 필드를 끌어옵니다.</p>
      <form method="post" action="${base}/admin/documents/${d.id}/edit" class="stack-form">
        <label>제목<input type="text" name="title" value="${esc(d.title)}" required maxlength="200" /></label>
        <label>본문<textarea name="body" rows="12" required>${esc(d.body)}</textarea></label>
        <div class="form-two"><label>서명 기한<input type="date" name="due_date" value="${esc(d.due_date || "")}" /></label>
          <label class="check check-inline"><input type="checkbox" name="ordered" value="1"${d.ordered ? " checked" : ""} /> 순차 서명</label></div>
        <button class="btn btn-primary btn-sm">수정 저장</button></form></details>`}
    <section class="panel"><h2 class="panel-title">문서 본문</h2><div class="doc-body">${docBody(d.body)}</div>
      ${d.attachment ? `<p class="doc-attach"><a href="${esc(mediaUrl(d.attachment))}" target="_blank" rel="noopener">${esc(d.attachment_name || "계약서.pdf")}</a></p>` : ""}
      <p class="doc-hash">해시: <code>${esc(d.content_hash)}</code></p></section>
    <section class="panel"><h2 class="panel-title">서명 내역</h2><div class="table-scroll"><table class="admin-table">
      <thead><tr><th>서명자</th><th>서명</th><th>일시·IP</th><th>검증</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="panel"><h2 class="panel-title">감사 추적 <span class="badge badge-muted">${events.length}건</span></h2>
      <p class="panel-hint">누가 언제 열람하고 인증하고 서명했는지의 기록입니다. "받은 적 없다·읽은 적 없다"는 항변에 대한 증거이며, 증적 패키지에 함께 담깁니다.</p>
      <ul class="audit-list">${events.length ? events.slice(-40).reverse().map((e) => `<li><span class="audit-action">${esc(DOC_EVENT_LABEL[e.kind] || e.kind)}</span>
        <span class="audit-detail">${esc(e.actor_name || "")}${e.detail ? `, ${esc(e.detail)}` : ""}</span>
        <span class="audit-meta">${esc(kstStamp(e.created_at, { year: false }))}${e.ip ? ` · ${esc(e.ip)}` : ""}</span></li>`).join("") : `<li class="empty">아직 기록이 없습니다.</li>`}</ul></section>` });
  // share.js 가 없으면 '보내기 · 복사' 버튼이 눌러도 아무 일도 안 하는 죽은 버튼이 된다.
  return html(layout({ title: d.title, assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/share.js")}" defer></script>` }));
}

// 서식에서 문서 만들기, 빈칸({{변수}})과 당사자만 채우면 본문·배치가 완성된다.
export async function adminDocumentNew(ctx) {
  const { db, assoc, base, user, query, csrf, env } = ctx;
  const lead = Number(query.get("lead")) ? await D.getLead(db, Number(query.get("lead")), assoc.id) : null;
  const raw = query.get("tpl") || "";
  // 서식을 고르지 않고 이 주소로 들어온 것은 '없는 페이지' 가 아니라 '아직 안 고른 것' 이다.
  // 404 를 띄우면 주소를 직접 친 사람에게 제품이 고장 난 것처럼 보인다.
  if (!raw) return redirect(`${base}/admin/templates`);
  const src = isLibId(raw) ? await libById(env, ctx.url && ctx.url.origin, raw)
    : isBuiltinId(raw) ? builtinById(raw) : await D.getTemplate(db, Number(raw) || 0);
  if (!src || (!isBuiltinId(raw) && !isLibId(raw) && src.association_id !== 0 && src.association_id !== assoc.id)) return notFoundResponse(ctx);
  const t = normalizeTemplate(src);
  const members = await D.listSignerCandidates(db, assoc.id, assoc.kind);
  const memberOpts = members.map((m) => `<option value="${m.id}">${esc(m.name)} (${esc(m.email)})</option>`).join("");
  const varInputs = t.vars.length
    ? t.vars.map((v) => `<label>${esc(v)}<input type="text" name="var_${esc(v)}" maxlength="200" placeholder="${esc(v)}" /></label>`).join("")
    : `<p class="panel-hint">이 서식에는 채울 빈칸이 없습니다.</p>`;
  // 서식의 필드는 '당사자 1·2' 로 되어 있다, 실제 회원을 여기에 연결한다
  // 전자계약의 기본은 '가입하지 않은 상대방'과 맺는 계약이다. 예전에는 여기서 사내 회원만
  // 고를 수 있어서, 계약서를 일단 만들고 상세 화면에 다시 들어가 외부 서명자를 붙여야 했다.
  // 회원이 하나도 없으면 버튼이 아예 잠겨서 계약을 시작조차 못 했다.
  const partyRows = (t.parties.length ? t.parties : ["서명자"]).map((p, i) =>
    `<div class="party-row">
      <label>${esc(p)}<select name="party_${i}" class="party-pick" data-party="${i}" required>
        <option value="">, 선택, </option>${memberOpts}
        <option value="ext">외부 상대방, 가입하지 않은 사람</option>
      </select></label>
      <div class="party-ext" data-party="${i}" hidden>
        <div class="form-two"><label>이름<input type="text" name="ext_name_${i}" maxlength="60" placeholder="예: 홍길동" autocomplete="name" /></label>
          <label>소속·상호 <small>(선택)</small><input type="text" name="ext_org_${i}" maxlength="80" placeholder="예: ○○상사" autocomplete="organization" /></label></div>
        <div class="form-two"><label>휴대폰<input type="tel" name="ext_phone_${i}" maxlength="13" inputmode="numeric" placeholder="010-1234-5678" autocomplete="tel" /></label>
          <label>이메일 <small>(선택)</small><input type="email" name="ext_email_${i}" maxlength="120" placeholder="link@example.com" autocomplete="email" /></label></div>
        <p class="panel-hint">이 연락처로 서명 링크와 본인확인 번호가 갑니다.
          ${emailOn(env) ? "휴대폰이 있으면 알림톡으로, 없으면 이메일로 갑니다." : "<b>이 조직은 이메일 발송을 쓰지 않으므로 휴대폰이 필요합니다.</b>"}</p>
      </div>
    </div>`).join("");
  const preview = renderPaper(applyVars(t.body, {}), { fieldsFor: () => "" });
  // 서식은 출발점이지 최종본이 아니다. 표준 서식이든 우리 서식이든 조항 한 줄은
  // 계약마다 달라진다, 예전에는 여기서 고칠 수 없어, 만든 뒤 상세 화면에 다시 들어가
  // 본문을 고쳐야 했다(그 사이 계약은 이미 상대방에게 나가 있었다).
  // 고친 본문은 이 계약서에만 적용된다. 우리 서식이면 원한다고 표시했을 때만 서식에도 저장한다.
  const canEditTpl = !t.builtin && src.association_id === assoc.id;
  const bodyEditor = `<details class="panel-fold tpl-edit"><summary class="tpl-edit-sum">본문 고치기</summary>
    <p class="panel-hint">고친 내용은 <b>이 계약서에만</b> 적용됩니다${canEditTpl ? " (아래를 체크하면 서식에도 저장됩니다)" : ", 표준 서식은 그대로 남습니다"}.
      본문을 고치면 <b>서명 자리도 문단을 따라 함께 옮겨집니다.</b>
      <code>{{보증금}}</code> 처럼 중괄호로 감싸면 계약마다 채우는 빈칸이 되는데,
      지금 새로 만든 빈칸은 이번 계약서에서는 밑줄로 남습니다, ${canEditTpl ? "서식에 저장하고 다시 열면" : "서식으로 저장한 뒤 그 서식으로 만들면"} 채우는 칸이 생깁니다.</p>
    <textarea name="body" id="tplBody" rows="16" maxlength="20000" spellcheck="false" aria-label="계약서 본문">${esc(t.body)}</textarea>
    ${canEditTpl ? `<label class="check"><input type="checkbox" name="save_tpl" value="1" /> 고친 내용을 <b>이 서식에도 저장</b>, 다음부터 이 내용으로 시작합니다</label>` : ""}
  </details>`;
  const body = await consoleShell(ctx, { title: t.title, active: "documents",
    eyebrow: "전자계약 · 서식",
    sub: `<a href="${base}/admin/documents">← 문서 목록</a>${t.builtin ? " · 표준 서식" : " · 우리 서식"}`,
    body: `
    <div class="tpl-layout">
      <section class="panel">
        <form method="post" action="${base}/admin/documents" class="stack-form">
          <input type="hidden" name="template" value="${esc(String(t.id))}" />
          ${lead ? `<input type="hidden" name="lead_id" value="${lead.id}" />
          <p class="flash flash-ok">계약 상대방: <b>${esc(lead.name)}</b> (${esc(lead.phone)}), 문서를 만들면 바로 서명 링크를 발급합니다.</p>` : ""}
          <label>문서 제목<input type="text" name="title" required maxlength="200" value="${esc(t.title)}" /></label>
          ${t.vars.length ? `<div class="form-divider">빈칸 채우기</div><div class="tpl-vars">${varInputs}</div>` : ""}
          <div class="form-divider">본문</div>
          ${bodyEditor}
          <div class="form-divider">당사자 지정</div>
          ${partyRows}
          ${members.length ? "" : `<p class="panel-hint">사내에 등록된 서명자가 없습니다, <b>외부 상대방</b>으로 진행하시면 됩니다.</p>`}
          <div class="form-two"><label>서명 기한 (선택)<input type="date" name="due_date" /></label>
            <label class="check check-inline"><input type="checkbox" name="ordered" value="1"${t.ordered ? " checked" : ""} /> 순차 서명</label></div>
          <button class="btn btn-primary btn-block">문서 만들고 서명 요청</button>
          <p class="panel-hint">만든 뒤에도 <b>필드 배치</b> 화면에서 서명 자리를 옮길 수 있습니다 (서명 시작 전까지).</p>
        </form>
      </section>
      <div class="tpl-preview"><p class="tpl-preview-cap">미리보기, 빈칸은 밑줄로 표시됩니다. 본문을 고치면 여기도 함께 바뀝니다.</p>
        <div class="paper-wrap" id="tplPreview">${preview}</div></div>
    </div>` });
  return html(layout({ title: t.title, assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script><script src="${assetUrl("/js/doc-new.js")}" defer></script>` }));
}

// 관리자가 점포 정보를 대신 채우는 화면.
//
// 상인회장은 명단을 미리 넣어 두고 사장님을 부른다, 그게 실제 시작 방식이다.
// 그런데 예전에는 주소·전화를 점주 본인만 고칠 수 있어, 대행 등록한 점포는
// 이름과 업종만 있는 빈껍데기로 남았다(지도에 안 뜨고 목록에서도 비어 보인다).
// 여기서 채워 두면 사장님이 나중에 로그인해 이어서 고친다, 같은 레코드다.
export async function adminBusinessEdit(ctx) {
  const { db, assoc, base, user, query, csrf, env } = ctx;
  const b = await D.getBusinessById(db, Number(ctx.params.id) || 0);
  if (!b || b.association_id !== assoc.id) return notFoundResponse(ctx);
  // 이 폼에는 map_url 히든 칸이 반드시 있어야 한다. 없으면 place.js 가 채운 '고른 장소' 가
  // 갈 데가 없어 조용히 사라지고, 저장은 성공하는데 지도 연결만 안 남는다.
  // 회원 추가 폼에서 그 실수를 고쳐 놓고 이 화면을 빠뜨려, 회장님이
  // "저장했는데 계속 연결 안 됐다고 뜬다" 를 다시 겪었다. maplink 시험이 두 화면을 함께 본다.
  const opts = CATEGORIES.map((c) => `<option value="${esc(c)}"${c === b.category ? " selected" : ""}>${esc(c)}</option>`).join("");
  const owner = b.owner_id ? await D.getUserById(db, b.owner_id) : null;
  const kakaoOn = !!(String(env.KAKAO_REST_KEY || "").trim()
    || (String(env.NAVER_SEARCH_ID || "").trim() && String(env.NAVER_SEARCH_SECRET || "").trim()));
  // 사진 찾기는 카카오 이미지 검색 전용이다, 네이버만 넣은 조직에 되지도 않는 칸을 띄우지 않는다.
  const imageSearchOn = !!String(env.KAKAO_REST_KEY || "").trim();
  // 무엇이 비어 있어서 손님에게 어떻게 보이는지, 숫자가 아니라 결과로 말한다
  const gaps = [
    !b.address && "주소가 없어 <b>지도에 뜨지 않습니다</b>",
    !b.phone && "전화번호가 없어 손님이 <b>전화를 걸 수 없습니다</b>",
    (b.lat == null || b.lng == null) && "좌표가 없어 <b>지도 위 핀이 찍히지 않습니다</b>",
  ].filter(Boolean);
  // ── 완성도, 레퍼런스의 '프로필 완성도 100%'.
  // 숫자 하나가 "뭐가 비었지" 를 대신 말한다. 100 이 아니면 무엇을 채워야 하는지 한 줄로 잇는다.
  // 사진은 이 폼 밖(아래 패널)에서 올리지만 손님 화면에는 가장 크게 보이므로 완성도에 넣는다.
  const photoCount = (await D.listMedia(db, b.id)).filter((m) => m.kind === "image").length;
  const fields = [
    // 영업시간은 이 화면에서 뺐다(사장님 요청 링크·한꺼번에 적기가 채운다). 완성도에서도 뺀다,
    // 여기서 채울 수 없는 것을 '남은 일' 로 보여 주면 회장님이 이 화면에서 헤맨다.
    ["업체명", !!b.name], ["업종", !!b.category], ["전화", !!b.phone],
    ["주소", !!b.address], ["소개", !!b.description], ["지도 위치", b.lat != null && b.lng != null],
    ["사진", photoCount > 0],
  ];
  const filled = fields.filter((f) => f[1]).length;
  const pct = Math.round((filled / fields.length) * 100);
  const missing = fields.filter((f) => !f[1]).map((f) => f[0]);
  // 130곳을 채워 넣는 일이다. 한 곳을 끝내고 목록으로 돌아가 다음 줄을 눈으로 찾는 것을
  // 130번 반복하면 그것만으로 지친다. 그래서 '다음 가게' 를 이 화면이 직접 쥐어 준다.
  const [nextBiz, leftN] = await Promise.all([
    D.nextUnfinishedBusiness(db, assoc.id, b.id).catch(() => null),
    D.countUnfinishedBusinesses(db, assoc.id).catch(() => 0),
  ]);
  // 맨 위에 서는 '남은 일' 카드. 예전에는 같은 내용이 화면 맨 아래에만 있어,
  // 무엇을 채워야 하는지 알려면 폼을 다 지나쳐 내려가야 했다.
  const todoCard = `<section class="panel biz-todo${pct === 100 ? " is-done" : ""}">
    <div class="done-head"><span class="done-label">${PEOPLE_SVG} 이 가게에 남은 일</span>
      <span class="done-pct${pct < 60 ? " is-low" : ""}">${pct}%</span></div>
    <div class="done-bar${pct < 60 ? " is-low" : ""}"><i style="width:${pct}%"></i></div>
    ${pct === 100
      ? `<p class="done-sub">${CHECK_SVG} 손님 화면에 빠짐없이 보입니다.</p>`
      : `<ul class="todo-list">${gaps.map((g) => `<li>${g}</li>`).join("")}</ul>`}
    ${leftN ? `<p class="panel-hint biz-left">이 상인회에 아직 손이 덜 간 가게가 <b>${leftN}곳</b> 남았습니다.${
      nextBiz ? ` <a href="${base}/admin/business/${nextBiz.id}">다음 가게(${esc(nextBiz.name)})로 →</a>` : ""}</p>` : ""}
  </section>`;
  const doneBar = `<div class="finish-bar">
    <div class="done-card">
      <div class="done-head"><span class="done-label">${PEOPLE_SVG} 정보 완성도</span>
        <span class="done-pct${pct < 60 ? " is-low" : ""}">${pct}%</span></div>
      <div class="done-bar${pct < 60 ? " is-low" : ""}"><i style="width:${pct}%"></i></div>
      <p class="done-sub">${pct === 100
        ? `${CHECK_SVG} 손님 화면에 빠짐없이 보입니다`
        : `${CHECK_SVG} <b>${esc(missing.slice(0, 3).join(" · "))}</b>${missing.length > 3 ? ` 외 ${missing.length - 3}개` : ""} 를 채우면 지도·검색에 다 뜹니다`}</p>
      ${gaps.length ? `<ul class="done-gaps">${gaps.map((g) => `<li><span>${g}</span></li>`).join("")}</ul>` : ""}
    </div>
    <span class="finish-acts">
      <button class="btn btn-cta">저장 ${ARROW_SVG}</button>
      ${nextBiz ? `<button class="btn btn-outline" name="next" value="${nextBiz.id}">저장하고 다음 가게 ${ARROW_SVG}</button>` : ""}
    </span>
  </div>`;
  // ── 사진·영상 -- 사장님이 카톡으로 보내 온 것을 관리자가 대신 올린다.
  // 지도에서 긁어 오지 않는다: 그 사진들은 사장님·손님·플랫폼이 각각 찍은 남의 저작물이라,
  // 우리 서버에 복사해 우리 페이지에 거는 순간 재배포가 된다. 링크(네이버 플레이스)는 괜찮다.
  const media = await D.listMedia(db, b.id);
  const shots = media.filter((m) => m.kind === "image");
  const clips = media.filter((m) => m.kind === "embed" || m.kind === "video");
  const plan = planOf(assoc);
  const delForm = (m) => `<form method="post" action="${base}/admin/business/${b.id}/media/${m.id}/delete" class="inline-form"
      data-confirm="이 ${m.kind === "image" ? "사진" : "영상"}을 지울까요?"><button class="btn btn-xs btn-ghost">지우기</button></form>`;
  // 사장님께 링크 하나 보내면 폰에서 직접 올린다, 사진을 모으는 가장 깨끗한 길.
  // 회장님이 남의 가게 사진을 대신 구할 방법은 사실상 이것뿐이다.
  const photoLink = query.get("photolink");
  const photoLinkBox = photoLink ? `<div class="invite-box">
    <p class="invite-box-title">사진 요청 링크가 만들어졌습니다 <small>(2주 유효)</small></p>
    <input type="text" class="invite-url" value="${esc(`${ORIGIN}${base}/photos/${encodeURIComponent(photoLink)}`)}" readonly data-select-all />
    <span class="pill-row"><button type="button" class="btn btn-sm btn-primary" data-share
      data-share-url="${esc(`${ORIGIN}${base}/photos/${encodeURIComponent(photoLink)}`)}"
      data-share-title="${esc(b.name)} 가게 사진 보내기">카톡으로 보내기 / 복사</button></span>
    <p class="panel-hint">사장님이 이 링크를 열면 <b>로그인 없이</b> 폰에서 바로 사진을 올립니다. 올라오면 알림으로 알려 드립니다.</p></div>` : "";
  // 지도에서 이 가게 보기.
  //
  // 카카오맵·네이버지도에 올라온 사진을 프로그램으로 가져올 수는 없다, 카카오는
  // "해당 정보는 외부에서 임의로 활용할 수 없고 place_url 로 연결해서만 쓸 수 있다"고
  // 못 박았고, 네이버 지역 검색도 사진을 주지 않는다. 게다가 그 사진들은 손님이 찍어
  // 올린 후기 사진이라 소유권이 그 사람들에게 있다.
  // 그래서 '가져오기' 대신 '열어 보기' 를 준다, 회장님이 그 화면을 보고 사장님께
  // "이 사진 주세요" 라고 짚어 줄 수 있으면 목적은 달성된다.
  const mapQ = encodeURIComponent([b.name, b.address ? b.address.split(" ").slice(0, 2).join(" ") : ""].filter(Boolean).join(" "));
  // 지도의 대표 사진 한 장은 가져올 수 있다, 그 장소 페이지가 og:image 로 스스로 밝힌 값이다.
  // 갤러리 전체는 못 가져온다(카카오가 "place_url 로 연결해서만" 쓰라고 못 박았다).
  const canPlacePhoto = !!placeSourceOf(b);
  // 지도와 연결돼 있으면 **행동**을 준다. 연결이 안 돼 있으면 연결하는 길을 준다.
  //
  // 예전에는 어느 쪽이든 "네이버 지도 ↗ · 카카오맵 ↗" 링크 두 개가 전부였다. 그건
  // 새 탭을 여는 것이지 이 화면에서 할 수 있는 일이 아니다, "그냥 페이지 이동 수준"
  // 이라는 말을 들었고, 맞는 말이다. 링크는 눈으로 확인할 때만 쓰는 곁가지로 내린다.
  const placeStep = canPlacePhoto
    ? `<form method="post" action="${base}/admin/business/${b.id}/photos/place" class="ask-place">
        <button class="btn btn-outline btn-block">🗺️ 지도에서 사진 가져오기 <small>대표 사진 한 장</small></button>
        <p class="panel-hint">이 가게의 지도 페이지에 걸린 대표 사진을 그대로 담습니다.
          손님이 올린 후기 사진이라 <b>출처를 함께 저장</b>하고, 사장님 사진이 들어오면 바꿔 주세요.</p></form>`
    : `<div class="ask-place is-off">
        <p class="panel-hint"><b>이 가게는 아직 지도와 연결돼 있지 않습니다.</b>
          연결하면 여기서 <b>지도의 대표 사진을 바로 가져올 수</b> 있습니다.</p>
        <a class="btn btn-outline btn-block" href="#p-info">🗺️ 먼저 지도에서 이 가게 찾기</a>
        <p class="panel-hint">위 <b>가게 정보</b> 칸의 <b>[지도에서 찾아 자동 입력]</b> 에서 상호를 치고 고르시면 됩니다.
          네이버 플레이스 주소를 아신다면 그 칸에 붙여넣으셔도 똑같이 열립니다.</p></div>`;
  const mapLinks = `<p class="ask-maps"><span class="ask-maps-k">지도에서 눈으로 확인하기</span>
    <a href="${b.sns_naver && /^https:\/\//.test(b.sns_naver) ? esc(b.sns_naver) : `https://map.naver.com/p/search/${mapQ}`}"
      target="_blank" rel="noopener">네이버 지도 <span aria-hidden="true">↗</span></a>
    <a href="https://map.kakao.com/?q=${mapQ}" target="_blank" rel="noopener">카카오맵 <span aria-hidden="true">↗</span></a></p>`;

  // 유어딜에 올린 사진, 이 가게가 유어딜 판매자면 거기 사진은 그 가게가 직접 올린 것이다.
  // 지도 사진과 달리 가져와도 되는 유일한 바깥 사진이라 맨 앞에 둔다.
  // 평소 페이지를 열 때마다 유어딜을 부르면 이 화면이 남의 서버 속도에 묶인다,
  // 관리자가 '가져오기' 를 눌렀을 때(?urdeal=1)만 부른다.
  const urdealNo = Number(b.urdeal_seller_id) || 0;
  const wantUrdeal = urdealNo > 0 && query.get("urdeal") === "1";
  const urdealPics = wantUrdeal ? await sellerPhotos(env, urdealNo, 24) : [];
  const urdealStep = !urdealNo ? "" : `<details class="fold-step"${wantUrdeal ? " open" : ""}><summary>유어딜에 올린 사진 담기
      <span class="panel-sub">이 가게가 직접 올린 사진입니다, 가장 확실합니다</span>
      <span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
    ${!wantUrdeal
      ? `<p class="panel-hint">유어딜 가게 번호 <b>${urdealNo}</b> 로 등록돼 있습니다. 거기 올린 상품 사진을 그대로 담을 수 있습니다.</p>
         <a class="btn btn-primary btn-block" href="${base}/admin/business/${b.id}?urdeal=1#p-photos">유어딜에서 사진 불러오기</a>`
      : urdealPics.length
      ? `<form method="post" action="${base}/admin/business/${b.id}/photos/urdeal" class="photo-pick">
          <p class="panel-hint">담을 사진을 고르세요 (최대 5장). 상품 이름이 설명으로 함께 저장됩니다.</p>
          <ul class="pick-grid">${urdealPics.map((im, i) => `<li><label class="pick-item">
            <input type="checkbox" name="url" value="${esc(im.url)}" />
            <span class="pick-ring" aria-hidden="true"></span>
            <img src="${esc(im.url)}" alt="${esc(im.name || `유어딜에 올린 사진 ${i + 1}`)}" loading="lazy" />
            <small>${esc(im.name || "유어딜")}</small></label></li>`).join("")}</ul>
          <button class="btn btn-primary btn-block">고른 사진 담기</button></form>`
      : `<p class="panel-hint">유어딜에서 이 가게 사진을 찾지 못했습니다. 유어딜에 올린 상품이 없거나, 가게 번호가 다를 수 있습니다.
         <a href="${esc(urdealSellerUrl(env, urdealNo))}" target="_blank" rel="noopener">유어딜에서 이 가게 열기 ↗</a></p>`}
    </details>`;

  const mediaPanel = `<section class="panel" id="p-photos"><h2 class="panel-title">사진·영상
      <span class="badge badge-muted">사진 ${shots.length}/${plan.maxPhotos} · 영상 ${clips.length}/${plan.maxEmbeds}</span></h2>
    <p class="panel-hint">맨 앞 사진이 목록·카톡 공유의 대표 사진이 됩니다.</p>

    <div class="ask-owner">
      <p class="ask-title">사장님께 부탁하기 <span class="badge badge-ok">가장 좋은 방법</span></p>
      <p class="panel-hint">링크 하나 보내면 사장님이 <b>로그인 없이</b> 폰에서 직접 올립니다.
        본인이 찍은 사진이라 저작권 문제가 없고, 네이버에 올려 둔 사진을 그대로 주시는 경우가 많습니다.
        같은 화면에서 <b>영업시간</b>도 골라 보내십니다, 지도가 주지 않아 손으로 적어야 하는 유일한 값입니다.</p>
      ${photoLinkBox}
      <form method="post" action="${base}/admin/business/${b.id}/photo-link" class="inline-form">
        <button class="btn btn-primary btn-block">📷 사진 요청 링크 만들기</button></form>
      ${placeStep}
      ${mapLinks}
    </div>

    ${urdealStep}

    <details class="fold-step"><summary>내가 가진 사진 올리기
      <span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
      <p class="panel-hint">사장님께 카톡으로 받은 사진을 여기서 대신 올립니다. 한 장당 최대 8MB.</p>
      <form method="post" action="${base}/admin/business/${b.id}/media" enctype="multipart/form-data" class="upload-form">
        <label class="file-drop"><input type="file" name="files" accept="image/*" multiple /><span class="file-drop-text">사진 선택 (여러 장 가능)<small>복사한 사진은 이 화면에서 <b>Ctrl+V</b> 로 붙여넣어도 됩니다 · 파일을 끌어다 놓아도 됩니다</small></span></label>
        <input type="text" name="caption" placeholder="설명 (선택)" class="caption-input" maxlength="200" />
        <button class="btn btn-primary btn-block">사진 올리기</button></form></details>

    ${imageSearchOn ? `<details class="fold-step"><summary>웹에서 찾아 담기
      <span class="panel-sub">그 가게 사진이 아닐 수 있습니다, 마지막 수단</span>
      <span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
      <p class="panel-hint"><b>여기 뜨는 것은 그 가게의 공식 사진이 아니라, 웹에서 그 이름으로 검색된 사진입니다.</b>
        다른 지점이나 상관없는 사진이 섞여 나오니 <b>눈으로 확인하고</b> 골라 주세요.
        남이 찍은 사진이므로 <b>출처를 함께 저장</b>하고, 사장님 사진이 들어오면 바꿔 주시는 것이 좋습니다.
        (최대 ${5}장)</p>
      <form method="post" action="${base}/admin/business/${b.id}/photos/import" class="photo-pick" data-photo-pick>
        <input type="hidden" name="q" data-pick-q-sent value="${esc(b.name)}" />
        <div class="place-find">
          <input type="text" data-pick-q value="${esc([b.name, b.address ? b.address.split(" ").slice(0, 2).join(" ") : ""].filter(Boolean).join(" "))}"
            placeholder="가게 이름 (예: 방배 버들카페)" aria-label="사진을 찾을 가게 이름" autocomplete="off" />
          <button type="button" class="btn btn-ghost btn-sm" data-pick-go>사진 찾기</button>
        </div>
        <p class="panel-hint" data-pick-msg hidden></p>
        <ul class="pick-grid" data-pick-list hidden></ul>
        <button class="btn btn-primary btn-block" data-pick-save hidden>고른 사진 담기</button>
      </form></details>` : ""}

    ${shots.length ? `<div class="admin-shots">${shots.map((m) => `<figure class="admin-shot">
      <img src="${esc(mediaUrl(m.thumb || m.filename))}" alt="${esc(m.caption || "가게 사진")}" loading="lazy" />
      <figcaption>${esc(m.caption || "")}${m.source_name ? `<small class="shot-src">출처 ${m.source_url
        ? `<a href="${esc(m.source_url)}" target="_blank" rel="noopener nofollow">${esc(m.source_name)}</a>`
        : esc(m.source_name)}</small>` : ""}${delForm(m)}</figcaption></figure>`).join("")}</div>`
      : `<p class="panel-hint">아직 올린 사진이 없습니다, 사진이 없으면 목록에서 회색 상자로 보입니다.</p>`}
    <div class="form-divider">영상·릴스·쇼츠</div>
    <p class="panel-hint">유튜브·유튜브 쇼츠·인스타그램 릴스·네이버TV 주소를 붙여넣으세요. 세로 영상은 세로로 열립니다.
      <small>단축 주소(naver.me/…)는 안 됩니다, 영상을 열어 주소창의 원래 주소를 복사해 주세요.</small></p>
    <form method="post" action="${base}/admin/business/${b.id}/embed" class="stack-form compact">
      <input type="url" name="url" placeholder="예: instagram.com/reel/…  ·  youtube.com/shorts/…" required />
      <input type="text" name="caption" placeholder="설명 (선택)" maxlength="200" />
      <button class="btn btn-ghost btn-sm">영상 추가</button></form>
    ${clips.length ? `<ul class="admin-clips">${clips.map((m) => `<li>
      <b>${esc(providerLabel(m.provider) || "영상")}</b> <span class="muted">${esc(m.caption || m.embed_id || "")}</span>${delForm(m)}</li>`).join("")}</ul>` : ""}
  </section>`;
  // ── 사장님이 무엇으로 들어오는가.
  // 이메일 없이 등록한 계정은 휴대폰 번호가 곧 아이디다. 그래서 번호를 여기서 고칠 수 있어야 한다,
  // 번호를 잘못 받아 적으면 사장님은 영영 못 들어오고, 그걸 고칠 화면이 어디에도 없었다.
  // 한 사장님에 대한 일은 여기 한 군데에 모은다, 아이디가 무엇인지, 비밀번호를 어떻게 주는지.
  // 예전에는 비밀번호 발급이 목록에, 이메일 지정이 이 화면에 흩어져 있었다.
  const noLogin = owner && isPlaceholderEmail(owner.email);
  const ownerLoginPanel = !owner ? "" :
    `<section class="panel${noLogin && !owner.phone ? " panel-accent" : ""}"><h2 class="panel-title">사장님 로그인</h2>
      <p class="panel-hint">${!noLogin
        ? `아이디는 <b>${esc(owner.email)}</b> 입니다.`
        : owner.phone
        ? `이 사장님은 <b>휴대폰 ${esc(D.maskPhone(owner.phone))} 번호가 아이디</b>입니다. 이메일은 안 넣으셔도 됩니다.`
        : `이메일도 휴대폰 번호도 없는 계정이라 사장님은 <b>아직 로그인할 수 없습니다.</b> 아래에서 둘 중 하나를 넣어 주세요.`}
</p>
      <div class="owner-grid">
        <div class="owner-cell">
          <p class="cell-head">아이디, 사장님 휴대폰${noLogin ? "" : " <small>(알림톡 수신)</small>"}</p>
          <form method="post" action="${base}/admin/business/${b.id}/owner-phone" class="pw-set">
            <input type="tel" name="phone" maxlength="20" inputmode="numeric" autocomplete="tel" aria-label="사장님 휴대폰"
              placeholder="010-1234-5678" value="${esc(owner.phone ? D.formatPhone(owner.phone) : "")}" />
            <button class="btn btn-ghost btn-sm">저장</button></form>
        </div>
        <div class="owner-cell">
          <p class="cell-head">비밀번호 <small>8자 이상 · 비우면 임시 발급</small></p>
          <form method="post" action="${base}/admin/user/${owner.id}/reset-password" class="pw-set"
            data-confirm="${esc(owner.name)}님의 비밀번호를 바꿀까요?&#10;기존 비밀번호는 즉시 무효가 됩니다.">
            <input type="hidden" name="back" value="${esc(base)}/admin/business/${b.id}" />
            <input type="password" name="password" minlength="8" autocomplete="new-password"
              placeholder="새 비밀번호" aria-label="사장님의 새 비밀번호" />
            <button class="btn btn-primary btn-sm"${
            noLogin && !owner.phone ? " disabled title=\"아이디가 없어 바꿔도 들어올 수 없습니다, 먼저 휴대폰이나 이메일을 넣어 주세요\"" : ""
          }>바꾸기</button></form>
        </div>
      </div>
      ${noLogin ? `<details class="fold-step biz-fold"><summary>이메일로 로그인하게 하려면 <span class="panel-sub">원하실 때만</span>
        <span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
        <form method="post" action="${base}/admin/business/${b.id}/owner-email" class="pw-set">
          <input type="email" name="email" required maxlength="120" autocomplete="email" placeholder="사장님이 쓰시는 이메일" aria-label="사장님 이메일" />
          <button class="btn btn-primary btn-sm">지정하고 임시 비밀번호 발급</button></form></details>` : ""}
      <div class="officer-row">
        <div><b>상인회 임원</b> <span class="badge ${Number(owner.officer) === 1 ? "badge-ok" : "badge-muted"}">${
          Number(owner.officer) === 1 ? "임원" : "일반 회원"}</span>
          <small>임원은 게시판의 <b>임원 전용 글</b>을 보고, 글의 공개 범위를 고릅니다. 그 밖의 권한은 바뀌지 않습니다.</small></div>
        <form method="post" action="${base}/admin/user/${owner.id}/officer" class="inline-form">
          <input type="hidden" name="on" value="${Number(owner.officer) === 1 ? "0" : "1"}" />
          <button class="btn btn-${Number(owner.officer) === 1 ? "ghost" : "outline"} btn-sm">${
            Number(owner.officer) === 1 ? "임원에서 내리기" : "임원으로 지정"}</button></form>
      </div></section>`;

  const body = await consoleShell(ctx, {
    title: b.name, active: "people",
    eyebrow: `<a href="${base}/admin#s-people">← 회원·점포</a>`,
    sub: `${statusBadge(b.status)} ${owner
      ? `· 사장님 ${esc(owner.name)}${!isPlaceholderEmail(owner.email) ? ` (${esc(owner.email)})` :
          owner.phone ? ` <span class="badge badge-ok">휴대폰 ${esc(D.maskPhone(owner.phone))} 로 로그인</span>`
                      : ' <span class="badge badge-wait">로그인 수단 없음</span>'}`
      : "· 연결된 사장님 계정 없음"}`,
    actions: b.status === "approved" ? `<a class="btn btn-ghost btn-sm" href="${base}/business/${esc(b.slug)}" target="_blank">가게 페이지 보기 ↗</a>` : "",
    body: `<div class="biz-edit">
    ${todoCard}
    <section class="panel">
      <h2 class="panel-title" id="p-info">가게 정보</h2>
      <p class="panel-hint">사장님 대신 채워 두는 자리입니다. 사장님이 로그인하면 자기 화면에서 이어서 고칠 수 있습니다.</p>
      <form method="post" action="${base}/admin/business/${b.id}" class="stack-form biz-form">
        ${kakaoOn ? `<div class="auto-box biz-find" data-place-find>
          <p class="col-head">${SPARK_SVG} 지도에서 찾아 자동 입력 <span class="ai">자동</span></p>
          <div class="place-find">
            <input type="text" data-place-q value="${esc(b.name)}" placeholder="가게 이름 (예: 방배 버들카페)" aria-label="가게 이름으로 찾기" autocomplete="off" />
            <button type="button" class="btn btn-ghost btn-sm" data-place-go>찾기</button>
          </div>
          <p data-place-msg hidden></p>
          <ul class="place-list" data-place-list hidden></ul>
          <p class="col-sub">찾은 가게를 고르면 아래 칸과 지도 위치가 채워집니다. <b>저장은 확인하고 직접 누르셔야 합니다.</b></p>
        </div>` : `<p class="panel-hint">지도에서 자동으로 채우는 기능은 운영사가 카카오 또는 네이버 지도 키를 등록하면 열립니다.</p>`}
        <div class="biz-fields">
          <label>업체명 <em class="tag req">필수</em><input type="text" name="name" data-place="name" value="${esc(b.name)}" required maxlength="100" autocomplete="organization" /></label>
          <label>업종 <em class="tag req">필수</em><select name="category" data-place="category">${opts}</select></label>
          <label>전화 <em class="tag opt">선택</em><input type="tel" name="phone" data-place="phone" value="${esc(b.phone || "")}" maxlength="40" autocomplete="tel" /></label>
          <label>네이버 플레이스 <em class="tag opt">선택</em><input type="url" name="sns_naver" value="${esc(b.sns_naver || "")}" placeholder="naver.me/…" /></label>
          <label class="full">주소 <em class="tag opt">선택</em> <small>지도에 뜨려면 필요합니다</small><input type="text" name="address" data-place="address" value="${esc(b.address || "")}" maxlength="200" autocomplete="street-address" /></label>
          <p class="full pin-note" data-pin-note>${b.lat != null && b.lng != null
            ? `${CHECK_SVG} 지도 핀이 찍혀 있습니다. 위치가 틀리면 위에서 다시 찾아 고르세요.`
            : "지도 핀이 아직 없습니다, 위 <b>지도에서 찾아 자동 입력</b>으로 고르면 함께 찍힙니다."}</p>
          <label class="full">어떤 가게인가요? <em class="tag opt">선택</em><textarea name="description" rows="3" maxlength="2000" placeholder="대표 메뉴, 자랑거리, 손님께 한마디">${esc(b.description || "")}</textarea></label>
        </div>
        <details class="fold-step biz-fold"${b.urdeal_seller_id ? " open" : ""}><summary>유어딜 (이용권 판매) <span class="panel-sub">파는 가게만</span>
          <span class="fold-cue"><span class="fold-open">펼치기</span><span class="fold-close">접기</span></span></summary>
          <p class="panel-hint">이 가게가 유어딜에서 이용권을 팔고 있으면 <b>가게 번호</b>를 넣어 주세요. 그 이용권이 상인회 홈의
            <b>우리 골목 이용권</b> 자리에 자동으로 걸립니다. 번호는 유어딜 가게 화면 주소 끝의 숫자입니다
            (예: urdeal.kr/seller/<b>128</b> → 128). 안 팔면 비워 두세요.</p>
          <label>유어딜 가게 번호 <em class="tag opt">선택</em>
            <input type="text" inputmode="numeric" name="urdeal_seller_id" maxlength="12"
              value="${b.urdeal_seller_id ? esc(String(b.urdeal_seller_id)) : ""}" placeholder="예: 128" /></label>
        </details>
        <input type="hidden" name="lat" data-place="lat" value="${b.lat != null ? esc(String(b.lat)) : ""}" />
        <input type="hidden" name="lng" data-place="lng" value="${b.lng != null ? esc(String(b.lng)) : ""}" />
        <input type="hidden" name="map_url" data-place="map_url" value="${esc(b.map_url || "")}" />
      ${doneBar}
      </form></section>
    ${mediaPanel}
    ${ownerLoginPanel}</div>` });
  return html(layout({ title: `${b.name} 정보`, assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/place.js")}" defer></script><script src="${assetUrl("/js/upload-resize.js")}" defer></script><script src="${assetUrl("/js/paste-upload.js")}" defer></script>${
      imageSearchOn ? `<script src="${assetUrl("/js/photo-pick.js")}" defer></script>` : ""}` }));
}

// 우리 상인회 서식 관리, 만든 문서를 서식으로 저장해 다음부터 재사용
export async function adminTemplates(ctx) {
  const { db, assoc, base, user, query, csrf, env } = ctx;
  // 상담 DB 에서 "계약서 만들기"로 넘어온 경우, 그 신청자를 계약 상대방으로 끌고 간다
  const lead = Number(query.get("lead")) ? await D.getLead(db, Number(query.get("lead")), assoc.id) : null;
  const leadQ = lead ? `&lead=${lead.id}` : "";
  const mine = (await D.listTemplates(db, assoc.id)).filter((t) => t.association_id === assoc.id);
  const docs = await D.listDocuments(db, assoc.id);
  const rows = mine.length ? mine.map((t) => { const n = normalizeTemplate(t);
    return `<tr><td><b>${esc(n.title)}</b><br /><small>${esc(n.summary || "")}</small></td>
      <td>${n.vars.length ? n.vars.map((v) => `<code class="tpl-var">${esc(v)}</code>`).join(" ") : "<small>없음</small>"}</td>
      <td>${n.fields.length}개</td>
      <td class="actions-cell"><a class="btn btn-xs btn-ghost" href="${base}/admin/documents/new?tpl=${n.id}${leadQ}">이 서식으로 만들기</a>
        <form method="post" action="${base}/admin/templates/${n.id}/delete" data-confirm="'${esc(n.title)}' 서식을 삭제할까요?"><button class="btn btn-xs btn-ghost">삭제</button></form></td></tr>`;
  }).join("") : `<tr><td colspan="4" class="empty">저장한 서식이 없습니다.</td></tr>`;
  const docOpts = docs.map((d) => `<option value="${d.id}">${esc(d.title)}</option>`).join("");
  const inner = `    ${lead ? `<div class="flash flash-ok">상담 신청자 <b>${esc(lead.name)}</b>(${esc(lead.phone)})님에게 보낼 계약서입니다. 서식을 고르면 이어서 서명 링크를 발급합니다.</div>` : ""}
    <section class="panel panel-accent"><h2 class="panel-title">문서를 서식으로 저장</h2>
      <p class="panel-hint">이미 만든 문서를 서식으로 저장하면 <b>배치된 서명 자리까지</b> 함께 보관됩니다.
        본문에서 매번 달라지는 부분은 <code>{{보증금}}</code> 처럼 바꿔 두면 다음부터 그 칸만 채우면 됩니다.</p>
      <form method="post" action="${base}/admin/templates" class="stack-form">
        <div class="form-two"><label>원본 문서<select name="document" required><option value="">, 선택, </option>${docOpts}</select></label>
          <label>서식 이름<input type="text" name="title" required maxlength="200" placeholder="예: 우리 상가 표준 임대차" /></label></div>
        <label>한 줄 설명<input type="text" name="summary" maxlength="120" placeholder="언제 쓰는 서식인지" /></label>
        <button class="btn btn-primary">서식으로 저장</button></form></section>
    <section class="panel"><h2 class="panel-title">저장된 서식 <span class="badge badge-muted">${mine.length}</span></h2>
      <div class="table-scroll"><table class="admin-table">
        <thead><tr><th>서식</th><th>빈칸</th><th>자리</th><th>관리</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    ${await libSection(env, ctx.url && ctx.url.origin, base, leadQ)}
    <section class="panel"><h2 class="panel-title">표준 서식 (플랫폼 제공)</h2>
      <div class="tpl-grid">${builtinsFor(assoc.kind).map(normalizeTemplate).map((t) => `<a class="tpl-card" href="${base}/admin/documents/new?tpl=${t.id}${leadQ}">
        <span class="tpl-title">${esc(t.title)}</span><span class="tpl-sum">${esc(t.summary)}</span>
        <span class="tpl-meta">빈칸 ${t.vars.length} · 자리 ${t.fields.length}개</span></a>`).join("")}</div></section>
    `;
  const body = await consoleShell(ctx, { title: assoc.kind === "esign" ? "우리 서식" : "우리 상인회 서식",
    actions: `<a href="${base}/admin/documents" class="btn btn-ghost btn-sm">문서 목록</a>`,
    active: "templates", body: inner });
  return html(layout({ title: "계약서 서식", assoc, base, user, body, csrf, scripts: `<script src="${assetUrl("/js/forms-picker.js")}" defer></script>` }));
}

// 계약서 양식 477종 (formsLib.js), 분류별로 접어 두고, 이름으로 찾는다. 고르면 바로 작성 화면.
// 스타일은 이 칸에만 쓰므로 app.css(6천 줄, 합칠 때 사고가 잦은 파일)를 건드리지 않고 여기 둔다.
async function libSection(env, origin, base, leadQ) {
  const items = await libIndex(env, origin);
  if (!items.length) return "";
  const groups = new Map();
  for (const it of items) { const c = it.category || "그 밖의 계약서 · 서식"; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(it); }
  const nice = (t) => String(t).replace(/([가-힣A-Za-z)])(\d{1,2})$/, "$1 ($2)");
  const li = (it) => `<li data-search="${esc((it.title + " " + (it.summary || "")).replace(/\s+/g, "").toLowerCase())}"><a href="${base}/admin/documents/new?tpl=${esc(it.id)}${leadQ}"><b>${esc(nice(it.title))}</b><small>${esc((it.parties || []).join(" · "))}</small></a></li>`;
  return `<style>.lib-find{display:flex;gap:8px;align-items:center;margin:4px 0 12px}.lib-find input{flex:1;max-width:420px}
.lib-cat{border-top:1px solid var(--line,#e3e6ea);padding:8px 0}.lib-cat>summary{cursor:pointer;font-weight:700;padding:6px 0;min-height:44px;display:flex;align-items:center;gap:6px}
.lib-list{list-style:none;margin:6px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:6px 16px}
.lib-list a{display:flex;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--line,#e3e6ea);border-radius:6px;text-decoration:none;color:inherit}
.lib-list a:hover{border-color:var(--accent,#1747e6)}.lib-list small{color:var(--muted,#6b7280);white-space:nowrap}</style>
    <section class="panel" id="lib"><h2 class="panel-title">계약서 양식 <span class="badge badge-muted">${items.length}종</span></h2>
      <p class="panel-hint">근로 · 임대차 · 용역 · 동업 · 가맹 등 사업에 쓰는 계약서 양식입니다. 고르면 빈칸만 채워 바로 서명 요청을 보낼 수 있습니다.
        자동으로 옮긴 양식이라 빈칸 이름이 어색하거나 문장이 어긋난 곳이 있을 수 있어요, 작성 화면에서 본문을 고칠 수 있습니다.</p>
      <div class="lib-find"><input type="search" placeholder="양식 이름으로 찾기 (예: 근로, 임대차, 비밀)" data-lib-q aria-label="양식 이름으로 찾기" /><small data-lib-n></small></div>
      ${[...groups].map(([c, rows]) => `<details class="lib-cat" data-lib-cat><summary>${esc(c)} <small>${rows.length}종</small></summary><ul class="lib-list">${rows.map(li).join("")}</ul></details>`).join("")}
    </section>`;
}

// API 연동 콘솔, 키 발급·웹훅 설정·최근 전송 결과
export async function adminApi(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  const keys = await D.listApiKeys(db, assoc.id);
  const fresh = query.get("newkey") || "";
  const active = keys.filter((k) => !k.revoked_at);
  const recent = active.length ? await D.listWebhooks(db, active[0].id, 15) : [];
  const rows = keys.length ? keys.map((k) => `<tr class="${k.revoked_at ? "is-revoked" : ""}">
      <td><b>${esc(k.name || "이름 없음")}</b><br /><code>${esc(k.prefix)}…</code></td>
      <td>${k.revoked_at ? '<span class="badge badge-no">폐기됨</span>' : '<span class="badge badge-ok">사용 중</span>'}<br />
        <small>호출 ${k.calls.toLocaleString()}회${k.last_used_at ? ` · 최근 ${esc(kstStamp(k.last_used_at, { year: false }))}` : ""}</small></td>
      <td>${k.revoked_at ? "-" : `<form method="post" action="${base}/admin/api/${k.id}/webhook" class="domain-form">
          <input type="url" name="webhook_url" value="${esc(k.webhook_url || "")}" placeholder="https://내서버/webhook" />
          <button class="btn btn-xs btn-ghost">저장</button></form>
        ${k.webhook_url ? `<small>서명키 <code>${esc(k.webhook_secret)}</code></small>` : '<small class="txt-muted">웹훅 꺼짐</small>'}`}</td>
      <td class="actions-cell">${k.revoked_at ? "" : `<form method="post" action="${base}/admin/api/${k.id}/revoke" data-confirm="이 키를 폐기하면 즉시 호출이 막힙니다. 계속할까요?"><button class="btn btn-xs btn-ghost">폐기</button></form>`}</td></tr>`).join("")
    : `<tr><td colspan="4" class="empty">발급한 키가 없습니다.</td></tr>`;
  const whRows = recent.length ? recent.map((w) => `<li><span class="audit-action">${esc(w.event)}</span>
      <span class="audit-detail">${w.delivered_at ? "전송 완료" : w.attempts >= 6 ? `포기, ${esc(w.last_error)}` : `대기/재시도 ${w.attempts}회${w.last_error ? `, ${esc(w.last_error)}` : ""}`}</span>
      <span class="audit-meta">${esc(kstStamp(w.created_at, { year: false }))}</span></li>`).join("")
    : `<li class="empty">전송 이력이 없습니다.</li>`;
  const inner = `    ${fresh ? `<div class="invite-box"><p class="invite-box-title">새 API 키, <b>지금만 보입니다</b></p>
      <input type="text" class="invite-url" value="${esc(fresh)}" readonly data-select-all />
      <p class="panel-hint">이 값은 저장하지 않으므로 다시 볼 수 없습니다. 안전한 곳에 옮겨 두세요.
        잃어버리면 새 키를 발급하고 이 키를 폐기하면 됩니다.</p></div>` : ""}
    <section class="panel panel-accent"><h2 class="panel-title">키 발급</h2>
      <p class="panel-hint">API 호출은 무료입니다. 비용은 <b>알림톡 발송</b>에서만 발생합니다(현재 잔액 기준으로 차감).</p>
      <form method="post" action="${base}/admin/api" class="stack-form compact">
        <div class="form-two"><label>키 이름<input type="text" name="name" maxlength="60" placeholder="예: 사내 ERP 연동" autocomplete="name" /></label>
          <label>웹훅 주소 (선택)<input type="url" name="webhook_url" maxlength="300" placeholder="https://내서버/esign/webhook" /></label></div>
        <button class="btn btn-primary btn-sm">API 키 발급</button></form></section>
    <section class="panel"><h2 class="panel-title">발급된 키 <span class="badge badge-muted">${active.length} 사용 중</span></h2>
      <div class="table-scroll"><table class="admin-table">
        <thead><tr><th>키</th><th>상태</th><th>웹훅</th><th>관리</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="panel"><h2 class="panel-title">최근 웹훅 전송</h2>
      <p class="panel-hint">서명·거절·완료가 나면 등록한 주소로 즉시 알립니다. 실패하면 1·5·25·125분 간격으로 최대 6회 다시 시도합니다.
        요청에는 <code>x-esign-signature</code> 헤더가 붙으며, <code>HMAC-SHA256(서명키, "시각.본문")</code> 으로 검증할 수 있습니다.</p>
      <ul class="audit-list">${whRows}</ul></section>
    <section class="panel"><h2 class="panel-title">빠른 시작</h2>
      <pre class="code-block">curl -X POST ${esc(ORIGIN)}/api/v1/documents \
  -H "Authorization: Bearer ${esc(KEY_PREFIX)}..." \
  -H "content-type: application/json" \
  -d '{
    "title": "○○상가 임대차계약",
    "template": "b-lease",
    "variables": { "임대인": "김갑", "임차인": "이을", "보증금": "50,000,000" },
    "signers": [
      { "name": "김갑", "email": "gap@example.com" },
      { "name": "이을", "phone": "010-1234-5678" }
    ],
    "ordered": true
  }'</pre>
      <p class="panel-hint">응답의 <code>sign_url</code> 로 상대방이 가입 없이 바로 서명합니다. 전체 명세는 <a href="/api/v1/docs" target="_blank">/api/v1/docs</a>.</p></section>
    `;
  const body = await consoleShell(ctx, { title: "API 연동",
    sub: "우리 시스템에서 계약을 자동으로 만들고 보냅니다.",
    actions: `<a href="/api/v1/docs" target="_blank" class="btn btn-ghost btn-sm">API 문서</a>`,
    active: "api", body: inner });
  return html(layout({ title: "API 연동", assoc, base, user, body, csrf }));
}

// 전자계약 셀프 가입, 영업을 거치지 않고 바로 시작한다.
// 전자계약 독립 제품 화면의 브랜드. 상인회 껍데기(상점 아이콘·"상인회 플랫폼")를 쓰지 않는다.
export const esignProduct = async (db) => ({
  name: (await D.getSetting(db, "esign_brand")) || "전자계약",
  home: "/esign",
});

// ur-team.com/forms 의 '전자계약으로 보내기' 가 여기로 온다: /esign/start?form=f-…
// 로그인한 전자계약 관리자 → 그 양식으로 바로 계약서 작성 화면. 아니면 → 가입(이미 계정이 있으면 로그인)한 뒤 같은 자리로.
// 양식 아이디 모양만 통과시킨다, 다른 값은 그냥 서식 목록으로(열린 리다이렉트 없음).
async function libTitle(env, origin, id) {
  const it = (await libIndex(env, origin)).find((x) => x.id === id);
  return it ? it.title : "계약서";
}
export async function esignStart(ctx) {
  const { db, query, user } = ctx;
  const form = String(query.get("form") || "");
  const tpl = isLibId(form) ? form : "";
  if (user && user.association_id && (user.role === "ADMIN" || user.role === "STAFF")) {
    const a = await D.getAssociationById(db, user.association_id);
    if (a) return redirect(tpl ? `/t/${a.slug}/admin/documents/new?tpl=${tpl}` : `/t/${a.slug}/admin/templates#lib`);
  }
  return redirect(`/esign/signup${tpl ? `?form=${tpl}` : ""}`);
}

export async function esignSignupForm(ctx) {
  const { db, env, csrf, query, user } = ctx;
  if (user) return redirect("/account");
  const on = await selfSignupOn(db);
  const trial = parseInt((await D.getSetting(db, "esign_trial_credit")) || String(ESIGN_TRIAL_DEFAULT), 10);
  const body = on ? `<section class="section page-top"><div class="container narrow">
    <div class="auth-card panel">
      <div class="auth-head"><h1 class="auth-title">전자계약 시작하기</h1>
        <p class="auth-sub">1분이면 됩니다. 신용카드도 설치도 필요 없습니다.</p></div>
      ${flashOf(query)}
      ${isLibId(query.get("form") || "") ? `<div class="flash flash-ok">고르신 양식 <b>${esc(await libTitle(env, ctx.url && ctx.url.origin, query.get("form")))}</b>으로 가입 후 바로 계약서를 만들 수 있습니다.
        이미 계정이 있으면 <a href="/login?next=${encodeURIComponent(`/esign/start?form=${query.get("form")}`)}">로그인</a>하세요.</div>` : ""}
      <form method="post" action="/esign/signup" class="stack-form">
        ${isLibId(query.get("form") || "") ? `<input type="hidden" name="form" value="${esc(query.get("form"))}" />` : ""}
        <label>조직·상호 이름<input type="text" name="name" required maxlength="100" placeholder="예: ○○법무법인 · ○○공인중개사" autocomplete="organization" />
          <small class="field-note">계약서와 알림톡에 이 이름이 표시됩니다.</small></label>
        <div class="form-two">
          <label>담당자 이름<input type="text" name="admin_name" maxlength="60" placeholder="홍길동" autocomplete="name" /></label>
          <label>휴대폰 <small>(선택)</small><input type="tel" name="phone" maxlength="13" inputmode="numeric" placeholder="010-1234-5678" autocomplete="tel" /></label>
        </div>
        <label>이메일<input type="email" name="email" required maxlength="120" autocomplete="email" />
          <small class="field-note">이 주소로 로그인합니다.</small></label>
        <label>비밀번호<input type="password" name="password" required minlength="8" maxlength="200" autocomplete="new-password" />
          <small class="field-note">8자 이상</small></label>
        <label class="check check-tap"><input type="checkbox" name="agree" value="1" required />
          <a href="/terms" target="_blank">이용약관</a>과 <a href="/privacy" target="_blank">개인정보처리방침</a>에 동의합니다.</label>
        ${turnstileWidget(env)}
        <button class="btn btn-primary btn-block">무료로 시작하기</button>
      </form>
      <p class="auth-note">시작하면 표준 서식(임대차·용역·비밀유지·동의서)이 준비된 상태로 바로 계약서를 만들 수 있습니다.
        ${trial > 0 ? `<b>첫 계약 ${Math.floor(trial / Math.max(1, await contractPriceOf(db))).toLocaleString()}건은 무료</b>입니다. 그다음은 계약 1건 ${(await contractPriceOf(db)).toLocaleString()}원, 1,000원(10건)부터 카드로 충전합니다.` : `계약 1건 ${(await contractPriceOf(db)).toLocaleString()}원, 1,000원(10건)부터 카드로 충전합니다.`}</p>
      <p class="auth-note">이미 계정이 있으신가요? <a href="/login">로그인</a></p>
    </div></div></section>`
    : `<section class="section page-top"><div class="container narrow">
      <div class="auth-card panel"><div class="auth-head"><h1 class="auth-title">도입 문의</h1></div>
      <p class="panel-hint">지금은 셀프 가입을 받지 않고 있습니다. 아래로 문의해 주시면 계약서 양식까지 함께 옮겨 드립니다.</p>
      <p><a href="/apply?kind=esign" class="btn btn-primary btn-block">문의 남기기</a></p>
      <p class="auth-note">이미 계정이 있으신가요? <a href="/login">로그인</a></p></div></div></section>`;
  return html(layout({ title: "시작하기", body, csrf, base: "", product: await esignProduct(db),
    description: "가입 없이 링크로 서명하는 전자계약을 1분 만에 시작하세요.",
    scripts: turnstileScript(env) }));
}

// 전자계약 제품 소개 (플랫폼 공개 페이지), 상인회가 아닌 고객이 처음 만나는 화면.
// 상인회 랜딩과 섞으면 "우리는 상인회가 아닌데" 하고 나가 버린다. 따로 둔다.
export async function esignLanding(ctx) {
  const { db, csrf, query, url } = ctx;
  // site_name 은 상인회 플랫폼 이름이다, 전자계약 랜딩에 쓰면 상인회 간판이 그대로 걸린다
  const siteName = (await D.getSetting(db, "esign_brand")) || "전자계약";
  const origin = url.origin;
  const step = (n, t, d) => `<div class="es-step"><span class="es-n">${n}</span><div><h3>${esc(t)}</h3><p>${esc(d)}</p></div></div>`;
  // 요금은 운영사 콘솔에 넣은 값만 보여 준다. 안 정했으면 아예 안 띄운다,
  // 화면에는 있는데 실제로는 안 받는 금액이 제일 나쁘다.
  const prices = await planPrices(D.getSetting, db);
  const sendPrice = await priceOf(db, "alimtalk");
  const shown = PLAN_KEYS.filter((k) => prices[k] !== undefined);
  const priceSection = !shown.length ? "" : `
  <section class="section"><div class="container">
    <div class="section-head"><h2 class="section-title">얼마인가</h2></div>
    <div class="price-grid">${shown.map((k) => `<div class="price-card${k === "basic" ? " is-pick" : ""}">
      <h3>${esc(PLANS[k].label)}</h3>
      <p class="price-num">${prices[k] === 0 ? "0" : prices[k].toLocaleString()}<small>원 / 월</small></p>
      <p class="price-note">${prices[k] === 0 ? "계약서 만들기·서명받기·증적 모두 포함" : "부가세 별도"}</p>
    </div>`).join("")}</div>
    <p class="landing-lead">계약서를 만들고 서명받는 것 자체는 요금제에 포함됩니다.
      <b>알림톡 발송만 건당 ${sendPrice.toLocaleString()}원</b>으로 따로 계산합니다, 미리 충전해 두고 쓴 만큼 차감됩니다.
      계약 한 건에 서명자 1인당 3통(요청·본인확인·완료)이 나갑니다.</p>
    <p class="panel-hint">API 호출·증적 다운로드·위변조 검증에는 추가 요금이 없습니다.</p>
  </div></section>`;
  const body = `
  <section class="landing-hero es-hero"><div class="container">
    <p class="hero-eyebrow">가입 없이 링크 하나로, 전자계약</p>
    <h1 class="landing-title">계약서를 보내면,<br /><span>그 자리에서 서명</span>됩니다</h1>
    <p class="landing-lead">서명·도장 자리를 계약서 위에 놓고 링크를 보내면 끝입니다.
      상대방은 <b>가입도 앱 설치도 없이</b> 문자로 받은 링크에서 서명하고, 완료되면 양쪽 모두 증적을 받습니다.</p>
    <div class="hero-actions"><a href="/esign/signup" class="btn btn-primary btn-lg">무료로 시작하기</a>
      <a href="/api/v1/docs" class="btn btn-ghost btn-lg" target="_blank">API 문서 보기</a></div>
    <p class="hero-note">이미 쓰고 계신가요? <a href="/login">로그인</a></p>
    <p class="hero-note">계약을 받으신 분이라면, 문자·메일의 링크를 그대로 열어 주세요. 이 화면에서 로그인할 필요가 없습니다.</p>
  </div></section>

  <section class="section"><div class="container">
    <div class="section-head"><h2 class="section-title">보내고, 서명받고, 끝</h2></div>
    <div class="es-steps">
      ${step(1, "계약서 만들기", "표준 서식(임대차·용역·NDA·동의서)을 고르고 빈칸만 채웁니다. 쓰던 서식을 저장해 재사용할 수도 있습니다.")}
      ${step(2, "서명 자리 배치", "계약서 위를 클릭해 서명·도장·날짜·체크 자리를 놓습니다. 누가 어디에 채울지 사람별로 지정합니다.")}
      ${step(3, "링크 발송", "이름과 연락처만 넣으면 카카오 알림톡으로 각자의 서명 링크가 갑니다. 카톡을 안 쓰는 분께는 문자로 갑니다. 순서대로 받게 할 수도 있습니다.")}
      ${step(4, "본인확인 후 서명", "휴대폰 인증번호로 본인을 확인하고, 계약서 위에서 직접 서명하거나 도장을 찍습니다.")}
      ${step(5, "증적 확보", "체결되면 완성본·확인서·감사추적·검증절차가 한 벌(ZIP)로 남습니다. 소송에 그대로 제출할 수 있습니다.")}
    </div>
  </div></section>

  <section class="section section-alt"><div class="container">
    <div class="section-head"><h2 class="section-title">위변조를 어떻게 잡아내는가</h2></div>
    <div class="feature-grid">
      ${[["본문 해시", "계약서 한 글자만 바뀌어도 해시가 달라져 드러납니다"],
         ["Ed25519 봉인", "서명자·시각·IP·기기를 디지털 서명으로 봉인합니다"],
         ["입력값·좌표 봉인", "채운 값은 물론 '어느 자리에 채웠는지'까지 봉인해, 자리만 옮기는 조작도 탐지합니다"],
         ["서명 사슬", "각 서명이 직전 서명을 가리켜, 중간 기록을 지우면 사슬이 끊깁니다"],
         ["시점 앵커", "매일 사슬의 머리를 봉인해 '그 시점에 이미 존재했다'를 증명합니다"],
         ["공개키 공개", "공개키를 상시 공개해 누구나 직접 검증할 수 있습니다"],
        ].map(([t, d]) => `<div class="feature-card"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")}
    </div>
    <p class="panel-hint" style="margin-top:18px">
      공개키: <a href="/.well-known/esign-public-key" target="_blank"><code>/.well-known/esign-public-key</code></a> ·
      시점 앵커: <a href="/.well-known/esign-anchors" target="_blank"><code>/.well-known/esign-anchors</code></a></p>
  </div></section>

  <section class="section"><div class="container">
    <div class="section-head"><h2 class="section-title">우리 시스템에서 자동으로</h2></div>
    <p class="landing-lead">한 번의 호출로 계약서 생성·서명 링크 발급·발송까지 끝납니다. API 호출은 무료입니다.</p>
    <pre class="code-block">curl -X POST ${esc(origin)}/api/v1/documents \
  -H "Authorization: Bearer sk_live_..." \
  -H "content-type: application/json" \
  -d '{
    "title": "○○상가 임대차계약",
    "template": "b-lease",
    "variables": { "임대인": "김갑", "임차인": "이을", "보증금": "50,000,000" },
    "signers": [{ "name": "이을", "phone": "010-1234-5678" }]
  }'</pre>
    <p class="panel-hint">서명·거절·완료는 웹훅으로 즉시 알려 드립니다. 전체 명세: <a href="/api/v1/docs" target="_blank">/api/v1/docs</a></p>
  </div></section>

  <section class="section section-alt"><div class="container">
    <div class="section-head"><h2 class="section-title">받으신 계약이 진짜인지 확인</h2></div>
    <p class="landing-lead">확인서의 검증 코드를 넣으면 누구나 위변조 여부를 확인할 수 있습니다. 로그인은 필요 없습니다.</p>
    <form method="get" action="/verify" class="stack-form" style="max-width:420px">
      <label>검증 코드<input type="text" name="code" placeholder="확인서에 적힌 코드" required autocomplete="one-time-code" /></label>
      <button class="btn btn-primary btn-block">검증하기</button></form>
  </div></section>

  <section class="section section-alt"><div class="container">
    <div class="section-head"><h2 class="section-title">법적으로 유효한가</h2></div>
    <p class="landing-lead">유효합니다. 「전자문서 및 전자거래 기본법」 제4조는 전자문서가 종이 문서와 같은 효력을 가진다고 정하고,
      「전자서명법」 제3조는 <b>전자서명이라는 이유만으로 효력을 부인할 수 없다</b>고 정합니다.
      2020년 개정으로 공인인증서 독점이 폐지되어, 지금은 <b>본인 확인과 위변조 방지가 되는 방식</b>이면 됩니다.</p>
    <p class="landing-lead">그래서 이 서비스는 다툼이 생겼을 때 필요한 것을 남깁니다,
      <b>누가</b>(휴대폰 본인확인) <b>언제</b>(시점 앵커) <b>무엇에</b>(본문·입력값·좌표 해시) 서명했는지,
      그리고 <b>그 뒤로 바뀌지 않았다는 것</b>(Ed25519 봉인·서명 사슬)까지 한 벌로 묶어 드립니다.</p>
    <div class="honest-box">
      <h3>다만, 이건 안 됩니다</h3>
      <ul>
        <li><b>법으로 종이·공증을 요구하는 계약</b>은 대상이 아닙니다. 유언, 일부 가족관계 서류 등이 그렇습니다.</li>
        <li><b>인감증명서를 대신하지 않습니다.</b> 상대가 인감을 요구하면 별도로 받으셔야 합니다.</li>
        <li><b>국토부 부동산거래 전자계약시스템과는 다른 서비스</b>입니다. 그쪽이 필요한 거래는 그쪽을 쓰셔야 합니다.</li>
        <li>본인확인은 <b>휴대폰 번호 기준</b>입니다. 명의도용까지 막지는 못합니다,
          중요한 계약은 신분증 사본을 첨부로 함께 받으시길 권합니다.</li>
      </ul>
      <p>업종에 따라 요구되는 요건이 다를 수 있으니, 큰 금액의 계약은 법률 자문을 함께 받으시길 권합니다.</p>
    </div></div>
  </div></section>

  ${priceSection}

  <section class="section"><div class="container">
    <h2 class="section-title">지금 시작하세요</h2>
    <p class="landing-lead">1분이면 됩니다. 신용카드도 설치도 필요 없습니다.<br />
      쓰시던 계약서 양식을 옮겨 드리길 원하시면 문의를 남겨 주세요.</p>
    <div class="hero-actions">
      <a href="/esign/signup" class="btn btn-primary btn-lg">무료로 시작하기</a>
      <a href="/apply?kind=esign" class="btn btn-ghost btn-lg">도입 문의</a></div>
  </div></section>`;
  return html(layout({ title: "", base: "", user: ctx.user, body, csrf, scripts: CHAT_TAG(), product: { name: siteName, home: "/esign" },
    description: "가입 없이 링크로 서명하는 전자계약. 서명·도장 자리를 계약서 위에 놓고 보내면 그 자리에서 체결됩니다. 위변조 검증·증적 패키지·API 연동 지원." }));
}

// ================= 홈페이지 제작 서비스 (제품 소개) =================
// 파는 것은 "예쁜 홈페이지"가 아니라 "상담 신청이 쌓이는 화면"이다. 그래서 화면 자랑이 아니라
// DB 가 어떻게 들어오고 어떻게 관리되는지를 앞에 둔다.
export const homepageProduct = async (db) => ({
  name: (await D.getSetting(db, "homepage_brand")) || "가맹점 모집 홈페이지",
  home: "/homepage",
  mark: "storefront",
  links: [["/homepage", "소개"], ["/homepage#included", "구성"], ["/homepage#db", "상담 DB"]],
  cta: ["/apply?kind=franchise", "제작 문의"],
});

export async function homepageLanding(ctx) {
  const { db, csrf, user } = ctx;
  const product = await homepageProduct(db);
  const step = (n, t, d) => `<div class="es-step"><span class="es-n">${n}</span><div><h3>${esc(t)}</h3><p>${esc(d)}</p></div></div>`;
  // 요금은 운영사 콘솔에 넣은 값만 보여 준다. 안 정했으면 아예 안 띄운다,
  // 화면에는 있는데 실제로는 안 받는 금액이 제일 나쁘다.
  const prices = await planPrices(D.getSetting, db);
  const sendPrice = await priceOf(db, "alimtalk");
  const shown = PLAN_KEYS.filter((k) => prices[k] !== undefined);
  const priceSection = !shown.length ? "" : `
  <section class="section"><div class="container">
    <div class="section-head"><h2 class="section-title">얼마인가</h2></div>
    <div class="price-grid">${shown.map((k) => `<div class="price-card${k === "basic" ? " is-pick" : ""}">
      <h3>${esc(PLANS[k].label)}</h3>
      <p class="price-num">${prices[k] === 0 ? "0" : prices[k].toLocaleString()}<small>원 / 월</small></p>
      <p class="price-note">${prices[k] === 0 ? "계약서 만들기·서명받기·증적 모두 포함" : "부가세 별도"}</p>
    </div>`).join("")}</div>
    <p class="landing-lead">계약서를 만들고 서명받는 것 자체는 요금제에 포함됩니다.
      <b>알림톡 발송만 건당 ${sendPrice.toLocaleString()}원</b>으로 따로 계산합니다, 미리 충전해 두고 쓴 만큼 차감됩니다.
      계약 한 건에 서명자 1인당 3통(요청·본인확인·완료)이 나갑니다.</p>
    <p class="panel-hint">API 호출·증적 다운로드·위변조 검증에는 추가 요금이 없습니다.</p>
  </div></section>`;
  const body = `
  <section class="landing-hero es-hero"><div class="container">
    <p class="hero-eyebrow">프랜차이즈 · 가맹점 모집을 위한</p>
    <h1 class="landing-title">보고 나면<br /><span>연락처를 남기는</span> 홈페이지</h1>
    <p class="landing-lead">브랜드 소개부터 창업 비용·가맹 절차·상담 신청까지 한 장으로 이어지는 <b>가맹점 모집 랜딩페이지</b>를 만들어 드립니다.
      들어온 상담 신청은 그대로 <b>DB로 쌓이고</b>, 연락 상태까지 한 화면에서 관리합니다.</p>
    <div class="hero-actions"><a href="/apply?kind=franchise" class="btn btn-primary btn-lg">제작 문의하기</a>
      <a href="#included" class="btn btn-ghost btn-lg">구성 보기</a></div>
    <p class="hero-note">이미 쓰고 계신가요? <a href="/login">로그인</a></p>
  </div></section>

  <section class="section" id="included"><div class="container">
    <div class="section-head"><h2 class="section-title">한 장에 들어가는 것</h2>
      <p class="section-lead">완성된 페이지를 위에서 아래로 훑으면 이 순서입니다.
        필요 없는 줄은 끄고, 순서는 끌어서 바꿉니다.</p></div>
    <ol class="page-outline">
      ${[["히어로", "첫 화면에서 브랜드와 제안을 한 문장으로"],
         ["흐르는 띠", "핵심 숫자·강점을 반복 노출"],
         ["브랜드 소개", "왜 이 브랜드인지 설명하는 본문과 사진"],
         ["창업 강점", "점주가 궁금해하는 이유를 카드로"],
         ["점주 후기", "실제 운영자의 말이 가장 강한 근거"],
         ["메뉴·상품", "대표 상품을 사진·가격과 함께"],
         ["가맹 절차", "상담부터 오픈까지의 단계"],
         ["가맹 비용", "표로 정리 · 상담 전에는 가려 두기 가능"],
         ["상담 신청 폼", "이 페이지의 목적, 연락처 수집", true],
         ["매장 안내", "운영 중인 가맹점 목록과 지도"],
         ["자주 묻는 질문", "망설임을 미리 걷어내기"],
         ["고정 하단 바", "모든 페이지에서 전화·신청이 한 번에"],
        ].map(([t, d, key]) => `<li${key ? ' class="is-key"' : ""}><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}
    </ol>
  </div></section>

  <section class="section section-alt" id="db"><div class="container">
    <div class="section-head"><h2 class="section-title">상담 신청이 쌓이는 방식</h2></div>
    <div class="es-steps">
      ${step(1, "방문자가 폼을 채웁니다", "성함·연락처·희망 지역·창업 예산·유입 경로. 필요 없는 칸은 뺄 수 있습니다.")}
      ${step(2, "즉시 알림이 갑니다", "담당자에게 카카오 알림톡과 메일이 바로 갑니다. 신청자에게도 접수 확인 문자가 나갑니다.")}
      ${step(3, "DB로 저장됩니다", "신청 순서대로 목록에 쌓입니다. 같은 번호로 연달아 눌린 중복 신청은 걸러집니다.")}
      ${step(4, "연락 상태를 남깁니다", "신규 · 연락 완료 · 상담/방문 · 계약 · 보류, 어디까지 진행됐는지 한눈에 보입니다.")}
      ${step(5, "계약으로 잇습니다", "상담 건에서 바로 가맹계약서를 만들어 서명 링크를 보냅니다. 이름·번호를 다시 옮겨 적지 않습니다.")}
      ${step(6, "엑셀로 내려받습니다", "CSV 한 번이면 영업팀 시트로 그대로 옮겨집니다.")}
    </div>
    <p class="panel-hint" style="margin-top:18px">방문 수 대비 <b>전환율</b>과 <b>광고 출처별</b> 집계가 함께 나옵니다,
      어느 광고가 실제로 신청을 만들었는지 보고 예산을 옮기세요.
      인스타용·검색광고용 <b>문구를 따로 둔 랜딩</b>을 여러 벌 만들어 어느 쪽이 더 신청을 만드는지 나란히 비교할 수 있습니다.</p>
  </div></section>

  <section class="section"><div class="container">
    <div class="section-head"><h2 class="section-title">맡기고 끝이 아니라, 직접 고칩니다</h2>
      <p class="section-lead">문구 하나 바꾸려고 제작사에 메일을 쓰지 않습니다.</p></div>
    <div class="lede-pair">
      ${[["관리자가 직접 수정", "문구·순서·사진을 관리자 화면에서 바꿉니다. 사진은 올리면 바로 붙고, 수정 요청을 기다릴 필요가 없습니다."],
         ["초안으로 고치고 발행", "고치는 동안 손님에게는 옛 화면이 그대로 보입니다. 미리보기로 확인한 뒤 발행하세요."],
        ].map(([t, d]) => `<div class="lede"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")}
    </div>
    <p class="section-lead" style="margin-top:34px">그 밖에 따로 말씀하지 않아도 기본으로 들어갑니다.</p>
    <ul class="plain-list">
      ${[["모바일 우선", "가맹 문의는 대부분 휴대폰에서 옵니다. 고정 하단 바로 전화·신청이 어느 화면에서든 손끝에 있습니다."],
         ["우리 도메인 연결", "브랜드 도메인을 그대로 붙이고, 검색 노출 설정도 함께 잡아 드립니다."],
         ["개인정보 자동 파기", "상담에 필요한 항목만 받고, 처리 끝난 건은 정한 기간이 지나면 매일 자동으로 지웁니다."],
         ["스팸 차단", "봇 방지·허니팟·중복 제출 차단이 기본입니다. 쓰레기 DB가 쌓이지 않습니다."],
        ].map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}
    </ul>
  </div></section>

  <section class="section section-alt"><div class="container">
    <div class="section-head"><h2 class="section-title">제작은 이렇게 진행됩니다</h2></div>
    <div class="es-steps">
      ${step(1, "문의 · 상담", "브랜드와 모집 목표를 듣습니다. 지금 쓰시는 자료가 있으면 그대로 받습니다.")}
      ${step(2, "구성 확정", "어떤 섹션을 쓸지, 어떤 항목을 받을지 함께 정합니다.")}
      ${step(3, "제작 · 콘텐츠 반영", "문구와 사진을 넣어 초안을 올립니다. 바로 눈으로 보며 고칩니다.")}
      ${step(4, "오픈 · 인계", "도메인을 연결하고 관리자 계정을 드립니다. 이후 수정은 직접 하시면 됩니다.")}
    </div>
  </div></section>

  <section class="section"><div class="container">
    <h2 class="section-title">가맹점 모집, 화면부터 바꿔 보세요</h2>
    <p class="landing-lead">문의는 무료입니다. 브랜드 자료만 있으면 어떤 구성이 맞을지 먼저 잡아 드립니다.</p>
    <div class="hero-actions">
      <a href="/apply?kind=franchise" class="btn btn-primary btn-lg">제작 문의하기</a>
      <a href="/esign" class="btn btn-ghost btn-lg">전자계약도 보기</a></div>
  </div></section>`;
  return html(layout({ title: "", base: "", user, body, csrf, scripts: CHAT_TAG(), product,
    description: "프랜차이즈 가맹점 모집 랜딩페이지 제작. 브랜드 소개·가맹 절차·창업 비용·상담 신청을 한 장에 담고, 들어온 상담 신청은 DB로 관리합니다." }));
}

// 전자계약 전용 조직의 홈, 손님(계약 상대방)과 담당자 둘 다 여기로 들어온다.
async function esignHome(ctx) {
  const { db, assoc, base, user, csrf, query } = ctx;
  const notices = await D.listNotices(db, assoc.id, 3);
  const noticeHtml = notices.length ? `<section class="section section-alt"><div class="container">
    <h2 class="biz-section-title">공지</h2><ul class="notice-list">${notices.map((n) => `<li><a href="${base}/notices/${n.id}">
      <span class="notice-title">${esc(n.title)}</span><time>${esc(kstDate(n.created_at, "."))}</time></a></li>`).join("")}</ul></div></section>` : "";
  // 계약을 만드는 사람과 서명하는 사람이 같을 수 있다, 해당하는 입구를 모두 보여 준다
  const canManage = user && (user.role === "ADMIN" || user.role === "STAFF");
  const mine = !user
    ? `<a href="/login" class="btn btn-primary btn-lg">로그인</a>`
    : `${canManage ? `<a href="${base}/admin/documents" class="btn btn-primary btn-lg">계약 관리로</a>` : ""}
       <a href="${base}/sign" class="btn ${canManage ? "btn-ghost" : "btn-primary"} btn-lg">서명할 문서 보기</a>`;
  const body = `<section class="landing-hero"><div class="container">
      <p class="hero-eyebrow">${esc(assoc.name)}</p>
      <h1 class="landing-title">전자계약</h1>
      <p class="landing-lead">${esc(assoc.tagline || "종이 없이, 만나지 않고, 법적 효력 있는 계약을 체결합니다.")}</p>
      <div class="hero-actions">${mine}</div>
      <p class="hero-note">계약 상대방은 <b>가입 없이</b> 카카오톡·문자로 받은 링크로 바로 서명합니다.
        서명하실 분은 받으신 링크를 열어 주세요, 이 화면에서 로그인할 필요가 없습니다.</p>
    </div></section>
    <section class="section"><div class="container">
      <div class="section-head"><h2 class="section-title">계약이 끝나는 과정</h2></div>
      <div class="feature-grid">${[
        ["계약서 작성", "표준 서식을 고르고 빈칸만 채웁니다"],
        ["서명 자리 배치", "서명·도장·날짜 자리를 계약서 위에 놓습니다"],
        ["링크 발송", "상대방에게 카카오톡·문자로 서명 링크가 갑니다"],
        ["본인확인·서명", "휴대폰 인증 후 그 자리에서 서명·날인"],
        ["증적 확보", "확인서·감사추적·검증절차를 한 벌로 보관"],
        ["누구나 검증", "검증코드로 제3자가 위변조를 확인"],
      ].map(([t, d]) => `<div class="feature-card"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")}</div>
    </div></section>
    <section class="section section-alt"><div class="container">
      <div class="section-head"><h2 class="section-title">서명한 계약이 진짜인지 확인</h2></div>
      <p class="landing-lead">확인서에 적힌 검증 코드를 넣으면 누구나 위변조 여부를 확인할 수 있습니다.</p>
      <form method="get" action="/verify" class="stack-form" style="max-width:420px">
        <label>검증 코드<input type="text" name="code" placeholder="확인서에 적힌 코드" required autocomplete="one-time-code" /></label>
        <button class="btn btn-primary btn-block">검증하기</button></form>
    </div></section>
    ${noticeHtml}`;
  return html(layout({ title: assoc.name, assoc, base, user, body, csrf, activeNav: `${base}/`,
    description: `${assoc.name} 전자계약, 가입 없이 링크로 서명하고, 서명한 계약은 누구나 검증할 수 있습니다.` }));
}

// ================= 외부(비회원) 서명 =================
// 로그인 없이 링크만으로 들어오는 화면. 인증은 오직 HMAC 토큰 + (선택) 본인확인이다.
// 상인회 사이트의 레이아웃을 쓰되 로그인 메뉴는 의미가 없으므로 user=null 로 그린다.
export async function extSignForm(ctx) {
  const { db, env, params, query, csrf, url } = ctx;
  const signer = await resolveExtToken(db, env.SESSION_SECRET, params.token || "");
  if (!signer) return notFoundResponse(ctx);
  const d = await D.getDocument(db, signer.document_id);
  if (!d) return notFoundResponse(ctx);
  const assoc = await D.getAssociationById(db, d.association_id);
  if (!assoc) return notFoundResponse(ctx);
  const base = "";
  const to = `/esign/${encodeURIComponent(params.token)}`;
  await D.markExternalOpened(db, signer.id);
  await D.logDocEvent(db, { documentId: d.id, userId: -signer.id, actorName: signer.name, kind: "viewed",
    detail: "외부 서명자", ip: ctx.ip || "", userAgent: ctx.request.headers.get("user-agent") || "", dedupeMin: 10 });

  const shellPage = (inner, title) => html(layout({ title, assoc, base, user: null, body:
    `<section class="section page-top"><div class="container">
      <div class="ext-head"><p class="section-eyebrow">${esc(assoc.name)} · 전자서명</p>
        <h1 class="article-title">${esc(d.title)}</h1>
        <p class="ext-who">${esc(signer.name)}${signer.org ? ` <small>(${esc(signer.org)})</small>` : ""} 님께 서명을 요청했습니다.</p></div>
      ${inner}</div></section>`, csrf }));

  if (await D.hasSignedExt(db, d.id, signer.id)) {
    // 어두운 '완료' 화면 (디자인 시스템 v3 · 레퍼런스 '결제가 완료되었어요').
    // 서명 직후에도, 나중에 링크를 다시 열어도 같은 화면이다, 완료는 완료다.
    const rc = await D.requestCounts(db, d.id);
    const mine = (await D.listSignatures(db, d.id)).find((x) => x.external_id === signer.id);
    const tokenQ = encodeURIComponent(params.token);
    const allDone = rc.total > 0 && rc.signed >= rc.total;
    const when = d.due_date || String(d.created_at || "").slice(0, 10);
    return html(layout({ title: d.title, assoc, base, user: null, csrf, body: `<section class="done-screen"><div class="container">
      <h1 class="done-title">서명이 완료되었어요</h1>
      <article class="tk-card">
        <div class="tk-band"><span>${esc(ymdDow(when))}</span><b>${allDone ? "체결 완료" : `서명 ${rc.signed}/${rc.total}`}</b></div>
        <div class="tk-body">
          <div class="tk-row"><span>${esc(d.title)}</span><small>${rc.total ? `${rc.total}명` : ""}</small></div>
          <div class="tk-route">
            <div class="tk-pt is-text"><small>${esc(assoc.name)}</small><b>${esc(signer.name)}</b></div>
            <div class="tk-arrow" aria-hidden="true"><svg viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h20"/><path d="M17 2l5 5-5 5"/></svg></div>
            <div class="tk-pt"><small>서명함</small><b>${rc.signed}<span class="tk-of">/${rc.total || "-"}</span></b></div>
          </div>
        </div>
        <div class="tk-actions"><a class="btn btn-outline" href="/esign/${tokenQ}/paper">계약서 확인</a></div>
      </article>
      <ul class="done-notes">
        <li>서명하신 계약서는 그 순간 봉인되어 한 글자도 바꿀 수 없습니다.</li>
        <li>확인서는 등록하신 연락처로 보내드렸습니다.${mine ? ` 검증 번호는 <b>${esc(mine.verify_code)}</b> 입니다.` : ""}</li>
        <li>계약서·확인서·검증 방법이 담긴 증적 패키지는 분쟁 시 그대로 쓰실 수 있습니다.</li>
      </ul>
      <section class="done-next">
        <h3>증적 패키지도 받아 둘까요?</h3>
        <p class="done-sub">서명된 계약서 · 전자서명 확인서 · 감사 추적 · 검증 방법이 한 벌로 묶여 있습니다.</p>
        <a class="btn btn-outline" href="/esign/${tokenQ}/evidence"><b>증적 패키지</b><span>내려받기</span> <span aria-hidden="true">›</span></a>
      </section>
    </div></section>` }));
  }
  if (signer.declined_at)
    return shellPage(`<div class="flash flash-warn">이 계약의 서명을 거절하셨습니다.<br /><small>사유: ${esc(signer.decline_reason || "")}</small></div>`, d.title);
  if (d.closed) return shellPage(`<div class="flash flash-warn">마감된 문서입니다.</div>`, d.title);
  if (D.isPastDue(d)) return shellPage(`<div class="flash flash-warn">서명 기한(${esc(d.due_date)})이 지났습니다. 요청하신 분께 문의해 주세요.</div>`, d.title);
  const scans = await D.listDocPages(db, d.id);   // 올린 양식이면 이 그림들이 지면이다
  if (!(await D.canSignNowAny(db, d, { externalId: signer.id })))
    return shellPage(`<div class="flash flash-warn">순차 서명 문서입니다. 앞 순번의 서명이 끝나면 다시 이 링크로 들어와 주세요.</div>
      <div class="paper-wrap">${renderPaper(d.body, { scans, mediaUrl, fieldsFor: () => "" })}</div>`, d.title);

  // 본인확인, 연락처가 있으면 그쪽으로만 보낸다(링크가 유출돼도 서명은 완성되지 않는다)
  const needOtp = await otpRequired(db);
  const otpDone = needOtp ? await D.extOtpVerifiedRecently(db, signer.id) : true;
  const canReach = D.isValidPhone(signer.phone || "") || !!signer.email;
  const otpBlock = !needOtp || otpDone ? "" : `<section class="panel panel-accent otp-gate">
    <h2 class="panel-title">본인확인</h2>
    ${canReach ? `<p class="panel-hint">본인 확인을 위해 <b>${esc(D.isValidPhone(signer.phone) ? D.maskPhone(signer.phone) : maskEmail(signer.email))}</b> 로 인증번호를 보냅니다.</p>
      <div class="form-two">
        <form method="post" action="${to}/otp" class="stack-form compact"><button class="btn btn-ghost btn-sm">인증번호 받기</button></form>
        <form method="post" action="${to}/otp/verify" class="stack-form compact">
          <label>인증번호 6자리<input type="text" name="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="one-time-code" /></label>
          <button class="btn btn-primary btn-sm">확인</button></form></div>`
      : `<div class="flash flash-warn">연락처가 등록되어 있지 않아 본인확인을 할 수 없습니다. 요청하신 분께 문의해 주세요.</div>`}</section>`;

  const fields = await D.listFieldsWithValues(db, d.id);
  const docVer = await docVersion(d, fields);
  const reqs = await D.listRequestStatus(db, d.id);
  const exts = await D.listExternalSigners(db, d.id);
  const nameOf = (ref) => { if (ref < 0) { const e = exts.find((x) => x.id === -ref); return e ? e.name : ""; }
    const u = reqs.find((r) => r.id === ref); return u ? u.name : ""; };
  const myRef = -signer.id;
  const myFields = fields.filter((f) => !f.value && !f.image && (f.assignee === myRef || f.assignee === 0));
  const hasSignField = myFields.some((f) => f.kind === "sign");
  const docView = fields.length
    ? `<div class="paper-wrap">${renderPaper(d.body, { scans, mediaUrl, mode: otpDone ? "fill" : "view",
        fieldsFor: fieldsRenderer(fields.map((f) => (f.kind === "file" && f.image && f.assignee !== myRef ? { ...f, image: "" } : f)), // 서명 전에는 남이 올린 서류의 주소를 주지 않는다
          { mode: otpDone ? "fill" : "view", myId: myRef, nameOf }) })}</div>`
    : `<div class="doc-body">${docBody(d.body)}</div>`;
  const inner = `${flashOf(query)}${otpBlock}
    ${fields.length && otpDone ? `<div class="field-progress" id="fieldProgress"></div>
      <button type="button" class="btn btn-ghost btn-sm field-jump" id="fieldJump" hidden>다음 항목으로 이동 ↓</button>` : ""}
    ${fields.length ? plainRead(d.body) : ""}
    ${docView}
    ${d.attachment ? `<p class="doc-attach">계약서 원문: <a href="${esc(mediaUrl(d.attachment))}" target="_blank" rel="noopener">${esc(d.attachment_name || "계약서.pdf")}</a></p>` : ""}
    <details class="doc-hash"><summary>문서 지문 <code>${esc(String(d.content_hash).slice(0, 8))}…${esc(String(d.content_hash).slice(-8))}</code></summary>
      <p>이 계약서 내용으로 계산한 값입니다. 글자 하나만 바뀌어도 값이 달라지므로, 나중에 문서가 바뀌지 않았는지 이 값으로 확인할 수 있습니다.</p>
      <code>${esc(d.content_hash)}</code></details>
    ${otpDone ? `<form method="post" action="${to}" class="stack-form sign-form" id="signForm" enctype="multipart/form-data">
      ${hasSignField ? "" : `<label>서명<div class="sign-pad-wrap"><canvas id="signPad" class="sign-pad" width="600" height="200"></canvas><button type="button" class="btn btn-ghost btn-xs sign-clear" id="signClear">지우기</button></div></label>`}
      <input type="hidden" name="signature" id="signatureData" /><input type="hidden" name="fields" id="fieldValues" />
      ${fileInputs(myFields)}
      <label>서명자 성명<input type="text" name="signer_name" id="signerName" value="${esc(signer.name)}" required maxlength="60" autocomplete="name" /></label>
      <label class="check check-tap"><input type="checkbox" name="consent" value="1" required id="signConsent" /><input type="hidden" name="doc_version" value="${docVer}" /> 위 내용을 확인했으며 본인이 전자서명하는 데 동의합니다.</label>
      <button class="btn btn-primary btn-block" id="signSubmit">전자서명 제출</button>
      <p class="sign-why" id="signWhy">위 <b>동의</b>에 체크하면 제출할 수 있습니다.</p></form>` : ""}
    <p class="auth-note">서명 시 서명자·시각·IP·기기·문서해시가 기록되고 Ed25519 디지털 서명으로 봉인됩니다.
      서명이 끝나면 확인서를 ${signer.email ? esc(maskEmail(signer.email)) : "등록된 연락처"}로 보내드립니다.</p>
    <details class="decline-box"><summary>이 계약에 동의할 수 없습니다 (거절)</summary>
      <form method="post" action="${to}/decline" class="stack-form compact" data-confirm="거절하면 이 링크로는 더 이상 서명할 수 없습니다. 계속할까요?">
        <label>거절 사유<textarea name="reason" rows="3" required maxlength="300"></textarea></label>
        <button class="btn btn-ghost btn-sm">서명 거절</button></form></details>
    ${fields.length && otpDone ? `<div class="fd-back" id="fieldDialog" hidden><div class="fd-box">
      <h3 class="fd-title" id="fdTitle"></h3><div id="fdBody"></div>
      <div class="fd-actions"><button type="button" class="btn btn-ghost btn-sm" id="fdCancel">취소</button>
        <button type="button" class="btn btn-primary btn-sm" id="fdOk">확인</button></div></div></div>` : ""}`;
  const scripts = `<script src="${assetUrl("/js/sign.js")}" defer></script>` +
    (fields.length ? `<script src="${assetUrl("/js/paper.js")}" defer></script>` : "");
  return html(layout({ title: `서명: ${d.title}`, assoc, base, user: null, csrf, scripts, body:
    `<section class="section page-top"><div class="container">
      <div class="ext-head"><p class="section-eyebrow">${esc(assoc.name)} · 전자서명</p>
        <h1 class="article-title">${esc(d.title)}</h1>
        <p class="ext-who">${esc(signer.name)}${signer.org ? ` <small>(${esc(signer.org)})</small>` : ""} 님께 서명을 요청했습니다.</p></div>
      ${inner}</div></section>` }));
}
// 외부 서명자가 자기 계약의 완성본·증적을 받는 경로.
// 회원용 /documents/:id/* 는 로그인이 필요하므로 링크가 통하지 않는다, 토큰으로 여는 짝을 둔다.
async function extDocContext(ctx) {
  const signer = await resolveExtToken(ctx.db, ctx.env.SESSION_SECRET, ctx.params.token || "");
  if (!signer) return null;
  const doc = await D.getDocument(ctx.db, signer.document_id);
  if (!doc) return null;
  const assoc = await D.getAssociationById(ctx.db, doc.association_id);
  if (!assoc) return null;
  return { signer, doc, assoc };
}

export async function extPaper(ctx) {
  const c = await extDocContext(ctx);
  if (!c) return notFoundResponse(ctx);
  // 완성본에는 다른 서명자가 적은 값과 올린 서류가 들어 있다. 증적 패키지처럼 서명한 사람에게만 보여 준다 (2027-01-02)
  if (!(await D.hasSignedExt(ctx.db, c.doc.id, c.signer.id))) return redirect(`/esign/${encodeURIComponent(ctx.params.token || "")}`);
  const { doc: d, assoc } = c;
  const scans = await D.listDocPages(ctx.db, d.id);   // 올린 양식이면 이 그림들이 지면이다
  const fields = await D.listFieldsWithValues(ctx.db, d.id);
  const reqs = await D.listRequestStatus(ctx.db, d.id);
  const exts = await D.listExternalSigners(ctx.db, d.id);
  const parties = await D.listDocParties(ctx.db, d.id);
  const rc = await D.requestCounts(ctx.db, d.id);
  const done = rc.total > 0 && rc.signed === rc.total;
  const nameOf = (ref) => { if (ref < 0) { const e = exts.find((x) => x.id === -ref); return e ? e.name : ""; }
    const u = reqs.find((r) => r.id === ref); return u ? u.name : ""; };
  const body = `<section class="section page-top"><div class="container">
    <div class="dash-head no-print"><div><p class="section-eyebrow">${esc(assoc.name)} · 완성본</p><h1 class="dash-title">${esc(d.title)}</h1>
      <p class="dash-sub"><a href="/esign/${esc(ctx.params.token)}">← 돌아가기</a> · 서명 ${rc.signed}/${rc.total}${done ? " · 체결 완료" : " · 진행 중"}</p></div>
      <div class="dash-head-actions"><button type="button" class="btn btn-primary btn-sm" data-print>인쇄 · PDF로 저장</button>
        ${done ? `<a href="/esign/${esc(ctx.params.token)}/evidence" class="btn btn-ghost btn-sm">증적 패키지</a>` : ""}</div></div>
    ${sealNote(fields, assoc ? assoc.name : "")}
    <div class="paper-wrap">${renderPaper(d.body, { scans, mediaUrl,
      fieldsFor: fieldsRenderer(fields, { mode: "view", nameOf, parties }), watermark: done ? "" : "미완성" })}</div></div></section>
    <style>@media print{@page{size:A4;margin:0}body{background:#fff}}</style>`;
  return html(layout({ title: `${d.title}, 완성본`, assoc, base: "", user: null, body, csrf: ctx.csrf,
    scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script>` }));
}

export async function extEvidence(ctx) {
  const c = await extDocContext(ctx);
  if (!c) return notFoundResponse(ctx);
  // 서명하기 전에는 내주지 않는다. 다른 서명자의 기록이 들어 있고, 링크는 아직 본인확인을 거치지 않았다.
  if (!(await D.hasSignedExt(ctx.db, c.doc.id, c.signer.id))) return notFoundResponse(ctx);
  // 자기가 서명한 계약의 증거는 본인도 가져갈 수 있어야 한다 (한쪽만 증거를 쥐면 안 된다)
  const { zip, filename } = await buildEvidence(ctx.env, ctx.db, c.doc, c.assoc);
  return new Response(zip, { headers: { "content-type": "application/zip",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`, "cache-control": "no-store" } });
}

const maskEmail = (e) => { const [a, b] = String(e || "").split("@"); return b ? `${a.slice(0, 2)}${"*".repeat(Math.max(1, a.length - 2))}@${b}` : ""; };

// 증적 패키지, 소송·분쟁에 그대로 낼 수 있는 한 벌(ZIP). 서명자도 자기 계약 것은 받을 수 있다.
export async function documentEvidence(ctx) {
  const { db, env, assoc, user, params } = ctx;
  const d = await D.getDocument(db, Number(params.id));
  if (!d || d.association_id !== assoc.id) return notFoundResponse(ctx);
  // 역할 목록에 값을 하나 더했다고 권한이 조용히 늘어나면 안 된다, 허용 역할을 명시한다.
  // 부서를 켠 조직에서는 '담당자라서 본다' 가 자기 부서 안에서만 성립한다.
  // 서명자는 그대로다, 남의 부서 계약이어도 자기가 서명할 계약은 봐야 한다.
  const isAdmin = (user.role === "ADMIN" || user.role === "STAFF" || user.role === "SUPERADMIN")
    && D.canSeeDoc(assoc, user, d);
  // 묶음에는 서명한 사람 모두의 기록이 들어 있다. 회원 전체가 대상인 문서에서는 관리자만 받고,
  // 회원은 자기 확인서(검증 페이지)로 자기 서명을 증명한다.
  if (!isAdmin && !(await D.isNamedSigner(db, d.id, user.id))) return notFoundResponse(ctx);
  const { zip, filename } = await buildEvidence(env, db, d, assoc);
  return new Response(zip, { headers: {
    "content-type": "application/zip",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    "cache-control": "no-store",
  } });
}

// 지면에 놓인 필드를 페이지별로 뿌리는 헬퍼. fields 는 값(value/image)이 붙어 있을 수 있다.
// 계약서에 발신자 직인이 찍혀 있으면 그 사실을 종이에도 적는다.
// 이 문서를 받은 제3자는 도장 두 개를 보고 "둘 다 서명했다" 로 읽는다, 한쪽은 서명이 아니다.
// 첨부 자리는 폼 안에 진짜 <input type=file> 을 하나씩 둔다.
// 파일을 JSON 에 base64 로 실으면 10MB 가 13MB 로 부풀고, 휴대폰에서 그대로 멈춘다.
// 화면에는 안 보이고, 지면의 그 칸을 누르면 이 입력을 대신 연다(paper.js).
const fileInputs = (fields) => (fields || []).filter((f) => f.kind === "file")
  .map((f) => `<input type="file" id="ff-${f.id}" name="file_${f.id}" accept="image/*,application/pdf" hidden />`).join("");

export const sealNote = (fields, orgName = "") => {
  const n = (fields || []).filter((f) => f.auto === "seal" && (f.image || f.value)).length;
  if (!n) return "";
  return `<p class="seal-note">이 계약서의 도장 ${n}곳은 <b>${esc(orgName || "보내는 쪽")}</b>이 발송 전에 찍은 <b>직인</b>입니다.
    상대방의 전자서명이 아니며, 어느 서명자의 봉인에도 들어가지 않습니다.
    상대방의 서명은 서명 자리에 있고, 그 진위는 확인서·증적 패키지로 검증합니다.</p>`;
};

// <script> 안에 넣는 JSON. 사람이 적은 글의 '<' 가 태그로 읽히지 않게 한다.
const jsonIn = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

function fieldsRenderer(fields, { mode, myId = 0, nameOf = () => "", parties = {} }) {
  return (page) => fields.filter((f) => f.page === page).map((f) => {
    const val = f.value || f.image ? { value: f.value || "", imageUrl: f.image ? mediaUrl(f.image) : "" } : null;
    // 아직 사람이 정해지지 않은 자리는 그 자리의 이름으로 보여 준다, 빈칸으로 두면
    // 배치해 놓고도 누구 몫인지 알 수 없다.
    const who = f.auto === "seal" ? "우리 직인"
      : f.assignee ? nameOf(f.assignee) : f.slot > 0 ? D.partyLabel(parties, f.slot) : "";
    return fieldBox(f, { mode, val, mine: mode === "fill" && !val && (f.assignee === myId || f.assignee === 0), assigneeName: who });
  }).join("");
}

// 필드 배치 편집기, "여기에 서명, 여기에 도장" 을 관리자가 직접 지면 위에 놓는다.
export async function adminDocFields(ctx) {
  const { db, assoc, base, user, params, query, csrf } = ctx;
  const d = await docOf(ctx, params.id);
  if (!d || d.association_id !== assoc.id) return notFoundResponse(ctx);
  const sigs = await D.requestCounts(db, d.id);
  const signedAny = (await D.listSignatures(db, d.id)).length > 0;
  const scans = await D.listDocPages(db, d.id);   // 올린 양식이면 이 그림들이 지면이다
  const reqs = await D.listRequestStatus(db, d.id);
  const parties = await D.listDocParties(db, d.id);   // { 1: "임대인", … }
  // 값까지 함께 읽는다, 우리 직인은 놓는 즉시 찍히므로, 값을 안 읽으면 배치 화면에서
  // 도장이 안 보여 "안 찍혔나" 싶어진다.
  const fields = await D.listFieldsWithValues(db, d.id);
  const extForName = await D.listExternalSigners(db, d.id);
  const nameOf = (ref) => { if (ref < 0) { const e = extForName.find((x) => x.id === -ref); return e ? e.name : ""; }
    const u = reqs.find((r) => r.id === ref); return u ? u.name : ""; };
  const paper = renderPaper(d.body, { scans, mediaUrl, mode: "edit", fieldsFor: fieldsRenderer(fields, { mode: "edit", nameOf, parties }) });
  // 이미 서명이 시작된 문서는 지면을 바꿀 수 없다, 서명자가 본 화면과 달라지면 봉인의 의미가 사라진다
  if (signedAny) {
    const b = `<section class="dash"><div class="container">
      <div class="dash-head"><div><h1 class="dash-title">필드 배치, ${esc(d.title)}</h1></div></div>
      <div class="flash flash-warn">이미 서명이 시작된 문서입니다. 서명자가 확인한 지면이 바뀌면 안 되므로 배치를 수정할 수 없습니다.</div>
      <p><a href="${base}/admin/documents/${d.id}" class="btn btn-ghost btn-sm">← 문서로</a></p>
      <div class="paper-wrap">${renderPaper(d.body, { scans, mediaUrl, fieldsFor: fieldsRenderer(fields, { mode: "view", nameOf, parties }) })}</div></div></section>`;
    return html(layout({ title: "필드 배치", assoc, base, user, body: b, csrf, scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script>` }));
  }
  const palette = Object.entries(FIELD_KINDS).map(([k, v], i) =>
    `<button type="button" class="fp-item${i === 0 ? " on" : ""}" data-kind="${esc(k)}">${esc(v.label)}</button>`).join("");
  // 외부 서명자는 음수(-id)로 구분한다, 회원 id 와 겹치지 않는 이름공간
  const extList = await D.listExternalSigners(db, d.id);
  // 보내기 전 초안에는 서명자가 아직 없다. 그래서 사람이 아니라 **자리**로 놓는다,
  // '첫 번째 당사자의 서명', '두 번째 당사자의 도장'. 누가 그 자리인지는 보내기 화면에서 정한다.
  const assigneeOpts = d.draft
    ? `<option value="0" data-name="">누구나(먼저 서명하는 사람)</option>` +
      Array.from({ length: MAX_SLOTS }, (_, i) => {
        const label = esc(D.partyLabel(parties, i + 1));
        return `<option value="slot${i + 1}" data-name="${label}">${label}</option>`;
      }).join("")
    : `<option value="0" data-name="">누구나(먼저 서명하는 사람)</option>` +
      reqs.map((r) => `<option value="${r.id}" data-name="${esc(r.name)}">${esc(r.name)}</option>`).join("") +
      extList.map((e) => `<option value="${-e.id}" data-name="${esc(e.name)}">${esc(e.name)} (외부)</option>`).join("");
  const body = await consoleShell(ctx, { title: d.title, active: "documents",
    eyebrow: `전자계약 · ${d.draft ? "서명 자리 놓기" : "필드 배치"}`,
    sub: d.draft
      ? `<a href="${base}/admin/documents/write?doc=${d.id}">← 계속 쓰기</a> · 아직 보내지 않은 계약서`
      : `<a href="${base}/admin/documents/${d.id}">← 문서로</a> · 서명 대상 ${sigs.total}명`,
    body: `
    <p class="fp-hint">놓을 종류를 고른 뒤 <b>계약서 위를 누르면</b> 그 자리에 필드가 생깁니다. 끌어서 옮기고, 오른쪽 아래 손잡이로 크기를 조절하세요.
      ${d.draft
        ? "아직 보내기 전이라 서명자가 정해지지 않았습니다. 그래서 사람 대신 <b>몇 번째 당사자</b>로 놓아 둡니다, 누가 그 자리인지는 보내기 화면에서 정합니다."
        : "각 필드는 <b>누가 채울지</b> 지정할 수 있습니다."}
      도장 자리는 <b>우리 직인</b>으로 지정하면 ${assoc.seal_media ? "저장할 때 바로 찍힙니다" : "자동으로 찍힙니다, 다만 아직 등록된 직인이 없습니다"}.</p>
    <!-- 계약서가 세 화면 넘게 길다. 도구와 저장 단추가 맨 위에 고정돼 있지 않으면,
         두 번째 장에 필드를 놓은 뒤 저장하려고 다시 맨 위까지 올라가야 한다. -->
    <div class="fp-dock">
      <div class="fp-bar">${palette}</div>
      <div class="fp-props" id="fieldProps" hidden>
        <span class="badge badge-info" id="fpKind"></span>
        <label>이름표<input type="text" id="fpLabel" maxlength="20" placeholder="예: 임차인 서명" /></label>
        <label>${d.draft ? "누구 자리" : "담당 서명자"}<select id="fpAssignee">${assigneeOpts}</select></label>
        <!-- 자리를 고른 순간 그 자리를 뭐라고 부를지 바로 묻는다. '1번째 당사자' 는 배치하는
             사람에게 아무것도 말해 주지 않는다, 계약서는 임대인·임차인으로 말한다. -->
        <label class="fp-partyname" id="fpPartyWrap" hidden>이 자리의 이름
          <input type="text" id="fpPartyName" maxlength="20" placeholder="예: 임대인" autocomplete="off" /></label>
        <label class="check-inline"><input type="checkbox" id="fpReq" checked /> 필수</label>
        <!-- 도장 자리에만 뜬다. 회사는 계약마다 서명하지 않는다, 직인이 이미 찍힌 계약서를 보낸다. -->
        <label class="check-inline fp-seal" id="fpSealWrap" hidden><input type="checkbox" id="fpSeal" /> 우리 직인</label>
        <button type="button" class="btn btn-ghost btn-sm" id="fpDel">삭제</button>
      </div>
      <form method="post" action="${base}/admin/documents/${d.id}/fields" id="fieldsForm" class="fp-save">
        <input type="hidden" name="fields" id="fieldsData" />
        <input type="hidden" name="parties" id="partiesData" />
        <button class="btn btn-primary">배치 저장</button></form>
    </div>
    <div class="paper-wrap">${paper}</div>
    <script type="application/json" id="fieldKinds">${jsonIn(FIELD_KINDS)}</script>
    <script type="application/json" id="partyNames">${jsonIn(parties)}</script>` });
  return html(layout({ title: "필드 배치", assoc, base, user, body, csrf, scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script>` }));
}

// 완성본, 채워진 값이 모두 박힌 계약서. 브라우저 인쇄(PDF로 저장)로 그대로 받을 수 있다.
export async function documentPaper(ctx) {
  const { db, assoc, base, user, params, csrf } = ctx;
  const d = await D.getDocument(db, Number(params.id));
  if (!d || d.association_id !== assoc.id) return notFoundResponse(ctx);
  // 역할 목록에 값을 하나 더했다고 권한이 조용히 늘어나면 안 된다, 허용 역할을 명시한다.
  // 부서를 켠 조직에서는 '담당자라서 본다' 가 자기 부서 안에서만 성립한다.
  // 서명자는 그대로다, 남의 부서 계약이어도 자기가 서명할 계약은 봐야 한다.
  const isAdmin = (user.role === "ADMIN" || user.role === "STAFF" || user.role === "SUPERADMIN")
    && D.canSeeDoc(assoc, user, d);
  // 회원 전체가 대상인 문서는 서명한 사람만 완성본을 본다(그 전에는 서명 화면에서 본문을 본다).
  if (!isAdmin && !(await D.isNamedSigner(db, d.id, user.id)) && !(await D.hasSigned(db, d.id, user.id))) return notFoundResponse(ctx);
  const scans = await D.listDocPages(db, d.id);   // 올린 양식이면 이 그림들이 지면이다
  const fields = await D.listFieldsWithValues(db, d.id);
  const reqs = await D.listRequestStatus(db, d.id);
  const rc = await D.requestCounts(db, d.id);
  const done = rc.total > 0 && rc.signed === rc.total;
  const extNames = await D.listExternalSigners(db, d.id);
  const parties = await D.listDocParties(db, d.id);
  const nameOf = (ref) => { if (ref < 0) { const e = extNames.find((x) => x.id === -ref); return e ? e.name : ""; }
    const u = reqs.find((r) => r.id === ref); return u ? u.name : ""; };
  const paper = renderPaper(d.body, { scans, mediaUrl,
    fieldsFor: fieldsRenderer(fields, { mode: "view", nameOf, parties }),
    watermark: done ? "" : "미완성",
  });
  const backTo = isAdmin ? `${base}/admin/documents/${d.id}` : `${base}/sign`;
  const body = `<section class="section page-top"><div class="container">
    <div class="dash-head no-print"><div><p class="section-eyebrow">전자계약 · 완성본</p><h1 class="dash-title">${esc(d.title)}</h1>
      <p class="dash-sub"><a href="${backTo}">← 돌아가기</a> · 서명 ${rc.signed}/${rc.total}${done ? " · 체결 완료" : " · 진행 중"}</p></div>
      <div class="dash-head-actions"><button type="button" class="btn btn-primary btn-sm" data-print>인쇄 · PDF로 저장</button></div></div>
    ${sealNote(fields, assoc.name)}
    <div class="paper-wrap">${paper}</div></div></section>
    <style>@media print{@page{size:A4;margin:0}body{background:#fff}}</style>`;
  return html(layout({ title: `${d.title}, 완성본`, assoc, base, user, body, csrf, scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script>` }));
}

// 전자서명 확인서, 분쟁 시 제출용. 검증 코드만 있으면 누구나 열람·인쇄할 수 있다(제3자 확인 목적).
export async function certificatePage(ctx) {
  const { db, env, params, csrf } = ctx;
  const sig = await D.getSignatureByCode(db, params.code || "");
  if (!sig) return notFoundResponse(ctx);
  const doc = await D.getDocument(db, sig.document_id);
  const assoc = doc ? await D.getAssociationById(db, doc.association_id) : null;
  const v = await verifySignature(env, sig, doc);
  // 계약서에 발신자 직인이 함께 찍혀 있는가, 있으면 그것이 서명이 아님을 확인서에도 적는다
  const sealed = doc ? (await D.listFieldsWithValues(db, doc.id)).some((f) => f.auto === "seal" && f.image) : false;
  const verifyUrl = `${ORIGIN}/verify/${encodeURIComponent(sig.verify_code)}`;
  const row = (k, val) => `<tr><th>${esc(k)}</th><td>${val}</td></tr>`;
  const body = `<section class="section page-top"><div class="container narrow cert-sheet">
    <div class="cert-head">
      <h1 class="article-title">전자서명 확인서</h1>
      <p class="cert-issuer">${esc(assoc ? assoc.name : "")}</p>
      <p class="cert-verdict">${v.valid
        ? '<span class="badge badge-ok">유효, 봉인·본문 모두 무결</span>'
        : '<span class="badge badge-no">위변조 의심, 아래 항목을 확인하세요</span>'}</p>
    </div>
    <table class="verify-table cert-table">
      ${row("문서 제목", esc(doc ? doc.title : "(삭제됨)"))}
      ${row("서명자", esc(sig.signer_name) + (sig.external_id ? ' <span class="badge badge-info">외부 서명자</span>' : ""))}
      ${row("서명 일시", esc(kstStamp(sig.signed_at)))}
      ${row("본인확인 수준", { identity: '실명 본인확인 <span class="badge badge-ok">최상</span>', otp: '휴대폰 인증번호 확인 <span class="badge badge-ok">강화</span>' }[sig.verify_level] || '계정 로그인 <span class="badge badge-muted">기본</span>')}
      ${row("서명 IP", esc(sig.ip))}
      ${row("서명 기기", `<small>${esc((sig.user_agent || "").slice(0, 120))}</small>`)}
      ${row("문서 해시 (SHA-256)", `<code class="cert-hash">${esc(sig.content_hash)}</code>`)}
      ${row("봉인값 (Ed25519)", `<code class="cert-hash">${esc(sig.record_hash)}</code>`)}
      ${row("본문 무결성", v.contentOk ? "원본과 일치" : "변경됨")}
      ${row("입력값·서명 위치", v.fieldsChecked ? (v.fieldsOk ? "원본과 일치" : "변경됨") : "해당 없음")}
      ${row("봉인 무결성", v.sealOk ? "무결" : "손상")}
      ${row("검증 코드", `<code>${esc(sig.verify_code)}</code>`)}
      ${doc && doc.attachment ? row("첨부 계약서", esc(doc.attachment_name || "계약서.pdf")) : ""}
    </table>
    ${sig.signature_image ? `<div class="cert-sign"><p class="mini-label">서명</p><img src="${esc(mediaUrl(sig.signature_image))}" alt="서명 이미지" /></div>` : ""}
    <div class="cert-foot">
      <div class="cert-verify-row">
        <div class="cert-qr-box"><div id="certQr" data-url="${esc(verifyUrl)}" aria-label="검증 주소 QR"></div><span class="cert-qr-cap">스캔하면 검증</span></div>
        <div>
          <p>이 확인서의 진위는 아래 주소에서 누구나 다시 확인할 수 있습니다.</p>
          <p><a href="${esc(verifyUrl)}"><code>${esc(verifyUrl)}</code></a></p>
        </div>
      </div>
      <p class="cert-note">본 확인서는 서명 시점의 서명자·시각·접속 IP·문서 해시를 Ed25519 전자서명으로 봉인한 기록입니다.
        문서 본문이 한 글자라도 바뀌면 해시가 달라져 “변경됨”으로 표시됩니다.
        이 확인서가 확인하는 것은 <b>위 서명자 한 사람의 전자서명</b>입니다.${sealed
        ? " 계약서에 함께 찍힌 발신자 <b>직인</b>은 보내는 쪽이 발송 전에 찍은 표시이며, 이 확인 범위에 들어가지 않습니다."
        : ""}</p>
    </div>
    <div class="cert-actions no-print"><button type="button" class="btn btn-primary btn-sm" data-print>인쇄 · PDF 저장</button>
      <a class="btn btn-ghost btn-sm" href="/verify/${esc(sig.verify_code)}">검증 페이지</a></div>
  </div></section>`;
  return html(layout({ title: "전자서명 확인서", assoc, body, csrf,
    scripts: `<script src="${assetUrl("/js/qr.js")}" defer></script><script src="${assetUrl("/js/cert-qr.js")}" defer></script>` }));
}

// 서명 공개키 공개, 제3자가 우리 서버를 믿지 않고도 봉인을 독립 검증할 수 있게 한다.
// (개인키는 절대 나가지 않는다. 공개키만 노출되며, 이는 공개되어야 정상이다.)
export async function esignPublicKey(ctx) {
  const { env } = ctx;
  const jwk = await publicKeyJwk(env);
  const fp = await publicKeyFingerprint(env);
  return text(JSON.stringify({ algorithm: "Ed25519", use: "verify", fingerprint: fp, key: jwk,
    note: "전자서명 봉인 검증용 공개키입니다. record_hash 를 이 키로 Ed25519 검증하세요." }, null, 2),
    200, { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600" });
}

// 사슬 앵커 공개, 제3자가 "언제 시점에 어떤 서명들이 존재했는지"를 확인할 수 있다.
export async function esignAnchors(ctx) {
  const { db, env } = ctx;
  const rows = await D.listAnchors(db, 60);
  const checked = await Promise.all(rows.map(async (a) => ({
    anchored_at: a.anchored_at, head_hash: a.head_hash, signatures: a.sig_count,
    seal_valid: await verifyAnchor(env, a), external_timestamp: !!a.external,
  })));
  return text(JSON.stringify({ note: "각 시점의 서명 사슬 머리(head)입니다. 해당 시각에 이미 그 서명들이 존재했음을 증명합니다.", anchors: checked }, null, 2),
    200, { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=600" });
}

// 공개 검증
export async function verifyPage(ctx) {
  const { db, env, params, query, csrf } = ctx;
  const code = params.code || query.get("code") || "";
  const sig = code ? await D.getSignatureByCode(db, code) : null;
  let inner;
  if (!sig) {
    inner = `<div class="flash flash-err">해당 검증 코드의 서명 기록을 찾을 수 없습니다.</div>
      <form method="get" action="/verify" class="stack-form"><label>검증 코드<input type="text" name="code" value="${esc(code)}" autocomplete="one-time-code" /></label><button class="btn btn-primary btn-sm">검증</button></form>`;
  } else {
    const doc = await D.getDocument(db, sig.document_id);
    const v = await verifySignature(env, sig, doc);
    const badge = v.valid ? '<span class="badge badge-ok">유효한 서명</span>' : '<span class="badge badge-no">위변조 의심</span>';
    inner = `<div class="verify-result">${badge}
      <table class="verify-table"><tr><th>문서</th><td>${esc(doc ? doc.title : "(삭제됨)")}</td></tr>
      <tr><th>서명자</th><td>${esc(sig.signer_name)}${sig.external_id ? ' <span class="badge badge-info">외부 서명자</span>' : ""}</td></tr>
      <tr><th>서명 시각</th><td>${esc(kstStamp(sig.signed_at))} <span class="tz">KST</span></td></tr>
      <tr><th>봉인(Ed25519)</th><td>${v.sealOk ? "무결" : "손상"}</td></tr><tr><th>문서 본문</th><td>${v.contentOk ? "원본 일치" : "변경됨"}</td></tr>
      <tr><th>입력값·서명 위치</th><td>${v.fieldsChecked ? (v.fieldsOk ? "원본 일치" : "변경됨") : "해당 없음"}</td></tr>
      <tr><th>알고리즘</th><td>${esc(algorithm)}</td></tr></table></div>`;
  }
  const body = `<section class="section page-top"><div class="container narrow"><h1 class="article-title">전자서명 검증</h1>${inner}</div></section>`;
  return html(layout({ title: "문서 진위확인", body, csrf, noIndex: true, user: ctx.user, product: await esignProduct(db) }));
}

// ================= 슈퍼관리자 =================
// ================= 조직 한 곳만 모아 보기 =================
// 조직 하나에 대한 일이 여섯 탭에 흩어져 있었다, 주소는 조직 탭, 크레딧은 정산 탭,
// 사용량은 또 다른 탭. 고객사 한 곳을 손보려면 화면을 세 번 갈아타야 했다.
// 여기서는 그 조직에 대한 모든 것을 한 화면에 모은다. 고쳐도 이 화면에 남는다.
// 개설·복제 양쪽에서 쓰는 연락처 칸. 셋 다 선택 입력이지만 **개설 화면에서 받아 두는 것**이 중요하다,
// 시작 공지의 "사무실(02-...)로 연락 주세요" 문장이 이 번호를 그대로 인용하고, 바닥글·지도·동의서
// 안내문도 여기서 값을 가져간다. 나중에 설정 화면에서 채우면 이미 게시된 공지에는 번호가 없는 채로 남는다.
const CONTACT_FIELDS = `<div class="form-divider">연락처 <small>(선택, 지금 넣으면 시작 공지에 번호가 함께 박혀 나갑니다)</small></div>
        <div class="form-two"><label>대표 전화<input type="text" name="phone" maxlength="40" placeholder="예: 02-586-1234" autocomplete="tel" /></label>
          <label>대표 이메일<input type="email" name="org_email" maxlength="120" placeholder="예: office@example.com" /></label></div>
        <label>주소 <small>(바닥글과 찾아오는 길에 나옵니다)</small>
          <input type="text" name="address" maxlength="200" placeholder="예: 서울 서초구 방배로 00" autocomplete="street-address" /></label>`;

export async function superOrg(ctx) {
  const { db, user, query, csrf, params, env } = ctx;
  const id = parseInt(params.id, 10);
  const a = Number.isFinite(id) ? await D.getAssociationById(db, id) : null;
  if (!a) return notFoundResponse(ctx);
  const K = kindById(a.kind);
  const here = `/super/org/${a.id}`;
  const ret = `<input type="hidden" name="return" value="${esc(here)}" />`;

  const [aliases, admins, usageAll, notifyAll, balance, ownPrice, basePrice, lastActs, demoStamps] = await Promise.all([
    D.listSlugAliases(db).catch(() => []),
    D.listAllAdmins(db).catch(() => []),
    D.usageByAssociation(db).catch(() => []),
    D.platformMessageUsage(db).catch(() => []),
    D.getBalance(db, a.id).catch(() => 0),
    D.getUnitPrice(db, a.id).catch(() => 0),
    priceOf(db, "alimtalk"),
    D.lastActivityByAssociation(db).catch(() => []),
    D.demoSeedStamps(db).catch(() => []),
  ]);
  const myAliases = aliases.filter((r) => r.association_id === a.id).map((r) => r.slug);
  const myAdmins = admins.filter((u) => u.association_id === a.id);
  const use = usageAll.find((u) => u.id === a.id) || { members: 0, media_count: 0, storage: 0 };
  const msg = notifyAll.find((u) => u.id === a.id) || { sent: 0, revenue: 0, charged: 0 };
  const lastAt = (lastActs.find((r) => r.aid === a.id) || {}).last_at || "";
  const demoAt = (demoStamps.find((r) => r.aid === a.id) || {}).seeded_at || "";
  const planOpts = (cur) => PLAN_KEYS.map((k) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(PLANS[k].label)}</option>`).join("");
  const days = lastAt ? Math.floor((Date.now() - Date.parse(lastAt.includes("T") ? lastAt : lastAt.replace(" ", "T") + "Z")) / 86400000) : null;

  const stat = (n, label, hint) => `<div class="stat-card left"><div class="stat-top"><span class="stat-label">${esc(label)}</span></div>
    <span class="stat-num">${n}</span>${hint ? `<div class="stat-delta mut">${hint}</div>` : ""}</div>`;

  const body = `<section class="dash dash-shell"><div class="container">
    <div class="dash-head"><div>
      <p class="section-eyebrow"><a href="/super#s-home" data-goto="home">← 고객사 목록</a></p>
      <h1 class="dash-title">${esc(a.name)}
        <span class="badge ${K.badge}">${esc(K.label)}</span>
        ${a.active ? '<span class="badge badge-ok">활성</span>' : '<span class="badge badge-no">비활성</span>'}</h1>
      <p class="dash-sub">공개 주소 <a href="/t/${esc(a.slug)}" target="_blank">${esc(prettyPath(`/t/${a.slug}`))}</a>
        · ${days === null ? "활동 없음" : days <= 0 ? "오늘 활동" : `${days}일 전 활동`}</p></div>
      <div class="dash-head-actions">
        <a href="/t/${esc(a.slug)}/admin" class="btn btn-primary btn-sm">관리 화면 열기</a>
        <a href="/t/${esc(a.slug)}" target="_blank" class="btn btn-ghost btn-sm">고객이 보는 화면</a></div></div>
    ${flashOf(query)}
    <div class="console-grid">${superMenu("home")}
    <div class="console-main nx-org">
    <div class="stat-cards">
      ${stat(use.members, "회원", "명")}
      ${stat(use.media_count, "사진", `${fmtBytes(use.storage)}`)}
      ${stat(balance.toLocaleString(), "알림톡 잔액", "원")}
      ${stat((msg.sent || 0).toLocaleString(), "누적 발송", `매출 ${(msg.revenue || 0).toLocaleString()}원`)}
    </div>

    <section class="panel"><h2 class="panel-title">주소</h2>
      <form method="post" action="/super/association/${a.id}/slug" class="stack-form compact">${ret}
        <label class="mini-label">공개 주소 <small>(영문 소문자·숫자·하이픈)</small>
          <span class="slug-row"><span class="slug-pre">/t/</span>
          <input type="text" name="slug" value="${esc(a.slug)}" pattern="[a-z0-9\-]+" maxlength="40" required /></span></label>
        <button class="btn btn-ghost btn-sm">주소 바꾸기</button></form>
      ${myAliases.length ? `<p class="panel-hint">옛 주소 ${myAliases.map((x) => `<code>${esc(prettyPath("/t/" + x))}</code>`).join(" · ")} 로 들어와도 자동으로 넘어옵니다.</p>`
        : `<p class="panel-hint">주소를 바꿔도 옛 주소로 들어온 분은 새 주소로 저절로 넘어가요.</p>`}
      <div class="form-divider">고객사 전용 주소</div>
      <form method="post" action="/super/association/${a.id}/domain" class="stack-form compact">${ret}
        <label class="mini-label">이 고객사만 쓰는 주소 <small>(한글 주소도 돼요. Cloudflare 에 먼저 연결해 주세요)</small>
          <input type="text" name="domain" value="${esc(prettyDomain(a.custom_domain || ""))}" placeholder="예: seocho-market.kr, 방배카페골목.kr" /></label>
        <button class="btn btn-ghost btn-sm">저장</button></form>
      ${a.custom_domain ? `<p class="panel-hint">연결됨 · <a href="https://${esc(a.custom_domain)}" target="_blank">${esc(prettyDomain(a.custom_domain))}</a>${
        prettyDomain(a.custom_domain) !== a.custom_domain ? ` · 영문으로는 <code>${esc(a.custom_domain)}</code> (Cloudflare 와 네이버에는 이 주소로 등록)` : ""} · www 붙은 주소도 여기로 옵니다</p>` : ""}
    </section>

    <section class="panel"><h2 class="panel-title">유형·요금제</h2>
      <p class="panel-hint">유형을 바꾸면 <b>보이는 메뉴와 관리 화면이 통째로 달라집니다.</b> 데이터는 지워지지 않습니다.</p>
      <form method="post" action="/super/association/${a.id}/kind" class="stack-form compact">${ret}
        <label class="mini-label">제품 유형<select name="kind">${KIND_KEYS.map((k) =>
          `<option value="${k}"${(a.kind || "merchant") === k ? " selected" : ""}>${esc(KINDS[k].label)}</option>`).join("")}</select></label>
        <label class="mini-label">업종 문구 <small>(랜딩형 제품에만 적용)</small><select name="preset">${PRESET_KEYS.map((k) =>
          `<option value="${k}"${(a.preset || "franchise") === k ? " selected" : ""}>${esc(PRESETS[k].label)}</option>`).join("")}</select></label>
        <button class="btn btn-ghost btn-sm">유형 저장</button></form>
      <div class="form-divider">요금제</div>
      <form method="post" action="/super/association/${a.id}/plan" class="stack-form compact">${ret}
        <label class="mini-label">플랜<select name="plan">${planOpts(a.plan || "free")}</select></label>
        <button class="btn btn-ghost btn-sm">변경</button></form>
    </section>

    ${await superBillingPanel(db, a, ret)}

    <section class="panel"><h2 class="panel-title">알림톡 <span class="badge ${autoNotifyOn(a) ? "badge-ok" : "badge-muted"}">자동화 ${autoNotifyOn(a) ? "켜짐" : "꺼짐"}</span> <span class="badge ${balance > 0 ? "badge-ok" : "badge-no"}">잔액 ${balance.toLocaleString()}원</span></h2>
      ${autoNotifyOn(a) ? "" : `<p class="panel-hint"><b>자동으로 보내지 않는 곳이에요.</b> 관리자가 서명 링크를 카톡이나 문자로 직접 보내요. 고장이 아니고, 켜는 것은 고객사 관리자가 자기 화면에서 정해요.</p>`}
      <p class="panel-hint">${balance > 0
        ? `지금 단가로 약 <b>${Math.floor(balance / Math.max(1, ownPrice || basePrice)).toLocaleString()}건</b> 보낼 수 있어요.`
        : "<b>잔액이 없어 알림톡이 나가지 않아요.</b>"}
        충전 신청이 들어오면 <a href="/super#s-money" data-goto="money">알림톡·정산</a>에서 승인해요.</p>
      <form method="post" action="/super/association/${a.id}/unit-price" class="stack-form compact">${ret}
        <label class="mini-label">이 고객사만의 한 건 값 (원) <small>(0이면 기본 ${basePrice.toLocaleString()}원)</small>
          <input type="number" name="unit_price" value="${ownPrice || 0}" min="0" max="1000" /></label>
        <button class="btn btn-ghost btn-sm">단가 저장</button></form>
    </section>

    <section class="panel"><h2 class="panel-title">관리자 계정 <span class="badge badge-muted">${myAdmins.length}명</span></h2>
      ${myAdmins.length ? `<ul class="admin-mini">${myAdmins.map((u) => `<li><span title="${esc(u.name)}">${esc(u.email)}</span>
        <form method="post" action="/super/admin/${u.id}/reset-password" data-confirm="${esc(u.email)} 의 임시 비밀번호를 발급할까요?&#10;기존 비밀번호는 즉시 무효가 됩니다.">${ret}
          <button class="btn btn-xs btn-ghost">임시 비밀번호</button></form></li>`).join("")}</ul>`
        : `<p class="panel-hint"><b>관리자 계정이 없습니다.</b> 이 조직은 아무도 로그인할 수 없는 상태입니다.</p>`}
    </section>

    ${K.usesLanding || (a.kind || "merchant") === "merchant" ? `<section class="panel"><h2 class="panel-title">내용 채우기</h2>
      <p class="panel-hint"><b>시작 세트</b>는 실전용입니다, 비어 있는 항목만 채우고 있는 것은 건드리지 않습니다.
        <b>데모</b>는 영업 소개용 가짜 데이터라 <b>기존 내용을 지우고</b> 덮어씁니다.</p>
      <span class="pill-row">
        <form method="post" action="/super/association/${a.id}/starter" class="inline-form"
          data-confirm="'${esc(a.name)}' 에 시작 세트를 넣을까요?&#10;&#10;첫 공지 3건과 가입 동의서를 넣습니다. 이미 있는 것은 건드리지 않습니다.">${ret}
          <button class="btn btn-ghost btn-sm">시작 세트 넣기</button></form>
        <form method="post" action="/super/association/${a.id}/demo" class="inline-form"
          data-confirm="'${esc(a.name)}' 을(를) 데모용 샘플로 채웁니다.&#10;&#10;이 조직의 기존 점포·공지·행사·게시글이 모두 삭제됩니다. (다른 조직은 영향 없음)&#10;&#10;계속할까요?">${ret}
          <button class="btn btn-ghost btn-sm">${demoAt ? "데모 다시 채우기" : "데모 채우기"}</button></form></span>
      <p class="panel-hint">${demoAt
        ? `데모 적용 ${esc(kstStamp(demoAt, { year: false }))}`
        : '<span class="demo-stamp is-none">데모 미적용</span>'}</p>
      ${`<div class="form-divider">지도 키</div>
      <form method="post" action="/super/association/${a.id}/mapkey" class="stack-form compact">${ret}
        <label class="mini-label">이 고객사만 다른 지도 키 쓰기 <small>(비우면 함께 쓰는 키)</small>
          <input type="text" name="map_client_id" value="${esc(a.map_client_id || "")}" placeholder="공용이면 비워 두세요" /></label>
        <button class="btn btn-ghost btn-sm">저장</button></form>`}
    </section>` : ""}

    <section class="panel panel-warn"><h2 class="panel-title">닫기와 삭제</h2>
      <form method="post" action="/super/association/${a.id}/toggle" class="inline-form"
        data-confirm="${a.active ? `'${esc(a.name)}' 을(를) 닫으면 고객이 보는 화면이 열리지 않습니다. 계속할까요?` : `'${esc(a.name)}' 을(를) 다시 열까요?`}">${ret}
        <button class="btn btn-ghost btn-sm">${a.active ? "화면 닫기" : "다시 열기"}</button></form>
      <p class="panel-hint">화면 닫기는 언제든 되돌릴 수 있어요. 자료는 그대로 두고 화면만 닫아요.</p>
      <details class="danger-del"><summary class="btn btn-ghost btn-sm">영구 삭제</summary>
        <form method="post" action="/super/association/${a.id}/delete"
          data-confirm="정말 '${esc(a.name)}' 을(를) 삭제할까요?&#10;&#10;점포·회원 계정·공지·게시글·서명 기록이 모두 사라지며 되돌릴 수 없습니다.">
          <p class="del-warn">되돌릴 수 없습니다. 확인용으로 주소 <code>${esc(a.slug)}</code> 를 입력하세요.</p>
          <input type="text" name="confirm_slug" placeholder="${esc(a.slug)}" required autocomplete="off" />
          <button class="btn btn-xs btn-danger">영구 삭제</button></form></details>
    </section>
    </div></div>
  </div></section>`;
  return html(layout({ title: `${a.name} · 고객사`, console: "super", user, body, csrf }));
}

// 빠른 찾기(console.js)가 여는 이름 목록: 고객사와 광고주의 이름과 그 화면 주소만. 운영사 로그인이 있어야 열린다.
export async function superFind(ctx) {
  const { db } = ctx;
  const [orgs, ads, gads, meta] = await Promise.all([D.listAllAssociations(db).catch(() => []),
    import("./ads.js").then((A) => A.listClients(db)).catch(() => []), import("./googleAds.js").then((G) => G.listAccounts(db)).catch(() => []),
    import("./metaAds.js").then((M) => M.listAccounts(db)).catch(() => [])]);
  const items = [...orgs.map((a) => ({ t: a.name, h: `/super/org/${a.id}`, k: "고객사" })),
    ...ads.map((c) => ({ t: c.name || c.naver_name, h: `/super/ads#c-${c.customer_id}`, k: "네이버 광고" })),
    ...gads.map((a) => ({ t: a.name, h: `/super/gads#g-${String(a.customer_id).replace(/\D/g, "")}`, k: "구글 광고" })),
    ...meta.map((a) => ({ t: a.name, h: `/super/meta#m-${a.account_id}`, k: "메타 광고" }))].filter((x) => x.t).slice(0, 1000);
  return new Response(JSON.stringify({ items }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

export async function superConsole(ctx) {
  const { db, env, user, query, csrf } = ctx;
  // 서로 상관없는 조회는 한꺼번에 띄워 두고, 쓰는 자리에서 받는다(차례로 기다리면 조회 수만큼 느려짐).
  // 실패는 원래 자리에서 그대로 드러나게, 여기서는 '처리 안 된 실패' 경고만 막는다.
  const early = (p) => { p.catch(() => {}); return p; };
  const pre = {
    ps: early(D.platformStats(db)), list: early(D.listAllAssociations(db)), audit: early(D.listAudit(db, null, 15)),
    apps: early(D.listApplications(db, "pending")), notes: early(D.listApplicationNotes(db)), lastAct: early(D.lastActivityByAssociation(db)),
    supers: early(D.listSuperAdmins(db)), chain: early(D.listSignatureChain(db)), anchor: early(D.lastAnchor(db)),
    months: early(D.settlementMonths(db)), settings: early(D.getSetting(db, "platform_mode")),
  };
  const ps = await pre.ps;
  const list = await pre.list;
  const auditLog = await pre.audit;
  const pendingApps = await pre.apps;
  // 보조 정보(데모 시각·영업 메모·마지막 활동·관리자 목록)는 하나가 실패해도
  // 콘솔 전체가 500 으로 죽지 않게 각각 감쌉니다. 상인회 목록·승인 같은 본 기능은
  // 못 쓰게 되면 안 되는 화면이기 때문입니다. 실패한 항목은 화면에 그대로 알립니다.
  const loadWarnings = [];
  const soft = async (label, fn, fallback) => {
    try { return await fn(); } catch (e) {
      loadWarnings.push(`${label}: ${String((e && e.message) || e).slice(0, 200)}`);
      return fallback;
    }
  };
  const appNotes = await soft("영업 기록", () => pre.notes, []);
  const lastAct = new Map((await soft("마지막 활동", () => pre.lastAct, [])).map((r) => [r.aid, r.last_at]));
  const platformMode = (await D.getSetting(db, "platform_mode")) === "1";
  const siteName = (await D.getSetting(db, "site_name")) || "상인회 플랫폼";
  const operator = (await D.getSetting(db, "operator")) || "";
  const contactEmail = (await D.getSetting(db, "contact_email")) || "";
  const contactPhone = (await D.getSetting(db, "contact_phone")) || "";
  // 있으면 좋은 것, 꺼져 있어도 서비스는 돈다. 값 자체는 보여 주지 않는다(시크릿).
  const wired = [
    ["봇 차단(캡차)", !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET), "TURNSTILE_SITE_KEY · TURNSTILE_SECRET", "셀프 가입·문의 폼에 Cloudflare Turnstile 이 붙습니다. 없어도 폼은 정상 동작합니다."],
    ["네이버 지도", !!env.NAVER_MAP_CLIENT_ID, "NAVER_MAP_CLIENT_ID", "상인회 홈의 점포 지도. 지도가 안 뜨면 Maps 콘솔의 Web 서비스 URL 에 이 사이트 도메인이 등록됐는지 확인하세요."],
    ["사진 직접 서빙", !!env.MEDIA_PUBLIC_BASE, "MEDIA_PUBLIC_BASE", "R2 버킷에 공개 도메인을 켜고 그 주소를 워커 변수에 넣으면 사진이 워커를 거치지 않고 CDN 직행합니다."],
    ["방문 통계", !!env.CF_ANALYTICS_TOKEN, "CF_ANALYTICS_TOKEN", "Cloudflare Web Analytics 에서 사이트를 추가하고 발급된 토큰을 넣으면 모든 페이지에 자동 삽입됩니다."],
    ["카드 자동결제 (토스페이먼츠)", B.tossKeys(env).ready, "TOSS_CLIENT_KEY · TOSS_SECRET_KEY",
      "홈페이지 고객에게 초기 제작비와 월 이용료를 카드로 받습니다. 토스페이먼츠 자동결제(빌링) 계약이 된 상점의 API 개별 연동 키가 필요합니다. test_ 키를 넣으면 실제 돈이 빠지지 않는 시험 결제가 됩니다."],
    ["지도에서 가게 찾기 (카카오)", !!String(env.KAKAO_REST_KEY || "").trim(), "KAKAO_REST_KEY",
      "카카오 개발자센터에서 앱을 만들고 <b>REST API 키</b>를 넣으면, 관리자가 점포 정보를 채울 때 가게 이름만으로 주소·전화·업종·좌표가 채워집니다. 같은 키로 <b>가게 사진 찾기</b>도 함께 열립니다."],
    ["지도에서 가게 찾기 (네이버)", !!(String(env.NAVER_SEARCH_ID || "").trim() && String(env.NAVER_SEARCH_SECRET || "").trim()), "NAVER_SEARCH_ID · NAVER_SEARCH_SECRET",
      "네이버 개발자센터에서 <b>검색 API</b> 애플리케이션을 만들어 Client ID·Secret 을 넣습니다. <b>소상공인은 네이버에만 등록한 경우가 많아, 카카오에 없는 가게가 여기서 나옵니다.</b> 둘 다 넣으면 두 곳을 함께 찾아 한 줄로 합쳐 보여 줍니다. (지도를 그리는 NAVER_MAP_CLIENT_ID 와는 다른 키입니다)"],

  ];
  const supers = await soft("슈퍼 계정 목록", () => pre.supers, []);
  const superPanel = `<section class="panel"><h2 class="panel-title">이 콘솔에 들어올 수 있는 계정 <span class="badge ${supers.length > 1 ? "badge-wait" : "badge-ok"}">${supers.length}개</span></h2>
    <p class="panel-hint">운영사 계정만 들어올 수 있어요. 고객사 관리자나 사장님 계정으로는 주소를 직접 넣어도 열리지 않아요.
      ${supers.length > 1 ? " <b>계정이 둘 이상입니다, 모르는 계정이 있으면 즉시 확인하세요.</b>" : ""}</p>
    <ul class="wire-list">${supers.map((u) => `<li class="is-on"><span class="wire-dot" aria-hidden="true"></span>
      <div><b>${esc(u.email)}</b> <span class="badge ${u.totp_enabled ? "badge-ok" : "badge-muted"}">${u.totp_enabled ? "2단계 인증 사용" : "2단계 인증 없음"}</span>
        <p>${esc(u.name || "")} · 생성 ${esc(kstDate(u.created_at))}</p></div></li>`).join("")}</ul>
    ${supers.some((u) => !u.totp_enabled) ? `<p class="panel-hint">이 계정이 뚫리면 <b>모든 고객사</b>의 자료가 열려요. <a href="/account">계정 설정</a>에서 2단계 인증을 켜 두는 것이 좋아요.</p>` : ""}</section>`;
  const keyRows = await Promise.all(STORED_KEYS.map(async (k) => [...k, await storedKeyHint(db, k[0]).catch(() => "")]));
  const wiredPanel = `<details class="panel panel-fold"><summary class="panel-title">있으면 좋은 것 <span class="badge ${wired.every((w) => w[1]) ? "badge-ok" : "badge-muted"}">${wired.filter((w) => w[1]).length}/${wired.length} 켜짐</span></summary>
    <p class="panel-hint">모두 선택 사항입니다. 꺼져 있어도 사이트는 정상 동작합니다. <b>열쇠는 <a href="#s-keys" data-goto="keys">키와 연결</a> 에서 붙여넣습니다.</b>
      그 밖의 값은 <b>Workers &amp; Pages → 이 워커 → Settings → Variables</b> 에서 넣습니다.</p>
    <ul class="wire-list">${wired.map(([label, on, keys, help]) => `<li class="${on ? "is-on" : ""}">
      <span class="wire-dot" aria-hidden="true"></span>
      <div><b>${esc(label)}</b> <span class="badge ${on ? "badge-ok" : "badge-muted"}">${on ? "켜짐" : "안 켜짐"}</span>
        <p>${esc(help)}</p><code>${esc(keys)}</code></div></li>`).join("")}</ul></details>`;
  // ----- 알림톡 재판매: 판매단가·템플릿·충전 승인·매출 -----
  const [pendCredits, notifyUsage, unitPrice] = await Promise.all([
    D.listPendingCreditOrders(db), D.platformMessageUsage(db), priceOf(db, "alimtalk"),
  ]);
  // 알림톡은 심사받은 문구와 정확히 일치해야 발송된다, 등록할 원문을 그대로 보여 주고,
  // 받은 코드를 여기 적게 한다. 문구를 화면에서 바로 복사할 수 있어야 등록이 어긋나지 않는다.
  // pending 문구는 아직 제품이 보내지 않는다. 진행도에서 빼야 '다 됐다' 가 사실이 된다.
  const tplEntries = Object.entries(TEMPLATES);
  const tplLive = tplEntries.filter(([, t]) => !t.pending);
  const tplVals = await Promise.all(tplEntries.map(([, t]) => D.getSetting(db, t.key)));
  const tplInputs = tplEntries.map(([kind, t], i) =>
    `<label class="mini-label">${esc(t.label)}${t.pending
      ? ' <span class="badge badge-muted">아직 제품에 없음</span>'
      : tplVals[i] ? ' <span class="badge badge-ok">등록됨</span>' : ' <span class="badge badge-wait">미등록</span>'}
      <input type="text" name="${esc(t.key)}" value="${esc(tplVals[i] || "")}" maxlength="60" placeholder="${t.pending ? "등록하지 않아도 됩니다" : "카카오 심사 통과 코드"}" /></label>`).join("");
  const tplGuide = tplEntries.map(([kind, t]) => `<details class="tpl-reg"><summary>${esc(t.label)} <code>${esc(t.key)}</code>${tplVals[tplEntries.findIndex(([k]) => k === kind)] ? "" : ", 미등록"}</summary>
      ${t.pending
        ? `<p class="flash flash-warn">이 문구는 <b>아직 제품에서 발송되지 않습니다.</b> 카카오에 올리지 마세요,
            공지를 알림톡으로 보내는 기능을 만들 때, 카카오 요구대로 <b>목적별(회비·총회·투표…)로 나눠</b> 다시 등록해야 합니다.</p>`
        : `<p class="panel-hint">아래 문구를 <b>그대로</b> 카카오 비즈니스 채널에 등록하세요. 한 글자라도 다르면 발송이 거절됩니다.</p>`}
      <pre class="code-block" data-select-all>${esc(t.body)}</pre>
      <p class="panel-hint">변수: ${t.vars.map((v) => `<code>#{${esc(v)}}</code>`).join(" ")}${t.button ? ` · 버튼: <b>${esc(t.button)}</b> (웹링크)` : " · 버튼 없음"}</p></details>`).join("");
  const tplDone = tplEntries.filter(([, t], i) => !t.pending && tplVals[i]).length;
  const mode = await billingMode(db);
  const baseCost = await costOf(db, "alimtalk");
  const selfSignup = (await D.getSetting(db, "esign_self_signup")) !== "0";
  const trialCredit = parseInt((await D.getSetting(db, "esign_trial_credit")) || String(ESIGN_TRIAL_DEFAULT), 10) || 0;
  const SIGNUP_DAILY_MAX_UI = 20;
  const creditRows = pendCredits.length ? pendCredits.map((o) => `<tr><td>${esc(o.assoc_name)}</td><td>${o.amount.toLocaleString()}원</td>
    <td>${esc(o.depositor || "-")}<br /><small>${esc(kstStamp(o.created_at, { year: false }))}</small></td>
    <td class="actions-cell">
      <form method="post" action="/super/credit/${o.id}" class="inline-form" data-confirm="입금을 확인했습니다. ${o.amount.toLocaleString()}원을 충전할까요?"><input type="hidden" name="action" value="approve" /><button class="btn btn-xs btn-primary">입금 확인·충전</button></form>
      <form method="post" action="/super/credit/${o.id}" class="inline-form" data-confirm="반려할까요?"><input type="hidden" name="action" value="reject" /><button class="btn btn-xs btn-ghost">반려</button></form></td></tr>`).join("")
    : `<tr><td colspan="4" class="empty">대기 중인 충전 신청이 없습니다.</td></tr>`;
  const totalRevenue = notifyUsage.reduce((a, u) => a + (u.revenue || 0), 0);
  const totalCharged = notifyUsage.reduce((a, u) => a + (u.charged || 0), 0);
  const totalSent = notifyUsage.reduce((a, u) => a + (u.sent || 0), 0);
  // ----- 전자서명 키·사슬 상태 (보안) -----
  const keyMode = keyStorage(env);
  const keyFp = await publicKeyFingerprint(env).catch(() => "(확인 불가)");
  const chain = verifyChain(await pre.chain);
  const otpOn = (await D.getSetting(db, "esign_otp")) === "1";
  const anchor = await pre.anchor;

  // ----- 개통 상태 -----
  // 예전에는 이 값들로 '개통 체크리스트'를 그렸지만, 항목마다 제 집이 생기면서
  // (알림톡 화면·정기 작업 패널·시크릿 옮기기 패널) 같은 말을 두 번 하는 목록이 됐다.
  // 크론이 실제로 돌고 있는가, 등록이 안 되면 아무 일도 안 일어나는데 화면엔 표시가 없었다.
  // 5분짜리 웹훅 작업이 가장 빠른 신호다. 20분 넘게 소식이 없으면 등록이 안 된 것으로 본다.
  const cronRuns = {};
  for (const job of Object.keys(CRON_JOBS)) {
    try { cronRuns[job] = JSON.parse((await D.getSetting(db, cronRunKey(job))) || "null"); } catch { cronRuns[job] = null; }
  }
  const CRON_STALE_MS = 20 * 60 * 1000;
  const lastTick = cronRuns.webhooks && Date.parse(cronRuns.webhooks.at);
  const cronAlive = !!(lastTick && Date.now() - lastTick < CRON_STALE_MS);
  // 정기 작업 상태, 개통이 끝난 뒤에도 크론이 조용히 죽는 일은 계속 생길 수 있다.
  // "언제 마지막으로 돌았나"를 늘 보이게 두는 것이 유일한 방어다.
  const agoText = (iso) => {
    const ms = Date.now() - Date.parse(iso);
    if (!(ms >= 0)) return esc(iso);
    const m = Math.floor(ms / 60000);
    if (m < 1) return "방금";
    if (m < 60) return `${m}분 전`;
    const h = Math.floor(m / 60);
    return h < 48 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`;
  };
  // 얼마에 팔지는 코드가 정할 일이 아니다. 여기 넣은 값만 제품 소개에 나오고,
  // 비워 두면 요금 안내 자체가 나오지 않는다, 안 받는 값이 화면에 뜨는 것보다 낫다.
  const prices = await planPrices(D.getSetting, db);
  const pricePanel = `<section class="panel"><h2 class="panel-title">요금제 <span class="badge ${Object.keys(prices).length ? "badge-ok" : "badge-muted"}">${Object.keys(prices).length ? "공개 중" : "비공개"}</span></h2>
    <p class="panel-hint">여기 넣은 금액이 <a href="/esign" target="_blank">제품 소개 화면</a>의 요금 안내에 그대로 나갑니다.
      <b>비워 두면 요금 안내가 나오지 않습니다</b>, 아직 안 정하셨으면 비워 두세요. 부가세 별도 표기로 나갑니다.</p>
    <form method="post" action="/super/plan-prices" class="stack-form compact">
      <div class="form-two">${PLAN_KEYS.map((k) =>
        `<label class="mini-label">${esc(PLANS[k].label)} <small>(원/월)</small>
          <input type="number" name="price_${k}" value="${prices[k] === undefined ? "" : prices[k]}" min="0" max="100000000" step="1000" placeholder="비우면 미표시" /></label>`).join("")}</div>
      <button class="btn btn-ghost btn-sm">요금제 저장</button></form>
    <p class="panel-hint">알림톡은 요금제와 별개로 <b>선불 충전 후 발송당 ${unitPrice.toLocaleString()}원</b>입니다
      (원가 ${(await costOf(db, "alimtalk")).toLocaleString()}원 · 마진 ${(unitPrice - (await costOf(db, "alimtalk"))).toLocaleString()}원).
      단가는 <a href="#s-money" data-goto="money">알림톡·정산</a> 에서 바꿉니다.</p>
  </section>`;

  const cronPanel = `<${cronAlive ? "details" : "section"} class="panel ${cronAlive ? "panel-fold" : "panel-warn"}" id="cron-panel"><${cronAlive ? "summary" : "h2"} class="panel-title">정기 작업
      <span class="badge ${cronAlive ? "badge-ok" : "badge-no"}">${cronAlive ? "돌고 있음" : "멈춰 있음"}</span></${cronAlive ? "summary" : "h2"}>
    <p class="panel-hint">사람이 누르지 않아도 저절로 하는 일들이에요. ${cronAlive
      ? "마지막 시각이 계속 바뀌면 잘 돌고 있는 거예요."
      : "<b>크론이 등록되지 않으면 아무 일도 일어나지 않는데 사이트는 멀쩡해 보입니다.</b> 그래서 여기에 시각을 남깁니다."}</p>
    <table class="verify-table">${Object.entries(CRON_JOBS).map(([job, label]) => {
      const r = cronRuns[job];
      return `<tr><th>${esc(label)}</th><td>${r
        ? `${agoText(r.at)} <small class="muted">(${esc(kstStamp(r.at, { year: false }))})</small>${
            r.error ? ` <span class="badge badge-no">오류</span> <code>${esc(r.error)}</code>` : ""}`
        : '<span class="txt-warn">한 번도 안 돌았습니다</span>'}</td></tr>`;
    }).join("")}</table>
    <p class="panel-hint">월요일 새벽 3시에 백업을 만들고, 매일 아침 9시에 아직 서명하지 않은 분께 다시 알려요. 못 보낸 것은 5분마다 다시 보내요.</p>
  </${cronAlive ? "details" : "section"}>`;

  // ----- 시크릿 이전 (D1 → 워커 Secret) -----
  // 가장 위험한 수작업이다. 새 값을 만들면 로그인이 전부 풀리고 이미 받은 서명이 검증에 실패한다.
  // 그래서 "현행 값을 그대로 옮기는" 길만 열어 두고, 값은 화면에 그리지 않고 복사만 시킨다
  // (운영자가 이 화면을 캡처해 보내는 일이 실제로 있다).
  // 사본 삭제 버튼은 워커 Secret 이 실제로 들어온 것이 확인된 뒤에만 나타난다, 그 시점엔
  // 워커 값이 이미 우선하므로 D1 사본은 아무도 쓰지 않는 상태라 지워도 안전하다.
  const signKeyInDb = await D.getSetting(db, "sign_key");
  const sessionValue = await D.getSetting(db, "session_secret");
  const migrate = [
    { key: "session_secret", name: "SESSION_SECRET", label: "세션·백업 암호화 키",
      shape: "96자짜리 긴 문자열 하나 (예: <code>3f8a2c91e04b…</code>)",
      onWorker: !!env.SESSION_SECRET_IS_WORKER, inDb: !!sessionValue, value: sessionValue || "",
      risk: "새로 만들면 <b>로그인이 전부 풀리고</b> 이미 보낸 서명 링크가 무효가 됩니다. 주간 백업도 이 값으로 암호화되므로, 값이 바뀌면 <b>예전 백업을 열 수 없습니다.</b>",
      why: "이 값이 D1 안에 있는 동안은, 백업을 여는 열쇠가 백업 안에 함께 들어 있는 셈입니다, D1 을 잃으면 R2 의 백업도 못 엽니다." },
    { key: "sign_key", name: "SIGN_PRIVATE_KEY", label: "전자서명 개인키",
      shape: "중괄호로 시작하는 JSON 한 줄 (<code>{\"kty\":\"OKP\",…}</code>), <b>{ 부터 } 까지 전부</b>",
      onWorker: keyMode === "secret", inDb: !!signKeyInDb, value: signKeyInDb || "",
      risk: "새로 만들면 <b>이미 받은 서명이 전부 검증에 실패합니다.</b> 반드시 현행 키를 그대로 옮기세요.",
      why: "D1 을 읽을 수 있는 사람이 과거 서명을 위조할 수 있습니다.",
      blockDrop: !chain.ok, blockWhy: "서명 사슬 검증이 통과해야 사본을 지울 수 있습니다, 지금 워커 키로 기존 서명이 확인되지 않습니다." },
  ];
  const migrateDone = migrate.every((m) => m.onWorker && !m.inDb);
  const deployLine = `<p class="panel-hint">지금 사이트 버전 <code>${esc((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id ? String(env.CF_VERSION_METADATA.id) : "").slice(0, 8) || "확인 불가")}</code>. Cloudflare 의 <b>Deployments</b> 맨 위 번호와 같으면 최신이에요.</p>`;
  const migratePanel = migrateDone ? "" : `<section class="panel panel-warn" id="s-secret"><h2 class="panel-title">시크릿 옮기기
      <span class="badge badge-no">${migrate.filter((m) => !(m.onWorker && !m.inDb)).length}건 남음</span></h2>
    <p class="panel-hint">두 값을 데이터베이스에서 <b>워커 Secret</b> 으로 옮깁니다.
      <b>새로 만들지 말고 지금 값을 그대로 옮기세요</b>, 아래 복사 버튼이 현행 값을 클립보드에 넣어 줍니다.
      값은 화면에 그리지 않습니다(캡처해도 찍히지 않습니다).</p>
    ${migrate.map((m) => {
      const done = m.onWorker && !m.inDb;
      const state = done ? "완료" : m.onWorker ? "사본만 남음" : "아직 DB 에 있음";
      return `<div class="mig-item ${done ? "is-on" : ""}">
        <div class="mig-head"><b><code>${esc(m.name)}</code></b> <span class="muted">${esc(m.label)}</span>
          <span class="badge ${done ? "badge-ok" : m.onWorker ? "badge-wait" : "badge-no"}">${state}</span></div>
        <div class="envcheck">
          <span class="${m.onWorker ? "is-on" : ""}"><b>${m.onWorker ? "있음" : "없음"}</b> 워커 Secret</span>
          <span class="${m.inDb ? "" : "is-on"}"><b>${m.inDb ? "남아 있음" : "없음"}</b> DB 사본</span>
        </div>
        ${done ? "" : `<p>${m.why}</p>
        <div class="flash flash-warn">${m.risk}</div>
        <p class="mig-map">지금 있는 곳 <code>DB · ${esc(m.key)}</code> → 넣을 곳 <code>워커 · ${esc(m.name)}</code>
          <br><span class="muted">이름이 서로 다릅니다. Cloudflare 에 적을 이름은 <b>${esc(m.name)}</b> 입니다.
          값은 ${m.shape}</span></p>
        <ol class="hint-steps">
          <li>${m.value
            ? `<button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(m.value)}">현행 값 복사</button>`
            : "<span class=\"muted\">DB 에 값이 없습니다 (이미 워커에만 있는 상태)</span>"}</li>
          <li>Workers &amp; Pages → <b>website</b> → Settings → Variables and Secrets → ＋ Add →
            Variable name 칸에 <code>${esc(m.name)}</code>, Type <b>Secret</b>, Value 칸에 붙여넣기 → <b>Deploy</b></li>
          <li>배포 후 이 화면을 새로고침하면 <b>사본만 남음</b> 으로 바뀝니다. 그때 아래 버튼으로 DB 사본을 지웁니다.</li>
        </ol>
        ${m.onWorker && m.inDb
          ? (m.blockDrop
            ? `<div class="flash flash-warn">${m.blockWhy}</div>`
            : `<form method="post" action="/super/secret-drop" class="inline-form"
                 data-confirm="워커 Secret 이 확인되었습니다. DB 사본을 지울까요? (워커 값이 이미 쓰이고 있어 동작은 바뀌지 않습니다)">
                 <input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(m.key)}" />
                 <button class="btn btn-primary btn-sm">DB 사본 지우기</button></form>`)
          : m.inDb ? `<p class="muted"><b>DB 사본 지우기 버튼이 아직 없습니다.</b> 위 줄이 <code>워커 Secret 없음</code> 이면,
              이 워커가 <code>${esc(m.name)}</code> 라는 이름을 못 받고 있다는 뜻입니다,
              ① 이름 철자·앞뒤 공백, ② <b>Deploy</b> 를 안 누름, ③ Preview 환경에 넣음,
              ④ Text 로 넣어서 배포 때 지워짐(반드시 <b>Secret</b>) 중 하나입니다.</p>` : ""}`}
      </div>`;
    }).join("")}
    ${deployLine}
  </section>`;

  const securityPanel = `<section class="panel ${keyMode === "secret" ? "" : "panel-warn"}"><h2 class="panel-title">전자서명 지키기
      ${keyMode === "secret" ? '<span class="badge badge-ok">키 안전 보관</span>' : '<span class="badge badge-no">키가 DB에 있음</span>'}
      ${chain.ok ? '<span class="badge badge-ok">기록 이상 없음</span>' : '<span class="badge badge-no">사슬 끊김</span>'}</h2>
    ${keyMode === "secret"
      ? '<p class="panel-hint">서명을 만드는 열쇠가 자료와 <b>따로 떨어진 곳</b>에 있어요. 자료가 새어 나가도 가짜 서명을 만들 수 없어요.</p>'
      : `<div class="flash flash-warn"><b>서명 개인키가 데이터베이스에 저장되어 있습니다.</b>
          D1 을 읽을 수 있는 사람은 과거 서명을 위조할 수 있습니다.
          <b>이 화면 맨 위 <a href="#s-secret">시크릿 옮기기</a></b> 에서 복사 버튼으로 현행 값을 그대로 옮기세요,
          거기에 값 복사·등록·사본 삭제까지 순서대로 있습니다.
          ${chain.length ? `<br /><b>지금 받아 둔 서명이 ${chain.length}건 있습니다.</b> 키를 새로 만들면 이 ${chain.length}건이 전부 검증에 실패합니다.`
            : "<br />받아 둔 서명이 아직 없어 지금은 키를 새로 만들어도 잃을 것이 없지만, 옮기는 편이 더 간단합니다."}</div>`}
    <details class="nx-tech"><summary>자세한 기록 보기</summary>
    <table class="verify-table"><tr><th>열쇠 확인 번호</th><td><code>${esc(keyFp)}</code></td></tr>
      <tr><th>누구나 확인하는 주소</th><td><a href="/.well-known/esign-public-key" target="_blank"><code>/.well-known/esign-public-key</code></a>, 받은 서명이 진짜인지 밖에서도 확인할 수 있어요</td></tr>
      <tr><th>서명 기록</th><td>${chain.ok ? `빠지거나 바뀐 것 없음 (${chain.length}건)` : `<b class="txt-warn">id ${esc(String(chain.brokenAt))} 지점에서 끊김, 기록이 삭제·변조되었을 수 있습니다</b>`}</td></tr>
      <tr><th>마지막으로 잠근 때</th><td>${anchor
        ? `${esc(kstStamp(anchor.anchored_at))} · 서명 ${anchor.sig_count}건 ${anchor.external ? '<span class="badge badge-ok">밖의 기관이 확인</span>' : '<span class="badge badge-muted">우리 쪽 기록</span>'}
           · <a href="/.well-known/esign-anchors" target="_blank">공개 목록</a>`
        : '아직 없음, 서명이 생기면 매일 자동으로 남습니다'}</td></tr></table>
    <p class="panel-hint">열쇠 확인 번호를 따로 적어 두면 열쇠가 몰래 바뀌었는지 알 수 있어요. 서명은 바로 앞 서명과 이어져 있어서 중간 기록을 지우면 바로 드러나요.</p></details>
    <form method="post" action="/super/esign-settings" class="stack-form compact otp-toggle">
      <label class="check"><input type="checkbox" name="esign_otp" value="1"${otpOn ? " checked" : ""} data-autosubmit /> 서명하기 전에 <b>휴대폰 인증번호</b> 받기</label>
      <p class="panel-hint">켜면 휴대폰으로 받은 6자리 번호를 넣어야 서명이 끝나요. 남이 대신 서명하는 것을 막는 가장 좋은 방법이에요.
        번호 한 건도 고객사 알림톡 충전금에서 빠져요.</p></form></section>`;

  // ----- 월별 정산 (마진 계산 + 공유 계정 대사) -----
  const months = await pre.months;
  const selMonth = (ctx.query && /^\d{4}-\d{2}$/.test(ctx.query.get("m") || "") ? ctx.query.get("m") : null)
    || (months[0] && months[0].m) || new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7);
  const [settle, unitCost] = await Promise.all([D.monthlySettlement(db, selMonth), costOf(db, "alimtalk")]);
  // cost_base 는 전(0.01원) 단위 → 합산 후 원으로 환산해야 반올림 오차가 없다
  const sT = settle.reduce((a, r) => ({ sent: a.sent + r.sent, rev: a.rev + r.revenue, base: a.base + jeonToWon(r.cost_base) }), { sent: 0, rev: 0, base: 0 });
  const margin = sT.rev - sT.base;
  const marginPct = sT.rev > 0 ? Math.round((margin / sT.rev) * 100) : 0;
  const settleRows = settle.length ? settle.map((r) => {
    const cb = jeonToWon(r.cost_base);
    const m = r.revenue - cb;
    return `<tr><td>${esc(r.name)}</td><td>${r.sent.toLocaleString()}건</td>
      <td>${r.revenue.toLocaleString()}원</td><td>${cb.toLocaleString()}원</td>
      <td><b>${m.toLocaleString()}원</b></td><td>${r.revenue > 0 ? Math.round((m / r.revenue) * 100) : 0}%</td></tr>`;
  }).join("") : `<tr><td colspan="6" class="empty">이 달에 보낸 알림톡이 없어요.</td></tr>`;
  const monthKo = (m) => `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`;
  const monthOpts = (months.length ? months.map((x) => x.m) : [selMonth]).map((m) =>
    `<option value="${esc(m)}"${m === selMonth ? " selected" : ""}>${esc(monthKo(m))}</option>`).join("");
  const settlementPanel = `<section class="panel" id="p-settle"><div class="panel-head">
      <h2 class="panel-title">달마다 남은 돈 <span class="badge ${margin > 0 ? "badge-ok" : "badge-muted"}">${margin.toLocaleString()}원${sT.rev > 0 ? ` (${marginPct}%)` : ""}</span></h2>
      <form method="get" action="/super" class="inline-form"><select name="m" data-autosubmit aria-label="볼 달">${monthOpts}</select><button class="btn btn-xs btn-ghost">이동</button></form></div>
    <div class="stat-cards">
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">보낸 알림톡</span></div><span class="stat-num">${sT.sent.toLocaleString()}</span><div class="stat-delta mut">건 · 잘 도착한 것만</div></div>
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">받은 돈</span></div><span class="stat-num">${sT.rev.toLocaleString()}</span><div class="stat-delta mut">원 · 고객사 충전금에서 빠진 금액</div></div>
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">나간 돈</span></div><span class="stat-num">${sT.base.toLocaleString()}</span><div class="stat-delta mut">원 · 한 건에 ${unitCost}원</div></div>
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">남은 돈</span></div><span class="stat-num">${margin.toLocaleString()}</span><div class="stat-delta ${margin > 0 ? "up" : "mut"}">원${sT.rev > 0 ? ` · 마진율 ${marginPct}%` : ""}</div></div>
    </div>
    <div class="table-scroll"><table class="admin-table"><thead><tr><th>고객사</th><th>보낸 알림톡</th><th>받은 돈</th><th>나간 돈</th><th>남은 돈</th><th>마진율</th></tr></thead><tbody>${settleRows}</tbody></table></div>
    <div class="form-divider">알림톡 한 건을 보낼 때 우리가 내는 돈</div>
    <form method="post" action="/super/notify-cost" class="stack-form compact">
      <label class="mini-label">한 건에 내는 돈 (원)<input type="number" name="cost_alimtalk" value="${unitCost}" min="0" max="1000" step="0.1" required /></label>
      <p class="panel-hint">알리고 청구서에 적힌 한 건 값을 넣으세요(보통 6.5원, 소수점도 돼요). 값을 바꿔도 <b>지난달 계산은 그대로</b>예요.</p>
      <button class="btn btn-primary btn-sm">저장</button></form>
    <details class="nx-tech"><summary>알리고 청구서와 건수 맞춰 보기</summary>
    <p class="panel-hint">알리고 계정을 다른 서비스와 함께 쓸 때만 필요해요. 알리고 화면에서 아래 <b>문구 코드</b>로 걸러 보면
      여기서 보낸 건수가 나와요. ${monthKo(selMonth)}에 여기서 보낸 것은 <b>${sT.sent.toLocaleString()}건</b>이고, 나머지는 다른 서비스가 보낸 거예요.</p>
    <table class="verify-table"><tr><th>문구 코드</th><td>${
      (await Promise.all(Object.values(TEMPLATE_KEYS).map((k) => D.getSetting(db, k)))).filter(Boolean).map((c) => `<code>${esc(c)}</code>`).join(" · ") || "<span class=\"muted\">아직 등록되지 않음</span>"
    }</td></tr>
    <tr><th>기록에 붙는 이름</th><td><code>SCM-{조직id}-{템플릿}</code></td></tr></table></details></section>`;

  const notifySuperPanel = `<section class="panel panel-accent"><h2 class="panel-title">알림톡 판매 <span class="badge badge-brand">건당 ${unitPrice.toLocaleString()}원</span>${pendCredits.length ? ` <span class="badge badge-wait">충전 대기 ${pendCredits.length}</span>` : ""}</h2>
    <p class="panel-hint">고객사가 미리 충전하고, 한 건 보낼 때마다 거기서 빠져요. 보내지 못한 것은 저절로 돌려줘요.
      ${notifyEnabled(env) ? "" : '<b class="txt-warn">알리고 키가 없어 아직 실제로는 나가지 않아요.</b>'}</p>
    ${notifyEnabled(env) ? "" : `<div class="flash flash-warn">
      <b>아래 네 가지가 모두 있어야 알림톡이 나가요.</b>
      <p>없어도 <b>다른 기능은 멈추지 않아요.</b> 고객사 관리자가 문서 화면의 [보내기 · 복사]로 서명 링크를 카톡이나 문자로 직접 보내면 계약을 끝까지 할 수 있어요.</p>
      <div class="envcheck">${ALIGO_VARS.map((k) => `<span class="${hasCfg(env, k) ? "is-on" : ""}"><b>${hasCfg(env, k) ? "있음" : "없음"}</b> <code>${k}</code></span>`).join("")}</div>
      <details class="nx-tech"><summary>넣는 곳과, 넣었는데도 '없음'일 때 볼 것</summary>
      <p><b>없음</b> 은 이 워커가 그 이름을 못 받고 있다는 뜻입니다. 대시보드에 보이는데 여기가 없음이라면
        ① 이름 철자·앞뒤 공백, ② <b>Deploy</b> 를 안 누름, ③ Preview 환경에 넣음,
        ④ <b>Text 로 넣어서 배포 때 지워짐</b>(<code>wrangler.toml</code> 의 <code>[vars]</code> 가 평문 변수를 덮어씁니다, 반드시 <b>Secret</b>) 중 하나입니다.</p>
      <p>넣는 곳: Workers &amp; Pages → <b>website</b> → Settings → Variables and Secrets → ＋ Add → Type <b>Secret</b> → Deploy</p></details></div>`}
    <div class="stat-cards">
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">누적 발송</span></div><span class="stat-num">${totalSent.toLocaleString()}</span><div class="stat-delta mut">건</div></div>
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">알림톡으로 받은 돈</span></div><span class="stat-num">${totalRevenue.toLocaleString()}</span><div class="stat-delta mut">원 · 충전금에서 빠진 금액</div></div>
      <div class="stat-card left"><div class="stat-top"><span class="stat-label">누적 충전</span></div><span class="stat-num">${totalCharged.toLocaleString()}</span><div class="stat-delta mut">원 · 입금된 금액</div></div>
    </div>
    <div class="form-divider">충전 신청 <small class="muted">통장에 입금된 것을 보고 승인해 주세요</small></div>
    <div class="table-scroll"><table class="admin-table"><thead><tr><th>고객사</th><th>금액</th><th>입금자 · 신청한 때</th><th>처리</th></tr></thead><tbody>${creditRows}</tbody></table></div>
    </section>

    <details class="panel panel-fold"><summary class="panel-title">알림톡 설정
      <span class="badge ${tplDone === tplLive.length ? "badge-ok" : "badge-wait"}">템플릿 ${tplDone}/${tplLive.length}</span></summary>
    <p class="panel-hint">한 번 정해 두면 다시 볼 일이 거의 없는 것들입니다.</p>
    <div class="form-divider">단가·템플릿 설정</div>
    <form method="post" action="/super/notify-settings" class="stack-form">
      <div class="form-two"><label class="mini-label">알림톡 판매단가 (원/건)<input type="number" name="price_alimtalk" value="${unitPrice}" min="0" max="1000" required /></label>
        <label class="mini-label">계약 1건 요금 (원 · 계약당 과금일 때)<input type="number" name="price_contract" value="${await contractPriceOf(db)}" min="0" max="10000" required /></label></div>
      <div class="form-two">${tplInputs}</div>
      <p class="panel-hint">템플릿 코드는 플랫폼 카카오 채널에 등록·심사 통과된 값이어야 합니다. 비어 있으면 <b>그 종류만</b> 발송되지 않습니다(다른 종류는 정상).</p>
      <button class="btn btn-primary btn-sm">알림톡 설정 저장</button></form>
    <form method="post" action="/super/notify-sync" class="inline-form" style="margin-top:10px"
      data-confirm="알리고에 등록된 템플릿 목록을 받아 코드 칸을 자동으로 채웁니다. 계속할까요?">
      <button class="btn btn-ghost btn-sm"${notifyEnabled(env) ? "" : " disabled"}>알리고에서 코드 불러오기</button></form>
    <p class="panel-hint">손으로 일곱 개를 옮겨 적으면 오타 하나로 그 종류만 조용히 실패합니다.
      <b>알리고에 등록된 문구와 대조해</b> 맞는 것만 채우고, 못 찾은 것·아직 심사 중인 것은 이름으로 알려 드립니다.
      ${notifyEnabled(env) ? "" : "<b>알리고 키가 있어야 쓸 수 있습니다.</b>"}</p>
    <div class="form-divider">시험 발송 <span class="badge badge-muted">크레딧 차감 없음</span></div>
    <p class="panel-hint">코드가 틀렸는지는 <b>보내 봐야</b> 알 수 있습니다. 실제 계약 중에 알게 되면 상대방이 기다리는 상태가 됩니다.
      본인 번호로 한 종류씩 보내 보세요, 실패하면 <b>카카오·알리고가 준 오류 문구를 그대로</b> 보여 줍니다.</p>
    <form method="post" action="/super/notify-test" class="stack-form compact">
      <div class="form-two">
        <label class="mini-label">보낼 종류<select name="kind">${tplEntries.map(([kind, t]) =>
          `<option value="${esc(kind)}">${esc(t.label)}</option>`).join("")}</select></label>
        <label class="mini-label">받을 휴대폰<input type="tel" name="phone" placeholder="010-1234-5678" maxlength="13" inputmode="numeric" required autocomplete="tel" /></label>
      </div>
      <button class="btn btn-ghost btn-sm">테스트 발송</button></form>
    <p class="panel-hint">시험 발송은 정산에 잡히지 않습니다. 다만 제공사 원가는 실제로 발생합니다(1건 기준 ${(await costOf(db, "alimtalk")).toLocaleString()}원).
      문자 대체발송은 꺼 두어, <b>알림톡 자체가 통했는지</b>만 확인합니다.</p>
    <div class="form-divider">카카오에 등록할 문구 <span class="badge ${tplDone === tplLive.length ? "badge-ok" : "badge-wait"}">${tplDone}/${tplLive.length} 등록</span></div>
    <p class="panel-hint">알림톡은 심사받은 문구와 <b>글자 하나까지</b> 같아야 발송됩니다. 아래 문구를 그대로 복사해 등록하고, 받은 코드를 위 칸에 넣으세요.
      용도별로 템플릿이 따로 필요합니다, 인증번호를 '서명 요청' 템플릿으로 보내면 문구가 달라 거절됩니다.</p>
    ${tplGuide}
    <div class="form-divider">전자계약 셀프 가입</div>
    <form method="post" action="/super/signup-settings" class="stack-form compact">
      <div class="row-toggle"><label class="switch"><input type="checkbox" name="self_signup" value="1"${selfSignup ? " checked" : ""} /><span class="track"></span></label>
        <span><b>/esign/signup</b> 에서 스스로 가입해 바로 시작하게 허용 <small style="color:var(--muted)">(끄면 도입 문의만 받음)</small></span></div>
      <label class="mini-label">가입 체험 크레딧 (원) <small>(0이면 없음, 이메일은 되고 알림톡은 충전 후)</small>
        <input type="number" name="trial_credit" value="${trialCredit}" min="0" max="100000" step="1000" /></label>
      <button class="btn btn-ghost btn-sm">가입 설정 저장</button></form>
    <p class="panel-hint">가입만으로는 비용이 나가지 않습니다, 알림톡 발송은 크레딧 충전 승인을 거칩니다.
      하루 ${SIGNUP_DAILY_MAX_UI}개까지만 만들어지고, 캡차(Turnstile)를 설정하면 봇도 막습니다.
      셀프 가입한 조직은 아래 목록에 <b>전자계약</b> 유형으로 나타납니다.</p>
    <div class="form-divider">과금 방식</div>
    <form method="post" action="/super/billing-mode" class="stack-form compact">
      <div class="row-toggle"><label class="switch"><input type="checkbox" name="billing_mode" value="per_doc"${mode === "per_doc" ? " checked" : ""} /><span class="track"></span></label>
        <span><b>계약당 과금</b>으로 받기 <small style="color:var(--muted)">(끄면 발송당 과금, 지금은 <b>${esc(BILLING_MODES[mode])}</b>)</small></span></div>
      <button class="btn btn-ghost btn-sm">과금 방식 저장</button></form>
    <p class="panel-hint">${mode === "per_doc"
      ? `계약을 만들 때 <b>${unitPrice.toLocaleString()}원</b>을 한 번 받고, 그 계약의 서명 요청·본인확인·완료 안내·재알림은 모두 무료입니다. 공지 발송은 이 요금과 별개로 건당 과금됩니다.`
      : `발송 1건마다 <b>${unitPrice.toLocaleString()}원</b>씩 차감합니다. 서명자·재알림이 늘면 매출도 함께 늘어납니다.`}</p>
    </details>

    <details class="panel panel-fold"><summary class="panel-title">계산 근거 <span class="badge badge-muted">참고</span></summary>
    <p class="panel-hint">단가를 정하거나 과금 방식을 고를 때 보는 표입니다. 평소에는 볼 일이 없습니다.</p>
    <div class="form-divider">계약 1건에 몇 통이 나가나</div>
    <table class="admin-table tpl-count"><thead><tr><th>단계</th><th>발송</th><th>필수</th></tr></thead><tbody>
      <tr><td>서명 요청</td><td>서명자 1인당 1통</td><td>필수</td></tr>
      <tr><td>본인확인(OTP)</td><td>서명자 1인당 1통 <small>(재요청 시 추가)</small></td><td>본인확인 켠 경우</td></tr>
      <tr><td>서명 완료 확인서</td><td>서명자 1인당 1통</td><td>필수</td></tr>
      <tr><td>미완료 재알림</td><td>미서명자 1인당 1통</td><td>보낼 때만</td></tr>
    </tbody></table>
    <p class="panel-hint">서명자 1인당 <b>3통</b>(요청·본인확인·완료). 본인확인을 끄면 2통.
      ${emailOn(env)
        ? "이메일만 등록된 서명자는 메일로 나가 비용이 들지 않습니다."
        : "<b>번호가 없는 서명자에게는 아무 안내도 나가지 않습니다</b>, 서명 링크를 문서 화면에서 복사해 직접 보내야 합니다."}</p>
    <div class="form-divider">서명자 수별 손익 <small>(본인확인 켠 기준 · 원가 ${(await costOf(db, "alimtalk")).toLocaleString()}원)</small></div>
    <div class="table-scroll"><table class="admin-table tpl-count">
      <thead><tr><th>서명자</th><th>발송</th><th>원가</th><th>매출</th><th>마진</th></tr></thead><tbody>
      ${[2, 3, 4, 5, 6, 8].map((n) => {
        const sends = n * 3;
        const cost = sends * (baseCost);
        const rev = mode === "per_doc" ? unitPrice : sends * unitPrice;
        const margin = rev - cost;
        return `<tr class="${margin < 0 ? "is-loss" : ""}"><td>${n}인</td><td>${sends}통</td>
          <td>${cost.toLocaleString()}원</td><td>${rev.toLocaleString()}원</td>
          <td><b>${margin.toLocaleString()}원</b> <small>(${rev ? Math.round((margin / rev) * 100) : 0}%)</small></td></tr>`;
      }).join("")}</tbody></table></div>
    ${mode === "per_doc" ? `<p class="panel-hint txt-warn">계약당 정액은 <b>매출이 고정인데 원가는 서명자 수에 비례</b>합니다.
      현재 단가 ${unitPrice.toLocaleString()}원 기준으로 서명자 <b>${Math.max(1, Math.floor(unitPrice / (3 * baseCost)))}명</b>까지 이익이고,
      그보다 많으면 손해입니다. 재알림을 보낼수록 손익분기가 더 앞당겨집니다.</p>`
      : `<p class="panel-hint">발송당 과금은 인원이 늘어도 마진율이 일정합니다(${unitPrice ? Math.round(((unitPrice - baseCost) / unitPrice) * 100) : 0}%).</p>`}
    </details>`;

  const usagePanel = `<details class="panel panel-fold"><summary class="panel-title">사진·파일이 쓰는 자리 <span class="badge badge-muted">모두 ${fmtBytes(ps.storage)}</span></summary>
    <p class="panel-hint">10GB까지 무료예요. 고객사마다 쓰는 양은 그 고객사 화면에서 봐요.</p></details>`;
  // 영업 파이프라인, 신청/발굴 건을 단계별로 굴리고, 연락 기록을 그 자리에 남깁니다.
  const noteMap = new Map();
  for (const n of appNotes) { if (!noteMap.has(n.application_id)) noteMap.set(n.application_id, []); noteMap.get(n.application_id).push(n); }
  const todayStr = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const stageCount = (k) => pendingApps.filter((a) => (a.stage || "new") === k).length;
  const dueSoon = pendingApps.filter((a) => a.next_action_at && a.next_action_at <= todayStr).length;
  const appCards = pendingApps.map((a) => {
    const st = SALES_STAGES[a.stage] ? a.stage : "new";
    const notes = noteMap.get(a.id) || [];
    const overdue = a.next_action_at && a.next_action_at <= todayStr;
    return `<article class="lead-card${overdue ? " is-due" : ""}">
      <div class="lead-head">
        <div><h3>${esc(a.assoc_name)} ${a.source === "direct" ? '<span class="badge badge-info">직접 발굴</span>' : a.source === "ads" ? '<span class="badge badge-info">광고 진단</span>' : '<span class="badge badge-muted">신청</span>'}</h3>
          <p class="lead-contact">${esc(a.contact_name || "담당자 미상")}${a.contact_email ? ` · <a href="mailto:${esc(a.contact_email)}">${esc(a.contact_email)}</a>` : ""}${a.contact_phone ? ` · <a href="tel:${esc(a.contact_phone)}">${esc(a.contact_phone)}</a>` : ""}</p>
          <p class="lead-meta">등록 ${esc(kstDate(a.created_at))}${a.next_action_at ? ` · <b class="${overdue ? "lead-due" : ""}">다음 연락 ${esc(a.next_action_at)}</b>` : ""}</p></div>
        <span class="stage-badge stage-${st}">${esc(SALES_STAGES[st])}</span></div>
      ${a.message ? `<p class="lead-msg">${esc(clip(a.message, 220))}</p>` : ""}
      <form method="post" action="/super/application/${a.id}/stage" class="lead-stage">
        <select name="stage">${Object.entries(SALES_STAGES).map(([k, v]) => `<option value="${k}"${k === st ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>
        <input type="date" name="next_action_at" value="${esc(a.next_action_at || "")}" title="다음 연락 예정일" />
        <button class="btn btn-xs btn-ghost">단계 저장</button></form>
      <form method="post" action="/super/application/${a.id}/note" class="lead-note">
        <input type="text" name="body" maxlength="1000" placeholder="연락·미팅 기록 (예: 회장님 통화, 다음 주 화요일 방문 약속)" required />
        <button class="btn btn-xs btn-ghost">기록</button></form>
      ${notes.length ? `<ul class="lead-log">${notes.slice(0, 5).map((n) => `<li><span>${esc(n.body)}</span><time>${esc(kstStamp(n.created_at, { year: false }))} · ${esc(n.actor_name)}</time></li>`).join("")}${notes.length > 5 ? `<li class="lead-more">외 ${notes.length - 5}건</li>` : ""}</ul>` : ""}
      <div class="lead-actions">
        ${a.source === "ads" ? "" : `<form method="post" action="/super/application/${a.id}/approve" data-confirm="'${esc(a.assoc_name)}' 을(를) 승인하고 조직·관리자 계정을 발급할까요?"><button class="btn btn-xs btn-primary">승인·발급</button></form>`}
        <form method="post" action="/super/application/${a.id}/reject" data-confirm="반려할까요? 목록에서 사라집니다."><button class="btn btn-xs btn-ghost">반려</button></form></div>
    </article>`;
  }).join("");
  const appsPanel = `<section class="panel panel-accent"><div class="panel-head"><h2 class="panel-title">영업 파이프라인 <span class="badge ${pendingApps.length ? "badge-wait" : "badge-muted"}">${pendingApps.length}건 진행</span>${dueSoon ? ` <span class="badge badge-no">연락할 때 ${dueSoon}건</span>` : ""}</h2></div>
    <p class="panel-hint">공개 신청(<a href="/apply" target="_blank">/apply</a>)으로 들어온 건과 직접 발굴한 곳을 함께 관리합니다. 승인하면 홈과 관리자 계정이 바로 발급됩니다.</p>
    ${pendingApps.length ? `<div class="stage-strip">${Object.entries(SALES_STAGES).map(([k, v]) => `<span class="stage-chip stage-${k}">${esc(v)} <b>${stageCount(k)}</b></span>`).join("")}</div>
    <div class="lead-grid">${appCards}</div>` : `<p class="panel-hint">진행 중인 건이 없습니다.</p>`}
    <details class="lead-add"><summary class="btn btn-ghost btn-sm">＋ 직접 발굴한 곳 추가</summary>
      <form method="post" action="/super/prospect" class="stack-form compact">
        <div class="form-two"><label>조직 이름<input type="text" name="assoc_name" required maxlength="100" placeholder="예: 방배동 먹자골목 상인회" autocomplete="organization" /></label>
          <label>담당자<input type="text" name="contact_name" maxlength="60" placeholder="예: 김회장" autocomplete="name" /></label></div>
        <div class="form-two"><label>이메일 (선택)<input type="email" name="contact_email" autocomplete="email" /></label>
          <label>연락처 (선택)<input type="text" name="contact_phone" maxlength="40" autocomplete="tel" /></label></div>
        <label>메모<textarea name="message" rows="2" maxlength="2000" placeholder="어디서 알게 됐는지, 규모, 관심사 등"></textarea></label>
        <button class="btn btn-primary btn-sm">영업 목록에 추가</button></form></details></section>`;
  // 첫 화면에 고객사를 올린다, 매일 여는 것이 이것인데 탭 안쪽에 묻혀 있었다.
  // 여기서는 고르기만 한다. 손보는 일은 조직 화면(/super/org/:id) 한 곳에 모여 있다.
  const balByAssoc = new Map(notifyUsage.map((u) => [u.id, u.balance || 0]));
  // 손이 가야 하는 곳이 위로 온다, 만든 순서는 운영자에게 아무 뜻이 없다.
  // 순서: 비활성 → 잔액 없음 → 오래 조용함 → 나머지는 최근 활동순.
  const asMs = (t) => (t ? Date.parse(t.includes("T") ? t : t.replace(" ", "T") + "Z") : NaN);
  const orgAttention = (a) => {
    // 갓 만든 곳은 아직 아무 활동이 없는 게 당연하다, 개설일을 바닥으로 삼지 않으면
    // 새 고객사가 만들자마자 "한 달째 조용함"으로 뜬다.
    // Math.max 는 NaN 하나만 섞여도 NaN 이 된다, 있는 값만 모아서 고른다
    const stamps = [asMs(lastAct.get(a.id)), asMs(a.created_at)].filter(Number.isFinite);
    const d = stamps.length ? Math.floor((Date.now() - Math.max(...stamps)) / 86400000) : null;
    if (!a.active) return { rank: 0, why: "비활성, 고객이 보는 화면이 닫혀 있습니다", d };
    if (!(balByAssoc.get(a.id) > 0)) return { rank: 1, why: "알림톡 잔액이 없어 안내가 나가지 않습니다", d };
    if (d === null || d >= 30) return { rank: 2, why: "한 달 넘게 아무 움직임이 없습니다", d };
    return { rank: 3, why: "", d };
  };
  const ranked = list.map((a) => ({ a, ...orgAttention(a) }))
    .sort((x, y) => x.rank - y.rank || (x.d === null ? 1e9 : x.d) - (y.d === null ? 1e9 : y.d));
  // 일부러 닫아 둔 곳은 손볼 곳이 아니다. 아래에 접어 두고, 열려 있는 곳만 센다.
  const needAttention = ranked.filter((r) => r.a.active && r.rank < 3).length;
  const orgCard = ({ a, why, d }) => {
    const K = kindById(a.kind);
    const bal = balByAssoc.get(a.id) || 0;
    return `<a class="org-card${a.active ? (why ? " needs" : "") : " is-off"}" href="/super/org/${a.id}">
      <span class="org-top"><b>${esc(a.name)}</b>
        <span class="badge ${K.badge}">${esc(K.label)}</span>${a.active ? "" : '<span class="badge badge-no">비활성</span>'}</span>
      <span class="org-meta"><code>${esc(prettyPath("/t/" + a.slug))}</code></span>
      ${why ? `<span class="org-why">${esc(why)}</span>` : ""}
      <span class="org-foot"><span class="act-stamp${d === null || d >= 30 ? " is-cold" : ""}"
        title="점포·공지·행사·게시글·서명을 통틀어 마지막으로 움직인 시각">${d === null ? "활동 없음" : d <= 0 ? "오늘 활동" : `${d}일 전 활동`}</span>
        · 알림톡 ${bal > 0 ? `${bal.toLocaleString()}원` : "<b class=\"txt-warn\">잔액 없음</b>"}</span></a>`;
  };
  const orgOpen = ranked.filter((r) => r.a.active), orgShut = ranked.filter((r) => !r.a.active);
  const orgCards = orgOpen.map(orgCard).join("");
  const orgPanel = `<section class="panel"><div class="panel-head"><h2 class="panel-title">고객사 <span class="badge badge-muted">${list.length}곳</span>${
      needAttention ? `<span class="badge badge-no">손볼 곳 ${needAttention}</span>` : ""}</h2>
      </div>
    ${list.length ? `<p class="panel-hint">${needAttention
        ? "<b>손볼 곳이 위에 옵니다</b>, 잔액이 없어 안내가 못 나가는 곳, 한 달 넘게 조용한 곳 순입니다."
        : !orgOpen.length ? "지금은 모두 닫아 두었습니다." : "모두 정상입니다. 최근 움직인 순서로 보여 드립니다."} 한 곳을 누르면 주소·유형·요금제·알림톡·관리자 계정이 <b>한 화면에</b> 모여 있습니다.</p>
      ${orgCards ? `<div class="org-grid">${orgCards}</div>` : ""}
      ${orgShut.length ? `<details class="org-shut"${orgOpen.length ? "" : " open"}><summary>닫아 둔 곳 <b>${orgShut.length}곳</b> <span class="ads-muted">고객이 보는 화면이 닫혀 있어요</span></summary><div class="org-grid">${orgShut.map(orgCard).join("")}</div></details>` : ""}`
      : `<p class="panel-hint">아직 고객사가 없습니다. <a href="#new-assoc">첫 조직 만들기 →</a></p>`}
  </section>`;

  // 콘솔이 한 화면에 14개 패널로 쏟아지던 것을 5개 묶음으로 나눈다.
  // 왼쪽에서 하나를 고르면 그것만 보인다(JS 꺼져 있으면 전부 보이는 문서로 폴백).
  // '지금 할 일'은 맨 앞 하나를 크게, 나머지는 줄로 보여 준다(consoleHome.js). 그래서 배열 순서가 곧 급한 순서다.
  let adsHome = null;
  const adsCounts = await soft("광고 할 일", async () => {
    // 광고주마다 리포트를 읽어 세므로, 가장 자주 여는 이 화면에서는 10분 동안 셈을 재사용한다(D1 읽기 · 응답 시간).
    // 정확한 최신 목록은 '모든 매체 한눈에' 가 매번 새로 센다.
    const KEY = "ads_todo_cache", C = await import("./channelsPage.js");
    let cached = null;
    try { cached = JSON.parse((await D.getSetting(db, KEY)) || "null"); } catch {}
    if (cached && Date.now() - Number(cached.at) < 10 * 60000 && Array.isArray(cached.counts) && cached.counts.length === C.TODO_LABELS.length) {
      adsHome = cached.home || null;
      return cached.counts;
    }
    const rows = await C.channelRows(db), counts = C.todoCounts(rows);
    adsHome = C.homeSummary(rows);
    await D.setSetting(db, KEY, JSON.stringify({ at: Date.now(), counts, home: adsHome })).catch(() => {});
    return counts;
  }, []);
  const [watchMeta, watchGads, connNaver, chatN, naverRun] = await soft("연결 상태", async () => {
    const [G, M, A, C] = await Promise.all([import("./googleAds.js"), import("./metaAds.js"), import("./ads.js"), import("./chat.js")]);
    return Promise.all([D.getSetting(db, M.META_WATCH_KEY), D.getSetting(db, G.GADS_WATCH_KEY), D.getSetting(db, A.CONNCHECK_KEY), C.counts(db), D.getSetting(db, A.SYNC_LAST_KEY)]);
  }, []);
  const conn = connections(env, { meta: watchMeta, gads: watchGads, naver: connNaver, naverRun });
  const chatOpen = (chatN && chatN.open) || 0;
  const [adStop, adWorse, adPend, adLoss] = adsCounts.map((n) => Number(n) || 0);
  const CH = "/super/channels";
  const todo = [
    ...conn.filter((c) => c.problem && ["meta", "gads", "nads"].includes(c.id)).map((c) => ({ n: 1, label: `${c.name} 연결 확인`, big: `${c.name} 연결을 확인해 주세요`, why: c.problem, btn: "키와 연결 열기", href: `#k-${c.id}` })),
    adStop ? { n: adStop, label: "광고 멈춤 · 충전 필요", big: `광고 ${adStop}곳이 멈췄거나 곧 멈춰요`, why: "일부러 끈 것인지, 충전이 필요한지 먼저 봐 주세요.", btn: "어디인지 보기", href: CH } : null,
    chatOpen ? { n: chatOpen, label: "답변할 상담", big: `상담 ${chatOpen}건이 답을 기다려요`, why: "손님이 남긴 문의예요. 열면 대화가 그대로 보여요.", btn: "답하러 가기", href: "/super/chat" } : null,
    pendCredits.length ? { n: pendCredits.length, label: "충전 승인 대기", big: `충전 신청 ${pendCredits.length}건을 확인해 주세요`, why: "입금을 확인하고 승인하면 바로 충전돼요.", btn: "신청 보기", href: "#s-money" } : null,
    dueSoon ? { n: dueSoon, label: "오늘 연락할 영업", big: `오늘 연락할 곳이 ${dueSoon}곳 있어요`, why: "다음 연락일이 되었거나 지난 곳이에요.", btn: "영업 열기", href: "#s-sales" } : null,
    adWorse ? { n: adWorse, label: "광고 나빠진 변경", big: `바꾼 뒤 나빠진 광고가 ${adWorse}건 있어요`, why: "승인해서 바꾼 것 가운데 성과가 떨어진 것이에요. 되돌릴 수 있어요.", btn: "살펴보기", href: CH } : null,
    adPend ? { n: adPend, label: "광고 승인 대기 제안", big: `승인을 기다리는 제안이 ${adPend}건 있어요`, why: "보고 승인한 것만 광고에 반영돼요.", btn: "제안 보기", href: CH } : null,
    adLoss ? { n: adLoss, label: "광고로 손해 보는 곳", big: `광고로 손해 보는 곳이 ${adLoss}곳 있어요`, why: "쓴 광고비가 남은 돈보다 많은 광고주예요.", btn: "살펴보기", href: CH } : null,
    cronAlive ? null : { n: 1, label: "정기 작업 확인", big: "정기 작업이 멈춰 있어요", why: "저절로 돌아야 하는 일이 20분 넘게 소식이 없어요.", btn: "확인하기", href: "#cron-panel" },
    keyMode === "secret" ? null : { n: 1, label: "보안 설정 남음", big: "보안 설정이 하나 남았어요", why: "전자서명 키를 더 안전한 곳으로 옮기면 돼요.", btn: "설정 열기", href: "#s-settings" },
  ].filter(Boolean);
  // 콘솔이 저절로 한 일: 정기 작업이 마지막으로 돈 시각 (없는 것은 지어내지 않는다)
  const auto = Object.entries(CRON_JOBS).filter(([job]) => cronRuns[job] && cronRuns[job].at)
    .map(([job, label]) => ({ label, ok: !cronRuns[job].error, when: agoText(cronRuns[job].at), at: cronRuns[job].at }))
    .sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4);
  const sideNav = superMenu("today", { here: true, badges: { today: todo.length, chat: chatOpen, sales: pendingApps.length, money: pendCredits.length, settings: keyMode === "secret" ? 0 : 1 } });

  // 제품이 셋이므로 "몇 곳"만으로는 무엇을 파는 회사인지 화면에서 읽히지 않는다.
  const kindCounts = KIND_KEYS.map((k) => [k, KINDS[k].label, list.filter((a) => (a.kind || "merchant") === k).length])
    .filter(([, , n]) => n > 0);
  const body = `<section class="dash dash-shell"><div class="container">
    <h1 class="sr-only">운영사 콘솔</h1>
    ${flashOf(query)}
    ${loadWarnings.length ? `<div class="flash flash-err"><b>일부 정보를 불러오지 못했습니다.</b> 나머지 기능은 그대로 쓰실 수 있습니다.<br />${loadWarnings.map((w) => esc(w)).join("<br />")}</div>` : ""}
    <div class="console-grid">${sideNav}<div class="console-main">
      <div class="sgroup" id="s-today" data-tab="today">
        ${todayTab({ todo, ads: adsHome, chatOpen, conn, auto })}
      </div>

      <div class="sgroup" id="s-home" data-tab="home">
        <div class="nx-hd"><h2>고객사</h2><p>홈페이지와 전자계약을 쓰는 곳이에요. 여기서 하는 일은 모든 고객사에 적용돼요</p><a href="#new-assoc" class="btn btn-primary btn-sm" data-goto="home">＋ 새 조직</a></div>
      <div class="kpi-sec"><div class="kpi-grid">
        <div class="kpi"><span class="kpi-k">고객사</span><b class="kpi-v">${ps.associations}</b><span class="kpi-u">곳</span></div>
        <div class="kpi"><span class="kpi-k">사용자</span><b class="kpi-v">${ps.users}</b><span class="kpi-u">명</span></div>
        ${kindCounts.map(([, label, n]) => `<div class="kpi"><span class="kpi-k">${esc(label)}</span><b class="kpi-v">${n}</b><span class="kpi-u">곳</span></div>`).join("")}
      </div></div>
        ${orgPanel}
    <details class="panel panel-accent panel-fold" id="new-assoc"><summary class="panel-title">새 조직 만들기</summary>
      <p class="panel-hint"><b>고객사 한 곳</b>을 새로 여는 작업입니다, 서초구 상인회, ○○법무법인처럼
        <b>실제로 돈을 내고 쓰는 조직 하나</b>. 서식이나 견본을 만드는 게 아닙니다.
        만들면 그 조직만의 주소(<code>/t/이름</code>)와 관리자 계정이 함께 생깁니다.</p>
      <form method="post" action="/super/association" class="stack-form" id="new-assoc-form">
        <div class="form-two"><label>조직 이름 <small>(고객사 실제 이름, 화면 곳곳에 그대로 나옵니다)</small>
          <input type="text" name="name" required placeholder="예: 서초구 상인회" autocomplete="organization" /></label>
          <label>대표 색상 <small>(그 조직 화면의 버튼·강조색)</small><input type="color" name="brand_color" value="#0b6e4f" /></label></div>
        <label>유형 <small>(무엇을 파는지, 이걸로 화면과 메뉴가 통째로 달라집니다)</small><select name="kind" id="new-kind">
          ${KIND_KEYS.map((k) => `<option value="${k}"${KINDS[k].usesLanding ? ' data-landing="1"' : ""}>${esc(KINDS[k].createLabel || KINDS[k].label)}, ${esc(KINDS[k].createHint)}</option>`).join("")}
        </select></label>
        <label class="only-landing">업종 문구 <small>(가맹점 모집 랜딩에만 씁니다, 상인회·전자계약은 골라도 무시됩니다)</small>
          <select name="preset">${PRESET_KEYS.map((k) => `<option value="${k}">${esc(PRESETS[k].label)}</option>`).join("")}</select></label>
        <label>한 줄 소개 <small>(고객사 홈 첫 화면의 큰 문구 · 검색결과 설명 · 카톡 공유 미리보기에 나옵니다. 비우면 유형에 맞는 기본 문구가 들어갑니다)</small>
          <input type="text" name="tagline" maxlength="200" placeholder="예: 함께 성장하는 우리 동네 상권" /></label>
        ${CONTACT_FIELDS}
        <div class="form-divider">관리자 계정</div>
        <div class="form-two"><label>관리자 이름<input type="text" name="admin_name" autocomplete="name" /></label><label>관리자 이메일<input type="email" name="admin_email" required autocomplete="email" /></label></div>
        <label>관리자 비밀번호 (8자 이상)<input type="password" name="admin_password" required minlength="8" autocomplete="new-password" /></label>
        <button class="btn btn-primary">조직 만들기</button></form></details>
    <details class="panel panel-fold" id="clone-assoc"><summary class="panel-title">기존 사이트 복제해서 만들기</summary>
      <p class="panel-hint">잘 만들어 둔 사이트를 본으로 새 고객사를 찍어 냅니다. 프랜차이즈든 상인회든 같습니다.
        <b>복사되는 것</b>: 유형·업종 문구·대표색·홈/랜딩 화면 구성·캠페인 사본·계약 서식·간편동의서 양식(주소는 새로 뽑습니다).
        <b>복사되지 않는 것</b>: 회원·점포·상담 신청·계약·받아 둔 동의, 남의 실제 데이터는 절대 따라오지 않습니다.
        지도 중심은 원본과 같은 자리로 복사되니, 다른 동네라면 개설 뒤 설정에서 옮겨 주세요.</p>
      <form method="post" action="/super/association/clone" class="stack-form">
        <label>본으로 삼을 사이트<select name="source_id" required><option value="">, 선택, </option>
          ${list.map((a) => `<option value="${a.id}">${esc(a.name)} (${esc(kindById(a.kind).label)}${kindById(a.kind).usesLanding ? " · " + esc((PRESETS[a.preset] || {}).label || "") : ""})</option>`).join("")}
        </select></label>
        <div class="form-two"><label>새 조직 이름<input type="text" name="name" required maxlength="100" autocomplete="organization" /></label>
          <label>대표 색상<input type="color" name="brand_color" value="#0b6e4f" />
            <small><input type="checkbox" name="keep_color" value="1" checked /> 원본 색을 그대로 씁니다 (체크를 풀면 위에서 고른 색)</small></label></div>
        <label>한 줄 소개 <small>(비우면 원본과 동일)</small><input type="text" name="tagline" maxlength="200" /></label>
        ${CONTACT_FIELDS}
        <div class="form-divider">관리자 계정</div>
        <div class="form-two"><label>관리자 이름<input type="text" name="admin_name" autocomplete="name" /></label><label>관리자 이메일<input type="email" name="admin_email" required autocomplete="email" /></label></div>
        <label>관리자 비밀번호 (8자 이상)<input type="password" name="admin_password" required minlength="8" autocomplete="new-password" /></label>
        <button class="btn btn-primary">복제해서 만들기</button></form></details>
      </div>

      <div class="sgroup" id="s-keys" data-tab="keys">
        ${keysTab({ rows: keyRows, env, conn, csrf })}
      </div>

      <div class="sgroup" id="s-sales" data-tab="sales">
        <div class="nx-hd"><h2>영업</h2><p>새로 들어온 신청과 직접 찾은 곳을 한 줄로 관리해요</p></div>
        ${appsPanel}
      </div>

      <div class="sgroup" id="s-money" data-tab="money">
        <div class="nx-hd"><h2>알림톡·정산</h2><p>충전 승인, 단가, 달마다 남은 돈을 여기서 봐요</p></div>
        ${await superBillingList(db, env)}
        <section class="panel"><h2 class="panel-title">이번 달 알림톡 손익 <span class="badge ${margin > 0 ? "badge-ok" : "badge-muted"}">${margin.toLocaleString()}원</span></h2>
          <p class="panel-hint">건당 판매 ${unitPrice.toLocaleString()}원 · ${sT.rev > 0 ? `마진율 ${marginPct}%` : "이번 달에 판 알림톡이 아직 없어요"}.</p></section>
        ${notifySuperPanel}
        ${settlementPanel}
        ${pricePanel}
      </div>

      <div class="sgroup" id="s-settings" data-tab="settings">
        <div class="nx-hd"><h2>설정·보안</h2><p>한 번 정해 두면 자주 볼 일이 없는 것들이에요. 열쇠는 <a href="#s-keys" data-goto="keys">키와 연결</a>에 있어요</p></div>
        ${cronAlive ? "" : cronPanel}
        ${migratePanel}
        ${securityPanel}
    <section class="panel"><h2 class="panel-title">사이트 기본 정보</h2>
      <form method="post" action="/super/platform-mode" class="stack-form compact">
        <div class="row-toggle"><label class="switch"><input type="checkbox" name="on" value="1"${platformMode ? " checked" : ""} /><span class="track"></span></label>
          <span>첫 화면에 <b>서비스 소개</b> 보여 주기 <small style="color:var(--muted)">(끄면 고객사가 한 곳일 때 그 화면으로 바로 가요)</small></span></div>
        <button class="btn btn-ghost btn-sm">저장</button></form>
      <div class="form-divider">약관과 화면 맨 아래에 나오는 정보</div>
      <form method="post" action="/super/platform-info" class="stack-form compact">
        <div class="form-two"><label>서비스 이름<input type="text" name="site_name" value="${esc(siteName)}" maxlength="60" /></label>
          <label>사업자 이름<input type="text" name="operator" value="${esc(operator)}" maxlength="80" /></label></div>
        <div class="form-two"><label>문의 이메일<input type="email" name="contact_email" value="${esc(contactEmail)}" autocomplete="email" /></label>
          <label>문의 전화(선택)<input type="text" name="contact_phone" value="${esc(contactPhone)}" maxlength="40" autocomplete="tel" /></label></div>
        <button class="btn btn-ghost btn-sm">정보 저장</button></form>
      <p class="panel-hint">고객이 보는 화면: <a href="/apply" target="_blank">신청</a> · <a href="/terms" target="_blank">약관</a> · <a href="/privacy" target="_blank">개인정보처리방침</a></p>    ${deployLine}
  </section>
        ${superPanel}
    <p class="section-eyebrow group-div">시스템, 평소엔 열어 볼 일이 없습니다</p>
        ${cronAlive ? cronPanel : ""}
        ${wiredPanel}
        ${usagePanel}
    <details class="panel panel-fold ops-guide"><summary class="panel-title">운영 가이드, 도메인·지도 설정 위치</summary>
      <div class="ops-body">
      <h3>네이버 지도 (도메인 바뀔 때마다!)</h3>
      <ol>
        <li><a href="https://console.ncloud.com" target="_blank" rel="noopener">네이버 클라우드 콘솔</a> → Maps → Application 목록 → 해당 앱 <b>[변경]</b></li>
        <li><b>Web 서비스 URL</b> 에 지도가 표시될 도메인을 <b>추가</b> (예: <code>https://website.tobe211167.workers.dev</code>, 개별 도메인 연결 시 그 도메인도)</li>
        <li>기존 주소는 지우지 말 것, 미등록 도메인에선 지도가 "인증 실패" 회색 화면이 됩니다</li>
        <li>URL 은 앱당 <b>최대 10개</b>, 초과 시 Maps 앱을 하나 더 만들고, 아래 조직 목록의 <b>지도 키</b> 칸에 새 앱의 Client ID 를 넣으면 그 조직만 새 앱을 사용합니다</li>
        <li>사장님 대시보드의 <b>"주소로 찾기"</b>(주소→좌표 자동 변환)를 쓰려면 같은 Maps 앱에서 <b>Geocoding</b> 서비스도 체크해 주세요, 미활성이어도 지도 클릭 방식은 그대로 동작합니다</li>
      </ol>
      <h3>카카오 로그인 ${kakaoReady(env) ? `<span class="badge badge-ok">열쇠 있음</span>` : `<span class="badge badge-muted">열쇠 없음</span>`}</h3>
      <p>사장님이 비밀번호 없이 들어옵니다. 지도와 <b>같은 앱의 REST 키</b>를 그대로 씁니다.</p>
      <ol>
        <li><a href="https://developers.kakao.com" target="_blank" rel="noopener">developers.kakao.com</a> → 내 애플리케이션 → <b>카카오 로그인</b> → <b>활성화 ON</b></li>
        <li><b>Redirect URI</b> 에 아래 주소를 그대로 등록 (도메인마다 한 줄씩 · 최대 10개)
          <br /><code>${esc(ORIGIN || "https://우리도메인")}/auth/kakao/callback</code>
          <br />개별 도메인을 붙인 상인회는 <code>https://그도메인/auth/kakao/callback</code> 도 함께 넣습니다,
          한글 도메인은 <b>영문 변환형</b>(xn--…)으로 적어야 합니다</li>
        <li><b>동의항목</b> → <b>닉네임</b>을 필수로 켭니다. 여기까지만 해도 로그인은 됩니다,
          다만 회원이 <b>먼저 휴대폰 번호와 비밀번호로 들어온 뒤</b> 계정 설정에서 연결해야 합니다</li>
        <li><b>비즈니스 앱 전환</b>(사업자등록증 제출 · 무료) 뒤 동의항목의 <b>카카오계정(전화번호)</b>을 켜면,
          카카오 번호와 상인회 명부의 번호가 같은 회원은 <b>첫 로그인부터</b> 카카오로 바로 들어옵니다.
          투표의 본인 확인도 이때부터 뜻이 생깁니다</li>
        <li>보안 → Client Secret 을 발급했다면 위 <b>열쇠</b> 칸의 <b>카카오 로그인 Client Secret</b> 에 넣습니다 (안 만들었으면 비워 둡니다)</li>
      </ol>
      <p class="honest-line">카카오 로그인은 법이 정한 본인확인기관(PASS 등)의 인증이 아닙니다.
        카카오 계정이 가입 때 거친 휴대폰 인증에 기대는 것이므로, 다툼이 예상되는 총회 의결에는 알림톡 인증번호를 함께 쓰십시오.</p>
      <h3>개별 도메인 연결 (조직 1곳당)</h3>
      <ol>
        <li>도메인을 이 Cloudflare 계정에 추가 (Domains → Add) → 산 곳(가비아 등)에서 네임서버를 Cloudflare 가 알려 주는 두 개로 바꿈</li>
        <li>Workers &amp; Pages → 이 워커 → Settings → <b>Domains &amp; Routes → Add → Custom Domain</b>, 알맹이 도메인과 <code>www.</code> 붙은 것 둘 다</li>
        <li>아래 조직 목록의 <b>개별 도메인</b> 칸에 같은 도메인 입력·저장 (www 없이)</li>
        <li>네이버 지도 사용 시 → 위의 Web 서비스 URL 에도 추가</li>
        <li><b>한글 도메인</b>(예: 방배카페골목.kr)은 Cloudflare·네이버 콘솔에 <b>영문 변환형</b>(<code>xn--…</code>)으로 넣습니다, 저장하면 아래 칸에 변환형이 함께 보입니다</li>
      </ol>
      <h3>사진 직접 서빙 (설정 완료)</h3>
      <p>R2 버킷 공개 도메인(r2.dev) → 워커 변수 <code>MEDIA_PUBLIC_BASE</code>. 트래픽 커지면 커스텀 도메인으로 값만 교체.</p>
      </div></details>
    <details class="panel panel-fold"><summary class="panel-title">누가 무엇을 바꿨는지 기록</summary>
      <ul class="audit-list">${auditLog.length ? auditLog.map((a) => `<li><span class="audit-action">${esc(a.action)}</span> <span class="audit-detail">${esc(a.detail)}</span><span class="audit-meta">${esc(a.actor_name)} · ${esc(kstStamp(a.created_at, { year: false }))}</span></li>`).join("") : `<li class="empty">기록이 없습니다.</li>`}</ul></details>
      </div>

    </div></div></div></section>`;
  return html(layout({ title: "운영사 콘솔", console: "super", user, body, csrf, scripts: `<script src="${assetUrl("/js/super-tabs.js")}" defer></script>` }));
}

// ================= 계정 =================
export function account(ctx) {
  const { assoc, base, user, query, csrf, env } = ctx;
  // 2FA 상태별 UI
  let twofa;
  if (user.totp_enabled) {
    twofa = `<p class="panel-hint">2단계 인증이 <b>사용 중</b>입니다. 로그인 시 인증 앱의 6자리 코드가 필요합니다.</p>
      <form method="post" action="/account/2fa/disable" class="stack-form compact">
        <label>해제하려면 현재 인증 코드 입력<input type="text" name="code" inputmode="numeric" pattern="[0-9]{6}" placeholder="000000" required autocomplete="one-time-code" /></label>
        <button class="btn btn-ghost btn-sm">2단계 인증 해제</button></form>`;
  } else if (user.totp_secret) {
    const uri = otpauthUri(user.totp_secret, user.email, assoc ? assoc.name : "상인회");
    twofa = `<p class="panel-hint">인증 앱(Google Authenticator, Authy 등)에 아래 키를 등록한 뒤, 앱에 표시된 6자리 코드를 입력해 <b>활성화</b>하세요.</p>
      <div class="totp-setup"><p>설정 키: <code class="totp-key">${esc(user.totp_secret)}</code></p>
      <details><summary>otpauth 링크(수동 등록용)</summary><code class="totp-uri">${esc(uri)}</code></details></div>
      <form method="post" action="/account/2fa/enable" class="stack-form compact">
        <label>앱에 표시된 6자리 코드<input type="text" name="code" inputmode="numeric" pattern="[0-9]{6}" placeholder="000000" required autocomplete="one-time-code" /></label>
        <button class="btn btn-primary btn-sm">2단계 인증 활성화</button></form>
      <form method="post" action="/account/2fa/setup" class="stack-form compact"><button class="btn btn-ghost btn-xs">키 새로 생성</button></form>`;
  } else {
    twofa = `<p class="panel-hint">인증 앱으로 로그인을 한 단계 더 보호합니다. (관리자 계정 권장)</p>
      <form method="post" action="/account/2fa/setup"><button class="btn btn-primary btn-sm">2단계 인증 설정 시작</button></form>`;
  }
  // 운영사 콘솔 입구는 여기 둡니다, 고객사 사이트 메뉴에 두면 그 조직의 기능처럼 보입니다.
  const superLink = user.role === "SUPERADMIN"
    ? `<section class="panel panel-accent"><h2 class="panel-title">운영사 콘솔</h2>
        <p class="panel-hint">조직 개설·영업 관리·사용량은 운영사 콘솔에서 봅니다. 고객사 화면과는 별개입니다.</p>
        <a class="btn btn-primary btn-sm" href="/super">운영사 콘솔 열기</a></section>`
    : "";
  const body = `<section class="section page-top"><div class="container narrow">
    <h1 class="article-title">계정 설정</h1>${flashOf(query)}
    ${superLink}
    <section class="panel"><h2 class="panel-title">알림 받을 휴대폰</h2>
      <p class="panel-hint">계약서 서명 요청·본인확인 번호를 카카오 알림톡으로 받습니다. ${emailOn(env)
        ? "비워 두면 이메일로만 안내됩니다."
        : "<b>비워 두면 어떤 안내도 받지 못합니다</b>, 이 조직은 이메일 발송을 쓰지 않습니다."}</p>
      <form method="post" action="/account/phone" class="stack-form compact">
        <label>휴대폰<input type="tel" name="phone" value="${esc(user.phone ? user.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") : "")}" maxlength="13" inputmode="numeric" placeholder="010-1234-5678" autocomplete="tel" /></label>
        <button class="btn btn-primary btn-sm">저장</button></form></section>
    <section class="panel"><h2 class="panel-title">비밀번호 변경</h2>
      <form method="post" action="/account/password" class="stack-form">
        <label>현재 비밀번호<input type="password" name="current" required autocomplete="current-password" /></label>
        <label>새 비밀번호 (8자 이상)<input type="password" name="new" required minlength="8" autocomplete="new-password" /></label>
        <label>새 비밀번호 확인<input type="password" name="confirm" required autocomplete="new-password" /></label>
        <button class="btn btn-primary btn-sm">변경</button></form></section>
    <section class="panel"><h2 class="panel-title">2단계 인증 (2FA)</h2>${twofa}</section>
    ${kakaoReady(ctx.env) ? `<section class="panel"><h2 class="panel-title">카카오 로그인
      <span class="badge ${user.kakao_id ? "badge-ok" : "badge-muted"}">${user.kakao_id ? "연결됨" : "연결 안 함"}</span></h2>
      ${user.kakao_id
        ? `<p class="panel-hint">카카오로 바로 들어오실 수 있습니다. 해제해도 휴대폰 번호와 비밀번호로는 그대로 들어옵니다.</p>
           <form method="post" action="/account/kakao/unlink" data-confirm="카카오 연결을 해제할까요?"><button class="btn btn-ghost btn-sm">연결 해제</button></form>`
        : `<p class="panel-hint">한 번 연결해 두면 다음부터 비밀번호 없이 들어옵니다. 카카오 계정은 만들 때 이미 휴대폰 인증을 거치므로, 총회 안건 투표에서 본인 확인에도 쓰입니다.</p>
           <a class="btn-kakao btn-kakao-sm" href="/auth/kakao">${KAKAO_MARK}카카오 계정 연결하기</a>`}
    </section>` : ""}
    <section class="panel"><h2 class="panel-title">보안</h2>
      <p class="panel-hint">다른 기기·브라우저의 로그인 세션을 모두 종료합니다.</p>
      <form method="post" action="/account/logout-all" data-confirm="모든 기기에서 로그아웃할까요?"><button class="btn btn-ghost btn-sm">전 기기 로그아웃</button></form></section>
  </div></section>`;
  return html(layout({ title: "계정", assoc, base, user, body, csrf }));
}

// ================= 비밀번호 찾기 (내부 처리) =================
export function forgotForm(ctx) {
  const { env, query, csrf } = ctx;
  const auto = emailOn(env);
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead("비밀번호 찾기", auto ? "가입한 이메일로 재설정 링크를 보내드립니다." : `가입한 이메일을 입력하면 ${ctx.assoc && ctx.assoc.kind === "esign" ? "조직 관리자" : "상인회 관리자"}에게 재설정 요청이 전달됩니다.`, ctx.assoc)}
    ${flashOf(query)}
    <form method="post" action="/forgot" class="stack-form"><label>이메일<input type="email" name="email" required autocomplete="email" /></label>
      <button class="btn btn-primary btn-block">${auto ? "재설정 링크 받기" : "재설정 요청"}</button></form>
    <p class="auth-note">보안을 위해 이메일 존재 여부와 관계없이 동일하게 안내됩니다.${auto ? "" : " 관리자가 확인 후 임시 비밀번호를 발급합니다."}</p></div></div></section>`;
  return html(layout({ title: "비밀번호 찾기", assoc: ctx.assoc, base: ctx.base, body, csrf, authScreen: true, noIndex: true }));
}

// 이메일 재설정 링크로 진입하는 새 비밀번호 설정 폼
export function resetForm(ctx) {
  const { query, csrf } = ctx;
  const token = query.get("token") || "";
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead("새 비밀번호 설정", "8자 이상으로 입력해 주세요.", ctx.assoc)}
    ${flashOf(query)}
    <form method="post" action="/reset" class="stack-form">
      <input type="hidden" name="token" value="${esc(token)}" />
      <label>새 비밀번호<input type="password" name="password" minlength="8" required autocomplete="new-password" /></label>
      <button class="btn btn-primary btn-block">비밀번호 변경</button></form></div></div></section>`;
  return html(layout({ title: "새 비밀번호 설정", body, csrf, authScreen: true, noIndex: true }));
}

// ================= 설치 마법사 (최초 1회) =================
export async function setupForm(ctx) {
  const { db, query, csrf } = ctx;
  if ((await D.countUsers(db)) > 0) {
    return html(layout({ title: "설치 완료", body: `<section class="section page-top"><div class="container narrow"><h1 class="article-title">이미 설정되었습니다</h1><p>관리자 계정이 이미 존재합니다. <a href="/login">로그인</a> 하세요.</p></div></section>`, csrf }));
  }
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    <h1 class="auth-title">첫 설정</h1><p class="auth-sub">상인회와 관리자 계정을 만들어 시작하세요. (최초 1회)</p>${flashOf(query)}
    <form method="post" action="/setup" class="stack-form">
      <label>조직 이름<input type="text" name="assoc_name" required maxlength="100" placeholder="예: 서초구 상인회" autocomplete="organization" /></label>
      <div class="form-divider">상인회 관리자 (ADMIN)</div>
      <label>관리자 이메일<input type="email" name="admin_email" required autocomplete="email" /></label>
      <label>관리자 비밀번호 (8자 이상)<input type="password" name="admin_password" required minlength="8" autocomplete="new-password" /></label>
      <div class="form-divider">운영사 계정 (모든 고객사 · 사이트 복제 권한)</div>
      <label>슈퍼 이메일<input type="email" name="super_email" required /></label>
      <label>슈퍼 비밀번호 (8자 이상)<input type="password" name="super_password" required minlength="8" autocomplete="new-password" /></label>
      <button class="btn btn-primary btn-block">설정 완료하고 시작</button>
    </form><p class="auth-note">이 화면은 계정이 하나도 없을 때만 열립니다. 설정 후에는 자동으로 닫힙니다.</p></div></div></section>`;
  return html(layout({ title: "첫 설정", body, csrf }));
}

// ================= 플랫폼 랜딩 (루트) =================
export async function platformLanding(ctx) {
  const { db, csrf, query } = ctx;
  // 가입 점포 수는 조직마다 따로 묻지 않고 한 번에 센다(조직이 늘어도 질문 1번)
  const [list, bizCounts] = await Promise.all([ctx.assocList || D.listActiveAssociations(db), D.approvedBusinessCounts(db)]);
  const safeColor = (c) => /^#[0-9a-fA-F]{3,8}$/.test(c || "") ? c : "#0b6e4f";
  const cards = list.map((a) => `<a class="tenant-card" href="${a.custom_domain ? "https://" + esc(a.custom_domain) : "/t/" + esc(a.slug)}">
    <span class="tc-band" style="background:${safeColor(a.brand_color)}"></span>
    <span class="tc-avatar">${a.logo ? `<img src="${esc(mediaUrl(a.logo))}" alt="" />` : `<b>${esc(a.name.slice(0, 1))}</b>`}</span>
    <span class="tc-body"><strong>${esc(a.name)}</strong><em>${esc(a.tagline || "")}</em>
      <span class="tc-meta">${STOREFRONT_SVG} 가입 점포 ${bizCounts.get(a.id) || 0}곳</span></span>
  </a>`).join("") || `<p class="empty">첫 상인회를 기다리고 있어요.</p>`;
  const body = `
  <section class="landing-hero"><div class="container">
    <p class="hero-eyebrow">상인회·번영회·소상공인 모임을 위한</p>
    <h1 class="landing-title">우리 상권 홈페이지,<br /><span>5분 만에</span> 만드세요</h1>
    <p class="landing-lead">가입 점포 안내·지도, 공지·소식, 회원 게시판, 전자 동의서까지, 상인회에 꼭 필요한 기능만 담았습니다. 서버·개발 없이 바로 시작하세요.</p>
    <div class="hero-actions"><a href="/apply" class="btn btn-primary btn-lg">무료로 신청하기</a>
      <a href="#features" class="btn btn-ghost btn-lg">기능 둘러보기</a></div>
    <p class="hero-note">상인회가 아니신가요? <a href="/esign">전자계약만 따로 쓰실 수 있습니다 →</a></p>
    <p class="hero-note">프랜차이즈 본사이신가요? <a href="/homepage">가맹점 모집 홈페이지를 만들어 드립니다 →</a></p>
  </div></section>
  <section class="section" id="features"><div class="container">
    <div class="section-head"><h2 class="section-title">상인회에 필요한 모든 것</h2></div>
    <ul class="plain-list">
      ${[["가입 점포 안내", "점포별 소개와 사진·영상(유튜브·릴스 링크를 그대로 붙입니다)"],
         ["점포 지도", "네이버 지도 위에 우리 상권 점포를 한눈에"],
         ["공지·소식", "카테고리로 나뉘고 검색되는 공지 게시판"],
         ["회원 게시판", "회원만 들어오는 소통 공간 · 사진 여러 장"],
         ["전자 동의서", "동의서·계약을 링크로 보내고 그 자리에서 서명받습니다"],
        ].map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}
    </ul></div></section>
  <section class="section section-alt"><div class="container">
    <div class="section-head"><h2 class="section-title">함께하는 상인회</h2></div>
    <div class="landing-assoc-grid">${cards}</div></div></section>
  <section class="section"><div class="container">
    <a class="family-banner" href="https://urdeal.kr/" target="_blank" rel="noopener">
      <span class="fb-badge">FAMILY SERVICE</span>
      <span class="fb-text"><strong>유어딜, 돈버는 쇼핑</strong><em>할인 이용권·기프티콘 교환권·동네딜. 우리 상권 가게의 매출 채널이 되어드립니다.</em></span>
      <span class="fb-chev" aria-hidden="true">→</span></a></div></section>
  <section class="section section-dark"><div class="container cta-inner">
    <h2 class="section-title">지금 우리 상권도 시작해보세요</h2>
    <p class="section-lead">신청은 무료입니다. 검토 후 관리자 계정을 발급해 드립니다.</p>
    <a href="/apply" class="btn btn-primary btn-lg">무료 신청하기</a></div></section>`;
  return html(layout({ title: "상인회 홈페이지 플랫폼", body, csrf, scripts: CHAT_TAG(), product: { name: "상인회 플랫폼", home: "/", mark: "storefront", nav: false }, description: "상인회·번영회를 위한 홈페이지를 서버·개발 없이 5분 만에. 점포 안내·지도·공지·게시판·전자서명." }));
}

// 셀프 입점 신청 폼 (공개)
export function applyForm(ctx) {
  const { env, query, csrf } = ctx;
  const body = `<section class="section page-top"><div class="container auth-wrap"><div class="auth-card">
    ${authHead("홈페이지 신청", "간단히 신청하면 검토 후 관리자 계정을 발급해 드립니다. (무료)", ctx.assoc)}${flashOf(query)}
    <form method="post" action="/apply" class="stack-form">
      <label>상인회·모임 이름<input type="text" name="assoc_name" required maxlength="100" placeholder="예: 강남시장 상인회" autocomplete="organization" /></label>
      <label>담당자 성함<input type="text" name="contact_name" maxlength="60" autocomplete="name" /></label>
      <label>연락받을 이메일<input type="email" name="contact_email" required autocomplete="email" /></label>
      <label>연락처(선택)<input type="tel" name="contact_phone" maxlength="40" autocomplete="tel" /></label>
      <label>남기실 말(선택)<textarea name="message" rows="3" maxlength="2000" placeholder="점포 수, 원하는 기능 등 자유롭게"></textarea></label>
      <label class="check check-tap"><input type="checkbox" name="agree" value="1" required /> <a href="/privacy" target="_blank">개인정보 수집·이용</a>에 동의합니다.</label>
      ${turnstileWidget(env)}
      <button class="btn btn-primary btn-block">신청하기</button>
    </form><p class="auth-note">이미 계정이 있으신가요? <a href="/login">로그인</a></p></div></div></section>`;
  return html(layout({ title: "홈페이지 신청", body, csrf, scripts: turnstileScript(env) }));
}

// ================= 법적 페이지 (약관·개인정보) =================
async function platformInfo(db) {
  return {
    siteName: (await D.getSetting(db, "site_name")) || "상인회 플랫폼",
    operator: (await D.getSetting(db, "operator")) || "운영자",
    email: (await D.getSetting(db, "contact_email")) || "",
    phone: (await D.getSetting(db, "contact_phone")) || "",
  };
}
function legalWrap(title, inner, info, csrf) {
  const contact = [info.email && `이메일 ${esc(info.email)}`, info.phone && `전화 ${esc(info.phone)}`].filter(Boolean).join(" · ");
  const body = `<section class="section page-top"><div class="container narrow legal">
    <h1 class="article-title">${esc(title)}</h1>
    <p class="legal-meta">${esc(info.siteName)}${contact ? " · " + contact : ""}</p>
    ${inner}
  </div></section>`;
  return html(layout({ title, body, csrf }));
}
export async function terms(ctx) {
  const info = await platformInfo(ctx.db);
  const inner = `
    <h2>제1조 (목적)</h2><p>본 약관은 <b>${esc(info.siteName)}</b>(이하 "서비스")가 제공하는 <b>상인회·소상공인 홈페이지</b>와 <b>전자계약(전자서명)</b> 및 관련 기능의 이용 조건과 절차, 이용자와 운영자의 권리·의무를 규정함을 목적으로 합니다. 두 서비스는 각각 단독으로도 이용할 수 있습니다.</p>
    <h2>제2조 (정의)</h2><p>"이용자"란 서비스에 접속하여 이 약관에 따라 서비스를 이용하는 상인회·기업·회원·방문자를 말합니다. "회원"이란 계정을 등록한 이용자를 말합니다. "서명자"란 계정 없이 전달받은 링크로 전자서명하는 이용자를 말합니다.</p>
    <h2>제3조 (서비스의 제공)</h2><p>서비스는 점포 안내·지도, 공지·소식, 회원 게시판, 전자 동의서(전자서명), 가맹점 모집 홈페이지(상담 신청 접수·관리) 등을 제공합니다. 운영자는 서비스 내용을 변경하거나 중단할 수 있으며, 중대한 변경 시 사전에 공지합니다.</p>
    <h2>제4조 (회원의 의무)</h2><p>회원은 타인의 권리를 침해하거나 법령·공서양속에 반하는 게시물을 등록해서는 안 되며, 계정 정보를 안전하게 관리할 책임이 있습니다.</p>
    <h2>제5조 (게시물의 관리)</h2><p>운영자·상인회 관리자는 관련 법령을 위반하거나 부적절한 게시물을 사전 통지 없이 삭제·이동할 수 있습니다.</p>
    <h2>제6조 (전자서명)</h2><p>서비스가 제공하는 전자서명은 서명자 확인(로그인)·서명 의사(동의)·위변조 방지(해시·디지털 서명)·감사추적(시각·IP·기기)을 갖춘 일반 전자서명입니다. 고강도 인증이 필요한 용도는 별도 검토가 필요합니다.</p>
    <h2 id="billing">제7조 (유료 서비스 · 자동결제 · 환불)</h2>
    <p>① 홈페이지 제작·운영 서비스의 요금은 <b>초기 제작비(1회)</b>와 <b>월 이용료</b>로 구성되며, 금액은 계약 시 운영자와 이용자가 정하고 관리 화면의 [이용료 결제]에 표시합니다. 표시 금액은 부가가치세를 포함합니다.</p>
    <p>② 이용자가 카드를 등록하면 그 즉시 초기 제작비(남아 있는 경우)와 첫 달 이용료가 결제되고, 이후 <b>매월 같은 날</b>(그 날짜가 없는 달은 말일) 월 이용료가 등록한 카드로 자동 결제됩니다. 결제는 토스페이먼츠(주)가 대행하며, 카드번호는 서비스에 저장되지 않습니다.</p>
    <p>③ 이용자는 관리 화면에서 <b>언제든 해지</b>할 수 있습니다. 해지하면 다음 결제일부터 결제되지 않으며, 이미 결제한 기간이 끝날 때까지 서비스를 이용할 수 있습니다.</p>
    <p>④ 결제가 실패하면 3일 간격으로 최대 3회 다시 시도하며, 모두 실패하면 자동결제가 중단되고 요금제가 무료로 전환됩니다.</p>
    <p>⑤ 환불: 월 이용료는 결제일로부터 7일 이내이고 그 기간에 서비스를 이용하지 않은 경우 전액 환불합니다. 이미 이용이 시작된 기간의 이용료는 일할 계산하여 환불하지 않습니다. 초기 제작비는 제작 착수 전에는 전액 환불하고, 착수 후에는 진행된 작업 범위를 뺀 금액을 환불합니다. 환불은 위 연락처로 요청합니다.</p>
    <p>⑥ 운영자가 요금을 바꾸는 경우 적용 30일 전까지 이용자에게 알리며, 이용자는 그 전에 해지할 수 있습니다.</p>
    <h2>제8조 (면책)</h2><p>운영자는 천재지변, 이용자의 귀책, 제3자 서비스(지도·영상 등)의 장애로 인한 손해에 대해 책임을 지지 않습니다.</p>
    <h2>제9조 (문의)</h2><p>본 약관 관련 문의는 위 연락처로 접수합니다.</p>`;
  return legalWrap("이용약관", inner, info, ctx.csrf);
}
export async function privacy(ctx) {
  const info = await platformInfo(ctx.db);
  const inner = `
    <p><b>${esc(info.siteName)}</b>(이하 "서비스")는 이용자의 개인정보를 중요하게 생각하며, 「개인정보 보호법」 등 관련 법령을 준수합니다.</p>
    <h2>1. 수집하는 개인정보 항목</h2><p>회원가입·입점신청 시 <b>이름, 이메일, 연락처, 점포 정보</b>를 수집합니다. <b>가맹 상담 신청</b> 시에는 <b>성함, 연락처, 희망 지역, 창업 예산, 유입 경로, 문의 내용</b>을 수집하며, 마케팅 정보 수신은 선택 동의 항목입니다. 서비스 이용 과정에서 접속 IP·기기 정보·서비스 이용 기록이 자동 생성·수집될 수 있습니다. 전자서명 시 서명자·시각·IP·기기 정보가 기록됩니다.</p>
    <h2>2. 수집·이용 목적</h2><p>회원 식별 및 관리, 서비스 제공(점포 안내·공지·게시판·전자서명), <b>가맹·창업 상담 응대</b>, 문의 응대, 부정 이용 방지를 위해 이용합니다. 가맹 상담 신청 정보는 해당 브랜드(가맹본부)의 상담 목적으로만 쓰이며, 별도 동의 없이 다른 목적으로 이용하지 않습니다.</p>
    <h2>3. 보유·이용 기간</h2><p>수집·이용 목적 달성 시 지체 없이 파기합니다. 다만 관련 법령에 따라 보존이 필요한 경우 해당 기간 동안 보관합니다. 회원 탈퇴 시 계정 정보는 삭제되며, 전자서명 기록은 법적 효력·분쟁 대비를 위해 별도 기간 보관될 수 있습니다. <b>가맹 상담 신청 정보는 상담이 종료되면 지체 없이 삭제</b>하며, 신청자는 아래 연락처로 삭제를 요청할 수 있습니다.</p>
    <h2>4. 제3자 제공·처리위탁</h2><p>서비스는 원칙적으로 개인정보를 외부에 제공하지 않습니다. 지도(네이버) 및 영상(유튜브·인스타그램·네이버TV)은 이용자가 직접 링크·연동하는 외부 서비스이며, 해당 서비스의 정책이 적용됩니다. 서비스 인프라는 Cloudflare를 통해 운영됩니다. <b>유료 서비스의 카드 결제는 토스페이먼츠(주)에 위탁</b>하며, 서비스는 카드사명과 가려진 카드번호 일부·결제 내역만 보관합니다(카드번호 전체는 보관하지 않습니다).</p>
    <h2>5. 쿠키</h2><p>로그인 유지와 보안(위조 요청 차단)에 쿠키를 씁니다. 이와 별개로, 상인회 홈을 여러 구성으로 나눠 비교하는 동안
      <b>어느 구성으로 들어왔는지</b>를 30분간 기억하는 쿠키(<code>sc_hv</code>)를 둘 수 있습니다. 사본 이름 한 조각만 담기며
      개인을 식별하지 않고, 해당 상인회 주소 안에서만 쓰이고, 30분 뒤 스스로 사라집니다. 브라우저 설정에서 쿠키를 거부해도
      서비스 이용에는 지장이 없습니다(비교 통계에만 잡히지 않습니다).</p>
    <h2 id="pixel">5-1. 광고 효과 측정 (메타 픽셀)</h2>
    <p>메타 광고를 하는 브랜드의 <b>모집 홈페이지</b>에는 메타 픽셀이 들어 있을 수 있으며, 그런 화면은 상담 신청서에 그 사실을 적어 둡니다.
      광고 효과를 재고 관심 있을 만한 분에게 광고를 보여 주는 데 씁니다.</p>
    <ul>
      <li><b>받는 곳</b>: Meta Platforms, Inc. (미국)</li>
      <li><b>보내는 항목</b>: 방문한 주소와 들어온 경로, 접속 IP · 브라우저 정보, 메타가 두는 쿠키(<code>_fbp</code> · <code>_fbc</code>), 방문 · 상담 신청 완료 · 전화 버튼 누름 여부</li>
      <li><b>보내지 않는 항목</b>: 성함 · 연락처 · 희망 지역 · 예산 · 문의 내용</li>
      <li><b>보관</b>: 메타의 개인정보 처리방침에 따릅니다.</li>
      <li><b>거부하는 법</b>: 브라우저에서 쿠키나 추적을 막거나, 페이스북 · 인스타그램의 광고 설정에서 끌 수 있습니다. 거부해도 상담 신청은 그대로 됩니다.</li>
    </ul>
    <h2>6. 이용자의 권리</h2><p>이용자는 언제든지 본인의 개인정보 열람·정정·삭제·처리정지를 요청할 수 있으며, 계정 설정 또는 문의처를 통해 행사할 수 있습니다.</p>
    <h2>7. 안전성 확보 조치</h2><p>비밀번호는 복호화 불가능한 방식(PBKDF2)으로 저장하고, 통신은 HTTPS로 암호화합니다. 2단계 인증(2FA)을 제공합니다.</p>
    <h2 id="meta">8. 메타(페이스북 · 인스타그램) 광고 성과 데이터</h2>
    <p>광고 운영을 맡긴 고객사가 메타 비즈니스 관리자에서 접근 권한을 준 광고 계정에 한해, 메타 마케팅 API로 광고 성과 데이터를 읽고, 고객사가 허락한 범위에서만 광고 설정을 바꿉니다.</p>
    <ul>
      <li><b>읽는 항목</b>: 캠페인 · 광고 세트 · 광고 이름, 광고비, 노출수, 도달수, 빈도, 링크 클릭수, 구매 수와 구매 금액, 상담 신청(잠재 고객) 수</li>
      <li><b>읽지 않는 항목</b>: 광고를 본 사람의 이름 · 연락처 등 개인을 알아볼 수 있는 정보(상담 신청자 정보는 아래 9항 범위에서만 다룹니다)</li>
      <li><b>쓰는 곳</b>: 고객사에 드리는 광고 성과 보고서와 예산 조정 · 소재 교체 제안</li>
      <li><b>바꾸는 것</b>: 고객사가 "담당자 승인 후 적용" 또는 "자동 적용"을 고른 경우에만, 손해 나는 광고세트 · 광고 끄기와 광고세트 하루 예산 조정(한 번에 20% 이내)만 합니다. 바꾸기 전 값을 기록해 되돌릴 수 있습니다. 이미 돌고 있는 광고의 타기팅 · 소재는 고치지 않습니다.</li>
      <li><b>새로 만드는 것</b>: 운영사 담당자가 콘솔에서 직접 누를 때만, 새 캠페인이나 새 광고(고객사 페이지 이름의 광고 게시물)를 언제나 꺼진 상태로 만들고, 상담 신청 광고에 쓸 신청서(이름 · 이메일 · 전화번호를 묻는 양식)를 고객사 페이지에 만듭니다. 신청서는 광고에 붙이기 전에는 아무에게도 보이지 않습니다. 페이지 담벼락에는 글을 올리지 않으며, 켜는 것은 사람이 메타 광고 관리자에서 확인한 뒤 합니다.</li>
      <li><b>외부 전달</b>: 보고서 요약 문장을 만들 때 광고 이름과 성과 숫자를 Anthropic PBC(미국)의 AI 서비스로 보내며, 해당 서비스는 이를 학습에 쓰지 않습니다.</li>
      <li><b>보관 기간</b>: 보고서는 만든 뒤 90일 동안 보관하고 지웁니다. 계약이 끝나면 즉시 지웁니다.</li>
    </ul>
    <p><b>데이터 삭제 요청</b>: 메타 비즈니스 관리자 → 비즈니스 설정 → 파트너에서 접근 권한을 해제하면 그 즉시 수집이 멈춥니다. 이미 만든 보고서는 아래 문의처로 "메타 광고 데이터 삭제"라고 요청하시면 7일 안에 지우고 결과를 알려 드립니다.</p>
    <h2 id="meta-leads">9. 메타 상담 신청 광고 신청자 정보</h2>
    <p>고객사가 운영을 맡긴 메타(페이스북 · 인스타그램) 상담 신청 광고에 신청한 분의 정보를, 그 고객사가 연락드릴 수 있도록 옮깁니다. 고객사가 해당 페이지의 신청자 정보 접근 권한을 준 경우에만 합니다.</p>
    <ul>
      <li><b>받는 항목</b>: 신청서에 직접 적은 이름 · 전화번호 · 이메일과 신청서의 그 밖의 답, 신청 시각, 신청한 광고 이름</li>
      <li><b>쓰는 곳</b>: 신청하신 고객사가 상담 연락을 드리는 데에만 씁니다. 운영사 자체 광고, 맞춤 타깃 만들기, 다른 회사 제공에는 쓰지 않습니다.</li>
      <li><b>보관 장소</b>: 고객사별로 따로 만든 비공개 구글 시트에 한 줄씩 넣으며, 해당 고객사와 운영사 담당자만 볼 수 있습니다. 작업 기록에는 신청 건수만 남기고 이름 · 연락처는 남기지 않습니다.</li>
      <li><b>보관 기간</b>: 고객사와의 계약이 끝나면 지체 없이 지웁니다. 고객사나 신청하신 분이 요청하면 그 전이라도 지웁니다.</li>
    </ul>
    <p><b>삭제 요청</b>: 아래 문의처로 "메타 상담 신청 정보 삭제"라고 요청하시면 7일 안에 지우고 결과를 알려 드립니다.</p>
    <h2>10. 개인정보 보호책임자·문의</h2><p>${esc(info.operator)}${info.email ? ` (이메일 ${esc(info.email)})` : ""}${info.phone ? ` (전화 ${esc(info.phone)})` : ""}</p>`;
  return legalWrap("개인정보처리방침", inner, info, ctx.csrf);
}

// ================= SEO: sitemap · robots =================
function originOf(ctx) {
  const scheme = ctx.request.headers.get("x-forwarded-proto") || ctx.env.PUBLIC_SCHEME || "https";
  return `${scheme}://${ctx.url.host}`;
}
export async function sitemap(ctx) {
  const { db } = ctx;
  const o = originOf(ctx);
  const urls = [];
  const add = (loc, lastmod) => urls.push(`<url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(String(lastmod).slice(0, 10))}</lastmod>` : ""}</url>`);
  // 읽기(점포 · 공지)는 조직마다 동시에 하고, 주소를 적는 순서는 예전 그대로 둔다.
  // 조직마다 차례로 읽으면 조직 수 × 3번을 기다려, 조직이 많아지면 검색 로봇이 기다리다 포기한다.
  const loadAssoc = (a) => Promise.all([D.listBusinessesPaged(db, a.id, { perPage: 200 }), D.listNotices(db, a.id, 200)]);
  const emitAssoc = (a, prefix, [bizPage, notices]) => {
    add(prefix || o + "/");
    for (const p of ["/businesses", "/map", "/notices", "/events"]) add((prefix || o) + p);
    for (const b of bizPage.items) add(`${prefix || o}/business/${encodeURIComponent(b.slug)}`, b.updated_at || b.created_at);
    for (const n of notices) add(`${(prefix || o)}/notices/${n.id}`, n.created_at);
  };
  // 개별 도메인으로 접속: 그 상인회의 URL 만, 루트 경로 기준으로 (검색엔진은 같은 호스트 URL 만 수집)
  const own = await D.getAssociationByDomain(db, ctx.url.hostname);
  if (own) {
    emitAssoc(own, "", await loadAssoc(own));
  } else {
    add(o + "/");
    // 제품 소개 페이지, 검색으로 들어오는 입구다. 테넌트 개별 도메인에서는 넣지 않는다(남의 간판이 된다).
    add(o + "/esign");
    add(o + "/homepage");
    // 개별 도메인 사이트는 그 도메인의 /sitemap.xml 에서 수집 (중복 노출 방지)
    const orgs = (await D.listActiveAssociations(db)).filter((a) => !a.custom_domain);
    const loaded = await Promise.all(orgs.map(loadAssoc));
    orgs.forEach((a, i) => emitAssoc(a, `${o}/t/${encodeURIComponent(a.slug)}`, loaded[i]));
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
export function robots(ctx) {
  const o = originOf(ctx);
  // 공개 페이지는 모두 크롤 허용, 관리/개인/생성 경로만 차단 (테넌트 경로 포함). 사이트맵 명시.
  const disallow = [
    "/admin", "/super", "/dashboard", "/account", "/setup",
    "/*/admin", "/*/dashboard", "/*/board", "/*/polls", "/*/account", "/*/sign", "/*/invite",
    // 캠페인 랜딩 사본은 광고를 타고 들어오는 자리다. 검색에까지 올리면 본 랜딩과 같은 내용으로
    // 서로 순위를 갉아먹는다(중복 콘텐츠).
    "/l/", "/*/l/",
    "/*.csv$", "/*.ics$",
  ].map((p) => `Disallow: ${p}`).join("\n");
  return text(`User-agent: *\nAllow: /\n${disallow}\nSitemap: ${o}/sitemap.xml\n`);
}

// ================= 계약서 작성기 =================
//
// "직접 입력" 은 지금도 됐다, 빈 textarea 에 붙여넣는 것이었다.
// 그런데 계약서에는 규칙이 있다(조·항·호·목적물 표시·말미 문구). 그 규칙을 아는 사람만
// 제대로 된 계약서를 쓸 수 있었고, 모르는 사람은 줄글을 넣고 줄글을 받았다.
//
// 여기서는 그 규칙을 **버튼이 대신 써 준다**. 저장되는 건 여전히 평문이라
// 해시·봉인·좌표계·증적이 전부 그대로다, 자유 편집기(굵게·표·글꼴)를 넣지 않은 이유가 이것이다.
// 지면 줄바꿈이 흔들리면 그 위에 놓은 서명 자리가 어긋난다.
export async function adminDocumentWrite(ctx) {
  const { db, assoc, base, user, query, csrf } = ctx;
  const id = Number(query.get("doc") || 0);
  const doc = id ? await docOf(ctx, id) : null;
  if (id && (!doc || doc.association_id !== assoc.id)) return notFoundResponse(ctx);
  if (doc && !doc.draft) return redirect(`${base}/admin/documents/${doc.id}`);
  const members = await D.listSignerCandidates(db, assoc.id, assoc.kind);
  const memberChecks = members.length
    ? members.map((m) => `<label class="check member-check"><input type="checkbox" name="members" value="${m.id}" /> ${esc(m.name)} <small>${esc(m.email)}</small></label>`).join("")
    : `<p class="empty">사내 회원이 없습니다. 아래에서 <b>외부 상대방</b>으로 보내 주세요.</p>`;

  // 아직 채우지 않은 빈칸. 서명 자리를 놓기 **전에** 채워야 한다, 글자 수가 달라지면
  // 지면 줄바꿈이 달라지고, 그 위에 놓은 서명 자리가 어긋난다.
  const blanks = doc ? extractVars(doc.body) : [];
  const blankPanel = blanks.length ? `<section class="panel wt-blanks"><h2 class="panel-title">빈칸 채우기 <span class="badge badge-wait">${blanks.length}개</span></h2>
      <p class="panel-hint">계약마다 달라지는 값입니다. <b>서명 자리를 놓기 전에</b> 채워 주세요,
        글자 수가 달라지면 지면의 줄이 밀리고, 그 위에 놓아 둔 서명 자리가 어긋납니다.
        빈칸이 남아 있으면 계약서를 보낼 수 없습니다.</p>
      <form method="post" action="${base}/admin/documents/${doc.id}/fill" class="blank-grid">
        ${blanks.map((n) => `<label>${esc(n)}<input type="text" name="var_${esc(n)}" maxlength="200" autocomplete="off" /></label>`).join("")}
        <button class="btn btn-primary btn-sm">빈칸 채우기</button></form></section>` : "";

  // 서명 자리를 당사자별로 놓아 두었는가. 놓았다면 보내기 화면은 '누가 몇 번째 당사자인가' 를 묻는다.
  const slots = doc ? await D.usedSlots(db, doc.id) : [];
  const partyNames = doc ? await D.listDocParties(db, doc.id) : {};
  const fieldN = doc ? await D.countFields(db, doc.id) : 0;
  const memberOpts = members.map((m) => `<option value="${m.id}">${esc(m.name)}${m.email ? ` (${esc(m.email)})` : ""}</option>`).join("");
  const partyRows = slots.length
    ? Array.from({ length: Math.max(...slots) }, (_, i) => `<div class="wt-party">
        <div class="wt-party-no">${esc(D.partyLabel(partyNames, i + 1))}</div>
        <select name="party_${i}" data-party="${i}" required>
          <option value="">, 고르세요, </option>${memberOpts}
          <option value="ext">외부 상대방 (회원이 아닌 사람)</option></select>
        <div class="wt-ext" data-ext="${i}" hidden>
          <input type="text" name="ext_name_${i}" maxlength="60" placeholder="이름" autocomplete="off" />
          <input type="text" name="ext_org_${i}" maxlength="80" placeholder="상호 (선택)" autocomplete="off" />
          <input type="email" name="ext_email_${i}" maxlength="120" placeholder="이메일" autocomplete="off" />
          <input type="tel" name="ext_phone_${i}" maxlength="20" placeholder="휴대폰" autocomplete="off" />
        </div></div>`).join("")
    : "";

  // 버튼 하나가 무엇을 써 넣는지. 규칙은 paper.js 의 조판이 읽는 것과 같아야 한다.
  const TOOLS = [
    ["article", "조", "제N조 (제목)", "조문을 시작합니다. 번호는 자동으로 붙습니다."],
    ["clause", "항", "① ② ③", "조문 아래 항입니다. 번호가 이어집니다."],
    ["item", "호", "1. 2. 3.", "항 아래 호입니다."],
    ["label", "표 줄", "소재지   서울…", "목적물 표시처럼 이름표와 값을 한 줄에."],
    ["para", "문단", "그냥 줄", "번호 없는 문단입니다."],
    ["closing", "말미", "본 계약을 증명하기…", "계약서 맨 끝의 문구와 서명란 안내입니다."],
    ["blank", "빈칸", "{{보증금}}", "계약마다 달라지는 값입니다. 아래에서 한꺼번에 채웁니다."],
  ];
  const toolBtns = TOOLS.map(([k, label, sample, hint]) =>
    `<button type="button" class="wt-btn" data-ins="${k}" title="${esc(hint)}"><b>${esc(label)}</b><span>${esc(sample)}</span></button>`).join("");

  const startBody = doc ? doc.body : "";
  const body = await consoleShell(ctx, { title: "계약서 쓰기", active: "documents",
    sub: `<a href="${base}/admin/documents">← 문서 목록</a>${doc ? ` · 작성 중 · 마지막 저장 ${esc(kstStamp(doc.created_at, { year: false }))}` : ""}`,
    actions: `<span class="wt-saved" id="wtSaved" aria-live="polite"></span>
        <button type="button" class="btn btn-ghost btn-sm" id="wtSave">임시저장</button>`,
    body: `
    <div class="write-grid">
      <div class="write-left">
        <label>제목<input type="text" id="wtTitle" maxlength="200" value="${esc(doc ? doc.title : "")}" placeholder="예: 상가건물 임대차계약서" autocomplete="off" /></label>
        <div class="wt-tools">${toolBtns}</div>
        <!-- 빈칸만 이름을 먼저 묻는다. 본문에 {{이름}} 을 넣고 그걸 고쳐 쓰게 하면,
             이어서 친 글자가 괄호 **안쪽**에 들어가 "{{보증금 원으로 한다.}}" 가 된다. -->
        <div class="wt-blankask" id="wtBlankAsk" hidden>
          <label>빈칸 이름<input type="text" id="wtBlankName" maxlength="30" placeholder="예: 보증금" autocomplete="off" /></label>
          <button type="button" class="btn btn-primary btn-sm" id="wtBlankAdd">넣기</button>
          <button type="button" class="btn btn-ghost btn-sm" id="wtBlankCancel">취소</button>
        </div>
        <p class="wt-hint">커서가 있는 자리에 넣습니다. <b>조</b>와 <b>항</b>은 앞의 번호를 보고 다음 번호를 스스로 붙입니다.</p>
        <label class="wt-bodylabel">본문<textarea id="wtBody" rows="24" spellcheck="false" placeholder="맨 윗줄에 계약서 이름을 쓰면 표제가 됩니다.&#10;예) 상가건물 임대차계약서">${esc(startBody)}</textarea></label>
        <p class="wt-count" id="wtCount"></p>
      </div>
      <div class="write-right">
        <div class="wt-previewhead"><b>지면 미리보기</b><span id="wtPages"></span></div>
        <div class="paper-wrap" id="wtPreview"></div>
        <p class="wt-hint">실제 계약서와 <b>같은 자리에서 줄이 끊깁니다</b>, 서명 자리는 이 지면 위에 놓입니다.</p>
        <!-- 링크는 늘 있고, 저장 전에만 숨긴다. 처음 저장한 순간 스크립트가 켠다,
             화면을 새로 고쳐야만 나타나면 아무도 못 찾는다. -->
        <a class="btn btn-ghost btn-sm wt-fields" id="wtFields"
           href="${doc ? `${base}/admin/documents/${doc.id}/fields` : "#"}"${doc ? "" : " hidden"}>서명 자리 놓기${fieldN ? ` (${fieldN}칸)` : ""} →</a>
        <p class="wt-hint">${!doc ? "서명 자리는 <b>임시저장</b> 후에 놓을 수 있습니다."
          : blanks.length ? `아래 <b>빈칸 ${blanks.length}개</b>를 먼저 채우세요. 나중에 채우면 글자 수가 달라져 지면의 줄이 밀리고, 놓아 둔 서명 자리가 어긋납니다.`
          : "서명·도장·날짜 자리를 지면 위에 직접 놓습니다. <b>보내기 전에</b> 놓아 두면 각자 자기 자리만 채웁니다."}</p>
      </div>
    </div>
    ${blankPanel}
    <form method="post" action="${base}/admin/documents/${doc ? doc.id : 0}/publish" class="panel wt-send" id="wtSendForm">
      <h2 class="panel-title">보내기</h2>
      <p class="panel-hint">보내면 계약이 됩니다, 서명 요청이 나가고, 계약당 과금이면 이때 한 번 청구됩니다.
        <b>보내기 전에는 몇 번을 고쳐도 아무 일도 일어나지 않습니다.</b></p>
      <div class="form-two"><label>서명 기한 (선택)<input type="date" name="due_date" /></label>
        <label class="check check-inline"><input type="checkbox" name="ordered" value="1" /> 순차 서명</label></div>
      ${slots.length ? `<div class="form-divider">당사자</div>
        <p class="panel-hint">서명 자리를 <b>${Math.max(...slots)}명 몫</b>으로 놓아 두었습니다. 그 자리가 각각 누구인지 정해 주세요.
          외부 상대방에게는 보내는 즉시 서명 링크가 나갑니다.</p>
        <div class="wt-parties">${partyRows}</div>`
      : `<div class="form-divider">서명 대상</div>
        <label class="check"><input type="radio" name="target" value="all" checked /> 전체 회원</label>
        <label class="check"><input type="radio" name="target" value="select" /> 특정 회원</label>
        <div class="member-picker">${memberChecks}</div>`}
      <button class="btn btn-primary" id="wtSend"${doc ? "" : " disabled"}>계약서 보내기</button>
      ${doc ? `<a class="btn btn-ghost btn-sm" href="${base}/admin/documents/${doc.id}/bulk">여러 명에게 한꺼번에 →</a>` : ""}
      ${doc ? `<button type="submit" class="btn btn-ghost btn-sm" formaction="${base}/admin/documents/${doc.id}/draft-delete" formnovalidate data-confirm="작성 중인 이 계약서를 지울까요? 되돌릴 수 없습니다.">초안 지우기</button>` : ""}
      ${doc ? "" : `<p class="panel-hint">먼저 <b>임시저장</b>을 눌러 주세요. 저장해야 보낼 수 있습니다.</p>`}
    </form>` });
  return html(layout({ title: "계약서 쓰기", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/write.js")}" defer></script>` }));
}

// ---------- 대량 발송 ----------
// 같은 계약서를 명단대로 각각 한 부씩. 여기서는 **아직 아무것도 나가지 않는다**,
// 명단을 읽고, 틀린 줄을 보여 주고, 누가 어느 자리에 앉는지만 정한다.
export async function adminDocBulk(ctx) {
  const { db, assoc, base, user, params, query, csrf } = ctx;
  const d = await docOf(ctx, params.id);
  if (!d || d.association_id !== assoc.id) return notFoundResponse(ctx);
  if (!d.draft) return redirect(`${base}/admin/documents/${d.id}`);
  const blanks = extractVars(d.body);
  const slots = await D.usedSlots(db, d.id);
  const partyNames = await D.listDocParties(db, d.id);
  const members = await D.listSignerCandidates(db, assoc.id, assoc.kind);
  const fieldN = await D.countFields(db, d.id);
  const memberOpts = members.map((m) => `<option value="${m.id}">${esc(m.name)}${m.email ? ` (${esc(m.email)})` : ""}</option>`).join("");
  const need = slots.length ? Math.max(...slots) : 0;

  // 당사자 자리가 있으면 '명단의 사람은 어느 자리인가' 를 반드시 정해야 한다.
  const partyRows = need
    ? Array.from({ length: need }, (_, i) => {
        const n = i + 1;
        return `<div class="wt-party bulk-party">
          <div class="wt-party-no">${esc(D.partyLabel(partyNames, n))}</div>
          <label class="check check-inline"><input type="radio" name="to_slot" value="${n}"${n === need ? " checked" : ""} /> 명단의 사람</label>
          <select name="party_${n}" data-fixed="${n}">
            <option value="">, 우리 쪽 사람, </option>${memberOpts}
          </select></div>`;
      }).join("")
    : "";

  const blankList = blanks.length
    ? `<p class="panel-hint">이 계약서의 빈칸은 <b>${blanks.map((b) => esc(b)).join("</b> · <b>")}</b> 입니다.
       명단 머리글에 이 이름을 그대로 쓰면 사람마다 다른 값이 들어갑니다.</p>`
    : `<p class="panel-hint">이 계약서에는 사람마다 달라지는 빈칸이 없습니다, 모두 같은 내용으로 나갑니다.</p>`;

  const batches = (await D.listBatches(db, assoc.id, 10, { assoc, user })).filter((b) => b.source_id === d.id);
  const history = batches.length
    ? `<section class="panel"><h2 class="panel-title">지난 명단</h2>
       <div class="table-scroll"><table class="admin-table"><thead><tr><th>이름</th><th>진행</th><th>만든 날</th><th></th></tr></thead><tbody>
       ${batches.map((b) => `<tr><td>${titleWithSlots(b.title)}</td>
         <td>${b.sent}/${b.total} 보냄${b.failed ? ` · <span class="txt-warn">실패 ${b.failed}</span>` : ""}</td>
         <td>${esc(kstStamp(b.created_at, { year: false }))}</td>
         <td><a class="btn btn-ghost btn-sm" href="${base}/admin/bulk/${b.id}">열기</a></td></tr>`).join("")}
       </tbody></table></div></section>`
    : "";

  const body = await consoleShell(ctx, { title: "여러 명에게 한꺼번에 보내기", active: "documents",
    sub: `<a href="${base}/admin/documents/write?doc=${d.id}">← ${esc(d.title)}</a>`,
    body: `
    ${fieldN ? "" : `<div class="flash flash-warn">서명 자리를 아직 놓지 않았습니다.
      <a href="${base}/admin/documents/${d.id}/fields">먼저 놓아 두시면</a> 받는 사람마다 자기 자리에서 바로 서명합니다.</div>`}
    <form method="post" action="${base}/admin/documents/${d.id}/bulk" enctype="multipart/form-data" class="panel bulk-form">
      <h2 class="panel-title">1. 명단</h2>
      ${blankList}
      <p class="panel-hint">첫 줄은 머리글입니다, <b>이름 · 휴대폰 · 이메일 · 상호</b>${blanks.length ? ` · <b>${blanks.map((b) => esc(b)).join("</b> · <b>")}</b>` : ""}.
        휴대폰과 이메일은 <b>둘 중 하나만 있어도</b> 됩니다. 한 번에 ${BULK_MAX}명까지.</p>
      <p><a class="btn btn-ghost btn-sm" href="${base}/admin/documents/${d.id}/bulk/sample">명단 양식 내려받기 (CSV)</a></p>
      <label class="bulk-file">명단 파일 (CSV)<input type="file" name="roster" accept=".csv,text/csv,text/plain" /></label>
      <p class="panel-hint">엑셀의 기본 '.csv' 는 한글이 깨집니다, <b>[다른 이름으로 저장 → CSV UTF-8]</b> 로 저장하시거나,
        엑셀에서 칸을 <b>복사해 아래에 붙여넣기</b> 하세요. 붙여넣기가 가장 확실합니다.</p>
      <label>붙여넣기<textarea name="paste" rows="8" spellcheck="false" placeholder="이름&#9;휴대폰&#9;이메일${blanks.length ? `&#9;${blanks.join("&#9;")}` : ""}&#10;홍길동&#9;010-1234-5678&#9;hong@example.com"></textarea></label>

      <h2 class="panel-title">2. 누가 어느 자리에 앉나</h2>
      ${need ? `<p class="panel-hint">서명 자리를 <b>${need}명 몫</b>으로 놓아 두었습니다.
          명단의 사람이 앉을 자리 하나를 고르고, 나머지 자리는 <b>모든 계약서에서 같은 사람</b>이 맡습니다.</p>
        <div class="wt-parties">${partyRows}</div>`
        : `<p class="panel-hint">당사자 자리를 나누지 않았습니다, 명단의 사람이 그대로 서명자가 됩니다.</p>`}

      <h2 class="panel-title">3. 보내기 조건</h2>
      <div class="form-two">
        <label>계약서 제목<input type="text" name="title" maxlength="200" value="${esc(d.title)}" autocomplete="off" /></label>
        <label>서명 기한 (선택)<input type="date" name="due_date" /></label>
      </div>
      <p class="panel-hint">제목에 <b>{{이름}}</b> 또는 <b>{{상호}}</b> 를 쓰면 받는 사람마다 채워집니다, 목록에서 구분하기 쉬워집니다.</p>
      ${need > 1 ? `<label class="check check-inline"><input type="checkbox" name="ordered" value="1" /> 순차 서명 (앞 사람이 서명해야 다음 사람 차례)</label>` : ""}
      <button class="btn btn-primary">명단 확인하기</button>
      <p class="panel-hint">여기서는 아직 아무것도 나가지 않습니다. 다음 화면에서 명단을 보고 보내기를 누릅니다.</p>
    </form>
    ${history}` });
  return html(layout({ title: "여러 명에게 보내기", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/bulk.js")}" defer></script>` }));
}

const BULK_ROW_LABEL = { pending: "대기", sending: "보내는 중", sent: "보냄", failed: "실패" };
// 010-1234-5678. 붙여 쓴 열한 자리는 눈으로 훑어 대조하기 어렵다.
const phoneText = (v) => String(v || "").replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
// 제목의 {{상호}} 는 사람마다 채워지는 자리다. 날것으로 두면 '고장난 화면' 으로 읽히므로
// 괄호를 벗기고 자리인 것이 보이게 칠한다.
const titleWithSlots = (t) =>
  esc(String(t || "")).replace(/\{\{([^}]+)\}\}/g, (_, n) => `<i class="bulk-slot">${n}</i>`);

// 명단 한 장, 여기서 실제로 보낸다. 몇 명씩 나눠 보내므로 진행률이 함께 움직인다.
export async function adminBulkView(ctx) {
  const { db, assoc, base, user, params, query, csrf } = ctx;
  const b = await D.getBatch(db, Number(params.bid));
  if (!D.canSeeBatch(assoc, user, b)) return notFoundResponse(ctx);
  const rows = await D.listBatchRows(db, b.id);
  const c = await D.batchCounts(db, b.id);
  const src = await D.getDocument(db, b.source_id);
  const partyNames = src ? await D.listDocParties(db, b.source_id) : {};
  const done = c.sent + c.failed;
  const pct = c.total ? Math.round((done / c.total) * 100) : 0;
  const started = done > 0;
  // 지급대장 양식으로 보낸 명단인가 -- 이 명단만 '대장으로 모아 찍기' 가 뜻이 있다.
  // 서식 id 는 계약서에 남지 않으므로(서식은 본문을 복사해 갈 뿐이다) 본문의 표제로 알아본다.
  const isPayout = !!src && /개인정보 수집·이용·제공동의서/.test(src.body || "");

  const rowHtml = rows.map((r) => {
    const vars = (() => { try { return JSON.parse(r.vars || "{}"); } catch { return {}; } })();
    const varTxt = Object.entries(vars).map(([k, v]) => `${k}: ${v}`).join(" · ");
    return `<tr data-row="${r.id}" class="bulk-row is-${esc(r.status)}">
      <td class="bulk-seq">${r.seq}</td>
      <td>${esc(r.name)}${r.org ? `<br /><small>${esc(r.org)}</small>` : ""}</td>
      <td class="bulk-to"><small>${esc(phoneText(r.phone) || r.email || "-")}</small></td>
      <td><small>${esc(varTxt)}</small></td>
      <td class="bulk-stat"><span class="badge badge-${r.status === "sent" ? "ok" : r.status === "failed" ? "no" : "wait"}">${BULK_ROW_LABEL[r.status] || r.status}</span></td>
      <td class="bulk-note"><small>${esc(r.note)}</small>${r.document_id ? `<a href="${base}/admin/documents/${r.document_id}">계약서 열기 →</a>` : ""}</td>
    </tr>`;
  }).join("");

  const body = await consoleShell(ctx, { title: b.title, active: "documents",
    titleHtml: titleWithSlots(b.title),
    sub: `<a href="${base}/admin/documents">← 문서 목록</a> · 명단 ${c.total}명${b.due_date ? ` · 기한 ${esc(b.due_date)}` : ""}${b.ordered ? " · 순차 서명" : ""}`,
    body: `
    ${src ? "" : `<div class="flash flash-warn">원본 계약서(초안)가 지워졌습니다. 남은 사람에게는 보낼 수 없습니다.</div>`}
    <section class="panel bulk-run" id="bulkRun"
      data-run="${base}/admin/bulk/${b.id}/run" data-csrf="${esc(csrf)}" data-chunk="${BULK_CHUNK}">
      <h2 class="panel-title">보내기</h2>
      <div class="bulk-bar"><i style="width:${pct}%"></i></div>
      <p class="bulk-count" id="bulkCount" aria-live="polite">
        보냄 <b>${c.sent}</b> · 실패 <b>${c.failed}</b> · 남음 <b>${c.pending}</b> / 전체 ${c.total}</p>
      ${c.pending && src ? `<button class="btn btn-primary" id="bulkGo">${started ? "이어서 보내기" : `${c.pending}명에게 보내기`}</button>
        <p class="panel-hint">한 번에 ${BULK_CHUNK}명씩 보냅니다, 창을 열어 두시면 끝까지 이어집니다.
          중간에 닫아도 <b>보낸 사람에게 다시 가지 않습니다.</b> 다시 들어와 이어서 보내세요.</p>`
        : c.pending ? "" : c.sending ? `<p class="panel-hint">보내는 중인 줄이 ${c.sending}개 있습니다. 몇 분 뒤에도 그대로면 중간에 멈춘 것이니, 문서 목록에서 그 사람 계약서가 나갔는지 확인해 주세요.</p>`
        : `<p class="panel-hint">이 명단은 다 보냈습니다.</p>`}
      <p class="bulk-msg" id="bulkMsg" role="status"></p>
    </section>
    <section class="panel">
      <h2 class="panel-title">명단</h2>
      ${b.slot ? `<p class="panel-hint">명단의 사람은 <b>${esc(D.partyLabel(partyNames, b.slot))}</b> 자리에 앉습니다.</p>` : ""}
      <div class="table-scroll"><table class="admin-table bulk-table"><thead><tr>
        <th>줄</th><th>이름</th><th>연락처</th><th>빈칸</th><th>상태</th><th>비고</th></tr></thead>
        <tbody id="bulkRows">${rowHtml}</tbody></table></div>
    </section>
    <span class="pill-row">
      ${isPayout ? `<a class="btn btn-primary btn-sm" href="${base}/admin/bulk/${b.id}/ledger">지급대장 인쇄</a>` : ""}
      <form method="post" action="${base}/admin/bulk/${b.id}/delete">
        <button class="btn btn-ghost btn-sm" data-confirm="이 명단을 목록에서 지울까요? 이미 보낸 계약서는 그대로 남습니다.">명단 지우기</button>
      </form>
    </span>` });
  // 브라우저 탭 제목에는 {{ }} 를 벗겨서, 탭 이름에 괄호가 박히면 무엇인지 알 수 없다
  return html(layout({ title: b.title.replace(/\{\{([^}]+)\}\}/g, "$1"), assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/bulk.js")}" defer></script>` }));
}

// ---------- 지급대장 (제출본) ----------
//
// 왜 따로 찍는가 -- 받는 사람에게는 **한 사람에 한 장**을 보낸다. 그래야 옆 가게 사장님의
// 성명·연락처·생년월일이 서로에게 보이지 않는다. 그런데 재단에 내는 것은 여러 사람이
// 한 장에 들어간 **대장** 이고, 그 양식은 한 칸도 바뀌면 안 된다.
// 그래서 서명이 모이면 여기서 원래 표 그대로 다시 짠다, 받는 화면과 내는 종이가 다른 것이다.
//
// 인원은 유동적이다. 원본 대장이 한 장에 8줄이므로 8줄씩 끊어 장을 넘기고,
// 장마다 머리(사업명·동의 안내·두 표)를 다시 얹는다, 장이 흩어져도 각 장이 그대로 완결된다.
const LEDGER_ROWS_PER_PAGE = 8;
const ledgerHead = (v) => `
  <h1 class="lg-title">물품(쿠폰, 경품, 기념품) 지급대장</h1>
  <p class="lg-market">(상권명 : ${esc(v.상권명 || "")})</p>
  <table class="lg-tbl lg-top"><tbody>
    <tr><td class="lg-label">○ 사업명 : ${esc(v.사업명 || "")}</td></tr>
    <tr><td class="lg-label">○ 품  목 : ${esc(v.품목 || "")}</td></tr>
    <tr><th class="lg-center lg-blue">개인정보 수집·이용·제공동의서</th></tr>
    <tr><td class="lg-intro">본 사업의 추진을 위하여 아래와 같이 개인정보를 수집·이용·제공하고자 합니다.<br />
      아래의 내용을 확인하신 후 동의여부를 결정하여 주시기 바랍니다.<br />
      ※수집된 정보는 수집 목적 외에 사용하지 않습니다.<br />
      ※개인정보 수집·이용·제공에 대해 거부할 권리가 있습니다. 다만, 동의에 거부할 경우 물품(경품, 기념품, 쿠폰)을<br />
      &nbsp;&nbsp;지급받으실 수 없습니다.</td></tr>
  </tbody></table>
  ${["◆개인정보의 수집·이용에 관한 사항", "◆개인정보의 제3자 제공에 관한 사항"].map((sec, i) => `
  <table class="lg-tbl lg-info"><tbody>
    <tr><td class="lg-sec" colspan="4">${esc(sec)}</td></tr>
    <tr><th class="lg-blue">개인정보처리자</th><th class="lg-blue">수집항목</th><th class="lg-blue">수집목적</th><th class="lg-blue">보유기간</th></tr>
    <tr><td class="lg-center">${i === 0 ? "서울신용보증재단(수탁자 ㈜0000)" : "서울시, 자치구"}</td>
      <td class="lg-center">성명,휴대번호,생년월일</td>
      <td class="lg-center">물품지급관리 및 사업 결과보고</td>
      <td class="lg-center">사업지원종료 후 5년간</td></tr>
  </tbody></table>`).join("")}`;
const consentCell = (ok) => ok
  ? `<span class="lg-ck">☑동  의</span><br /><span class="lg-ck">□미동의</span>`
  : `<span class="lg-ck">□동  의</span><br /><span class="lg-ck">☑미동의</span>`;

export async function adminBulkLedger(ctx) {
  const { db, base, assoc, user, params, csrf } = ctx;
  const b = await D.getBatch(db, Number(params.bid));
  if (!b || b.association_id !== assoc.id) return notFoundResponse(ctx);
  if (!D.canSeeBatch(assoc, user, b)) return notFoundResponse(ctx);
  const rows = await D.listBatchRows(db, b.id);

  // 서명을 마친 줄만 대장에 올린다, 아직 안 한 사람을 빈칸으로 올리면 그 줄이 곧 거짓이 된다.
  const done = [];
  for (const r of rows) {
    if (r.status !== "sent" || !r.document_id) continue;
    const doc = await D.getDocument(db, r.document_id);
    if (!doc) continue;                                   // 나중에 지워진 계약서
    const fields = await D.listFieldsWithValues(db, r.document_id);
    const sign = fields.find((f) => f.kind === "sign" && (f.image || f.value));
    if (!sign) continue;
    let vars = {};
    try { vars = JSON.parse(r.vars || "{}"); } catch { vars = {}; }
    const ck = (needle) => {
      const f = fields.find((x) => x.kind === "check" && String(x.label || "").includes(needle));
      return !!(f && (f.value || f.image));
    };
    done.push({
      pay: vars["지급일"] || "", name: vars["성명"] || r.name || "",
      phone: vars["연락처"] || (r.phone ? phoneText(r.phone) : ""),
      birth: vars["생년월일"] || "", qty: vars["수량"] || "",
      collect: ck("수집"), third: ck("제3자"),
      signImg: sign.image ? mediaUrl(sign.image) : "", signText: sign.image ? "" : (sign.value || ""),
    });
  }

  // 머리에 쓸 사업명·품목·상권명은 줄마다 같은 값이다, 첫 줄에서 읽는다.
  let head = {};
  for (const r of rows) { try { head = JSON.parse(r.vars || "{}"); break; } catch { /* 다음 줄 */ } }

  const sheets = [];
  for (let i = 0; i < Math.max(1, Math.ceil(done.length / LEDGER_ROWS_PER_PAGE)); i++) {
    const part = done.slice(i * LEDGER_ROWS_PER_PAGE, (i + 1) * LEDGER_ROWS_PER_PAGE);
    const body = Array.from({ length: LEDGER_ROWS_PER_PAGE }, (_, k) => {
      const d = part[k];
      const seq = i * LEDGER_ROWS_PER_PAGE + k + 1;
      if (!d) return `<tr class="lg-empty"><td></td><td></td><td></td><td></td><td></td>
        <td>${consentCell(false).replace(/☑미동의/, "□미동의")}</td>
        <td>${consentCell(false).replace(/☑미동의/, "□미동의")}</td><td></td><td></td></tr>`;
      return `<tr><td>${seq}</td><td>${esc(d.pay)}</td><td>${esc(d.name)}</td><td>${esc(d.phone)}</td>
        <td>${esc(d.birth)}</td><td>${consentCell(d.collect)}</td><td>${consentCell(d.third)}</td>
        <td>${esc(d.qty)}</td>
        <td class="lg-sign">${d.signImg ? `<img src="${esc(d.signImg)}" alt="서명" />` : esc(d.signText)}</td></tr>`;
    }).join("");
    sheets.push(`<div class="paper lg-paper" style="width:794px;height:1123px">
      ${ledgerHead(head)}
      <table class="lg-tbl lg-main"><thead><tr>
        <th class="lg-blue">연번</th><th class="lg-blue">지급일</th><th class="lg-blue">성명<br />(지급처)</th>
        <th class="lg-blue">연락처</th><th class="lg-blue">생년월일</th>
        <th class="lg-blue">개인정보<br />수집․이용 동의여부</th><th class="lg-blue">개인정보<br />제3자 제공 동의여부</th>
        <th class="lg-blue">수량</th><th class="lg-blue">서명</th></tr></thead>
        <tbody>${body}</tbody></table>
    </div>`);
  }

  const body = await consoleShell(ctx, {
    title: "지급대장",
    eyebrow: `<a href="${base}/admin/bulk/${b.id}">← 명단</a>`,
    sub: `서명을 마친 ${done.length}곳 · ${sheets.length}장`,
    active: "documents",
    body: `
    <div class="dash-head no-print">
      <p class="panel-hint">받는 분께는 한 사람에 한 장씩 보내고, 여기서는 재단에 낼 <b>대장</b> 으로 모아 찍습니다.
        양식은 받은 그대로이며, 서명을 마친 분만 연번 순으로 올라갑니다.</p>
      <button type="button" class="btn btn-primary btn-sm" data-print>인쇄 · PDF로 저장</button>
    </div>
    ${done.length ? "" : `<p class="panel-hint">아직 서명을 마친 분이 없습니다. 한 분이라도 서명하면 이 자리에 대장이 만들어집니다.</p>`}
    <div class="paper-wrap"><div class="paper-stack">${sheets.join("")}</div></div>` });
  // paper.js 가 화면 폭에 맞춰 A4 를 축소한다, 없으면 좁은 화면에서 오른쪽(수량·서명)이 잘려 보인다.
  // 인쇄에는 영향이 없다(print 에서 transform 을 되돌린다).
  return html(layout({ title: "지급대장", assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/paper.js")}" defer></script>` })
    + `<style>@media print{@page{size:A4;margin:0}body{background:#fff}}</style>`);
}

// ================= 언론 속 우리 골목 =================
//
// 포털에 올라온 우리 동네 기사를 하루 한 번 모아 두고, **회장님이 고른 것만** 홈에 올린다.
// 이 화면이 그 '고르는 자리' 다. 자동 게시를 두지 않은 이유는 press.js 머리말에 적어 두었다.
//
// 화면에서 지키는 것 둘
//   ① 홈에 나가는 것은 제목·매체·날짜·원문 링크 넷뿐이라고 **화면에 적어 둔다.**
//      안 적어 두면 "요약도 같이 나가나" 를 물어볼 사람이 없어, 어느 날 저작권 문제로 돌아온다.
//   ② 치운 기사는 지우지 않고 'hidden' 으로 남긴다, 지우면 내일 또 올라와 또 치워야 한다.
export async function adminPress(ctx) {
  const { db, env, assoc, base, user, csrf } = ctx;
  if (assoc.kind === "esign" || assoc.kind === "franchise") return notFoundResponse(ctx);
  const { parseTerms, defaultTerms } = await import("./press.js");

  const [on, termsRaw, pending, live, hidden, lastRun] = await Promise.all([
    D.pressEnabled(db, assoc.id).catch(() => false),
    D.getPressTerms(db, assoc.id).catch(() => ""),
    D.listPress(db, assoc.id, "new", 60).catch(() => []),
    D.listPress(db, assoc.id, "live", 30).catch(() => []),
    D.listPress(db, assoc.id, "hidden", 30).catch(() => []),
    D.getSetting(db, "press_run").catch(() => null),
  ]);
  const terms = parseTerms(termsRaw, assoc.name);
  const naver = !!(String(env.NAVER_SEARCH_ID || "").trim() && String(env.NAVER_SEARCH_SECRET || "").trim());
  let ran = "";
  try { const j = JSON.parse(lastRun || "null"); if (j && j.at) ran = kstDate(j.at) + " 아침"; } catch { /* 없으면 안 적는다 */ }

  // 한 줄. 제목은 원문으로 가는 링크다, 회장님이 올리기 전에 **읽어 보고** 고르셔야 한다.
  const row = (p, formId) => `<li class="press-pick">
    <label class="press-chk"><input type="checkbox" name="ids" value="${p.id}" form="${formId}"
      aria-label="${esc(p.title)} 고르기" /></label>
    <div class="press-b">
      <a class="press-t" href="${esc(p.url)}" target="_blank" rel="noopener nofollow ugc">${esc(p.title)} <span aria-hidden="true">↗</span></a>
      <p class="press-m"><b>${esc(p.source || "출처 미확인")}</b>${p.published_at ? ` · ${esc(p.published_at)}` : ""}
        · <span class="badge badge-muted">${p.kind === "blog" ? "블로그" : "기사"}</span></p>
      ${p.snippet ? `<p class="press-s">${esc(p.snippet)}</p>` : ""}
    </div></li>`;

  const bar = (id, buttons) => `<form method="post" action="${base}/admin/press/bulk" id="${id}" class="pick-bar" data-bulk>
    <input type="hidden" name="_csrf" value="${esc(csrf)}" />
    <label class="pick-all"><input type="checkbox" data-bulk-all aria-label="전체 고르기" /><span>전체</span></label>
    <span class="pick-count" data-bulk-count>고른 것 없음</span>${buttons}</form>`;

  const inner = `
    <section class="panel">
      <h2 class="panel-title">검색어
        <span class="badge ${on ? "badge-ok" : "badge-muted"}">${on ? "매일 아침 모읍니다" : "꺼져 있습니다"}</span></h2>
      <p class="panel-hint">네이버와 구글에서 <b>이 낱말이 들어간 기사·블로그 글</b>을 하루 한 번 찾아 아래에 쌓아 둡니다.
        <b>쌓이기만 하고 홈에는 아무것도 안 뜹니다</b>, 회장님이 고른 것만 올라갑니다.</p>
      <form method="post" action="${base}/admin/press/settings" class="stack-form compact">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <label class="check"><input type="checkbox" name="press_on" value="1"${on ? " checked" : ""} /> 매일 아침 찾아보기</label>
        <label class="mini-label">찾을 낱말 <small>(한 줄에 하나 · 앞에 <b>-</b> 를 붙이면 그 낱말이 든 글은 버립니다)</small>
          <textarea name="press_terms" rows="4" placeholder="${esc(defaultTerms(assoc.name))}&#10;-부동산&#10;-분양">${esc(termsRaw)}</textarea></label>
        <p class="panel-hint">지금 쓰는 낱말: <b>${terms.include.map((t) => esc(t)).join("</b> · <b>")}</b>${
          terms.exclude.length ? ` / 버리는 낱말: ${terms.exclude.map((t) => esc(t)).join(" · ")}` : ""}
          ${termsRaw ? "" : " <small>(비워 두면 상인회 이름에서 꼬리말을 뗀 것으로 찾습니다)</small>"}</p>
        <button class="btn btn-primary btn-sm">저장</button>
      </form>
      <ul class="roster-notes">
        <li><b>홈에 나가는 것은 넷뿐입니다</b>, 제목 · 매체 이름 · 날짜 · 원문 링크.
          기사 본문은 가져오지 않습니다(남의 글입니다). 아래 회색 글의 한 줄 요약은
          <b>이 화면에서만</b> 보이며, 회장님이 "우리 얘긴가"를 가리는 데만 씁니다.</li>
        <li><b>찾는 곳</b>: ${naver ? "네이버 뉴스·블로그 + 구글 뉴스" : "구글 뉴스만 (네이버 검색 열쇠가 없어 지금은 구글만 봅니다, 운영사 설정)"}.
          돈은 들지 않습니다.</li>
        <li><b>공지로도 올릴 수 있습니다.</b> 홈 구역은 손님이 지나며 보는 자리이고,
          <b>공지 목록은 회원이 찾아보는 자리</b>입니다. 단톡방에 "공지 보세요" 로 돌리는 쪽이 공지 목록이라,
          회원에게 알리실 기사는 [공지로도 올리기]를 누르시면 됩니다, 홈에도 함께 걸립니다.
          공지에 담기는 것도 제목·매체·날짜·원문 링크뿐입니다(본문은 안 퍼옵니다).
          같은 기사를 두 번 눌러도 공지가 두 건이 되지는 않습니다.</li>
        <li><b>엉뚱한 기사가 섞입니다.</b> "방배"만 걸려도 들어오기 때문입니다. 그래서 자동으로 올리지 않습니다,
          버리는 낱말(<b>-부동산</b> 처럼)을 적어 두시면 다음부터 덜 들어옵니다.</li>
        ${ran ? `<li>마지막으로 찾아본 때: <b>${esc(ran)}</b></li>` : ""}
      </ul>
      <form method="post" action="${base}/admin/press/collect" class="inline-form" data-once>
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <button class="btn btn-outline btn-sm">지금 한 번 찾아보기</button>
        <span class="panel-hint">아침을 기다리지 않고 바로 확인하실 때.</span></form>
    </section>

    <section class="panel">
      <h2 class="panel-title">고를 기사 <span class="badge ${pending.length ? "badge-wait" : "badge-muted"}">${pending.length}건 대기</span></h2>
      ${pending.length ? `<p class="panel-hint">제목을 누르면 원문이 열립니다. <b>읽어 보고</b> 고르세요.</p>
        ${bar("pressNew", `<button name="act" value="live" class="btn btn-xs btn-primary">홈에 올리기</button>
          <button name="act" value="notice" class="btn btn-xs btn-outline">공지로도 올리기</button>
          <button name="act" value="hidden" class="btn btn-xs btn-ghost">치우기</button>`)}
        <ul class="press-list">${pending.map((p) => row(p, "pressNew")).join("")}</ul>`
        : `<p class="dt-empty"><b>대기 중인 기사가 없습니다</b>${on
            ? "매일 아침 찾아봅니다. 위 [지금 한 번 찾아보기] 로 바로 확인하실 수도 있습니다."
            : "위에서 [매일 아침 찾아보기] 를 켜 주세요."}</p>`}
    </section>

    <section class="panel">
      <h2 class="panel-title">홈에 올라가 있는 기사 <span class="badge ${live.length ? "badge-ok" : "badge-muted"}">${live.length}건</span></h2>
      ${live.length ? `<p class="panel-hint">홈의 '언론 속의 ${esc(orgShortName(assoc.name))}' 구역에 최신 6건까지 보입니다.</p>
        ${bar("pressLive", `<button name="act" value="hidden" class="btn btn-xs btn-ghost">홈에서 내리기</button>`)}
        <ul class="press-list">${live.map((p) => row(p, "pressLive")).join("")}</ul>`
        : `<p class="dt-empty"><b>아직 홈에 올린 기사가 없습니다</b>올린 기사가 하나도 없으면 홈에 그 구역 자체가 안 나옵니다, 빈 칸은 안 생깁니다.</p>`}
    </section>

    ${hidden.length ? `<details class="panel panel-fold"><summary class="panel-title">치운 기사 ${hidden.length}건</summary>
      <div class="fold-body">
        <p class="panel-hint">지우지 않고 남겨 둡니다, 지우면 다음에 또 올라와 또 치우셔야 합니다.</p>
        ${bar("pressHidden", `<button name="act" value="live" class="btn btn-xs btn-primary">홈에 올리기</button>
          <button name="act" value="new" class="btn btn-xs btn-ghost">다시 대기로</button>
          <button name="act" value="delete" class="btn btn-xs btn-danger" data-confirm="고른 기사를 지울까요?&#10;다음 수집에서 다시 올라올 수 있습니다.">지우기</button>`)}
        <ul class="press-list">${hidden.map((p) => row(p, "pressHidden")).join("")}</ul>
      </div></details>` : ""}`;

  const body = await consoleShell(ctx, {
    title: `언론 속의 ${orgShortName(assoc.name)}`, active: "press",
    eyebrow: `<a href="${base}/admin#s-content">← 공지·행사</a>`,
    sub: "포털에 올라온 우리 골목 기사를 모아 둡니다. 고른 것만 홈에 올라갑니다.",
    body: inner,
  });
  return html(layout({ title: `언론 속의 ${orgShortName(assoc.name)}`, assoc, base, user, body, csrf,
    scripts: `<script src="${assetUrl("/js/bulk-select.js")}" defer></script>` }));
}

// ================= 언론 속의 우리 골목, 전체 목록 (손님 화면) =================
//
// 홈 구역은 여섯 건까지다. 그런데 올린 기사가 열다섯 건이면 아홉 건은 **아무도 못 본다**,
// 올려 둔 것이 보이지 않는 자리는 올린 사람에게도 거짓말이 된다. 전체를 보는 화면을 둔다.
//
// 여기서도 사진은 없고 본문도 없다. 제목·매체·날짜·원문 링크 넷뿐이다.
export async function pressList(ctx) {
  const { db, assoc, base, user, csrf } = ctx;
  if (assoc.kind === "esign" || assoc.kind === "franchise") return notFoundResponse(ctx);
  const items = await D.listPressLive(db, assoc.id, 100).catch(() => []);
  const who = orgShortName(assoc.name);
  const [lead, ...rest] = items;
  const body = `<section class="section sec-v5"><div class="container">
    <div class="pg-head"><div><h1 class="pg-title">언론 속의 ${esc(who)}</h1>
      <p class="pg-sub">${esc(who)}이 실린 기사 ${items.length}건입니다. 제목을 누르면 원문으로 갑니다.</p></div></div>
    ${items.length ? `<div class="press-stand">${pressLead(lead)}
        ${rest.length ? `<ul class="press-rest">${rest.map(pressRow).join("")}</ul>` : ""}</div>`
      : `<p class="dt-empty"><b>아직 올린 기사가 없습니다</b>상인회가 고른 기사만 여기에 실립니다.</p>`}
    <p class="press-note">기사 본문은 가져오지 않습니다. 각 기사의 저작권은 해당 언론사에 있습니다.</p>
  </div></section>`;
  return html(layout({ title: `언론 속의 ${who}`, assoc, base, user, body, csrf,
    activeNav: `${base}/press`,
    description: `${assoc.name}, 언론에 실린 ${who} 기사 ${items.length}건.` }));
}

// ================= 이용료 결제 (월 구독 · 토스 자동결제) =================
//
// 이 화면의 사장님은 "얼마가, 언제, 어디서 빠지나" 셋만 궁금하다. 그 셋을 맨 위에 두고,
// 카드 등록 단추 바로 위에 **자동결제 안내**(금액·결제일·해지 방법)를 적는다, 결제대행사 심사가
// 이 문구를 보고, 나중에 "이렇게 빠질 줄 몰랐다" 는 다툼도 여기서 끝난다.
const won = (n) => `${Number(n || 0).toLocaleString()}원`;
const ymd = (s) => { const t = String(s || "").slice(0, 10); return t ? `${Number(t.slice(0, 4))}년 ${Number(t.slice(5, 7))}월 ${Number(t.slice(8, 10))}일` : ""; };
const PAY_BADGE = { done: ["결제 완료", "badge-ok"], failed: ["실패", "badge-no"], unknown: ["확인 중", "badge-wait"], pending: ["처리 중", "badge-wait"] };

export async function adminBilling(ctx) {
  const { db, env, assoc, base, user, csrf } = ctx;
  const sub = await B.getSubscription(db, assoc.id);
  const keys = B.tossKeys(env);
  const title = "이용료 결제";
  if (!sub) {
    const body = await consoleShell(ctx, { title, active: "billing", body: `<section class="panel">
      <p class="panel-hint">아직 결제 안내가 없습니다. 운영사와 금액을 정하면 이 화면에서 카드를 등록해 결제하실 수 있습니다.</p></section>` });
    return html(layout({ title, assoc, base, user, body, csrf }));
  }
  const payments = await B.listPayments(db, assoc.id, 24);
  const [stLabel, stBadge] = B.SUB_STATUS[sub.status] || [sub.status, "badge-muted"];
  const plan = PLANS[sub.plan] || PLANS.basic;
  const setupDue = sub.setup_amount > 0 && !sub.setup_paid_at;
  const today = D.kstToday();
  const day = Number(today.slice(8, 10));
  const starting = sub.status === "offered" || sub.status === "ended";
  const firstAmount = (setupDue ? sub.setup_amount : 0) + sub.monthly_amount;

  // 휴대폰에서 긴 안내가 표 밖으로 잘리지 않게 칸 안에서 줄을 바꾼다
  const row = (k, v) => `<tr><th scope="row">${esc(k)}</th><td style="white-space:normal">${v}</td></tr>`;
  const facts = `<div class="table-scroll"><table class="admin-table"><tbody>
    ${row("요금제", esc(plan.label))}
    ${row("월 이용료", `<b>${won(sub.monthly_amount)}</b> <small>(부가세 포함)</small>`)}
    ${sub.setup_amount > 0 ? row("초기 제작비", sub.setup_paid_at
      ? `${won(sub.setup_amount)} <span class="badge badge-ok">${esc(ymd(kstDate(sub.setup_paid_at)))} 결제 완료</span>`
      : `${won(sub.setup_amount)} <small>(첫 결제 때 한 번만)</small>`) : ""}
    ${row("결제일", sub.status === "active" || sub.status === "past_due"
      ? `매달 ${sub.billing_day}일 · 다음 결제 <b>${esc(ymd(sub.next_charge_on))}</b>`
      : sub.status === "canceled" ? `<b>${esc(ymd(sub.next_charge_on))}</b>부터 결제되지 않습니다`
      : "카드 등록일 = 매달 결제일")}
    ${sub.card_label && sub.status !== "ended" ? row("결제 카드", esc(sub.card_label)) : ""}
  </tbody></table></div>`;

  // 카드 등록 단추, 토스 SDK 가 이 data- 값으로 카드 등록창을 연다(public/js/billing.js).
  const cardBtn = (label, { agree = false, primary = true } = {}) => keys.ready
    ? `<button type="button" class="btn ${primary ? "btn-primary" : "btn-ghost"}" data-toss-billing
        data-ck="${esc(keys.ck)}" data-customer="${esc(sub.customer_key)}"
        data-success="${esc(`${base}/admin/billing/success`)}" data-fail="${esc(`${base}/admin/billing/fail`)}"
        data-email="${esc(user.email && !isPlaceholderEmail(user.email) ? user.email : "")}" data-name="${esc(user.name || "")}"
        ${agree ? 'data-need-agree="billAgree"' : ""}>${esc(label)}</button>`
    : `<button type="button" class="btn btn-primary" disabled>${esc(label)}</button>
       <p class="panel-hint">운영사가 결제 연결을 마무리하는 중입니다. 준비되면 이 단추가 열립니다.</p>`;

  let action = "";
  if (starting) {
    action = `<section class="panel panel-accent" id="p-start"><h2 class="panel-title">카드 등록하고 시작하기</h2>
      <div class="honest-box">
        <h3>자동결제 안내</h3>
        <ul>
          <li>지금 <b>${won(firstAmount)}</b>이 결제됩니다${setupDue ? `, 초기 제작비 ${won(sub.setup_amount)} + 첫 달 이용료 ${won(sub.monthly_amount)}` : ""}.</li>
          <li>그 뒤로 <b>매달 ${day}일</b>에 <b>${won(sub.monthly_amount)}</b>이 같은 카드에서 자동으로 결제됩니다${day > 28 ? ` (그 날짜가 없는 달은 말일)` : ""}.</li>
          <li><b>언제든 이 화면에서 해지</b>할 수 있습니다. 해지하면 다음 결제일부터 결제되지 않고, 이미 낸 기간은 끝까지 쓰십니다.</li>
          <li>결제가 실패하면 ${B.RETRY_DAYS}일 간격으로 ${B.MAX_TRIES}번까지 다시 시도하고, 그래도 안 되면 자동결제가 멈춥니다.</li>
          <li>카드번호는 토스페이먼츠가 보관하며 이 사이트에는 저장되지 않습니다.</li>
        </ul>
        <p>자세한 내용은 <a href="/terms#billing" target="_blank">이용약관 제7조(유료 서비스·자동결제·환불)</a>를 확인해 주세요.</p>
      </div>
      <label class="check"><input type="checkbox" id="billAgree" /> 위 자동결제 내용을 확인했고 동의합니다</label>
      <div class="finish-acts">${cardBtn(`카드 등록하고 ${won(firstAmount)} 결제하기`, { agree: true })}</div>
    </section>`;
  } else if (sub.status === "past_due") {
    action = `<section class="panel panel-warn"><h2 class="panel-title">결제가 되지 않았습니다</h2>
      <p class="panel-hint"><b>${esc(sub.last_error || "카드 결제가 거절되었습니다.")}</b><br />
        ${esc(ymd(sub.retry_on))}에 다시 시도합니다 (${sub.fail_count}/${B.MAX_TRIES}번째 실패). 다른 카드로 바꾸시면 <b>바로</b> 다시 결제합니다.</p>
      <div class="finish-acts">${cardBtn("다른 카드로 바꾸고 바로 결제")}</div></section>`;
  } else if (sub.status === "active") {
    action = `<section class="panel"><h2 class="panel-title">카드·해지</h2>
      <div class="finish-acts">${cardBtn("결제 카드 바꾸기", { primary: false })}
        <form method="post" action="${base}/admin/billing/cancel" class="inline-form"
          data-confirm="월 구독을 해지할까요?&#10;&#10;${esc(ymd(sub.next_charge_on))}부터 결제되지 않고, 그 전날까지는 지금처럼 쓰실 수 있습니다.&#10;해지 예약은 그 전에 언제든 취소할 수 있습니다.">
          <input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn btn-ghost">해지 신청</button></form></div></section>`;
  } else if (sub.status === "canceled") {
    action = `<section class="panel"><h2 class="panel-title">해지 예약됨</h2>
      <p class="panel-hint">${esc(ymd(sub.next_charge_on))} 전날까지 지금처럼 쓰실 수 있고, 그날부터는 결제되지 않습니다.</p>
      <div class="finish-acts"><form method="post" action="${base}/admin/billing/resume" class="inline-form">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn btn-primary">해지 취소하고 계속 쓰기</button></form>
        ${cardBtn("결제 카드 바꾸기", { primary: false })}</div></section>`;
  }

  const rows = payments.length ? payments.map((p) => {
    const [l, b] = PAY_BADGE[p.status] || [p.status, "badge-muted"];
    return `<tr><td>${esc(kstStamp(p.created_at, { year: true }))}</td><td>${esc(p.order_name || "")}</td><td>${won(p.amount)}</td>
      <td><span class="badge ${b}">${esc(l)}</span>${p.status === "failed" && p.error ? `<br /><small>${esc(p.error)}</small>` : ""}</td>
      <td>${p.receipt_url ? `<a href="${esc(p.receipt_url)}" target="_blank" rel="noopener">영수증</a>` : "-"}</td></tr>`;
  }).join("") : `<tr><td colspan="5" class="empty">아직 결제 내역이 없습니다.</td></tr>`;

  const inner = `
    ${keys.test ? `<div class="flash flash-warn"><b>테스트 모드</b>, 지금은 시험 결제라 실제 카드에서 돈이 빠지지 않습니다.</div>` : ""}
    <section class="panel"><h2 class="panel-title">지금 상태 <span class="badge ${stBadge}">${esc(stLabel)}</span></h2>${facts}</section>
    ${action}
    <section class="panel"><h2 class="panel-title">결제 내역</h2>
      <div class="table-scroll"><table class="admin-table"><thead><tr><th>시각</th><th>내용</th><th>금액</th><th>상태</th><th>영수증</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      <p class="panel-hint">카드 결제는 영수증이 곧 증빙입니다(카드 매출전표). 세금계산서가 따로 필요하시면 운영사에 문의해 주세요.</p></section>`;
  const body = await consoleShell(ctx, { title, sub: "홈페이지 월 이용료를 등록한 카드로 매달 자동 결제합니다.", active: "billing", body: inner });
  const scripts = keys.ready ? `<script src="${B.TOSS_SDK}"></script><script src="${assetUrl("/js/billing.js")}" defer></script>` : "";
  const res = html(layout({ title, assoc, base, user, body, csrf, scripts }));
  if (keys.ready) res.headers.set("x-allow-toss", "1");
  return res;
}

// 운영사 콘솔, 고객사 상세의 '월 구독' 칸.
export async function superBillingPanel(db, a, ret) {
  const sub = await B.getSubscription(db, a.id);
  const payments = sub ? await B.listPayments(db, a.id, 6) : [];
  const [stLabel, stBadge] = sub ? (B.SUB_STATUS[sub.status] || [sub.status, "badge-muted"]) : ["없음", "badge-muted"];
  const planOpts = PLAN_KEYS.map((k) => `<option value="${k}"${k === ((sub && sub.plan) || "basic") ? " selected" : ""}>${esc(PLANS[k].label)}</option>`).join("");
  const live = sub && ["active", "past_due", "canceled"].includes(sub.status);
  return `<section class="panel" id="p-billing"><h2 class="panel-title">월 구독 (카드 자동결제) <span class="badge ${stBadge}">${esc(stLabel)}</span></h2>
    ${sub ? `<p class="panel-hint">월 ${won(sub.monthly_amount)}${sub.setup_amount ? ` · 제작비 ${won(sub.setup_amount)}${sub.setup_paid_at ? " (받음)" : " (첫 결제 때)"}` : ""}
      ${sub.card_label ? ` · ${esc(sub.card_label)}` : ""}${sub.next_charge_on ? ` · 다음 결제 ${esc(sub.next_charge_on)}` : ""}
      ${sub.status === "past_due" ? `<br /><b>실패 ${sub.fail_count}회, ${esc(sub.last_error)}</b> (다시 시도 ${esc(sub.retry_on)})` : ""}</p>`
      : `<p class="panel-hint">금액을 정해 저장하면 이 고객의 관리 화면에 <b>[이용료 결제]</b> 가 열립니다. 고객이 카드를 등록하는 순간 첫 결제가 됩니다.</p>`}
    <form method="post" action="/super/association/${a.id}/billing" class="stack-form compact">${ret}
      <div class="form-two">
        <label class="mini-label">요금제<select name="plan">${planOpts}</select></label>
        <label class="mini-label">월 이용료 (원, 부가세 포함)<input type="text" inputmode="numeric" name="monthly" value="${sub ? sub.monthly_amount : ""}" placeholder="예: 55000" required /></label></div>
      <label class="mini-label">초기 제작비 (원, 한 번) <small>(계좌이체로 따로 받았으면 0)</small>
        <input type="text" inputmode="numeric" name="setup" value="${sub ? sub.setup_amount : ""}" placeholder="예: 330000"${sub && sub.setup_paid_at ? " disabled" : ""} /></label>
      ${sub && sub.setup_paid_at ? `<input type="hidden" name="setup" value="${sub.setup_amount}" />` : ""}
      <button class="btn btn-ghost btn-sm">${sub ? "금액 저장" : "결제 안내 열기"}</button>
      ${live ? `<p class="panel-hint">이용 중에 금액을 바꾸면 <b>다음 결제일부터</b> 새 금액이 빠집니다. 고객에게 먼저 알려 주세요.</p>` : ""}
    </form>
    ${payments.length ? `<ul class="admin-mini-list">${payments.map((p) => `<li>${esc(kstStamp(p.created_at, { year: false }))} · ${won(p.amount)}
      <span class="badge ${(PAY_BADGE[p.status] || [])[1] || "badge-muted"}">${esc((PAY_BADGE[p.status] || [p.status])[0])}</span></li>`).join("")}</ul>` : ""}
    ${live ? `<form method="post" action="/super/association/${a.id}/billing/end" class="inline-form"
      data-confirm="'${esc(a.name)}' 의 자동결제를 지금 끝낼까요?&#10;&#10;더는 결제되지 않고 등록된 카드 정보도 지웁니다. 요금제는 무료로 바뀝니다.&#10;(고객이 직접 해지하면 이미 낸 달 끝까지 쓰게 됩니다, 보통은 그쪽이 맞습니다.)">${ret}
      <button class="btn btn-ghost btn-xs">자동결제 지금 끝내기</button></form>` : ""}
  </section>`;
}

// 운영사 콘솔, 알림톡·정산 탭의 '월 구독' 한눈에 보기.
export async function superBillingList(db, env) {
  const all = await B.listSubscriptions(db).catch(() => []);
  // 닫아 둔 고객사에 열어 둔 채 남은 결제 안내: 챙길 일이 아니라 표에서 빼고 몇 곳인지만 적는다. 카드가 걸린 곳은 그대로 보인다
  const shut = all.filter((s) => s.status === "offered" && s.assoc_active === 0), subs = all.filter((s) => !shut.includes(s));
  const keys = B.tossKeys(env);
  const monthStart = `${D.kstToday().slice(0, 7)}-01`;
  const rev = await B.revenueSince(db, monthStart).catch(() => ({ sum: 0, n: 0 }));
  const mrr = subs.filter((s) => s.status === "active" || s.status === "past_due").reduce((t, s) => t + (s.monthly_amount || 0), 0);
  return `<section class="panel" id="p-subs"><h2 class="panel-title">월 구독 (카드 자동결제)
      <span class="badge ${keys.ready ? (keys.test ? "badge-wait" : "badge-ok") : "badge-no"}">${keys.ready ? (keys.test ? "테스트 모드" : "실결제") : "토스 열쇠 없음"}</span></h2>
    <p class="panel-hint">이번 달 결제 <b>${won(rev.sum)}</b> (${rev.n}건) · 매달 들어올 금액 <b>${won(mrr)}</b>.
      ${keys.ready ? "" : "<b>토스 열쇠가 없어 카드 등록·결제가 꺼져 있습니다.</b> <a href=\"/super#s-keys\">키와 연결</a>에 붙여넣으세요."}</p>
    ${subs.length ? `<div class="table-scroll"><table class="admin-table"><thead><tr><th>고객사</th><th>상태</th><th>월 이용료</th><th>다음 결제</th><th>카드</th></tr></thead><tbody>
      ${subs.map((s) => { const [l, b] = B.SUB_STATUS[s.status] || [s.status, "badge-muted"]; return `<tr>
        <td><a href="/super/org/${s.association_id}#p-billing">${esc(s.assoc_name)}</a></td>
        <td><span class="badge ${b}">${esc(l)}</span>${s.status === "past_due" ? `<br /><small>${esc(s.last_error)}</small>` : ""}</td>
        <td>${won(s.monthly_amount)}</td><td>${esc(s.status === "past_due" ? `재시도 ${s.retry_on}` : s.next_charge_on || "-")}</td><td>${esc(s.card_label || "-")}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<p class="panel-hint">아직 구독 고객이 없습니다. 고객사 상세 화면의 '월 구독' 칸에서 금액을 정하면 시작됩니다.</p>`}
    ${shut.length ? `<p class="panel-hint">닫아 둔 곳 ${shut.length}곳은 뺐어요: ${shut.map((s) => `<a href="/super/org/${s.association_id}#p-billing">${esc(s.assoc_name)}</a>`).join(", ")}</p>` : ""}
  </section>`;
}
