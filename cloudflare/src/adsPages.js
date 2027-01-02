// 네이버 광고 리포트, 화면 (서비스 소개 · 무료 분석 도구 · 고객사 대시보드 · 운영사 콘솔).
//
// 보안 정책(CSP)은 손대지 않는다: script-src 'self' 그대로.
//   · 차트는 외부 라이브러리(Chart.js) 대신 우리 스크립트(public/js/ads-chart.js)가 SVG 로 그린다.
//   · 엑셀은 외부 라이브러리(SheetJS) 대신 우리 스크립트(public/js/ads-xlsx.js)가 브라우저 안에서 푼다.
//   · 리포트 데이터는 실행되지 않는 <script type="application/json"> 에 담아 넘긴다(인라인 실행 스크립트 없음).
//   그래서 이 화면들 때문에 바깥 도메인의 스크립트를 열어 둘 필요가 없다. 고객 매출 파일을 다루는 화면에
//   남의 서버 스크립트가 돌지 않는다는 것 자체가 장점이기도 하다.
//
// 스타일은 app.css 를 고치지 않고 이 화면 전용 public/css/ads.css 를 따로 싣는다.
import { offDoneMap, switchLink } from "./restSwitch.js";
import { restMap, dropRest, restForm, quietNaver, restPlans, planStep, planWords } from "./adsRest.js";
import { failList, failPanel } from "./adsFail.js";
import { sentMap, sentAttrs, sentLine } from "./contactSent.js";
import { machineOpen } from "./traffic.js";
import { adsSide, prepList, prepBadge } from "./adsNav.js";
import { esc, kstStamp, KAKAO_CHAT, callName, chargeWords, haltWords, reviewWhat, periodKo, staleNote } from "./util.js";
import { LEAD_TYPES, trackStatus, cleanDone, leadList, markLead, weeklyScore, leadSummary, trackOrigin } from "./adsTrack.js";
import { layout, assetUrl, flash, ORIGIN } from "./render.js";
import { html, json, notFoundResponse, redirect } from "./http.js";
import { sessionTokenForUser, sessionCookie } from "./auth.js";
import * as D from "./db.js";
import { cardTodos, todoBox, stateBox, nextLine } from "./adsCard.js";
import * as A from "./ads.js";
import { getLive, liveReport } from "./adsLive.js";
import { BIZ, serviceHostPath, CHAT_TAG } from "./homepageSite.js";
import { naverAdsReady, naverCall, sealCreds } from "./naverAds.js";
import { askEnabled, askClaude, compactContext, ASK_MAX_CHARS, ASK_PER_DAY } from "./adsAi.js";
import { turnstileWidget, turnstileScript, turnstileVerify } from "./turnstile.js";
import { back } from "./http.js";
import { cap, EMAIL_RE, maskEmail } from "./util.js";

// 머리글: 파란 기본 마크 대신 유어팀 글자 로고 + '광고 리포트'
export const PRODUCT = { name: "유어팀 광고 리포트", home: "/ads", mark: "storefront", nav: false, logo: "/img/urteam-logo.png", logoLabel: "광고 리포트",
  og: "/img/ads-og.png" };      // 카톡 미리보기 그림 (고객 이름 · 숫자는 넣지 않음: 단체방에 올라가도 새지 않게)
const OG_REPORT = "매일 아침 새로 바뀌는 우리 가게 광고 리포트입니다. 로그인 없이 바로 열립니다.";
const CSS = () => `<link rel="stylesheet" href="${assetUrl("/css/ads.css")}" />`;
// 고객이 보는 보고서(매일 · 월간 · 예시)의 종이 모양. 광고 콘솔과 소개 화면에는 싣지 않는다
export const REPORT_CSS = () => CSS() + `<link rel="stylesheet" href="${assetUrl("/css/report.css")}" />`;
const js = (...files) => files.map((f) => `<script src="${assetUrl(f)}" defer></script>`).join("");

// 실행되지 않는 데이터 블록에 JSON 을 넣는다. '<' 를 \u003c 로 바꿔 </script> 로 블록이 끊기지 않게 하고,
// 옛 JS 엔진이 줄바꿈으로 읽는 U+2028/2029 도 이스케이프한다.
export function safeJson(v) {
  return JSON.stringify(v === undefined ? null : v)
    .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

// 이 서비스는 유어팀 자신의 것이다. 상인회 · 프랜차이즈 고객사의 도메인(테넌트)과,
// 결제대행사 심사를 받은 홈페이지 제작 서비스 도메인(광고 · 마케팅 소개 금지)에서는 열지 않는다.
export function offSite(ctx) {
  if (ctx.assoc) return true;
  return !!serviceHostPath(ctx.url && ctx.url.hostname, ctx.env && ctx.env.SERVICE_HOST, "/");
}

const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;

// ======================= 서비스 소개 (/ads) =======================
export async function adsLanding(ctx) {
  if (offSite(ctx)) return notFoundResponse(ctx);
  const { db, user, csrf } = ctx;
  const email = (await D.getSetting(db, "contact_email").catch(() => "")) || BIZ.email;
  const phone = (await D.getSetting(db, "contact_phone").catch(() => "")) || BIZ.phone;
  const tel = String(phone).replace(/[^0-9+]/g, "");
  const ico = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const feat = (d, t, p) => `<div class="adl-feat"><span class="adl-ico">${ico(d)}</span><b>${t}</b><p>${p}</p></div>`;
  const body = `<div class="ads adl">
  <section class="adl-hero"><div class="container adl-hero-grid">
    <div>
      <p class="ads-eyebrow">네이버 · 쿠팡 광고 실마진 리포트</p>
      <h1 class="ads-h1">광고로 <em>실제로 남는 돈</em>을<br />매일 아침 알려 드립니다</h1>
      <p class="adl-intro">광고 화면의 ROAS 만 보고 광고비를 늘리면, 남는 줄 알았던 광고가 손해일 때가 많습니다.
        원가 · 수수료를 뺀 <b>진짜 이익</b>으로 다시 계산해 올릴 광고 · 내릴 광고 · 끌 광고를 골라 드리고, 원하시면 AI 가 직접 조정합니다.</p>
      <div class="ads-actions">
        <a class="btn btn-primary" href="/ads/tool">무료로 내 광고 분석해 보기</a>
        <a class="btn btn-ghost" href="/ads/demo">예시 리포트 보기</a>
      </div>
      <p class="ads-note">무료 분석 도구는 회원가입 없이 바로 씁니다. 올린 파일은 내 컴퓨터 안에서만 계산되고 어디에도 전송되지 않습니다.</p>
    </div>
    <a class="adl-peek" href="/ads/demo" aria-label="예시 리포트 열기">
      <span class="adl-peek-tag">예시 리포트 · 매일 아침 8시</span>
      <span class="adl-peek-big">광고비 42만 원으로 매출 130만 원.<br /><em>할 일 4개</em>만 하면 한 달 +45만 원</span>
      <span class="adl-peek-row"><span>28일 광고비</span><b>421,500원</b></span>
      <span class="adl-peek-row"><span>광고로 실제 남은 돈</span><b class="ads-down">−31,500원</b></span>
      <span class="adl-peek-todo"><i class="adl-dot adl-dot-r"></i>'텀블러' 광고 끄기<em>한 달 +21만 원</em></span>
      <span class="adl-peek-todo"><i class="adl-dot adl-dot-y"></i>제외 키워드 2개 등록<em>+20만 원</em></span>
      <span class="adl-peek-todo"><i class="adl-dot adl-dot-b"></i>입찰가 700 → 490원<em>+1.9만 원</em></span>
      <span class="adl-peek-more">전체 예시 보기 →</span>
    </a>
  </div></section>

  <section class="adl-strip"><div class="container adl-strip-row">
    <span><b>매일 아침 8시</b> 28일 성과 분석</span>
    <span><b>1시간마다</b> 광고비 급증 감시</span>
    <span><b>말씀만 하시면</b> 바꾼 것 되돌리기</span>
  </div></section>

  <section class="section"><div class="container adl-w">
    <h2 class="ads-h2">광고 화면의 ROAS 에는 허수가 섞여 있습니다</h2>
    <div class="adl-why">
      <div><b>다른 상품까지 광고 덕으로</b><p>광고를 누르고 들어와 다른 상품을 사도 광고 매출로 잡힙니다.</p></div>
      <div><b>며칠 뒤 구매까지 광고 덕으로</b><p>쿠팡은 광고를 본 뒤 14일 안의 구매까지 광고 매출에 넣습니다.</p></div>
      <div><b>원가 · 수수료가 빠져 있음</b><p>마진 25% 라면 ROAS 300% 도 손해입니다. 손익분기는 400% 입니다.</p></div>
      <div><b>광고 없어도 샀을 손님</b><p>원래 찾아올 손님의 구매도 광고 매출에 섞여 있습니다.</p></div>
    </div>
    <p class="ads-formula">실제 이익 = 인정 매출 × (1 − 자연구매 비율) × 마진율 − 광고비</p>
  </div></section>

  <section class="section ads-alt"><div class="container adl-w">
    <h2 class="ads-h2">받으시는 것</h2>
    <div class="adl-feats">
      ${feat("M4 6h16v12H4zM4 7l8 6 8-6", "매일 아침 메일", "어제와 최근 4주 성과를 사장님 눈높이의 쉬운 말로 정리한 AI 코멘트가 옵니다.")}
      ${feat("M4 19V5M4 19h16M8 15l3-4 3 2 4-6", "우리 가게 전용 대시보드", "로그인 없이 링크 하나로 엽니다. 광고비 · 실제 이익 · 일별 흐름 · 할 일을 한 화면에서.")}
      ${feat("M5 12l4 4 10-10", "키워드별 할 일", "올리기 · 유지 · 내리기 · 끄기를 실제 이익 기준으로. 데이터가 적은 것은 섣불리 판단하지 않습니다.")}
      ${feat("M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6", "AI 자동 운영 (선택)", "동의하시면 AI 가 입찰가 조정 · 엉뚱한 검색어 제외 · 진 광고 문구 끄기를 직접 합니다.")}
      ${feat("M12 8v4l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "1시간마다 감시", "평소의 3배 넘게 쓰는데 성과가 없는 키워드는 그날만 입찰가를 낮추고 다음 날 다시 판단합니다.")}
      ${feat("M3 12a9 9 0 1 0 3-6.7M3 4v5h5", "바꾼 것은 모두 기록 · 되돌리기", "무엇을 왜 바꿨는지 남기고, 결과가 나쁘면 스스로 되돌립니다. 원하시면 리포트에서 직접, 또는 담당자가 되돌려 드립니다.")}
    </div>
  </div></section>

  <section class="section"><div class="container adl-w">
    <h2 class="ads-h2">이렇게 진행됩니다</h2>
    <ol class="adl-steps">
      <li><b>무료 분석</b><p>광고 보고서 파일을 올려 지금 광고가 실제로 남는지 바로 봅니다.</p></li>
      <li><b>연결</b><p>네이버 광고 키와 마진율을 한 번 넣으면 15분 안에 첫 리포트가 나오고, 그 뒤로 매일 아침 옵니다.</p></li>
      <li><b>매일 리포트 · 자동 운영</b><p>추천만 받으셔도 되고, 동의하시면 AI 가 직접 조정합니다. 언제든 끌 수 있습니다.</p></li>
    </ol>
  </div></section>

  <section class="section ads-alt"><div class="container adl-w">
    <h2 class="ads-h2">미리 알아 두실 점</h2>
    <ul class="ads-list ads-honest">
      <li><b>자동 운영은 동의하신 경우에만 켭니다.</b> 켜지 않으면 분석과 추천만 하고, 광고 설정은 사장님(또는 담당자)이 직접 반영합니다.</li>
      <li><b>자동 운영도 안전 한도 안에서만 움직입니다.</b> 입찰가는 한 번에 30% 이내, 한 주에 늘릴 수 있는 광고비는 정해 둔 한도(기본 +15%) 안에서만. 켠 직후에는 손해 줄이기부터 시작합니다. 업체명 키워드와 설날 · 추석 앞뒤는 건드리지 않습니다.</li>
      <li><b>매출을 세는 '전환 추적'이 있어야 키울 광고를 고를 수 있습니다.</b> 없으면 클릭 효율로만 판단해, 광고비를 늘리기보다 아끼는 쪽으로 움직입니다. <a href="/ads/guide/tracking">설치 안내</a></li>
      <li><b>매일 자동으로 모으는 것은 네이버 검색광고입니다.</b> 쿠팡은 자동으로 가져오는 공개 방법(API)이 없어, 쿠팡 광고센터의 엑셀 보고서를 올려 분석합니다.</li>
      <li>추천은 지난 기간의 숫자를 바탕으로 한 판단입니다. 계절 · 행사 · 재고 같은 사정은 숫자에 다 담기지 않습니다.</li>
    </ul>
  </div></section>

  <section class="section" id="contact"><div class="container adl-w">
    <div class="adl-cta">
      <div><h2 class="ads-h2">상담 문의</h2>
        <p>이용 방법과 비용은 상담으로 안내해 드립니다. 먼저 <a href="/ads/tool">무료 분석 도구</a>로 지금 광고가 남는지부터 확인해 보셔도 됩니다.</p></div>
      <div class="ads-actions">
        ${tel ? `<a class="btn btn-primary" href="tel:${esc(tel)}">전화 ${esc(phone)}</a>` : ""}
        ${email ? `<a class="btn btn-ghost" href="mailto:${esc(email)}">메일 ${esc(email)}</a>` : ""}
        <a class="btn btn-ghost" href="${esc(BIZ.kakao)}" target="_blank" rel="noopener">카카오톡 문의</a>
      </div>
    </div>
  </div></section>
</div>`;
  return html(layout({ title: "광고 실마진 리포트", user, body, csrf, product: PRODUCT, head: CSS() + CHAT_TAG(),
    description: "쿠팡 · 네이버 광고의 ROAS 허수를 걷어내고 실제로 남는 돈으로 다시 계산합니다. 매일 아침 AI 리포트와 전용 대시보드, 원하면 안전 한도 안의 AI 자동 운영까지." }));
}

// ======================= 무료 분석 도구 (/ads/tool) =======================
// 파일은 서버로 오지 않는다, 이 화면에는 업로드 폼(action)이 없고, 계산은 전부 ads-tool.js 가 브라우저 안에서 한다.
// 업체(사장님)에게 그대로 보내는 '전환 추적 설치 안내', 업체 유형별로 쉬운 말로.
// 전환 추적이 있어야 '돈 버는 키워드 키우기 · 손해 키워드 줄이기'를 할 수 있다 (없으면 클릭 효율로만 판단).
// 전환 추적 설치 안내 (/ads/guide/tracking), 사장님이 혼자 읽고 따라 할 수 있게. 내 가게에 맞는 방법 하나만 고르게 먼저 보여 준다
export const TRACK_REQUEST_URL = "https://ur-team.com/contact/?topic=" + encodeURIComponent("문의 추적 설치");
export async function adsTrackingGuide(ctx) {
  if (offSite(ctx)) return notFoundResponse(ctx);
  const steps = (list) => `<ol class="tg-steps">${list.map((x) => `<li><span class="tg-n" aria-hidden="true"></span><div>${x}</div></li>`).join("")}</ol>`;
  const method = (id, tag, title, who, time, list, foot) => `<section class="tg-method" id="${id}">
      <div class="tg-method-head"><span class="tg-tag">${tag}</span><h2>${title}</h2><p class="tg-meta"><span>${who}</span><span>걸리는 시간 ${time}</span></p></div>
      ${steps(list)}${foot ? `<p class="tg-foot">${foot}</p>` : ""}</section>`;
  const body = `<div class="ads ads-app tg"><div class="container">
    <section class="tg-hero">
      <p class="tg-eye">전환 추적 설치 안내</p>
      <h1>광고를 보고 온 손님이<br><em>실제로 사는지 · 문의하는지</em> 셀 수 있게 합니다.</h1>
      <p class="tg-lead">지금은 광고를 누른 사람이 그 뒤에 구매 · 예약 · 전화를 했는지 아무도 모릅니다. 그래서 돈 버는 키워드와 돈만 쓰는 키워드를 가를 수 없습니다.
        아래에서 <b>우리 가게에 맞는 방법 하나</b>만 해 주시면 됩니다.</p>
      <div class="tg-ba"><div><span>지금</span><b>클릭 수 · 클릭당 비용만 보고 판단</b></div><i aria-hidden="true">→</i><div class="is-after"><span>설치 뒤</span><b>키워드마다 구매 · 문의 · 실제 남는 돈으로 판단</b></div></div>
    </section>
    <nav class="tg-pick" aria-label="방법 고르기">
      <a href="#ours" class="is-best"><span class="tg-tag">추천</span><b>홈페이지가 있는 가게</b><small>유어팀 코드 한 줄 · 약 5분</small><span class="tg-for">간판 · 병원 · 학원 · 인테리어 · 프랜차이즈</span></a>
      <a href="#store"><b>스마트스토어로 판매</b><small>연동 스위치 · 약 3분</small><span class="tg-for">네이버 스마트스토어 쇼핑몰</span></a>
      <a href="#site"><b>자사몰에서 결제</b><small>네이버 스크립트 · 약 15분</small><span class="tg-for">카페24 · 아임웹 · 식스샵</span></a>
      <a href="#local"><b>매장 · 예약 · 전화가 중심</b><small>확장소재 · 예약 · 전용 번호</small><span class="tg-for">식당 · 카페 · 미용실</span></a>
    </nav>
    ${method("ours", "추천 · 가장 쉬움", "유어팀 문의 추적 코드 한 줄", "홈페이지가 있는 가게", "약 5분", [
      "<b>코드를 받습니다.</b> 리포트의 ⚙ 설정 → '문의 추적' → <b>추적 코드 받기</b>를 누르면 한 줄이 나옵니다. 담당자가 보내 드릴 수도 있습니다.",
      "<b>홈페이지 모든 화면의 &lt;head&gt; 안에 붙여 넣습니다.</b> 아임웹 · 카페24 · 워드프레스 · 식스샵은 관리자 화면의 '외부 스크립트 · 헤더 코드' 칸에 넣으면 됩니다.",
      "<b>네이버 광고에서 '자동 추적 URL 파라미터'를 켭니다</b> (searchad.naver.com → 도구 · 계정 설정 쪽 메뉴). 손님이 어느 키워드로 왔는지 알려면 꼭 필요합니다.",
      "<b>끝입니다.</b> 광고로 온 손님이 전화번호 · 카카오톡 · 톡톡 · 네이버 예약을 누르거나 상담 신청서를 내면 다음 날부터 키워드별로 셉니다. 신청 완료 · 주문 완료 화면이 따로 있으면 그 주소를 설정 칸에 넣어 주세요.",
    ], "이름 · 전화번호 · 입력한 내용은 보내지 않습니다. 브라우저마다 무작위 번호 하나와 '어떤 버튼을 눌렀는지'만 셉니다.")}
    ${method("store", "스마트스토어", "스마트스토어 연동 켜기", "스마트스토어로 파는 가게", "약 3분", [
      "<b>네이버 광고(searchad.naver.com)</b>에 광고 계정 주인 아이디로 로그인합니다.",
      "위쪽 메뉴 <b>도구 → 프리미엄 로그분석</b>으로 갑니다.",
      "<b>스마트스토어 연동</b>(또는 사이트 등록에서 스마트스토어 선택)을 켜고 내 스토어를 고릅니다.",
      "다음 날부터 광고로 들어온 <b>구매</b>가 전환으로 잡힙니다. 넣을 코드는 없습니다.",
    ], "메뉴 이름은 네이버 화면 개편에 따라 조금 다를 수 있습니다.")}
    ${method("site", "자사몰", "네이버 프리미엄 로그분석 스크립트", "자사몰 · 홈페이지에서 결제까지 받는 곳", "약 15분", [
      "네이버 광고 → <b>도구 → 프리미엄 로그분석</b> → 사이트를 등록하고 <b>공통 스크립트</b>를 받습니다.",
      "공통 스크립트를 <b>모든 페이지</b>에 넣습니다 (쇼핑몰 관리자 → 외부 스크립트 · 마케팅 설정 칸).",
      "<b>전환 스크립트</b>(구매 완료 · 신청 완료 · 예약 완료 중 맞는 것)를 <b>'완료' 페이지에만</b> 넣습니다.",
      "카페24 · 아임웹은 '네이버 프리미엄 로그분석' 연동 메뉴가 따로 있어 아이디만 넣으면 되는 경우가 많습니다.",
    ], "<b>주의:</b> 전환 스크립트를 모든 페이지에 넣으면 들어오기만 해도 '구매'로 잡혀 성과가 부풀려집니다. 꼭 완료 페이지에만.")}
    ${method("local", "매장 · 예약형", "전화 · 예약을 성과로 보이게", "식당 · 카페 · 병원 · 미용실처럼 방문 · 전화가 중심인 곳", "10분 안팎", [
      "광고에 <b>전화번호 확장소재</b>를 붙입니다. 광고에서 바로 거는 전화가 성과로 보입니다 (담당자가 해 드릴 수 있습니다).",
      "<b>네이버 예약 · 톡톡</b>을 쓰시면 스마트플레이스에서 켜 두세요. 광고에서 예약 · 문의로 이어진 것을 볼 수 있습니다.",
      "홈페이지가 있으면 위의 <b>유어팀 코드 한 줄</b>도 함께 넣으면 전화 · 카톡 · 예약 버튼 누름까지 키워드별로 셉니다.",
      "가능하면 <b>광고 전용 전화번호</b>(별도 번호)를 쓰시면 광고로 온 전화를 정확히 셀 수 있습니다.",
    ], "")}
    <section class="tg-help">
      <div><h2>직접 하기 어려우시면 맡겨 주세요</h2><p>홈페이지 관리자 화면 주소와 네이버 광고 계정만 알려 주시면 유어팀이 설치하고, 하루 뒤 제대로 잡히는지까지 확인해 드립니다.</p></div>
      <a class="btn btn-primary" href="${TRACK_REQUEST_URL}" target="_blank" rel="noopener">유어팀에 설치 요청하기 ↗</a>
    </section>
    <section class="tg-notes">
      <div><h3>설치하면 달라지는 것</h3><ul><li>매일 리포트가 키워드마다 구매 · 문의 · 실제 남는 돈을 계산합니다.</li><li>돈 버는 키워드는 키우고, 돈만 쓰는 키워드는 줄이는 판단이 훨씬 정확해집니다.</li><li>문의가 오면 바로 알림을 받을 수 있습니다.</li></ul></div>
      <div><h3>미리 알아 두실 한계</h3><ul><li>광고가 스마트스토어 · 블로그 · 플레이스로 바로 가면 유어팀 코드는 넣을 수 없습니다 (스마트스토어 연동을 쓰세요).</li><li>전화는 '버튼을 누른 것'까지만 셉니다. 실제 통화 여부는 모릅니다.</li><li>광고 차단 프로그램을 쓰는 일부 손님은 빠집니다.</li></ul></div>
    </section>
  </div></div>`;
  return html(layout({ title: "전환 추적 설치 안내", user: ctx.user, body, csrf: ctx.csrf, product: PRODUCT, head: CSS() }));
}
export async function adsTool(ctx) {
  if (offSite(ctx)) return notFoundResponse(ctx);
  const sel = (id, opts) => `<select id="${id}">${opts}</select>`;
  const body = `<div class="ads ads-app" id="adsTool">
  <div class="container">
    <section class="ads-panel">
      <div class="ads-toolhead">
        <div><p class="ads-eyebrow">무료 · 회원가입 없음</p>
          <h1 class="ads-h1 ads-h1-sm">광고 실마진 분석</h1>
          <p class="ads-sub">광고 보고서를 올리면 허수 전환을 걷어내고 실제로 남는 돈을 계산해 올릴 · 내릴 광고를 알려 드립니다.</p></div>
        <div class="ads-seg" role="tablist" aria-label="광고 매체">
          <button type="button" class="ads-ptab" data-platform="coupang" role="tab">쿠팡 광고</button>
          <button type="button" class="ads-ptab" data-platform="naver" role="tab">네이버 검색광고</button>
        </div>
      </div>
      <label class="ads-drop" id="dropZone" for="fileInput">
        <span class="adt-drop-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        <b id="dropText">광고 보고서 파일을 선택하거나 여기로 끌어다 놓으세요</b>
        <span id="dropHint" class="ads-muted"></span>
        <span class="ads-muted">파일은 이 브라우저 안에서만 계산되고 어디에도 전송되지 않습니다. 엑셀(.xlsx) · CSV 파일을 열 수 있습니다.</span>
      </label>
      <input type="file" id="fileInput" accept=".xlsx,.csv" class="ads-hide" />
      <p id="error" class="flash flash-err ads-hide" role="alert"></p>
      <noscript><p class="flash flash-err">이 도구는 브라우저의 자바스크립트로 계산합니다. 자바스크립트를 켜 주세요.</p></noscript>
    </section>

    <section class="ads-panel ads-hide" id="settingsCard">
      <h2 class="ads-h3">계산 기준</h2>
      <p class="ads-muted">값을 바꾸면 바로 다시 계산됩니다. 이 브라우저에 기억됩니다.</p>
      <div class="ads-form">
        <label>기본 마진율 (%)<input id="setMargin" type="number" min="1" max="100" step="0.5" inputmode="decimal" />
          <small>판매가에서 원가 · 수수료 · 배송비를 뺀 순이익 비율</small></label>
        <label>인정할 전환${sel("setBasis", "")}<small id="basisHint"></small></label>
        <label>자연구매 차감 (%)<input id="setOrganic" type="number" min="0" max="90" step="5" inputmode="decimal" />
          <small>광고가 없어도 어차피 샀을 구매 비율 (모르면 0~20)</small></label>
        <label>판단 최소 클릭수<input id="setMinClicks" type="number" min="1" step="5" inputmode="numeric" />
          <small>이보다 적으면 "판단 보류"(데이터 부족)</small></label>
      </div>
      <label class="ads-check"><input id="setVat" type="checkbox" /> 광고비에 부가세 10% 더해서 계산 <small id="vatHint" class="ads-muted"></small></label>
      <details class="ads-units" id="unitMarginBox">
        <summary><span id="unitLabel">상품</span>별 마진율 따로 넣기 <small id="unitCount" class="ads-muted"></small></summary>
        <p class="ads-muted">비워 두면 기본 마진율을 씁니다. 광고비가 큰 순서입니다.</p>
        <div id="unitMarginList" class="ads-unitlist"></div>
      </details>
    </section>

    <div id="resultArea" class="ads-hide">
      <div id="kpis" class="ads-kpis"></div>
      <section class="ads-panel">
        <div class="ads-row"><h2 class="ads-h3">분석 요약</h2>
          <button type="button" id="copySummary" class="btn btn-ghost btn-xs">고객사 안내문 복사</button></div>
        <div id="summary" class="ads-summary"></div>
      </section>
      <div class="ads-two">
        <section class="ads-panel" id="dailyBox"><h2 class="ads-h3">일별 광고비와 실제 이익</h2><div id="dailyChart" class="ads-chart"></div></section>
        <section class="ads-panel"><h2 class="ads-h3">광고비가 어디로 가나</h2><div id="verdictChart" class="ads-chart"></div></section>
      </div>
      <section class="ads-panel">
        <div class="ads-row ads-filters">
          <h2 class="ads-h3">추천 조치</h2>
          ${sel("groupBy", "")}
          ${sel("verdictFilter", `<option value="">전체</option><option>증액</option><option>유지</option><option>감액</option><option>중단 검토</option><option>판단 보류</option>`)}
          <input id="search" type="search" placeholder="이름 검색" aria-label="이름 검색" />
          <button type="button" id="exportBtn" class="btn btn-ghost btn-xs">엑셀에서 여는 파일(CSV)로 저장</button>
        </div>
        <div class="table-scroll"><table class="ads-table"><thead id="thead"></thead><tbody id="tbody"></tbody></table></div>
        <p id="tableNote" class="ads-muted"></p>
      </section>
      <section class="ads-panel ads-lead ads-noprint" id="lead">
        <h2 class="ads-h3" id="leadTitle">새는 광고비, 같이 잡아 드릴까요?</h2>
        <p class="ads-muted">무료 상담을 신청하시면 담당자가 연락드립니다. 동의하시면 <b>위 진단의 요약 숫자</b>(광고비 · 허수 비율 · 실제 이익)만 함께 전달됩니다. 올린 파일은 보내지 않습니다.</p>
        <form method="post" action="/ads/lead" class="ads-form ads-lead-form">
          <label>이름<input type="text" name="name" maxlength="60" required autocomplete="name" /></label>
          <label>업체명<input type="text" name="company" maxlength="100" required autocomplete="organization" /></label>
          <label>휴대폰<input type="tel" name="phone" maxlength="20" autocomplete="tel" /></label>
          <label>메일<input type="email" name="email" maxlength="120" autocomplete="email" /></label>
          <input type="hidden" name="d_platform" value="" /><input type="hidden" name="d_cost" value="" /><input type="hidden" name="d_reported" value="" />
          <input type="hidden" name="d_fake" value="" /><input type="hidden" name="d_profit" value="" /><input type="hidden" name="d_loss" value="" />
          <label class="ads-check ads-wide2"><input type="checkbox" name="agree" value="1" required /> 상담을 위한 개인정보(이름 · 업체명 · 연락처)와 진단 요약 숫자 수집 · 이용에 동의합니다. <a href="/privacy" target="_blank">개인정보처리방침</a></label>
          ${turnstileWidget(ctx.env)}
          <div class="ads-wide2"><button class="btn btn-primary">무료 상담 받기</button></div>
        </form>
      </section>
      <p class="ads-noprint ads-center"><button type="button" class="btn btn-ghost btn-sm" data-print>진단 결과 인쇄 · PDF로 저장</button></p>
      <p class="ads-muted ads-center">이 계산은 참고용입니다. 광고 설정은 직접 확인하고 바꿔 주세요. · <a href="/ads">매일 자동으로 받아 보기 →</a></p>
    </div>
    <section class="adt-intro" aria-label="이용 방법">
      <ol class="adt-steps">
        <li><b>보고서 받기</b><span>쿠팡 광고센터 → 보고서, 또는 네이버 광고 → 보고서에서 최근 2~4주 캠페인 · 키워드 보고서를 엑셀로 받습니다.</span></li>
        <li><b>여기에 올리기</b><span>위 칸에 끌어다 놓으면 끝. 파일은 이 컴퓨터 밖으로 나가지 않습니다.</span></li>
        <li><b>결과 보기</b><span>마진율만 넣으면 키워드마다 실제로 남는 돈과 할 일이 바로 나옵니다.</span></li>
      </ol>
      <div class="adt-gets">
        <div><b>진짜 이익</b><p>광고 화면의 ROAS 대신, 원가 · 수수료를 뺀 실제로 남는 돈</p></div>
        <div><b>끌 광고 · 줄일 광고</b><p>돈만 쓰고 남는 게 없는 키워드와 그 금액</p></div>
        <div><b>키울 광고</b><p>남는 돈이 큰데 광고비를 아끼고 있는 키워드</p></div>
      </div>
      <p class="ads-center"><a class="btn btn-ghost btn-sm" href="/ads/demo">결과가 어떻게 나오는지 예시 보기</a></p>
    </section>
  </div>
</div>`;
  return html(layout({ title: "광고 실마진 분석 (무료)", user: ctx.user, body: flash(ctx.query.get("msg") || "", ctx.query.get("err") ? "err" : "ok") + body, csrf: ctx.csrf, product: PRODUCT, head: CSS(),
    description: "쿠팡 · 네이버 광고 보고서 엑셀을 올리면 허수 전환을 걷어내고 실제로 남는 돈을 계산합니다. 파일은 브라우저 밖으로 나가지 않습니다.",
    scripts: turnstileScript(ctx.env) + js("/js/ads-xlsx.js", "/js/ads-analyze.js", "/js/ads-chart.js", "/js/ads-tool.js", "/js/ads-print.js") }));
}

// ======================= 고객사 대시보드 (/ads/r/:token) =======================
// 로그인 없이 링크만으로 연다, 링크가 곧 열쇠다. 그래서 검색엔진에 안 걸리게, 캐시에 안 남게,
// 다른 사이트로 넘어갈 때 주소(열쇠)가 따라가지 않게 한다.
export const PRIVATE_HEADERS = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };
export const PRIVATE_HEAD = `<meta name="referrer" content="no-referrer" />`;

