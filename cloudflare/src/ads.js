// 네이버 광고 리포트, 저장 · 자동 실행 연동 API · 운영사 콘솔 동작.
//
// 흐름:
//   매일 아침 GitHub Actions(naverads/run.py)가 네이버 검색광고 API 로 광고주 목록과 성과를 모은다.
//   ① POST /ads/api/clients/sync   광고주 목록을 넘기면 새 고객을 '발송 꺼짐' 으로 등록하고, 고객별 설정을 돌려준다
//   ② PUT  /ads/api/reports/:id    고객사마다 분석이 끝난 리포트(JSON)를 덮어쓴다
//   운영사는 /super/ads 에서 고객마다 마진율 · 받을 메일 · 발송 여부를 정하고,
//   고객사는 /ads/r/:token 전용 링크로 로그인 없이 자기 리포트를 본다.
//
// 광고 설정은 이 시스템 어디에서도 바꾸지 않는다, 분석하고 추천만 한다.
//
// ⚠️ 로그(console.*)에 고객사 이름 · 번호 · 금액을 남기지 않는다. 자동 실행 기록이 공개 저장소에 남는 것과 같은 원칙이다.
import { sha256Hex, timingSafeEqual, b64uFromBytes } from "./crypto.js";
import { json, back } from "./http.js";
import { cap, dropHoles, EMAIL_RE } from "./util.js";
import * as D from "./db.js";
import { getLive, liveAlerts, saveLive } from "./adsLive.js";
import { restMap, dropRest, restPlans, setRestPlan, checkPlan, planWords } from "./adsRest.js";
import { parseTable } from "./csv.js";
import { sendVia, notifyEnabled, costOf } from "./notify.js";
import { newTrackKey, cleanDone, leadSummary, winsSummary, forgetOrgKeys } from "./adsTrack.js";
import { naverAdsReady, naverCall, listInGroup, getObject, putObject, deleteAd, addRestrictedKeyword, listRestrictedKeywords, deleteRestrictedKeywords, createKeyword, createAdLike, adLikeBody, levelOf, sealCreds, openCreds, listExtensions, createExtension, extBody, extTextOk, hasExtKind, EXT_KINDS,
  listChannels, createCampaign, createAdgroup, createKeywords, createTextAd, deleteCampaign } from "./naverAds.js";

// 운영사 콘솔에서 발급하는 '연동 키'. 원문은 발급 화면에 한 번만 보여 주고, 여기에는 지문(SHA-256)만 둔다.
export const SYNC_HASH_KEY = "ads_sync_token_hash";
export const SYNC_AT_KEY = "ads_sync_token_at";
export const AUTOPILOT_PAUSE_KEY = "ads_autopilot_paused";   // "1" 이면 모든 고객의 자동 운영을 멈춤 (비상 정지)
export const SYNC_LAST_KEY = "ads_sync_last_at";
export const AGENCY_KEY = "ads_agency_owner";       // 대행사 키의 주인 네이버 계정 (아이디 · 고객번호), 콘솔 표시용
export const SEND_LAST_KEY = "ads_send_last_at";      // 실제 발송(send) 실행이 마지막으로 다녀간 시각, 시험 · 점검 실행은 안 남김
export const RUN_REQ_KEY = "ads_run_request";          // 운영사가 콘솔에서 누른 '지금 실행', GitHub 가 10분마다 가져가 시작
export const RUN_REQ_MODES = { check: "연결 점검", test: "시험 실행 (메일은 내 메일로만)", send: "실제 실행 (광고를 손보고, 메일 발송 켠 고객에게 리포트)" };
export const RUN_SUMMARY_KEY = "ads_run_summary";      // 실제 실행(아침 · 콘솔)이 묶음마다 알려 준 결과, 콘솔 맨 위 한 줄      // 자동 실행이 마지막으로 다녀간 시각 (콘솔에 보여 줄 신호)
export const REPORT_MAX_BYTES = 1_900_000;             // D1 한 줄 상한(약 2MB) 아래로. 실제 리포트는 수백 KB

// 새 고객의 기본값, run.py(analyze.Settings) 의 기본값과 같아야 한다.
export const DEFAULTS = { margin: 25, organic: 0, minClicks: 30, vat: false, enabled: false };

// 주소에 그대로 들어가는 무작위 열쇠 (base64url 24자 = 144비트)
export function newToken(nBytes = 18) {
  return b64uFromBytes(crypto.getRandomValues(new Uint8Array(nBytes)));
}
export const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

// 인정할 전환, 자동 실행이 어떤 전환 매출을 '광고 덕' 으로 칠지
export const CONV_BASES = { purchase: "구매만 (추천)", purchase_direct: "직접 구매만", all: "모든 전환" };
export const MARGINS_MAX = 500;

// 발송 주기. 급한 이상 신호(alerts)는 주기와 상관없이 자동 실행이 바로 보낸다(run.py 가 판단).
export const FREQUENCIES = { daily: "매일", weekly: "주 1회(월요일)", monthly: "월 1회(월말 보고서만)" };

// ---------- 숫자 칸 정리 ----------
// 범위를 벗어나면 가장 가까운 끝값으로 붙인다(150% → 100%). 숫자가 아니면 원래 값을 지킨다.
export function clampNum(v, lo, hi, keep) {
  const s = String(v ?? "").trim().replace(/,/g, "");
  if (s === "") return keep;
  const n = Number(s);
  if (!Number.isFinite(n)) return keep;
  return Math.min(hi, Math.max(lo, n));
}
// 받을 메일: 쉼표 · 세미콜론 · 줄바꿈으로 여러 개. 형식이 틀린 것은 빼고, 뺀 것을 알려 준다.
export function cleanEmails(raw) {
  const parts = String(raw || "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  const ok = [], bad = [];
  for (const p of parts) (EMAIL_RE.test(p) && p.length <= 120 ? ok : bad).push(p);
  return { value: cap([...new Set(ok)].join(", "), 300), bad };
}
// 연락처 · 다른 매체 계정 번호. 형식이 틀리면 저장하지 않고 원래 값을 지킨 뒤 알려 준다(bad).
export const META_RE = /^(act_)?\d{5,20}$/;
export const GOOGLE_RE = /^\d{3}-?\d{3}-?\d{4}$/;
function cleanIds(get, prev) {
  const bad = [];
  const phoneRaw = String(get("phone") ?? "").trim();
  let phone = prev.phone || "";
  if (!phoneRaw) phone = "";
  else if (D.isValidPhone(phoneRaw)) phone = D.normalizePhone(phoneRaw);
  else bad.push("휴대폰 번호");
  const metaRaw = String(get("meta_account_id") ?? get("metaAccountId") ?? "").trim();
  let meta = prev.meta_account_id || "";
  if (!metaRaw) meta = "";
  else if (META_RE.test(metaRaw)) meta = metaRaw;
  else bad.push("메타 광고 계정 ID");
  const gRaw = String(get("google_customer_id") ?? get("googleCustomerId") ?? "").trim();
  let google = prev.google_customer_id || "";
  if (!gRaw) google = "";
  else if (GOOGLE_RE.test(gRaw)) { const d = gRaw.replace(/-/g, ""); google = `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`; }
  else bad.push("구글 광고 고객 ID");
  return { phone, alimtalk: ["1", "on", "true", true].includes(get("alimtalk")), metaAccountId: meta, googleCustomerId: google,
    manager: cap(String(get("manager") ?? "").trim(), 40), badFields: bad,
    maxBid: (() => { const v = Math.round(clampNum(get("max_bid") ?? get("maxBid"), 0, 100000, Number(prev.max_bid) || 0) / 10) * 10;
      return v > 0 && v < 70 ? 70 : v; })(),   // 0(없음) 이거나 최저 입찰가 70원 이상
    startedAt: startedAtOf(get("started_at"), prev, ["1", "on", "true", true].includes(get("enabled"))),
    convBasis: Object.prototype.hasOwnProperty.call(CONV_BASES, String(get("conv_basis") ?? "")) ? String(get("conv_basis")) : (prev.conv_basis || "purchase"),
    refundRate: refundOf(get("refund_rate"), prev),
    experiment: ["1", "on", "true", true].includes(get("experiment")),
    autopilot: ["1", "on", "true", true].includes(get("autopilot")),
    autopilotPlus: ["1", "on", "true", true].includes(get("autopilot_plus")),
    goal: get("goal") === "growth" ? "growth" : get("goal") === "profit" ? "profit" : (prev.goal || "profit"),
    spendGuard: guardPctOf(get("spend_guard"), prev),
    // 운영사가 '고객에게 마진을 확인함'을 체크했거나 이미 확인된 고객, 마진이 바뀌면 다시 체크해야 함
    marginConfirmed: ["1", "on", "true", true].includes(get("margin_confirmed")) &&
      // 마진 숫자를 바꿨으면 확인 표시를 다시 받아야 함 (체크된 채로 숫자만 바꿔 저장하면 확인 안 된 것으로)
      (!prev || prev.margin == null || Math.round(clampNum(get("margin"), 1, 100, prev.margin) * 10) / 10 === Number(prev.margin)
        || ["1", "on", "true", true].includes(get("margin_reconfirm"))),
    brandTerms: cap(String(get("brand_terms") ?? prev.brand_terms ?? "").replace(/\s*,\s*/g, ", ").trim(), 300),
    marginUnknown: ["1", "on", "true", true].includes(get("margin_unknown")) && !["1", "on", "true", true].includes(get("margin_confirmed")),
    maxDailyCost: Math.round(clampNum(get("max_daily_cost"), 0, 1e9, Number(prev.max_daily_cost) || 0) / 1000) * 1000,
    targetRoas: Math.round(clampNum(get("target_roas"), 0, 5000, Number(prev.target_roas) || 0)) };
}
// 자동 운영이 한 주에 바꿀 수 있는 광고비 폭(±%), 5~50, 기본 15
export const SPEND_GUARD_DEFAULT = 15;
function guardPctOf(raw, prev = {}) {
  const v = String(raw ?? "").trim();
  if (v === "") return Number(prev.spend_guard) || SPEND_GUARD_DEFAULT;
  const n = Number(v.replace(/[%\s]/g, ""));
  return Number.isFinite(n) ? Math.round(Math.min(50, Math.max(5, n))) : (Number(prev.spend_guard) || SPEND_GUARD_DEFAULT);
}
// 반품 · 취소율: 비우면 '' (스마트스토어가 연결돼 있으면 자동), 0~80
function refundOf(raw, prev) {
  const v = String(raw ?? "").trim();
  if (v === "") return "";
  const n = Number(v.replace(/[%\s]/g, ""));
  if (!Number.isFinite(n)) return prev.refund_rate || "";
  return String(Math.round(Math.min(80, Math.max(0, n)) * 10) / 10);
}
// 서비스 시작일, 처음 발송을 켠 날로 잡히고, 운영사가 고칠 수 있다(성과 비교의 '서비스 전' 기준)
function startedAtOf(raw, prev, enabled) {
  const v = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"))) return v;
  if (prev.started_at) return prev.started_at;
  return enabled ? kstToday() : "";
}
// 운영사가 화면에서 보낸 설정을 검사해 저장할 값으로 바꾼다. prev = 지금 저장된 값(고객 행).
export function normalizeSettings(input, prev) {
  const get = (k) => (input && typeof input.get === "function" ? input.get(k) : input ? input[k] : undefined);
  const em = cleanEmails(get("email"));
  return {
    name: cap(String(get("name") ?? "").trim(), 100) || prev.naver_name || prev.name || prev.customer_id,
    email: em.value,
    badEmails: em.bad,
    margin: Math.round(clampNum(get("margin"), 1, 100, prev.margin) * 10) / 10,
    organic: Math.round(clampNum(get("organic"), 0, 90, prev.organic) * 10) / 10,
    minClicks: Math.round(clampNum(get("min_clicks") ?? get("minClicks"), 1, 100000, prev.min_clicks)),
    vat: ["1", "on", "true", true].includes(get("vat")),
    enabled: ["1", "on", "true", true].includes(get("enabled")),
    memo: cap(String(get("memo") ?? ""), 500),
    frequency: Object.prototype.hasOwnProperty.call(FREQUENCIES, String(get("frequency") ?? "")) ? String(get("frequency")) : (prev.frequency || "daily"),
    ...cleanIds(get, prev),
  };
}

// ---------- 저장소 ----------
// 'AI 관리', 매일 아침 8시 분석 · 자동 운영 대상. 기본 켜짐(옛 줄은 값이 없으면 켜짐으로). '리포트 · 메일 발송'(enabled)과는 따로:
// 발송을 꺼도 분석 · 관리는 하고, 관리를 끄면 그 고객은 아침 실행에서 빠짐
export const isManaged = (c) => !!c && (c.managed == null || c.managed === "" || Number(c.managed) === 1);
export const listClients = (db) => D.all(db, "SELECT * FROM ads_clients ORDER BY enabled DESC, last_cost DESC, name");
export const getClient = (db, id) => D.first(db, "SELECT * FROM ads_clients WHERE customer_id=?", String(id));
export const getClientByToken = (db, token) => D.first(db, "SELECT * FROM ads_clients WHERE token=?", String(token));
// 콘솔 '곧 멈출 고객 · 심사 반려'용: 리포트 전체(한 곳에 15만 자)를 읽지 않고 필요한 칸만 한 번에. {고객번호: {balance, stopped, review}}
export async function urgentOf(db, now = Date.now()) {
  const live = await getLive(db).catch(() => ({}));
  const rows = await D.all(db, `SELECT customer_id, updated_at,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.alerts') END AS alerts,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.daily') END AS daily,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.placeNames') END AS places,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.setupPlan.items') END AS setup,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.offAds.review.total') END AS offs,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.totals.cost') * 1.0 / NULLIF(json_extract(json, '$.totals.clk'), 0) END AS cpc,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.expansion.terms') END AS terms,
    CASE WHEN json_valid(json) THEN json_extract(json, '$.weekly.this.cost') END AS week FROM ads_reports`);
  const list = (s) => { try { const v = JSON.parse(s || "[]"); return Array.isArray(v) ? v.filter(Boolean) : []; } catch { return []; } };
  const out = new Map();
  for (const r of rows) {
    if (!(now - Date.parse(r.updated_at) < 2 * DAY)) continue;      // 오래된 리포트의 잔액은 지금과 다름
    const lv = liveAlerts(list(r.alerts), live[String(r.customer_id)], r.updated_at, list(r.daily)), al = lv.alerts, bal = al.find((a) => a.type === "balance" && Number.isFinite(Number(a.daysLeft)));
    const rv = list(r.setup).find((x) => x.area === "광고 심사" && x.status === "todo") || null;
    out.set(String(r.customer_id), { resumed: lv.resumed, charged: lv.charged, liveAt: lv.at, balance: bal || null, stopped: al.find((a) => a.type === "stopped") || null, cpc: Number(r.cpc) || 0, terms: list(r.terms), week: Number(r.week) || 0, places: list(r.places).filter((x) => typeof x === "string"),
      review: rv && Number(r.offs) > 0 ? { ...rv, listed: true } : rv });     // listed: 리포트에 전체 목록이 있음
  }
  return out;
}
// 멈췄던 광고가 오늘 다시 나가기 시작한 고객은 '멈춤'으로 보지 않음 (광고비 기록은 어제까지라 하루 늦음). wins = costWindows
export function dropResumed(wins, urgent) {
  const back = [];
  for (const [id, u] of urgent) if (u.resumed) { const w = wins.get(id); if (w && w.stopped) { back.push({ id, days: w.stopped, at: u.liveAt }); wins.set(id, { ...w, stopped: 0 }); } }
  return back;
}
// 고객 리포트를 하나씩 열지 않고 콘솔에서 바로 누를 수 있는 할 일: 줄이기 · 덜 눌리는 문구 끄기 · 손님이 실제로 검색한 말 등록.
// 막을 검색어(사람이 읽어 봐야 함) · 키워드 끄기 · 예산은 넣지 않음. 자동 운영이 켜진 고객은 저절로 하므로 뺌.
const READY_NEW_MAX = 5;
export const BRAND_COMMON = 3000;      // 한 달 검색이 이 이상인 상호는 흔한 말일 수 있어 모아 적용하지 않고 리포트에서 사람이 봄 (revate plan.BRAND_COMMON 과 같게)
export async function readyOf(db, clients, now = Date.now()) {
  const by = new Map(clients.filter((c) => isManaged(c) && !c.autopilot).map((c) => [String(c.customer_id), c]));
  if (!by.size) return [];
  const [rows, acts] = await Promise.all([
    D.all(db, `SELECT customer_id, updated_at, CASE WHEN json_valid(json) THEN json_extract(json, '$.plan') END AS plan,
      CASE WHEN json_valid(json) THEN json_extract(json, '$.positiveKeywords') END AS pos,
      CASE WHEN json_valid(json) THEN json_extract(json, '$.brandKeyword') END AS brand FROM ads_reports`),
    D.all(db, "SELECT customer_id, item_id FROM ads_actions WHERE applied=1 AND done_at > ?", new Date(now - APPLY_GAP_DAYS * DAY).toISOString())]);
  const list = (s) => { try { const v = JSON.parse(s || "[]"); return Array.isArray(v) ? v.filter(Boolean) : []; } catch { return []; } };
  const done = new Set(acts.map((a) => `${a.customer_id} ${a.item_id}`)), out = [];
  for (const r of rows) {
    const c = by.get(String(r.customer_id));
    if (!c || !(now - Date.parse(r.updated_at) < 2 * DAY)) continue;      // 오래된 리포트의 판단으로 광고를 바꾸지 않게
    const items = [];
    for (const p of list(r.plan)) {
      const m = /^(down|shopdown|ab):((?:nkw|grp|nad)-.+)$/.exec(String(p.id || ""));
      if (m) items.push({ itemId: m[2], op: m[1] === "ab" ? "off" : "bid_down", title: String(p.title || "").replace(/\{keyword:([^{}]*)\}/gi, "$1"), why: String(p.why || ""), save: Math.round((Number(p.saveDay) || 0) * 30) });
    }
    // 심의 업종(법률 · 의료 등)은 새 키워드를 고객과 먼저 이야기해야 하므로 뺌
    if (!regulatedOf(c)) for (const k of list(r.pos).filter((x) => x.source !== "ai" && x.adgroupId && x.term && Number(x.clk) > 0).slice(0, READY_NEW_MAX))
      items.push({ itemId: `pos:${k.adgroupId}|${k.term}`, op: "add_keyword", title: `'${k.term}' 키워드로 등록`, why: `손님이 실제로 검색해 ${Math.round(Number(k.clk))}번 클릭한 말입니다. 다른 업체 이름이면 등록하지 마세요`, save: 0 });
    let bk = null; try { bk = JSON.parse(r.brand || "null"); } catch {}
    const m = Number(bk && bk.monthly) || 0;      // 검색수를 모르면 흔한 말인지도 모르므로 뺌
    if (bk && bk.term && bk.adgroupId && m > 0 && m < BRAND_COMMON && !regulatedOf(c))
      items.push({ itemId: `pos:${bk.adgroupId}|${bk.term}`, op: "add_keyword", title: `우리 이름 '${bk.term}' 키워드로 등록`, why: `한 달에 약 ${m.toLocaleString("ko-KR")}번 검색됩니다. 비워 두면 다른 업체 광고에 손님을 뺏길 수 있습니다`, save: 0 });
    const left = items.filter((x) => !done.has(`${r.customer_id} ${x.itemId}`));
    if (left.length) out.push({ c, items: left, save: left.reduce((a, x) => a + x.save, 0) });
  }
  return out.sort((a, b) => b.save - a.save || b.items.length - a.items.length);
}
// 기간 일수가 숫자가 아닌 리포트는 시작 · 끝 날짜로 다시 셈 (12-27: 분석 쪽 오류로 날짜 목록이 들어와 광고비 한도 계산이 0일로 됨)
const fixDays = (rep) => (rep.period && !(typeof rep.period.days === "number" && rep.period.days > 0) ? { period: { ...rep.period, days: periodDays({ since: rep.period.since, until: rep.period.until }) } } : {});
// 같은 오류로 고객이 읽는 문장에 "최근 ['2026-12-26', …]일" 처럼 날짜 목록이 그대로 들어간 것도 날 수로 바꿈.
// 목록의 길이(상세 보고서 14일)가 아니라 리포트 기간(28일)을 씀, 문장의 금액은 기간 전체의 것
export const plainDays = (text, days) => String(text || "").replace(/\[(?:'\d{4}-\d{2}-\d{2}'(?:,\s*)?){2,}\]/g, () => String(days));
// 광고비를 쓰는데 '할 일' 표가 통째로 없는 리포트의 고객 번호 (할 일이 없으면 빈 표가 옴, 표 자체가 없으면 계산이 실패한 것)
export async function noPlanIds(db) {
  return (await D.all(db, `SELECT r.customer_id AS id FROM ads_reports r JOIN ads_clients c ON c.customer_id=r.customer_id
    WHERE c.last_cost > 0 AND r.updated_at > datetime('now','-2 days') AND CASE WHEN json_valid(r.json) THEN json_type(r.json,'$.plan') IS NULL ELSE 0 END ORDER BY c.last_cost DESC`)).map((x) => String(x.id));
}
export async function getReport(db, id) {
  const [r, hist] = await Promise.all([D.first(db, "SELECT json, updated_at FROM ads_reports WHERE customer_id=?", String(id)), historyOf(db, id)]);
  if (!r) return null;
  // halted = 광고가 통째로 멈춘 날들. 조치 효과를 '하루 평균'으로 견줄 때 이 날들은 나누는 날 수에서 뺌. zeroDays = 하루라도 0원인 날 모두
  const rep = parseReport(r.json);
  return rep && typeof rep === "object" ? { ...rep, halted: [...haltedDays(hist)], zeroDays: hist.filter((r) => !(Number(r.cost) > 0)).map((r) => String(r.date)) } : rep;
}
function parseReport(json) {
  try {
    let rep = JSON.parse(json);
    if (rep && rep.period && Array.isArray(rep.period.days)) rep = JSON.parse(plainDays(json, fixDays(rep).period.days));
    return rep && typeof rep === "object" ? { ...rep, ...fixDays(rep) } : rep; } catch { return null; }
}
// 여러 고객의 리포트를 몇 번만 물어 읽는다 (고객마다 따로 물으면 화면 한 번에 고객 수의 두 배만큼 묻는다). {번호: 리포트}
// halted · zeroDays 는 없다: 조치 효과를 재는 화면은 getReport 를 쓴다. 리포트가 커서 한 번에 다 읽지 않고 나눈다
const REPORTS_AT_ONCE = 6;
export async function getReports(db, ids) {
  const list = [...new Set(ids.map(String))], parts = [], out = new Map();
  for (let i = 0; i < list.length; i += REPORTS_AT_ONCE) parts.push(list.slice(i, i + REPORTS_AT_ONCE));
  for (const rows of await Promise.all(parts.map((p) => D.all(db, `SELECT customer_id, json FROM ads_reports WHERE customer_id IN (${p.map(() => "?").join(",")})`, ...p))))
    for (const r of rows) { const rep = parseReport(r.json); if (rep) out.set(String(r.customer_id), rep); }
  return out;
}

// 화면 · 자동 실행에 내보내는 모양 (옛 KV 대시보드와 같은 키 이름)
// 아침 실행 · 리허설이 받아 가는 고객 설정 전부. 지켜보기를 일찍 끝낸 고객도 알려 줌 (메일이 '손해 줄이기만 하는 중'이라고 잘못 말하지 않게)
// 지난달에 광고비를 썼는데 결산이 없는 네이버 고객 {ym, ids}. 1일 아침에 한 고객만 실패하면 아무 데도 보이지 않고 다시 만들지도 않았음.
// 이번 달에 새로 들어온 고객은 뺌 (우리가 맡기 전 달의 결산을 보내지 않게)
export async function missingMonth(db, now = Date.now()) {
  const d = new Date(now + 9 * 3600e3), first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), ym = new Date(first - DAY).toISOString().slice(0, 7);
  const rows = await D.all(db, `SELECT h.customer_id AS id FROM ads_history h JOIN ads_clients c ON c.customer_id=h.customer_id
    WHERE h.date>=? AND h.date<=? AND h.cost>0 AND COALESCE(c.managed,1)=1 AND c.added_at < ? AND NOT EXISTS (SELECT 1 FROM ads_monthly m WHERE m.customer_id=h.customer_id AND m.month=?) GROUP BY h.customer_id`,
    `${ym}-01`, `${ym}-31`, new Date(first - 9 * 3600e3).toISOString(), ym);
  return { ym, ids: new Set(rows.map((r) => String(r.id))) };
}
async function clientsOut(db) {
  const early = await warmEarlyIds(db), out = {}, rests = await restMap(db), miss = await missingMonth(db).catch(() => ({ ids: new Set() }));
  // 운영사가 '쉬는 중'으로 표시한 고객: 1시간 점검이 '클릭 0 · 잔액 바닥' 메일을 보내지 않게
  const resting = Object.keys(rests).some((k) => k[0] === "n") ? dropRest(rests, await costWindows(db).catch(() => new Map()), new Map()) : new Set();
  const plans = await restPlans(db), { offDoneMap } = await import("./restSwitch.js"), today0 = kstToday();
  // 콘솔에서 이미 다 꺼 둔 고객에게 '오늘 밤 꺼 주세요' 메일이 가지 않게, 쉬는 첫날 전까지는 일정을 넘기지 않음
  for (const [k, done] of Object.entries(await offDoneMap(db, plans).catch(() => ({})))) if (done && today0 < plans[k].from) delete plans[k];
  for (const r of await listClients(db)) out[r.customer_id] = { ...clientOut(r), ...(plans[`n${r.customer_id}`] ? { restPlan: plans[`n${r.customer_id}`] } : {}), autopilotWarmEarly: early.includes(String(r.customer_id)), ...(resting.has(String(r.customer_id)) ? { resting: true } : {}), ...(miss.ids.has(String(r.customer_id)) ? { noMonth: miss.ym } : {}),
    ...(r.autopilot && r.autopilot_plus ? { restGroups: await restGroups(db, r.customer_id).catch(() => null) } : {}) };
  return out;
}
// 지금 새 문구 · 홍보문구를 넣을 수 없는 광고그룹 (앞서 넣은 문구가 겨루는 중 · 최근 6일 안에 등록이 안 됨). 분석이 AI 문구를 쓸 그룹을 고를 때 뒤로 보냄.
// 분석은 노출이 큰 몇 곳만 고르는데 그곳들이 늘 막혀 있으면 뒤의 그룹은 영영 차례가 없었음 (12-28)
export async function restGroups(db, cid) {
  const fails = (await tryFails(db, cid)).ids(), gid = (x) => (/(?:^|[:|])(grp-[A-Za-z0-9-]+)/.exec(x) || [])[1];
  const copy = await testingGroups(db, cid), ext = new Set(fails.filter((x) => x.startsWith("ext:")).map(gid).filter(Boolean));
  for (const x of fails) if (x.startsWith("copyg:")) copy.add(gid(x));
  return { copy: [...copy].slice(0, 200), ext: [...ext].slice(0, 200), tried: await triedCopies(db, cid).catch(() => ({})) };
}
// 광고그룹마다 AI 가 넣어 봤지만 지금은 안 쓰는 새 문구 제목 (겨뤄서 진 것 · 반려 · 되돌림 · 지움, 최근 1년). 분석이 새 문구를 쓸 때 피하게 함.
// 예전엔 무엇이 졌는지 AI 에게 알려 주지 않아 같은 문구로 4주를 다시 겨룰 수 있었음 (12-30)
async function triedCopies(db, cid) {
  const rows = await D.all(db, `SELECT a.undone_at, a.apply_json, (SELECT b.op FROM ads_actions b WHERE b.customer_id=a.customer_id AND json_valid(a.apply_json) AND b.item_id=json_extract(a.apply_json,'$.objId')
      AND b.op IN ('off','del_ad') AND b.applied=1 AND b.undone_at='' ORDER BY b.id DESC LIMIT 1) AS ended
    FROM ads_actions a WHERE a.customer_id=? AND a.by_who='auto' AND a.op='add_ad' AND a.applied=1 AND a.done_at > ? ORDER BY a.id DESC LIMIT 300`,
    cid, new Date(Date.now() - 365 * DAY).toISOString());
  const out = {};
  for (const r of rows) {
    let ap = {};
    try { ap = JSON.parse(r.apply_json || "{}") || {}; } catch { continue; }
    if (!ap.adgroupId || !(r.undone_at || ap.rejected || r.ended)) continue;
    const list = (out[ap.adgroupId] = out[ap.adgroupId] || []);
    for (const t of [ap.afterValue, ...(Array.isArray(ap.fresh) ? ap.fresh : [])]) if (t && list.length < 30 && !list.includes(String(t))) list.push(String(t));
  }
  return out;
}
// 새 문구가 겨루는 중(4주)인 광고그룹
async function testingGroups(db, cid) {
  const recent = await D.all(db, `SELECT apply_json FROM ads_actions WHERE customer_id=? AND op='add_ad' AND applied=1 AND undone_at='' AND done_at > ?`, cid, await runningAgo(db, cid, COPY_TEST_DAYS));
  return new Set(recent.map((r) => { try { return String((JSON.parse(r.apply_json || "{}") || {}).adgroupId || ""); } catch { return ""; } }).filter(Boolean));
}
export function clientOut(r) {
  const o = {
    name: r.name, naverName: r.naver_name, loginId: r.login_id, email: r.email,
    margin: r.margin, organic: r.organic, minClicks: r.min_clicks, vat: !!r.vat, enabled: !!r.enabled, managed: isManaged(r),
    token: r.token, memo: r.memo, addedAt: r.added_at, frequency: r.frequency || "daily",
    phone: r.phone || "", alimtalk: !!r.alimtalk, metaAccountId: r.meta_account_id || "", googleCustomerId: r.google_customer_id || "",
    // 메일 발송을 켜지 않은 고객은 시작일이 비어 '시작 전 30일 비교'가 안 나왔음 → 자동 운영을 켠 날을 시작일로 봄 (운영사가 적은 날이 우선)
    startedAt: r.started_at || (r.autopilot ? String(r.autopilot_on_at || "").slice(0, 10) : ""), tuning: parseTuning(r.tuning), maxBid: Number(r.max_bid) || 0,
    convBasis: r.conv_basis || "purchase", refundRate: r.refund_rate === "" || r.refund_rate == null ? null : Number(r.refund_rate),
    productMargins: parseMargins(r.product_margins), experiment: !!r.experiment, autopilot: !!r.autopilot,
    autopilotPlus: !!r.autopilot_plus, autopilotOnAt: r.autopilot_on_at || "", goal: r.goal === "growth" ? "growth" : "profit", hasNaverKey: !!r.naver_creds,
    sentOn: r.sent_on || "",
    targetRoas: Number(r.target_roas) || 0, marginConfirmed: !!r.margin_confirmed,
    // 마진율을 모르는 고객, 시작 전 성과(기준선)로 판단. 마진을 확인하면 기준선은 쓰지 않음
    marginUnknown: !!r.margin_unknown && !r.margin_confirmed, baselineRoas: baselineRoasOf(r), baseline: parseBaseline(r.baseline),
    // 운영사가 직접 적은 업체명 키워드 ('없음' = 보호 안 함). 비어 있으면 엔진이 상호로 판단
    brandTerms: String(r.brand_terms || "").trim() ? (BRAND_NONE.test(String(r.brand_terms).trim()) ? [] : brandTerms(r)) : null,
    // 문의 추적(우리 코드), 열쇠 자체는 내보내지 않음. 자동 실행은 track 이 켜진 고객만 문의 수를 받아 감
    track: !!r.track_key, trackSeen: r.track_seen || "", leadValue: Number(r.lead_value) || 0, leadAlert: !!r.lead_alert,
    setupBrief: (() => { try { return r.setup_brief ? JSON.parse(r.setup_brief) : null; } catch { return null; } })(),
  };
  if (r.last_at) o.last = { at: r.last_at, cost: r.last_cost, profit: r.last_profit, sales: r.last_sales, alerts: r.last_alerts || 0 };
  return o;
}

// 광고주 목록 반영. 새 고객만 기본값으로 만들고, 있던 고객은 네이버 쪽 이름 · 아이디만 새로 고친다
// (운영사가 정한 이름 · 마진율 · 발송 여부는 절대 덮지 않는다).
//
// D1 은 요청 하나에 쿼리 수 상한이 있다. 광고주가 수백 곳이어도 몇 번에 끝나게 여러 줄을 한 번에 넣는다.
// 콘솔에서 삭제한 고객: 대행사 목록에 남아 있으면 한 시간 뒤 저절로 다시 들어오므로 번호를 적어 두고 건너뜀. '고객 추가'로 직접 넣으면 풀림
const REMOVED_KEY = "ads_removed_clients";
const removedIds = async (db) => { try { const v = JSON.parse((await D.getSetting(db, REMOVED_KEY)) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
export async function syncClients(db, list, { byHand = false } = {}) {
  const now = new Date().toISOString();
  const seen = new Map(), gone = await removedIds(db);
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c !== "object") continue;
    const id = String(c.id ?? "").replace(/\D/g, "").slice(0, 20);
    if (!id) continue;
    if (gone[id]) { if (!byHand) continue; delete gone[id]; await D.setSetting(db, REMOVED_KEY, JSON.stringify(gone)); }
    const loginId = cap(String(c.loginId ?? "").trim(), 100);
    const naverName = cap(String(c.name || c.loginId || id).trim(), 100) || id;
    seen.set(id, { id, naverName, loginId });
  }
  const before = new Set((await D.all(db, "SELECT customer_id FROM ads_clients")).map((r) => r.customer_id));
  const rows = [...seen.values()];
  const PER = 14; // 한 줄에 7칸 × 14줄 = 98, D1 의 바인딩 상한(100) 아래
  for (let i = 0; i < rows.length; i += PER) {
    const chunk = rows.slice(i, i + PER);
    const args = [];
    for (const r of chunk) args.push(r.id, r.naverName, r.naverName, r.loginId, newToken(), now, "");
    await D.run(db, `INSERT INTO ads_clients (customer_id, name, naver_name, login_id, token, added_at, email)
      VALUES ${chunk.map(() => "(?,?,?,?,?,?,?)").join(",")}
      ON CONFLICT(customer_id) DO UPDATE SET naver_name=excluded.naver_name,
        login_id=CASE WHEN excluded.login_id != '' THEN excluded.login_id ELSE ads_clients.login_id END`, ...args);
  }
  const addedIds = before.size ? rows.filter((r) => !before.has(r.id)).map((r) => r.id) : []; // 맨 처음 연동(전부 새것)은 빼고
  const added = rows.filter((r) => !before.has(r.id)).length;
  const clients = await clientsOut(db);
  return { added, addedIds, clients };
}

const numOr0 = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
// 실행 계획표(plan)의 같은 제안은 처음 나온 날을 이어 붙인다, '며칠째 안 한 제안'을 화면 · 메일에 보이려고.
// 엔진은 날마다 firstSeen=오늘 로 보내므로, 어제 저장본에 같은 id 가 있으면 그 날짜로 바꾼다.
export function carryPlan(prevJson, report) {
  const plan = report && Array.isArray(report.plan) ? report.plan : null;
  if (!plan || !plan.length) return null;
  let prev = [];
  try { const p = JSON.parse(prevJson || "{}"); prev = Array.isArray(p.plan) ? p.plan : Array.isArray(p.planSeen) ? p.planSeen : []; } catch { prev = []; }
  const seen = new Map(prev.filter((x) => x && x.id && x.firstSeen).map((x) => [String(x.id), String(x.firstSeen)]));
  const today = String(report.generatedAt || new Date().toISOString()).slice(0, 10);
  const out = {};
  for (const x of plan) {
    if (!x || !x.id) continue;
    const first = seen.get(String(x.id));
    if (first && /^\d{4}-\d{2}-\d{2}$/.test(first) && first < String(x.firstSeen || today)) x.firstSeen = first;
    const days = Math.round((Date.parse(today) - Date.parse(x.firstSeen || today)) / 86400000);
    x.pendingDays = Number.isFinite(days) && days > 0 ? days : 0;
    out[x.id] = { firstSeen: x.firstSeen || today, pendingDays: x.pendingDays };
  }
  return out;
}

// 주 1회(월요일)만 계산하는 결과. 리포트는 날마다 통째로 바뀌어, 월요일에 낸 결과가 화요일 아침이면 지워지고 있었음
// (12-24 작동 점검: 과거 검증 · 수요 예측 0곳) → 새 리포트에 없으면 지난번 것을 최대 8일 이어 붙임. 만든 날은 weeklyAt 에.
export const WEEKLY_KEYS = ["backtest", "demand"], WEEKLY_KEEP_DAYS = 8;
// 캠페인 하루 예산이 바뀐 것을 4주 동안 기억 {캠페인: {from, to, at}}. '예산을 낮춰 주세요' 같은 부탁이 정말 반영됐는지 리포트에서 바로 보이게 (12-30).
// 같은 날 다시 만든 리포트에서 또 바뀌면 처음 값부터 이어서, 원래대로 돌아오면 지움
const BUDGET_LOG_DAYS = 28;
export function carryBudget(prevJson, report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) return false;
  let prev = null;
  try { prev = JSON.parse(prevJson || "null"); } catch {}
  if (!report.campBudgets && prev && prev.budgetLog) { report.budgetLog = prev.budgetLog; report.campBudgets = prev.campBudgets; return true; }      // 하루 못 읽어도 잊지 않게
  const now = report.campBudgets || {}, was = (prev && prev.campBudgets) || {}, old = (prev && prev.budgetLog) || {}, log = {};
  const t = Date.parse(report.generatedAt || ""), today = kstToday(t > 0 ? t : Date.now());
  for (const id of Object.keys(now)) {
    const to = Number(now[id]), b = Number(was[id]), o = old[id] && dayNum(today) - dayNum(old[id].at) <= BUDGET_LOG_DAYS ? old[id] : null;
    if (b > 0 && to > 0 && b !== to) {
      const from = o && o.at === today ? Number(o.from) : b;
      if (from !== to) log[id] = { from, to, at: today };
    } else if (o && Number(o.to) === to) log[id] = o;
  }
  if (!Object.keys(log).length) return false;
  report.budgetLog = log;
  return true;
}
export function carryWeekly(prevJson, report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) return false;
  let prev = null;
  try { prev = JSON.parse(prevJson || "null"); } catch {}
  const ymd = (v) => { const s = String(v || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
  const today = ymd(report.generatedAt) || kstToday(), was = (prev && prev.weeklyAt) || {}, at = {};
  for (const k of WEEKLY_KEYS) {
    if (report[k]) { at[k] = today; continue; }
    const day = prev && prev[k] ? ymd(was[k]) || ymd(prev.generatedAt) : "";
    if (!day || dayNum(today) - dayNum(day) > WEEKLY_KEEP_DAYS) continue;
    report[k] = prev[k]; at[k] = day;
  }
  if (!Object.keys(at).length) return false;
  report.weeklyAt = at;
  return true;
}

// ── 기준선(마진율을 모르는 고객), 서비스 시작 전 성과. 리포트 합계에서 한 번 잡아 두고 그 뒤로는 바꾸지 않음(다시 잡기는 운영사 콘솔)
export const BASELINE_MIN_DAYS = 14, BASELINE_MIN_COST = 100000, BASELINE_MIN_CONV = 5, BASELINE_MIN_CLICKS = 100;
export const BASELINE_ROAS_MIN = 100, BASELINE_ROAS_MAX = 1500;     // 엔진(analyze.py)과 같은 범위, 밖이면 기준선으로 쓰지 않음
export function baselineFromReport(report) {
  const t = (report && report.totals) || {}, p = (report && report.period) || {};
  const cost = Number(t.cost) || 0, real = Number(t.real ?? t.sales) || 0, clk = Number(t.clk) || 0, imp = Number(t.imp) || 0, conv = Number(t.conv) || 0;
  if (!report || cost <= 0) return null;
  const mode = report.mode === "efficiency" || report.mode === "leads" ? report.mode : "profit";
  if (mode === "profit" ? real <= 0 : clk <= 0) return null;
  // 기준선은 충분한 데이터로만 (큰 주문 한 건 · 며칠치로 잡힌 기준선은 판단을 크게 비튼다)
  if ((Number(p.days) || 0) < BASELINE_MIN_DAYS || cost < BASELINE_MIN_COST) return null;
  if (mode === "profit" && (conv < BASELINE_MIN_CONV || real / cost * 100 < BASELINE_ROAS_MIN || real / cost * 100 > BASELINE_ROAS_MAX)) return null;
  if (mode !== "profit" && clk < BASELINE_MIN_CLICKS) return null;
  // 전환 추적이 없는 계정(efficiency) · 문의 기준(leads)은 매출을 모르니 클릭 효율(클릭당 비용 · 클릭률)로 기준선
  return { mode, roas: mode === "profit" ? Math.round(real / cost * 1000) / 10 : 0, ctr: imp ? Math.round(clk / imp * 10000) / 100 : 0, cvr: clk ? Math.round(conv / clk * 10000) / 100 : 0,
    cpa: conv ? Math.round(cost / conv) : 0, cpc: clk ? Math.round(cost / clk) : 0, since: cap(String(p.since || ""), 10), until: cap(String(p.until || ""), 10), at: kstToday() };
}
export function parseBaseline(v) {
  try {
    const b = v ? JSON.parse(v) : null, r = b ? Number(b.roas) : 0;
    return b && ((r >= BASELINE_ROAS_MIN && r <= BASELINE_ROAS_MAX) || (!(r > 0) && Number(b.cpc) > 0)) ? b : null;
  } catch { return null; }
}
// 기준선이 잡혀 있어 '마진 대신' 쓸 수 있는가 (매출 기준선 또는 클릭 효율 기준선)
export function hasBaseline(c) { return !!(c && c.margin_unknown && !c.margin_confirmed && parseBaseline(c.baseline)); }
export function baselineRoasOf(c) { const b = c && c.margin_unknown && !c.margin_confirmed ? parseBaseline(c.baseline) : null; return b ? Number(b.roas) : 0; }
// 체크를 켰는데 기준선이 아직 없으면 지금 있는 리포트로 잡음 (리포트도 없으면 첫 리포트가 들어올 때 saveReport 가 잡음)
export async function ensureBaseline(db, id) {
  const c = await D.first(db, "SELECT margin_unknown, margin_confirmed, baseline FROM ads_clients WHERE customer_id=?", String(id));
  if (!c || !c.margin_unknown || c.margin_confirmed || parseBaseline(c.baseline)) return;
  const r = await D.first(db, "SELECT json FROM ads_reports WHERE customer_id=?", String(id)).catch(() => null);
  let rep = null; try { rep = r ? JSON.parse(r.json) : null; } catch {}
  const b = baselineFromReport(rep);
  if (b) await D.run(db, "UPDATE ads_clients SET baseline=? WHERE customer_id=?", JSON.stringify(b), String(id));
}
// 전환 추적이 없을 때 잡은 기준선(클릭 효율)은 매출이 잡히기 시작하면 쓸 수 없음 → 매출 기준선이 잡힐 만큼 쌓이면 그것으로 바꿈
export async function rebaselineOnModeChange(db, id, report) {
  if (!report || (report.mode || "profit") !== "profit") return false;
  const c = await D.first(db, "SELECT margin_unknown, margin_confirmed, baseline FROM ads_clients WHERE customer_id=?", String(id));
  const cur = c && c.margin_unknown && !c.margin_confirmed ? parseBaseline(c.baseline) : null;
  if (!cur || cur.mode === "profit" || Number(cur.roas) > 0) return false;
  const b = baselineFromReport(report);
  if (!b || b.mode !== "profit") return false;
  await D.run(db, "UPDATE ads_clients SET baseline=? WHERE customer_id=?", JSON.stringify({ ...b, from: "mode-change" }), String(id));
  return true;
}
// 판단 기준(효율 · 이익 · 문의)이 바뀐 날을 남김. 12-19 한 고객: 전환이 잡혀 효율 → 이익으로 바뀐 날 자동 운영이 멈췄는데
// 그 '바뀜'이 어디에도 보이지 않아 다음 날에야 알았음. 이제 콘솔 맨 위에 7일 동안 보이고, 실행 기록에도 한 줄 남음
export const MODE_CHANGE_PREFIX = "modechg:";
// 효율 기준으로 판단하는 까닭, 판단 엔진(revate analyze.py EFF_REASONS)과 같은 이름. 12-22 한 고객: 매출이 잡히는데도
// 화면 · 기록에 '전환 추적 없음'으로 나와 잘못 이해하게 됨 → 정말 추적이 없을 때만 그렇게 말함
export const EFF_REASON = {
  fewConv: "전환이 아직 적어",
  noBaseline: "마진율을 모르고 매출이 광고비보다 적어",
  noValue: "전환에 제대로 된 매출 금액이 없어",
};
export const effTracked = (report) => !!(report && report.mode === "efficiency" && EFF_REASON[report.effReason]);
// 광고로 남은 돈을 잴 수 없는 계정: 클릭 값으로 판단(efficiency) · 문의 수로만 판단(leads, 문의 1건 가치를 모름). 둘 다 총 광고비를 늘리지 않음.
// 예전엔 문의 기준 계정에 이 규칙이 빠져 있어, 켜기 전보다 광고비가 35% 까지 늘었음 (12-28, 이어 돌리기 시험에서 발견)
export const noProfit = (report) => !!report && (report.mode === "efficiency" || report.mode === "leads");
export const effWhy = (report) => (report && report.mode === "leads" ? "문의 1건이 얼마의 가치인지 몰라" : effTracked(report) ? EFF_REASON[report.effReason] : "전환 추적이 없어");
// 콘솔 목록은 리포트를 읽지 않으므로 저장해 둔 값으로: 매출이 있거나 추적 점검이 '정상'이면 추적은 되는 것
export function clientTracked(c) {
  if (!c || !c.last_at) return false;
  if (c.last_mode !== "efficiency" || Number(c.last_sales) > 0) return true;
  try { return (JSON.parse(c.last_tracking || "null") || {}).status === "ok"; } catch { return false; }
}
const MODE_NAME = { efficiency: "클릭 효율", profit: "이익(매출)", leads: "문의" };
export async function noteModeChange(db, id, prev, report) {
  const to = report && ["efficiency", "leads"].includes(report.mode) ? report.mode : "profit";
  const from = prev && prev.last_at ? String(prev.last_mode || "profit") : "";
  if (!from || from === to) return null;
  const v = { from, to, fromName: MODE_NAME[from] || from, toName: (MODE_NAME[to] || to) + (to === "efficiency" ? `(${effWhy(report)})` : ""), at: kstToday() };
  await D.setSetting(db, MODE_CHANGE_PREFIX + id, JSON.stringify(v));
  return v;
}
export async function recentModeChanges(db, days = 7) {
  const rows = await D.all(db, "SELECT key, value FROM settings WHERE key LIKE ?", `${MODE_CHANGE_PREFIX}%`).catch(() => []);
  const since = dayNum(kstToday()) - days;
  const out = [];
  for (const r of rows) {
    let v = null; try { v = JSON.parse(r.value || "null"); } catch {}
    if (v && v.at && dayNum(v.at) >= since) out.push({ customerId: r.key.slice(MODE_CHANGE_PREFIX.length), ...v });
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
// 페이지에 있던 추적 코드가 사라졌나: 지난 리포트에는 있었는데 이번에는 페이지가 멀쩡히 열리는데도 없으면. 홈페이지를 고치다 코드가 빠지는 일이 흔한데,
// 28일 안에 전환이 한 건만 있어도 '추적 정상'으로 나와 매출이 끊긴 뒤에야 알 수 있었음 (12-26). 한 번은 우연히 덜 읽힐 수 있어 이틀째부터 알림.
const pageKey = (u) => { try { const x = new URL(String(u)); return x.hostname.toLowerCase() + x.pathname.replace(/\/+$/, ""); } catch { return ""; } };
export function trackLost(prevJson, report, today = kstToday()) {
  const t = report && report.tracking;
  if (!t || typeof t !== "object" || !Array.isArray(t.pages)) return false;
  let p = null;
  try { p = JSON.parse(prevJson || "null"); } catch {}
  const pt = (p && p.tracking) || {}, had = new Set((Array.isArray(pt.pages) ? pt.pages : []).filter((x) => x && x.wcs).map((x) => pageKey(x.url)));
  const since = new Map((Array.isArray(pt.lost) ? pt.lost : []).filter((x) => x && x.key).map((x) => [x.key, String(x.since || "")]));
  const lost = [];
  for (const x of t.pages) {
    const key = pageKey(x && x.url), st = Number(x && x.status) || 0;
    if (!key || x.wcs) continue;                                        // 다시 보이면 끝
    const opened = st >= 200 && st < 400 && !x.platform;
    if (since.has(key)) lost.push({ key, since: since.get(key) });      // 오늘 페이지가 안 열렸어도 세던 것은 이어 감
    else if (opened && had.has(key)) lost.push({ key, since: today });
  }
  if (!lost.length) return false;
  t.lost = lost;
  const sure = lost.filter((x) => x.since && x.since < today);
  if (sure.length) {
    const first = sure.map((x) => x.since).sort()[0];
    report.alerts = (Array.isArray(report.alerts) ? report.alerts : []).concat({ type: "trackLost", level: "주의",
      title: `광고 페이지 ${sure.length}곳에서 전환 추적 코드가 사라졌습니다`,
      detail: `${Number(first.slice(5, 7))}월 ${Number(first.slice(8, 10))}일부터 네이버 공통 스크립트(wcslog.js)가 보이지 않습니다. 홈페이지를 고치면서 빠졌을 수 있습니다. 다시 넣기 전까지 그 페이지의 주문은 광고 성과로 잡히지 않습니다. 페이지: ${sure.map((x) => x.key).slice(0, 3).join(", ")}` });
  }
  return true;
}
// '할 일' 표를 만들지 못한 날: 제안마다 처음 나온 날만 넘겨 둠, 다음 날 '며칠째 대기'가 처음부터 다시 세지지 않게
export function keepPlanSeen(prevJson, report) {
  if (!report || typeof report !== "object" || Array.isArray(report.plan)) return false;
  let p = {};
  try { p = JSON.parse(prevJson || "{}") || {}; } catch { return false; }
  const list = Array.isArray(p.plan) ? p.plan : Array.isArray(p.planSeen) ? p.planSeen : [];
  const seen = list.filter((x) => x && x.id && x.firstSeen).slice(0, 100).map((x) => ({ id: String(x.id), firstSeen: String(x.firstSeen) }));
  if (seen.length) report.planSeen = seen;
  return seen.length > 0;
}
export async function saveReport(db, id, report, text) {
  if (dropHoles(report)) text = JSON.stringify(report);
  const prevRow = report ? await D.first(db, "SELECT json FROM ads_reports WHERE customer_id=?", String(id)).catch(() => null) : null;
  const carried = carryPlan(prevRow && prevRow.json, report);
  const lost = trackLost(prevRow && prevRow.json, report);
  const kept = keepPlanSeen(prevRow && prevRow.json, report) | carryBudget(prevRow && prevRow.json, report);
  if (carryWeekly(prevRow && prevRow.json, report) || carried || lost || kept) text = JSON.stringify(report);
  if (prevRow && report) await spotHands(db, id, prevRow.json, report).catch((e) => console.error("ads hands:", e && e.message));
  const t = (report && report.totals) || {};
  const at = cap(String((report && report.generatedAt) || new Date().toISOString()), 40);
  await D.run(db, `INSERT INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,datetime('now'))
    ON CONFLICT(customer_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, String(id), text);
  // 경고(alerts)는 개수만 따로 둔다, 콘솔 목록에서 "손볼 고객" 이 한눈에 보이게
  const alerts = Array.isArray(report && report.alerts) ? report.alerts.length : 0;
  // 운영사에게만 보이는 점검 메모(diagnostics), 고객 대시보드에는 내보내지 않는다
  const diag = (Array.isArray(report && report.diagnostics) ? report.diagnostics : []).slice(0, 20).map((x) => cap(String(x), 300));
  await D.run(db, "UPDATE ads_clients SET last_at=?, last_cost=?, last_profit=?, last_sales=?, last_alerts=?, last_mode=?, last_diag=? WHERE customer_id=?",
    at, numOr0(t.cost), numOr0(t.profit), numOr0(t.sales), alerts, report && ["efficiency", "leads"].includes(report.mode) ? report.mode : "profit",
    diag.length ? JSON.stringify(diag) : "", String(id));
  await D.run(db, "UPDATE ads_clients SET last_tracking=?, last_backtest=? WHERE customer_id=?", trackingOf(report), backtestOf(report), String(id));
  if (noProfit(report)) await D.setSetting(db, EFF_AT + String(id), new Date().toISOString()).catch(() => {});
  await ensureBaseline(db, id);
  await rebaselineOnModeChange(db, id, report).catch(() => {});
  // 실행 계획표 합계, 운영 콘솔이 '지금 할 일을 모두 하면 한 달 약 얼마'로 보여 주고, 켜지 않아 놓치는 돈이 큰 고객을 위로 올린다
  const plan = Array.isArray(report && report.plan) ? report.plan.filter((x) => x && x.id) : [];
  const planMonth = Math.round(plan.reduce((a, x) => a + Math.max(numOr0(x.saveDay), numOr0(x.gainDay)), 0) * 30);   // 한 할 일의 두 효과를 겹쳐 세지 않게
  await D.run(db, "UPDATE ads_clients SET last_plan=?, last_plan_n=? WHERE customer_id=?", Math.min(planMonth, 1e10), plan.length, String(id));
  await updateExperiment(db, String(id), report).catch((e) => console.error("ads experiment:", e && e.message)); // 숫자 · 이름은 로그에 남기지 않는다
  // 날짜별 광고비 · 이익을 쌓는다 (같은 날짜는 덮어쓴다)
  const days = (Array.isArray(report && report.daily) ? report.daily : []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date))).slice(-62);
  for (let i = 0; i < days.length; i += 25) {
    const chunk = days.slice(i, i + 25), args = [];
    for (const d of chunk) args.push(String(id), String(d.date), numOr0(d.cost), numOr0(d.profit), numOr0(d.clk), numOr0(d.conv), numOr0(d.sales));
    await D.run(db, `INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES ${chunk.map(() => "(?,?,?,?,?,?,?)").join(",")}
      ON CONFLICT(customer_id, date) DO UPDATE SET cost=excluded.cost, profit=excluded.profit, clk=excluded.clk, conv=excluded.conv, sales=excluded.sales`, ...args);
  }
  await shadowRun(db, String(id), report).catch((e) => console.error("ads shadow:", e && e.message));
  return carried;
}

// ---------- 그림자 운영 ----------
// 자동 운영이 꺼진 고객(AI 관리는 켜짐)에게 '켜져 있었다면 오늘 했을 조치'를 기록만 하고(광고는 그대로),
// 4주 뒤 그 키워드의 다음 28일 성과로 판단이 맞았는지 채점한다. 판단 종류별 정확도 · '켰다면 아꼈을 손해'를 쌓아
// 실제 운영 고객의 판단 기준을 데이터로 다듬고, 영업 자료로 쓴다.
// 한계: 실제로 바꾸지 않았으므로 '바꿨다면 클릭이 얼마나 변했나'는 모른다, 판단이 맞았는지만 잰다.
export const SHADOW_SCORE_DAYS = 28;     // 리포트 판단 기간(28일)이 통째로 기록 뒤가 되도록
const SHADOW_LATE_DAYS = 7;              // 이보다 늦게 채점하면 지금 리포트는 '기록 바로 다음 4주'가 아님
const SHADOW_GAP_DAYS = 7;               // 같은 키워드 · 같은 조치는 7일에 한 번만 (실제 운영의 7일 잠금과 같게)
const SHADOW_MAX_PER_DAY = 60;
const SHADOW_MODES = ["profit", "efficiency"];
const SHADOW_EFF_MIN_CLK = 3, SHADOW_EFF_DEAR = 1.2;
export function shadowPlan(report, client) {
  client = withSite(client, report);
  if (!report || (report.mode && !SHADOW_MODES.includes(report.mode))) return [];     // 문의 기준 계정은 아직 채점할 수 없음
  const out = [];
  if (report.mode === "efficiency") {
    // 12-24: 매출을 모르는 계정(대부분)의 판단도 배움. 예전엔 이익을 재는 계정만 기록해서 학습에 들어오는 자료가 거의 없었음
    for (const i of Array.isArray(report.items) ? report.items : []) {
      if (!i || !/^nkw-/.test(String(i.id ?? ""))) continue;
      const op = i.verdict === "감액" ? "eff_down" : i.verdict === "증액" ? "eff_up" : "";
      if (op && !i.bidOnly) out.push({ itemId: String(i.id), op, name: String(i.name || "") });      // 입찰가만 한 칸 조정하는 것은 아래 채점(비싼가 · 싼가)으로 맞고 틀림을 가릴 수 없음
    }
    return out.slice(0, SHADOW_MAX_PER_DAY);
  }
  for (const p of stopPlan(report, client).plan.slice(0, AUTO_LIMIT.stop)) out.push({ itemId: p.itemId, op: "off", name: p.name });
  const offIds = new Set(out.map((x) => x.itemId));
  for (const i of Array.isArray(report.items) ? report.items : []) {
    if (!i || !/^nkw-/.test(String(i.id ?? "")) || offIds.has(String(i.id))) continue;
    const bid = Number(i.bid) || 0, sb = Number(i.suggestedBid) || 0;
    if (i.verdict === "증액" && bid > 0 && sb > bid) out.push({ itemId: String(i.id), op: "bid_up", name: String(i.name || "") });
    else if (i.verdict === "감액" && bid > 0 && sb > 0 && sb < bid && !isBrandKeyword(i.name, client, i))
      out.push({ itemId: String(i.id), op: "bid_down", name: String(i.name || "") });
  }
  return out.slice(0, SHADOW_MAX_PER_DAY);
}
// 기록 당시 판단이 맞았는가, 다음 28일 성과(지금 리포트의 같은 키워드)로
export function shadowScore(op, now) {
  if (!now) return { result: "gone", value: 0 };
  const profit = Number(now.profit) || 0;
  if (op === "off") return profit <= 0 ? { result: "right", value: Math.round(-profit) } : { result: "wrong", value: -Math.round(profit) };
  if (op === "bid_up") return profit > 0 ? { result: "right", value: 0 } : { result: "wrong", value: 0 };
  return ["감액", "중단 검토"].includes(now.verdict) || profit <= 0 ? { result: "right", value: 0 } : { result: "wrong", value: 0 };
}
// 효율 판단 채점: 다음 28일에도 그 키워드가 (자기를 뺀) 나머지 키워드보다 비쌌나 / 싸고 잘 눌렸나. 클릭이 3번도 안 되면 채점 안 함
// 지난 28주 실제 기록(12-24, 읽기만): '감액' 27건이 모두 다음 4주에도 20% 넘게 비쌌고, 판정하지 않은 키워드는 8~43% 만 그랬음
// 기록할 때부터 그 말(비싸다 · 싸다)이 맞지 않던 것은 다른 이유(1위 자리값 · 입찰가 한 칸 · 검색 의도)로 나온 판단: 채점하지 않음.
// 예전엔 이런 판단의 절반 넘게가 '틀림'으로 적혀, AI가 멀쩡한 판단까지 줄이게 배울 수 있었음 (12-30, 첫 채점 전에 발견)
export function shadowScoreEff(op, now, all, before = null) {
  if (!now || !(Number(now.clk) >= SHADOW_EFF_MIN_CLK)) return { result: "gone", value: 0 };
  const t = { cost: 0, clk: 0, imp: 0 };
  for (const i of all) if (i && /^nkw-/.test(String(i.id ?? "")) && String(i.id) !== String(now.id)) { t.cost += numOr0(i.cost); t.clk += numOr0(i.clk); t.imp += numOr0(i.imp); }
  if (!(t.clk > 0) || !(t.cost > 0)) return { result: "gone", value: 0 };
  const cpc = numOr0(now.cost) / Number(now.clk), avg = t.cost / t.clk;
  const was = before && Number(before.clk) > 0 ? numOr0(before.cost) / Number(before.clk) : 0;
  if (was > 0 && (op === "eff_down" ? was <= avg * SHADOW_EFF_DEAR : was > avg)) return { result: "gone", value: 0 };
  if (op === "eff_down") return { result: cpc > avg * SHADOW_EFF_DEAR ? "right" : "wrong", value: 0 };
  const ctr = numOr0(now.imp) > 0 ? Number(now.clk) / numOr0(now.imp) : 0;
  return { result: cpc <= avg && t.imp > 0 && ctr >= t.clk / t.imp ? "right" : "wrong", value: 0 };
}
// 채점해도 배울 것이 없는 기록 (01-02, 첫 채점 전에 발견)
//  · 그사이 사람이 그 키워드를 바꿈: 말대로 낮춰서 싸진 키워드가 '비싸다더니 틀림'으로 적혀, 따를수록 AI가 틀린 것이 됐음
//  · 같은 키워드 · 같은 판단을 4주 안에 이미 채점함: 매주 기록하므로 같은 손해가 네 번까지 더해지고, 키워드 5개로도 '20개 채점'이 찼음
async function shadowTouched(db, id, r, before, now) {
  const was = numOr0(before && before.bid), bid = numOr0(now && now.bid);
  if (was > 0 && bid > 0 && was !== bid) return true;
  if (await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND platform='naver' AND item_id=? AND done_at>=? LIMIT 1", id, r.item_id, new Date(`${r.day}T00:00:00+09:00`).toISOString())) return true;
  const since = new Date(Date.parse(r.day + "T00:00:00Z") - SHADOW_SCORE_DAYS * DAY).toISOString().slice(0, 10);
  return !!(await D.first(db, "SELECT id FROM ads_shadow WHERE customer_id=? AND item_id=? AND op=? AND id<>? AND day>? AND day<=? AND result IN ('right','wrong') LIMIT 1", id, r.item_id, r.op, r.id, since, r.day));
}
export async function shadowRun(db, id, report, today = kstToday()) {
  const client = await getClient(db, id);
  if (!client || !report || (report.mode && !SHADOW_MODES.includes(report.mode))) return { recorded: 0, scored: 0 };
  const eff = report.mode === "efficiency";
  const items = new Map((Array.isArray(report.items) ? report.items : []).filter(Boolean).map((i) => [String(i.id), i]));
  // 1) 채점: 기록한 지 28일 넘은 것
  const back = (day, n) => new Date(Date.parse(day + "T00:00:00Z") - n * DAY).toISOString().slice(0, 10);
  const due = back(today, SHADOW_SCORE_DAYS), late = back(due, SHADOW_LATE_DAYS);
  let scored = 0;
  for (const r of await D.all(db, "SELECT id, day, item_id, op, before_json FROM ads_shadow WHERE customer_id=? AND scored_at='' AND day<=? ORDER BY day, id LIMIT 300", id, due)) {
    const old = String(r.day) < late;
    if (!old && /^eff_/.test(r.op) !== eff) continue;       // 그사이 판단 기준이 바뀐 계정은 그 기준의 숫자가 없으므로 채점하지 않음
    let bf = null;
    try { bf = JSON.parse(r.before_json || "{}"); } catch {}
    const now = items.get(r.item_id);
    const sc = old || (await shadowTouched(db, id, r, bf, now)) ? { result: "gone", value: 0 }
      : eff ? shadowScoreEff(r.op, now, [...items.values()], bf) : shadowScore(r.op, now);
    await D.run(db, "UPDATE ads_shadow SET result=?, value=?, scored_at=? WHERE id=?", sc.result, sc.value, today, r.id);
    scored++;
  }
  // 2) 기록: 자동 운영이 꺼진 · AI 관리가 켜진 고객만 (켜진 고객은 실제 조치가 기록됨)
  let recorded = 0;
  if (!client.autopilot && isManaged(client)) {
    const since = new Date(Date.parse(today + "T00:00:00Z") - SHADOW_GAP_DAYS * DAY).toISOString().slice(0, 10);
    const recent = new Set((await D.all(db, "SELECT item_id, op FROM ads_shadow WHERE customer_id=? AND day>?", id, since)).map((r) => `${r.item_id}|${r.op}`));
    for (const p of shadowPlan(report, client)) {
      if (recent.has(`${p.itemId}|${p.op}`)) continue;
      const i = items.get(p.itemId) || {};
      const before = { cost: numOr0(i.cost), clk: numOr0(i.clk), profit: numOr0(i.profit), bid: numOr0(i.bid), suggestedBid: numOr0(i.suggestedBid), verdict: String(i.verdict || "") };
      await D.run(db, "INSERT INTO ads_shadow (customer_id, day, item_id, name, op, before_json) VALUES (?,?,?,?,?,?)", id, today, p.itemId, cap(p.name, 100), p.op, JSON.stringify(before));
      recorded++;
    }
  }
  return { recorded, scored };
}
// 콘솔용 요약, 고객별 · 전체: 기록 수 · 채점 수 · 맞은 비율(조치별) · 켰다면 아꼈을 손해(끄기 판단)
export async function shadowSummary(db) {
  const rows = await D.all(db, `SELECT customer_id, op, COUNT(*) AS n, SUM(CASE WHEN scored_at!='' AND result!='gone' THEN 1 ELSE 0 END) AS judged,
      SUM(CASE WHEN result='right' THEN 1 ELSE 0 END) AS ok, SUM(value) AS value FROM ads_shadow GROUP BY customer_id, op`).catch(() => []);
  const by = new Map(), all = { n: 0, judged: 0, ok: 0, value: 0, ops: {} };
  for (const r of rows) {
    const x = by.get(r.customer_id) || { n: 0, judged: 0, ok: 0, value: 0, ops: {} };
    by.set(r.customer_id, x);
    for (const t of [x, all]) {
      t.n += Number(r.n) || 0; t.judged += Number(r.judged) || 0; t.ok += Number(r.ok) || 0; t.value += Number(r.value) || 0;
      const o = t.ops[r.op] || (t.ops[r.op] = { n: 0, judged: 0, ok: 0 });
      o.n += Number(r.n) || 0; o.judged += Number(r.judged) || 0; o.ok += Number(r.ok) || 0;
    }
  }
  return { by, all };
}
// ---------- AI 관리 성적표 (계절 보정) ----------
// 자동 운영을 켠 날 앞 28일과 뒤(최대 28일, 구매가 늦게 잡히는 최근 2일 제외)의 하루 이익을 비교하고,
// 같은 기간 자동 운영이 꺼진 다른 고객들의 변화(가운데 값)를 빼서 계절 · 시장 전체 흐름을 걷어 낸다.
// 예: 이 고객 +30%, 같은 기간 다른 고객 +10% → 계절 보정 후 +20% 가 AI 몫.
export const SCORE_MIN_DAYS = 7;
const PEER_RUN_SHARE = 0.6;      // 비교 업체는 두 기간 모두 이만큼은 광고가 나갔어야 (주말만 쉬는 곳은 71%)
const median = (xs) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
async function windowStats(db, cid, since, until) {
  const r = await D.first(db, "SELECT COUNT(*) AS n, SUM(cost) AS cost, SUM(profit) AS profit, SUM(clk) AS clk, SUM(conv) AS conv, SUM(sales) AS sales FROM ads_history WHERE customer_id=? AND date>=? AND date<=?", cid, since, until).catch(() => null);
  return r && Number(r.n) ? { n: Number(r.n), cost: Number(r.cost) || 0, profit: Number(r.profit) || 0, clk: Number(r.clk) || 0, conv: Number(r.conv) || 0, sales: Number(r.sales) || 0 } : null;
}
// 평소 흔들리는 폭: 켜기 전 주별 기록(리포트 weeklyPast: [광고비, 클릭, 전환, 매출])에서 같은 길이 두 기간의 차이를 모아 냄 (하루 기준).
// 12-24 실제 계정 2곳에서 아무 일 없던 날로 재 보니 4주 이익이 앞 4주와 보통 76% 달랐음 → 이 폭의 2.5배를 넘을 때만 좋아졌다 · 나빠졌다고 말함 (헛판정 0~3%)
export const SCORE_SWING_X = 2.5, SCORE_SWING_MIN = 8;
export function pastSwing(weekly, days, valueOf, seen) {
  const all = (Array.isArray(weekly) ? weekly : []).filter(Array.isArray);
  const first = all.findIndex((w) => seen(w));                    // 추적을 달기 전(매출 · 전환이 아예 없던 때)은 평소가 아님
  const v = first < 0 ? [] : all.slice(first).map(valueOf), L = Math.max(1, Math.min(4, Math.round(days / 7)));
  const sums = v.map((_, i) => (i + L <= v.length ? v.slice(i, i + L).reduce((a, x) => a + x, 0) : null)).filter((x) => x != null);
  const diffs = sums.slice(L).map((x, i) => (x - sums[i]) / (7 * L));
  return diffs.length >= SCORE_SWING_MIN ? Math.sqrt(diffs.reduce((a, d) => a + d * d, 0) / diffs.length) : null;
}
async function weeklyPastOf(db, cid) {
  const wr = await D.first(db, "SELECT json_extract(json, '$.weeklyPast') AS w FROM ads_reports WHERE customer_id=?", cid).catch(() => null);
  try { const w = JSON.parse((wr && wr.w) || "[]"); return Array.isArray(w) ? w : []; } catch { return []; }
}
const swingVerdict = (perDay, swing) => (swing == null ? "" : Math.abs(perDay) <= SCORE_SWING_X * swing ? "usual" : perDay > 0 ? "up" : "down");
const shiftDay = (ymd, k) => new Date(Date.parse(ymd + "T00:00:00Z") + k * DAY).toISOString().slice(0, 10);
export async function aiScorecard(db, client, today = kstToday()) {
  const on = String((client && client.autopilot_on_at) || "");
  if (!client || !client.autopilot || !/^\d{4}-\d{2}-\d{2}$/.test(on)) return null;
  const lastDay = shiftDay(today, -2);
  const afterEnd = [shiftDay(on, 27), lastDay].sort()[0];
  const span = dayNum(afterEnd) - dayNum(on) + 1;
  if (span < SCORE_MIN_DAYS) return { pending: true, days: Math.max(0, span) };
  const bS = shiftDay(on, -span), bE = shiftDay(on, -1);           // 같은 길이로 맞춤
  const mine = await Promise.all([windowStats(db, client.customer_id, bS, bE), windowStats(db, client.customer_id, on, afterEnd)]);
  if (!mine[0] || !mine[1] || mine[0].n < span * 0.8 || mine[1].n < span * 0.8) return { pending: true, days: span, reason: "비교할 자료가 모자람" };
  // 광고가 통째로 멈춘 날은 빼고, 광고가 나간 날 수가 같아지게 많은 쪽을 줄여 맞춤 (충전이 끊긴 것을 AI 탓으로 채점하지 않게)
  const halted = [...haltedDays(await historyOf(db, client.customer_id))], off = (a, b) => halted.filter((d) => d >= a && d <= b).length;
  const ran = [span - off(bS, bE), span - off(on, afterEnd)], days = Math.min(...ran), skipped = span * 2 - ran[0] - ran[1];
  if (days < SCORE_MIN_DAYS) return { pending: true, days: Math.max(0, days), reason: "광고가 멈춘 날을 빼면 자료가 모자람" };
  mine.forEach((m, i) => { if (ran[i] > days) for (const k of ["cost", "profit", "clk", "conv", "sales"]) m[k] = (m[k] * days) / ran[i]; });
  // 매출을 모르는 계정(전환 추적 없음 · 금액 없음): '이익' = −광고비 라 줄이기만 해도 좋아 보임 → 이익으로 채점하지 않고
  // 광고비 · 클릭 · 전환을 그대로 보여 줌. 전환이 충분히 잡히면 확실히 줄었는지(우연 아닌지) 봄
  const weekly = await weeklyPastOf(db, client.customer_id);
  if (!(mine[0].sales > 0) && !(mine[1].sales > 0)) {
    const swing = pastSwing(weekly, days, (w) => Number(w[2]) || 0, (w) => Number(w[2]) > 0);
    const verdict = swingVerdict((mine[1].conv - mine[0].conv) / days, swing);
    return { days, skipped, before: mine[0], after: mine[1], basis: "activity", swing, verdict, warn: convDropped(mine[0].conv, mine[1].conv) && verdict !== "usual" };
  }
  // 광고비를 빼기 전 매출 1원의 이익 (마진 · 수수료), 매출이 있는 쪽 기간에서
  const g = mine[0].sales > 0 ? mine[0] : mine[1], rate = (g.profit + g.cost) / g.sales;
  const swing = pastSwing(weekly, days, (w) => (Number(w[3]) || 0) * rate - (Number(w[0]) || 0), (w) => Number(w[3]) > 0);
  const verdict = swingVerdict((mine[1].profit - mine[0].profit) / days, swing);
  const change = (a, b) => (Math.abs(a.profit) > 0 ? (b.profit - a.profit) / Math.abs(a.profit) : null);
  const my = change(mine[0], mine[1]);
  // 비교 고객 전부의 앞 · 뒤 기간을 한 번에 센다. 예전에는 고객마다 2번씩 차례로 물어, 고객이 많으면 콘솔이 그만큼 느려졌다.
  const peers = [];
  const peerRows = await D.all(db, `SELECT h.customer_id,
      SUM(CASE WHEN h.date<=? THEN 1 ELSE 0 END) AS n0, SUM(CASE WHEN h.date<=? THEN h.profit ELSE 0 END) AS p0,
      SUM(CASE WHEN h.date>=? THEN 1 ELSE 0 END) AS n1, SUM(CASE WHEN h.date>=? THEN h.profit ELSE 0 END) AS p1,
      SUM(CASE WHEN h.date<=? AND h.cost>0 THEN 1 ELSE 0 END) AS r0, SUM(CASE WHEN h.date>=? AND h.cost>0 THEN 1 ELSE 0 END) AS r1
    FROM ads_history h JOIN ads_clients c ON c.customer_id=h.customer_id
    WHERE c.autopilot=0 AND c.managed=1 AND c.customer_id!=? AND ((h.date>=? AND h.date<=?) OR (h.date>=? AND h.date<=?))
    GROUP BY h.customer_id`, bE, bE, on, on, bE, on, client.customer_id, bS, bE, on, afterEnd).catch(() => []);
  for (const r of peerRows) {
    const a = { n: Number(r.n0) || 0, profit: Number(r.p0) || 0 }, b = { n: Number(r.n1) || 0, profit: Number(r.p1) || 0 };
    if (Math.min(Number(r.r0), Number(r.r1)) < span * PEER_RUN_SHARE) continue;      // 광고가 멈춰 있던 업체의 이익 변화는 계절이 아님
    if (a.n && b.n && a.n >= span * 0.8 && b.n >= span * 0.8 && a.profit > 0) peers.push(change(a, b));
  }
  const peer = peers.length >= 3 ? median(peers) : null;
  return { days, skipped, before: mine[0], after: mine[1], swing, verdict, change: my, peer, peers: peers.length, adjusted: my != null && peer != null ? my - peer : null };
}
// 같은 길이 두 기간의 전환 수가 '확실히' 줄었나 (포아송: 차이 ÷ √합 이 −1.96 아래), 앞 기간 10건 이상 · 30% 넘게 줄었을 때만
export const CONV_DROP_MIN = 10, CONV_DROP_RATIO = 0.7;
export function convDropped(before, after) {
  const b = Number(before) || 0, a = Number(after) || 0;
  if (b < CONV_DROP_MIN || a >= b * CONV_DROP_RATIO) return false;
  return (a - b) / Math.sqrt(a + b) < -1.96;
}
// 결론부터: 평소 흔들리는 폭과 견준 말. 예전에는 '+40%'만 보여 우연한 차이도 AI 덕(탓)으로 읽혔음
function scoreVerdict(s) {
  const what = s.basis === "activity" ? "전환" : "이익";
  const w = s.swing == null ? "" : s.basis === "activity" ? `±${(Math.round(s.swing * SCORE_SWING_X * 10) / 10).toLocaleString("ko-KR")}건` : `±${Math.round(s.swing * SCORE_SWING_X).toLocaleString("ko-KR")}원`;
  if (s.verdict === "up") return ` → ${what}이 확실히 늘었음 (이 계정이 평소 오르내리는 폭 하루 ${w}보다 큼)`;
  if (s.verdict === "down") return ` → ${what}이 확실히 줄었음 (이 계정이 평소 오르내리는 폭 하루 ${w}보다 큼)`;
  if (s.verdict === "usual") return ` → 아직 좋아졌다 · 나빠졌다고 말할 수 없음 (이 계정이 평소 오르내리는 폭 하루 ${w} 안)`;
  return " → 평소 오르내리는 폭을 아직 몰라 결론은 보류 (참고 숫자)";
}
export function scorecardLine(s) {
  if (!s) return "";
  if (s.pending) return `AI 관리 성적표: 켠 지 ${s.days}일, ${SCORE_MIN_DAYS}일이 쌓이면 시작 전과 비교합니다${s.reason ? ` (${s.reason})` : ""}`;
  const gap = s.skipped ? ", 광고가 멈춘 날은 뺌" : "";
  if (s.basis === "activity") {
    const per = (n) => Math.round(n / Math.max(1, s.days)).toLocaleString("ko-KR");
    const one = (n) => (Math.round((n / Math.max(1, s.days)) * 10) / 10).toLocaleString("ko-KR");
    return `${s.warn ? "⚠ " : ""}AI 관리 성적표 (켠 뒤 ${s.days}일 vs 그 전 ${s.days}일${gap}, 매출을 몰라 이익으로는 채점하지 않음): 하루 광고비 ${per(s.before.cost)}원 → ${per(s.after.cost)}원`
      + ` · 클릭 ${per(s.before.clk)} → ${per(s.after.clk)} · 전환 ${one(s.before.conv)} → ${one(s.after.conv)}`
      + (s.warn ? " · 전환이 우연이 아닌 만큼 줄었음, 줄이는 조치는 쉼 (원인을 확인해 주세요)" : "") + scoreVerdict(s);
  }
  const pct = (x) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)}%`;
  const won = (n) => `${Math.round(n / Math.max(1, s.days)).toLocaleString("ko-KR")}원`;
  return `AI 관리 성적표 (켠 뒤 ${s.days}일 vs 그 전 ${s.days}일${gap}): 하루 이익 ${won(s.before.profit)} → ${won(s.after.profit)}`
    + (s.change != null ? ` (${pct(s.change)})` : "")
    + (s.peer != null ? ` · 같은 기간 다른 업체 ${s.peers}곳 ${pct(s.peer)} · 계절 보정 후 AI 몫 ${pct(s.adjusted)}` : " · 비교할 다른 업체가 3곳 미만이라 계절 보정 전 숫자") + scoreVerdict(s);
}

// ---------- 업체 간 학습 (그림자 운영 채점 → 모든 고객의 판단 기준) ----------
// 판단 종류마다 채점이 20개 이상 쌓이면: 자주 틀리는 판단은 기준을 엄격하게, 거의 맞는 판단은 조금 느슨하게.
//  입찰가 올리기: 맞음 55% 미만 → '증액' 문턱 +0.1 · 80% 이상 → −0.05
//  입찰가 낮추기: 맞음 55% 미만 → '감액' 문턱 −0.05(덜 낮춤) · 80% 이상 → +0.05
//  손해 키워드 끄기: 맞음 60% 미만 → 클릭이 100번 넘게 쌓인 키워드만 자동으로 끔
export const LEARN_MIN = 20;
export async function shadowLearning(db, save = true) {
  const { all } = await shadowSummary(db);
  const o = (k) => (all && all.ops[k]) || { judged: 0, ok: 0 };
  const acc = (x) => (x.judged >= LEARN_MIN ? x.ok / x.judged : null);
  const up = acc(o("bid_up")), down = acc(o("bid_down")), off = acc(o("off")), ed = acc(o("eff_down")), eu = acc(o("eff_up"));
  const out = { upAdj: up == null ? 0 : up < 0.55 ? 0.1 : up >= 0.8 ? -0.05 : 0, downAdj: down == null ? 0 : down < 0.55 ? -0.05 : down >= 0.8 ? 0.05 : 0,
    stopStrict: off != null && off < 0.6,
    // 효율 판단은 '조심하는 쪽'으로만 배움: 잘 맞는다고 기준을 풀지는 않음 (비싸다 ≠ 손해다, 시뮬레이션에서 클릭 15번 기준은 잘 관리된 계정에 손해)
    effDownStrict: ed != null && ed < 0.6, effUpOff: eu != null && eu < 0.5,
    basis: { bid_up: o("bid_up").judged, bid_down: o("bid_down").judged, off: o("off").judged, eff_down: o("eff_down").judged, eff_up: o("eff_up").judged },
    recorded: Object.values((all && all.ops) || {}).reduce((a, x) => a + (Number(x.n) || 0), 0) };
  if (save) await D.setSetting(db, "ads_learning", JSON.stringify(out)).catch(() => {});
  return out;
}

export const SHADOW_OPS = { off: "손해 키워드 끄기", bid_up: "입찰가 올리기", bid_down: "입찰가 낮추기", eff_down: "비싼 클릭 줄이기", eff_up: "잘 눌리는 키워드 올리기" };
// 콘솔 한 줄: 지금 무엇을 배우고 있고, 배운 것이 판단에 들어갔나
export function learningLine(all) {
  const ops = Object.entries((all && all.ops) || {});
  if (!ops.length) return "업체 간 학습: 아직 기록이 없음";
  const parts = ops.map(([k, o]) => `${SHADOW_OPS[k] || k} ${o.judged >= LEARN_MIN ? `맞음 ${Math.round((o.ok / o.judged) * 100)}% (판단에 반영 중)` : `채점 ${o.judged}/${LEARN_MIN}개`}`);
  return `업체 간 학습: ${parts.join(" · ")} · 판단 종류마다 ${LEARN_MIN}개가 채점되면 기준에 반영`;
}
export function shadowLine(s) {
  if (!s || !s.n) return "";
  const pct = (o) => (o.judged ? `${Math.round((o.ok / o.judged) * 100)}%` : "채점 전");
  const ops = Object.entries(s.ops).map(([k, o]) => `${SHADOW_OPS[k] || k} ${o.n}개(맞음 ${pct(o)})`).join(" · ");
  return `그림자 운영: 켜져 있었다면 한 조치 ${s.n}개, ${ops}${s.judged ? ` · 4주 뒤 채점 ${s.judged}개 중 ${Math.round((s.ok / s.judged) * 100)}% 맞음` : " · 첫 채점은 기록 4주 뒤"}${s.value > 0 ? ` · 켰다면 아꼈을 손해 약 ${Math.round(s.value).toLocaleString("ko-KR")}원` : ""}`;
}

export async function updateClientSettings(db, id, s) {
  await D.run(db, `UPDATE ads_clients SET mail_stop=CASE WHEN ?=1 OR email<>? THEN '' ELSE mail_stop END, name=?, email=?, margin=?, organic=?, min_clicks=?, vat=?, enabled=?, memo=?, frequency=?,
    phone=?, alimtalk=?, meta_account_id=?, google_customer_id=?, manager=?, max_bid=?, started_at=?, conv_basis=?, refund_rate=?, experiment=?, autopilot=?, autopilot_plus=?, goal=?, spend_guard=?, max_daily_cost=?, margin_confirmed=?, target_roas=?, margin_unknown=?, brand_terms=?,
    autopilot_on_at = CASE WHEN ?=1 AND autopilot=0 THEN ? WHEN ?=0 THEN '' ELSE autopilot_on_at END WHERE customer_id=?`,
    s.enabled ? 1 : 0, s.email, s.name, s.email, s.margin, s.organic, s.minClicks, s.vat ? 1 : 0, s.enabled ? 1 : 0, s.memo, s.frequency || "daily",
    s.phone || "", s.alimtalk ? 1 : 0, s.metaAccountId || "", s.googleCustomerId || "", s.manager || "", Number(s.maxBid) || 0, s.startedAt || "", s.convBasis || "purchase", s.refundRate ?? "", s.experiment ? 1 : 0, s.autopilot ? 1 : 0, s.autopilotPlus ? 1 : 0, s.goal === "growth" ? "growth" : "profit",
    Number(s.spendGuard) || SPEND_GUARD_DEFAULT, Number(s.maxDailyCost) || 0, s.marginConfirmed ? 1 : 0, Number(s.targetRoas) || 0, s.marginUnknown ? 1 : 0, String(s.brandTerms || ""),
    s.autopilot ? 1 : 0, kstToday(), s.autopilot ? 1 : 0, String(id));
}
// 메일의 '그만 받기' 상태: 'client'(고객이 끔, 설정에서 다시 켤 수 있음) · 'wrong'(남의 메일로 감, 운영사만 켬) · ''
export const mailStopOf = (c) => (c && !Number(c.enabled) ? String(c.mail_stop || "").split(":")[0] : "");
export const mailList = (c) => String((c && c.email) || "").split(/[;,]/).map((e) => e.trim()).filter(Boolean);
// 확인 메일에 넣는 '그만 받기' 전용 열쇠: 고객번호.해시. 리포트 링크(token)를 되짚어 낼 수 없고, 링크를 새로 발급하면 같이 바뀜
const mailKeyHash = async (c) => (await sha256Hex("mailstop:" + c.token)).slice(0, 40);
export const mailKeyOf = async (c) => `${c.customer_id}.${await mailKeyHash(c)}`;
export async function getClientByMailKey(db, key) {
  const m = /^(\d{1,20})\.([0-9a-f]{40})$/.exec(String(key || ""));
  const c = m && await getClient(db, m[1]);
  return c && c.token && timingSafeEqual(await mailKeyHash(c), m[2]) ? c : null;
}
// 고객이 주소를 처음 적었을 때 한 통. 주소가 틀렸을 수 있으니 리포트 링크 · 숫자는 넣지 않는다
export async function sendMailConfirm(env, db, c, to, origin) {
  const { mailShell } = await import("./email.js"), { sendAdsMail } = await import("./adsOutbox.js");
  if (!origin) return { skipped: true };
  const e = (x) => String(x || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  const stop = `${origin}/ads/mail/${await mailKeyOf(c)}`;
  return sendAdsMail(env, db, { cid: c.customer_id, kind: "confirm", to, subject: `[유어팀 광고 리포트] ${String(c.name || "").replace(/[\r\n]+/g, " ")} 리포트를 이 주소로 보내 드립니다`,
    html: mailShell("이 주소로 광고 리포트를 보내 드립니다",
      `<p><b>${e(c.name)}</b> 광고 리포트의 받는 주소로 이 메일이 등록되었습니다. ${isManaged(c) ? "다음 아침 분석부터 보내 드립니다." : "담당자가 AI 관리를 켜면 보내 드립니다."}</p>
       <p>맞다면 아무것도 하지 않으셔도 됩니다. 메일이 스팸함에 있었다면 '스팸 아님'을 눌러 주세요.</p>
       <p><b>등록한 적이 없으신가요?</b> 아래를 누르고 '제 메일이 아니에요'를 골라 주시면 더 보내지 않습니다.</p>
       <p><a href="${e(stop)}">제가 등록한 것이 아니에요 · 메일 그만 받기</a></p>`,
      "유어팀 광고 리포트", "광고 성과 숫자와 리포트 주소는 안전을 위해 이 메일에 넣지 않았습니다.") });
}
// one = 여러 주소 중 그만 받을 한 곳(없으면 모두) · wrong = 남의 메일로 갔음 · leads = 새 문의 알림 메일도 끔
export async function stopMail(db, c, { one = "", wrong = false, leads = true } = {}) {
  const list = mailList(c);
  await D.run(db, "DELETE FROM ads_outbox WHERE customer_id=? AND claimed_at='' AND (?='' OR to_addr=?) AND (?=1 OR kind='confirm')", c.customer_id, one, one, one || leads || wrong ? 1 : 0).catch(() => {});   // 아직 안 나간 메일도 거둠
  if (one && list.length > 1 && list.includes(one)) {
    const r = await db.prepare("UPDATE ads_clients SET email=? WHERE customer_id=? AND email=?").bind(list.filter((e) => e !== one).join(", "), c.customer_id, c.email).run();
    return r.meta.changes ? { ok: true, left: list.length - 1 } : { error: "그 사이 주소가 바뀌었습니다. 화면을 새로 열어 다시 해 주세요." };
  }
  await D.run(db, "UPDATE ads_clients SET enabled=0, mail_stop=CASE WHEN enabled=1 OR ?=1 THEN ? ELSE mail_stop END, lead_alert=CASE WHEN ?=1 THEN 0 ELSE lead_alert END WHERE customer_id=?",
    wrong ? 1 : 0, `${wrong ? "wrong" : "client"}:${kstToday()}`, leads || wrong ? 1 : 0, c.customer_id);
  return { ok: true, left: 0 };
}
export async function rotateClientToken(db, id) {
  const t = newToken();
  await D.run(db, "UPDATE ads_clients SET token=? WHERE customer_id=?", t, String(id));
  return t;
}

// ---------- 연동 키 ----------
export async function issueSyncToken(db) {
  const token = "ytads_" + newToken(24); // 앞머리로 '무슨 키인지' 가 GitHub 화면에서도 읽히게
  await D.setSetting(db, SYNC_HASH_KEY, await sha256Hex(token));
  await D.setSetting(db, SYNC_AT_KEY, new Date().toISOString());
  return token;
}
export async function checkSyncToken(db, request) {
  const h = request.headers.get("authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
  if (!m || m[1].length < 16 || m[1].length > 200) return false;
  const want = await D.getSetting(db, SYNC_HASH_KEY);
  if (!want) return false;
  // 원문끼리가 아니라 지문끼리 비교한다, 길이가 늘 같아 상수 시간 비교가 그대로 성립한다.
  return timingSafeEqual(await sha256Hex(m[1]), want);
}

// ---------- 자동 실행 연동 API (/ads/api/*) ----------
// 폼 · CSRF · 세션 체계 밖이다(index.js 에서 그보다 먼저 갈라진다). Bearer 연동 키로만 들어온다.
const NO_STORE = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const jres = (obj, status = 200) => json(obj, status, NO_STORE);

export async function handleApi({ env, db, url, request }) {
  const path = url.pathname.replace(/\/+$/, "");
  const m = request.method;
  if (!(await checkSyncToken(db, request))) {
    return jres({ error: "연동 키가 맞지 않습니다. 운영사 콘솔 → 광고 리포트에서 발급한 키를 DASHBOARD_TOKEN 에 넣어 주세요." }, 401);
  }
  // 구글 광고 (googleAds.js): 계정 목록 · 열쇠 · 리포트 올리기
  if (path.startsWith("/ads/api/gads/")) {
    const { handleGadsApi } = await import("./googleAds.js");
    const res = await handleGadsApi({ env, db, path, method: m, request, readJson, jres });
    return res || jres({ error: "없는 주소입니다." }, 404);
  }
  // 메타 광고 (metaAds.js): 계정 목록 · 열쇠 · 리포트 올리기
  if (path.startsWith("/ads/api/meta/")) {
    const { handleMetaApi } = await import("./metaAds.js");
    const res = await handleMetaApi({ env, db, path, method: m, request, readJson, jres });
    return res || jres({ error: "없는 주소입니다." }, 404);
  }
  if (path === "/ads/api/clients/sync") {
    if (m !== "POST") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const body = await readJson(request, 2_000_000);
    if (body.error) return jres({ error: body.error }, body.status);
    const out = await syncClients(db, body.value && body.value.clients);
    await D.setSetting(db, SYNC_LAST_KEY, new Date().toISOString());
    const ag = cleanAgency(body.value && body.value.agency);
    if (ag) await D.setSetting(db, AGENCY_KEY, JSON.stringify({ ...ag, at: new Date().toISOString() }));
    // 네이버에서 관리 권한을 새로 받은 업체, 다음 날 아침까지 기다리지 않게 그 업체만 시험 분석을 바로 요청
    // (시험 = 메일은 운영사에게만 · 광고는 안 바꿈). 운영사가 걸어 둔 요청이 있으면 그 요청에 덧붙이거나(일부 고객) 그대로 둠(전체)
    if (out.addedIds && out.addedIds.length) await requestNewClients(db, out.addedIds).catch(() => {});
    delete out.addedIds;
    if (url.searchParams.get("mode") === "send") await D.setSetting(db, SEND_LAST_KEY, new Date().toISOString());
    // 업체 간 학습: 그림자 운영 채점(모든 업체)으로 판단 기준을 조정해 자동 실행에 알려 줌
    out.learning = await shadowLearning(db).catch(() => null);
    return jres(out);
  }
  if (path === "/ads/api/outbox/claim" || path === "/ads/api/outbox/done") {
    if (m !== "POST") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const O = await import("./adsOutbox.js");
    if (path.endsWith("/claim")) return jres({ mails: await O.claimOutbox(db) });
    const body = await readJson(request, 2000);
    if (body.error) return jres({ error: body.error }, body.status);
    return jres(await O.finishOutbox(db, body.value || {}));
  }
  if (path === "/ads/api/configs") {
    // 엔진 리허설용: 고객 설정을 읽기만 (sync 처럼 고객을 등록하거나 '마지막 실행' 시각을 바꾸지 않음)
    if (m !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const clients = await clientsOut(db);
    const [learning, pulse] = await Promise.all([shadowLearning(db, false).catch(() => null), featurePulse(db).catch((e) => ({ error: cap(String((e && e.message) || e), 120) }))]);
    return jres({ clients, learning, pulse });
  }
  if (path === "/ads/api/gate-preview") {
    // 엔진 리허설용: '이 리포트가 오면 자동 운영이 무엇을 쉬겠나'를 저장 · 실행 없이 판정만 (마진 · 기준선 · 판단 기준)
    if (m !== "POST") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const body = await readJson(request, 2_000_000);
    if (body.error) return jres({ error: body.error }, body.status);
    const v = body.value || {};
    const c = await getClient(db, String(v.customerId || ""));
    if (!c) return jres({ error: "없는 고객입니다." }, 404);
    const tasks = {};
    for (const t of AUTOPILOT_TASKS) tasks[t] = marginGate(c, v.report || null, t);
    const expand = c.autopilot ? await expandPreview(db, c).catch((e) => ({ error: String((e && e.name) || "오류") })) : null;
    const copy = c.autopilot && v.adIds ? await copyPreview(env, db, c, v.adIds).catch((e) => ({ error: String((e && e.name) || "오류") })) : null;
    const promo = c.autopilot && v.adIds ? await promoPreview(env, db, c).catch((e) => ({ error: String((e && e.name) || "오류") })) : null;
    const added = c.autopilot && v.adIds ? await addedStatus(env, db, c).catch((e) => ({ 오류: { [String((e && e.name) || "오류")]: 1 } })) : null;
    return jres({ autopilot: !!c.autopilot, tasks, expand, copy, promo, added, contractBreak: Object.values(tasks).includes(CONTRACT_BREAK) });
  }
  if (path === "/ads/api/managed-count") {
    // 아침 실행이 묶음 수를 정하려고, 'AI 관리' 고객 수만 (키 · 이름 없음)
    if (m !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const r = await D.first(db, "SELECT COUNT(*) AS n FROM ads_clients WHERE managed=1").catch(() => null);
    return jres({ n: Number((r && r.n) || 0) });
  }
  if (path === "/ads/api/live") {
    // 1시간마다 이상 감지가 읽은 지금 잔액 · 오늘 광고비 {rows: {고객번호: {biz, cost}}}
    if (m !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const body = await readJson(request, 60000);
    if (body.error) return jres({ error: body.error }, body.status);
    return jres({ ok: true, saved: await saveLive(db, body.value && body.value.rows) });
  }
  if (path === "/ads/api/run-summary") {
    // 실제 실행의 묶음마다 '분석 · 실패 · 자동 운영' 수를 알려 줌 → 콘솔 맨 위 '오늘 아침 실행 결과'
    if (m !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const body = await readJson(request, 20000);
    if (body.error) return jres({ error: body.error }, body.status);
    const v = body.value || {};
    const day = String(v.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return jres({ error: "date 는 YYYY-MM-DD" }, 400);
    const n = (x) => Math.max(0, Math.min(100000, Math.round(Number(x) || 0)));
    const shard = n(v.shard), shards = Math.max(1, Math.min(16, n(v.shards) || 1));
    let cur = null;
    try { cur = JSON.parse((await D.getSetting(db, RUN_SUMMARY_KEY)) || "null"); } catch {}
    if (!cur || cur.date !== day) cur = { date: day, shards, parts: {} };
    cur.shards = shards;
    cur.parts[String(shard)] = { targets: n(v.targets), ok: n(v.ok), failed: n(v.failed), auto: n(v.auto), skipped: n(v.skipped), at: new Date().toISOString() };
    if (v.total != null) cur.total = n(v.total);
    if (day === kstToday()) await import("./adsFail.js").then((F) => F.saveFails(db, v.fails)).catch((e) => console.error("ads fails:", e && e.message));
    await D.setSetting(db, RUN_SUMMARY_KEY, JSON.stringify(cur));
    if (day === kstToday() && Object.keys(cur.parts).length >= shards) await savePulse(db, day).catch((e) => console.error("ads pulse:", e && e.message));
    return jres({ ok: true });
  }
  if (path === "/ads/api/credentials") {
    // 자동 실행이 광고 계정마다 그 계정의 키로 부르도록, 'AI 관리' 켜진 고객 중 키를 저장한 곳만, 연동 키로만
    // (예전엔 '메일 발송'이 켜진 고객만 내줘서, 발송을 아무도 안 켠 날은 아침 실행이 아무 고객도 보지 않았음)
    if (m !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const out = [];
    // ?all=1, 시험 실행: 발송을 아직 안 켠 계정의 키도 (그 실행은 메일을 운영사에게만 보내고 광고를 바꾸지 않음)
    const everyone = url.searchParams.get("all") === "1";
    for (const c of await D.all(db, `SELECT customer_id, name, naver_creds FROM ads_clients WHERE ${everyone ? "" : "managed=1 AND "}naver_creds != ''`)) {
      const k = await openCreds(env, c.naver_creds, c.customer_id);
      if (k) out.push({ customerId: c.customer_id, name: c.name, apiKey: k.apiKey, secret: k.secret });
    }
    // 운영사 콘솔 '키와 연결'에 넣은 대행사 키도 함께, 네이버 키를 GitHub 에 또 넣지 않아도 되게
    const agency = naverAdsReady(env) && /^\d{3,20}$/.test(String(env.NAVER_ADS_CUSTOMER_ID || "").trim())
      ? { customerId: String(env.NAVER_ADS_CUSTOMER_ID).trim(), apiKey: String(env.NAVER_ADS_API_KEY).trim(), secret: String(env.NAVER_ADS_SECRET).trim() } : null;
    // 네이버 검색어 트렌드(수요 예측용). 새 방식(네이버 클라우드 NAVER API HUB) 열쇠가 있으면 그것을, 없으면 예전 개발자센터 열쇠를 함께 보냄.
    // 두 방식은 주소와 머리글이 달라 hub 표시로 구분 (개발자센터 쪽은 데이터랩 권한이 켜진 앱이어야 하고, 2027-06-30 에 끝난다고 알려짐)
    const { withStoredKeys } = await import("./keys.js");
    const k = await withStoredKeys(env, db, db);
    const pair = (id, secret) => (String(id || "").trim() && String(secret || "").trim()
      ? { clientId: String(id).trim(), clientSecret: String(secret).trim() } : null);
    const hub = pair(k.NAVER_HUB_ID, k.NAVER_HUB_SECRET);
    const dl = hub ? { ...hub, hub: true } : pair(k.NAVER_SEARCH_ID, k.NAVER_SEARCH_SECRET);
    // 모든 고객 키를 내주는 곳이라 꺼낼 때마다 기록을 남김 (연동 키가 새면 운영 기록에서 바로 보이게, 키 값은 남기지 않음)
    await D.logAudit(db, { associationId: null, userId: null, actorName: "자동 실행(연동 키)", action: "ads.credentials",
      detail: `네이버 키 ${out.length}개 꺼냄${everyone ? " (시험 실행)" : ""}` }).catch(() => {});
    return jres({ accounts: out, ...(agency ? { agency } : {}), ...(dl ? { datalab: dl } : {}) }, 200);
  }
  if (path === "/ads/api/run-request") {
    // GitHub 의 '지금 실행' 확인 작업이 10분마다 묻는다. GET = 기다리는 요청, POST = 시작했으니 지움
    if (m === "GET") {
      let req = null;
      try { req = JSON.parse((await D.getSetting(db, RUN_REQ_KEY)) || "null"); } catch {}
      const fresh = req && Date.now() - Date.parse(req.at) < DAY;          // 하루 넘은 요청은 버림
      return jres({ request: fresh && !req.startedAt ? { mode: req.mode, learn: !!req.learn, at: req.at, ...(req.only ? { only: req.only } : {}) } : null });
    }
    if (m === "POST") {
      let req = null;
      try { req = JSON.parse((await D.getSetting(db, RUN_REQ_KEY)) || "null"); } catch {}
      const b = await readJson(request, 10_000);
      const at = b && b.value && b.value.at;
      // 시작한 그 요청에만 '시작함'을 찍음 (그 사이 운영사가 새로 누른 요청을 덮지 않게)
      if (req && !req.startedAt && (!at || at === req.at)) await D.setSetting(db, RUN_REQ_KEY, JSON.stringify({ ...req, startedAt: new Date().toISOString() }));
      return jres({ ok: true });
    }
    return jres({ error: "지원하지 않는 요청입니다." }, 405);
  }
  if (path === "/ads/api/actions") {
    if (m !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const since = url.searchParams.get("since") || "";
    if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) return jres({ error: "since 는 YYYY-MM-DD 형식이어야 합니다." }, 400);
    return jres({ actions: await actionsFeed(db, since) });
  }
  // 문의 추적 요약, 키워드별 광고 방문 · 문의 수 (adsTrack.js)
  const lm = /^\/ads\/api\/leads\/(\d{1,20})$/.exec(path);
  if (lm) {
    if (m !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const since = url.searchParams.get("since") || "", until = url.searchParams.get("until") || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return jres({ error: "since · until 은 YYYY-MM-DD" }, 400);
    const c = await getClient(db, lm[1]);
    if (!c) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    if (!c.track_key) return jres({ installed: false });
    const [sum, wins] = await Promise.all([leadSummary(db, c.customer_id, since, until), winsSummary(db, c.customer_id, until)]);
    return jres({ installed: !!c.track_seen, ...sum, wins });
  }
  const tm = /^\/ads\/api\/clients\/(\d{1,20})\/tuning$/.exec(path);
  if (tm) {
    if (m !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getClient(db, tm[1]))) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    const body = await readJson(request, 20000);
    if (body.error) return jres({ error: body.error }, body.status);
    const t = cleanTuning(body.value);
    if (t.error) return jres({ error: t.error }, 400);
    await D.run(db, "UPDATE ads_clients SET tuning=? WHERE customer_id=?", JSON.stringify(t.value), tm[1]);
    return jres({ ok: true, tuning: t.value });
  }
  // 자동 실행이 고객 한 곳을 다 처리(리포트 · 자동 운영 · 메일)하면 '오늘 보냄'을 남김, 실행이 도중에 죽어 예비 실행이
  // 같은 묶음을 다시 돌아도, 이미 받은 고객은 건너뛰게 (고객마다 따로 기록)
  const sm = /^\/ads\/api\/clients\/(\d{1,20})\/sent$/.exec(path);
  if (sm) {
    if (m !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const body = await readJson(request, 1000);
    if (body.error) return jres({ error: body.error }, body.status);
    const day = String((body.value && body.value.date) || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return jres({ error: "date 는 YYYY-MM-DD" }, 400);
    if (!(await getClient(db, sm[1]))) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    await D.run(db, "UPDATE ads_clients SET sent_on=? WHERE customer_id=?", day, sm[1]);
    return jres({ ok: true });
  }
  // 1시간마다 이상 감지가 '돈 새는 키워드'를 찾도록, 자동 운영 고객의 최근 리포트 키워드(업체명 · 늘리는 중인 키워드 제외)와 평소 하루 광고비
  const wm = /^\/ads\/api\/clients\/(\d{1,20})\/watch-items$/.exec(path);
  if (wm) {
    if (m !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const c = await getClient(db, wm[1]);
    return jres({ items: c ? runawayWatchItems(c, await getReport(db, c.customer_id)) : [] });
  }
  const rw = /^\/ads\/api\/autopilot\/(\d{1,20})\/runaway$/.exec(path);
  if (rw) {
    if (m !== "POST") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const c = await getClient(db, rw[1]);
    if (!c) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    const body = await readJson(request, 20000);
    if (body.error) return jres({ error: body.error }, body.status);
    return jres(await runawayRun(env, db, c, (body.value && body.value.items) || []));
  }
  const am = /^\/ads\/api\/autopilot\/(\d{1,20})\/(undo|bids|abtest|negatives|shift|copy|expand|budget)$/.exec(path);
  if (am) {
    if (m !== "POST") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const c = await getClient(db, am[1]);
    if (!c) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    return jres(await autopilotRun(env, db, c, am[2]));
  }
  const nm = /^\/ads\/api\/notify\/(\d{1,20})$/.exec(path);
  if (nm) {
    if (m !== "POST") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const c = await getClient(db, nm[1]);
    if (!c) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    const body = await readJson(request, 20000);
    if (body.error) return jres({ error: body.error }, body.status);
    return jres(await sendAlimtalk({ env, db, url }, c, body.value));
  }
  const mm = /^\/ads\/api\/reports\/(\d{1,20})\/monthly\/([^/]+)$/.exec(path);
  if (mm) {
    if (m !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!validMonth(mm[2])) return jres({ error: "달은 YYYY-MM 형식이어야 합니다." }, 400);
    if (!(await getClient(db, mm[1]))) return jres({ error: "등록되지 않은 고객입니다." }, 404);
    const body = await readJson(request, REPORT_MAX_BYTES);
    if (body.error) return jres({ error: body.error }, body.status);
    if (!body.value || typeof body.value !== "object" || Array.isArray(body.value)) return jres({ error: "리포트 형식이 아닙니다." }, 400);
    // 8일에 숫자만 다시 맞춘 것: '다음 달에 먼저 할 일'은 1일에 메일로 보낸 것 그대로 둠
    const old = body.value.settledOn ? await getMonthly(db, mm[1], mm[2]).catch(() => null) : null;
    if (old && Array.isArray(old.next) && old.next.length) body.text = JSON.stringify({ ...body.value, next: old.next });
    await D.run(db, `INSERT INTO ads_monthly (customer_id, month, json, updated_at) VALUES (?,?,?,datetime('now'))
      ON CONFLICT(customer_id, month) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, mm[1], mm[2], body.text);
    return jres({ ok: true });
  }
  const rm = /^\/ads\/api\/reports\/(\d{1,20})$/.exec(path);
  if (rm) {
    if (m !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getClient(db, rm[1]))) return jres({ error: "등록되지 않은 고객입니다. 고객 목록 반영(sync)을 먼저 하세요." }, 404);
    const body = await readJson(request, REPORT_MAX_BYTES);
    if (body.error) return jres({ error: body.error }, body.status);
    if (!body.value || typeof body.value !== "object" || Array.isArray(body.value)) return jres({ error: "리포트 형식이 아닙니다." }, 400);
    const prev = await D.first(db, "SELECT last_mode, last_at FROM ads_clients WHERE customer_id=?", rm[1]).catch(() => null);
    const plan = await saveReport(db, rm[1], body.value, body.text);
    const modeChanged = await noteModeChange(db, rm[1], prev, body.value).catch(() => null);
    return jres({ ok: true, ...(plan ? { plan } : {}), ...(modeChanged ? { modeChanged } : {}) });
  }
  return jres({ error: "없는 주소입니다." }, 404);
}

async function readJson(request, max) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > max) return { error: "내용이 너무 큽니다.", status: 413 };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > max) return { error: "내용이 너무 큽니다.", status: 413 };
  try { return { value: JSON.parse(text), text }; } catch { return { error: "JSON 형식이 아닙니다.", status: 400 }; }
}

// ---------- 운영사 콘솔 동작 (POST, 폼 + CSRF) ----------
const HERE = "/super/ads";
const audit = (ctx, action, detail) =>
  D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action, detail }).catch(() => {});

// 고객 직접 추가, 네이버 '관리 중인 광고주' 목록에 안 뜨는 계정(요즘 흔한 '광고 계정마다 키' 구조)을 손으로 넣는다.
// 키를 같이 넣으면 저장 전에 그 키로 이 계정을 실제로 읽어 봄 (틀린 키를 넣어 두고 다음 날 아침에 알게 되지 않게).
// 키 없이 번호만 넣으면 고객 링크(⚙ 설정)로 고객이 직접 키를 넣게 할 수 있다.
// 광고 계정 전용 키를 네이버가 거절했을 때, 가장 흔한 원인은 '다른 계정(대행사 · 유어팀)의 키'를 넣은 것
export function keyRejectMsg(t) {
  if (t.status === 401 || t.status === 403)
    return "네이버가 이 키와 광고 계정 번호의 짝을 거절했습니다. 키는 반드시 그 광고 계정의 주인(계정 책임자)이 자기 계정의 "
      + "'도구 → API 사용 관리'에서 만든 것이어야 합니다 (대행사 계정에서 만든 키는 이 칸에 맞지 않습니다). "
      + "광고 계정 번호는 그 화면의 CUSTOMER_ID 와 같아야 합니다.";
  return `네이버가 이 키를 받지 않았습니다 (${t.error || t.status}).`;
}

// 유어팀(대행사) 키로 이 광고 계정이 열리나
export const agencyOpens = async (env, id) => naverAdsReady(env) && (await naverCall(env, id, "GET", "/ncc/campaigns")).ok;
export async function superAdsAdd(ctx) {
  const { db, form } = ctx;
  const id = String(form.get("customer_id") || "").replace(/[\s-]/g, "");
  if (!/^\d{3,20}$/.test(id)) return back(`${HERE}#add`, "광고 계정 번호(CUSTOMER_ID)는 숫자로 넣어 주세요. 네이버 광고 화면 오른쪽 위 계정 이름 옆 번호입니다.", true);
  const name = cap(String(form.get("name") || "").trim(), 100);
  const nk = String(form.get("naver_api_key") || "").trim(), ns = String(form.get("naver_secret") || "").trim();
  let sealed = "";
  // 유어팀(대행사) 키로 이미 열리는 고객이면 고객 키가 필요 없음. 예전 안내는 '대행사 키로는 열 수 없다'고 단정해, 열리는 고객에게도 키를 받아 오게 했음 (12-31)
  const viaAgency = () => agencyOpens(ctx.env, id);
  let agencyOk = false;
  if (nk || ns) {
    if (!/^[\w+/=-]{8,300}$/.test(nk) || !/^[\w+/=-]{8,300}$/.test(ns))
      return back(`${HERE}#add`, "네이버 키는 액세스라이선스와 비밀키 두 칸을 모두, 공백 없이 넣어 주세요. (아직 추가하지 않았습니다)", true);
    const t = await naverCall(ctx.env, id, "GET", "/ncc/campaigns", { creds: { apiKey: nk, secret: ns } });
    if (t.ok) sealed = await sealCreds(ctx.env, { apiKey: nk, secret: ns }, id);
    else {
      agencyOk = (t.status === 401 || t.status === 403) && await viaAgency();
      if (!agencyOk) return back(`${HERE}#add`, keyRejectMsg(t)
        + (naverAdsReady(ctx.env) && (t.status === 401 || t.status === 403) ? " 유어팀(대행사) 키로도 열어 봤지만 이 계정은 아직 연결돼 있지 않습니다. 네이버에서 유어팀 계정의 '관리 중인 광고주'로 연결되면 고객 키 없이도 됩니다." : "")
        + " (아직 추가하지 않았습니다)", true);
    }
  } else agencyOk = await viaAgency();
  const existed = await getClient(db, id);
  if (!existed) {
    await syncClients(db, [{ id, name: name || id }], { byHand: true });
    // 새로 넣은 고객은 다음 날 아침까지 기다리지 않게, 그 고객만 시험 분석을 바로 요청 (메일은 운영사에게만 · 광고는 안 바꿈)
    await requestRun(db, { mode: "test", only: id, by: (ctx.user && ctx.user.name) || "" }).catch(() => {});
    try { const { kickAds } = await import("./adsKick.js"); await kickAds(ctx.env); } catch {}
  }
  // 이미 있던 고객: 사람이 붙인 이름은 바꾸지 않음. 예전엔 번호를 잘못 넣으면 다른 고객의 이름이 조용히 바뀌고, 누구로 등록돼 있는지도 안 알려 줌 (12-31)
  const plain = !existed || [id, existed.login_id, ""].includes(String(existed.name || "")) || (existed.name === existed.naver_name && /^[\w.@-]+$/.test(existed.name));
  const rename = !!name && plain && name !== (existed && existed.name);
  if (rename) await D.run(db, "UPDATE ads_clients SET name=? WHERE customer_id=?", name, id);
  if (sealed) await D.run(db, "UPDATE ads_clients SET naver_creds=? WHERE customer_id=?", sealed, id);
  await audit(ctx, existed ? "광고고객수정" : "광고고객추가", `고객번호 ${id}${sealed ? " · 키 저장" : ""}`);
  const msg = existed
    ? `이 광고 계정 번호(${id})는 이미 '${existed.name || id}' 이름으로 목록에 있습니다.${sealed ? " 새 키로 바꿨습니다." : nk && agencyOk ? " 넣으신 키는 맞지 않아 저장하지 않았고, 유어팀(대행사) 연결로 열리는 계정이라 그대로 두셔도 됩니다."
      : agencyOk ? " 유어팀(대행사) 연결로 열리는 계정이라 고객 키는 필요 없습니다." : existed.naver_creds ? " 고객 키가 저장돼 있습니다." : " 아직 열 수 있는 키가 없습니다, 고객 링크(⚙ 설정)로 키를 받아 주세요."}`
      + (rename ? ` 이름을 '${name}'(으)로 바꿨습니다.` : name && name !== existed.name ? ` 이름은 그대로 두었습니다. '${name}' 과 다른 곳이면 광고 계정 번호를 다시 확인하고, 같은 곳이면 고객 카드 설정의 '표시 이름'에서 바꿔 주세요.` : "")
      + (isManaged(existed) ? " AI 관리가 켜져 있습니다." : " AI 관리는 꺼져 있습니다, 고객 카드에서 켜면 매일 아침 분석합니다.")
    : `추가했습니다.${sealed ? " 키도 확인하고 잠가 두었습니다." : agencyOk ? " 유어팀(대행사) 연결로 이미 열리는 계정이라 고객 키는 필요 없습니다." : " 키는 아래 고객 설정이나 고객 링크(⚙ 설정)에서 넣으면 됩니다."}`
      + " 받을 메일 · 마진율을 넣고 '발송'을 켜면 다음 날 아침부터 리포트가 나갑니다.";
  return back(`${HERE}#c-${id}`, msg, false);
}

// 분석용 데이터 내려받기, 서비스 개선(기준값 조정 · 효과 검증)을 위해 운영사가 내려받아 전달하는 파일.
// 고객을 '고객1 · 고객2'로 바꾸고 이름 · 로그인 아이디 · 메일 · 전화 · 고객 링크 · 키는 넣지 않는다.
// 리포트 본문에 섞여 있을 수 있는 고객 이름 · 번호 · 아이디도 별칭으로 바꾼다. 광고 숫자와 키워드는 분석에 필요해 그대로 둔다.
export async function superAdsExport(ctx) {
  const { db } = ctx;
  const parse = (t) => { try { return JSON.parse(t || "null"); } catch { return null; } };
  // 표마다 한 번만 읽고 고객별로 나눔 (고객 수만큼 쿼리를 돌리면 D1 한도에 걸림)
  const clients = await D.all(db, "SELECT * FROM ads_clients ORDER BY added_at, customer_id");
  const reports = new Map((await D.all(db, "SELECT customer_id, json, updated_at FROM ads_reports")).map((r) => [r.customer_id, r]));
  const group = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.customer_id)) m.set(r.customer_id, []); m.get(r.customer_id).push(r); } return m; };
  const hist = group(await D.all(db, "SELECT customer_id, date, cost, profit FROM ads_history ORDER BY customer_id, date"));
  const acts = group(await D.all(db, `SELECT customer_id, platform, level, campaign, item_name, action, op, by_who, applied, done_at, undone_at, before_json, apply_json
    FROM ads_actions ORDER BY id DESC LIMIT 50000`));
  const months = group(await D.all(db, "SELECT customer_id, month, json FROM ads_monthly ORDER BY customer_id, month"));
  const out = [];
  for (const [i, c] of clients.entries()) {
    const alias = `고객${i + 1}`;
    // 고객을 알아볼 수 있는 값: 통째로 같으면 별칭으로. 숫자(고객번호 · 전화)는 통째로 같을 때만, 금액 속 숫자를 건드리지 않게.
    // 글자 이름은 4자 이상이고 숫자만이 아닐 때만 문장 속에서도 바꿈 (짧은 이름이 '원목가구' 같은 키워드를 망가뜨리지 않게)
    const rep = reports.get(c.customer_id), repData = rep ? parse(rep.json) : null;
    const brandWord = String((repData && repData.brandKeyword && repData.brandKeyword.term) || "");      // 이름의 앞부분만 딴 말이라 석 자여도 가림
    const shops = [...(Array.isArray(repData && repData.placeNames) ? repData.placeNames : []), (repData && repData.siteName) || "", brandWord].map(String);     // 플레이스 · 광고 페이지에서 읽은 가게 이름도 이름
    const exact = new Set([...shops, c.name, c.naver_name, c.login_id, c.email, c.phone, c.token, c.customer_id, c.meta_account_id, c.google_customer_id]
      .map((v) => String(v || "").trim()).filter(Boolean));
    const inner = [...shops, c.name, c.naver_name, c.login_id, c.email]
      .map((v) => String(v || "").trim()).filter((v) => (v.length >= 4 || (v.length === 3 && v === brandWord)) && !/^\d+$/.test(v)).sort((x, y) => y.length - x.length);
    const scrub = (v, key) => {
      if (Array.isArray(v)) return v.map((x) => scrub(x, key));
      if (v && typeof v === "object") {
        const o = {};
        for (const [k, x] of Object.entries(v)) {
          if (/^(url|urls|final|finalUrl|link|landing)$/i.test(k)) continue;      // 고객 사이트 주소는 뺌
          o[k] = scrub(x, k);
        }
        return o;
      }
      if (typeof v === "number") return String(v) === String(c.customer_id) ? alias : v;
      if (typeof v !== "string") return v;
      const t = v.trim();
      if (exact.has(t)) return alias;
      let r = v;
      for (const n of inner) r = r.split(n).join(alias);
      if (c.customer_id && r.includes(String(c.customer_id))) r = r.replace(new RegExp(`(^|\\D)${String(c.customer_id)}(?!\\d)`, "g"), `$1${alias}`);
      return r;
    };
    const row = {
      alias,
      settings: { margin: c.margin, marginConfirmed: !!c.margin_confirmed, organic: c.organic, minClicks: c.min_clicks, vat: !!c.vat,
        goal: c.goal, convBasis: c.conv_basis, enabled: !!c.enabled, frequency: c.frequency, autopilot: !!c.autopilot,
        autopilotPlus: !!c.autopilot_plus, autopilotOnAt: c.autopilot_on_at, spendGuard: c.spend_guard, maxDailyCost: c.max_daily_cost,
        maxBid: c.max_bid, experiment: !!c.experiment, startedAt: c.started_at, addedAt: c.added_at, lastMode: c.last_mode,
        tuning: parse(c.tuning), productMargins: parse(c.product_margins), refundRate: c.refund_rate },
      last: { at: c.last_at, cost: c.last_cost, profit: c.last_profit, sales: c.last_sales, alerts: c.last_alerts,
        diag: parse(c.last_diag), tracking: parse(c.last_tracking), backtest: parse(c.last_backtest) },
      history: (hist.get(c.customer_id) || []).map(({ customer_id, ...r }) => r),
      actions: (acts.get(c.customer_id) || []).slice(0, 2000).map(({ customer_id, ...a }) => ({ ...a, before_json: parse(a.before_json), apply_json: parse(a.apply_json) })),
      report: rep ? { updatedAt: rep.updated_at, data: repData } : null,
      monthly: (months.get(c.customer_id) || []).map((m) => ({ month: m.month, data: parse(m.json) })),
    };
    out.push(scrub(row));
  }
  await audit(ctx, "광고분석자료내려받기", `고객 ${out.length}곳`);
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), clients: out }), { headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "content-disposition": `attachment; filename="ads-analysis-${day}.json"` } });
}

export async function superAdsSave(ctx) {
  const { db, form, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const s = normalizeSettings(form, c);
  await updateClientSettings(db, c.customer_id, s);
  // 마진율을 모름 → 기준선(시작 전 성과). '기준선 다시 잡기'를 체크하면 지금 리포트로 새로 잡음
  if (s.marginUnknown && form.get("rebaseline") === "1") await D.run(db, "UPDATE ads_clients SET baseline='' WHERE customer_id=?", c.customer_id);
  if (s.marginUnknown) await ensureBaseline(db, c.customer_id);
  // 처음 발송을 켠 날을 '서비스 시작일'로 (비어 있을 때만), 서비스 전 30일과 비교하는 효과 증명이 자동으로 생기게
  await D.run(db, "UPDATE ads_clients SET started_at=? WHERE customer_id=? AND enabled=1 AND started_at=''", kstToday(), c.customer_id);
  // 실험을 껐다 다시 켜면 예전 대조군 명단은 버리고 새로 시작 (새 대조군이 예전 명단 탓에 보호받지 못하던 것)
  if (!c.experiment && s.experiment) await D.run(db, "DELETE FROM ads_experiments WHERE customer_id=?", c.customer_id);
  await audit(ctx, "광고리포트설정", `고객번호 ${c.customer_id}`);
  // 광고 계정 전용 네이버 키, 두 칸을 다 채웠을 때만 바꾸고, 화면에는 다시 보여 주지 않는다
  const nk = String(form.get("naver_api_key") || "").trim(), ns = String(form.get("naver_secret") || "").trim();
  if (form.get("naver_creds_clear") === "1") {
    await D.run(db, "UPDATE ads_clients SET naver_creds='' WHERE customer_id=?", c.customer_id);
    await audit(ctx, "광고계정키삭제", `고객번호 ${c.customer_id}`);
  } else if (nk || ns) {
    if (!/^[\w+/=-]{8,300}$/.test(nk) || !/^[\w+/=-]{8,300}$/.test(ns))
      return back(`${HERE}#c-${c.customer_id}`, "네이버 키는 액세스라이선스와 비밀키 두 칸을 모두, 공백 없이 넣어 주세요. (다른 설정은 저장했습니다)", true);
    await D.run(db, "UPDATE ads_clients SET naver_creds=? WHERE customer_id=?", await sealCreds(ctx.env, { apiKey: nk, secret: ns }, c.customer_id), c.customer_id);
    await audit(ctx, "광고계정키저장", `고객번호 ${c.customer_id}`);
  }
  const note = (s.badEmails.length ? ` 형식이 틀린 메일 ${s.badEmails.length}개는 빼고 저장했습니다.` : "")
    + (s.badFields.length ? ` ${s.badFields.join(" · ")} 형식이 맞지 않아 그 칸은 바꾸지 않았습니다.` : "")
    + (c.margin_confirmed && !s.marginConfirmed && form.get("margin_confirmed") === "1"
      ? " 마진을 바꿔 '확인함'을 풀었습니다, 고객에게 새 마진을 확인한 뒤 다시 체크해 저장해 주세요 (그때까지 자동 운영은 쉼)." : "");
  return back(`${HERE}#c-${c.customer_id}`, `저장했습니다.${note}`, !!note);
}

export async function superAdsRotate(ctx) {
  const { db, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  await rotateClientToken(db, c.customer_id);
  await audit(ctx, "광고리포트링크교체", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, "새 링크를 만들었습니다. 예전 링크로는 이제 볼 수 없습니다.");
}

// ---------- 쿠팡 (운영사가 보고서 엑셀을 올린다) ----------
// 쿠팡은 광고 데이터를 자동으로 가져오는 공개 API 가 없다. 운영사 콘솔에서 엑셀을 고르면
// 운영사 브라우저가 계산(public/js/ads-analyze.js)을 끝내고 결과 JSON 만 보낸다, 원본 파일은 서버로 오지 않는다.
export const COUPANG_MAX_BYTES = 1_000_000;
export async function getCoupang(db, id) {
  const r = await D.first(db, "SELECT json FROM ads_coupang_reports WHERE customer_id=?", String(id));
  if (!r) return null;
  try { return JSON.parse(r.json); } catch { return null; }
}
// 브라우저가 보낸 결과를 검사한다. 모양이 맞지 않으면 저장하지 않는다(화면이 깨진 채로 고객에게 가지 않게).
export function checkCoupang(text) {
  const s = String(text || "");
  if (!s) return { error: "보낼 결과가 없습니다. 파일을 다시 골라 주세요." };
  if (new TextEncoder().encode(s).length > COUPANG_MAX_BYTES) return { error: "결과가 너무 큽니다(1MB 초과)." };
  let v;
  try { v = JSON.parse(s); } catch { return { error: "결과 형식이 아닙니다." }; }
  if (!v || typeof v !== "object" || Array.isArray(v) || !v.totals || typeof v.totals !== "object") return { error: "쿠팡 분석 결과가 아닙니다." };
  for (const k of ["campaigns", "products", "keywords", "daily", "summary", "targetRoas"]) {
    if (v[k] != null && !Array.isArray(v[k])) return { error: "쿠팡 분석 결과가 아닙니다." };
  }
  // 요약은 짧은 문장 몇 개뿐, 큰 글을 넣어 AI 질문 비용을 키우지 못하게 자름
  if (Array.isArray(v.summary)) v.summary = v.summary.slice(0, 20).map((x) => cap(String(x), 300));
  for (const k of ["totals", "settings", "byVerdict", "period"]) if (v[k] != null && JSON.stringify(v[k]).length > 5000) return { error: "쿠팡 분석 결과가 아닙니다." };
  v.uploadedAt = new Date().toISOString(); // 올린 시각은 서버 시계로
  return { value: v };
}
export async function saveCoupang(db, id, v) {
  const text = JSON.stringify(v);
  await D.run(db, `INSERT INTO ads_coupang_reports (customer_id, json, updated_at) VALUES (?,?,datetime('now'))
    ON CONFLICT(customer_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, String(id), text);
  const t = v.totals || {};
  await D.run(db, "UPDATE ads_clients SET coupang_at=?, coupang_cost=?, coupang_profit=? WHERE customer_id=?",
    v.uploadedAt, numOr0(t.cost), numOr0(t.profit), String(id));
}
export async function deleteCoupang(db, id) {
  await D.run(db, "DELETE FROM ads_coupang_reports WHERE customer_id=?", String(id));
  await D.run(db, "UPDATE ads_clients SET coupang_at='', coupang_cost=0, coupang_profit=0 WHERE customer_id=?", String(id));
}

export async function superAdsCoupang(ctx) {
  const { db, form, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const r = checkCoupang(form.get("report"));
  if (r.error) return back(`${HERE}#c-${c.customer_id}`, r.error, true);
  await saveCoupang(db, c.customer_id, r.value);
  await audit(ctx, "광고리포트쿠팡올림", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, "쿠팡 보고서를 반영했습니다. 고객사 대시보드의 '쿠팡' 탭에 바로 보입니다.");
}
export async function superAdsCoupangDelete(ctx) {
  const { db, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  await deleteCoupang(db, c.customer_id);
  await audit(ctx, "광고리포트쿠팡삭제", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, "쿠팡 보고서를 지웠습니다.");
}

// ---------- 월말 보고서 ----------
export const validMonth = (ym) => /^(\d{4})-(0[1-9]|1[0-2])$/.test(String(ym || "")) && Number(String(ym).slice(0, 4)) >= 2000;
export async function getMonthly(db, id, ym) {
  const r = await D.first(db, "SELECT json FROM ads_monthly WHERE customer_id=? AND month=?", String(id), String(ym));
  if (!r) return null;
  try { return JSON.parse(r.json); } catch { return null; }
}
// 광고를 쉰 달(광고비 0원)의 결산은 고객 화면 · 보낼 목록에 띄우지 않는다. 합계가 안 적힌 예전 것은 그대로 보임
export const MONTH_RAN = "COALESCE(json_extract(json,'$.totals.cost'),1)>0";
export const listMonths = async (db, id) =>
  (await D.all(db, `SELECT month FROM ads_monthly WHERE customer_id=? AND ${MONTH_RAN} ORDER BY month DESC LIMIT 36`, String(id))).map((r) => r.month);
export async function monthsByClient(db) {
  const out = {};
  for (const r of await D.all(db, `SELECT customer_id, month FROM ads_monthly WHERE ${MONTH_RAN} ORDER BY month DESC`)) (out[r.customer_id] ||= []).push(r.month);
  return out;
}

// ---------- 추천 실행 기록 (조치함) ----------
export const ACTIONS = ["입찰가 낮춤", "입찰가 올림", "광고 끔", "기타"];
export const OP_OF = { "입찰가 낮춤": "bid_down", "입찰가 올림": "bid_up", "광고 끔": "off", "기타": "other" };
export const CLIENT_MARKS_PER_DAY = 30;
const DAY = 86400000;
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const dayNum = (ymd) => Math.floor(Date.parse(String(ymd).slice(0, 10) + "T00:00:00Z") / DAY);
const ymdOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

// 쿠팡 항목에는 번호가 없어 '묶음|캠페인|이름' 을 열쇠로 쓴다 (화면 스크립트도 같은 식으로 만든다)
export const coupangKey = (group, i) => `${group}|${i.campaign || ""}|${i.name || ""}`.slice(0, 300);
const COUPANG_GROUPS = ["keywords", "products", "campaigns"];
function periodDays(p) {
  if (p && Number(p.days) > 0) return Number(p.days);
  if (p && p.since && p.until) { const d = dayNum(p.until) - dayNum(p.since) + 1; if (d > 0) return d; }
  return 14;
}
function periodOf(platform, report, coupang) {
  const src = platform === "coupang" ? coupang : report;
  if (!src) return null;
  const p = src.period || {};
  const days = periodDays(p);
  const until = p.until || String(src.generatedAt || src.uploadedAt || "").slice(0, 10);
  const since = p.since || (until ? ymdOf(dayNum(until) - days + 1) : "");
  return { since, until, days };
}
export function findItem(platform, report, coupang, itemId) {
  const id = String(itemId || "");
  if (platform === "coupang") {
    if (!coupang) return null;
    for (const g of COUPANG_GROUPS) for (const i of Array.isArray(coupang[g]) ? coupang[g] : []) if (coupangKey(g, i) === id) return { ...i, level: g };
    return null;
  }
  if (!report) return null;
  for (const list of [report.items, report.shoppingProducts, report.campaigns]) {
    for (const i of Array.isArray(list) ? list : []) if (i && String(i.id ?? "") === id && id) return i;
  }
  // 문구 A/B 에서 진 광고 · 예산이 일찍 떨어지는 캠페인도 적용 대상이다
  for (const t of Array.isArray(report.adTests) ? report.adTests : []) {
    if (t && id && String(t.loserAdId ?? "") === id) return { id, name: `진 문구: ${t.loser || ""}`, campaign: t.campaign || "", adgroupId: t.adgroupId || "", level: "ad", cost: 0, clk: 0, profit: 0 };
  }
  for (const b of Array.isArray(report.budgetLimited) ? report.budgetLimited : []) {
    if (b && id && String(b.campaignId ?? "") === id) return { id, name: b.campaign || "", campaign: b.campaign || "", level: "campaign", verdict: b.verdict, cost: Number(b.spent) || 0, clk: 0, profit: 0 };
  }
  return null;
}
const per = (v, d) => Math.round((Number(v) || 0) / (d || 1));
function statsOf(item, period) {
  const d = period.days;
  const sales = item.sales != null ? item.sales : item.real;
  return { cost: Number(item.cost) || 0, clk: Number(item.clk) || 0, sales: Number(sales) || 0, profit: Number(item.profit) || 0,
    days: d, since: period.since, until: period.until,
    perDay: { cost: per(item.cost, d), clk: Math.round(((Number(item.clk) || 0) / d) * 10) / 10, sales: per(sales, d), profit: per(item.profit, d) } };
}
export async function markAction(db, client, { platform, itemId, action, memo, by }, report, coupang) {
  const pf = platform === "coupang" ? "coupang" : "naver";
  if (!ACTIONS.includes(action)) return { error: "조치 종류를 골라 주세요." };
  const item = findItem(pf, report, coupang, itemId);
  if (!item) return { error: "최신 리포트에 없는 항목입니다. 새로고침한 뒤 다시 해 주세요." };
  const before = statsOf(item, periodOf(pf, report, coupang));
  const r = await D.run(db, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, level, campaign, action, memo, done_at, before_json, by_who, op)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, client.customer_id, pf, cap(String(itemId), 300), cap(String(item.name || ""), 200), cap(String(item.level || ""), 20),
    cap(String(item.campaign || ""), 200), action, cap(String(memo || "").trim(), 300), new Date().toISOString(), JSON.stringify(before), by === "operator" ? "operator" : "client", OP_OF[action] || "other");
  return { ok: true, id: r.meta && r.meta.last_row_id };
}
export const listActions = (db, id) => D.all(db, "SELECT * FROM ads_actions WHERE customer_id=? ORDER BY done_at DESC, id DESC LIMIT 200", String(id));
export const countClientMarksToday = async (db, id) =>
  (await D.first(db, "SELECT COUNT(*) AS n FROM ads_actions WHERE customer_id=? AND by_who='client' AND done_at > ?", String(id), new Date(Date.now() - DAY).toISOString())).n;
// 운영사는 언제든, 고객은 자기가 24시간 안에 표시한 것만 지운다.
// 네이버에 실제로 적용한 기록은 아무도 지우지 못한다, 지우면 7일 간격 잠금과 되돌리기 정보가 함께 사라진다(되돌리기를 쓴다).
export async function deleteAction(db, customerId, aid, { operator = false } = {}) {
  const a = await D.first(db, "SELECT * FROM ads_actions WHERE id=? AND customer_id=?", Number(aid) || 0, String(customerId));
  if (!a) return { error: "없는 기록입니다." };
  if (Number(a.applied) === 1) return { error: "네이버에 실제로 적용한 기록은 지울 수 없습니다. 되돌리려면 '되돌리기'를 눌러 주세요." };
  if (!operator && (a.by_who !== "client" || Date.now() - Date.parse(a.done_at) > DAY)) return { error: "표시한 지 24시간이 지난 기록은 담당자에게 지워 달라고 해 주세요." };
  await D.run(db, "DELETE FROM ads_actions WHERE id=?", a.id);
  return { ok: true };
}
export const canClientDelete = (a, now = Date.now()) => Number(a.applied) !== 1 && a.by_who === "client" && now - Date.parse(a.done_at) <= DAY;

// 효과: 조치한 날 이후의 기간만으로 된 리포트(최신 리포트의 시작일 ≥ 조치한 날)가 생겨야 잰다.
// 그 리포트에 항목이 없으면(꺼서 사라짐) 광고비 · 이익을 0 으로 본다.
export const UNDO_MIN_DROP = 3000, UNDO_DROP_SHARE = 0.5;
// 비싸고 드물게 팔리는 상품은 구매 한 건만 우연히 빠져도 하루 3,000원을 넘김 → 줄어든 이익이 '구매 4건어치'도 넘어야 역효과로 봄.
// 싼 상품은 3,000원이 더 커서 지금과 같음. 근거: revate SIMULATION.md '자동 되돌리기 기준 다시 재기 (12-24)'
export const UNDO_MIN_SALES = 4;
export function profitPerSale(report) {
  const t = (report && report.totals) || {};
  const conv = Number(t.conv) || 0;
  return conv > 0 ? Math.max(0, ((Number(t.profit) || 0) + (Number(t.cost) || 0)) / conv) : 0;      // 광고비를 빼기 전 구매 한 건의 이익
}
export const UNDO_MIN_CLICKS = 20, UNDO_CPC_RISE = 1.3;   // 매출 모르는 항목: 조치 전 클릭이 이만큼은 있어야 · 클릭 단가가 이 배수 넘게 오르면 역효과
// 클릭 몇 번의 단가는 우연히도 크게 흔들림: 클릭 수를 감안해도 견줄 값보다 비싼 것이 확실할 때만 (클릭마다 값의 흔들림은 넉넉히 60%로 봄)
// 확실함의 기준이 1.96(95%)이 아니라 2.8 인 까닭: 28~60일째에 매일 다시 재므로 한 번만 우연히 걸려도 되돌려짐. 아무 효과 없던 조치의
// 18~23%가 되돌려지던 것이 12%로 줄고(클릭 값이 들쭉날쭉한 하루 1~2클릭 키워드), 정말 2배로 비싸진 것을 찾는 비율은 78% → 74% (2027-01-02 모의 시험 1,500번)
export const CPC_NOISE = 0.6, CPC_SURE = 2.8;
const cpcWorse = (c0, n0, c1, n1, trend = 1) => n0 > 0 && n1 > 0 && c1 >= c0 * UNDO_CPC_RISE * trend
  && (c1 / c0) * Math.exp(-CPC_SURE * CPC_NOISE * Math.sqrt(1 / n0 + 1 / n1)) >= trend;
// 기간 안에서 광고가 멈춘 날 수 (네이버만, 쿠팡은 따로 돌아감)
const haltedIn = (platform, report, since, until) =>
  (platform === "coupang" || !since || !until ? 0 : ((report && report.halted) || []).filter((d) => d >= since && d <= until).length);
const scalePerDay = (x, k) => (k === 1 ? x : Object.fromEntries(Object.entries(x).map(([n, v]) => [n, typeof v === "number" ? (n === "clk" ? Math.round(v * k * 10) / 10 : Math.round(v * k)) : v])));
export function actionEffect(a, report, coupang, today = kstToday()) {
  let before = {};
  try { before = JSON.parse(a.before_json || "{}") || {}; } catch {}
  // 광고가 멈춘 날은 빼고 '광고가 나간 하루'끼리 견줌: 멈춘 날의 0원이 섞이면 멀쩡한 조치가 역효과로, 아낀 광고비는 부풀려져 보임 (12-26)
  const n0 = Number(before.days) || 0, h0 = n0 ? haltedIn(a.platform, report, before.since, before.until) : 0;
  const b = scalePerDay(before.perDay || { cost: 0, profit: 0 }, h0 ? n0 / Math.max(SCORE_MIN_DAYS, n0 - h0) : 1);
  const done = kstToday(Date.parse(a.done_at) || 0);      // 한국 날짜로 (아침 7시대 조치는 UTC 로는 전날)
  const p = periodOf(a.platform, report, coupang);
  const win = Number(before.days) || 14;
  const out = { before: b, after: null, measuring: true, daysLeft: 0, saved: 0, profitChange: 0, daysSince: Math.max(0, dayNum(today) - dayNum(done)) };
  if (!p || !p.since || p.since < done) {
    // 조치한 날부터 한 기간(보통 28일)이 다 찬 리포트가 와야 한다
    out.daysLeft = Math.max(1, dayNum(done) + win - dayNum(today));
    return out;
  }
  const pd = Number(p.days) > 0 ? Number(p.days) : win, h1 = haltedIn(a.platform, report, p.since, p.until), ran = pd - h1;
  if (h1 && ran < pd / 2) { out.daysLeft = Math.ceil(pd / 2 - ran); return out; }      // 절반 넘게 멈춰 있었으면 더 기다림
  // 기기 가중치는 광고그룹 전체에 걸린 설정이라 키워드 하나처럼 재지 않는다 ('리포트에 없음, 꺼진 것으로 봄'으로 잘못 보이지 않게)
  if (a.op === "device_weight") { out.measuring = false; out.unmeasured = true; out.after = b; return out; }
  const item = findItem(a.platform, report, coupang, a.item_id);
  // 리포트 표(광고비 큰 300줄)에서 빠진 항목: 끈 것이면 광고비 0 이 맞지만, 입찰가 · 예산을 바꾼 것이면 '못 잼'이지 '0원'이 아님
  // (예전: 표에서 밀려나면 조치 전 광고비 전부를 '아낀 광고비'로 셌음)
  if (!item && a.op !== "off" && a.op !== "trial_off") { out.measuring = false; out.unmeasured = true; out.after = b; return out; }
  const after = scalePerDay(item ? statsOf(item, p).perDay : { cost: 0, clk: 0, sales: 0, profit: 0 }, h1 ? pd / ran : 1);
  out.measuring = false;
  out.after = after;
  // 아낀 돈은 리포트 한 기간까지만 셈 (끝없이 커지지 않게)
  const days = Math.min(out.daysSince, ran);
  out.saved = Math.round((b.cost - after.cost) * days);
  out.profitChange = Math.round((after.profit - b.profit) * days);
  out.gone = !item;
  // 역효과: 조치 뒤 하루 이익이 크게 줄었음 (하루 3,000원 넘게, 그리고 조치 전 이익의 절반 넘게), 되돌리기를 권함.
  // 키워드 하나의 하루 이익은 구매 한두 건에 크게 흔들려, 예전 기준(1,000원 또는 10%)은 우연한 차이에도 좋은 조치를 되돌렸다.
  // 시뮬레이션(60개 계정 × 2개 시장): 되돌리기가 계정당 4.5번 → 1번, 이익은 예전 기준보다 평균 0.9% 나음.
  // 매출을 모르는 항목(앞뒤 모두 매출 0): 이익 = −광고비 라서 낮춘 조치는 클릭이 다 빠져도 '이익 증가', 올린 조치는 효과와 상관없이
  // '이익 감소'로 보였음 → 이익으로 재지 않고 클릭 단가로: 클릭 하나 값이 30% 넘게 비싸졌는데 클릭은 늘지 않았으면 역효과
  // (매출이 0 이면 이익은 0 이하, 이익이 양수인 기록은 매출을 아는 것으로 봄)
  if (!(Number(b.sales) > 0) && !(Number(after.sales) > 0) && !(Number(b.profit) > 0) && !(Number(after.profit) > 0)) {
    out.basis = "activity";
    const cpc = (x) => (Number(x.clk) > 0 ? Number(x.cost) / Number(x.clk) : null);
    const c0 = cpc(b), c1 = cpc(after);
    out.worse = (Number(b.clk) || 0) * days >= UNDO_MIN_CLICKS && c0 != null && c1 != null
      && cpcWorse(c0, Number(b.clk) * Math.max(1, win - h0), c1, Number(after.clk) * ran) && (Number(after.clk) || 0) <= (Number(b.clk) || 0);
    return out;
  }
  const drop = (Number(b.profit) || 0) - (Number(after.profit) || 0);
  const oneSale = a.platform === "coupang" ? 0 : profitPerSale(report) / ran;
  out.worse = drop > Math.max(UNDO_MIN_DROP, UNDO_MIN_SALES * oneSale, Math.abs(Number(b.profit) || 0) * UNDO_DROP_SHARE);
  return out;
}
// 계정 전체 매출이 함께 줄었으면(비수기 · 수요 감소) 그만큼은 이 조치 탓이 아님: 다른 항목의 매출이 줄어든 비율을 빼고도 역효과인지.
// 12-24: 실제 계정에서 아무 조치도 안 한 날로 재 보니 60일 안에 35%가 '역효과'로 보였음. 앞뒤 일별 기록이 모자라면 예전처럼 판단(true)
export const UNDO_TREND_FLOOR = 0.2, TREND_MIN_CLICKS = 30;
export async function worseThanAccount(db, cid, a, effect, report) {
  let b = {};
  try { b = JSON.parse(a.before_json || "{}") || {}; } catch {}
  const p = periodOf("naver", report, null);
  const activity = effect.basis === "activity";
  if (!b.since || !b.until || !p || !p.since || !p.until || !(activity || Number(b.sales) > 0)) return true;
  const sum = (x, y) => D.first(db, "SELECT COUNT(*) AS n, SUM(cost) AS cost, SUM(clk) AS clk, SUM(conv) AS conv, SUM(sales) AS sales FROM ads_history WHERE customer_id=? AND date>=? AND date<=?", String(cid), x, y);
  const [h0, h1] = [await sum(b.since, b.until), await sum(p.since, p.until)];
  if (!h0 || !h1 || Number(h0.n) < 20 || Number(h1.n) < 20) return true;
  const after = effect.after || {}, pre = effect.before || {};
  h0.n -= haltedIn("naver", report, b.since, b.until); h1.n -= haltedIn("naver", report, p.since, p.until);      // 효과와 같은 셈법
  if (!(h0.n >= SCORE_MIN_DAYS) || !(h1.n >= SCORE_MIN_DAYS)) return true;
  // 매출을 모르는 항목은 클릭 단가로 판단하므로, 다른 항목의 단가가 함께 오른 만큼을 뺌. 예전엔 이 보정이 없어, 시장 단가가 35% 오르면
  // 아무 영향도 없던 조치의 60~70%가 역효과로 보였음 (12-30 모의 시험)
  if (activity) {
    const rest = (h, x) => ({ cost: Number(h.cost) - (Number(x.cost) || 0) * h.n, clk: Number(h.clk) - (Number(x.clk) || 0) * h.n });
    const r0 = rest(h0, pre), r1 = rest(h1, after);
    if (!(r0.clk >= TREND_MIN_CLICKS && r1.clk >= TREND_MIN_CLICKS && r0.cost > 0 && r1.cost > 0)) return true;      // 견줄 다른 클릭이 모자람
    const trend = Math.max(1, (r1.cost / r1.clk) / (r0.cost / r0.clk));
    return cpcWorse(pre.cost / pre.clk, pre.clk * h0.n, after.cost / after.clk, after.clk * h1.n, trend);
  }
  const others0 = Number(h0.sales) / h0.n - (Number(pre.sales) || 0), others1 = Number(h1.sales) / h1.n - (Number(after.sales) || 0);
  const oneSale = Number(h0.conv) > 0 ? Number(h0.sales) / Number(h0.conv) : 0;
  if (!(oneSale > 0) || others0 * h0.n < 5 * oneSale) return true;          // 견줄 다른 매출이 구매 5건도 안 됨
  const f = Math.min(1, Math.max(UNDO_TREND_FLOOR, others1 / others0));
  const gross = (Number(pre.profit) || 0) + (Number(pre.cost) || 0);          // 광고비를 빼기 전 하루 이익
  const drop = gross * f - (Number(pre.cost) || 0) - (Number(after.profit) || 0);
  return drop > Math.max(UNDO_MIN_DROP, Math.abs(Number(pre.profit) || 0) * UNDO_DROP_SHARE);
}
// 되돌리기 기한: 효과는 조치 뒤 한 기간(보통 28일)이 다 찬 리포트가 와야 재므로, 결과를 보고 되돌릴 시간을 남긴다
export const UNDO_DAYS = 60;
export function actionsWithEffect(actions, report, coupang, today) {
  return actions.map((a) => {
    let before = {};
    try { before = JSON.parse(a.before_json || "{}") || {}; } catch {}
    let ap = {};
    try { ap = a.apply_json ? JSON.parse(a.apply_json) : {}; } catch {}
    return { id: a.id, platform: a.platform, itemId: a.item_id, op: a.op, itemName: a.item_name, campaign: a.campaign, level: a.level, action: a.action, memo: a.memo,
      doneAt: a.done_at, by: a.by_who, beforeTotals: { cost: before.cost, profit: before.profit, days: before.days }, effect: actionEffect(a, report, coupang, today),
      applied: !!a.applied, undoneAt: a.undone_at || "", undoneBy: ap.undoBy === "client" ? "client" : "", change: a.applied ? { before: ap.beforeValue, after: ap.afterValue, field: ap.field } : null,
      canUndo: !!a.applied && !a.undone_at && a.op !== "negative" && Date.now() - Date.parse(a.done_at) <= UNDO_DAYS * DAY };
  }).map((x) => ({ ...x, suggestUndo: x.canUndo && !!x.effect && !x.effect.measuring && !!x.effect.worse }));
}
// 아낀 광고비 합계, 되돌린 조치는 빼고(예전엔 이름이 달라 빠지지 않았음), 같은 항목에 여러 번 한 조치는 '처음 조치 전 vs 지금' 하나로만
// (조치마다 같은 기간의 '전 − 지금'을 재서 더하면 두세 배로 부풀려짐, 주간 보고 메일과 같은 셈법)
export function totalSaved(list) {
  const first = new Map();
  for (const a of [...list].sort((x, y) => String(x.doneAt || x.done_at || "").localeCompare(String(y.doneAt || y.done_at || "")))) {
    if (a.undone_at || a.undoneAt) continue;
    const key = `${a.platform || ""}|${a.itemId || a.item_id || a.id}`;
    if (!first.has(key)) first.set(key, a);
  }
  let s = 0;
  for (const a of first.values()) if (a.effect && !a.effect.measuring && !a.effect.unmeasured && a.effect.saved > 0) s += a.effect.saved;
  return s;
}

// 고객이 대시보드를 연 횟수 · 마지막 시각 (운영사가 미리 본 것은 세지 않는다)
export const recordView = (db, id) =>
  D.run(db, "UPDATE ads_clients SET view_count=view_count+1, last_view_at=? WHERE customer_id=?", new Date().toISOString(), String(id));

// ---------- 대행사 현황판 · 이탈 위험 ----------
// 광고비가 며칠째 0원인지. 최근 4주에 광고비를 쓴 적이 있는 곳만 (원래 쉬는 계정 · 기록이 끊긴 계정은 0). 주말만 쉬는 곳이 안 걸리게 3일부터
export const STOP_DAYS = 3;
export function stoppedDays(w, today = kstToday()) {
  if (!w || !w.last || !w.spent || !(Number(w.recent) > 0) || dayNum(today) - dayNum(w.last) > 3) return 0;
  const d = dayNum(w.last) - dayNum(w.spent);
  return d >= STOP_DAYS && !(Number(w.rest) >= d) ? d : 0;      // rest: 공휴일 · 늘 쉬던 요일이라 쉰 날 수 (아침 분석이 알려 줌)
}
// 광고가 통째로 멈춘 날 (충전금 바닥 · 꺼 둠): 광고비 0원이 3일 넘게 이어진 구간의 날짜들. 주말만 쉬는 곳의 이틀은 평소 모습이라 안 셈.
// 다시 켠 뒤 이 날들을 평균에 넣으면 '광고비 급증' · '전환 급감'으로 잘못 멈추고, 시험 기한도 광고 없이 흘러감 (12-26)
export function haltedDays(rows) {
  const out = new Set(); let run = [];
  const flush = () => { if (run.length >= STOP_DAYS) run.forEach((d) => out.add(d)); run = []; };
  for (const r of rows) { if (Number(r.cost) > 0) flush(); else run.push(String(r.date)); }
  flush();
  return out;
}
// 전환이 통째로 끊긴 날들 (추적 코드 빠짐 · 결제 오류): 클릭은 평소처럼 나는데 계정 전체 전환이 0건인 구간. 그날의 0건은 '안 팔림'이 아니라 '못 셈'.
// 평소 비율이면 DARK_NOW 건 넘게 났을 동안 0건일 때만 (우연이면 1%, 리포트의 '전환 0건' 신호와 같은 기준). 이미 끝난 구간은 지난 기록에서
// 여러 번 찾아보는 셈이라 더 엄격하게. 최근 이틀은 전환이 늦게 잡히므로 안 봄. rows = historyOf (최근 날부터)
export const DARK_NOW = 4.6, DARK_PAST = 6, DARK_LAG = 2, DARK_MIN_DAYS = 3;
export function darkDays(rows) {
  const halted = haltedDays(rows), sold = (r) => Number(r.conv) > 0 || Number(r.sales) > 0, clk = (l) => l.reduce((a, r) => a + (Number(r.clk) || 0), 0);
  const run = rows.slice(DARK_LAG).filter((r) => !halted.has(String(r.date))).reverse(), out = { days: new Set(), now: false, gap: null };
  const first = run.findIndex(sold);      // 전환 추적을 달기 전의 0건은 '끊김'이 아님
  if (first < 0) return out;
  const live = run.slice(first + 1), conv = live.reduce((a, r) => a + (Number(r.conv) || (Number(r.sales) > 0 ? 1 : 0)), 0);
  for (let i = 0; i < live.length; i++) {
    if (sold(live[i])) continue;
    let j = i; while (j < live.length && !sold(live[j])) j++;
    const gap = live.slice(i, j), rest = clk(live) - clk(gap), miss = rest > 0 ? (conv / rest) * clk(gap) : 0, now = j === live.length;
    if (gap.length >= DARK_MIN_DAYS && miss >= (now ? DARK_NOW : DARK_PAST)) { gap.forEach((r) => out.days.add(String(r.date))); if (now) out.now = true; }
    if (now && gap.length >= DARK_MIN_DAYS) out.gap = { from: String(gap[0].date), days: gap.length, miss, cost: gap.reduce((a, r) => a + (Number(r.cost) || 0), 0) };
    i = j;
  }
  return out;
}
// '그동안 실제 주문이 있었나요?'에 대한 답. 자료만으로는 '정말 안 팔림'과 '팔렸는데 못 셈'을 가를 수 없어, 답을 받을 곳이 없던 때는
// 몇 달이 지나도 판단을 미룬 채 광고비만 나갔음 (12-28, 0건이 끝없이 이어지는 12주 시험에서 발견).
// sold=true: 추적 고장이 확실 → 다시 잡힐 때까지 그 날들로 판단하지 않음. sold=false: 0건이 사실 → 보통 날처럼 판단.
// '없었음'은 답한 날부터 SOLD_ANSWER_DAYS 일까지만 (그 뒤에 추적까지 고장 날 수 있어 다시 물음)
export const SOLD_KEY = "ads_sold:", SOLD_ANSWER_DAYS = 14, SOLD_ASK = 3;      // 평소 3건쯤 났을 동안 0건이면 물어봄 (우연이면 5%)
export async function soldAnswer(db, cid) {
  try { const a = JSON.parse((await D.getSetting(db, SOLD_KEY + cid)) || "null"); return a && a.from && a.at ? a : null; } catch { return null; }
}
export function applySold(d, rows, ans) {
  const out = { ...d, days: new Set(d.days), dry: false };
  if (!ans) return out;
  if (ans.sold) {
    for (const r of rows.slice(DARK_LAG).filter((r) => String(r.date) >= ans.from).reverse()) {
      if (Number(r.conv) > 0 || Number(r.sales) > 0) break;
      if (Number(r.cost) > 0) out.days.add(String(r.date));
    }
    if (d.gap && d.gap.from === ans.from) out.now = true;
    return out;
  }
  const until = ymdOf(dayNum(kstToday(Date.parse(ans.at))) + SOLD_ANSWER_DAYS);
  for (const x of d.days) if (x >= ans.from && x <= until) out.days.delete(x);
  if (d.gap && d.gap.from === ans.from) {
    const later = rows.slice(DARK_LAG).filter((r) => String(r.date) > until && Number(r.cost) > 0).length;
    out.dry = later < DARK_MIN_DAYS;
    if (out.dry) out.now = false;
  }
  return out;
}
// 운영 콘솔에 물어볼 것: 지금 0건이 이어지는 자동 운영 고객 (답은 구간마다 한 번, '없었음'은 기한이 지나면 다시)
export async function soldQuestions(db, clients) {
  const out = [];
  for (const c of clients) {
    if (String(c.last_mode || "") === "leads") continue;
    const rows = await historyOf(db, c.customer_id), d = darkDays(rows);
    if (!d.gap || d.gap.miss < SOLD_ASK) continue;
    const ans = await soldAnswer(db, c.customer_id), mine = ans && ans.from === d.gap.from ? ans : null, st = applySold(d, rows, mine);
    out.push({ c, ...d.gap, answer: mine && (mine.sold || st.dry) ? mine : null, again: !!mine && !mine.sold && !st.dry });
  }
  return out;
}
// 지금 '팔렸나'로 판단해도 되나. hold = 안 되는 까닭 (빈 글이면 됨). 판단 기간 28일에 끊긴 날이 7일 이하로 남으면 다시 판단
async function darkState(db, client, report, today) {
  const none = { days: new Set(), now: false, dry: false, hold: "" };
  if (!report || report.mode === "leads" || (report.mode === "efficiency" && !effTracked(report))) return none;      // 전환으로 판단하지 않는 계정
  const rows = await historyOf(db, client.customer_id), d = applySold(darkDays(rows), rows, await soldAnswer(db, client.customer_id)), from = ymdOf(dayNum(today) - 28), n = [...d.days].filter((x) => x >= from).length;
  return { ...d, hold: d.now ? "평소라면 팔렸을 동안 전환이 0건이라 전환 추적 · 결제부터 확인이 필요함, 안 팔렸다는 이유로 줄이거나 끄지 않음 (운영 콘솔에서 실제 주문이 있었는지 답하면 이어서 판단)"
    : n > 7 ? `최근 4주에 전환이 끊겼던 날이 ${n}일 섞여 있음, 안 팔렸다는 판단은 그 날들이 지나간 뒤 다시` : "" };
}
// 리포트에 실린 날짜 앞을 쌓아 둔 기록으로 이어 붙일 날들 (고객 보고서의 '성과 흐름'). 하루라도 빠진 날을 만나면 거기서 멈춘다.
// 클릭과 매출은 2026-12-07 부터 쌓았다: 돈은 나갔는데 클릭이 0인 날은 '안 적은 날'이라, 거기서도 멈춘다(합계가 실제보다 적게 보이지 않게)
export async function earlierDays(db, cid, daily, total = 56) {
  const first = (Array.isArray(daily) ? daily : []).map((d) => String((d && d.date) || "")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0];
  if (!first) return [];
  const by = new Map((await historyOf(db, cid)).map((r) => [String(r.date), r])), out = [];
  for (let k = dayNum(first) - 1; out.length + daily.length < total; k--) { const r = by.get(ymdOf(k)); if (!r || (numOr0(r.cost) > 0 && !(numOr0(r.clk) > 0))) break; out.unshift({ date: r.date, cost: numOr0(r.cost), clk: numOr0(r.clk), conv: numOr0(r.conv), sales: numOr0(r.sales), profit: numOr0(r.profit) }); }
  return out;
}
const historyOf = (db, cid) => D.all(db, "SELECT date, cost, profit, conv, sales, clk FROM ads_history WHERE customer_id=? ORDER BY date DESC LIMIT 120", String(cid)).catch(() => []);
// 최근 날부터, 멈춘 날은 빼고 n일치 (두 달보다 오래된 날과는 견주지 않음)
async function runningDays(db, cid, n) {
  const rows = (await historyOf(db, cid)).slice(0, 60), halted = haltedDays(rows);
  return rows.filter((r) => !halted.has(String(r.date))).slice(0, n);
}
// 자동 운영이 시험 중인 새 키워드. age = 등록한 뒤 광고가 멈춘 날을 뺀 날 수, paused = 멈춘 날 수
async function autoTrials(db, cid) {
  const rows = await D.all(db, "SELECT * FROM ads_actions WHERE customer_id=? AND op='add_keyword' AND by_who='auto' AND applied=1 AND undone_at=''", String(cid));
  const halted = rows.length ? [...haltedDays(await historyOf(db, cid))] : [];
  return rows.map((a) => {
    const from = kstToday(Date.parse(a.done_at)), paused = halted.filter((d) => d >= from).length;
    return { ...a, paused, age: (Date.now() - Date.parse(a.done_at)) / DAY - paused };
  });
}
// 최근 4주와 그 앞 4주 광고비 합 (고객별)
export async function costWindows(db, today = kstToday(), id = "") {
  const t = dayNum(today), a = ymdOf(t - 27), b = ymdOf(t - 55), out = new Map();
  for (const r of await D.all(db, `SELECT customer_id, SUM(CASE WHEN date >= ? THEN cost ELSE 0 END) AS recent,
      SUM(CASE WHEN date < ? THEN cost ELSE 0 END) AS prev, MIN(date) AS first, MAX(date) AS last, MAX(CASE WHEN cost > 0 THEN date END) AS spent,
      SUM(CASE WHEN date >= ? AND cost > 0 THEN 1 ELSE 0 END) AS days,
      (SELECT CASE WHEN json_valid(p.json) THEN json_extract(p.json, '$.rest.days') END FROM ads_reports p WHERE p.customer_id = ads_history.customer_id) AS rest
      FROM ads_history WHERE date >= ? AND date <= ?${id ? " AND customer_id = ?" : ""} GROUP BY customer_id`, a, a, a, b, today, ...(id ? [String(id)] : [])))
    out.set(r.customer_id, { ...r, stopped: stoppedDays(r, today) });
  return out;
}
// 등록하지 않은 검색어 몇 개에 광고비가 몰렸는지 (최근 7일). 살 손님인지는 고객만 알아 물어본다. 상호가 든 말은 당연히 손님이라 뺀다
export const TERM_ASK_SHARE = 0.25, TERM_ASK_MIN = 5000;
export function heavyTerms(name, terms, week) {
  const norm = (s) => String(s || "").toLowerCase().replace(/[^0-9a-z가-힣]/g, ""), own = norm(name);
  // '강남가나다' 와 '가나다강남' 처럼 앞뒤가 바뀐 상호도: 상호의 절반(세 글자 이상)이 그대로 들어 있으면 같은 이름으로 봄
  const half = Math.max(3, Math.ceil(own.length / 2)), mine = (k) => { for (let i = 0; i + half <= own.length; i++) if (k.includes(own.slice(i, i + half))) return true; return false; };
  if (!(week > 0)) return null;
  const big = (terms || []).filter((t) => t && t.term && Number(t.cost) >= week * 0.05)
    .filter((t) => { const k = norm(t.term); return k.length > 1 && !(own.length > 1 && (own.includes(k) || k.includes(own) || mine(k))); }).slice(0, 3);
  const cost = big.reduce((s, t) => s + Number(t.cost), 0);
  return cost >= TERM_ASK_MIN && cost >= week * TERM_ASK_SHARE ? { terms: big.map((t) => String(t.term)), cost, share: Math.min(1, cost / week) } : null;
}
// 멈춘 고객에게 할 말(haltWords)의 재료. win = costWindows 한 줄, al = 멈춤 알림, cpc = 최근 리포트의 클릭 1번 값
export function haltFacts(win, al, cpc = 0) {
  if (!win || !win.stopped || !(Number(win.days) > 0)) return null;
  const dayCost = Number(win.recent) / Number(win.days), left = al && al.bizmoney != null ? Number(al.bizmoney) : NaN;
  return { dayCost, cpc, charge: !!al && (al.cause === "balance" || left < dayCost) };
}
// 고객 한 곳의 위험 표시. 무거운 순서대로.
// 이익을 말해도 되는 고객인지: 마진율을 확인했거나, '마진율을 몰라요'로 시작 전 성과를 기준선으로 잡은 곳. 기본값 25%로 낸 손익은 임시값
export const marginKnown = (c) => !!c.margin_confirmed || hasBaseline(c);
export function risksOf(c, win, now = Date.now(), today = kstToday(now), undo = 0, cu = null) {
  const out = [];
  const since = (iso) => (iso ? (now - Date.parse(iso)) / DAY : Infinity);
  if (undo > 0) out.push({ key: "undo", label: `되돌리기 권함 ${undo}`, w: 4, why: ["네이버에 적용한 조치 뒤 하루 이익이 크게(절반 넘게) 줄었음"] });
  const stop = mailStopOf(c);
  if (stop === "wrong") out.push({ key: "mailwrong", label: "메일 주소 틀림", w: 5, why: ["받은 사람이 '제 메일이 아니에요'라고 눌러 메일을 껐음. 고객에게 주소를 다시 확인하고, 다른 사람이 리포트를 볼 수 있으니 고객 링크도 새로 발급"] });
  if (stop === "client") out.push({ key: "mailstop", label: "고객이 메일 끔", w: 3, why: ["메일의 '그만 받기'를 눌렀음, 불편한 점이 있는지 확인"] });
  if (cu && cu.ask > 0) out.push({ key: "undoask", label: `되돌리기 요청 ${cu.ask}`, w: 5, why: ["고객이 되돌리려 했지만 광고비 한도에 막혀 담당자 연락을 기다림"] });
  if (cu && cu.done >= 3) out.push({ key: "cundo", label: `고객이 되돌림 ${cu.done}`, w: 3, why: ["최근 14일 자동 운영이 바꾼 것을 여러 번 되돌림, 자동 운영이 마음에 안 드는지 확인"] });
  // 메일을 끈 고객도 AI 관리 중이면 매일 분석하므로 멈추면 알림 (예전엔 메일이 켜진 고객만 봐서, 메일을 끈 고객은 멈춰도 몰랐음)
  if ((c.enabled || (isManaged(c) && c.managed != null)) && c.last_at && since(c.last_at) > 2) out.push({ key: "stale", label: "리포트 오래됨", w: 5 });
  if (c.last_at && c.last_mode === "profit" && marginKnown(c) && Number(c.last_profit) < 0) out.push({ key: "loss", label: "손해 중", w: 4 });
  if (win && win.stopped) out.push({ key: "stopped", label: `광고 멈춤 ${win.stopped}일`, w: 5, why: ["광고비가 0원. 비즈머니 잔액 · 검수 보류 · 꺼 둔 캠페인 확인"] });
  if (Number(c.last_alerts) > 0 && !(win && win.resting)) out.push({ key: "alerts", label: `이상 신호 ${Number(c.last_alerts)}`, w: 4 });
  if (c.last_mode === "efficiency" && Number(c.last_cost ?? 1) > 0 && !clientTracked(c) && !clientPlatform(c) && !(c.track_seen && now - Date.parse(c.track_seen) < 3 * DAY)) out.push({ key: "notrack", label: "전환 추적 없음", w: 2 });
  // 이탈 위험
  const churn = [];
  if (c.enabled && since(c.added_at) > 30 && since(c.last_view_at) > 30) churn.push("30일 넘게 대시보드를 안 봄");
  if (win && Number(win.prev) > 0 && win.first <= ymdOf(dayNum(today) - 55) && Number(win.recent) < Number(win.prev) * 0.7) churn.push("최근 4주 광고비가 이전 4주보다 30% 넘게 줄었음");
  if (c.enabled && !c.email) churn.push("발송 켜짐인데 받을 메일이 없음");
  if (churn.length) out.push({ key: "churn", label: "이탈 위험", w: 3, why: churn });
  return out;
}
export const riskScore = (risks) => risks.reduce((a, r) => a + r.w, 0);
// 고객 한 곳이 '알아서 운영'까지 몇 단계 왔는지, 어디서 막혔는지 콘솔에서 한눈에
export function readinessOf(c, agencyKey = false) {
  let track = null;
  try { track = c.last_tracking ? JSON.parse(c.last_tracking) : null; } catch {}
  const steps = [
    ["key", "네이버 키", !!c.naver_creds || agencyKey, "고객 설정(또는 고객 링크의 ⚙ 설정)에 이 광고 계정의 API 키"],
    ["margin", "마진", !!c.margin_confirmed || hasBaseline(c), "순마진율을 고객에게 확인하지 않음, 고객 링크에서 직접 넣게 하거나, 확인 후 '마진 확인함' 체크 (확인 전엔 자동 운영이 쉼)"],
    ["on", "AI 관리", isManaged(c), "고객 카드의 'AI 관리 켜기' (메일을 보내지 않아도 매일 분석 · 관리함)"],
    ...(c.enabled ? [["email", "받을 메일", !!String(c.email || "").trim(), "메일 발송이 켜져 있는데 받을 주소가 없음"]] : []),   // 메일은 선택, 꺼 두었으면 할 일로 세지 않음
    ["report", "첫 리포트", !!c.last_at, "다음 아침 자동 실행 뒤 생김 (키 · AI 관리가 먼저)"],
    ["track", "전환 추적", (clientTracked(c) && (!track || track.status === "ok")) || (!!c.track_seen && Date.now() - Date.parse(c.track_seen) < 3 * DAY),
      "네이버 전환 추적(프리미엄 로그분석) 또는 우리 문의 추적 코드, 없으면 무엇이 문의 · 매출로 이어지는지 못 잼"],
    ["auto", "자동 운영", !!c.autopilot, "고객 동의 후 켬 (켠 뒤 1주(전환 추적 없으면 2주)는 손해 줄이기만, 늘리는 조치는 그 뒤부터)"],
  ].filter((s) => s[0] !== "track" || s[2] || !clientPlatform(c));      // 코드를 붙일 수 없는 고객에게는 할 일로 세지 않음
  return { done: steps.filter((s) => s[2]).length, total: steps.length, steps: steps.map(([key, label, ok, how]) => ({ key, label, ok, how })) };
}
// 고객별 '역효과, 되돌리기 권함' 개수. 되돌릴 수 있는 적용 기록이 있는 고객만 리포트를 읽는다.
export async function undoSuggestions(db, now = Date.now()) {
  const rows = await D.all(db, `SELECT * FROM ads_actions WHERE applied=1 AND undone_at='' AND op != 'negative' AND done_at > ?`,
    new Date(now - UNDO_DAYS * DAY).toISOString());
  const by = new Map();
  for (const r of rows) by.set(r.customer_id, [...(by.get(r.customer_id) || []), r]);
  const out = new Map();
  // 고객별 리포트를 한꺼번에 읽는다(차례로 읽으면 고객 수만큼 기다림이 쌓인다)
  const reps = await Promise.all([...by.keys()].map((cid) => getReport(db, cid).catch(() => null)));
  [...by].forEach(([cid, list], i) => {
    const report = reps[i];
    if (!report) return;
    const n = actionsWithEffect(list, report, null).filter((a) => a.suggestUndo).length;
    if (n) out.set(cid, n);
  });
  return out;
}

// ---------- 하루 횟수 제한 ----------
// 같은 열쇠로 오늘 몇 번 했는지 세고, 넘으면 false. 이틀 지난 줄은 쓸 때 지운다.
export async function takeQuota(db, key, max, today = kstToday()) {
  const k = cap(String(key), 120);
  // 읽고-쓰기를 한 문장으로 (동시에 여러 번 눌러도 한도를 넘지 않게)
  const r = await D.first(db, `INSERT INTO ads_limits (k, day, n) VALUES (?,?,1)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ads_limits.day = excluded.day THEN ads_limits.n + 1 ELSE 1 END, day = excluded.day
    RETURNING n`, k, today);
  if (!r || Number(r.n) > max) return false;
  if (Math.random() < 0.05) await D.run(db, "DELETE FROM ads_limits WHERE day < ?", ymdOf(dayNum(today) - 2)).catch(() => {});
  return true;
}

// ---------- 알림톡 (자동 실행이 부른다) ----------
// 템플릿 심사는 운영사의 일이다. 승인된 템플릿 코드를 콘솔에 넣기 전에는 보내지 않고 이유만 돌려준다(오류 아님).
// 알림톡 비용은 고객사가 아니라 운영사가 낸다, 상인회 지갑(sendOne)이 아니라 발송 길(sendVia)만 빌린다.
export const ALIMTALK_TPL_KEY = "ads_alimtalk_template";
export const ALIMTALK_MAX_KEY = "ads_alimtalk_daily_max";
export const ALIMTALK_DEFAULT_MAX = 300;
export const NOTIFY_KINDS = { daily: "매일 리포트", weekly: "주간 리포트", monthly: "월간 보고서", alert: "이상 신호" };
// 카카오에 등록할 템플릿 원문, 보내는 글이 이 모양과 글자까지 같아야 한다
export const ALIMTALK_TEMPLATE_TEXT = "[유어팀 광고 리포트]\n#{제목}\n\n#{내용}";
export function alimtalkText(title, lines) {
  return `[유어팀 광고 리포트]\n${title}\n\n${lines.join("\n")}`;
}
export async function sendAlimtalk({ env, db, url }, c, b) {
  if (!b || typeof b !== "object") return { ok: false, reason: "bad_request" };
  const kind = String(b.kind || "");
  if (!Object.prototype.hasOwnProperty.call(NOTIFY_KINDS, kind)) return { ok: false, reason: "bad_kind" };
  const title = cap(String(b.title || "").replace(/\s+/g, " ").trim(), 60);
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 5).map((x) => cap(String(x).replace(/\s+/g, " ").trim(), 120)).filter(Boolean);
  if (!title || !lines.length) return { ok: false, reason: "bad_request" };
  // 버튼 주소는 이 사이트의 그 고객 대시보드만, 남의 주소로 보내는 통로가 되지 않게
  const link = String(b.link || "");
  const own = `${url.origin}/ads/r/${c.token}`;
  if (link && link !== own && !link.startsWith(own + "/")) return { ok: false, reason: "bad_link" };
  if (!c.alimtalk || !D.isValidPhone(c.phone)) return { ok: false, reason: "not_enabled" };
  const tpl = String((await D.getSetting(db, ALIMTALK_TPL_KEY)) || "").trim();
  if (!tpl) return { ok: false, reason: "template_not_configured" };
  if (!notifyEnabled(env)) return { ok: false, reason: "notify_not_configured" };
  const max = Number(await D.getSetting(db, ALIMTALK_MAX_KEY)) || ALIMTALK_DEFAULT_MAX;
  if (!(await takeQuota(db, "alimtalk", max))) return { ok: false, reason: "daily_limit" };
  let r;
  try { r = await sendVia(env, { to: D.normalizePhone(c.phone), templateCode: tpl, text: alimtalkText(title, lines), buttonName: "리포트 보기", buttonUrl: link || own }); }
  catch (e) { r = { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
  if (!r.ok) return { ok: false, reason: "send_failed", error: cap(String(r.error || ""), 200) };
  return { ok: true, cost: await costOf(db, "alimtalk").catch(() => 0) };
}
export async function superAdsAlimtalk(ctx) {
  const { db, form } = ctx;
  const tpl = cap(String(form.get("template") || "").trim(), 60);
  if (tpl && !/^[\w-]{2,60}$/.test(tpl)) return back(`${HERE}#alimtalk`, "템플릿 코드는 영문 · 숫자 · - · _ 만 됩니다.", true);
  const max = Math.round(clampNum(form.get("daily_max"), 1, 100000, ALIMTALK_DEFAULT_MAX));
  await D.setSetting(db, ALIMTALK_TPL_KEY, tpl);
  await D.setSetting(db, ALIMTALK_MAX_KEY, String(max));
  await audit(ctx, "광고리포트알림톡설정", tpl ? "템플릿 저장" : "템플릿 비움");
  return back(`${HERE}#alimtalk`, "알림톡 설정을 저장했습니다.");
}

// ---------- 승인형 적용 (운영사가 확인한 한 건만 네이버에 반영) ----------
// 지킬 것: 한 번에 ±30% 를 넘지 않는다 · 입찰가 70원 이상 · 10원 단위 · 고객별 최고 입찰가(max_bid) ·
// 최신 리포트에 있는 항목만 · 같은 항목은 7일에 한 번 · 바꾸기 전에 네이버의 '지금 값' 을 다시 읽어 그 값에서 계산.
// 모두 ads_actions 에 남기고(applied=1, 이전 값 · 네이버 응답), 60일(UNDO_DAYS) 안에는 되돌린다, 효과를 재는 데 한 기간(28일)이 걸려 결과를 보고 되돌릴 시간을 둠.
export const BID_FLOOR = 70;
export const MAX_CHANGE = 0.3;
export const APPLY_OPS = { bid_down: "입찰가 낮춤", bid_up: "입찰가 올림", off: "광고 끔", negative: "제외 키워드 등록",
  add_keyword: "키워드 등록", budget_up: "하루 예산 올림", budget_down: "하루 예산 줄임", add_ext: "확장소재 등록", add_ad: "새 광고 문구 추가", del_ad: "꺼 둔 AI 문구 지움", device_weight: "기기 입찰 가중치 낮춤", setup_create: "세팅안으로 새로 만듦" };
// 기기 입찰 가중치, 네이버 API 명세(ncc-heroes-ncc.json): PUT /ncc/adgroups/{id}?fields=networkBidWeight, 10~500%
const WEIGHT_FIELD = { PC: "pcNetworkBidWeight", MOBILE: "mobileNetworkBidWeight" };
const WEIGHT_MIN = 10;
const WEIGHT_REST_DAYS = 28;      // 한 번 낮춘 광고그룹 · 기기는 한 측정 기간 동안 다시 낮추지 않음 (낮춘 효과가 데이터에 쌓이기 전에 또 내려가지 않게)
const weightItem = (id) => String(id).replace(/\|\d{2,3}$/, "");
const CONTROL_MSG = "대조군, 비교를 위해 그대로 둡니다.";
const round10 = (v) => Math.round(v / 10) * 10;
export function proposeBid(live, { dir, step = 0.2, suggested = 0, maxBid = 0 }) {
  const notes = [];
  if (!(live > 0)) return { error: "네이버의 지금 입찰가를 읽지 못했습니다." };
  if (dir < 0 && live <= BID_FLOOR) return { error: `이미 최저 입찰가(${BID_FLOOR}원)입니다.` };
  let t = suggested > 0 ? suggested : live * (1 + dir * step);
  if (suggested > 0 && (suggested - live) * dir <= 0) return { error: `추천 입찰가(${suggested}원)가 지금 입찰가(${live}원)와 방향이 맞지 않습니다. 리포트가 오래됐을 수 있습니다.` };
  const lo = Math.ceil((live * (1 - MAX_CHANGE)) / 10) * 10, hi = Math.floor((live * (1 + MAX_CHANGE)) / 10) * 10;
  t = round10(t);
  if (t > hi) { t = hi; notes.push("한 번에 30% 넘게는 바꾸지 않아 줄였습니다"); }
  if (t < lo) { t = lo; notes.push("한 번에 30% 넘게는 바꾸지 않아 줄였습니다"); }
  if (t < BID_FLOOR) { t = BID_FLOOR; notes.push(`최저 ${BID_FLOOR}원`); }
  if (maxBid > 0 && t > maxBid) { t = Math.floor(maxBid / 10) * 10; notes.push(`이 고객의 최고 입찰가 ${maxBid}원`); }
  // 최고 입찰가로 줄인 결과가 ±30% · 최저 입찰가를 벗어나면 한 번에 바꾸지 않는다 (안전장치가 다른 설정에 밀리지 않게)
  if (t < lo || t < BID_FLOOR) return { error: `이 고객의 최고 입찰가(${maxBid}원) 때문에 한 번에 30% 넘게 내려야 합니다. 네이버 광고시스템에서 직접 확인해 주세요.` };
  if (t === live) return { error: "바뀌는 값이 없습니다." };
  if ((t - live) * dir < 0) return { error: "정한 한도 때문에 이 방향으로는 더 바꿀 수 없습니다." };
  return { after: t, note: notes.join(" · ") };
}
// 같은 항목은 7일에 한 번. 가상 시장 시뮬레이션(revate naverads/SIMULATION.md)에서 주 2회·매일 바꾸면
// 데이터가 쌓이기 전에 또 바꿔 이익이 줄었다, 주 1회가 가장 나았다.
const APPLY_GAP_DAYS = 7;
// 자동 운영은 되돌린 항목을 한 측정 기간(28일) 동안 건드리지 않는다, 되돌리면 바로 다시 올리는 줄다리기 방지
const UNDO_COOLDOWN_DAYS = 28;
// '광고가 나간 날'로 n일 전 시각. 광고가 멈춘 날은 새 결과가 없으니 세지 않음: 예전엔 멈춘 동안 7일 잠금이 풀려, 충전하고 다시 켠 첫날
// 멈추기 전 근거 그대로 입찰가를 또 낮췄음 (12-28, 광고가 멈췄다 켜지는 12주 이어 돌리기 시험에서 발견)
async function runningAgo(db, cid, n) {
  const halted = [...haltedDays(await historyOf(db, cid))].sort().reverse();
  let from = Date.now() - n * DAY;
  for (const d of halted) { if (d < kstToday(from)) break; from -= DAY; }
  return new Date(from).toISOString();
}
// 사람이 네이버에서 직접 바꾼 항목 {번호: 알아챈 때}: 자동 운영은 28일 동안 그대로 둠.
// 어제 리포트의 입찰가와 오늘 것이 다른데 그 사이 우리 조치 기록이 없으면 사람이 바꾼 것. driftCheck 는 AI 가 값을 바꾼 항목만 봐서,
// AI 가 새로 넣은 키워드 · 한 번도 안 건드린 키워드를 사람이 고치면 며칠 뒤 덮어썼음 (12-29, 사람 손을 섞은 이어 돌리기 시험에서 발견)
const HANDS = "ads_hands:", HANDS_MAX = 2000;
export async function handsOf(db, cid) {
  let m = {};
  try { m = JSON.parse((await D.getSetting(db, HANDS + cid)) || "{}") || {}; } catch {}
  const from = Date.now() - UNDO_COOLDOWN_DAYS * DAY;
  return new Map(Object.entries(m).filter(([, t]) => Number(t) > from));
}
async function addHands(db, cid, ids) {
  if (!ids.length) return;
  const m = await handsOf(db, cid);
  for (const id of ids) { m.delete(id); m.set(id, Date.now()); }
  await D.setSetting(db, HANDS + cid, JSON.stringify(Object.fromEntries([...m].slice(-HANDS_MAX))));
}
export async function spotHands(db, cid, prevJson, report) {
  let prev = null;
  try { prev = JSON.parse(prevJson || "null"); } catch {}
  const at = Date.parse((prev && prev.generatedAt) || ""), list = (x) => (Array.isArray(x && x.items) ? x.items : []).filter((i) => i && i.id && Number(i.bid) > 0);
  if (!(at > 0)) return [];
  const was = new Map(list(prev).map((i) => [String(i.id), i])), diff = new Map();      // 번호 → 우리 조치인지 볼 번호들
  for (const i of list(report)) {
    const o = was.get(String(i.id)), id = String(i.id);
    // 광고그룹 입찰가를 함께 따르는 키워드는 그룹 값이 바뀐 것: 우리가 그 그룹을 바꿨는지도 봄
    if (o && (!!o.useGroupBid !== !!i.useGroupBid || Number(o.bid) !== Number(i.bid) || (o.kwOff && !i.kwOff)))
      diff.set(id, i.useGroupBid && o.useGroupBid ? [id, String(i.adgroupId || "")] : [id]);
  }
  // 캠페인 하루 예산도 같음: 사람이 올리거나 줄인 예산을 다음 날 '예산 옮기기'가 다시 바꾸지 않게
  const b0 = (prev && prev.campBudgets) || {}, b1 = (report && report.campBudgets) || {};
  for (const id of Object.keys(b1)) if (Number(b0[id]) > 0 && Number(b1[id]) > 0 && Number(b0[id]) !== Number(b1[id])) diff.set(id, [id]);
  if (!diff.size) return [];
  // 리포트를 만드는 동안(입찰가를 읽은 뒤) 한 조치도 설명되게 한 시간 앞부터
  const since = new Date(at - 3600000).toISOString(), ours = new Map();
  // 우리 조치가 있어도, 지금 값이 그 조치의 전 · 후 값이 아니면 사람이 바꾼 것 ('돈 새는 키워드'로 하루 낮췄다 되돌린 날 사람이 고친 것을 놓쳤음, 12-29)
  const now = new Map([...list(report).map((i) => [String(i.id), Number(i.bid)]), ...list(report).filter((i) => i.useGroupBid).map((i) => [String(i.adgroupId || ""), Number(i.bid)]),
    ...Object.entries((report && report.campBudgets) || {}).map(([id, v]) => [id, Number(v)])]);
  for (const a of await D.all(db, "SELECT item_id, apply_json FROM ads_actions WHERE customer_id=? AND applied=1 AND (done_at > ? OR undone_at > ?)", String(cid), since, since)) {
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
    for (const id of new Set([String(a.item_id), String(ap.objId || "")])) {
      const v = [ap.beforeValue, ap.afterValue].map(Number);
      const odd = (ap.field === "bidAmt" || ap.field === "budget") && v.every((x) => x > 0) && now.has(id) && !v.some((x) => Math.round(x) === Math.round(now.get(id)));
      ours.set(id, (ours.get(id) || false) || !odd);
    }
  }
  const by = [...diff].filter(([, ids]) => !ids.some((x) => x && ours.get(x))).map(([id]) => id);
  await addHands(db, String(cid), by);
  return by;
}
async function recentlyApplied(db, cid, itemId, auto = false) {
  // 네이버 검수에서 반려돼 끈 문구는 '되돌림'이 아님: 28일을 기다리지 않고 7일 뒤 다른 문구로 다시
  // '돈 새는 키워드'로 그날만 낮춘 것 · 그 되돌림은 잠금에서 뺌, 다음 날 평소 판단이 이어지게 (예전엔 28일 동안 그 키워드를 못 건드렸음)
  const notRunaway = ` AND apply_json NOT LIKE '%"tag":"runaway"%'`;
  if (await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND item_id=? AND applied=1 AND done_at > ?" + notRunaway,
    String(cid), String(itemId), auto ? await runningAgo(db, cid, APPLY_GAP_DAYS) : new Date(Date.now() - APPLY_GAP_DAYS * DAY).toISOString())) return true;
  // 자동 운영이 바꾼 뒤 사람이 네이버에서 직접 다른 값으로 바꾼 항목은 28일 동안 그대로 둠 (driftCheck 가 찾아 driftAt 을 남김).
  // 예전엔 사람이 올린 입찰가를 며칠 뒤 다시 내리고, 다시 켠 키워드를 다음 월요일에 또 껐음 (12-28, 이어 돌리기 시험에서 발견)
  if (auto && (await handsOf(db, cid)).has(String(itemId))) return true;
  if (auto && await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND item_id=? AND applied=1 AND json_valid(apply_json) AND json_extract(apply_json, '$.driftAt') > ?",
    String(cid), String(itemId), new Date(Date.now() - UNDO_COOLDOWN_DAYS * DAY).toISOString())) return true;
  return auto && !!(await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND item_id=? AND applied=1 AND undone_at != '' AND undone_at > ? AND apply_json NOT LIKE '%\"rejected\":true%'" + notRunaway,
    String(cid), String(itemId), new Date(Date.now() - UNDO_COOLDOWN_DAYS * DAY).toISOString()));
}
// preview=true 면 네이버에서 지금 값만 읽어 '전 → 후' 를 돌려준다(바꾸지 않음).
// 실제 적용 때는 화면이 본 값(expected)과 다시 계산한 값이 같아야 한다, 그 사이 네이버 값이 바뀌었으면 멈춘다.
// 그 고객에 광고 계정 전용 키가 저장돼 있으면 그 키로 (없으면 대행사 키)
export async function withCreds(env, client, opts = {}) {
  if (opts.creds || !client || !client.naver_creds) return opts;
  const creds = await openCreds(env, client.naver_creds, client.customer_id);
  return creds ? { ...opts, creds } : opts;
}
// 2분짜리 잠금 (끝나면 부른 쪽이 지움)
export async function takeLock(db, lockKey) {
  const nowIso = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const lk = await D.first(db, `INSERT INTO ads_limits (k, day, n) VALUES (?,?,1)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ads_limits.day > ? THEN ads_limits.n + 1 ELSE 1 END,
      day = CASE WHEN ads_limits.day > ? THEN ads_limits.day ELSE excluded.day END
    RETURNING n`, lockKey, nowIso, staleBefore, staleBefore);
  return !!lk && Number(lk.n) === 1;
}
export async function applyAction(env, db, client, { itemId, op, expected, preview }, report, opts = {}) {
  opts = await withCreds(env, client, opts);
  if (!naverAdsReady(env, opts.creds)) return { error: "네이버 광고 API 열쇠가 없습니다. 운영사 콘솔의 키와 연결에 넣어 주세요." };
  if (!Object.prototype.hasOwnProperty.call(APPLY_OPS, op)) return { error: "무엇을 할지 골라 주세요." };
  if (!report) return { error: "최신 리포트가 없어 적용할 수 없습니다." };
  const cid = client.customer_id;
  report = await attachControls(db, cid, report);
  client = withSite(client, report);
  const isAuto = !!(opts && opts.by === "auto");
  // 운영사가 '전체 멈춤'을 누르면 이미 돌고 있던 자동 운영도 다음 조치부터 멈춤 (시작할 때만 보던 것을 매 조치마다)
  if (isAuto && !preview && (await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) === "1") return { error: "운영사가 자동 운영을 전체 멈춤" };
  // 업체명 키워드, 자동 운영은 1~2위 밖인 업체명 키워드의 입찰가를 내리지 않음 (내 이름 검색을 경쟁사에 내줌)
  if (isAuto && op === "bid_down") {
    // 광고그룹 입찰가를 내리면 그룹 입찰가를 따르는 업체명 키워드도 같이 내려감, 그 그룹에 1~2위 밖 업체명 키워드가 있으면 내리지 않음
    if (String(itemId).startsWith("grp-")) {
      const kws = (Array.isArray(report && report.items) ? report.items : []).filter((k) => k && String(k.adgroupId || "") === String(itemId) && String(k.id || "").startsWith("nkw-"));
      const b = kws.find((k) => isBrandKeyword(k.name, client, k) && Number(k.rank) > BRAND_TOP_RANK);
      if (b) return { error: `이 광고그룹에 업체명 키워드('${b.name}', 평균 ${b.rank}위)가 있어 그룹 입찰가를 내리지 않음` };
    }
    const it = findItem("naver", report, null, itemId);
    if (it && String(itemId).startsWith("nkw-") && isBrandKeyword(it.name, client, it) && Number(it.rank) > BRAND_TOP_RANK)
      return { error: `업체명 키워드는 평균 ${it.rank}위라 더 내리지 않음 (1위 지키기)` };
  }
  // 기기 가중치는 같은 광고그룹 · 기기를 한 항목으로 본다 (제안 비율이 바뀌어도 7일 잠금 · 되돌리기 순서가 이어지게)
  const lockItem = op === "device_weight" ? weightItem(itemId) : itemId;
  if (await recentlyApplied(db, cid, lockItem, isAuto)) return { error: "이 항목은 최근 7일 안에 이미 바꿨습니다(자동 운영은 되돌린 뒤나 사람이 직접 바꾼 뒤 28일도 쉼). 효과가 데이터에 쌓인 뒤 다시 해 주세요." };
  const genAt = Date.parse(report.generatedAt || "");
  if (!preview && (!Number.isFinite(genAt) || Date.now() - genAt > REPORT_MAX_AGE_DAYS * DAY))
    return { error: `리포트가 ${REPORT_MAX_AGE_DAYS}일보다 오래돼 적용하지 않습니다. 새 리포트가 온 뒤 다시 해 주세요.` };
  if (preview) return applyCore(env, db, client, { itemId, op, expected, preview }, report, opts);
  // 같은 항목을 두 창에서 동시에 누르면 둘 다 7일 잠금을 통과하므로, 네이버를 부르기 전에 잠금을 먼저 잡는다
  // 잠금은 '2분 안에 잡힌 것'이면 유효 (분 단위로 비교하면 12:00:59 와 12:01:00 이 서로 다른 분이라 둘 다 통과했음).
  // 정상 종료 때는 finally 에서 지우고, 도중에 죽으면 2분 뒤 저절로 풀린다.
  const lockKey = cap(`applylock:${cid}:${lockItem}`, 120);
  const got = await takeLock(db, lockKey);
  if (!got) return { error: "같은 항목을 지금 적용하고 있습니다. 잠시 뒤 결과를 확인해 주세요." };
  try {
    if (await recentlyApplied(db, cid, lockItem, isAuto)) return { error: "이 항목은 최근 7일 안에 이미 바꿨습니다." };
    return await applyCore(env, db, client, { itemId, op, expected, preview }, report, opts);
  } finally {
    await D.run(db, "DELETE FROM ads_limits WHERE k=?", lockKey).catch(() => {});
  }
}
const REPORT_MAX_AGE_DAYS = 3;

// ---------- 광고비 안전 한도 (고객 허락 없이 광고비를 크게 바꾸지 않게) ----------
// 자동 운영의 조치마다 '하루 광고비가 얼마나 바뀔지'를 어림하고(입찰가: 그 항목 하루 광고비 × 변경 비율, 끄기: −그 항목 하루 광고비,
// 예산: 올린 만큼), 최근 7일 자동 조치와 합쳐 계정 하루 광고비의 ±spend_guard% 를 넘으면 멈춘다, '고객 확인 필요'로 남김.
// 하루 광고비 상한(max_daily_cost)을 정했으면 그 위로 늘리는 조치도 하지 않는다. 사람이 버튼으로 하는 적용은 막지 않는다.
export function estimateSpendDelta(op, perDayCost, before, after) {
  const b = Number(before), a = Number(after), c = Number(perDayCost) || 0;
  if (op === "off") return -c;
  if ((op === "bid_up" || op === "bid_down") && b > 0 && a > 0) return c * (a / b - 1);
  if (op === "budget_up" && a > b) return a - b;
  if (op === "budget_down" && a < b) return a - b;   // 예산에 늘 걸리는 캠페인만 줄이므로 줄인 만큼 덜 씀
  return 0;
}
const perDayOf = (item, report) => {
  const days = Number(report && report.period && report.period.days) || 0;
  return item && days > 0 ? (Number(item.cost) || 0) / days : 0;
};
const NEW_KEYWORD_MIN_DAILY = 1000;
export const AUTO_CAP_RATIO = 1.3;
export const BID_UP_SPEND_FACTOR = 1.3;
const BIDS_CALLS_PER_DAY = 6;
// 새 키워드 하루 광고비 어림: AI 제안은 엔진이 검색수로 어림한 estDaily, 검색어 후보는 그 검색어가 쓴 광고비 ÷ 그 기간(costDays, 보통 3일)
// 하한: 보통 1,000원. 광고비를 '줄인 만큼만' 쓰는 효율 기준 계정은 그 계정 키워드 하나가 실제로 쓰는 하루 평균의 2배(100~1,000원).
// 12-22 한 고객: 키워드 265개 중 254개가 28일에 클릭 5번도 안 되는데 모두 1,000원으로 어림해, 확장 운영을 켜고도 새 키워드가 한 개도 등록되지 않았음
export function newKeywordFloor(report) {
  if (!report || report.mode !== "efficiency") return NEW_KEYWORD_MIN_DAILY;
  const kws = (Array.isArray(report.items) ? report.items : []).filter((x) => x && x.level === "keyword");
  const days = Number(report.period && report.period.days) || 0;
  if (kws.length < 30 || !days) return NEW_KEYWORD_MIN_DAILY;                   // 키워드가 적으면 평균을 믿기 어려움
  const mean = kws.reduce((a, x) => a + (Number(x.cost) || 0), 0) / days / kws.length;
  return Math.min(NEW_KEYWORD_MIN_DAILY, Math.max(100, mean * 2));
}
// 등록한 새 키워드가 이번 주 한도에서 차지하는 몫. 처음 이틀은 어림값, 사흘 치 실적이 생기면 날마다 실제 쓴 돈 쪽으로 옮겨 감
// (어림값 몫은 7일에 걸쳐 0 으로, 실제가 더 크면 실제). 리포트 표에 없으면 실적을 모르니 어림값 그대로.
// 예전엔 실제 쓴 돈을 28일로 나눠, 갓 넣은 키워드가 어림보다 세 배 써도 보이지 않았음 (12-26 한 고객에서 확인).
export const TRIAL_FULL = "시험 중인 새 키워드가 이번 주 줄인 광고비만큼을 다 쓰는 중, 결과가 난 뒤 이어서";   // 기다리는 것이지 멈춤이 아님 (열흘 넘으면 QUIET_DAYS 가 알림)
export const TRIAL_MEASURED_DAYS = 3;
export function trialDaily(est, item, report, doneAt, paused = 0) {
  const until = String((report && report.period && report.period.until) || "").slice(0, 10);
  const from = doneAt ? kstToday(Date.parse(doneAt)) : "";
  const live = item && /^\d{4}-\d{2}-\d{2}$/.test(until) && from ? dayNum(until) - dayNum(from) + 1 - paused : 0;      // 광고가 멈춘 날은 나누지 않음
  if (live < TRIAL_MEASURED_DAYS) return Math.max(est, perDayOf(item, report));
  const days = Math.min(live, Number(report.period.days) || live);
  return Math.max((Number(item.cost) || 0) / days, est * Math.max(0, 7 - live) / 7);
}
// 새 키워드 시작 입찰가: 네이버의 3위 예상 입찰가 · 고객 최대 입찰가 중 낮은 쪽이 그룹 기본 입찰가보다 쌀 때만 그 값, 아니면 0(그룹 기본값 그대로).
// 그룹 기본값보다 비싸게 시작하는 일은 없음. 그룹 기본값으로 넣은 새 키워드가 1위에 붙어 클릭 몇 번에 시험할 돈을 다 쓰던 일을 막음 (12-26).
export function newKeywordBid(suggested, groupBid, maxBid = 0) {
  const g = Number(groupBid) || 0, lim = [Number(suggested) || 0, Number(maxBid) || 0].filter((x) => x > 0);
  if (!(g > 0) || !lim.length) return 0;
  const bid = Math.max(BID_FLOOR, Math.floor(Math.min(...lim) / 10) * 10);
  return bid < g ? bid : 0;
}
// 시험 중인 새 키워드 가운데 자리값이 지나친 것: 등록 때 어림의 두 배 넘게 쓰고 · 1~2위이고 · 아직 안 팔렸고 · 3위 예상 입찰가가 지금보다 쌈.
// 성과가 나쁘다는 판정이 아니라(클릭이 적어 모름) 시험을 3위 자리에서 이어가게 하는 것. 줄인 돈으로 다른 후보도 시험함.
// 다만 시험할 돈이 다 차서 다른 후보가 기다리는 동안(blocked)에는 두 배가 안 돼도 그 돈의 절반 이상을 혼자 쓰면 낮춤.
// 예전엔 두 배를 넘지 않는 한 1위에 붙은 하나가 시험할 돈을 몇 주씩 다 차지해도 그대로였고, 왜 그대로인지도 남지 않았음 (12-28).
// 이때는 3위 예상 입찰가가 없어도 낮춤: 12-28 한 고객은 1~2위인데 예상치가 없거나 지금 입찰가보다 비싸게 나와 계속 못 낮추고 있었음.
export const TRIAL_COSTLY = 2;
// 시험 키워드를 3주 전에 끄는 단 한 경우: 이 계정의 보통 구매율이면 3건은 팔렸을 만큼 눌렸는데 하나도 안 팔림 (우연히 그럴 일은 5%).
// 12-30 겨루기 시험(같은 돈, 24가지 상황, 1년): 이 규칙은 거의 모든 상황에서 이득이거나 그대로. 반대로 '클릭이 적으면 더 기다려 주기'는
// 새 후보를 덜 시험하게 돼 손해였고, 기한을 2주 · 10일로 줄이는 것은 좋은 후보가 바닥나면 손해라 하지 않음.
export const TRIAL_DUD_SALES = 3, TRIAL_DUD_DAYS = 10;
// 보통 구매율: 업체명 · 시험 중 키워드를 뺀 키워드 전체. 구매가 10건도 안 되면 0 (모름, 일찍 끄지 않음)
export function plainRate(report, skip = new Set()) {
  let clk = 0, conv = 0;
  for (const i of (report && Array.isArray(report.items) ? report.items : []))
    if (i && i.level === "keyword" && !i.brand && !i.untracked && !skip.has(String(i.id))) { clk += Number(i.clk) || 0; conv += Number(i.conv) || 0; }
  return conv >= 10 && clk > 0 ? Math.min(1, conv / clk) : 0;
}
export const TRIAL_HOG = 0.5;
// 시험 키워드마다 { 하루 광고비, 낮출 것인지, 아니면 그 이유 }. 광고비 많은 순
export function trialSeats(report, trials, { blocked = false } = {}) {
  const pos3 = (report && report.pos3Bids) || {}, items = new Map((Array.isArray(report && report.items) ? report.items : []).filter(Boolean).map((i) => [String(i.id), i]));
  const until = String((report && report.period && report.period.until) || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return [];
  const rows = trials.map((a) => {
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
    const id = String(ap.objId || ""), est = Number(ap.estDaily) || NEW_KEYWORD_MIN_DAILY, it = items.get(id);
    return { a, id, est, it, bid3: Number(pos3[id]) || 0, name: a.item_name, daily: trialDaily(est, it, report, a.done_at, a.paused || 0) };
  }).sort((x, y) => y.daily - x.daily);
  const total = rows.reduce((n, r) => n + r.daily, 0);
  const whyNot = ({ a, est, it, bid3, daily }) => {
    if (!it) return "아직 광고비가 거의 없어 지켜보는 중";
    if (isControl(report, it)) return "실험 대조군이라 그대로 둠";
    if (Number(it.sales) > 0 || Number(it.conv) > 0) return "팔린 적이 있어 자리를 그대로 둠";
    if (dayNum(until) - dayNum(kstToday(Date.parse(a.done_at))) + 1 - (a.paused || 0) < TRIAL_MEASURED_DAYS) return "등록한 지 며칠 안 돼 지켜보는 중";
    if (!(Number(it.rank) > 0 && Number(it.rank) <= 2)) return "이미 비싼 자리(위쪽 두 자리)가 아님";
    if (!(Number(it.bid) > BID_FLOOR)) return "지금 입찰가를 모르거나 이미 가장 낮은 입찰가";
    const hog = blocked && daily >= total * TRIAL_HOG;
    if (!(bid3 > 0 && Number(it.bid) > bid3)) return hog ? "" : "세 번째 자리 예상 입찰가를 못 받았거나 지금 입찰가보다 쌀 것이 없음";
    if (daily > est * TRIAL_COSTLY || hog) return "";
    return "어림한 만큼만 쓰는 중";
  };
  // 예상 입찰가가 없거나 지금보다 비싸게 나오면 bid3 = 0: 평소 한 걸음만 낮춤 (실제로 1~2위에 있다는 사실이 예상치보다 확실함)
  return rows.map((r) => ({ id: r.id, name: r.name, bid3: r.it && r.bid3 < Number(r.it.bid) ? r.bid3 : 0, daily: r.daily, why: whyNot(r) }));
}
export const costlyTrials = (report, trials, o = {}) => trialSeats(report, trials, o).filter((t) => !t.why).map(({ id, name, bid3 }) => ({ id, name, bid3 }));
// 버튼으로 등록할 수 있는 말: 새 키워드 후보 + 업체명 키워드(brandKeyword). 업체명은 자동 운영이 스스로 넣지 않게 후보 목록과 따로 옴
const newKeywordOf = (report, itemId) => [...(Array.isArray(report && report.positiveKeywords) ? report.positiveKeywords : []), report && report.brandKeyword]
  .find((x) => x && x.term && `pos:${x.adgroupId || ""}|${x.term}` === String(itemId));
export function newKeywordDaily(report, itemId) {
  const pk = newKeywordOf(report, itemId);
  if (!pk) return NEW_KEYWORD_MIN_DAILY;
  const days = Number(pk.costDays) > 0 ? Number(pk.costDays) : Number(report.period && report.period.days) || 1;
  return Math.max(newKeywordFloor(report), Number(pk.estDaily) || 0, (Number(pk.cost) || 0) / days);
}
async function warmEarlyIds(db) {
  try { const v = JSON.parse((await D.getSetting(db, WARM_EARLY_KEY)) || "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}
async function isWarm(db, client, report, today) {
  return !(await warmEarlyIds(db)).includes(String(client.customer_id))
    && (!client.autopilot_on_at || dayNum(today) - dayNum(client.autopilot_on_at) < warmupDays(report));
}
// 지금 저장된 리포트로 새 키워드 등록을 돌리면 몇 개가 되겠나 (읽기만, 네이버를 부르지 않음).
// 12-22: 새 키워드가 몇 주 동안 0개였는데 다음 날 아침이 돼야 까닭을 알 수 있었음. 금액은 가려서 돌려줌 (공개 기록에 남음)
export async function expandPreview(db, client, today = kstToday()) {
  const report = await attachControls(db, client.customer_id, await getReport(db, client.customer_id));
  if (!report) return { candidates: 0, fits: 0, why: "리포트 없음" };
  const cands = (Array.isArray(report.positiveKeywords) ? report.positiveKeywords : []).filter((x) => x && x.term && x.adgroupId && x.kind !== "lead");
  const live = { n: (await autoTrials(db, client.customer_id)).filter((a) => a.age < TRIAL_DAYS).length };
  const room = Math.max(0, Math.min(AUTO_LIMIT.expand, MAX_TRIALS - Number((live && live.n) || 0)));
  const warm = await isWarm(db, client, report, today);
  const stop = regulatedOf(client, report) || marginGate(client, report, "expand") || (await autoBrake(db, client)) || holidayFreeze(today) || "";
  const guard = await spendGuard(db, client, report, { warm });
  const why = {}, guard0 = guard.used;
  let fits = 0;
  for (const k of cands) {
    if (stop || fits >= room) break;
    const g = guard.check(`pos:${k.adgroupId}|${k.term}`, "add_keyword", {});
    if (g.ok) { fits++; guard.commit(g.d); } else why[g.reason] = (why[g.reason] || 0) + 1;
  }
  const hide = (s) => String(s).replace(/[\d,.]+(원|%)/g, "○$1");
  // 줄인 만큼만 쓰는 한도가 어디에 묶였는지 (하루 광고비 대비 %, 금액은 안 나감)
  const pc = (n) => (guard.base > 0 ? Math.round((n / guard.base) * 1000) / 10 : null), u = guard0;
  const quota = { saved: pc(-u.down), used: pc(u.up), trialEst: pc(u.trialEst), trialNow: pc(u.trialNow),
    cheapest: cands.length ? pc(Math.min(...cands.map((k) => newKeywordDaily(report, `pos:${k.adgroupId}|${k.term}`)))) : null };
  return { quota, candidates: cands.length, room, live: Number((live && live.n) || 0), fits, warm, stop: hide(stop),
    why: hide(Object.entries(why).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}개`).slice(0, 3).join(" / ")) };
}
// 리허설용: 새 문구를 지금 등록한다면 네이버에 보낼 내용이 제대로 만들어지는지, 실제 광고를 읽어 만들어만 봄 (보내지 않음 · 개수와 칸 이름만 돌려줌)
export async function copyPreview(env, db, client, adIds, opts = {}) {
  opts = await withCreds(env, client, opts);
  const ids = (Array.isArray(adIds) ? adIds : []).map(String).filter((x) => x.startsWith("nad-")).slice(0, 3);
  const out = { checked: 0, ok: 0, why: [], shape: "" };
  for (const id of ids) {
    const got = await getObject(env, client.customer_id, "ad", id, opts);
    out.checked++;
    if (!got.ok || !got.data) { out.why.push("광고를 읽지 못함"); continue; }
    const b = adLikeBody(got.data, "확인용 새 제목", "네이버에 보내지 않는 확인용 설명 문구입니다 스무 글자");
    const ad = (b.body && b.body.ad) || {};
    const bad = b.error || (!b.body.nccAdgroupId ? "광고그룹 번호 없음" : !(ad.pc && ad.pc.final) && !(ad.mobile && ad.mobile.final) ? "연결 주소 없음" : "");
    if (bad) out.why.push(bad); else out.ok++;
    if (!out.shape) out.shape = `${String(got.data.type || "?").slice(0, 30)} · 연결 칸 ${Object.keys(ad).join("+") || "없음"} · 원래 광고 칸 ${Object.keys(got.data.ad || {}).join("+") || "없음"}`
      + ((b.body && b.body.assets) ? ` · 제목 ${b.body.assets.filter((x) => x.linkType === "HEADLINE").length}개 · 설명 ${b.body.assets.filter((x) => x.linkType === "DESCRIPTION").length}개` : "")
      + ((Array.isArray(got.data.assets) ? got.data.assets : []).some((x) => x && x.pin) ? " · 고정된 제목 있음" : "");
  }
  out.why = [...new Set(out.why)];
  return out;
}
// 리허설용: 오늘 아침 리포트의 홍보문구 초안을 지금 등록한다면 보낼 내용이 만들어지는지 (읽기만 · 개수와 칸 이름만)
export async function promoPreview(env, db, client, opts = {}) {
  opts = await withCreds(env, client, opts);
  const report = await getReport(db, client.customer_id);
  const ideas = (report && Array.isArray(report.extensionIdeas) ? report.extensionIdeas : []).filter((x) => x && x.adgroupId).slice(0, 4);
  const out = { checked: 0, ok: 0, why: [], shape: "" }, shapes = new Set();
  for (const ei of ideas) {
    const got = await getObject(env, client.customer_id, "adgroup", String(ei.adgroupId), opts);
    if (!got.ok || !got.data) { out.checked++; out.why.push("광고그룹을 읽지 못함"); continue; }
    for (const [kind, k] of Object.entries(EXT_KINDS)) {
      if (!Array.isArray(ei[k.field]) || !ei[k.field].length) continue;
      out.checked++;
      const b = extBody(client.customer_id, got.data, kind, ei[k.field]);
      if (b.error) out.why.push(b.error); else { out.ok++; shapes.add(`${b.body.type} · 채널 ${b.body.pcChannelId ? "있음" : "없음"}`); }
    }
  }
  out.shape = [...shapes].join(", ");
  out.why = [...new Set(out.why)];
  return out;
}
export const REAL_COST_ROOM = 1.1;
export const EFF_AT = "ads_eff_at:", EFF_ROOF_DAYS = 14;      // 마지막으로 클릭 값으로 판단한 때 (고객마다)
export const SAVED_CARRY_DAYS = 28;      // 아낀 광고비를 새 시험에 이어 쓸 수 있는 기간
export async function spendGuard(db, client, report, { warm = false } = {}) {
  const days = Number(report && report.period && report.period.days) || 0;
  const base = days > 0 ? (Number(report.totals && report.totals.cost) || 0) / days : 0;
  const pct = (Number(client.spend_guard) || SPEND_GUARD_DEFAULT) / 100;
  const capSet = Number(client.max_daily_cost) || 0;
  const vat = !!(report && report.settings && report.settings.vat);
  // 고객이 '구매만'을 골랐는데 오늘 리포트는 전환 상세 보고서를 못 받아 '모든 전환'(회원가입 · 장바구니 포함)으로 계산됨 →
  // 매출이 부풀어 보여 증액 판정이 나기 쉬움. 그런 날은 광고비를 늘리는 조치를 하지 않는다 (줄이는 쪽은 그대로).
  const cb = (report && report.convBasis) || {};
  const convFallback = cb.fallback === "failed" || cb.fallback === "suspect" || (!!client.conv_basis && client.conv_basis !== "all" && cb.basis === "all" && cb.fallback !== "nodata");
  const capScale = vat ? 1 : 1.1;
  // 하루 상한을 정하지 않은 고객: 자동 운영을 켜기 전 2주 하루 평균의 1.3배를 상한으로 (주간 +15% 가 매주 쌓여 몇 달 뒤 몇 배가 되지 않게)
  let capAuto = 0;
  // 켜기 전 2주 하루 평균, 그때 광고가 통째로 멈췄던 날은 뺌
  const preRows = client.autopilot_on_at ? await D.all(db, "SELECT date, cost FROM ads_history WHERE customer_id=? AND date < ? ORDER BY date DESC LIMIT 42",
    client.customer_id, String(client.autopilot_on_at)).catch(() => []) : [];
  const preOff = haltedDays(preRows), pre14 = preRows.filter((r) => !preOff.has(String(r.date))).slice(0, 14);
  const pre = pre14.length >= 7 ? pre14.reduce((a, r) => a + (Number(r.cost) || 0), 0) / pre14.length : 0;
  // 전환이 적은 계정은 '클릭 값 판단'과 '이익 판단'을 며칠마다 오감. 이익 판단인 날에만 아래 천장(켜기 전의 1.1배)이 풀려
  // 광고비가 조금씩 늘던 것: 최근 14일에 한 번이라도 클릭 값으로 판단했으면 천장을 그대로 둠 (12-28, 이어 돌리기 시험에서 발견)
  const effAt = String(await D.getSetting(db, EFF_AT + client.customer_id).catch(() => "") || "");
  const costRoof = !!report && (noProfit(report) || ((report.mode || "profit") === "profit" && effAt > new Date(Date.now() - EFF_ROOF_DAYS * DAY).toISOString()));
  if (!(Number(client.max_daily_cost) > 0)) {
    const preAvg = pre || base;
    capAuto = preAvg > 0 ? Math.round(preAvg * AUTO_CAP_RATIO * capScale) : 0;
  }                    // 하루 상한은 '부가세 포함', 부가세 빼고 계산하는 계정이면 모두 맞춰 비교
  // 상한 비교는 '최근 7일 실제 하루 광고비'와 리포트 기간 평균 중 큰 쪽으로, 28일 평균만 보면 지난주 늘린 몫이 7/28 만 반영돼
  // 매주 조금씩 상한을 넘어 올라감 (리포트의 일별 광고비 = ads_history, 리포트와 같은 기준)
  // 광고가 멈춘 날은 뺌: 0원이 섞이면 상한까지 여유가 있어 보여 다시 켠 뒤 너무 많이 늘리게 됨
  const h = await runningDays(db, client.customer_id, 7);
  const recent = h.length >= 3 ? h.reduce((a, r) => a + (Number(r.cost) || 0), 0) / h.length : 0;
  const objOf = (r) => { try { return String((JSON.parse(r.apply_json || "{}") || {}).objId || ""); } catch { return ""; } };
  const trialsNow = await autoTrials(db, client.customer_id);
  const pausedOf = new Map(trialsNow.map((a) => [a.id, a.paused])), trialOf = new Map(trialsNow.map((a) => [objOf(a), a]));
  const capBase = Math.max(base, recent) * capScale;
  // 최근 7일 네이버에 적용한 조치, 자동 운영뿐 아니라 운영사가 버튼으로 적용한 것도 함께 셈 (겹치면 한도를 넘던 것).
  // 되돌린 조치는 '되돌린 날'에 반대로 셈, 되돌려서 늘어난 광고비가 한도 밖으로 새지 않게
  // 장부는 둘: 이번 주(7일, 모든 한도)와 최근 4주(아낀 돈 중 아직 못 쓴 몫을 이어 쓰기 위한 것, 아래 carryOk)
  const ago = (n) => new Date(Date.now() - n * DAY).toISOString();
  const since7 = ago(7), since28 = ago(SAVED_CARRY_DAYS);
  const acts = await D.all(db, `SELECT id, op, item_id, before_json, apply_json, undone_at, done_at FROM ads_actions WHERE customer_id=? AND applied=1
      AND ((undone_at='' AND done_at > ?) OR undone_at > ?)`, client.customer_id, since28, since28);
  const ledger = (since) => {
    let up = 0, down = 0, trialEst = 0, trialNow = 0;
    const week = acts.filter((r) => (r.undone_at ? r.undone_at > since : r.done_at > since));
    const addedNow = new Set(week.filter((r) => r.op === "add_keyword").map(objOf));      // 이번 주 셈에 등록 자체가 들어 있는 시험 키워드
    for (const r of week) {
      let b = {}, ap = {};
      try { b = JSON.parse(r.before_json || "{}") || {}; } catch {}
      try { ap = JSON.parse(r.apply_json || "{}") || {}; } catch {}
      // 시험 키워드 자리 낮추기: 이번 주에 등록한 것이면 그 키워드의 실제 광고비로 이미 셈, '줄인 돈'으로 두 번 세지 않음.
      // 등록한 지 7일이 지난 것은 위 셈에 없으므로 '줄인 돈'으로 셈 (예전엔 이것도 빼서, 낮춰도 새 후보를 시험할 자리가 안 생겼음, 12-28)
      const cutId = ap.tag === "trial" ? String(ap.objId || r.item_id || "") : "";
      if (cutId && addedNow.has(cutId)) continue;
      if (ap.tag === "shift") continue;          // 예산 옮기기는 같은 금액을 빼고 더함, 늘림 · 줄임 어느 쪽 한도도 쓰지 않음
      // 갓 넣은 키워드는 기간(28일)으로 나누면 하루 광고비가 실제보다 적게 나옴, 등록한 날부터 나눔
      const cutAdd = cutId ? trialOf.get(cutId) : null, cutItem = cutAdd ? findItem("naver", report, null, cutId) : null;
      const perDay = cutItem ? trialDaily(0, cutItem, report, cutAdd.done_at, cutAdd.paused || 0) : b.perDay && b.perDay.cost;
      let d = estimateSpendDelta(r.op, perDay, ap.beforeValue, ap.afterValue);
      if ((r.op === "budget_up" || r.op === "budget_down") && vat) d *= 1.1;
      // 등록할 때 어림한 값과 실제로 쓰고 있는 광고비 중 큰 쪽 (어림보다 많이 쓰는 새 키워드가 한도 밖으로 새지 않게)
      if (r.op === "add_keyword") {
        const it = ap.objId ? findItem("naver", report, null, String(ap.objId)) : null;
        d = trialDaily(Number(ap.estDaily) || NEW_KEYWORD_MIN_DAILY, it, report, r.undone_at ? "" : r.done_at, pausedOf.get(r.id) || 0);
        if (!r.undone_at) { trialEst += Number(ap.estDaily) || NEW_KEYWORD_MIN_DAILY; trialNow += d; }
      }
      if (r.undone_at) { if (r.done_at > since) continue; d = -d; }   // 이번 주에 하고 이번 주에 되돌림 = 0 · 지난주 조치를 이번 주에 되돌림 = 반대로
      if (d > 0) up += d; else down += d;
    }
    return { up, down, trialEst, trialNow };
  };
  const month = ledger(since28);
  let { up, down, trialEst, trialNow } = ledger(since7);
  // 이번 주 아낀 돈이 모자라도, 지난 4주에 아끼고 아직 못 쓴 몫이 있으면 이어 씀. 장부(4주 늘린 몫 ≤ 4주 줄인 몫)와
  // 실제(최근 7일 하루 광고비 + 이번 몫 ≤ 4주 하루 평균)를 둘 다 봐서 총액은 늘지 않음. 예전엔 7일이 지나면 못 쓴 몫이 사라져
  // 광고비만 계속 줄고 새 후보는 한 주에 하나꼴이었음 (12-28, 10주 이어 돌리기 시험에서 발견)
  const carryOk = (d) => recent > 0 && recent + d <= base && month.up + d <= -month.down;
  const cap = capSet || capAuto;
  const won = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
  // 광고비를 늘리기 전에 갖춰야 할 것, 하나라도 빠지면 늘리는 조치만 보류 (줄이는 조치는 계속)
  const prereq = increasePrereq(client, report, cap);
  // 시장 달력: 성수기 앞 · 수요가 크게 느는 날 앞이면 늘리는 한도를 넓히고(×1.5), 비수기 · 수요가 주는 날 앞이면 좁힘(×0.5)
  const season = seasonFactor(report);
  const upPct = pct * season.mul;
  return {
    base, pct, cap, capAuto: !capSet && capAuto > 0, prereq,
    get used() { return { up, down, trialEst, trialNow }; },
    check(itemId, op, pv) {
      let d = estimateSpendDelta(op, perDayOf(findItem("naver", report, null, itemId), report), pv && pv.before, pv && pv.after);
      if ((op === "budget_up" || op === "budget_down") && vat) d *= 1.1;                 // 네이버 하루 예산은 부가세 빼고, 리포트 광고비(부가세 포함)와 같은 기준으로
      if (op === "add_keyword") d = newKeywordDaily(report, itemId);   // 새 키워드도 광고비가 늘어남
      // 입찰가를 올리면 클릭 수도 늘어 '하루 광고비 × 변경 비율'보다 더 늘어남, 늘리는 쪽은 1.3배 · 최소 하루 500원으로 어림 (특히 지금 광고비가 거의 없는 하위 순위 키워드)
      if (op === "bid_up" && d > 0) d = Math.max(d * BID_UP_SPEND_FACTOR, NEW_KEYWORD_MIN_DAILY / 2);
      // 전환 추적이 없는 계정: 매출을 모르니 광고비 총액은 늘리지 않고, 이번 주 줄인 만큼만 클릭 효율 좋은 키워드로 옮김.
      // 시뮬레이션(추적 없는 시장 · 120개): 증액 없음 대비 8주 이익 합계 +73만 · 한도 없이 늘리면 오히려 나빠짐
      // 매출로 이익을 잴 수 없는 계정은 총 광고비를 늘리지 않음: 장부가 어긋나도 실제 광고비로 한 번 더 막음 (하루 출렁임 10%는 봐줌)
      if (d > 0 && costRoof && pre > 0 && recent + d > pre * REAL_COST_ROOM)
        return { ok: false, d, full: true, reason: (noProfit(report) ? effWhy(report) : "이익 판단으로 바뀐 지 2주가 안 돼") + " 총 광고비를 켜기 전보다 늘리지 않음, 최근 하루 광고비가 켜기 전 수준까지 차서 더 줄인 뒤에 이어서" };
      if (d > 0 && noProfit(report) && up + d > -down && !carryOk(d) && trialNow > 0 && trialNow + d > -down && down < 0)
        return { ok: false, d, full: true, reason: TRIAL_FULL };
      if (d > 0 && noProfit(report) && up + d > -down && !carryOk(d))
        return { ok: false, d, full: true, reason: effWhy(report) + " 이번 주 줄인 광고비만큼만 효율 좋은 키워드로 옮김, 더 줄인 뒤에 이어서" };
      if (d > 0 && prereq.length)
        return { ok: false, d, reason: `광고비를 늘리기 전 준비가 안 됨, ${prereq.join(" · ")}` };
      if (d > 0 && warm)
        return { ok: false, d, reason: `켠 뒤 ${warmupDays(report)}일은 손해 줄이기만, 광고비를 늘리는 조치는 그 뒤부터` };
      if (d > 0 && base <= 0)
        return { ok: false, d, reason: "계정 하루 광고비를 몰라 늘리는 조치는 하지 않음, 고객 확인 필요" };
      if (d > 0 && convFallback)
        return { ok: false, d, reason: "오늘은 구매 전환 자료를 못 받아 모든 전환으로 계산됨, 광고비를 늘리는 조치는 쉼" };
      if (d > 0 && cap && capBase + (up + down + d) * capScale > cap)
        return { ok: false, d, reason: `하루 광고비 상한(${won(cap)}${!capSet ? " · 켜기 전 하루 평균의 1.3배, 설정에서 바꿀 수 있음" : ""})을 넘게 됨, 고객 확인 필요` };
      if (base > 0 && d > 0 && up + d > base * upPct)
        return { ok: false, d, reason: `이번 주 광고비 증가 한도(+${Math.round(upPct * 100)}%${season.mul !== 1 ? ` · ${season.why}` : ""}, 하루 약 ${won(base * upPct)})에 도달, 고객 확인 필요` };
      // 줄이는 쪽(손해 키워드 끄기 · 입찰가 낮추기)은 주간 한도를 두지 않음, 시뮬레이션에서 감소 한도가 손해 광고를
      // 몇 주씩 붙잡아 이익을 거의 다 날림(시장 1: 744만 → 16만원). 급변은 입찰가 ±30% · 7일 잠금 · 월요일 끄기 개수 제한이 막음
      return { ok: true, d };
    },
    commit(d) { if (d > 0) { up += d; month.up += d; } else { down += d; month.down += d; } },
    // 되돌리기처럼 '얼마나 늘어나는지'만 아는 경우, 상한 · 주간 증가 한도 · 전환 자료 대체 날을 똑같이 봄
    checkDelta(d) {
      if (!(d > 0)) return { ok: true, d };
      if (base <= 0) return { ok: false, d, reason: "계정 하루 광고비를 몰라 광고비가 늘어나는 되돌리기는 하지 않음" };
      if (convFallback) return { ok: false, d, reason: "오늘은 구매 전환 자료를 못 받아 광고비가 늘어나는 되돌리기는 쉼" };
      if (costRoof && pre > 0 && recent + d > pre * REAL_COST_ROOM) return { ok: false, d, reason: "최근 하루 광고비가 켜기 전 수준까지 차서, 광고비가 늘어나는 되돌리기는 더 줄인 뒤에" };
      if (cap && capBase + (up + down + d) * capScale > cap) return { ok: false, d, reason: `하루 광고비 상한(${won(cap)})을 넘게 됨, 되돌리기 보류` };
      if (up + d > base * upPct) return { ok: false, d, reason: `이번 주 광고비 증가 한도에 도달, 되돌리기는 다음 주에` };
      return { ok: true, d };
    },
  };
}

// ---------- 자동 운영이 쉬는 때 ----------
export const WARM_EARLY_KEY = "ads_warm_early";   // 지켜보기(켠 뒤 손해 줄이기만)를 일찍 끝낸 고객번호 목록 (JSON 배열)
export const AUTOPILOT_WARMUP_DAYS = 14;
// 전환 추적이 있는 계정은 1주, 시뮬레이션(2개 시장 × 100개 · 계절 · 급증 포함): 2주 → 1주로 줄이면 8주 이익 548만 → 551만 · 259만 → 264만.
// 지켜보기가 길면 그동안 잘 되는 키워드를 못 키워 손해(과보호). 추적 없는 계정은 매출을 몰라 2주 그대로 (같은 실험에서 1주가 더 나빴음)
export const AUTOPILOT_WARMUP_DAYS_TRACKED = 7;
export const warmupDays = (report) => (report && report.mode && report.mode !== "efficiency" ? AUTOPILOT_WARMUP_DAYS_TRACKED : AUTOPILOT_WARMUP_DAYS);
const WARM_SKIP_TASKS = ["copy", "expand"];   // 켠 뒤 2주 동안 쉬는 일 (나머지는 하되 광고비가 늘어나는 조치만 막음)
export const BRAKE_RATIO = 1.4;
// 광고비를 늘리는 조치 전에 갖춰야 할 것: 전환 추적(매출 · 문의를 셈) · 업체명이 다른 말과 겹치면 업체명 키워드 지정 · 하루 상한
// 시장 달력(엔진이 작년 같은 때 이 계정 성과로 계산) · 데이터랩 수요 예측 → 늘리는 한도 배수.
// 넓히기만 함: 시뮬레이션(계절 ±40% · 150개)에서 비수기에 좁히면(×0.5) 이익이 조금 줄었음(−0.4%), 비수기는 엔진의 판단이 알아서 줄임
export function seasonFactor(report, today = kstToday()) {
  const s = (report && report.season) || null, dm = (report && report.demand) || null;
  let mul = 1, why = "";
  const n = s && Number.isFinite(Number(s.next14)) ? Number(s.next14) : dm && Number.isFinite(Number(dm.next4)) ? Number(dm.next4) : null;
  if (n != null && n >= 0.2) { mul = 1.5; why = `성수기 앞 (작년 다음 2주 수요 +${Math.round(n * 100)}%)`; }
  for (const e of (s && Array.isArray(s.events) ? s.events : [])) {
    const gap = dayNum(String(e.date)) - dayNum(today);
    if (!Number.isFinite(gap) || gap < -1 || gap > 3) continue;                          // 그날 사흘 전부터 다음 날까지
    if (Number(e.lift) >= 0.3 && mul < 1.5) { mul = 1.5; why = `${e.name} 앞 (작년 그날 수요 +${Math.round(e.lift * 100)}%)`; }
  }
  return { mul, why };
}
// ---------- 심의 업종 ----------
// 병원 · 의원 · 치과 · 한의원(의료광고 사전심의) · 건강기능식품 · 의료기기(표시 · 광고 심의) · 금융 · 대부 · 보험(광고 심의 · 금지 표현) · 변호사(변호사 광고 규정)는
// AI 가 새 광고 문구를 자동 등록하지 않고(심의 받은 문구만 써야 함) 새 키워드도 자동 등록하지 않음. 입찰가 · 끄기 · 제외 키워드는 계속.
// 업체 이름 · 업체명 키워드 · 광고 키워드 이름으로 자동 판단 (운영사가 고객 설정 '심의 업종'으로 직접 켜거나 끌 수 있음)
const REGULATED = [
  ["의료", /병원|(?<!국회)의원|치과|한의원|한방병원|피부과|성형외과|성형수술|클리닉|정형외과|신경외과|안과|이비인후과|산부인과|비뇨|내과|소아과|재활의학|의료|임플란트|치아교정|라식|라섹|보톡스|필러|탈모치료|도수치료|건강검진|약국/],
  ["건강기능식품 · 의료기기", /건강기능식품|건기식|영양제|다이어트약|의료기기|보청기|콘택트렌즈/],
  ["법률", /법무법인|법률사무소|변호사|로펌/],
  ["금융 · 대부 · 보험", /대출|대부업|카드론|햇살론|보험상품|보험가입|보험설계|실비보험|암보험|저축은행|투자자문|주식리딩|코인투자|코인 투자|가상자산/],
];
export function regulatedOf(client, report = null) {
  if (client && (client.regulated === 0 || client.regulated === "0")) return "";
  const text = [client && client.name, client && client.naver_name, client && client.brand_terms,
    ...((report && Array.isArray(report.items) ? report.items : []).slice(0, 40).map((i) => i && i.name))].filter(Boolean).join(" ");
  const hit = REGULATED.find(([, re]) => re.test(text));
  if (client && (client.regulated === 1 || client.regulated === "1")) return `심의 업종${hit ? `(${hit[0]})` : ""}`;
  return hit ? `심의 업종(${hit[0]})` : "";
}
export function increasePrereq(client, report, cap) {
  const out = [];
  if (report && report.brandAmbiguous && !String((client && client.brand_terms) || "").trim()) out.push("업체명이 다른 말과 겹침, 고객 설정의 '업체명 키워드'를 적어 주세요");
  if (!(cap > 0)) out.push("하루 광고비 상한을 정하지 못함 (설정에서 하루 상한을 넣으면 시작)");
  return out;
}
export const PROFIT_BRAKE_RATIO = 0.6;      // 최근 7일 하루 이익이 그 전 2주 평균의 60% 아래로
export const PROFIT_BRAKE_MIN = 30000;      // … 그리고 한 주 이익이 3만원 넘게 줄었을 때만 (작은 계정의 흔들림으로 서지 않게)
// 브레이크가 섰을 때 '줄어든 만큼'이 이 계정이 평소에도 오르내리던 폭 안인가. 쉬는 것은 같고 안내만 다름
// (12-24: 지난 기록으로 보니 이익 브레이크가 16주 중 11주에 걸려, 매번 '원인을 확인해 주세요'라고 하면 진짜 문제를 못 알아봄)
const brakeAdvice = (usual) => (usual ? "이 계정이 평소에도 오르내리던 폭 안이라 급히 볼 일은 아님" : "원인을 확인해 주세요");
async function usualDrop(db, cid, dropPerDay, rows, kind) {
  const weekly = await weeklyPastOf(db, cid);
  if (kind === "conv") {
    const sw = pastSwing(weekly, 7, (w) => Number(w[2]) || 0, (w) => Number(w[2]) > 0);
    return sw != null && dropPerDay <= SCORE_SWING_X * sw;
  }
  const t = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  if (!(t("sales") > 0)) return false;
  const rate = (t("profit") + t("cost")) / t("sales");
  const sw = pastSwing(weekly, 7, (w) => (Number(w[3]) || 0) * rate - (Number(w[0]) || 0), (w) => Number(w[3]) > 0);
  return sw != null && dropPerDay <= SCORE_SWING_X * sw;
}
export async function autoBrake(db, client) {
  const rows = await runningDays(db, client.customer_id, 23);          // 광고가 멈춘 날은 빼고 견줌
  if (rows.length < 10) return "";
  const acts = await D.first(db, "SELECT COUNT(*) AS n FROM ads_actions WHERE customer_id=? AND by_who='auto' AND applied=1 AND undone_at='' AND done_at > ?",
    client.customer_id, new Date(Date.now() - 14 * DAY).toISOString()).catch(() => null);
  if (!acts || !Number(acts.n)) return "";
  const avg = (xs) => xs.reduce((a, r) => a + (Number(r.cost) || 0), 0) / xs.length;
  const recent = avg(rows.slice(0, 3)), prev = avg(rows.slice(3, 17));
  // 이익 브레이크, 광고비가 아니라 결과(이익)를 봄. 구매가 며칠 늦게 잡히므로 최근 2일은 빼고 그 앞 7일 vs 그 전 2주
  if (rows.length >= 16) {
    const pAvg = (xs) => xs.reduce((a, r) => a + (Number(r.profit) || 0), 0) / xs.length;
    const pRecent = pAvg(rows.slice(2, 9)), pPrev = pAvg(rows.slice(9, 23));
    if (pPrev > 0 && pRecent < pPrev * PROFIT_BRAKE_RATIO && (pPrev - pRecent) * 7 >= PROFIT_BRAKE_MIN) {
      const usual = await usualDrop(db, client.customer_id, pPrev - pRecent, rows.slice(2, 23), "profit");
      return `이익 브레이크: 최근 7일 하루 이익(약 ${Math.round(pRecent).toLocaleString("ko-KR")}원)이 그 전 2주 평균(약 ${Math.round(pPrev).toLocaleString("ko-KR")}원)보다 ${Math.round((1 - pRecent / pPrev) * 100)}% 줄어 새 조치는 쉬고 역효과 난 조치만 되돌림, ${brakeAdvice(usual)} (회복되면 다시 함)`;
    }
  }
  // 전환 브레이크, 매출을 모르는 계정은 이익 브레이크가 못 섬('이익' = −광고비). 전환이 잡히면 최근 7일 vs 그 전 2주(같은 길이로 환산)를 봄
  if (rows.length >= 23 && rows.every((r) => !(Number(r.sales) > 0))) {
    const cSum = (xs) => xs.reduce((a, r) => a + (Number(r.conv) || 0), 0);
    const cRecent = cSum(rows.slice(2, 9)), cPrev = cSum(rows.slice(9, 23)) / 2;
    if (convDropped(cPrev, cRecent)) {
      const usual = await usualDrop(db, client.customer_id, (cPrev - cRecent) / 7, rows.slice(2, 23), "conv");
      return `전환 브레이크: 최근 7일 전환(${Math.round(cRecent * 10) / 10}건)이 그 전 2주의 주 평균(${Math.round(cPrev * 10) / 10}건)보다 ${Math.round((1 - cRecent / cPrev) * 100)}% 줄어 새 조치는 쉬고 역효과 난 조치만 되돌림, ${brakeAdvice(usual)} (회복되면 다시 함)`;
    }
  }
  if (!(prev > 0) || recent <= prev * BRAKE_RATIO) return "";
  return `자동 브레이크: 최근 3일 하루 광고비(약 ${Math.round(recent).toLocaleString("ko-KR")}원)가 그 전 2주 평균보다 ${Math.round((recent / prev - 1) * 100)}% 늘어 오늘은 바꾸지 않음, 원인을 확인해 주세요 (정상으로 돌아오면 다시 함)`;
}
// 설날 · 추석 연휴 (음력이라 해마다 다름, 2026~2028). 하루 오차가 있어도 덮이게 앞 2일 · 뒤 4일을 넉넉히 쉼.
const BIG_HOLIDAYS = [["설날", "2026-02-16", "2026-02-18"], ["추석", "2026-09-24", "2026-09-26"],
  ["설날", "2027-02-06", "2027-02-09"], ["추석", "2027-09-14", "2027-09-16"],
  ["설날", "2028-01-25", "2028-01-27"], ["추석", "2028-10-02", "2028-10-05"],
  ["설날", "2029-02-12", "2029-02-14"], ["추석", "2029-09-21", "2029-09-24"],
  ["설날", "2030-02-02", "2030-02-05"], ["추석", "2030-09-11", "2030-09-13"]];
export const HOLIDAY_TABLE_LAST_YEAR = 2030;    // 이 해가 다가오면 날짜를 더 넣어야 함 (테스트가 1년 전에 알려 줌)
export function holidayFreeze(today = kstToday()) {
  const t = dayNum(today);
  const h = BIG_HOLIDAYS.find(([, a, b]) => t >= dayNum(a) - 2 && t <= dayNum(b) + 4);
  return h ? h[0] : "";
}
// 자동 운영이 명절 때문에 쉴지 (네이버 · 구글 · 메타 같은 규칙). stop: 통째로 쉬는 까닭, tail: 판단 기간에 연휴가 남아 있는 명절 이름
export function holidayRest(env, today = kstToday()) {
  if (env && env.IGNORE_HOLIDAY_TODAY && today === kstToday()) return { stop: "", tail: "" };
  const h = holidayFreeze(today);
  return { stop: h ? `${h} 앞뒤라 자동 운영은 쉼 (연휴 데이터로는 좋고 나쁨을 가를 수 없음)` : "", tail: holidayTail(today) };
}
// from ~ to 사이에 명절(쉬는 기간)이 며칠 끼었는가, 시험 기간을 '보통 날'로만 셀 때
export function holidayDays(from, to = kstToday()) {
  const a0 = dayNum(from), b0 = dayNum(to);
  return BIG_HOLIDAYS.reduce((n, [, a, b]) => n + Math.max(0, Math.min(b0, dayNum(b) + 4) - Math.max(a0, dayNum(a) - 2) + 1), 0);
}
// 곧 올(또는 지금인) 명절 연휴 {name, from, to}: 시작 before 일 전부터 마지막 날까지
export function upcomingHoliday(today = kstToday(), before = 21) {
  const t = dayNum(today), h = BIG_HOLIDAYS.find(([, a, b]) => t >= dayNum(a) - before && t <= dayNum(b));
  return h ? { name: h[0] === "설날" ? "설" : h[0], from: h[1], to: h[2] } : null;
}
export const HOLIDAY_TAIL_DAYS = 28;      // 리포트 판단 기간과 같은 길이
export function holidayTail(today = kstToday()) {
  const t = dayNum(today);
  const h = BIG_HOLIDAYS.find(([, , b]) => t > dayNum(b) + 4 && t <= dayNum(b) + HOLIDAY_TAIL_DAYS);
  return h ? h[0] : "";
}
// 업체명(브랜드) 키워드, 자동으로 끄지 않는다. 전환이 다른 경로로 잡혀 손해처럼 보이기 쉬운데, 끄면 그 자리를 경쟁사가 가져감.
// 업체명 키워드, 운영사가 '업체명 키워드'를 직접 적었으면 그것만 ('없음' = 보호 안 함).
// 안 적었으면 상호 전체(붙여 쓴 꼴)와 지점명을 뗀 꼴만. 상호를 띄어쓰기로 쪼갠 조각('인테리어' · '서초')은 쓰지 않음,
// 일반 단어가 업체명으로 보호돼 손해 키워드가 꺼지지 않던 문제 (첫 고객 점검)
export const BRAND_NONE = /^(없음|none|-)$/i;
// 등록된 이름과 광고 페이지의 상호가 다른 고객이 있어(12-28), 리포트가 읽은 상호도 업체명으로 봄 (운영사가 직접 적은 값이 있으면 그것만)
export const withSite = (client, report) => (client && report && typeof report.siteName === "string" && report.siteName ? { ...client, site_name: report.siteName } : client);
export function brandTerms(client) {
  const custom = String((client && client.brand_terms) || "").trim();
  if (custom) return BRAND_NONE.test(custom) ? [] : [...new Set(custom.split(/[,\n]/).map((x) => x.replace(/\s+/g, "").toLowerCase()).filter((x) => x.length >= 2))].slice(0, 20);
  const out = new Set();
  for (const raw of [client && client.name, client && client.naver_name, client && client.site_name]) {
    let s = String(raw || "").toLowerCase()
      .replace(/\(주\)|㈜|주식회사|유한회사|\(유\)|co\.?,?\s*ltd\.?|inc\.?|corp\.?/g, " ");
    const parts = s.split(/[\s·,/()\[\]_-]+/).filter(Boolean);
    const whole = parts.join("");
    if (whole.length >= 2) out.add(whole);
    // '유어팀 강남점' → '유어팀' (지점 이름은 빼고 앞 이름으로)
    const core = parts.filter((p) => !/(점|지점|본점|매장|센터)$/.test(p) || parts.length === 1);
    if (core.length && core.join("").length >= 2 && !/^\d+$/.test(core.join(""))) out.add(core.join(""));
  }
  return [...out].filter((b) => b.length >= 2);
}
// item 을 주면 성과도 봄: 클릭 100번 넘게 받고 매출 · 문의가 하나도 없으면 업체명이어도 보호하지 않음
// (예: 상호가 영화 제목과 같아 영화를 찾는 사람이 누르는 키워드)
export const BRAND_RELEASE_CLICKS = 100;
export function isBrandKeyword(name, client, item = null) {
  if (item && (Number(item.clk) || 0) >= BRAND_RELEASE_CLICKS && !(Number(item.sales) > 0) && !(Number(item.real) > 0) && !(Number(item.leads) > 0)) return false;
  const kw = String(name || "").replace(/\s+/g, "").toLowerCase();
  return kw.length >= 2 && brandTerms(client).some((b) => kw.includes(b) || (b.includes(kw) && kw.length >= 3));
}

// ---------- 자동 운영 (마케터 모드) ----------
// 고객별로 켠 곳만. 매일 아침 리포트를 올린 뒤 자동 실행이 일마다 한 번씩 부른다(네이버 호출 한도 때문에 일을 나눔).
// 사람이 버튼으로 하던 것과 같은 applyAction · undoAction 을 거치므로 안전장치(±30% · 7일 · 판정 · 대조군 · 지금 값 확인)는 그대로.
//   undo      매일  역효과 난 적용을 스스로 되돌림 (먼저, 새로 바꾸기 전에 잘못을 거둠)
//   bids      매일  입찰가 추천 15개씩 (키워드마다 7일 잠금 → 한 키워드는 주 1회) · 월요일엔 중단 검토 키워드 끄기 (10개까지, stopPlan)
//   abtest    매일  A/B 에서 확실히(95%) 진 문구 끄기
//   negatives 매일  '살 사람이 아닌 말'이 든 제외 키워드 후보만 등록 (하루 10개까지, 나머지 후보는 사람이 봄)
// 리포트에 '높음' 이상 신호(광고비 급증 · 클릭 0 등)가 있으면 그날은 아무것도 바꾸지 않는다.
//   ── 확장 운영(고객별 두 번째 스위치, 기본 꺼짐), 네이버에 새로 만들거나 돈을 더 쓰는 일 ──
//   copy      7일에 한 번 AI 가 쓴 새 문구를 같은 광고그룹에 추가 (기존 문구와 겨루고, 진 쪽은 abtest 가 끔)
//   expand    매일  손님이 실제로 검색한 말을 새 키워드로 시험 등록(하루 5개 · 동시에 15개까지) · 3주 지나 '끄기 검토'거나 돈만 쓰고 안 팔렸으면 스스로 끔, 3건은 팔렸을 만큼 눌렸는데 0건이면 3주 전에도
//   budget    월요일 돈을 버는데(증액) 하루 예산이 일찍 떨어지고 최근 7일도 늘 모자란 캠페인 예산 올림 (계정이 흑자일 때만, 2개)
export const AUTOPILOT_TASKS = ["undo", "bids", "abtest", "negatives", "shift", "copy", "expand", "budget"];
const PLUS_TASKS = ["copy", "expand", "budget"];
// 마진율(이익)을 몰라도 판단할 수 있는 일: 역효과 되돌리기 · 확실히 진 문구 끄기 · '살 사람이 아닌' 제외 키워드 · 새 문구 시험(광고비 그대로)
export const MARGIN_FREE_TASKS = ["undo", "abtest", "negatives", "copy"];
// 마진 · 기준선 때문에 자동 운영이 쉬는가 (자동 운영과 엔진의 '리허설'이 같은 판정을 쓰게 한 곳에). report 가 없으면 고객 설정만 봄.
// 두 번째 줄('매출이 잡히는데…')은 엔진과 홈페이지 조건이 어긋날 때만 나와야 함, 리허설이 이 줄을 보면 실패로 알림 (12-19 · 12-21 원인)
export const CONTRACT_BREAK = "마진율 확인 필요: 매출이 잡히는데 마진율도 매출 기준선도 없어 이익 판단을 못 함, 입찰가 · 예산 · 새 키워드만 쉼";
export function marginGate(client, report, task) {
  if (MARGIN_FREE_TASKS.includes(task)) return "";
  if (!client.margin_confirmed && !hasBaseline(client))
    return client.margin_unknown ? "마진율 확인 필요: 기준선(시작 전 성과)을 아직 못 잡음, 입찰가 · 예산 · 새 키워드만 쉼" : "마진율 확인 필요: 고객 링크에서 마진을 넣거나 '마진율을 몰라요(이전 성과보다 좋게)'를 고르면 입찰가 · 예산 · 새 키워드도 시작";
  const rs = (report && report.settings) || {};
  if (report && (report.mode || "profit") === "profit" && !client.margin_confirmed && !(Number(rs.baselineRoas) > 0) && !rs.marginConfirmed)
    return CONTRACT_BREAK;
  return "";
}
// 네이버 검수에서 반려됐는가 (엔진 optimize.review_block 과 같은 기준: 값 이름은 네이버가 바꿀 수 있어 넓게)
const isRejected = (x) => /REJECT|(^|\s)(AD|KEYWORD|AD_EXTENSION)_DISAPPROVED/i.test(`${(x && x.inspectStatus) || ""} ${(x && x.statusReason) || ""}`);
// 반응형 광고는 제목마다 따로 검수함: 광고는 살아 있어도 새로 넣은 제목이 모두 반려됐으면 예전과 같은 제목만 나가니 시험이 아님.
// fresh = 등록할 때 새로 넣은 제목들. 하나라도 살아 있거나, 목록에서 찾지 못하면(모르면) 반려로 보지 않음
export function newTextsRejected(ad, fresh) {
  const assets = (ad && Array.isArray(ad.assets) ? ad.assets : []).filter((x) => x && String(x.linkType || "").toUpperCase() === "HEADLINE");
  const want = (Array.isArray(fresh) ? fresh : []).map((t) => String(t || "").trim()).filter(Boolean);
  return want.length > 0 && want.every((t) => {
    const same = assets.filter((x) => String((x.assetData && x.assetData.text) || "").trim() === t);
    return same.length > 0 && same.every(isRejected);
  });
}
// 리허설용: 자동 운영이 최근 30일에 등록해 켜 둔 것들이 지금 네이버에서 어떤 상태인지 (읽기만 · 상태 이름과 개수만, 이름 · 번호 없음)
export async function addedStatus(env, db, client, opts = {}) {
  opts = await withCreds(env, client, opts);
  const rows = await D.all(db, `SELECT op, apply_json FROM ads_actions WHERE customer_id=? AND by_who='auto' AND op IN ('add_ad','add_ext','add_keyword') AND applied=1 AND undone_at='' AND done_at > ? ORDER BY id DESC LIMIT 25`,
    client.customer_id, new Date(Date.now() - 30 * DAY).toISOString());
  const out = {}, code = (v) => String(v || "").replace(/[^A-Za-z_]/g, "").slice(0, 40);
  const add = (op, k) => { out[op] = out[op] || {}; out[op][k] = (out[op][k] || 0) + 1; };
  for (const a of rows) {
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
    if (!ap.objId) { add(a.op, "번호 없음"); continue; }
    const got = await getObject(env, client.customer_id, ap.level, ap.objId, opts).catch(() => null);
    if (!got || !got.ok || !got.data) { add(a.op, "못 읽음"); continue; }
    add(a.op, [code(got.data.status), code(got.data.inspectStatus), code(got.data.statusReason)].filter(Boolean).join("/") || "상태 없음");
    for (const x of Array.isArray(got.data.assets) ? got.data.assets : [])
      if (x && x.assetData && String(x.assetData.text || "").trim() === String(ap.afterValue || "").trim()) add("새 제목", code(x.inspectStatus) || "상태 없음");
  }
  return out;
}
// 자동 운영이 넣은 새 문구 · 홍보문구가 검수에서 반려됐는지 보고, 반려됐으면 끄고 기록함. 예전엔 등록만 하고 결과를 안 봐서
// 한 번도 안 나간 문구가 '겨루는 중'으로 4주 동안 그 그룹의 자리를 차지했음. 돌려주는 것: 반려된 문구들 · 이번에 알릴 말
// 새 키워드도 같음: 반려된 키워드가 노출 0 인 채로 시험 자리와 '이번 주 늘린 광고비' 몫을 차지했음
async function sweepRejected(env, db, client, opts, ops) {
  const parse = (a) => { try { return JSON.parse(a.apply_json || "{}") || {}; } catch { return {}; } };
  const rows = await D.all(db, `SELECT id, item_name, apply_json, undone_at, done_at FROM ads_actions WHERE customer_id=? AND by_who='auto' AND op IN (${ops.map(() => "?").join(",")}) AND applied=1 AND done_at > ?`,
    client.customer_id, ...ops, new Date(Date.now() - 90 * DAY).toISOString());
  const texts = new Set(), notes = [];
  for (const a of rows) {
    const ap = parse(a);
    if (ap.rejected || ap.byHuman) { for (const t of [ap.afterValue, ...(Array.isArray(ap.fresh) ? ap.fresh : [])]) texts.add(String(t || "")); continue; }
    // 한 번 시험한 키워드(끈 것 · 아직 켜진 것 모두)는 다시 등록하지 않음: 사람이 지우면 '새 후보'로 또 올라와 같은 시험을 되풀이했음 (12-29)
    if (ap.level === "keyword") texts.add(String(ap.afterValue || ""));
    if (a.undone_at || !ap.objId || Date.now() - Date.parse(a.done_at) > 30 * DAY) continue;     // 네이버에 묻는 것은 최근 30일 것만
    const got = await getObject(env, client.customer_id, ap.level, ap.objId, opts).catch(() => null);
    // 사람이 네이버에서 지웠거나(404) 끈 시험 키워드: 시험이 끝난 것으로 적어 자리와 돈을 비우고, 같은 말을 다시 등록하지 않음.
    // 예전엔 지운 키워드를 다시 등록했고, 없는 키워드가 시험할 돈을 붙잡아 새 시험이 거의 멈췄음 (12-28)
    const goneByHuman = got && (got.status === 404 || (ap.level === "keyword" && got.ok && fieldValue(got.data, "userLock") === 1 && !isRejected(got.data)
      && !(await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND item_id=? AND op='off' AND applied=1 AND undone_at=''", client.customer_id, String(ap.objId)))));
    if (goneByHuman) {
      await D.run(db, "UPDATE ads_actions SET undone_at=?, apply_json=? WHERE id=?", new Date().toISOString(), JSON.stringify({ ...ap, byHuman: true }), a.id);
      for (const t of [ap.afterValue, ...(Array.isArray(ap.fresh) ? ap.fresh : [])]) texts.add(String(t || ""));
      notes.push({ name: a.item_name, reason: `사람이 네이버에서 ${got.status === 404 ? "지운" : "끈"} 것이라 시험을 끝내고 다시 등록하지 않음` });
      continue;
    }
    if (!got || !got.ok || !(isRejected(got.data) || newTextsRejected(got.data, ap.fresh))) continue;          // 못 읽었으면 모르는 것, 그대로 둠
    for (const t of [ap.afterValue, ...(Array.isArray(ap.fresh) ? ap.fresh : [])]) texts.add(String(t || ""));
    const u = await undoAction(env, db, client, a.id, opts);
    if (u && u.ok) await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...ap, rejected: true }), a.id);
    notes.push({ name: a.item_name, rejected: true, reason: u && u.ok ? (ops.includes("add_keyword") ? "네이버 검수에서 반려되어 끔, 빈자리에 다른 키워드를 시험" : "네이버 검수에서 반려되어 끔, 7일 뒤 다시 다른 문구로") : `네이버 검수에서 반려됨, 끄지 못함: ${(u && u.error) || "알 수 없음"}` });
  }
  return { texts, notes };
}
// 네이버 문구 자리(반응형 3 · 단일형 5)가 다 찬 광고그룹에서 자리 하나를 비움 (12-28 사용자 허락).
// 지우는 것은 되살릴 수 없으므로: 자동 운영이 만들었고, 자동 운영이 져서 껐고, 끈 지 4주가 지났고, 네이버에서 지금도 꺼져 있는 것만. 한 번에 하나.
// 네이버 심사에서 거절되어 자동 운영이 끈 것도 같은 조건으로 지움, 지금도 거절 상태일 때만 (12-30 사용자 허락)
// 돌려주는 값: null = 지울 것이 없음
const LOST_AD_DAYS = 28;
async function dropLostAd(env, db, client, gid, report, opts) {
  const parse = (a) => { try { return JSON.parse(a.apply_json || "{}") || {}; } catch { return {}; } };
  const made = await D.all(db, "SELECT item_name, campaign, apply_json, undone_at FROM ads_actions WHERE customer_id=? AND by_who='auto' AND op='add_ad' AND applied=1 ORDER BY id", client.customer_id);
  let failed = null;
  for (const m of made) {
    const ap = parse(m), id = String(ap.objId || ""), refused = !!m.undone_at && ap.rejected === true && !ap.byHuman;
    if (!id || String(ap.adgroupId || "") !== gid || (m.undone_at && !refused)) continue;
    const acts = await D.all(db, "SELECT op, by_who, done_at, undone_at, apply_json FROM ads_actions WHERE customer_id=? AND item_id=? AND applied=1 ORDER BY id DESC", client.customer_id, id), last = acts[0];
    if ((refused ? !!last : !last || last.op !== "off") || acts.some((x) => x.by_who !== "auto" || x.undone_at || parse(x).driftAt)) continue;      // 사람이 한 번이라도 손댔거나 다시 켠 문구는 지우지 않음
    if (!(Date.now() - Date.parse(refused ? m.undone_at : last.done_at) > LOST_AD_DAYS * DAY)) continue;
    const got = await getObject(env, client.customer_id, "ad", id, opts).catch(() => null);
    if (!got || !got.ok || !got.data || got.data.nccAdId !== id || got.data.nccAdgroupId !== gid || fieldValue(got.data, "userLock") !== 1) continue;      // 사람이 다시 켰거나 이미 지움
    if (refused && !(isRejected(got.data) || newTextsRejected(got.data, ap.fresh))) continue;      // 다시 심사해 통과한 것은 쓸 수 있는 문구
    const r = await applyLogged(db, client, { by: "auto", itemId: id, name: m.item_name, level: "ad", campaign: m.campaign, op: "del_ad", stats: {}, report,
      apply: { level: "ad", objId: id, adgroupId: gid, text: got.data.ad || null, assets: (Array.isArray(got.data.assets) ? got.data.assets : []).map((x) => [x && x.linkType, x && x.assetData && x.assetData.text]) } },
      () => deleteAd(env, client.customer_id, id, opts));
    if (r.ok) return { ok: true, name: m.item_name };
    failed ||= { name: m.item_name, error: r.error || "꺼 둔 문구를 지우지 못함" };
    if (!(Number(r.status) >= 400 && Number(r.status) < 500) || [401, 403, 429].includes(Number(r.status))) return failed;      // 답이 끊겼으면(지워졌을 수 있음) 하나 더 지우지 않음
  }
  return failed;
}
const COPY_TEST_DAYS = 28, MAX_GROUP_ADS = 4;   // 새 문구는 그룹마다 4주에 하나 · 문구 4개까지
const AUTO_LIMIT = { undo: 5, abtest: 5, negatives: 10, copy: 3, expand: 5, budget: 2, stop: 10 };
// '중단 검토'(어떤 입찰가로도 이익이 안 나는) 키워드를 자동 운영이 그대로 두면, 시뮬레이션(못 본 30개 계정 × 2개 시장)에서
// 이익이 끄는 경우의 38% · −1% 로 떨어졌다. 입찰가만 낮추는 것보다도 끄는 쪽이 4~12% 더 벌었다.
// 그래서 월요일 입찰가 조정 때 함께 끈다. 단 손해 키워드가 광고비의 절반을 넘으면 키워드보다 전환 추적이 고장났을 가능성이 커 끄지 않는다.
export const STOP_MAX_SHARE = 0.5;
const BRAND_TOP_RANK = 1.5;      // 엔진(revate optimize.BRAND_TOP)과 같게
// ---------- 돈 새는 키워드 막기 (1시간마다) ----------
// 하루 한 번(아침) 판단만으로는, 낮에 갑자기 비싼 클릭이 몰리는 키워드가 다음 날 아침까지 돈을 샌다.
// 1시간마다 이상 감지가 오늘 키워드별 광고비를 보고: 이미 '평소 하루치의 3배' 넘게 썼고(1만원 이상) 오늘 전환이 0이면
// 그 키워드 입찰가를 30% 낮추고(그날만), 다음 날 아침 자동 운영이 원래 값으로 되돌린 뒤 평소대로 판단.
// 업체명 키워드 · 늘리는 중(증액)인 키워드는 빼고, 하루 고객당 5개까지.
// 시뮬레이션(돈 새는 날이 5%인 시장 · 150개): 3배 · 20% 낮춤이 이익 +1.0% · +6.4% 로 30%(+0.8% · +1.4%)보다 나음 · 평소엔 거의 0
export const RUNAWAY_RATIO = 3, RUNAWAY_CUT = 0.2, RUNAWAY_MIN = 10000, RUNAWAY_MAX_PER_DAY = 5;
// 꺼져 있는 키워드(kwOff)는 최근 28일 성적이 남아 리포트에 계속 나옴: 입찰가를 바꾸거나 또 끄지 않게 판정을 비움.
// 예전엔 꺼진 키워드의 입찰가를 매주 바꾸느라, 켜져 있는 키워드 차례가 밀렸음 (12-29)
export function skipOff(report) {
  if (!report || !Array.isArray(report.items) || !report.items.some((i) => i && i.kwOff)) return report;
  return { ...report, items: report.items.map((i) => (i && i.kwOff ? { ...i, verdict: "꺼짐", suggestedBid: 0 } : i)) };
}
export function runawayWatchItems(client, report) {
  if (!client || !client.autopilot || !isManaged(client) || !report) return [];
  // 평소 하루치 = 광고가 나간 날로만 나눈 값. 예전엔 멈춘 날까지 28일로 나눠, 2주 멈췄던 고객은 보통 날에도 '3배 넘게 씀'으로 보여
  // 멀쩡한 키워드가 낮춰졌음 (12-30 모의 시험: 키워드마다 한 달 안에 76~98%)
  const p = report.period || {}, all = Number(p.days) > 0 ? Number(p.days) : 28;
  // 주말마다 쉬는 것처럼 하루 이틀 0원인 날(zeroDays)도 뺌
  const off = p.since && p.until ? (Array.isArray(report.zeroDays) ? report.zeroDays : report.halted || []).filter((d) => d >= p.since && d <= p.until).length : 0;
  const days = Math.max(1, all - off);
  return (Array.isArray(report.items) ? report.items : [])
    .filter((i) => i && /^nkw-/.test(String(i.id ?? "")) && Number(i.cost) > 0 && !i.kwOff && i.verdict !== "증액" && !isBrandKeyword(i.name, client, i))
    .sort((a, b) => Number(b.cost) - Number(a.cost)).slice(0, 80)
    .map((i) => ({ id: String(i.id), avg: Math.round(Number(i.cost) / days) }));
}
export async function runawayRun(env, db, client, list, today = kstToday(), extra = {}) {
  if (!client || !client.autopilot || !isManaged(client)) return { ok: true, skipped: "자동 운영이 꺼져 있음", done: [] };
  if ((await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) === "1") return { ok: true, skipped: "운영사가 자동 운영을 전체 멈춤", done: [] };
  const report = await getReport(db, client.customer_id);
  if (!report) return { ok: true, skipped: "리포트 없음", done: [] };
  const watch = new Map(runawayWatchItems(client, report).map((x) => [x.id, x.avg]));
  // 갓 등록한 시험 키워드는 28일로 나누면 평소 값이 거의 0원: 등록한 날부터 나눈 값 · 등록할 때 어림한 값으로
  for (const a of await autoTrials(db, client.customer_id)) {
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
    const id = String(ap.objId || "");
    if (watch.has(id)) watch.set(id, Math.max(watch.get(id), Math.round(trialDaily(Number(ap.estDaily) || 0, findItem("naver", report, null, id), report, a.done_at, a.paused))));
  }
  const cands = (Array.isArray(list) ? list : []).filter((x) => x && watch.has(String(x.id)))
    .map((x) => ({ id: String(x.id), today: Number(x.today) || 0, conv: Number(x.conv) || 0, avg: watch.get(String(x.id)) }))
    .filter((x) => x.conv === 0 && x.today >= RUNAWAY_MIN && x.today >= x.avg * RUNAWAY_RATIO)
    .sort((a, b) => b.today - a.today);
  const done = [], skipped = [];
  const opts = { ...(await withCreds(env, client, extra)), by: "auto", tag: "runaway" };
  const startToday = new Date(Date.parse(today + "T00:00:00+09:00")).toISOString();
  const cutToday = new Set((await D.all(db, `SELECT item_id FROM ads_actions WHERE customer_id=? AND applied=1 AND done_at >= ? AND apply_json LIKE '%"tag":"runaway"%'`,
    client.customer_id, startToday).catch(() => [])).map((r) => String(r.item_id)));
  for (const x of cands) {
    if (cutToday.size >= RUNAWAY_MAX_PER_DAY) break;            // 하루 고객당 5개, 실제로 낮춘 것만 셈 (실패한 시도는 세지 않음)
    if (cutToday.has(x.id)) continue;                            // 오늘 이미 낮춘 키워드는 다시 안 낮춤
    const item = (report.items || []).find((i) => String(i.id) === x.id);
    // 그날만 낮추는 조치라 리포트 판정(유지 등)과 상관없이 '감액'으로 · 한 번에 20%
    const rep = { ...report, settings: { ...(report.settings || {}), step: RUNAWAY_CUT }, items: (report.items || []).map((i) => (String(i.id) === x.id ? { ...i, verdict: "감액", suggestedBid: 0 } : i)) };
    const pv = await applyAction(env, db, client, { itemId: x.id, op: "bid_down", preview: true }, rep, opts);
    if (!pv || !pv.preview) { skipped.push({ name: item && item.name, reason: (pv && pv.error) || "미리보기 실패" }); continue; }
    const r = await applyAction(env, db, client, { itemId: x.id, op: "bid_down", expected: String(pv.after) }, rep, opts);
    if (r && r.ok) { done.push({ name: item && item.name, op: "bid_down", before: pv.before, after: pv.after, today: x.today, avg: x.avg }); cutToday.add(x.id); }
    else skipped.push({ name: item && item.name, reason: (r && r.error) || "적용 실패" });
  }
  return { ok: true, done, skipped };
}
// 아침: 전날까지 '돈 새는 키워드'로 낮춘 입찰가를 원래대로 (그 뒤 평소 판단이 이어서)
export async function runawayRestore(env, db, client, opts, today = kstToday()) {
  const startToday = new Date(Date.parse(today + "T00:00:00+09:00")).toISOString();
  const rows = await D.all(db, `SELECT * FROM ads_actions WHERE customer_id=? AND applied=1 AND undone_at='' AND by_who='auto' AND op='bid_down'
    AND apply_json LIKE '%"tag":"runaway"%' AND apply_json NOT LIKE '%"noRestore"%' AND done_at < ? AND done_at > ?`, client.customer_id, startToday, new Date(Date.now() - 30 * DAY).toISOString()).catch(() => []);
  const out = [];
  for (const a of rows) {
    let r = await undoChain(env, db, client, [a], opts);
    if (r && !r.ok && (r.status === 404 || r.live != null)) {
      // 되돌릴 수 없는 것을 매일 되풀이하지 않음: 이미 원래 값이면(지난번 응답만 끊김) 되돌린 것으로, 지워졌거나 사람이 바꿨으면 그대로 두고 한 번만 알림
      let ap = {};
      try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
      if (r.live != null && r.live === String(ap.beforeValue)) {
        await D.run(db, "UPDATE ads_actions SET undone_at=? WHERE id=?", new Date().toISOString(), a.id);
        r = { ok: true };
      } else await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...ap, noRestore: true, ...(r.live != null ? { drift: r.live, driftAt: new Date().toISOString() } : {}) }), a.id);
    }
    out.push({ name: a.item_name, op: "undo", ok: !!(r && r.ok), reason: r && r.error });
  }
  return out;
}

export const STRICT_STOP_CLICKS = 100;
async function learnedStrict(db) { try { return !!(JSON.parse((await D.getSetting(db, "ads_learning")) || "{}") || {}).stopStrict; } catch { return false; } }
export function stopPlan(report, client = null, shop = AUTO_SHOPPING_VERIFIED, strict = false) {
  if (!report || report.mode === "efficiency") return { plan: [], reason: effWhy(report) + " 광고를 끄지 않음" };
  // 문의 수로만 판단하는 계정(문의 1건 가치를 모름)은 키워드끼리의 비교라 자동으로 끄지는 않음, 입찰가 조정까지만
  if (report.mode === "leads") return { plan: [], reason: "문의 1건 가치를 몰라 광고를 자동으로 끄지 않음 (입찰가만 조정)" };
  // 키워드 + 쇼핑검색 상품 광고(nad-), 쇼핑 광고주는 광고비 대부분이 상품이라, 손해 상품을 그대로 두면 키워드와 같은 손해가 난다
  const items = [...(Array.isArray(report.items) ? report.items : []), ...(Array.isArray(report.shoppingProducts) ? report.shoppingProducts : [])].filter(Boolean);
  const total = items.reduce((s, i) => s + (Number(i.cost) || 0), 0);
  const cand = items.filter((i) => (shop ? /^(nkw|nad)-/ : /^nkw-/).test(String(i.id ?? "")) && i.verdict === "중단 검토" && !isControl(report, i)
    && !(client && String(i.id).startsWith("nkw-") && isBrandKeyword(i.name, client, i))
    && !(strict && (Number(i.clk) || 0) < STRICT_STOP_CLICKS));   // 업체 간 학습: '끄기'가 자주 틀렸으면 근거가 충분한 키워드만
  const loss = items.filter((i) => i.verdict === "중단 검토").reduce((s, i) => s + (Number(i.cost) || 0), 0);   // 대조군·광고그룹 포함
  if (total > 0 && loss / total > STOP_MAX_SHARE)
    return { plan: [], reason: "손해 키워드가 광고비의 절반이 넘어 전환 추적부터 확인해야 함, 끄지 않음" };
  const plan = cand.sort((a, b) => (Number(a.profit) || 0) - (Number(b.profit) || 0))
    .map((i) => ({ itemId: String(i.id), op: "off", name: String(i.name || "") }));
  return { plan, reason: "" };
}
const TRIAL_DAYS = 21;
const MAX_TRIALS = 15;      // 동시에 시험 중인 새 키워드 수 한도
const isMonday = (today) => new Date(Date.parse(today + "T00:00:00Z")).getUTCDay() === 1;
// 아침 첫 일(되돌리기)에서 어제까지 '돈 새는 키워드'로 낮춘 입찰가를 먼저 원래대로, 브레이크 · 연휴 · 이상 신호 · 오래된 리포트로
// 다른 일이 쉬는 날에도 (예전엔 입찰가 조정 단계에 있어, 그 단계가 막히면 '오늘만' 낮춘 입찰가가 그대로 남았음)
// ---------- 작동 점검: 기능마다 '실제로 결과가 나온 업체 수' ----------
// 12월에 나온 문제는 대부분 오류가 아니라 '조용히 아무 일도 안 하던 것'이었음 (학습 기록 0 · 새 문구 대상 0 · 새 키워드 0 · 메일 스위치에 묶여 꺼짐).
// 오류가 없으니 아무도 몰랐음 → 최근 리포트 전부를 훑어, 나와야 할 결과가 한 곳에서도 안 나온 기능을 찾음. 개수만 셈 (이름 · 금액 없음).
// [칸, 이름, 대상(all: AI 관리 전부 · auto: 자동 운영), 늘 나와야 하나]. 늘 나오는 게 아닌 기능(손해가 없으면 할 말이 없는 것 등)은 세기만 하고 울리지 않음
export const PULSE = [
  ["items", "키워드 판단", "all", 1], ["campaigns", "캠페인별 성적", "all", 1], ["daily", "날짜별 추이", "all", 1], ["summary", "요약", "all", 1],
  ["insights", "진단", "all", 1], ["plan", "할 일 목록", "all", 1], ["rankTable", "순위별 예상", "all", 1], ["structure", "광고그룹 구조 진단", "all", 0],
  ["tracking", "전환 추적 점검", "all", 1], ["breakdown.hour", "시간대 분석", "all", 1], ["breakdown.device", "기기 분석", "all", 1], ["deviceSetup", "기기 설정 점검", "all", 1],
  ["negativeKeywords", "제외 키워드 제안", "all", 1], ["positiveKeywords", "새 키워드 제안", "all", 1], ["ctrDiag", "클릭률 진단", "all", 1], ["lowQuality", "품질 점수 진단", "all", 0],
  ["extProfile", "확장소재 현황", "all", 1], ["adProfile", "문구 분포", "all", 1], ["adTests", "문구 승패", "all", 0], ["budgetLimited", "예산 부족 캠페인", "all", 0],
  ["budgetShift", "예산 옮기기", "all", 0], ["runTimes", "노출 시간표", "all", 0], ["spikeDays", "많이 나간 날", "all", 0], ["schedulePlan", "시간대 배분안", "all", 0], ["season", "계절 흐름", "all", 0], ["reach", "확장 검색 점검", "all", 0], ["demand", "검색 수요 예측", "all", 0],
  ["effBacktest", "효율 판단 과거 검증", "all", 0], ["backtest", "이익 판단 과거 검증", "all", 0], ["simTune", "과거 자료로 기준 고르기", "all", 0],
  ["shoppingProducts", "쇼핑 상품 판단", "all", 0], ["expansion", "새 키워드 확장", "all", 0], ["weeklyPast", "성적표 기준 폭", "auto", 1], ["baseline", "시작 전후 비교", "auto", 0],
  ["adCopy", "새 문구", "auto", 0], ["extensionIdeas", "확장소재 초안", "auto", 0], ["extEffect", "확장소재 효과", "auto", 0], ["aiKeywords", "AI 새 키워드", "auto", 0],
  ["learn", "업체 간 학습 기록", "learn", 1], ["history", "날짜별 기록 저장", "all", 1],
];
export const PULSE_MIN = 3;                 // 대상이 이만큼은 있어야 '한 곳도 안 나옴'이 뜻이 있음 (자동 운영 대상 기능은 1곳부터)
// 일부 업체에서만 멈춘 것도 찾기: 아침 실행이 다 끝나면 기능마다 결과가 나온 업체를 적어 두고(최근 8일), 평소(적어 둔 날의 과반) 나오던
// 업체 가운데 3곳 넘게 · 절반 넘게 한꺼번에 사라지면 '줄어든 기능'. 일부러 기준을 바꾼 경우에도 며칠 울리고 스스로 멈춤 (새 평소가 됨).
export const PULSE_HIST_KEY = "ads_pulse_hist", PULSE_HIST_DAYS = 8, PULSE_HIST_MIN = 3, PULSE_DROP_MIN = 3;
async function pulseHist(db) {
  try { const v = JSON.parse((await D.getSetting(db, PULSE_HIST_KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export function pulseDrops(hist, now, of, today) {
  const days = Object.keys(hist).filter((d) => d < today && dayNum(today) - dayNum(d) <= PULSE_HIST_DAYS + 2).sort().slice(-PULSE_HIST_DAYS);
  if (days.length < PULSE_HIST_MIN) return [];
  const out = [];
  for (const [key, name] of PULSE) {
    // 기능을 새로 넣기 전 날은 세지 않음 · 오늘 대상이 아닌 업체(관리 끔 · 광고 멈춤)는 사라진 게 아님
    const seen = days.filter((d) => Array.isArray(hist[d][key]));
    if (seen.length < PULSE_HIST_MIN) continue;
    const cnt = new Map();
    for (const d of seen) for (const id of hist[d][key]) cnt.set(id, (cnt.get(id) || 0) + 1);
    const usual = [...cnt].filter(([id, n]) => n * 2 > seen.length && of(key).has(id)).map(([id]) => id);
    const lost = usual.filter((id) => !now.get(key).has(id));
    if (lost.length >= PULSE_DROP_MIN && lost.length * 2 >= usual.length) out.push({ key, name, usual: usual.length, left: usual.length - lost.length, lost });
  }
  return out;
}
export async function savePulse(db, today = kstToday()) {
  const p = await featurePulse(db, today, true), hist = await pulseHist(db);
  hist[today] = Object.fromEntries([...p.has].map(([k, ids]) => [k, [...ids]]));
  for (const d of Object.keys(hist).sort().slice(0, -PULSE_HIST_DAYS)) delete hist[d];
  await D.setSetting(db, PULSE_HIST_KEY, JSON.stringify(hist));
}
// detail: 업체 번호까지 (운영사 콘솔 · 저장용). 엔진에는 개수만 줌 (실행 기록이 공개라)
export async function featurePulse(db, today = kstToday(), detail = false) {
  const from = shiftDay(today, -2);
  const pool = (await listClients(db)).filter((c) => isManaged(c) && c.last_at && kstToday(Date.parse(c.last_at)) >= from && Number(c.last_cost) > 0);
  const ids = new Set(pool.map((c) => String(c.customer_id))), has = new Map(PULSE.map((f) => [f[0], new Set()]));
  const full = "(j.type IN ('array','object') AND j.value NOT IN ('[]','{}') OR j.type='text' AND j.value!='' OR j.type IN ('integer','real','true'))";
  const [secs, br, learn, hist] = await Promise.all([
    D.all(db, `SELECT r.customer_id AS id, j.key AS k FROM ads_reports r, json_each(r.json) j WHERE ${full}`),
    D.all(db, `SELECT r.customer_id AS id, 'breakdown.' || j.key AS k FROM ads_reports r, json_each(r.json, '$.breakdown') j WHERE ${full}`),
    D.all(db, "SELECT DISTINCT customer_id AS id, 'learn' AS k FROM ads_shadow WHERE day>=?", shiftDay(today, -14)),
    D.all(db, "SELECT DISTINCT customer_id AS id, 'history' AS k FROM ads_history WHERE date>=?", shiftDay(today, -3)),
  ]);
  for (const r of [...secs, ...br, ...learn, ...hist]) if (has.has(r.k) && ids.has(String(r.id))) has.get(r.k).add(String(r.id));
  const scope = new Map(PULSE.map(([key, , who]) => [key, pool.filter((c) => (who === "auto" ? c.autopilot : who === "learn" ? !c.autopilot && SHADOW_MODES.includes(c.last_mode || "profit") : true))]));
  const list = PULSE.map(([key, name, who, must]) => {
    const of = scope.get(key);
    const n = of.filter((c) => has.get(key).has(String(c.customer_id))).length;
    return { key, name, n, of: of.length, dead: !!must && n === 0 && of.length >= (who === "auto" ? 1 : PULSE_MIN) };
  });
  const drops = pulseDrops(await pulseHist(db), has, (key) => new Set(scope.get(key).map((c) => String(c.customer_id))), today);
  const out = { clients: pool.length, list, dead: list.filter((x) => x.dead).map((x) => x.name),
    dropped: drops.map(({ name, usual, left, lost }) => ({ name, usual, left, ...(detail ? { lost: lost.map((id) => (pool.find((c) => String(c.customer_id) === id) || {}).name || id) } : {}) })) };
  return detail ? { ...out, has } : out;
}

// ---------- 멈춤 감지: 자동 운영의 일이 며칠째 같은 이유로 아무것도 못 하면 '멈춤 의심' ----------
// 12-07~17 한 고객에서 '제외 키워드 확인 후보 없음'(10일) · '새 키워드 후보 0개, 이유 표시 없음'처럼, 평범한 계정을 생각하고 만든
// 조건이 이 계정에서는 영영 채워지지 않아 일이 조용히 멈춰 있던 것을 사람이 늦게 알았음. 이제 일마다 하루 결과를 남기고,
// STUCK_DAYS 일 넘게 같은 이유로(또는 이유 없이) 아무것도 못 하면 응답에 stuck 을 붙임 → 실행 기록 · 콘솔에 바로 보임.
// 예정된 쉼(월요일에만 · 오늘 이미 함 · 이번 주에 이미 바꿈 · 꺼져 있음 · 연휴)은 멈춤이 아님.
export const STUCK_DAYS = 3;
export const TASK_STATE_PREFIX = "apstate:";
// 이유가 날마다 바뀌면 위 세기는 매번 처음으로 돌아감. 12-22 한 고객: 확장 운영을 켠 뒤 새 키워드가 한 개도 등록되지 않았는데
// 막힌 이유가 '마진율 확인 필요' ↔ '줄인 광고비만큼만'으로 오가 알림이 울리지 않았음 → 이유와 상관없이 '마지막으로 실제로 한 날'부터도 셈.
// 할 일이 없는 게 정상일 수 있는 일(되돌리기 · 지는 문구 끄기 · 예산)은 세지 않음. 새 문구는 7일에 한 번이라 두 번 거르면
export const QUIET_DAYS = { bids: 10, expand: 10, copy: 15 };
// 할 일이 없는 게 정상인 날의 이유 ('지금은 없음'은 멈춤으로 세지 않음). 12-23 한 고객: 이 세 가지가 이유 없이 끝나 '멈춤 의심 3일째'로 잘못 울림
const IDLE_REASON = { undo: "되돌릴 만큼 나빠진 조치가 지금은 없음", abtest: "승패가 갈린 광고 문구가 지금은 없음",
  negatives: "자동으로 막을 검색어(살 사람이 아닌 말)가 지금은 없음",
  shift: "예산을 서로 옮길 캠페인(손해 나는 곳 · 예산이 모자란 잘 되는 곳)이 지금은 없음" };
const COPY_IDLE = "문구를 새로 쓸 약한 광고 · 홍보문구가 빠진 광고그룹이 지금은 없음";
const RESTING = /겨루는 중/;      // 할 일을 해 두고 결과를 기다리는 것, 오래 조용해도 멈춤이 아님
const OFF_SKIP = /꺼져 있음|꺼진 고객|전체 멈춤/;
const dayGap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) || 0;
const quietOf = (task, v, today) => {
  const from = v && (v.last || v.first);
  const days = from && QUIET_DAYS[task] && !RESTING.test(v.rest || v.reason || "") ? dayGap(from, today) : 0;
  return days >= (QUIET_DAYS[task] || Infinity) ? { days, since: from, reason: `이유가 바뀌어 가며 실제로 한 일이 없음, 최근 이유: ${v.rest || v.reason || "모름"}` } : null;
};
const SCHEDULED_SKIP = /월요일에만|다 쓰는 중|겨루는 중|지금은 없음|오늘 이미 했음|이번 주에 이미 바꿈|일 뒤 다시|꺼져 있음|꺼진 고객|전체 멈춤|연휴|앞뒤라|지금 돌고 있음|이상 신호|자동 브레이크/;
// '이상 신호'로 쉬는 날은 보통 하루짜리라 멈춤으로 안 세지만, 사람이 답하거나 고쳐야 풀리는 신호는 셈 (예전엔 몇 주를 쉬어도 조용했음, 12-28)
const HUMAN_SIGNAL = /이상 신호.*(답해 주세요|추적 신호)/;
const scheduledSkip = (reason) => SCHEDULED_SKIP.test(reason) && !HUMAN_SIGNAL.test(reason);
function reasonOf(r) {
  if (!r) return "응답 없음";
  if (r.error) return String(r.error);
  if (typeof r.skipped === "string" && r.skipped) return r.skipped;
  if (Array.isArray(r.skipped) && r.skipped.length) return String((r.skipped[0] && r.skipped[0].reason) || "");
  return "할 일 없음 (이유 기록 없음)";
}
export async function noteTaskState(db, cid, task, r, today = kstToday()) {
  const key = `${TASK_STATE_PREFIX}${cid}`;
  let st = {};
  try { st = JSON.parse((await D.getSetting(db, key)) || "{}") || {}; } catch {}
  const n = r && Array.isArray(r.done) ? r.done.length : 0;
  const reason = cap(reasonOf(r).replace(/[0-9][0-9,]*/g, "#"), 120);
  const last = st[task] || null;
  const prev = last && last.fault && !(r && r.fault) ? { ...last, day: "", reason: "", streak: 0, since: "", fault: false } : last;     // 오류 뒤 다시 해서 됨
  let cur;
  if (prev && prev.day === today) {
    cur = { ...prev, done: (prev.done || 0) + n };           // 같은 날 여러 번 부른 것(입찰가 이어서)은 합침
    if (n) cur = { ...cur, streak: 0, reason: "" };
  } else if (n) {
    cur = { day: today, done: n, streak: 0, since: "", reason: "" };
  } else if (/지금은 없음|다 쓰는 중/.test(reason)) {
    cur = { day: today, done: 0, streak: 0, since: "", reason: "", rest: reason };      // 할 일이 없음을 확인한 날: 앞서 세던 것도 처음부터
  } else if (scheduledSkip(reason)) {
    cur = { day: today, done: 0, streak: prev ? prev.streak || 0 : 0, since: prev ? prev.since || "" : "", reason: prev ? prev.reason || "" : "", rest: reason };
  } else {
    const same = prev && prev.reason === reason && !prev.done;
    cur = { day: today, done: 0, streak: same ? (prev.streak || 0) + 1 : 1, since: same ? prev.since || today : today, reason };
  }
  if (r && r.fault) cur = { ...cur, fault: true, reason, streak: Math.max(1, cur.streak || 0), since: cur.since || today };       // 오류는 첫날부터 콘솔에
  else if (cur.fault) cur = { ...cur, fault: false };
  // 마지막으로 실제로 한 날 · 세기 시작한 날 (운영사가 꺼 둔 동안은 세지 않음)
  cur.last = n ? today : (prev && prev.last) || "";
  cur.first = OFF_SKIP.test(reason) && !n ? "" : (prev && prev.first) || today;
  if (!cur.first) cur.last = "";
  st[task] = cur;
  await D.setSetting(db, key, JSON.stringify(st));
  if (!n && cur.streak >= STUCK_DAYS && !scheduledSkip(reason))
    return { ...r, stuck: { task, days: cur.streak, since: cur.since, reason: cur.reason } };
  const q = n || cur.done ? null : quietOf(task, cur, today);
  if (q) return { ...r, stuck: { task, ...q } };
  return r;
}
// 사람이 정해 줘야 풀리는 멈춤(마진율 · 기준선)은 3일을 기다리지 않고 첫날부터 콘솔 맨 위에 (12-21 한 고객: 이틀 동안 아무도 못 봄)
export const NEEDS_HUMAN = /^마진율 확인 필요/;
export async function stuckTasks(db, today = kstToday()) {
  const rows = await D.all(db, "SELECT key, value FROM settings WHERE key LIKE ?", `${TASK_STATE_PREFIX}%`).catch(() => []);
  const out = [];
  for (const row of rows) {
    let st = {};
    try { st = JSON.parse(row.value || "{}") || {}; } catch { continue; }
    for (const [task, v] of Object.entries(st))
      if (v && v.reason && (v.streak >= STUCK_DAYS || v.fault || (v.streak >= 1 && NEEDS_HUMAN.test(v.reason))))
        out.push({ customerId: row.key.slice(TASK_STATE_PREFIX.length), task, days: v.streak, since: v.since, reason: v.reason, human: NEEDS_HUMAN.test(v.reason), fault: !!v.fault });
      else {
        const q = quietOf(task, v, today);
        if (q) out.push({ customerId: row.key.slice(TASK_STATE_PREFIX.length), task, ...q, human: false });
      }
  }
  return out.sort((a, b) => b.days - a.days);
}

// 예산 옮기기가 중간에 끊겨(네이버가 답이 없음 · 프로그램이 멈춤) 줄이기만 된 짝을 다음 날부터 사흘 동안 이어서 올림.
// 예전엔 줄인 쪽만 남아, 총 예산이 말없이 줄고 잘 되는 캠페인은 7일 잠금이 풀릴 때까지 모자란 채였음 (12-30).
// 올리기 기록이 하나라도 있으면(됐는지 모름 · 되돌림 포함) 두 번 올릴 수 있어 하지 않음. 둘 중 하나라도 사람이 바꿨으면 그대로 둠
const SHIFT_FINISH_DAYS = 3;
async function finishShift(env, db, client, report, o, done, skipped) {
  const cid = client.customer_id;
  const rows = await D.all(db, `SELECT id, item_id, op, apply_json, undone_at FROM ads_actions WHERE customer_id=? AND by_who='auto' AND applied=1
    AND op IN ('budget_down','budget_up') AND done_at > ? ORDER BY id`, cid, new Date(Date.now() - SHIFT_FINISH_DAYS * DAY).toISOString()).catch(() => []);
  const apOf = (a) => { try { return JSON.parse(a.apply_json || "{}") || {}; } catch { return {}; } };
  const hands = rows.length ? await handsOf(db, cid) : null;
  for (const a of rows) {
    const ap = apOf(a), pr = ap.pair;
    if (a.op !== "budget_down" || a.undone_at || ap.tag !== "shift" || !pr || !pr.id || !(Number(pr.amount) > 0)) continue;
    if (ap.status === "pending" || ap.status === "uncertain" || ap.readback === "mismatch" || ap.drift !== undefined) continue;      // 줄이기가 됐는지부터 모름 · 그 뒤 바뀜
    if (rows.some((x) => x.id > a.id && x.op === "budget_up" && String(x.item_id) === String(pr.id))) continue;
    if (hands.has(String(a.item_id)) || hands.has(String(pr.id))) continue;
    const got = await getObject(env, cid, "campaign", String(a.item_id), o).catch(() => null);
    if (!got || !got.ok || !got.data || Number(got.data.dailyBudget) !== Number(ap.afterValue)) continue;      // 줄인 값 그대로일 때만
    const name = pr.name || String(pr.id), so = { ...o, amount: Number(pr.amount), tag: "shift" };
    const pv = await applyAction(env, db, client, { itemId: String(pr.id), op: "budget_up", preview: true }, report, so);
    const u = pv && pv.preview ? await applyAction(env, db, client, { itemId: String(pr.id), op: "budget_up", expected: String(pv.after) }, report, so) : pv;
    if (u && u.ok) done.push({ name, op: "budget_up", before: pv.before, after: pv.after, shift: true });
    else skipped.push({ name, reason: `지난번 옮기다 만 예산을 아직 못 올림: ${(u && u.error) || ""}` });
  }
}
export async function autopilotRun(env, db, client, task, opts = {}, today = kstToday()) {
  let restored = [];
  if (task === "undo" && client && client.autopilot && isManaged(client) && (await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) !== "1") {
    const ro = await withCreds(env, client, opts);
    // 읽어서 확인만 하는 일이라 판단을 쉬는 날에도 함: 전환 추적이 오래 끊겨 쉬는 동안 확인도 쉬어, 등록된 새 키워드의 번호를 영영 못 적었음 (12-29)
    if (naverAdsReady(env, ro.creds)) await settleUncertain(env, db, client, ro).catch(() => {});
    if (naverAdsReady(env, ro.creds)) restored = await runawayRestore(env, db, client, { ...ro, by: "auto" }, today).catch(() => []);
  }
  const r0 = await autopilotRunInner(env, db, client, task, opts, today);
  const r = client && client.autopilot ? await noteTaskState(db, client.customer_id, task, r0, today).catch(() => r0) : r0;
  if (!restored.length || !r || r.error) return r;
  const done = [...(Array.isArray(r.done) ? r.done : []), ...restored.filter((x) => x.ok).map((x) => ({ name: x.name, op: "undo", steps: 1, runaway: true }))];
  const sk = restored.filter((x) => !x.ok).map((x) => ({ name: x.name, reason: `어제 '돈 새는 키워드'로 낮춘 입찰가를 되돌리지 못함, ${x.reason || ""}` }));
  return { ...r, done, skipped: Array.isArray(r.skipped) ? [...r.skipped, ...sk] : sk.length ? sk : r.skipped };
}
async function autopilotRunInner(env, db, client, task, opts = {}, today = kstToday()) {
  if (!AUTOPILOT_TASKS.includes(task)) return { error: "알 수 없는 일입니다." };
  if (!client || !client.autopilot) return { ok: true, skipped: "자동 운영이 꺼져 있음", done: [] };
  if (!isManaged(client)) return { ok: true, skipped: "AI 관리가 꺼진 고객", done: [] };
  if (PLUS_TASKS.includes(task) && !client.autopilot_plus) return { ok: true, skipped: "확장 운영이 꺼져 있음", done: [] };
  if ((await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) === "1") return { ok: true, skipped: "운영사가 자동 운영을 전체 멈춤", done: [] };
  // 판단 기준(마진)을 고객에게 확인하기 전에는 계정을 바꾸지 않는다, 마진이 틀리면 켤 것을 끄고 끌 것을 켬
  // 마진율을 모르면 '이전 성과(기준선)보다 좋게'로 대신할 수 있음, 기준선이 잡혀 있어야 시작
  // 마진을 몰라도 할 수 있는 일(되돌리기 · 지는 문구 끄기 · 제외 키워드 · 새 문구)은 늘 함. 예전엔 이 조건 하나로 8가지가 모두 멈췄음
  // (12-19 한 고객: 전환이 잡히기 시작한 날 '기준선 없음'으로 통째 멈춤). 이익 판단이 필요한 일만 쉬고, 사람이 할 일을 이유에 적음
  const g1 = marginGate(client, null, task);
  if (g1) return { ok: true, skipped: g1, done: [] };
  // 켠 뒤 2주는 '손해 줄이기만': 입찰가 낮춤 · 손해 키워드 끄기 · 제외 키워드 · 지는 문구 끄기는 첫날부터,
  // 광고비가 늘어나는 조치(입찰가 올림 · 예산 올림 · 새 키워드)와 새 문구 시험은 2주 뒤부터.
  // 예전엔 2주 동안 아무것도 안 했는데, 시뮬레이션(2개 시장 × 60개)에서 2주 늦게 시작하면 이익이 34% · 49% 줄었고,
  // 줄이기만 먼저 하면 지켜보기가 없는 것과 같거나 나았다 (683만 · 323만원 vs 683만 · 315만원). 광고비는 2주 동안 늘지 않음.
  // 자동 운영을 '켠 날'부터 셈 (리포트 시작일 started_at 이 아님). 기록이 없으면 아직 켠 직후로 봄
  // 자동 브레이크, 어림(광고비 한도)이 아니라 실제 결과를 봄: 자동 운영이 최근 2주 안에 바꾼 게 있는데
  // 최근 3일 하루 광고비가 그 전 2주 평균보다 40% 넘게 늘었으면, 되돌리기 말고는 쉬고 운영사에게 알림 (정상으로 돌아오면 다시 함)
  if (task !== "undo") {
    const brake = await autoBrake(db, client);
    if (brake) return { ok: true, skipped: brake, brake: true, done: [] };
  }
  // 설날 · 추석 앞뒤엔 손님 흐름이 크게 흔들려 평소 기준 판단이 틀어짐, 광고비가 움직이는 조치는 쉼
  // 시험(IGNORE_HOLIDAY_TODAY)은 '오늘'이 명절이어도 평소처럼 돌게: 안 그러면 명절 앞뒤 한 달 동안 시험이 깨져 배포가 막힘. 날짜를 정해 부르면 그대로 봄
  const { stop: hol, tail: holTail } = holidayRest(env, today);
  if (hol) return { ok: true, skipped: hol, done: [] };
  // 연휴가 끝나도 판단 기간(28일)에 연휴의 출렁임이 남아 있는 동안은 '끄기'와 '역효과 되돌리기'를 하지 않음
  // (손님이 빠진 연휴 탓에 멀쩡한 키워드가 손해처럼 · 좋은 조치가 역효과처럼 보임). 입찰가는 ±30% 안이라 계속.
  if (holTail && task === "undo") return { ok: true, skipped: `${holTail} 뒤 4주는 '역효과'를 연휴 탓과 가르기 어려워 되돌리지 않음`, done: [] };
  if (holTail && task === "abtest") return { ok: true, skipped: `${holTail} 뒤 4주는 문구 끄기를 쉼 (연휴 데이터가 판단 기간에 남아 있음)`, done: [] };
  opts = await withCreds(env, client, opts);
  if (!naverAdsReady(env, opts.creds)) return { error: "네이버 광고 API 열쇠가 없습니다." };
  const report = await attachControls(db, client.customer_id, await getReport(db, client.customer_id));
  if (!report) return { ok: true, skipped: "리포트 없음", done: [] };
  client = withSite(client, report);
  const wd = warmupDays(report);     // 추적 있는 계정 7일 · 없는 계정 14일
  // 운영사가 '지켜보기를 일찍 끝냄'으로 정한 고객 (12-16 사용자 결정: 한 고객은 바로 확장 운영). 광고비 한도 규칙은 그대로
  // (전환 추적이 없는 계정은 이번 주 줄인 광고비만큼만 옮기고, 예산은 흑자일 때만 올림)
  const warm = await isWarm(db, client, report, today);
  if (warm && WARM_SKIP_TASKS.includes(task))
    return { ok: true, skipped: `켠 뒤 ${wd}일은 손해 줄이기만, 새 키워드 · 새 문구는 그 뒤부터`, done: [] };
  // 마진율을 모르는 고객은 '기준선으로 판단한 리포트'로만 움직임, 기준선이 막 잡힌 날의 리포트는 기본 마진(25%)으로 판단한 것이라 다음 실행부터
  const rs = report.settings || {};
  // 매출로 판단하는 계정(profit)만 해당, 전환 추적이 없거나(efficiency) 문의로 판단하는(leads) 계정은 마진을 쓰지 않아
  // 기준선 ROAS 가 늘 0 이라, 예전엔 이 조건에 걸려 자동 운영이 영영 시작되지 않았음 (12-06 첫 실행에서 발견)
  const g2 = marginGate(client, report, task);
  if (g2) return { ok: true, skipped: g2, done: [] };
  const genAt = Date.parse(report.generatedAt || "");
  if (!Number.isFinite(genAt) || Date.now() - genAt > REPORT_MAX_AGE_DAYS * DAY)
    return { ok: true, skipped: "리포트가 오래돼 오늘은 바꾸지 않음", done: [] };
  // 전환 0건 신호는 '실제로 주문이 없었음'이라는 답을 받았으면 까닭을 아는 것이라 멈추지 않음. 예전엔 0건이 이어지는 동안 자동 운영 전체가 끝없이 쉬었음 (12-28)
  const halts = (Array.isArray(report.alerts) ? report.alerts : []).filter((a) => a && !lowBalance(a) && (a.level === "높음" || a.type === "stopped")), isDry = (a) => /^최근 \d+일 전환 0건/.test(String(a.title || ""));
  const why = halts.find((a) => !isDry(a) && !leadGone(a, report));
  if (why) return { ok: true, skipped: `이상 신호가 있어 오늘은 바꾸지 않음 (${cap(String(why.title || "까닭 모름").replace(/, 잔액.*$/, ""), 60)})`, done: [] };
  if (halts.some(isDry) && !(await darkState(db, client, report, today)).dry)
    return { ok: true, skipped: "이상 신호가 있어 오늘은 바꾸지 않음 (전환 0건이 이어짐, 운영 콘솔에서 실제 주문이 있었는지 답해 주세요)", done: [] };
  // 같은 날 같은 일을 두 번 하지 않음 (예비 실행 · 다시 보내기가 자동 운영을 또 부르면 새 키워드 · 문구 · 되돌리기가 겹쳐 쌓임).
  // 입찰가는 하루 여러 번(15개씩 이어서) 부르므로 BIDS_CALLS_PER_DAY 까지.
  if (!opts.noDailyLimit && !(await takeQuota(db, `autoday:${task}:${client.customer_id}`, task === "bids" ? BIDS_CALLS_PER_DAY : 1, today)))
    return await unfinishedToday(db, client.customer_id, task, today)
      ? { ok: false, fault: true, error: "오늘 시작했지만 끝났다는 기록이 없음 (도중에 끊김), 오늘 이 일은 빠졌을 수 있음", done: [] }
      : { ok: true, skipped: "오늘 이미 했음", done: [] };
  // 같은 고객의 자동 운영이 동시에 두 번 돌면(재시도 · 시간 초과 뒤 다시 부름) 각자 주간 광고비 한도를 다 써서 한도의 2배까지 늘 수 있음,
  // 고객마다 한 번에 하나만 (15분 넘게 남은 잠금은 멈춘 것으로 보고 풀림)
  const runKey = `autorun:${client.customer_id}`;
  const nowIso = new Date().toISOString(), stale = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const lk = await D.first(db, `INSERT INTO ads_limits (k, day, n) VALUES (?,?,1)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ads_limits.day > ? THEN ads_limits.n + 1 ELSE 1 END,
      day = CASE WHEN ads_limits.day > ? THEN ads_limits.day ELSE excluded.day END
    RETURNING n`, runKey, nowIso, stale, stale);
  if (!lk || Number(lk.n) > 1) return { ok: true, skipped: "이 고객의 자동 운영이 지금 돌고 있음, 겹쳐 돌지 않음", done: [] };
  let from = null;
  try {
    from = Number(((await D.first(db, "SELECT MAX(id) AS n FROM ads_actions WHERE customer_id=?", client.customer_id)) || {}).n) || 0;
    return await autopilotTask(env, db, client, task, opts, today, skipOff(report), holTail, warm);
  } catch (e) {
    return await taskFault(db, client, task, e, from, today);
  } finally {
    await D.run(db, "DELETE FROM ads_limits WHERE k=?", runKey).catch(() => {});
  }
}
// 일 하나가 코드 · 저장소 오류로 끊긴 것. 예전엔 '오늘 했음' 표시를 먼저 남긴 탓에, 다시 부르면 "오늘 이미 했음"이 나와
// 실패가 정상처럼 적히고 그날은 빠졌음 (12-27 점검에서 발견). 아무것도 바꾸기 전에 끊겼을 때만 표시를 되돌려 다시 할 수 있게 함
// (이미 무언가 바꿨으면 겹쳐 하지 않게 그날은 쉬고 알리기만).
async function taskFault(db, client, task, e, from, today) {
  const kind = String((e && e.name) || "Error").replace(/[^A-Za-z]/g, "").slice(0, 40) || "Error";
  const n = from == null ? 0 : Number(((await D.first(db, "SELECT COUNT(*) AS n FROM ads_actions WHERE customer_id=? AND id>? AND by_who='auto'", client.customer_id, from)) || {}).n) || 0;
  if (!n) await D.run(db, "UPDATE ads_limits SET n = n - 1 WHERE k=? AND day=? AND n > 0", cap(`autoday:${task}:${client.customer_id}`, 120), today);
  await D.logAudit(db, { associationId: null, userId: null, actorName: "자동 운영", action: "ads.autopilot.fault",
    detail: cap(`${client.customer_id} ${task} ${kind}: ${String((e && e.message) || "")}`, 300) }).catch(() => {});
  return { ok: false, fault: true, retry: !n, error: `코드 오류로 끊김 (${kind})${n ? ", 그 전에 바꾼 것은 그대로 남아 있음" : ""}`, done: [] };
}
// '오늘 했음' 표시는 있는데 끝난 기록이 없고, 지금 돌고 있는 것도 아님 = 서버가 도중에 끊긴 것
async function unfinishedToday(db, cid, task, today) {
  let st = {};
  try { st = JSON.parse((await D.getSetting(db, `${TASK_STATE_PREFIX}${cid}`)) || "{}") || {}; } catch { return false; }
  if (st[task] && st[task].day === today) return false;
  const lk = await D.first(db, "SELECT day FROM ads_limits WHERE k=?", `autorun:${cid}`);
  return !(lk && lk.day > new Date(Date.now() - 15 * 60 * 1000).toISOString());
}
// 충전금이 적게 남았을 뿐 광고는 나가고 있음: 입찰가 · 키워드 판단과는 상관없는 일이라 쉬지 않음 (충전 알림은 그대로).
// 예전엔 하루치 아래로 내려가면 자동 운영 전체가 쉬어, 조금씩 자주 충전하는 업체는 거의 날마다 쉬었음 (12-28). 이미 멈춘 것(stoppedDays)은 그대로 쉼
export const lowBalance = (a) => a.type === "balance" && !(Number(a.stoppedDays) > 0);
// 우리 문의 추적 코드가 빠진 것: 클릭 값으로 판단하는 계정은 입찰가 · 문구 · 제외 키워드에 문의 수를 쓰지 않으니 계속하고,
// '팔렸나'를 봐야 하는 일(시험 키워드 끄기 · 새 시험)만 쉼. 예전엔 코드를 다시 붙일 때까지 몇 주든 전부 쉬었음 (2027-01-02).
// 문의 · 이익으로 판단하는 계정은 판단 재료 자체가 끊긴 것이라 지금처럼 모두 쉼
const leadGone = (a, report) => report.mode === "efficiency" && /^문의 추적 신호가/.test(String((a && a.title) || ""));
async function autopilotTask(env, db, client, task, opts, today, report, holTail, warm = false) {
  opts = { ...opts, verified: opts.verified || await verifiedOf(db) };
  const guard = await spendGuard(db, client, report, { warm });
  let dark = await darkState(db, client, report, today);
  if (!dark.hold && (report.alerts || []).some((a) => leadGone(a, report)))
    dark = { ...dark, now: true, hold: "문의 추적 신호가 끊겨 팔렸는지 알 수 없음, 운영 콘솔의 '문의 추적'에서 코드를 다시 붙이면 이어서 판단" };
  // 이익으로 판단하는 계정은 '감액 · 끄기 · 역효과'가 모두 매출에서 나옴. 클릭 값으로 판단하는 계정은 시험 키워드가 '팔렸나'만 해당
  const holdSales = report.mode !== "efficiency" ? dark.hold : "";
  const o = { ...opts, by: "auto", guard, holdDown: holdSales };
  const done = [], skipped = [];
  let authFail = false;
  const run = async (itemId, op, name) => {
    if (authFail) return skipped.push({ name, reason: "네이버가 권한을 거절해 이 고객은 오늘 멈춤, 열쇠 확인 필요" });
    const pv = await applyAction(env, db, client, { itemId, op, preview: true }, report, o);
    if (!pv || !pv.preview) return skipped.push({ name, reason: (pv && pv.error) || "미리보기 실패" });
    const g = guard.check(itemId, op, pv);
    if (!g.ok) return skipped.push({ name, reason: g.reason, guard: true });
    const r = await applyAction(env, db, client, { itemId, op, expected: String(pv.after) }, report, o);
    if (r && r.ok) { done.push({ name, op, before: pv.before, after: pv.after }); guard.commit(g.d); return true; }
    if (r && (r.status === 401 || r.status === 403)) authFail = true;
    skipped.push({ name, reason: (r && r.error) || "적용 실패" });
    return false;
  };
  // 후보를 앞에서부터 '성공한 것이 limit 개가 될 때까지'. 예전엔 앞 limit 개만 잘라 놓고 시도해서, 이번 주에 이미 바꿨거나 사람이 되돌린 항목이
  // 그 자리를 계속 차지하면 뒤의 후보는 영영 차례가 오지 않았음 (12-28, 제외 키워드 30개 중 10개만 등록되던 것에서 발견)
  const runUpTo = async (list, limit, pick) => {
    let ok = 0, tried = 0, rest = 0;
    const fails = await tryFails(db, client.customer_id);
    for (const x of fails.last(list, (y) => pick(y)[0])) {
      if (ok >= limit || tried >= limit * 3 || authFail) break;
      const [id, op, name] = pick(x);
      if (await recentlyApplied(db, client.customer_id, id, true)) { rest++; continue; }
      tried++;
      if (await run(id, op, name) === true) ok++;
      else if (!authFail && !(skipped.at(-1) || {}).guard) fails.add(id);
    }
    await fails.save();
    if (rest && !tried) skipped.push({ name: "오늘", reason: `후보 ${rest}개 모두 최근에 바꿨거나 사람이 직접 바꿔 쉬는 중` });
  };
  if (task === "undo") {
    await reopenedTrials(env, db, client, o).catch(() => {});      // AI 가 끈 시험 키워드를 사람이 다시 켰으면 28일 그대로 둠
    for (const d of await driftCheck(env, db, client, o))
      skipped.push({ name: d.name, reason: `네이버의 지금 값(${d.live})이 자동 운영이 바꾼 값(${d.expected})과 다름, 사람이 직접 바꿨거나 적용이 안 된 것 (그대로 두고 알림)`, drift: true });
    if (holdSales) return { ok: true, done, skipped: [...skipped, { name: "되돌리기", reason: holdSales }] };
    // 항목마다 '자동 운영이 연달아 바꾼 줄'을 하나로 본다: 매주 바꾸면 마지막 것은 영영 잴 수 없으므로,
    // 첫 조치 전과 지금을 비교해 나빠졌으면 첫 조치 전 값으로 한꺼번에 되돌린다. 사람이 바꾼 것이 섞인 항목은 건드리지 않음.
    const rows = await D.all(db, `SELECT * FROM ads_actions WHERE customer_id=? AND applied=1 AND undone_at='' AND op != 'negative' AND done_at > ? ORDER BY id`,
      client.customer_id, new Date(Date.now() - UNDO_DAYS * DAY).toISOString());
    const chains = new Map();
    for (const a of rows) chains.set(a.item_id, [...(chains.get(a.item_id) || []), a]);
    const tagOf = (a) => { try { return (JSON.parse(a.apply_json || "{}") || {}).tag || ""; } catch { return ""; } };
    let n = 0;
    for (const chain of chains.values()) {
      if (n >= AUTO_LIMIT.undo) break;
      if ((await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) === "1") { skipped.push({ name: "되돌리기", reason: "운영사가 자동 운영을 전체 멈춤" }); break; }
      if (chain.some((a) => a.by_who !== "auto")) continue;
      if (isControl(report, { id: chain[0].item_id })) continue;          // 실험 대조군이 된 항목은 되돌리기로도 바꾸지 않음
      let ap0 = {};
      try { ap0 = JSON.parse(chain[0].apply_json || "{}") || {}; } catch {}
      const iid = String(chain[0].item_id || "");
      if (controlUnder(report, { adgroupId: iid.startsWith("grp-") ? iid : (ap0.adgroupId || ""), campaignId: iid.startsWith("cmp-") ? iid : "" })) continue;
      const [first] = actionsWithEffect([chain[0]], report, null);
      if (!first || !first.effect || first.effect.measuring || !first.effect.worse) continue;
      if (!(await worseThanAccount(db, client.customer_id, chain[0], first.effect, report))) {
        skipped.push({ name: chain[0].item_name, reason: first.effect.basis === "activity" ? "클릭 단가가 올랐지만 계정 전체가 함께 올라 이 조치 탓이 아님, 되돌릴 것이 지금은 없음"
          : "이익이 줄었지만 계정 전체가 함께 줄어 이 조치 탓이 아님, 되돌릴 것이 지금은 없음" });
        continue;
      }
      // 되돌리면 광고비가 늘어나는 경우(낮춘 입찰가 · 끈 광고를 되살림)도 광고비 한도 · 최고 입찰가를 똑같이 지킴
      let apL = {};
      try { apL = JSON.parse(chain[chain.length - 1].apply_json || "{}") || {}; } catch {}
      const back = -estimateSpendDelta(chain[chain.length - 1].op, (first.effect.before || {}).cost, ap0.beforeValue, apL.afterValue);
      const g = guard.checkDelta(back);
      if (!g.ok) { skipped.push({ name: chain[0].item_name, reason: g.reason, guard: true }); continue; }
      if ((ap0.field === "bidAmt" || ap0.field === "adAttr") && Number(client.max_bid) > 0 && Number(ap0.beforeValue) > Number(client.max_bid)) {
        skipped.push({ name: chain[0].item_name, reason: `되돌릴 값이 이 고객의 최고 입찰가(${client.max_bid}원)보다 높아 사람이 확인` });
        continue;
      }
      n++;
      // 예산 옮기기로 줄인 쪽만 되돌리면 받은 쪽은 늘어난 채라 총 광고비가 늚 → 짝(바로 다음 기록)을 먼저 되돌리고 나서 (12-28)
      if (chain.some((a) => a.op === "budget_down" && tagOf(a) === "shift")) {
        // 다음 날 이어서 올린 짝도 찾게 캠페인 번호로 (번호를 안 적던 옛 기록은 10분 안의 다음 기록)
        const pairId = ap0.pair && ap0.pair.id;
        const pair = chain.length === 1 ? rows.find((x) => x.id > chain[0].id && x.op === "budget_up" && tagOf(x) === "shift"
          && (pairId ? String(x.item_id) === String(pairId) : Date.parse(x.done_at) - Date.parse(chain[0].done_at) < 10 * 60000)) : null;
        const u = pair ? await undoAction(env, db, client, pair.id, opts) : { error: "그 뒤로 예산을 더 옮겨 짝을 맞출 수 없음" };
        if (!u || !u.ok) { skipped.push({ name: chain[0].item_name, reason: `예산을 받은 캠페인을 함께 되돌리지 못해 그대로 둠 (한쪽만 되돌리면 총 광고비가 늘어남): ${(u && u.error) || ""}` }); continue; }
        done.push({ name: pair.item_name, op: "undo", steps: 1, shift: true });
      }
      const r = await undoChain(env, db, client, chain, opts);
      if (r && r.ok) { done.push({ name: chain[0].item_name, op: "undo", steps: chain.length }); guard.commit(g.d); }
      else skipped.push({ name: chain[0].item_name, reason: (r && r.error) || "되돌리기 실패" });
    }
  } else if (task === "bids") {
    // 입찰가는 매일 WEEK_BATCH 개씩, 키워드마다 7일 잠금이 있어 한 키워드는 여전히 주 1회만 바뀐다.
    // (예전엔 월요일에만 15개라, 키워드가 많은 계정은 대부분이 영영 조정되지 않았음.
    //  시뮬레이션: 47개 키워드 계정에서도 주 15개 제한이 이익을 11% 깎음.)
    const r = await applyWeek(env, db, client, report, o);
    if (r.error) return r;
    done.push(...r.applied); skipped.push(...(r.skipped || []));
    if (r.idle) skipped.push({ name: "입찰가", reason: r.idle });
    if (!isMonday(today)) return { ok: true, done, skipped, remaining: r.remaining, planned: r.planned };
    const sp = holTail ? { plan: [], reason: `${holTail} 뒤 4주는 손해 키워드 끄기를 쉼 (연휴 데이터가 판단 기간에 남아 있음)` } : holdSales ? { plan: [], reason: holdSales } : stopPlan(report, client, !!(opts.verified && opts.verified.shop), await learnedStrict(db));
    const anyStop = [...(report.items || []), ...(report.shoppingProducts || [])].some((i) => i && i.verdict === "중단 검토");
    if (sp.reason && (anyStop || report.mode === "efficiency")) skipped.push({ name: "손해 키워드 · 상품 끄기", reason: sp.reason });
    await runUpTo(sp.plan, AUTO_LIMIT.stop, (p) => [p.itemId, p.op, `${p.itemId.startsWith("nad-") ? "손해 상품" : "손해 키워드"}: ${p.name}`]);
    return { ok: true, done, skipped, remaining: r.remaining, planned: r.planned };
  } else if (task === "abtest") {
    await runUpTo((Array.isArray(report.adTests) ? report.adTests : []).filter((t) => t && t.loserAdId), AUTO_LIMIT.abtest, (t) => [String(t.loserAdId), "off", `진 문구: ${t.loser || ""}`]);
  } else if (task === "negatives") {
    // 자동 등록은 '살 사람이 아닌 말'(무료·알바 …)이 든 검색어만. '성과 나쁜 그룹의 검색어'는 검색어별 구매 수를 몰라
    // 잘 팔리는 검색어까지 영영 막을 수 있어 사람이 보고 정한다. (kind 가 없는 옛 리포트는 이유 문구로 가림)
    const autoNeg = (n) => (n.kind ? n.kind === "junk" : /살 사람이 아닐/.test(String(n.reason || "")));
    const cands = (Array.isArray(report.negativeKeywords) ? report.negativeKeywords : []).filter((n) => n && n.term && n.adgroupId && autoNeg(n));
    // 실제 계정에서 아직 확인 전이면: 사람이 버튼을 누르기를 기다리지 않고, 하나만 등록한 뒤 네이버 목록을 다시 읽어 확인한다.
    // 목록에 보이면 확인 완료(다음부터 평소대로), 안 보이면 등록 기록을 지우려 해 보고 7일 뒤 다시 시도. (12-07~ 이 잠금 때문에 계속 쉬었음)
    let negOk = !!(opts.verified && opts.verified.neg);
    // 목록을 한 번 못 읽으면 7일을 통째로 쉬고 같은 말을 또 등록했음 (12-30, 답이 비는 이어 돌리기 시험에서 발견).
    // 이미 등록해 본 것이 있으면 그것부터 목록에서 찾아 보고, 보이면 확인 완료로 바로 이어서 함
    const readRestricted = async (gid) => {
      const l = await listRestrictedKeywords(env, client.customer_id, gid, o).catch(() => null);
      return l && l.ok && Array.isArray(l.data) ? l.data.filter((x) => x && x.keyword) : null;
    };
    const again = () => D.setSetting(db, NEG_TRIAL_KEY, new Date(Date.now() - 6.5 * DAY).toISOString()).catch(() => {});      // 못 읽은 것뿐이면 내일 다시
    if (!negOk) {
      const prev = await D.first(db, "SELECT item_name, apply_json FROM ads_actions WHERE customer_id=? AND by_who='auto' AND op='negative' AND applied=1 AND undone_at='' AND done_at > ? ORDER BY id DESC",
        client.customer_id, new Date(Date.now() - 30 * DAY).toISOString()).catch(() => null);
      let pa = {};
      try { pa = JSON.parse((prev && prev.apply_json) || "{}") || {}; } catch {}
      const rows = prev && pa.adgroupId ? await readRestricted(String(pa.adgroupId)) : null;
      if (rows && rows.some((x) => squash(x.keyword) === squash(prev.item_name))) { await markVerified(db, "negative"); negOk = true; }
    }
    if (!negOk) {
      const first = cands.find((n) => !isBrandKeyword(n.term, client));
      const last = Date.parse((await D.getSetting(db, NEG_TRIAL_KEY).catch(() => "")) || "") || 0;
      if (Date.now() - last < 7 * DAY) return { ok: true, skipped: "제외 키워드 자동 등록 확인을 최근에 시도했는데 확인되지 않음, 7일 뒤 다시 (운영사가 리포트에서 한 번 등록해도 풀림)", done: [] };
      if (!first) {
        // 확인에 쓸 진짜 후보가 없으면(한 고객 12-07~17 내내): 아무도 검색하지 않는 확인용 말 하나를 제외 키워드로 넣고,
        // 네이버 목록에서 보이는지 확인한 뒤 바로 지운다. 막는 검색어가 없으니 광고에 영향이 없음
        const top = (Array.isArray(report.items) ? report.items : []).filter((i) => i && i.adgroupId && String(i.id || "").startsWith("nkw-"))
          .sort((a, b) => (Number(b.cost) || 0) - (Number(a.cost) || 0))[0];
        if (!top) return { ok: true, skipped: "제외 키워드 자동 등록은 실제 계정 확인 전, 확인에 쓸 광고그룹이 없음", done: [] };
        await D.setSetting(db, NEG_TRIAL_KEY, new Date().toISOString()).catch(() => {});
        const gid = String(top.adgroupId);
        const isCanary = (x) => squash(x.keyword) === NEG_CANARY;
        const left = ((await readRestricted(gid)) || []).some(isCanary);      // 지난번에 넣고 확인하지 못한 것이 있으면 또 넣지 않음
        const add = left ? { ok: true } : await addRestrictedKeyword(env, client.customer_id, gid, NEG_CANARY, o).catch(() => ({ ok: false }));
        if (!add || (!add.ok && !noAnswer(add))) return { ok: true, done, skipped: [{ name: "제외 키워드 확인", reason: `확인용 말 등록이 거절됨${add && add.error ? `: ${add.error}` : ""}, 자동 등록은 계속 잠가 둠` }] };
        const rows = await readRestricted(gid), mine = (rows || []).filter(isCanary);
        if (!rows) await again();
        if (!mine.length) return { ok: true, done, skipped: [{ name: "제외 키워드 확인", reason: "확인용 말을 등록했는데 네이버 목록에서 보이지 않음, 자동 등록은 계속 잠가 둠" }] };
        await markVerified(db, "negative");
        const ids = mine.map(restrictIdOf).filter(Boolean);
        const del = ids.length ? await deleteRestrictedKeywords(env, client.customer_id, gid, ids, o).catch(() => ({ ok: false })) : { ok: false };
        return { ok: true, verifiedNow: true, done: [{ name: "제외 키워드 자동 등록 확인 (확인용 말을 넣고 지움)", op: "verify" }],
          skipped: del && del.ok ? [] : [{ name: NEG_CANARY, reason: "확인용 말을 지우지 못함, 아무도 검색하지 않는 말이라 광고에는 영향 없음 (네이버 광고시스템에서 지워도 됨)" }] };
      }
      await D.setSetting(db, NEG_TRIAL_KEY, new Date().toISOString()).catch(() => {});
      if ((await run(`neg:${first.adgroupId}|${first.term}`, "negative", first.term)) !== true) return { ok: true, done, skipped };
      const rows = await readRestricted(first.adgroupId), seen = !!rows && rows.some((x) => squash(x.keyword) === squash(first.term));
      if (!rows) await again();
      if (seen) await markVerified(db, "negative");
      else skipped.push({ name: first.term, reason: "등록했다는데 네이버 제외 키워드 목록에서 보이지 않음, 자동 등록은 계속 잠가 둠 (대시보드 조치 기록에서 확인)" });
      return { ok: true, done, skipped, verifiedNow: !!seen };
    }
    // 한 번 등록한 말은 다시 등록하지 않음 (등록 전에 쓴 돈이 7일 동안 보고서에 남아 후보로 계속 올라옴, 사람이 되돌린 것은 막지 말라는 뜻)
    const had = new Set((await D.all(db, "SELECT DISTINCT item_id FROM ads_actions WHERE customer_id=? AND op='negative' AND applied=1", client.customer_id)).map((x) => x.item_id));
    const fresh = [];
    for (const n of cands.filter((x) => !had.has(`neg:${x.adgroupId}|${x.term}`))) {
      if (isBrandKeyword(n.term, client)) skipped.push({ name: n.term, reason: "업체명이 든 검색어라 막지 않음" });
      else fresh.push(n);
    }
    await runUpTo(fresh, AUTO_LIMIT.negatives, (n) => [`neg:${n.adgroupId}|${n.term}`, "negative", n.term]);
  } else if (task === "copy") {
    const reg = regulatedOf(client, report);
    if (reg) return { ok: true, done, skipped: [{ name: "AI 새 문구", reason: `${reg}, 광고 문구는 사전 심의가 필요해 AI 가 자동으로 등록하지 않음 (추천만)` }] };
    const bad = await sweepRejected(env, db, client, o, ["add_ad", "add_ext"]);      // 쉬는 날에도 매일 확인
    skipped.push(...bad.notes);
    // 새 문구 · 홍보문구는 저마다 7일에 한 번, 요일은 정하지 않음. 예전엔 월요일에만이라 그날 쉬거나 오류가 나면 한 주를 통째로 걸렀음
    // (12-21 한 고객: 월요일에 대상 광고를 못 읽어 0개 → 고친 뒤에도 다음 월요일까지 기다려야 했음)
    const lately = new Set((await D.all(db, `SELECT DISTINCT op FROM ads_actions WHERE customer_id=? AND by_who='auto' AND op IN ('add_ad','add_ext') AND applied=1 AND done_at > ?`,
      client.customer_id, new Date(Date.now() - 6.5 * DAY).toISOString())).map((r) => r.op));
    if (lately.has("add_ad") && lately.has("add_ext") && !bad.notes.length) return { ok: true, skipped: "새 문구 · 홍보문구는 이번 주에 이미 바꿈, 7일 뒤 다시", done: [] };
    // 같은 광고그룹에 새 문구를 매주 쌓지 않는다: 앞서 넣은 문구가 겨루는 중(4주)이거나 문구가 이미 많으면(노출이 잘게 쪼개져
    // A/B 가 끝나지 않음) 건너뜀. 예전엔 7일 잠금만 있어, 약한 문구가 남아 있으면 그 그룹에 매주 하나씩 늘어났다.
    const testing = await testingGroups(db, client.customer_id), fails = await tryFails(db, client.customer_id);
    const cands = lately.has("add_ad") ? [] : (Array.isArray(report.adCopy) ? report.adCopy : []).filter((x) => x && x.adId && (x.slotsFull || (Array.isArray(x.suggestions) && x.suggestions.length)));
    for (const ac of cands) {
      if (done.length >= AUTO_LIMIT.copy) break;
      const gid = String(ac.adgroupId || "");
      if (gid && testing.has(gid)) { skipped.push({ name: ac.headline || ac.adId, reason: "앞서 넣은 새 문구가 아직 겨루는 중" }); continue; }
      if (Number(ac.groupAds) >= MAX_GROUP_ADS) { skipped.push({ name: ac.headline || ac.adId, reason: `이 광고그룹 문구가 이미 ${MAX_GROUP_ADS}개 이상` }); continue; }
      if (ac.slotsFull && gid) {
        const del = await dropLostAd(env, db, client, gid, report, o);
        if (del && del.ok) { done.push({ name: del.name, op: "del_ad" }); continue; }      // 빈자리에 넣을 새 문구는 다음 리포트에서
        if (del) { skipped.push({ name: del.name, reason: del.error }); continue; }
      }
      if (ac.slotsFull) { skipped.push({ name: ac.headline || ac.adId, reason: "이 광고그룹에 네이버가 받는 문구 자리가 다 참 (꺼 둔 문구도 자리를 차지), AI 가 만들었다가 지거나 심사에서 거절된 문구는 끈 지 4주 뒤 스스로 지움, 사람이 만든 것은 직접 지워야 함" }); continue; }
      const k = ac.suggestions.findIndex((x) => x && x.headline && !bad.texts.has(String(x.headline)));
      if (k < 0 || k > 9) { skipped.push({ name: ac.headline || ac.adId, reason: "제안이 모두 전에 반려된 문구라 새 제안을 기다림" }); continue; }
      if (await run(`copy:${ac.adId}|${k}`, "add_ad", ac.suggestions[k].headline) !== true && gid && !authFail) fails.add(`copyg:${gid}`);
      if (gid) testing.add(gid);
    }
    // 확장소재가 모자란 광고그룹에 홍보문구 · 추가제목 · 추가설명 달기 (한 주에 광고그룹 2곳, 그 그룹에 빠진 종류를 한 번에). 광고가 커져 클릭률이 오름
    let ext = 0;
    for (const ei of (!lately.has("add_ext") && Array.isArray(report.extensionIdeas) ? report.extensionIdeas : []).filter((x) => x && x.adgroupId)) {
      if (ext >= 2) break;
      let any = false;
      for (const [kind, k] of Object.entries(EXT_KINDS)) {
        const n = (Array.isArray(ei[k.field]) ? ei[k.field] : []).map((t) => String(t || "").trim()).findIndex((t) => extTextOk(kind, t) && !bad.texts.has(t));
        if (n < 0) continue;
        if ((await run(`ext:${ei.adgroupId}${kind || n ? `|${kind}` : ""}${n ? `|${n}` : ""}`, "add_ext", `${ei.adgroup}: ${String(ei[k.field][n]).trim()}`)) === true) any = true;   // 이미 있는 곳은 자리를 차지하지 않게
      }
      if (any) ext++; else if (!authFail) fails.add(`ext:${ei.adgroupId}`);
    }
    await fails.save();
    if (!done.length && !skipped.length) skipped.push({ name: "새 문구", reason: lately.size ? "이번 주에 이미 바꿈, 7일 뒤 다시" : COPY_IDLE });
  } else if (task === "expand") {
    const bad = await sweepRejected(env, db, client, o, ["add_keyword"]);      // 자리를 세기 전에
    skipped.push(...bad.notes);
    // 1) 자동 운영이 시험 등록한 키워드 중 3주 지나 '끄기 검토'인 것은 스스로 끔 (등록을 되돌림 = 끄기)
    const allTrials = await autoTrials(db, client.customer_id);
    const objIdOf = (a) => { try { return String((JSON.parse(a.apply_json || "{}") || {}).objId || ""); } catch { return ""; } };
    const itemOf = new Map((Array.isArray(report.items) ? report.items : []).filter(Boolean).map((i) => [String(i.id), i]));
    const tracked = report.mode !== "efficiency" || effTracked(report);      // 전환이 잡히면 클릭 효율로 판단하는 계정도 '팔렸나'로 봄
    // 시험이 끝났는데 '증명되지 않은' 키워드: 끄기 검토이거나, (전환 추적이 있는 계정에서) 3주 동안 돈만 쓰고 한 번도 안 팔림.
    // 클릭이 적으면 '끄기 검토'까지 갈 근거가 안 쌓여, 예전엔 안 팔리는 시험 키워드가 영영 켜져 있었다.
    // 추적 코드 없는 페이지로 가는 키워드(untracked)는 매출 0 이 '안 팔림'이 아니라 '못 셈', 시험 실패로 치지 않음
    // 전환 추적이 없는 계정은 '감액'(평균보다 비싼 클릭 · 클릭률 낮음)이면 시험 실패로 봄, 예전엔 '중단 검토'가 안 나와 영영 켜져 있었음.
    // 클릭 값으로 판단하는 계정의 '유지 · 증액'은 팔렸다는 뜻이 아니라 클릭 값이 보통이라는 뜻 → 그 판정으로 안 팔리는 시험을 살려 두지 않음.
    // 예전엔 3주 동안 하나도 안 팔려도 클릭 값만 보통이면 영영 켜진 채 시험할 돈을 붙잡았음 (12-28)
    // 리포트 기간(4주) 앞에 팔린 적이 있으면(soldBefore) '한 번도 안 팔림'이 아님: 예전엔 등록 초기에 팔린 키워드도 그 판매가
    // 4주 밖으로 밀려나는 날 꺼졌음 (12-29, 여러 상황을 섞은 이어 돌리기 시험에서 발견). 앞 4주에도 없으면 그때 끔
    const neverSold = (it) => Number(it.cost) > 0 && !(Number(it.sales) > 0) && !(Number(it.conv) > 0) && !it.soldBefore;
    const rate = tracked && !holTail && !dark.days.size && !dark.hold ? plainRate(report, new Set(allTrials.map(objIdOf))) : 0;
    const dud = (a) => { const it = itemOf.get(objIdOf(a)); return rate > 0 && a.age >= TRIAL_DUD_DAYS && it && !it.untracked && neverSold(it) && Number(it.clk) * rate >= TRIAL_DUD_SALES; };
    const trials = allTrials.filter((a) => a.age > TRIAL_DAYS || dud(a));      // 광고가 멈춘 날은 시험 기간에 안 셈
    const failed = (it) => it && !it.untracked && (it.verdict === "중단 검토" ||
      (tracked && (report.mode === "efficiency" || !["증액", "유지"].includes(it.verdict)) && neverSold(it)) ||
      // 1위 자리값이나 입찰가 한 칸 때문에 '감액'인 것(bidOnly)은 실패가 아님: 입찰가 조절에서 값만 낮춤. 예전엔 멀쩡한 시험 키워드도 꺼졌음 (12-30)
      (!tracked && it.verdict === "감액" && !it.bidOnly && Number(it.cost) > 0));
    // 리포트 표(광고비 큰 300줄)에 없으면: 광고비가 아주 적거나 노출이 없는 것, 시험 기간의 두 배가 지나도 표에 못 들면 끔 (끄는 쪽이라 돈이 새지 않음)
    // 표에 있어도 그동안 클릭이 한 번도 없으면 같음 (노출만 되는 키워드가 끝없이 쌓이지 않게)
    const stale = (a, it) => !(it && Number(it.clk) > 0) && a.age > TRIAL_DAYS * 2;
    // 연휴 뒤 4주는 '안 팔렸다'를 연휴 탓과 가르기 어려움: 명절을 뺀 보통 날만으로 3주를 채우고도 한 번도 안 팔린 것만 끔.
    // 예전엔 4주 내내 하나도 안 꺼서, 안 팔리는 시험이 돈을 붙잡아 새 시험이 5주 멈췄음 (12-28, 설을 낀 13주 이어 돌리기 시험에서 발견)
    const plainFail = (a, it) => tracked && it && !it.untracked && neverSold(it)
      && a.age - holidayDays(kstToday(Date.parse(a.done_at)), today) > TRIAL_DAYS;
    // 전환이 끊겼던 동안은 '안 팔림'이 아니라 '못 셈': 그 날들을 빼고도 3주를 채웠고 지금 셀 수 있을 때만 끔.
    // 예전엔 추적이 빠진 3주 동안 잘 팔리던 시험 키워드까지 모두 꺼졌음 (12-28, 추적이 끊기는 12주 이어 돌리기 시험에서 발견)
    const unseen = (a) => { const from = kstToday(Date.parse(a.done_at)); return [...dark.days].filter((d) => d >= from).length; };
    const cantTell = (a) => !!dark.hold || a.age - unseen(a) <= TRIAL_DAYS;
    let waitSold = false;
    const hands = await handsOf(db, client.customer_id);
    for (const a of trials) {
      let ap = {};
      try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
      const it0 = itemOf.get(String(ap.objId || ""));
      if (hands.has(String(ap.objId || ""))) continue;      // 사람이 최근 4주 안에 직접 바꾼 시험 키워드는 끄지 않음
      if (holTail ? !(failed(it0) && plainFail(a, it0)) : !failed(it0) && !stale(a, it0) && !dud(a)) continue;
      if (dark.days.size && cantTell(a) && !stale(a, it0)) { waitSold = true; continue; }
      if (isControl(report, { id: ap.objId, experiment: (itemOf.get(String(ap.objId || "")) || {}).experiment })
          || controlUnder(report, { adgroupId: ap.adgroupId || "" })) continue;     // 실험 대조군은 손대지 않음
      const r = await undoAction(env, db, client, a.id, { ...opts, trialOff: true });
      if (r && r.ok) done.push({ name: a.item_name, op: "trial_off" }); else skipped.push({ name: a.item_name, reason: (r && r.error) || "끄기 실패" });
    }
    if (waitSold) skipped.push({ name: "시험 키워드 끄기", reason: dark.hold || "전환이 끊겼던 날을 빼면 아직 3주를 채우지 못함" });
    // 어림보다 훨씬 많이 쓰는 시험 키워드는 3위 자리 쪽으로 (한 번에 최대 30% · 7일에 한 번, 줄이기만)
    const liveTrials = (await autoTrials(db, client.customer_id)).filter((a) => a.age < TRIAL_DAYS);
    // 새 후보가 있는데 시험할 돈이 다 차서 못 넣는 중인가 (자리가 남은 업체 · 심의 업종 아님)
    const waiting = !regulatedOf(client, report) && liveTrials.length < MAX_TRIALS
      ? (Array.isArray(report.positiveKeywords) ? report.positiveKeywords : []).filter((x) => x && x.term && x.adgroupId && x.kind !== "lead" && !bad.texts.has(String(x.term))) : [];
    const checks = waiting.map((k) => guard.check(`pos:${k.adgroupId}|${k.term}`, "add_keyword", {}));
    const blocked = checks.length > 0 && checks.every((g) => !g.ok) && checks.some((g) => g.full);      // 등록한 지 7일이 지나면 이유가 '줄인 광고비만큼만'으로 바뀌므로 글이 아니라 표시로 봄
    let seatNote = "";
    for (const t of trialSeats(report, liveTrials, { blocked })) {
      if (t.why) { if (blocked && !seatNote) seatNote = t.why; continue; }
      if (await recentlyApplied(db, client.customer_id, t.id, true)) { seatNote ||= "이번 주에 이미 자리를 낮춤, 결과를 보는 중"; continue; }
      const rep = { ...report, items: report.items.map((i) => (i && String(i.id) === t.id ? { ...i, verdict: "감액", suggestedBid: t.bid3 } : i)) };
      const o2 = { ...o, tag: "trial" };
      const pv = await applyAction(env, db, client, { itemId: t.id, op: "bid_down", preview: true }, rep, o2);
      const r = pv && pv.preview ? await applyAction(env, db, client, { itemId: t.id, op: "bid_down", expected: String(pv.after) }, rep, o2) : pv;
      if (r && r.ok) done.push({ name: t.name, op: "bid_down", before: pv.before, after: pv.after });
      else skipped.push({ name: t.name, reason: (r && r.error) || "적용 실패" });
    }
    // 2) 새 키워드 시험 등록, 동시에 시험 중인 키워드는 MAX_TRIALS 개까지 (하루 5개씩 끝없이 늘지 않게)
    const live = { n: (await autoTrials(db, client.customer_id)).filter((a) => a.age < TRIAL_DAYS).length };
    const reg = regulatedOf(client, report);
    const room = reg || dark.now || dark.dry ? 0 : Math.max(0, Math.min(AUTO_LIMIT.expand, MAX_TRIALS - Number((live && live.n) || 0)));
    if (reg) skipped.push({ name: "새 키워드 시험", reason: `${reg}, 새 키워드는 사람이 확인 후 등록 (금지 표현 · 심의)` });
    else if (dark.now) skipped.push({ name: "새 키워드 시험", reason: "전환이 끊겨 있어 지금 시험하면 팔렸는지 알 수 없음, 전환이 다시 잡히면 이어서" });
    else if (dark.dry) skipped.push({ name: "새 키워드 시험", reason: "실제로 주문이 없는 기간이라 쉼, 주문이 다시 들어오면 이어서" });
    else if (!room) skipped.push({ name: "새 키워드 시험", reason: `이미 ${MAX_TRIALS}개를 시험 중, 결과가 난 뒤 더 등록` });
    const posC = (Array.isArray(report.positiveKeywords) ? report.positiveKeywords : []).filter((x) => x && x.term && x.adgroupId && x.kind !== "lead" && !bad.texts.has(String(x.term)));   // 반려된 말은 다시 넣지 않음 · 문의 추적에서 온 후보는 바깥 신호라 사람이 확인 후 등록
    if (room && !posC.length) skipped.push({ name: "새 키워드 시험", reason: "리포트에 새 키워드 후보가 없음 (검색어 · AI 발굴 모두 0개)" });
    // 광고비 한도에 걸리는 후보는 건너뛰고 다음(더 싼) 후보를 봄. 예전엔 검색량이 많은 비싼 5개만 보고 끝나 한 개도 못 넣었음
    let tries = 0, okN = 0;
    const held = [], fails = await tryFails(db, client.customer_id);
    for (const k of room ? fails.last(posC, (x) => `pos:${x.adgroupId}|${x.term}`) : []) {
      if (okN >= room || tries >= room * 3 || authFail) break;      // 거절된 후보는 자리에 안 셈
      const id = `pos:${k.adgroupId}|${k.term}`;
      const g = guard.check(id, "add_keyword", {});
      if (!g.ok) { held.push({ name: k.term, reason: g.reason, guard: true }); continue; }
      tries++;
      if (await run(id, "add_keyword", k.term) === true) okN++;
      else if (!authFail) fails.add(id);
    }
    await fails.save();
    if (!tries) skipped.push(...held.slice(0, AUTO_LIMIT.expand));
    // 시험할 돈이 막혀 있으면 돈을 가장 많이 쓰는 시험 키워드를 왜 안 낮췄는지도 남김 (조용히 지나가지 않게, 막힌 이유 뒤에 붙임)
    if (!tries && held.length && seatNote) skipped.push({ name: "시험 자리값", reason: `가장 많이 쓰는 시험 키워드: ${seatNote}` });
  } else if (task === "shift") {
    // 예산 옮기기 (총액 그대로, 매일): 손해 나는 캠페인 하루 예산을 줄인 만큼, 늘 예산이 모자라는 잘 되는 캠페인에 더함.
    // 광고비 합계가 늘지 않아 기본 자동 운영에서 · 켠 뒤 2주에도 함. 줄이기가 성공해야만 올림. 캠페인마다 7일에 한 번(잠금).
    // 캠페인 예산 바꾸기는 공식 예제로 확인 못 한 호출, 실제 계정에서 한 번 맞게 확인(다시 읽기)되기 전엔 하루 한 쌍만
    const budgetOk = !!(await D.getSetting(db, READBACK_OK + "budget").catch(() => ""));
    await finishShift(env, db, client, report, o, done, skipped);
    for (const s of (Array.isArray(report.budgetShift) ? report.budgetShift : []).filter((x) => x && x.fromId && x.toId && Number(x.amount) > 0).slice(0, budgetOk ? 2 : 1)) {
      const amt = Math.round(Number(s.amount));
      // 주는 쪽이 예산을 다 쓰지 않던 캠페인이면 안 쓰던 몫(idle)까지 함께 줄여야 받는 쪽이 더 쓰는 만큼 실제로 덜 씀 (12-28)
      const idle = Math.max(0, Math.round(Number(s.cut) || 0) - amt);
      const so = { ...o, amount: amt };
      const pvD = await applyAction(env, db, client, { itemId: String(s.fromId), op: "budget_down", preview: true }, report, { ...o, amount: amt + idle });
      const pvU = pvD && pvD.preview ? await applyAction(env, db, client, { itemId: String(s.toId), op: "budget_up", preview: true }, report, so) : null;
      if (!pvD || !pvD.preview || !pvU || !pvU.preview) { skipped.push({ name: `${s.from} → ${s.to}`, reason: (pvD && pvD.error) || (pvU && pvU.error) || "미리보기 실패" }); continue; }
      // 양쪽 한도(±30%) 때문에 줄이는 금액과 올리는 금액이 달라질 수 있음, 작은 쪽으로 맞춰 두 쪽을 똑같이 (총액 그대로)
      const moved = Math.floor(Math.min(Number(pvD.before) - Number(pvD.after) - idle, Number(pvU.after) - Number(pvU.before)) / 100) * 100;
      if (!(moved >= 1000)) { skipped.push({ name: `${s.from} → ${s.to}`, reason: "옮길 금액이 너무 작음" }); continue; }
      const so2 = { ...o, amount: moved, tag: "shift" }, soD = { ...so2, amount: moved + idle, pair: { id: String(s.toId), name: cap(String(s.to || ""), 100), amount: moved } };
      const pD = await applyAction(env, db, client, { itemId: String(s.fromId), op: "budget_down", preview: true }, report, soD);
      const pU = pD && pD.preview ? await applyAction(env, db, client, { itemId: String(s.toId), op: "budget_up", preview: true }, report, so2) : null;
      if (!pD || !pD.preview || !pU || !pU.preview || Math.abs(Number(pD.before) - Number(pD.after) - idle - (Number(pU.after) - Number(pU.before))) > (idle ? 10 : 0)) {
        skipped.push({ name: `${s.from} → ${s.to}`, reason: "두 캠페인 예산을 같은 금액으로 맞추지 못해 이번엔 옮기지 않음" }); continue;
      }
      pvD.after = pD.after; pvU.after = pU.after;
      const d = await applyAction(env, db, client, { itemId: String(s.fromId), op: "budget_down", expected: String(pvD.after) }, report, soD);
      if (!(d && d.ok)) { skipped.push({ name: s.from, reason: (d && d.error) || "예산 줄이기 실패" }); continue; }
      done.push({ name: s.from, op: "budget_down", before: pvD.before, after: pvD.after });
      const raise = () => applyAction(env, db, client, { itemId: String(s.toId), op: "budget_up", expected: String(pvU.after) }, report, so2);
      let u = await raise();
      // 줄이기는 됐는데 올리기 직전에 네이버가 잠깐 응답하지 않으면 반만 옮겨진 채 끝났음 (12-30, 응답이 끊기는 시험). 잠깐 뒤 한 번만 더.
      // 올리기를 보낸 뒤 결과를 모르는 것(uncertain) · 값이 다른 것(mismatch)은 두 번 올릴 수 있어 다시 하지 않음
      if (!(u && u.ok) && !(u && (u.uncertain || u.mismatch))) {
        await new Promise((res) => setTimeout(res, READBACK_RETRY_MS));
        u = await raise();
      }
      if (u && u.ok) done.push({ name: s.to, op: "budget_up", before: pvU.before, after: pvU.after, shift: true });
      else skipped.push({ name: s.to, reason: `예산 올리기 실패, 내일 아침 이어서 함: ${(u && u.error) || ""}` });
    }
  } else if (task === "budget") {
    if (!isMonday(today)) return { ok: true, skipped: "예산은 월요일에만", done: [] };
    // 매출을 세지 못하는 계정은 '손해'도 알 수 없음, 예산을 줄이지도 늘리지도 않음
    if (report.mode === "efficiency") return { ok: true, skipped: effWhy(report) + " 예산을 바꾸지 않음", done: [] };
    // 손해 나는데 예산에 늘 걸리는 캠페인은 예산을 줄임 (광고비를 줄이는 쪽이라 계정 흑자 여부와 상관없이)
    await runUpTo((Array.isArray(report.budgetLimited) ? report.budgetLimited : []).filter((x) => x && x.campaignId && x.verdict === "중단 검토" && x.steady === true), AUTO_LIMIT.budget, (b) => [String(b.campaignId), "budget_down", b.campaign || ""]);
    if (!(Number(report.totals && report.totals.profit) > 0)) return { ok: true, done, skipped: [...skipped, { name: "예산 올리기", reason: "계정이 흑자일 때만 예산을 올림" }] };
    await runUpTo((Array.isArray(report.budgetLimited) ? report.budgetLimited : []).filter((x) => x && x.campaignId && x.verdict === "증액" && x.steady === true /* 최근 7일도 늘 모자란 곳만 */), AUTO_LIMIT.budget, (b) => [String(b.campaignId), "budget_up", b.campaign || ""]);
  }
  if (IDLE_REASON[task] && !done.length && !skipped.length) skipped.push({ name: "오늘", reason: IDLE_REASON[task] });
  return { ok: true, done, skipped };
}

// ---------- 이번 주 추천 한 번에 적용 ----------
// 매주 한 번 '증액 · 감액' 입찰가 추천을 모아 적용한다 (시뮬레이션에서 주 1회 ±30% 가 가장 좋았음).
// 끄기 · 키워드 등록 · 제외 키워드 · 예산은 사람이 하나씩 보고 하도록 빼고, 입찰가만.
// 한 번에 WEEK_BATCH 개까지(네이버 호출 수 한도), 다시 누르면 남은 것을 이어서(이미 바꾼 것은 7일 잠금으로 건너뜀).
export const WEEK_BATCH = 15;
// 실제 계정에서 아직 확인하지 못한 자동 조치, 첫 고객에서 운영사가 버튼으로 한 번씩 확인한 뒤 true 로
export const AUTO_NEGATIVES_VERIFIED = false;
export const AUTO_SHOPPING_VERIFIED = false;
// 운영사가 버튼으로 실제 계정에 한 번 적용해 성공하면 '확인됨'으로 기록, 그다음부터 자동 운영도 함 (배포 없이)
export const VERIFIED_KEYS = { neg: "ads_verified_negatives", shop: "ads_verified_shopping" };
const NEG_TRIAL_KEY = "ads_verify_negatives_try";
export const NEG_CANARY = "유어팀제외키워드확인용";   // 제외 키워드 등록이 되는지 확인할 때만 잠깐 넣는 말 (아무도 검색하지 않음)   // 자동 운영이 스스로 확인해 본 마지막 시각
export async function verifiedOf(db) {
  const [n, sh] = await Promise.all([D.getSetting(db, VERIFIED_KEYS.neg).catch(() => ""), D.getSetting(db, VERIFIED_KEYS.shop).catch(() => "")]);
  return { neg: AUTO_NEGATIVES_VERIFIED || !!n, shop: AUTO_SHOPPING_VERIFIED || !!sh };
}
// 제외 키워드 되돌리기 = 네이버에서 지움. 등록 때 받은 번호로, 없으면 그 광고그룹의 목록에서 같은 말을 찾아서.
// 지우지 못하면 예전처럼 '직접 지우기' 안내 (이 엔드포인트는 실제 계정에서 아직 확인 전)
async function undoNegative(env, db, client, a, ap, opts) {
  const manual = { error: "제외 키워드를 지우지 못했습니다. 네이버 광고시스템 → 광고그룹 → 제외 키워드에서 직접 지워 주세요.", manual: [a.item_name] };
  const gid = String(ap.adgroupId || "");
  if (!/^grp-[A-Za-z0-9-]{1,60}$/.test(gid)) return manual;
  let id = String(ap.restrictedId || "");
  if (!id) {
    const l = await listRestrictedKeywords(env, client.customer_id, gid, opts);
    const hit = l.ok && (Array.isArray(l.data) ? l.data : []).find((x) => x && String(x.keyword || "").replace(/\s+/g, "") === String(a.item_name || "").replace(/\s+/g, ""));
    id = restrictIdOf(hit);
  }
  if (!id) return manual;
  const at = new Date().toISOString();
  await D.run(db, "UPDATE ads_actions SET undone_at=? WHERE id=?", at, a.id);              // 표시 먼저 (다른 되돌리기와 같은 이유)
  const r = await deleteRestrictedKeywords(env, client.customer_id, gid, [id], opts);
  if (!r.ok) { await D.run(db, "UPDATE ads_actions SET undone_at='' WHERE id=?", a.id).catch(() => {}); return manual; }
  return { ok: true };
}
export async function markVerified(db, op, itemId, report = null) {
  const at = new Date().toISOString();
  if (op === "negative") await D.setSetting(db, VERIFIED_KEYS.neg, at).catch(() => {});
  else if (String(itemId || "").startsWith("nad-") && ["bid_up", "bid_down", "off"].includes(op)
    && (Array.isArray(report && report.shoppingProducts) ? report.shoppingProducts : []).some((p) => p && String(p.id) === String(itemId))) {
    // 쇼핑 상품 광고만 (문구 광고도 nad- 로 시작, 리포트의 쇼핑 상품 목록에 있는 것만)
    await D.setSetting(db, VERIFIED_KEYS.shop, at).catch(() => {});
  }
}
export function weeklyPlan(report, { auto = false, shop = AUTO_SHOPPING_VERIFIED, client = null } = {}) {
  // 키워드 · 광고그룹 + 쇼핑 상품(nad-), 쇼핑은 광고비가 큰 상품부터 같은 규칙(주 1회 · 한 번 최대 30% · 한도)으로
  const items = [...(Array.isArray(report && report.items) ? report.items : []), ...(Array.isArray(report && report.shoppingProducts) ? report.shoppingProducts : [])];
  const eff = noProfit(report);
  // 문의 기준 계정은 '중단 검토'를 끄지 않는 대신 입찰가를 낮춤. 예전엔 '입찰가만 조정'한다고 해 놓고 가장 나쁜 키워드만 그대로 뒀음 (12-28).
  // 한 주에 최대 30% 씩이라 '감액'과 같은 정도의 조치. 문의를 셀 수 없는 페이지로 가는 키워드(untracked)와 업체명 키워드는 그대로
  const soft = !!report && report.mode === "leads";
  const down = (i) => i.verdict === "감액" || (soft && i.verdict === "중단 검토" && !i.untracked && !(client && isBrandKeyword(i.name, client, i)));
  const re = auto && !shop ? /^(nkw|grp)-/ : /^(nkw|grp|nad)-/;     // 쇼핑 상품 입찰가는 실제 계정 확인 전, 자동 운영에서는 뺌
  return items.filter((i) => i && re.test(String(i.id ?? "")) && !isControl(report, i) && (i.verdict === "증액" || down(i)))
    .sort((a, b) => (eff ? (a.verdict !== "증액" ? 0 : 1) - (b.verdict !== "증액" ? 0 : 1) : 0) || (Number(b.cost) || 0) - (Number(a.cost) || 0))   // 이익을 못 재는 계정은 줄이기 먼저 (늘리기는 줄인 만큼만)
    .map((i) => ({ itemId: String(i.id), op: i.verdict === "증액" ? "bid_up" : "bid_down", name: String(i.name || "") }));
}
// 최근 6일 안에 해 봤는데 안 된 후보 (네이버가 거절 · 이미 최저 입찰가 등). 매일 같은 후보가 앞자리를 차지해 뒤의 후보가
// 영영 차례를 못 받던 것을 막으려고, 빼지는 않고 맨 뒤로 보냄 (12-28, 되지 않는 후보가 앞에 몰린 시험에서 발견)
const TRY_FAIL = "ads_try_fail:", TRY_FAIL_DAYS = 6, TRY_FAIL_MAX = 400;
async function tryFails(db, cid) {
  let m = {};
  try { m = JSON.parse((await D.getSetting(db, TRY_FAIL + cid)) || "{}") || {}; } catch {}
  const from = Date.now() - TRY_FAIL_DAYS * DAY, map = new Map(Object.entries(m).filter(([, t]) => Number(t) > from)), fresh = new Set();
  return {
    last: (list, idOf) => [...list.filter((x) => !map.has(idOf(x))), ...list.filter((x) => map.has(idOf(x)))],
    has: (id) => map.has(String(id)),
    ids: () => [...map.keys()],
    add: (id) => fresh.add(String(id)),
    save: async () => {
      if (!fresh.size) return;
      for (const id of fresh) { map.delete(id); map.set(id, Date.now()); }
      await D.setSetting(db, TRY_FAIL + cid, JSON.stringify(Object.fromEntries([...map].slice(-TRY_FAIL_MAX)))).catch(() => {});
    },
  };
}
export async function applyWeek(env, db, client, report, opts = {}) {
  opts = await withCreds(env, client, opts);
  if (!naverAdsReady(env, opts.creds)) return { error: "네이버 광고 API 열쇠가 없습니다." };
  if (!report) return { error: "최신 리포트가 없어 적용할 수 없습니다." };
  report = skipOff(await attachControls(db, client.customer_id, report));
  const all = weeklyPlan(report, { auto: opts.by === "auto", shop: !!(opts.verified && opts.verified.shop), client });
  const plan = opts.holdDown ? all.filter((p) => p.op !== "bid_down") : all;
  const applied = [], skipped = [];
  if (plan.length < all.length) skipped.push({ name: "입찰가 내리기", reason: opts.holdDown });
  let tried = 0, looked = 0;
  // 자동 운영은 줄이기 먼저(아낀 돈으로 올림), 최근에 안 된 것은 맨 뒤
  const fails = opts.by === "auto" ? await tryFails(db, client.customer_id) : null;
  const queue = fails ? fails.last([...plan.filter((p) => p.op === "bid_down"), ...plan.filter((p) => p.op !== "bid_down")], (p) => p.itemId) : plan;
  for (const p of queue) {
    if (await recentlyApplied(db, client.customer_id, p.itemId, opts.by === "auto")) continue;      // 이미 이번 주에 바꿈, 개수에 안 셈
    if (tried >= WEEK_BATCH || looked >= WEEK_BATCH * 3) break;
    looked++;
    const pv = await applyAction(env, db, client, { itemId: p.itemId, op: p.op, preview: true }, report, opts);
    // 미리보기에서 걸러진 것(그룹 입찰가를 막 바꿔 쉬는 쇼핑 상품 등)은 이번 주 개수에 넣지 않음, 그런 상품이 많은 그룹이
    // 하루 한도를 다 써서 키워드가 한 주 내내 조정되지 않던 것. 대신 살펴보는 수는 한도의 3배까지(네이버 호출 수)
    if (!pv || !pv.preview) { if (fails) fails.add(p.itemId); skipped.push({ name: p.name, reason: (pv && pv.error) || "미리보기 실패" }); continue; }
    const g = opts.guard ? opts.guard.check(p.itemId, p.op, pv) : { ok: true, d: 0 };     // 자동 운영만 광고비 한도를 봄
    if (!g.ok) { skipped.push({ name: p.name, reason: g.reason, guard: true }); continue; }      // 한도에 막힌 것은 개수에 안 셈
    tried++;
    const r = await applyAction(env, db, client, { itemId: p.itemId, op: p.op, expected: String(pv.after) }, report, opts);
    if (r && r.ok) { applied.push({ name: p.name, op: p.op, before: pv.before, after: pv.after }); if (opts.guard) opts.guard.commit(g.d); }
    else { if (fails) fails.add(p.itemId); skipped.push({ name: p.name, reason: (r && r.error) || "적용 실패" }); }
  }
  // 쇼핑 상품 입찰가는 실제 계정에서 되는지 확인 전이면 잠겨 있음. 예전엔 운영사가 버튼을 누를 때까지 쇼핑 상품을 하나도 조정하지 않으면서
  // '판정이 난 키워드가 없음'이라고만 적었음 (12-28, 쇼핑 계정 이어 돌리기 시험에서 발견).
  // 손해 상품 하나만 낮춰 보고(광고비가 줄어드는 쪽) 네이버 값을 다시 읽어 맞으면 스스로 풂. 안 되면 6일 뒤 다시
  if (fails && !(opts.verified && opts.verified.shop) && !AUTO_SHOPPING_VERIFIED) {
    const locked = weeklyPlan(report, { auto: true, shop: true, client }).filter((p) => p.itemId.startsWith("nad-"));
    const p = opts.holdDown || locked.some((x) => fails.has(x.itemId)) ? null : locked.find((x) => x.op === "bid_down");
    let why = opts.holdDown || (p ? "" : locked.some((x) => fails.has(x.itemId)) ? "최근에 해 봤지만 안 됨, 6일 뒤 다시" : "낮춰 볼 손해 상품이 아직 없음"), ok = false;
    if (p && !(await recentlyApplied(db, client.customer_id, p.itemId, true))) {
      const pv = await applyAction(env, db, client, { itemId: p.itemId, op: p.op, preview: true }, report, opts);
      const r = pv && pv.preview ? await applyAction(env, db, client, { itemId: p.itemId, op: p.op, expected: String(pv.after) }, report, opts) : pv;
      if (r && r.ok) {
        applied.push({ name: p.name, op: p.op, before: pv.before, after: pv.after });
        if (opts.guard) opts.guard.commit(opts.guard.check(p.itemId, p.op, pv).d);
        ok = !!(await D.getSetting(db, READBACK_OK + "adAttr").catch(() => ""));      // 다시 읽어 맞은 것만
        if (ok) await D.setSetting(db, VERIFIED_KEYS.shop, new Date().toISOString());
        else why = "바꿨지만 네이버 값을 다시 읽지 못해 아직 확인 전";
      } else { fails.add(p.itemId); why = (r && r.error) || "적용 실패"; }
    } else if (p) why = "이번 주에 이미 해 봄";
    if (locked.length && !ok) skipped.push({ name: `쇼핑 상품 ${locked.length}개`, reason: `입찰가 자동 조정이 되는지 확인 전이라 기다림: ${why}` });
  }
  if (fails) await fails.save();
  let remaining = 0;
  for (const p of plan) if (!(await recentlyApplied(db, client.customer_id, p.itemId, opts.by === "auto"))) remaining++;
  // 아무것도 안 바꾼 날, 왜 그런지 (판정이 없어서인지 · 이번 주 이미 다 바꿔서인지), 실행 기록에서 바로 보이게
  const ups = plan.filter((p) => p.op === "bid_up").length, downs = plan.length - ups;
  const idle = !plan.length ? "증액 · 감액 판정이 난 키워드가 없음 (모두 유지 · 판단 보류)"
    : !applied.length && !skipped.length && !remaining ? `판정 난 키워드(올림 ${ups} · 내림 ${downs})를 이번 주에 이미 바꿈, 7일 뒤 다시` : "";
  return { ok: true, applied, skipped, remaining: Math.max(0, remaining - skipped.length + (plan.length < all.length ? 1 : 0)), planned: { up: ups, down: downs }, ...(idle ? { idle } : {}) };
}
// 이 광고그룹 · 캠페인 아래에 실험 대조군 키워드가 있으면 손대지 않는다 (그룹 입찰가 · 예산 · 키워드 추가가 대조군에도 번짐)
function controlUnder(report, { adgroupId = "", campaignId = "" }) {
  const items = Array.isArray(report.items) ? report.items : [];
  const ctl = report._ctl;
  if (ctl && ((adgroupId && ctl.groups.has(String(adgroupId))) || (campaignId && ctl.camps.has(String(campaignId))))) return true;
  return items.some((i) => i && i.experiment === "control" &&
    ((adgroupId && i.adgroupId === adgroupId) || (campaignId && i.campaignId === campaignId)));
}
// 실험 대조군은 세 곳에서 모아 지킨다: ① 리포트 표의 표시 ② 표가 300줄로 잘려도 빠지지 않게 엔진이 따로 보내는 목록
// ③ 실험을 시작할 때 저장한 대조군 (그 뒤 판정이 '중단 검토' 등으로 바뀌어 표시가 사라져도 대조군은 대조군)
export async function attachControls(db, cid, report) {
  if (!report || report._ctl) return report;
  const ids = new Set(), groups = new Set(), camps = new Set();
  const add = (i) => { if (!i) return; if (i.id != null) ids.add(String(i.id)); if (i.adgroupId) groups.add(String(i.adgroupId)); if (i.campaignId) camps.add(String(i.campaignId)); };
  for (const i of Array.isArray(report.items) ? report.items : []) if (i && i.experiment === "control") add(i);
  for (const i of Array.isArray(report.experimentControl) ? report.experimentControl : []) add(i);
  // 실험을 켜 둔 동안은 (측정이 끝나도) 시작 때의 대조군과 그 광고그룹 · 캠페인을 지킴, 실험을 끄면 풀림
  const row = await D.first(db, `SELECT e.snapshot_json FROM ads_experiments e JOIN ads_clients c ON c.customer_id=e.customer_id
    WHERE e.customer_id=? AND c.experiment=1`, String(cid)).catch(() => null);
  if (row) {
    let snap = {};
    try { snap = JSON.parse(row.snapshot_json || "{}") || {}; } catch {}
    for (const [id, v] of Object.entries(snap.control || {})) {
      ids.add(String(id));
      if (v && v.g) groups.add(String(v.g));
      if (v && v.c) camps.add(String(v.c));
    }
  }
  return { ...report, _ctl: { ids, groups, camps } };
}
const isControl = (report, i) => !!i && (i.experiment === "control" || !!(report && report._ctl && report._ctl.ids.has(String(i.id))));
const VERDICT_FOR_OP = { bid_up: ["증액"], bid_down: ["감액", "중단 검토"], off: ["중단 검토", "감액"], budget_down: ["중단 검토", "감액"] };
// ---------- 세팅안 → 네이버에 만들기 (꺼진 상태) ----------
// 리포트의 setupDraft(업종 · 지역으로 짠 광고그룹 · 키워드 · 문구 · 시작 입찰가)를 캠페인 하나로 만든다. 캠페인은 꺼진 채(userLock)
// 만들어져 광고비가 나가지 않고, 네이버 검수 뒤 광고시스템에서 켠다. 중간에 하나라도 거절되면 만든 캠페인을 지워 반쯤 남지 않게 한다.
// 되돌리기 = 캠페인째 지움. 같은 계정은 7일에 한 번만 (같은 세팅안을 두 번 누르지 않게)
export const SETUP_ITEM = "setup:draft";
const SETUP_MAX_KEYWORDS = 300;
const cut = (t, n) => [...String(t || "").replace(/\s+/g, " ").trim()].slice(0, n).join("").trim();
export function setupCopy(g, brief) {
  const b = String((brief && brief.business) || "").trim(), r = String((brief && brief.region) || "").trim();
  return { headline: cut(g.headline, 15) || cut(`${r} ${b}`, 15) || cut(b, 15),
    description: cut(g.description, 45) || cut(`${r ? r + " " : ""}${b}, 홈페이지에서 자세한 안내를 확인하세요.`, 45) };
}
export function checkSetupDraft(sd) {
  if (!sd || !Array.isArray(sd.groups) || !sd.groups.length) return { error: "최신 리포트에 세팅안이 없습니다. 고객 설정에서 세팅안을 요청해 주세요." };
  if (sd.groups.length > 30) return { error: "광고그룹이 너무 많습니다 (30개까지)." };
  let n = 0;
  for (const g of sd.groups) {
    if (!String(g.name || "").trim()) return { error: "이름 없는 광고그룹이 있습니다." };
    for (const k of g.keywords || []) {
      const t = String((k && k.keyword) || "");
      if (!t || t.length > 25) return { error: `키워드 '${t}' 모양이 맞지 않습니다.` };
      n++;
    }
  }
  if (!n || n > SETUP_MAX_KEYWORDS) return { error: `키워드 수가 맞지 않습니다 (1~${SETUP_MAX_KEYWORDS}개).` };
  return { ok: true, keywords: n };
}
const hostOf = (u) => { try { return new URL(String(u)).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
// 이름으로 우리가 만들다 만 캠페인 찾기 (만들기 응답이 끊겨 번호를 모를 때). 꺼진 채인 것만: 켜져 있으면 사람이 쓰는 것
// 돌려주는 값: 번호 · ""(없음) · null(목록을 못 읽음, 모르는 것)
async function findSetupCampaign(env, cid, name, opts) {
  const l = await naverCall(env, cid, "GET", "/ncc/campaigns", opts).catch(() => null);
  if (!l || !l.ok || !Array.isArray(l.data)) return null;
  const hit = l.data.find((c) => c && c.nccCampaignId && String(c.name || "") === String(name) && c.status !== "DELETED" && fieldValue(c, "userLock") === 1);
  return hit ? String(hit.nccCampaignId) : "";
}
async function applySetup(env, db, client, { itemId, preview }, report, opts) {
  if (itemId !== SETUP_ITEM) return { error: "최신 리포트에 없는 세팅안입니다." };
  const sd = report.setupDraft;
  const ok = checkSetupDraft(sd);
  if (ok.error) return ok;
  const cid = client.customer_id;
  const brief = sd.brief || {};
  // 비즈채널(홈페이지): 광고가 연결될 곳. 세팅안의 홈페이지와 같은 주소를 먼저, 없으면 검수 통과한 첫 사이트
  const chs = await listChannels(env, cid, opts);
  if (!chs.ok) return { error: chs.error || "네이버 비즈채널을 읽지 못했습니다." };
  const sites = (Array.isArray(chs.data) ? chs.data : []).filter((c) => c && c.channelTp === "SITE" && c.nccBusinessChannelId);
  const want = hostOf(brief.homepage || brief.url);
  const ch = sites.find((c) => want && hostOf(c.channelKey || c.name) === want) || sites.find((c) => c.inspectStatus === "APPROVED") || sites[0];
  if (!ch) return { error: "네이버에 등록된 홈페이지(비즈채널)가 없습니다. 네이버 광고시스템 → 도구 → 비즈채널 관리에서 홈페이지를 먼저 등록해 주세요." };
  const url = /^https?:\/\//i.test(String(ch.channelKey || "")) ? String(ch.channelKey) : `https://${String(ch.channelKey || ch.name || "").replace(/^\/+/, "")}`;
  const budget = Math.max(0, Math.round((Number(brief.budget) || 0) / 10) * 10);
  const name = cut(`${String(brief.business || "세팅안").trim()} 파워링크 (세팅안 ${new Date().toISOString().slice(0, 10)})`, 30);
  if (preview) return { preview: true, label: `캠페인 '${name}' 을(를) 꺼진 상태로 만들고 광고그룹 ${sd.groups.length}개 · 키워드 ${ok.keywords}개 · 문구를 넣습니다 (연결: ${ch.name || ch.channelKey}${budget ? `, 하루 예산 ${budget.toLocaleString("ko-KR")}원` : ""}). 광고비는 네이버 검수 뒤 광고시스템에서 켜야 나갑니다.`,
    before: "", after: String(ok.keywords) };
  // 기록을 먼저 남기고 만듦. 예전엔 다 만든 뒤에 적어, 도중에 끊기면 기록 없는 캠페인이 남아 되돌릴 수도 없었고
  // 지우기까지 실패해도 '지웠습니다'라고 안내했음 (12-30)
  const ap = { level: "campaign", field: "userLock", objId: "", created: true, beforeValue: "", afterValue: String(ok.keywords), status: "pending" };
  let logId;
  try { logId = await logApplied(db, client, { by: opts && opts.by, itemId, name, level: "campaign", campaign: name, op: "setup_create", stats: { cost: 0, clk: 0, sales: 0, profit: 0 }, report, apply: ap }); } catch {}
  if (!logId) return { error: "조치 기록을 남기지 못해 네이버에 만들지 않았습니다. 잠시 뒤 다시 해 주세요." };
  const save = (x) => D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify(Object.assign(ap, x)), logId).catch(() => {});
  const forget = () => D.run(db, "DELETE FROM ads_actions WHERE id=?", logId).catch(() => {});
  const fail = async (why, id) => {
    const d = id ? await deleteCampaign(env, cid, id, opts).catch(() => null) : null;      // 반쯤 만든 것을 남기지 않음
    if (id === "" || (d && (d.ok || d.status === 404))) {
      await forget();
      return { error: `${why} ${id ? "만들던 캠페인은 지웠습니다. " : ""}네이버 광고시스템에서 직접 만들어 주세요.` };
    }
    await save({ objId: id || "", status: "partial" });
    return { error: `${why} 만들던 캠페인 '${name}' 이(가) 네이버에 꺼진 채 남아 있을 수 있습니다 (광고비는 나가지 않음). 조치 기록의 '되돌리기'를 누르면 지웁니다.` };
  };
  const camp = await createCampaign(env, cid, { name, dailyBudget: budget }, opts);
  const campId = camp.ok && camp.data ? String(camp.data.nccCampaignId || "") : "";
  if (!campId) {      // 네이버가 거절(4xx)했으면 안 만들어진 것, 응답이 끊겼으면 만들어졌을 수 있어 이름으로 찾아봄
    const refused = !camp.ok && Number(camp.status) >= 400 && Number(camp.status) < 500;
    return fail(camp.error || "캠페인을 만들지 못했습니다.", refused ? "" : await findSetupCampaign(env, cid, name, opts));
  }
  await save({ objId: campId });
  let made = 0;
  for (const g of sd.groups) {
    const kws = (g.keywords || []).map((k) => ({ keyword: String(k.keyword), bidAmt: Math.max(BID_FLOOR, Math.round((Number(k.bid) || 0) / 10) * 10) || BID_FLOOR }));
    if (!kws.length) continue;
    const gb = Math.max(BID_FLOOR, Math.round(kws.reduce((t, k) => t + k.bidAmt, 0) / kws.length / 10) * 10);
    const ag = await createAdgroup(env, cid, { campaignId: campId, name: cut(g.name, 30), channelId: ch.nccBusinessChannelId, bidAmt: gb }, opts);
    const agId = ag.ok && ag.data ? String(ag.data.nccAdgroupId || "") : "";
    if (!agId) return fail(`광고그룹 '${g.name}': ${ag.error || "만들지 못했습니다."}`, campId);
    for (let i = 0; i < kws.length; i += 100) {
      const kr = await createKeywords(env, cid, agId, kws.slice(i, i + 100), opts);
      if (!kr.ok) return fail(`'${g.name}' 키워드: ${kr.error}`, campId);
    }
    const ad = await createTextAd(env, cid, agId, { ...setupCopy(g, brief), url }, opts);
    if (!ad.ok) return fail(`'${g.name}' 광고 문구: ${ad.error}`, campId);
    made += kws.length;
  }
  await save({ afterValue: String(made), status: camp.status });
  return { ok: true, campaignId: campId, keywords: made };
}

async function applyCore(env, db, client, { itemId, op, expected, preview }, report, opts) {
  const cid = client.customer_id;

  if (op === "add_keyword") {
    const pk = newKeywordOf(report, itemId);
    if (!pk) return { error: "최신 리포트에 없는 검색어입니다." };
    if (!pk.adgroupId) return { error: "광고그룹 번호가 없어 바로 등록할 수 없습니다. 네이버 광고시스템에서 직접 등록해 주세요.", manual: [pk.term] };
    if (controlUnder(report, { adgroupId: pk.adgroupId })) return { error: CONTROL_MSG };
    if (preview) return { preview: true, label: `'${pk.term}' 을(를) 새 키워드로 등록 (시작 입찰가는 ${Number(pk.bid) > 0 ? `${pk.source === "brand" ? 1 : 3}위 예상 ${Number(pk.bid).toLocaleString("ko-KR")}원과 광고그룹 기본값 중 낮은 쪽` : "광고그룹 기본값"})`, before: "", after: pk.term };
    let bid = 0;
    if (Number(pk.bid) > 0 || Number(client.max_bid) > 0) {
      const g = await getObject(env, cid, "adgroup", pk.adgroupId, opts);
      // 네이버가 잠깐 안 될 때 그룹 기본값(비쌀 수 있음)으로 넣지 않고 다음 날로 미룸 (12-28)
      if (!g.ok && !(Number(g.status) > 0 && Number(g.status) < 500)) return { error: `${g.error} 시작 입찰가를 정하지 못해 다음에 등록합니다.` };
      if (g.ok && g.data) bid = newKeywordBid(pk.bid, g.data.bidAmt, client.max_bid);
    }
    // estDaily: 광고비 한도의 '이번 주에 이미 늘린 몫'을 다음 실행도 같은 값으로 셈
    return createLogged(db, client, { by: opts && opts.by, itemId, name: pk.term, level: "keyword", campaign: pk.campaign, op, stats: { cost: pk.cost, clk: pk.clk, sales: 0, profit: 0 }, report,
      apply: { level: "keyword", field: "userLock", objId: "", adgroupId: pk.adgroupId, created: true, beforeValue: "", afterValue: pk.term,
        ...(bid ? { startBid: bid } : {}), estDaily: Math.round(newKeywordDaily(report, itemId)) } },
      () => createKeyword(env, cid, pk.adgroupId, pk.term, opts, bid), (x) => x.nccKeywordId, [pk.term]);
  }
  if (op === "setup_create") return applySetup(env, db, client, { itemId, preview }, report, opts);
  if (op === "add_ad") {
    // itemId = copy:{광고 ID}|{제안 번호}, 리포트의 '광고 문구 제안'(AI) 중 하나를 같은 광고그룹에 새 문구로 추가해 기존 문구와 겨룬다
    const m = /^copy:(nad-[^|]+)\|(\d)$/.exec(String(itemId));
    const ac = m && (Array.isArray(report.adCopy) ? report.adCopy : []).find((x) => x && x.adId === m[1]);
    const sg = ac && Array.isArray(ac.suggestions) ? ac.suggestions[Number(m[2])] : null;
    if (!sg || !sg.headline || !sg.description) return { error: "최신 리포트에 없는 문구 제안입니다." };
    if (ac.adgroupId && controlUnder(report, { adgroupId: ac.adgroupId })) return { error: CONTROL_MSG };
    if (preview) return { preview: true, label: `새 문구 추가: '${sg.headline}' / '${sg.description}' (기존 문구와 클릭률을 겨룸)`, before: "", after: sg.headline };
    const got = await getObject(env, cid, "ad", m[1], opts);
    if (!got.ok || !got.data) return { error: got.error || "기존 광고를 읽지 못했습니다.", manual: [`${sg.headline} / ${sg.description}`] };
    if (ac.adgroupId && got.data.nccAdgroupId && got.data.nccAdgroupId !== ac.adgroupId) return { error: "광고그룹이 리포트와 다릅니다. 새 리포트 뒤 다시 해 주세요." };
    const others = ac.suggestions.filter((x) => x && x !== sg);
    const made = adLikeBody(got.data, sg.headline, sg.description, others), had = new Set((Array.isArray(got.data.assets) ? got.data.assets : []).map((x) => String((x && x.assetData && x.assetData.text) || "").trim()));
    // 넣을 것이 없으면(이미 있는 제목 등) 여기서 끝. 예전엔 보내지도 않은 것을 '응답 끊김'으로 적어, 없는 문구가 그 그룹 자리를 4주 차지했음 (12-30)
    if (made.error) return { error: made.error, manual: [`${sg.headline} / ${sg.description}`] };
    const fresh = ((made.body && made.body.assets) || []).filter((x) => x.linkType === "HEADLINE" && !had.has(x.assetData.text)).map((x) => x.assetData.text);
    return createLogged(db, client, { by: opts && opts.by, itemId, name: sg.headline, level: "ad", campaign: ac.campaign, op, stats: { cost: 0, clk: 0, sales: 0, profit: 0 }, report,
      apply: { level: "ad", field: "userLock", objId: "", adgroupId: got.data.nccAdgroupId, created: true, beforeValue: "", afterValue: sg.headline, ...(fresh.length ? { fresh } : {}) } },
      () => createAdLike(env, cid, got.data, sg.headline, sg.description, opts, others), (x) => x.nccAdId, [`${sg.headline} / ${sg.description}`]);
  }
  if (op === "add_ext") {
    // itemId = ext:{광고그룹 ID}|{종류}|{몇 번째}, 리포트의 'AI 확장소재 초안'을 그 광고그룹에 단다 (종류가 없으면 홍보문구 · 같은 종류가 이미 있으면 하지 않음)
    const m = /^ext:(grp-[A-Za-z0-9-]{1,60})(?:\|(|HEADLINE|DESCRIPTION_EXTRA)(?:\|(\d))?)?$/.exec(String(itemId));
    const kind = (m && m[2]) || "", spec = EXT_KINDS[kind];
    const ei = m && (Array.isArray(report.extensionIdeas) ? report.extensionIdeas : []).find((x) => x && x.adgroupId === m[1]);
    const promo = ei && Array.isArray(ei[spec.field]) ? ei[spec.field].map((t) => String(t || "").trim()).slice(Number(m[3]) || 0).filter((t) => t && t.length <= spec.max) : [];
    if (!ei || !promo.length) return { error: "최신 리포트에 없는 확장소재 초안입니다." };
    if (controlUnder(report, { adgroupId: m[1] })) return { error: CONTROL_MSG };
    const manual = [`${ei.adgroup}: ${promo.join(" / ")}`];
    const have = await listExtensions(env, cid, m[1], opts);
    if (have.ok && have.data != null && !Array.isArray(have.data)) return { error: "광고그룹의 확장소재를 읽지 못했습니다.", manual };      // 못 읽은 것을 '없음'으로 보고 또 달지 않게
    if (!have.ok) return { error: have.error || "광고그룹의 확장소재를 읽지 못했습니다.", manual };
    if ((Array.isArray(have.data) ? have.data : []).some((x) => hasExtKind(x, kind) && x.status !== "DELETED" && !isRejected(x)))   // 반려된 것은 나가지 않으니 '있음'이 아님
      return { error: `이 광고그룹에는 이미 ${spec.label}${kind ? "이" : "가"} 있습니다.`, manual };
    const grp = await getObject(env, cid, "adgroup", m[1], opts);
    if (!grp.ok || !grp.data) return { error: grp.error || "광고그룹을 읽지 못했습니다.", manual };
    const pb = extBody(cid, grp.data, kind, promo);
    if (pb.error) return { error: pb.error, manual };
    const x = pb.body.adExtension, first = x.headline || x.description || x.basicText, second = x.additionalText || "";
    if (preview) return { preview: true, label: `'${ei.adgroup}' 에 ${spec.label} '${first}'${second ? ` · '${second}'` : ""} 등록 (네이버 검수 뒤 노출)`, before: "", after: first };
    return createLogged(db, client, { by: opts && opts.by, itemId, name: `${spec.label}: ${first}`, level: "extension", campaign: "", op, stats: { cost: 0, clk: 0, sales: 0, profit: 0 }, report,
      apply: { level: "extension", field: "userLock", objId: "", adgroupId: m[1], extKind: kind, created: true, beforeValue: "", afterValue: first } },
      () => createExtension(env, cid, pb.body, opts), (x) => x.nccAdExtensionId, manual);
  }
  if (op === "device_weight") {
    // itemId = dev:{광고그룹}|{PC|MOBILE}|{비율%}, 리포트 실행 계획표(plan)에 '적용' 대상으로 실린 것만
    const m = /^dev:(grp-[A-Za-z0-9-]+)\|(PC|MOBILE)\|(\d{2,3})$/.exec(String(itemId));
    const inPlan = m && (Array.isArray(report.plan) ? report.plan : []).some((x) => x && Array.isArray(x.apply) && x.apply.some((a) => a && a.op === op && a.id === itemId));
    if (!m || !inPlan) return { error: "최신 리포트에 없는 가중치 제안입니다." };
    const [, gid, dev, pctS] = m, pct = Number(pctS), key = WEIGHT_FIELD[dev];
    if (!(pct >= 50 && pct < 100)) return { error: "가중치는 낮추는 쪽(50~99%)만 바로 적용합니다." };
    if (controlUnder(report, { adgroupId: gid })) return { error: CONTROL_MSG };
    const got = await getObject(env, cid, "adgroup", gid, opts);
    if (!got.ok || !got.data) return { error: got.error || "네이버에서 광고그룹을 읽지 못했습니다." };
    const obj = got.data;
    const base = weightItem(itemId);
    if (await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND item_id=? AND applied=1 AND undone_at='' AND done_at > ?",
      cid, base, new Date(Date.now() - WEIGHT_REST_DAYS * DAY).toISOString()))
      return { error: `이 광고그룹의 ${dev === "PC" ? "PC" : "모바일"} 가중치는 ${WEIGHT_REST_DAYS}일 안에 이미 낮췄습니다. 효과가 쌓인 뒤 새 리포트로 다시 판단합니다.` };
    // 비율은 '목표 가중치', 지금 값에 곱하지 않는다 (같은 제안을 다시 눌러 70 → 49 → … 로 계속 내려가지 않게)
    const live = obj[key] === undefined ? 100 : fieldValue(obj, "networkBidWeight", key);
    if (!(live > 0)) return { error: UNREAD };
    const lo = Math.ceil((live * (1 - MAX_CHANGE)) / 10) * 10;
    const after = Math.max(WEIGHT_MIN, lo, pct);
    if (after >= live) return { error: `이미 목표(${pct}%) 이하입니다, 지금 ${live}%.` };
    const name = `${obj.name || gid} · ${dev === "PC" ? "PC" : "모바일"} 가중치`;
    const label = `'${obj.name || gid}' ${dev === "PC" ? "PC" : "모바일"} 입찰 가중치 ${live}% → ${after}%`;
    if (preview) return { preview: true, label, before: live, after };
    if (String(expected ?? "") !== String(after)) return { error: "그 사이 네이버의 지금 값이 바뀌었습니다. 다시 눌러 확인해 주세요." };
    const r = await applyLogged(db, client, { by: opts && opts.by, itemId: base, name, level: "adgroup", campaign: "", op, stats: { cost: 0, clk: 0, sales: 0, profit: 0 }, report,
      apply: { level: "adgroup", field: "networkBidWeight", weightKey: key, objId: gid, beforeValue: live, afterValue: after } },
      () => putObject(env, cid, "adgroup", { ...obj, [key]: after }, "networkBidWeight", opts),
      async () => { const g = await getObject(env, cid, "adgroup", gid, opts); return g.ok ? fieldValue(g.data, "networkBidWeight", key) : undefined; });
    if (!r.ok) return { error: `${r.error} 네이버 광고시스템 → 광고그룹 → 기본 설정의 입찰 가중치에서 직접 바꿔 주세요.` };
    return { ok: true, label };
  }
  if (op === "negative") {
    const nk = (Array.isArray(report.negativeKeywords) ? report.negativeKeywords : []).find((x) => x && `neg:${x.adgroupId || ""}|${x.term}` === String(itemId));
    if (!nk) return { error: "최신 리포트에 없는 제외 키워드 후보입니다." };
    if (!nk.adgroupId) return { error: "광고그룹 번호가 없어 바로 등록할 수 없습니다. 네이버 광고시스템에서 직접 등록해 주세요.", manual: [nk.term] };
    if (controlUnder(report, { adgroupId: nk.adgroupId })) return { error: CONTROL_MSG };
    if (preview) return { preview: true, label: `'${nk.term}' 을(를) 제외 키워드로 등록`, before: "", after: nk.term };
    // 기록부터 남기고 등록 (createLogged 와 같은 이유)
    const apply = { level: "negative", adgroupId: nk.adgroupId, field: "restricted", beforeValue: "", afterValue: nk.term, restrictedId: "" };
    let id;
    try {
      id = await logApplied(db, client, { by: opts && opts.by, itemId, name: nk.term, level: "negative", campaign: nk.campaign, op, stats: { cost: nk.cost, clk: nk.clk, sales: 0, profit: -(Number(nk.cost) || 0) },
        report, apply: { ...apply, status: "pending" } });
    } catch { return { error: "조치 기록을 남기지 못해 네이버에 등록하지 않았습니다. 잠시 뒤 다시 해 주세요." }; }
    const r = await addRestrictedKeyword(env, cid, nk.adgroupId, nk.term, opts);
    let rid = restrictIdOf(Array.isArray(r.data) ? r.data[0] : r.data);
    // 답을 못 받았거나 번호가 없으면 목록에서 정말 들어갔는지 봄. 예전엔 들어갔는데도 실패로 적어 다음에 또 등록하고, 되돌릴 기록도 없었음 (12-30)
    let lost = false;
    if (noAnswer(r) || (r.ok && !rid)) {
      const l = await listRestrictedKeywords(env, cid, nk.adgroupId, opts).catch(() => null);
      const hit = l && l.ok && Array.isArray(l.data) && l.data.find((x) => x && squash(x.keyword) === squash(nk.term));
      if (hit) { rid = restrictIdOf(hit); r.ok = true; r.status = r.status || 200; }
      else lost = !r.ok && !!opts && opts.by === "auto" && !(l && l.ok && Array.isArray(l.data) && l.data.length);      // 목록도 못 읽음, 다음 실행이 다시 봄
    }
    if (!r.ok && !lost) {
      await D.run(db, "DELETE FROM ads_actions WHERE id=?", id).catch(() => {});
      return { error: `${r.error} 네이버 광고시스템에서 직접 등록해 주세요.`, manual: [nk.term] };
    }
    await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...apply, restrictedId: rid, status: lost ? "uncertain" : r.status }), id).catch(() => {});
    if (lost) return { uncertain: true, error: `${r.error} ${LOST_NOTE}` };
    return { ok: true };
  }

  const item = findItem("naver", report, null, itemId);
  if (!item) return { error: "최신 리포트에 없는 항목입니다." };
  if (isControl(report, item)) return { error: CONTROL_MSG };
  const level = levelOf(itemId);
  if (level === "adgroup" && controlUnder(report, { adgroupId: itemId })) return { error: CONTROL_MSG };
  if (level === "campaign" && controlUnder(report, { campaignId: itemId })) return { error: CONTROL_MSG };
  // 진 문구 끄기도 같은 광고그룹에 대조군 키워드가 있으면 하지 않는다 (문구가 바뀌면 대조군 비교가 오염됨)
  if (level === "ad" && item.adgroupId && controlUnder(report, { adgroupId: item.adgroupId })) return { error: CONTROL_MSG };
  // 화면에서 버튼을 숨기는 것만으로 두지 않고 서버도 판정을 확인 (손해 중인 키워드의 입찰가를 올리는 등 방지)
  const abLoser = level === "ad" && op === "off" && Array.isArray(report.adTests) && report.adTests.some((t) => t && t.loserAdId === itemId);
  if (VERDICT_FOR_OP[op] && !abLoser && !VERDICT_FOR_OP[op].includes(item.verdict))
    return { error: `판단이 '${item.verdict || "없음"}' 인 항목에는 '${APPLY_OPS[op]}' 을(를) 하지 않습니다.` };
  if (!level) return { error: "이 항목은 바로 적용할 수 없습니다. 네이버 광고시스템에서 직접 바꿔 주세요." };
  // 쇼핑 상품 광고(adAttr.bidAmt)는 입찰가도, 쇼핑 광고주는 광고비 대부분이 상품이라 끄기만으론 관리가 안 됨. 문구 광고는 끄기만
  if (level === "ad" && !["off", "bid_up", "bid_down"].includes(op)) return { error: "광고(문구 · 쇼핑 상품)는 끄기 · 입찰가만 바로 적용할 수 있습니다." };
  if (level === "campaign" && op !== "budget_up" && op !== "budget_down") return { error: "캠페인은 하루 예산 올리기 · 줄이기만 바로 적용할 수 있습니다." };
  if ((op === "budget_up" || op === "budget_down") && level !== "campaign") return { error: "하루 예산은 캠페인에만 있습니다." };
  if (op === "budget_up" && !["증액", "유지"].includes(item.verdict)) return { error: "판단이 '증액' · '유지' 인 캠페인만 예산을 올립니다. 손해 중인 캠페인에 예산을 더 쓰지 않습니다." };
  const got = await getObject(env, cid, level, itemId, opts);
  if (!got.ok || !got.data) return { error: got.error || "네이버에서 지금 값을 읽지 못했습니다." };
  const obj = got.data;
  let field, beforeValue, afterValue, note = "", label, modified;
  if (op === "budget_up") {
    const live = Number(obj.dailyBudget) || 0;
    if (!(live > 0)) return { error: "이 캠페인은 하루 예산 제한이 없습니다(또는 읽지 못했습니다). 광고시스템에서 직접 확인해 주세요." };
    const step = clampNum((report.settings || {}).step, 0.05, MAX_CHANGE, 0.2);
    afterValue = Math.min(Math.floor((live * (1 + MAX_CHANGE)) / 10) * 10, opts && opts.amount > 0 ? round10(live + Number(opts.amount)) : round10(live * (1 + step)));
    if (afterValue <= live) return { error: "올릴 만큼의 차이가 없습니다." };
    field = "budget"; beforeValue = live;
    modified = { ...obj, dailyBudget: afterValue };
    label = `'${item.name}' 하루 예산 ${live.toLocaleString("ko-KR")}원 → ${afterValue.toLocaleString("ko-KR")}원`;
  } else if (op === "budget_down") {
    // 손해 나는데 예산에 늘 걸리는 캠페인, 입찰가를 낮춰도 예산만큼은 다 쓰므로 예산도 함께 줄임 (한 번에 최대 step · 30%)
    const live = Number(obj.dailyBudget) || 0;
    if (!(live > 0)) return { error: "이 캠페인은 하루 예산 제한이 없습니다(또는 읽지 못했습니다). 광고시스템에서 직접 확인해 주세요." };
    const step = clampNum((report.settings || {}).step, 0.05, MAX_CHANGE, 0.2);
    afterValue = Math.max(Math.ceil((live * (1 - MAX_CHANGE)) / 10) * 10, opts && opts.amount > 0 ? round10(live - Number(opts.amount)) : round10(live * (1 - step)), 1000);
    if (afterValue >= live) return { error: "줄일 만큼의 차이가 없습니다." };
    field = "budget"; beforeValue = live;
    modified = { ...obj, dailyBudget: afterValue };
    label = `'${item.name}' 하루 예산 ${live.toLocaleString("ko-KR")}원 → ${afterValue.toLocaleString("ko-KR")}원 (손해 캠페인)`;
  } else if (op === "off") {
    const lock = flagOf(obj.userLock);
    if (lock === undefined) return { error: UNREAD };
    if (lock) return { error: "네이버에서 이미 꺼져 있습니다." };
    // 진 문구를 끄기 전에, 같은 광고그룹에 지금 나가는 다른 문구가 있는지 네이버에서 확인. 이긴 문구를 그 사이 사람이 껐거나
    // 검수에서 막혔으면, 끄는 순간 그 광고그룹 광고가 통째로 멈춤 (12-28)
    if (abLoser) {
      const l = await listInGroup(env, cid, "ad", obj.nccAdgroupId || item.adgroupId, opts).catch(() => null);
      if (l && l.ok && Array.isArray(l.data)) {
        if (!l.data.some((x) => x && x.nccAdId !== itemId && flagOf(x.userLock) === 0 && x.status !== "DELETED" && !isRejected(x)))
          return { error: "이 광고그룹에서 지금 나가는 문구가 이것뿐이라 끄지 않습니다 (끄면 광고가 멈춤)." };
      } else if (opts && opts.by === "auto") return { error: "같은 광고그룹의 다른 문구가 켜져 있는지 확인하지 못해 오늘은 끄지 않습니다." };
    }
    field = "userLock"; beforeValue = 0; afterValue = 1;
    modified = { ...obj, userLock: 1 };
    label = `'${item.name}' 광고 끄기`;
  } else {
    // 쇼핑 상품 광고는 입찰가가 adAttr 안에 있음 (⚠️ 실제 계정으로 확인 전, 거절되면 직접 바꾸는 길을 안내)
    const aa = level === "ad" ? obj.adAttr : null;
    if (level === "ad" && !(aa && typeof aa === "object" && ("bidAmt" in aa || "useGroupBidAmt" in aa)))
      return { error: "입찰가가 따로 없는 광고(문구 광고)입니다. 끄기만 할 수 있습니다." };
    let live = Number(level === "ad" ? aa.bidAmt : obj.bidAmt) || 0;
    // 그룹 입찰가를 따르는지 모르면 쉼: 따르는 키워드의 제 입찰가는 안 쓰는 옛 값(70원)일 수 있어, 그것을 기준으로 바꾸면 광고가 거의 멈춤
    const follow = level === "keyword" ? flagOf(obj.useGroupBidAmt) : level === "ad" ? flagOf(aa.useGroupBidAmt) : 0;
    if (follow === undefined) return { error: UNREAD };
    const groupBid = follow === 1;
    if (groupBid) {
      // 광고그룹 입찰가를 최근 7일 안에 바꿨으면 그 그룹 입찰가를 따르는 키워드는 쉼, 같은 날 그룹 +30% 뒤 키워드가 다시 +30%
      // (실제 +69%)가 되거나, 되돌릴 때 이미 바뀐 그룹 값에 다시 묶이는 일을 막음
      if (await recentlyApplied(db, cid, obj.nccAdgroupId)) return { error: "이 키워드가 따르는 광고그룹 입찰가를 최근 7일 안에 바꿔 이번에는 쉽니다." };
      const g = await getObject(env, cid, "adgroup", obj.nccAdgroupId, opts);
      if (!g.ok || !g.data) return { error: g.error || "광고그룹 입찰가를 읽지 못했습니다." };
      live = Number(g.data.bidAmt) || 0;
    }
    const step = clampNum((report.settings || {}).step, 0.05, MAX_CHANGE, 0.2);
    const p = proposeBid(live, { dir: op === "bid_up" ? 1 : -1, step, suggested: Number(item.suggestedBid) || 0, maxBid: Number(client.max_bid) || 0 });
    if (p.error) return { error: p.error };
    field = level === "ad" ? "adAttr" : "bidAmt"; beforeValue = live; afterValue = p.after; note = p.note;
    modified = level === "keyword" ? { ...obj, bidAmt: p.after, useGroupBidAmt: 0 }
      : level === "ad" ? { ...obj, adAttr: { ...aa, bidAmt: p.after, useGroupBidAmt: false } } : { ...obj, bidAmt: p.after };
    label = `'${item.name}' 입찰가 ${live.toLocaleString("ko-KR")}원 → ${p.after.toLocaleString("ko-KR")}원${groupBid ? (level === "ad" ? " (그룹 입찰가 대신 이 상품만)" : " (그룹 입찰가 대신 이 키워드만)") : ""}`;
  }
  if (opts && opts.by === "auto" && field && await readbackBlocked(db, field, cid))
    return { error: "최근 네이버가 '바꿨다'고 답했는데 실제 값이 그대로였던 종류라, 운영사 확인 전까지 자동으로 바꾸지 않습니다 (7일)." };
  if (preview) return { preview: true, label, before: beforeValue, after: afterValue, note };
  if (String(expected ?? "") !== String(afterValue)) return { error: "그 사이 네이버의 지금 값이 바뀌었습니다. 다시 눌러 확인해 주세요." };
  const r = await applyLogged(db, client, { by: opts && opts.by, itemId, name: item.name, level, campaign: item.campaign, op, stats: item, report,
    apply: { level, field, objId: itemId, groupBid: level === "keyword" ? flagOf(obj.useGroupBidAmt) === 1
      : level === "ad" && field === "adAttr" ? !!(obj.adAttr && flagOf(obj.adAttr.useGroupBidAmt) === 1) : false,
      beforeValue, afterValue, ...(opts && opts.tag ? { tag: String(opts.tag).slice(0, 20) } : {}), ...(opts && opts.pair ? { pair: opts.pair } : {}) } }, () => putObject(env, cid, level, modified, field, opts),
    async () => { const g = await getObject(env, cid, level, itemId, opts); return g.ok ? fieldValue(g.data, field) : undefined; });
  if (r.mismatch) return { error: r.error, mismatch: true };
  // 광고 끄기 · 캠페인 예산은 공식 예제로 확인하지 못한 호출이라, 거절되면 직접 바꾸는 길을 함께 안내한다
  if (!r.ok) return { error: level === "campaign" ? `${r.error} 네이버 광고시스템 → 캠페인 → 하루 예산에서 직접 변경해 주세요.`
    : level === "ad" ? `${r.error} 네이버 광고시스템에서 그 ${op === "off" ? "광고를 직접 꺼" : "상품 입찰가를 직접 바꿔"} 주세요.` : r.error };
  return { ok: true, label, note };
}
async function logApplied(db, client, { by, itemId, name, level, campaign, op, stats, report, apply }) {
  const p = report.period || {};
  const days = Number(p.days) > 0 ? Number(p.days) : 14;
  const before = statsOf(stats, { since: p.since || "", until: p.until || "", days });
  const row = await D.first(db, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, level, campaign, action, memo, done_at, before_json, by_who, op, applied, apply_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?) RETURNING id`, client.customer_id, "naver", cap(String(itemId), 300), cap(String(name || ""), 200), level, cap(String(campaign || ""), 200),
    op === "negative" ? "기타" : APPLY_OPS[op], op === "negative" ? cap(`제외 키워드 등록: ${name}`, 300) : "네이버에 바로 적용", new Date().toISOString(),
    JSON.stringify(before), by === "auto" ? "auto" : "operator", op, JSON.stringify(apply));
  return row && row.id;
}
// 네이버를 바꾸기 '전에' 기록을 먼저 남긴다, 바꾼 뒤 기록이 실패하면 7일 잠금 · 광고비 한도가 그 변경을 못 봐
// 같은 날 다음 실행이 또 30% 올리는 일이 생김(하루 최대 6번 → 4.8배). 네이버가 거절하면 그 기록을 지운다.
// 네이버가 '바꿨다'고 답해도 실제 값이 그대로인 경우를 잡으려고, 바꾼 뒤 한 번 다시 읽어 확인한다 (업체마다 자기 열쇠라 호출 한도는 업체별).
// 다르면: 그 조치를 '확인 안 됨'으로 남기고, 같은 종류(예산 · 입찰가 …)의 자동 조치를 7일 쉼 + 운영사가 보도록 기록.
// 처음으로 맞게 확인되면 그 종류를 '확인됨'으로 표시 (예산 옮기기처럼 공식 예제로 확인 못 한 호출은 확인 전엔 하루 1건만)
export const READBACK_OK = "ads_readback_ok_", READBACK_BAD = "ads_readback_bad_";
export let READBACK_RETRY_MS = 1500;
export function setReadbackRetryMs(ms) { READBACK_RETRY_MS = ms; }   // 시험용
// 네이버가 준 켜짐 · 꺼짐 칸: 1 · 0, 빈칸이나 이상한 글자면 undefined('못 읽음'). 칸이 아예 없으면 꺼짐(0)으로 봄 (안 쓰는 종류는 칸을 안 줌)
const UNREAD = "네이버가 지금 값을 비워 보냈습니다. 바꾸지 않았습니다. 잠시 뒤 다시 해 주세요.";
const flagOf = (v) => (v === true || v === 1 || v === "true" ? 1 : v === false || v === 0 || v === "false" || v === undefined ? 0 : undefined);
// 예전엔 빈칸 · 빈 목록을 0원으로, 이상한 글자를 '켜져 있음'으로 읽어, 아무도 안 바꿨는데 '사람이 바꿨다'고 적고
// 그 키워드 · 예산을 28일 동안 손대지 않았음 (2027-01-02, 답에서 한 칸만 비운 12주 이어 돌리기에서 발견)
export function fieldValue(obj, field, weightKey) {
  if (!obj) return undefined;
  if (field === "userLock") return flagOf(obj.userLock);
  const v = field === "budget" ? obj.dailyBudget : field === "networkBidWeight" ? obj[weightKey] : field === "adAttr" ? obj.adAttr && obj.adAttr.bidAmt : obj.bidAmt;
  return (typeof v === "number" || (typeof v === "string" && v.trim())) && Number.isFinite(Number(v)) ? Number(v) : undefined;      // 값이 빠진 답은 '못 읽음' (예전엔 NaN 이라 '다른 곳에서 바꿈'으로 보였음)
}
// 응답을 못 받았거나(0) 네이버 서버 오류(5xx): 실제로는 됐을 수도, 안 됐을 수도 있음
const noAnswer = (r) => !r.ok && !(Number(r.status) > 0 && Number(r.status) < 500);
// 새로 만든 것의 번호를 못 받음 (응답 끊김, 또는 '됐다'면서 빈 답). 번호가 없으면 나중에 끌 수 없으니 '모름'으로 적어 다음 실행이 네이버에서 찾음.
// 예전엔 빈 답을 성공으로 적어, 안 팔리는 시험 키워드가 번호 없이 남아 영영 못 껐음 (12-30, 답이 비는 8주 이어 돌리기 시험에서 발견)
const madeUnknown = (opts, r, id) => !!opts && opts.by === "auto" && (noAnswer(r) || (r.ok && !id));
// 새로 만들기 전에 기록부터 남기고(applyLogged 와 같은 이유), 만든 뒤 번호를 채움. 예전엔 만든 다음에 적어, 그 사이 프로그램이 멈추거나
// 기록이 실패하면 광고만 남고 아무도 몰랐고, 홍보문구는 답이 끊기면 아예 기록하지 않았음 (12-30). 남은 pending 은 다음 실행의 settleUncertain 이 확정
async function createLogged(db, client, logArgs, doPost, idOf, manual) {
  let id;
  try { id = await logApplied(db, client, { ...logArgs, apply: { ...logArgs.apply, status: "pending" } }); }
  catch { return { error: "조치 기록을 남기지 못해 네이버에 등록하지 않았습니다. 잠시 뒤 다시 해 주세요." }; }
  const r = await doPost(), first = Array.isArray(r.data) ? r.data[0] : r.data, objId = String((r.ok && first && idOf(first)) || "");
  const lost = madeUnknown(logArgs, r, objId);
  if (!r.ok && !lost) {
    await D.run(db, "DELETE FROM ads_actions WHERE id=?", id).catch(() => {});
    return { error: `${r.error} 네이버 광고시스템에서 직접 등록해 주세요.`, manual };
  }
  await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...logArgs.apply, objId, status: lost ? "uncertain" : r.status }), id).catch(() => {});
  return lost ? { uncertain: true, error: `${r.error || NO_NUMBER} ${LOST_NOTE}` } : { ok: true };
}
const NO_NUMBER = "네이버가 등록 번호를 알려 주지 않았습니다.";
const restrictIdOf = (x) => String((x && (x.nccRestrictedKeywordId || x.nccRestrictKeywordId || x.restrictKeywordId || x.id)) || "");
const squash = (x) => String(x || "").replace(/\s+/g, "");
const LOST_NOTE = "(등록됐을 수 있어 다음 실행이 네이버에서 확인합니다)";
// 매일 아침 가장 먼저: '됐는지 모름'으로 남은 자동 조치를 네이버의 지금 값으로 확정. 됐으면 보통 기록으로, 안 됐으면 기록을 지움.
// 예전엔 (1) 등록은 됐는데 응답만 끊긴 새 키워드가 기록에 없어 안 팔려도 끝없이 돈을 썼고 (2) 거절된 '내리기'가 줄인 돈으로 셈돼
// 총 광고비가 조금씩 늘었음 (12-28, 네이버가 가끔 오류 나는 12주 이어 돌리기 시험에서 발견)
export async function settleUncertain(env, db, client, opts = {}) {
  const rows = await D.all(db, `SELECT id, item_id, op, apply_json, done_at FROM ads_actions WHERE customer_id=? AND by_who='auto' AND applied=1 AND undone_at=''
    AND (apply_json LIKE '%"status":"uncertain"%' OR (apply_json LIKE '%"status":"pending"%' AND done_at < ?)
      OR (apply_json LIKE '%"created":true%' AND apply_json LIKE '%"objId":""%' AND apply_json NOT LIKE '%"status":"pending"%')) AND done_at > ? ORDER BY id LIMIT 30`,
    client.customer_id, new Date(Date.now() - 3600000).toISOString(), new Date(Date.now() - 60 * DAY).toISOString()).catch(() => []);
  const out = { yes: 0, no: 0 };
  const settle = async (id, ap) => {      // ap 가 없으면 안 된 것
    if (ap) await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...ap, status: "settled" }), id);
    else await D.run(db, "DELETE FROM ads_actions WHERE id=?", id);
    out[ap ? "yes" : "no"]++;
  };
  for (const a of rows) {
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch { continue; }
    if (a.op === "negative") {
      const l = await listRestrictedKeywords(env, client.customer_id, String(ap.adgroupId || ""), opts).catch(() => null);
      if (!l || !l.ok || !Array.isArray(l.data)) continue;
      const hit = l.data.find((x) => x && squash(x.keyword) === squash(ap.afterValue));
      if (hit) await settle(a.id, { ...ap, restrictedId: restrictIdOf(hit) });
      else if (l.data.some((x) => x && x.keyword) || Date.now() - Date.parse(a.done_at) > 3 * DAY) await settle(a.id, null);      // 빈 목록은 못 읽은 것일 수 있어 사흘 더 봄
      continue;
    }
    if (a.op === "del_ad") {      // 지우기 응답이 끊긴 것: 남아 있으면 기록을 지워 다시 지울 수 있게 (예전엔 그 자리가 영영 안 비었음, 12-30)
      const got = await getObject(env, client.customer_id, "ad", ap.objId, opts).catch(() => null);
      if (got && (got.status === 404 || (got.ok && got.data.status === "DELETED"))) await settle(a.id, ap);
      else if (got && got.ok) await settle(a.id, null);
      continue;
    }
    if (a.op === "add_ext") {
      if (ap.objId) continue;
      const l = await listExtensions(env, client.customer_id, ap.adgroupId, opts).catch(() => null);
      if (!l || !l.ok || !Array.isArray(l.data)) continue;
      const rows = l.data.filter((x) => x && x.nccAdExtensionId && x.status !== "DELETED");
      const hit = rows.find((x) => !(Date.parse(x.regTm || "") < Date.parse(a.done_at) - 10 * 60000) && Object.values(x.adExtension || {}).some((t) => typeof t === "string" && squash(t) === squash(ap.afterValue)));
      if (hit) await settle(a.id, { ...ap, objId: String(hit.nccAdExtensionId) });
      else if (rows.length || Date.now() - Date.parse(a.done_at) > 3 * DAY) await settle(a.id, null);      // 빈 목록은 못 읽은 것일 수 있어 사흘 더 봄
      continue;
    }
    if (ap.created) {
      if (!["add_keyword", "add_ad"].includes(a.op) || ap.objId) continue;
      const l = await listInGroup(env, client.customer_id, ap.level === "ad" ? "ad" : "keyword", ap.adgroupId, opts).catch(() => null);
      // 오늘도 못 읽으면 내일 다시. 빈 목록도 못 읽은 것으로 봄 (시험하는 광고그룹에는 원래 키워드 · 문구가 있음)
      if (!l || !l.ok || !Array.isArray(l.data) || !l.data.some((x) => x && typeof x === "object" && Object.keys(x).length)) continue;
      // 우리가 등록하기 전부터 있던 것(사람이 만든 것)을 우리 것으로 적지 않음
      const ours = (x) => !(Date.parse((x && x.regTm) || "") < Date.parse(a.done_at) - 10 * 60000);
      const norm = (x) => String(x || "").replace(/\s+/g, "").toLowerCase(), want = norm(ap.afterValue);
      const hit = ap.level === "ad" ? l.data.find((x) => x && ours(x) && norm(JSON.stringify([x.ad, x.assets])).includes(want)) : l.data.find((x) => x && ours(x) && norm(x.keyword) === want);
      const objId = hit && String((ap.level === "ad" ? hit.nccAdId : hit.nccKeywordId) || "");
      await settle(a.id, objId ? { ...ap, objId } : null);
      continue;
    }
    if (!ap.level || !ap.field || ap.afterValue == null) continue;
    const got = await getObject(env, client.customer_id, ap.level, ap.field === "networkBidWeight" ? ap.objId : a.item_id, opts).catch(() => null);
    if (!got || !got.ok || !got.data) continue;
    const now = fieldValue(got.data, ap.field, ap.weightKey), live = String(now);
    if (now === undefined) continue;      // 칸이 비어 옴, 다음에 다시
    // 광고그룹 입찰가를 따르던 키워드가 아직도 따르고 있으면 안 바뀐 것 (이때 네이버의 bidAmt 는 쓰이지 않는 옛 값이라 견줄 수 없음)
    if (ap.groupBid && ap.field === "bidAmt" && (got.data.useGroupBidAmt === true || got.data.useGroupBidAmt === 1)) await settle(a.id, null);
    else if (live === String(ap.afterValue)) await settle(a.id, ap);
    else if (live === String(ap.beforeValue)) await settle(a.id, null);      // 둘 다 아니면 사람이 바꾼 것, 그대로 둠
  }
  return out;
}
// 매일 아침: 최근 28일 자동 조치(항목마다 마지막 것, 최대 40개)의 네이버 지금 값이 기록(바꾼 값)과 같은지, 조용한 실패 · 사람이 직접 바꾼 것을 찾음.
// 다르면 한 번만 알림(drift 표시). 그 항목은 되돌리기가 이미 '지금 값이 다르면 안 되돌림'으로 막혀 있음
const DRIFT_READS = 40;
async function reopenedTrials(env, db, client, opts) {
  const rows = await D.all(db, `SELECT apply_json FROM ads_actions WHERE customer_id=? AND by_who='auto' AND op='add_keyword' AND applied=1 AND undone_at > ? ORDER BY undone_at DESC LIMIT 20`,
    client.customer_id, new Date(Date.now() - UNDO_COOLDOWN_DAYS * DAY).toISOString()).catch(() => []);
  const hands = await handsOf(db, client.customer_id), on = [];
  for (const a of rows) {
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch { continue; }
    if (!ap.objId || hands.has(String(ap.objId))) continue;
    const got = await getObject(env, client.customer_id, "keyword", ap.objId, opts).catch(() => null);
    if (got && got.ok && got.data && fieldValue(got.data, "userLock") === 0) on.push(String(ap.objId));
  }
  await addHands(db, client.customer_id, on);
}
export async function driftCheck(env, db, client, opts = {}) {
  const rows = await D.all(db, `SELECT id, item_id, item_name, apply_json FROM ads_actions WHERE customer_id=? AND by_who='auto' AND applied=1 AND undone_at=''
    AND done_at > ? ORDER BY done_at DESC LIMIT 200`,
    client.customer_id, new Date(Date.now() - UNDO_COOLDOWN_DAYS * DAY).toISOString()).catch(() => []);
  const out = [], seen = new Set();
  for (const a of rows) {
    if (seen.has(a.item_id)) continue;      // 항목마다 가장 최근 조치만 (그 앞 것은 값이 다른 게 당연함)
    if (seen.size >= DRIFT_READS) break;
    let ap = {};
    try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch { continue; }
    seen.add(a.item_id);
    if (ap.drift !== undefined || ap.status === "uncertain" || ap.readback === "mismatch") continue;      // 이미 알린 것 · 됐는지 모르는 것
    if (!ap.level || !ap.field || ap.created || ap.afterValue == null) continue;
    const got = await getObject(env, client.customer_id, ap.level, ap.field === "networkBidWeight" ? ap.objId : a.item_id, opts).catch(() => null);
    if (!got || !got.ok || !got.data) continue;
    const live = fieldValue(got.data, ap.field, ap.weightKey);
    if (live === undefined) continue;
    if (String(live) === String(ap.afterValue)) continue;
    await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...ap, drift: live, driftAt: new Date().toISOString() }), a.id).catch(() => {});
    out.push({ name: a.item_name, live, expected: ap.afterValue });
  }
  return out;
}
async function readbackBlocked(db, field, cid = "") {
  const at = await D.getSetting(db, READBACK_BAD + field + ":" + cid).catch(() => "");
  return at && Date.now() - Date.parse(at) < 7 * DAY ? at : "";
}
async function applyLogged(db, client, logArgs, doPut, verify = null) {
  let id;
  try { id = await logApplied(db, client, { ...logArgs, apply: { ...logArgs.apply, status: "pending" } }); }
  catch (e) { return { ok: false, error: "조치 기록을 남기지 못해 네이버를 바꾸지 않았습니다. 잠시 뒤 다시 해 주세요." }; }
  const r = await doPut();
  if (!r.ok) {
    // 연결이 끊기거나(0) 네이버 서버 오류(5xx)면 실제로는 바뀌었을 수 있음, 기록을 지우면 7일 잠금 · 광고비 한도 · 되돌리기가 모두 사라져
    // 다음 실행이 같은 변경을 또 함(+30% 가 두 번). '결과 모름'으로 남겨 잠금을 유지 (되돌리기는 네이버의 지금 값을 확인한 뒤에만 함)
    if (!(Number(r.status) > 0 && Number(r.status) < 500)) {
      await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...logArgs.apply, status: "uncertain" }), id).catch(() => {});
      return { ...r, uncertain: true, error: (r.error || "네이버 응답을 받지 못했습니다.") + " (바뀌었을 수 있어 7일 동안 다시 바꾸지 않습니다, 네이버 화면에서 확인해 주세요)" };
    }
    await D.run(db, "DELETE FROM ads_actions WHERE id=?", id).catch(() => {});
    return r;
  }
  await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...logArgs.apply, status: r.status }), id).catch(() => {});
  if (verify) {
    const field = String(logArgs.apply.field || "");
    let live;
    try { live = await verify(); } catch { live = undefined; }
    if (live !== undefined && String(live) !== String(logArgs.apply.afterValue)) {      // 네이버 반영이 늦을 수 있어 잠깐 뒤 한 번 더
      await new Promise((res) => setTimeout(res, READBACK_RETRY_MS));
      try { live = await verify(); } catch { live = undefined; }
    }
    if (live !== undefined && String(live) !== String(logArgs.apply.afterValue)) {
      await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...logArgs.apply, status: r.status, readback: "mismatch", live }), id).catch(() => {});
      await D.setSetting(db, READBACK_BAD + field + ":" + client.customer_id, new Date().toISOString()).catch(() => {});      // 그 고객만
      return { ok: false, mismatch: true, error: `네이버가 '바꿨다'고 답했지만 다시 읽어 보니 값이 ${live} 입니다(바꾸려던 값 ${logArgs.apply.afterValue}). 이 종류의 자동 조치는 7일 쉬고 운영사 확인을 기다립니다.` };
    }
    if (live !== undefined && field) await D.setSetting(db, READBACK_OK + field, new Date().toISOString()).catch(() => {});
  }
  return r;
}
// 되돌린 뒤에도 다시 읽음. 예전엔 네이버가 '됐다'고만 하고 저장하지 않으면 되돌린 것으로 적혀, 낮춘 입찰가 · 꺼야 할 시험 키워드가
// 아무도 모르게 그대로 남았음 (12-30, 거짓 성공을 섞은 시험에서 발견). 바꿨던 값이 그대로 보일 때만 true (못 읽으면 예전처럼 성공으로)
const UNDO_IGNORED = "네이버가 '되돌렸다'고 답했지만 다시 읽어 보니 값이 그대로입니다. 되돌린 것으로 적지 않았습니다. 잠시 뒤 다시 해 주세요.";
async function undoIgnored(env, cid, ap, objId, target, groupBid, opts) {
  const same = async () => {
    const g = await getObject(env, cid, ap.level, objId, opts).catch(() => null);
    if (!g || !g.ok || !g.data) return null;      // 못 읽음
    if (ap.created) return g.data.userLock === false || g.data.userLock === 0;
    if (groupBid) { const f = ap.field === "adAttr" ? g.data.adAttr && g.data.adAttr.useGroupBidAmt : g.data.useGroupBidAmt; return f === false || f === 0; }
    return String(ap.afterValue) !== String(target) && String(fieldValue(g.data, ap.field, ap.weightKey)) === String(ap.afterValue);
  };
  if ((await same()) === false) return false;
  await new Promise((res) => setTimeout(res, READBACK_RETRY_MS));      // 네이버 반영이 늦을 수 있어 잠깐 뒤 (못 읽었어도) 한 번 더
  return (await same()) === true;
}
// 같은 항목에 연달아 적용한 조치들을 첫 조치 전 값으로 한 번에 되돌린다 (지금 값이 마지막 조치의 결과일 때만)
async function undoChain(env, db, client, chain, opts = {}) {
  if (chain.length === 1) return undoAction(env, db, client, chain[0].id, opts);
  const parse = (a) => { try { return JSON.parse(a.apply_json || "{}") || {}; } catch { return {}; } };
  const aps = chain.map(parse), first = aps[0], last = aps[aps.length - 1];
  if (aps.some((p) => p.created || p.field !== last.field || p.level !== last.level))
    return { error: "종류가 다른 조치가 섞여 있어 자동으로 되돌리지 않습니다." };
  const got = await getObject(env, client.customer_id, last.level, last.field === "networkBidWeight" ? last.objId : chain[0].item_id, opts);
  if (!got.ok || !got.data) return { error: got.error || "네이버에서 지금 값을 읽지 못했습니다." };
  const obj = got.data;
  const live = fieldValue(obj, last.field, last.weightKey);
  if (live === undefined) return { error: "네이버에서 지금 값을 읽지 못했습니다." };
  if (String(live) !== String(last.afterValue)) return { error: `네이버의 지금 값(${live})이 마지막으로 적용한 값(${last.afterValue})과 달라 되돌리지 않습니다.` };
  const modified = last.field === "budget" ? { ...obj, dailyBudget: first.beforeValue } : last.field === "userLock" ? { ...obj, userLock: Number(first.beforeValue) ? 1 : 0 }
    : last.field === "networkBidWeight" ? { ...obj, [last.weightKey]: first.beforeValue }
    : last.field === "adAttr" ? { ...obj, adAttr: { ...(obj.adAttr || {}), bidAmt: first.beforeValue, useGroupBidAmt: !!first.groupBid } }
    : last.level === "keyword" ? { ...obj, bidAmt: first.beforeValue, useGroupBidAmt: first.groupBid ? 1 : 0 } : { ...obj, bidAmt: first.beforeValue };
  const at = new Date().toISOString();
  for (const a of chain) await D.run(db, "UPDATE ads_actions SET undone_at=? WHERE id=?", at, a.id);   // 표시 먼저 (위와 같은 이유)
  const r = await putObject(env, client.customer_id, last.level, modified, last.field, opts);
  const ignored = r.ok && await undoIgnored(env, client.customer_id, last, last.field === "networkBidWeight" ? last.objId : chain[0].item_id, first.beforeValue, !!first.groupBid, opts);
  if (!r.ok || ignored) { for (const a of chain) await D.run(db, "UPDATE ads_actions SET undone_at='' WHERE id=?", a.id).catch(() => {}); return { error: ignored ? UNDO_IGNORED : r.error }; }
  return { ok: true };
}

export async function undoAction(env, db, client, aid, opts = {}) {
  opts = await withCreds(env, client, opts);
  if (!naverAdsReady(env, opts.creds)) return { error: "네이버 광고 API 열쇠가 없습니다." };
  const a = await D.first(db, "SELECT * FROM ads_actions WHERE id=? AND customer_id=?", Number(aid) || 0, client.customer_id);
  if (!a || !a.applied) return { error: "되돌릴 적용 기록이 없습니다." };
  if (a.undone_at) return { error: "이미 되돌렸습니다." };
  // 시험 키워드 끄기(trialOff)는 옛 값으로 돌리는 게 아니라 기한이 없음. 예전엔 광고가 멈췄거나 전환이 끊겨 판단이 60일을 넘기면 영영 못 껐음 (12-28)
  if (!(opts.trialOff && a.op === "add_keyword") && Date.now() - Date.parse(a.done_at) > UNDO_DAYS * DAY) return { error: `적용한 지 ${UNDO_DAYS}일이 지나 되돌릴 수 없습니다. 네이버 광고시스템에서 직접 바꿔 주세요.` };
  let ap = {};
  try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
  if (a.op === "del_ad") return { error: "지운 문구는 되살릴 수 없습니다. 필요하면 네이버 광고시스템에서 새로 등록해 주세요.", manual: [a.item_name] };
  if (a.op === "negative") return undoNegative(env, db, client, a, ap, opts);
  if (a.op === "setup_create") {
    // 세팅안으로 만든 캠페인은 끄는 대신 통째로 지움 (광고그룹 · 키워드 · 문구도 함께)
    const half = ap.status === "pending" || ap.status === "partial";      // 만들다 끊긴 것: 지우면 기록도 없애 바로 다시 만들 수 있게
    if (ap.status === "pending" && Date.now() - Date.parse(a.done_at) < 10 * 60000) return { error: "아직 만드는 중일 수 있습니다. 10분 뒤 다시 눌러 주세요." };
    if (!ap.objId) {
      const id = await findSetupCampaign(env, client.customer_id, a.item_name, opts);
      if (id === null) return { error: "네이버 캠페인 목록을 읽지 못했습니다. 잠시 뒤 다시 해 주세요." };
      if (!id) { await D.run(db, "DELETE FROM ads_actions WHERE id=?", a.id); return { ok: true }; }      // 안 만들어졌거나 이미 지움
      ap.objId = id;
    }
    const at = new Date().toISOString();
    await D.run(db, "UPDATE ads_actions SET undone_at=? WHERE id=?", at, a.id);
    const r = await deleteCampaign(env, client.customer_id, ap.objId, opts);
    if (half && (r.ok || r.status === 404)) { await D.run(db, "DELETE FROM ads_actions WHERE id=?", a.id).catch(() => {}); return { ok: true }; }
    if (!r.ok && r.status !== 404) { await D.run(db, "UPDATE ads_actions SET undone_at='' WHERE id=?", a.id).catch(() => {}); return { error: r.error }; }
    return { ok: true };
  }
  // 새로 등록한 키워드는 지우지 않고 끈다(userLock=1), 만든 키워드 번호로
  const objId = ap.created || ap.field === "networkBidWeight" ? ap.objId : a.item_id;
  if (ap.created && !objId) return { error: "등록된 키워드 번호를 몰라 되돌릴 수 없습니다. 네이버 광고시스템에서 직접 꺼 주세요.", manual: [a.item_name] };
  // 이 적용 뒤에 같은 항목에 새로 적용한 것이 있으면 옛것을 되돌리지 않음 (새 변경을 덮어씀)
  const newer = await D.first(db, "SELECT id FROM ads_actions WHERE customer_id=? AND item_id=? AND applied=1 AND undone_at='' AND id>?",
    client.customer_id, a.item_id, a.id);
  if (newer) return { error: "이 항목에 더 최근에 적용한 것이 있습니다. 최근 것부터 되돌려 주세요." };
  const got = await getObject(env, client.customer_id, ap.level, objId, opts);
  if (opts.trialOff && got.status === 404) {      // 이미 지워진 시험 키워드, 끌 것이 없음
    await D.run(db, "UPDATE ads_actions SET undone_at=?, apply_json=? WHERE id=?", new Date().toISOString(), JSON.stringify({ ...ap, byHuman: true }), a.id);
    return { ok: true };
  }
  if (!got.ok || !got.data) return { error: got.error || "네이버에서 지금 값을 읽지 못했습니다.", status: got.status };
  const obj = got.data;
  // 지금 값이 우리가 바꾼 값 그대로일 때만 되돌림 (그 사이 사람이 광고시스템에서 바꿨으면 덮어쓰지 않음)
  if (!ap.created) {
    const live = fieldValue(obj, ap.field, ap.weightKey);
    if (live === undefined) return { error: "네이버에서 지금 값을 읽지 못했습니다." };
    // 이미 원래 값: 앞서 되돌릴 때 네이버는 바뀌었는데 응답만 끊긴 것(또는 사람이 먼저 되돌림). 되돌린 것으로 적음.
    // 예전엔 '다른 곳에서 바꿈'으로 보고 기록이 실제와 어긋난 채 남아, 그 키워드를 28일 동안 손대지 않았음 (12-29, 섞어 돌리기 시험에서 발견)
    const fl = ap.field === "adAttr" ? flagOf(obj.adAttr && obj.adAttr.useGroupBidAmt) : ap.level === "keyword" && ap.field === "bidAmt" ? flagOf(obj.useGroupBidAmt) : 0, follows = fl === 1;
    if (fl === undefined) return { error: "네이버에서 지금 값을 읽지 못했습니다." };
    if (String(live) !== String(ap.afterValue) && (ap.groupBid ? follows : !follows && String(live) === String(ap.beforeValue))) {
      await D.run(db, "UPDATE ads_actions SET undone_at=?, apply_json=? WHERE id=?", new Date().toISOString(), JSON.stringify({ ...ap, undoStatus: "already", ...(opts.undoBy ? { undoBy: opts.undoBy } : {}) }), a.id);
      return { ok: true, already: true };
    }
    if (String(live) !== String(ap.afterValue))
      return { error: `네이버의 지금 값(${live})이 적용했던 값(${ap.afterValue})과 달라 되돌리지 않습니다. 그 사이 다른 곳에서 바꿨을 수 있습니다.`, live: String(live) };
  }
  const modified = ap.created ? { ...obj, userLock: 1 } : ap.field === "budget" ? { ...obj, dailyBudget: ap.beforeValue } : ap.field === "userLock" ? { ...obj, userLock: 0 }
    : ap.field === "networkBidWeight" ? { ...obj, [ap.weightKey]: ap.beforeValue }
    : ap.field === "adAttr" ? { ...obj, adAttr: { ...(obj.adAttr || {}), bidAmt: ap.beforeValue, useGroupBidAmt: !!ap.groupBid } }
    : ap.level === "keyword" ? { ...obj, bidAmt: ap.beforeValue, useGroupBidAmt: ap.groupBid ? 1 : 0 } : { ...obj, bidAmt: ap.beforeValue };
  // 되돌림 표시를 네이버를 바꾸기 '전에', 바꾼 뒤 표시가 실패하면 '되돌린 뒤 28일 쉼'이 안 잡혀 자동 운영이 바로 다시 적용함
  const at = new Date().toISOString();
  await D.run(db, "UPDATE ads_actions SET undone_at=? WHERE id=?", at, a.id);
  const r = await putObject(env, client.customer_id, ap.level, modified, ap.field, opts);
  if (!r.ok) { await D.run(db, "UPDATE ads_actions SET undone_at='' WHERE id=?", a.id).catch(() => {}); return { error: r.error }; }
  if (await undoIgnored(env, client.customer_id, ap, objId, ap.beforeValue, !!ap.groupBid, opts)) {
    await D.run(db, "UPDATE ads_actions SET undone_at='' WHERE id=?", a.id).catch(() => {});
    return { error: UNDO_IGNORED, mismatch: true };
  }
  await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...ap, undoStatus: r.status, ...(opts.undoBy ? { undoBy: opts.undoBy } : {}) }), a.id).catch(() => {});
  return { ok: true };
}

// ---------- 고객이 직접 되돌리기 (12-22 사용자 결정) ----------
// 링크(토큰)만 있으면 누를 수 있으므로 좁게 연다: '자동 운영이 바꾼 것'만 · 항목마다 가장 최근 것만 · 되돌리면 광고비가 얼마나
// 느는지 셀 수 있는 조치만. 운영사가 적용한 것 · 제외 키워드 · 기기 가중치 · 예산 옮기기(짝이 있음) · 그날만 낮춘 것(다음 날 아침 저절로 복구)은 담당자가.
const CLIENT_UNDO_OPS = ["bid_up", "bid_down", "off", "budget_up", "budget_down", "add_keyword"];
export const CLIENT_UNDO_PER_DAY = 20;
// 되돌리면 늘어날 하루 광고비(줄면 음수), 셀 수 없으면 null
function undoDelta(a, vat = false) {
  let b = {}, ap = {};
  try { b = JSON.parse(a.before_json || "{}") || {}; } catch {}
  try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
  if (a.op === "add_keyword") return 0;                      // 등록한 키워드를 끔, 늘지 않음
  if (a.op === "budget_up" || a.op === "budget_down") {
    if (!(Number(ap.beforeValue) > 0) || !(Number(ap.afterValue) > 0)) return null;
    return -estimateSpendDelta(a.op, 0, ap.beforeValue, ap.afterValue) * (vat ? 1.1 : 1);
  }
  const cost = b.perDay && b.perDay.cost;
  if (cost == null || !Number.isFinite(Number(cost))) return null;
  if (a.op !== "off" && (!(Number(ap.beforeValue) > 0) || !(Number(ap.afterValue) > 0))) return null;
  return -estimateSpendDelta(a.op, cost, ap.beforeValue, ap.afterValue);
}
export function clientUndoable(a, now = Date.now()) {
  if (!a || Number(a.applied) !== 1 || a.undone_at || a.by_who !== "auto" || !CLIENT_UNDO_OPS.includes(a.op)) return false;
  if (!(now - Date.parse(a.done_at) <= UNDO_DAYS * DAY) || /"tag":"(shift|runaway)"/.test(String(a.apply_json || ""))) return false;
  return undoDelta(a) != null;
}
// 화면에 단추를 그릴 조치 번호들 (같은 항목에 더 최근 적용이 있으면 옛것은 뺌)
export function clientUndoIds(rows) {
  const last = new Map();
  for (const a of rows) if (Number(a.applied) === 1 && !a.undone_at) last.set(a.item_id, Math.max(last.get(a.item_id) || 0, Number(a.id)));
  return new Set(rows.filter((a) => clientUndoable(a) && last.get(a.item_id) === Number(a.id)).map((a) => Number(a.id)));
}
// 콘솔용: 최근 14일 고객이 직접 되돌린 것(done) · 한도에 막혀 담당자를 기다리는 것(ask, 그 뒤 되돌려졌으면 빠짐)
export const CLIENT_UNDO_VIEW_DAYS = 14;
export async function clientUndoLog(db, now = Date.now()) {
  const since = new Date(now - CLIENT_UNDO_VIEW_DAYS * DAY).toISOString();
  const rows = await D.all(db, `SELECT id, customer_id, item_name, action, op, undone_at, apply_json FROM ads_actions WHERE applied=1 AND by_who='auto' AND done_at > ?
    AND ((undone_at > ? AND apply_json LIKE '%"undoBy":"client"%') OR (undone_at='' AND apply_json LIKE '%"undoAsk":"%'))`, new Date(now - (UNDO_DAYS + CLIENT_UNDO_VIEW_DAYS) * DAY).toISOString(), since);
  return rows.map((r) => {
    let ap = {}; try { ap = JSON.parse(r.apply_json || "{}") || {}; } catch {}
    return { id: r.id, customerId: r.customer_id, name: r.item_name, action: r.action, ask: !r.undone_at, at: r.undone_at || String(ap.undoAsk || ""),
      change: ap.field === "bidAmt" ? { before: ap.beforeValue, after: ap.afterValue } : null };
  }).filter((x) => x.at > since).sort((a, b) => Number(b.ask) - Number(a.ask) || (a.at < b.at ? 1 : -1));
}
// 고객마다 한 번에 하나씩: 여러 개를 동시에 눌러 각각은 한도 안인데 합치면 넘는 일이 없게
export async function clientUndo(env, db, client, aid, opts = {}) {
  const key = `clientundo-lock:${client.customer_id}`;
  if (!(await takeLock(db, key))) return { error: "다른 항목을 되돌리는 중입니다. 잠시 뒤 다시 눌러 주세요." };
  try { return await clientUndoInner(env, db, client, aid, opts); }
  finally { await D.run(db, "DELETE FROM ads_limits WHERE k=?", key).catch(() => {}); }
}
async function clientUndoInner(env, db, client, aid, opts) {
  const ASK = " 담당자에게 말씀해 주세요.";
  const a = await D.first(db, "SELECT * FROM ads_actions WHERE id=? AND customer_id=?", Number(aid) || 0, client.customer_id);
  if (!a || Number(a.applied) !== 1) return { error: "되돌릴 적용 기록이 없습니다." };
  if (a.undone_at) return { error: "이미 되돌렸습니다." };
  if (!clientUndoable(a)) return { error: "이 조치는 여기서 되돌릴 수 없습니다." + ASK };
  if (!isManaged(client) || (await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) === "1") return { error: "지금은 광고 변경을 잠시 멈춰 둔 상태라 되돌릴 수 없습니다." + ASK };
  const report = await getReport(db, client.customer_id);
  const d = undoDelta(a, !!(report && report.settings && report.settings.vat));
  if (d > 0) {
    // 되돌려서 광고비가 늘어나는 경우: 자동 운영이 스스로 되돌릴 때와 같은 한도 (하루 상한 · 주간 증가 한도 · 최고 입찰가)
    const genAt = Date.parse((report && report.generatedAt) || "");
    if (!Number.isFinite(genAt) || Date.now() - genAt > REPORT_MAX_AGE_DAYS * DAY) return { error: "최신 리포트가 없어 광고비가 얼마나 늘지 알 수 없습니다." + ASK };
    const g = (await spendGuard(db, client, report)).checkDelta(d);
    if (!g.ok) {
      // 고객은 되돌리고 싶은데 한도에 막힘 = 담당자 연락을 기다리는 상태. 콘솔이 보여 주게 조치에 적어 둠
      let ap = {}; try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
      await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=? AND undone_at=''", JSON.stringify({ ...ap, undoAsk: new Date().toISOString() }), a.id).catch(() => {});
    }
    if (!g.ok) return { error: `되돌리면 하루 광고비가 약 ${Math.round(d).toLocaleString("ko-KR")}원 늘어, 정해 둔 한도 때문에 멈췄습니다 (${g.reason}).${ASK}`, guard: true };
    let ap = {}; try { ap = JSON.parse(a.apply_json || "{}") || {}; } catch {}
    if ((ap.field === "bidAmt" || ap.field === "adAttr") && Number(client.max_bid) > 0 && Number(ap.beforeValue) > Number(client.max_bid))
      return { error: `되돌릴 값이 최고 입찰가(${client.max_bid}원)보다 높습니다.` + ASK };
  }
  const r = await undoAction(env, db, client, a.id, { undoBy: "client", ...opts });
  return r.ok ? { ok: true, name: a.item_name, action: a.action, restDays: UNDO_COOLDOWN_DAYS } : r;
}

// ---------- 전환 추적 점검 (report.tracking) ----------
const TRACK_STATUS = ["ok", "missing", "broken", "unknown", "platform"];
// 광고가 네이버 플레이스 · 블로그로만 가는 고객: 네이버 화면이라 추적 코드를 붙일 수 없음 (12-23: '추적 없음' 10곳 중 8곳).
// 이런 고객에게 '코드를 설치하세요'라고 하지 않게, 어디로 가는지 이름을 돌려줌 (내 홈페이지로도 가면 "")
const PLATFORM_HOSTS = [["플레이스", /(^|\.)(map\.naver\.com|place\.naver\.com|naver\.me)$/], ["블로그", /(^|\.)(blog|post|cafe)\.naver\.com$/]];
export function platformLanding(t) {
  const pages = t && Array.isArray(t.pages) ? t.pages : [];
  if (!pages.length && t && t.status === "platform") return "플레이스";       // 플레이스 광고만 하면 주소가 없음
  const names = pages.map((p) => { try { const h = new URL(String((p && p.url) || "")).hostname; return (PLATFORM_HOSTS.find(([, re]) => re.test(h)) || [""])[0]; } catch { return ""; } });
  return names.length && names.every(Boolean) ? [...new Set(names)].join(" · ") : "";
}
export function clientPlatform(c) {
  try { const t = JSON.parse((c && c.last_tracking) || "null"); return t && t.status !== "ok" ? platformLanding(t) : ""; } catch { return ""; }
}
// ---------- 전화 · 예약 건수 (사장님이 직접 넣음) ----------
// 플레이스 · 블로그로 가는 광고는 손님이 전화했는지 자동으로 셀 수 없다. 한 달에 한 번 숫자 하나만 넣으면 1건에 광고비가 얼마 들었는지 보여 준다.
// 광고비 기록이 1일부터 빠짐없이 있는 달만 (중간부터 쌓인 달은 1건당 비용이 싸 보여 거짓이 됨)
export const CALLS_MAX = 20000;
const prevMonth = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 2, 1)).toISOString().slice(0, 7);
// idle: 그 달에 광고가 마지막으로 나간 뒤 지난 날. 일주일 넘게 멈춘 달은 전화가 광고 덕인지 알 수 없어 먼저 묻지 않는다 (넣는 칸은 그대로)
export const CALL_IDLE = 7;
export async function callMonths(db, id, now = Date.now()) {
  const cur = ymdOf(dayNum(new Date(now + 9 * 3600000).toISOString().slice(0, 10))).slice(0, 7), prev = prevMonth(cur);
  const [hist, saved] = await Promise.all([
    D.all(db, "SELECT substr(date,1,7) m, COUNT(*) d, MAX(date) b, SUM(cost) c, MAX(CASE WHEN cost>0 THEN date END) r FROM ads_history WHERE customer_id=? AND date>=? GROUP BY 1", String(id), prev + "-01"),
    D.all(db, "SELECT month, n, cost, through FROM ads_calls WHERE customer_id=? ORDER BY month DESC LIMIT 12", String(id)).catch(() => [])]);
  const open = [];
  for (const m of [cur, prev]) {
    const h = hist.find((x) => x.m === m), last = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
    if (!h || Number(h.d) !== Number(String(h.b).slice(8)) || !(Number(h.c) > 0) || (m === prev && Number(h.d) !== last)) continue;
    const s = saved.find((x) => x.month === m);
    open.push({ month: m, through: h.b, cost: Math.round(Number(h.c)), done: Number(h.d) === last, idle: Number(String(h.b).slice(8)) - Number(String(h.r).slice(8)), saved: s ? { n: Number(s.n), cost: Number(s.cost), through: s.through } : null });
  }
  return { open, past: saved.filter((s) => !open.some((o) => o.month === s.month)).slice(0, 5).map((s) => ({ month: s.month, n: Number(s.n), cost: Number(s.cost), through: s.through })) };
}
export async function saveCalls(db, id, month, raw, now = Date.now()) {
  const row = (await callMonths(db, id, now)).open.find((x) => x.month === String(month || ""));
  if (!row) return { error: "이 달은 지금 넣을 수 없습니다. 새로고침한 뒤 다시 해 주세요." };
  const v = String(raw ?? "").replace(/[,\s건]/g, "");
  if (!v) { await D.run(db, "DELETE FROM ads_calls WHERE customer_id=? AND month=?", String(id), row.month); return { ok: true, n: null }; }
  if (!/^\d{1,6}$/.test(v) || Number(v) > CALLS_MAX) return { error: "건수는 0부터 20,000 사이 숫자로 넣어 주세요. (예: 12)" };
  await D.run(db, `INSERT INTO ads_calls (customer_id, month, n, cost, through, updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(customer_id, month) DO UPDATE SET n=excluded.n, cost=excluded.cost, through=excluded.through, updated_at=excluded.updated_at`,
    String(id), row.month, Number(v), row.cost, row.through, new Date(now).toISOString());
  return { ok: true, n: Number(v) };
}
// 네이버 고객의 매출 추적이 지금 어느 상태인지 (구매 추적 점검 · 모든 매체 한눈에가 같은 말을 쓰게 한 곳에서 정함)
// ok 매출이 잡힘 · lead 우리 문의 추적이 돌고 있음 · platform 네이버 화면으로 바로 가 붙일 수 없음 · silent 코드는 있는데 매출 0 · install 코드 없음 · unknown 주소를 모름
export function trackState(c, now = Date.now()) {
  let t = null;
  try { t = JSON.parse((c && c.last_tracking) || "null"); } catch {}
  if (Number(c.last_sales) > 0 || (c.last_at && c.last_mode && c.last_mode !== "efficiency")) return { key: "ok", where: "" };
  if (c.track_seen && now - Date.parse(c.track_seen) < 3 * DAY) return { key: "lead", where: "" };
  const where = clientPlatform(c);
  if (where) return { key: "platform", where };
  const st = t && t.status;
  return { key: st === "ok" ? "silent" : ["missing", "partial"].includes(st) ? "install" : "unknown", where: "" };
}
// 예전 분석이 '미설치'로 남긴 것도 바로잡음
export function honestTracking(t) {
  const where = t && typeof t === "object" && t.status !== "ok" ? platformLanding(t) : "";
  return where ? { ...t, status: "platform", summary: `광고가 네이버 ${where}로 바로 연결됩니다. 네이버 화면이라 추적 코드를 붙일 수 없어, 클릭 효율로만 판단합니다. 전화 · 예약은 전화번호 확장소재와 네이버 예약 · 톡톡으로 확인하세요.`,
    pages: t.pages.map((p) => ({ ...p, ok: Number(p.status) > 0 && Number(p.status) < 400, notes: Number(p.status) >= 400 ? p.notes : [] })) } : t;
}
export function trackingOf(report) {
  const t = honestTracking(report && report.tracking);
  if (!t || typeof t !== "object") return "";
  const status = TRACK_STATUS.includes(t.status) ? t.status : "unknown";
  const pages = (Array.isArray(t.pages) ? t.pages : []).slice(0, 20).map((p) => ({
    url: cap(String((p && p.url) || ""), 300), ok: !!(p && p.ok), wcs: !!(p && p.wcs), conversion: !!(p && p.conversion), smartstore: !!(p && p.smartstore),
    https: !!(p && p.https), status: Number(p && p.status) || 0, ms: Number(p && p.ms) || 0, mobile: !!(p && p.mobile),
    notes: (Array.isArray(p && p.notes) ? p.notes : []).slice(0, 5).map((x) => cap(String(x), 200)) }));
  return JSON.stringify({ status, summary: cap(String(t.summary || ""), 500), pages });
}

// ---------- 기준값 자동 조정 (tuning) ----------
export function parseTuning(raw) {
  if (!raw) return null;
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : null; } catch { return null; }
}
export function cleanTuning(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "형식이 아닙니다." };
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
  const up = num(b.upRatio), down = num(b.downRatio), step = num(b.step);
  if (!(up >= 1 && up <= 3)) return { error: "upRatio 는 1~3 사이여야 합니다." };
  if (!(down >= 0.1 && down < 1)) return { error: "downRatio 는 0.1 이상 1 미만이어야 합니다." };
  if (!(step >= 0.05 && step <= MAX_CHANGE)) return { error: "step 은 0.05~0.3 사이여야 합니다." };
  const basis = b.basis && typeof b.basis === "object" && !Array.isArray(b.basis) ? b.basis : {};
  if (JSON.stringify(basis).length > 2000) return { error: "basis 가 너무 큽니다." };
  return { value: { upRatio: Math.round(up * 100) / 100, downRatio: Math.round(down * 100) / 100, step: Math.round(step * 100) / 100, basis, at: new Date().toISOString() } };
}
// 비상 정지: 모든 고객의 자동 운영을 한 번에 멈추거나 다시 켠다 (고객별 스위치는 그대로 둠)
// ---------- 연결 점검 (콘솔 단추 하나로) ----------
// GitHub 에서 'check' 를 돌리지 않아도, 운영사 콘솔에서 바로 네이버 키 · 고객별 키 · 연동 키 · 자동 실행을 확인한다.
// 아무것도 바꾸지 않는다(읽기만). 결과는 설정에 남겨 콘솔에 보여 준다. 키 값은 어디에도 적지 않는다.
export const CONNCHECK_KEY = "ads_conncheck";
const CONNCHECK_MAX_CLIENTS = 8;
// '매일 자동 실행' 줄: 저장해 둔 점검 결과가 아니라 마지막 실행 시각으로 그때그때 만든다 (예전 결과가 틀린 경고로 남지 않게)
export const DAILY_RUN_LABEL = "매일 자동 실행";
export function dailyRunRow(last, now = Date.now()) {
  const age = last ? (now - Date.parse(last)) / DAY : Infinity;
  return { s: age <= 2 ? "ok" : "warn", label: DAILY_RUN_LABEL, msg: last ? (age <= 2 ? "잘 다녀가고 있음" : `마지막 실행이 ${Math.floor(age)}일 전, GitHub Actions 가 멈췄는지 확인`)
    : "아직 한 번도 안 다녀감, GitHub 에 DASHBOARD_URL · DASHBOARD_TOKEN 을 넣었는지 확인" };
}
export async function connectionCheck(env, db, opts = {}) {
  const f = opts.fetchImpl || fetch;
  const rows = [];
  const add = (s, label, msg) => rows.push({ s, label, msg });
  const hint = (st) => (st === 401 || st === 403 ? "키가 틀렸거나, 고객번호가 그 키를 받은 광고 계정이 아닙니다. 세 값을 공백 없이 다시 넣어 주세요."
    : st === 0 ? "네이버 서버에 연결하지 못했습니다. 잠시 뒤 다시 눌러 주세요." : st === 429 ? "네이버 요청이 몰렸습니다. 1분 뒤 다시 눌러 주세요." : `네이버가 거절했습니다 (${st}).`);
  const hasToken = !!(await D.getSetting(db, SYNC_HASH_KEY));
  add(hasToken ? "ok" : "fail", "연동 키", hasToken ? "발급됨" : "아래 '연동 키 발급'을 눌러 GitHub 의 DASHBOARD_TOKEN 에 넣어 주세요");
  rows.push(dailyRunRow(await D.getSetting(db, SYNC_LAST_KEY)));
  // 발송을 켠 고객 + 키를 넣어 둔 고객 (발송을 켜기 전에 키가 맞는지 먼저 볼 수 있게), 발송 켠 고객을 앞에
  const clients = (await D.all(db, `SELECT customer_id, name, naver_creds, enabled, managed FROM ads_clients
    WHERE enabled=1 OR naver_creds != '' ORDER BY enabled DESC, customer_id`));
  const onCount = clients.filter((c) => isManaged(c)).length;
  const agencyId = String(env.NAVER_ADS_CUSTOMER_ID || "").trim();
  if (naverAdsReady(env) && agencyId) {
    const r = await naverCall(env, agencyId, "GET", "/customer-links", { query: "type=MYCLIENTS", fetchImpl: f });
    if (r.ok) add("ok", "대행사 네이버 키", `됩니다, 관리 중인 광고주 ${Array.isArray(r.data) ? r.data.length : 0}곳`);
    else add("fail", "대행사 네이버 키", hint(r.status));
  } else if (naverAdsReady(env)) add("warn", "대행사 네이버 키", "키는 있는데 고객번호(CUSTOMER_ID)가 비어 있습니다, 키와 연결에 함께 넣어 주세요");
  else if (!clients.some((c) => c.naver_creds)) add("fail", "네이버 키", "아직 없습니다, 키와 연결(대행사 키) 또는 고객 설정의 '네이버 API 키' 칸에 넣어 주세요");
  else add("ok", "대행사 네이버 키", "없음, 고객별 키만 씁니다 (괜찮습니다)");
  if (!onCount) add("warn", "AI 관리 켜진 고객", "없습니다, 고객 카드의 'AI 관리 켜기'를 눌러야 매일 아침 8시에 분석 · 관리합니다");
  for (const c of clients.slice(0, CONNCHECK_MAX_CLIENTS)) {
    const creds = c.naver_creds ? await openCreds(env, c.naver_creds, c.customer_id) : null;
    const label = `${c.name || c.customer_id} 광고 계정${c.enabled ? "" : " (발송 꺼짐)"}`;
    if (c.naver_creds && !creds) { add("fail", label, "저장한 키를 열지 못했습니다, 잠금 열쇠가 바뀌었으면 키를 다시 넣어 주세요"); continue; }
    if (!creds && !naverAdsReady(env)) { add("fail", label, "이 계정의 네이버 키가 없습니다"); continue; }
    const r = await naverCall(env, c.customer_id, "GET", "/ncc/campaigns", { fetchImpl: f, creds: creds || undefined });
    if (r.ok) {
      const n = Array.isArray(r.data) ? r.data.filter((x) => x && String(x.status || "").toUpperCase() !== "DELETED").length : 0;
      add(n ? "ok" : "warn", label, n ? `캠페인 ${n}개를 읽음${creds ? " (이 계정 전용 키)" : ""}` : "캠페인이 없습니다, 광고가 꺼져 있나요?");
    } else add("fail", label, hint(r.status));
  }
  if (clients.length > CONNCHECK_MAX_CLIENTS) add("ok", "나머지 고객", `${clients.length - CONNCHECK_MAX_CLIENTS}곳은 점검 생략 (같은 방식)`);
  {
    const { withStoredKeys } = await import("./keys.js");
    const keys = await withStoredKeys(env, db, db);
    let kick = {};
    try { kick = JSON.parse((await D.getSetting(db, "ads_kick_state")) || "{}") || {}; } catch {}
    if (!String(keys.GITHUB_ACTIONS_TOKEN || "").trim())
      add("warn", "자동 실행 시작", "GitHub 예약에만 맡기는 중, 늦거나 빠질 수 있습니다. 키와 연결에 'GitHub 실행 시작용 키'를 넣으면 이 사이트가 제때 시작합니다");
    else if (kick.lastError && (!kick.lastOk || kick.lastError.at > kick.lastOk.at))
      add("fail", "자동 실행 시작", `GitHub 가 거절했습니다 (${Number(kick.lastError.status) || "연결 실패"}), 키의 저장소가 tobe2111/revate 이고 권한이 Actions: Read and write 인지, 만료되지 않았는지 확인해 주세요`);
    else add("ok", "자동 실행 시작", kick.lastOk ? `이 사이트가 직접 시작합니다, 마지막 ${String(kick.lastOk.at).slice(5, 16).replace("T", " ")} (UTC)` : "키 있음, 다음 5분 안에 확인합니다");
  }
  const result = { at: new Date().toISOString(), rows };
  await D.setSetting(db, CONNCHECK_KEY, JSON.stringify(result));
  return result;
}
// 콘솔의 '지금 실행', 점검 또는 시험 실행만 (실제 고객 발송은 매일 아침 예약 실행이 함)
// 시험용 한 번에 켜기, 발송 꺼진 고객을 모두 켜고, 받을 메일이 빈 고객은 운영사가 적은 메일로 채움 (고객에게 가지 않게)
export async function superAdsBulkEnable(ctx) {
  const email = String(ctx.form.get("email") || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return back(`${HERE}#clients`, "받을 메일(내 메일)을 올바르게 넣어 주세요.", true);
  // 받을 메일이 빈 고객만 켬 (운영사 메일로), 이미 고객 메일이 적힌 고객을 켜면 실제 고객에게 리포트가 나가므로 건드리지 않음
  const off = await D.all(ctx.db, "SELECT customer_id FROM ads_clients WHERE enabled=0 AND TRIM(email)=''");
  const kept = await D.first(ctx.db, "SELECT COUNT(*) AS n FROM ads_clients WHERE enabled=0 AND TRIM(email)!=''");
  await D.run(ctx.db, "UPDATE ads_clients SET email=?, enabled=1 WHERE enabled=0 AND TRIM(email)=''", email);
  await D.run(ctx.db, "UPDATE ads_clients SET started_at=? WHERE enabled=1 AND started_at=''", kstToday());
  await audit(ctx, "광고고객일괄발송켜기", `${off.length}곳: ${off.map((r) => r.customer_id).join(",")}`.slice(0, 900));
  const n = Number(kept && kept.n) || 0;
  return back(`${HERE}#clients`, `${off.length}곳의 발송을 켰습니다 (받을 메일 ${email}).` + (n ? ` 고객 메일이 이미 적힌 ${n}곳은 실제 고객에게 나가므로 켜지 않았습니다, 그 고객은 하나씩 확인 후 켜 주세요.` : ""));
}

// 빠른 시작, 여러 고객의 받을 메일 · 마진율 · 발송을 한 번에. 발송은 메일이 있는 고객만 켬
export async function superAdsQuickStart(ctx) {
  const f = ctx.form, to = `${HERE}#quick-start`;
  const ids = [...new Set(f.getAll("id").map((x) => String(x).replace(/\D/g, "")).filter(Boolean))].slice(0, 30);
  const confirmed = f.get("confirmed") === "1";
  let on = 0, saved = 0;
  const noMail = [], bad = [];
  for (const id of ids) {
    const c = await getClient(ctx.db, id);
    if (!c) continue;
    const em = cleanEmails(f.get(`email_${id}`));
    if (em.bad.length) { bad.push(c.name); continue; }
    const typed = String(f.get(`margin_${id}`) ?? "").trim() !== "";      // 빈칸이면 지금 값 그대로, '확인함'으로 치지 않음
    const margin = Math.round(clampNum(f.get(`margin_${id}`), 1, 100, c.margin) * 10) / 10;
    const want = f.get(`on_${id}`) === "1";
    const enable = want && !!em.value;
    if (want && !em.value) noMail.push(c.name);
    // '고객에게 확인함'은 이번에 켜거나 마진을 고친 줄에만, 손대지 않은 줄의 기본 마진(25%)까지 확인 처리하지 않게
    const touched = want || Number(c.margin) !== margin;
    const marginOk = confirmed && touched && typed ? 1 : (Number(c.margin) === margin ? c.margin_confirmed : 0);
    await D.run(ctx.db, `UPDATE ads_clients SET email=?, margin=?, margin_confirmed=?, enabled=CASE WHEN ?=1 THEN 1 ELSE enabled END, mail_stop=CASE WHEN ?=1 THEN '' ELSE mail_stop END,
      started_at=CASE WHEN ?=1 AND started_at='' THEN ? ELSE started_at END WHERE customer_id=?`,
      em.value, margin, marginOk ? 1 : 0, enable ? 1 : 0, enable ? 1 : 0, enable ? 1 : 0, kstToday(), id);
    saved++; if (enable) on++;
  }
  await audit(ctx, "광고빠른시작", `저장 ${saved}곳 · 발송 켬 ${on}곳`);
  return back(to, `${saved}곳 저장 · ${on}곳 발송을 켰습니다. 내일 아침부터 리포트가 나갑니다.`
    + (noMail.length ? ` 받을 메일이 없어 켜지 않은 곳: ${noMail.slice(0, 5).join(", ")}.` : "")
    + (bad.length ? ` 메일 형식이 맞지 않아 건너뛴 곳: ${bad.slice(0, 5).join(", ")}.` : ""), bad.length > 0 && !saved);
}

export async function superAdsRunRequest(ctx) {
  const mode = Object.hasOwn(RUN_REQ_MODES, ctx.form.get("mode")) ? ctx.form.get("mode") : "";
  if (!mode) return back(`${HERE}#sync`, "실행 종류를 골라 주세요.", true);
  const learn = mode === "test" && ctx.form.get("learn") === "1";
  // 실제 실행은 광고를 바꾸므로 확인 칸을 체크해야만 (실수로 눌러도 바로 돌지 않게)
  if (mode === "send" && ctx.form.get("confirm") !== "1") return back(`${HERE}#sync`, "실제 실행은 '광고를 실제로 바꿉니다' 칸을 체크해야 시작합니다.", true);
  // only: 고객 한 곳만 (새로 넣은 고객 · 카드의 '이 고객만 지금 분석'), 전체(15곳 · 20~30분) 대신 2~3분이면 끝남
  const only = String(ctx.form.get("only") || "").split(",").map((x) => x.trim()).filter((x) => /^\d{3,20}$/.test(x)).slice(0, 30).join(",");
  await requestRun(ctx.db, { mode, learn, only, by: ctx.user.name || "" });
  await audit(ctx, "광고자동실행요청", `${mode}${learn ? " + 학습" : ""}${only ? " · 한 곳만" : ""}`);
  // GitHub 실행 시작용 키가 있으면 지금 바로 시작 (없으면 GitHub 가 10분마다 가져감)
  let now = null;
  try {
    const { kickAds } = await import("./adsKick.js");
    const r = await kickAds(ctx.env);
    now = r && r.done && r.done.some((x) => x.startsWith("run:"));
  } catch {}
  return back(only ? `${HERE}#c-${only.split(",")[0]}` : `${HERE}#sync`, `${only ? (only.includes(",") ? `고객 ${only.split(",").length}곳만 ` : "이 고객만 ") : ""}${RUN_REQ_MODES[mode]}${learn ? " + 과거 데이터 학습" : ""}을 ${now ? "지금 시작했습니다 (1~2분 뒤 GitHub 에서 돌기 시작" + (only ? (only.includes(",") ? ", 한 곳에 2~3분쯤 걸림)" : ", 3~5분이면 리포트가 생김)") : ")") : "요청했습니다. 보통 10~15분 안에 시작"}. 끝나면 '마지막 자동 실행' 시각이 바뀝니다.`);
}
// 자동 실행이 알려 준 '이 키가 어느 네이버 계정 것인가', 형식에 맞는 값만 남김
export function cleanAgency(a) {
  if (!a || typeof a !== "object") return null;
  const loginId = /^[\w.@-]{1,60}$/.test(String(a.loginId || "")) ? String(a.loginId) : "";
  const customerId = String(a.customerId || "").replace(/\D/g, "").slice(0, 20);
  const keys = Array.isArray(a.keys) ? a.keys.filter((k) => /^[\w]{1,40}$/.test(String(k))).slice(0, 30) : [];
  return loginId || customerId ? { loginId, customerId, keys } : null;
}

export async function requestNewClients(db, ids) {
  const fresh = ids.filter((x) => /^\d{3,20}$/.test(x)).slice(0, 10);
  if (!fresh.length) return;
  const raw = (await D.getSetting(db, RUN_REQ_KEY)) || "";
  let cur = null;
  try { cur = JSON.parse(raw || "null"); } catch { cur = null; }
  // 아직 시작 안 한 '시험 분석' 요청에만 덧붙임 (연결 점검 요청에 섞으면 분석이 안 됨). 전체 시험 분석이 기다리면 거기에 들어감
  if (cur && cur.mode === "test" && !cur.startedAt && !cur.only) return;
  const next = cur && cur.mode === "test" && !cur.startedAt
    ? { ...cur, only: [...new Set([...String(cur.only).split(","), ...fresh])].slice(0, 20).join(",") }
    : cur && cur.mode && !cur.startedAt ? null          // 운영사의 점검 요청이 기다리는 중, 덮어쓰지 않고 다음 동기화 때 다시
      : { mode: "test", learn: false, only: fresh.join(","), at: new Date().toISOString(), by: "새로 연동된 업체" };
  if (!next) return;
  // 홈페이지(adsKick)도 같은 칸을 '비교 후 교체'로 가져가므로, 읽은 값이 그대로일 때만 씀 (사이에 시작 표시가 붙었으면 덮어쓰지 않음)
  if (raw) await db.prepare("UPDATE settings SET value=? WHERE key=? AND value=?").bind(JSON.stringify(next), RUN_REQ_KEY, raw).run();
  else await D.setSetting(db, RUN_REQ_KEY, JSON.stringify(next));
}

export async function requestRun(db, { mode = "test", learn = false, only = "", by = "" } = {}) {
  await D.setSetting(db, RUN_REQ_KEY, JSON.stringify({ mode, learn, ...(only ? { only } : {}), at: new Date().toISOString(), by }));
}

export async function superAdsConnectionCheck(ctx) {
  const r = await connectionCheck(ctx.env, ctx.db);
  const fails = r.rows.filter((x) => x.s === "fail").length;
  return back(`${HERE}#sync`, fails ? `연결 점검: 고칠 것 ${fails}개, 아래 표의 ❌ 줄을 확인해 주세요.` : "연결 점검: 모두 준비됐습니다.", !!fails);
}

export async function superAdsAutopilotPause(ctx) {
  const pause = ctx.form.get("pause") === "1";
  await D.setSetting(ctx.db, AUTOPILOT_PAUSE_KEY, pause ? "1" : "0");
  await audit(ctx, pause ? "광고자동운영전체멈춤" : "광고자동운영다시시작", "");
  return back(`${HERE}#autopilot`, pause ? "모든 고객의 자동 운영을 멈췄습니다. 리포트 · 메일은 그대로 나갑니다." : "자동 운영을 다시 시작했습니다. 다음 아침 실행부터 켜진 고객에 적용됩니다.");
}

// '그동안 실제 주문이 있었나요?' 답 저장. 화면을 연 뒤 구간이 바뀌었으면(그새 팔림) 받지 않음
export async function superAdsSold(ctx) {
  const c = await getClient(ctx.db, ctx.params.id), v = ctx.form.get("sold"), from = String(ctx.form.get("from") || "");
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const d = darkDays(await historyOf(ctx.db, c.customer_id));
  if (!["1", "0"].includes(v) || !d.gap || d.gap.from !== from) return back(`${HERE}#ads-sold`, "그새 상황이 바뀌었습니다. 화면을 새로 고친 뒤 다시 답해 주세요.", true);
  await D.setSetting(ctx.db, SOLD_KEY + c.customer_id, JSON.stringify({ from, at: new Date().toISOString(), sold: v === "1" }));
  await audit(ctx, "광고실제주문답", `고객번호 ${c.customer_id} · ${v === "1" ? "있었음" : "없었음"}`);
  return back(`${HERE}#ads-sold`, v === "1" ? "'주문이 있었음'으로 저장했습니다. 전환 추적이 고장 난 것이니 주문 완료 페이지의 전환 스크립트를 고쳐 주세요. 그때까지 AI 는 안 팔렸다는 이유로 줄이거나 끄지 않습니다."
    : `'주문이 없었음'으로 저장했습니다. 다음 아침부터 AI 가 0건을 사실로 보고 판단합니다. ${SOLD_ANSWER_DAYS}일 뒤에도 0건이면 다시 묻습니다.`);
}

// 고객 카드의 'AI 관리' 켜기 · 끄기, 끄면 매일 아침 분석 · 자동 운영에서 빠짐 (메일 발송 설정은 그대로)
// 이름이 로그인 아이디로만 등록된 고객: 플레이스에서 읽은 가게 이름으로 한 번에 바꿈 (다른 설정은 건드리지 않음)
export async function superAdsRename(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const name = cap(String((ctx.form && ctx.form.get("name")) || "").trim(), 100);
  if (!name) return back(`${HERE}#c-${c.customer_id}`, "이름이 비어 있습니다.", true);
  await D.run(ctx.db, "UPDATE ads_clients SET name=? WHERE customer_id=?", name, c.customer_id);
  await audit(ctx, "광고고객이름", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, `표시 이름을 '${name}'(으)로 바꿨습니다. 고객 리포트와 메일, 보낼 문구에 이 이름이 쓰입니다.`);
}
// 고객 삭제: 이 콘솔의 설정 · 키 · 링크 · 기록만 지움. 네이버 광고는 건드리지 않음 (잘못 넣은 번호를 고치려면 지우고 다시 추가)
const CLIENT_TABLES = ["ads_outbox", "ads_reports", "ads_coupang_reports", "ads_actions", "ads_shadow", "ads_history", "ads_experiments", "ads_track", "ads_calls", "ads_monthly"];
export async function superAdsDelete(ctx) {
  const db = ctx.db, c = await getClient(db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const id = String(c.customer_id), to = `${HERE}#c-${id}`;
  // 자동 운영 중에 지우면 AI 가 바꿔 둔 것을 되돌릴 기록이 사라짐
  if (c.autopilot) return back(to, "자동 운영이 켜진 고객은 삭제할 수 없습니다. 먼저 자동 운영을 끄고 저장해 주세요.", true);
  // 분석 기록이 있는 고객은 잘못 누르지 않게 이름을 그대로 적어야 지움
  if (c.last_at && String((ctx.form && ctx.form.get("confirm_name")) || "").trim() !== String(c.name).trim())
    return back(to, `분석 기록이 있는 고객입니다. 삭제하려면 칸에 표시 이름 '${c.name}'을(를) 그대로 적어 주세요. (아직 삭제하지 않았습니다)`, true);
  await D.setSetting(db, REMOVED_KEY, JSON.stringify({ ...(await removedIds(db)), [id]: new Date().toISOString() }));
  for (const t of CLIENT_TABLES) await D.run(db, `DELETE FROM ${t} WHERE customer_id=?`, id);
  for (const k of [SOLD_KEY + id, EFF_AT + id]) await D.setSetting(db, k, "");
  await D.run(db, "DELETE FROM ads_clients WHERE customer_id=?", id);
  await audit(ctx, "광고고객삭제", `고객번호 ${id}`);
  return back(`${HERE}#add`, `'${c.name}' 고객을 삭제했습니다. 네이버 광고는 그대로입니다. 다시 넣으려면 '고객 추가'에 광고 계정 번호를 넣으면 됩니다.`);
}
export async function superAdsManaged(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const f = ctx.form || null;
  const on = f && f.get("on") != null ? f.get("on") === "1" : !isManaged(c);
  await D.run(ctx.db, "UPDATE ads_clients SET managed=? WHERE customer_id=?", on ? 1 : 0, c.customer_id);
  await audit(ctx, on ? "광고AI관리켬" : "광고AI관리끔", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, on ? `${c.name}: AI 관리를 켰습니다. 내일 아침 8시부터 매일 분석하고, 자동 운영이 켜져 있으면 광고도 손봅니다.`
    : `${c.name}: AI 관리를 껐습니다. 내일부터 아침 분석 · 자동 운영에서 빠집니다.`);
}

// 쉬는 기간 정해 두기 (광고는 바꾸지 않음, 때가 되면 운영사에 알림)
export async function superAdsRestPlan(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const f = ctx.form, to = `${HERE}#c-${c.customer_id}`, key = `n${c.customer_id}`;
  if (f.get("clear") === "1") {
    await setRestPlan(ctx.db, key, null);
    await audit(ctx, "광고쉬는기간", `고객번호 ${c.customer_id} · 지움`);
    return back(to, `${c.name}: 정해 둔 쉬는 기간을 지웠습니다.`);
  }
  const p = checkPlan(String(f.get("from") || ""), String(f.get("to") || ""), String(f.get("time") || ""));
  if (p.error) return back(to, `${c.name}: ${p.error}`, true);
  await setRestPlan(ctx.db, key, p.value);
  await audit(ctx, "광고쉬는기간", `고객번호 ${c.customer_id} · ${p.value.from} ~ ${p.value.to}`);
  return back(to, `${c.name}: ${planWords(p.value)}로 저장했습니다. 끌 때와 켤 때 알려 드립니다. 그때 '캠페인 끄기 · 켜기'를 눌러 주세요. 저절로 끄고 켜지는 않습니다.`);
}

// 고객 카드의 '심의 업종', 자동(이름 · 키워드로 판단) / 심의 업종 / 아님
// 고객이 직접 넣어 줘야 하는 것 중 아직 빈 것 (부탁 문구 · 고객 설정 화면 · 빠른 시작이 같은 기준을 씀)
export function clientTodo(c, now = Date.now()) {
  const out = [];
  if (!c.naver_creds && !c.last_at) out.push("key");              // 리포트가 이미 나오면 키를 또 부탁하지 않음
  if (!c.margin_confirmed && !c.margin_unknown) out.push("margin");
  if (!String(c.email || "").trim() && !mailStopOf(c)) out.push("mail");
  if (c.last_at && !clientTracked(c) && !clientPlatform(c) && !(c.track_seen && now - Date.parse(c.track_seen) < 3 * DAY)) out.push("track");
  return out;
}
// 부탁 문구를 복사한 때를 적어 둠 (누구에게 보냈고 누가 아직 안 열었는지 보이게). 보내는 것은 사람이 함
export async function superAdsAsked(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return jres({ error: "없는 고객입니다." }, 404);
  await D.run(ctx.db, "UPDATE ads_clients SET asked_at=? WHERE customer_id=?", new Date().toISOString(), c.customer_id);
  return jres({ ok: true });
}
export async function superAdsRegulated(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const v = ctx.form ? String(ctx.form.get("v") || "") : "";
  const n = v === "1" ? 1 : v === "0" ? 0 : -1;
  await D.run(ctx.db, "UPDATE ads_clients SET regulated=? WHERE customer_id=?", n, c.customer_id);
  await audit(ctx, "광고심의업종", `고객번호 ${c.customer_id} · ${n}`);
  return back(`${HERE}#c-${c.customer_id}`, `${c.name}: 심의 업종을 '${n === 1 ? "심의 업종" : n === 0 ? "아님" : "자동 판단"}'으로 했습니다.`);
}

export async function superAdsTuningReset(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  await D.run(ctx.db, "UPDATE ads_clients SET tuning='' WHERE customer_id=?", c.customer_id);
  await audit(ctx, "광고리포트기준값초기화", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, "판정 기준을 기본값으로 되돌렸습니다. 다음 자동 실행부터 기본 기준으로 판정합니다.");
}

// 자동 실행이 '조치 → 결과' 를 배워 기준값을 조정하도록 내보내는 목록
const OP_FROM_LABEL = { "입찰가 낮춤": "bid_down", "입찰가 올림": "bid_up", "광고 끔": "off" };
export async function actionsFeed(db, since) {
  // 최근 것부터 5,000개 (오래된 것부터 자르면 정작 이번 주 조치가 빠짐)
  const rows = (await D.all(db, "SELECT * FROM ads_actions WHERE done_at >= ? AND undone_at = '' ORDER BY done_at DESC LIMIT 5000", since || "0000")).reverse();
  const cache = new Map();
  const reportsOf = async (cid) => {
    if (!cache.has(cid)) cache.set(cid, await Promise.all([getReport(db, cid), getCoupang(db, cid)]));
    return cache.get(cid);
  };
  const out = [];
  for (const a of rows) {
    const [report, coupang] = await reportsOf(a.customer_id);
    let before = {};
    try { before = JSON.parse(a.before_json || "{}") || {}; } catch {}
    const b = before.perDay || {};
    const e = actionEffect(a, report, coupang);
    out.push({ customerId: a.customer_id, platform: a.platform, itemId: a.item_id, level: a.level,
      action: a.op || OP_FROM_LABEL[a.action] || "other", doneAt: a.done_at, applied: !!a.applied,
      before: { costPerDay: b.cost || 0, profitPerDay: b.profit || 0, salesPerDay: b.sales || 0 },
      after: e.measuring ? null : { costPerDay: e.after.cost, profitPerDay: e.after.profit, salesPerDay: e.after.sales || 0 } });
  }
  return out;
}

// ---------- 상품별 마진율 ----------
export function parseMargins(raw) {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
const cleanName = (x) => cap(String(x ?? "").replace(/\s+/g, " ").trim(), 200);
const cleanMargin = (x) => { const n = Number(String(x ?? "").replace(/[%,\s]/g, "")); return Number.isFinite(n) && n >= 1 && n <= 100 ? Math.round(n * 10) / 10 : null; };
// 마진 계산기에서 내려받은 CSV, '상품명' · '마진율(%)' 열을 찾는다(앞뒤 열 순서는 상관없다)
export function marginsFromCsv(text) {
  const rows = parseTable(String(text || "").replace(/^\uFEFF/, ""));
  if (!rows.length) return { error: "표를 찾지 못했습니다." };
  const head = rows[0].map((h) => String(h).replace(/\s+/g, ""));
  const ni = head.findIndex((h) => h === "상품명" || h.includes("상품명"));
  const mi = head.findIndex((h) => h.startsWith("마진율"));
  if (ni < 0 || mi < 0) return { error: "'상품명' 과 '마진율(%)' 열이 있는 CSV 가 아닙니다." };
  const out = {};
  let bad = 0;
  for (const r of rows.slice(1)) {
    const name = cleanName(r[ni]), m = cleanMargin(r[mi]);
    if (!name) continue;
    if (m == null) { bad++; continue; }
    out[name] = m;
  }
  return { value: out, bad };
}
// 세팅안 요청, 업종 · 지역 · 홈페이지 · 하루 예산을 적으면 다음 자동 실행이 키워드 · 광고그룹 · 문구 · 입찰가 세팅안을 만든다
export async function superAdsBrief(ctx) {
  const { db, form, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const to = `${HERE}#c-${c.customer_id}`;
  const business = cap(String(form.get("business") || "").trim(), 60);
  if (form.get("clear") === "1") {
    await D.run(db, "UPDATE ads_clients SET setup_brief='' WHERE customer_id=?", c.customer_id);
    return back(to, "세팅안 요청을 지웠습니다.");
  }
  if (!business) return back(to, "업종을 적어 주세요 (예: 만화카페, 경매 변호사, 골프 레슨).", true);
  const region = cap(String(form.get("region") || "").trim(), 60);
  const url = cap(String(form.get("url") || "").trim(), 300);
  const budget = Math.max(0, Math.min(10_000_000, Math.round(Number(form.get("budget")) || 0)));
  const brief = { business, region, ...(url && /^https?:\/\//.test(url) ? { url } : {}), ...(budget ? { budget } : {}), at: new Date().toISOString() };
  await D.run(db, "UPDATE ads_clients SET setup_brief=? WHERE customer_id=?", JSON.stringify(brief), c.customer_id);
  await audit(ctx, "광고세팅안요청", `고객번호 ${c.customer_id}`);
  return back(to, "세팅안을 요청했습니다. 다음 자동 실행(또는 '지금 실행' 시험)에서 만들어 대시보드에 보여 줍니다. 네이버에는 아직 아무것도 만들지 않습니다.");
}

// 문의 추적, 코드 만들기 · 문의 1건 가치 · 완료 페이지 · 우리 랜딩페이지 연결 · 끄기
export async function superAdsTrack(ctx) {
  const { db, form, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const to = `${HERE}#c-${c.customer_id}`;
  const op = String(form.get("op") || "save");
  if (op === "off") {
    await D.run(db, "UPDATE ads_clients SET track_key='', track_seen='', track_org='' WHERE customer_id=?", c.customer_id);
    forgetOrgKeys();
    await audit(ctx, "문의추적끔", `고객번호 ${c.customer_id}`);
    return back(to, "문의 추적을 껐습니다. 고객 홈페이지에 붙은 코드는 이제 아무것도 보내지 않습니다 (지금까지 센 기록은 남아 있습니다).");
  }
  const key = c.track_key || newTrackKey();
  const leadValue = Math.max(0, Math.min(100_000_000, Math.round(Number(String(form.get("lead_value") ?? c.lead_value).replace(/[^\d.]/g, "")) || 0)));
  const done = form.has("done") ? cleanDone(form.get("done")).join("\n") : c.track_done;
  let org = c.track_org;
  if (form.has("org")) {
    const slug = String(form.get("org") || "").trim().replace(/^https?:\/\/[^/]+\/t\//, "").replace(/\/.*$/, "");
    if (!slug) org = "";
    else {
      const a = await D.getAssociationBySlug(db, slug);
      if (!a) return back(to, `'${cap(slug, 40)}' 주소의 조직(홈페이지)을 찾지 못했습니다. 조직 주소 이름(예: shop)을 적어 주세요.`, true);
      org = String(a.id);
    }
  }
  const alert = form.has("lead_alert_set") ? (form.get("lead_alert") === "1" ? 1 : 0) : Number(c.lead_alert) || 0;
  await D.run(db, "UPDATE ads_clients SET track_key=?, lead_value=?, track_done=?, track_org=?, lead_alert=? WHERE customer_id=?", key, leadValue, done, org, alert, c.customer_id);
  forgetOrgKeys();
  if (!c.track_key) await audit(ctx, "문의추적시작", `고객번호 ${c.customer_id}`);
  return back(to, c.track_key ? "문의 추적 설정을 저장했습니다." : "추적 코드를 만들었습니다. 아래 코드 한 줄을 고객 홈페이지에 붙이면 됩니다.");
}

export async function superAdsMargins(ctx) {
  const { db, form, params } = ctx;
  const c = await getClient(db, params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  const to = `${HERE}#c-${c.customer_id}`;
  let cur = parseMargins(c.product_margins), note = "";
  const op = String(form.get("op") || "");
  if (op === "csv") {
    const r = marginsFromCsv(form.get("csv"));
    if (r.error) return back(to, r.error, true);
    cur = form.get("replace") === "1" ? r.value : { ...cur, ...r.value };
    note = `${Object.keys(r.value).length}개를 읽었습니다${r.bad ? ` (마진율이 1~100 이 아닌 ${r.bad}줄은 뺐습니다)` : ""}.`;
  } else if (op === "add") {
    const name = cleanName(form.get("name")), m = cleanMargin(form.get("margin"));
    if (!name || m == null) return back(to, "상품명과 마진율(1~100)을 넣어 주세요.", true);
    cur[name] = m; note = "추가했습니다.";
  } else if (op === "remove") {
    delete cur[cleanName(form.get("name"))]; note = "뺐습니다.";
  } else if (op === "clear") {
    cur = {}; note = "모두 지웠습니다.";
  } else return back(to, "무엇을 할지 모르겠습니다.", true);
  const keys = Object.keys(cur);
  if (keys.length > MARGINS_MAX) return back(to, `상품별 마진율은 ${MARGINS_MAX}개까지입니다. 광고하는 상품만 남겨 주세요.`, true);
  await D.run(db, "UPDATE ads_clients SET product_margins=? WHERE customer_id=?", keys.length ? JSON.stringify(cur) : "", c.customer_id);
  await audit(ctx, "광고리포트상품마진", `고객번호 ${c.customer_id} · ${keys.length}개`);
  return back(to, `상품별 마진율: ${note} 지금 ${keys.length}개.`);
}

// ---------- 추천 적중률 (report.backtest) ----------
const pct01 = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 1000) / 1000 : null; };
export function backtestOf(report) {
  const b = report && report.backtest;
  if (!b || typeof b !== "object") return "";
  const cnt = (o) => ({ n: Math.max(0, Math.round(Number(o && o.n) || 0)), correct: Math.max(0, Math.round(Number(o && o.correct) || 0)) });
  return JSON.stringify({ stopPrecision: pct01(b.stopPrecision), upPrecision: pct01(b.upPrecision), summary: cap(String(b.summary || ""), 300),
    windows: (Array.isArray(b.windows) ? b.windows : []).slice(0, 8).map((w) => ({ verdict: cap(String((w && w.verdict) || ""), 40), outcome: cap(String((w && w.outcome) || ""), 80), stop: cnt(w && w.stop), up: cnt(w && w.up) })) });
}
// 적중률을 고객에게 보여 줘도 될 만큼 맞춰 본 추천이 쌓였는지 (한두 건으로 나온 0% · 100% 는 사실을 말해 주지 않음)
export const BACKTEST_MIN = 5;
export function backtestCount(b) {
  if (!b) return 0;
  const w = (Array.isArray(b.windows) ? b.windows : []).reduce((s, x) => s + (Number(x && x.stop && x.stop.n) || 0) + (Number(x && x.up && x.up.n) || 0), 0);
  return w || [...String(b.summary || "").matchAll(/(\d+)건 중/g)].reduce((s, m) => s + Number(m[1]), 0);
}
export function backtestLine(b) {
  if (!b) return "";
  const p = (v) => (v == null ? "-" : `${Math.round(v * 100)}%`);
  return `끄기 추천 적중 ${p(b.stopPrecision)} · 증액 추천 적중 ${p(b.upPrecision)}`;
}

// ---------- 효과 검증 실험 (이중차분) ----------
// 처음 실험(report.experiment)이 실린 리포트에서 실험군 · 대조군 항목의 하루 평균 이익 · 광고비를 찍어 둔다.
// 그 뒤 리포트의 기간이 시작일 다음 날부터로 채워지면(한 기간 전부가 실험 뒤) 견준다:
//   (실험군 뒤 − 실험군 앞) − (대조군 뒤 − 대조군 앞), 항목 하나당 하루 평균 이익. 뒤 리포트에 없는 항목은 0.
function experimentItems(report) {
  const out = { test: {}, control: {} };
  const p = report.period || {}, d = Number(p.days) > 0 ? Number(p.days) : 14;
  for (const i of [...(Array.isArray(report.items) ? report.items : []), ...(Array.isArray(report.shoppingProducts) ? report.shoppingProducts : [])]) {
    if (!i || i.id == null || (i.experiment !== "test" && i.experiment !== "control")) continue;
    out[i.experiment][String(i.id)] = { profit: (Number(i.profit) || 0) / d, cost: (Number(i.cost) || 0) / d,
      clk: (Number(i.clk) || 0) / d, conv: (Number(i.conv) || 0) / d, sales: (Number(i.sales) || 0) / d,
      ...(i.adgroupId ? { g: String(i.adgroupId) } : {}), ...(i.campaignId ? { c: String(i.campaignId) } : {}) };
  }
  return out;
}
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
export function experimentResult(snap, report) {
  const p = report.period || {};
  const startDay = dayNum(snap.startedAt);
  if (!p.since || dayNum(p.since) < startDay + 1) return { measuring: true, daysLeft: Math.max(1, startDay + 1 + (Number(p.days) || 14) - dayNum(kstToday())) };
  const now = experimentItems(report), all = { ...now.test, ...now.control };
  const change = (group, k) => Object.keys(snap[group]).map((id) => (Number((all[id] || {})[k]) || 0) - (Number(snap[group][id][k]) || 0));
  const tN = Object.keys(snap.test).length, cN = Object.keys(snap.control).length;
  if (!tN || !cN) return { measuring: false, nTest: tN, nControl: cN, diff: null };
  const dd = (k) => mean(change("test", k)) - mean(change("control", k));
  // 매출을 모르는 계정: 항목 이익 = −광고비 라 덜 쓴 쪽이 늘 '더 남음'으로 보임 → 이익으로 견주지 않고 광고비 · 클릭 · 전환 차이만
  const anySales = [snap.test, snap.control, all].some((g) => Object.values(g).some((x) => Number(x && x.sales) > 0));
  if (!anySales) return { measuring: false, nTest: tN, nControl: cN, since: p.since, until: p.until, basis: "activity", diff: null,
    costDiff: Math.round(dd("cost")), clkDiff: Math.round(dd("clk") * 10) / 10, convDiff: Math.round(dd("conv") * 100) / 100 };
  return { measuring: false, nTest: tN, nControl: cN, since: p.since, until: p.until,
    diff: Math.round(mean(change("test", "profit")) - mean(change("control", "profit"))),
    costDiff: Math.round(mean(change("test", "cost")) - mean(change("control", "cost"))) };
}
export async function updateExperiment(db, id, report) {
  if (!report || !report.experiment) return;
  const row = await D.first(db, "SELECT * FROM ads_experiments WHERE customer_id=?", id);
  if (!row) {
    const items = experimentItems(report);
    if (!Object.keys(items.test).length && !Object.keys(items.control).length) return;
    const snap = { startedAt: kstToday(), ...items, note: cap(String((report.experiment && report.experiment.note) || ""), 300) };
    await D.run(db, "INSERT INTO ads_experiments (customer_id, started_at, snapshot_json, status) VALUES (?,?,?, 'running')", id, snap.startedAt, JSON.stringify(snap));
    return;
  }
  let snap;
  try { snap = JSON.parse(row.snapshot_json); } catch { return; }
  snap.result = experimentResult(snap, report);
  await D.run(db, "UPDATE ads_experiments SET snapshot_json=?, status=? WHERE customer_id=?", JSON.stringify(snap), snap.result.measuring ? "running" : "measured", id);
}
export async function getExperiment(db, id) {
  return experimentOut(await D.first(db, "SELECT * FROM ads_experiments WHERE customer_id=?", String(id)));
}
export const listExperiments = async (db) => new Map((await D.all(db, "SELECT * FROM ads_experiments")).map((r) => [String(r.customer_id), experimentOut(r)]));
function experimentOut(row) {
  if (!row) return null;
  try {
    const s = JSON.parse(row.snapshot_json);
    return { startedAt: row.started_at, status: row.status, nTest: Object.keys(s.test || {}).length, nControl: Object.keys(s.control || {}).length, note: s.note || "", result: s.result || null };
  } catch { return null; }
}
export function experimentLine(e) {
  if (!e) return "";
  const r = e.result;
  if (!r || r.measuring) return `효과 검증 실험 중 (${e.startedAt} 시작 · 실험군 ${e.nTest}개 · 대조군 ${e.nControl}개)${r && r.daysLeft ? `, 결과까지 약 ${r.daysLeft}일` : ""}`;
  if (r.basis === "activity") {
    const sg = (x, u = "") => `${x >= 0 ? "+" : ""}${x.toLocaleString("ko-KR")}${u}`;
    return `실험 결과 (매출을 몰라 이익으로는 견주지 않음): 추천을 따른 쪽이 항목 하나당 하루 광고비 ${sg(r.costDiff, "원")} · 클릭 ${sg(r.clkDiff)} · 전환 ${sg(r.convDiff)} (${r.nTest}개 vs ${r.nControl}개, 그대로 둔 쪽 대비)`;
  }
  if (r.diff == null) return "효과 검증 실험: 실험군이나 대조군이 비어 견줄 수 없습니다.";
  return `실험 결과: 추천을 따른 쪽이 항목 하나당 하루 평균 ${Math.abs(r.diff).toLocaleString("ko-KR")}원 ${r.diff >= 0 ? "더 남음" : "덜 남음"} (${r.nTest}개 vs ${r.nControl}개)`;
}
export async function superAdsExperimentReset(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return back(HERE, "없는 고객입니다.", true);
  await D.run(ctx.db, "DELETE FROM ads_experiments WHERE customer_id=?", c.customer_id);
  await audit(ctx, "광고리포트실험초기화", `고객번호 ${c.customer_id}`);
  return back(`${HERE}#c-${c.customer_id}`, "실험을 처음부터 다시 시작합니다. 다음 리포트에서 새로 기준을 찍습니다.");
}
