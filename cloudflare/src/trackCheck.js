// 구매 추적 점검표 (운영사 콘솔 → 구매 추적 점검)
//
// 광고가 '돈 버는 키워드'를 고르려면 구매가 광고 계정에 잡혀야 한다. 그런데 사장님은 무엇이 빠졌는지 모른다.
// 그래서 두 곳을 같이 본다.
//   ① 홈페이지 첫 화면: 구글 태그 · 메타 픽셀 · 네이버 공통 스크립트가 붙어 있는지 (우리 서버가 한 번 읽어 봄)
//      태그 관리자(GTM)만 붙어 있으면 그 상자(구글 서버에 공개)도 읽어 안쪽 태그까지 본다
//   ② 광고 계정 숫자: 구매 전환이 있는지, 최근에 실제로 잡혔는지 (매일 자동 분석이 올린 리포트)
// 결제 완료 페이지는 주문을 해야 열려 직접 볼 수 없다. 그래서 '구매가 잡히는지'는 ②로만 판단한다.
import { checkWebhookUrl } from "./apiv1.js";
import { effTracked } from "./ads.js";
import { KAKAO_CHAT, leadConv, callName } from "./util.js";

const MAX_HTML = 1_500_000;
const HOPS = 4;

// 홈페이지 주소를 받아 첫 화면 HTML 을 읽는다. 사람이 넣는 주소라 남의 내부망을 찌르지 못하게
// https · 공개 도메인만, 옮겨 가기(redirect)도 한 번씩 다시 검사한다.
export async function fetchSite(raw, { fetchImpl = fetch, selfOrigin = "" } = {}) {
  let url = String(raw || "").trim();
  if (!url) return { error: "홈페이지 주소를 넣어 주세요." };
  if (/^http:\/\//i.test(url)) url = `https://${url.slice(7)}`;
  if (!/^https:\/\//i.test(url)) url = `https://${url}`;
  for (let hop = 0; hop < HOPS; hop++) {
    const chk = checkWebhookUrl(url, selfOrigin);
    if (!chk.ok) return { error: chk.why };
    let r;
    try {
      r = await fetchImpl(chk.url, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; UrteamTagCheck/1.0)", accept: "text/html" },
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    } catch {
      return { error: "홈페이지에 연결하지 못했습니다. 주소를 확인해 주세요." };
    }
    const loc = r.headers && r.headers.get ? r.headers.get("location") : "";
    if (r.status >= 300 && r.status < 400 && loc) {
      try { url = new URL(loc, chk.url).toString(); } catch { return { error: "옮겨 가는 주소가 이상합니다." }; }
      continue;
    }
    // 인증서(또는 중간 인증서)가 덜 설치된 서버: 컴퓨터에서는 열려도 일부 휴대폰 · 앱에서는 경고가 뜰 수 있다
    if (r.status === 525 || r.status === 526) return { error: "홈페이지의 보안 인증서(https)가 제대로 설치되지 않은 것 같습니다. 일부 휴대폰에서 경고 화면이 뜰 수 있으니 홈페이지 업체에 확인을 부탁하세요." };
    if (!r.ok) return { error: `홈페이지가 열리지 않습니다 (응답 ${r.status}).` };
    const text = String(await r.text()).slice(0, MAX_HTML);
    return { url: chk.url, html: text };
  }
  return { error: "주소가 여러 번 다른 곳으로 옮겨 가 끝까지 따라가지 못했습니다." };
}

const uniq = (s, re) => [...new Set([...s.matchAll(re)].map((m) => m[1]))].slice(0, 5);

// 쇼핑몰 빌더: 태그를 '관리자의 마케팅 연동 칸'에 번호만 넣는 방식이라, 고치는 방법이 다르다
const BUILDERS = [
  ["smartstore", "스마트스토어", /smartstore\.naver\.com|brand\.naver\.com/],
  ["cafe24", "카페24", /cafe24|echosting/],
  ["imweb", "아임웹", /imweb\.me|imweb\.(io|co)|vendor_imweb/],
  ["godo", "고도몰", /godomall|godo\.co\.kr/],
  ["sixshop", "식스샵", /sixshop/],
  ["shopify", "쇼피파이", /cdn\.shopify\.com/],
  ["wix", "윅스", /static\.wixstatic\.com|wix\.com/],
];

// 첫 화면 HTML 에서 세 매체의 추적 코드를 찾는다 (값을 바꾸지 않음, 읽기만)
export function scanTags(html, url = "") {
  const s = String(html || "");
  const low = s.toLowerCase();
  const ads = uniq(s, /\b(AW-\d{6,12})\b/g);
  const ga4 = uniq(s, /\b(G-[A-Z0-9]{6,12})\b/g);
  const gtm = uniq(s, /\b(GTM-[A-Z0-9]{4,10})\b/g);
  const pix = uniq(s, /fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/g);
  const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } })();
  const b = BUILDERS.find(([, , re]) => re.test(host) || re.test(low));
  return {
    google: { tag: /googletagmanager\.com\/gtag\/js/.test(low) || ads.length > 0 || ga4.length > 0, gtm: gtm.length > 0 || /googletagmanager\.com\/gtm\.js/.test(low), ads, ga4, gtmIds: gtm },
    meta: { pixel: /connect\.facebook\.net\/[^"']*fbevents\.js/.test(low) || pix.length > 0, ids: pix },
    naver: { wcs: /wcslog\.js/.test(low), conversion: /wcs\.cnv\s*\(/.test(low) || /_nasa\s*\[\s*['"]cnv['"]/.test(low) },
    builder: b ? { key: b[0], name: b[1] } : null,
  };
}

// 태그 관리자(GTM) 상자 읽기: 홈페이지가 GTM 만 붙여 두면 그 안의 태그는 첫 화면에 안 보인다.
// GTM 상자는 구글 서버에 공개돼 있어(googletagmanager.com/gtm.js?id=GTM-...) 그대로 읽어 볼 수 있다.
// 주소는 우리가 정한 구글 서버 한 곳뿐이고, 번호는 모양을 검사해 넣으므로 남의 서버를 찌를 수 없다.
const GTM_MAX = 2_000_000;
export async function fetchGtm(id, { fetchImpl = fetch } = {}) {
  const gid = String(id || "").toUpperCase();
  if (!/^GTM-[A-Z0-9]{4,10}$/.test(gid)) return { error: "태그 관리자 번호 모양이 이상합니다." };
  try {
    const r = await fetchImpl(`https://www.googletagmanager.com/gtm.js?id=${gid}`, { redirect: "error",
      headers: { "user-agent": "Mozilla/5.0 (compatible; UrteamTagCheck/1.0)" },
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!r.ok) return { error: `태그 관리자 ${gid} 를 읽지 못했습니다 (응답 ${r.status}).` };
    return { id: gid, js: String(await r.text()).slice(0, GTM_MAX) };
  } catch {
    return { error: `태그 관리자 ${gid} 에 연결하지 못했습니다.` };
  }
}

// GTM 상자 안에서 세 매체의 태그와 '구매' 신호를 찾는다. 상자 안 글자는 \" \u003C 처럼 감춰져 있어 먼저 풀어 읽는다.
export function scanGtm(js) {
  const s = String(js || "").replace(/\\u003[cC]/g, "<").replace(/\\u003[eE]/g, ">").replace(/\\u0026/g, "&").replace(/\\(["'\/])/g, "$1");
  const low = s.toLowerCase();
  const ads = uniq(s, /\b(AW-\d{6,12})\b/g);
  const awct = [...s.matchAll(/"function"\s*:\s*"__awct"[^}]*?"vtp_conversionId"\s*:\s*"(\d{6,12})"/g)].map((m) => `AW-${m[1]}`);
  const ga4 = uniq(s, /\b(G-[A-Z0-9]{6,12})\b/g);
  const pix = [...new Set([...uniq(s, /fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/g), ...uniq(s, /"vtp_pixelId"\s*:\s*"(\d{8,20})"/g)])].slice(0, 5);
  return {
    google: { tag: ads.length > 0 || awct.length > 0 || ga4.length > 0, ads: [...new Set([...ads, ...awct])].slice(0, 5), ga4,
      purchase: /"function"\s*:\s*"__awct"/.test(s) || /gtag\(\s*['"]event['"]\s*,\s*['"](conversion|purchase)['"]/.test(s) },
    meta: { pixel: pix.length > 0 || /fbevents\.js/.test(low), ids: pix,
      purchase: /fbq\(\s*['"]track['"]\s*,\s*['"]purchase['"]/i.test(s) || /"vtp_(standardEventName|eventName)"\s*:\s*"purchase"/i.test(s) },
    naver: { wcs: /wcslog\.js/.test(low), conversion: /wcs\.cnv\s*\(/.test(low) || /_nasa\s*\[\s*['"]cnv['"]/.test(low) },
  };
}

// 첫 화면 결과에 GTM 상자에서 찾은 것을 합친다. 어디서 찾았는지(via)를 남겨 화면에 "태그 관리자 안" 이라고 보여 준다.
export function mergeGtm(scan, boxes = []) {
  if (!scan) return scan;
  const ok = boxes.filter((b) => b && b.scan);
  const g = { ...scan.google, via: scan.google.tag ? "page" : "", purchase: false, boxes: ok.map((b) => b.id), failed: boxes.filter((b) => b && b.error).map((b) => b.error) };
  const m = { ...scan.meta, via: scan.meta.pixel ? "page" : "", purchase: false };
  const n = { ...scan.naver, via: scan.naver.wcs ? "page" : "" };
  for (const b of ok) {
    const x = b.scan;
    if (x.google.tag) { if (!g.tag) g.via = "gtm"; g.tag = true; g.ads = [...new Set([...g.ads, ...x.google.ads])].slice(0, 5); g.ga4 = [...new Set([...g.ga4, ...x.google.ga4])].slice(0, 5); }
    if (x.google.purchase) g.purchase = true;
    if (x.meta.pixel) { if (!m.pixel) m.via = "gtm"; m.pixel = true; m.ids = [...new Set([...m.ids, ...x.meta.ids])].slice(0, 5); }
    if (x.meta.purchase) m.purchase = true;
    if (x.naver.wcs) { if (!n.wcs) n.via = "gtm"; n.wcs = true; }
    if (x.naver.conversion) n.conversion = true;
  }
  return { ...scan, google: g, meta: m, naver: n };
}

const FIX = {
  googleTag: "구글 광고 → 목표 → 전환 → [+ 새 전환 액션] → 웹사이트에서 '구글 태그'를 받아 홈페이지 모든 페이지의 머리(head)에 붙입니다.",
  googleTagBuilder: (n) => `${n} 관리자 화면의 마케팅(외부 서비스) 연동 칸에 구글 광고 태그 번호(AW- 로 시작)를 넣으면 됩니다. 메뉴 이름은 빌더마다 조금 다릅니다.`,
  googleConv: "구글 광고 → 목표 → 전환 요약 → [+ 새 전환 액션] → 웹사이트 → 목표 종류를 '구매'로 골라 만듭니다. GA4 를 쓰면 GA4 의 purchase 를 가져와도 됩니다.",
  googleSilent: "결제 완료(주문 완료) 페이지에서 '구매' 신호가 금액과 함께 나가야 합니다. 빌더라면 연동 칸에서 구매 전환을 켜고, 직접 만든 홈페이지면 개발자에게 '결제 완료 페이지에 구글 광고 구매 이벤트(금액 포함)'를 부탁하세요.",
  googleSilentTag: "광고 클릭은 많은데 페이지 조회조차 0건이라 홈페이지의 구글 태그가 작동하지 않는 것 같습니다. 신청이 들어와도 0건으로 셉니다. 홈페이지와 광고를 누르면 도착하는 페이지에 구글 태그가 붙어 있는지 먼저 확인하세요.",
  googleLead: "실제로 들어온 신청이 있었는지 먼저 확인하세요. 있었는데 0건이면 신청 완료 화면에서 구글로 가는 신호가 빠진 것입니다. 구글 광고 → 목표 → 전환 요약에서 문의 전환의 상태를 확인해 주세요. 쇼핑몰이라면 '구매' 전환을 따로 만들어야 합니다.",
  metaPixel: "메타 이벤트 관리자 → [데이터 소스 연결] → 웹에서 픽셀을 만들고, 기본 코드를 홈페이지 모든 페이지의 머리(head)에 붙입니다.",
  metaPixelBuilder: (n) => `${n} 관리자 화면의 마케팅(외부 서비스) 연동 칸에 메타 픽셀 번호(숫자)만 넣으면 됩니다.`,
  metaBuy: "결제 완료 페이지에서 Purchase(구매) 이벤트가 금액과 함께 나가야 합니다. 이벤트 관리자에서 '전환 API'도 함께 켜면 아이폰 등에서 빠지는 구매가 줄어듭니다.",
  naverWcs: "네이버 광고 → 도구 → 프리미엄 로그분석에서 사용 신청 후 받은 '공통 스크립트'를 홈페이지 모든 페이지 맨 아래에 붙입니다.",
  naverBuy: "결제 완료 페이지에 '전환 스크립트'(구매)를 붙입니다. 업체에 그대로 보낼 수 있는 쉬운 안내: https://ads.ur-team.com/ads/guide/tracking",
  smartstore: "스마트스토어는 네이버 광고 구매가 자동으로 잡힙니다. 대신 구글 태그 · 메타 픽셀은 마음대로 붙일 수 없어 그 두 매체의 구매는 정확히 못 잽니다.",
};

const row = (label, ok, note = "", fix = "") => ({ label, ok, note, fix: ok === true ? "" : fix });

// 점검표: scan(첫 화면) · google(구글 리포트) · naver(네이버 리포트) · meta(메타 리포트)를 합쳐 매체별 줄을 만든다.
// ok: true(됨) · false(안 됨, 고칠 것) · null(확인할 자료가 없음)
// only: 볼 매체만 (예: ["naver"]). 광고를 하지 않는 매체의 태그까지 "고칠 것"으로 세지 않게
export function checklist({ scan = null, google = null, naver = null, meta = null, only = null } = {}) {
  const b = scan && scan.builder;
  const store = b && b.key === "smartstore";
  const out = [];

  // 구글
  const g = scan && scan.google;
  const conv = google && google.conversionSetup;
  const lead = leadConv(conv);
  // 클릭은 많은데 '페이지 조회'까지 0건이면 신청이 없는 게 아니라 태그가 조용한 것 (googleads/places.py 의 기준과 같음)
  const on = ((conv && conv.actions) || []).filter((a) => a && a.on);
  const silent = Number(google && google.totals && google.totals.clk) >= 1000 && on.some((a) => a.kind === "페이지 방문") && on.every((a) => a.recent === 0);
  const inBox = (x) => (x && x.via === "gtm" ? " (태그 관리자 안)" : "");
  const boxRead = g && Array.isArray(g.boxes) && g.boxes.length > 0;
  const gTagNote = !g ? "홈페이지를 읽지 못했습니다" : g.tag ? ([...g.ads, ...g.ga4].join(" · ") || "구글 태그 있음") + inBox(g)
    : g.gtm && !boxRead ? `태그 관리자(${g.gtmIds.join(" · ") || "GTM"})로 넣어 둠, 그 안을 읽지 못해 따로 확인이 필요합니다`
    : g.gtm ? "태그 관리자 안까지 봤지만 구글 태그가 없습니다" : "구글 태그가 보이지 않습니다";
  const buyNote = (x, what) => (x && x.purchase ? ` · 태그 관리자에 ${what} 태그 있음` : "");
  out.push({ key: "google", name: "구글", rows: [
    row("홈페이지에 구글 태그", !g ? null : g.tag ? true : g.gtm && !boxRead ? null : false, gTagNote,
      store ? FIX.smartstore : b ? FIX.googleTagBuilder(b.name) : FIX.googleTag),
    ...(lead ? [
      row("구글 광고에 문의 전환이 있음", true, `${lead.acts.map((a) => a.name).filter(Boolean).slice(0, 3).join(" · ") || "문의 전환"} (상담 · 신청을 받는 곳이면 이것으로 충분합니다)`),
      row("최근 30일 문의가 잡힘", lead.recent == null ? null : lead.recent > 0, lead.recent == null ? "건수를 읽지 못했습니다" : `최근 30일 ${lead.recent}건${silent ? " · 페이지 조회까지 모두 0건" : ""}`, silent ? FIX.googleSilentTag : FIX.googleLead),
    ] : [
    row("구글 광고에 '구매' 전환이 있음", conv ? conv.purchase > 0 : null,
      conv ? (conv.purchase > 0 ? `구매 전환 ${conv.purchase}개` : conv.title) : google ? "리포트에 전환 설정이 없습니다 (다음 아침 자동 분석부터 채워짐)" : "구글 계정을 고르지 않았습니다", FIX.googleConv),
    row("최근 30일 구매가 잡힘", conv ? (conv.purchase > 0 ? conv.status === "ok" : false) : google && google.mode ? google.mode === "profit" : null,
      (conv ? (conv.status === "ok" ? (conv.recent != null ? `최근 30일 ${conv.recent}건` : "잡히고 있음") : conv.title)
        : google && google.mode ? (google.mode === "profit" ? "리포트가 매출로 판단 중" : "리포트가 클릭 효율로만 판단 중 (구매가 안 잡힘)") : "확인할 리포트가 없습니다") + buyNote(g, "구글 전환"),
      conv && conv.purchase === 0 ? FIX.googleConv : FIX.googleSilent),
    ]),
  ] });

  out[0].ask = store ? null : { tag: !!g && !g.tag && !(g.gtm && !boxRead), silent, kind: lead ? "lead" : "buy", signal: lead ? lead.recent === 0 : !!conv && conv.status === "silent" };

  // 네이버
  const nv = scan && scan.naver;
  const pages = naver && naver.tracking && Array.isArray(naver.tracking.pages) ? naver.tracking.pages : [];
  const naverTracked = effTracked(naver);     // 구매는 잡히지만 마진 · 건수 때문에 클릭 효율로 판단하는 계정
  const wcsOk = store ? true : nv ? nv.wcs : pages.length ? pages.some((p) => p.wcs) : null;
  out.push({ key: "naver", name: "네이버", rows: [
    row("홈페이지에 네이버 공통 스크립트", wcsOk, store ? "스마트스토어: 자동" : wcsOk == null ? "홈페이지를 읽지 못했습니다" : wcsOk ? `있음 (wcslog)${inBox(nv)}` : "보이지 않습니다", FIX.naverWcs),
    row("최근 구매가 잡힘", naver && naver.mode ? naver.mode !== "efficiency" || naverTracked : null,
      (naver && naver.mode ? (naver.mode === "efficiency" && !naverTracked ? "리포트가 클릭 효율로만 판단 중 (구매가 안 잡힘)" : (naver.tracking && naver.tracking.summary) || "리포트가 매출 · 문의로 판단 중")
        : "네이버 고객을 고르지 않았습니다") + (nv && nv.via === "gtm" && nv.conversion ? " · 태그 관리자에 네이버 전환 스크립트 있음" : ""), store ? FIX.smartstore : FIX.naverBuy),
  ] });

  // 메타
  const m = scan && scan.meta;
  out.push({ key: "meta", name: "메타 (페이스북 · 인스타그램)", rows: [
    row("홈페이지에 메타 픽셀", !m ? null : m.pixel, !m ? "홈페이지를 읽지 못했습니다" : m.pixel ? (m.ids.join(" · ") || "픽셀 있음") + inBox(m) : "보이지 않습니다",
      store ? FIX.smartstore : b ? FIX.metaPixelBuilder(b.name) : FIX.metaPixel),
    row("최근 구매가 잡힘", meta && meta.mode ? meta.mode === "profit" : null,
      (meta && meta.mode ? (meta.mode === "profit" ? "리포트가 구매로 판단 중" : "리포트가 클릭 효율로만 판단 중 (구매가 안 잡힘)") : meta ? "메타 리포트가 아직 없습니다" : "메타 계정을 고르지 않았습니다") + buyNote(m, "구매(Purchase)"), FIX.metaBuy),
  ] });

  out[2].ask = store ? null : { tag: !!m && !m.pixel, silent: false, kind: "buy", signal: !!m && m.pixel && !!meta && meta.mode === "efficiency" };

  const shown = only && only.length ? out.filter((s) => only.includes(s.key)) : out;
  const todo = shown.reduce((n, s) => n + s.rows.filter((r) => r.ok === false).length, 0);
  return { sections: shown, todo, builder: b };
}

// 고객에게 보낼 문구: 홈페이지에 네이버 확인 코드가 없을 때
export const trackAsk = (name) => `[유어팀 광고 리포트] ${callName(name)}, 네이버 광고를 보고 온 손님이 실제로 주문 · 문의했는지 아직 셀 수 없는 상태입니다. 홈페이지에 네이버 확인 코드가 없어서입니다.

홈페이지를 만든 업체에 아래 안내를 그대로 보내 주세요.
https://ads.ur-team.com/ads/guide/tracking

직접 고치기 어려운 홈페이지라면 이 메시지에 답장 주세요. 다른 방법을 알려 드리겠습니다.

카카오톡 채팅: ${KAKAO_CHAT}`;

// 구글 · 메타: 점검에서 나온 문제만 골라, 고객이 홈페이지 업체에 그대로 넘길 수 있는 문구. 부탁할 것이 없으면 ""
// 구글 · 메타 계정 안에서 우리가 할 일(전환 만들기)은 고객에게 부탁하지 않는다.
export function fixAsk(sec, { name = "", url = "" } = {}) {
  const a = sec && sec.ask;
  if (!a || !(a.tag || a.silent || a.signal)) return "";
  const meta = sec.key === "meta", m = meta ? "메타(인스타그램 · 페이스북)" : "구글", code = meta ? "메타 픽셀을" : "구글 태그를";
  const steps = [];
  if (a.tag) steps.push(`홈페이지 모든 페이지에 ${code} 붙여 주세요. 지금은 보이지 않습니다.`);
  else if (a.silent) steps.push(`구글 태그가 홈페이지에서 제대로 켜지는지 확인해 주세요. 광고를 누른 손님은 많은데 페이지를 본 기록이 0건입니다.`);
  if (a.signal || a.tag || a.silent) steps.push(a.kind === "lead"
    ? "상담 · 신청을 마친 화면에서 '신청 완료' 신호가 구글로 가게 해 주세요."
    : `신청이나 결제를 마친 화면에서 '완료' 신호가 ${meta ? "메타" : "구글"}로 가게 해 주세요. 쇼핑몰이면 결제 금액도 함께 보내 주세요.`);
  const page = String(url || "").length > 120 ? String(url).split(/[?#]/)[0].slice(0, 200) : String(url || "");
  const real = a.kind === "lead" && a.signal && !a.tag ? "\n\n그리고 최근 한 달 동안 홈페이지로 들어온 신청이 몇 건이었는지도 알려 주세요. 실제 건수와 비교해 보겠습니다." : "";
  return `[유어팀 광고 리포트] ${callName(name, "담당자님")}, ${m} 광고를 보고 온 손님의 ${a.kind === "lead" && !a.tag && !a.silent ? "신청이 최근 한 달 동안 한 건도 잡히지 않았습니다. 정말 없었는지, 신호가 빠진 것인지 확인이 필요합니다." : "신청 · 구매를 아직 셀 수 없는 상태로 보입니다."} 홈페이지를 만든 업체에 아래 내용을 그대로 보내 주세요.

${page ? `확인할 페이지: ${page}\n` : ""}${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}

붙일 코드와 번호는 이 메시지에 답장 주시면 보내 드리겠습니다.${real}

카카오톡 채팅: ${KAKAO_CHAT}`;
}