export async function adsDashboard(ctx) {
  if (offSite(ctx)) return notFoundResponse(ctx);
  const t = String((ctx.params && ctx.params.token) || "");
  const c = A.TOKEN_RE.test(t) ? await A.getClientByToken(ctx.db, t) : null;
  if (!c) {
    const body = `<div class="ads"><section class="section"><div class="container narrow ads-center">
      <h1 class="ads-h2">링크가 맞지 않습니다</h1>
      <p class="ads-muted">링크가 바뀌었을 수 있습니다. 담당자에게 새 링크를 요청해 주세요.</p></div></section></div>`;
    return html(layout({ title: "페이지를 찾을 수 없습니다", body, product: PRODUCT, noIndex: true, head: CSS() + PRIVATE_HEAD }), 404, PRIVATE_HEADERS);
  }
  // 본 횟수 기록(쓰기)은 읽기와 상관없어 함께 보낸다(예전엔 다 읽은 뒤 따로 한 번 더 기다렸다)
  const viewP = isOperator(ctx) || machineOpen(ctx.request) ? null : A.recordView(ctx.db, c.customer_id).catch(() => {});
  const [saved, coupang, actions, months, experiment, leads, weekly, calls, wins, live] = await Promise.all([A.getReport(ctx.db, c.customer_id), A.getCoupang(ctx.db, c.customer_id),
    A.listActions(ctx.db, c.customer_id), A.listMonths(ctx.db, c.customer_id), A.getExperiment(ctx.db, c.customer_id),
    c.track_key ? leadList(ctx.db, c.customer_id).catch(() => []) : [], weeklyScore(ctx.db, c.customer_id).catch(() => []),
    A.clientPlatform(c) ? A.callMonths(ctx.db, c.customer_id).catch(() => null) : null,
    A.costWindows(ctx.db, undefined, c.customer_id).catch(() => new Map()), getLive(ctx.db).catch(() => ({}))]);
  const now1 = liveReport(saved, live[String(c.customer_id)]);
  if (now1.resumed) wins.clear();
  const resting = dropRest(await restMap(ctx.db), wins, new Map([[String(c.customer_id), { resumed: now1.resumed }]])).size > 0;
  const report = resting ? quietNaver(now1.report) : now1.report;
  const title = `${c.name} 광고 리포트`, [lives, monthList] = await Promise.all([liveMedia(ctx.db, c), reportMonths(ctx.db, c, months)]), monthBar = liveBar(c, lives) + monthsBar(c, monthList);
  if (viewP) await viewP;
  // 멈춘 고객에게: 멈추기 전에 하루 몇 번 눌렸는지 · 7일치 충전액 (리포트에는 14일치 날짜뿐이라 쌓아 둔 광고비 기록으로)
  const rt = (report && report.totals) || {}, haltLine = haltWords(A.haltFacts(wins.get(String(c.customer_id)), ((report && report.alerts) || []).find((a) => a && a.type === "stopped"), Number(rt.clk) > 0 ? Number(rt.cost) / Number(rt.clk) : 0));
  if (report) { delete report.diagnostics; report.tracking = A.honestTracking(report.tracking); } // 운영사용 점검 메모는 고객에게 보내지 않는다
  const note = flash(ctx.query.get("msg") || "", ctx.query.get("err") ? "err" : "ok")
    + (now1.resumed ? flash(`오늘 광고가 다시 나가기 시작했습니다 (${stamp(now1.at)} 확인).`, "ok") : now1.charged ? flash(`충전하신 것을 확인했습니다 (${stamp(now1.at)} 확인).`, "ok") : "")
    + (resting && report ? flash("지금은 광고를 쉬는 중으로 알고 있어 멈춤 · 충전 알림을 띄우지 않습니다. 광고가 다시 나가면 저절로 바뀝니다.", "ok") : "");
  const late = staleNote(report), stale = late && staleNote(report, !A.isManaged(c) ? "off" : (await failList(ctx.db, [c]).catch(() => [])).some((x) => x.why === "key") ? "cut" : ""), staleBar = stale ? `<p class="flash flash-warn">${esc(stale)}</p>` : "";
  if (!report && !coupang) {
    // 처음 링크를 연 사장님이 '무엇을 하면 언제 무엇이 오는지'를 한눈에 보게: 3단계와 지금 어디인지
    const keyed = !!c.naver_creds;
    const marginSet = !!(c.margin_confirmed || c.margin_unknown);
    const step = (done, now, h, p) => `<li class="ads-start-step${done ? " is-done" : now ? " is-now" : ""}"><span class="ads-start-dot" aria-hidden="true">${done ? "✓" : ""}</span>
      <div><b>${h}</b> <span class="ads-start-tag">${done ? "완료" : now ? "지금" : "다음"}</span><p>${p}</p></div></li>`;
    const body = `<div class="ads"><section class="section"><div class="container narrow">${note}${monthBar}
      <section class="ads-panel"><p class="ads-eyebrow">유어팀 광고 리포트</p>
        <h1 class="ads-h2">${esc(c.name)} 님, 반갑습니다</h1>
        <p>${keyed ? "<b>첫 리포트를 만들고 있습니다.</b> 보통 5~15분 걸리고, 다 되면 이 화면이 저절로 바뀝니다."
          : "광고로 <b>실제로 남는 돈</b>을 매일 아침 알려 드립니다. 아래 두 가지만 넣으시면 15분 안에 첫 리포트가 나옵니다."}</p>
        <ol class="ads-start" aria-label="시작 순서">
          ${step(marginSet, !marginSet, "순마진율 넣기", "판매가에서 원가 · 수수료 · 배송비를 빼고 남는 비율입니다. 모르시면 '몰라요'를 고르면 지금까지의 광고 성과를 기준으로 판단합니다.")}
          ${step(keyed, !keyed && marginSet, "네이버 광고 키 넣기", "네이버 광고 화면에서 복사해 붙여넣는 두 줄입니다. 찾는 순서는 설정 화면에 적어 두었습니다. 저장하면 잠가 두고 다시 보여 주지 않습니다.")}
          ${step(false, keyed, "첫 리포트 받기", keyed ? "만드는 중입니다. 15분이 지나도 그대로면 담당자에게 알려 주세요." : "키를 저장하는 순간 만들기 시작합니다. 그 뒤로는 매일 아침 8시에 새 숫자로 바뀌고, 설정에서 받을 메일을 적으시면 메일로도 보내 드립니다.")}
        </ol>
        <p class="ads-start-cta"><a class="btn ${keyed ? "btn-ghost" : "btn-primary"}" href="/ads/r/${esc(c.token)}/setup">${keyed ? "설정 보기" : "설정 시작하기 (2분)"}</a>
          <a class="btn btn-ghost" href="/ads/demo" target="_blank" rel="noopener">완성된 리포트 예시 보기</a></p>
        <p class="ads-small ads-muted">광고 설정은 사장님이 '자동 운영'을 켜기 전까지 하나도 바꾸지 않습니다. 처음에는 보기만 하셔도 됩니다.</p>
        ${isOperator(ctx) ? `<form method="post" action="/super/ads/run" class="inline-form"><input type="hidden" name="_csrf" value="${esc(ctx.csrf || "")}" />
          <input type="hidden" name="mode" value="test" /><input type="hidden" name="only" value="${esc(c.customer_id)}" />
          <button class="btn btn-primary btn-sm">이 고객만 지금 분석 (운영사)</button></form>` : ""}</section>
      <script type="application/json" id="adsData">${safeJson({ ...dashData(ctx, c, null, null, actions, months), empty: true, pending: !!c.naver_creds, ...leadData(c, leads, weekly) })}</script>
      <div id="adsApp"></div></div></section></div>`;
    // 리포트가 없어도 쿠팡 보고서는 사장님이 직접 올릴 수 있다, 그 칸만 그린다
    return html(layout({ title, description: OG_REPORT, body, product: PRODUCT, noIndex: true, head: CSS() + PRIVATE_HEAD,
      scripts: js("/js/ads-xlsx.js", "/js/ads-analyze.js", "/js/ads-report.js") }), 200, PRIVATE_HEADERS);
  }
  const earlier = report ? await A.earlierDays(ctx.db, c.customer_id, report.daily).catch(() => []) : [];      // 리포트는 14일치 날짜뿐이라 그 앞날
  const holiday = await (await import("./holidayAsk.js")).clientHoliday(ctx.db, c, report, ctx.csrf || "").catch(() => "");
  const body = `<div class="ads ads-app"><div class="container">${note}${staleBar}${monthBar}${holiday}
    <script type="application/json" id="adsData">${safeJson({ ...dashData(ctx, c, report, coupang, actions, months), calls, experiment: experiment ? A.experimentLine(experiment) : "",
      ...leadData(c, leads, weekly), haltLine, resumed: now1.resumed, earlier })}</script>
    <div id="adsApp"><p class="ads-muted">리포트를 불러오는 중입니다…</p></div>
    <noscript><p class="flash flash-err">이 화면은 브라우저의 자바스크립트로 그립니다. 자바스크립트를 켜 주세요.</p></noscript>
  </div></div>`;
  return html(layout({ title, description: OG_REPORT, body, product: PRODUCT, noIndex: true, head: REPORT_CSS() + PRIVATE_HEAD,
    scripts: js("/js/ads-xlsx.js", "/js/ads-analyze.js", "/js/ads-chart.js", "/js/ads-report.js", "/js/ads-brief.js") }), 200, PRIVATE_HEADERS);
}

// 예시 리포트, 영업 · 소개 페이지에서 "이런 리포트를 받습니다"를 바로 보여 준다. 저장 · 표시 · 질문 단추는 모두 숨김(BASE 없음)
// ── ur-team.com 관리자 → 광고 콘솔 한 번에 로그인 (사장님 계정 tobe2111 만)
// ur-team.com 이 1분짜리 일회용 입장권을 만들어 여기로 보내면, 이 엔진이 ur-team.com 에 직접 '진짜 입장권인가'를 묻는다.
// 두 서버가 비밀값을 나눠 갖지 않아도 된다. 만든 세션은 광고 콘솔(/super/ads…) 안에서만 통하고 12시간이면 끝난다.
export const SSO_CHECK_URL = "https://ur-team.com/api/sso-check";
export const SSO_OWNER = "tobe2111";
const SSO_TOKEN = /^\d{13}\.[0-9a-f]{32}\.[A-Za-z0-9_-]{40,50}$/;
const SSO_USED = "ads_sso_used";
// 입장권 확인: 맞으면 "", 아니면 까닭. 한 번 쓴 입장권은 다시 못 쓴다 (로그인과 관리자 창구 adminBridge.js 가 함께 쓴다)
export async function ssoTicket(db, t) {
  if (!SSO_TOKEN.test(t)) return "입장권 모양이 맞지 않습니다.";
  const [expS, nonce] = t.split(".");
  if (!(Number(expS) > Date.now()) || Number(expS) > Date.now() + 120e3) return "입장권이 만료되었습니다(1분).";
  let ok = false;
  try {
    const r = await fetch(SSO_CHECK_URL + "?t=" + encodeURIComponent(t), { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    const j = r.ok ? await r.json().catch(() => null) : null;
    ok = !!(j && j.ok === true && j.id === SSO_OWNER);
  } catch { ok = false; }
  if (!ok) return "유어팀 관리자에서 확인되지 않았습니다.";
  // 같은 입장권을 두 번 쓰지 못하게 쓴 것을 D1 에 적는다. 한 문장으로 적어서 동시에 두 번 와도 하나만 통과하고,
  // 적지 못하면 통과시키지 않는다. 지난 기록은 며칠 뒤 정리된다(ads.js takeQuota).
  try {
    const first = await D.first(db, "INSERT INTO ads_limits (k, day, n) VALUES (?,?,1) ON CONFLICT(k) DO NOTHING RETURNING n", SSO_USED + ":" + nonce, new Date().toISOString());
    return first ? "" : "이미 쓴 입장권입니다.";
  } catch { return "입장권을 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요."; }
}
export async function adsSso(ctx) {
  const { env, db, query, addCookie, isProd } = ctx;
  const t = String(query.get("t") || "");
  const fail = (why) => html(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>광고 콘솔</title><div style="font:15px/1.7 system-ui,sans-serif;max-width:460px;margin:80px auto;padding:0 20px"><h1 style="font-size:20px">바로 들어가지 못했습니다</h1><p>${esc(why)}</p><p><a href="https://ur-team.com/admin/#adsai">유어팀 관리자에서 다시 누르기</a> · <a href="/login?next=%2Fsuper%2Fads">콘솔 로그인으로 들어가기</a></p></div>`, 403);
  const why = await ssoTicket(db, t);
  if (why) return fail(why);
  const { safeTo } = await import("./adminBridge.js"), to = safeTo(query.get("to"));
  const boss = (await D.listSuperAdmins(db).catch(() => []))[0];
  const user = boss && (await D.getUserById(db, boss.id));
  if (!user) return fail("콘솔 운영자 계정이 없습니다.");
  // 이미 같은 운영자로 온전히 로그인해 있으면 그 로그인을 그대로 둔다. 광고 전용 세션으로 덮어쓰면 콘솔의 다른 화면이 모두 로그인을 다시 묻는다
  // (ctx.user 는 온전한 로그인일 때만 있다: 광고 전용 세션은 이 주소에서 로그인 안 한 것으로 친다, index.js)
  if (ctx.user && ctx.user.id === user.id && !ctx.user.scope) return redirect(to, 303, { "cache-control": "no-store" });
  addCookie(sessionCookie(await sessionTokenForUser(user, env.SESSION_SECRET, { scope: "ads", maxAge: 12 * 3600 }), isProd));
  return redirect(to, 303, { "cache-control": "no-store" });
}

export async function adsDemo(ctx) {
  if (offSite(ctx)) return notFoundResponse(ctx);
  const { DEMO_REPORT, demoDaily, demoWeek, demoDevice } = await import("./adsDemo.js");
  const today = new Date(Date.now() + 9 * 3600000);
  const ago = (d, h) => new Date(today.getTime() - d * 86400000 - h * 3600000 - 9 * 3600000).toISOString();
  const leadList = [
    { id: 1, at: ago(0, 2), type: "전화 버튼", ad: true, kw: "유어팀 텀블러", q: "유어팀 텀블러 각인", outcome: "", won: 0 },
    { id: 2, at: ago(0, 5), type: "상담 신청서", ad: true, kw: "텀블러 각인", q: "단체 텀블러 각인", outcome: "won", won: 480000 },
    { id: 3, at: ago(1, 3), type: "카카오톡 상담", ad: true, kw: "유어팀 텀블러", q: "", outcome: "lost", won: 0 },
    { id: 4, at: ago(2, 1), type: "전화 버튼", ad: false, kw: "", q: "", outcome: "", won: 0 },
  ];
  const mon = (k) => { const d = new Date(today); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * k); return d.toISOString().slice(0, 10); };
  const weekly = [[5, 132000, 4, 0, 0], [4, 128000, 5, 1, 350000], [3, 121000, 6, 2], [2, 110500, 7, 1, 480000], [1, 104000, 8, 2, 820000], [0, 41000, 3, 1, 480000]]
    .map(([k, cost, adLeads, won = 0, wonValue = 0]) => ({ week: mon(k), cost, costDays: 7, adLeads, leads: adLeads + 1, won, wonValue, applied: k === 3 ? 4 : k === 1 ? 2 : 0,
      cpl: Math.round(cost / adLeads), partial: k === 0 }));
  const data = { name: DEMO_REPORT.client.name, report: { ...DEMO_REPORT, tracking: null, daily: demoDaily(DEMO_REPORT.totals, DEMO_REPORT.period.until),
    breakdown: { ...DEMO_REPORT.breakdown, weekday: demoWeek(DEMO_REPORT.breakdown.weekday), device: demoDevice(DEMO_REPORT.breakdown.device, DEMO_REPORT.totals.cost) } }, coupang: null, actions: [], saved: 0, appliedSaved: 0, months: [], actionKinds: [],
    csrf: "", operator: false, base: "", canAsk: false, apply: "", settings: { margin: 30, marginConfirmed: true }, demo: true, leadTracking: true, leadList, weekly };
  const body = `<div class="ads ads-app"><div class="container">
    <script type="application/json" id="adsData">${safeJson(data)}</script>
    <div id="adsApp"><p class="ads-muted">예시 리포트를 불러오는 중입니다…</p></div></div></div>`;
  return html(layout({ title: "예시 리포트", description: "유어팀 광고 리포트를 받으면 매일 아침 이런 화면을 봅니다, 키워드별 실제 이익 · 올릴 · 내릴 · 끌 광고 · AI 코멘트.",
    body, product: PRODUCT, head: REPORT_CSS(), scripts: js("/js/ads-chart.js", "/js/ads-report.js", "/js/ads-brief.js") }));
}

const leadData = (c, leads, weekly) => ({
  leadList: leads.map((l) => ({ id: l.id, at: l.at, type: LEAD_TYPES[l.type] || l.type, ad: l.src === "ad", kw: l.kw, q: l.q, outcome: l.outcome, won: l.won })),
  leadTracking: !!c.track_key, weekly });
export const isOperator = (ctx) => !!(ctx.user && ctx.user.role === "SUPERADMIN");
function dashData(ctx, c, report, coupang, actions, months) {
  const operator = isOperator(ctx);
  const undoIds = operator ? new Set() : A.clientUndoIds(actions);   // 고객이 직접 되돌릴 수 있는 것 (자동 운영이 바꾼 것 중 일부)
  const list = A.actionsWithEffect(actions, report, coupang).map((a, i) => ({ ...a, clientUndo: undoIds.has(Number(a.id)),
    canDelete: Number(actions[i].applied) !== 1 && (operator || A.canClientDelete(actions[i])) }));
  return { name: c.name, report, coupang, actions: list, saved: A.totalSaved(list), appliedSaved: A.totalSaved(list.filter((a) => a.applied && !a.undoneAt)), months, actionKinds: A.ACTIONS,
    csrf: ctx.csrf || "", operator, base: `/ads/r/${c.token}`, firstVisit: !operator && Number(c.view_count || 0) < 3, canAsk: askEnabled(ctx.env), askMax: ASK_MAX_CHARS,
    settings: { margin: c.margin, marginConfirmed: !!c.margin_confirmed, autopilot: !!c.autopilot, noMail: !String(c.email || "").trim(), organic: c.organic, minClicks: c.min_clicks,
      marginUnknown: !!c.margin_unknown && !c.margin_confirmed, baseline: A.baselineRoasOf(c) > 0 ? A.parseBaseline(c.baseline) : null },
    // 승인형 적용, 로그인한 운영사이고 네이버 광고 API 열쇠가 있을 때만 단추가 생긴다
    apply: operator && (naverAdsReady(ctx.env) || !!c.naver_creds) ? `/super/ads/client/${c.customer_id}/apply` : "" };
}

// ---------- 조치함 (추천 실행 기록) ----------
// 고객은 링크(토큰)로, 운영사는 로그인한 채로 같은 대시보드에서 표시한다. 둘 다 CSRF 토큰을 실은 폼 전송이고,
// 다른 사이트에서 보낸 요청(Origin 불일치)은 막는다. 고객 쪽은 하루 표시 수에 상한을 둔다.
function sameOrigin(ctx) {
  const o = ctx.request && ctx.request.headers.get("origin");
  const site = ctx.request && ctx.request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  // 브라우저가 '같은 사이트에서 보냄'(same-origin)이라고 붙이면 그걸 믿음, 다른 사이트의 페이지는 이 값을 바꿀 수 없음.
  // ads.ur-team.com 은 회사 사이트를 거쳐 이 서비스로 와, 여기서 보는 주소(workers.dev)와 브라우저의 origin 이 달라
  // 설정 저장이 '다른 사이트에서 보낸 요청'으로 거절되던 것을 고침
  if (site === "same-origin") return true;
  return !o || o === ctx.url.origin || /^https:\/\/ads\.ur-team\.com$/i.test(o);
}
// 메일 · 고객 링크에 넣을 공개 주소
export async function publicOrigin(ctx) {
  const origin = (ctx.url && ctx.url.origin) || ORIGIN || "";
  return /\.workers\.dev$/i.test((ctx.url && ctx.url.hostname) || "") ? (await D.getSetting(ctx.db, "ads_public_origin").catch(() => "")) || origin : origin;
}
export async function clientFromToken(ctx) {
  if (offSite(ctx)) return null;
  const t = String((ctx.params && ctx.params.token) || "");
  return A.TOKEN_RE.test(t) ? A.getClientByToken(ctx.db, t) : null;
}
const NOSTORE = { "cache-control": "no-store" };
// ---------- 고객이 직접 하는 설정 (자기 링크로) ----------
// 마진은 사장님이 가장 정확히 압니다, 판단 정확도를 좌우하는 숫자. 네이버 키는 저장 전에 네이버에 실제로 확인.
export const CLIENT_SETUP_PER_DAY = 10;
// 메일의 '그만 받기': 여는 것만으로는 꺼지지 않는다 (메일 보안 프로그램이 링크를 미리 열어 봄). 단추를 눌러야 꺼짐
// 리포트 링크로 열면 clientFromToken, 확인 메일에서 열면 그만 받기 전용 열쇠(keyed: 리포트로 가는 길을 보여 주지 않음)
async function mailStopClient(ctx) {
  const key = ctx.params && ctx.params.key;
  const c = key ? (offSite(ctx) ? null : await A.getClientByMailKey(ctx.db, key)) : await clientFromToken(ctx);
  return { c, keyed: !!key, self: key ? `/ads/mail/${key}` : c ? `/ads/r/${c.token}/mail` : "" };
}
export async function adsMailStopPage(ctx) {
  const { c, keyed, self } = await mailStopClient(ctx);
  if (!c) return notFoundResponse(ctx);
  const base = `/ads/r/${c.token}`, q = ctx.query, list = A.mailList(c), leads = !!Number(c.lead_alert), on = list.length && (c.enabled || leads);
  const opt = (name, type, value, checked, t, d = "") => `<label class="ads-agree"><input type="${type}" name="${name}" value="${esc(value)}"${checked ? " checked" : ""} /> <span><b>${t}</b>${d ? `<span class="ads-field-h">${d}</span>` : ""}</span></label>`;
  const body = `<div class="ads ads-app"><div class="container ads-narrow">${flash(q.get("msg") || "", q.get("err") ? "err" : "ok")}
    <section class="ads-panel"><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">${on ? "메일을 그만 받으시겠어요?" : "지금은 메일을 보내지 않습니다"}</h1>
      ${on ? `<p class="ads-sub"><b>${esc(c.name)}</b> 광고 리포트를 ${esc(list.map(maskEmail).join(", "))} 로 ${c.enabled ? "보내고 있습니다" : "문의 알림을 보내고 있습니다"}. 메일을 멈춰도 광고와 자동 운영은 그대로이고 리포트 화면도 매일 새 숫자로 바뀝니다. 다만 AI 가 쓰는 설명 글은 아침 메일을 받는 동안에만 새로 씁니다.</p>
      <form method="post" action="${self}" class="ads-setform"><input type="hidden" name="_csrf" value="${esc(ctx.csrf || "")}" />
        ${list.length > 1 ? `<div class="ads-setsec"><h2 class="ads-h3">어느 주소로 그만 받을까요?</h2>${list.map((e, i) => opt("who", "radio", `${i}:${maskEmail(e)}`, i === 0, esc(maskEmail(e)))).join("")}${opt("who", "radio", "all", false, "모두 그만 받기")}</div>` : ""}
        <div class="ads-setsec">${leads ? opt("leads", "checkbox", "1", true, "새 문의 알림 메일도 그만 받기", list.length > 1 ? "'모두 그만 받기'를 고르셨을 때만 적용됩니다." : "광고로 새 문의가 왔을 때 바로 알려 드리는 메일입니다.") : ""}
        ${list.length > 1 ? "" : opt("wrong", "checkbox", "1", false, "제 메일이 아니에요 (잘못 온 메일)", "저는 이 가게와 관계가 없습니다. 담당자가 주소를 바로잡을 때까지 어떤 메일도 보내지 않습니다.")}</div>
        <div class="ads-actions"><button class="btn btn-primary">그만 받기</button>${keyed ? "" : `<a class="btn btn-ghost" href="${base}">계속 받기</a>`}</div></form>`
      : `<p class="ads-sub">${A.mailStopOf(c) === "client" ? "마음이 바뀌시면 리포트의 설정 화면에서 언제든 다시 받으실 수 있습니다." : "메일을 받으시려면 담당자에게 말씀해 주세요."}</p>
        ${keyed || A.mailStopOf(c) === "wrong" ? "" : `<p><a class="btn btn-ghost" href="${base}/setup#mail">설정 화면으로</a></p>`}`}</section></div></div>`;
  return html(layout({ title: "메일 그만 받기", body, product: PRODUCT, noIndex: true, head: CSS() + PRIVATE_HEAD, csrf: ctx.csrf }), 200, PRIVATE_HEADERS);
}
export async function adsMailStop(ctx) {
  const { c, self } = await mailStopClient(ctx);
  if (!c) return notFoundResponse(ctx);
  const to = self, f = ctx.form;
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  const list = A.mailList(c), who = String(f.get("who") || "");
  if (!list.length || !(c.enabled || Number(c.lead_alert))) return back(to, "이미 메일을 보내지 않고 있습니다.");
  let one = "";
  if (list.length > 1 && who !== "all") {
    const i = Number(who.split(":")[0]);
    one = list[i] && who === `${i}:${maskEmail(list[i])}` ? list[i] : "";
    if (!one) return back(to, "그만 받을 주소를 골라 주세요.", true);
  }
  const wrong = list.length === 1 && f.get("wrong") === "1";
  const r = await A.stopMail(ctx.db, c, { one, wrong, leads: f.get("leads") === "1" });
  if (r.error) return back(to, r.error, true);
  const op = isOperator(ctx);
  await D.logAudit(ctx.db, { associationId: null, userId: op ? ctx.user.id : null, actorName: op ? `운영사(${ctx.user.name || ""}) · 고객 링크 화면` : "고객(링크)", action: "광고메일그만받기",
    detail: `고객번호 ${c.customer_id} · ${one ? maskEmail(one) + " 한 곳" : wrong ? "잘못 온 메일" : "모두"}` }).catch(() => {});
  return back(to, one ? `${maskEmail(one)} 로는 이제 메일을 보내지 않습니다.` : "이제 메일을 보내지 않습니다." + (!wrong && Number(c.lead_alert) && f.get("leads") !== "1" ? " 새 문의 알림 메일은 그대로 갑니다." : ""));
}
export async function adsSetupPage(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return notFoundResponse(ctx);
  const q = ctx.query;
  const base = `/ads/r/${c.token}`;
  const mailTo = String(c.email || "").split(/[;,]/).map((e) => maskEmail(e.trim())).filter(Boolean).join(", ");
  const field = (title, input, hint = "") => `<label class="ads-field"><span class="ads-field-k">${title}</span>${input}${hint ? `<span class="ads-field-h">${hint}</span>` : ""}</label>`;
  const body = `<div class="ads ads-app"><div class="container ads-narrow">
    ${flash(q.get("msg") || "", q.get("err") ? "err" : "ok")}
    <section class="ads-panel"><p class="ads-eyebrow">유어팀 광고 리포트 · 설정</p><h1 class="ads-h2">${esc(c.name)} 님</h1>
      <p class="ads-sub">이 값들로 매일 '실제로 남는 돈'을 계산하고, 켜 두시면 마케터처럼 매일 광고를 운영합니다.</p>
      ${(() => { const t = A.clientTodo(c), n = [t.includes("margin") ? "순마진율(모르면 '몰라요' 체크)" : "", t.includes("key") ? "네이버 광고 키" : "", t.includes("mail") ? '<a href="#mail">아침 메일 받을 주소</a>' : ""].filter(Boolean);
        return n.length ? `<p class="flash flash-ok ads-first-hint"><b>${["", "한 가지만", "두 가지만", "세 가지만"][n.length]} 넣으세요:</b> ${n.join(", ")}. 나머지는 안전한 기본값이라 그대로 저장하셔도 됩니다.</p>` : ""; })()}
      <form method="post" action="${base}/setup" class="ads-setform">
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf || "")}" />${ctx.query && ctx.query.get("from") === "mail" ? `<input type="hidden" name="from" value="mail" />` : ""}
        <div class="ads-setsec"><h2 class="ads-h3">계산 기준</h2>
          ${field("순마진율 (%)", `<input type="number" name="margin" min="1" max="90" step="0.5" value="${esc(c.margin)}" required inputmode="decimal" />`,
            "판매가에서 원가 · 수수료 · 배송비를 빼고 남는 비율. 예) 1만 원에 팔아 2,500원 남으면 25")}
          <label class="ads-agree"><input type="checkbox" name="margin_unknown" value="1"${c.margin_unknown && !c.margin_confirmed ? " checked" : ""} />
            <span><b>마진율을 몰라요, 지금까지의 광고 성과보다 좋게</b><span class="ads-field-h">서비스 시작 전 광고 성과(광고비 1원당 매출 · 전환 1건당 비용)를 기준선으로 잡고, 그보다 효율이 좋은 키워드는 키우고 나쁜 키워드는 줄입니다. 조금이라도 팔리는 키워드는 끄지 않습니다. 마진율을 알게 되면 체크를 풀고 넣어 주세요, 실제로 남는 돈까지 계산합니다.${A.parseBaseline(c.baseline) ? ` <b>지금 기준선: 실제 ROAS ${esc(A.parseBaseline(c.baseline).roas)}%</b>` : ""}</span></span></label>
          ${field("목표", `<select name="goal"><option value="profit"${c.goal === "growth" ? "" : " selected"}>이익 최대, 남는 돈을 가장 크게</option>
            <option value="growth"${c.goal === "growth" ? " selected" : ""}>매출 성장, 손해 보지 않는 선까지 판매량을 키움</option></select>`)}</div>
        <div class="ads-setsec"><h2 class="ads-h3">네이버 광고 API 키 ${c.naver_creds ? '<span class="ads-tag is-new">저장됨</span>' : '<span class="ads-tag">아직 없음</span>'}</h2>
          <ol class="ads-field-h ads-steps-sm"><li>네이버 광고(searchad.naver.com)에 로그인합니다.</li>
            <li>오른쪽 위 계정 목록에서 <b>우리 가게 광고 계정</b>을 고릅니다.</li>
            <li>왼쪽 <b>도구 → SA API 사용 관리</b>에서 액세스라이선스 · 비밀키를 복사해 아래 두 칸에 붙여넣습니다. (처음이면 'API 사용 신청'부터)</li></ol>
          <p class="ads-field-h">저장할 때 네이버에 맞는지 확인하고, 잠가 두며 다시 보여 주지 않습니다.${c.naver_creds ? " 바꿀 때만 다시 넣으세요." : " 저장하면 5~15분 안에 첫 리포트가 만들어집니다."}</p>
          <div class="ads-setgrid">
            ${field("액세스라이선스", '<input type="password" name="naver_api_key" autocomplete="new-password" data-lpignore="true" data-1p-ignore />')}
            ${field("비밀키", '<input type="password" name="naver_secret" autocomplete="new-password" data-lpignore="true" data-1p-ignore />')}</div></div>
        <div class="ads-setsec"><h2 class="ads-h3">광고비 안전 한도</h2>
          <p class="ads-field-h">자동 운영이 사장님 허락 없이 광고비를 크게 늘리지 않도록 정합니다. 한도를 넘게 늘리는 조치는 하지 않고 리포트에 '확인 필요'로 남깁니다. 손해 나는 광고를 줄이는 쪽은 한도 없이 바로 합니다.</p>
          <div class="ads-setgrid">
            ${field("한 주에 늘릴 수 있는 광고비 폭 (+%)", `<input type="number" name="spend_guard" min="5" max="50" step="1" value="${esc(c.spend_guard || 15)}" inputmode="numeric" />`,
              "예) 15 → 하루 광고비 10만 원이면 한 주에 하루 약 1만 5천 원까지")}
            ${field("하루 광고비 상한 (원 · 0이면 없음)", `<input type="number" name="max_daily_cost" min="0" step="1000" value="${esc(c.max_daily_cost || 0)}" inputmode="numeric" />`,
              "부가세 포함. 이 금액을 넘게 하는 조치(입찰가 · 예산 올림)는 자동으로 하지 않습니다")}</div></div>
        <div class="ads-setsec" id="mode"><h2 class="ads-h3">운영 방식</h2>
          <p class="ads-field-h">사내에 마케터가 없으면 '기본 자동' 이상을 권합니다. 어느 쪽이든 위 광고비 한도 안에서만 움직이고, 모든 조치는 리포트의 조치 기록에 남고, 되돌리고 싶으면 거기서 '되돌리기'를 누르시거나 담당자에게 말씀하시면 됩니다.
            처음 1주(매출 추적이 없으면 2주)는 손해 나는 광고를 줄이는 일만 하고(광고비를 늘리는 조치는 그 뒤부터), 설날 · 추석 앞뒤와 업체명 키워드는 건드리지 않습니다.</p>
          ${[["report", "보고만 받기", "매일 리포트와 '지금 할 일'만 받고, 바꾸는 건 직접 합니다."],
            ["basic", "기본 자동", "입찰가 조정(키워드 · 쇼핑 상품마다 주 1회, ±30% 안) · 손해만 나는 키워드 끄기 · 제외 키워드 · 진 광고 문구 끄기를 매일 알아서 하고, 역효과가 나면 스스로 되돌립니다."],
            ["full", "전부 자동", "기본 자동에 더해 새 광고 문구 · 새 키워드 시험 등록(3주 뒤 안 되면 끔) · 홍보문구 등록 · 잘 되는 캠페인 예산 올림 · 손해 캠페인 예산 줄임까지."]]
            .map(([v, t, d]) => `<label class="ads-agree"><input type="radio" name="auto_level" value="${v}"${(c.autopilot ? (c.autopilot_plus ? "full" : "basic") : "report") === v ? " checked" : ""} />
            <span><b>${t}</b><span class="ads-field-h">${d}</span></span></label>`).join("")}</div>
        <div class="ads-setsec" id="mail"><h2 class="ads-h3">아침 메일 ${!mailTo ? '<span class="ads-tag">아직 없음</span>' : c.enabled ? '<span class="ads-tag is-new">받는 중</span>' : '<span class="ads-tag">꺼짐</span>'}</h2>
          ${mailTo ? `<p class="ads-field-h">받는 주소: <b>${esc(mailTo)}</b>. ${c.enabled ? "주소를 바꾸시려면" : A.mailStopOf(c) === "client" ? "메일을 그만 받기로 하셨습니다. 다른 주소로 받으시려면" : "지금은 메일을 보내지 않습니다. 받으시려면"} 담당자에게 말씀해 주세요. (이 링크를 가진 다른 사람이 바꾸지 못하게 여기서는 바꿀 수 없습니다)</p>
            ${c.enabled ? `<p><a class="btn btn-ghost btn-sm" href="${base}/mail">메일 그만 받기</a></p>`
              : A.mailStopOf(c) === "client" ? '<label class="ads-agree"><input type="checkbox" name="mail_on" value="1" /> <span><b>아침 메일 다시 받기</b><span class="ads-field-h">체크하고 저장하시면 위 주소로 다시 보내 드립니다.</span></span></label>' : ""}`
            : field("받을 메일 주소 (선택)", '<input type="email" name="mail_to" maxlength="120" autocomplete="email" inputmode="email" placeholder="ceo@example.com" />',
              "적으시면 아침마다 성과와 할 일을 메일로 보내 드립니다. 비워 두면 메일은 가지 않고 이 링크에서만 보실 수 있습니다. 저장한 뒤에는 담당자를 통해서만 바꿀 수 있으니 주소를 한 번 더 확인해 주세요.")}</div>
        <div class="ads-actions"><button class="btn btn-primary">저장</button><a class="btn btn-ghost" href="${base}">리포트로 돌아가기</a></div>
      </form></section>
    ${await trackSection(ctx, c, base)}</div></div>`;
  return html(layout({ title: `${c.name} 광고 설정`, description: "광고 리포트를 시작하는 데 필요한 것만 넣는 화면입니다. 5분이면 됩니다.", body, product: PRODUCT, noIndex: true, head: CSS() + PRIVATE_HEAD, csrf: ctx.csrf,
    scripts: js("/js/ads-console.js") }), 200, PRIVATE_HEADERS);
}
// 고객 설정 화면의 '문의 추적' 칸, 사장님이 코드를 직접 받아 홈페이지에 붙이고, 문의 1건 가치 · 새 문의 메일을 정함
async function trackSection(ctx, c, base) {
  const st = trackStatus(c);
  const tOrigin = await trackOrigin(ctx.db, (ctx.url && ctx.url.origin) || "");
  const code = c.track_key ? `<script src="${tOrigin}/ct/${c.track_key}.js" async></script>` : "";
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf || "")}" />`;
  const field = (title, input, hint = "") => `<label class="ads-field"><span class="ads-field-k">${title}</span>${input}${hint ? `<span class="ads-field-h">${hint}</span>` : ""}</label>`;
  return `<section class="ads-panel" id="track"><p class="ads-eyebrow">문의 추적</p>
    <h2 class="ads-h2">광고로 온 손님의 전화 · 카톡 · 신청을 셉니다 <span class="ads-tag${st.key === "ok" ? " is-new" : ""}">${esc(st.label)}</span></h2>
    <p class="ads-sub">홈페이지에 코드 한 줄을 붙이면, 네이버 광고로 들어온 손님이 전화번호 · 카카오톡 · 톡톡 · 예약 버튼을 누르거나 상담 신청서를 냈는지 키워드별로 셉니다.
      그러면 '문의가 나는 키워드'에 광고비를 더 쓰도록 판단합니다. 이름 · 전화번호 같은 개인정보는 받지 않습니다. <a href="/ads/guide/tracking#ours" target="_blank" rel="noopener">설치 안내 ↗</a></p>
    ${A.clientPlatform(c) ? `<p class="flash flash-ok"><b>지금 광고는 네이버 ${esc(A.clientPlatform(c))}로 바로 연결됩니다.</b> 거기에는 코드를 붙일 수 없습니다. 홈페이지가 따로 있고 광고를 그쪽으로 보내실 때만 쓰세요. <a href="/ads/guide/tracking#local" target="_blank" rel="noopener">전화 · 예약을 세는 방법 ↗</a></p>` : ""}
    ${code ? `<div class="ads-setsec"><h3 class="ads-h3">① 이 한 줄을 홈페이지 모든 화면의 &lt;head&gt; 안에 붙여 주세요</h3>
      <pre class="code-block" data-select-all>${esc(code)}</pre>
      <p><button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(code)}">코드 복사</button></p>
      <h3 class="ads-h3">② 네이버 광고에서 '자동 추적 URL 파라미터'를 켜 주세요</h3>
      <p class="ads-field-h">어느 키워드로 온 손님인지 알려면 필요합니다 (네이버 광고 → 도구 · 계정 설정 쪽 메뉴). 어려우면 담당자에게 말씀해 주세요.</p></div>
    <form method="post" action="${base}/track" class="ads-setform">${csrf}
      <div class="ads-setsec"><div class="ads-setgrid">
        ${field("문의 1건 가치 (원)", `<input type="number" name="lead_value" min="0" step="1000" value="${esc(c.lead_value || 0)}" inputmode="numeric" />`, "문의 1건이 평균 벌어 주는 매출. 모르면 0, 계약 기록이 쌓이면 자동으로 계산합니다")}
        ${field("완료 페이지 주소 (선택)", `<input type="text" name="done" maxlength="400" value="${esc(cleanDone(c.track_done).join(", "))}" placeholder="/thanks, /order/complete" />`, "신청 완료 · 주문 완료 화면 주소. 쉼표로 여러 개")}</div>
        <label class="ads-agree"><input type="checkbox" name="lead_alert" value="1"${c.lead_alert ? " checked" : ""} />
          <span><b>광고로 새 문의가 오면 메일로 알려 주세요</b><span class="ads-field-h">리포트를 받는 메일로 10분 안에 보냅니다 · 하루 30통까지. 빨리 연락할수록 계약으로 이어지기 쉽습니다.</span></span></label></div>
      <div class="ads-actions"><button class="btn btn-primary">문의 추적 저장</button></div></form>`
    : `<form method="post" action="${base}/track" class="ads-actions">${csrf}<input type="hidden" name="op" value="create" />
      <button class="btn btn-primary">추적 코드 받기</button></form>`}
  </section>`;
}
export async function adsClientTrack(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return notFoundResponse(ctx);
  const to = `/ads/r/${c.token}/setup#track`;
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  if (!isOperator(ctx) && !(await A.takeQuota(ctx.db, `setup:${c.customer_id}`, CLIENT_SETUP_PER_DAY)))
    return back(to, "오늘은 설정을 너무 많이 바꿨습니다. 내일 다시 해 주세요.", true);
  const f = ctx.form;
  if (f.get("op") === "create") {
    if (!c.track_key) {
      const { newTrackKey } = await import("./adsTrack.js");
      await D.run(ctx.db, "UPDATE ads_clients SET track_key=? WHERE customer_id=? AND track_key=''", newTrackKey(), c.customer_id);
      await D.logAudit(ctx.db, { associationId: null, userId: null, actorName: "고객(링크)", action: "문의추적시작", detail: `고객번호 ${c.customer_id}` }).catch(() => {});
    }
    return back(to, "추적 코드를 만들었습니다. 아래 코드 한 줄을 홈페이지에 붙여 주세요.");
  }
  if (!c.track_key) return back(to, "먼저 '추적 코드 받기'를 눌러 주세요.", true);
  const leadValue = Math.max(0, Math.min(100_000_000, Math.round(Number(String(f.get("lead_value") ?? "").replace(/[^\d.]/g, "")) || 0)));
  // 문의 1건 가치가 바뀌면 판단이 '이익 기준'으로 바뀜, 오타 하나로 자동 운영이 키워드를 끄지 않게, 운영사가 확인할 때까지 자동 운영을 쉼
  const changed = !isOperator(ctx) && leadValue !== (Number(c.lead_value) || 0);
  await D.run(ctx.db, `UPDATE ads_clients SET lead_value=?, track_done=?, lead_alert=?${changed ? ", margin_confirmed=0" : ""} WHERE customer_id=?`,
    leadValue, cleanDone(f.get("done")).join("\n"), f.get("lead_alert") === "1" ? 1 : 0, c.customer_id);
  return back(to, "문의 추적 설정을 저장했습니다." + (changed ? " 문의 1건 가치가 바뀌어 담당자가 확인할 때까지 자동 운영은 쉽니다." : ""));
}

