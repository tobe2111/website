// 구글 광고, 운영사가 '승인'한 제안 한 건을 실제 광고에 반영한다 (입찰가 · 키워드 끄기 · 제외 키워드 · 예산 · 목표 광고 수익률).
//
// 자동으로 바꾸지 않는다. 매일 아침 자동 실행(revate googleads/run.py sync)이 분석한 리포트에 '제안'이 담겨 오고,
// 운영사가 /super/gads 화면에서 '미리보기'로 구글의 지금 값과 바뀔 값(전 → 후)을 본 뒤 확인을 누를 때만 부른다.
//
// 안전장치 (네이버 적용과 같은 원칙)
//   - 적용 직전에 구글에서 지금 값을 다시 읽고, 화면이 본 값(expected)과 다시 계산한 값이 같아야 바꾼다
//   - 입찰가 · 예산은 한 번에 ±30%, 목표 광고 수익률은 ±15% 까지
//   - 같은 대상은 7일에 한 번 (목표 광고 수익률은 14일, 구글 학습이 끝나기 전에 또 바꾸지 않게)
//   - 리포트가 3일보다 오래됐으면 적용하지 않음 · 가상(데모) 리포트는 적용하지 않음
//   - 하루 광고비 상한을 정한 계정은 예산을 그 위로 올리지 않음
//   - 바꾼 것은 모두 기록하고, 구글 값이 그 사이 다른 사람 손에 바뀌지 않았으면 한 번에 되돌림
//
// 호출 모양은 구글 광고 API REST 문서를 따른다:
//   POST https://googleads.googleapis.com/{버전}/customers/{고객ID}/googleAds:search  {query}
//   POST …/customers/{고객ID}/adGroupCriteria:mutate · campaignCriteria:mutate · campaignBudgets:mutate · campaigns:mutate
//   머리글: Authorization: Bearer {OAuth 접근 토큰} · login-customer-id(관리자 계정)
//   개발자 토큰은 구글이 2026-09-09 에 없앴다. 접근 단계는 OAuth 클라이언트를 만든 클라우드 프로젝트에 붙는다.
//   값이 있으면 developer-token 머리글로 보내기만 한다(구글은 무시).
// 열쇠: GOOGLE_ADS_DEVELOPER_TOKEN · GOOGLE_ADS_CLIENT_ID · GOOGLE_ADS_CLIENT_SECRET · GOOGLE_ADS_REFRESH_TOKEN ·
//       GOOGLE_ADS_LOGIN_CUSTOMER_ID (워커 Secret 또는 운영사 콘솔 열쇠 칸, keys.js)
import * as D from "./db.js";
import * as F from "./mediaFail.js";
import { cap, dropHoles, leadConv, stoppedNote, clientName } from "./util.js";
import { withPub, withPubs } from "./pubName.js";
import { restMap, quietReport } from "./adsRest.js";
import { mailShell } from "./email.js";

export const GADS_VERSION = "v25";
export const GADS_BASE = "https://googleads.googleapis.com";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_KEY_NAMES = ["GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN", "GOOGLE_ADS_LOGIN_CUSTOMER_ID"];
const NEED = GOOGLE_KEY_NAMES.slice(1, 4);   // 개발자 토큰 · 관리자 계정 번호는 선택
const DAY = 86400000;

export const OPS = {
  bid_down: "입찰가 낮춤", bid_up: "입찰가 올림", pause: "키워드 끔", negative: "제외 키워드 등록",
  budget_up: "하루 예산 올림", budget_down: "하루 예산 줄임", troas_up: "목표 광고 수익률 올림", troas_down: "목표 광고 수익률 낮춤",
  add_keyword: "새 키워드 등록", budget_move: "예산 옮기기", schedule_down: "요일 입찰 낮춤", device_down: "기기 입찰 낮춤", negative_word: "제외 단어 등록", ad_pause: "광고 문구 끔", add_ad: "새 광고 문구 추가",
};
export const UNIT = { bid_down: "won", bid_up: "won", budget_up: "won", budget_down: "won", troas_up: "roas", troas_down: "roas", pause: "status", negative: "text",
  add_keyword: "text", budget_move: "won", schedule_down: "mod", device_down: "mod", negative_word: "text", ad_pause: "status", add_ad: "text" };
export const DAYS_KO = { MONDAY: "월요일", TUESDAY: "화요일", WEDNESDAY: "수요일", THURSDAY: "목요일", FRIDAY: "금요일", SATURDAY: "토요일", SUNDAY: "일요일" };
export const DEVICES_KO = { MOBILE: "모바일", DESKTOP: "PC", TABLET: "태블릿" };
export const MOVE_MAX_SHARE = 0.3;      // 예산 옮기기: 주는 쪽 · 받는 쪽 모두 한 번에 30% 까지
export const SCHEDULE_FLOOR = 0.5;      // 요일 입찰은 절반 아래로는 안 내림
export const MAX_CHANGE = 0.3;
export const TROAS_MAX_CHANGE = 0.15;
export const BID_FLOOR = 10;
export const BUDGET_FLOOR = 1000;
export const APPLY_GAP_DAYS = 7;
export const TROAS_GAP_DAYS = 14;
export const REPORT_MAX_AGE_DAYS = 3;
export const UNDO_DAYS = 60;
export const REPORT_MAX_BYTES = 1_900_000;
const MICROS = 1_000_000;

const str = (v) => String(v ?? "").trim();
export const digits = (v) => str(v).replace(/\D/g, "");
export const dashed = (v) => { const d = digits(v); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d; };
export const validCid = (v) => digits(v).length === 10;
const idOk = (v) => /^\d{1,20}$/.test(str(v));

export function googleAdsReady(env) {
  return NEED.every((k) => str(env && env[k]));
}
export function missingKeys(env) {
  return NEED.filter((k) => !str(env && env[k]));
}

// 화면에 보일 값: 1,200원 · 350% · 켜짐
export function show(unit, v) {
  if (v === "" || v == null) return "없음";
  if (unit === "won") return `${Math.round(Number(v)).toLocaleString("ko-KR")}원`;
  if (unit === "roas") return `${Math.round(Number(v) * 100)}%`;
  if (unit === "status") return { ENABLED: "켜짐", PAUSED: "꺼짐" }[v] || String(v);
  if (unit === "mod") return `입찰 ${Math.round(Number(v) * 100)}%`;
  return String(v);
}

// ---------- 구글 연결 ----------
// 접근 토큰은 1시간짜리, 워커 한 벌 안에서 갱신 토큰마다 55분 기억한다
const tokenCache = new Map();
export function forgetTokens() { tokenCache.clear(); }

export class GoogleAdsError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const HINTS = {
  CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION: "구글 클라우드 프로젝트가 아직 '테스트' 단계입니다. 클라우드 콘솔 → Google Ads API 개요 → 접근 단계 올리기에서 'Explorer' 를 신청해 주세요.",
  DEVELOPER_TOKEN_NOT_APPROVED: "구글 클라우드 프로젝트가 아직 '테스트' 단계입니다. 클라우드 콘솔 → Google Ads API 개요에서 'Explorer' 접근을 신청해 주세요.",
  USER_PERMISSION_DENIED: "로그인한 구글 계정에 이 광고 계정 권한이 없습니다. 관리자 계정 번호(GOOGLE_ADS_LOGIN_CUSTOMER_ID)를 확인해 주세요.",
  CUSTOMER_NOT_ENABLED: "이 광고 계정은 사용 중지 상태입니다.",
  invalid_grant: "구글 갱신 토큰이 만료되었습니다. OAuth 동의 화면이 '테스트' 상태면 7일마다 만료됩니다. 토큰을 다시 받아 키와 연결에 넣어 주세요.",
  invalid_client: "구글 OAuth 클라이언트 ID 또는 보안 비밀이 틀렸습니다.",
  RESOURCE_EXHAUSTED: "구글 API 호출 한도를 넘었습니다. 잠시 뒤 다시 해 주세요.",
  DUPLICATE_RESOURCE: "같은 제외 키워드가 이미 있습니다.",
  ALREADY_INVITED_BY_THIS_MANAGER: "이미 연결 초대를 보냈습니다. 광고주가 수락하면 연결됩니다.",
  ALREADY_MANAGED_BY_THIS_MANAGER: "이미 이 관리자 계정에 연결된 광고 계정입니다.",
  ALREADY_MANAGED_IN_HIERARCHY: "이미 관리자 계정 아래(하위 관리자 계정 안)에 연결된 광고 계정입니다.",
  TOO_MANY_MANAGERS: "이 광고 계정에 연결된 관리자 계정이 너무 많습니다. 광고주가 안 쓰는 관리자 연결을 먼저 끊어야 합니다.",
  TOO_MANY_INVITES: "연결 초대를 너무 많이 보냈습니다. 잠시 뒤 다시 해 주세요.",
  CLIENT_HAS_NO_ADMIN_USER: "이 광고 계정에 관리자 권한 사용자가 없어 초대를 받을 수 없습니다.",
  CUSTOMER_NOT_FOUND: "구글에서 이 고객 ID 를 찾지 못했습니다. 숫자 10자리를 다시 확인해 주세요.",
  INVALID_CUSTOMER_ID: "구글에서 이 고객 ID 를 찾지 못했습니다. 숫자 10자리를 다시 확인해 주세요.",
};
export const hintOf = (e) => HINTS[e && e.code] || (e && e.message ? String(e.message).slice(0, 200) : "구글 광고 API 오류");

function errorCode(body) {
  if (!body || typeof body !== "object") return ["", ""];
  if (typeof body.error === "string") return [body.error, body.error_description || ""];
  const err = body.error || {};
  for (const d of err.details || []) for (const e of d.errors || []) for (const v of Object.values(e.errorCode || {})) return [String(v), e.message || err.message || ""];
  return [String(err.status || ""), String(err.message || "")];
}

async function send(fetchImpl, url, init) {
  const r = await fetchImpl(url, init);
  let body = null;
  try { body = await r.json(); } catch { body = null; }
  if (!r.ok) { const [code, msg] = errorCode(body); throw new GoogleAdsError(r.status, code || String(r.status), msg); }
  return body || {};
}

