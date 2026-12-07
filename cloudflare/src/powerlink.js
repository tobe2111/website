// 네이버 파워링크 광고주 모으기 — 운영사 영업용 (화면: powerlinkPages.js · /super/powerlink).
//
// 운영사가 등록한 키워드마다 네이버 파워링크 1~25위 광고를 읽어 "누가 광고비를 쓰고 있나"를 쌓는다.
// 매일 09시(KST) 일일 작업(scheduled.js runDaily)에 얹혀 돌고, 키워드를 넣을 때 한 번 바로 돈다.
// Claude · 외부 유료 API 를 쓰지 않는다 — 네이버 검색 결과 화면 한 장을 키워드당 한 번 읽을 뿐이다.
//
// 남기는 것: 업체명 · 홈페이지 · 광고 제목/문구 · 광고 집행 기간 · 키워드별 순위 · 처음/마지막으로 본 날.
// 남기지 않는 것: 이메일 등 연락처. 홈페이지에서 이메일을 자동 수집하는 것은 정보통신망법 제50조의2
// 위반이라, 이 모듈은 광고 목록 밖의 페이지(광고주 홈페이지)를 절대 열지 않는다.

import * as D from "./db.js";

// 키워드는 한꺼번에 읽지 않는다 — 5분 크론마다 몇 개씩, 그날 아직 안 읽은 것만 읽는다.
// 네이버에는 1분에 한 번 남짓만 가고, 서버도 한 번에 잠깐만 일한다. 400개면 09시 → 17시 무렵에 다 돈다.
//
// 5분 크론 한 번이 밖으로 부르는 횟수(Cloudflare 무료 요금제 한도 50)를 넘지 않게 나눈다:
//   키워드 4 × 2번(파워링크 · 쇼핑) + 홈페이지 하단 8곳 × 최대 3번(넘겨 주기 포함) = 32. 시트로 보내는 시간에는 하단 읽기를 쉰다.
// 2026-12-06 대표 "키워드도 계속 늘려야 할 것 같아 영구적으로" — 목표가 매일 저절로 늘어난다(AUTO_GROW_PER_DAY).
// 하루에 다 못 읽을 만큼 많아지면 며칠에 걸쳐 돌아가며 읽는다(keywordCycleDays). 이 값은 바닥 없는 증가를 막는 천장이다.
export const MAX_KEYWORDS = 3000;
export const MAX_KEYWORDS_OLD_NOTE = 400;  // 2026-12-06 대표 "2000에서 안 늘어나" — 포화를 밀어 올리려 300→400(업종 220 + 상품 180). 하루 수집 능력(1,152) 안.
// 5분마다 읽는 키워드 수. 2026-12-06 다음 수집을 끄면서(키워드 하나에 접속 3번 → 2번) 4 → 5 로 올렸다 — 접속 수는 오히려 12 → 10 으로 준다.
export const KEYWORDS_PER_TICK = 5;
export const START_HOUR_KST = 9;     // 매일 이 시각부터 그날 수집을 시작한다
// 하루에 읽을 수 있는 키워드 수(09시~자정, 5분마다 KEYWORDS_PER_TICK 개). 이보다 많으면 며칠에 나눠 돌아가며 읽는다.
export const KEYWORD_DAILY_CAP = KEYWORDS_PER_TICK * 12 * (24 - START_HOUR_KST);
/** 키워드 n개를 한 바퀴 다 읽는 데 걸리는 날 수 — 하루 능력 안이면 1(매일), 넘으면 2·3·…일에 한 번 */
export const keywordCycleDays = (n) => Math.max(1, Math.ceil((n | 0) / KEYWORD_DAILY_CAP));
// 날짜별 순위 원본 보관 기간. 90 → 30일(2026-12-06): 쓰는 곳은 최근 30일까지뿐이고, 줄이 쌓일수록 시트 · 자동 선정이 읽는 줄(D1 무료 한도)이 커진다.
export const KEEP_HITS_DAYS = 30;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export const kstToday = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