// 아침 메일의 '자동 운영 켜기' 링크(/setup?from=mail#mode)로 와서 켠 기록, 운영사 콘솔에서 최근 30일 수로 봄
const MAIL_AUTO_ON = "자동운영켬_아침메일";
const mailAutoOnCount = (db) => D.first(db, "SELECT COUNT(*) AS n FROM audit_log WHERE action=? AND created_at >= datetime('now','-30 days')", MAIL_AUTO_ON)
  .then((r) => (r && r.n) || 0).catch(() => 0);

// 고객이 자동 운영을 켠 순간의 안내. 켜도 바로 돌지 않는 경우(키 없음 · 관리 꺼짐 · 전체 멈춤)를 '내일부터 합니다'라고 하지 않게,
// 실제로 도는 조건(ads.js autopilotRunInner)과 같은 것을 봄. 고객 단추로 못 되돌리는 조치도 있어(clientUndoable) '담당자에게'를 함께 적음
async function autoOnNote(ctx, c, hasKey = false) {
  if (!A.isManaged(c)) return "자동 운영을 켰습니다. 다만 이 계정은 아직 AI 관리가 꺼져 있어 시작하지 않습니다. 담당자에게 말씀해 주세요.";
  if (!hasKey && !c.naver_creds && !naverAdsReady(ctx.env))
    return "자동 운영을 켰습니다. 다만 네이버 광고 키가 아직 없어 시작하지 못합니다. 설정 화면의 '네이버 광고 API 키' 칸을 채우면 그다음 아침부터 시작합니다.";
  if ((await D.getSetting(ctx.db, A.AUTOPILOT_PAUSE_KEY)) === "1")
    return "자동 운영을 켰습니다. 다만 지금은 운영사가 모든 고객의 자동 운영을 잠시 멈춰 둔 상태라, 다시 열리면 시작합니다.";
  return "자동 운영을 켰습니다. 다음 아침 분석부터 시작하고, 처음 1주(매출 추적이 없으면 2주)는 손해 나는 광고를 줄이는 일만 합니다. 바꾼 것은 모두 리포트의 조치 기록에 남고, 되돌리고 싶으면 거기서 '되돌리기'를 누르시거나 담당자에게 말씀하시면 됩니다.";
}