export async function accessToken(env, opts = {}) {
  const f = opts.fetchImpl || fetch;
  const key = str(env.GOOGLE_ADS_REFRESH_TOKEN);
  const hit = tokenCache.get(key);
  if (hit && Date.now() < hit.until && !opts.fresh) return hit.token;
  const body = new URLSearchParams({ grant_type: "refresh_token", client_id: str(env.GOOGLE_ADS_CLIENT_ID),
    client_secret: str(env.GOOGLE_ADS_CLIENT_SECRET), refresh_token: key });
  const res = await send(f, TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
  if (!res.access_token) throw new GoogleAdsError(401, "UNAUTHENTICATED", "토큰 응답에 접근 토큰이 없습니다");
  tokenCache.set(key, { token: res.access_token, until: Date.now() + Math.max(60, Number(res.expires_in || 3600) - 300) * 1000 });
  return res.access_token;
}

export async function gadsCall(env, method, path, body, opts = {}) {
  const f = opts.fetchImpl || fetch;
  const headers = { authorization: `Bearer ${await accessToken(env, opts)}`, "content-type": "application/json" };
  if (str(env.GOOGLE_ADS_DEVELOPER_TOKEN)) headers["developer-token"] = str(env.GOOGLE_ADS_DEVELOPER_TOKEN);
  const login = digits(opts.login || env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (login) headers["login-customer-id"] = login;
  const ver = /^v\d{2,3}$/.test(str(env.GOOGLE_ADS_API_VERSION)) ? str(env.GOOGLE_ADS_API_VERSION) : GADS_VERSION;
  return send(f, `${GADS_BASE}/${ver}/${path}`, { method, headers, body: body == null ? undefined : JSON.stringify(body) });
}
export async function gaql(env, cid, query, opts = {}) {
  const res = await gadsCall(env, "POST", `customers/${digits(cid)}/googleAds:search`, { query: query.replace(/\s+/g, " ").trim() }, opts);
  return res.results || [];
}
const mutate = (env, cid, service, operations, opts) =>
  gadsCall(env, "POST", `customers/${digits(cid)}/${service}:mutate`, { operations }, opts);

const micros = (v) => (Number(v) || 0) / MICROS;
const toMicros = (won) => String(Math.round(Number(won) * MICROS));

// ---------- 지금 값 읽기 · 바꾸기 (제안 종류마다) ----------
const critRes = (cid, t) => `customers/${digits(cid)}/adGroupCriteria/${t.adgroupId}~${t.criterionId}`;
const campRes = (cid, t) => `customers/${digits(cid)}/campaigns/${t.campaignId}`;

function checkTarget(op, t) {
  if (!t || typeof t !== "object") return "대상 정보가 없습니다.";
  if (!idOk(t.campaignId)) return "캠페인 번호가 올바르지 않습니다.";
  if (["bid_down", "bid_up", "pause"].includes(op) && !(idOk(t.adgroupId) && idOk(t.criterionId))) return "키워드 번호가 올바르지 않습니다.";
  if (op === "ad_pause" && !(idOk(t.adgroupId) && idOk(t.adId))) return "광고 번호가 올바르지 않습니다.";
  if (op === "negative" && !(str(t.text) && str(t.text).length <= 80)) return "제외할 검색어가 올바르지 않습니다.";
  if (op === "negative_word" && !(str(t.text) && str(t.text).length <= 30 && str(t.text).split(/\s+/).length <= 2)) return "제외할 단어가 올바르지 않습니다.";
  if (op === "add_keyword" && !(idOk(t.adgroupId) && str(t.text) && str(t.text).length <= 80)) return "등록할 키워드가 올바르지 않습니다.";
  if (op === "add_ad") {
    if (!idOk(t.adgroupId)) return "광고그룹 번호가 올바르지 않습니다.";
    const hs = Array.isArray(t.headlines) ? t.headlines.map(str) : [], ds = Array.isArray(t.descriptions) ? t.descriptions.map(str) : [];
    if (hs.length < 3 || hs.length > 15 || hs.some((h) => !h || gwidth(h) > 30) || new Set(hs).size !== hs.length) return "광고 제목은 3~15개, 한 줄에 30칸(한글 15자)까지입니다.";
    if (ds.length < 2 || ds.length > 4 || ds.some((d) => !d || gwidth(d) > 90) || new Set(ds).size !== ds.length) return "광고 설명은 2~4개, 한 줄에 90칸(한글 45자)까지입니다.";
    if (!/^https:\/\/[^\s]{4,500}$/.test(str(t.finalUrl))) return "광고를 누르면 갈 주소(https)가 없습니다.";
  }
  if (op === "budget_move" && !(idOk(t.toCampaignId) && str(t.toCampaignId) !== str(t.campaignId))) return "예산을 받을 캠페인이 올바르지 않습니다.";
  if (op === "schedule_down" && !Object.prototype.hasOwnProperty.call(DAYS_KO, t.day)) return "요일이 올바르지 않습니다.";
  if (op === "device_down" && !Object.prototype.hasOwnProperty.call(DEVICES_KO, t.device)) return "기기가 올바르지 않습니다.";
  return "";
}

// 구글에서 지금 값을 읽는다. {value, info} 또는 {error}
export async function readLive(env, cid, op, t, opts = {}) {
  if (["bid_down", "bid_up", "pause"].includes(op)) {
    const rows = await gaql(env, cid, `SELECT ad_group_criterion.status, ad_group_criterion.cpc_bid_micros,
      ad_group_criterion.effective_cpc_bid_micros, ad_group_criterion.keyword.text, campaign.bidding_strategy_type
      FROM ad_group_criterion WHERE ad_group_criterion.resource_name = '${critRes(cid, t)}'`, opts);
    const r = rows[0];
    if (!r) return { error: "구글에서 이 키워드를 찾지 못했습니다. 지워졌을 수 있습니다." };
    const k = r.adGroupCriterion || {};
    if (op === "pause") return { value: k.status || "", info: { text: (k.keyword || {}).text || "" } };
    const bidding = (r.campaign || {}).biddingStrategyType || "";
    if (!["MANUAL_CPC", "ENHANCED_CPC"].includes(bidding)) return { error: "이 캠페인은 구글 자동 입찰이라 키워드 입찰가를 바꿔도 쓰이지 않습니다." };
    return { value: micros(k.cpcBidMicros) || micros(k.effectiveCpcBidMicros), info: { own: !!micros(k.cpcBidMicros) } };
  }
  if (op === "ad_pause") {
    const rows = await gaql(env, cid, `SELECT ad_group_ad.ad.id, ad_group_ad.status, campaign.id FROM ad_group_ad
      WHERE ad_group.id = ${t.adgroupId} AND ad_group_ad.status != 'REMOVED'`, opts);
    const me = rows.find((r) => str(((r.adGroupAd || {}).ad || {}).id) === str(t.adId));
    if (!me) return { error: "구글에서 이 광고를 찾지 못했습니다. 지워졌을 수 있습니다." };
    if (str((me.campaign || {}).id) !== str(t.campaignId)) return { error: "광고가 다른 캠페인에 있습니다. 리포트가 오래됐을 수 있습니다." };
    const status = (me.adGroupAd || {}).status || "";
    const others = rows.filter((r) => r !== me && (r.adGroupAd || {}).status === "ENABLED").length;
    // 광고그룹의 마지막 켜진 광고를 끄면 그 광고그룹 전체가 멈춤. 그건 하지 않음
    if (status === "ENABLED" && !others) return { error: "이 광고그룹에 켜진 광고가 이것 하나뿐이라 끄지 않습니다." };
    return { value: status, info: { others } };
  }
  if (op === "budget_up" || op === "budget_down") {
    const rows = await gaql(env, cid, `SELECT campaign.status, campaign.campaign_budget, campaign_budget.amount_micros,
      campaign_budget.explicitly_shared FROM campaign WHERE campaign.id = ${t.campaignId}`, opts);
    const r = rows[0];
    if (!r) return { error: "구글에서 이 캠페인을 찾지 못했습니다." };
    const b = r.campaignBudget || {};
    if (b.explicitlyShared) return { error: "여러 캠페인이 함께 쓰는 공유 예산이라 여기서 바꾸지 않습니다. 구글 광고 화면에서 바꿔 주세요." };
    return { value: micros(b.amountMicros), info: { budget: (r.campaign || {}).campaignBudget || "" } };
  }
  if (op === "troas_up" || op === "troas_down") {
    const rows = await gaql(env, cid, `SELECT campaign.status, campaign.bidding_strategy_type, campaign.bidding_strategy,
      campaign.maximize_conversion_value.target_roas, campaign.target_roas.target_roas FROM campaign WHERE campaign.id = ${t.campaignId}`, opts);
    const r = rows[0];
    if (!r) return { error: "구글에서 이 캠페인을 찾지 못했습니다." };
    const c = r.campaign || {};
    if (c.biddingStrategy) return { error: "여러 캠페인이 함께 쓰는 입찰 전략(포트폴리오)이라 여기서 바꾸지 않습니다." };
    const type = c.biddingStrategyType || "";
    const v = type === "TARGET_ROAS" ? Number((c.targetRoas || {}).targetRoas) : Number((c.maximizeConversionValue || {}).targetRoas);
    if (!(v > 0)) return { error: "이 캠페인에는 목표 광고 수익률이 설정돼 있지 않습니다." };
    return { value: v, info: { type } };
  }
  if (op === "negative" || op === "negative_word") {
    const rows = await gaql(env, cid, `SELECT campaign_criterion.resource_name, campaign_criterion.keyword.text,
      campaign_criterion.keyword.match_type FROM campaign_criterion
      WHERE campaign.id = ${t.campaignId} AND campaign_criterion.negative = TRUE AND campaign_criterion.type = 'KEYWORD'`, opts);
    const norm = (s) => str(s).toLowerCase().replace(/\s+/g, " ");
    const dup = rows.find((r) => { const k = (r.campaignCriterion || {}).keyword || {}; return norm(k.text) === norm(t.text)
      && (op === "negative" ? (k.matchType || "") === "EXACT" : ["PHRASE", "BROAD"].includes(k.matchType || "")); });
    if (dup) return { error: op === "negative" ? "이 검색어는 이미 제외 키워드로 등록돼 있습니다." : "이 단어는 이미 제외돼 있습니다." };
    return { value: "", info: {} };
  }
  if (op === "add_keyword") {
    const g = (await gaql(env, cid, `SELECT ad_group.id, ad_group.status, campaign.id FROM ad_group WHERE ad_group.id = ${t.adgroupId}`, opts))[0];
    if (!g || (g.adGroup || {}).status === "REMOVED") return { error: "구글에서 이 광고그룹을 찾지 못했습니다." };
    if (str((g.campaign || {}).id) !== str(t.campaignId)) return { error: "광고그룹이 다른 캠페인에 있습니다. 리포트가 오래됐을 수 있습니다." };
    const rows = await gaql(env, cid, `SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.negative
      FROM ad_group_criterion WHERE ad_group.id = ${t.adgroupId} AND ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.status != 'REMOVED'`, opts);
    const norm = (s) => str(s).toLowerCase().replace(/\s+/g, " ");
    const dup = rows.find((r) => { const c = r.adGroupCriterion || {}, k = c.keyword || {}; return norm(k.text) === norm(t.text) && (k.matchType || "") === "EXACT"; });
    if (dup) return { error: (dup.adGroupCriterion || {}).negative ? "이 광고그룹에서 이 말은 제외 키워드로 막혀 있습니다." : "이 키워드는 이미 등록돼 있습니다." };
    return { value: "", info: {} };
  }
  if (op === "add_ad") {
    const g = (await gaql(env, cid, `SELECT ad_group.id, ad_group.status, campaign.id FROM ad_group WHERE ad_group.id = ${t.adgroupId}`, opts))[0];
    if (!g || (g.adGroup || {}).status === "REMOVED") return { error: "구글에서 이 광고그룹을 찾지 못했습니다." };
    if (str((g.campaign || {}).id) !== str(t.campaignId)) return { error: "광고그룹이 다른 캠페인에 있습니다. 리포트가 오래됐을 수 있습니다." };
    const rows = await gaql(env, cid, `SELECT ad_group_ad.ad.id, ad_group_ad.ad.type FROM ad_group_ad
      WHERE ad_group.id = ${t.adgroupId} AND ad_group_ad.status = 'ENABLED'`, opts);
    const n = rows.filter((r) => ((r.adGroupAd || {}).ad || {}).type === "RESPONSIVE_SEARCH_AD").length;
    // 구글은 광고그룹 하나에 켜진 반응형 검색 광고를 3개까지만 받음
    if (n >= 3) return { error: "이 광고그룹에는 켜진 반응형 검색 광고가 이미 3개(구글 한도)라 더 넣지 않습니다. 약한 문구를 먼저 꺼 주세요." };
    return { value: n, info: {} };
  }
  if (op === "budget_move") {
    const rows = await gaql(env, cid, `SELECT campaign.id, campaign.status, campaign.campaign_budget, campaign_budget.amount_micros,
      campaign_budget.explicitly_shared FROM campaign WHERE campaign.id IN (${t.campaignId}, ${t.toCampaignId})`, opts);
    const of = (id) => rows.find((r) => str((r.campaign || {}).id) === str(id));
    const a = of(t.campaignId), b = of(t.toCampaignId);
    if (!a || !b) return { error: "구글에서 두 캠페인을 다 찾지 못했습니다." };
    if ((a.campaignBudget || {}).explicitlyShared || (b.campaignBudget || {}).explicitlyShared)
      return { error: "공유 예산을 쓰는 캠페인이 있어 여기서 옮기지 않습니다. 구글 광고 화면에서 바꿔 주세요." };
    const ra = (a.campaign || {}).campaignBudget, rb = (b.campaign || {}).campaignBudget;
    if (!ra || !rb || ra === rb) return { error: "두 캠페인이 같은 예산을 쓰고 있어 옮길 수 없습니다." };
    return { value: micros((a.campaignBudget || {}).amountMicros), info: { budget: ra, toBudget: rb, to: micros((b.campaignBudget || {}).amountMicros) } };
  }
  if (op === "device_down") {
    const c = (await gaql(env, cid, `SELECT campaign.bidding_strategy_type FROM campaign WHERE campaign.id = ${t.campaignId}`, opts))[0];
    if (!c) return { error: "구글에서 이 캠페인을 찾지 못했습니다." };
    if (!["MANUAL_CPC", "ENHANCED_CPC"].includes((c.campaign || {}).biddingStrategyType || ""))
      return { error: "구글 자동 입찰 캠페인은 기기 입찰 조정을 쓰지 않습니다." };
    const rows = await gaql(env, cid, `SELECT campaign_criterion.resource_name, campaign_criterion.device.type, campaign_criterion.bid_modifier
      FROM campaign_criterion WHERE campaign.id = ${t.campaignId} AND campaign_criterion.type = 'DEVICE'`, opts);
    const row = rows.find((r) => ((r.campaignCriterion || {}).device || {}).type === t.device);
    if (!row) return { value: 1, info: { mode: "create" } };
    const cc = row.campaignCriterion || {};
    // 0 은 '이 기기에 아예 안 내보냄'. 그건 여기서 다루지 않음
    if (cc.bidModifier !== undefined && Number(cc.bidModifier) === 0) return { error: "이 기기는 이미 광고를 내보내지 않게 막혀 있습니다." };
    return { value: Number(cc.bidModifier) > 0 ? Number(cc.bidModifier) : 1, info: { mode: "update", resource: cc.resourceName } };
  }
  if (op === "schedule_down") {
    const c = (await gaql(env, cid, `SELECT campaign.bidding_strategy_type FROM campaign WHERE campaign.id = ${t.campaignId}`, opts))[0];
    if (!c) return { error: "구글에서 이 캠페인을 찾지 못했습니다." };
    if (!["MANUAL_CPC", "ENHANCED_CPC"].includes((c.campaign || {}).biddingStrategyType || ""))
      return { error: "구글 자동 입찰 캠페인은 요일 입찰 조정을 쓰지 않습니다." };
    const rows = await gaql(env, cid, `SELECT campaign_criterion.resource_name, campaign_criterion.ad_schedule.day_of_week,
      campaign_criterion.ad_schedule.start_hour, campaign_criterion.ad_schedule.start_minute, campaign_criterion.ad_schedule.end_hour,
      campaign_criterion.ad_schedule.end_minute, campaign_criterion.bid_modifier
      FROM campaign_criterion WHERE campaign.id = ${t.campaignId} AND campaign_criterion.type = 'AD_SCHEDULE'`, opts);
    // 광고 일정이 하나도 없으면 '늘 노출'. 하나라도 만들면 그 시간에만 나가므로, 7일 모두 하루 종일로 만들고 그날만 낮춘다.
    if (!rows.length) return { value: 1, info: { mode: "create" } };
    const day = rows.find((r) => { const c2 = r.campaignCriterion || {}, a = c2.adSchedule || {};
      return a.dayOfWeek === t.day && Number(a.startHour || 0) === 0 && (a.startMinute || "ZERO") === "ZERO" && Number(a.endHour) === 24; });
    if (!day) return { error: "이 캠페인에는 시간대별 광고 일정이 이미 있어 여기서 바꾸지 않습니다. 구글 광고 화면에서 바꿔 주세요." };
    const cc = day.campaignCriterion || {};
    return { value: Number(cc.bidModifier) > 0 ? Number(cc.bidModifier) : 1, info: { mode: "update", resource: cc.resourceName } };
  }
  return { error: "알 수 없는 제안입니다." };
}

// 구글에 쓴다. 만든 것(제외 키워드)의 주소를 돌려준다.
export async function writeLive(env, cid, op, t, value, info = {}, opts = {}) {
  if (op === "bid_down" || op === "bid_up")
    return mutate(env, cid, "adGroupCriteria", [{ update: { resourceName: critRes(cid, t), cpcBidMicros: toMicros(value) }, updateMask: "cpc_bid_micros" }], opts);
  if (op === "ad_pause")
    return mutate(env, cid, "adGroupAds", [{ update: { resourceName: `customers/${digits(cid)}/adGroupAds/${t.adgroupId}~${t.adId}`, status: value }, updateMask: "status" }], opts);
  if (op === "pause")
    return mutate(env, cid, "adGroupCriteria", [{ update: { resourceName: critRes(cid, t), status: value }, updateMask: "status" }], opts);
  if (op === "budget_up" || op === "budget_down")
    return mutate(env, cid, "campaignBudgets", [{ update: { resourceName: info.budget, amountMicros: toMicros(value) }, updateMask: "amount_micros" }], opts);
  if (op === "troas_up" || op === "troas_down") {
    const tr = info.type === "TARGET_ROAS";
    const update = tr ? { resourceName: campRes(cid, t), targetRoas: { targetRoas: Number(value) } }
      : { resourceName: campRes(cid, t), maximizeConversionValue: { targetRoas: Number(value) } };
    return mutate(env, cid, "campaigns", [{ update, updateMask: tr ? "target_roas.target_roas" : "maximize_conversion_value.target_roas" }], opts);
  }
  if (op === "negative" || op === "negative_word")      // 단어 제외는 '구문 일치': 그 단어가 들어간 검색어 모두에 광고가 안 나감
    return mutate(env, cid, "campaignCriteria", [{ create: { campaign: campRes(cid, t), negative: true,
      keyword: { text: str(t.text), matchType: op === "negative" ? "EXACT" : "PHRASE" } } }], opts);
  if (op === "add_keyword")
    return mutate(env, cid, "adGroupCriteria", [{ create: { adGroup: `customers/${digits(cid)}/adGroups/${t.adgroupId}`, status: "ENABLED",
      keyword: { text: str(t.text), matchType: "EXACT" } } }], opts);
  if (op === "add_ad")
    return mutate(env, cid, "adGroupAds", [{ create: { adGroup: `customers/${digits(cid)}/adGroups/${t.adgroupId}`, status: "ENABLED",
      ad: { finalUrls: [str(t.finalUrl)], responsiveSearchAd: { headlines: t.headlines.map((x) => ({ text: str(x) })), descriptions: t.descriptions.map((x) => ({ text: str(x) })) } } } }], opts);
  if (op === "budget_move")       // 한 요청에 둘 다: 하나라도 실패하면 둘 다 안 바뀜 (구글 mutate 는 기본이 전부 아니면 없음)
    return mutate(env, cid, "campaignBudgets", [
      { update: { resourceName: info.budget, amountMicros: toMicros(value.from) }, updateMask: "amount_micros" },
      { update: { resourceName: info.toBudget, amountMicros: toMicros(value.to) }, updateMask: "amount_micros" }], opts);
  if (op === "device_down") {
    if (info.mode === "update")
      return mutate(env, cid, "campaignCriteria", [{ update: { resourceName: info.resource, bidModifier: Number(value) }, updateMask: "bid_modifier" }], opts);
    return mutate(env, cid, "campaignCriteria", [{ create: { campaign: campRes(cid, t), device: { type: t.device }, bidModifier: Number(value) } }], opts);
  }
  if (op === "schedule_down") {
    if (info.mode === "update")
      return mutate(env, cid, "campaignCriteria", [{ update: { resourceName: info.resource, bidModifier: Number(value) }, updateMask: "bid_modifier" }], opts);
    return mutate(env, cid, "campaignCriteria", Object.keys(DAYS_KO).map((d) => ({ create: { campaign: campRes(cid, t),
      adSchedule: { dayOfWeek: d, startHour: 0, startMinute: "ZERO", endHour: 24, endMinute: "ZERO" }, ...(d === t.day ? { bidModifier: Number(value) } : {}) } })), opts);
  }
  throw new GoogleAdsError(400, "UNKNOWN_OP", "알 수 없는 제안입니다.");
}

// ---------- 바뀔 값 계산 (지금 값 기준으로 다시) ----------
const roundTo = (v, unit) => Math.round(v / unit) * unit;
export function proposeValue(op, live, suggested) {
  const notes = [];
  if (op === "pause" || op === "ad_pause") return live === "ENABLED" ? { after: "PAUSED" }
    : { error: live === "PAUSED" ? "이미 꺼져 있습니다." : op === "pause" ? "켜져 있는 키워드가 아닙니다." : "켜져 있는 광고가 아닙니다." };
  if (op === "negative" || op === "negative_word" || op === "add_keyword" || op === "add_ad") return { after: "" };
  if (op === "schedule_down" || op === "device_down") {
    if (!(live > 0)) return { error: "지금 입찰 비율을 읽지 못했습니다." };
    let t = Number(suggested) > 0 ? Number(suggested) : live * 0.8;
    if (t >= live) return { error: "이미 그만큼 낮춰져 있습니다." };
    if (t < live * (1 - MAX_CHANGE)) { t = live * (1 - MAX_CHANGE); notes.push("한 번에 30% 넘게는 낮추지 않아 줄였습니다"); }
    if (t < SCHEDULE_FLOOR) { t = SCHEDULE_FLOOR; notes.push("최저값"); }
    t = Math.round(t * 100) / 100;
    if (t >= live) return { error: "정한 한도 때문에 더 낮출 수 없습니다." };
    return { after: t, note: notes.join(" · ") };
  }
  const dir = /_up$/.test(op) ? 1 : -1;
  const isRoas = op.startsWith("troas");
  const unit = isRoas ? 0.01 : op.startsWith("budget") ? 100 : 10;
  const floor = isRoas ? 0.01 : op.startsWith("budget") ? BUDGET_FLOOR : BID_FLOOR;
  const limit = isRoas ? TROAS_MAX_CHANGE : MAX_CHANGE;
  if (!(live > 0)) return { error: "구글의 지금 값을 읽지 못했습니다." };
  let t = Number(suggested) > 0 ? Number(suggested) : live * (1 + dir * 0.2);
  if ((t - live) * dir <= 0) return { error: `제안 값(${show(isRoas ? "roas" : "won", t)})이 지금 값(${show(isRoas ? "roas" : "won", live)})과 방향이 맞지 않습니다. 그 사이 구글에서 바뀌었거나 리포트가 오래됐습니다.` };
  const lo = Math.ceil((live * (1 - limit)) / unit - 1e-9) * unit, hi = Math.floor((live * (1 + limit)) / unit + 1e-9) * unit;
  t = roundTo(t, unit);
  if (t > hi) { t = hi; notes.push(`한 번에 ${Math.round(limit * 100)}% 넘게는 바꾸지 않아 줄였습니다`); }
  if (t < lo) { t = lo; notes.push(`한 번에 ${Math.round(limit * 100)}% 넘게는 바꾸지 않아 줄였습니다`); }
  if (t < floor) { t = floor; notes.push("최저값"); }
  t = isRoas ? Math.round(t * 100) / 100 : Math.round(t);
  if (t === live || (t - live) * dir <= 0) return { error: "정한 한도 때문에 이 방향으로는 더 바꿀 수 없습니다." };
  return { after: t, note: notes.join(" · ") };
}

// 예산 옮기기: 옮길 돈 = 제안한 돈, 단 주는 쪽 · 받는 쪽 지금 예산의 30% 까지, 주는 쪽은 최저 예산 아래로 안 내림
export function moveValue(from, to, suggested) {
  if (!(from > 0) || !(to > 0)) return { error: "구글의 지금 예산을 읽지 못했습니다." };
  const notes = [];
  let amt = Number(suggested) > 0 ? Number(suggested) : from * 0.2;
  const cap = Math.min(from * MOVE_MAX_SHARE, to * MOVE_MAX_SHARE, from - BUDGET_FLOOR);
  if (amt > cap) { amt = cap; notes.push("한 번에 30% 넘게는 옮기지 않아 줄였습니다"); }
  amt = Math.floor(amt / 100) * 100;
  if (amt < 100) return { error: "옮길 수 있는 예산이 없습니다 (주는 쪽 예산이 너무 작음)." };
  return { amount: amt, after: from - amt, toAfter: to + amt, note: notes.join(" · ") };
}

// ---------- 저장소 ----------
export const listAccounts = (db) => withPubs(db, "g", "customer_id", D.all(db, "SELECT * FROM gads_accounts ORDER BY managed DESC, name, customer_id"));
export const getAccount = (db, cid) => withPub(db, "g", "customer_id", D.first(db, "SELECT * FROM gads_accounts WHERE customer_id=?", digits(cid)));
export async function getReport(db, cid) {
  const r = await D.first(db, "SELECT json, updated_at FROM gads_reports WHERE customer_id=?", digits(cid));
  if (!r) return null;
  try { return JSON.parse(r.json); } catch { return null; }
}
export const listActions = (db, cid) => D.all(db, "SELECT * FROM gads_actions WHERE customer_id=? ORDER BY id DESC LIMIT 200", digits(cid));

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const on = (v) => ["1", "on", "true", true].includes(v);
const emailOk = (v) => /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,24}$/i.test(str(v));
// 상품별 마진: '텀블러=40, 머그컵=20' → [{match, margin}]. 그 말이 든 캠페인 · 키워드 · 검색어 · 상품은 그 마진으로 계산
export function parseMarginRules(v) {
  const out = [];
  for (const part of str(v).split(/[,\n]/)) {
    const m = part.trim().match(/^(.{1,30}?)\s*[=:]\s*(\d{1,3}(?:\.\d)?)\s*%?$/);
    if (!m) continue;
    const margin = Number(m[2]);
    if (margin >= 1 && margin <= 100 && out.length < 30) out.push({ match: m[1].trim(), margin });
  }
  return out;
}
// 처음 세팅안 요청: 업종 · 지역 · 홈페이지 · 하루 예산. 업종이 바뀌면 요청 시각(at)을 새로 찍어 자동 실행이 며칠간 세팅안을 만든다
export function parseSetupBrief(v) {
  let o = {};
  try { o = typeof v === "string" ? (v ? JSON.parse(v) : {}) : (v || {}); } catch { o = {}; }
  if (!o || typeof o !== "object" || !str(o.business)) return null;
  const url = str(o.url);
  return { business: cap(str(o.business), 40), region: cap(str(o.region), 40),
    url: /^https?:\/\/[^\s<>"']{3,300}$/i.test(url) ? url : "", budget: Math.round(clamp(o.budget, 0, 1e8, 0) / 1000) * 1000, at: str(o.at).slice(0, 25) };
}
function setupFromForm(get, prev) {
  if (get("setup_business") == null) return str(prev.setup_brief);
  const old = parseSetupBrief(prev.setup_brief);
  const b = parseSetupBrief({ business: get("setup_business"), region: get("setup_region"), url: get("setup_url"), budget: get("setup_budget") });
  if (!b) return "";
  const same = old && old.business === b.business && old.region === b.region && old.url === b.url && old.budget === b.budget;
  return JSON.stringify({ ...b, at: same ? old.at : new Date().toISOString() });
}
const marginText = (rules) => rules.map((r) => `${r.match}=${r.margin}`).join(", ");
export function normalizeAccount(get, prev = {}) {
  return {
    name: cap(str(get("name")), 100) || prev.name || "",
    margin: str(get("margin")) !== "" ? Math.round(clamp(get("margin"), 1, 100, prev.margin ?? 25) * 10) / 10 : get("margin") == null ? prev.margin ?? 25 : 25,
    marginConfirmed: get("margin") == null ? Number(prev.margin_confirmed) === 1 : str(get("margin")) !== "",      // 빈칸 = 모름
    organic: Math.round(clamp(get("organic"), 0, 90, prev.organic ?? 0) * 10) / 10,
    minClicks: Math.round(clamp(get("min_clicks"), 1, 100000, prev.min_clicks ?? 30)),
    vat: on(get("vat")),
    refundRate: Math.round(clamp(get("refund_rate"), 0, 80, prev.refund_rate ?? 0) * 10) / 10,
    convBasis: get("conv_basis") === "all" ? "all" : "purchase",
    brandTerms: cap(str(get("brand_terms")).replace(/\s*,\s*/g, ", "), 300),
    maxDailyCost: Math.round(clamp(get("max_daily_cost"), 0, 1e9, prev.max_daily_cost ?? 0) / 1000) * 1000,
    managed: get("managed") == null ? (prev.managed ?? 1) !== 0 : on(get("managed")),
    memo: cap(str(get("memo")), 500),
    marginRules: get("margin_rules") == null ? str(prev.margin_rules) : cap(marginText(parseMarginRules(get("margin_rules"))), 600),
    autoApply: get("_auto_form") == null ? (prev.auto_apply ?? 0) === 1 : on(get("auto_apply")),
    reportEmail: get("report_email") == null ? str(prev.report_email) : emailOk(get("report_email")) ? str(get("report_email")).trim().toLowerCase() : "",
    setupBrief: setupFromForm(get, prev),
  };
}
export async function saveAccount(db, cid, s) {
  const id = digits(cid);
  await D.run(db, `INSERT INTO gads_accounts (customer_id, name, margin, organic, min_clicks, vat, refund_rate, conv_basis, brand_terms, max_daily_cost, managed, memo, report_email, margin_rules, auto_apply, setup_brief, margin_confirmed, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(customer_id) DO UPDATE SET name=excluded.name, margin=excluded.margin, organic=excluded.organic, min_clicks=excluded.min_clicks,
      vat=excluded.vat, refund_rate=excluded.refund_rate, conv_basis=excluded.conv_basis, brand_terms=excluded.brand_terms,
      max_daily_cost=excluded.max_daily_cost, managed=excluded.managed, memo=excluded.memo, report_email=excluded.report_email,
      margin_rules=excluded.margin_rules, auto_apply=excluded.auto_apply, setup_brief=excluded.setup_brief, margin_confirmed=excluded.margin_confirmed, updated_at=datetime('now')`,
  id, s.name, s.margin, s.organic, s.minClicks, s.vat ? 1 : 0, s.refundRate, s.convBasis, s.brandTerms, s.maxDailyCost, s.managed ? 1 : 0, s.memo, s.reportEmail || "",
  s.marginRules || "", s.autoApply ? 1 : 0, s.setupBrief || "", s.marginConfirmed ? 1 : 0);
}
export async function deleteAccount(db, cid) {
  const id = digits(cid);
  await D.run(db, "DELETE FROM gads_reports WHERE customer_id=?", id);
  await D.run(db, "DELETE FROM gads_monthly WHERE customer_id=?", id);
  await D.run(db, "DELETE FROM gads_accounts WHERE customer_id=?", id);
}
// 자동 실행이 분석에 쓰는 설정 (naverads Settings.from_dict 와 같은 이름)
export function settingsOut(a) {
  return { margin: Number(a.margin), marginConfirmed: Number(a.margin_confirmed) === 1, organic: Number(a.organic), minClicks: Number(a.min_clicks), vat: !!a.vat,
    refundRate: Number(a.refund_rate) || 0, convBasis: a.conv_basis || "purchase",
    brandTerms: str(a.brand_terms) ? str(a.brand_terms).split(/\s*,\s*/).filter(Boolean) : [],
    marginRules: parseMarginRules(a.margin_rules), setup: parseSetupBrief(a.setup_brief) };
}

// 리포트 검사: 자동 실행이 보낸 것만 받는다(모양 · 크기)
export function checkReport(v) {
  if (!v || typeof v !== "object" || v.channel !== "google") return { error: "구글 리포트가 아닙니다." };
  if (!Array.isArray(v.proposals) || !v.totals || !v.period) return { error: "리포트 모양이 맞지 않습니다." };
  for (const p of v.proposals) {
    if (!p || !Object.prototype.hasOwnProperty.call(OPS, p.op) || !str(p.id) || str(p.id).length > 200) return { error: "제안 모양이 맞지 않습니다." };
    const bad = checkTarget(p.op, p.target);
    if (bad) return { error: bad };
  }
  return { value: v };
}
export async function saveReport(db, cid, report, text) {
  if (dropHoles(report)) text = "";
  await D.run(db, `INSERT INTO gads_reports (customer_id, json, updated_at) VALUES (?,?,datetime('now'))
    ON CONFLICT(customer_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, digits(cid), text || JSON.stringify(report));
}

// ---------- 적용 ----------
const itemKey = (op, t) => op === "budget_move" ? `budget:${t.campaignId}|budget:${t.toCampaignId}`
  : op.startsWith("troas") ? `troas:${t.campaignId}` : op.startsWith("budget") ? `budget:${t.campaignId}`
  : op === "ad_pause" ? `ad:${t.adgroupId}~${t.adId}`
  : op === "negative" ? `neg:${t.campaignId}|${str(t.text).toLowerCase()}`
  : op === "negative_word" ? `negw:${t.campaignId}|${str(t.text).toLowerCase()}`
  : op === "add_keyword" ? `addkw:${t.adgroupId}|${str(t.text).toLowerCase()}`
  : op === "add_ad" ? `addad:${t.adgroupId}`
  : op === "schedule_down" ? `sched:${t.campaignId}:${t.day}`
  : op === "device_down" ? `dev:${t.campaignId}:${t.device}` : `kw:${t.adgroupId}~${t.criterionId}`;

// 예산 옮기기 기록은 'budget:A|budget:B' 하나라, 두 캠페인 어느 쪽으로 찾아도 걸리게 한다
async function recentlyChanged(db, cid, key, op) {
  const days = op.startsWith("troas") || op === "schedule_down" || op === "device_down" ? TROAS_GAP_DAYS : APPLY_GAP_DAYS;
  const since = new Date(Date.now() - days * DAY).toISOString();
  for (const k of key.split("|").filter((x) => x.startsWith("budget:"))) {
    if (await D.first(db, `SELECT id FROM gads_actions WHERE customer_id=? AND (item_key=? OR item_key LIKE ? OR item_key LIKE ?)
      AND status IN ('applied','undone') AND done_at > ?`, digits(cid), k, `${k}|%`, `%|${k}`, since)) return true;
  }
  return !!(await D.first(db, "SELECT id FROM gads_actions WHERE customer_id=? AND item_key=? AND status IN ('applied','undone') AND done_at > ?",
    digits(cid), key, since));
}

const expectedOf = (live, after) => `${live}>${after}`;

// preview=true 면 구글에서 지금 값만 읽어 '전 → 후' 를 돌려준다(바꾸지 않음).
// 실제 적용 때는 화면이 본 값(expected)과 다시 계산한 값이 같아야 한다, 그 사이 구글 값이 바뀌었으면 멈춘다.
export async function applyProposal(env, db, account, { proposalId, expected, preview }, report, opts = {}) {
  if (!account) return { error: "없는 계정입니다." };
  if (!report) return { error: "최신 리포트가 없어 적용할 수 없습니다." };
  const cid = account.customer_id;
  const p = (Array.isArray(report.proposals) ? report.proposals : []).find((x) => x && x.id === proposalId);
  if (!p) return { error: "이 제안이 최신 리포트에 없습니다. 화면을 새로 고쳐 주세요." };
  const bad = checkTarget(p.op, p.target);
  if (bad) return { error: bad };
  const unit = UNIT[p.op];
  const demo = !!(report.account && report.account.demo);
  // 가상 리포트: 구글을 부르지 않고 리포트 값으로 미리보기만 (승인 화면 연습용)
  if (demo) {
    if (!preview) return { error: "가상(연습용) 리포트라 실제 광고에 반영하지 않습니다. 미리보기만 됩니다." };
    return { ok: true, preview: true, demo: true, op: p.op, label: OPS[p.op], before: show(unit, p.before), after: show(unit, p.after),
      expected: String(p.after), note: "가상 데이터: 구글을 부르지 않고 리포트 값으로 보여 줍니다" };
  }
  if (!googleAdsReady(env)) return { error: `구글 광고 열쇠가 없습니다 (${missingKeys(env).join(", ")}). 운영사 콘솔의 키와 연결에 넣어 주세요.` };
  const key = itemKey(p.op, p.target);
  if (await recentlyChanged(db, cid, key, p.op))
    return { error: p.op.startsWith("troas") ? "목표 광고 수익률은 14일에 한 번만 바꿉니다 (구글이 다시 배우는 기간)." : "이 대상은 최근 7일 안에 이미 바꿨습니다. 효과가 데이터에 쌓인 뒤 다시 해 주세요." };
  const genAt = Date.parse(report.generatedAt || "");
  if (!preview && (!Number.isFinite(genAt) || Date.now() - genAt > REPORT_MAX_AGE_DAYS * DAY))
    return { error: `리포트가 ${REPORT_MAX_AGE_DAYS}일보다 오래돼 적용하지 않습니다. 새 리포트가 온 뒤 다시 해 주세요.` };

  let live;
  try { live = await readLive(env, cid, p.op, p.target, opts); } catch (e) { return { error: `구글에서 지금 값을 읽지 못했습니다: ${hintOf(e)}` }; }
  if (live.error) return { error: live.error };
  const move = p.op === "budget_move";
  const pv = move ? moveValue(live.value, live.info.to, Number(p.moveAmount) || (Number(p.before) - Number(p.after)))
    : proposeValue(p.op, live.value, p.after);
  if (pv.error) return { error: pv.error };
  const textOp = p.op === "negative" || p.op === "negative_word" || p.op === "add_keyword" || p.op === "add_ad";
  const after = p.op === "add_ad" ? `[${p.target.headlines.map(str).join(" / ")}]` : textOp ? `[${str(p.target.text)}]` : pv.after;
  // 하루 광고비 상한: 예산을 올리면 (최근 하루 평균 광고비 + 올린 만큼)이 상한을 넘지 않게
  if (p.op === "budget_up" && Number(account.max_daily_cost) > 0) {
    const days = Number(report.period && report.period.days) || 28;
    const perDay = (Number(report.totals && report.totals.cost) || 0) / days;
    if (perDay + (pv.after - live.value) > Number(account.max_daily_cost))
      return { error: `이 계정의 하루 광고비 상한(${show("won", account.max_daily_cost)})을 넘게 됩니다. 상한을 고객과 다시 정한 뒤 해 주세요.` };
  }
  const notes = [pv.note || ""];
  if (p.op === "schedule_down" && live.info.mode === "create") notes.push("광고 일정이 없던 캠페인이라 7일 모두 하루 종일로 만들고 그날만 낮춥니다 (노출 시간은 그대로)");
  if (p.op === "add_keyword") notes.push("입찰가는 광고그룹 기본값을 씁니다");
  if (p.op === "add_ad") notes.push(`설명: ${p.target.descriptions.map(str).join(" / ")} · 연결 페이지 ${str(p.target.finalUrl)} · 기존 문구와 함께 돌고, 구글 검수 뒤 나갑니다`);
  const out = { ok: true, op: p.op, label: OPS[p.op],
    before: p.op === "add_ad" ? `켜진 문구 ${live.value}개` : textOp ? "없음" : move ? `주는 쪽 ${show("won", live.value)} · 받는 쪽 ${show("won", live.info.to)}` : show(unit, live.value),
    after: p.op === "add_ad" ? `새 문구 추가: 제목 ${p.target.headlines.length}개 ${after}` : p.op === "negative" ? `${after} 정확히 일치 제외` : p.op === "negative_word" ? `"${str(p.target.text)}" 이 들어간 검색어 모두 제외` : p.op === "add_keyword" ? `${after} 정확히 일치 등록`
      : move ? `주는 쪽 ${show("won", pv.after)} · 받는 쪽 ${show("won", pv.toAfter)} (${show("won", pv.amount)} 옮김)` : show(unit, after),
    expected: move ? expectedOf(`${live.value},${live.info.to}`, pv.amount) : expectedOf(live.value, after), note: notes.filter(Boolean).join(" · ") };
  if (preview) return { ...out, preview: true };
  // 화면이 본 '지금 값 → 바뀔 값' 이 둘 다 같아야 (그 사이 구글에서 지금 값만 바뀌어도 멈춤)
  if (String(expected ?? "") !== out.expected) return { error: "그 사이 구글의 값이 바뀌었습니다. 다시 미리보기를 눌러 확인해 주세요." };

  // 같은 대상을 두 창에서 동시에 누르면 둘 다 7일 잠금을 통과하므로, 구글을 부르기 전에 잠금을 먼저 잡는다 (2분이면 저절로 풀림)
  const lockKey = cap(`gadslock:${cid}:${key}`, 120);
  const staleBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const lk = await D.first(db, `INSERT INTO ads_limits (k, day, n) VALUES (?,?,1)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ads_limits.day > ? THEN ads_limits.n + 1 ELSE 1 END,
      day = CASE WHEN ads_limits.day > ? THEN ads_limits.day ELSE excluded.day END
    RETURNING n`, lockKey, new Date().toISOString(), staleBefore, staleBefore);
  if (!lk || Number(lk.n) > 1) return { error: "같은 대상을 지금 적용하고 있습니다. 잠시 뒤 결과를 확인해 주세요." };
  try {
    if (await recentlyChanged(db, cid, key, p.op)) return { error: "이 대상은 최근에 이미 바꿨습니다." };
    let res;
    try {
      res = await writeLive(env, cid, p.op, p.target, textOp ? null : move ? { from: pv.after, to: pv.toAfter } : after, live.info, opts);
    } catch (e) { return { error: `구글이 바꾸기를 거절했습니다: ${hintOf(e)}` }; }
    const made = ((res && res.results) || []).map((r) => (r || {}).resourceName || "").filter(Boolean);
    // 요일 일정을 새로 만들었으면 7개 모두 기억해 되돌릴 때 다 지움. 고친 경우는 그 하나.
    const resource = p.op === "schedule_down" ? (live.info.mode === "create" ? JSON.stringify(made) : str(live.info.resource))
      : p.op === "device_down" ? (live.info.mode === "create" ? made[0] || "" : str(live.info.resource)) : made[0] || "";
    const extra = move ? { budget: live.info.budget, toBudget: live.info.toBudget, toBefore: live.info.to, toAfter: pv.toAfter }
      : p.op === "schedule_down" || p.op === "device_down" ? { mode: live.info.mode }
      : { ...(live.info && live.info.budget ? { budget: live.info.budget } : {}), ...(live.info && live.info.type ? { type: live.info.type } : {}) };
    await D.run(db, `INSERT INTO gads_actions (customer_id, proposal_id, item_key, op, name, target, before_v, after_v, resource, status, by_name, done_at)
      VALUES (?,?,?,?,?,?,?,?,?,'applied',?,?)`, digits(cid), cap(p.id, 200), key, p.op, cap(str(p.name), 200),
    JSON.stringify({ ...p.target, ...extra }),
    String(textOp ? "" : live.value), String(after), resource, cap(str(opts.by), 60), new Date().toISOString());
    await D.run(db, "DELETE FROM settings WHERE key='ads_todo_cache'").catch(() => {});   // 운영사 첫 화면 '할 일' 숫자를 다시 세게
    return { ...out, applied: true };
  } finally {
    await D.run(db, "DELETE FROM ads_limits WHERE k=?", lockKey).catch(() => {});
  }
}

// 되돌리기: 구글 값이 우리가 바꾼 값 그대로일 때만 원래대로 (그 사이 사람이 바꿨으면 덮어쓰지 않음)
export async function undoAction(env, db, account, actionId, opts = {}) {
  if (!account) return { error: "없는 계정입니다." };
  const a = await D.first(db, "SELECT * FROM gads_actions WHERE id=? AND customer_id=?", Number(actionId) || 0, account.customer_id);
  if (!a) return { error: "기록을 찾지 못했습니다." };
  if (a.status !== "applied") return { error: "이미 되돌렸거나 반영되지 않은 기록입니다." };
  if (Date.now() - Date.parse(a.done_at) > UNDO_DAYS * DAY) return { error: `${UNDO_DAYS}일이 지난 변경은 되돌리지 않습니다. 구글 광고 화면에서 직접 바꿔 주세요.` };
  if (!googleAdsReady(env)) return { error: "구글 광고 열쇠가 없습니다." };
  let t;
  try { t = JSON.parse(a.target || "{}"); } catch { t = {}; }
  const cid = account.customer_id;
  try {
    if (a.op === "setup") {
      if (!/^customers\/\d+\/campaigns\/\d+$/.test(a.resource)) return { error: "만든 캠페인의 주소가 없어 되돌릴 수 없습니다." };
      await mutate(env, cid, "campaigns", [{ remove: a.resource }], opts);       // 광고그룹 · 키워드 · 광고도 함께 지워짐
      if (/^customers\/\d+\/campaignBudgets\/\d+$/.test(str(t.budget))) await mutate(env, cid, "campaignBudgets", [{ remove: t.budget }], opts).catch(() => null);
    } else if (a.op === "negative" || a.op === "negative_word") {
      if (!/^customers\/\d+\/campaignCriteria\/\d+~\d+$/.test(a.resource)) return { error: "만든 제외 키워드의 주소가 없어 되돌릴 수 없습니다." };
      await mutate(env, cid, "campaignCriteria", [{ remove: a.resource }], opts);
    } else if (a.op === "add_keyword") {
      if (!/^customers\/\d+\/adGroupCriteria\/\d+~\d+$/.test(a.resource)) return { error: "만든 키워드의 주소가 없어 되돌릴 수 없습니다." };
      await mutate(env, cid, "adGroupCriteria", [{ remove: a.resource }], opts);
    } else if (a.op === "add_ad") {
      if (!/^customers\/\d+\/adGroupAds\/\d+~\d+$/.test(a.resource)) return { error: "만든 광고의 주소가 없어 되돌릴 수 없습니다." };
      await mutate(env, cid, "adGroupAds", [{ remove: a.resource }], opts);
    } else if (a.op === "budget_move") {
      const live = await readLive(env, cid, a.op, t, opts);
      if (live.error) return { error: live.error };
      if (Math.abs(live.value - Number(a.after_v)) >= 1 || Math.abs(live.info.to - Number(t.toAfter)) >= 1)
        return { error: `그 사이 구글에서 예산이 바뀌었습니다 (지금 주는 쪽 ${show("won", live.value)} · 받는 쪽 ${show("won", live.info.to)}). 덮어쓰지 않으니 구글 광고 화면에서 확인해 주세요.` };
      await writeLive(env, cid, a.op, t, { from: Number(a.before_v), to: Number(t.toBefore) }, live.info, opts);
    } else if (a.op === "device_down") {
      const live = await readLive(env, cid, a.op, t, opts);
      if (live.error) return { error: live.error };
      if (live.info.mode !== "update" || Math.abs(live.value - Number(a.after_v)) >= 0.005)
        return { error: "그 사이 구글에서 기기 입찰이 바뀌었습니다. 덮어쓰지 않으니 구글 광고 화면에서 확인해 주세요." };
      if (t.mode === "create") {
        if (!/^customers\/\d+\/campaignCriteria\/\d+~\d+$/.test(a.resource)) return { error: "만든 기기 조정의 주소가 없어 되돌릴 수 없습니다." };
        await mutate(env, cid, "campaignCriteria", [{ remove: a.resource }], opts);
      } else {
        await writeLive(env, cid, a.op, t, Number(a.before_v), live.info, opts);
      }
    } else if (a.op === "schedule_down") {
      const live = await readLive(env, cid, a.op, t, opts);
      if (live.error) return { error: live.error };
      if (live.info.mode !== "update" || Math.abs(live.value - Number(a.after_v)) >= 0.005)
        return { error: `그 사이 구글에서 요일 입찰이 바뀌었습니다. 덮어쓰지 않으니 구글 광고 화면에서 확인해 주세요.` };
      if (t.mode === "create") {
        let made = [];
        try { made = JSON.parse(a.resource || "[]"); } catch { made = []; }
        if (!Array.isArray(made) || !made.length || !made.every((r) => /^customers\/\d+\/campaignCriteria\/\d+~\d+$/.test(String(r))))
          return { error: "만든 광고 일정의 주소가 없어 되돌릴 수 없습니다." };
        await mutate(env, cid, "campaignCriteria", made.map((r) => ({ remove: r })), opts);     // 일정이 없던 처음 상태로
      } else {
        await writeLive(env, cid, a.op, t, Number(a.before_v), live.info, opts);
      }
    } else {
      const live = await readLive(env, cid, a.op, t, opts);
      if (live.error) return { error: live.error };
      const same = a.op === "pause" || a.op === "ad_pause" ? live.value === a.after_v : Math.abs(Number(live.value) - Number(a.after_v)) < (a.op.startsWith("troas") ? 0.005 : 1);
      if (!same) return { error: `그 사이 구글에서 값이 바뀌었습니다 (지금 ${show(UNIT[a.op], live.value)}). 덮어쓰지 않으니 구글 광고 화면에서 확인해 주세요.` };
      const back = a.op === "pause" || a.op === "ad_pause" ? "ENABLED" : Number(a.before_v);
      await writeLive(env, cid, a.op, t, back, { budget: (live.info && live.info.budget) || t.budget, type: (live.info && live.info.type) || t.type }, opts);
    }
  } catch (e) { return { error: `구글이 되돌리기를 거절했습니다: ${hintOf(e)}` }; }
  await D.run(db, "UPDATE gads_actions SET status='undone', undone_at=? WHERE id=?", new Date().toISOString(), a.id);
  return { ok: true };
}

// 이미 반영한 제안은 화면에서 '반영됨'으로 (같은 리포트를 다시 열어도 또 누르지 않게)
export async function appliedProposalIds(db, cid, sinceIso) {
  const rows = await D.all(db, "SELECT proposal_id, status, id FROM gads_actions WHERE customer_id=? AND done_at > ?", digits(cid), sinceIso || "");
  return new Map(rows.map((r) => [r.proposal_id, r]));
}

// ---------- 자동 실행 연동 API (연동 키로만, ads.js handleApi 가 넘겨줌) ----------
// ---------- 위험 낮은 제안 자동 적용 (계정마다 켜야 동작, 기본 꺼짐) ----------
// 대상: 자동 실행이 'auto' 로 표시한 제외 키워드(구매 0건 · 구매 1건 비용의 1.5배 넘게 쓴 검색어 정확히 일치)만.
// 하루 최대 AUTO_MAX_PER_DAY 건, 사람이 누르는 것과 똑같이 미리보기 → 확인 → 적용, 기록에 '자동 적용'으로 남아 되돌릴 수 있다.
export const AUTO_OPS = ["negative"];
export const AUTO_MAX_PER_DAY = 5;
export const AUTO_BY = "자동 적용";
export async function autoApply(env, db, account, report, opts = {}) {
  const out = [];
  if (!account || Number(account.auto_apply) !== 1 || !report || (report.account && report.account.demo) || !googleAdsReady(env)) return out;
  const { holidayRest } = await import("./ads.js");
  if (holidayRest(env, opts.today).stop) return out;      // 설 · 추석 앞뒤는 쉼 (네이버 · 메타와 같음). 제안은 그대로 보여 사람이 누를 수 있음
  const since = new Date(Date.now() - DAY).toISOString();
  const done = await D.first(db, "SELECT COUNT(*) AS n FROM gads_actions WHERE customer_id=? AND by_name=? AND done_at > ?", account.customer_id, AUTO_BY, since);
  let left = AUTO_MAX_PER_DAY - Number((done && done.n) || 0);
  for (const p of Array.isArray(report.proposals) ? report.proposals : []) {
    if (left <= 0) break;
    if (!p || !AUTO_OPS.includes(p.op) || p.auto !== true) continue;
    const o = { ...opts, by: AUTO_BY };
    const pv = await applyProposal(env, db, account, { proposalId: p.id, preview: true }, report, o);
    if (!pv.ok) { out.push({ id: p.id, error: pv.error }); continue; }
    const r = await applyProposal(env, db, account, { proposalId: p.id, expected: pv.expected }, report, o);
    out.push(r.applied ? { id: p.id, name: p.name, applied: true } : { id: p.id, error: r.error });
    if (r.applied) left--;
  }
  const n = out.filter((x) => x.applied).length;
  if (n) await D.logAudit(db, { associationId: null, userId: null, actorName: AUTO_BY, action: "gads.auto",
    detail: `${account.customer_id}: 제외 키워드 ${n}건 자동 적용` }).catch(() => {});
  return out;
}

// ---------- 월간 보고서 (계정 · 달마다 한 벌, 메타와 같은 방식) ----------
export const validMonth = (ym) => /^20\d\d-(0[1-9]|1[0-2])$/.test(str(ym));
export async function getMonth(db, cid, ym) {
  const r = await D.first(db, "SELECT json FROM gads_monthly WHERE customer_id=? AND month=?", digits(cid), str(ym));
  try { return r ? JSON.parse(r.json) : null; } catch { return null; }
}
export const listMonths = async (db, cid) =>
  (await D.all(db, "SELECT month FROM gads_monthly WHERE customer_id=? ORDER BY month DESC LIMIT 36", digits(cid))).map((r) => r.month);
export const saveMonth = (db, cid, ym, m) => D.run(db, `INSERT INTO gads_monthly (customer_id, month, json, updated_at) VALUES (?,?,?,datetime('now'))
    ON CONFLICT(customer_id, month) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, digits(cid), ym, JSON.stringify(m));
// 그 달(한국 시각)에 바꾸고 되돌리지 않은 것
export const monthActions = (db, cid, ym) => D.all(db, `SELECT * FROM gads_actions WHERE customer_id=? AND status='applied' AND strftime('%Y-%m', done_at, '+9 hours')=?
    ORDER BY done_at LIMIT 100`, digits(cid), ym);

export async function handleGadsApi({ env, db, path, method, request, readJson, jres }) {
  if (path === "/ads/api/gads/accounts") {
    if (method !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const rows = await listAccounts(db);
    const at = new Map((await D.all(db, "SELECT customer_id, updated_at FROM gads_reports")).map((r) => [r.customer_id, r.updated_at]));   // 예비 실행이 오늘 끝난 계정을 건너뛰게
    // 지난달 보고서가 이미 있는지. 그 뒤에 계정 설정(마진율 등)을 고쳤으면 없는 것으로 알려 새 설정으로 다시 만들게
    const made = await D.all(db, `SELECT m.customer_id, MAX(m.month) AS m, m.json FROM gads_monthly m JOIN gads_accounts a ON a.customer_id=m.customer_id
      WHERE m.updated_at >= a.updated_at GROUP BY m.customer_id`);
    const month = new Map(made.map((r) => [r.customer_id, r.m]));
    // 8일에 숫자를 다시 맞출 때 이미 드린 '다음 달 할 일'을 그대로 두게 함께 알림 (MAX 와 같은 줄의 json)
    const next = new Map(made.map((r) => { try { return [r.customer_id, JSON.parse(r.json).next]; } catch { return [r.customer_id, []]; } }));
    // 연결 초대를 보냈지만 광고주가 아직 수락하지 않은 계정은 분석에서 뺀다 (구글이 권한 없음으로 거절해 매일 실패로 보이지 않게)
    let links = null;
    try { const { withStoredKeys } = await import("./keys.js"); links = await clientLinks(await withStoredKeys(env, db, db)); } catch { links = null; }
    return jres({ accounts: rows.map((a) => ({ customerId: dashed(a.customer_id), name: a.name,
      managed: !!a.managed && !linkBlocked(links, a.customer_id), link: links ? (links.get(digits(a.customer_id)) || "NONE") : "", month: month.get(a.customer_id) || "", monthNext: next.get(a.customer_id) || [], reportAt: at.get(a.customer_id) || "", settings: settingsOut(a) })) });
  }
  if (path === "/ads/api/gads/credentials") {
    // 운영사 콘솔 '열쇠 칸'의 구글 열쇠, GitHub 에 또 넣지 않아도 되게. 꺼낼 때마다 기록을 남김 (값은 남기지 않음)
    if (method !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const { withStoredKeys } = await import("./keys.js");
    const k = await withStoredKeys(env, db, db);
    const out = {};
    for (const n of GOOGLE_KEY_NAMES) if (str(k[n])) out[n] = str(k[n]);
    await D.logAudit(db, { associationId: null, userId: null, actorName: "자동 실행(연동 키)", action: "gads.credentials",
      detail: `구글 열쇠 ${Object.keys(out).length}개 꺼냄` }).catch(() => {});
    return jres(out);
  }
  // 바꾼 기록 (적용 효과 계산용): 최근 60일에 반영하고 되돌리지 않은 것. 자동 실행이 바꾼 날 앞뒤 성과를 구글에서 비교한다
  const am = path.match(/^\/ads\/api\/gads\/actions\/(\d{10})$/);
  if (am) {
    if (method !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getAccount(db, am[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 구글 계정입니다." }, 404);
    const since = new Date(Date.now() - UNDO_DAYS * DAY).toISOString();
    const rows = await D.all(db, "SELECT * FROM gads_actions WHERE customer_id=? AND status='applied' AND op != 'setup' AND done_at > ? ORDER BY id DESC LIMIT 100", am[1], since);
    return jres({ actions: rows.map((x) => {
      let target = {};
      try { target = JSON.parse(x.target || "{}"); } catch { target = {}; }
      return { id: x.id, proposalId: x.proposal_id, op: x.op, label: OPS[x.op] || x.op, name: x.name, target, before: x.before_v, after: x.after_v, doneAt: x.done_at };
    }) });
  }
  const mm = path.match(/^\/ads\/api\/gads\/reports\/(\d{10})\/monthly\/([^/]+)$/);
  if (mm) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!validMonth(mm[2])) return jres({ error: "달은 YYYY-MM 형식이어야 합니다." }, 400);
    if (!(await getAccount(db, mm[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 구글 계정입니다." }, 404);
    const body = await readJson(request, REPORT_MAX_BYTES);
    if (body.error) return jres({ error: body.error }, body.status);
    const v = body.value;
    if (!v || typeof v !== "object" || v.channel !== "google" || v.month !== mm[2] || !v.totals || !v.period) return jres({ error: "월간 보고서 모양이 맞지 않습니다." }, 400);
    await saveMonth(db, mm[1], mm[2], v);
    return jres({ ok: true });
  }
  const mf = path.match(/^\/ads\/api\/gads\/reports\/(\d{10})\/fail$/);
  if (mf) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getAccount(db, mf[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 구글 계정입니다." }, 404);
    const body = await readJson(request, 2000);
    if (body.error) return jres({ error: body.error }, body.status);
    await F.saveMediaFail(db, `g${mf[1]}`, body.value);
    return jres({ ok: true });
  }
  const m = path.match(/^\/ads\/api\/gads\/reports\/(\d{10})$/);
  if (m) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getAccount(db, m[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 구글 계정입니다." }, 404);
    const body = await readJson(request, REPORT_MAX_BYTES);
    if (body.error) return jres({ error: body.error }, body.status);
    const r = checkReport(body.value);
    if (r.error) return jres({ error: r.error }, 400);
    if (!r.value.generatedAt) r.value.generatedAt = new Date().toISOString();
    await saveReport(db, m[1], r.value);
    await F.clearMediaFail(db, `g${m[1]}`);
    let auto = [], mailed = false;
    const acc = await getAccount(db, m[1]);
    try { auto = await autoApply(env, db, acc, r.value); } catch { auto = []; }
    try { mailed = await sendAlertMail(env, db, acc, r.value); } catch { mailed = false; }
    return jres({ ok: true, autoApplied: auto.filter((x) => x.applied).length, alertMailed: mailed });
  }
  return null;
}

// ---------- 연결 확인 (운영사 콘솔 [연결 확인] 버튼) ----------
// 로그인 → 이 로그인으로 볼 수 있는 계정 → 관리자 계정 아래 광고주 목록. 아무것도 바꾸지 않는다.
// 광고주 목록은 화면에서 체크 한 번으로 '계정 추가' 칸을 채우는 데 쓴다(번호를 손으로 치다 틀리지 않게).
const TREE = `SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager,
  customer_client.test_account, customer_client.status, customer_client.level FROM customer_client`;
// customer_client 는 관리자 계정에만 있다. 보통 광고 계정이면 비어 있으므로 그 계정 자신을 읽는다
async function treeOf(env, id, opts) {
  const rows = await gaql(env, id, TREE, opts);
  if (rows.length) return rows;
  return (await gaql(env, id, "SELECT customer.id, customer.descriptive_name, customer.manager, customer.test_account, customer.status FROM customer", opts)).map((r) => ({ customerClient: r.customer }));
}
export async function checkConnection(env, db, opts = {}) {
  const steps = [], children = []; let direct = [];
  const miss = missingKeys(env);
  if (miss.length) return { ok: false, steps: [{ ok: false, text: `열쇠가 없습니다: ${miss.join(", ")}. 키와 연결에 넣어 주세요.` }], children };
  try {
    await accessToken(env, { ...opts, fresh: true });
    steps.push({ ok: true, text: "구글 로그인(갱신 토큰) 정상" });
  } catch (e) {
    steps.push({ ok: false, text: `구글 로그인 실패: ${hintOf(e)}` });
    return { ok: false, steps, children };
  }
  try {
    const r = await gadsCall(env, "GET", "customers:listAccessibleCustomers", null, opts);
    direct = (r.resourceNames || []).map((x) => digits(str(x).split("/").pop())).filter((x) => x.length === 10);
    steps.push({ ok: true, text: `이 로그인으로 바로 볼 수 있는 계정 ${(r.resourceNames || []).length}개` });
  } catch (e) {
    steps.push({ ok: false, text: `계정 목록을 읽지 못했습니다: ${hintOf(e)}` });
    return { ok: false, steps, children };
  }
  const login = digits(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (!login) {
    steps.push({ ok: false, text: "관리자 계정 번호가 없습니다. 키와 연결에 넣으면 연결된 광고주 목록을 여기서 고를 수 있습니다." });
    return { ok: false, steps, children };
  }
  try {
    // 하위 관리자 계정 아래에 든 광고 계정까지 모두 (예전엔 바로 아래 한 단계만 봐서 그 안의 계정이 빠졌음)
    const have = new Set((await listAccounts(db)).map((a) => digits(a.customer_id))), seen = new Set([login]);
    const take = (rows, outside) => { for (const r of rows) {
      const c = r.customerClient || {}, id = digits(c.id);
      if (!idOk(c.id) || id.length !== 10 || seen.has(id)) continue;
      seen.add(id);
      if (!c.manager) children.push({ id, dashed: dashed(id), name: str(c.descriptiveName).slice(0, 100), test: !!c.testAccount,
        enabled: !c.status || c.status === "ENABLED", registered: have.has(id), ...(outside ? { outside: true } : {}) });
    } };
    take(await gaql(env, login, TREE, opts), false);
    const tests = children.filter((c) => c.test).length;
    steps.push({ ok: true, text: `관리자 계정 아래 광고 계정 ${children.length}개` + (tests ? ` (테스트 계정 ${tests}개)` : "") });
    // 이 로그인으로는 보이는데 관리자 계정에는 연결되지 않은 것 (다른 관리자 계정이면 그 아래까지). 하나가 막혀도 나머지는 보여 준다
    const rest = direct.filter((id) => !seen.has(id)).slice(0, 20), n = children.length;
    const got = await Promise.all(rest.map((id) => treeOf(env, id, { ...opts, login: id }).catch(() => null)));
    for (const rows of got) if (rows) take(rows, true);
    const shut = got.filter((x) => !x).length;
    if (children.length > n) steps.push({ ok: true, text: `관리자 계정 밖에서 더 찾은 광고 계정 ${children.length - n}개. 추가하면 관리자 계정 연결 초대를 보냅니다` });
    if (shut) steps.push({ ok: true, text: `이 로그인으로 보이지만 열 수 없는 계정 ${shut}개 (닫혔거나 권한이 없는 계정)` });
  } catch (e) {
    steps.push({ ok: false, text: `관리자 계정 아래 광고주 목록을 읽지 못했습니다: ${hintOf(e)}` });
    return { ok: false, steps, children };
  }
  return { ok: true, steps, children };
}

// ---------- 광고주 연결 (관리자 계정 → 광고 계정 '관리 요청') ----------
// 콘솔에서 고객 ID 만 넣으면 관리자 계정이 그 광고 계정에 연결 초대를 보낸다. 광고주가 구글 광고에서 수락하면 연결된다.
// 구글 광고 API 접근 단계가 'Explorer' 면 계정 연결이 막혀 있고 'Basic' 부터 된다.
export const LINK_KO = { ACTIVE: "연결됨", PENDING: "광고주 수락 대기", REFUSED: "광고주가 거절함", CANCELED: "초대 취소됨", INACTIVE: "연결 끊김", NONE: "관리자 계정에 없음" };
const LINK_RANK = { ACTIVE: 5, PENDING: 4, INACTIVE: 3, REFUSED: 2, CANCELED: 1 };
// 관리자 계정의 연결 기록 → Map(고객 ID → 상태). 같은 계정에 기록이 여러 줄이면(취소 뒤 다시 초대 등) 가장 앞선 상태로.
export async function clientLinks(env, opts = {}) {
  const login = digits(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (!login || !googleAdsReady(env)) return null;
  const rows = await gaql(env, login, "SELECT customer_client_link.client_customer, customer_client_link.status FROM customer_client_link", opts);
  const map = new Map();
  for (const r of rows) {
    const l = r.customerClientLink || {};
    const id = digits(str(l.clientCustomer).split("/").pop());
    const st = str(l.status);
    if (id.length !== 10 || !LINK_RANK[st]) continue;
    if (!map.has(id) || LINK_RANK[st] > LINK_RANK[map.get(id)]) map.set(id, st);
  }
  return map;
}
// 분석에서 뺄 계정: 연결 기록이 있는데 '연결됨'이 아닌 것 (기록이 아예 없으면 하위 관리자 계정 아래일 수 있어 그대로 둠)
export const linkBlocked = (links, cid) => !!(links && links.has(digits(cid)) && links.get(digits(cid)) !== "ACTIVE");

// 분석이 막힌 계정과 그렇게 된 때 {고객 ID: {st, at}}. 예전엔 점검이 조용히 건너뛰어, 수락을 잊었거나 연결이 끊긴 것을 아무도 몰랐다.
// 상태를 읽지 못했으면(links null) 전에 적은 것을 그대로 둔다
const WAITS_KEY = "gads_waits";
export async function linkWaits(db) {
  try { const v = JSON.parse((await D.getSetting(db, WAITS_KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export async function saveWaits(db, accounts, links, now = Date.now()) {
  const old = await linkWaits(db);
  if (!links) return { now: old, lost: [] };
  const out = {}, lost = [];
  for (const a of accounts) {
    const id = digits(a.customer_id), st = links.get(id);
    if (!Number(a.managed) || !linkBlocked(links, id)) continue;
    if (old[id] && old[id].st === st) { out[id] = old[id]; continue; }
    out[id] = { st, at: new Date(now).toISOString() };
    if (st === "INACTIVE" || st === "REFUSED") lost.push({ name: a.name || dashed(id), st });
  }
  if (JSON.stringify(out) !== JSON.stringify(old)) await D.setSetting(db, WAITS_KEY, JSON.stringify(out));
  return { now: out, lost };
}

export async function inviteClient(env, cid, opts = {}) {
  const login = digits(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (!googleAdsReady(env)) return { error: `구글 열쇠가 없습니다 (${missingKeys(env).join(", ")}).` };
  if (!login) return { error: "관리자 계정 번호(GOOGLE_ADS_LOGIN_CUSTOMER_ID)가 없어 초대를 보낼 수 없습니다." };
  if (!validCid(cid) || digits(cid) === login) return { error: "광고 계정 고객 ID 가 올바르지 않습니다." };
  try {
    const res = await gadsCall(env, "POST", `customers/${login}/customerClientLinks:mutate`,
      { operation: { create: { clientCustomer: `customers/${digits(cid)}`, status: "PENDING" } } }, opts);
    return { ok: true, resource: str((res.result || {}).resourceName) };
  } catch (e) { return { error: hintOf(e), code: e.code || "" }; }
}

// 콘솔의 [계정 추가] · [연결 초대 보내기]: 이미 연결됐으면 그대로, 아니면 초대를 보낸다.
// 돌려주는 state: ACTIVE(이미 연결) · PENDING(이미 초대함) · INVITED(방금 보냄) · SKIPPED(열쇠 없음) · FAILED
const ACCEPT_HOW = "광고주 쪽 구글 광고 관리자에게 메일이 가고, 광고주가 구글 광고 → 관리자 → 액세스 및 보안 → 관리자 탭에서 수락하면 연결됩니다.";
export async function connectClient(env, cid, opts = {}) {
  if (!googleAdsReady(env) || !digits(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID))
    return { state: "SKIPPED", text: "구글 열쇠 또는 관리자 계정 번호가 없어 연결 초대는 보내지 못했습니다. 열쇠를 넣은 뒤 계정 줄의 [연결 초대 보내기]를 눌러 주세요." };
  let st = "";
  try { const links = await clientLinks(env, opts); st = (links && links.get(digits(cid))) || ""; } catch { st = ""; }
  if (st === "ACTIVE") return { state: "ACTIVE", text: "이미 관리자 계정에 연결된 계정이라 다음 아침부터 분석합니다." };
  if (st === "PENDING") return { state: "PENDING", text: `연결 초대는 이미 보냈습니다. ${ACCEPT_HOW} 수락 뒤 다음 아침부터 분석합니다.` };
  const r = await inviteClient(env, cid, opts);
  if (r.ok) return { state: "INVITED", text: `광고주에게 연결 초대를 보냈습니다. ${ACCEPT_HOW} 수락 뒤 다음 아침부터 분석합니다.` };
  if (["ALREADY_MANAGED_BY_THIS_MANAGER", "ALREADY_MANAGED_IN_HIERARCHY"].includes(r.code)) return { state: "ACTIVE", text: "이미 관리자 계정에 연결된 계정이라 다음 아침부터 분석합니다." };
  if (r.code === "ALREADY_INVITED_BY_THIS_MANAGER") return { state: "PENDING", text: `연결 초대는 이미 보냈습니다. ${ACCEPT_HOW}` };
  return { state: "FAILED", text: `연결 초대를 보내지 못했습니다: ${r.error}` };
}

// ---------- 매일 아침 분석이 멈추면 알림 ----------
// 갱신 토큰은 구글 비밀번호를 바꾸거나 권한을 거두면 조용히 끊긴다. 그러면 7:40 분석이 실패해도 아무도 모른다.
// 하루 한 번(09:30 KST 뒤), 분석 대상 계정이 있을 때만: 로그인을 직접 시험하고, 오늘 리포트가 안 온 계정을 센다.
// 문제가 있으면 운영사(최고 관리자) 메일로 알리고, 구글 광고 화면 맨 위에도 띄운다(gadsPages.js).
export const GADS_WATCH_KEY = "gads_watch";
const WATCH_AT = 9 * 60 + 30;          // 09:30 KST, 07:40 자동 실행이 끝나고도 넉넉히
const STALE_HOURS = 30;
// 관리자 계정에 이미 연결돼 있는데 콘솔에 아직 추가하지 않은 광고주 (테스트 · 중지 계정 빼고). 화면이 목록으로 보여 준다
export async function findClients(env, db, opts = {}) {
  if (!googleAdsReady(env) || !digits(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID)) return [];
  const r = await checkConnection(env, db, opts);
  if (!r.ok) throw new Error((r.steps.find((s) => !s.ok) || {}).text || "광고주 목록을 읽지 못했습니다.");
  return newClients(r.children);
}
export const newClients = (children) => (children || []).filter((c) => !c.registered && !c.test && c.enabled).slice(0, 50).map((c) => ({ id: c.id, name: c.name, ...(c.outside ? { outside: true } : {}) }));
export async function watchGads(env, now = Date.now(), send = null, opts = {}) {
  const db = env.DB;
  const t = new Date(now + 9 * 3600 * 1000), today = t.toISOString().slice(0, 10);
  if (t.getUTCHours() * 60 + t.getUTCMinutes() < WATCH_AT) return { skipped: "early" };
  let prev = null;
  try { prev = JSON.parse((await D.getSetting(db, GADS_WATCH_KEY)) || "null"); } catch {}
  if (prev && prev.date === today && prev.found) return { skipped: "done" };
  const accounts = (await listAccounts(db)).filter((a) => a.managed);
  const out = { date: today, at: new Date(now).toISOString(), accounts: accounts.length, problems: [], found: [] };
  try {
    const { withStoredKeys } = await import("./keys.js");
    out.found = await findClients(await withStoredKeys(env, db, db), db, opts);
  } catch (e) { out.findError = hintOf(e); }      // 못 찾아도 아래 점검은 그대로
  if (accounts.length) {
    const { withStoredKeys } = await import("./keys.js");
    const env2 = await withStoredKeys(env, db, db).catch(() => env);
    if (!googleAdsReady(env2)) out.problems.push(`구글 열쇠가 없어 매일 아침 분석이 멈춰 있습니다 (${missingKeys(env2).join(", ")}). 키와 연결을 확인해 주세요.`);
    else {
      try { await accessToken(env2, { ...opts, fresh: true }); }
      catch (e) { out.problems.push(`구글 연결이 끊겼습니다: ${hintOf(e)}`); }
    }
    let links = null;
    if (!out.problems.length) { try { links = await clientLinks(env2, opts); } catch { links = null; } }
    // 연결이 새로 끊겼거나 거절된 계정은 그날 한 번 메일로 (그 뒤로는 '오늘 할 일'에 남음)
    for (const x of (await saveWaits(db, accounts, links, now)).lost) out.problems.push(`${x.name}: ${x.st === "REFUSED" ? "광고주가 연결 초대를 거절해" : "관리자 계정과의 연결이 끊겨"} 분석하지 못합니다. 광고주에게 확인한 뒤 구글 광고 화면에서 연결 초대를 다시 보내 주세요.`);
    const stale = [];
    for (const a of accounts) {
      if (linkBlocked(links, a.customer_id)) continue;     // 광고주 수락 전이면 리포트가 안 오는 게 정상
      const added = Date.parse(String(a.created_at || "").replace(" ", "T") + "Z");
      if (Number.isFinite(added) && now - added < STALE_HOURS * 3600 * 1000) continue;   // 어제 넣은 계정은 내일부터
      const rep = await getReport(db, a.customer_id);
      const gen = Date.parse((rep && rep.generatedAt) || "");
      if (!Number.isFinite(gen) || now - gen > STALE_HOURS * 3600 * 1000) stale.push({ k: `g${digits(a.customer_id)}`, name: a.name || dashed(a.customer_id) });
    }
    if (stale.length) out.problems.push(...F.failLines(stale, await F.mediaFails(db, now)));
  }
  await D.setSetting(db, GADS_WATCH_KEY, JSON.stringify(out));
  if (!out.problems.length) return out;
  const { mailShell } = await import("./email.js"), { adsSender } = await import("./adsOutbox.js");
  const sender = send || await adsSender(env, db, "", "ops");
  if (!sender) return { ...out, mailed: 0 };
  const ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  const e = (x) => String(x || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  let mailed = 0;
  for (const to of ops) {
    const r = await sender({ to, subject: "[구글 광고] 오늘 아침 분석을 확인해 주세요",
      html: mailShell("구글 광고 확인 필요", `${out.problems.map((p) => `<p>${e(p)}</p>`).join("")}
        <p>운영사 콘솔 → 구글 광고에서 <b>연결 확인</b>을 누르면 어디가 막혔는지 바로 볼 수 있습니다. 고치면 내일 아침부터 정상으로 돕니다.</p>`, "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) mailed++;
  }
  return { ...out, mailed };
}

// ---------- 고객사 주간 요약 메일 ----------
// 매주 월요일 10:00 KST 뒤 한 번, '주간 요약 받을 이메일'을 넣은 계정에만. 숫자는 최신 리포트(지난 28일),
// '지난주 바꾼 것'은 바꾼 기록(최근 7일), '효과'는 리포트의 effects. 운영사만 아는 마진율 · 판정 기준은 싣지 않는다.
export const WEEKLY_AT = 10 * 60;
const weeklyKey = (cid) => `gads_weekly:${digits(cid)}`;
const mwon = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
const mpct = (n) => `${Math.round((Number(n) || 0) * 100).toLocaleString("ko-KR")}%`;
const mesc = (x) => String(x ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);

export async function weeklyMail(db, account, report, now = Date.now()) {
  const name = clientName(account, dashed(account.customer_id));
  const t = report.totals || {}, prof = report.mode === "profit";
  const known = Number(account.margin_confirmed) === 1;      // 마진율을 모르면 남은 돈을 말하지 않음
  const since = new Date(now - 7 * DAY).toISOString();
  const acts = await D.all(db, "SELECT * FROM gads_actions WHERE customer_id=? AND status='applied' AND done_at > ? ORDER BY id DESC LIMIT 20", digits(account.customer_id), since);
  const stop = stoppedNote(report, now), lead = prof ? null : leadConv(report.conversionSetup);
  const eff = Array.isArray(report.effects) ? report.effects : [];
  const sm = report.effectsSummary || {};
  const pending = (report.proposals || []).length;
  const todo = (Array.isArray(report.plan) ? report.plan : []).filter((x) => x && x.title && x.id !== "margin").slice(0, 3);      // 마진율은 운영 콘솔에서 넣는 것이라 메일에는 빼고
  const row = (k, v) => `<tr><td style="padding:6px 0;color:#6e6e73">${k}</td><td style="padding:6px 0;text-align:right;font-weight:700">${v}</td></tr>`;
  const kpi = `<table style="width:100%;border-collapse:collapse;font-size:15px">
    ${row(`광고비 (지난 ${Number((report.period || {}).days) || 28}일)`, mwon(t.cost))}
    ${prof ? row("광고로 생긴 매출", mwon(t.sales)) + row("실제 광고 수익률", mpct(t.realRoas)) : ""}${prof && known ? row("광고로 남은 돈 (원가 · 광고비 뺀 뒤)", mwon(t.profit)) : ""}${lead && lead.recent > 0 ? row("구글이 센 문의 (최근 30일)", `${lead.recent}건`) : ""}</table>`;
  const did = acts.length ? `<ul style="padding-left:18px;margin:6px 0">${acts.slice(0, 10).map((x) =>
    `<li style="margin:3px 0">${mesc(OPS[x.op] || x.op)} · ${mesc(x.name)} <span style="color:#6e6e73">(${mesc(show(UNIT[x.op], x.before_v))} → ${mesc(show(UNIT[x.op], x.after_v))})</span></li>`).join("")}</ul>`
    : `<p style="margin:6px 0;color:#6e6e73">지난주에는 바꾼 것이 없습니다. ${stop ? "광고가 멈춰 있어 새로 판단할 자료가 없습니다." : "데이터를 더 모으는 중이거나, 지금 설정이 잘 맞고 있다는 뜻입니다."}</p>`;
  const good = eff.filter((e) => e.verdict === "좋아짐").slice(0, 3);
  const effLine = eff.length ? `<p style="margin:6px 0">그동안 바꾼 것 ${eff.length}건을 바꾸기 전과 비교했더니 <b>${Number(sm.better) || 0}건이 좋아졌습니다</b>.`
    + (known && Number(sm.profitGain) > 0 ? ` 남는 돈이 바꾸기 전보다 <b>${mwon(sm.profitGain)}</b> 늘었고,` : "")
    + (Number(sm.negSaved) > 0 ? ` 돈만 쓰던 검색어를 막아 <b>${mwon(sm.negSaved)}</b>을 아꼈습니다.` : "") + `</p>`
    + (good.length ? `<ul style="padding-left:18px;margin:6px 0">${good.map((e) => `<li style="margin:3px 0">${mesc(e.label)} · ${mesc(e.name)}: 광고비 ${mwon((e.before || {}).cost)} → ${mwon((e.after || {}).cost)}</li>`).join("")}</ul>` : "")
    + `<p style="margin:6px 0;font-size:12px;color:#86868b">바꾼 날 앞뒤를 같은 날수로 견준 값이라 계절 · 경쟁 영향도 섞여 있습니다.</p>` : "";
  const inner = `<p style="margin:0 0 12px">${mesc(name)} 구글 광고의 지난주 운영 요약입니다.</p>${stop}
    <h2 style="font-size:16px;margin:18px 0 6px">성과</h2>${kpi}
    ${todo.length ? `<h2 style="font-size:16px;margin:18px 0 6px">먼저 하시면 좋은 일</h2><ol style="padding-left:18px;margin:6px 0">${todo.map((x) => `<li style="margin:6px 0"><b>${mesc(x.title)}</b><br><span style="color:#6e6e73">${mesc(x.why)}</span></li>`).join("")}</ol>` : ""}
    <h2 style="font-size:16px;margin:18px 0 6px">지난주 바꾼 것</h2>${did}
    ${effLine ? `<h2 style="font-size:16px;margin:18px 0 6px">바꾼 것의 효과</h2>${effLine}` : ""}
    ${pending ? `<p style="margin:14px 0 0;color:#6e6e73">담당자가 검토 중인 개선 제안이 ${pending}건 더 있습니다. 확인한 것만 반영합니다.</p>` : ""}
    <p style="margin:14px 0 0;font-size:12px;color:#86868b">AI 가 매일 분석해 제안하고, 담당자가 하나씩 확인한 것만 구글 광고에 반영합니다. 궁금한 점은 이 메일에 답장해 주세요.</p>`;
  return { subject: `[${name}] 구글 광고 주간 요약`, html: mailShell(`구글 광고 주간 요약`, inner, "유어팀 광고 리포트") };
}

// ---------- 처음 세팅안 → 구글에 만들기 ----------
// 자동 실행이 보낸 세팅안(report.setupPlan)을 한 번의 요청으로 만든다: 예산 · 캠페인(검색, 꺼진 상태) · 한국 · 한국어 ·
// 광고그룹 · 키워드(구문 일치) · 반응형 검색 광고. 구글은 한 요청을 통째로 받거나 통째로 거절하므로 반쯤 만들어지는 일이 없다.
// 켜는 것은 사람이 확인한 뒤 [켜기]. 되돌리기는 캠페인째 지움(60일 안).
export const SETUP_OP_LABEL = "처음 세팅 만듦";
const gwidth = (t) => [...String(t)].reduce((n, ch) => n + (ch.codePointAt(0) >= 0x1100 && !(ch.codePointAt(0) >= 0xff61 && ch.codePointAt(0) <= 0xffdc) ? 2 : 1), 0);
export function checkSetupPlan(plan) {
  if (!plan || !Array.isArray(plan.groups) || !plan.groups.length) return { error: "만들 세팅안이 없습니다." };
  if (!/^https?:\/\/[^\s<>"']{3,300}$/i.test(str(plan.url))) return { error: "홈페이지 주소가 없어 광고를 만들 수 없습니다. 계정 설정의 '처음 세팅안'에 홈페이지를 넣어 주세요." };
  if (plan.groups.length > 20) return { error: "광고그룹이 너무 많습니다 (20개까지)." };
  let n = 0;
  for (const g of plan.groups) {
    if (!str(g.name) || str(g.name).length > 60) return { error: "광고그룹 이름이 맞지 않습니다." };
    const heads = (g.headlines || []).map(str).filter(Boolean), descs = (g.descriptions || []).map(str).filter(Boolean);
    if (heads.length < 3 || heads.length > 15 || descs.length < 2 || descs.length > 4) return { error: `'${g.name}' 광고 문구가 모자랍니다 (제목 3개 · 설명 2개 이상).` };
    if (heads.some((h) => gwidth(h) > 30) || descs.some((d) => gwidth(d) > 90)) return { error: `'${g.name}' 광고 문구가 너무 깁니다.` };
    for (const k of g.keywords || []) {
      const t = str(k && k.keyword);
      if (!t || t.length > 80 || t.split(/\s+/).length > 10 || !(Number(k.bid) >= 10 && Number(k.bid) <= 100000)) return { error: `키워드 '${t}' 모양이 맞지 않습니다.` };
      n++;
    }
  }
  if (!n || n > 300) return { error: "키워드 수가 맞지 않습니다 (1~300개)." };
  return { ok: true, keywords: n };
}
export function setupOperations(cid, plan) {
  const c = `customers/${digits(cid)}`;
  const budget = `${c}/campaignBudgets/-1`, camp = `${c}/campaigns/-2`;
  const ops = [
    { campaignBudgetOperation: { create: { resourceName: budget, name: cap(`${str(plan.campaignName) || "세팅안"} 예산 ${Date.now()}`, 100),
      amountMicros: toMicros(Math.max(1000, Number(plan.budget) || 10000)), deliveryMethod: "STANDARD", explicitlyShared: false } } },
    { campaignOperation: { create: { resourceName: camp, name: cap(`${str(plan.campaignName) || "검색 (세팅안)"} ${new Date().toISOString().slice(0, 10)}`, 120),
      status: "PAUSED", advertisingChannelType: "SEARCH", campaignBudget: budget, manualCpc: { enhancedCpcEnabled: false },
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
      containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING" } } },
    { campaignCriterionOperation: { create: { campaign: camp, location: { geoTargetConstant: "geoTargetConstants/2410" } } } },
    { campaignCriterionOperation: { create: { campaign: camp, language: { languageConstant: "languageConstants/1012" } } } },
  ];
  plan.groups.forEach((g, i) => {
    const ag = `${c}/adGroups/-${10 + i}`;
    const bid = Math.round(Number(g.bid) || (g.keywords[0] && g.keywords[0].bid) || 500);
    ops.push({ adGroupOperation: { create: { resourceName: ag, campaign: camp, name: cap(str(g.name), 60), status: "ENABLED", type: "SEARCH_STANDARD", cpcBidMicros: toMicros(bid) } } });
    for (const k of g.keywords) ops.push({ adGroupCriterionOperation: { create: { adGroup: ag, status: "ENABLED",
      keyword: { text: str(k.keyword), matchType: "PHRASE" }, cpcBidMicros: toMicros(Math.round(Number(k.bid))) } } });
    ops.push({ adGroupAdOperation: { create: { adGroup: ag, status: "ENABLED", ad: { finalUrls: [str(plan.url)], responsiveSearchAd: {
      headlines: g.headlines.map(str).filter(Boolean).map((text) => ({ text })), descriptions: g.descriptions.map(str).filter(Boolean).map((text) => ({ text })) } } } } });
  });
  return ops;
}
export async function createSetup(env, db, account, report, opts = {}) {
  if (!account) return { error: "없는 계정입니다." };
  if (!report || !report.setupPlan) return { error: "세팅안이 없습니다. 계정 설정의 '처음 세팅안'을 적고 다음 자동 실행을 기다려 주세요." };
  if (report.account && report.account.demo) return { error: "연습용 가상 데이터라 구글에 만들지 않습니다." };
  const plan = report.setupPlan;
  const bad = checkSetupPlan(plan);
  if (bad.error) return bad;
  const pid = `setup:${str(report.generatedAt)}`;
  if (await D.first(db, "SELECT id FROM gads_actions WHERE customer_id=? AND op='setup' AND proposal_id=?", digits(account.customer_id), pid))
    return { error: "이 세팅안은 이미 만들었습니다. 다시 만들려면 기록에서 되돌린 뒤 다음 세팅안을 기다려 주세요." };
  if (!googleAdsReady(env)) return { error: "구글 광고 열쇠가 없습니다." };
  let res;
  try {
    res = await gadsCall(env, "POST", `customers/${digits(account.customer_id)}/googleAds:mutate`, { mutateOperations: setupOperations(account.customer_id, plan) }, opts);
  } catch (e) { return { error: `구글이 세팅을 거절했습니다: ${hintOf(e)}` }; }
  const rs = (res && res.mutateOperationResponses) || [];
  const campRn = str((rs.find((r) => r.campaignResult) || {}).campaignResult?.resourceName);
  const budgetRn = str((rs.find((r) => r.campaignBudgetResult) || {}).campaignBudgetResult?.resourceName);
  const groups = plan.groups.length;
  await D.run(db, `INSERT INTO gads_actions (customer_id, proposal_id, item_key, op, name, target, before_v, after_v, resource, status, by_name, done_at)
    VALUES (?,?,?,?,?,?,?,?,?,'applied',?,?)`, digits(account.customer_id), cap(pid, 200), `setup:${campRn}`, "setup", cap(str(plan.campaignName) || "처음 세팅", 200),
  JSON.stringify({ campaign: campRn, budget: budgetRn, groups, keywords: bad.keywords }), "", "PAUSED", campRn, cap(str(opts.by), 60), new Date().toISOString());
  return { ok: true, campaign: campRn, groups, keywords: bad.keywords };
}
// 만든 세팅 캠페인 켜기: 사람이 구글 화면 · 이 화면에서 확인한 뒤
export async function enableSetup(env, db, account, actionId, opts = {}) {
  const a = await D.first(db, "SELECT * FROM gads_actions WHERE id=? AND customer_id=? AND op='setup'", Number(actionId) || 0, digits(account && account.customer_id));
  if (!a || a.status !== "applied") return { error: "켤 세팅 기록이 없습니다." };
  if (!/^customers\/\d+\/campaigns\/\d+$/.test(a.resource)) return { error: "만든 캠페인의 주소가 없습니다." };
  if (!googleAdsReady(env)) return { error: "구글 광고 열쇠가 없습니다." };
  try {
    await mutate(env, account.customer_id, "campaigns", [{ update: { resourceName: a.resource, status: "ENABLED" }, updateMask: "status" }], opts);
  } catch (e) { return { error: `구글이 켜기를 거절했습니다: ${hintOf(e)}` }; }
  await D.run(db, "UPDATE gads_actions SET after_v='ENABLED' WHERE id=?", a.id);
  return { ok: true };
}

// ---------- 이상 신호 메일 ----------
// 분석이 '높음' 이상 신호(어제 광고비 급증 · 광고 멈춤)를 보내면, 주간 요약을 받는 광고주에게 그날 바로 한 번 알린다.
// 같은 날 · 같은 신호는 다시 보내지 않는다(리포트를 다시 올려도). 운영사만 아는 설정은 싣지 않는다.
const alertKey = (cid) => `gads_alert:${digits(cid)}`;
export function alertMail(account, report) {
  const name = clientName(account, dashed(account.customer_id));
  const al = (Array.isArray(report.alerts) ? report.alerts : []).filter((a) => a && a.level === "높음");
  const inner = `<p style="margin:0 0 12px">${mesc(name)} 구글 광고에서 바로 확인하실 일이 생겼습니다.</p>
    ${al.map((a) => `<div style="border-left:3px solid #d70015;padding:8px 12px;margin:10px 0;background:#fff5f5">
      <b style="display:block;font-size:15px">${mesc(a.title)}</b><p style="margin:4px 0 0">${mesc(a.detail)}</p></div>`).join("")}
    <p style="margin:14px 0 0;color:#6e6e73">담당자도 같은 내용을 보고 원인을 확인하고 있습니다. 직접 바꾸신 것이 있으면 이 메일에 답장으로 알려 주세요.</p>`;
  return { subject: `[${name}] 구글 광고 확인 필요: ${al[0] ? al[0].title : "이상 신호"}`, html: mailShell("구글 광고 이상 신호", inner, "유어팀 광고 리포트") };
}
export async function sendAlertMail(env, db, account, report, send = null) {
  if (!account || !account.managed || !emailOk(account.report_email) || !report || (report.account && report.account.demo)) return false;
  report = quietReport(await restMap(db), `g${digits(account.customer_id)}`, report);      // 일부러 쉬는 광고
  const al = (Array.isArray(report.alerts) ? report.alerts : []).filter((a) => a && a.level === "높음");
  if (!al.length) return false;
  const sig = al.map((a) => `${str(a.date)}:${str(a.type)}`).sort().join(",");
  if ((await D.getSetting(db, alertKey(account.customer_id))) === sig) return false;
  let sender = send;
  if (!sender) {
    sender = await (await import("./adsOutbox.js")).adsSender(env, db, `구글 ${account.customer_id}`, "alert");
    if (!sender) return false;
  }
  const r = await sender({ to: account.report_email, ...alertMail(account, report) }).catch(() => null);
  if (!(r && r.sent)) return false;
  await D.setSetting(db, alertKey(account.customer_id), sig);
  await D.logAudit(db, { associationId: null, userId: null, actorName: "자동 실행", action: "gads.alert_mail",
    detail: `${account.customer_id}: 이상 신호 ${al.length}건 메일` }).catch(() => {});
  return true;
}

export async function sendWeeklyDigests(env, now = Date.now(), send = null) {
  const db = env.DB;
  const t = new Date(now + 9 * 3600 * 1000);
  if (t.getUTCDay() !== 1 || t.getUTCHours() * 60 + t.getUTCMinutes() < WEEKLY_AT) return { skipped: "not-monday-morning" };
  const week = t.toISOString().slice(0, 10);
  const accounts = (await listAccounts(db)).filter((a) => a.managed && emailOk(a.report_email));
  if (!accounts.length) return { sent: 0 };
  const { adsSender } = await import("./adsOutbox.js");
  if (!send && !(await adsSender(env, db, "", "weekly"))) return { skipped: "no-email" };
  let sent = 0;
  for (const a of accounts.slice(0, 50)) {
    if ((await D.getSetting(db, weeklyKey(a.customer_id))) === week) continue;
    const report = quietReport(await restMap(db), `g${digits(a.customer_id)}`, await getReport(db, a.customer_id));      // 일부러 쉬는 고객에게 주마다 멈췄다고 하지 않게
    const gen = Date.parse((report && report.generatedAt) || "");
    if (!report || (report.account && report.account.demo) || !Number.isFinite(gen) || now - gen > 3 * DAY) continue;
    const m = await weeklyMail(db, a, report, now);
    const sender = send || await adsSender(env, db, `구글 ${a.customer_id}`, "weekly");
    const r = await sender({ to: a.report_email, ...m }).catch(() => null);
    if (r && r.sent) { sent++; await D.setSetting(db, weeklyKey(a.customer_id), week); }
  }
  return { sent };
}