// 업체를 가르는 열쇠. 보통은 도메인이지만, 네이버 지도·블로그·스마트스토어처럼
// 여러 업체가 한 도메인을 나눠 쓰는 곳은 경로까지 봐야 서로 다른 업체가 하나로 합쳐지지 않는다.
const SHARED_HOST = /(^|\.)(naver\.com|naver\.me|kakao\.com|instagram\.com|modoo\.at|imweb\.me|netlify\.app|pages\.dev|github\.io)$/;
export function adKey(url) {
  const m = String(url).match(/^(?:https?:\/\/)?(?:www\.)?([^/?#]+)([^?#]*)/i);
  const host = (m?.[1] ?? String(url)).toLowerCase();
  if (!SHARED_HOST.test(host)) return host;
  return host + (m?.[2] ?? "").replace(/\/+$/, "");
}

const decode = (s) => String(s)
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ").trim();

// ---- 빼는 곳: 스마트스토어 · 대형 쇼핑몰 ----
// 운영사가 원하는 건 '자기 쇼핑몰을 가진 업체' 다. 스마트스토어는 네이버 안의 가게라 하단 정보 · 사업자번호를 읽을 수 없고,
// 쿠팡 같은 대형 쇼핑몰 · 홈쇼핑 · 오픈마켓은 영업 대상이 아니다. 파워링크 · 쇼핑검색광고 둘 다에서 뺀다.
export const BIG_MALLS = [
  "coupang.com", "gmarket.co.kr", "auction.co.kr", "11st.co.kr", "ssg.com", "lotteon.com", "interpark.com", "tmon.co.kr",
  "wemakeprice.com", "hmall.com", "hnsmall.com", "gsshop.com", "cjonmall.com", "lotteimall.com", "nsmall.com", "shoppingntmall.com",
  "kshop.co.kr", "ohou.se", "musinsa.com", "29cm.co.kr", "wconcept.co.kr", "kurly.com", "zigzag.kr", "a-bly.com", "aliexpress.com",
  "temu.com", "ssfshop.com", "lfmall.co.kr", "thehandsome.com", "hyundaihmall.com", "akmall.com", "galleria.co.kr", "shinsegae.com",
  "lotteshopping.com", "lotte.com", "danawa.com", "enuri.com", "kakao.com", "gift.kakao.com", "e-himart.co.kr", "lge.co.kr", "samsung.com",
];
const BIG_RE = new RegExp(`(^|\\.)(${BIG_MALLS.map((d) => d.replace(/\./g, "\\.")).join("|")})$`);
export function excludedHost(url) {
  const h = (String(url).match(/^(?:https?:\/\/)?([^/?#]+)/i)?.[1] || "").toLowerCase();
  return /(^|\.)smartstore\.naver\.com$|(^|\.)shopping\.naver\.com$|(^|\.)brand\.naver\.com$/.test(h) || BIG_RE.test(h);
}

// 쇼핑검색광고 순위는 파워링크와 같은 표(powerlink_hits)에 SHOP_RANK + 순위 로 둔다 — 키워드마다 두 줄을 구분하려는 것.
export const SHOP_RANK = 100;
export const DAUM_RANK = 200; // 다음(카카오) 검색광고 순위는 powerlink_hits 에 DAUM_RANK + 순위 로 둔다(네이버 쇼핑이 100대인 것과 같은 방식)
// 운영사 콘솔 토글. 2026-12-06 대표 "네이버가 우선이야. 네이버만 해." → 기본 꺼짐.
// 열쇠 이름을 바꿔(powerlink_daum → powerlink_daum_on) 예전에 저장된 '켜짐' 이 되살아나지 않게 한다. 다시 켜려면 콘솔에서 켠다.
export const DAUM_KEY = "powerlink_daum_on";
export const DAUM_DIAG_KEY = "powerlink_daum_diag";
// 기본 꺼짐 — 콘솔에서 'on' 을 저장해야 켜진다. 이미 모은 다음 광고주는 지우지 않는다(시트에도 그대로 남는다).
export async function daumEnabled(db) { return (await D.getSetting(db, DAUM_KEY)) === "on"; }
export const AD_TYPE = { pl: "파워링크", shop: "쇼핑", daum: "다음" };
export const rankLabel = (kw, rank) => (rank > SHOP_RANK ? `${kw}(쇼핑 ${rank - SHOP_RANK}위)` : `${kw}(${rank}위)`);
/** 순위 꼬리표 목록에서 같은 키워드(파워링크 · 쇼핑 따로)는 **가장 좋은 순위 하나만** 남긴다.
 *  한 업체가 같은 키워드에 광고를 두 칸 내거나(같은 날 7위 · 16위), 같은 업체 여러 주소를 합칠 때 겹친다 —
 *  시트에 '정수기추천(7위), 정수기추천(16위)' 처럼 보여 읽기 어려웠다(12-06 시트). 처음 나온 자리 순서는 그대로. */
export function bestRanks(labels) {
  const best = new Map();
  for (const t of labels) {
    const m = String(t).match(/^(.*)\((쇼핑 )?(\d+)위\)$/);
    const k = m ? m[1] + "|" + (m[2] ? "s" : "p") : "=" + t, n = m ? Number(m[3]) : 0;
    const cur = best.get(k);
    if (!cur) best.set(k, { t, n }); else if (n < cur.n) cur.t = t, cur.n = n;
  }
  return [...best.values()].map((v) => v.t);
}

/** 통합검색 HTML 속 쇼핑 묶음 → 쇼핑검색광고(광고 표시가 붙은 상품)만, 스마트스토어 · 대형몰은 뺀다.
 *  화면은 상품마다 JSON 한 덩어리를 품고 있다 — 통째로 해석하지 않고(1.7MB) 광고 표시 주변만 읽는다. */
export function parseShoppingAds(html) {
  const s = String(html);
  const MARK = '"sourceType":"AD","sasType":"SHOPPING"';
  const unesc = (v) => String(v || "").replace(/\\u002F/g, "/").replace(/\\u0026/g, "&").replace(/\\"/g, '"');
  const pick = (chunk, re) => unesc(chunk.match(re)?.[1] || "");
  const ads = [], seen = new Set();
  for (let i = s.indexOf(MARK); i >= 0; i = s.indexOf(MARK, i + MARK.length)) {
    const end = s.indexOf('"slotType"', i);
    const chunk = s.slice(i, end > 0 ? Math.min(end, i + 12000) : i + 12000);
    const mallUrl = pick(chunk, /"mallUrl":\{[^}]*?"pcUrl":"([^"]+)"/);
    const productUrl = pick(chunk, /"productUrl":\{[^}]*?"pcUrl":"([^"]+)"/);
    const mallId = pick(chunk, /"mallId":"([^"]*)"/);
    const url = /^https?:\/\//i.test(productUrl) ? productUrl : mallUrl;
    if (!/^https?:\/\//i.test(url) || mallId.startsWith("ncp_") || excludedHost(mallUrl) || excludedHost(productUrl)) continue;
    // 업체 홈페이지는 상품 주소의 첫 화면 — 하단 정보도 여기서 읽는다
    const home = url.match(/^https?:\/\/[^/?#]+/i)[0] + "/";
    const key = adKey(home);
    if (seen.has(key)) continue;
    seen.add(key);
    const decode1 = (v) => v.replace(/\\u[0-9a-fA-F]{4}/g, (m) => String.fromCharCode(parseInt(m.slice(2), 16)));
    const name = decode1(pick(chunk, /"mallName":"([^"]*)"/)).slice(0, 80);
    ads.push({ rank: SHOP_RANK + ads.length + 1, name: name || key, url: home.slice(0, 500), key,
      title: decode1(pick(chunk, /"productName":"([^"]*)"/)).slice(0, 120), desc: "", period: "", type: "shop" });
  }
  return ads;
}

// 통합검색 화면은 키워드 하나에 1.8MB 안팎인데, 쇼핑광고는 중간(실측 12-06 '누수탐지': 0.81MB 언저리)에 몰려 있다.
// 끝까지 받지 않고, 쇼핑광고를 본 뒤 SHOP_TAIL 만큼 더 나오지 않으면 멈춘다(CPU · 시간 절약 — 무료 요금제는 한 번에 CPU 10ms).
export const SHOP_TAIL = 200_000;
export const SHOP_MAX = 1_400_000;
const SHOP_MARK = '"sourceType":"AD","sasType":"SHOPPING"';
export async function readShoppingPage(res) {
  if (!res.body || !res.body.getReader) return await res.text();
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let text = "", lastMark = -1, scanned = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) { text += dec.decode(); break; }
      text += dec.decode(value, { stream: true });
      // 새로 들어온 부분만 훑는다(표시가 조각 경계에 걸쳐도 놓치지 않게 표시 길이만큼 겹쳐서)
      for (let i = text.indexOf(SHOP_MARK, Math.max(0, scanned - SHOP_MARK.length)); i >= 0; i = text.indexOf(SHOP_MARK, i + 1)) lastMark = i;
      scanned = text.length;
      if ((lastMark >= 0 && text.length - lastMark > SHOP_TAIL) || text.length > SHOP_MAX) break;
    }
  } finally { reader.cancel().catch(() => {}); }
  return text;
}

export async function fetchShoppingAds(keyword) {
  const u = new URL("https://search.naver.com/search.naver");
  u.searchParams.set("query", keyword);
  try {
    const res = await fetch(u, { headers: { "user-agent": UA, "accept-language": "ko-KR,ko;q=0.9" } });
    if (!res.ok) return { error: `네이버 쇼핑 응답 ${res.status}` };
    return { ads: parseShoppingAds(await readShoppingPage(res)) };
  } catch (e) {
    return { error: `네이버 쇼핑 접속 실패: ${String(e && e.message || e).slice(0, 60)}` };
  }
}

/** 네이버 광고 목록 HTML → [{rank, name, url, key, title, desc, period}] */
export function parseAds(html) {
  const items = String(html).split(/<li [^>]*class="lst[ "]/).slice(1);
  const ads = [];
  for (const it of items) {
    const url = it.match(/"display_url":"([^"]+)"/)?.[1];
    if (!url || !/^https?:\/\//i.test(url)) continue;
    const title = decode(it.match(/class="lnk_tit">([\s\S]*?)<\/span>/)?.[1] ?? "").slice(0, 120);
    ads.push({
      rank: ads.length + 1,
      name: (decode(it.match(/class="site"[^>]*>([^<]*)</)?.[1] ?? "") || title).slice(0, 80),
      url: url.slice(0, 500),
      key: adKey(url),
      title,
      desc: decode(it.match(/class="link_desc"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "").slice(0, 200),
      period: (it.match(/광고집행기간<\/span>\s*<em class="txt">([^<]*)<\/em>/)?.[1] ?? "").slice(0, 20),
    });
  }
  return ads;
}

/** 키워드 하나를 네이버에서 읽는다. 실패하면 { error } */
export async function fetchAds(keyword) {
  const u = new URL("https://ad.search.naver.com/search.naver");
  u.searchParams.set("where", "ad");
  u.searchParams.set("query", keyword);
  try {
    const res = await fetch(u, { headers: { "user-agent": UA, "accept-language": "ko-KR,ko;q=0.9" } });
    if (!res.ok) return { error: `네이버 응답 ${res.status}` };
    const ads = parseAds(await res.text());
    // 광고가 아예 없는 키워드도 있지만, 화면 구조가 바뀌어 못 읽은 것일 수도 있다 — 둘을 구분해 알린다
    return { ads };
  } catch (e) {
    return { error: `접속 실패: ${String(e && e.message || e).slice(0, 80)}` };
  }
}

// ---- 카카오(다음) 검색광고 ----
// 다음 통합검색의 광고(프리미엄링크/비즈사이트)를 읽는다. 네이버와 **따로** 수집한다(광고 종류 '다음').
// ⚠️ 다음 광고 HTML 구조는 이 환경에서 볼 수 없어 **라이브에서 확인**해야 한다 — 그래서 기본 꺼짐이고,
//   돌 때마다 진단(ads 수 · '광고' 표시 수 · 광고영역 샘플)을 powerlink_daum_diag 에 남긴다. 운영사 콘솔에서 보고 맞춘 뒤 켠다.
const DAUM_UA = UA;
// 다음 광고 링크는 보통 리다이렉트(rc/rd.search.daum.net)로 감싸이고 진짜 주소가 쿼리(&q=|&url=|&rurl=)에 담긴다.
function daumRealUrl(href) {
  try {
    const u = new URL(href, "https://search.daum.net/");
    if (/(^|\.)search\.daum\.net$/.test(u.hostname)) {
      for (const k of ["url", "rurl", "u", "q", "link"]) { const v = u.searchParams.get(k); if (v && /^https?:\/\//i.test(v)) return v; }
      return "";
    }
    return /^https?:$/.test(u.protocol) ? u.toString() : "";
  } catch { return ""; }
}
// 다음 화면에 함께 걸리는 포털 자체 링크(도움말 · 신청하기 · 다음 루프 · 사전 등) — 광고주가 아니다
const PORTAL_HOST = /(^|\.)(daum\.net|daumcdn\.net|kakao\.com|naver\.com|nate\.com)$/i;
const daumHost = (url) => (String(url).match(/^(?:https?:\/\/)?([^/?#]+)/i)?.[1] || "").toLowerCase();
/** 다음 광고 목록 HTML → 광고주. 다음의 파워링크 칸은 네이버 광고를 받아 싣는데, 링크가 네이버 **클릭 과금 주소(ader.naver.com)** 다.
 *  ⚠️ 그 링크는 절대 열지 않는다(열면 광고주에게 클릭 요금이 나간다). 대신 광고 한 칸(c-item-ad)에 함께 실린
 *  ① 클릭 기록용 진짜 주소(onclick 의 d=…) ② 화면에 보이는 주소(txt_url) 로 홈페이지를 알아낸다.
 *  (2026-12-06 실측: 전에는 클릭 주소를 그대로 저장해 '다음' 광고주 544곳이 전부 '업체 홈페이지가 아님' 이었다) */
export function parseDaumAds(html) {
  const src = String(html || "");
  const ads = [], seen = new Set();
  const push = (real, name, title, desc) => {
    if (!real || excludedHost(real) || PORTAL_HOST.test(daumHost(real))) return;
    const key = adKey(real);
    if (seen.has(key)) return; seen.add(key);
    ads.push({ rank: ads.length + 1, name: (name || title || key).slice(0, 80), url: real.slice(0, 500), key, title: (title || name || "").slice(0, 120), desc: (desc || "").slice(0, 200), period: "" });
  };
  const items = src.split(/<div class="c-item-ad"/).slice(1);
  for (const it of items) {
    const chunk = it.slice(0, 8000);
    let real = "";
    const d = chunk.match(/[?&]d=(https?%3A%2F%2F[^&'"]+)/i);
    if (d) { try { real = decodeURIComponent(d[1]); } catch {} }
    if (!/^https?:\/\//i.test(real)) {
      const shown = decode(chunk.match(/class="txt_url[^"]*">([\s\S]*?)<\/span>/)?.[1] || "").replace(/\s+/g, "");
      real = /^[^\s/]+\.[^\s/]+/.test(shown) ? `https://${shown.replace(/^https?:\/\//i, "")}` : "";
    }
    if (real && !/\/$/.test(real) && !/[?#]/.test(real) && real.split("/").length <= 3) real += "/";
    push(real, decode(chunk.match(/class="link_site">([\s\S]*?)<\/span>/)?.[1] || ""),
      decode(chunk.match(/class="txt_headline">([\s\S]*?)<\/span>/)?.[1] || ""),
      decode(chunk.match(/class="conts-desc">([\s\S]*?)<\/p>/)?.[1] || ""));
  }
  if (items.length) return ads;
  // 예전 구조(광고 칸 표시가 없을 때) — 리다이렉트 안의 진짜 주소만. 클릭 과금 주소 · 포털 링크는 버린다.
  const blocks = [...src.matchAll(/<(?:div|ul|section)[^>]*(?:class|id)="[^"]*(?:ad|biz|prem|sponsor)[^"]*"[\s\S]*?<\/(?:div|ul|section)>/gi)].map((m) => m[0]);
  const area = blocks.join("\n") || src;
  for (const m of area.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const real = daumRealUrl(m[1].replace(/&amp;/g, "&"));
    const title = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 120);
    if (title) push(real, title, title, "");
  }
  return ads;
}

/** 한 번만 — 예전 파서가 쌓은 '다음' 줄 가운데 클릭 과금 주소(ader) · 포털 링크인 것을 지운다.
 *  같은 광고주는 다음 수집 때 진짜 홈페이지 주소로 다시 들어온다. */
export const DAUM_FIX_KEY = "powerlink_daum_v";
export async function cleanDaumJunk(db) {
  if ((await D.getSetting(db, DAUM_FIX_KEY)) === "2") return 0;
  const rows = await D.all(db, "SELECT key, url FROM powerlink_ads WHERE ad_types = ?", AD_TYPE.daum);
  let n = 0;
  for (const r of rows) {
    if (!/ader\.naver\.com/i.test(r.url) && !PORTAL_HOST.test(daumHost(r.url))) continue;
    await D.run(db, "DELETE FROM powerlink_hits WHERE key = ?", r.key);
    await D.run(db, "DELETE FROM powerlink_ads WHERE key = ?", r.key);
    n++;
  }
  await D.setSetting(db, DAUM_FIX_KEY, "2");
  return n;
}
export async function fetchDaumAds(keyword) {
  const u = new URL("https://search.daum.net/search");
  u.searchParams.set("w", "tot"); u.searchParams.set("q", keyword);
  try {
    const res = await fetch(u, { headers: { "user-agent": DAUM_UA, "accept-language": "ko-KR,ko;q=0.9" } });
    if (!res.ok) return { error: `다음 응답 ${res.status}`, diag: { http: res.status } };
    const html = await res.text();
    const ads = parseDaumAds(html);
    const marker = (html.match(/광고/g) || []).length;
    const sample = (html.match(/<(?:div|ul|section)[^>]*(?:class|id)="[^"]*(?:ad|biz|prem|sponsor)[^"]*"[\s\S]{0,400}/i) || [""])[0].replace(/\s+/g, " ").slice(0, 400);
    return { ads, diag: { ads: ads.length, 광고표시: marker, sample } };
  } catch (e) {
    return { error: `다음 접속 실패: ${String(e && e.message || e).slice(0, 80)}`, diag: { err: String(e && e.message || e).slice(0, 80) } };
  }
}

// ---- 키워드 ----
export const cleanKeyword = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 40);

export const listKeywords = (db) => D.all(db, "SELECT * FROM powerlink_keywords ORDER BY created_at, keyword");

export async function addKeyword(db, raw, { auto = false } = {}) {
  const kw = cleanKeyword(raw);
  if (!kw) return { error: "키워드를 넣어 주세요." };
  const n = (await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_keywords")).n;
  const had = await D.first(db, "SELECT keyword FROM powerlink_keywords WHERE keyword=?", kw);
  if (had) return { error: `"${kw}" 는 이미 등록돼 있습니다.` };
  if (n >= MAX_KEYWORDS) return { error: `키워드는 ${MAX_KEYWORDS}개까지 등록할 수 있습니다. 안 쓰는 키워드를 먼저 빼 주세요.` };
  await D.run(db, "INSERT INTO powerlink_keywords (keyword, created_at, auto) VALUES (?, datetime('now'), ?)", kw, auto === true ? 1 : Number(auto) | 0);
  return { keyword: kw };
}

/** 여러 개 한 번에 — 쉼표 · 줄바꿈으로 나눈다. 바로 읽지 않고 5분 크론이 나눠 읽는다(넣자마자 차례가 온다). */
export async function addKeywords(db, raw) {
  const list = [...new Set(String(raw || "").split(/[,\n]/).map(cleanKeyword).filter(Boolean))];
  const added = [], skipped = [];
  for (const kw of list) { const r = await addKeyword(db, kw); (r.error ? skipped : added).push(kw); }
  return { added, skipped };
}

export const removeKeyword = (db, kw) => D.run(db, "DELETE FROM powerlink_keywords WHERE keyword=?", cleanKeyword(kw));

// ---- 수집 ----
/** 키워드 하나를 읽어 쌓는다. 같은 날 다시 돌리면 그날 순위를 새 결과로 바꾼다. */
export async function collectKeyword(db, keyword, { today = kstToday(), fetcher = fetchAds, shopFetcher } = {}) {
  // 시험에서 파워링크만 갈아 끼우면 쇼핑은 진짜 네이버로 가지 않게 — 기본 읽기일 때만 쇼핑도 기본으로 읽는다
  if (shopFetcher === undefined) shopFetcher = fetcher === fetchAds ? fetchShoppingAds : null;
  const r = await fetcher(keyword);
  if (r.error) {
    await D.run(db, "UPDATE powerlink_keywords SET last_run_at=datetime('now'), last_error=? WHERE keyword=?", r.error, keyword);
    return { keyword, error: r.error };
  }
  const shop = shopFetcher ? await shopFetcher(keyword) : { ads: [] };
  // 🟡 카카오(다음) — 켜 둔 경우만, 네이버와 따로. 진단은 매번 남긴다(라이브 구조 확인용).
  let daum = { ads: [] };
  if (fetcher === fetchAds && await daumEnabled(db)) {
    daum = await fetchDaumAds(keyword);
    await D.setSetting(db, DAUM_DIAG_KEY, JSON.stringify({ at: new Date().toISOString(), keyword, ...(daum.diag || {}), error: daum.error || "" })).catch(() => {});
  }
  // 스마트스토어 · 대형 쇼핑몰은 파워링크에서도 뺀다. 쇼핑 · 다음 쪽은 읽을 때 이미 뺐다
  const ads = [...r.ads.filter((a) => !excludedHost(a.url)).map((a) => ({ ...a, type: "pl" })), ...(shop.ads || []),
    ...((daum.ads || []).map((a) => ({ ...a, type: "daum", rank: DAUM_RANK + a.rank })))];
  // 이미 아는 업체를 한 번에 읽는다 (광고마다 묻지 않는다)
  const keys = [...new Set(ads.map((a) => a.key))];
  const known = new Set(keys.length
    ? (await D.all(db, `SELECT key FROM powerlink_ads WHERE key IN (${keys.map(() => "?").join(",")})`, ...keys)).map((r) => r.key)
    : []);
  const fresh = keys.filter((k) => !known.has(k)).length;
  const stmts = [db.prepare("DELETE FROM powerlink_hits WHERE day=? AND keyword=?").bind(today, keyword)];
  // 광고 종류는 '파워링크,쇼핑' 처럼 모아 둔다(한 업체가 둘 다 할 수 있다)
  const addType = `ad_types = CASE WHEN instr(',' || ad_types || ',', ',' || excluded.ad_types || ',') > 0 THEN ad_types
      WHEN ad_types = '' THEN excluded.ad_types ELSE ad_types || ',' || excluded.ad_types END`;
  const seenDay = `days = days + (CASE WHEN last_seen = excluded.last_seen THEN 0 ELSE 1 END), last_seen=excluded.last_seen`;
  // D1 무료 한도(하루 쓴 줄 10만) — 오늘 이미 다른 키워드에서 본 업체(같은 광고 종류)는 다시 쓰지 않는다.
  // 한 업체가 키워드 수십 개에 함께 뜨므로, 이것만으로 광고주 표 쓰기가 크게 준다.
  const onlyNew = `WHERE powerlink_ads.last_seen <> excluded.last_seen OR instr(',' || powerlink_ads.ad_types || ',', ',' || excluded.ad_types || ',') = 0`;
  for (const a of ads) {
    stmts.push((a.type === "shop" || a.type === "daum")
      // 쇼핑 광고는 상품 이름뿐이라, 파워링크로 이미 아는 업체의 광고 문구 · 주소를 덮지 않는다
      ? db.prepare(`INSERT INTO powerlink_ads (key, name, url, title, descr, period, first_seen, last_seen, days, ad_types)
          VALUES (?,?,?,?,?,?,?,?,1,?)
        ON CONFLICT(key) DO UPDATE SET ${addType}, ${seenDay} ${onlyNew}`)
        .bind(a.key, a.name, a.url, a.title, a.desc, a.period, today, today, a.type === "daum" ? AD_TYPE.daum : AD_TYPE.shop)
      : db.prepare(`INSERT INTO powerlink_ads (key, name, url, title, descr, period, first_seen, last_seen, days, ad_types)
          VALUES (?,?,?,?,?,?,?,?,1,?)
        ON CONFLICT(key) DO UPDATE SET name=excluded.name, url=excluded.url, title=excluded.title, descr=excluded.descr,
          period=excluded.period, ${addType}, ${seenDay} ${onlyNew}`)
        .bind(a.key, a.name, a.url, a.title, a.desc, a.period, today, today, AD_TYPE.pl));
    stmts.push(db.prepare("INSERT OR REPLACE INTO powerlink_hits (day, keyword, rank, key) VALUES (?,?,?,?)").bind(today, keyword, a.rank, a.key));
  }
  const note = [ads.length ? "" : "광고가 하나도 없었습니다 — 광고 없는 키워드이거나 네이버 화면이 바뀌었을 수 있습니다.",
    shop.error ? `쇼핑검색광고는 못 읽음(${shop.error})` : ""].filter(Boolean).join(" · ");
  stmts.push(db.prepare("UPDATE powerlink_keywords SET last_run_at=datetime('now'), last_count=?, last_error=? WHERE keyword=?").bind(ads.length, note, keyword));
  // 한 번에 묶어 보냅니다 — 한 줄씩 보내면 키워드당 50여 번이 되어, 무료 요금제의
  // "한 번 실행에 DB 질의 50번" 한도에 걸려 뒤 단계(시트·푸터)가 통째로 멈춥니다.
  await db.batch(stmts);
  return { keyword, count: ads.length, shop: (shop.ads || []).length, fresh };
}

/** 일일 작업 — 등록된 키워드 전부 (scheduled.js runDaily) */
/** 등록된 키워드를 지금 전부 읽는다 — '모든 키워드 지금 다시 수집' 버튼 · 시험용 */
export async function runPowerlinkCollect(env, { fetcher, today = kstToday() } = {}) {
  const db = env.DB;
  const kws = (await listKeywords(db)).slice(0, MAX_KEYWORDS);
  const out = [];
  for (const k of kws) {
    out.push(await collectKeyword(db, k.keyword, { today, fetcher }));
    if (!fetcher) await new Promise((r) => setTimeout(r, 1500)); // 네이버에 부담 주지 않게 천천히
  }
  return { keywords: kws.length, ok: out.filter((o) => !o.error).length, fresh: out.reduce((s, o) => s + (o.fresh || 0), 0) };
}

/** 5분 크론 — 오늘(KST) 아직 안 읽은 키워드를 몇 개씩 읽는다. 09시 전에는 쉰다. */
export async function runKeywordTick(env, { fetcher, nowMs = Date.now(), limit = KEYWORDS_PER_TICK } = {}) {
  const db = env.DB;
  await cleanDaumJunk(db).catch(() => 0);
  const today = kstToday(nowMs);
  // 09시 전에는 '지금 다시 모으기' 로 비워 둔 것(last_run_at='')만 읽는다
  const early = new Date(nowMs + 9 * 3600e3).getUTCHours() < START_HOUR_KST;
  // last_run_at 은 UTC 로 적힌다 — 9시간 더해 한국 날짜로 비교한다
  // 키워드가 하루 능력보다 많으면 '오늘 안 읽은 것' 이 아니라 '한 바퀴(cycle 일) 동안 안 읽은 것' 을 오래된 순으로 읽는다
  // D1 읽기를 아끼려고: 키워드 수(주기 계산용)는 한 시간에 한 번만 세고, 읽을 차례는 색인(last_run_at)에서 앞의 몇 줄만 본다.
  // '한국 날짜 ≤ 오늘 − 주기' 는 'UTC 시각 < (오늘 − 주기 + 1)일 한국 0시' 와 같다 — 함수를 씌우지 않아야 색인을 탄다.
  const CYC = "powerlink_kw_cycle";
  let cyc = {}; try { cyc = JSON.parse((await D.getSetting(db, CYC)) || "{}") || {}; } catch {}
  if (!cyc.at || nowMs - Date.parse(cyc.at) >= 3600e3) {
    cyc = { at: new Date(nowMs).toISOString(), cycle: keywordCycleDays((await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_keywords")).n) };
    await D.setSetting(db, CYC, JSON.stringify(cyc));
  }
  const cycle = Math.max(1, cyc.cycle | 0);
  const cut = new Date(Date.parse(`${today}T00:00:00Z`) - 9 * 3600e3 - (cycle - 1) * 86400e3).toISOString().slice(0, 19).replace("T", " ");
  const due = await D.all(db, `SELECT keyword FROM powerlink_keywords
    WHERE last_run_at ${early ? "= ''" : "< ?"} ORDER BY last_run_at, created_at LIMIT ?`, ...(early ? [] : [cut]), limit);
  const out = [];
  for (const k of due) out.push(await collectKeyword(db, k.keyword, { today, fetcher }));
  return { keywords: due.length, ok: out.filter((o) => !o.error).length, fresh: out.reduce((s, o) => s + (o.fresh || 0), 0) };
}

/** '모든 키워드 지금 다시 수집' — 한꺼번에 읽지 않고, 5분 크론이 다시 집어 가도록 표시만 한다 */
export const requeueAll = (db) => D.run(db, "UPDATE powerlink_keywords SET last_run_at=''");

/** 일일 작업 — 오래된 순위 원본만 지운다(수집은 5분 크론이 나눠서 한다) */
export const purgeHits = (env, today = kstToday()) =>
  D.run(env.DB, "DELETE FROM powerlink_hits WHERE day < date(?, ?)", today, `-${KEEP_HITS_DAYS} days`);

// ---- 읽기 ----
/** 광고주 목록. keyword 를 주면 그 키워드에 걸린 적 있는 곳만, onlyNew 면 오늘 처음 본 곳만. */
export async function listAds(db, { keyword = "", onlyNew = false, inquiry = false, shop = false, hasEmail = false, needConsent = false, q = "", today = kstToday(), limit = 1000 } = {}) {
  const where = [], args = [];
  if (hasEmail) where.push("a.email != ''");
  if (needConsent) where.push("a.footer_has_email = 1 AND a.email = '' AND (a.biz_no = '' OR replace(replace(a.biz_no,'-',''),' ','') NOT IN (SELECT biz_no FROM powerlink_consent WHERE biz_no <> ''))"); // 하단에 이메일은 있는데 주소가 없고, 아직 동의 처리 안 된 곳
  if (shop) where.push("instr(a.ad_types, '쇼핑') > 0");
  if (inquiry) where.push("a.inquiry_url != ''");
  if (keyword) { where.push("a.key IN (SELECT key FROM powerlink_hits WHERE keyword=?)"); args.push(keyword); }
  if (onlyNew) { where.push("a.first_seen=?"); args.push(today); }
  if (q) { where.push("(a.name LIKE ? OR a.url LIKE ? OR a.title LIKE ? OR a.biz_name LIKE ? OR a.address LIKE ?)"); const like = `%${q}%`; args.push(like, like, like, like, like); }
  const rows = await D.all(db, `SELECT a.* FROM powerlink_ads a ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY a.last_seen DESC, a.days DESC, a.name LIMIT ?`, ...args, limit);
  if (!rows.length) return rows;
  // 가장 최근에 본 날의 키워드별 순위를 붙인다 — 보여 줄 업체 것만, 90개씩 나눠 묻는다
  // (쌓인 순위 전체를 읽지 않는다. D1 은 한 질의에 값을 100개까지만 받는다)
  const by = new Map();
  // 많이 보여 줄 때(시트 · 내보내기)는 한 번에 묻는다 — 90개씩 나누면 4천 곳에 45번이 되어, 무료 요금제의
  // '한 번 실행에 D1 질의 50번' 한도를 이것만으로 넘겼다(12-07: 시트가 00:11 뒤로 멈춤). 읽는 줄 수는 같다(광고주 표 + 그날 순위).
  if (rows.length > 900) {
    const want = new Set(rows.map((r) => r.key));
    const hits = await D.all(db, `SELECT h.key, h.keyword, h.rank FROM powerlink_ads a
      JOIN powerlink_hits h ON h.key = a.key AND h.day = a.last_seen ORDER BY h.keyword, h.rank`);
    for (const h of hits) { if (!want.has(h.key)) continue; if (!by.has(h.key)) by.set(h.key, []); by.get(h.key).push(rankLabel(h.keyword, h.rank)); }
  } else for (let i = 0; i < rows.length; i += 90) {
    const part = rows.slice(i, i + 90);
    // 광고주(기본키) → 그 날의 순위(색인 key, day)로 찾아가야 그 날 줄만 읽는다(예전 순서는 업체의 모든 날 순위를 다 읽었다)
    const hits = await D.all(db, `SELECT h.key, h.keyword, h.rank FROM powerlink_ads a
      JOIN powerlink_hits h ON h.key = a.key AND h.day = a.last_seen
      WHERE a.key IN (${part.map(() => "?").join(",")}) ORDER BY h.keyword, h.rank`, ...part.map((r) => r.key));
    for (const h of hits) { if (!by.has(h.key)) by.set(h.key, []); by.get(h.key).push(rankLabel(h.keyword, h.rank)); }
  }
  for (const r of rows) r.ranks = bestRanks(by.get(r.key) || []).join(", ");
  return rows;
}

export async function counts(db, today = kstToday()) {
  const r = await D.first(db, `SELECT COUNT(*) AS total,
      SUM(CASE WHEN last_seen=? THEN 1 ELSE 0 END) AS today,
      SUM(CASE WHEN first_seen=? THEN 1 ELSE 0 END) AS fresh FROM powerlink_ads`, today, today);
  return { total: r.total | 0, today: r.today | 0, fresh: r.fresh | 0 };
}

// ---- 같은 업체 한 줄로 ----
/** 사업자등록번호가 같은 줄을 한 줄로 합친다 — 한 회사가 홈페이지 주소를 여러 개 쓰며 광고하는 경우
 *  (실측 12-06: 사업자번호 797줄 중 서로 다른 번호 738개 · 최대 8개 주소). 영업이 같은 곳에 두 번 연락하지 않게.
 *  대표 줄은 이메일이 있는 줄 → 먼저 온 줄(최근에 본 순). 빈 칸은 같은 업체 다른 줄에서 채우고,
 *  나머지 주소는 sameBizUrls 에 모은다. 사업자번호가 없는 줄은 그대로 둔다. 순서는 대표 줄 자리 그대로. */
export function mergeSameBiz(rows) {
  const groups = new Map(), out = [];
  for (const r of rows) {
    const no = String(r.biz_no || "").replace(/\D/g, "");
    if (no.length !== 10) { out.push({ ...r, sameBizUrls: "" }); continue; }
    if (!groups.has(no)) { const g = []; groups.set(no, g); out.push(g); }
    groups.get(no).push(r);
  }
  return out.map((g) => {
    if (!Array.isArray(g)) return g;
    const lead = g.find((r) => String(r.email || "").trim()) || g[0];
    const m = { ...lead };
    for (const r of g) for (const k of Object.keys(r)) if ((m[k] === "" || m[k] == null) && r[k] !== "" && r[k] != null) m[k] = r[k];
    if (!String(lead.email || "").trim()) { m.email = ""; m.email_source = lead.email_source; } // 이메일 칸은 출처와 짝이 맞아야 한다
    m.ad_types = [...new Set(g.flatMap((r) => String(r.ad_types || "").split(",")).filter(Boolean))].join(",") || lead.ad_types;
    m.ranks = bestRanks(g.flatMap((r) => String(r.ranks || "").split(", ")).filter(Boolean)).join(", ");
    m.first_seen = g.map((r) => r.first_seen).filter(Boolean).sort()[0] || lead.first_seen;
    m.last_seen = g.map((r) => r.last_seen).filter(Boolean).sort().pop() || lead.last_seen;
    m.days = Math.max(...g.map((r) => Number(r.days) || 0));
    m.sameBizUrls = g.filter((r) => r !== lead).map((r) => r.url).join(" ");
    return m;
  });
}

// ---- 엑셀(CSV) ----
const cell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** 표 → 줄 배열 (첫 줄은 머리). safe 면 = + - @ 로 시작하는 칸 앞에 ' 를 붙여 엑셀이 수식으로 읽지 않게 한다.
 *  구글 시트에 직접 쓸 때는 '있는 그대로(RAW)' 로 보내 수식이 안 되므로 safe 가 필요 없다. */
export function toCsvRows(rows, { safe = false } = {}) {
  const head = ["업체명", "홈페이지", "광고 종류", "광고 제목", "광고 문구", "광고 집행 기간", "최근 노출 키워드(순위)", "처음 본 날", "마지막 본 날", "본 날 수",
    "상호", "대표자", "사업자등록번호", "주소", "대표 전화", "통신판매업 신고번호", "제휴·가맹 문의 페이지", "하단 정보 읽은 날", "하단 정보 메모",
    `이메일 (${EMAIL_WARN})`, "이메일 출처", "영업 상태(국세청)", "하단 이메일", "같은 업체의 다른 홈페이지", "부를 이름(빈칸이면 '담당자님')"];
  const body = rows.map((r) => [r.name, r.url, r.ad_types || AD_TYPE.pl, r.title, r.descr, r.period, r.ranks, r.first_seen, r.last_seen, r.days,
    r.biz_name, r.ceo, r.biz_no, r.address, r.phone, r.mail_order_no, inquiryOk(r.inquiry_url) ? r.inquiry_url : "", String(r.footer_at || "").slice(0, 10), r.footer_error,
    r.email || "", r.email ? EMAIL_SOURCE_LABEL[r.email_source] || r.email_source : r.email_masked ? "공공 기록에 있으나 가려짐" : "", r.biz_status || "",
    r.email ? "" : Number(r.footer_has_email) ? "있음 · 수집 동의 필요" : "", r.sameBizUrls || "", callName(r)]);
  const fix = (v) => { const t = String(v ?? ""); return safe && /^[=+\-@\t]/.test(t) ? "'" + t : t; };
  return [head, ...body].map((r) => r.map(fix));
}
// '동의 요청 대상' 탭 — 맨 앞에 '동의' 칸을 둔다. 이 칸에 아무 표시나 하면(범위 드래그 가능) 그 줄을 수집 동의로 처리한다.
// 우리가 1시간마다 다시 쓰되, 다시 쓰기 **전에** 표시한 줄을 먼저 읽어 처리한다(powerlinkSheet.js). 처리된 표시는 지워진다.
export const NEED_CONSENT_HEAD = ["동의 (이 칸에 O 등 아무 표시 · 여러 줄 드래그 가능)", "업체명", "홈페이지", "사업자등록번호", "하단 읽은 날"];
export function needConsentRows(rows) {
  const fix = (v) => { const t = String(v ?? ""); return /^[=+\-@\t]/.test(t) ? "'" + t : t; };
  return [NEED_CONSENT_HEAD, ...rows.map((r) => ["", r.name, r.url, r.biz_no, String(r.footer_at || "").slice(0, 10)].map(fix))];
}
// '연락 가능 업체' 탭 — 깔끔한 연락 목록(이메일 있는 곳만). 영업에 바로 쓰는 한 장.
// ---- 부를 이름(메일 · 전화 호칭) ----
// 광고에 쓴 업체명은 광고 문구인 경우가 많다('100만구독설비', '1천만원 지원, b;eat', '가장맛있는치킨창업').
// 그래서 ① 홈페이지 하단의 상호(법에 따라 공개하는 진짜 이름)를 먼저, ② 없으면 광고 업체명이 이름처럼 보일 때만,
// ③ 둘 다 아니면 빈칸 — 빈칸이면 '담당자님' 으로 부른다.
const CORP = /\(\s*(주|유|사|재|합|의)\s*\)|㈜|주식회사|유한회사|유한책임회사|합자회사|합명회사|사단법인|재단법인|농업회사법인|영농조합법인|협동조합/g;
const AD_COPY = /(\d|%|!|\?|,|;|·|\||\/|~|창업|지원|무료|할인|최저|최대|1위|이벤트|특가|상담|가맹|모집|문의|전문|추천|가격|비용|견적|싼곳|잘하는|맛있는|빠른|저렴|당일|무이자|무사고|공식|본사|직영)/;
/** 제휴 문의 칸에 내보내도 되는 주소인가 — 카드 혜택 · 이벤트 · 상품 · 후기 · 뉴스 화면은 창구가 아니다.
 *  예전에 잘못 저장된 값(30일 뒤에야 다시 읽는다)도 시트에 나가기 전에 여기서 거른다. */
const BAD_INQUIRY = /(card|event|product[-_]?review|product_view|shopdetail|goods_view|newsroom|\/news\/|\/review|\/industry\/\d{4}\/)/i;
export const inquiryOk = (u) => !!u && !BAD_INQUIRY.test(String(u));
export function callName(r) {
  // 전화번호가 붙은 이름('코웨이렌탈 1670-3060')은 번호를 뗀다
  const clean = (v) => String(v || "").replace(CORP, " ").replace(/\(?\b\d{2,4}[-.)]\d{3,4}(?:[-.]\d{4})?\b\)?/g, " ").replace(/\s+/g, " ").trim();
  const biz = clean(r && r.biz_name);
  if (biz.length >= 2 && biz.length <= 20 && !/^\d/.test(biz) && !NOT_NAME.test(biz)) return biz;
  const ad = clean(r && r.name);
  if (ad.length >= 2 && ad.length <= 12 && !AD_COPY.test(ad) && !/[a-z]{1,2};/i.test(ad) && !/[가-힣](은|는|을|를|엔|도|만)\s/.test(ad)) return ad;   // '가슴성형은 미다스의원' 같은 문장형은 뺀다
  return "";
}
export const contactHead = () => ["업체명", "부를 이름(빈칸이면 '담당자님')", "홈페이지", `이메일 (${EMAIL_WARN})`, "이메일 출처", "대표 전화", "제휴·가맹 문의 페이지", "영업 상태(국세청)", "최근 노출 키워드(순위)", "같은 이메일의 다른 업체"];
/** 연락 목록은 **이메일 한 개 = 한 줄**. 한 사람이 업체 이름 · 홈페이지를 여러 개 돌리며 광고하는 경우가 있다
 *  (12-06 시트: 꽃배달 4곳이 같은 메일 — 사업자번호가 다르거나 없어 mergeSameBiz 로는 안 묶였다).
 *  그대로 두면 영업이 같은 사람에게 네 번 연락한다. 대표 줄은 먼저 온 줄(최근에 본 순), 나머지는 '이름 주소' 로 맨 끝 칸에.
 *  전화 · 영업 상태 등은 대표 줄 것만 쓴다(다른 사업자 것이 섞이지 않게). 이메일 없는 줄은 그대로 둔다. */
export function mergeSameEmail(rows) {
  const groups = new Map(), out = [];
  for (const r of rows) {
    const e = String(r.email || "").trim().toLowerCase();
    if (!e) { out.push({ ...r, sameEmailOthers: "" }); continue; }
    if (!groups.has(e)) { const g = []; groups.set(e, g); out.push(g); }
    groups.get(e).push(r);
  }
  return out.map((g) => {
    if (!Array.isArray(g)) return g;
    const m = { ...g[0] };
    m.ranks = bestRanks(g.flatMap((r) => String(r.ranks || "").split(", ")).filter(Boolean)).join(", ");
    m.sameEmailOthers = g.slice(1).map((r) => `${r.name || ""} ${r.url || ""}`.trim()).join(" · ");
    return m;
  });
}
export function contactRows(rows) {
  const fix = (v) => { const t = String(v ?? ""); return /^[=+\-@\t]/.test(t) ? "'" + t : t; };
  const CONTACT_HEAD = contactHead();
  const body = rows.map((r) => [r.name, callName(r), r.url, r.email || "", r.email ? EMAIL_SOURCE_LABEL[r.email_source] || r.email_source : "", r.phone || "", inquiryOk(r.inquiry_url) ? r.inquiry_url : "", r.biz_status || "", r.ranks || "", r.sameEmailOthers || ""].map(fix));
  return [CONTACT_HEAD, ...body];
}
export function toCsv(rows, { bom = true } = {}) {
  return (bom ? "\uFEFF" : "") + toCsvRows(mergeSameBiz(rows), { safe: true }).map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

// ---- 홈페이지 하단(푸터) 사업자 정보 ----
// 광고주 홈페이지 첫 화면 하나를 열어, 법에 따라 하단에 공개하게 돼 있는 사업자 정보만 뽑는다
// (상호 · 대표자 · 사업자등록번호 · 주소 · 대표 전화 · 통신판매업 신고번호 · 제휴/가맹 문의 페이지).
// 이메일: 동의하지 않은 곳은 주소를 저장하지 않는다 — 정보통신망법 제50조의2(운영자 사전 동의 없는 이메일 자동 수집 금지).
//   대신 하단에 이메일이 '있는지' 만 표시한다(footer_has_email) — 동의를 먼저 받을 곳을 고르는 데 쓴다(2026-12-05 대표).
//   **수집 동의를 받은 곳**(powerlink_consent — 시트 '수집 동의' 탭)만 하단 이메일 주소를 읽어 email_source='footer_consent' 로 저장한다.
// 다른 칸에 @ 가 섞여 들어오면 지운다.
// 네이버를 부르는 일일 작업과 겹치지 않게 5분 크론에서 몇 곳씩 나눠 연다(하위 요청 한도 · 상대 서버 부담).
export const FOOTER_PER_TICK = 8;     // (예전 방식) 5분마다 여는 홈페이지 수 — 테스트 · 수동 호출에서 limit 로 쓴다
// 5분마다 밖으로 여는 횟수(페이지 수)의 상한. 예전에는 '8곳 × 한 곳에 4번' 을 미리 떼어 두었는데 대부분 1~2번이면 끝나
// 남는 몫이 버려졌다. 이제 32번을 여러 곳이 나눠 쓴다 — 같은 부담으로 더 많은 곳을 읽는다(한 곳은 여전히 최대 4번).
export const FOOTER_TICK_FETCHES = 32;
// 5분 웹훅 차례는 키워드(네이버 · 쇼핑 · 다음 = 키워드당 3번 × 4) · 이메일 조회도 같은 50번 안에서 쓴다 — 하단 읽기 몫을 줄인다.
// (하단만 읽는 차례는 32번 그대로)
export const FOOTER_SHARED_TICK_FETCHES = 20;
export const FOOTER_MAX_SITES = 24;   // 한 차례에 여는 곳 수의 상한(시간이 너무 길어지지 않게)
export const FOOTER_LAST_KEY = "powerlink_footer_last_at";
export const FOOTER_REFRESH_DAYS = 30; // 한 번 읽은 곳은 30일 뒤에 다시 본다
export const FOOTER_RETRY_DAYS = 3;    // 잠깐 안 열렸던 곳(시간 초과 · 서버 오류 · 요청 몰림)은 3일 뒤에 다시 — 실측 12-06: 약 50곳
const FOOTER_MAX_BYTES = 1_500_000;

const BLOCKED = /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|::1|metadata\.|.*\.local$|.*\.internal$)/i;
/** 공개 도메인의 http(s) 기본 포트만. 내부망 · IP 주소 · 계정 정보가 붙은 주소는 연다면 남의 서버를 찌르는 창구가 된다. */
export function publicWebUrl(raw) {
  let u;
  try { u = new URL(String(raw || "")); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  const h = u.hostname.toLowerCase();
  if (BLOCKED.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h) || !h.includes(".")) return null;
  return u;
}
// 네이버 지도 · 블로그처럼 업체 홈페이지가 아닌 곳은 하단 정보가 업체 것이 아니다
const NOT_HOMEPAGE = /(^|\.)(naver\.com|naver\.me|kakao\.com|instagram\.com)$/;
export const footerTarget = (url) => { const u = publicWebUrl(url); return u && !NOT_HOMEPAGE.test(u.hostname.toLowerCase()) ? u : null; };

// 네이버 플레이스 · 지도 — 업체 홈페이지가 아니라 '안내 페이지' 다. 여기엔 사업자번호가 없지만, 많은 업체가
// '홈페이지' 링크를 달아 둔다. 그 링크(업체의 진짜 홈페이지)로 넘어가 거기 하단을 읽는다.
// 블로그 · 카페 · 예약은 제외 — 사업자번호가 없어 네이버 호출만 버려진다.
const PLACE_HOST = /(^|\.)(place\.naver\.com|map\.naver\.com)$/;
export const placeTarget = (url) => {
  try { const u = new URL(/^https?:/i.test(String(url)) ? String(url) : "https://" + String(url)); return PLACE_HOST.test(u.hostname.toLowerCase()) ? u : null; } catch { return null; }
};
// 플레이스 페이지 HTML 에서 업체의 '진짜 홈페이지' 외부 주소만 고른다. 네이버/SNS/스마트스토어·대형몰은 뺀다.
// 이름이 분명한 자리만 믿는다(homePage · website 같은 데이터 키 · '홈페이지'라고 쓰인 링크) — 아무 외부 주소나
// 줍지 않는다. 엉뚱한 주소를 따라가면 남의 사업자번호를 가져오기 때문이다(검산이 거르지만 1차 방어를 둔다).
const PLACE_SKIP_HOST = /(^|\.)(naver\.com|naver\.me|kakao\.com|instagram\.com|facebook\.com|youtube\.com|youtu\.be|blog\.me|band\.us|tiktok\.com|twitter\.com|x\.com|threads\.net)$/;
export function placeHomepage(html) {
  const h = String(html || "");
  const cands = [];
  // ① 데이터 키: homePage · homepageUrl · website · siteUrl 등 (플레이스가 화면을 스크립트로 그릴 때의 업체 홈페이지)
  for (const m of h.matchAll(/"(?:home_?page(?:_?url)?|website(?:_?url)?|site_?url)"\s*:\s*"(https?:\/\/[^"\\]+)"/gi)) cands.push(m[1]);
  // ② '홈페이지 · 웹사이트' 라고 쓰인 링크
  for (const m of h.matchAll(/<a\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, "");
    if (/(홈페이지|웹사이트|website|homepage)/i.test(label)) cands.push(m[1]);
  }
  for (const raw of cands) {
    try {
      const u = new URL(String(raw).replace(/&amp;/g, "&"));
      if (!/^https?:$/.test(u.protocol)) continue;
      if (PLACE_SKIP_HOST.test(u.hostname.toLowerCase())) continue;
      if (excludedHost(u.toString())) continue;   // 스마트스토어 · 대형몰은 사업자번호를 못 읽는다
      return u.toString();
    } catch {}
  }
  return "";
}

const EMAILISH = /[^\s|,;:<>()]*@[^\s|,;:<>()]*/g;
const noEmail = (s) => String(s || "").replace(EMAILISH, "").replace(/\s+/g, " ").replace(/^[\s|·,:：/-]+|[\s|·,:：/-]+$/g, "").trim();

// 하단 이메일 — 업체 것이 아닌 가짜는 거른다: 그림 파일명(logo@2x.png)·사이트 제작/플랫폼 주소·발신전용 주소.
const FOOT_EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const NOT_EMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|@\d+x\./i;
// 사이트 제작 도구 · 호스팅 · 결제대행 등 '업체 연락처가 아닌' 도메인 — 2026-12-06 실측(fraud@netlify.com, help@imweb.me, godo@godo.co.kr …)
const PLATFORM_DOMAIN = /(^|\.)(netlify\.com|imweb\.me|imweb\.com|godo\.co\.kr|cafe24\.com|cafe24corp\.com|makeshop\.co\.kr|sixshop\.com|readdy\.ai|wix\.com|wixpress\.com|shopify\.com|squarespace\.com|weebly\.com|modoo\.at|creatorlink\.net|aboutcookies\.org|sentry\.io|google\.com|gmail-noreply)$/i;
// 발신전용 · 자동 주소(업체 연락 대상이 아님)
const GENERIC_LOCAL = /^(no-?reply|noreply|donotreply|mailer-daemon|postmaster|abuse|fraud|hostmaster|accessibility(\.info)?)@/i;
function isRealContactEmail(e) {
  return FOOT_EMAIL.test(e) && !NOT_EMAIL.test(e) && !e.includes("*") && !PLATFORM_DOMAIN.test(e.split("@")[1] || "") && !GENERIC_LOCAL.test(e);
}
// 남의 큰 회사 주소 — 하단에 붙여 넣은 약관 · 위젯 문구에 섞여 들어온다(12-06 시트: 한 건강기기 업체 줄에 AI 회사의 개인정보 담당 주소).
// 그 회사 자기 홈페이지가 아니면 업체 연락처가 아니다.
const FOREIGN_CORP = /(^|\.)(anthropic\.com|openai\.com|apple\.com|microsoft\.com|facebook\.com|meta\.com|amazon\.com|kakaocorp\.com|navercorp\.com|samsung\.com|youtube\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com)$/i;
const FREE_MAIL = /(^|\.)(naver\.com|gmail\.com|daum\.net|hanmail\.net|nate\.com|kakao\.com|hotmail\.com|outlook\.com|icloud\.com)$/i;
const baseDomain = (h) => { const p = String(h || "").toLowerCase().split(".").filter(Boolean); const n = /^(co|or|ne|go|ac|re|pe|com|net|org)$/.test(p[p.length - 2] || "") && (p[p.length - 1] || "").length === 2 ? 3 : 2; return p.slice(-n).join("."); };
/** 이 홈페이지의 연락처로 볼 수 있는 주소인가 — 남의 큰 회사 주소(그 회사 홈페이지가 아닐 때)는 아니다 */
export function emailFitsSite(email, siteUrl) {
  const d = String(email || "").split("@")[1] || "";
  if (!d) return false;
  if (!FOREIGN_CORP.test(d)) return true;
  try { return baseDomain(new URL(siteUrl).hostname) === baseDomain(d); } catch { return false; }
}
/** 하단 이메일이 여러 개면 — 홈페이지와 같은 도메인 → 무료 메일(naver · gmail …) → 그 밖 순으로. 남의 큰 회사 주소는 뺀다 */
export function rankEmails(emails, siteUrl) {
  let site = ""; try { site = baseDomain(new URL(siteUrl).hostname); } catch {}
  const score = (e) => { const d = e.split("@")[1] || ""; return site && baseDomain(d) === site ? 0 : FREE_MAIL.test(d) ? 1 : 2; };
  return (emails || []).filter((e) => emailFitsSite(e, siteUrl)).map((e, i) => [e, score(e), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]);
}
export function footerEmails(html) {
  const src = String(html || "").replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ");
  const foot = [...src.matchAll(/<footer[\s\S]*?<\/footer>/gi)].map((m) => m[0]).join(" ") || src.slice(-Math.min(src.length, 20000));
  const deEnt = (t) => String(t).replace(/&#64;|&#x40;?|\[at\]|\(at\)/gi, "@"); // 기호 변환(@)까지 — '…&#x40;gmail.com' 같은 잔재 방지
  const text = deEnt(foot).replace(/<[^>]+>/g, " ").replace(/mailto:/gi, " ");
  const hrefs = [...foot.matchAll(/mailto:([^"'?\s>]+)/gi)].map((m) => deEnt(m[1])); // mailto 안의 엔티티도 디코드
  const cand = [...hrefs, ...(text.match(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}/g) || [])].map((e) => e.trim().toLowerCase());
  return [...new Set(cand.filter(isRealContactEmail))];
}

/** HTML → 하단 사업자 정보. 찾지 못한 칸은 빈 문자열. */
// ---- 사업자등록번호 찾기 ----
// 하단 글자만 보면 놓치는 곳이 많다(실측: 하단을 읽은 55곳 중 23곳만 찾음). 그래서 여러 군데를 차례로 본다:
//   ① 공정위 '사업자정보확인' 링크(…bizCommPop.do?wrkr_no=1234567890) — 한국 쇼핑몰 하단에 거의 다 있다
//   ② '사업자등록번호 / 사업자번호 / 등록번호 / Business License' 글자 뒤의 번호(하이픈 · 점 · 띄어쓰기 · 붙여 쓰기 · 전각 숫자 모두)
//   ③ 화면을 스크립트로 그리는 사이트의 데이터(bizNo · businessNumber 같은 이름) — 하단 글자가 HTML 에 없는 경우
//   ④ 하단의 이름표 없는 123-45-67890
// 어느 길로 찾았든 국세청 검산식(마지막 자리 검증)을 통과한 번호만 받는다 — 전화번호 · 주문번호 같은 엉뚱한 10자리를 거른다.
export function validBizNo(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  if (d.length !== 10 || /^0{3}/.test(d)) return "";
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * w[i];
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]) ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : "";
}
const normDigits = (t) => String(t || "")
  .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .replace(/[‐‑‒–—―－﹣]/g, "-").replace(/[．。]/g, ".").replace(/：/g, ":").replace(/\u3000/g, " ");
const NO = "(\\d{3}\\s*[-.\\s]\\s*\\d{2}\\s*[-.\\s]\\s*\\d{5}|\\d{10})";
export function findBizNo(rawHtml, footText = "") {
  const raw = normDigits(rawHtml), text = normDigits(footText);
  const tries = [];
  for (const m of raw.matchAll(/(?:wrkr_no|bizno|biz_no|bsnmNo|b_no)=(\d{3}-?\d{2}-?\d{5})/gi)) tries.push(m[1]);                       // ①
  const label = "(?:사업자\\s*(?:등록)?\\s*번호|사업자\\s*No\\.?|등록\\s*번호|Business\\s*(?:License|Registration)?\\s*(?:No\\.?|Number)|Biz\\s*No\\.?)";
  for (const src of [text, raw.replace(/<[^>]+>/g, " ")])
    for (const m of src.matchAll(new RegExp(`${label}\\s*[:：.)\\]]?\\s*${NO}`, "gi"))) tries.push(m[1]);                       // ②
  for (const m of raw.matchAll(/["'](?:bizNo|bizno|biz_no|businessNo|businessNumber|business_number|bizRegNo|bizRegNum|bsnNo|corpBizNo|registrationNumber)["']\s*:\s*["']([\d\s.-]{10,14})["']/gi)) tries.push(m[1]); // ③
  // ③-2 이름이 제각각인 스크립트 데이터(Next.js · 아임웹 · 윅스) — 'biz · business · 사업자(\uc0ac\uc5c5\uc790)' 가 든 이름 바로 뒤 40자 안의 번호만
  for (const m of raw.matchAll(/(?:biz|business|brn|corp_?reg|co_?regist|tax_?id|vat_?id|사업자|\\u?c0ac\\u?c5c5\\u?c790)(?:\\u[0-9a-f]{4}|[^<>\d]){0,40}?(?<!\d)(\d{3}[-.]?\d{2}[-.]?\d{5})(?!\d)/gi)) tries.push(m[1]);
  for (const m of text.matchAll(/(?<!\d)(\d{3}-\d{2}-\d{5})(?!\d)/g)) tries.push(m[1]);                                        // ④ 하단
  for (const t of tries) { const v = validBizNo(t); if (v) return v; }
  // ⑤ 하단에서 못 찾으면 **페이지 전체**에서 '3-2-5' 를 찾는다 — 검산(validBizNo)이 가짜를 거르므로 오탐이 낮다(2026-12-06 읽기율 개선)
  const whole = raw.replace(/<[^>]+>/g, " ");
  for (const m of whole.matchAll(/(?<!\d)(\d{3}-\d{2}-\d{5})(?!\d)/g)) { const v = validBizNo(m[1]); if (v) return v; }
  return "";
}

// ---- 하단에서 읽은 칸 다듬기 ----
// 하단 글자는 사이트마다 제멋대로라 이름표 찌꺼기 · 꼬리 기호 · 직함이 섞여 들어온다(실측: '(상호) : 주식회사 …',
// '명', '이사', '번호', '… [사업자정보확인]', 홈페이지 편집 안내문이 주소 칸에). 저장 전에 칸마다 다듬고, 말이 안 되면 비운다.
const KR_REGION = /(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주)/;
const NOT_NAME = /[:：]|^(?:대표\s*)?(?:전화|번호|TEL|Tel|팩스|FAX|주소|이메일|E-?mail|사업자\s*등록|통신판매)/i;
const JUNK_NAME = /^(명|상호|상호명|회사명|법인명|업체명|대표|대표자|대표이사|이사|성명|번호|주소|자|님|사업자|사업자명|정보|확인|-)$/;
const strip = (v) => String(v || "")
  .replace(/\[?사업자\s*정보\s*확인\]?/g, " ")
  // 괄호로 감싼 이름표('(상호)')나 맨 앞 이름표('상호 :')만 떼어 낸다 — '(주)바른' 의 괄호는 남긴다
  .replace(/^\s*[(（\[]\s*(?:상호|상호명|회사명|법인명|업체명|대표자|대표|성명)\s*[)）\]]\s*[:：.]?\s*/, "")
  .replace(/^\s*(?:상호명|상호|회사명|법인명|업체명|대표자|성명)\s*[:：]\s*/, "")
  .replace(/^\s*[:：]\s*/, "")
  .replace(/[\s|ㅣ│｜·,:：/\-]+$/g, "").replace(/^[\s|ㅣ│｜·,:：/\-]+/, "")
  .replace(/\s+/g, " ").trim();
export function tidyFooter(info) {
  const out = { ...info };
  const name = strip(info.biz_name);
  // '대표전화 : 02-…' 처럼 다음 칸 이름표가 상호 자리에 들어온 것은 버린다(12-06 시트)
  out.biz_name = name.length >= 2 && !JUNK_NAME.test(name) && !/^\d+$/.test(name) && !NOT_NAME.test(name) ? name.slice(0, 40) : "";
  const ceo = strip(info.ceo).replace(/\s*(대표|대표이사|님)$/, "");
  out.ceo = ceo.length >= 2 && !JUNK_NAME.test(ceo) && /^[가-힣A-Za-z ,·/]+$/.test(ceo) ? ceo.slice(0, 30) : "";
  const addr = strip(info.address);
  out.address = addr.length >= 6 && (KR_REGION.test(addr) || /[시군구]\s|[로길]\s?\d/.test(addr)) && !/(클릭|수정|저장|예제|입력|버튼)/.test(addr) ? addr.slice(0, 90) : "";
  // 통신판매업 신고번호: '제2023-서울강남-06642호' 처럼 숫자가 있어야 번호다
  const mo = strip(info.mail_order_no).replace(/\s*호.*$/, "호");
  out.mail_order_no = /\d{2,}/.test(mo) && !JUNK_NAME.test(mo) ? mo.slice(0, 40) : "";
  return out;
}

export function parseFooter(html, pageUrl = "") {
  const rawHtml = String(html || "");
  const src = rawHtml.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ");
  // <footer> 가 있으면 그 안만, 없으면 문서 끝 쪽(하단)만 본다 — 본문의 엉뚱한 숫자를 줍지 않게
  const foot = [...src.matchAll(/<footer[\s\S]*?<\/footer>/gi)].map((m) => m[0]).join(" | ")
    || src.slice(-Math.min(src.length, 20000));
  const text = foot
    .replace(/<br\s*\/?>|<\/(p|div|li|span|dd|dt|td|th|em|strong|b|a)>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t\r\n]+/g, " ")
    .replace(/(\s*\|\s*)+/g, " | ");
  const STOP = "(?=\\s*\\||\\s{2}|\\s(?:대표|사업자|주소|소재지|전화|TEL|Tel|고객센터|통신판매|개인정보|팩스|FAX|Fax|E-?mail|이메일|호스팅|Copyright|COPYRIGHT|©)|\\s*$)";
  const grab = (label, value, max = 60) => {
    const m = text.match(new RegExp(`(?:${label})\\s*(?:명)?\\s*[:：.]?\\s*(${value})${STOP}`, "i"));
    return m ? noEmail(m[1]).slice(0, max) : "";
  };
  const bizNo = findBizNo(rawHtml, text);
  const phone = (text.match(/(?:대표\s*(?:전화|번호)|고객\s*센터|전화(?:번호)?|TEL|Tel|T)\s*[:：.]?\s*((?:0\d{1,2}|1[5-9]\d{2})[-.)\s]?\d{3,4}(?:[-.\s]?\d{4})?)/) || [])[1] || "";
  // 제휴 · 가맹 · 입점 문의 페이지 — 업체가 스스로 제안을 받겠다고 연 창구
  let inquiry = "";
  for (const m of src.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (!/(제휴|가맹|창업\s*문의|입점|파트너|협력|B2B|광고\s*문의)/i.test(label) || /^mailto:|^tel:|^javascript:/i.test(m[1])) continue;
    // 메뉴 이름은 짧다 — 긴 글자(상품명 · 후기 제목에 '파트너' 가 섞인 것)와 상품 · 후기 페이지는 창구가 아니다
    // (12-06 시트: 상품 후기 글 · 상품 상세 화면이 '제휴 문의 페이지' 로 들어가 있었다)
    // '제휴카드 · 제휴 혜택 · 이벤트' 는 고객용 할인 안내다 — 업체가 제안을 받는 창구가 아니다(12-06 시트: 카드 혜택 화면이 많이 들어와 있었다)
    if (/(카드|혜택|이벤트|할인|프로모션|쿠폰)/.test(label)) continue;
    if (label.length > 15 || !inquiryOk(m[1]) || /(product\/detail|\/product\/[^/]+\/\d)/i.test(m[1])) continue;
    try { const u = publicWebUrl(new URL(m[1].replace(/&amp;/g, "&"), pageUrl || undefined)); if (u) { inquiry = u.toString().slice(0, 300); break; } } catch {}
  }
  const emails = footerEmails(rawHtml);
  return tidyFooter({
    has_email: emails.length > 0,
    emails, // 호출부가 동의한 곳에서만 쓴다 — 그 외에는 저장하지 않는다
    biz_name: grab("상호|회사명|법인명|업체명|사업자명", "[^|]{2,40}?", 40),
    ceo: grab("대표자|대표이사|대표", "[가-힣A-Za-z]{1,10}(?:\\s?[,·/]\\s?[가-힣A-Za-z]{1,10})?", 30),
    biz_no: bizNo,
    address: grab("사업장\\s*주소|본사\\s*주소|소재지|주소|ADDRESS|Address", "[^|]{6,90}?", 90),
    phone: noEmail(phone).replace(/\s/g, "-").slice(0, 20),
    mail_order_no: grab("통신판매업\\s*신고(?:번호)?|통신판매\\s*신고(?:번호)?", "[^|]{4,40}?", 40),
    inquiry_url: inquiry,
    // 번호를 못 찾았을 때 '왜'인지 진단하려고 남기는 하단 본문 표본 — 이메일은 지운다(noEmail, 정보통신망법).
    // 저장은 호출부(runFooterFill)가 '아무것도 못 찾았을 때'만 한다. 이메일이 지워지므로 저장되는 칸에 @ 가 없다.
    foot_sample: noEmail(text).slice(0, 200),
  });
}

// 앞 HEAD_BYTES 와 끝 TAIL_BYTES 만 남긴다 — 하단(사업자 정보)은 맨 끝에 있다.
// 실측(12-06): 아임웹 등으로 만든 사이트는 한 페이지가 2~3MB 라, 앞 1.5MB 만 읽으면 하단이 잘려 사업자번호를 못 찾았다.
const FOOTER_HEAD_BYTES = 300_000, FOOTER_TAIL_BYTES = 1_200_000, FOOTER_READ_LIMIT = 8_000_000;
const joinBytes = (chunks, n) => { const buf = new Uint8Array(n); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.byteLength; } return buf; };
async function readCapped(res) {
  const reader = res.body && res.body.getReader ? res.body.getReader() : null;
  if (!reader) { const t = await res.text(); return t.length > FOOTER_MAX_BYTES ? t.slice(0, FOOTER_HEAD_BYTES) + "\n" + t.slice(-FOOTER_TAIL_BYTES) : t; }
  const head = []; let headN = 0;
  let tail = []; let tailN = 0, total = 0;
  while (total < FOOTER_READ_LIMIT) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (headN < FOOTER_HEAD_BYTES) {
      const n = Math.min(value.byteLength, FOOTER_HEAD_BYTES - headN);
      head.push(value.subarray(0, n)); headN += n;
      if (n < value.byteLength) { tail.push(value.subarray(n)); tailN += value.byteLength - n; }
    } else { tail.push(value); tailN += value.byteLength; }
    while (tail.length > 1 && tailN - tail[0].byteLength >= FOOTER_TAIL_BYTES) tailN -= tail.shift().byteLength;   // 끝 쪽만 굴려 가며 남긴다
  }
  try { await reader.cancel(); } catch {}
  const h = joinBytes(head, headN), t = joinBytes(tail, tailN);
  const sniff = new TextDecoder("latin1").decode(h.subarray(0, 4096));
  const cs = (res.headers.get("content-type") || "").match(/charset=([\w-]+)/i)?.[1] || sniff.match(/charset=["']?([\w-]+)/i)?.[1] || "utf-8";
  const dec = (b) => { try { return new TextDecoder(/euc-?kr|ks_c_5601|cp949/i.test(cs) ? "euc-kr" : "utf-8").decode(b); } catch { return new TextDecoder().decode(b); } };
  // 가운데를 건너뛰었으면 앞 · 끝을 따로 풀어 잇는다(끊긴 글자 하나는 깨져도 무해)
  return total <= headN + tailN ? dec(joinBytes([h, t], headN + tailN)) : dec(h) + "\n" + dec(t);
}

/** 홈페이지 하나를 연다 — 다른 곳으로 넘기는 경우(리다이렉트)도 한 단계씩 같은 검사를 거친다. */
// 한 홈페이지에 여는 횟수(넘겨 주기 포함) — 5분 한 번에 밖으로 부르는 횟수를 무료 한도(50) 아래로 두려는 것
export const FOOTER_FETCH_BUDGET = 4;

// 보통 브라우저가 보내는 머리말 — 머리말이 빈약하면 403 으로 막는 홈페이지가 있다(실측 12-06: 27곳)
const PAGE_HEADERS = { "user-agent": UA, "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "ko-KR,ko;q=0.9,en;q=0.8", "upgrade-insecure-requests": "1" };
// 넘겨 줄 때 받은 쿠키를 다음 요청에 돌려준다 — "쿠키를 심고 같은 주소로 다시" 넘기는 사이트가
// 쿠키 없이는 끝없이 넘기기만 한다(실측 12-06 '넘겨 주기가 너무 많음' 12곳의 흔한 원인).
function keepCookies(jar, res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie") || ""];
  for (const line of list) {
    for (const part of String(line).split(/,(?=\s*[^;,=\s]+=)/)) {
      const m = part.match(/^\s*([^=;\s]+)=([^;]*)/);
      if (m && !/^(expires|path|domain|max-age|samesite|secure|httponly)$/i.test(m[1])) jar.set(m[1], m[2]);
    }
  }
}
async function fetchPage(u, budget) {
  const jar = new Map();
  for (;;) {
    if (budget.left-- <= 0) return { error: "넘겨 주기가 너무 많음", outOfBudget: true };
    let res;
    try {
      const headers = { ...PAGE_HEADERS };
      if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      res = await fetch(u.toString(), { redirect: "manual", signal: AbortSignal.timeout(8000), headers });
    } catch (e) {
      const msg = String(e && e.message || e);
      // Cloudflare 한 번 실행에 밖으로 부르는 횟수(무료 50번)를 다 쓴 것 — 그 홈페이지 잘못이 아니다(실측 12-06: 5곳이 이걸로 '접속 실패')
      if (/too many subrequests/i.test(msg)) return { error: "넘겨 주기가 너무 많음", outOfBudget: true, platformLimit: true };
      return { error: `접속 실패: ${msg.slice(0, 60)}` };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      keepCookies(jar, res);
      const next = publicWebUrl(new URL(res.headers.get("location"), u).toString());
      if (!next) return { error: "넘겨 준 주소가 공개 주소가 아님" };
      u = next; continue;
    }
    if (!res.ok) return { error: `응답 ${res.status}` };
    if (!/html/i.test(res.headers.get("content-type") || "text/html")) return { error: "웹페이지가 아님" };
    // 본문을 읽는 도중에도 시간 초과가 난다(같은 8초 타이머) — 여기서 잡지 않으면 하단 읽기 한 차례 전체가 멈추고,
    // 그 곳이 기록되지 않아 다음 차례에 또 맨 앞에서 같은 일이 되풀이된다(실측 12-06 실시간 기록: "aborted due to timeout").
    try { return { html: await readCapped(res), url: u }; }
    catch (e) { return { error: `접속 실패: 읽는 중 ${String(e && e.message || e).slice(0, 50)}` }; }
  }
}

/** 첫 화면에 사업자번호(또는 이메일)가 없을 때 한 번 더 열어 볼 같은 사이트의 페이지.
 *   프레임 · 자동 이동 → (이메일이 없으면) 개인정보처리방침 · 고객센터 · 문의 → 회사소개 · 약관 · 사업자정보 → 상위 도메인 순.
 *   wantEmail=true 면 **개인정보처리방침**을 먼저 노린다 — 한국 사이트는 개인정보보호책임자 이메일을 거기 거의 다 싣는다. */
export function nextPageFor(html, pageUrl, { wantEmail = false } = {}) {
  const base = new URL(pageUrl);
  const same = (href) => { try { const u = publicWebUrl(new URL(String(href).replace(/&amp;/g, "&"), base).toString()); return u && u.hostname.replace(/^www\./, "") === base.hostname.replace(/^www\./, "") && u.toString() !== base.toString() ? u : null; } catch { return null; } };
  const h = String(html || "");
  // 옛날식 프레임 사이트 · <meta refresh> — 첫 화면이 껍데기뿐인 경우
  for (const m of h.matchAll(/<(?:frame|iframe)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) { const u = same(m[1]); if (u) return u; }
  const refresh = h.match(/<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["'][^"']*url\s*=\s*([^"'>\s]+)/i);
  if (refresh) { const u = same(refresh[1]); if (u) return u; }
  // 링크 이름표로 페이지를 고른다. 이메일이 없으면 개인정보·고객센터·문의를 먼저(이메일이 거기 있다), 그 다음 회사소개·약관·사업자정보.
  const EMAIL_FIRST = /(개인정보|개인정보처리방침|고객센터|문의|제휴문의|Contact|CONTACT|Privacy|PRIVACY)/;
  const INFO = /(회사소개|사업자정보|이용약관|About|Company|COMPANY|ABOUT)/;
  const order = wantEmail ? [EMAIL_FIRST, INFO] : [INFO, EMAIL_FIRST];
  const links = [...h.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: m[1], label: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, "") }))
    .filter((x) => !/^javascript:|^mailto:|^tel:/i.test(x.href));
  for (const re of order) for (const x of links) if (re.test(x.label)) { const u = same(x.href); if (u) return u; }
  // landing.브랜드.co.kr 처럼 하위 주소의 광고 페이지 — 본 사이트 첫 화면
  const parts = base.hostname.split(".");
  const root = parts.length > 2 && !/^www$/.test(parts[0]) ? parts.slice(/\.(co|or|go|ne|re|pe)\.kr$/.test(base.hostname) ? -3 : -2).join(".") : "";
  if (root && root !== base.hostname) { const u = publicWebUrl(`https://${root}/`); if (u) return u; }
  return null;
}

/** 홈페이지 하나를 연다 — 넘겨 주기(리다이렉트)도 한 단계씩 같은 검사. 사업자번호가 없으면 같은 사이트의 한 페이지를 더 본다. */
export async function fetchFooter(url, { budget: shared } = {}) {
  let u = footerTarget(url);
  const place = u ? null : placeTarget(url);               // 플레이스/지도면 업체 홈페이지를 먼저 찾아 그리로 넘어간다
  if (!u && !place) return { error: "열지 않는 주소(지도 · 블로그 · 내부망 등)" };
  const start = shared ? Math.min(FOOTER_FETCH_BUDGET, shared.left) : FOOTER_FETCH_BUDGET;
  const budget = { left: start };
  try {
    if (place) {
      const pg = await fetchPage(place, budget);
      if (pg.error) return { error: pg.error, outOfBudget: !!pg.outOfBudget };
      const hp = placeHomepage(pg.html);
      if (!hp) {   // 홈페이지 링크를 못 찾음 — 왜인지 진단 표본만 남긴다(이메일 지움, 정보통신망법 제50조의2)
        const sample = noEmail(String(pg.html).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).slice(0, 150);
        return { error: ("플레이스: 업체 홈페이지 링크 없음" + (sample ? " · 표본: " + sample : "")).slice(0, 200) };
      }
      u = footerTarget(hp);
      if (!u) return { error: "플레이스 홈페이지가 공개 주소가 아님" };
    }
    const got = await readFooterPages(u, budget);
    // 이번 차례에 남은 횟수가 모자라 끝까지 못 따라간 것 — 그 홈페이지 잘못이 아니다. 기록하지 않고 다음 차례로 미룬다.
    // (전에는 끝자락에 걸린 곳이 http→https 한 번만 넘겨도 '넘겨 주기가 너무 많음' 으로 굳었다)
    if (got.outOfBudget && (start < FOOTER_FETCH_BUDGET || got.platformLimit)) return { later: true };
    return got;
  } finally { if (shared) shared.left -= start - Math.max(0, budget.left); }
}
async function readFooterPages(u, budget) {
  const first = await fetchPage(u, budget);
  if (first.error) return { error: first.error, outOfBudget: !!first.outOfBudget, platformLimit: !!first.platformLimit };
  const info = parseFooter(first.html, first.url.toString());
  // 2페이지째를 보는 조건: 사업자번호가 없거나 **이메일이 없을 때**(번호는 있고 이메일만 없는 곳이 많다 — 개인정보처리방침에 담당자 이메일이 있다).
  if ((!info.biz_no || !info.emails.length) && budget.left > 0) {
    const next = nextPageFor(first.html, first.url.toString(), { wantEmail: !!info.biz_no && !info.emails.length });
    if (next) {
      const more = await fetchPage(next, budget);
      if (!more.error) {
        const add = parseFooter(more.html, more.url.toString());
        for (const k of Object.keys(info)) if (!info[k] && add[k]) info[k] = add[k];   // 빈 칸만 채운다
        if (!info.emails.length && add.emails.length) { info.emails = add.emails; info.has_email = true; }
      }
    }
  }
  return { info };
}

/** 5분 크론 — 하단 정보를 아직 안 읽었거나 오래된 광고주 몇 곳을 읽는다 (scheduled.js runCron) */
export const FOOTER_VERSION = "7"; // 읽는 방식을 고치면 올린다 — 사업자번호를 못 찾았던 곳을 새 방식으로 한 번 더 읽는다 (5: 필터 생기기 전 저장된 가짜 이메일 소급 정리 / 6: 공공원부 포함 모든 출처로 확대 — support@imweb.me 류 / 7: 네이버 플레이스·지도는 업체 홈페이지 링크를 따라가 읽는다)
export async function runFooterFill(env, { fetcher = fetchFooter, limit = 0, fetchBudget = FOOTER_TICK_FETCHES } = {}) {
  const db = env.DB;
  if ((await D.getSetting(db, "powerlink_footer_v")) !== FOOTER_VERSION) {
    await D.run(db, `UPDATE powerlink_ads SET footer_at='' WHERE biz_no='' AND footer_at<>'' AND footer_error NOT LIKE '업체 홈페이지가 아님%'`);
    // v7: 플레이스/지도는 이제 '업체 홈페이지 링크'를 따라가 읽는다 — 전에 '홈페이지 아님'으로 건너뛴 place/map 행만 다시 큐에 올린다.
    // 블로그·카페·예약은 번호가 없으니 그대로 둔다(url 로 가려 네이버 호출을 아낀다).
    await D.run(db, `UPDATE powerlink_ads SET footer_at='', footer_error='' WHERE footer_error LIKE '업체 홈페이지가 아님%' AND (url LIKE '%place.naver.com%' OR url LIKE '%map.naver.com%')`);
    // 가짜 이메일 소급 정리 — 필터(isRealContactEmail)를 안 거치고 저장된 플랫폼/발신전용/엔티티·전화번호 주소를
    // 지운다. write 경로는 email='' 만 채워서 한 번 들어온 가짜는 저절로 안 빠진다. 지우면서 footer_at 도 비워 다시 읽게 한다
    // (그때 deEnt 가 '…&#x40;gmail.com' 같은 잔재도 복원). 2026-12-06(v6): 하단 수집뿐 아니라 '모든 출처'로 확대 —
    // 공공원부(partner_email) 경로도 isRealContactEmail 을 안 거쳐서 support@imweb.me 같은 플랫폼 주소가 남아 있었다.
    // isRealContactEmail 은 플랫폼 도메인·발신전용(no-reply·abuse 등)·이미지·전화번호만 거르고 info@·support@ 같은
    // 정상 업체 주소는 통과시키므로 공공원부 정상 이메일은 지워지지 않는다. 지운 공공원부 건은 runEmailLookup 이 다시 묻고
    // 같은 필터로 재차 거른다(email='' 로 재조회 대상).
    for (const r of await D.all(db, "SELECT key, email FROM powerlink_ads WHERE email<>''")) {
      if (!isRealContactEmail(String(r.email || "").trim().toLowerCase()))
        await D.run(db, "UPDATE powerlink_ads SET email='', email_source='', footer_at='' WHERE key=?", r.key);
    }
    // 이미 읽어 둔 칸도 새 다듬기 규칙으로 한 번 정리한다(다시 열지 않고 DB 안에서만)
    for (const r of await D.all(db, "SELECT key, biz_name, ceo, address, mail_order_no FROM powerlink_ads WHERE footer_at<>''")) {
      const t = tidyFooter(r);
      if (t.biz_name !== r.biz_name || t.ceo !== r.ceo || t.address !== r.address || t.mail_order_no !== r.mail_order_no)
        await D.run(db, "UPDATE powerlink_ads SET biz_name=?, ceo=?, address=?, mail_order_no=? WHERE key=?", t.biz_name, t.ceo, t.address, t.mail_order_no, r.key);
    }
    await D.setSetting(db, "powerlink_footer_v", FOOTER_VERSION);
  }
  // D1 무료 한도(하루 읽은 줄 500만) — 5분마다 두 번 도는 곳이라 표 전체를 훑지 않는다.
  // ① 아직 안 읽은 곳은 부분 색인(idx_powerlink_ads_pending)에서 필요한 만큼만.
  // ② 다시 볼 곳(30일 지남 · 잠깐 안 열렸던 곳)은 표 전체를 봐야 하므로, ①이 모자랄 때만 · 한 시간에 한 번만.
  const want = (limit || FOOTER_MAX_SITES) * 3;
  let rows = await D.all(db, `SELECT key, url, biz_no, email FROM powerlink_ads WHERE footer_at = '' ORDER BY last_seen DESC LIMIT ?`, want);
  const RETRY_KEY = "powerlink_footer_retry_at";
  if (rows.length < want && Date.now() - Date.parse((await D.getSetting(db, RETRY_KEY)) || 0) >= 3600e3) {
    await D.setSetting(db, RETRY_KEY, new Date().toISOString());
    rows = rows.concat(await D.all(db, `SELECT key, url, biz_no, email FROM powerlink_ads
      WHERE footer_at <> '' AND (footer_at < datetime('now', ?)
        OR (footer_at < datetime('now', ?) AND (footer_error LIKE '접속 실패%' OR footer_error LIKE '응답 5%' OR footer_error = '응답 429' OR footer_error = '응답 403' OR footer_error LIKE '넘겨 주기%' OR footer_error LIKE '접속 실패: Too many subrequests%')))
      ORDER BY last_seen DESC LIMIT ?`, `-${FOOTER_REFRESH_DAYS} days`, `-${FOOTER_RETRY_DAYS} days`, want - rows.length));
  }
  const budget = { left: fetchBudget };
  const mode = await footerMode(db); // 'contract' 면 계약으로 수집 동의 확보 — 하단 이메일을 전부 수집(운영사가 콘솔에서 켠다)
  const consent = mode.on ? null : await consentSet(db);
  let done = 0, found = 0;
  for (const r of rows) {
    if (limit ? done >= limit : done >= FOOTER_MAX_SITES || budget.left < 1) break;
    if (!footerTarget(r.url) && !placeTarget(r.url)) { // 블로그 · 카페 · 예약 등 — 열지 않고 표시만(번호 없음). 플레이스/지도는 fetchFooter 가 홈페이지를 찾아 읽는다
      await D.run(db, "UPDATE powerlink_ads SET footer_at=datetime('now'), footer_error=? WHERE key=?", "업체 홈페이지가 아님(지도 · 블로그 등)", r.key);
      continue;
    }
    done++;
    // 한 곳에서 무슨 일이 나도 그 곳만 기록하고 다음으로 — 차례 전체가 멈추면 같은 곳이 영원히 맨 앞에 남는다
    const got = await fetcher(r.url, { budget }).catch((e) => ({ error: `읽기 실패: ${String(e && e.message || e).slice(0, 60)}` }));
    if (got.later) break;   // 이번 차례 횟수가 바닥 — 이 곳은 다음 차례에 처음부터
    if (got.error) {
      await D.run(db, "UPDATE powerlink_ads SET footer_at=datetime('now'), footer_error=? WHERE key=?", got.error.slice(0, 80), r.key);
      continue;
    }
    const i = got.info;
    if (i.biz_no || i.biz_name || i.phone || i.address) found++;
    await D.run(db, `UPDATE powerlink_ads SET biz_name=?, ceo=?, biz_no=?, address=?, phone=?, mail_order_no=?, inquiry_url=?,
      footer_has_email=?, footer_at=datetime('now'), footer_error=? WHERE key=?`,
      noEmail(i.biz_name), noEmail(i.ceo), i.biz_no, noEmail(i.address), i.phone, noEmail(i.mail_order_no), i.inquiry_url,
      i.has_email ? 1 : 0, (i.biz_no || i.biz_name || i.phone || i.address) ? ""
        : ("하단에서 사업자 정보를 찾지 못함" + (i.foot_sample ? " · 표본: " + i.foot_sample : "")).slice(0, 220), r.key);
    // 계약 모드면 전부, 아니면 수집 동의를 받은 곳만 하단 이메일 주소를 저장한다(공공 원부에서 이미 찾은 이메일은 덮지 않는다)
    const best = rankEmails(i.emails, r.url)[0];
    if (!r.email && best && (mode.on || consented(consent, r.url, i.biz_no || r.biz_no))) {
      await D.run(db, "UPDATE powerlink_ads SET email=?, email_source=? WHERE key=? AND email=''", best.slice(0, 254), mode.on ? "footer_contract" : "footer_consent", r.key);
    }
  }
  // 마지막으로 하단을 읽은 때 — 자기 점검(powerlinkHealth)이 광고주 표 전체를 훑지 않고 이 한 줄만 본다
  if (done) await D.setSetting(db, FOOTER_LAST_KEY, new Date().toISOString()).catch(() => {});
  return { opened: done, found, fetches: fetchBudget - budget.left };
}

// ---- 구글 시트 연결 ----
// 구글 시트 칸에 =IMPORTDATA("주소") 한 줄만 넣으면 시트가 이 표를 알아서 가져가 갱신한다(약 1시간마다).
// 구글 계정 열쇠를 우리 서버에 맡길 필요가 없다. 주소 자체가 열쇠라 운영사 화면에서만 보이고, 새로 만들면 옛 주소는 죽는다.
// 시트가 자주 불러도 DB 를 매번 읽지 않게 1시간 동안 같은 결과를 내준다(Cloudflare 캐시).
export const FEED_KEY = "powerlink_feed_token";
export const FEED_ROWS = 20000;       // 시트로 보내는 최대 줄 수(최근에 본 순)
export const FEED_CACHE_SEC = 3600;

// ---- 키워드 추천 (네이버 검색광고 '키워드 도구') ----
// 이미 쓰고 있는 대행사 API 열쇠로, 씨앗 단어와 연관된 키워드 가운데 **광고주가 많이 붙는 것**만 고른다.
// 고르는 잣대: 네이버가 매기는 경쟁 정도가 '높음' 이고, 평균 노출 광고 수(plAvgDepth)가 많을수록 위로.
// 광고가 많이 붙는 키워드 = 광고비를 쓰는 업체가 많은 키워드 = 이 수집기로 영업 대상이 가장 많이 모이는 키워드.
const num = (v) => (typeof v === "number" ? v : /^\s*<\s*10/.test(String(v)) ? 5 : Number(String(v).replace(/[^\d.]/g, "")) || 0);
// '광고비를 많이 쓰는 키워드' 의 잣대(spend): 한 달 광고 클릭 수 × 평균 광고 수.
// 광고비는 클릭마다 나가므로 클릭이 많을수록, 거기에 붙은 광고주가 많을수록 그 키워드에 돈이 많이 쏠린다.
// (키워드 도구는 클릭당 단가를 주지 않아 금액이 아니라 크기만 비교한다)
export function rankSuggestions(list, { minDepth = 5, limit = 60 } = {}) {
  return (list || [])
    .map((k) => {
      const clicks = num(k.monthlyAvePcClkCnt) + num(k.monthlyAveMobileClkCnt);
      const depth = num(k.plAvgDepth);
      return {
        keyword: cleanKeyword(k.relKeyword),
        searches: num(k.monthlyPcQcCnt) + num(k.monthlyMobileQcCnt),
        clicks, depth, spend: Math.round(clicks * depth),
        comp: String(k.compIdx || ""),
      };
    })
    .filter((k) => k.keyword && k.comp === "높음" && k.depth >= minDepth)
    .sort((a, b) => b.spend - a.spend || b.depth - a.depth || b.searches - a.searches)
    .slice(0, limit);
}

// 키워드 도구를 부를 수 있는 열쇠 · 고객번호를 찾는다. 키워드 도구는 어느 광고 계정으로 불러도 결과가 같으므로:
//   ① 대행사 열쇠 + 대행사 고객번호 → ② 대행사 열쇠 + 광고 리포트에 등록된 아무 고객 계정
//   → ③ 광고 리포트 고객이 따로 넣어 둔 자기 열쇠. 대행사 고객번호만 비어 있어 추천이 통째로 멈추던 것을 막는다.
export async function keywordToolAccess(env, db) {
  const { naverAdsReady, openCreds } = await import("./naverAds.js");
  const cid = String(env.NAVER_ADS_CUSTOMER_ID || "").trim();
  if (naverAdsReady(env) && cid) return { cid, creds: null };
  if (!db) return null;
  const clients = await D.all(db, "SELECT customer_id, naver_creds FROM ads_clients ORDER BY added_at LIMIT 50").catch(() => []);
  if (naverAdsReady(env) && clients.length) return { cid: String(clients[0].customer_id), creds: null };
  for (const c of clients) {
    if (!c.naver_creds) continue;
    const creds = await openCreds(env, c.naver_creds, c.customer_id).catch(() => null);
    if (creds) return { cid: String(c.customer_id), creds };
  }
  return null;
}
export const NO_KEY_MSG = "네이버 검색광고 API 열쇠가 없어 추천을 못 합니다. 운영사 콘솔 → '있으면 좋은 것' 에서 API 키 · 비밀키 · 고객번호를 넣거나, 광고 리포트에 고객 계정을 하나 등록해 주세요.";

export async function suggestKeywords(env, seedsRaw, { fetchImpl, db } = {}) {
  const { naverCall } = await import("./naverAds.js");
  const acc = await keywordToolAccess(env, db);
  if (!acc) return { error: NO_KEY_MSG, noKey: true };
  const cid = acc.cid;
  // 키워드 도구는 씨앗을 5개까지, 띄어쓰기 없이 받는다
  const seeds = [...new Set(String(seedsRaw || "").split(/[,\n]/).map((s) => s.replace(/\s+/g, "").slice(0, 30)).filter(Boolean))].slice(0, 5);
  if (!seeds.length) return { error: "씨앗 단어를 넣어 주세요 (예: 치과, 변호사, 원피스)." };
  const r = await naverCall(env, cid, "GET", "/keywordstool", { query: `hintKeywords=${encodeURIComponent(seeds.join(","))}&showDetail=1`, fetchImpl, creds: acc.creds || undefined });
  if (!r.ok) return { error: r.error };
  return { seeds, list: rankSuggestions(r.data && r.data.keywordList) };
}

// ---- 키워드 자동 선정 ----
// 운영사가 업종 단어(씨앗)만 정해 두면, 매주 한 번 서버가 스스로:
//   ① 빼기 — 자동으로 넣은 키워드 가운데 2주가 지났는데 광고가 거의 안 붙는 것(평균 5개 미만)이나 계속 실패하는 것
//   ② 채우기 — 씨앗마다 네이버 키워드 도구에 물어 '경쟁 높음 · 광고 많이 붙는' 키워드를 목표 개수까지 넣는다
// 사람이 직접 넣은 키워드는 절대 빼지 않는다. Claude 를 쓰지 않는다 — 판단 잣대는 아래 숫자다.
export const AUTO_KEY = "powerlink_auto";
export const AUTO_DEFAULT = {
  // 2026-12-05 대표 "키워드도 매번 자동화로 알아서 넣어줘" — 기본이 켜짐이다(끄려면 운영사 화면에서 끈다)
  on: true,
  // 유어팀 제품을 살 업체가 광고하는 업종 — 모집 랜딩(프랜차이즈 본사) · 광고 대행(광고비 큰 지역 업체) · 전자계약(계약 많은 업종)
  seeds: ["창업", "가맹", "프랜차이즈", "임플란트", "치아교정", "변호사", "인테리어", "이사", "렌탈", "학원",
    "성형외과", "탈모", "세무사", "중고차", "대출", "보험", "산후조리원", "상조", "결혼정보",
    // 2026-12-06 대표 "병원 등 광고비 많이 쓸 업종 더 넣어줘" — 광고비(파워링크 CPC)가 큰 의료·법률 업종.
    "피부과", "한의원", "요양병원", "정형외과", "라식", "모발이식", "교통사고", "이혼", "개인회생"],
  target: 220,
  // 2026-12-06 대표 "상품 키워드도 넣어줘" — 스마트스토어가 아닌 자사 쇼핑몰이 파워링크 · 쇼핑검색광고를 많이 하는 상품군.
  // 업종 키워드와 자리를 다투지 않게 따로 목표를 둔다(auto=2 로 표시).
  shopSeeds: ["화장품", "스킨케어", "건강기능식품", "영양제", "다이어트", "여성의류", "남성의류", "가방", "신발", "안경",
    "가구", "매트리스", "조명", "반려동물용품", "캠핑용품", "골프용품", "유아용품", "주방용품", "커피", "꽃배달",
    "홍삼", "유산균", "비타민", "등산복", "자전거", "침구"],
  shopTarget: 180,
};
export const AUTO_TRACK = { biz: 1, shop: 2 }; // powerlink_keywords.auto — 1 업종 · 2 상품
// 대형몰 · 플랫폼 이름이 든 키워드(쿠팡 원피스 · 무신사 세일)는 그 몰 광고만 잔뜩 붙어 자사몰 광고주가 안 모인다
const BIG_MALL_WORDS = /(쿠팡|무신사|지마켓|G마켓|11번가|옥션|위메프|티몬|올리브영|마켓컬리|컬리|에이블리|지그재그|29cm|오늘의집|네이버|스마트스토어|알리|테무|이마트|SSG|롯데온|하이마트|다이소)/i;
export const excludedKeyword = (kw) => BIG_MALL_WORDS.test(String(kw || ""));
export const AUTO_MIN_ADS = 5;        // 자동 키워드가 살아남는 평균 광고 수
export const AUTO_GRACE_DAYS = 7;     // 넣고 이만큼은 지켜본 뒤 판단
export const AUTO_EVERY_DAYS = 1;     // 매일 09시 일일 작업에서
// 목표가 꽉 찼을 때 하루에 갈아 끼우는 약한 키워드 수(갈래마다). 2026-12-06 대표 "키워드도 계속 바꿔가면서" — 5 → 20.
// 같은 키워드만 매일 다시 읽으면 이미 본 광고주만 나온다. 약한 키워드를 빨리 비워야 새 광고주가 들어온다.
export const AUTO_ROTATE_PER_DAY = 20;
export const AUTO_REFILL_HOURS = 6;
// 목표가 다 찼으면 다음 날 목표를 이만큼 늘린다(갈래마다) — 천장(MAX_KEYWORDS)까지 하루 50개씩 영구히.
export const AUTO_GROW_PER_DAY = { biz: 30, shop: 20 };   // 목표보다 키워드가 모자라면 다음 날 09시를 기다리지 않고 이 간격으로 다시 채운다
// 연락처가 안 나오는 키워드 — 광고주 홈페이지를 충분히(CONTACT_MIN_READ 곳 이상) 읽었는데 사업자번호 비율이 이보다 낮다.
// 2026-12-06 실측: 법무사 1/19 · 근처헬스장 2/24 · 헬스장 1/14 — 광고는 많아도 지도 · 예약 · 플랫폼 광고라 연락처가 안 나온다.
export const CONTACT_MIN_READ = 8;
export const CONTACT_MIN_RATE = 0.25;
export const contactPoor = (k) => (k.read | 0) >= CONTACT_MIN_READ && (k.contact | 0) / (k.read | 0) < CONTACT_MIN_RATE;
export const AUTO_MAX_SEEDS = 30;     // 키워드 도구 호출 = 씨앗 5개당 1번 → 하루 최대 6번

export async function autoSettings(db) {
  let v = {};
  try { v = JSON.parse((await D.getSetting(db, AUTO_KEY)) || "{}"); } catch {}
  // 운영사가 화면에서 직접 고친 적이 없으면(custom 없음) 목표 · 씨앗은 늘 코드의 기본값을 따른다.
  // 전에는 자동 선정이 돌 때마다 그때의 기본값(150 · 100)을 통째로 저장해 버려서, 기본값을 올려도(220 · 180) 반영되지 않았다(실측 12-06).
  if (!v.custom) { delete v.target; delete v.shopTarget; delete v.seeds; delete v.shopSeeds; }
  const c = { ...AUTO_DEFAULT, ...v };
  // 날마다 늘어난 몫(grown 일치)을 얹는다. 상품 갈래를 끈(0) 운영사 설정은 늘리지 않는다.
  const g = Math.max(0, v.grown | 0);
  c.baseTarget = c.target; c.baseShopTarget = c.shopTarget | 0;
  c.target = Math.min(MAX_KEYWORDS, c.target + g * AUTO_GROW_PER_DAY.biz);
  c.shopTarget = c.baseShopTarget > 0 ? Math.max(0, Math.min(MAX_KEYWORDS - c.target, c.baseShopTarget + g * AUTO_GROW_PER_DAY.shop)) : 0;
  return c;
}
const rawAuto = async (db) => { try { return JSON.parse((await D.getSetting(db, AUTO_KEY)) || "{}"); } catch { return {}; } };
export async function saveAutoSettings(db, { on, seeds, target, shopSeeds, shopTarget }) {
  const cur = await autoSettings(db);
  const words = (v, fallback) => { const l = [...new Set(String(v ?? fallback.join(",")).split(/[,\n]/).map((s) => s.replace(/\s+/g, "").slice(0, 30)).filter(Boolean))].slice(0, 20); return l.length ? l : fallback; };
  const t = Math.max(1, Math.min(MAX_KEYWORDS, Math.floor(Number(target) || cur.target)));
  // 상품 목표는 0 도 된다(상품 키워드를 안 쓰려면 0). 두 갈래 합이 등록 상한을 넘지 않게
  const st0 = shopTarget === undefined || shopTarget === null || shopTarget === "" ? cur.shopTarget : Math.floor(Number(shopTarget));
  const st = Math.max(0, Math.min(MAX_KEYWORDS - t, Number.isFinite(st0) ? st0 : cur.shopTarget));
  // 운영사가 적은 숫자가 새 출발점 — 그동안 늘어난 몫(grown)은 그 숫자에 이미 들어 있으니 0 으로
  const { baseTarget: _b, baseShopTarget: _bs, ...curRaw } = cur;
  const next = { ...curRaw, on: !!on, seeds: words(seeds, cur.seeds), target: t, shopSeeds: words(shopSeeds, cur.shopSeeds), shopTarget: st, custom: true, grown: 0 };
  await D.setSetting(db, AUTO_KEY, JSON.stringify(next));
  return autoSettings(db);
}

/** 자동 키워드 정리 · 채우기. force 면 주기와 상관없이 지금 한다. */
export async function runAutoKeywords(env, { force = false, fetchImpl, nowMs = Date.now() } = {}) {
  const db = env.DB;
  const cfg = await autoSettings(db);
  if (!cfg.on && !force) return { skipped: "off" };
  // 지난번에 하나도 못 넣고 실패했으면 일주일을 기다리지 않고 다음 날 다시 한다
  const failedLast = cfg.lastError && !cfg.lastAdded;
  if (!force && !failedLast && cfg.last && nowMs - Date.parse(cfg.last) < (AUTO_EVERY_DAYS - 0.5) * 86400e3) return { skipped: "not-due" };
  const today = kstToday(nowMs);
  // ⓪ 늘리기 — 어제까지 두 갈래 목표가 다 찼으면 오늘 목표를 늘린다(천장까지 영구히). 못 채운 날은 그대로 둔다.
  let grown = Math.max(0, (await rawAuto(db)).grown | 0);
  const before = { [AUTO_TRACK.biz]: cfg.target, [AUTO_TRACK.shop]: cfg.shopTarget | 0 };   // 늘리기 전 목표 — 갈아 끼우기는 이 기준으로
  if (!force || cfg.last) {
    const by = Object.fromEntries((await D.all(db, "SELECT auto, COUNT(*) AS n FROM powerlink_keywords GROUP BY auto")).map((r) => [r.auto, r.n]));
    const full = (by[AUTO_TRACK.biz] || 0) >= cfg.target && (by[AUTO_TRACK.shop] || 0) >= (cfg.shopTarget | 0);
    const total = Object.values(by).reduce((a, b) => a + b, 0);
    if (full && !cfg.lastError && total + AUTO_GROW_PER_DAY.biz + AUTO_GROW_PER_DAY.shop <= MAX_KEYWORDS && (!cfg.grewOn || cfg.grewOn !== today)) {
      grown++;
      await D.setSetting(db, AUTO_KEY, JSON.stringify({ ...(await rawAuto(db)), grown, grewOn: today }));
      Object.assign(cfg, await autoSettings(db));
    }
  }
  // ① 빼기 — 지켜본 기간이 지난 자동 키워드 가운데, 최근 2주 하루 평균 광고 수가 적은 것
  // 연락처 수율 — 그 키워드에 붙은 광고주 중 홈페이지를 읽은 곳(read) · 사업자번호를 얻은 곳(contact)
  //   키워드마다 따로 묻지 않고(키워드 400개 × 순위 전체 = 하루 수천만 줄) 순위 표를 한 번만 훑어 묶는다.
  const stat = new Map((await D.all(db, `SELECT h.keyword,
      SUM(h.day >= date(?, ?)) * 1.0 / MAX(1, COUNT(DISTINCT CASE WHEN h.day >= date(?, ?) THEN h.day END)) AS avg_ads,
      COUNT(DISTINCT CASE WHEN a.footer_at <> '' THEN a.key END) AS read,
      COUNT(DISTINCT CASE WHEN a.biz_no <> '' THEN a.key END) AS contact
    FROM powerlink_hits h LEFT JOIN powerlink_ads a ON a.key = h.key
    WHERE h.day >= date(?, ?) GROUP BY h.keyword`,
    today, `-${AUTO_GRACE_DAYS} days`, today, `-${AUTO_GRACE_DAYS} days`, today, `-${AUTO_GRACE_DAYS * 2} days`)).map((r) => [r.keyword, r]));
  const old = (await D.all(db, `SELECT keyword, last_error, auto FROM powerlink_keywords WHERE auto >= 1 AND created_at <= datetime(?, ?)`,
    new Date(nowMs).toISOString().slice(0, 19).replace("T", " "), `-${AUTO_GRACE_DAYS} days`))
    .map((k) => { const st = stat.get(k.keyword) || {}; return { ...k, avg_ads: st.avg_ads || 0, read: st.read | 0, contact: st.contact | 0 }; });
  const removed = [];
  for (const k of old) {
    if ((k.avg_ads || 0) < AUTO_MIN_ADS || (k.last_error && !/광고가 하나도/.test(k.last_error) && (k.avg_ads || 0) === 0)) {
      await removeKeyword(db, k.keyword); removed.push(k.keyword);
    }
  }
  // 두 갈래(업종 · 상품)를 따로 채운다 — 상품 키워드는 클릭이 커서 한데 섞으면 업종 키워드 자리를 다 가져간다
  const tracks = [
    { auto: AUTO_TRACK.biz, seeds: cfg.seeds, target: cfg.target },
    { auto: AUTO_TRACK.shop, seeds: cfg.shopSeeds || [], target: cfg.shopTarget | 0 },
  ];
  const dropped = new Set([...(cfg.dropped || []), ...removed]); // 방금 뺀 것도 바로 막는다
  const added = [];
  let error = "";
  for (const tr of tracks) {
    // ①-2 갈아 끼우기 — 목표가 이미 꽉 찼으면, 지켜본 기간이 지난 자동 키워드 중 광고가 가장 적게 붙는 몇 개를 비운다
    //      (그 자리에 더 큰 후보가 들어온다. 그래서 날마다 조금씩 광고비가 큰 쪽으로 옮겨 간다)
    const autoNow = (await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_keywords WHERE auto = ?", tr.auto)).n;
    if (tr.target > 0 && autoNow >= Math.min(tr.target, before[tr.auto] || tr.target)) {
      // 약한 것 = 광고가 적거나(15개 미만) · 연락처가 안 나오는 것(읽은 곳 중 사업자번호 비율이 낮음). 연락처 적은 순으로 먼저 뺀다.
      const weak = old.filter((k) => (k.auto | 0) === tr.auto && !removed.includes(k.keyword) && ((k.avg_ads || 0) < 15 || contactPoor(k)))
        .sort((a, b) => (a.contact | 0) - (b.contact | 0) || (a.avg_ads || 0) - (b.avg_ads || 0)).slice(0, AUTO_ROTATE_PER_DAY);
      for (const k of weak) { await removeKeyword(db, k.keyword); removed.push(k.keyword); dropped.add(k.keyword); }
    }
    if (!tr.target || !tr.seeds.length) continue;
    // ② 채우기 — 씨앗: 운영사가 정한 단어 + 이 갈래에서 지금까지 광고가 가장 많이 붙은 키워드(눈덩이처럼 새 키워드를 찾아 나간다)
    //      씨앗은 '광고가 많은' 키워드가 아니라 '연락처(사업자번호)를 얻은 광고주가 많은' 키워드 — 비슷한 업종으로 번져 나가게
    const strong = (await D.all(db, `SELECT h.keyword, COUNT(DISTINCT CASE WHEN a.biz_no <> '' THEN a.key END) AS c, COUNT(*) AS n FROM powerlink_hits h
        JOIN powerlink_keywords k ON k.keyword = h.keyword LEFT JOIN powerlink_ads a ON a.key = h.key
        WHERE h.day >= date(?, '-7 days') AND (k.auto = ? OR (? = 1 AND k.auto = 0)) GROUP BY h.keyword ORDER BY c DESC, n DESC LIMIT 10`, today, tr.auto, tr.auto)).map((r) => r.keyword.replace(/\s+/g, ""));
    const seeds = [...new Set([...tr.seeds, ...strong])].slice(0, AUTO_MAX_SEEDS);
    const kws = await listKeywords(db);
    const have = new Set(kws.map((k) => k.keyword));
    let room = Math.min(tr.target - kws.filter((k) => (k.auto | 0) === tr.auto).length, MAX_KEYWORDS - kws.length);
    if (room <= 0) continue;
    const pool = new Map();
    for (let i = 0; i < seeds.length; i += 5) {
      const r = await suggestKeywords(env, seeds.slice(i, i + 5).join(","), { fetchImpl, db });
      if (r.error) { error = r.error; break; }
      for (const k of r.list) if (!pool.has(k.keyword) || pool.get(k.keyword).spend < k.spend) pool.set(k.keyword, k);
    }
    // 추천을 하나도 못 받았으면(열쇠 없음 · 네이버 오류 · 빈 응답) 단어 자체를 키워드로 넣는다 — 추천은 못 해도 수집은 시작되게
    if (!pool.size) for (const seed of tr.seeds) pool.set(seed, { keyword: seed, depth: AUTO_MIN_ADS * 2, searches: 0, spend: 0 });
    // 광고비가 큰 순(클릭 × 광고 수) → 광고 수 → 검색 수. 한 번 빠진 키워드는 다시 넣지 않는다
    for (const k of [...pool.values()].sort((a, b) => (b.spend || 0) - (a.spend || 0) || b.depth - a.depth || b.searches - a.searches)) {
      if (room <= 0) break;
      if (have.has(k.keyword) || dropped.has(k.keyword) || k.depth < AUTO_MIN_ADS * 2 || excludedKeyword(k.keyword)) continue;
      const r = await addKeyword(db, k.keyword, { auto: tr.auto });
      if (!r.error) { added.push(k.keyword); have.add(k.keyword); room--; }
    }
  }
  // 저장은 원래 저장돼 있던 값 위에만 — 계산된 목표(늘어난 몫 포함)를 저장하면 다음 날 또 얹혀 두 번 늘어난다
  const raw0 = await rawAuto(db);
  if (!raw0.custom) { delete raw0.target; delete raw0.shopTarget; delete raw0.seeds; delete raw0.shopSeeds; }   // 운영사가 정하지 않은 목표 · 씨앗은 저장하지 않는다
  const next = { ...raw0, last: new Date(nowMs).toISOString(), lastAdded: added.length, lastRemoved: removed.length, lastError: error, shopStarted: true,
    dropped: [...new Set([...(cfg.dropped || []), ...removed])].slice(-500) };
  await D.setSetting(db, AUTO_KEY, JSON.stringify(next));
  return { added, removed, error };
}

/**
 * 키워드가 하나도 없으면 하루를 기다리지 않고 지금 채운다 — 5분 크론이 부른다.
 * 왜: 자동 선정은 09시 일일 작업에서만 돌아서, 처음 켜거나 키워드가 모두 빠지면 다음 날 09시까지 수집이 0 이었다
 * (2026-12-02~05 실측: 키워드 0 · 광고주 0 이 사흘). 확인은 1문장이고 키워드가 있으면 아무것도 안 한다.
 */
export async function ensureKeywords(env, { fetchImpl, nowMs = Date.now() } = {}) {
  // 5분마다 도는 곳 — 키워드를 세지 않고 '하나라도 있나' 만 본다(D1 읽기: 키워드 수 → 1줄)
  const n = (await D.first(env.DB, "SELECT 1 AS n FROM powerlink_keywords LIMIT 1")) ? 1 : 0;
  const cfg = await autoSettings(env.DB);
  // 상품 갈래를 새로 켰으면(아직 한 번도 안 채움) 다음 날 09시를 기다리지 않고 지금 한 번 채운다
  const shopFirst = cfg.on && (cfg.shopTarget | 0) > 0 && !cfg.shopStarted;
  // 목표보다 모자라면(목표를 올렸거나, 약한 키워드를 많이 뺐는데 그날 다 못 채웠으면) 6시간마다 다시 채운다 — 다음 날 09시까지 기다리지 않게
  let short = false;
  if (n > 0 && !shopFirst && cfg.on && (!cfg.last || nowMs - Date.parse(cfg.last) >= AUTO_REFILL_HOURS * 3600e3)) {
    const by = Object.fromEntries((await D.all(env.DB, "SELECT auto, COUNT(*) AS n FROM powerlink_keywords GROUP BY auto")).map((r) => [r.auto, r.n]));
    const total = Object.values(by).reduce((a, b) => a + b, 0);
    short = total < MAX_KEYWORDS && ((by[AUTO_TRACK.biz] || 0) < cfg.target || (by[AUTO_TRACK.shop] || 0) < (cfg.shopTarget | 0));
  }
  if (n > 0 && !shopFirst && !short) return { skipped: "has-keywords" };
  if (!cfg.on) return { skipped: "off" };
  return runAutoKeywords(env, { force: true, fetchImpl, nowMs });
}

// ---- 이메일 붙이기 (확인용 · 영업 메일 발송 금지) ----
// 하단에서 읽은 사업자등록번호를 유어딜(live.ur-team.com)에 보내, 공공 원부(통신판매업 신고 등)에 적힌 이메일을 받아 붙인다.
// - 홈페이지에서 이메일을 긁지 않는다(정보통신망법 제50조의2). 받은 값도 공공 원부 출처만 저장한다.
// - 이 이메일로 동의 없이 광고 메일을 보내면 같은 법 제50조 위반이다(수신 동의를 묻는 첫 메일도 광고로 본다).
//   그래서 화면 · 엑셀 · 시트 어디서나 '확인용 · 영업 메일 발송 금지' 표시와 함께만 보이고, 보내는 기능은 만들지 않는다.
// - 못 찾은 번호는 유어딜이 원부에서 천천히 찾아 두므로, 하루 한 번씩 최대 7일 다시 묻는다.
export const EMAIL_LOOKUP_URL = "https://live.ur-team.com/api/partner-email-lookup";
export const EMAIL_BATCH = 100;      // 유어딜이 한 묶음에서 원부에 바로 묻는 수(그 이상은 대기열로 감)
export const EMAIL_PER_DAY = 1000;   // 09시 일일 작업 — 묶음 10번
// 7 → 2 (2026-12-06 대표 "이메일 없는 곳은 과감히 포기"). 실측: 두 번째 이후로 물어 찾은 곳이 거의 없다(최근 3시간 2회차 32곳 중 0곳).
// 처음 묻고, 유어딜이 원부에서 늦게 찾아 둘 수 있으니 다음 날 한 번만 더 묻는다. 부분 색인 조건(email_tries < 2)과 같아야 한다.
export const EMAIL_MAX_TRIES = 2;
const EMAIL_SOURCES = new Set(["commerce", "govreg", "registry"]); // 공공 원부 출처만 받는다
export const EMAIL_SOURCE_LABEL = { commerce: "통신판매업 신고", govreg: "공공 등록 정보", registry: "사업자 원부", footer_consent: "홈페이지 하단 · 수집 동의", footer_contract: "홈페이지 하단 · 계약 동의" };
export const EMAIL_WARN = "확인용 · 영업 메일 발송 금지";
const EMAIL_OK = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
export const EMAIL_STATE = "powerlink_email_state";

export const EMAIL_PER_TICK = 100;  // 5분마다 — 유어딜에 한 번(새로 읽은 사업자번호는 보통 몇 개)

/** 지금 물어볼 사업자번호가 있나 — 5분 크론이 열쇠를 읽기 전에 가볍게 본다 */
export async function emailLookupDue(db, nowMs = Date.now()) {
  const now = new Date(nowMs).toISOString().slice(0, 19).replace("T", " ");
  // 조건을 부분 색인(idx_powerlink_ads_emailq)과 똑같이 적어야 색인만 읽는다 — 횟수는 값으로 넘기지 않고 글자로 박는다
  const r = await D.first(db, `SELECT COUNT(*) AS n FROM powerlink_ads WHERE biz_no <> '' AND email = '' AND email_tries < ${EMAIL_MAX_TRIES | 0}
    AND (email_checked_at = '' OR email_checked_at < datetime(?, '-20 hours'))`, now);
  return (r && r.n) | 0;
}

export async function runEmailLookup(env, { fetchImpl = fetch, nowMs = Date.now(), limit = EMAIL_PER_DAY } = {}) {
  const db = env.DB;
  const key = String(env.URDEAL_LOOKUP_KEY || "").trim();
  if (!key) return { skipped: "no-key" };
  const now = new Date(nowMs).toISOString().slice(0, 19).replace("T", " ");
  const rows = await D.all(db, `SELECT key, biz_no FROM powerlink_ads
    WHERE biz_no <> '' AND email = '' AND email_tries < ${EMAIL_MAX_TRIES | 0} AND (email_checked_at = '' OR email_checked_at < datetime(?, '-20 hours'))
    ORDER BY (email_checked_at = '') DESC, last_seen DESC LIMIT ?`, now, limit);
  // 같은 사업자번호를 쓰는 광고(한 본사의 여러 사이트)는 한 번만 묻는다
  const byNo = new Map();
  for (const r of rows) {
    const no = String(r.biz_no).replace(/\D/g, "");
    if (no.length !== 10) continue;
    if (!byNo.has(no)) byNo.set(no, []);
    byNo.get(no).push(r.key);
  }
  const nos = [...byNo.keys()];
  let matched = 0, error = "";
  for (let i = 0; i < nos.length; i += EMAIL_BATCH) {
    const part = nos.slice(i, i + EMAIL_BATCH);
    let data = null;
    try {
      const res = await fetchImpl(EMAIL_LOOKUP_URL, { method: "POST", signal: AbortSignal.timeout(20000),
        headers: { "x-lookup-key": key, "content-type": "application/json", "user-agent": UA },
        body: JSON.stringify({ business_nos: part }) });
      if (res.status === 401) { error = "유어딜이 조회 열쇠를 거절했습니다. 운영사 콘솔 → '있으면 좋은 것' 의 '유어딜 이메일 조회 열쇠' 를 확인하세요."; break; }
      if (!res.ok) { error = `유어딜 응답 ${res.status}`; break; }
      data = await res.json();
    } catch (e) { error = `유어딜에 연결하지 못했습니다: ${String(e && e.message || e).slice(0, 60)}`; break; }
    // 유어딜이 함께 주는 것: 국세청 영업 상태(계속 · 휴업 · 폐업), 원부에 이메일은 있지만 가려진 번호, 이번에 못 물은 번호(queued)
    const status = (data && data.status && typeof data.status === "object") ? data.status : {};
    const masked = new Set(((data && data.masked) || []).map((n) => String(n).replace(/\D/g, "")));
    const ql = data && (Array.isArray(data.queued) ? data.queued : Array.isArray(data.queued_nos) ? data.queued_nos : []);
    const queued = new Set(ql.map((n) => String(n).replace(/\D/g, "")));
    for (const [n, st] of Object.entries(status)) {
      const no = String(n).replace(/\D/g, "");
      if (byNo.has(no) && /^(계속|휴업|폐업)$/.test(String(st))) for (const k of byNo.get(no)) await D.run(db, "UPDATE powerlink_ads SET biz_status=? WHERE key=?", String(st), k);
    }
    for (const m of (data && data.matches) || []) {
      const no = String(m.business_no || "").replace(/\D/g, "");
      const email = String(m.email || "").trim().slice(0, 254).toLowerCase();
      // 공공원부 이메일도 하단 수집과 같은 필터를 거친다 — 플랫폼 주소(support@imweb.me)·발신전용·전화번호는 안 받는다.
      // isRealContactEmail 은 info@·support@ 같은 정상 업체 주소는 통과시킨다(GENERIC_LOCAL 은 no-reply·abuse 류만).
      if (!byNo.has(no) || !EMAIL_OK.test(email) || !EMAIL_SOURCES.has(m.source) || !isRealContactEmail(email)) continue;
      for (const k of byNo.get(no)) await D.run(db, "UPDATE powerlink_ads SET email=?, email_source=? WHERE key=?", email, m.source, k);
      matched++;
    }
    // 이번에 물은 것은 모두 '물어봄' 표시 — 못 찾았으면 내일 다시.
    // 가려진 주소만 있는 곳은 다시 물어도 같으니 그만 묻는다. 유어딜이 이번에 못 물은 곳(queued)은 횟수에 세지 않는다.
    for (const no of part) for (const k of byNo.get(no)) {
      if (masked.has(no)) await D.run(db, "UPDATE powerlink_ads SET email_checked_at=?, email_masked=1, email_tries=? WHERE key=?", now, EMAIL_MAX_TRIES, k);
      else if (queued.has(no)) await D.run(db, "UPDATE powerlink_ads SET email_checked_at=? WHERE key=?", now, k);
      else await D.run(db, "UPDATE powerlink_ads SET email_checked_at=?, email_tries=email_tries+1 WHERE key=?", now, k);
    }
  }
  const st = { at: new Date(nowMs).toISOString(), asked: nos.length, matched, error };
  await D.setSetting(db, EMAIL_STATE, JSON.stringify(st));
  return st;
}

// ---- 업체 DB — 사업자번호 기준으로 회사당 한 줄 ----
// 광고주 표는 광고(홈페이지) 단위라, 한 회사가 홈페이지 여러 개로 광고하면 여러 줄이 된다.
// 여기서는 사업자등록번호로 묶어 회사당 한 줄로 만든다(번호를 못 읽은 광고는 들어오지 않는다).
export async function listCompanies(db, { hasEmail = false, limit = 20000 } = {}) {
  // 연락 가능 업체(이메일 있는 곳)는 '연락처 확보순' — 하단을 가장 최근에 읽어 연락처가 잡힌 곳이 맨 위.
  //   (옛 '최근 본 날짜순' 은 광고 노출이 뜸한 업체가 계속 바닥에 깔려, 새로 잡힌 리드가 묻혔다.)
  // 업체 DB(이메일 유무 무관)는 종전처럼 최근 본 날짜순.
  const orderBy = hasEmail
    ? "MAX(footer_at) DESC, MAX(last_seen) DESC, MAX(biz_name)"
    : "MAX(last_seen) DESC, COUNT(*) DESC, MAX(biz_name)";
  const rows = await D.all(db, `SELECT biz_no,
      MAX(biz_name) AS biz_name, MAX(ceo) AS ceo, MAX(address) AS address, MAX(phone) AS phone, MAX(mail_order_no) AS mail_order_no,
      MAX(email) AS email, MAX(email_source) AS email_source, MAX(email_masked) AS email_masked, MAX(biz_status) AS biz_status,
      MAX(inquiry_url) AS inquiry_url, COUNT(*) AS sites, GROUP_CONCAT(name, ' / ') AS names, GROUP_CONCAT(url, ' ') AS urls,
      GROUP_CONCAT(ad_types, ',') AS types, MIN(first_seen) AS first_seen, MAX(last_seen) AS last_seen
    FROM powerlink_ads WHERE biz_no != '' ${hasEmail ? "AND email != ''" : ""}
    GROUP BY biz_no ORDER BY ${orderBy} LIMIT ?`, limit);
  // 회사가 광고에 걸린 키워드 — 최근 30일, 회사마다 묻지 않고 한 번에
  const kw = await D.all(db, `SELECT a.biz_no, h.keyword FROM powerlink_hits h JOIN powerlink_ads a ON a.key = h.key
    WHERE a.biz_no != '' AND h.day >= date('now', '-30 days') GROUP BY a.biz_no, h.keyword`);
  const by = new Map();
  for (const k of kw) { if (!by.has(k.biz_no)) by.set(k.biz_no, []); by.get(k.biz_no).push(k.keyword); }
  for (const r of rows) {
    r.keywords = (by.get(r.biz_no) || []).join(", ");
    r.types = [...new Set(String(r.types || "").split(",").filter(Boolean))].join(",");
  }
  return rows;
}

export function companyRows(rows) {
  const head = ["사업자등록번호", "상호", "대표자", "주소", "대표 전화", "통신판매업 신고번호", `이메일 (${EMAIL_WARN})`, "이메일 출처",
    "영업 상태(국세청)", "광고 종류", "광고 홈페이지 수", "광고에 쓴 업체명", "홈페이지", "광고 키워드(최근 30일)", "제휴·가맹 문의 페이지", "처음 본 날", "마지막 본 날"];
  const body = rows.map((r) => [r.biz_no, r.biz_name, r.ceo, r.address, r.phone, r.mail_order_no, r.email,
    r.email ? EMAIL_SOURCE_LABEL[r.email_source] || r.email_source : r.email_masked ? "공공 기록에 있으나 가려짐" : "",
    r.biz_status, r.types, r.sites, r.names, r.urls, r.keywords, r.inquiry_url, r.first_seen, r.last_seen].map((v) => String(v ?? "")));
  return [head, ...body];
}
export const companyCsv = (rows) => "\uFEFF" + companyRows(rows).map((r) => r.map((v) => cell(/^[=+\-@\t]/.test(v) ? "'" + v : v)).join(",")).join("\r\n") + "\r\n";

// ---- 수집 동의 (홈페이지 하단 이메일) ----
// 시트 '수집 동의' 탭(powerlinkSheet.js)에서 읽은 목록. 홈페이지 주소(호스트)나 사업자번호 어느 쪽이든 맞으면 동의한 곳이다.
export const hostOf = (url) => { try { return new URL(String(url || "")).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
export async function consentSet(db) {
  const rows = await D.all(db, "SELECT host, biz_no FROM powerlink_consent").catch(() => []);
  return { hosts: new Set(rows.map((r) => r.host).filter(Boolean)), biz: new Set(rows.map((r) => r.biz_no).filter(Boolean)) };
}
export function consented(set, url, bizNo) {
  const h = hostOf(url), b = String(bizNo || "").replace(/\D/g, "");
  return (!!h && set.hosts.has(h)) || (b.length === 10 && set.biz.has(b));
}
/**
 * '동의 요청 대상' 탭에서 **표시된 줄**(범위 드래그)을 한 번에 동의 처리한다. 수백~수천 개도 묶음으로 처리.
 * @param marked [{ url, biz_no }] — 동의 칸이 비어 있지 않은 줄
 * @param note 동의 근거(선택) — 이번에 들어온 전부에 같이 적는다
 * @returns 새로 동의로 들어온 수
 */
export async function applyConsentMarks(db, marked, { note = "", today = kstToday() } = {}) {
  const seen = new Set(), rows = [];
  for (const m of marked) {
    const host = hostOf(/^https?:\/\//i.test(m.url || "") ? m.url : m.url ? "http://" + m.url : "");
    const biz = String(m.biz_no || "").replace(/\D/g, "");
    const key = host + "|" + (biz.length === 10 ? biz : "");
    if ((!host && biz.length !== 10) || seen.has(key)) continue;
    seen.add(key);
    rows.push({ host, biz: biz.length === 10 ? biz : "", url: String(m.url || "").trim() });
  }
  if (!rows.length) return 0;
  let added = 0;
  const CH = 25; // 25줄 × 4값 = 100 바인딩(한도)
  for (let i = 0; i < rows.length; i += CH) {
    const part = rows.slice(i, i + CH);
    const ph = part.map(() => "(?,?,?,?)").join(",");
    const args = part.flatMap((r) => [r.host, r.biz, today, String(note || "").slice(0, 200)]);
    const res = await D.run(db, `INSERT OR IGNORE INTO powerlink_consent (host, biz_no, consented_at, note) VALUES ${ph}`, ...args);
    added += (res && res.meta && res.meta.changes) || 0;
  }
  // 새로 동의한 곳은 하단을 다시 읽어 이메일 주소를 가져오게 한다(이미 읽어 둔 곳도) — 표시한 줄의 정확한 주소로 묶음 예약
  const urls = [...new Set(rows.map((r) => r.url).filter(Boolean))];
  for (let i = 0; i < urls.length; i += 90) {
    const part = urls.slice(i, i + 90);
    await D.run(db, `UPDATE powerlink_ads SET footer_at='' WHERE email='' AND url IN (${part.map(() => "?").join(",")})`, ...part);
  }
  // 사업자번호로도 한 번 더(주소가 조금 달라도 맞게) — 한 문장, 바인딩 없음
  await D.run(db, "UPDATE powerlink_ads SET footer_at='' WHERE email='' AND footer_has_email=1 AND biz_no<>'' AND replace(replace(biz_no,'-',''),' ','') IN (SELECT biz_no FROM powerlink_consent WHERE biz_no<>'')");
  return added;
}

/** 시트에서 읽은 동의 목록을 표에 넣고, 새로 동의한 곳은 하단을 다시 읽게 한다(다음 5분 크론). 반환: 새로 들어온 수 */
export async function saveConsents(db, list) {
  let added = 0;
  for (const c of list) {
    const raw = String(c.url || "").trim();
    const host = hostOf(/^https?:\/\//i.test(raw) ? raw : raw ? "http://" + raw : ""), biz = String(c.biz_no || "").replace(/\D/g, "");
    if (!host && biz.length !== 10) continue;
    const r = await D.run(db, "INSERT OR IGNORE INTO powerlink_consent (host, biz_no, consented_at, note) VALUES (?,?,?,?)",
      host, biz.length === 10 ? biz : "", String(c.date || "").slice(0, 20) || kstToday(), String(c.note || "").slice(0, 200));
    if (r && r.meta && r.meta.changes) {
      added++;
      // 이미 읽은 곳도 다시 읽어 이메일 주소를 가져오게 한다(공공 원부 이메일이 이미 있으면 그대로 둔다)
      await D.run(db, "UPDATE powerlink_ads SET footer_at='' WHERE email='' AND ((? <> '' AND (url LIKE ? OR url LIKE ?)) OR (? <> '' AND replace(biz_no,'-','') = ?))",
        host, `%//${host}%`, `%.${host}%`, biz, biz);
    }
  }
  return added;
}

// ---- 수집 건강 상태 (영구 운영: 조용히 멈추면 바로 보이게) ----
// 키워드 · 열쇠 · 조회 오류를 한눈에. 문제가 있으면 운영사 콘솔 맨 위에 빨간 띠로 뜬다(2026-12-05 대표 "영구적이어야해").
export async function collectionHealth(db, env) {
  const kw = (await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_keywords")).n | 0;
  const a = await D.first(db, "SELECT COUNT(*) AS total, SUM(CASE WHEN biz_no<>'' THEN 1 ELSE 0 END) AS biz, SUM(CASE WHEN email<>'' THEN 1 ELSE 0 END) AS email, MAX(footer_at) AS last_footer FROM powerlink_ads");
  let est = {}; try { est = JSON.parse((await D.getSetting(db, EMAIL_STATE)) || "{}"); } catch {}
  const auto = await autoSettings(db);
  const key = !!String((env && env.URDEAL_LOOKUP_KEY) || "").trim();
  const problems = [];
  if (kw === 0) problems.push({ level: "err", msg: "키워드가 없어 수집이 멈춰 있습니다. 자동 선정이 꺼져 있다면 켜세요." });
  if (!key) problems.push({ level: "warn", msg: "유어딜 이메일 조회 열쇠가 없어 공공데이터 이메일이 안 붙습니다. '있으면 좋은 것'에서 넣으세요." });
  if (est && est.error) problems.push({ level: "warn", msg: `이메일 조회 오류: ${String(est.error).slice(0, 120)}` });
  if (auto.on && auto.lastError && auto.lastAdded === 0 && /열쇠|키|권한|고객/.test(auto.lastError)) problems.push({ level: "warn", msg: `키워드 자동 선정: ${String(auto.lastError).slice(0, 120)}` });
  return { ok: problems.filter((p) => p.level === "err").length === 0, problems,
    counts: { keywords: kw, total: a.total | 0, biz: a.biz | 0, email: a.email | 0, lastFooter: a.last_footer || "" } };
}

// ---- 하단 이메일 수집 모드 (계약 동의) ----
// 운영사(대표)가 네이버 · 구글 공식 에이전시와 'DB 수집 시 수집 동의 확보' 계약을 맺은 경우에만 켠다.
// 켜면 하단 이메일을 전부 수집한다(출처 footer_contract). 켠 사람 · 켠 날 · 계약 근거를 함께 기록해 둔다(책임 소재).
// 끄면 다시 '수집 동의' 목록에 있는 곳만 모은다. 이미 모은 주소는 지우지 않는다(끌 때 지우려면 운영사가 따로).
// ⚠️ 이 이메일로도 동의 없이 광고 메일을 보내는 것은 별개로 정보통신망법 제50조(수신 동의) 위반이다 — '확인용 · 발송 금지' 표시는 유지.
export const FOOTER_MODE_KEY = "powerlink_footer_mode";
export async function footerMode(db) {
  let v = {}; try { v = JSON.parse((await D.getSetting(db, FOOTER_MODE_KEY)) || "{}"); } catch {}
  return { on: v.on === true, note: String(v.note || ""), by: String(v.by || ""), at: String(v.at || "") };
}
export async function saveFooterMode(db, { on, note = "", by = "", nowMs = Date.now() }) {
  const cur = await footerMode(db);
  const next = { on: !!on, note: String(note || cur.note).slice(0, 300), by: by || cur.by, at: on ? new Date(nowMs).toISOString() : cur.at };
  await D.setSetting(db, FOOTER_MODE_KEY, JSON.stringify(next));
  // 계약 모드를 켜면, 이미 하단을 읽어 둔(이메일 있는) 곳을 다시 읽어 주소를 가져오게 한다
  if (on && !cur.on) await D.run(db, "UPDATE powerlink_ads SET footer_at='' WHERE email='' AND footer_has_email=1");
  return next;
}