export async function adsSetupSave(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return notFoundResponse(ctx);
  const to = `/ads/r/${c.token}/setup`;
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  if (!isOperator(ctx) && !(await A.takeQuota(ctx.db, `setup:${c.customer_id}`, CLIENT_SETUP_PER_DAY)))
    return back(to, "오늘은 설정을 너무 많이 바꿨습니다. 내일 다시 해 주세요.", true);
  const f = ctx.form;
  const margin = Number(f.get("margin"));
  if (!(margin >= 1 && margin <= 90)) return back(to, "순마진율은 1~90 사이 숫자로 넣어 주세요.", true);
  const goal = f.get("goal") === "growth" ? "growth" : "profit";
  // 받을 메일은 비어 있을 때만 고객이 적을 수 있음: 링크를 가진 누군가가 다른 주소로 돌려놓지 못하게
  const mailTo = String(c.email || "").trim() ? "" : String(f.get("mail_to") || "").trim().toLowerCase();
  if (mailTo && (mailTo.length > 120 || /[,;<>"]/.test(mailTo) || !EMAIL_RE.test(mailTo))) return back(to, "받을 메일 주소를 다시 확인해 주세요. 한 곳만 적을 수 있습니다.", true);
  const nk = String(f.get("naver_api_key") || "").trim(), ns = String(f.get("naver_secret") || "").trim();
  let sealed = null;
  if (nk || ns) {
    if (!/^[\w+/=-]{8,300}$/.test(nk) || !/^[\w+/=-]{8,300}$/.test(ns)) return back(to, "네이버 키는 액세스라이선스와 비밀키 두 칸을 모두, 공백 없이 넣어 주세요.", true);
    // 저장 전에 그 키로 이 광고 계정을 실제로 읽어 봄 (틀린 키를 저장해 두고 다음 날 아침에 알게 되지 않게)
    const t = await naverCall(ctx.env, c.customer_id, "GET", "/ncc/campaigns", { creds: { apiKey: nk, secret: ns } });
    if (!t.ok) return back(to, A.keyRejectMsg(t), true);
    sealed = await sealCreds(ctx.env, { apiKey: nk, secret: ns }, c.customer_id);
  }
  // 운영 방식: 보고만 · 기본 자동 · 전부 자동 (예전 체크박스 autopilot=1 도 '기본 자동'으로 받음)
  const level = ["report", "basic", "full"].includes(f.get("auto_level")) ? f.get("auto_level") : f.get("autopilot") === "1" ? "basic" : "report";
  const autopilot = level !== "report";
  const sg = Number(f.get("spend_guard"));
  const guardPct = Number.isFinite(sg) && sg > 0 ? Math.round(Math.min(50, Math.max(5, sg))) : (Number(c.spend_guard) || 15);
  const mdc = Number(f.get("max_daily_cost"));
  const maxDaily = Number.isFinite(mdc) && mdc > 0 ? Math.round(Math.min(1e9, mdc) / 1000) * 1000 : 0;
  // 고객이 자기 링크에서 마진을 넣고 저장 = 마진 확인 (자동 운영의 전제).
  // 운영사가 이 화면으로 저장하면 '고객 동의 · 고객 확인'으로 남기지 않음, 자동 운영 동의는 지금 값 그대로,
  // 마진 확인은 숫자가 그대로이고 이미 확인된 경우만 유지 (고객 대신 동의를 만들어 내지 않게)
  const op = isOperator(ctx);
  const autopilotV = op ? !!c.autopilot : autopilot;
  const plusV = op ? !!c.autopilot_plus : level === "full";
  // 자동 운영을 '꺼짐 → 켬'으로 바꾼 날을 기록 (2주 '손해 줄이기만' 기간의 시작) · 끄면 지움
  const onAt = autopilotV ? (c.autopilot ? (c.autopilot_on_at || A.kstToday()) : A.kstToday()) : "";
  // '마진율을 몰라요'를 고르면 마진 확인은 풀고 기준선(시작 전 성과)으로 판단
  const unknown = f.get("margin_unknown") === "1";
  const confirmed = unknown ? 0 : op ? (Number(c.margin) === margin && c.margin_confirmed ? 1 : 0) : 1;
  await D.run(ctx.db, `UPDATE ads_clients SET margin=?, margin_confirmed=?, margin_unknown=?, goal=?, autopilot=?, autopilot_plus=?, autopilot_on_at=?, spend_guard=?, max_daily_cost=?${sealed ? ", naver_creds=?" : ""} WHERE customer_id=?`,
    ...[margin, confirmed, unknown ? 1 : 0, goal, autopilotV ? 1 : 0, plusV ? 1 : 0, onAt, guardPct, maxDaily, ...(sealed ? [sealed] : []), c.customer_id]);
  if (unknown) await A.ensureBaseline(ctx.db, c.customer_id);
  let mailSet = false, sent = {};
  if (mailTo) {
    await D.run(ctx.db, "UPDATE ads_clients SET email=?, enabled=1 WHERE customer_id=? AND TRIM(email)=''", mailTo, c.customer_id);
    mailSet = (await A.getClient(ctx.db, c.customer_id)).email === mailTo;
    if (mailSet) {
      sent = await A.sendMailConfirm(ctx.env, ctx.db, c, mailTo, await publicOrigin(ctx)).catch(() => ({ error: "send" }));
      if (sent.error) await D.logAudit(ctx.db, { associationId: null, userId: null, actorName: "시스템", action: "광고확인메일실패", detail: `고객번호 ${c.customer_id} · ${maskEmail(mailTo)}` }).catch(() => {});
    }
  } else if (f.get("mail_on") === "1" && A.mailStopOf(c) === "client" && A.mailList(c).length) {   // 스스로 끈 고객만 다시 켤 수 있음
    await D.run(ctx.db, "UPDATE ads_clients SET enabled=1, mail_stop='' WHERE customer_id=? AND enabled=0 AND mail_stop LIKE 'client:%'", c.customer_id);
    mailSet = true;
  }
  const mailShown = mailTo ? maskEmail(mailTo) : A.mailList(c).map(maskEmail).join(", ");
  const mailNote = mailSet ? ` 아침 메일은 ${mailShown} 로 ${A.isManaged(c) ? "다음 아침 분석부터 보내 드립니다." : "담당자가 AI 관리를 켜면 보내 드립니다."}${sent.sent || sent.queued ? (sent.sent ? " 방금 확인 메일을 보냈으니" : " 확인 메일이 10분 안에 가니") + " 왔는지 봐 주세요. 안 보이면 스팸함을 보시고, 거기도 없으면 담당자에게 말씀해 주세요."
    : sent.error ? " 다만 방금 확인 메일을 보내지 못했습니다. 주소가 맞는지 담당자에게 확인해 주세요." : ""}` : "";
  await D.logAudit(ctx.db, { associationId: null, userId: op && ctx.user ? ctx.user.id : null,
    actorName: op ? `운영사(${(ctx.user && ctx.user.name) || ""}) · 고객 링크 화면` : "고객(링크)", action: "광고설정고객변경",
    detail: `고객번호 ${c.customer_id} · 마진 ${unknown ? "모름(이전 성과 기준)" : margin} · 목표 ${goal} · 운영 방식 ${op ? "(운영사 화면, 그대로)" : { report: "보고만", basic: "기본 자동", full: "전부 자동" }[level]} · 광고비 증가 한도 +${guardPct}%${maxDaily ? ` · 하루 상한 ${maxDaily}원` : ""}${sealed ? " · 네이버 키 저장" : ""}${mailSet ? ` · 아침 메일 켬(${mailShown})` : ""}` }).catch(() => {});
  if (!op && autopilotV && !c.autopilot && f.get("from") === "mail")
    await D.logAudit(ctx.db, { associationId: null, userId: null, actorName: "고객(링크)", action: MAIL_AUTO_ON,
      detail: `고객번호 ${c.customer_id} · ${{ basic: "기본 자동", full: "전부 자동" }[level]}` }).catch(() => {});
  if (sealed) {
    // 키를 넣었으면 내일 아침까지 기다리지 않게, 이 고객만 시험 분석을 바로 (메일은 운영사에게만 · 광고는 안 바꿈)
    await A.requestRun(ctx.db, { mode: "test", only: c.customer_id, by: op ? (ctx.user && ctx.user.name) || "" : "고객(링크)" }).catch(() => {});
    try { const { kickAds } = await import("./adsKick.js"); await kickAds(ctx.env); } catch {}
  }
  // 키를 넣었으면 리포트 화면으로 보낸다: '만드는 중'이 거기 보이고, 다 되면 저절로 바뀐다
  if (sealed) return back(`/ads/r/${c.token}`, "저장했습니다. 네이버 키가 맞는지 확인하고 잠가 두었습니다. 첫 리포트를 만들기 시작했습니다." + (!op && autopilotV && !c.autopilot ? " " + (await autoOnNote(ctx, c, true)) : "") + mailNote);
  // 자동 운영을 켜거나 끈 순간에는 '그래서 이제 무엇이 일어나나'를 말해 준다 (운영사 화면은 운영 방식을 안 바꿈)
  if (!op && autopilotV && !c.autopilot)
    return back(to, (await autoOnNote(ctx, c)) + mailNote);
  if (!op && !autopilotV && c.autopilot)
    return back(to, "자동 운영을 껐습니다. 이제 광고는 바꾸지 않고, " + (c.enabled && String(c.email || "").trim() ? "리포트와 아침 메일은 그대로 갑니다." : "리포트는 그대로 나옵니다.") + mailNote);
  return back(to, "저장했습니다. 다음 리포트부터 반영됩니다." + mailNote);
}

// 리포트 화면에서 바로 마진율만 넣기, 설정 화면까지 가지 않아도 되게 (설정 화면의 다른 값은 건드리지 않음)
// 고객이 넣으면 '마진 확인'(자동 운영 · 끄기 판단의 전제). 운영사가 넣으면 확인으로 남기지 않음, 고객 대신 동의를 만들지 않게
export async function adsClientMargin(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const op = isOperator(ctx);
  if (!op && !(await A.takeQuota(ctx.db, `setup:${c.customer_id}`, CLIENT_SETUP_PER_DAY)))
    return json({ error: "오늘은 설정을 너무 많이 바꿨습니다. 내일 다시 해 주세요." }, 429, NOSTORE);
  // '마진율을 몰라요', 숫자 대신 이전 성과(기준선)로 판단
  const unknown = String(ctx.form.get("unknown") || "") === "1";
  const margin = unknown ? Number(c.margin) || 25 : Math.round(Number(String(ctx.form.get("margin") ?? "").replace(/[^\d.]/g, "")) * 10) / 10;
  if (!unknown && !(margin >= 1 && margin <= 90)) return json({ error: "순마진율은 1~90 사이 숫자로 넣어 주세요. (예: 35)" }, 400, NOSTORE);
  const confirmed = unknown ? 0 : op ? (Number(c.margin) === margin && c.margin_confirmed ? 1 : 0) : 1;
  // '자동 운영도 켜기'는 고객 본인만 (운영사가 고객 대신 동의를 만들지 않게). 끄기는 설정 화면에서
  const want = String(ctx.form.get("autopilot") || "");          // "1" = 기본 자동, "full" = 전부 자동
  const autoOn = !op && (want === "1" || want === "full") && !c.autopilot;
  const plusOn = !op && want === "full" && !c.autopilot_plus;
  await D.run(ctx.db, `UPDATE ads_clients SET margin=?, margin_confirmed=?, margin_unknown=?${autoOn ? ", autopilot=1, autopilot_on_at=?" : ""}${plusOn ? ", autopilot_plus=1" : ""} WHERE customer_id=?`,
    ...[margin, confirmed, unknown ? 1 : 0, ...(autoOn ? [A.kstToday()] : []), c.customer_id]);
  if (unknown) await A.ensureBaseline(ctx.db, c.customer_id);
  await D.logAudit(ctx.db, { associationId: null, userId: op && ctx.user ? ctx.user.id : null,
    actorName: op ? `운영사(${(ctx.user && ctx.user.name) || ""}) · 리포트 화면` : "고객(링크)", action: "광고마진입력",
    detail: `고객번호 ${c.customer_id} · 마진 ${unknown ? "모름(이전 성과 기준)" : margin}${autoOn ? " · 자동 운영 켬" : ""}` }).catch(() => {});
  // 새 마진으로 이 고객만 다시 계산 (시험 = 메일은 운영사에게만 · 광고는 안 바꿈), 내일 아침까지 옛 마진 숫자가 남지 않게
  await A.requestRun(ctx.db, { mode: "test", only: c.customer_id, by: op ? (ctx.user && ctx.user.name) || "" : "고객(링크)" }).catch(() => {});
  try { const { kickAds } = await import("./adsKick.js"); await kickAds(ctx.env); } catch {}
  return json({ ok: true, margin, unknown, confirmed: !!confirmed, turnedOn: autoOn, autoNote: autoOn ? await autoOnNote(ctx, c) : "", autopilot: autoOn || !!c.autopilot, full: plusOn || !!c.autopilot_plus }, 200, NOSTORE);
}

export async function adsMarkAction(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const operator = isOperator(ctx);
  if (!operator && (await A.countClientMarksToday(ctx.db, c.customer_id)) >= A.CLIENT_MARKS_PER_DAY)
    return json({ error: "오늘은 더 표시할 수 없습니다. 내일 다시 해 주세요." }, 429, NOSTORE);
  const f = ctx.form;
  const [report, coupang] = await Promise.all([A.getReport(ctx.db, c.customer_id), A.getCoupang(ctx.db, c.customer_id)]);
  const r = await A.markAction(ctx.db, c, { platform: f.get("platform"), itemId: f.get("item_id"), action: f.get("action"), memo: f.get("memo"),
    by: operator ? "operator" : "client" }, report, coupang);
  if (r.error) return json({ error: r.error }, 400, NOSTORE);
  return json({ ok: true, id: r.id }, 200, NOSTORE);
}
// 플레이스 · 블로그 광고 고객이 넣는 이 달 전화 · 예약 건수, 사장님(링크) · 운영사 둘 다
export async function adsClientCalls(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  if (!(await A.takeQuota(ctx.db, "calls:" + c.customer_id, 30))) return json({ error: "오늘은 더 저장할 수 없습니다. 내일 다시 해 주세요." }, 429, NOSTORE);
  const r = await A.saveCalls(ctx.db, c.customer_id, ctx.form.get("month"), ctx.form.get("n"));
  return r.error ? json({ error: r.error }, 400, NOSTORE) : json(r, 200, NOSTORE);
}
// 문의 하나에 '계약됨(금액) · 계약 안 됨' 표시, 사장님(링크) · 운영사 둘 다
export async function adsMarkLead(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  if (!(await A.takeQuota(ctx.db, "leadmark:" + c.customer_id, 300))) return json({ error: "오늘은 더 표시할 수 없습니다. 내일 다시 해 주세요." }, 429, NOSTORE);
  const r = await markLead(ctx.db, c.customer_id, ctx.params.lid, String(ctx.form.get("outcome") || ""), ctx.form.get("amount"));
  return r.error ? json({ error: r.error }, 400, NOSTORE) : json(r, 200, NOSTORE);
}
export async function adsDeleteAction(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const r = await A.deleteAction(ctx.db, c.customer_id, ctx.params.aid, { operator: isOperator(ctx) });
  return r.error ? json({ error: r.error }, 403, NOSTORE) : json({ ok: true }, 200, NOSTORE);
}

// 고객(링크)이 자동 운영이 바꾼 것을 직접 되돌림, 무엇을 되돌릴 수 있는지 · 광고비 한도는 A.clientUndo 가 봄
export async function adsClientUndo(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  if (!(await A.takeQuota(ctx.db, "clientundo:" + c.customer_id, A.CLIENT_UNDO_PER_DAY))) return json({ error: "오늘은 되돌리기를 너무 많이 했습니다. 내일 다시 하시거나 담당자에게 말씀해 주세요." }, 429, NOSTORE);
  const r = await A.clientUndo(ctx.env, ctx.db, c, ctx.params.aid);
  if (r.error) return json({ error: r.error }, 400, NOSTORE);
  const op = isOperator(ctx);
  await D.logAudit(ctx.db, { associationId: null, userId: op ? ctx.user.id : null, actorName: op ? `운영사(${ctx.user.name || ""}) · 고객 링크 화면` : "고객(링크)",
    action: "광고고객되돌림", detail: `고객번호 ${c.customer_id} · ${r.action} · ${r.name}` }).catch(() => {});
  return json({ ok: true, restDays: r.restDays }, 200, NOSTORE);
}

// ---------- 승인형 적용 (운영사) ----------
export async function adsApply(ctx) {
  const c = await A.getClient(ctx.db, ctx.params.id);
  if (!c) return json({ error: "없는 고객입니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const f = ctx.form;
  const report = await A.getReport(ctx.db, c.customer_id);
  const r = await A.applyAction(ctx.env, ctx.db, c, { itemId: f.get("item_id"), op: f.get("op"), expected: f.get("expected"), preview: f.get("preview") === "1" }, report);
  if (r.ok && f.get("preview") !== "1") await A.markVerified(ctx.db, f.get("op"), f.get("item_id"), report);
  if (r.ok && f.get("preview") !== "1")
    await D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action: "광고리포트적용", detail: `고객번호 ${c.customer_id} · ${A.APPLY_OPS[f.get("op")] || ""}` }).catch(() => {});
  return json(r, r.error ? 400 : 200, NOSTORE);
}
export async function adsApplyWeek(ctx) {
  const c = await A.getClient(ctx.db, ctx.params.id);
  if (!c) return json({ error: "없는 고객입니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const report = await A.getReport(ctx.db, c.customer_id);
  const r = await A.applyWeek(ctx.env, ctx.db, c, report);
  if (r.ok && r.applied.length)
    await D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action: "광고리포트주간적용",
      detail: `고객번호 ${c.customer_id} · 입찰가 ${r.applied.length}개` }).catch(() => {});
  return json(r, r.error ? 400 : 200, NOSTORE);
}
export async function adsUndo(ctx) {
  const c = await A.getClient(ctx.db, ctx.params.id);
  if (!c) return json({ error: "없는 고객입니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const r = await A.undoAction(ctx.env, ctx.db, c, ctx.params.aid);
  if (r.ok) await D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action: "광고리포트되돌림", detail: `고객번호 ${c.customer_id}` }).catch(() => {});
  return json(r, r.error ? 400 : 200, NOSTORE);
}

// ---------- 고객사가 직접 쿠팡 보고서를 올린다 ----------
// 운영사 콘솔과 같은 계산(ads-analyze.js)을 고객 브라우저에서 하고 결과만 보낸다. 링크(토큰)가 권한이고,
// 다른 사이트 요청 차단 · CSRF · 1MB · 하루 10번.
export const CLIENT_COUPANG_PER_DAY = 10;
export async function adsClientCoupang(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const r = A.checkCoupang(ctx.form.get("report"));
  if (r.error) return json({ error: r.error }, 400, NOSTORE);
  if (!isOperator(ctx) && !(await A.takeQuota(ctx.db, `cpup:${c.customer_id}`, CLIENT_COUPANG_PER_DAY)))
    return json({ error: "오늘은 더 올릴 수 없습니다. 내일 다시 올려 주세요." }, 429, NOSTORE);
  await A.saveCoupang(ctx.db, c.customer_id, r.value);
  return json({ ok: true }, 200, NOSTORE);
}

// ---------- AI 에게 질문 ----------
export async function adsAsk(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return json({ error: "링크가 맞지 않습니다." }, 404, NOSTORE);
  if (!askEnabled(ctx.env)) return json({ error: "지금은 질문을 받지 않습니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const q = String(ctx.form.get("question") || "").trim();
  if (!q) return json({ error: "궁금한 것을 적어 주세요." }, 400, NOSTORE);
  if (q.length > ASK_MAX_CHARS) return json({ error: `질문은 ${ASK_MAX_CHARS}자까지 됩니다.` }, 400, NOSTORE);
  if (!(await A.takeQuota(ctx.db, `ask:${c.customer_id}`, ASK_PER_DAY)))
    return json({ error: `질문은 하루 ${ASK_PER_DAY}번까지 됩니다. 내일 다시 물어봐 주세요.` }, 429, NOSTORE);
  const [report, coupang, months] = await Promise.all([A.getReport(ctx.db, c.customer_id), A.getCoupang(ctx.db, c.customer_id), A.listMonths(ctx.db, c.customer_id)]);
  if (!report && !coupang) return json({ error: "아직 리포트가 없어 답할 수 없습니다." }, 400, NOSTORE);
  const monthly = months.length ? await A.getMonthly(ctx.db, c.customer_id, months[0]) : null;
  const r = await askClaude(ctx.env, q, compactContext(report, coupang, monthly));
  return json(r.error ? { error: r.error } : { answer: r.answer }, r.error ? 502 : 200, NOSTORE);
}

// ---------- 무료 진단 → 상담 신청 ----------
// 운영사 영업 파이프라인(입점 신청과 같은 applications 표 · 알림)에 넣는다, 따로 장부를 만들지 않는다.
// 동의한 경우에만, 그리고 진단 결과의 요약 숫자만 함께 간다(파일은 애초에 서버로 오지 않는다).
export async function adsLead(ctx) {
  if (offSite(ctx)) return notFoundResponse(ctx);
  const { db, env, form, ip } = ctx;
  const to = "/ads/tool#lead";
  if (!(await turnstileVerify(env, form.get("cf-turnstile-response"), ip))) return back(to, "봇 방지 확인에 실패했습니다. 다시 시도해 주세요.", true);
  if (form.get("agree") !== "1") return back(to, "개인정보 수집 · 이용에 동의해 주세요.", true);
  const name = cap(String(form.get("name") || "").trim(), 60);
  const company = cap(String(form.get("company") || "").trim(), 100);
  const phone = cap(String(form.get("phone") || "").trim(), 40);
  const email = cap(String(form.get("email") || "").toLowerCase().trim(), 120);
  if (!name || !company) return back(to, "이름과 업체명을 적어 주세요.", true);
  if (!D.isValidPhone(phone) && !EMAIL_RE.test(email)) return back(to, "연락받을 휴대폰 번호나 메일 주소를 적어 주세요.", true);
  if (!(await A.takeQuota(db, `lead:${String(ip).slice(0, 60)}`, 5))) return back(to, "신청이 너무 많습니다. 잠시 뒤 다시 해 주세요.", true);
  const num = (k) => { const n = Number(form.get(k)); return form.get(k) !== null && form.get(k) !== "" && Number.isFinite(n) ? Math.round(n) : null; };
  const pf = form.get("d_platform") === "naver" ? "네이버" : form.get("d_platform") === "coupang" ? "쿠팡" : "";
  const lines = ["[광고 실마진 무료 진단에서 온 상담 신청]"];
  if (pf && num("d_cost") != null) {
    lines.push(`매체 ${pf} · 광고비 ${num("d_cost").toLocaleString("ko-KR")}원 · 표시 매출 ${(num("d_reported") || 0).toLocaleString("ko-KR")}원`);
    lines.push(`허수 ${num("d_fake") || 0}% · 실제 이익 ${(num("d_profit") || 0).toLocaleString("ko-KR")}원 · 손해 중인 광고비 ${(num("d_loss") || 0).toLocaleString("ko-KR")}원`);
  }
  const memo = cap(String(form.get("message") || "").trim(), 1000);
  if (memo) lines.push(`남긴 말: ${memo}`);
  const app = await D.createApplication(db, { assocName: company, contactName: name, contactEmail: EMAIL_RE.test(email) ? email : "", contactPhone: D.isValidPhone(phone) ? phone : "", message: lines.join("\n") });
  await D.run(db, "UPDATE applications SET source='ads' WHERE id=?", app.id);
  await D.createNotification(db, { associationId: null, kind: "application", message: `광고 진단 상담 신청: ${company}`, link: "/super#s-sales" });
  return back(to, "상담 신청이 접수되었습니다. 곧 연락드리겠습니다.");
}

// ======================= 월말 결산 보고서 (/ads/r/:token/m/:ym) =======================
// 인쇄(→ PDF)에 맞춘 A4 화면. 그래프는 서버가 SVG 로 그려 넣는다(인쇄에 스크립트가 필요 없게).
export function svgDaily(rows, eff) {
  if (!rows.length) return "";
  const W = 680, H = 200, L = 50, R = 8, T = 10, B = 24, pw = W - L - R, ph = H - T - B;
  const vals = rows.flatMap((r) => (eff ? [r.cost] : [r.cost, r.profit]));
  let lo = Math.min(0, ...vals), hi = Math.max(1, ...vals);
  const y = (v) => T + ph - ((v - lo) / (hi - lo || 1)) * ph, band = pw / rows.length, x = (i) => L + band * i + band / 2;
  const short = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000) / 10}만` : String(Math.round(v)));
  const out = [];
  // 눈금은 보기 좋은 값으로 (예: 5025 → 5천, 1.9만 → 2만), 칸 안에 들어오는 1 · 2 · 5 단위
  const step = (() => { const raw = (hi - lo) / 4 || 1, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= raw * 0.6) || raw; })();
  const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(v);
  const shortK = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000) / 10}만` : Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}천` : String(Math.round(v)));
  for (const t of (ticks.length >= 2 && ticks.length <= 6 ? ticks : [lo, (lo + hi) / 2, hi])) out.push(`<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="#e3e8e4"/><text x="${L - 4}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${esc(shortK(t))}</text>`);
  out.push(`<line x1="${L}" x2="${W - R}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="#9aa39c"/>`);
  const every = Math.max(1, Math.ceil(rows.length / 10));
  rows.forEach((r, i) => {
    const y0 = y(0), y1 = y(r.cost), bw = Math.max(2, band * 0.6);
    out.push(`<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y1 - y0)).toFixed(1)}" fill="#9db8ea"/>`);
    if ((i % every === 0 && rows.length - 1 - i >= every * 0.8) || i === rows.length - 1) out.push(`<text${i !== rows.length - 1 && ((i / every) % 2 || rows.length - 1 - i < every * 1.7) ? ' class="ads-svg-extra"' : ""} x="${x(i).toFixed(1)}" y="${H - 4}" text-anchor="${i === 0 ? "start" : i === rows.length - 1 ? "end" : "middle"}">${esc(String(r.date).slice(5).split("-").map(Number).join("/"))}</text>`);
  });
  if (!eff) out.push(`<polyline fill="none" stroke="#059669" stroke-width="2" points="${rows.map((r, i) => `${x(i).toFixed(1)},${y(r.profit).toFixed(1)}`).join(" ")}"/>`);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="일별 광고비${eff ? "" : " · 실제 이익"}" class="ads-print-svg">${out.join("")}</svg>
    <ul class="ads-legend"><li><i style="background:#9db8ea"></i>광고비</li>${eff ? "" : '<li><i style="background:#059669"></i>실제 이익</li>'}</ul>`;
}
const num0 = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
// neutral: 광고비처럼 늘고 줄어드는 게 좋고 나쁨이 아닌 숫자는 색 없이 (광고비 ▼ 가 빨간 '나쁨'으로 보이지 않게)
// neutral "low": 클릭 1번 비용처럼 내려가면 좋은 숫자는 ▼ 를 초록으로. per: 하루 평균끼리 견줄 때 '하루 '
export function delta(cur, prev, neutral = false, per = "") {
  if (!prev) return "";
  const d = (cur - prev) / Math.abs(prev);
  if (!Number.isFinite(d)) return "";
  const tone = (up) => (neutral === true ? "ads-delta-flat" : up === (neutral !== "low") ? "ads-delta-up" : "ads-delta-down");
  // 손해가 낀 달(마이너스)은 몇 % 가 뜻이 없어 금액으로
  if (cur < 0 || prev < 0) {
    const w = Math.round(cur - prev);
    return w === 0 ? `<span class="ads-muted">지난달과 같음</span>` : `<span class="${tone(w > 0)}">${w > 0 ? "▲" : "▼"} ${per}${w > 0 ? "+" : "-"}${Math.abs(w).toLocaleString("ko-KR")}원</span>`;
  }
  const p = Math.round(d * 100);
  return p === 0 ? `<span class="ads-muted">지난달과 같음</span>` : `<span class="${tone(p > 0)}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}%</span>`;
}
// 남은 돈의 변화: 손해가 낀 달은 몇 % 가 뜻이 없어(손해인데 ▲ 3%) 말로 적는다. 두 값은 견줄 수 있게 맞춘 것(하루 평균 등)
export function profitDelta(cur, prev) {
  const a = Number(cur) || 0, b = Number(prev) || 0;
  if (!b || (a > 0 && b > 0)) return delta(a, b);
  const w = (up, t) => `<span class="${up ? "ads-delta-up" : "ads-delta-down"}">${t}</span>`;
  if (b < 0 && a >= 0) return w(true, "지난달은 손해");
  if (b > 0) return w(false, a < 0 ? "지난달은 이익" : "지난달보다 줄어듦");
  return Math.abs(a - b) < Math.abs(b) * 0.05 ? `<span class="ads-muted">지난달과 비슷한 손해</span>` : a > b ? w(true, "지난달보다 손해 줄어듦") : w(false, "지난달보다 손해 늘어남");
}
export const lastMonthKst = (now = Date.now()) => { const d = new Date(now + 9 * 3600e3); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };
// 월간 보고서의 '다음 달에 먼저 할 일' (앞의 4가지)
export function nextTodos(list, autopilot) {
  // 충전 잔액은 하루하루 바뀌어 한 달 결산에 적으면 곧 틀린 말이 된다: 대시보드가 지금 잔액으로 알리므로 여기서는 뺀다
  const rows = (Array.isArray(list) ? list : []).filter((x) => x && x.title && x.id !== "money:bizmoney" && !/^비즈머니 충전, 잔액/.test(String(x.title))).slice(0, 4);
  if (!rows.length) return "";
  return `<section class="ads-print-sec"><h2 class="ads-h3">다음 달에 먼저 할 일</h2><ol class="ads-print-next">${rows.map((x) => `<li><b>${esc(x.title)}</b>
    ${x.why ? `<span class="ads-sub2">${esc(x.why)}</span>` : ""}<span class="ads-sub2">${[x.effect ? esc(x.effect) : "", x.how === "auto" && autopilot ? "자동 운영이 알아서 합니다" : "담당자와 상의해 진행합니다"].filter(Boolean).join(" · ")}</span></li>`).join("")}</ol></section>`;
}
// 월말 며칠의 구매는 늦게 잡힘: 언제 다시 맞추는지, 맞췄으면 언제 맞췄는지
// 많이 쉰 달이 끼면 ▲▼ 아래에 나간 날 수를 밝힌다: 쉬어서 준 숫자가 광고가 나빠진 것으로 읽히지 않게 (구글 · 메타, revate idle_days)
export function ranLine(m) {
  const r = m.run || {}, p = (m.prevMonth || {}).run || {}, n = (v) => Math.round(Number(v) || 0);
  if (!n(r.ran) || !(r.rested || p.rested)) return "";
  return `<p class="ads-muted ads-small">광고가 나간 날은 이번 달 ${n(r.ran)}일${n(p.ran) ? `, 지난달 ${n(p.ran)}일` : ""}입니다. ${r.rested ? "쉰 날이 있어 지난달보다 숫자가 작을 수 있습니다." : "지난달에 쉰 날이 있어 지난달 숫자가 작을 수 있습니다."}</p>`;
}
export function settleLine(m) {
  const d = (v) => { const x = /^\d{4}-(\d\d)-(\d\d)$/.exec(String(v || "")); return x ? `${Number(x[1])}월 ${Number(x[2])}일` : ""; };
  const on = d(m && m.settleOn), done = d(m && m.settledOn);
  return done ? `<p class="ads-muted ads-small">늦게 잡힌 구매까지 넣어 ${done}에 숫자를 다시 맞췄습니다.</p>`
    : on ? `<p class="ads-muted ads-small">월말에 광고를 누른 손님의 구매는 며칠 뒤에도 잡힙니다. ${on}에 숫자를 한 번 더 맞춥니다.</p>` : "";
}
// 그 고객에게 묶어 둔 구글 · 메타 계정의 월간 보고서 (/ads/r/:token/m/:ym/google · meta). 묶지 않은 계정은 열리지 않는다
async function mediaMonth(db, c, ym, ch) {
  if (ch === "google") {
    const G = await import("./googleAds.js"), id = G.digits(c.google_customer_id || "");
    const a = id ? await G.getAccount(db, id) : null, m = a ? await G.getMonth(db, id, ym) : null;
    return m ? { a, m, X: G, id, body: (await import("./gadsMonth.js")).monthBody, label: "구글" } : null;
  }
  if (ch === "meta") {
    const M = await import("./metaAds.js"), id = M.digits(c.meta_account_id || "");
    const a = id ? await M.getAccount(db, id) : null, m = a ? await M.getMonth(db, id, ym) : null;
    return m ? { a, m, X: M, id, body: (await import("./metaPages.js")).monthBody, label: "메타" } : null;
  }
  return null;
}
// 고객이 볼 수 있는 월간 보고서: 새 달부터 [{ym, k: ["naver", "google", "meta"]}]. 묶어 두지 않은 매체는 빠진다
const CH_LABEL = { naver: "네이버", google: "구글", meta: "메타" };
async function reportMonths(db, c, naver) {
  const of = async (mod, col) => { const X = await import(mod), id = X.digits(c[col] || ""); return id && (await X.getAccount(db, id)) ? X.listMonths(db, id) : []; };
  const [google, meta] = await Promise.all([of("./googleAds.js", "google_customer_id").catch(() => []), of("./metaAds.js", "meta_account_id").catch(() => [])]);
  const by = { naver, google, meta };
  return [...new Set([...naver, ...google, ...meta])].sort().reverse().map((ym) => ({ ym, k: Object.keys(by).filter((k) => by[k].includes(ym)) }));
}
// 묶어 둔 구글 · 메타 가운데 지금 성과를 볼 수 있는 것 ["google", "meta"] (맡은 계정이고 진짜 리포트가 있을 때만)
export async function liveMedia(db, c) {
  const has = async (k, tbl, col, v) => { const id = String(v || "").replace(/\D/g, ""); return id && await D.first(db, `SELECT 1 AS y FROM ${tbl}_accounts a JOIN ${tbl}_reports r ON r.${col}=a.${col}
    WHERE a.${col}=? AND a.managed=1 AND COALESCE(json_extract(r.json,'$.account.demo'),0)=0`, id) ? k : ""; };
  return (await Promise.all([has("google", "gads", "customer_id", c.google_customer_id).catch(() => ""), has("meta", "meta", "account_id", c.meta_account_id).catch(() => "")])).filter(Boolean);
}
// 대시보드 맨 위: 함께 맡기신 다른 광고의 지금 성과로 가는 줄
const liveBar = (c, ks) => (ks.length ? `<section class="ads-monthbar ads-noprint" aria-label="다른 광고 성과"><div class="ads-months"><b>함께 맡기신 광고의 지금 성과</b>${ks.map((k) =>
  `<a class="btn btn-ghost btn-xs" href="/ads/r/${esc(c.token)}/${k}">${CH_LABEL[k]} 광고 보기</a>`).join("")}</div></section>` : "");
const monthUrl = (c, ym, k) => `/ads/r/${c.token}/m/${ym}${k === "naver" ? "" : `/${k}`}`;
// 대시보드 맨 위 한 줄: 가장 새 결산은 바로 누르고, 지난 것은 펼쳐서
function monthsBar(c, list) {
  if (!list.length) return "";
  const links = (x) => x.k.map((k) => `<a class="btn btn-ghost btn-xs" href="${esc(monthUrl(c, x.ym, k))}" aria-label="${esc(`${Number(x.ym.slice(0, 4))}년 ${Number(x.ym.slice(5))}월 ${CH_LABEL[k]} 광고 결산`)}">${CH_LABEL[k]}</a>`).join("");
  const old = list.slice(1);
  return `<section class="ads-monthbar ads-noprint" aria-label="월간 보고서"><div class="ads-months"><b>${Number(list[0].ym.slice(5))}월 결산 보고서</b>${links(list[0])}</div>
    ${old.length ? `<details><summary>지난 보고서 ${old.length}개월</summary>${old.map((x) => `<div class="ads-months"><span>${Number(x.ym.slice(0, 4))}년 ${Number(x.ym.slice(5))}월</span>${links(x)}</div>`).join("")}</details>` : ""}</section>`;
}
export async function adsMonthlyMedia(ctx) {
  const c = await clientFromToken(ctx), ym = String((ctx.params && ctx.params.ym) || "");
  const r = c && A.validMonth(ym) ? await mediaMonth(ctx.db, c, ym, String(ctx.params.ch || "")) : null;
  if (!r) return adsDashboard({ ...ctx, params: { token: "-" } });
  const title = `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월 ${r.label} 광고 결산`;
  const x = (await reportMonths(ctx.db, c, await A.listMonths(ctx.db, c.customer_id))).find((v) => v.ym === ym) || { k: [] };
  // 제목의 이름은 운영사가 붙인 광고 계정 이름이 아니라 고객 이름으로
  const body = r.body({ ...r.a, name: c.name || c.naver_name || r.a.name, pub_name: "" }, r.m, await r.X.monthActions(ctx.db, r.id, ym), title, { back: `/ads/r/${c.token}`,
    others: x.k.filter((k) => k !== ctx.params.ch).map((k) => [monthUrl(c, ym, k), CH_LABEL[k]]) });
  return html(layout({ title: `${c.name || "광고"} ${title}`, description: OG_REPORT, body, product: PRODUCT, noIndex: true, head: REPORT_CSS() + PRIVATE_HEAD,
    scripts: `<script src="${assetUrl("/js/ads-print.js")}" defer></script>` }), 200, PRIVATE_HEADERS);
}
export async function adsMonthly(ctx) {
  const c = await clientFromToken(ctx);
  const ym = String((ctx.params && ctx.params.ym) || "");
  if (!c || !A.validMonth(ym)) return adsDashboard({ ...ctx, params: { token: "-" } });
  const [m, coupang, actions] = await Promise.all([A.getMonthly(ctx.db, c.customer_id, ym), A.getCoupang(ctx.db, c.customer_id), A.listActions(ctx.db, c.customer_id)]);
  if (!m) {
    const body = `<div class="ads"><section class="section"><div class="container narrow ads-center"><h1 class="ads-h2">${esc(ym)} 보고서가 없습니다</h1>
      <p><a href="/ads/r/${esc(c.token)}">대시보드로 돌아가기</a></p></div></section></div>`;
    return html(layout({ title: "월간 보고서", body, product: PRODUCT, noIndex: true, head: CSS() + PRIVATE_HEAD }), 404, PRIVATE_HEADERS);
  }
  const eff = m.mode === "efficiency" || m.mode === "leads";
  // 마진율을 아직 받지 않은 고객: 임시 마진으로 낸 이익 · 손해 금액은 보이지 않고 매출까지만 (메일 · 대시보드와 같게)
  const noMargin = !eff && !!m.settings && m.settings.marginConfirmed === false;
  const showProfit = !eff && !noMargin;
  const t = m.totals || {}, pv = m.prevMonth || {};
  const times = (s, k) => (num0(k) ? `${(num0(s) / num0(k)).toFixed(1)}배` : "-");
  const [yy, mo] = ym.split("-");
  const media = (await Promise.all(["google", "meta"].map(async (k) => { const r = await mediaMonth(ctx.db, c, ym, k).catch(() => null); return r ? [k, r.label] : null; }))).filter(Boolean);
  const kpi = (k, v, d, s = "") => `<div class="ads-kpi"><span class="ads-kpi-k">${esc(k)}</span><b class="ads-kpi-v">${esc(v)}</b><span class="ads-kpi-s">${d}${s ? ` ${esc(s)}` : ""}</span></div>`;
  const pct = (v) => `${Math.round(num0(v) * 100).toLocaleString("ko-KR")}%`;
  // 문의 추적, 그 달 광고로 온 문의 · 문의당 비용 · 계약 (서버 기록에서 바로)
  let leadKpis = "";
  if (c.track_key) {
    const last = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const L = await leadSummary(ctx.db, c.customer_id, ym + "-01", last).catch(() => null);
    const W = await D.first(ctx.db, `SELECT SUM(CASE WHEN outcome='won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN outcome='won' THEN won ELSE 0 END) AS v
      FROM ads_track WHERE customer_id=? AND day>=? AND day<=? AND src='ad'`, c.customer_id, ym + "-01", last).catch(() => null);
    if (L && L.total.leads) {
      const al = L.total.adLeads;
      leadKpis = `<div class="ads-kpis">${kpi("광고로 온 문의", `${al.toLocaleString("ko-KR")}건`, "", `전체 문의 ${L.total.leads.toLocaleString("ko-KR")}건`)}
        ${kpi("문의 1건에 든 돈", al ? won(num0(t.cost) / al) : "-", "", "광고비 ÷ 광고 문의")}
        ${kpi("계약", `${num0(W && W.won).toLocaleString("ko-KR")}건`, "", num0(W && W.v) ? `계약 금액 ${won(W.v)}` : "사장님이 '계약됨'으로 표시한 것")}
        ${kpi("광고로 온 방문", `${L.total.adVisits.toLocaleString("ko-KR")}회`, "", "홈페이지 문의 추적 기준")}</div>`;
    }
  }
  // 두 달 일수가 다르면(2월 28일 vs 1월 31일) 합계가 아니라 하루 평균으로 견줌, 같은 하루 광고비가 '▼10%'로 보이지 않게
  const dThis = Number((m.period || {}).days) || 0, dPrev = Number(pv.days) || 0;
  const pd = (v, n) => (dThis && dPrev && dThis !== dPrev ? num0(v) / n : num0(v));
  const dl = (k) => delta(pd(t[k], dThis), pd(pv[k], dPrev), k === "cost", dThis && dPrev && dThis !== dPrev ? "하루 " : "");
  const leadsMode = m.mode === "leads";
  const kpis = `<div class="ads-kpis">
    ${kpi("광고비", won(t.cost), dl("cost"))}
    ${kpi("클릭", `${Math.round(num0(t.clk)).toLocaleString("ko-KR")}회`, dl("clk"))}
    ${leadsMode ? kpi("판단 기준", "홈페이지 문의", "", "광고로 온 문의 수 · 문의 1건 비용으로 판단")
      : A.effTracked(m) ? kpi("전환매출", won(t.sales), dl("sales"), `${A.effWhy(m)} 클릭 효율로 판단`)
      : eff ? kpi("문의 · 매출", A.clientPlatform(c) ? "셀 수 없음" : "세지 않음", "", A.clientPlatform(c) ? "플레이스 · 블로그 광고라 전화 · 예약은 잡히지 않음" : "홈페이지에 전환 추적이 없음")
      : kpi("전환매출", won(t.sales), dl("sales"), noMargin ? "" : `ROAS ${pct(t.roas)}`)}
    ${eff && !leadsMode && !A.effTracked(m) ? kpi("클릭 1번 비용", num0(t.clk) ? won(num0(t.cost) / num0(t.clk)) : "-", num0(t.clk) && num0(pv.clk) ? delta(num0(t.cost) / num0(t.clk), num0(pv.cost) / num0(pv.clk), "low") : "")
      : eff ? kpi("전환", `${Math.round(num0(t.conv)).toLocaleString("ko-KR")}건`, dl("conv"))
      : noMargin ? kpi("매출 ÷ 광고비", times(t.sales, t.cost), "", "마진율을 주시면 남은 돈까지 계산")
      : kpi("광고로 실제 남은 돈", won(t.profit), profitDelta(pd(t.profit, dThis), pd(pv.profit, dPrev)))}
  </div>`;
  // 견줄 전달 숫자가 없으면(전달에 쉼) 화살표도 없으니 설명도 뺌
  const kpiBlock = `${kpis}${leadKpis}${pv.month && /[▲▼]|지난달과 같음/.test(kpis) ? `<p class="ads-muted ads-small">▲▼ 는 지난달(${Number(String(pv.month).slice(5))}월)과 견준 변화입니다${dThis && dPrev && dThis !== dPrev ? ` (두 달 일수가 달라 하루 평균으로 견줌: ${dThis}일 · ${dPrev}일)` : ""}.</p>` : ""}`;
  const rowsOf = (list) => (Array.isArray(list) ? list : []);
  // 매출을 세지 못하는 계정: 캠페인 판단은 매출 0원을 손해로 본 것이라 틀림, 칸째 뺌
  const noJudge = m.mode === "efficiency";
  const campRows = rowsOf(m.campaigns).slice(0, 30).map((x) => `<tr><td class="ads-name">${esc(x.name)}</td><td>${won(x.cost)}</td><td>${Math.round(num0(x.clk)).toLocaleString("ko-KR")}</td>
    ${eff ? "" : noMargin ? `<td>${won(x.sales)}</td><td>${times(x.sales, x.cost)}</td>` : `<td>${pct(x.realRoas)}</td><td class="${num0(x.profit) >= 0 ? "ads-up" : "ads-down"}">${won(x.profit)}</td>`}${noJudge ? "" : `<td class="ads-l">${x.verdict ? `<span class="badge ${{ 증액: "badge-ok", 감액: "badge-wait", "중단 검토": "badge-no" }[x.verdict] || "badge-muted"}">${esc(x.verdict)}</span>` : ""}</td>`}</tr>`).join("");
  const top = (v) => rowsOf(m.items).filter((i) => i.verdict === v).sort((a, b) => num0(b.cost) - num0(a.cost)).slice(0, 5);
  const topBlock = ["증액", "감액", "중단 검토"].map((v) => {
    const list = top(v);
    return list.length ? `<div class="ads-print-top"><h3 class="ads-h3">${{ 증액: "광고비를 늘릴 키워드", 감액: "입찰가를 낮출 키워드", "중단 검토": "끄기를 검토할 키워드" }[v]}</h3><ol>${list.map((i) => `<li><b>${esc(i.name)}</b> <span class="ads-muted">${esc(i.campaign || "")}</span>, 광고비 ${won(i.cost)}${eff ? "" : noMargin ? ` · 매출 ${won(i.sales)}` : ` · 실제 이익 ${won(i.profit)}`}${i.action ? ` · ${esc(i.action)}` : ""}</li>`).join("")}</ol></div>` : "";
  }).join("");
  const latest = await A.getReport(ctx.db, c.customer_id);
  const acts = A.actionsWithEffect(actions.filter((a) => String(a.done_at).slice(0, 7) === ym), latest, coupang);
  const actRows = acts.map((a) => `<tr><td>${esc(String(a.doneAt).slice(5, 10))}</td><td class="ads-name">${esc(a.itemName)}<span class="ads-sub2">${a.platform === "coupang" ? "쿠팡" : "네이버"} · ${esc(a.campaign)}</span></td>
    <td>${esc(a.action)}${a.memo ? `<span class="ads-sub2">${esc(a.memo)}</span>` : ""}</td>
    <td class="ads-l">${a.effect.unmeasured ? "광고그룹 전체 설정, 기기별 표로 봅니다" : a.effect.measuring ? `효과 측정 중 (${a.effect.daysLeft}일 남음)` : `하루 광고비 ${won(a.effect.before.cost)} → ${won(a.effect.after.cost)}${a.effect.saved >= 0 ? ` · 아낀 광고비 약 ${won(a.effect.saved)}` : ` · 광고비 ${won(-a.effect.saved)} 증가`}`}</td></tr>`).join("");
  // 다음 달에 먼저 할 일: 보고서를 만든 날의 할 일 목록. 그 칸이 없는 보고서는 바로 지난달 것일 때만 지금 목록으로 (오래된 달에 지금 할 일이 붙지 않게)
  const isLast = ym === lastMonthKst();
  const nextBlock = nextTodos(rowsOf(m.next).length ? m.next : isLast ? rowsOf(latest && latest.plan) : [], !!c.autopilot);
  // 서비스 전 vs 이번 달 (하루 평균), 기준은 이 달 보고서의 baseline, 없으면 최신 리포트의 것
  const base = (m.baseline && m.baseline.perDay) ? m.baseline : (latest && latest.baseline && latest.baseline.perDay ? latest.baseline : null);
  const md = Number((m.period || {}).days) || 30;
  const appliedSaved = A.totalSaved(acts.filter((a) => a.applied && !a.undoneAt));
  const baseBlock = base ? (() => {
    const now = { cost: num0(t.cost) / md, sales: num0(t.sales) / md, clk: num0(t.clk) / md, profit: num0(t.profit) / md };
    now.cpc = now.clk ? now.cost / now.clk : 0;
    base.perDay.cpc = num0(base.perDay.clk) ? num0(base.perDay.cost) / num0(base.perDay.clk) : 0;
    const row = (k, lbl, fmt) => `<tr><td>${esc(lbl)}</td><td>${fmt(base.perDay[k])}</td><td>${fmt(now[k])}</td><td class="ads-l">${(delta(now[k], num0(base.perDay[k]), k === "cost" ? true : k === "cpc" ? "low" : false, "하루 ") || "-").replace("지난달과 같음", "비슷함")}</td></tr>`;
    const w = (v) => won(v), c1 = (v) => `${Math.round(num0(v)).toLocaleString("ko-KR")}회`;
    return `<section class="ads-print-sec"><h2 class="ads-h3">서비스 전 vs 이번 달 (하루 평균)</h2>
      <table class="ads-table"><thead><tr><th>항목</th><th>서비스 전${base.since ? ` <span class="ads-sub2">${esc(periodKo(base.since, base.until))}</span>` : ""}</th><th>이번 달</th><th class="ads-l">변화</th></tr></thead><tbody>
      ${row("cost", "광고비", w)}${row("clk", "클릭", c1)}${row("cpc", "클릭 1번 비용", w)}${eff ? "" : row("sales", "전환매출", w) + (showProfit ? row("profit", "실제 이익", w) : "")}</tbody></table>
      ${appliedSaved > 0 ? `<p class="ads-saving">이번 달에 네이버에 적용한 조치로 아낀 광고비 약 ${won(appliedSaved)} <span class="ads-muted ads-small">(조치한 날부터 최대 28일 동안 잰 값, 다음 달에 걸친 몫 포함)</span></p>` : ""}</section>`;
  })() : "";
  const cpInMonth = coupang && coupang.period && coupang.period.since && String(coupang.period.since).slice(0, 7) <= ym && String(coupang.period.until).slice(0, 7) >= ym;
  const ct = (coupang && coupang.totals) || {};
  const body = `<div class="ads ads-print">
  <div class="container">
    <p class="ads-noprint ads-print-bar"><a href="/ads/r/${esc(c.token)}" class="btn btn-ghost btn-sm">← 대시보드</a>
      <button type="button" class="btn btn-primary btn-sm" data-print>PDF로 저장 · 인쇄</button>
      <span class="ads-muted ads-small">인쇄 창에서 '대상'을 'PDF로 저장'으로 고르면 파일이 됩니다.</span></p>
    ${media.length ? `<p class="ads-noprint ads-print-bar"><span class="ads-small">같은 달 다른 광고 결산</span> ${media.map(([k, l]) => `<a class="btn btn-ghost btn-sm" href="/ads/r/${esc(c.token)}/m/${esc(ym)}/${k}">${l} 광고</a>`).join(" ")}</p>` : ""}
    <section class="ads-print-cover">
      <p class="ads-eyebrow">유어팀 광고 리포트</p>
      <h1 class="ads-h1">${esc(c.name)} 님</h1>
      <p class="ads-print-title">${esc(yy)}년 ${Number(mo)}월 네이버 광고 결산</p>
      ${m.period && m.period.since ? `<p class="ads-muted">${esc(periodKo(m.period.since, m.period.until))}${noMargin ? " · 마진율 입력 전" : !eff && m.settings && m.settings.margin != null ? ` · 마진 ${esc(m.settings.margin)}% 기준` : ""}</p>` : ""}
    </section>
    ${rowsOf(m.proof).length ? `<section class="ads-print-sec ads-proof"><h2 class="ads-h3">유어팀 운영 전과 비교 (하루 평균)</h2><ul>${rowsOf(m.proof).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
      <p class="ads-muted ads-small">서비스 시작 전 30일과 견준 단순 비교입니다. 계절 · 광고비 변화가 함께 섞여 있습니다.</p></section>` : ""}
    <section class="ads-print-sec">${kpiBlock}${settleLine(m)}</section>
    ${m.aiComment || rowsOf(m.summary).length ? `<section class="ads-print-sec"><h2 class="ads-h3">한 달 요약</h2><div class="ads-summary">${esc(m.aiComment || rowsOf(m.summary).join("\n"))}</div></section>` : ""}
    ${nextBlock}
    ${rowsOf(m.daily).some((d) => num0(d.cost) > 0) ? `<section class="ads-print-sec"><h2 class="ads-h3">일별 광고비${showProfit ? " · 실제 이익" : ""}</h2>${svgDaily(rowsOf(m.daily).map((d) => ({ date: d.date, cost: num0(d.cost), profit: num0(d.profit) })), !showProfit)}</section>` : ""}
    ${campRows ? `<section class="ads-print-sec"><h2 class="ads-h3">캠페인별</h2><table class="ads-table ads-cams" style="--c:${eff ? `1fr 1fr${noJudge ? "" : " 1fr"}` : `1.5fr .85fr 1.6fr 1.45fr${noJudge ? "" : " 1.15fr"}`}"><thead><tr><th>캠페인</th><th>광고비</th><th>클릭</th>${eff ? "" : noMargin ? "<th>매출</th><th>매출 ÷ 광고비</th>" : "<th>실제 ROAS</th><th>실제 이익</th>"}${noJudge ? "" : '<th class="ads-l">판단</th>'}</tr></thead><tbody>${campRows}</tbody></table></section>` : ""}
    ${baseBlock}
    ${(() => { const bt = A.backtestOf(m.backtest ? m : latest || {}); const b = bt ? JSON.parse(bt) : null; return b && A.backtestCount(b) >= A.BACKTEST_MIN ? `<section class="ads-print-sec"><h2 class="ads-h3">추천 적중률 (지난 4주 검증)</h2>
      <p>${esc(A.backtestLine(b))}${b.summary ? `, ${esc(b.summary)}` : ""}</p>
      <p class="ads-muted ads-small">지난 4주 동안 '끄기 검토' · '증액' 으로 판정한 항목이 그 뒤 실제로 손해 · 이익이었는지 다시 맞춰 본 비율입니다.</p></section>` : ""; })()}
    ${topBlock ? `<section class="ads-print-sec"><h2 class="ads-h3">한 달 결과로 본 추천</h2>${topBlock}</section>` : ""}
    ${actRows ? `<section class="ads-print-sec"><h2 class="ads-h3">이번 달 실행한 조치와 효과</h2><table class="ads-table ads-left"><thead><tr><th>날짜</th><th>항목</th><th>조치</th><th class="ads-l">효과</th></tr></thead><tbody>${actRows}</tbody></table></section>` : ""}
    ${cpInMonth ? `<section class="ads-print-sec"><h2 class="ads-h3">쿠팡 광고 (올린 보고서 ${esc(periodKo(coupang.period.since, coupang.period.until))})</h2>
      <div class="ads-kpis">${kpi("광고비", won(ct.cost), "")}${kpi("쿠팡 표시 ROAS", pct(ct.roas), "")}${kpi("실제 ROAS", pct(ct.realRoas), "", `허수 ${pct(ct.fakeRatio)}`)}${kpi("실제 남은 돈", won(ct.profit), "")}</div></section>` : ""}
    <p class="ads-print-foot">유어팀 · ${c.autopilot ? "자동 운영이 켜져 있어 입찰가 · 끄기 · 제외 키워드 등은 정해진 한도 안에서 알아서 바뀝니다. 바뀐 것은 모두 대시보드 조치 기록에 남고, 말씀하시면 담당자가 되돌립니다."
      : "자동 운영이 꺼져 있어 광고 설정은 자동으로 바뀌지 않습니다. 추천은 담당자와 상의한 뒤 반영됩니다."}${showProfit ? " · 실제 이익 = 전환매출 × 마진율 − 광고비" : ""}</p>
  </div></div>`;
  return html(layout({ title: `${c.name} ${yy}년 ${Number(mo)}월 광고 결산`, description: "한 달 동안 쓴 광고비와 결과, 다음 달에 할 일을 정리했습니다. 로그인 없이 바로 열립니다.", body, product: PRODUCT, noIndex: true, head: REPORT_CSS() + PRIVATE_HEAD,
    scripts: js("/js/ads-print.js") }), 200, PRIVATE_HEADERS);
}

// ======================= 운영사 콘솔 (/super/ads) =======================
const SIDE = adsSide("naver");

const stamp = (iso) => (iso ? kstStamp(iso, { year: false }) : "");
// 구매 추적 점검표로: 이 네이버 고객 + 묶인 구글 · 메타 계정을 골라 둔 채로 연다
export function trackUrl(c) {
  const q = new URLSearchParams({ naver: String(c.customer_id) });
  const g = String(c.google_customer_id || "").replace(/\D/g, ""), m = String(c.meta_account_id || "").replace(/\D/g, "");
  if (g) q.set("gads", g);
  if (m) q.set("meta", m);
  return `/super/track?${q}`;
}

// 상품별 마진율, 마진 계산기 CSV 를 올리거나 한 줄씩 넣는다(최대 500개)
function marginsBlock(c) {
  const m = A.parseMargins(c.product_margins), names = Object.keys(m);
  const act = `/super/ads/client/${esc(c.customer_id)}/margins`;
  return `<details class="ads-diag ads-margins"><summary>상품별 마진율 <span class="badge ${names.length ? "badge-ok" : "badge-muted"}">${names.length}개</span></summary>
    <p class="ads-small ads-muted">마진 계산기에서 내려받은 CSV('상품명' · '마진율(%)' 열)를 고르면 이 브라우저가 읽어 넣습니다. 여기 없는 상품은 위의 기본 마진율로 계산합니다.</p>
    <form method="post" action="${act}" class="ads-row ads-margins-csv" data-margins-form>
      <input type="hidden" name="op" value="csv" /><textarea name="csv" hidden aria-label="CSV 내용"></textarea>
      <label class="btn btn-ghost btn-xs ads-file">CSV 고르기<input type="file" accept=".csv,text/csv" data-margins-file aria-label="상품별 마진율 CSV" /></label>
      <label class="ads-check ads-small"><input type="checkbox" name="replace" value="1" /> 지금 목록을 지우고 이 파일로 바꾸기</label>
      <span class="ads-small" data-margins-msg role="status"></span></form>
    <form method="post" action="${act}" class="ads-row ads-margins-add"><input type="hidden" name="op" value="add" />
      <input type="text" name="name" maxlength="200" placeholder="상품명" aria-label="상품명" required />
      <input type="number" name="margin" min="1" max="100" step="0.5" placeholder="마진율 %" aria-label="마진율" required />
      <button class="btn btn-ghost btn-xs">추가</button></form>
    ${names.length ? `<ul class="ads-margin-list">${names.slice(0, 60).map((n) => `<li><span>${esc(n)}</span> <b>${esc(m[n])}%</b>
      <form method="post" action="${act}" class="inline-form"><input type="hidden" name="op" value="remove" /><input type="hidden" name="name" value="${esc(n)}" /><button class="ads-mark" aria-label="${esc(n)} 빼기">빼기</button></form></li>`).join("")}</ul>
      ${names.length > 60 ? `<p class="ads-small ads-muted">외 ${names.length - 60}개</p>` : ""}
      <form method="post" action="${act}" class="inline-form" data-confirm="상품별 마진율을 모두 지울까요?"><input type="hidden" name="op" value="clear" /><button class="btn btn-ghost btn-xs">모두 지우기</button></form>` : ""}
  </details>`;
}

// 이름이 로그인 아이디뿐인 고객: 문구에 이름을 못 쓰고 분석도 가게 이름을 모름. 플레이스에서 읽은 이름을 바로 쓰게
function renameBlock(c, places) {
  if (!places || !places.length || callName(c.name) !== callName("")) return "";
  return `<form method="post" action="/super/ads/client/${esc(c.customer_id)}/name" class="ads-small">
    <input type="hidden" name="name" value="${esc(places[0])}" />플레이스 이름은 <b>${esc(places[0])}</b>입니다
    <button class="btn btn-ghost btn-xs">이 이름으로 바꾸기</button></form>`;
}

// 추천 적중률 (지난 4주 검증), 운영사용
function backtestBlock(c) {
  let b = null;
  try { b = c.last_backtest ? JSON.parse(c.last_backtest) : null; } catch {}
  if (!b) return "";
  return `<details class="ads-diag"><summary>추천 적중률 (지난 4주 검증): ${esc(A.backtestLine(b))}</summary>
    ${b.summary ? `<p class="ads-small">${esc(b.summary)}</p>` : ""}
    ${b.windows.length ? `<div class="table-scroll"><table class="ads-table ads-left"><thead><tr><th>구간</th><th>결과</th><th>끄기 추천 (맞음/전체)</th><th>증액 추천 (맞음/전체)</th></tr></thead><tbody>
      ${b.windows.map((w) => `<tr><td>${esc(w.verdict)}</td><td>${esc(w.outcome)}</td><td>${w.stop.correct}/${w.stop.n}</td><td>${w.up.correct}/${w.up.n}</td></tr>`).join("")}</tbody></table></div>` : ""}</details>`;
}

// 자동 실행이 조치 결과로 조정한 판정 기준
function tuningLine(c) {
  const t = A.parseTuning(c.tuning);
  if (!t) return "";
  const n = t.basis && t.basis.source === "industry" ? ` (같은 업종 '${t.basis.industry || ""}' ${Number(t.basis.peers) || 0}곳의 기준에서 출발)`
    : t.basis && t.basis.source === "sim" ? ` (지난 10주 실제 데이터 시뮬레이션 · 판정 ${Number(t.basis.judged) || 0}건)`
    : t.basis && Number.isFinite(Number(t.basis.n)) ? ` (조치 ${Number(t.basis.n)}건 기준)` : "";
  return `<div class="ads-small ads-tuning">자동 조정된 기준: 증액 ${esc(t.upRatio)}배 · 감액 ${esc(t.downRatio)}배 · 조정폭 ${Math.round(Number(t.step) * 100)}%${esc(n)}
    <form method="post" action="/super/ads/client/${esc(c.customer_id)}/tuning/reset" class="inline-form" data-confirm="판정 기준을 기본값으로 되돌릴까요?"><button class="btn btn-ghost btn-xs">기본값으로</button></form></div>`;
}
// 전환 추적 점검 결과 (운영사용 표)
const TRACK_LABEL = { ok: ["정상", "badge-ok"], missing: ["추적 없음", "badge-no"], broken: ["추적 고장", "badge-no"], unknown: ["확인 못 함", "badge-wait"], platform: ["코드 못 붙임", "badge-muted"] };
function trackingBlock(c) {
  let t = null;
  try { t = c.last_tracking ? A.honestTracking(JSON.parse(c.last_tracking)) : null; } catch {}
  if (!t) return "";
  const [label, cls] = TRACK_LABEL[t.status] || TRACK_LABEL.unknown;
  const yes = (v) => (v ? "✓" : "✗");
  return `<details class="ads-diag"${t.status === "ok" || t.status === "platform" ? "" : " open"}><summary>전환 추적 점검 <span class="badge ${cls}">${esc(label)}</span>${t.summary ? `, ${esc(t.summary)}` : ""}</summary>
    ${t.pages.length ? `<div class="table-scroll"><table class="ads-table ads-left"><thead><tr><th>페이지</th><th>응답</th><th>공통 스크립트</th><th>전환 스크립트</th><th>스마트스토어</th><th>HTTPS</th><th>모바일</th><th>메모</th></tr></thead><tbody>
      ${t.pages.map((p) => `<tr><td class="ads-name">${esc(p.url)}</td><td>${esc(p.status || "-")}${p.ms ? ` · ${esc(p.ms)}ms` : ""}</td><td>${yes(p.wcs)}</td><td>${yes(p.conversion)}</td><td>${p.smartstore ? "✓" : "-"}</td><td>${yes(p.https)}</td><td>${yes(p.mobile)}</td><td>${esc(p.notes.join(" · "))}</td></tr>`).join("")}
    </tbody></table></div>` : ""}</details>`;
}

// 업체 사장님께 보낼 시작 안내, 네이버 광고 키는 광고 계정마다 따로라, 사장님이 직접 넣는 것이 가장 빠름
export function startGuide(c, link) {
  const todo = A.clientTodo(c), name = `[유어팀 광고 리포트] ${callName(c.name)}`;
  // 리포트가 이미 나오는 고객: 보여 줄 것이 있으니 리포트부터, 부탁은 2분 안에 되는 것만
  if (c.last_at) {
    const need = [todo.includes("margin") ? "순마진율: 1만 원어치 팔면 원가 · 배송비 · 수수료를 빼고 남는 돈의 비율 (3,500원이면 35). 모르시면 '마진율을 몰라요'에 체크" : "",
      todo.includes("mail") ? "리포트를 받을 메일 주소 (아래쪽 '아침 메일' 칸)" : ""].filter(Boolean);
    return `${name}, 네이버 광고 분석 리포트가 준비돼 있습니다. 로그인 없이 바로 보실 수 있습니다.\n\n리포트 보기: ${link}\n\n`
      + (need.length ? `아래${need.length > 1 ? " 두 가지만" : "만"} 넣어 주시면 '실제로 남는 돈' 기준으로 더 정확히 봐 드립니다 (2분).\n\n넣는 곳: ${link}/setup\n\n${need.map((t, i) => `${i + 1}) ${t}`).join("\n")}\n\n` : "")
      + (todo.includes("track") ? "지금은 광고로 온 손님이 실제로 문의 · 구매했는지 셀 수 없어 클릭까지만 보입니다. 홈페이지 관리하시는 분이 계시면 알려 주세요, 코드 한 줄로 셀 수 있습니다.\n\n" : "")
      + `이 링크는 사장님 전용이니 다른 분께 전달하지 말아 주세요.\n\n궁금한 점은 카카오톡으로 물어보세요: ${KAKAO_CHAT}`;
  }
  const steps = [];
  if (todo.includes("key")) steps.push("네이버 광고(searchad.naver.com) 로그인 → 오른쪽 위에서 우리 가게 광고 계정 선택 → 왼쪽 '도구' → 'SA API 사용 관리' → 액세스라이선스 · 비밀키를 복사해 설정 화면의 '네이버 광고 API 키' 두 칸에 붙여넣기 (처음이면 'API 사용 신청'부터)");
  if (todo.includes("margin")) steps.push("순마진율 넣기, 1만 원어치 팔면 원가 · 배송비 · 수수료 빼고 남는 돈의 비율 (3,500원이면 35). 모르시면 '마진율을 몰라요'에 체크");
  if (todo.includes("mail")) steps.push("리포트를 받을 메일 주소 넣기 (아래쪽 '아침 메일' 칸)");
  steps.push("운영 방식 고르기, 보고만 받기 / 기본 자동 / 전부 자동 (마케터가 따로 없으면 '기본 자동' 이상 권장) → 저장");
  return `${name}, 광고 리포트를 시작하려면 아래만 해 주세요 (5분).\n\n설정 화면: ${link}/setup\n\n`
    + steps.map((t, i) => `${i + 1}) ${t}`).join("\n")
    + "\n\n키는 저장할 때 네이버에 맞는지 확인하고 잠가 두며, 다시 보여 주지 않습니다. 저장하면 5~15분 안에 첫 리포트가 만들어집니다.\n\n궁금한 점은 카카오톡으로 물어보세요: " + KAKAO_CHAT;
}
// 부탁을 보냈는지 · 고객이 그 뒤 열어 봤는지 (last_view_at 은 운영사가 연 것을 세지 않음)
const ASK_WAIT_DAYS = 3;
export function askedLine(c, now = Date.now()) {
  if (!c.asked_at) return { text: "아직 부탁 안 함", again: false };
  const seen = c.last_view_at && Date.parse(c.last_view_at) > Date.parse(c.asked_at);
  const days = Math.floor((now - Date.parse(c.asked_at)) / 86400000);
  const again = !seen && days >= ASK_WAIT_DAYS;
  return { text: `${stamp(c.asked_at)} 문구 복사 · ${seen ? `고객이 열어 봄 ${stamp(c.last_view_at)}` : again ? `${days}일째 안 열어 봄, 다시 부탁할 때` : "아직 안 열어 봄"}`, again };
}
// 광고가 며칠째 멈춘 고객에게 보낼 문구. 일부러 끈 것일 수도 있으니 묻는 말로, 까닭을 알 때만 까닭을 적는다
// 곧 멈출 고객(잔액) · 심사에서 반려된 광고가 있는 고객에게 보낼 말
export function balanceAsk(c, al, link) {
  const w = chargeWords(al), gone = Number(al.stoppedDays) || 0;
  if (gone) return `[유어팀 광고 리포트] ${callName(c.name)}, 네이버 광고 충전금(비즈머니)이 ${won(al.bizmoney)} 남아 광고가 ${gone}일째 나가지 않고 있습니다.\n\n네이버 광고시스템 오른쪽 위 '비즈머니'에서 충전하시면 다시 나갑니다. ${w.much ? `${w.much} ` : ""}'자동 충전'을 켜 두면 다시 멈추지 않습니다.\n\n이미 충전하셨다면 이 메시지는 넘기셔도 됩니다.\n\n리포트 보기: ${link}\n카카오톡 채팅: ${KAKAO_CHAT}`;
  return `[유어팀 광고 리포트] ${callName(c.name)}, 네이버 광고 충전금(비즈머니)이 ${won(al.bizmoney)} 남았습니다.\n\n${w.when.replace(/^광고가/, "그래서 광고가")}. 네이버 광고시스템 오른쪽 위 '비즈머니'에서 충전해 주세요. ${w.much ? `${w.much} ` : ""}'자동 충전'을 켜 두면 다시 걱정하지 않으셔도 됩니다.\n\n이미 충전하셨다면 이 메시지는 넘기셔도 됩니다.\n\n리포트 보기: ${link}\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
export function reviewAsk(c, link, item = null) {
  const what = reviewWhat(item);
  return `[유어팀 광고 리포트] ${callName(c.name)}, 네이버 심사에서 반려되어 나가지 않는 광고가 있습니다.${what ? `\n${what}` : ""}\n\n네이버 광고시스템에서 해당 광고의 '반려 사유'를 확인해 주세요. 사유를 캡처해 답장 주시면 어떻게 고치면 되는지 함께 봐 드리겠습니다.\n\n리포트 보기: ${link}\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
export function stoppedAsk(c, days, link, alert = null, lost = "") {
  const cause = alert && alert.type === "stopped" ? alert.cause : "";
  const how = cause === "balance" ? "비즈머니(광고 충전금)가 거의 남지 않아 멈춘 것으로 보입니다. 네이버 광고시스템 오른쪽 위 '비즈머니'에서 충전하시면 다시 나갑니다."
    : cause === "charged" ? "충전하신 것은 확인했습니다. 그런데도 광고가 나가지 않고 있어, 꺼 둔 캠페인이 있는지 확인이 필요합니다."
    : cause === "off" ? "켜져 있는 광고가 하나도 없는 상태입니다. 꺼 두셨거나 네이버 검수에서 막힌 것일 수 있습니다."
      : "비즈머니(광고 충전금)가 떨어졌거나, 광고가 꺼졌거나, 네이버 검수에서 막혔을 수 있습니다.";
  return `[유어팀 광고 리포트] ${callName(c.name)}, 네이버 광고가 ${days}일째 나가지 않고 있습니다.\n\n${how}${lost ? `\n\n${lost}` : ""}\n\n일부러 끄신 거라면 그대로 두셔도 됩니다. 아니라면 이 메시지에 답장 주세요, 함께 확인해 드리겠습니다.\n\n리포트 보기: ${link}\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
const askButton = (c, link, csrf) => `<button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(startGuide(c, link))}" data-asked="${esc(c.customer_id)}" data-csrf="${esc(csrf)}" title="카톡 · 문자로 보낼 부탁 문구, 고객이 아직 안 넣은 것만 들어갑니다">부탁 문구 복사</button>`;

export async function superAds(ctx, { issued = "" } = {}) {
  const { db, user, csrf, query } = ctx;
  const mailOnP = mailAutoOnCount(ctx.db);
  const cuLogP = A.clientUndoLog(ctx.db).catch(() => []);
  const [clients, hasKey, keyAt, lastRun, monthsBy, actCounts, autoPaused, connRaw, agencyRaw, stuck, modeChg] = await Promise.all([
    A.listClients(db),
    D.getSetting(db, A.SYNC_HASH_KEY), D.getSetting(db, A.SYNC_AT_KEY), D.getSetting(db, A.SYNC_LAST_KEY),
    A.monthsByClient(db),
    D.all(db, "SELECT customer_id, COUNT(*) AS n FROM ads_actions GROUP BY customer_id").then((r) => new Map(r.map((x) => [x.customer_id, x.n]))),
    D.getSetting(db, A.AUTOPILOT_PAUSE_KEY).then((v) => v === "1"),
    D.getSetting(db, A.CONNCHECK_KEY),
    D.getSetting(db, A.AGENCY_KEY),
    A.stuckTasks(db).catch(() => []),
    A.recentModeChanges(db).catch(() => []),
  ]);
  // 아래에서 쓰는 읽기들을 지금 한꺼번에 시작한다. 차례로 기다리면 DB 왕복이 고객 수만큼 쌓였다(2026-12-21).
  const early = (p) => { p.catch(() => {}); return p; };
  const since14 = new Date(Date.now() + 9 * 3600000 - 13 * 86400000).toISOString().slice(0, 10);
  const winsP = early(A.costWindows(db).catch(() => new Map()));
  const trackP = early(D.all(db, "SELECT customer_id, type, src, COUNT(*) AS n FROM ads_track WHERE day>=? GROUP BY customer_id, type, src", since14).catch(() => []));
  const orgIds = [...new Set(clients.map((c) => c.track_org).filter(Boolean))];
  const orgP = early(Promise.all(orgIds.map((id) => D.getAssociationById(db, id).catch(() => null))));
  const expP = early(A.listExperiments(db).catch(() => new Map()));
  const undosP = early(A.undoSuggestions(db).catch(() => new Map()));
  const pulseP = early(A.featurePulse(db, undefined, true).catch(() => null));
  const shadowP = early(A.shadowSummary(db).catch(() => ({ by: new Map(), all: null })));
  const autoCl = clients.filter((x) => x.autopilot);
  const scoreP = early(Promise.all(autoCl.map((c) => A.aiScorecard(db, c).catch(() => null))));
  const autoOn = clients.filter((c) => A.isManaged(c) && c.autopilot);
  const verifiedP = early(autoOn.length ? A.verifiedOf(db).catch(() => ({})) : Promise.resolve({}));
  const pool = clients.filter((c) => c.last_at).sort((a, b) => (Number(b.last_cost) || 0) - (Number(a.last_cost) || 0)).slice(0, 10);
  const poolP = early(A.getReports(db, pool.map((c) => c.customer_id)).catch(() => new Map()));
  let agency = null;
  try { agency = agencyRaw ? JSON.parse(agencyRaw) : null; } catch {}
  let conn = null;
  try { conn = connRaw ? JSON.parse(connRaw) : null; } catch {}
  let runReq = null;
  let runSum = null;
  let tokenWarn = "";
  try { const K = await import("./adsKick.js"); tokenWarn = K.tokenWarning(JSON.parse((await D.getSetting(db, K.KICK_KEY)) || "{}") || {}); } catch {}
  try { runSum = JSON.parse((await D.getSetting(db, A.RUN_SUMMARY_KEY)) || "null"); } catch {}
  try { runReq = JSON.parse((await D.getSetting(db, A.RUN_REQ_KEY)) || "null"); } catch {}
  // 고객에게 줄 링크는 늘 공개 주소(ads.ur-team.com)로, 콘솔을 workers.dev 로 열어도 고객 링크가 내부 주소로 나가지 않게
  const origin = await publicOrigin(ctx);
  const on = clients.filter((c) => c.enabled);
  const urgentP = A.urgentOf(db).catch(() => new Map());
  const readyP = early(A.readyOf(db, clients).catch(() => []));
  const soldP = early(A.soldQuestions(db, autoOn).catch(() => []));
  const wins = await winsP, backOn = A.dropResumed(wins, await urgentP);      // 멈췄다가 오늘 다시 나가기 시작한 고객
  const sent = await sentMap(db), nk = (c) => `n${c.customer_id}`;             // 누구에게 무엇을 언제 보냈는지
  const rested = dropRest(await restMap(db), wins, await urgentP);          // 고객이 일부러 쉰다고 한 곳
  // 문의 추적, 최근 14일 광고 방문 · 문의 수 (고객마다 한 번에)
  const leadCounts = new Map();
  for (const r of await trackP) {
    const x = leadCounts.get(r.customer_id) || { visits: 0, adVisits: 0, leads: 0, adLeads: 0 };
    leadCounts.set(r.customer_id, x);
    if (r.type === "visit") { x.visits += r.n; if (r.src === "ad") x.adVisits += r.n; }
    else if (r.type in LEAD_TYPES) { x.leads += r.n; if (r.src === "ad") x.adLeads += r.n; }
  }
  const tOrigin = await trackOrigin(db, origin);
  const leadBlock = (c) => {
    const st = trackStatus(c), lc = leadCounts.get(c.customer_id);
    const badge = `<span class="badge ${st.key === "ok" ? "badge-ok" : st.key === "none" ? "badge-muted" : "badge-wait"}">${esc(st.label)}</span>`;
    const code = c.track_key ? `<script src="${tOrigin}/ct/${c.track_key}.js" async></script>` : "";
    return `<details class="ads-small ads-brief" id="lead-${esc(c.customer_id)}"><summary>문의 추적 (우리 코드) ${badge}${lc && lc.leads ? ` <span class="ads-muted">14일 문의 ${lc.leads}건 · 광고로 온 문의 ${lc.adLeads}건</span>` : ""}</summary>
      <p class="panel-hint">고객 홈페이지에 코드 한 줄을 붙이면, 네이버 광고로 들어온 손님이 <b>전화 · 카톡 · 톡톡 · 예약 버튼</b>을 누르거나 <b>상담 신청서</b>를 냈는지 키워드별로 셉니다.
        네이버 전환 추적이 없는 고객도 '문의가 나는 키워드'를 기준으로 판단할 수 있게 됩니다. 이름 · 전화번호 같은 개인정보는 받지 않습니다.
        <a href="/ads/guide/tracking#ours" target="_blank" rel="noopener">설치 안내 ↗</a>
        · <a href="${esc(trackUrl(c))}">구글 · 메타까지 구매 추적 한 번에 점검</a></p>
      ${code ? `<p><b>① 이 한 줄을 홈페이지 모든 화면의 &lt;head&gt; 안에 붙여 주세요</b></p>
      <pre class="code-block" data-select-all>${esc(code)}</pre>
      <p><button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(code)}">코드 복사</button>
        ${c.track_seen ? `<span class="ads-muted">마지막 신호 ${esc(stamp(c.track_seen))}</span>` : '<span class="ads-muted">붙인 뒤 그 홈페이지를 한 번 열면 여기 "작동 중"으로 바뀝니다 (몇 분 걸릴 수 있음)</span>'}</p>
      <p><b>② 네이버 광고시스템에서 '자동 추적 URL 파라미터'를 켜 주세요</b>, 그래야 어느 키워드로 온 손님인지 알 수 있습니다. (안 켜면 '네이버에서 온 손님'까지만 셉니다)</p>
      ${lc ? `<p>최근 14일: 광고 방문 <b>${lc.adVisits}</b> · 광고로 온 문의 <b>${lc.adLeads}</b> · 전체 문의 <b>${lc.leads}</b></p>` : ""}` : ""}
      <form method="post" action="/super/ads/client/${esc(c.customer_id)}/track" class="ads-client-grid">
        <label>문의 1건 가치 <small>(원 · 문의 1건이 평균 벌어 주는 매출. 모르면 0, 그러면 '문의당 비용'으로 키워드끼리 비교)</small><input type="number" name="lead_value" min="0" step="1000" value="${esc(c.lead_value || 0)}" inputmode="numeric" /></label>
        <label>완료 페이지 주소 <small>(선택 · 신청 완료 · 주문 완료 화면. 쉼표로 여러 개)</small><input type="text" name="done" maxlength="400" value="${esc(cleanDone(c.track_done).join(", "))}" placeholder="/thanks, /order/complete" /></label>
        <label>우리가 만든 랜딩페이지 <small>(선택 · 조직 주소 이름, 적으면 그 페이지에 코드가 자동으로 붙음)</small><input type="text" name="org" maxlength="80" value="${esc(c.track_org ? (orgSlugs.get(String(c.track_org)) || "") : "")}" placeholder="예: shop" /></label>
        <input type="hidden" name="lead_alert_set" value="1" />
        <label class="ads-check ads-wide-all"><input type="checkbox" name="lead_alert" value="1"${c.lead_alert ? " checked" : ""} /> 광고로 새 문의가 오면 사장님 메일로 알림 <small>(받을 메일로 10분 안에 · 하루 30통까지 · 빨리 연락할수록 계약률이 오름)</small></label>
        <div class="ads-client-toggles"><button class="btn btn-primary btn-xs">${c.track_key ? "저장" : "추적 코드 만들기"}</button></div>
      </form>
      ${c.track_key ? `<form method="post" action="/super/ads/client/${esc(c.customer_id)}/track" class="inline-form" data-confirm="문의 추적을 끌까요? 홈페이지에 붙은 코드가 더는 아무것도 보내지 않습니다.">
        <input type="hidden" name="op" value="off" /><button class="btn btn-ghost btn-xs">추적 끄기</button></form>` : ""}
    </details>`;
  };
  const orgSlugs = new Map();
  (await orgP).forEach((a, i) => { if (a) orgSlugs.set(String(orgIds[i]), a.slug); });
  const exps = new Map();
  for (const [id, e] of await expP) if (e) exps.set(id, e);
  const undos = await undosP;
  const shadow = await shadowP;
  const scores = new Map();
  (await scoreP).forEach((sc, i) => { if (sc) scores.set(autoCl[i].customer_id, sc); });
  const cuLog = await cuLogP, cuBy = new Map();
  for (const x of cuLog) { const v = cuBy.get(x.customerId) || { ask: 0, done: 0 }; v[x.ask ? "ask" : "done"]++; cuBy.set(x.customerId, v); }
  const risk = new Map(clients.map((c) => [c.customer_id, A.risksOf(c, wins.get(c.customer_id), Date.now(), undefined, undos.get(c.customer_id) || 0, cuBy.get(c.customer_id))]));
  const plans = await restPlans(db), liveNow = Object.keys(plans).length ? await getLive(db) : {}, offs = await offDoneMap(db, plans);      // 정해 둔 쉬는 기간: 끌 때 · 켤 때가 되면 맨 위에
  for (const c of clients) { const st = planStep(plans[nk(c)], { spent: (wins.get(c.customer_id) || {}).spent, live: liveNow[c.customer_id], off: offs[nk(c)] }); if (st) risk.get(c.customer_id).unshift({ key: "restplan", label: st.label, title: st.title, w: 6, why: [st.how] }); }
  const RCLS = { stopped: "badge-no", mailwrong: "badge-no", mailstop: "badge-wait", undoask: "badge-no", cundo: "badge-wait", stale: "badge-no", loss: "badge-no", alerts: "badge-no", undo: "badge-no", notrack: "badge-wait", churn: "badge-wait" };
  const riskBadges = (c) => risk.get(c.customer_id).map((r) => `<span class="badge ${RCLS[r.key] || "badge-muted"}"${r.why ? ` title="${esc(r.why.join(" · "))}"` : ""}>${esc(r.label)}</span>`).join(" ");
  const managers = [...new Set(clients.map((c) => c.manager).filter(Boolean))].sort();
  const sum = (k) => on.reduce((a, c) => a + (Number(c[k]) || 0), 0);
  const kpi = (k, v, u = "") => `<div class="kpi"><span class="kpi-k">${esc(k)}</span><b class="kpi-v">${v}${u ? `<small class="ads-kpi-unit">${esc(u)}</small>` : ""}</b></div>`;
  const profit = on.filter(A.marginKnown).reduce((a, c) => a + (Number(c.last_profit) || 0), 0);      // 기본 마진 25%로 낸 임시값은 더하지 않음

  // 켜면 좋은데 꺼져 있는 것: 설정 안쪽에 묻혀 며칠씩 그대로 남던 일 (한 고객 12-07~12 확장 운영 꺼짐 · 제외 키워드 잠김)
  const verified = await verifiedP;
  const plusOff = autoOn.filter((c) => !c.autopilot_plus);
  const autoTodo = [
    plusOff.length ? `<li><b>확장 운영이 꺼진 고객 ${plusOff.length}곳</b>: ${esc(plusOff.slice(0, 5).map((c) => c.name).join(", "))}${plusOff.length > 5 ? " 외" : ""}.
      새 광고 문구 · 홍보 문구 · 새 키워드 시험은 하지 않습니다. 고객 설정에서 '확장 운영'을 체크하면 시작합니다 (전환 추적이 없는 계정은 광고비 총액이 늘지 않음).</li>` : "",
    !verified.neg ? `<li><b>제외 키워드 자동 등록 확인 전</b>: '살 사람이 아닌 검색어'(무료 · 알바 등) 후보가 생기면 자동 운영이 하나만 등록해 보고
      네이버 목록에서 확인되면 스스로 풀립니다. 바로 풀려면 아무 고객 리포트의 '제외 키워드 후보'에서 하나를 '제외 키워드 등록'으로 눌러 주세요.</li>` : "",
  ].filter(Boolean).join("");
  const keyRisk = clients.some((c) => c.naver_creds) && !ctx.env.SESSION_SECRET_IS_WORKER && !ctx.env.ADS_CREDS_SECRET
    ? `<p class="flash flash-err">고객 네이버 키를 잠그는 열쇠(SESSION_SECRET)가 워커 Secret 이 아니라 데이터베이스에 있습니다. 데이터베이스 사본이 새면 키도 열릴 수 있으니,
       설정 · 보안 화면 안내대로 SESSION_SECRET(또는 ADS_CREDS_SECRET)을 Cloudflare 워커 Secret 으로 옮겨 주세요, 옮긴 뒤 고객 키는 다시 넣어야 합니다.</p>` : "";
  let missing = null;
  try { missing = JSON.parse((await D.getSetting(db, "ads_report_missing")) || "null"); } catch {}
  const todayK = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  // 빠른 시작, 리포트는 만들어지는데 발송이 꺼진 고객을 광고비 큰 순서로. 메일 · 마진 · 발송을 한 화면에서 한 번에
  const qs = clients.filter((c) => !c.enabled && !A.mailStopOf(c) && c.last_at).sort((a, b) => (Number(b.last_cost) || 0) - (Number(a.last_cost) || 0)).slice(0, 8);
  const askAgain = clients.filter((c) => !c.enabled && !A.mailStopOf(c) && askedLine(c).again).length;
  const quickPanel = qs.length ? `<details class="panel panel-fold" id="quick-start"><summary class="panel-title">빠른 시작, 리포트 발송 켜기 <span class="badge badge-wait">발송 꺼진 고객 ${clients.filter((c) => !c.enabled && !A.mailStopOf(c)).length}곳</span>${askAgain ? ` <span class="badge badge-no">다시 부탁할 고객 ${askAgain}곳</span>` : ""}</summary>
    <p class="panel-hint">광고비가 큰 곳부터 3~5곳만 먼저 켜 보세요. <b>메일 · 마진을 모르면 '부탁 문구 복사'</b>를 눌러 고객에게 카톡으로 보내세요, 고객이 직접 넣으면 발송이 저절로 켜집니다.
      이미 알고 있으면 여기 적고 한 번에 저장합니다. 자동 운영은 여기서 켜지 않습니다.</p>
    ${askAgain ? `<p class="flash flash-err">부탁한 지 ${ASK_WAIT_DAYS}일이 넘도록 링크를 안 열어 본 고객 ${askAgain}곳, 다시 보내거나 전화해 보세요.</p>` : ""}
    <form method="post" action="/super/ads/quick-start" class="ads-quick">
      <input type="hidden" name="_csrf" value="${esc(csrf)}" />
      <div class="ads-quick-head" aria-hidden="true"><span>고객 · 최근 28일 광고비</span><span>받을 메일</span><span>마진율 %</span><span>발송</span></div>
      ${qs.map((c, i) => `${i === 3 ? `<details class="ads-help"><summary>나머지 ${qs.length - 3}곳 더 보기</summary>` : ""}<div class="ads-quick-row"><input type="hidden" name="id" value="${esc(c.customer_id)}" />
        <div class="ads-quick-name"><b>${esc(c.name)}</b><span class="ads-muted ads-small">${won(c.last_cost)}${c.last_mode === "efficiency" ? (A.clientTracked(c) ? " · 클릭 효율로 판단" : A.clientPlatform(c) ? ` · 광고가 ${A.clientPlatform(c)}로 감` : " · 전환 추적 없음") : ""}</span>
          <span class="ads-quick-ask">${askButton(c, `${origin}/ads/r/${c.token}`, csrf)}<span class="ads-small ${askedLine(c).again ? "ads-down" : "ads-muted"}" data-asked-line="${esc(c.customer_id)}">${esc(askedLine(c).text)}</span></span></div>
        <label><span class="sr-only">${esc(c.name)} 받을 메일</span><input type="text" name="email_${esc(c.customer_id)}" value="${esc(c.email)}" placeholder="ceo@example.com" autocomplete="off" /></label>
        <label><span class="sr-only">${esc(c.name)} 마진율</span><input type="number" name="margin_${esc(c.customer_id)}" value="${c.margin_confirmed ? esc(c.margin) : ""}" placeholder="모름" min="1" max="100" step="0.5" inputmode="decimal" /></label>
        <label class="ads-check"><input type="checkbox" name="on_${esc(c.customer_id)}" value="1" /> 켜기</label></div>`).join("")}${qs.length > 3 ? "</details>" : ""}
      <div class="ads-client-toggles"><label class="ads-check"><input type="checkbox" name="confirmed" value="1" /> 적은 마진율은 고객에게 확인한 값입니다</label>
        <button class="btn btn-primary btn-sm">한 번에 저장</button></div>
    </form></details>` : "";
  // 광고가 멈춘 고객: 다른 무엇보다 먼저. 돈이 안 나가니 다른 표에서는 '조용한 고객'으로만 보인다
  const halted = clients.filter((c) => (wins.get(c.customer_id) || {}).stopped).sort((a, b) => (Number(b.last_cost) || 0) - (Number(a.last_cost) || 0));
  const urgent = await urgentP;
  const CAUSE = { charged: "충전했지만 아직 안 나감", balance: "비즈머니 부족", off: "켜진 광고 없음", unknown: "까닭 확인 필요" };
  // 할 일 표를 못 만든 리포트: 고객 화면에 가장 중요한 칸이 빠진 채라 다시 분석하는 단추를 둠
  const noPlan = (await A.noPlanIds(ctx.db).catch(() => [])).slice(0, 30);
  const askedFor = runReq && Date.now() - Date.parse(runReq.at) < 6 * 3600000 ? new Set(String(runReq.only || "").split(",")) : new Set();
  const noPlanPanel = noPlan.length ? `<section class="panel panel-accent" id="ads-noplan">
    <h2 class="panel-title">할 일이 빠진 리포트 <span class="badge badge-no">${noPlan.length}곳</span></h2>
    <p class="panel-hint">마지막 분석에서 '지금 할 일' 표를 만들지 못했습니다. 다시 분석하면 채워집니다. 광고는 바꾸지 않고, 고객에게 메일도 가지 않습니다 (시험 메일은 운영사 메일로만).</p>
    <p class="ads-small">${noPlan.slice(0, 15).map((id) => esc((clients.find((c) => String(c.customer_id) === id) || {}).name || id)).join(", ")}${noPlan.length > 15 ? ` 외 ${noPlan.length - 15}곳` : ""}</p>
    ${noPlan.some((id) => askedFor.has(id)) ? `<p class="ads-small"><b>다시 분석을 요청했습니다</b> (${esc(stamp(runReq.at))}). 한 곳에 2~3분쯤 걸립니다.</p>`
      : `<form method="post" action="/super/ads/run"><input type="hidden" name="mode" value="test" /><input type="hidden" name="only" value="${esc(noPlan.join(","))}" />
      <button class="btn btn-primary btn-sm">${noPlan.length}곳 다시 분석</button></form>`}</section>` : "";
  // 전환 0건이 이어지는데 자료만으로는 '정말 안 팔림'인지 '팔렸는데 못 셈'인지 모르는 것: 사람만 답할 수 있음
  const soldQ = await soldP, md = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`, soldWait = soldQ.filter((x) => !x.answer).length;
  const soldBtn = (x, v, t, cls) => `<form method="post" action="/super/ads/client/${esc(x.c.customer_id)}/sold" class="inline-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="from" value="${esc(x.from)}" />
      <input type="hidden" name="sold" value="${v}" /><button class="btn ${cls} btn-xs" aria-label="${esc(`${x.c.name} ${t}`)}">${t}</button></form>`;
  const soldPanel = soldQ.length ? `<section class="panel${soldWait ? " panel-accent" : ""}" id="ads-sold">
    <h2 class="panel-title">실제 주문이 있었나요? <span class="badge ${soldWait ? "badge-no" : "badge-wait"}">${soldWait ? `답을 기다림 ${soldWait}곳` : "답함"}</span></h2>
    <p class="panel-hint">네이버에 구매가 0건으로 이어지는 고객입니다. 정말 안 팔린 것인지, 팔렸는데 전환 추적이 못 센 것인지는 자료만으로 알 수 없습니다. 쇼핑몰 주문 내역을 보고 답해 주세요.
      <b>있었음</b>: 추적 고장으로 보고, 고칠 때까지 안 팔렸다는 이유로 줄이지 않습니다. <b>없었음</b>: 0건을 사실로 보고, 안 팔리는 키워드를 줄이거나 끕니다.</p>
    <ul class="ads-todo">${soldQ.map((x) => `<li><span class="ads-todo-k">${x.days}일째</span><div><b>${esc(x.c.name)}</b><span class="ads-sub2">${md(x.from)}부터 0건 (최근 이틀은 늦게 잡힐 수 있어 뺌) · 평소라면 ${x.miss.toFixed(x.miss < 10 ? 1 : 0)}건쯤 났을 기간 · 그동안 광고비 ${won(x.cost)}${
      x.answer ? ` · <b>${x.answer.sold ? "주문이 있었음" : "주문이 없었음"}</b>으로 답함 (${esc(stamp(x.answer.at))})${x.answer.sold ? ", 주문 완료 페이지의 전환 스크립트를 고쳐야 합니다" : ""}` : x.again ? " · 지난번에 '없었음'으로 답하셨습니다. 그 뒤로는 어땠나요?" : ""}</span></div>
      <span style="margin-left:auto">${soldBtn(x, "1", "있었음", "btn-ghost")} ${soldBtn(x, "0", "없었음", "btn-ghost")}</span></li>`).join("")}</ul></section>` : "";
  const haltPanel = halted.length ? `<section class="panel panel-accent" id="ads-halted">
    <h2 class="panel-title">광고가 멈춘 고객 <span class="badge badge-no">${halted.length}곳</span></h2>
    <p class="panel-hint">${A.STOP_DAYS}일 이상 광고비가 0원입니다. 일부러 끈 것인지 먼저 물어보세요. '안내 문구 복사'를 눌러 카톡으로 보내면 됩니다.</p>
    <ul class="ads-todo">${halted.map((c) => {
      const al = (urgent.get(c.customer_id) || {}).stopped || null, days = wins.get(c.customer_id).stopped;
      return `<li><span class="ads-todo-k">${days}일째</span><div><b>${esc(c.name)}</b><span class="ads-sub2">최근 28일 광고비 ${won(c.last_cost)}${al && CAUSE[al.cause] ? ` · ${CAUSE[al.cause]}` : ""}</span>${sentLine(sent[nk(c)], nk(c), "광고 멈춤")}</div>
      <div class="ads-todo-acts"><button type="button" class="btn btn-ghost btn-xs" ${sentAttrs(nk(c), "광고 멈춤", csrf)} data-copy="${esc(stoppedAsk(c, days, `${origin}/ads/r/${c.token}`, al, haltWords(A.haltFacts(wins.get(c.customer_id), al, (urgent.get(c.customer_id) || {}).cpc))))}">안내 문구 복사</button>${restForm(`n${c.customer_id}`, c.name, "일부러 쉬는 중", csrf, { to: "ads" })}</div></li>`;
    }).join("")}</ul></section>` : "";
  const restLine = rested.size ? `<p class="ads-small ads-muted">쉬는 중으로 표시해 알림을 뺀 고객 ${rested.size}곳: ${clients.filter((c) => rested.has(String(c.customer_id))).map((c) => esc(c.name)).join(", ")} · <a href="/super/channels#rest">표시 풀기</a></p>` : "";
  const backLine = backOn.length ? `<p class="flash flash-ok" id="ads-back">오늘 광고가 다시 나가기 시작했습니다: ${backOn.map((b) => `<b>${esc((clients.find((c) => String(c.customer_id) === b.id) || {}).name || b.id)}</b> (${b.days}일 만에, ${esc(stamp(b.at))} 확인)`).join(", ")}</p>` : "";
  // 멈추기 전에: 잔액이 곧 떨어질 고객(적게 남은 순) · 심사에서 반려된 광고가 있는 고객
  const byU = (k) => clients.filter((c) => (urgent.get(c.customer_id) || {})[k]).map((c) => ({ c, u: urgent.get(c.customer_id)[k], link: `${origin}/ads/r/${c.token}` }));
  const low = byU("balance").filter((x) => !halted.includes(x.c)).sort((a, b) => Number(a.u.daysLeft) - Number(b.u.daysLeft)), rej = byU("review");
  const soonRow = (k, x, sub, text, kind) => `<li><span class="ads-todo-k">${esc(k)}</span><div><b>${esc(x.c.name)}</b><span class="ads-sub2">${esc(sub)}</span>${sentLine(sent[nk(x.c)], nk(x.c), kind)}</div>
      <button type="button" class="btn btn-ghost btn-xs" style="margin-left:auto" ${sentAttrs(nk(x.c), kind, csrf)} data-copy="${esc(text)}">안내 문구 복사</button></li>`;
  const soonPanel = low.length || rej.length ? `<section class="panel" id="ads-soon">
    <h2 class="panel-title">미리 연락할 고객 <span class="badge badge-wait">${new Set([...low, ...rej].map((x) => x.c.customer_id)).size}곳</span></h2>
    <p class="panel-hint">충전금은 1시간마다 다시 확인해, 3일치 넘게 충전한 고객은 저절로 빠집니다. 반려된 광고는 다음 아침 리포트에서 바뀝니다.</p>
    <ul class="ads-todo">${low.map((x) => soonRow(Number(x.u.stoppedDays) > 0 ? "멈춤" : chargeWords(x.u).empty ? "바닥" : Number(x.u.daysLeft) < 1 ? "오늘" : `${Math.floor(Number(x.u.daysLeft))}일 뒤`, x, `충전금 ${won(x.u.bizmoney)} 남음${Number(x.u.stoppedDays) > 0 ? ` · 광고가 ${Number(x.u.stoppedDays)}일째 안 나감` : ""} · 하루 광고비 ${won(x.u.avgCost)}`, balanceAsk(x.c, x.u, x.link), Number(x.u.stoppedDays) > 0 ? "광고 멈춤" : chargeWords(x.u).k)).join("")}
    ${rej.map((x) => soonRow("반려", x, String(x.u.title || "네이버 심사에서 반려된 광고가 있음"), reviewAsk(x.c, x.link, x.u), "심사 반려")).join("")}</ul></section>` : "";
  // 바로 적용할 수 있는 것: 리포트를 하나씩 열지 않고 여기서 누름 (추천이 쌓이기만 하고 아무도 적용하지 않던 것)
  const ready = (await readyP).filter((x) => naverAdsReady(ctx.env) || x.c.naver_creds);
  const READY_BTN = { bid_down: "낮추기", off: "끄기", add_keyword: "등록" };
  const readyRow = (c, x) => `<li><div><b>${esc(x.title)}</b><span class="ads-sub2">${x.save > 0 ? `광고비 한 달 약 ${won(x.save)} 줄어듦 (어림) · ` : ""}${esc(x.why)}</span></div>
      <button type="button" class="btn btn-primary btn-xs" style="margin-left:auto" data-ready-url="/super/ads/client/${esc(c.customer_id)}/apply" data-ready-id="${esc(x.itemId)}" data-ready-op="${esc(x.op)}" data-csrf="${esc(csrf)}" aria-label="${esc(`${c.name} ${x.title} ${READY_BTN[x.op]}`)}">${READY_BTN[x.op]}</button></li>`;
  const readyN = ready.reduce((a, x) => a + x.items.length, 0);
  const readyPanel = readyN ? `<section class="panel" id="ads-ready">
    <h2 class="panel-title">바로 적용할 수 있는 것 <span class="badge badge-wait">${ready.length}곳 · ${readyN}개</span></h2>
    <p class="panel-hint">누르면 네이버의 지금 값을 읽어 무엇이 어떻게 바뀌는지 먼저 보여 드리고, 확인을 눌러야 바뀝니다. 바꾼 것은 고객 리포트의 조치 기록에서 되돌릴 수 있습니다. 입찰가를 낮추면 광고로 오는 손님도 조금 줄 수 있습니다.</p>
    ${ready.map((x, i) => `<details class="ads-help"${i ? "" : " open"}><summary><b>${esc(x.c.name)}</b> ${x.items.length}개${x.save > 0 ? ` · 광고비 한 달 약 ${won(x.save)} 줄어듦 (어림)` : ""}</summary>
      <ul class="ads-todo">${x.items.map((it) => readyRow(x.c, it)).join("")}</ul></details>`).join("")}</section>` : "";
  // 오늘 손볼 곳, 고객마다 가장 급한 한 가지(높은 경고 · 끌 키워드 · 예산 옮기기 · 올릴 키워드). 광고비 큰 순서로 10곳
  const todoRows = [];
  const poolMap = await poolP, poolReps = pool.map((c) => poolMap.get(String(c.customer_id)) || null);
  const contact = new Set([...halted, ...low.map((x) => x.c)].map((c) => c.customer_id));      // 위 두 칸에 이미 나온 고객
  for (const [pi, c] of pool.entries()) {
    if (halted.includes(c)) continue;                       // 멈춘 광고는 다시 켜는 것이 먼저
    const r = poolReps[pi];
    if (!r) continue;
    const its = (Array.isArray(r.items) ? r.items : []).filter((i) => i && Number(i.cost) > 0);
    const top = (v, k) => its.filter((i) => i.verdict === v).sort((x, y) => (Number(y[k]) || 0) - (Number(x[k]) || 0))[0];
    const hi = (Array.isArray(r.alerts) ? r.alerts : []).find((x) => x && x.level === "높음" && !contact.has(c.customer_id));
    const stop = top("중단 검토", "cost"), shift = Array.isArray(r.budgetShift) ? r.budgetShift[0] : null, up = top("증액", "profit");
    const what = hi ? ["경고", hi.title] : stop ? ["끄기", `'${stop.name || "이름 없는 항목"}' 광고 끄기 검토, 광고비 ${won(stop.cost)}`]
      : shift ? ["예산", `'${shift.from || "캠페인"}' → '${shift.to || "캠페인"}' 하루 ${won(shift.amount)}`] : up ? ["올리기", `'${up.name || "이름 없는 항목"}' 입찰가 올리기`] : null;
    if (what) todoRows.push({ c, k: what[0], t: what[1] });
  }
  const todoPanel = todoRows.length ? `<section class="panel" id="today-todo">
    <h2 class="panel-title">오늘 손볼 곳 <span class="badge badge-muted">${todoRows.length}곳</span></h2>
    <p class="panel-hint">고객마다 가장 급한 한 가지. '열기'에서 바로 적용합니다.</p>
    <ul class="ads-todo">${todoRows.map((x) => `<li><span class="ads-todo-k">${esc(x.k)}</span><div><b>${esc(x.c.name)}</b>
      <span class="ads-sub2">${esc(x.t)}</span></div><a class="btn btn-ghost btn-xs" style="margin-left:auto" href="${esc(`${origin}/ads/r/${x.c.token}`)}" target="_blank" rel="noopener noreferrer">열기 ↗</a></li>`).join("")}</ul></section>` : "";
  const missingPanel = missing && missing.date === todayK && missing.missing ? `<section class="panel panel-accent" id="report-missing">
    <h2 class="panel-title">오늘 리포트 누락 <span class="badge badge-no">${esc(missing.missing)}곳</span></h2>
    <p class="panel-hint">${esc(missing.cause)}</p><p class="ads-small">받지 못한 고객: ${esc((missing.names || []).join(", "))}${missing.missing > 10 ? " 외" : ""}</p>
    <p class="ads-small">원인을 고치면 내일 아침 자동 실행에서 정상으로 나갑니다. 오늘 꼭 보내야 하면 GitHub → Actions → naver-ads-report 를 mode=send 로 직접 실행하세요 (이미 받은 고객에게는 두 번 가지 않음). 아래 '지금 실행'은 시험 실행이라 고객에게 보내지 않습니다.</p></section>` : "";
  // 멈춤 의심: 자동 운영의 일이 며칠째 같은 이유로(또는 이유 없이) 아무것도 못 하고 있는 곳 (A.noteTaskState)
  const TASK_NAME = { undo: "역효과 되돌리기", bids: "입찰가", abtest: "지는 문구 끄기", negatives: "제외 키워드", shift: "예산 옮기기", copy: "새 문구", expand: "새 키워드", budget: "예산" };
  const nameOf = new Map(clients.map((c) => [String(c.customer_id), c.name]));
  const stuckPanel = stuck.length ? `<section class="panel panel-accent" id="stuck">
    <h2 class="panel-title">멈춤 의심 <span class="badge badge-no">${stuck.length}건</span></h2>
    <p class="panel-hint">자동 운영의 일이 ${A.STUCK_DAYS}일 넘게 같은 이유로 아무것도 못 하고 있습니다. 조건이 이 계정에 맞지 않아 영영 안 풀리는 경우가 많으니, 이유를 보고 고치세요. '사람 결정 필요'(마진율을 넣어 주셔야 풀림)와 '오류'(프로그램이 도중에 끊김)는 첫날부터 보입니다.</p>
    <ul class="ads-todo">${stuck.slice(0, 20).map((x) => `<li><span class="ads-todo-k">${x.human ? "사람 결정 필요" : x.fault ? "오류" : `${esc(x.days)}일째`}</span><div><b>${esc(nameOf.get(x.customerId) || x.customerId)} · ${esc(TASK_NAME[x.task] || x.task)}</b>
      <span class="ads-sub2">${esc(x.reason)} (${esc(x.since)}부터)</span></div></li>`).join("")}</ul></section>` : "";
  // 작동 점검: 오류 없이 조용히 아무 결과도 못 내는 기능 (A.featurePulse)
  const pulse = await pulseP;
  const dropPanel = pulse && pulse.dropped.length ? `<section class="panel panel-accent" id="pulse-drop">
    <h2 class="panel-title">일부 업체에서 멈춘 기능 <span class="badge badge-no">${pulse.dropped.length}개</span></h2>
    <p class="panel-hint">며칠 동안 계속 나오던 결과가 오늘 여러 업체에서 한꺼번에 사라졌습니다. 기준을 일부러 바꾼 것이 아니면 담당 개발자에게 알려 주세요.</p>
    ${pulse.dropped.map((x) => `<p class="ads-small"><b>${esc(x.name)}</b> 평소 ${esc(x.usual)}곳 → 오늘 ${esc(x.left)}곳 · 사라진 곳: ${esc(x.lost.join(", "))}</p>`).join("")}</section>` : "";
  const pulsePanel = pulse && pulse.dead.length ? `<section class="panel panel-accent" id="pulse">
    <h2 class="panel-title">조용히 안 도는 기능 <span class="badge badge-no">${pulse.dead.length}개</span></h2>
    <p class="panel-hint">오류는 없지만, 최근 리포트 ${esc(pulse.clients)}곳 가운데 한 곳에서도 결과가 나오지 않은 기능입니다. 조건이 실제 계정에 맞지 않거나 자료가 끊긴 것이니 담당 개발자에게 알려 주세요.</p>
    <p class="ads-small">${esc(pulse.dead.join(", "))}</p></section>` : "";
  const modePanel = modeChg.length ? `<section class="panel" id="mode-change">
    <h2 class="panel-title">판단 기준이 바뀐 고객 <span class="badge badge-wait">최근 7일 ${modeChg.length}곳</span></h2>
    <p class="panel-hint">전환이 잡히기 시작하거나 끊기면 AI 가 판단하는 기준이 바뀝니다. 바뀐 뒤 자동 운영이 무엇을 쉬는지 첫 리포트를 한 번 확인하세요 (마진율 확인이 필요할 수 있음).</p>
    <ul class="ads-todo">${modeChg.slice(0, 20).map((x) => `<li><span class="ads-todo-k">${esc(String(x.at).slice(5))}</span><div><b>${esc(nameOf.get(x.customerId) || x.customerId)}</b>
      <span class="ads-sub2">${esc(x.fromName)} → ${esc(x.toName)}</span></div></li>`).join("")}</ul></section>` : "";
  const cuAsk = cuLog.filter((x) => x.ask).length;
  const cuClient = new Map(clients.map((c) => [c.customer_id, c]));
  const undoPanel = cuLog.length ? `<section class="panel" id="client-undo">
    <h2 class="panel-title">고객이 되돌린 것 ${cuAsk ? `<span class="badge badge-no">연락 필요 ${cuAsk}건</span> ` : ""}<span class="badge badge-muted">최근 ${A.CLIENT_UNDO_VIEW_DAYS}일 되돌림 ${cuLog.length - cuAsk}건</span></h2>
    <p class="panel-hint">고객이 리포트에서 자동 운영이 바꾼 것을 직접 되돌린 기록입니다. '연락 필요'는 되돌리면 광고비가 한도를 넘어 막힌 것이라, 고객과 이야기한 뒤 리포트의 조치 기록에서 되돌려 주세요. 되돌리면 이 목록에서 빠집니다.</p>
    <ul class="ads-todo">${cuLog.slice(0, 20).map((x) => { const c = cuClient.get(x.customerId); return `<li><span class="ads-todo-k">${esc(stamp(x.at).split(" ")[0])}</span><div>
      ${x.ask ? '<span class="badge badge-no">연락 필요</span> ' : ""}<b>${c ? `<a href="/ads/r/${esc(c.token)}" target="_blank" rel="noopener">${esc(c.name || x.customerId)}</a>` : esc(x.customerId)}</b>
      <span class="ads-sub2">${esc(x.name)} · ${esc(x.action)}${x.change ? ` (입찰가 ${Number(x.change.before).toLocaleString("ko-KR")}원 → ${Number(x.change.after).toLocaleString("ko-KR")}원)` : ""}${x.ask ? "을 되돌리고 싶어 함" : "을 되돌림"}</span></div></li>`; }).join("")}</ul>${cuLog.length > 20 ? `<p class="panel-hint">외 ${cuLog.length - 20}건</p>` : ""}</section>` : "";
  const mailOn = await mailOnP;
  const autoPanel = autoOn.length || autoPaused ? `<section class="panel${autoPaused ? " panel-accent" : ""}" id="autopilot">
    <h2 class="panel-title">자동 운영 <span class="badge ${autoPaused ? "badge-no" : "badge-ok"}">${autoPaused ? "전체 멈춤" : "작동 중"}</span></h2>
    <p class="panel-hint">켜진 고객 ${autoOn.length}곳 (확장 운영 ${autoOn.filter((c) => c.autopilot_plus).length}곳). ${autoPaused
      ? "지금은 모든 고객의 자동 운영이 멈춰 있습니다. 리포트 · 메일은 그대로 나갑니다."
      : "네이버 정책 변경 등 이상한 일이 생기면 아래 단추로 모든 고객의 자동 운영을 한 번에 멈출 수 있습니다."}</p>
    <p class="panel-hint" id="mail-auto-on">아침 메일의 '자동 운영 켜기'로 고객이 직접 켠 곳: 최근 30일 <b>${mailOn}곳</b></p>
    ${autoTodo && !autoPaused ? `<div class="flash flash-warn" id="autopilot-todo"><p><b>켜면 성과가 더 나는데 꺼져 있는 것</b></p><ul class="ads-small">${autoTodo}</ul></div>` : ""}
    <form method="post" action="/super/ads/autopilot-pause" class="inline-form"${autoPaused ? "" : ` data-confirm="모든 고객의 자동 운영을 멈출까요? 리포트 · 메일은 그대로 나갑니다."`}>
      <input type="hidden" name="pause" value="${autoPaused ? "0" : "1"}" />
      <button class="btn ${autoPaused ? "btn-primary" : "btn-ghost"} btn-sm">${autoPaused ? "자동 운영 다시 시작" : "자동 운영 전체 멈춤"}</button></form>
  </section>` : "";
  // 준비 순서: 빨간 경고 상자를 늘어놓는 대신, 무엇이 끝났고 다음에 무엇을 하면 되는지 한 줄씩
  const setup = [
    [hasKey, "연동 키 발급", "아래 '연동 키 발급'을 누르고, 나온 키를 GitHub 에 넣습니다."],
    [naverAdsReady(ctx.env) || clients.some((c) => c.naver_creds), "네이버 광고 키 넣기",
      "업체마다 네이버 광고시스템 → 도구 → SA API 사용 관리의 액세스라이선스 · 비밀키를 '고객 추가'에 고객번호와 함께 넣습니다."],
    [clients.some((c) => A.isManaged(c)), "AI 관리 켜기", "고객 카드에서 'AI 관리 켜기'를 누르면 매일 아침 분석이 그 고객에게 돕니다."],
    [!!lastRun, "첫 자동 실행", "매일 아침 8시에 저절로 돕니다. 기다리지 않으려면 아래 '지금 실행'을 누릅니다."],
  ];
  const setupList = prepList(setup);
  // 마지막 연결 점검: 매일 자동 실행 줄만 지금 상태로 바꿔 보여 줌. 7일이 지난 결과는 접어 둠
  const connRows = conn && Array.isArray(conn.rows) ? conn.rows.map((r) => (r && r.label === A.DAILY_RUN_LABEL ? A.dailyRunRow(lastRun) : r)).filter(Boolean) : null;
  const connBad = connRows ? connRows.filter((r) => r.s !== "ok").length : 0, connOld = !!connRows && Date.now() - Date.parse(conn.at) > 7 * 86400000;
  const keyPanel = `<section class="panel" id="sync">
    <h2 class="panel-title">자동 실행 ${prepBadge(setup)}</h2>
    <p class="panel-hint">매일 아침 GitHub 자동 실행이 고객 목록과 리포트를 이 사이트에 올립니다.${hasKey ? ` 키 발급 ${esc(stamp(keyAt))}` : ""}${lastRun ? ` · 마지막 실행 <b>${esc(stamp(lastRun))}</b>` : ""}</p>
    ${setupList}
    ${tokenWarn ? `<p class="flash flash-err"><b>${esc(tokenWarn)}</b></p>` : ""}
    ${lastRun ? runSummaryLine(runSum) : ""}
    ${shadow.all && shadow.all.n ? `<p class="ads-small" title="자동 운영이 꺼진 고객에게 '켜져 있었다면 했을 조치'를 기록만 하고(광고는 그대로) 4주 뒤 실제 성과로 채점합니다">${esc(A.shadowLine(shadow.all))}<br>${esc(A.learningLine(shadow.all))} <span class="ads-muted">(자동 운영 꺼진 고객 전체)</span></p>` : ""}
    ${agency ? `<p class="panel-hint">연결된 네이버 계정: <b>${agency.loginId ? esc(agency.loginId) : "아이디 확인 중"}</b>${agency.customerId ? ` (고객번호 ${esc(agency.customerId)})` : ""}
     , 이 키가 '관리 중인 광고주'로 보는 업체는 1시간 안에 아래 목록에 저절로 생깁니다. 네이버 화면의 '운영 관리 권한'만으로는 보이지 않을 수 있어, 그런 업체는 그 업체 계정의 키를 '고객 추가'에 넣어 주세요.
      ${agency.loginId ? "" : "네이버가 아이디를 알려 주지 않아 고객번호만 보입니다. 네이버 광고시스템 → 도구 → SA API 사용 관리의 CUSTOMER_ID 와 같으면 그 계정입니다."}</p>` : ""}
    ${issued ? `<div class="ads-issued">
      <p><b>새 연동 키입니다. 이 화면을 벗어나면 다시 볼 수 없습니다.</b> 지금 복사해 두세요.</p>
      <pre class="code-block" data-select-all>${esc(issued)}</pre>
      <ol class="ads-steps">
        <li>GitHub 저장소 → <b>Settings → Secrets and variables → Actions</b> 로 갑니다.</li>
        <li><b>DASHBOARD_TOKEN</b> 에 위 키를 붙여넣습니다 (있으면 <b>Update</b>).</li>
        <li><b>DASHBOARD_URL</b> 에는 이 사이트 주소 <code>${esc(origin)}</code> 를 넣습니다.</li>
      </ol></div>` : ""}
    <form method="post" action="/super/ads/sync-token" class="inline-form"${hasKey ? ` data-confirm="새 키를 만들면 예전 키는 바로 못 씁니다. GitHub 의 DASHBOARD_TOKEN 도 새 키로 바꿔야 합니다. 계속할까요?"` : ""}>
      <button class="btn ${hasKey ? "btn-ghost" : "btn-primary"} btn-sm">${hasKey ? "연동 키 새로 발급" : "연동 키 발급"}</button></form>
    ${hasKey ? `<form method="post" action="/super/ads/run" class="inline-form ads-runform">
      <label class="ads-small">지금 실행 <select name="mode"><option value="test">시험 실행 (메일은 내 메일로만)</option><option value="check">연결 점검</option><option value="send">실제 실행 (광고를 손봄)</option></select></label>
      <label class="ads-check ads-small" title="실제 실행을 고를 때만 필요합니다, 자동 운영이 켜진 고객의 광고를 지금 바꾸고, 메일 발송이 켜진 고객에게 리포트를 보냅니다 (오늘 이미 받은 고객은 건너뜀)"><input type="checkbox" name="confirm" value="1" /> 실제 실행이면: 광고를 실제로 바꿉니다</label>
      <label class="ads-check ads-small"><input type="checkbox" name="learn" value="1" checked /> 과거 데이터 학습도</label>
      <button class="btn btn-primary btn-sm">지금 실행</button>
      <span class="ads-small ads-muted">${runReq && runReq.at && !runReq.startedAt && Date.now() - Date.parse(runReq.at) < 86400000
        ? `요청됨 ${esc(stamp(runReq.at))}, 10~15분 안에 시작`
        : runReq && runReq.startedAt ? `마지막 요청 시작 ${esc(stamp(runReq.startedAt))}` : "GitHub 에 들어가지 않고 시작합니다 (보통 10~15분 뒤)"}</span></form>` : ""}
    <form method="post" action="/super/ads/connection-check" class="inline-form">
      <button class="btn btn-ghost btn-sm">연결 점검</button>
      <span class="ads-small ads-muted">키와 자동 실행이 되는지 읽기만 해서 확인</span></form>
    ${connRows ? `<details class="ads-conn"${connBad && !connOld ? " open" : ""}><summary><b>마지막 연결 점검</b> <span class="badge ${connBad ? "badge-wait" : "badge-ok"}">${connBad ? `볼 것 ${connBad}개` : "모두 정상"}</span>
        <span class="ads-small ads-muted">${esc(stamp(conn.at))} · ${connRows.length}개 확인${connOld ? ", 오래된 결과라 지금과 다를 수 있어요. '연결 점검'을 누르면 새로 봐요" : ""}</span></summary>
      <ul class="ads-connrows">${connRows.map((r) => `<li><span aria-hidden="true">${r.s === "ok" ? "✅" : r.s === "warn" ? "⚠️" : "❌"}</span><b>${esc(r.label)}</b><span>${esc(r.msg)}</span></li>`).join("")}</ul></details>` : ""}
  </section>`;

  const row = (c) => {
    const link = `${origin}/ads/r/${c.token}`;
    const last = !c.last_at ? "아직 리포트가 없습니다" : [
      `최근 28일 광고비 <b>${won(c.last_cost)}</b>`,
      ...(c.last_mode === "profit" ? [A.marginKnown(c) ? `실제 이익 <b class="${c.last_profit >= 0 ? "ads-up" : "ads-down"}">${won(c.last_profit)}</b>` : "실제 이익은 마진 확인 전"] : []),
      ...(c.last_mode === "profit" || Number(c.last_sales) > 0 ? [`전환매출 <b>${won(c.last_sales)}</b>`] : []),
      `${esc(stamp(c.last_at))} 분석`].map((x) => `<span>${x}</span>`).join("");
    const search = `${c.name} ${c.naver_name} ${c.login_id} ${c.customer_id} ${c.manager || ""}`.toLowerCase();
    let diag = [];
    try { diag = c.last_diag ? JSON.parse(c.last_diag) : []; } catch {}
    const rk = risk.get(c.customer_id), ready = A.readinessOf(c, naverAdsReady(ctx.env));
    const todos = cardTodos(rk, ready.steps);
    const stopDays = (wins.get(c.customer_id) || {}).stopped || 0, al = (urgent.get(c.customer_id) || {}).stopped || null;
    const managedForm = `<form method="post" action="/super/ads/client/${esc(c.customer_id)}/managed" class="inline-form ads-managed"><input type="hidden" name="on" value="${A.isManaged(c) ? "0" : "1"}" />
          <button class="btn btn-ghost btn-xs">AI 관리 ${A.isManaged(c) ? "끄기" : "켜기"}</button></form>`;
    return `<article class="ads-client${c.enabled ? " is-on" : ""}" id="c-${esc(c.customer_id)}" data-search="${esc(search)}" data-manager="${esc(c.manager || "")}">
      <button type="button" class="ads-client-fold" data-client-fold aria-expanded="false"><b>${esc(c.name)}</b><span class="ads-client-cost">${c.last_at ? won(c.last_cost) : "리포트 없음"}</span>${nextLine(todos, !!c.autopilot)}</button>
      <div class="cc-head">
        <div class="ads-client-id"><b class="ads-client-name">${esc(c.name)}</b>
          <div class="ads-muted ads-small">네이버 ${esc(c.naver_name)}${c.login_id && c.login_id !== c.naver_name ? ` · ${esc(c.login_id)}` : ""} · 광고 계정 번호 ${esc(c.customer_id)}</div>
          ${renameBlock(c, (urgent.get(String(c.customer_id)) || {}).places)}</div>
        <div class="cc-acts">
          <a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" title="운영사로 로그인한 채 열면 추천마다 '적용' 단추가 보입니다">리포트 열기 ↗</a>
          <button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(link)}">고객 링크 복사</button></div>
      </div>
      <div class="cc-tabs" role="tablist" aria-label="${esc(c.name)}">${[["now", "할 일"], ["set", "설정"], ["etc", "관리"]].map(([k, v], i) => `<button type="button" role="tab" data-cc-tab="${k}" aria-selected="${i ? "false" : "true"}">${v}${k === "now" && todos.length ? ` <i>${todos.length}</i>` : ""}</button>`).join("")}</div>
      <div class="cc-panel" data-cc-panel="now">
        <p class="cc-nums">${last}</p>
        ${todoBox(todos, {
    ...(stopDays ? { stopped: `<button type="button" class="btn btn-ghost btn-xs" ${sentAttrs(nk(c), "광고 멈춤", csrf)} data-copy="${esc(stoppedAsk(c, stopDays, link, al, haltWords(A.haltFacts(wins.get(c.customer_id), al, (urgent.get(c.customer_id) || {}).cpc))))}">고객에게 물어볼 문구 복사</button>` } : {}),
    restplan: switchLink(c.customer_id), on: managedForm, })}
        ${stateBox([["AI 관리", A.isManaged(c)], ["자동 운영", !!c.autopilot], ["고객 메일", !!c.enabled]])}
      <div class="ads-client-quick">
        ${A.clientTodo(c).length ? `${askButton(c, link, csrf)}<span class="ads-small ads-muted" data-asked-line="${esc(c.customer_id)}">${esc(askedLine(c).text)}</span>` : ""}
        <form method="post" action="/super/ads/run" class="inline-form"><input type="hidden" name="mode" value="test" />
          <input type="hidden" name="only" value="${esc(c.customer_id)}" />
          <button class="btn btn-ghost btn-xs" title="이 고객만 지금 시험 분석 (메일은 운영사에게만 · 광고는 안 바꿈), 3~5분">지금 다시 분석</button>
          ${runReq && String(runReq.only || "").split(",").includes(String(c.customer_id)) && Date.now() - Date.parse(runReq.at) < 86400000
            ? `<span class="ads-small ${runReq.startedAt ? "ads-up" : "ads-muted"}">${runReq.startedAt
              ? `분석 시작됨 ${esc(stamp(runReq.startedAt))}, 5~15분 뒤 '대시보드 열기'에서 확인`
              : `요청됨 ${esc(stamp(runReq.at))}, 곧 시작`}</span>` : ""}</form>
        ${actCounts.get(c.customer_id) ? `<span class="ads-small">조치 기록 <b>${actCounts.get(c.customer_id)}건</b> (효과는 리포트에서)</span>` : ""}
      </div>
      </div>
      <div class="cc-panel" data-cc-panel="set" data-client-more>
      <form method="post" action="/super/ads/client/${esc(c.customer_id)}" class="ads-client-form cc-set" novalidate>
        <details class="cc-sec" data-sec="basic" open><summary>기본 정보 <span>이름 · 메일 · 마진율</span></summary>
        <div class="ads-client-grid">
        <label>표시 이름<input type="text" name="name" value="${esc(c.name)}" maxlength="100" /></label>
        <label class="ads-wide">받을 메일 <small>쉼표로 여러 개</small><input type="text" name="email" value="${esc(c.email)}" maxlength="300" placeholder="ceo@example.com" autocomplete="off" /></label>
        <label>마진율 %<input type="number" name="margin" value="${esc(c.margin)}" min="1" max="100" step="0.5" inputmode="decimal" /></label>
        <label class="ads-check ads-wide-all"><input type="checkbox" name="margin_confirmed" value="1"${c.margin_confirmed ? " checked" : ""} /> 마진율을 고객에게 확인함 <small>확인하기 전에는 자동 운영이 쉽니다. 고객이 링크에서 직접 넣으면 저절로 체크됩니다.</small></label>
        <label class="ads-check ads-wide-all"><input type="checkbox" name="margin_unknown" value="1"${c.margin_unknown && !c.margin_confirmed ? " checked" : ""} /> 마진율을 몰라요, 이전 성과보다 좋게 <small>시작 전 성과를 기준으로 그보다 좋아지게 운영합니다. 팔리는 키워드는 끄지 않습니다${A.parseBaseline(c.baseline) ? ` · 기준선 ROAS ${esc(A.parseBaseline(c.baseline).roas)}% (${esc(A.parseBaseline(c.baseline).since)}~${esc(A.parseBaseline(c.baseline).until)})` : " · 기준선은 첫 리포트로 잡힘"}</small></label>
        ${A.parseBaseline(c.baseline) ? `<label class="ads-check ads-wide-all"><input type="checkbox" name="rebaseline" value="1" /> 기준선 다시 잡기 <small>지금 리포트의 최근 성과로, 성수기 · 비수기로 기준이 틀어졌을 때</small></label>` : ""}
        </div></details>
        <details class="cc-sec" data-sec="run"><summary>운영 방식 <span>메일 발송 · 자동 운영 · 목표</span></summary>
        <div class="cc-checks">
          <label class="ads-check"><input type="checkbox" name="enabled" value="1"${c.enabled ? " checked" : ""} /> <b>고객에게 리포트 메일 보내기</b><small>체크하면 '받을 메일'로 보냅니다. 끄면 아무 메일도 가지 않습니다.</small></label>
          <label class="ads-check"><input type="checkbox" name="autopilot" value="1"${c.autopilot ? " checked" : ""} /> <b>자동 운영</b><small>AI 가 매일 아침 입찰가를 고치고, 손해만 나는 키워드와 진 문구를 끕니다. 나빠진 것은 되돌립니다. 고객 동의를 받은 뒤 켜 주세요.</small></label>
          <label class="ads-check"><input type="checkbox" name="autopilot_plus" value="1"${c.autopilot_plus ? " checked" : ""} /> <b>확장 운영</b><small>자동 운영에 더해 새 문구 · 새 키워드를 시험하고, 돈 버는 캠페인의 예산을 올립니다. 자동 운영이 켜져 있어야 합니다.</small></label>
        </div>
        <div class="ads-client-grid">
        <label>발송 주기<select name="frequency">${Object.entries(A.FREQUENCIES).map(([k, v]) => `<option value="${k}"${(c.frequency || "daily") === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
          <label>목표<select name="goal"><option value="profit"${c.goal === "growth" ? "" : " selected"}>이익 최대</option><option value="growth"${c.goal === "growth" ? " selected" : ""}>매출 성장 (손익분기까지 키움)</option></select></label>
        <label>인정할 전환<select name="conv_basis">${Object.entries(A.CONV_BASES).map(([k, v]) => `<option value="${k}"${(c.conv_basis || "purchase") === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
        </div></details>
        <details class="cc-sec ads-client-adv" data-sec="fine"><summary>더 세밀한 설정 <span>업체명 키워드 · 광고비 한도 · 연락처 · 다른 매체 · 네이버 키</span></summary>
          <div class="ads-client-grid">
        <label class="ads-wide">업체명 키워드 <small>이 말이 든 키워드는 AI 가 끄지 않게 보호합니다. 여러 개면 쉼표로, 보호하지 않으려면 '없음'. 지금 보호하는 말: ${esc(A.brandTerms(c).join(", ") || "없음")}</small><input type="text" name="brand_terms" value="${esc(c.brand_terms || "")}" maxlength="300" placeholder="비우면 상호로 판단" autocomplete="off" /></label>
        <label>자연구매 %<input type="number" name="organic" value="${esc(c.organic)}" min="0" max="90" step="1" inputmode="decimal" /></label>
        <label>최소 클릭<input type="number" name="min_clicks" value="${esc(c.min_clicks)}" min="1" max="100000" step="1" inputmode="numeric" /></label>
        <label>반품·취소율 % <small>비우면 스마트스토어 연결 시 자동</small><input type="number" name="refund_rate" value="${esc(c.refund_rate || "")}" min="0" max="80" step="0.5" inputmode="decimal" /></label>
        <label>서비스 시작일 <small>성과 비교 기준</small><input type="date" name="started_at" value="${esc(c.started_at || "")}" /></label>
        <label>최고 입찰가 <small>적용 한도 · 0=없음</small><input type="number" name="max_bid" value="${esc(c.max_bid || 0)}" min="0" max="100000" step="10" inputmode="numeric" /></label>
        <label>자동 운영 주간 광고비 증가 한도 <small>+%, 고객 동의 범위 · 줄이는 쪽은 한도 없음</small><input type="number" name="spend_guard" value="${esc(c.spend_guard || 15)}" min="5" max="50" step="1" inputmode="numeric" /></label>
        <label>하루 광고비 상한 <small>원, 부가세 포함 · 0=없음, 이 위로는 자동으로 안 늘림</small><input type="number" name="max_daily_cost" value="${esc(c.max_daily_cost || 0)}" min="0" step="1000" inputmode="numeric" /></label>
        <label>목표 ROAS % <small>실제 ROAS 기준 · 0=없음 · 이익은 나도 목표에 못 미치면 조금 낮춤</small><input type="number" name="target_roas" value="${esc(c.target_roas || 0)}" min="0" max="5000" step="10" inputmode="numeric" /></label>
        <label>휴대폰 <small>알림톡</small><input type="tel" name="phone" value="${esc(c.phone || "")}" maxlength="20" placeholder="010-0000-0000" autocomplete="off" /></label>
        <label>담당자<input type="text" name="manager" value="${esc(c.manager || "")}" maxlength="40" placeholder="예: 김대리" /></label>
        <label>메타 광고 계정 ID<input type="text" name="meta_account_id" value="${esc(c.meta_account_id || "")}" maxlength="30" placeholder="act_1234567890" autocomplete="off" /></label>
        <label>구글 광고 고객 ID<input type="text" name="google_customer_id" value="${esc(c.google_customer_id || "")}" maxlength="14" placeholder="123-456-7890" autocomplete="off" /></label>
        <label class="ads-wide ads-memo">메모 <small>운영사만 봅니다</small><input type="text" name="memo" value="${esc(c.memo)}" maxlength="500" /></label>
          </div>
          <div class="ads-client-toggles">
          <label class="ads-check"><input type="checkbox" name="vat" value="1"${c.vat ? " checked" : ""} /> 광고비에 부가세 10% 더하기</label>
          <label class="ads-check"><input type="checkbox" name="alimtalk" value="1"${c.alimtalk ? " checked" : ""} /> 알림톡도 보내기</label>
          <label class="ads-check" title="추천을 따르는 쪽(실험군)과 그대로 두는 쪽(대조군)을 나눠 효과를 잽니다"><input type="checkbox" name="experiment" value="1"${c.experiment ? " checked" : ""} /> 효과 검증 실험 켜기</label>
          <details class="ads-small"><summary>네이버 API 키 (이 광고 계정 전용) ${c.naver_creds ? '<span class="badge badge-ok">저장됨</span>' : '<span class="badge badge-muted">없음, 대행사 키 사용</span>'}</summary>
            <p class="panel-hint">광고 계정 → 도구 → SA API 사용 관리. 저장하면 잠가 두고 다시 보여 주지 않습니다. 바꿀 때만 두 칸을 다시 채우세요.</p>
            <label>액세스라이선스 <input type="password" name="naver_api_key" autocomplete="new-password" data-lpignore="true" data-1p-ignore /></label>
            <label>비밀키 <input type="password" name="naver_secret" autocomplete="new-password" data-lpignore="true" data-1p-ignore /></label>
            ${c.naver_creds ? '<label class="ads-check"><input type="checkbox" name="naver_creds_clear" value="1" /> 저장된 키 지우기</label>' : ""}
          </details>
          </div>
        </details>
        <div class="cc-save"><button class="btn btn-primary btn-sm">설정 저장</button></div>
      </form>
      </div>
      <div class="cc-panel cc-list" data-cc-panel="etc">
      <details><summary>쉬는 기간 정해 두기 ${plans[nk(c)] ? `<span class="badge badge-ok">${esc(planWords(plans[nk(c)]))}</span>` : ""}</summary>
        <p class="panel-hint">'며칠 쉬고 언제부터 다시'라는 부탁을 받으면 적어 두세요. 끌 때와 켤 때가 되면 이 카드와 운영사 메일로 알려 드리고, 쉬는 동안에는 멈춤 · 충전 알림을 띄우지 않습니다. <b>저절로 끄고 켜지는 않습니다.</b> 아래 단추를 누르면 켜져 있는 캠페인을 한 번에 끄고, 나중에 그것만 다시 켤 수 있습니다.${A.isManaged(c) ? "" : " AI 관리가 꺼진 고객은 메일 없이 이 카드에만 보입니다."}</p>
        <form method="post" action="/super/ads/client/${esc(c.customer_id)}/restplan" class="ads-client-grid">
          <label>쉬는 첫날<input type="date" name="from" value="${esc((plans[nk(c)] || {}).from || "")}" required /></label>
          <label>다시 켤 날<input type="date" name="to" value="${esc(((plans[nk(c)] || {}).to || "").slice(0, 10))}" required /></label>
          <label>다시 켤 시각<input type="time" name="time" value="${esc(((plans[nk(c)] || {}).to || "").slice(11) || "08:30")}" required /></label>
          <div class="ads-client-toggles"><button class="btn btn-primary btn-xs">저장</button>
            ${plans[nk(c)] ? '<button class="btn btn-ghost btn-xs" name="clear" value="1" formnovalidate>지우기</button>' : ""}</div>
        </form><p>${switchLink(c.customer_id)}</p></details>
      <details><summary>AI 관리 <span class="badge ${A.isManaged(c) ? "badge-ok" : "badge-muted"}">${A.isManaged(c) ? "켜짐" : "꺼짐"}</span></summary>
        <p class="panel-hint">켜 두면 매일 아침 이 고객 광고를 분석합니다. 분석만 하고 광고는 바꾸지 않습니다.</p>${managedForm}</details>
      ${marginsBlock(c)}
      ${leadBlock(c)}
      ${(() => { let b = null; try { b = c.setup_brief ? JSON.parse(c.setup_brief) : null; } catch {}
        return `<details class="ads-small ads-brief"><summary>세팅안 만들기 (새 업체 · 다시 짜기) ${b ? '<span class="badge badge-ok">요청됨</span>' : ""}</summary>
        <p class="panel-hint">업종 · 지역을 적으면 다음 실행에서 네이버 키워드 도구로 키워드를 모아 광고그룹 · 문구 · 시작 입찰가 세팅안을 만듭니다. 리포트의 세팅안에서 [네이버에 만들기]를 누르면 꺼진 상태로 만듭니다 (그 전에는 네이버에 아무것도 만들지 않음).</p>
        <form method="post" action="/super/ads/client/${esc(c.customer_id)}/brief" class="ads-client-grid">
          <label>업종 <input type="text" name="business" maxlength="60" value="${esc(b ? b.business : "")}" placeholder="예: 만화카페" /></label>
          <label>지역 <small>(매장형)</small><input type="text" name="region" maxlength="60" value="${esc(b ? b.region : "")}" placeholder="예: 이대 신촌" /></label>
          <label>홈페이지 <small>(선택)</small><input type="text" name="url" maxlength="300" value="${esc(b && b.url ? b.url : "")}" placeholder="https://" /></label>
          <label>하루 예산 <small>(원, 선택)</small><input type="number" name="budget" min="0" step="1000" value="${esc(b && b.budget ? b.budget : "")}" /></label>
          <div class="ads-client-toggles"><button class="btn btn-primary btn-xs">세팅안 요청</button>
            ${b ? '<label class="ads-check"><input type="checkbox" name="clear" value="1" /> 요청 지우기</label>' : ""}</div>
        </form></details>`; })()}
      <details><summary>쿠팡 광고 ${c.coupang_at ? '<span class="badge badge-ok">올림</span>' : ""}</summary>
      <div class="ads-row">
        ${c.coupang_at
          ? `<span class="ads-small">올린 날 ${esc(stamp(c.coupang_at))} · 광고비 <b>${won(c.coupang_cost)}</b> · 실제 이익 <b class="${c.coupang_profit >= 0 ? "ads-up" : "ads-down"}">${won(c.coupang_profit)}</b></span>`
          : `<span class="ads-muted ads-small">아직 없음</span>`}
        <form method="post" action="/super/ads/client/${esc(c.customer_id)}/coupang" class="inline-form" data-ads-coupang
          data-margin="${esc(c.margin)}" data-organic="${esc(c.organic)}" data-min-clicks="${esc(c.min_clicks)}">
          <input type="hidden" name="report" value="" />
          <label class="btn btn-ghost btn-xs ads-file">${c.coupang_at ? "쿠팡 보고서 새로 올리기" : "쿠팡 보고서 올리기"}
            <input type="file" accept=".xlsx,.xls,.csv" data-ads-coupang-file aria-label="쿠팡 광고 보고서 파일" /></label>
          <span class="ads-small" data-ads-coupang-msg role="status"></span>
        </form>
        ${c.coupang_at ? `<form method="post" action="/super/ads/client/${esc(c.customer_id)}/coupang/delete" class="inline-form" data-confirm="쿠팡 보고서를 지울까요? 고객사 대시보드의 쿠팡 탭이 사라집니다.">
          <button class="btn btn-ghost btn-xs">쿠팡 지우기</button></form>` : ""}
      </div>
      </details>
      <details><summary>심의 업종${A.regulatedOf(c) ? ` <span class="badge badge-wait">${esc(A.regulatedOf(c))}</span>` : ""}</summary>
        <p class="panel-hint">병원 · 금융처럼 광고 심의가 필요한 업종이면 AI 가 새 문구와 새 키워드를 자동으로 넣지 않습니다.</p>
      ${(() => { const reg = A.regulatedOf(c); const v = Number(c.regulated ?? -1);
        return `<form method="post" action="/super/ads/client/${esc(c.customer_id)}/regulated" class="inline-form ads-small ads-reg" title="심의 업종이면 AI 가 새 광고 문구 · 새 키워드를 자동 등록하지 않습니다 (입찰가 · 끄기 · 제외 키워드는 계속)">
          ${reg ? `<span class="badge badge-wait">${esc(reg)}</span>` : '<span class="ads-muted">심의 업종 아님</span>'}
          <select name="v" aria-label="심의 업종"><option value="-1"${v === -1 ? " selected" : ""}>자동 판단</option><option value="1"${v === 1 ? " selected" : ""}>심의 업종</option><option value="0"${v === 0 ? " selected" : ""}>아님</option></select>
          <button class="btn btn-ghost btn-xs">바꾸기</button></form>`; })()}
      </details>
      <details><summary>월간 보고서 · 고객 링크 바꾸기</summary><div class="ads-row">
        ${(monthsBy[c.customer_id] || []).slice(0, 3).map((m) => `<a class="ads-small" href="${esc(`${origin}/ads/r/${c.token}/m/${m}`)}" target="_blank" rel="noopener noreferrer">${esc(m)} 월간 보고서</a>`).join(" ")}
        <form method="post" action="/super/ads/client/${esc(c.customer_id)}/rotate" class="inline-form" data-confirm="새 링크를 만들면 예전 링크로는 볼 수 없게 됩니다. 계속할까요?">
          <button class="btn btn-ghost btn-xs">새 링크</button></form>
      </div></details>
      <details><summary>점검 기록 <span class="ads-muted">AI 추천 적중률 · 전환 추적 · 실행 메모</span></summary><div class="cc-logs">
      ${scores.get(c.customer_id) ? `<div class="ads-small"><b>${esc(A.scorecardLine(scores.get(c.customer_id)))}</b></div>` : ""}
      ${!c.autopilot && shadow.by.get(c.customer_id) ? `<div class="ads-small ads-muted">${esc(A.shadowLine(shadow.by.get(c.customer_id)))}</div>` : ""}
      ${exps.get(c.customer_id) ? `<div class="ads-small ads-tuning">${esc(A.experimentLine(exps.get(c.customer_id)))}
        <form method="post" action="/super/ads/client/${esc(c.customer_id)}/experiment/reset" class="inline-form" data-confirm="실험을 처음부터 다시 시작할까요? 지금까지의 비교는 사라집니다."><button class="btn btn-ghost btn-xs">실험 다시 시작</button></form></div>` : ""}
      ${backtestBlock(c)}
      ${tuningLine(c)}
      ${trackingBlock(c)}
      ${diag.length ? `<details class="ads-diag"><summary>자동 실행 점검 메모 ${diag.length}건 (운영사만 봅니다)</summary><ul>${diag.map((d) => `<li>${esc(d)}</li>`).join("")}</ul></details>` : ""}
      </div></details>
      <details><summary>고객 삭제 · 광고 계정 번호가 틀렸을 때</summary>
        ${c.autopilot ? "<p>자동 운영이 켜져 있어 삭제할 수 없습니다. 먼저 '설정' 탭에서 자동 운영을 끄고 저장해 주세요.</p>"
      : `<p>이름 · 메일 · 마진율은 '설정' 탭에서 고칩니다. <b>광고 계정 번호(${esc(c.customer_id)})가 틀렸으면</b> 여기서 삭제하고 '고객 추가'에 맞는 번호로 다시 넣어 주세요.
        이 콘솔의 설정 · 키 · 고객 링크 · 분석 기록이 지워지고 <b>되살릴 수 없습니다</b>. 네이버 광고는 바뀌지 않습니다.</p>
        <form method="post" action="/super/ads/client/${esc(c.customer_id)}/delete" class="inline-form" data-confirm="${esc(c.name)} 고객을 삭제할까요? 설정 · 키 · 분석 기록이 지워지고 되살릴 수 없습니다. 네이버 광고는 바뀌지 않습니다.">
          ${c.last_at ? `<label>확인을 위해 표시 이름을 그대로 적어 주세요 <input type="text" name="confirm_name" maxlength="100" placeholder="${esc(c.name)}" autocomplete="off" required /></label>` : ""}
          <button class="btn btn-danger btn-xs">고객 삭제</button></form>`}</details>
      </div>
    </article>`;
  };

  const board = clients.length ? (() => {
    const planCell = (c) => Number(c.last_plan_n) > 0
      ? `${Number(c.last_plan) > 0 ? `<b>한 달 약 ${won(c.last_plan)}</b>` : ""}<span class="ads-sub2">할 일 ${Number(c.last_plan_n)}개${c.autopilot ? " · 자동 운영 중" : ""}</span>` : "-";
    // 켜지 않아 놓치는 돈, 할 일의 효과가 큰데 자동 운영이 꺼진 고객 (켜면 다음 날부터 자동으로 하는 일)
    const idle = clients.filter((c) => !c.autopilot && Number(c.last_plan) > 0).sort((a, b) => Number(b.last_plan) - Number(a.last_plan));
    const idleSum = idle.reduce((a, c) => a + Number(c.last_plan), 0);
    const tr = (c) => `<tr data-risk="${A.riskScore(risk.get(c.customer_id))}" data-cost="${Number(c.last_cost) || 0}" data-profit="${Number(c.last_profit) || 0}" data-plan="${Number(c.last_plan) || 0}"
        data-name="${esc(c.name)}" data-manager="${esc(c.manager || "")}">
      <td><a href="#c-${esc(c.customer_id)}"><b>${esc(c.name)}</b></a><span class="ads-sub2">${A.isManaged(c) ? "AI 관리" : "관리 꺼짐"} · ${c.enabled ? "발송 켜짐" : "발송 꺼짐"}${c.frequency && c.frequency !== "daily" ? ` · ${esc(A.FREQUENCIES[c.frequency] || "")}` : ""}</span></td>
      <td>${esc(c.manager || "-")}</td><td class="ads-l">${riskBadges(c) || '<span class="ads-muted">-</span>'}</td>
      <td>${c.last_at ? won(c.last_cost) : "-"}</td>
      <td>${c.last_at ? (c.last_mode === "efficiency" ? '<span class="ads-muted">' + (A.clientTracked(c) ? "효율 기준" : A.clientPlatform(c) ? `${esc(A.clientPlatform(c))} 광고` : "추적 없음") + "</span>" : c.last_mode === "leads" ? '<span class="ads-muted">문의 기준</span>' : !A.marginKnown(c) ? '<span class="ads-muted">마진 확인 전</span>' : `<b class="${c.last_profit >= 0 ? "ads-up" : "ads-down"}">${won(c.last_profit)}</b>`) : "-"}</td>
      <td>${planCell(c)}</td>
      <td>${c.coupang_at ? `<b class="${c.coupang_profit >= 0 ? "ads-up" : "ads-down"}">${won(c.coupang_profit)}</b>` : "-"}</td>
      <td>${c.last_at ? esc(stamp(c.last_at)) : "-"}</td><td>${Number(c.view_count) || 0}회${c.last_view_at ? `<span class="ads-sub2">${esc(stamp(c.last_view_at))}</span>` : ""}</td></tr>`;
    return `<details class="panel panel-fold" id="board"><summary class="panel-title">현황판 <span class="ads-small ads-muted">모든 고객을 표로 비교 · 정렬</span></summary><div class="ads-row">
      <div class="ads-row ads-board-ctl">
        <label class="ads-small">정렬 <select data-ads-sort><option value="risk">챙길 순</option><option value="cost">광고비 큰 순</option><option value="profit">이익 낮은 순</option><option value="plan">할 일 효과 큰 순</option><option value="name">이름 순</option></select></label>
        ${managers.length ? `<label class="ads-small">담당자 <select data-ads-manager><option value="">전체</option>${managers.map((m) => `<option>${esc(m)}</option>`).join("")}</select></label>` : ""}
      </div></div>
      ${idle.length ? `<div class="ads-today ads-idle"><b>켜지 않아 놓치는 돈, 한 달 약 ${won(idleSum)} (어림)</b>
        <p class="ads-small ads-muted">자동 운영이 꺼져 있어 아무도 안 하고 있는 '지금 할 일'의 효과입니다. <b>고객 동의를 받은 곳만</b> 자동 운영을 켜 주세요. 켜면 다음 날부터 안전장치 안에서 알아서 합니다.</p>
        <ol>${idle.slice(0, 5).map((c) => `<li><a href="#c-${esc(c.customer_id)}">${esc(c.name)}</a> 한 달 약 ${won(c.last_plan)} · 할 일 ${Number(c.last_plan_n)}개</li>`).join("")}</ol></div>` : ""}
      <div class="table-scroll"><table class="ads-table ads-board"><thead><tr><th>고객</th><th>담당자</th><th class="ads-l">표시</th><th>28일 광고비</th><th>네이버 이익</th><th>할 일 효과</th><th>쿠팡 이익</th><th>마지막 리포트</th><th>대시보드 조회</th></tr></thead>
      <tbody data-ads-board>${clients.slice().sort((a, b) => A.riskScore(risk.get(b.customer_id)) - A.riskScore(risk.get(a.customer_id))).map(tr).join("")}</tbody></table></div>
      <details class="ads-help ads-small"><summary>표시 뜻</summary>      <p>메일 주소 틀림: 받은 사람이 자기 메일이 아니라고 함, 주소 확인과 링크 재발급 필요. 고객이 메일 끔: 메일의 '그만 받기'를 누름. 되돌리기 요청: 고객이 자동 운영이 바꾼 것을 되돌리려 했지만 광고비 한도에 막힘, 연락 필요. 고객이 되돌림: 최근 14일에 3번 이상 직접 되돌림. 이탈 위험: 30일 넘게 대시보드를 안 봄 · 최근 4주 광고비가 이전 4주보다 30% 넘게 줄었음 · 발송 켜짐인데 받을 메일 없음. 리포트 오래됨: 발송 켜짐인데 2일 넘게 새 리포트가 없음. 되돌리기 권함: 네이버에 적용한 조치 뒤 하루 이익이 크게(절반 넘게) 줄었음 (고객 대시보드의 조치 기록에서 되돌리기).</p></details>
    </details>`;
  })() : "";

  // 고객 직접 추가, 네이버 '관리 중인 광고주' 목록에 안 뜨는 계정용. 고객이 없을 때는 펼쳐 둔다.
  // 브라우저가 저장된 네이버 로그인(아이디 · 비밀번호)을 자동으로 채우지 않게 new-password 로 둔다.
  const addPanel = `<details class="ads-addbox" id="add"${clients.length ? "" : " open"}>
    <summary>＋ 고객 추가 <span class="ads-small ads-muted">광고 계정 번호만 있으면 됩니다</span></summary>
    <p class="panel-hint"><b>광고 계정 번호만</b> 넣고 추가해 보세요. 유어팀(대행사) 계정에 연결된 고객이면 그걸로 끝이고, 아니면 무엇이 더 필요한지 바로 알려 드립니다.</p>
    <form method="post" action="/super/ads/client-add" class="ads-addform" autocomplete="off">
      <label>광고 계정 번호 <small>CUSTOMER_ID · 숫자</small>
        <input type="text" name="customer_id" inputmode="numeric" pattern="[0-9 -]{3,24}" required maxlength="24" placeholder="예: 1234567" autocomplete="off" data-lpignore="true" data-1p-ignore /></label>
      <label>고객사 이름 <small>리포트에 보일 이름</small>
        <input type="text" name="name" maxlength="100" placeholder="예: 원목가구몰" autocomplete="off" data-lpignore="true" data-1p-ignore /></label>
      <label>액세스라이선스 <small>선택</small>
        <input type="password" name="naver_api_key" autocomplete="new-password" data-lpignore="true" data-1p-ignore /></label>
      <label>비밀키 <small>선택</small>
        <input type="password" name="naver_secret" autocomplete="new-password" data-lpignore="true" data-1p-ignore /></label>
      <div class="ads-addform-foot"><button class="btn btn-primary">고객 추가</button>
        <span class="ads-small ads-muted">새 고객에게는 메일이 가지 않습니다 (<b>발송 꺼짐</b>).</span></div>
    </form>
    <details class="ads-help ads-small"><summary>연결되지 않은 고객이면: 네이버 키 만드는 법</summary>
    <ol class="ads-steps ads-addsteps">
      <li><b>그 광고 계정의 주인(계정 책임자) 아이디</b>로 <a href="https://searchad.naver.com" target="_blank" rel="noopener">searchad.naver.com</a> 에 로그인합니다.
        <span class="ads-muted">네이버는 API 키를 계정 주인만 만들 수 있게 막아 둡니다, 유어팀처럼 <b>권한을 받은 계정</b>으로 들어가면
        “API 서비스를 이용할 수 없습니다”가 뜹니다. 그래서 보통은 <b>고객이 직접</b> 합니다.</span></li>
      <li>위쪽 메뉴 <b>도구 → API 사용 관리</b>로 갑니다. 처음이면 <b>네이버 검색광고 API 서비스 신청</b> → 동의 → <b>라이선스 발급</b>.</li>
      <li>화면의 세 값을 아래에 넣습니다, <b>CUSTOMER_ID</b>(숫자) · <b>액세스라이선스</b> · <b>비밀키</b>(‘보기’를 눌러야 보임).
        <span class="ads-muted">네이버 로그인 아이디 · 비밀번호가 아닙니다.</span></li>
      <li><b>고객 추가</b>를 누르면 네이버에 키가 맞는지 바로 확인하고 저장합니다. 틀리면 저장하지 않고 이유를 알려 줍니다.</li>
      <li>아래 고객 목록에서 그 고객을 열어 <b>받을 메일 · 마진율</b>을 넣고 <b>발송</b>을 켭니다. 다음 날 아침부터 리포트가 나갑니다.</li>
    </ol>
    <p class="panel-hint"><b>유어팀(대행사) 계정에 이미 연결된 고객</b>이면 키가 필요 없습니다. 번호만 넣고 추가하면 대행사 연결로 열리는지 바로 확인해 알려 드립니다.</p>
    <p class="panel-hint"><b>연결되지 않은 고객:</b> 광고 계정 번호만 넣어 추가하고, 고객에게 <b>고객 링크의 ⚙ 설정</b>을 보내 고객이 키를 직접 만들어 넣게 합니다
      (고객은 키를 유어팀에 알려 줄 필요가 없습니다).
      키는 잠가서 저장하고 다시 보여 주지 않습니다.</p>
    </details></details>`;

  // 리포트는 있는데 28일 동안 광고비가 0원인 곳은 접어 둠 (새로 넣어 아직 리포트가 없는 고객은 그대로 보임)
  const resting = (c) => !!c.last_at && !(Number(c.last_cost) > 0) && !c.enabled && clients.length > 5;
  const byRisk = clients.slice().sort((a, b) => A.riskScore(risk.get(b.customer_id)) - A.riskScore(risk.get(a.customer_id)) || (Number(b.last_cost) || 0) - (Number(a.last_cost) || 0));
  const listPanel = `<section class="panel" id="clients">
    <div class="ads-row"><h2 class="panel-title">고객사 <span class="badge badge-muted">${clients.length}곳</span></h2>
      <div class="ads-row ads-list-ctl">
        ${clients.length > 3 ? `<input type="search" class="ads-filter" data-ads-filter placeholder="고객 검색 (이름 · 아이디 · 번호)" aria-label="고객 검색" />` : ""}
        ${clients.length ? '<a class="btn btn-ghost btn-xs" href="/super/ads/export" download title="서비스 개선용. 고객은 고객1 · 고객2 로 바뀌고 이름 · 아이디 · 메일 · 전화 · 링크 · 키는 빠집니다">분석용 데이터 ↓</a>' : ""}
      </div></div>
    <p class="panel-hint">급한 고객이 위에 있습니다. 누르면 할 일과 설정이 펼쳐집니다. 오른쪽 금액은 최근 28일 광고비입니다.</p>
    ${addPanel}
    ${clients.length ? `<div class="ads-clients">${byRisk.filter((c) => !resting(c)).map(row).join("")}</div>${clients.some(resting) ? `<details class="ads-help" data-idle-fold><summary>광고비가 없는 고객 ${clients.filter(resting).length}곳</summary><div class="ads-clients">${byRisk.filter(resting).map(row).join("")}</div></details>` : ""}`
      : `<p class="empty">아직 고객이 없습니다. 위 <b>고객 추가</b>로 넣거나, 자동 실행을 <b>test</b> 로 한 번 돌리면 네이버 광고주 목록이 들어옵니다.</p>`}
    <details class="ads-help ads-small"><summary>용어 · 쿠팡 · 발송 주기 도움말</summary>
    ${clients.some((c) => !c.enabled && !String(c.email || "").trim()) ? `<form method="post" action="/super/ads/bulk-enable" class="inline-form ads-bulkon"
      data-confirm="받을 메일이 빈 고객 ${clients.filter((c) => !c.enabled && !String(c.email || "").trim()).length}곳을 켜고, 리포트를 적은 메일로 받을까요? (고객 메일이 이미 적힌 고객은 켜지 않습니다)">
      <label class="ads-small">시험용 한 번에 켜기, 받을 메일이 빈 고객은 <input type="email" name="email" required placeholder="내 메일" autocomplete="email" /></label>
      <button class="btn btn-ghost btn-xs">메일 빈 ${clients.filter((c) => !c.enabled && !String(c.email || "").trim()).length}곳 켜기</button></form>` : ""}
      <p><b>마진율</b>: 판매가에서 원가 · 수수료 · 배송비를 뺀 순이익 비율 · <b>자연구매</b>: 광고가 없어도 샀을 구매 비율 · <b>최소 클릭</b>: 이보다 적으면 '판단 보류'</p>
      <p><b>발송 주기</b>를 주 1회 · 월 1회로 줄여도, 광고비 급증 같은 <b>급한 이상 신호는 주기와 상관없이 바로</b> 보냅니다.</p>
      <p><b>쿠팡</b>은 자동으로 가져오는 공개 API 가 없어, 쿠팡 광고센터 보고서(.xlsx)를 고객마다 올립니다. 계산은 이 브라우저 안에서 끝나고 결과만 저장됩니다.</p>
    </details>
  </section>`;

  const [tplCode, tplMax] = await Promise.all([D.getSetting(db, A.ALIMTALK_TPL_KEY), D.getSetting(db, A.ALIMTALK_MAX_KEY)]);
  const alimPanel = `<details class="panel panel-fold" id="alimtalk"><summary class="panel-title">알림톡 <span class="badge ${tplCode ? "badge-ok" : "badge-muted"}">${tplCode ? "템플릿 있음" : "템플릿 없음"}</span></summary>
    <p class="panel-hint">고객마다 <b>휴대폰</b>을 넣고 <b>알림톡도 보내기</b>를 켜면, 자동 실행이 메일과 함께 알림톡을 보냅니다. 알림톡 비용은 운영사가 냅니다(고객사 충전금에서 빠지지 않습니다).
      카카오 심사를 받은 템플릿이 있어야 나갑니다. 아래 원문을 <b>그대로</b> 카카오 비즈니스 채널에 등록하고, 버튼은 웹링크 <b>리포트 보기</b> 하나로 둡니다.</p>
    <pre class="code-block" data-select-all>${esc(A.ALIMTALK_TEMPLATE_TEXT)}</pre>
    <form method="post" action="/super/ads/alimtalk" class="stack-form compact">
      <div class="form-two"><label>승인된 템플릿 코드<input type="text" name="template" value="${esc(tplCode || "")}" maxlength="60" placeholder="카카오 심사 통과 코드" /></label>
        <label>하루 최대 발송<input type="number" name="daily_max" value="${esc(tplMax || A.ALIMTALK_DEFAULT_MAX)}" min="1" max="100000" /></label></div>
      <button class="btn btn-ghost btn-sm">저장</button></form></details>`;
  const guide = `<details class="panel panel-fold" id="guide"><summary class="panel-title">처음 설정 안내</summary>
    <ol class="ads-steps">
      <li><b>연동 키 발급</b>, 위 <b>자동 실행 연동 키</b>에서 발급해 GitHub Secrets 의 <code>DASHBOARD_TOKEN</code> 에, 이 사이트 주소 <code>${esc(origin)}</code> 를 <code>DASHBOARD_URL</code> 에 넣습니다.</li>
      <li><b>메일</b>, GitHub Secrets 의 <code>SMTP_USER</code> · <code>SMTP_PASS</code> · <code>REPORT_TO</code> (제휴 메일 때 넣은 값 그대로).</li>
      <li><b>네이버 키</b>, 유어팀 광고 계정(계정 책임자)의 <b>도구 → API 사용 관리</b> 세 값을 운영사 콘솔의 <a href="/super#s-keys">키와 연결</a>에.
        고객 계정 전용 키는 <b>고객 추가</b>나 고객 링크의 ⚙ 설정에서 넣습니다.</li>
      <li><b>AI</b>, 따로 할 일 없음 (GitHub 실행이 키 없이 Anthropic 에 연결됩니다).</li>
      <li><b>시험</b>, GitHub → Actions → 네이버 광고 리포트 → Run workflow 에서 <b>check</b>(점검) → <b>test</b>(리포트를 고객 대신 REPORT_TO 로만) 순서로.</li>
    </ol>
    <p class="honest-line">자동 운영은 고객마다 따로 켜야 하고, 켜도 주간 광고비 변동 한도 · 하루 상한 · 마진 확인 같은 안전장치 안에서만 움직입니다.
      대시보드 링크는 아는 사람 누구나 볼 수 있으니 해당 고객사에게만 주세요. 새어 나갔으면 <b>새 링크</b>를 누르면 예전 링크가 바로 막힙니다.</p>
  </details>`;

  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">네이버 광고</h1>
      <p class="dash-sub">AI 분석 · 자동화, 고객사별 설정 · 전용 대시보드 링크 · 자동 실행 연동</p></div>
      <div class="dash-head-actions"><a href="/ads/tool" class="btn btn-ghost btn-sm" target="_blank" rel="noopener">무료 분석 도구 ↗</a></div></div>
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <div class="console-grid">${SIDE}<div class="console-main">
      <div class="kpi-sec"><div class="kpi-grid">
        ${kpi("전체 고객", clients.length, "곳")}
        ${kpi("발송 켜짐", on.length, "곳")}
        ${on.length ? kpi("발송 고객 28일 광고비", Math.round(sum("last_cost")).toLocaleString("ko-KR"), "원") + kpi("발송 고객 28일 실제 이익", Math.round(profit).toLocaleString("ko-KR"), "원")
          : kpi("전체 고객 28일 광고비", Math.round(clients.reduce((a, c) => a + (Number(c.last_cost) || 0), 0)).toLocaleString("ko-KR"), "원") + kpi("연락할 고객 (멈춤 · 충전)", contact.size, "곳")}
      </div></div>
      ${keyRisk}
      ${keyPanel}
      ${failPanel(await failList(db, clients).catch(() => []), sent, csrf)}
      ${missingPanel}${noPlanPanel}${backLine}${soldPanel}${haltPanel}${restLine}${soonPanel}${stuckPanel}${dropPanel}${todoPanel}${autoPaused ? autoPanel : ""}
      ${listPanel}
      ${autoPaused ? "" : autoPanel}${readyPanel}${quickPanel}${undoPanel}${modePanel}${pulsePanel}
      ${board}
      ${alimPanel}
      ${guide}
    </div></div></div></section>`;
  return html(layout({ title: "네이버 광고", console: "super", user, body, csrf, head: CSS(),
    scripts: js("/js/ads-xlsx.js", "/js/ads-analyze.js", "/js/ads-console.js") }), 200, { "cache-control": "no-store" });
}

// 연동 키 발급, 원문은 이 응답 화면에만 그린다(주소창 · 방문 기록에 남지 않게 되돌려 보내지 않는다).
export async function superAdsIssueToken(ctx) {
  const token = await A.issueSyncToken(ctx.db);
  await D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action: "광고리포트연동키발급", detail: "" }).catch(() => {});
  return superAds({ ...ctx, query: new URLSearchParams() }, { issued: token });
}

// 콘솔 맨 위 '아침 실행 결과' 한 줄, 분석 0곳 · 실패 · 묶음 누락을 바로 보이게 (예전엔 0곳이어도 조용했음)
export function runSummaryLine(r, now = Date.now()) {
  const today = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
  const mins = Number(new Date(now + 9 * 3600000).toISOString().slice(11, 13)) * 60 + Number(new Date(now + 9 * 3600000).toISOString().slice(14, 16));
  if (!r || !r.parts) return mins >= 9 * 60 + 30
    ? `<p class="flash flash-err ads-runsum"><b>오늘 아침 실행 결과가 아직 없습니다.</b> 8시 실행이 시작되지 않았을 수 있습니다, 아래 '지금 실행 → 실제 실행'으로 시작할 수 있습니다.</p>` : "";
  const parts = Object.values(r.parts);
  const sum = (k) => parts.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const targets = sum("targets"), ok = sum("ok"), failed = sum("failed"), auto = sum("auto");
  const missing = Math.max(0, (Number(r.shards) || 1) - parts.length);
  const old = r.date !== today;
  const bad = (r.total === 0 || (!targets && !missing)) || failed > 0 || (missing && !old && mins >= 9 * 60 + 30);
  const head = old ? `마지막 실행 결과 (${esc(r.date)})` : "오늘 아침 실행 결과";
  const body = (r.total === 0 || (!targets && !missing)) ? "<b>분석한 고객 0곳</b>, AI 관리가 켜진 고객이 없거나 연결 문제입니다"
    : `분석 <b>${ok}곳</b>${failed ? ` · 실패 <b>${failed}곳</b>` : ""} · 자동 운영이 손본 고객 <b>${auto}곳</b>${missing ? ` · 아직 안 끝난 묶음 ${missing}개` : ""}`;
  return `<p class="${bad ? "flash flash-err" : "ads-small"} ads-runsum">${head}: ${body}</p>`;
}
