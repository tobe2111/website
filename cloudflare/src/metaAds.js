// 메타 광고 (페이스북 · 인스타그램): 계정 · 최신 리포트 · 승인형 적용
//
// 매일 자동 실행(revate metaads/run.py sync)이 계정마다 분석해 리포트와 '적용하면 바뀔 것'(plan)을 올린다.
// 운영사 콘솔 → 메타 광고(/super/meta)에서 한 줄씩 [미리보기] → 메타의 지금 값과 바뀔 값을 확인 → [적용].
// 바꾸는 것은 revate metaads/apply.py 와 같은 두 가지뿐: 하루 예산(예산이 걸린 광고세트 또는 캠페인) · 손해 나는 광고세트 / 소재 끄기.
// 반영한 것은 기록에 남고, 그 사이 메타에서 값이 다른 손에 바뀌지 않았으면 [되돌리기] 한 번으로 원래대로.
import * as D from "./db.js";
import * as F from "./mediaFail.js";
import { dropHoles, stoppedNote, clientName, periodKo } from "./util.js";
import { withPub, withPubs } from "./pubName.js";
import { restMap, quietReport } from "./adsRest.js";
import { readChanges, changesState, changesKey, touchedByHand } from "./metaChanges.js";
import { budgetKey, paceKey, getPace } from "./metaPace.js";
import { URL_PARAMS, checkLinks, linksState, linkTodos, linksKey } from "./metaLinks.js";
import { logTodo, todoLog, agedTodos, todoKey } from "./metaTodo.js";
import { checkReady, readyState, readyDue, readyKey } from "./metaReady.js";
import { contractStats, contractHold, contractTodos, monthDeals } from "./metaContracts.js";

export const META_KEY_NAMES = ["META_ACCESS_TOKEN", "META_APP_SECRET", "META_SANDBOX_TOKEN"];
const VERSION = "v27.0";
const GRAPH = "https://graph.facebook.com";
const REPORT_MAX_BYTES = 1_900_000;
const DAY = 86400000;
export const UNDO_DAYS = 30;
const KINDS = { pause: "끄기", budget: "하루 예산" };
export const LEVELS = { campaign: "캠페인", adset: "광고세트", ad: "소재" };
const str = (v) => String(v ?? "").trim();
const clamp = (v, lo, hi, d) => { if (v == null || v === "") return d; const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const on = (v) => ["1", "on", "true", true].includes(v);
export const digits = (v) => str(v).replace(/^act_/i, "").replace(/[^0-9]/g, "");
export const ACCOUNT_RE = /^(act_)?\d{5,20}$/i;
export const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;

// ---------- 계정 ----------
export const listAccounts = (db) => withPubs(db, "m", "account_id", D.all(db, "SELECT * FROM meta_accounts ORDER BY managed DESC, name"));
export const getAccount = (db, id) => withPub(db, "m", "account_id", D.first(db, "SELECT * FROM meta_accounts WHERE account_id=?", digits(id)));
export const listActions = (db, id) => D.all(db, "SELECT * FROM meta_actions WHERE account_id=? ORDER BY id DESC LIMIT 200", digits(id));

const emailOk = (v) => /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,24}$/i.test(str(v));
export function normalizeAccount(get, prev = {}) {
  const raw = str(get("account_id") ?? prev.account_id);
  if (!ACCOUNT_RE.test(raw)) return { error: "광고 계정 번호(숫자, act_ 로 시작해도 됨)를 확인해 주세요." };
  const basis = str(get("basis")) === "all" ? "all" : "click";
  return { value: { accountId: digits(raw), name: str(get("name")).slice(0, 60),
    margin: clamp(str(get("margin")), 1, 95, get("margin") == null ? Number(prev.margin) || 30 : 30), organic: clamp(get("organic"), 0, 90, Number(prev.organic) || 0),
    marginConfirmed: get("margin") == null ? Number(prev.margin_confirmed) === 1 : str(get("margin")) !== "",      // 빈칸 = 모름 (30% 로 가정)
    minClicks: Math.round(clamp(get("min_clicks"), 5, 1000, Number(prev.min_clicks) || 30)), vat: on(get("vat")),
    leadValue: Math.round(clamp(get("lead_value"), 0, 100_000_000, 0)),
    leadOrg: Math.round(clamp(get("lead_org") ?? prev.lead_org, 0, 1e12, 0)), contractValue: Math.round(clamp(get("contract_value") ?? prev.contract_value, 0, 10_000_000_000, 0)), basis, managed: on(get("managed")), memo: str(get("memo")).slice(0, 300),
    autoLevel: Math.round(clamp(get("auto_level"), 0, 2, get("auto_level") == null ? Number(prev.auto_level) || 0 : 0)),
    reportEmail: get("report_email") == null ? str(prev.report_email) : emailOk(get("report_email")) ? str(get("report_email")).trim().toLowerCase() : "" } };
}
export async function saveAccount(db, s) {
  await D.run(db, `INSERT INTO meta_accounts (account_id, name, margin, organic, min_clicks, vat, lead_value, basis, managed, memo, report_email, margin_confirmed, auto_level, auto_on_at, lead_org, contract_value, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(account_id) DO UPDATE SET name=excluded.name, margin=excluded.margin, organic=excluded.organic, min_clicks=excluded.min_clicks,
      vat=excluded.vat, lead_value=excluded.lead_value, basis=excluded.basis, managed=excluded.managed, memo=excluded.memo, report_email=excluded.report_email, margin_confirmed=excluded.margin_confirmed,
      auto_on_at=CASE WHEN excluded.auto_level=0 THEN '' WHEN meta_accounts.auto_level=0 THEN excluded.auto_on_at ELSE meta_accounts.auto_on_at END,
      auto_level=excluded.auto_level, lead_org=excluded.lead_org, contract_value=excluded.contract_value, updated_at=datetime('now')`,
  s.accountId, s.name, s.margin, s.organic, s.minClicks, s.vat ? 1 : 0, s.leadValue, s.basis, s.managed ? 1 : 0, s.memo, s.reportEmail || "", s.marginConfirmed ? 1 : 0,
  s.autoLevel || 0, s.autoLevel ? new Date().toISOString() : "", s.leadOrg || 0, s.contractValue || 0);
}
export async function deleteAccount(db, id) {
  await D.run(db, "DELETE FROM meta_reports WHERE account_id=?", digits(id));
  await D.run(db, "DELETE FROM meta_monthly WHERE account_id=?", digits(id));
  await D.run(db, "DELETE FROM meta_accounts WHERE account_id=?", digits(id));
  await D.run(db, "DELETE FROM settings WHERE key IN (?,?,?,?,?,?,?,?,?,?,?)", poolKey(id), todoKey(id), readyKey(id), changesKey(id), autoKey(id), idleKey(id), startKey(id), backKey(id), linksKey(id), budgetKey(id), paceKey(id));
}
// 광고를 쉬는 계정: 분석은 돌았지만 최근 28일 광고가 없어 리포트가 없음. '분석이 안 됨'과 구분하려고 자동 실행이 알려 준 시각을 남김
// (DB 시각 모양 그대로 저장: adsKick.js 가 리포트 시각과 같은 방식으로 견줌)
export const idleKey = (id) => `meta_idle:${digits(id)}`;
export const saveIdle = (db, id, now = Date.now()) => D.setSetting(db, idleKey(id), new Date(now).toISOString().slice(0, 19).replace("T", " "));
// 쉬는 계정의 '다시 시작 계획' (자동 실행이 일주일에 한 번 새로 만듦)
export const startKey = (id) => `meta_start:${digits(id)}`;
export async function getStart(db, id) {
  try { const v = JSON.parse((await D.getSetting(db, startKey(id))) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
}
export async function idleAt(db, id, now = Date.now()) {
  const v = str(await D.getSetting(db, idleKey(id))), t = Date.parse(`${v.replace(" ", "T")}Z`);
  return Number.isFinite(t) && now - t < STALE_HOURS * 3600 * 1000 ? v : "";
}
// 자동 실행이 분석에 쓰는 설정 (naverads Settings.from_dict 와 같은 이름)
export const settingsOut = (a) => ({ margin: Number(a.margin), marginConfirmed: Number(a.margin_confirmed) === 1, organic: Number(a.organic), minClicks: Number(a.min_clicks), vat: !!a.vat,
  leadValue: Number(a.lead_value) || 0, basis: a.basis === "all" ? "all" : "click" });

// 토큰으로 볼 수 있는 광고 계정: 매일 아침 자동 실행이 알려 준다. 메타 토큰이 GitHub 에만 있어도 콘솔에서 골라 추가할 수 있게
export const META_FOUND_KEY = "meta_found";
export const META_BIZ_KEY = "meta_business";
export async function saveFound(db, list, now = Date.now()) {
  // 이번에 '광고 중'인지 못 읽은 계정은 지난번에 안 값을 그대로 둔다 (지우면 광고 중인 계정 알림이 사라짐)
  const was = new Map();
  try { for (const a of (JSON.parse((await D.getSetting(db, META_FOUND_KEY)) || "null") || {}).accounts || []) if (a && typeof a.active === "boolean") was.set(a.id, a.active); } catch {}
  const accounts = (Array.isArray(list) ? list : []).slice(0, 100).map((a) => ({ id: digits(a && a.id), name: str(a && a.name).slice(0, 60),
    status: Number(a && a.status) || 0, currency: str(a && a.currency).slice(0, 5),
    ...(a && typeof a.active === "boolean" ? { active: a.active } : was.has(digits(a && a.id)) ? { active: was.get(digits(a.id)) } : {}) })).filter((a) => ACCOUNT_RE.test(a.id));
  await D.setSetting(db, META_FOUND_KEY, JSON.stringify({ at: new Date(now).toISOString(), accounts }));
  return accounts;
}
// 아직 등록하지 않은, 운영 중(status 1)인 계정만
export async function foundAccounts(db, have) {
  let v = null;
  try { v = JSON.parse((await D.getSetting(db, META_FOUND_KEY)) || "null"); } catch {}
  // 고객사가 비즈니스로 넘겨준 계정(metaAssets.js 가 하루 한 번 읽어 둠)도 함께: 토큰에 아직 배정하지 않은 계정까지 보인다
  let biz = null;
  try { biz = JSON.parse((await D.getSetting(db, META_BIZ_KEY)) || "null"); } catch {}
  const list = (v && Array.isArray(v.accounts) && v.accounts) || [], seen = new Set(list.map((a) => a && a.id));
  for (const a of (biz && Array.isArray(biz.accounts) && biz.accounts) || []) if (a && !seen.has(a.id)) { seen.add(a.id); list.push(a); }
  return list.filter((a) => a && ACCOUNT_RE.test(str(a.id)) && a.status === 1 && !have.has(a.id))
    .sort((a, b) => (b.active === true) - (a.active === true));                 // 광고 중인 계정부터
}

// 새로 보이기 시작한 계정 (고객이 권한을 넘겨준 것): 처음 본 날을 적어 두고 사흘 동안 알린다. 처음 적을 때 이미 있던 계정은 말하지 않음
const SEEN_KEY = "meta_found_seen";
export async function newAccounts(db, unregistered, now = Date.now()) {
  let seen = null;
  try { seen = JSON.parse((await D.getSetting(db, SEEN_KEY)) || "null"); } catch {}
  const first = !seen || typeof seen !== "object" || Array.isArray(seen), at = first ? {} : seen;
  let changed = first;
  for (const a of await foundAccounts(db, new Set())) if (!(a.id in at)) { at[a.id] = first ? "" : new Date(now).toISOString(); changed = true; }
  if (changed) await D.setSetting(db, SEEN_KEY, JSON.stringify(at));
  return unregistered.filter((a) => at[a.id] && now - Date.parse(at[a.id]) < 3 * 24 * 3600 * 1000);
}

// ---------- 월간 보고서 (계정 · 달마다 한 벌) ----------
export const validMonth = (ym) => /^20\d\d-(0[1-9]|1[0-2])$/.test(str(ym));
export async function getMonth(db, id, ym) {
  const r = await D.first(db, "SELECT json FROM meta_monthly WHERE account_id=? AND month=?", digits(id), str(ym));
  let m = null;
  try { m = r ? JSON.parse(r.json) : null; } catch {}
  if (m) m.deals = await monthDeals(db, await D.first(db, "SELECT lead_org FROM meta_accounts WHERE account_id=?", digits(id)), str(ym));      // 계약은 늦게 나오므로 열 때마다 새로 셈
  return m;
}
export const listMonths = async (db, id) =>
  (await D.all(db, "SELECT month FROM meta_monthly WHERE account_id=? ORDER BY month DESC LIMIT 36", digits(id))).map((r) => r.month);
export const saveMonth = (db, id, ym, m) => D.run(db, `INSERT INTO meta_monthly (account_id, month, json, updated_at) VALUES (?,?,?,datetime('now'))
    ON CONFLICT(account_id, month) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, digits(id), ym, JSON.stringify(m));
// 그 달(한국 시각)에 바꾸고 되돌리지 않은 것
export const monthActions = (db, id, ym) => D.all(db, `SELECT * FROM meta_actions WHERE account_id=? AND undone_at='' AND strftime('%Y-%m', done_at, '+9 hours')=?
    ORDER BY done_at LIMIT 100`, digits(id), ym);

// ---------- 리포트 ----------
export async function getReport(db, id) {
  const r = await D.first(db, "SELECT json FROM meta_reports WHERE account_id=?", digits(id));
  if (!r) return null;
  try { return JSON.parse(r.json); } catch { return null; }
}
export async function saveReport(db, id, report) {
  dropHoles(report);
  // 새 소재 문구는 일주일에 한 번만 새로 옴. 그 사이에는 지난 것을 이어서 보관
  if (report && report.ideas && report.ideas.keep) {
    const old = await getReport(db, id), was = old && old.ideas;
    if (was && Array.isArray(was.ideas)) report.ideas = was; else delete report.ideas;
  }
  await D.run(db, `INSERT INTO meta_reports (account_id, json, updated_at) VALUES (?,?,datetime('now'))
    ON CONFLICT(account_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at`, digits(id), JSON.stringify(report));
  await D.run(db, "DELETE FROM settings WHERE key=?", idleKey(id));        // 다시 광고를 시작함
}
// 이 리포트의 결과: 구매 수 · 신청 수 · 신청만 받는 계정인지. 매일 리포트는 leads 가 {count, cost, cpl}, 월간은 totals 안의 숫자
// 신청만 받는 계정에 '매출 0원 · 수익률 0%'를 보이면 광고가 헛돈 것처럼 읽혀, 그 자리에 신청 수와 1건 비용을 보인다
export function resultsOf(r) {
  const t = (r && r.totals) || {}, l = r && r.leads && typeof r.leads === "object" ? r.leads : null, cost = Number(t.cost) || 0;
  const leads = Math.round(Number(l ? l.count : t.leads) || 0), leadCost = Number(l ? l.cost : t.leadCost) || 0;
  const conv = Math.round(t.conv != null ? Number(t.conv) || 0 : ((r && r.adsets) || []).reduce((n, a) => n + (a && !a.isLead ? Number(a.conv) || 0 : 0), 0));
  return { leads, conv, cpl: leads ? Number(l ? l.cpl : t.cpl) || 0 : 0, leadOnly: cost > 0 && !Number(t.sales) && !Number(t.metaSales) && leadCost >= cost / 2, valued: !!l && l.valueSource === "manual" };
}
// 바꾼 뒤 이익이 얼마 늘었는지 금액으로 말해도 되는지: 마진율을 받았고, 상담 계정이면 신청 1건 가치도 받은 곳만 (가정한 값으로 낸 이익을 말하지 않게)
export const gainKnown = (a, r) => r.mode !== "profit" || (Number(a.margin_confirmed) === 1 && !(r.leads && r.leads.valueSource !== "manual"));
// 원이 아닌 돈으로 결제하는 계정: 화면 글의 '1,191원'을 '1,191 USD'로 (달러를 원으로 읽지 않게)
export const inCurrency = (html, cur) => (/^[A-Z]{3}$/.test(String(cur || "")) && cur !== "KRW" ? String(html).replace(/(\d[\d,]*)원/g, `$1 ${cur}`) : html);
const budgetOf = (v) => (v && typeof v === "object" && Number.isInteger(Number(v.daily_budget)) && Number(v.daily_budget) > 0 ? Number(v.daily_budget) : null);
export function checkReport(v) {
  if (!v || typeof v !== "object" || v.channel !== "meta") return { error: "메타 리포트가 아닙니다." };
  if (!v.totals || !v.period) return { error: "리포트 모양이 맞지 않습니다." };
  if (v.plan != null && !Array.isArray(v.plan)) return { error: "적용 목록 모양이 맞지 않습니다." };
  if (v.effects != null && !Array.isArray(v.effects)) return { error: "적용 효과 모양이 맞지 않습니다." };
  if (Array.isArray(v.effects)) v.effects = v.effects.filter((e) => e && typeof e === "object").slice(0, 30);
  for (const x of v.plan || []) {
    if (!x || !KINDS[x.kind] || !LEVELS[x.level] || !/^\d{5,25}$/.test(str(x.id))) return { error: "적용 목록 한 줄의 모양이 맞지 않습니다." };
    if (x.kind === "pause" && x.level === "campaign") return { error: "캠페인은 끄지 않습니다." };
    if (x.skip) continue;
    if (x.kind === "budget" && (!budgetOf(x.before) || !budgetOf(x.after))) return { error: "예산 줄에 전 · 후 금액이 없습니다." };
    if (x.kind === "budget" && Math.abs(budgetOf(x.after) - budgetOf(x.before)) > budgetOf(x.before) * 0.21) return { error: "예산은 한 번에 20% 넘게 바꾸지 않습니다." };
  }
  return { value: v };
}
// 화면에 보일 적용 줄: 건너뛰지 않은 것, id 는 '종류:대상'
export const pid = (x) => `${x.kind}:${x.id}`;
export const planItems = (report) => (Array.isArray(report && report.plan) ? report.plan : []).filter((x) => x && !x.skip && x.after);
export const skipped = (report) => (Array.isArray(report && report.plan) ? report.plan : []).filter((x) => x && x.skip);
export const showVal = (kind, v) => kind === "pause" ? (v === "PAUSED" ? "꺼짐" : v === "ACTIVE" ? "켜짐" : str(v)) : won(v);

// ---------- 메타 API ----------
export async function hmacHex(secret, data) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const missingKeys = (env) => (str(env.META_ACCESS_TOKEN) ? [] : ["META_ACCESS_TOKEN"]);
export class MetaError extends Error {
  constructor(code, message, subcode) { super(message); this.code = code; this.subcode = subcode; }
}
export function hintOf(e) {
  const c = Number(e && e.code);
  if (c === 190) return `메타 토큰이 만료됐거나 잘못됐습니다. 키와 연결에서 메타 토큰을 새로 넣어 주세요.${e && e.message ? ` (메타 설명: ${String(e.message).slice(0, 160)})` : ""}`;
  if (c === 200 || c === 10 || c === 294) return `이 토큰에 이 일을 할 권한이 없습니다.${e && e.message ? ` (메타 설명: ${String(e.message).slice(0, 200)}${e.subcode ? `, 코드 ${Number(e.subcode)}` : ""})` : ""}`;
  if (c === 100) return `메타에서 이 캠페인 · 광고세트 · 소재를 찾지 못했습니다 (지워졌을 수 있음).${e && e.message ? ` (메타 설명: ${String(e.message).slice(0, 160)})` : ""}`;
  if (c === 17 || c === 4 || c === 613 || c === 80004) return "메타 요청 한도에 걸렸습니다. 잠시 뒤 다시 눌러 주세요.";
  return `메타가 거절했습니다${e && e.message ? `: ${String(e.message).slice(0, 160)}` : ""}`;
}
// 연습용(샌드박스) 광고 계정은 그 계정 전용 토큰으로만 들어갈 수 있다. 진짜 토큰이 권한 없음(200 · 10 · 294)으로
// 막히고 연습용 토큰이 있으면 한 번만 그 토큰으로 다시 묻는다. 진짜 계정은 진짜 토큰이 되므로 다시 묻지 않는다.
export async function graph(env, method, path, params = {}, opts = {}) {
  try { return await graphWith(env, str(env.META_ACCESS_TOKEN), method, path, params, opts); }
  catch (e) {
    const sb = str(env.META_SANDBOX_TOKEN);
    // 100/33: "그 객체가 없거나 권한이 없어 못 엶" (권한 없는 계정에 쓰기를 하면 이렇게 옴)
    const denied = [200, 10, 294].includes(Number(e && e.code)) || (Number(e && e.code) === 100 && Number(e && e.subcode) === 33);
    if (!sb || !(e instanceof MetaError) || !denied) throw e;
    return graphWith(env, sb, method, path, params, opts);
  }
}
export async function graphWith(env, token, method, path, params = {}, opts = {}) {
  if (!token) throw new MetaError(0, "메타 토큰이 없습니다.");
  // 토큰은 주소가 아니라 머리말로 (주소는 로그 · 오류 메시지에 남기 쉬움). 주소에는 서명(appsecret_proof)만
  const p = new URLSearchParams(params);
  if (str(env.META_APP_SECRET)) p.set("appsecret_proof", await hmacHex(str(env.META_APP_SECRET), token));
  const url = `${GRAPH}/${VERSION}/${path}`;
  const fx = opts.fetchImpl || fetch;
  const auth = { authorization: `Bearer ${token}` };
  const r = method === "GET" ? await fx(`${url}?${p}`, { method, headers: auth })
    : await fx(url, { method, headers: { ...auth, "content-type": "application/x-www-form-urlencoded" }, body: p.toString() });
  const note = opts.onNotice && r.headers && r.headers.get("x-ad-api-version-warning");      // 우리가 쓰는 규격이 곧 끝나거나 이미 끝났다는 메타의 알림
  if (note) opts.onNotice(str(note));
  let j = {};
  try { j = await r.json(); } catch { j = {}; }
  if (!r.ok || j.error) throw new MetaError((j.error && j.error.code) || r.status, (j.error && (j.error.error_user_msg || j.error.message)) || `HTTP ${r.status}`, j.error && j.error.error_subcode);
  return j;
}
// 토큰이 언제 끝나나 (읽기만): { never } 만료 없음 · { at } 끝나는 시각 · null 알 수 없음 (앱 담당자의 토큰이 아니면 메타가 알려 주지 않음)
// 토큰 값이 주소에 남지 않게 본문으로 보냄 (method=get 이라 메타는 읽기로 처리). 이 방식(method)은 v28 에서 없어진다고 함: 올릴 때 다시 볼 것
export const TOKEN_WARN_DAYS = 7;
export async function tokenExpiry(env, opts = {}) {
  try {
    const d = (await graph(env, "POST", "debug_token", { method: "get", input_token: str(env.META_ACCESS_TOKEN) }, opts)).data;
    if (!d || d.expires_at == null || !Number.isFinite(Number(d.expires_at))) return null;
    return Number(d.expires_at) === 0 ? { never: true } : { at: Number(d.expires_at) * 1000 };
  } catch { return null; }
}
export function expiryWarning(x, now = Date.now()) {
  if (!x || !x.at || x.at - now > TOKEN_WARN_DAYS * DAY) return "";
  const h = Math.floor((x.at - now) / 3600e3), when = new Date(x.at + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
  return `메타 토큰이 ${h < 1 ? "곧" : h < 48 ? `${h}시간 뒤` : `${Math.floor(h / 24)}일 뒤`}(${when}) 끝납니다. 끝나면 매일 아침 분석이 멈춥니다. 메타의 액세스 토큰 디버거에서 '액세스 토큰 연장'을 눌러 받은 새 토큰을 설정 · 보안 → 열쇠 칸에 넣어 주세요.`;
}
// 토큰이 볼 수 있는 광고 계정 (읽기만, 100개까지)
export async function discoverAccounts(env, opts = {}) {
  if (missingKeys(env).length) return { error: "메타 토큰이 없습니다. 운영사 콘솔의 키와 연결에 넣어 주세요." };
  let j;
  const ask = (more) => graph(env, "GET", "me/adaccounts", { fields: `account_id,name,account_status,currency${more}`, limit: "100" }, opts);
  // 최근 28일에 광고비를 썼는지도 함께. 성과를 못 읽는 계정이 섞이면 목록만 받는다
  try { j = await ask(",insights.date_preset(last_28d){spend}").catch((e) => { if (Number(e && e.code) === 190) throw e; return ask("").then((r) => ({ ...r, bare: true })); }); }
  catch (e) { return { error: hintOf(e) }; }
  const accounts = (Array.isArray(j.data) ? j.data : []).map((a) => ({ id: digits(a.account_id || a.id), name: str(a.name).slice(0, 100),
    status: Number(a.account_status) || 0, currency: str(a.currency).slice(0, 5),
    ...(j.bare ? {} : { active: ((a.insights && a.insights.data) || []).some((x) => Number(x && x.spend) > 0) }) })).filter((a) => a.id)
    .sort((a, b) => (b.active === true) - (a.active === true));
  return { accounts, more: !!(j.paging && j.paging.next) };
}
// 연결 확인: 열쇠를 넣은 뒤 어디서 막혔는지 한 줄씩 (읽기만, 바꾸는 요청 없음)
export const ACCT_STATUS = { 1: "운영 중", 2: "비활성", 3: "결제 문제", 7: "검토 중", 8: "정산 대기", 9: "유예", 100: "닫는 중", 101: "닫힘" };
const CHECK_MAX = 20;
// 토큰에 광고를 '바꿀' 권한이 있는지. 화면을 열 때마다 메타에 묻지 않게 마지막으로 본 결과를 적어 둠 (매일 아침 · 연결 확인 때)
export const WRITE_KEY = "meta_write";
const saveWrite = (db, ok, now) => D.setSetting(db, WRITE_KEY, JSON.stringify({ ok, at: new Date(now).toISOString() }));
export async function writeState(db) {
  try { const v = JSON.parse((await D.getSetting(db, WRITE_KEY)) || "null"); return v && typeof v.ok === "boolean" ? v : null; } catch { return null; }
}
async function grantedPerms(env, opts) {
  const j = await graph(env, "GET", "me/permissions", {}, opts);
  return new Set((Array.isArray(j.data) ? j.data : []).filter((x) => x && x.status === "granted").map((x) => str(x.permission)));
}
// 자동 관리 준비 상태: 스스로 바꾸려면 무엇이 더 필요한지. ok 가 null 이면 아직 알 수 없음
export function autoReady(account, { idle = "", report = null, write = null, paused = false } = {}) {
  const real = report && !(report.account && report.account.demo) ? report : null, live = !!real && !idle, halt = live && (real.alerts || []).some((x) => x && x.type === "stopped");
  const out = [
    { ok: live && !halt, title: halt ? "광고가 멈춰 있습니다" : live ? "광고가 돌고 있고 매일 분석합니다" : idle ? "광고를 쉬고 있습니다" : "아직 분석이 없습니다",
      how: halt ? "위의 멈춤 알림부터 풀어 주세요. 광고가 나가야 관리할 것이 생깁니다." : live ? "" : idle ? "나가는 광고가 없어 관리할 것이 없습니다. 메타 광고 관리자에서 광고를 켜면 다음 아침부터 분석합니다." : "다음 아침 분석을 기다리거나 '지금 분석'을 눌러 주세요." },
    { ok: write ? write.ok : null, title: !write ? "광고를 바꿀 권한은 아직 확인하지 못했습니다" : write.ok ? "광고를 바꿀 권한이 있습니다" : "광고를 바꿀 권한이 없습니다",
      how: !write ? "위의 '연결 확인'을 누르면 바로 알 수 있습니다." : write.ok ? "" : "메타 앱 심사에서 광고 관리 권한(ads_management)을 받은 뒤, 그 권한을 넣은 토큰으로 바꿔 주세요. 그 전까지는 분석과 제안만 합니다. 이미 바꿨다면 '연결 확인'을 눌러 주세요." },
    { ok: Number(account.margin_confirmed) === 1, title: Number(account.margin_confirmed) === 1 ? "마진율을 넣었습니다" : "마진율이 없습니다",
      how: Number(account.margin_confirmed) === 1 ? "" : "얼마가 남는지 알아야 손해인지 판단합니다. 아래 계정 설정에 넣어 주세요." },
    { ok: live ? real.mode === "profit" : null, title: !live ? "구매 · 상담이 잡히는지는 광고가 돌아야 알 수 있습니다" : real.mode === "profit" ? "구매 · 상담이 잡히고 있습니다" : "구매 · 상담이 잡히지 않습니다",
      how: live && real.mode !== "profit" ? "홈페이지의 픽셀을 확인해 주세요. 결과를 모르면 무엇을 줄일지 정할 수 없습니다." : "" },
  ];
  if (live && real.leads) out.push(real.leads.valueSource === "manual" ? { ok: true, title: "상담 1건 가치를 넣었습니다", how: "" } : { ok: false, title: "상담 1건 가치가 없습니다", how: "계약률 × 계약 금액입니다. 아래 계정 설정에서 모집 홈페이지를 고르고 계약 1건 매출을 넣으면 실제 계약으로 셈해 드립니다. 어림한 값을 직접 넣어도 됩니다." });
  const lv = Number(account.auto_level) || 0;
  out.push({ ok: lv > 0, title: lv ? `자동 운영을 켰습니다 (${AUTO_LEVELS[lv] || ""})` : "자동 운영이 꺼져 있습니다", how: lv ? "" : "꺼져 있으면 제안만 하고, 사람이 적용을 눌러야 바뀝니다. 광고주 동의를 받은 뒤 아래 계정 설정에서 켜 주세요." });
  if (paused) out.push({ ok: false, title: "자동 운영을 전체 멈춤으로 해 두었습니다", how: "네이버 광고 자동 운영 화면에서 다시 켜 주세요." });
  return out;
}
export async function checkConnection(env, db, opts = {}, now = Date.now()) {
  const steps = [];
  const fail = (text) => { steps.push({ ok: false, text }); return { ok: false, steps }; };
  if (missingKeys(env).length) return fail("메타 토큰이 없습니다. 운영사 콘솔의 키와 연결에 META_ACCESS_TOKEN 을 넣어 주세요.");
  try {
    let old = "";
    const me = await graph(env, "GET", "me", { fields: "id,name" }, { ...opts, onNotice: (x) => { old = x; } });
    steps.push({ ok: true, text: `토큰 정상${me.name ? ` (${str(me.name).slice(0, 60)})` : ""}` });
    if (old) steps.push({ ok: true, warn: true, text: `메타 연결 규격(${VERSION})이 낡아 메타가 새 규격으로 바꿔 처리하고 있습니다. 당장 멈추지는 않지만 개발 담당에게 규격을 올려 달라고 해 주세요. (메타 설명: ${old.slice(0, 160)})` });
  } catch (e) {
    // 토큰 값은 보이지 않고, 길이와 앱 시크릿 유무만 (잘려 붙여졌는지 · 서명 문제인지 가리려고)
    const info = ` 넣은 토큰 길이 ${str(env.META_ACCESS_TOKEN).length}자, 앱 시크릿 ${str(env.META_APP_SECRET) ? "있음" : "없음"}.`;
    return fail(`토큰으로 메타에 들어가지 못했습니다: ${hintOf(e)}${info}`);
  }
  const exp = await tokenExpiry(env, opts), soon = expiryWarning(exp, now);
  if (soon) steps.push({ ok: false, text: soon });
  else if (exp) steps.push({ ok: true, text: exp.never ? "토큰 만료일 없음: 다시 넣지 않아도 됩니다." : `토큰은 ${new Date(exp.at + 9 * 3600e3).toISOString().slice(0, 10)}까지 쓸 수 있습니다. 끝나기 ${TOKEN_WARN_DAYS}일 전부터 메일로 알려 드립니다.` });
  if (!str(env.META_APP_SECRET)) steps.push({ ok: true, warn: true, text: "앱 시크릿(META_APP_SECRET)이 없습니다. 없어도 되지만 넣으면 토큰이 새도 남이 쓰기 어려워집니다." });
  try {
    const granted = await grantedPerms(env, opts);
    await saveWrite(db, granted.has("ads_management"), now);
    if (granted.has("ads_management")) steps.push({ ok: true, text: "광고 관리 권한(ads_management) 있음: 미리보기 · 적용 · 되돌리기를 쓸 수 있습니다." });
    else if (granted.has("ads_read")) steps.push({ ok: false, text: "광고 읽기 권한만 있습니다. 분석은 되지만 적용은 안 됩니다. 토큰을 만들 때 ads_management 를 체크해 주세요." });
    else steps.push({ ok: false, text: "광고 권한이 없습니다. 토큰을 만들 때 ads_management · ads_read 를 체크해 주세요." });
  } catch (e) { steps.push({ ok: true, warn: true, text: `권한 목록은 읽지 못했습니다 (시스템 사용자 토큰은 그럴 수 있음): ${hintOf(e)}` }); }
  if (str(env.META_SANDBOX_TOKEN)) {
    try {
      const j = await graphWith(env, str(env.META_SANDBOX_TOKEN), "GET", "me/permissions", {}, opts);
      const g = (Array.isArray(j.data) ? j.data : []).filter((x) => x && x.status === "granted").map((x) => str(x.permission)).filter((x) => /^[a-z_]{2,60}$/.test(x));
      steps.push({ ok: true, warn: !g.includes("pages_manage_ads"), text: `연습용 토큰 권한: ${g.join(", ") || "없음"}${g.includes("pages_manage_ads") ? "" : " (페이지 광고를 만들려면 pages_manage_ads · pages_show_list 가 필요)"}` });
    } catch (e) { steps.push({ ok: false, text: `연습용 토큰으로 메타에 들어가지 못했습니다: ${hintOf(e)}` }); }
  }
  const accounts = (await listAccounts(db)).filter((a) => a.managed);
  if (!accounts.length) steps.push({ ok: true, warn: true, text: "분석 중인 메타 계정이 아직 없습니다. '토큰으로 볼 수 있는 계정 불러오기'로 추가해 주세요." });
  for (const a of accounts.slice(0, CHECK_MAX)) {
    const name = a.name || `act_${a.account_id}`;
    try {
      const x = await graph(env, "GET", `act_${a.account_id}`, { fields: "name,account_status" }, opts);
      const st = Number(x.account_status) || 0, cuts = await metaCuts(db);
      if (cuts[digits(a.account_id)]) { delete cuts[digits(a.account_id)]; await saveCuts(db, cuts); }      // 다시 읽히면 '오늘 할 일'에서도 바로 지움
      const rep = await getReport(db, a.account_id);
      const gen = Date.parse((rep && rep.generatedAt) || "");
      const fresh = Number.isFinite(gen) && now - gen < STALE_HOURS * 3600 * 1000;
      const idle = !fresh && !(st && st !== 1) && await idleAt(db, a.account_id, now);
      if (idle) steps.push({ ok: true, text: `${name}: 접근 가능, 최근 28일 광고가 없어 쉬는 중입니다. 광고를 시작하면 다음 아침부터 분석합니다.` });
      else if (st && st !== 1) steps.push({ ok: false, text: `${name}: 계정 상태가 '${ACCT_STATUS[st] || st}' 입니다. 메타 광고 관리자에서 먼저 풀어 주세요.` });
      else steps.push({ ok: true, warn: !fresh, text: `${name}: 접근 가능${fresh ? ", 오늘 분석 있음" : ", 아직 오늘 분석이 안 올라옴 (내일 아침 자동 실행 뒤 확인)"}` });
    } catch (e) { steps.push({ ok: false, text: `${name}: 이 토큰으로 계정을 읽지 못했습니다. 비즈니스 설정에서 시스템 사용자에게 이 광고 계정을 배정해 주세요. (${hintOf(e)})` }); }
  }
  if (accounts.length > CHECK_MAX) steps.push({ ok: true, warn: true, text: `계정이 많아 앞의 ${CHECK_MAX}곳만 확인했습니다.` });
  return { ok: steps.every((s) => s.ok), steps };
}
const live = (env, id, opts) => graph(env, "GET", id, { fields: "id,name,status,effective_status,daily_budget" }, opts);

// ---------- 적용 ----------
const valOf = (x, side) => x.kind === "pause" ? str((x[side] || {}).status) : budgetOf(x[side]);
async function alreadyDone(db, id, proposalId) {
  return !!(await D.first(db, "SELECT id FROM meta_actions WHERE account_id=? AND proposal_id=? AND undone_at=''", digits(id), proposalId));
}
// 미리보기(preview) 또는 적용. expected = 미리보기에서 본 '후' 값 (그 사이 계획이 바뀌었으면 멈춤)
export async function applyItem(env, db, account, report, { id, preview, expected, by }, opts = {}) {
  if (missingKeys(env).length) return { error: "메타 토큰이 없습니다. 운영사 콘솔의 키와 연결에 넣어 주세요." };
  if (!report) return { error: "리포트가 없습니다." };
  if (report.account && report.account.demo) return { error: "연습용 가상 데이터 리포트라 메타에 반영하지 않습니다." };
  if (report.generatedAt && Date.now() - Date.parse(report.generatedAt) > 3 * DAY) return { error: "리포트가 사흘 넘게 지났습니다. 다음 자동 실행 뒤 새 리포트로 다시 판단해 주세요." };
  const x = planItems(report).find((p) => pid(p) === id);
  if (!x) return { error: "적용할 줄을 찾지 못했습니다." };
  const proposalId = `${report.generatedAt || ""}|${id}`;
  if (await alreadyDone(db, account.account_id, proposalId)) return { error: "이 리포트에서 이미 반영한 줄입니다." };
  let cur;
  try { cur = await live(env, x.id, opts); } catch (e) { return { error: hintOf(e) }; }
  if (cur.status !== "ACTIVE" || (cur.effective_status && cur.effective_status !== "ACTIVE")) return { error: `지금 켜져 있지 않습니다 (${cur.effective_status || cur.status}). 바꾸지 않습니다.` };
  const before = x.kind === "pause" ? "ACTIVE" : Number(cur.daily_budget) || 0;
  const after = valOf(x, "after");
  if (x.kind === "budget" && before !== valOf(x, "before")) return { error: `그 사이 메타의 하루 예산이 바뀌었습니다 (리포트 ${won(valOf(x, "before"))} · 지금 ${won(before)}). 다음 리포트에서 다시 판단합니다.` };
  const label = `${LEVELS[x.level]} '${x.name}' ${KINDS[x.kind]}: ${showVal(x.kind, before)} → ${showVal(x.kind, after)}`;
  if (preview) return { preview: true, label, before, after, why: x.why || "", budget: Number(cur.daily_budget) || 0 };
  if (String(expected) !== String(after)) return { error: "미리보기와 값이 달라졌습니다. 다시 미리보기를 눌러 주세요." };
  try {
    await graph(env, "POST", x.id, x.kind === "pause" ? { status: "PAUSED" } : { daily_budget: String(after) }, opts);
  } catch (e) { return { error: hintOf(e) }; }
  const ins = await D.run(db, `INSERT INTO meta_actions (account_id, proposal_id, obj_id, level, kind, name, before_v, after_v, by_name, done_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    digits(account.account_id), proposalId, x.id, x.level, x.kind, str(x.name).slice(0, 200), String(before), String(after), str(by).slice(0, 40), new Date().toISOString());
  await D.run(db, "DELETE FROM settings WHERE key='ads_todo_cache'").catch(() => {});   // 운영사 첫 화면 '할 일' 숫자를 다시 세게
  return { ok: true, label, actionId: Number(ins && ins.meta && ins.meta.last_row_id) || 0 };
}
// 되돌리기: 끈 것은 다시 켜고, 예산은 이전 값으로. 메타 값이 우리가 바꾼 그대로일 때만
export async function undoAction(env, db, account, actionId, by, opts = {}) {
  if (missingKeys(env).length) return { error: "메타 토큰이 없습니다." };
  const a = await D.first(db, "SELECT * FROM meta_actions WHERE id=? AND account_id=?", Number(actionId) || 0, digits(account.account_id));
  if (!a) return { error: "기록을 찾지 못했습니다." };
  if (a.undone_at) return { error: "이미 되돌렸습니다." };
  if (Date.now() - Date.parse(a.done_at) > UNDO_DAYS * DAY) return { error: `${UNDO_DAYS}일이 지나 되돌리지 않습니다. 메타 광고 관리자에서 직접 바꿔 주세요.` };
  let cur;
  try { cur = await live(env, a.obj_id, opts); } catch (e) { return { error: hintOf(e) }; }
  const now = a.kind === "pause" ? cur.status : String(Number(cur.daily_budget) || 0);
  if (now !== a.after_v) return { error: `그 사이 메타에서 다른 손으로 바뀌었습니다 (지금 ${showVal(a.kind, a.kind === "pause" ? now : Number(now))}). 되돌리지 않습니다.` };
  try {
    await graph(env, "POST", a.obj_id, a.kind === "pause" ? { status: "ACTIVE" } : { daily_budget: a.before_v }, opts);
  } catch (e) { return { error: hintOf(e) }; }
  await D.run(db, "UPDATE meta_actions SET undone_at=? WHERE id=?", new Date().toISOString(), a.id);
  await D.run(db, "DELETE FROM settings WHERE key='ads_todo_cache'").catch(() => {});
  return { ok: true, label: `${LEVELS[a.level] || ""} '${a.name}' 되돌림` };
}

// ---------- 자동 운영 (계정마다 켜야 동작, 기본 꺼짐) ----------
// 아침 분석이 리포트를 올린 직후, 사람이 누르는 것과 똑같이 미리보기(지금 값 확인) → 적용. 기록에 '자동 운영'으로 남아 되돌릴 수 있다.
//   1 손해 줄이기만: 손해 나는 광고세트 · 소재 끄기, 하루 예산 내리기
//   2 예산 옮기기까지: 최근 30일 자동으로 줄인 금액 안에서만 잘 되는 광고세트 · 캠페인의 예산을 올림 (하루 예산 총액은 처음보다 늘지 않음)
export const AUTO_BY = "자동 운영";
export const AUTO_LEVELS = ["꺼짐", "손해 줄이기만", "예산 옮기기까지"];
export const AUTO_MAX_PER_DAY = 5, AUTO_MAX_PAUSE = 2, AUTO_WARM_DAYS = 7, AUTO_GAP_DAYS = 7;
// 자동 운영이 스스로 되돌린 기록 번호 (사람이 되돌린 것과 구분: 사람 것은 다시 건드리지 않고, 스스로 되돌린 것은 줄이기 · 끄기는 다시 할 수 있음)
export const backKey = (id) => `meta_auto_back:${digits(id)}`;
async function backIds(db, id) {
  try { const v = JSON.parse((await D.getSetting(db, backKey(id))) || "[]"); return Array.isArray(v) ? v.map(Number) : []; } catch { return []; }
}
export const autoKey = (id) => `meta_auto:${digits(id)}`;
export async function autoState(db, id) {
  try { return JSON.parse((await D.getSetting(db, autoKey(id))) || "null"); } catch { return null; }
}
// 자동 운영을 통째로 쉬어야 하는 이유 (없으면 빈 글자)
export function autoStop(account, report) {
  if (report.mode !== "profit") return "구매 · 상담이 잡히지 않아 이익으로 판단할 수 없음";
  if (Number(account.margin_confirmed) !== 1) return "마진율을 아직 넣지 않음";
  if (report.leads && report.leads.valueSource !== "manual") return "상담 1건 가치를 아직 넣지 않음";
  if (report.tracking && report.tracking.suspect) return report.tracking.lead ? "상담 신청이 갑자기 안 잡혀 신청서 · 추적 고장이 의심됨" : "구매 추적 고장이 의심됨";
  if ((Array.isArray(report.alerts) ? report.alerts : []).some((a) => a && a.level === "높음")) return "급한 이상 신호가 있어 사람이 먼저 확인";
  return "";
}
// 끄면 광고가 통째로 멈추는지: 같은 묶음(계정의 광고세트 · 광고세트의 소재)에 켜진 것이 이것 말고 또 있어야 끔
async function othersOn(env, account, x, opts) {
  const parent = x.level === "adset" ? `act_${digits(account.account_id)}/adsets` : `${str((await graph(env, "GET", x.id, { fields: "adset_id" }, opts)).adset_id)}/ads`;
  const j = await graph(env, "GET", parent, { fields: "id", effective_status: JSON.stringify(["ACTIVE"]), limit: "50" }, opts);
  return (Array.isArray(j.data) ? j.data : []).some((o) => o && str(o.id) !== str(x.id));
}
// 예산이 캠페인에 걸린 광고세트를 끌 때: 캠페인에서 마지막으로 켜진 것이면 캠페인 예산이 통째로 안 나가므로 그만큼이 아낀 돈.
// 다른 세트가 켜져 있으면 메타가 그쪽으로 돌려 쓰므로 아낀 돈은 없다. 확인하지 못하면 0 으로 본다.
const campOn = async (env, camp, opts) => ((await graph(env, "GET", `${camp}/adsets`, { fields: "id", effective_status: JSON.stringify(["ACTIVE"]), limit: "50" }, opts)).data || []).map((o) => str(o && o.id));
async function campFreed(env, id, opts) {
  try {
    const camp = digits((await graph(env, "GET", id, { fields: "campaign_id" }, opts)).campaign_id);
    if (!camp || (await campOn(env, camp, opts)).some((o) => o !== str(id))) return null;
    const c = await live(env, camp, opts), v = Number(c.daily_budget) || 0;
    return c.status === "ACTIVE" && v > 0 ? { camp, v } : null;
  } catch { return null; }
}
// 옮길 수 있는 돈: 최근 30일 자동 운영이 줄인 하루 예산에서 이미 올린 것을 뺀 나머지.
// 그날 줄인 돈만 옮길 수 있게 하면, 끈 다음 날부터 잘되는 광고도 영영 늘리지 못해 예산이 줄기만 한다.
// 줄인 것이 지금도 그대로일 때만 셈한다 (사람이 되돌렸거나 메타에서 다시 켜고 올렸으면 그 돈은 이미 쓰고 있음).
export const poolKey = (id) => `meta_auto_pool:${digits(id)}`;
async function poolOf(env, db, account, recent, now, opts) {
  let list = [];
  try { const v = JSON.parse((await D.getSetting(db, poolKey(account.account_id))) || "[]"); list = Array.isArray(v) ? v : []; } catch {}
  list = list.filter((x) => x && Number.isFinite(Number(x.v)) && now - Date.parse(x.at) < UNDO_DAYS * DAY);
  const old = list.slice();       // 방금 줄인 것은 메타에 다시 묻지 않음 (반영이 몇 초 늦게 보일 수 있음)
  return { free: async () => {
    let sum = 0;
    const now2 = new Map();
    for (const x of old) {
      const v = Number(x.v);
      if (v < 0) { sum += v; continue; }
      const r = recent.find((a) => Number(a.id) === Number(x.id));
      if (r && r.undone_at) continue;
      if (!now2.has(x.obj)) now2.set(x.obj, await live(env, x.obj, opts).catch(() => null));
      const o = now2.get(x.obj);
      if (x.camp && (await campOn(env, x.camp, opts).catch(() => ["?"])).length) continue;       // 그 캠페인에서 다른 세트가 다시 돌면 그 돈은 쓰는 중
      if (o && (x.kind === "pause" ? o.status !== "ACTIVE" : o.status !== "ACTIVE" || Number(o.daily_budget) <= Number(x.to))) sum += v;
    }
    return sum;
  }, add: async (x) => { list.push({ at: new Date(now).toISOString(), ...x }); await D.setSetting(db, poolKey(account.account_id), JSON.stringify(list.slice(-200))); } };
}
export async function autoApply(env, db, account, report, opts = {}) {
  const level = Number(account && account.auto_level) || 0;
  if (!level || !account.managed || !report || (report.account && report.account.demo)) return null;
  const now = Date.now(), out = { at: new Date(now).toISOString(), done: [], held: [], stop: "" };
  const finish = async () => { await D.setSetting(db, autoKey(account.account_id), JSON.stringify(out)); return out; };
  const { AUTOPILOT_PAUSE_KEY, holidayRest } = await import("./ads.js");
  const rest = holidayRest(env, opts.today);
  out.stop = (await D.getSetting(db, AUTOPILOT_PAUSE_KEY)) === "1" ? "운영사가 자동 운영을 전체 멈춤"
    : missingKeys(env).length ? "메타 토큰이 없음" : autoStop(account, report) || rest.stop;
  if (out.stop) return finish();
  const iso = (days) => new Date(now - days * DAY).toISOString();
  const recent = await D.all(db, "SELECT id, obj_id, kind, name, before_v, after_v, by_name, done_at, undone_at FROM meta_actions WHERE account_id=? AND done_at > ?", digits(account.account_id), iso(UNDO_DAYS));
  const today = recent.filter((r) => r.by_name === AUTO_BY && r.done_at > iso(20 / 24));
  const backs = await backIds(db, account.account_id);
  let left = AUTO_MAX_PER_DAY - today.length - recent.filter((r) => backs.includes(Number(r.id)) && r.undone_at > iso(20 / 24)).length, pauses = AUTO_MAX_PAUSE - today.filter((r) => r.kind === "pause").length;
  const pool = await poolOf(env, db, account, recent, now, opts);
  let freed = 0, saved = null, errors = 0;       // freed: 이번에 줄인 돈. saved: 전에 줄여 남은 돈, 처음 늘리려 할 때 한 번 셈
  const sm = report.effectsSummary || {}, onAt = Date.parse(account.auto_on_at || "");
  const noUp = level < 2 ? "자동 운영이 '손해 줄이기만'" : !Number.isFinite(onAt) || now - onAt < AUTO_WARM_DAYS * DAY ? "켠 뒤 첫 주는 손해 줄이기만"
    : Number(sm.worse) > Number(sm.better || 0) ? "그동안 바꾼 것 중 나빠진 것이 더 많아 늘리기는 쉼" : "";
  const up = (x) => x.kind === "budget" && budgetOf(x.after) > budgetOf(x.before);
  // 스스로 늘린 예산이 7일 넘게 재 보니 손해였으면 원래대로 (예산이 줄기만 하므로 안전). 되돌려 남은 돈은 다른 곳에 옮기지 않는다.
  // 줄이거나 끈 것이 나빠졌으면 다시 돈을 더 쓰는 일이라 사람에게 남긴다. 사람이 바꾼 것은 건드리지 않는다.
  for (const e of Array.isArray(report.effects) ? report.effects : []) {
    const r = e.verdict === "나빠짐" && Number(e.days) >= AUTO_GAP_DAYS && recent.find((x) => Number(x.id) === Number(e.actionId));
    if (!r || r.by_name !== AUTO_BY || r.undone_at || recent.some((x) => x.obj_id === r.obj_id && !x.undone_at && x.done_at > r.done_at)) continue;
    const hold = (why) => out.held.push({ id: `undo:${r.id}`, name: str(r.name).slice(0, 100), why: str(why).slice(0, 200) });
    if (r.kind !== "budget" || Number(r.after_v) <= Number(r.before_v)) { hold(`${r.kind === "pause" ? "끈" : "줄인"} 뒤 이익이 줄었음, '적용 효과'에서 되돌릴지 사람이 확인`); continue; }
    if (left <= 0) { hold(`하루 ${AUTO_MAX_PER_DAY}건까지`); continue; }
    if (errors >= 3) { hold("메타 오류가 이어져 오늘은 멈춤"); continue; }
    const u = await undoAction(env, db, account, r.id, AUTO_BY, opts);
    if (u.error) { if (/메타가 거절|토큰|한도|권한/.test(u.error)) errors++; hold(u.error); continue; }
    left--;
    r.undone_at = new Date().toISOString();
    backs.push(Number(r.id));
    await D.setSetting(db, backKey(account.account_id), JSON.stringify(backs.slice(-200)));
    out.done.push(`${u.label}: 늘린 뒤 ${Number(e.days)}일 동안 이익이 줄어${e.luck ? " (우연일 수 있지만 안전하게)" : ""} ${won(r.after_v)} → ${won(r.before_v)}`);
  }
  const deals = await contractStats(db, account, report);          // 상담 DB 의 계약: 메타가 모르는 결과로 한 번 더 거른다
  const mp = await getPace(db, account.account_id, now), tight = mp && (mp.state === "over" || mp.state === "fast");
  // 줄이기를 먼저 끝내야 옮길 돈이 정해진다
  const items = planItems(report).slice().sort((a, b) => Number(up(a)) - Number(up(b)));
  const ch = items.length ? await readChanges(env, db, account, opts, now).catch(() => null) || await changesState(db, account.account_id) : null;
  for (const x of items) {
    const hold = (why) => out.held.push({ id: pid(x), name: str(x.name).slice(0, 100), why: str(why).slice(0, 200) });
    const mine = recent.filter((r) => r.obj_id === str(x.id));
    const diff = up(x) ? budgetOf(x.after) - budgetOf(x.before) : 0;
    if (left <= 0) { hold(`하루 ${AUTO_MAX_PER_DAY}건까지`); continue; }
    if (errors >= 3) { hold("메타 오류가 이어져 오늘은 멈춤"); continue; }
    if (mine.some((r) => r.undone_at && !backs.includes(Number(r.id)))) { hold("사람이 되돌린 것이라 다시 바꾸지 않음"); continue; }
    if (diff > 0 && mine.some((r) => r.undone_at)) { hold(`늘렸다가 손해라 되돌린 것, ${UNDO_DAYS}일 동안 다시 늘리지 않음`); continue; }
    if (mine.some((r) => r.undone_at > iso(AUTO_GAP_DAYS))) { hold(`되돌린 지 ${AUTO_GAP_DAYS}일이 안 됨`); continue; }
    if (mine.some((r) => r.done_at > iso(AUTO_GAP_DAYS))) { hold(`바꾼 지 ${AUTO_GAP_DAYS}일이 안 됨`); continue; }
    const hand = ch && touchedByHand(ch.items, x.id);
    if (hand && now - Date.parse(hand.at) < AUTO_GAP_DAYS * DAY) { hold(`메타에서 사람이 직접 바꾼 지 ${AUTO_GAP_DAYS}일이 안 됨 (${hand.text})`); continue; }
    // 지난번에 늘린 것이 이익이었는지 잰 뒤에만 또 늘린다 (재는 데 8일, 간격은 7일이라 재기 전에 한 번 더 늘리던 것)
    const last = diff > 0 && mine.filter((r) => r.kind === "budget" && !r.undone_at && Number(r.after_v) > Number(r.before_v)).sort((a, b) => b.done_at.localeCompare(a.done_at))[0];
    const seen = last && (Array.isArray(report.effects) ? report.effects : []).find((e) => e && Number(e.actionId) === Number(last.id));
    if (last && !(seen && seen.verdict === "좋아짐")) { hold(seen ? `지난번에 늘린 뒤 이익이 늘지 않아 더 늘리지 않음 (${seen.verdict})` : "지난번에 늘린 결과를 아직 재는 중"); continue; }
    if (diff && noUp) { hold(noUp); continue; }
    if (diff > 0 && tight) { hold("이번 달 예산을 넘길 속도라 늘리지 않음"); continue; }
    const deal = contractHold(deals, x, up(x));
    if (deal) { hold(deal); continue; }
    if (diff > 0 && saved === null) saved = await pool.free();
    if (diff > 0 && diff > freed + saved) { hold("자동으로 줄인 금액보다 많이 올리게 됨"); continue; }
    if (x.kind === "pause" && rest.tail) { hold(`${rest.tail} 뒤 4주는 끄기를 쉼 (손님이 빠진 연휴가 판단 기간에 남아 있음)`); continue; }
    if (x.kind === "pause" && pauses <= 0) { hold(`끄기는 하루 ${AUTO_MAX_PAUSE}건까지`); continue; }
    if (x.kind === "pause") {
      try { if (!(await othersOn(env, account, x, opts))) { hold("이것까지 끄면 광고가 통째로 멈춤, 사람이 확인"); continue; } }
      catch (e) { errors++; hold(hintOf(e)); continue; }
    }
    const pv = await applyItem(env, db, account, report, { id: pid(x), preview: true, by: AUTO_BY }, opts);
    const whole = !pv.error && x.kind === "pause" && x.level === "adset" && !pv.budget ? await campFreed(env, x.id, opts) : null;
    const r = pv.error ? pv : await applyItem(env, db, account, report, { id: pid(x), expected: pv.after, by: AUTO_BY }, opts);
    if (r.error) { if (/메타가 거절|토큰|한도|권한/.test(r.error)) errors++; hold(r.error); continue; }
    left--;
    const v = x.kind === "pause" ? (x.level === "adset" ? pv.budget || (whole ? whole.v : 0) : 0) : pv.before - pv.after;      // 내리면 +, 올리면 -
    if (x.kind === "pause") pauses--;
    freed += v;
    if (v) await pool.add({ v, obj: str(x.id), kind: x.kind, to: x.kind === "pause" ? 0 : pv.after, id: r.actionId, ...(whole ? { camp: whole.camp } : {}) });
    out.done.push(r.label);
  }
  out.held = out.held.slice(0, 30);
  if (out.done.length) await D.logAudit(db, { associationId: null, userId: null, actorName: AUTO_BY, action: "meta.auto",
    detail: `act_${digits(account.account_id)}: ${out.done.length}건 자동 적용` }).catch(() => {});
  return finish();
}

// ---------- 자동 실행용 API (/ads/api/meta/…) ----------
export async function handleMetaApi({ env, db, path, method, request, readJson, jres }) {
  if (path === "/ads/api/meta/accounts") {
    if (method !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const rows = await listAccounts(db);
    const at = new Map((await D.all(db, "SELECT account_id, updated_at FROM meta_reports")).map((r) => [r.account_id, r.updated_at]));     // 예비 실행이 오늘 끝난 계정을 건너뛰게
    const idle = new Map((await D.all(db, "SELECT key, value FROM settings WHERE key LIKE 'meta_idle:%'")).map((r) => [r.key, r.value]));      // 쉬는 계정도 오늘 봤으면 다시 안 봄
    // 새 소재 문구 · 다시 시작 계획을 언제 만들었는지 (일주일에 한 번만 새로 만들게)
    const ideas = new Map((await D.all(db, "SELECT account_id, json_extract(json,'$.ideas.at') AS t FROM meta_reports")).map((r) => [r.account_id, r.t]));
    const start = new Map((await D.all(db, "SELECT key, json_extract(value,'$.at') AS t FROM settings WHERE key LIKE 'meta_start:%'")).map((r) => [r.key, r.t]));
    // 지난달 보고서가 이미 있는지. 그 뒤에 계정 설정(마진율 등)을 고쳤으면 없는 것으로 알려 새 설정으로 다시 만들게
    const made = await D.all(db, `SELECT m.account_id, MAX(m.month) AS m, m.json FROM meta_monthly m JOIN meta_accounts a ON a.account_id=m.account_id
      WHERE m.updated_at >= a.updated_at GROUP BY m.account_id`);
    const month = new Map(made.map((r) => [r.account_id, r.m]));
    // 8일에 숫자를 다시 맞출 때 이미 드린 '다음 달 할 일'을 그대로 두게 함께 알림 (MAX 와 같은 줄의 json)
    const next = new Map(made.map((r) => { try { return [r.account_id, JSON.parse(r.json).next]; } catch { return [r.account_id, []]; } }));
    return jres({ accounts: rows.map((a) => ({ accountId: a.account_id, name: a.name, managed: !!a.managed, month: month.get(a.account_id) || "", monthNext: next.get(a.account_id) || [], ideasAt: ideas.get(a.account_id) || "", startAt: start.get(startKey(a.account_id)) || "",
      reportAt: [at.get(a.account_id) || "", idle.get(idleKey(a.account_id)) || ""].sort()[1], settings: settingsOut(a) })) });
  }
  if (path === "/ads/api/meta/found") {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const body = await readJson(request, 65536);
    if (body.error) return jres({ error: body.error }, body.status);
    if (!body.value || !Array.isArray(body.value.accounts)) return jres({ error: "accounts 목록이 없습니다." }, 400);
    return jres({ ok: true, saved: (await saveFound(db, body.value.accounts)).length });
  }
  if (path === "/ads/api/meta/credentials") {
    // 운영사 콘솔 '열쇠 칸'의 메타 토큰, GitHub 에 또 넣지 않아도 되게. 꺼낼 때마다 기록을 남김 (값은 남기지 않음)
    if (method !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const { withStoredKeys } = await import("./keys.js");
    const k = await withStoredKeys(env, db, db);
    const out = {};
    for (const n of META_KEY_NAMES) if (str(k[n])) out[n] = str(k[n]);
    await D.logAudit(db, { associationId: null, userId: null, actorName: "자동 실행(연동 키)", action: "meta.credentials",
      detail: `메타 열쇠 ${Object.keys(out).length}개 꺼냄` }).catch(() => {});
    return jres(out);
  }
  // 자동 실행이 '적용 효과'를 재려고 읽는 반영 기록: 되돌리지 않은 것, 최근 30일
  const ma = path.match(/^\/ads\/api\/meta\/actions\/(\d{5,20})$/);
  if (ma) {
    if (method !== "GET") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    const since = new Date(Date.now() - UNDO_DAYS * 86400000).toISOString();
    const rows = await D.all(db, "SELECT * FROM meta_actions WHERE account_id=? AND undone_at='' AND done_at>=? ORDER BY id DESC LIMIT 100", digits(ma[1]), since);
    return jres({ actions: rows.map((x) => ({ id: x.id, objId: x.obj_id, level: x.level, kind: x.kind, name: x.name,
      before: x.kind === "pause" ? x.before_v : Number(x.before_v), after: x.kind === "pause" ? x.after_v : Number(x.after_v), doneAt: x.done_at })) });
  }
  const mm = path.match(/^\/ads\/api\/meta\/reports\/(\d{5,20})\/monthly\/([^/]+)$/);
  if (mm) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!validMonth(mm[2])) return jres({ error: "달은 YYYY-MM 형식이어야 합니다." }, 400);
    if (!(await getAccount(db, mm[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 메타 계정입니다." }, 404);
    const body = await readJson(request, REPORT_MAX_BYTES);
    if (body.error) return jres({ error: body.error }, body.status);
    const v = body.value;
    if (!v || typeof v !== "object" || v.channel !== "meta" || v.month !== mm[2] || !v.totals || !v.period) return jres({ error: "월간 보고서 모양이 맞지 않습니다." }, 400);
    await saveMonth(db, mm[1], mm[2], v);
    return jres({ ok: true });
  }
  const mi = path.match(/^\/ads\/api\/meta\/reports\/(\d{5,20})\/idle$/);
  if (mi) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getAccount(db, mi[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 메타 계정입니다." }, 404);
    const body = await readJson(request, 65536);
    if (body.error) return jres({ error: body.error }, body.status);
    const st = body.value && body.value.start;
    if (st && typeof st === "object" && Array.isArray(st.checks)) await D.setSetting(db, startKey(mi[1]), JSON.stringify(st));
    await saveIdle(db, mi[1]);
    await F.clearMediaFail(db, `m${mi[1]}`);
    return jres({ ok: true });
  }
  const mf = path.match(/^\/ads\/api\/meta\/reports\/(\d{5,20})\/fail$/);
  if (mf) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getAccount(db, mf[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 메타 계정입니다." }, 404);
    const body = await readJson(request, 2000);
    if (body.error) return jres({ error: body.error }, body.status);
    await F.saveMediaFail(db, `m${mf[1]}`, body.value);
    return jres({ ok: true });
  }
  const m = path.match(/^\/ads\/api\/meta\/reports\/(\d{5,20})$/);
  if (m) {
    if (method !== "PUT") return jres({ error: "지원하지 않는 요청입니다." }, 405);
    if (!(await getAccount(db, m[1]))) return jres({ error: "운영사 콘솔에 등록되지 않은 메타 계정입니다." }, 404);
    const body = await readJson(request, REPORT_MAX_BYTES);
    if (body.error) return jres({ error: body.error }, body.status);
    const r = checkReport(body.value);
    if (r.error) return jres({ error: r.error }, 400);
    if (!r.value.generatedAt) r.value.generatedAt = new Date().toISOString();
    const first = !(await getReport(db, m[1]));
    await saveReport(db, m[1], r.value);
    await F.clearMediaFail(db, `m${m[1]}`);
    await logTodo(db, m[1], r.value).catch(() => null);      // 할 일이 며칠째인지
    if (first) await sendFirstMail(env, db, await getAccount(db, m[1]), r.value).catch(() => 0);
    let mailed = false;
    try { mailed = await sendAlertMail(env, db, await getAccount(db, m[1]), r.value); } catch { mailed = false; }
    let auto = null;
    try {
      const { withStoredKeys } = await import("./keys.js");
      auto = await autoApply(await withStoredKeys(env, db, db), db, await getAccount(db, m[1]), r.value);
    } catch (e) { console.log("meta auto error", String((e && e.message) || e).slice(0, 200)); }
    return jres({ ok: true, plan: planItems(r.value).length, alertMailed: mailed, ...(auto ? { auto: { done: auto.done.length, held: auto.held.length, stopped: !!auto.stop } } : {}) });
  }
  return null;
}

// ---------- 매일 아침 분석이 멈추면 알림 ----------
// 메타 토큰은 만료되거나 비밀번호 · 권한이 바뀌면 조용히 끊긴다. 그러면 07:50 자동 실행이 실패해도 아무도 모른다.
// 하루 한 번(09:30 KST 뒤), 분석 대상 계정이 있을 때만: 토큰을 직접 시험하고, 오늘 리포트가 안 온 계정을 센다.
// 문제가 있으면 운영사(최고 관리자) 메일로 알리고, 메타 광고 화면 맨 위에도 띄운다(metaPages.js).
export const META_WATCH_KEY = "meta_watch";
const WATCH_AT = 9 * 60 + 30, STALE_HOURS = 30;
// 운영사가 콘솔을 열지 않아도 알아야 할 것. did: 지난 점검 뒤 자동 운영이 바꾼 것 · 되돌린 것, todo: 사람이 풀어야 할 것(거절 · 결제, 자동 운영이 남긴 것 · 쉬는 이유)
export async function watchNews(db, accounts, since, now = Date.now()) {
  const did = [], todo = [], from = new Date(since).toISOString(), rests = await restMap(db);
  let told = {};       // 낮 시간 감시가 이미 메일로 알린 것 (멈춤 · 급증)은 아침에 또 보내지 않음
  try { told = (JSON.parse((await D.getSetting(db, "meta_pulse")) || "null") || {}).told || {}; } catch {}
  for (const a of accounts) {
    const name = a.name || `act_${a.account_id}`;
    const val = (x, v) => showVal(x.kind, x.kind === "pause" ? v : Number(v));
    const backs = await backIds(db, a.account_id);
    const rows = await D.all(db, "SELECT * FROM meta_actions WHERE account_id=? AND by_name=? AND (done_at > ? OR undone_at > ?) ORDER BY id LIMIT 50", digits(a.account_id), AUTO_BY, from, from);
    for (const x of rows) {
      const what = `${name}: ${LEVELS[x.level] || "광고세트"} '${x.name}' ${KINDS[x.kind] || ""}`;
      if (x.done_at > from) did.push(`${what} ${val(x, x.before_v)} → ${val(x, x.after_v)}`);
      if (x.undone_at > from && backs.includes(Number(x.id))) did.push(`${what} ${val(x, x.after_v)} → ${val(x, x.before_v)} (늘린 뒤 손해라 되돌림)`);
    }
    const rep = await getReport(db, a.account_id), gen = Date.parse((rep && rep.generatedAt) || "");
    if (!rep || (rep.account && rep.account.demo) || !Number.isFinite(gen) || now - gen > STALE_HOURS * 3600 * 1000) continue;
    const dx = rep.diagnosis && Array.isArray(rep.diagnosis.todo) ? rep.diagnosis.todo : [];
    // 급한 이상 신호: 고객 메일에는 '담당자도 보고 있다'고 적히므로 담당자가 먼저 알아야 한다. 날마다 바뀌는 숫자는 적지 않음 (같은 일로 매일 보내지 않게)
    const sick = dx.some((x) => x && x.type === "health"), day = (v) => periodKo(str(v), str(v));
    for (const x of (quietReport(rests, `m${digits(a.account_id)}`, rep).alerts || [])) {
      if (!x || x.level !== "높음" || (x.type === "stopped" && (sick || told[`${digits(a.account_id)}:stopped`])) || (x.type === "spike" && told[`${digits(a.account_id)}:surge`])) continue;
      const lead = rep.tracking && rep.tracking.lead;
      todo.push(`${name}: ${x.type === "tracking" ? `${lead ? "상담 신청이" : "구매가"} 갑자기 잡히지 않습니다. 휴대폰으로 직접 ${lead ? "신청해" : "주문해"} 보고 ${lead ? "신청서 · 픽셀" : "픽셀 · 결제 완료 페이지 · 품절"}을 확인해 주세요. 고칠 때까지 광고 줄이기 · 끄기 판단은 보류합니다.`
        : x.type === "stopped" ? `${day(x.date)}부터 광고가 나가지 않고 있습니다. 결제 수단 · 광고 거절 · 캠페인 기간을 확인해 주세요. 일부러 쉬는 것이면 콘솔에서 '쉬는 중'으로 표시해 주세요.`
          : x.type === "spike" ? `${day(x.date)} 광고비가 평소보다 크게 늘었습니다. 예산을 일부러 올린 것이 아니면 메타 광고 관리자에서 예산을 확인해 주세요.` : str(x.title).slice(0, 150)}`);
    }
    for (const x of dx) if (x && x.type === "health") todo.push(`${name}: ${str(x.title).slice(0, 150)}. ${str(x.how).slice(0, 300)}`);
    for (const x of agedTodos(await todoLog(db, a.account_id), now)) todo.push(`${name}: ${x}`);
    for (const x of linkTodos(await linksState(db, a.account_id), now)) todo.push(`${name}: ${x}`);
    for (const x of contractTodos(await contractStats(db, a, rep))) todo.push(`${name}: ${x}`);
    const st = Number(a.auto_level) ? await autoState(db, a.account_id) : null;
    if (!st || now - Date.parse(st.at) > STALE_HOURS * 3600 * 1000) continue;
    if (st.stop) todo.push(`${name}: 자동 운영이 쉬었습니다. ${st.stop}`);
    for (const h of Array.isArray(st.held) ? st.held : []) if (/사람이 확인/.test(h.why)) todo.push(`${name}: '${h.name}' ${h.why}`);
  }
  // 등록하지 않아 아무도 보지 않는 계정에서 광고비가 나가는 것 (목록에서 뺀 곳은 말하지 않음)
  const { splitFound } = await import("./adsFound.js");
  const have = new Set((await listAccounts(db)).map((a) => a.account_id));
  const left = (await splitFound(db, "m", await foundAccounts(db, have))).found, run = left.filter((a) => a.active === true);
  for (const a of (await newAccounts(db, left)).filter((x) => x.active !== true).slice(0, 5)) todo.push(`새 광고 계정이 보입니다: ${a.name || "이름 없는 계정"}. 고객이 권한을 넘겨준 것이면 메타 광고 화면의 '아직 추가하지 않은 광고 계정'에서 추가해 주세요.`);
  if (run.length) todo.unshift(`등록하지 않은 광고 계정 ${run.length}곳에서 광고비가 나가고 있는데 분석도 감시도 하지 않고 있습니다: ${run.slice(0, 5).map((a) => a.name || "이름 없는 계정").join(", ")}${run.length > 5 ? " 외" : ""}. 우리 고객이면 메타 광고 화면에서 추가하고, 아니면 목록에서 빼 주세요.`);
  return { did, todo: todo.slice(0, 30) };
}
// 접근 권한이 풀린 계정과 그렇게 된 날 {번호: {at}}. 예전엔 '분석이 안 올라옴, 실행 기록을 보라'고만 날마다 나와 까닭을 알 수 없었다
const CUTS_KEY = "meta_cuts";
export async function metaCuts(db) {
  try { const v = JSON.parse((await D.getSetting(db, CUTS_KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export async function saveCuts(db, next) {
  if (JSON.stringify(next) !== JSON.stringify(await metaCuts(db))) await D.setSetting(db, CUTS_KEY, JSON.stringify(next));
}
// 이 계정을 읽을 수 있는지 (읽기만): true · false(권한이 풀림) · null(요청 한도 · 인터넷 문제라 모름)
const denied = (e) => e instanceof MetaError && ([200, 10, 294, 803].includes(Number(e.code)) || (Number(e.code) === 100 && Number(e.subcode) === 33));
export async function canRead(env, id, opts = {}) {
  let no = false;
  for (const t of [str(env.META_ACCESS_TOKEN), str(env.META_SANDBOX_TOKEN)].filter(Boolean)) {
    try { await graphWith(env, t, "GET", `act_${digits(id)}`, { fields: "account_id" }, opts); return true; }
    catch (e) { if (!no && !denied(e)) return null; no = true; }      // 진짜 토큰이 막혔으면 연습용 토큰의 다른 오류는 보지 않는다
  }
  return no ? false : null;
}
export async function watchMeta(env, now = Date.now(), send = null, opts = {}) {
  const db = env.DB;
  const t = new Date(now + 9 * 3600 * 1000), today = t.toISOString().slice(0, 10);
  if (t.getUTCHours() * 60 + t.getUTCMinutes() < WATCH_AT) return { skipped: "early" };
  let prev = null;
  try { prev = JSON.parse((await D.getSetting(db, META_WATCH_KEY)) || "null"); } catch {}
  if (prev && prev.date === today) return { skipped: "done" };
  const accounts = (await listAccounts(db)).filter((a) => a.managed);
  const out = { date: today, at: new Date(now).toISOString(), accounts: accounts.length, problems: [] };
  if (accounts.length) {
    const { withStoredKeys } = await import("./keys.js");
    const env2 = await withStoredKeys(env, db, db).catch(() => env);
    let linked = false;      // 토큰이 살아 있고 광고를 읽을 권한도 있을 때만 계정마다 묻는다
    if (missingKeys(env2).length) out.problems.push("메타 토큰이 없어 매일 아침 분석이 멈춰 있습니다. 키와 연결에 META_ACCESS_TOKEN 을 넣어 주세요.");
    else {
      try {
        await graph(env2, "GET", "me", { fields: "id" }, opts);
        linked = true;
        const soon = expiryWarning(await tokenExpiry(env2, opts), now);
        if (soon) out.problems.push(soon);
        const perms = await grantedPerms(env2, opts).catch(() => null);       // 못 읽으면 지난 결과를 그대로 둠
        if (perms) {
          if (!perms.has("ads_management") && !perms.has("ads_read")) linked = false;
          const ok = perms.has("ads_management"), on = accounts.filter((a) => Number(a.auto_level) > 0).length;
          await saveWrite(db, ok, now);
          if (!ok && on) out.problems.push(`자동 운영을 켠 계정 ${on}곳이 있지만 메타 토큰에 광고를 바꿀 권한(ads_management)이 없습니다. 지금은 분석과 제안만 합니다.`);
        }
      }
      catch (e) { out.problems.push(`메타 연결이 끊겼습니다: ${hintOf(e)}`); }
      // 광고 링크 점검 (읽기만). 못 읽은 계정은 지난 결과를 그대로 두고, 40시간이 지나면 알림에서 빠짐
      if (!out.problems.some((p) => /연결이 끊겼/.test(p))) for (const a of accounts.slice(0, 20))
        if (!(await idleAt(db, a.account_id, now))) await checkLinks(env2, db, a, opts, now).catch(() => null);
        else if (readyDue(await readyState(db, a.account_id), now)) await checkReady(env2, db, a, await getStart(db, a.account_id), opts, now).catch(() => null);      // 쉬는 계정: 켜면 도착할 페이지를 일주일에 한 번
    }
    const stale = [], old = await metaCuts(db), cuts = {}, lost = [];
    let asked = 0;
    for (const a of accounts) {
      const added = Date.parse(String(a.created_at || "").replace(" ", "T") + "Z");
      if (Number.isFinite(added) && now - added < STALE_HOURS * 3600 * 1000) continue;   // 어제 넣은 계정은 내일부터
      if (await idleAt(db, a.account_id, now)) continue;                                  // 광고를 쉬는 계정은 고장이 아님
      const rep = await getReport(db, a.account_id);
      const gen = Date.parse((rep && rep.generatedAt) || "");
      if (!Number.isFinite(gen) || now - gen > STALE_HOURS * 3600 * 1000) {
        const id = digits(a.account_id), name = a.name || `act_${id}`, read = linked && asked++ < 20 ? await canRead(env2, id, opts) : null;
        if (read === false || (read === null && old[id])) {
          cuts[id] = old[id] || { at: new Date(now).toISOString() };
          if (!old[id]) lost.push(name);
        } else stale.push({ k: `m${id}`, name });
      }
    }
    await saveCuts(db, cuts);
    // 끊긴 날 한 번만 알림. 그 뒤로는 '오늘 할 일'에 남는다
    if (lost.length) out.problems.push(`메타 광고 계정에 들어갈 권한이 풀린 곳 ${lost.length}곳: ${lost.slice(0, 10).join(", ")}${lost.length > 10 ? " 외" : ""}. 우리 비즈니스 설정에서 시스템 사용자 배정이 빠졌는지 먼저 보고, 그대로라면 광고주에게 연결을 끊었는지 물어봐 주세요.`);
    if (stale.length) out.problems.push(...F.failLines(stale, await F.mediaFails(db, now)));
  }
  const last = Date.parse((prev && (prev.newsAt || prev.at)) || ""), since = Number.isFinite(last) && last < now && now - last < 3 * DAY ? last : now - DAY;
  const news = await watchNews(db, accounts, since, now).catch(() => ({ did: [], todo: [] }));
  // 풀리지 않은 같은 일로 매일 보내지 않게, 지난번에 알린 것과 다를 때만 (메일을 보낼 때는 남은 것을 모두 적음)
  const seen = prev && Array.isArray(prev.seen) ? prev.seen : [], fresh = news.todo.some((t) => !seen.includes(t));
  const quiet = !out.problems.length && !news.did.length && !fresh;
  // 알렸거나 알릴 것이 없을 때만 '여기까지 알림'으로 넘어감. 메일이 실패하면 내일 다시 알리게 지난 값을 둔다
  const save = (told) => D.setSetting(db, META_WATCH_KEY, JSON.stringify({ ...out, seen: told ? news.todo : seen, newsAt: new Date(told ? now : since).toISOString() }));
  await save(quiet);
  if (quiet) return out;
  const { mailShell } = await import("./email.js"), { adsSender } = await import("./adsOutbox.js");
  const sender = send || await adsSender(env, db, "", "ops");
  if (!sender) return { ...out, mailed: 0 };
  const ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  const e = (x) => String(x || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  let mailed = 0;
  const ul = (title, rows) => rows.length ? `<h2 style="font-size:16px;margin:18px 0 6px">${title}</h2><ul style="padding-left:18px;margin:6px 0">${rows.map((t) => `<li style="margin:4px 0">${e(t)}</li>`).join("")}</ul>` : "";
  const subject = out.problems.length ? "오늘 아침 분석을 확인해 주세요" : [news.did.length ? `자동 운영이 ${news.did.length}건 바꿨습니다` : "", news.todo.length ? `확인할 일 ${news.todo.length}건` : ""].filter(Boolean).join(" · ");
  const body = `${out.problems.map((p) => `<p>${e(p)}</p>`).join("")}${out.problems.length ? "<p>고치면 내일 아침부터 정상으로 돕니다.</p>" : ""}
    ${ul("확인할 일", news.todo)}${ul("자동 운영이 바꾼 것", news.did)}
    <p>자세한 내용은 운영사 콘솔 → 메타 광고에서 볼 수 있습니다.${news.did.length ? ` 바꾼 것은 ${UNDO_DAYS}일 안에 '바꾼 기록'에서 되돌릴 수 있습니다.` : ""}</p>`;
  for (const to of ops) {
    const r = await sender({ to, subject: `[메타 광고] ${subject}`,
      html: mailShell(out.problems.length || news.todo.length ? "메타 광고 확인 필요" : "메타 자동 운영 소식", body, "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) mailed++;
  }
  if (mailed) await save(true);
  return { ...out, mailed };
}

// ---------- 광고주 주간 요약 메일 ----------
// 매주 월요일 10:00 KST 뒤 한 번, '주간 요약 받을 이메일'을 넣은 계정에만 (구글 광고와 같은 모양).
// 숫자는 최신 리포트(지난 28일), '지난주 바꾼 것'은 바꾼 기록(최근 7일, 되돌린 것 빼고), '효과'는 리포트의 effects.
// 운영사만 아는 마진율 · 판정 기준은 싣지 않는다.
export const WEEKLY_AT = 10 * 60;
const weeklyKey = (id) => `meta_weekly:${digits(id)}`;
const mesc = (x) => String(x ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
const mpct = (n) => `${Math.round((Number(n) || 0) * 100).toLocaleString("ko-KR")}%`;
// 바꾼 것의 효과 셈: 우연히도 날 수 있는 차이(luck)는 좋아짐 · 나빠짐에도, 늘어난 돈에도 넣지 않고 따로 셈
export function effectCount(report) {
  const eff = (Array.isArray(report && report.effects) ? report.effects : []).filter((e) => e && typeof e === "object"), sm = (report && report.effectsSummary) || {};
  const sure = eff.filter((e) => !e.luck), luck = eff.length - sure.length, n = (v) => sure.filter((e) => e.verdict === v).length;
  if (!luck) return { measured: Number(sm.measured) || eff.length, better: Number(sm.better) || 0, worse: Number(sm.worse) || 0, luck: 0, gain: sm.profitGain };
  return { measured: eff.length, better: n("좋아짐"), worse: n("나빠짐"), luck, gain: sure.length ? sure.reduce((a, e) => a + (Number(e.gain) || 0), 0) : null };
}
export async function weeklyMail(db, account, report, now = Date.now()) {
  const { mailShell } = await import("./email.js");
  const name = clientName(account, `act_${account.account_id}`);
  const t = report.totals || {}, rs = resultsOf(report), prof = report.mode === "profit" && !rs.leadOnly;
  const known = Number(account.margin_confirmed) === 1;      // 마진율을 모르면 남은 돈을 말하지 않음
  const since = new Date(now - 7 * DAY).toISOString();
  const acts = await D.all(db, "SELECT * FROM meta_actions WHERE account_id=? AND undone_at='' AND done_at > ? ORDER BY id DESC LIMIT 20", digits(account.account_id), since);
  const eff = Array.isArray(report.effects) ? report.effects : [];
  const ec = effectCount(report);
  const pending = planItems(report).length, stop = stoppedNote(report, now);
  const gap = report.tracking ? gapNote(report.tracking.gaps, report.tracking) : "";
  const deals = await contractStats(db, account, report), dt = deals && deals.total.n ? deals.total : null;
  const row = (k, v) => `<tr><td style="padding:6px 0;color:#6e6e73">${k}</td><td style="padding:6px 0;text-align:right;font-weight:700">${v}</td></tr>`;
  const kpi = `<table style="width:100%;border-collapse:collapse;font-size:15px">
    ${row(`광고비 (지난 ${Number((report.period || {}).days) || 28}일)`, won(t.cost))}
    ${prof ? row("광고로 생긴 매출", won(t.sales)) + row("실제 광고 수익률", mpct(t.realRoas)) : ""}${prof && known ? row("광고로 남은 돈 (원가 · 광고비 뺀 뒤)", won(t.profit)) : ""}
    ${!dt && (rs.leads || rs.leadOnly) ? row("상담 신청 (메타가 센 것)", `${rs.leads.toLocaleString("ko-KR")}건`) + (rs.cpl ? row("신청 1건에 든 광고비", won(rs.cpl)) : "") : ""}${!prof && !rs.leadOnly && Number(t.clk) ? row("광고를 누른 횟수", `${Number(t.clk).toLocaleString("ko-KR")}번`) : ""}
    ${dt ? row("홈페이지 상담 신청", `${dt.n28}건`) + row("그중 지금까지 계약", `${dt.contract28}건`) + (dt.contract28 ? row("계약 1건에 든 광고비", won(dt.cost / dt.contract28)) : "") : ""}</table>
    ${dt && dt.wait ? `<p style="margin:10px 0;padding:8px 12px;background:#fff8e6;border-left:3px solid #b25000"><b>이틀 넘게 연락을 기다리는 신청이 ${dt.wait}건 있습니다.</b> 빨리 연락할수록 계약이 잘 됩니다. 이미 연락하셨다면 상담 DB 에서 상태를 바꿔 주세요.</p>` : ""}${gap ? `<p style="margin:10px 0;padding:8px 12px;background:#fff8e6;border-left:3px solid #b25000">${mesc(gap)}</p>` : ""}`;
  const did = acts.length ? `<ul style="padding-left:18px;margin:6px 0">${acts.slice(0, 10).map((x) =>
    `<li style="margin:3px 0">${mesc(LEVELS[x.level] || "")} ${mesc(KINDS[x.kind] || x.kind)} · ${mesc(x.name)} <span style="color:#6e6e73">(${mesc(showVal(x.kind, x.kind === "pause" ? x.before_v : Number(x.before_v)))} → ${mesc(showVal(x.kind, x.kind === "pause" ? x.after_v : Number(x.after_v)))})</span></li>`).join("")}</ul>`
    : `<p style="margin:6px 0;color:#6e6e73">지난주에는 바꾼 것이 없습니다. ${stop ? "광고가 멈춰 있어 새로 판단할 자료가 없습니다." : "데이터를 더 모으는 중이거나, 지금 설정이 잘 맞고 있다는 뜻입니다."}</p>`;
  const effLine = eff.length ? `<p style="margin:6px 0">그동안 바꾼 것 ${ec.measured}건을 바꾸기 전과 비교했더니 ${ec.luck === ec.measured ? "아직 차이가 작아 좋아졌는지 말하기 이릅니다" : `<b>${ec.better}건이 좋아졌습니다</b>`}.${ec.luck && ec.luck < ec.measured ? ` ${ec.luck}건은 차이가 작아 우연일 수 있어 넣지 않았습니다.` : ""}`
    + (Number(ec.gain) > 0 && gainKnown(account, report) ? ` ${report.mode === "profit" ? "남는 돈이" : "광고비를"} 바꾸기 전보다 <b>${won(ec.gain)}</b> ${report.mode === "profit" ? "늘었습니다" : "아꼈습니다"}.` : "") + `</p>`
    + `<p style="margin:6px 0;font-size:12px;color:#86868b">바꾼 날 앞뒤를 같은 날수로 견준 값이라 계절 · 경쟁 영향도 섞여 있습니다.</p>` : "";
  const inner = `<p style="margin:0 0 12px">${mesc(name)} 메타(페이스북 · 인스타그램) 광고의 지난주 운영 요약입니다.</p>${stop}
    <h2 style="font-size:16px;margin:18px 0 6px">성과</h2>${kpi}
    <h2 style="font-size:16px;margin:18px 0 6px">지난주 바꾼 것</h2>${did}
    ${effLine ? `<h2 style="font-size:16px;margin:18px 0 6px">바꾼 것의 효과</h2>${effLine}` : ""}
    ${pending ? `<p style="margin:14px 0 0;color:#6e6e73">담당자가 검토 중인 개선 제안이 ${pending}건 더 있습니다.${Number(account.auto_level) ? "" : " 확인한 것만 반영합니다."}</p>` : ""}
    <p style="margin:14px 0 0;font-size:12px;color:#86868b">AI 가 매일 분석해 제안하고, ${Number(account.auto_level) ? "정해 둔 안전 기준 안에서 자동으로 반영하거나 담당자가 확인해 반영합니다. 바꾼 것은 모두 기록하고 되돌릴 수 있습니다." : "담당자가 하나씩 확인한 것만 메타 광고에 반영합니다."} 궁금한 점은 이 메일에 답장해 주세요.</p>`;
  return { subject: `[${name}] 메타 광고 주간 요약`, html: mailShell("메타 광고 주간 요약", inCurrency(inner, report.account && report.account.currency), "유어팀 광고 리포트") };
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
    if ((await D.getSetting(db, weeklyKey(a.account_id))) === week) continue;
    const report = quietReport(await restMap(db), `m${digits(a.account_id)}`, await getReport(db, a.account_id));
    const gen = Date.parse((report && report.generatedAt) || "");
    if (!report || (report.account && report.account.demo) || !Number.isFinite(gen) || now - gen > 3 * DAY) continue;
    const m = await weeklyMail(db, a, report, now);
    const sender = send || await adsSender(env, db, `메타 ${a.account_id}`, "weekly");
    const r = await sender({ to: a.report_email, ...m }).catch(() => null);
    if (r && r.sent) { sent++; await D.setSetting(db, weeklyKey(a.account_id), week); }
  }
  return { sent };
}

// ---------- 이상 신호 메일 ----------
// 분석이 '높음' 이상 신호(어제 광고비 급증 · 광고 멈춤)를 보내면, 주간 요약을 받는 광고주에게 그날 바로 한 번 알린다.
// 같은 날 · 같은 신호는 다시 보내지 않는다(리포트를 다시 올려도). 운영사만 아는 설정은 싣지 않는다. (구글 광고와 같은 모양)
const alertKey = (id) => `meta_alert:${digits(id)}`;
// 고객이 보는 숫자 곁에: 구매 · 신청이 기록되지 않은 날이 있으면 실제보다 적게 나온 까닭을 밝힘 (광고가 나빠진 것으로 읽히지 않게)
export function gapNote(gaps, open = null) {
  const what = (g) => (g.lead ? "상담 신청이" : "구매가"), day = (v) => periodKo(v, v);
  const out = (Array.isArray(gaps) ? gaps : []).filter((g) => g && g.since && g.until).slice(0, 3).map((g) => `${periodKo(g.since, g.until)} 광고를 누른 사람은 평소처럼 있었지만 ${what(g)} 기록되지 않았습니다.`);
  if (open && open.suspect) out.push(`요즘 ${what(open)} ${open.ratio ? "평소보다 훨씬 적게 기록되고" : `${open.since ? `${day(open.since)}부터 ` : ""}기록되지 않고`} 있어 원인을 확인하고 있습니다.`);
  return out.length ? `${out.join(" ")} 그래서 실제 결과는 여기 적힌 숫자보다 많았을 수 있습니다.` : "";
}
export async function alertMail(account, report) {
  const { mailShell } = await import("./email.js");
  const name = clientName(account, `act_${account.account_id}`);
  const al = (Array.isArray(report.alerts) ? report.alerts : []).filter((a) => a && a.level === "높음");
  const inner = `<p style="margin:0 0 12px">${mesc(name)} 메타(페이스북 · 인스타그램) 광고에서 바로 확인하실 일이 생겼습니다.</p>
    ${al.map((a) => `<div style="border-left:3px solid #d70015;padding:8px 12px;margin:10px 0;background:#fff5f5">
      <b style="display:block;font-size:15px">${mesc(a.title)}</b><p style="margin:4px 0 0">${mesc(a.detail)}</p></div>`).join("")}
    <p style="margin:14px 0 0;color:#6e6e73">담당자도 같은 내용을 보고 원인을 확인하고 있습니다. 직접 바꾸신 것이 있으면 이 메일에 답장으로 알려 주세요.</p>`;
  return { subject: `[${name}] 메타 광고 확인 필요: ${al[0] ? al[0].title : "이상 신호"}`, html: mailShell("메타 광고 이상 신호", inCurrency(inner, report.account && report.account.currency), "유어팀 광고 리포트") };
}
// 새로 추가한 계정의 첫 분석이 끝나면 운영사에게 한 번: 무엇부터 볼지. 화면을 열어 놓고 기다리지 않게
export function firstMail(account, report) {
  const name = account.name || `act_${account.account_id}`, t = report.totals || {}, days = Number((report.period || {}).days) || 28, won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
  const dx = report.diagnosis && Array.isArray(report.diagnosis.todo) ? report.diagnosis.todo.filter((x) => x && x.title).slice(0, 3) : [], plan = planItems(report).length;
  const got = [`광고비 ${won(t.cost)}`, report.leads && Number(report.leads.count) ? `신청 ${Math.round(Number(report.leads.count)).toLocaleString("ko-KR")}건` : "", Number(t.sales) ? `매출 ${won(t.sales)}` : ""].filter(Boolean).join(" · ");
  const inner = `<p style="margin:0 0 12px"><b>${mesc(name)}</b>의 첫 분석이 끝났습니다. 최근 ${days}일: ${mesc(got)}.</p>
    ${dx.length ? `<h2 style="font-size:16px;margin:18px 0 6px">이것부터 보세요</h2><ol style="padding-left:18px;margin:6px 0">${dx.map((x) => `<li style="margin:8px 0"><b>${mesc(x.title)}</b><br>${mesc(x.how)}</li>`).join("")}</ol>` : "<p>지금 급하게 고칠 것은 보이지 않습니다.</p>"}
    <p>${plan ? `승인을 기다리는 제안이 ${plan}건 있습니다. ` : ""}${Number(account.margin_confirmed) === 1 ? "" : "마진율을 아직 넣지 않아 이익은 말하지 않았습니다. 계정 설정에 넣으면 더 정확해집니다. "}운영사 콘솔의 메타 광고에서 자세히 볼 수 있습니다.${Number(account.auto_level) ? "" : " 광고는 바꾸지 않았습니다."}</p>`;
  return { subject: `[메타 광고] 첫 분석이 끝났습니다: ${name}`, inner };
}
export async function sendFirstMail(env, db, account, report, send = null) {
  if (!account || !account.managed || !report || (report.account && report.account.demo)) return 0;
  const sender = send || await (await import("./adsOutbox.js")).adsSender(env, db, "", "ops");
  if (!sender) return 0;
  const { mailShell } = await import("./email.js"), { subject, inner } = firstMail(account, report);
  let n = 0;
  for (const u of (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).slice(0, 3)) {
    const r = await sender({ to: u.email, subject, html: mailShell("첫 분석이 끝났습니다", inCurrency(inner, report.account && report.account.currency), "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) n++;
  }
  return n;
}
export async function sendAlertMail(env, db, account, report, send = null) {
  if (!account || !account.managed || !emailOk(account.report_email) || !report || (report.account && report.account.demo)) return false;
  report = quietReport(await restMap(db), `m${digits(account.account_id)}`, report);      // 일부러 쉬는 광고
  const al = (Array.isArray(report.alerts) ? report.alerts : []).filter((a) => a && a.level === "높음");
  // 추적 고장은 날짜를 빼고 기억한다: 기준 날짜가 날마다 밀려 같은 메일이 매일 가지 않게. 고쳐지면 지워서 다음 고장은 다시 알림
  const old = (await D.getSetting(db, alertKey(account.account_id))) || "";
  if (!al.length) { if (/tracking/.test(old)) await D.setSetting(db, alertKey(account.account_id), ""); return false; }
  const sig = al.map((a) => (a.type === "tracking" ? "tracking" : `${str(a.date)}:${str(a.type)}`)).sort().join(",");
  if (old === sig) return false;
  let sender = send;
  if (!sender) {
    sender = await (await import("./adsOutbox.js")).adsSender(env, db, `메타 ${account.account_id}`, "alert");
    if (!sender) return false;
  }
  const r = await sender({ to: account.report_email, ...(await alertMail(account, report)) }).catch(() => null);
  if (!(r && r.sent)) return false;
  await D.setSetting(db, alertKey(account.account_id), sig);
  await D.logAudit(db, { associationId: null, userId: null, actorName: "자동 실행", action: "meta.alert_mail",
    detail: `act_${account.account_id}: 이상 신호 ${al.length}건 메일` }).catch(() => {});
  return true;
}

// ---------- 꺼진 캠페인 만들기 (앱 검수 ads_management: 실제로 만드는 흐름) ----------
// 사람이 콘솔에서 이름 · 목표를 넣고 누를 때만, 언제나 꺼진(PAUSED) 상태로. 예산 · 광고세트 · 광고는 만들지 않아 돈이 나가지 않는다.
// 콘솔에서 만든 것만 기록해 두고, 그것만 콘솔에서 지울 수 있다 (꺼져 있을 때만).
export const OBJECTIVES = { OUTCOME_TRAFFIC: "Traffic", OUTCOME_LEADS: "Leads", OUTCOME_SALES: "Sales", OUTCOME_ENGAGEMENT: "Engagement", OUTCOME_AWARENESS: "Awareness" };
export const META_CREATED_KEY = "meta_created";
const CREATED_MAX = 200;
export async function createdList(db) {
  try { const v = JSON.parse((await D.getSetting(db, META_CREATED_KEY)) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
const saveCreated = (db, list) => D.setSetting(db, META_CREATED_KEY, JSON.stringify(list.slice(-CREATED_MAX)));
export async function recordCreated(db, { id, account, name, by }) {
  await saveCreated(db, [...(await createdList(db)), { id, account, name, at: new Date().toISOString(), by: str(by).slice(0, 40), deleted: "" }]);
}
export async function listCampaigns(env, accountId, opts = {}) {
  if (missingKeys(env).length) return { error: "No Meta token. 메타 토큰이 없습니다." };
  try {
    const j = await graph(env, "GET", `act_${digits(accountId)}/campaigns`, { fields: "id,name,status,effective_status,objective,created_time", limit: "25" }, opts);
    return { campaigns: (Array.isArray(j.data) ? j.data : []).map((c) => ({ id: str(c.id), name: str(c.name).slice(0, 200), status: str(c.effective_status || c.status),
      objective: str(c.objective), created: str(c.created_time) })).filter((c) => /^\d{5,25}$/.test(c.id)) };
  } catch (e) { return { error: hintOf(e) }; }
}
export function campaignDraft(get) {
  const name = str(get("name")).replace(/\s+/g, " ").trim();
  const objective = str(get("objective")).trim().toUpperCase();
  if (!name) return { error: "Enter a campaign name. 캠페인 이름을 넣어 주세요." };
  if (name.length > 100) return { error: "The name can be up to 100 characters. 이름은 100자까지입니다." };
  if (!OBJECTIVES[objective]) return { error: "Choose an objective. 목표를 골라 주세요." };
  return { value: { name, objective } };
}
export async function createCampaign(env, db, account, draft, by, opts = {}) {
  if (missingKeys(env).length) return { error: "No Meta token. 메타 토큰이 없습니다." };
  let j;
  try {
    j = await graph(env, "POST", `act_${digits(account.account_id)}/campaigns`, { name: draft.name, objective: draft.objective, status: "PAUSED",
      special_ad_categories: "[]", is_adset_budget_sharing_enabled: "false" }, opts);
  } catch (e) { return { error: hintOf(e) }; }
  const id = str(j.id);
  if (!/^\d{5,25}$/.test(id)) return { error: "Meta did not return a campaign ID. 메타가 캠페인 번호를 주지 않았습니다." };
  const list = await createdList(db);
  list.push({ id, account: digits(account.account_id), name: draft.name, at: new Date().toISOString(), by: str(by).slice(0, 40), deleted: "" });
  await saveCreated(db, list);
  return { ok: true, id, name: draft.name };
}
export async function deleteCampaign(env, db, account, id, by, opts = {}) {
  if (missingKeys(env).length) return { error: "No Meta token. 메타 토큰이 없습니다." };
  const list = await createdList(db);
  const x = list.find((c) => c.id === str(id) && c.account === digits(account.account_id));
  if (!x) return { error: "Only campaigns created in this console can be deleted here. 이 콘솔에서 만든 캠페인만 지울 수 있습니다." };
  if (x.deleted) return { error: "Already deleted. 이미 지웠습니다." };
  let cur;
  try { cur = await graph(env, "GET", x.id, { fields: "status" }, opts); } catch (e) { return { error: hintOf(e) }; }
  if (str(cur.status) !== "PAUSED") return { error: `It is ${str(cur.status) || "not paused"} now, so it was not deleted. 지금 꺼져 있지 않아 지우지 않았습니다.` };
  try { await graph(env, "POST", x.id, { status: "DELETED" }, opts); } catch (e) { return { error: hintOf(e) }; }
  x.deleted = new Date().toISOString();
  x.deletedBy = str(by).slice(0, 40);
  await saveCreated(db, list);
  return { ok: true, name: x.name };
}

// ---------- 상담 신청(잠재 고객) 읽기: leads_retrieval ----------
// 토큰이 관리하는 페이지 → 그 페이지의 상담 신청서 → 최근 신청 10건을 화면에만 보여 준다.
// 페이지 토큰과 신청자 정보는 어디에도 저장 · 기록하지 않는다 (이 요청 동안 메모리에만).
const LEAD_MAX = 10;
export const pageList = (j) => (Array.isArray(j && j.data) ? j.data : [])
  .map((p) => ({ id: str(p.id), name: str(p.name).slice(0, 100), token: str(p.access_token) }))
  .filter((p) => /^\d{5,25}$/.test(p.id));
export async function leadsView(env, { page = "", form = "" } = {}, opts = {}) {
  if (missingKeys(env).length) return { error: "No Meta token. 메타 토큰이 없습니다." };
  let pages;
  try { pages = pageList(await graph(env, "GET", "me/accounts", { fields: "id,name,access_token", limit: "50" }, opts)); }
  catch (e) { return { error: hintOf(e) }; }
  const out = { pages: pages.map(({ id, name }) => ({ id, name })), page: "", forms: [], form: "", leads: [] };
  const p = pages.find((x) => x.id === digits(page)) || (pages.length === 1 ? pages[0] : null);
  if (!p) return out;
  out.page = p.id;
  if (!p.token) return { ...out, error: "Meta did not return a Page token. 페이지 토큰을 받지 못했습니다." };
  try {
    const fj = await graphWith(env, p.token, "GET", `${p.id}/leadgen_forms`, { fields: "id,name,status,leads_count,created_time", limit: "25" }, opts);
    out.forms = (Array.isArray(fj.data) ? fj.data : []).map((x) => ({ id: str(x.id), name: str(x.name).slice(0, 200), status: str(x.status),
      count: Number(x.leads_count) || 0, created: str(x.created_time) })).filter((x) => /^\d{5,25}$/.test(x.id));
  } catch (e) { return { ...out, error: hintOf(e) }; }
  const fm = out.forms.find((x) => x.id === digits(form)) || (out.forms.length === 1 ? out.forms[0] : null);
  if (!fm) return out;
  out.form = fm.id;
  try {
    const lj = await graphWith(env, p.token, "GET", `${fm.id}/leads`, { fields: "id,created_time,ad_name,field_data", limit: String(LEAD_MAX) }, opts);
    out.leads = (Array.isArray(lj.data) ? lj.data : []).slice(0, LEAD_MAX).map((l) => ({ id: str(l.id), created: str(l.created_time), ad: str(l.ad_name).slice(0, 200),
      fields: (Array.isArray(l.field_data) ? l.field_data : []).slice(0, 20).map((d) => ({ name: str(d.name).slice(0, 60),
        value: (Array.isArray(d.values) ? d.values : []).map(str).join(", ").slice(0, 200) })) }));
  } catch (e) { return { ...out, error: hintOf(e) }; }
  return out;
}

// ---------- 꺼진 광고 만들기: pages_manage_ads ----------
// 이미 있는 광고세트에, 그 계정이 광고하는 페이지 이름의 광고 게시물(object_story_spec)로 꺼진(PAUSED) 새 광고를 넣는다.
// 페이지 담벼락에는 글을 올리지 않는다. 켜는 것은 사람이 광고 관리자에서.
export const CTAS = { LEARN_MORE: "Learn more", CONTACT_US: "Contact us", SIGN_UP: "Sign up", SHOP_NOW: "Shop now", BOOK_TRAVEL: "Book now" };
export async function adSetup(env, accountId, opts = {}) {
  if (missingKeys(env).length) return { error: "No Meta token. 메타 토큰이 없습니다." };
  const act = `act_${digits(accountId)}`;
  try {
    const [s, a] = await Promise.all([
      graph(env, "GET", `${act}/adsets`, { fields: "id,name,status,effective_status,campaign_id", limit: "25" }, opts),
      graph(env, "GET", `${act}/ads`, { fields: "id,name,status,effective_status,adset_id,created_time", limit: "25" }, opts)]);
    let pages = [];
    try { pages = pageList(await graph(env, "GET", `${act}/promote_pages`, { fields: "id,name", limit: "25" }, opts)); } catch { pages = []; }
    if (!pages.length) { try { pages = pageList(await graph(env, "GET", "me/accounts", { fields: "id,name", limit: "50" }, opts)); } catch { pages = []; } }
    const row = (x) => ({ id: str(x.id), name: str(x.name).slice(0, 200), status: str(x.effective_status || x.status), adset: str(x.adset_id), created: str(x.created_time) });
    return { adsets: (Array.isArray(s.data) ? s.data : []).map(row).filter((x) => /^\d{5,25}$/.test(x.id)),
      ads: (Array.isArray(a.data) ? a.data : []).map(row).filter((x) => /^\d{5,25}$/.test(x.id)),
      pages: pages.map(({ id, name }) => ({ id, name })) };
  } catch (e) { return { error: hintOf(e) }; }
}
const httpsUrl = (v) => { try { const u = new URL(str(v).trim()); return u.protocol === "https:" ? u.toString() : ""; } catch { return ""; } };
export function adDraft(get) {
  const v = (k) => str(get(k)).replace(/\s+/g, " ").trim();
  const d = { adset: digits(get("adset")), page: digits(get("page")), name: v("name"), headline: v("headline"), message: str(get("message")).trim(),
    link: httpsUrl(get("link")), image: httpsUrl(get("image")), cta: v("cta").toUpperCase() };
  if (!d.adset) return { error: "Choose an ad set. 광고세트를 골라 주세요." };
  if (!d.page) return { error: "Choose a Page. 페이지를 골라 주세요." };
  if (!d.name || d.name.length > 100) return { error: "Enter an ad name (up to 100 characters). 광고 이름을 넣어 주세요." };
  if (!d.headline || d.headline.length > 100) return { error: "Enter a headline (up to 100 characters). 제목을 넣어 주세요." };
  if (!d.message || d.message.length > 500) return { error: "Enter primary text (up to 500 characters). 본문을 넣어 주세요." };
  if (!d.link) return { error: "Enter an https landing URL. https 링크를 넣어 주세요." };
  if (!d.image) return { error: "Enter an https image URL. https 이미지 주소를 넣어 주세요." };
  if (!CTAS[d.cta]) return { error: "Choose a button. 버튼을 골라 주세요." };
  return { value: d };
}
export async function createAd(env, db, account, d, by, opts = {}) {
  const s = await adSetup(env, account.account_id, opts);
  if (s.error) return { error: s.error };
  if (!s.adsets.some((x) => x.id === d.adset)) return { error: "That ad set is not in this ad account. 이 광고 계정의 광고세트가 아닙니다." };
  if (!s.pages.some((x) => x.id === d.page)) return { error: "That Page cannot be used by this ad account. 이 계정이 광고할 수 없는 페이지입니다." };
  const act = `act_${digits(account.account_id)}`;
  let cr, ad;
  try {
    cr = await graph(env, "POST", `${act}/adcreatives`, { name: `${d.name} - creative`, object_story_spec: JSON.stringify({ page_id: d.page,
      link_data: { link: d.link, message: d.message, name: d.headline, picture: d.image, call_to_action: { type: d.cta, value: { link: d.link } } } }),
      // v27 부터 메타가 새 소재에 카탈로그 상품 진열을 스스로 켤 수 있음. 승인받은 모습 그대로 나가도록 끔
      degrees_of_freedom_spec: JSON.stringify({ creative_features_spec: { product_extensions: { enroll_status: "OPT_OUT", action_metadata: { type: "MANUAL" } } } }),
      ...(/[?&]utm_/.test(d.link) ? {} : { url_tags: URL_PARAMS }) }, opts);      // 어느 광고로 왔는지 알 수 있게 자동으로 붙임
  } catch (e) { return { error: `Step 1 (Page ad creative) failed. 소재 만들기에서 막힘: ${hintOf(e)}` }; }
  if (!/^\d{5,25}$/.test(str(cr.id))) return { error: "Meta did not return a creative ID. 메타가 소재 번호를 주지 않았습니다." };
  try { ad = await graph(env, "POST", `${act}/ads`, { name: d.name, adset_id: d.adset, creative: JSON.stringify({ creative_id: str(cr.id) }), status: "PAUSED" }, opts); }
  catch (e) { return { error: `Step 2 (paused ad) failed; creative ${str(cr.id)} was made. 광고 넣기에서 막힘: ${hintOf(e)}` }; }
  const id = str(ad.id);
  if (!/^\d{5,25}$/.test(id)) return { error: "Meta did not return an ad ID. 메타가 광고 번호를 주지 않았습니다." };
  const list = await createdList(db);
  list.push({ id, kind: "ad", creative: str(cr.id), account: digits(account.account_id), name: d.name, at: new Date().toISOString(), by: str(by).slice(0, 40), deleted: "" });
  await saveCreated(db, list);
  return { ok: true, id, creative: str(cr.id), name: d.name };
}

// 상담 신청서 만들기 (pages_manage_ads): 그 페이지 토큰으로 이름 · 이메일 · 전화 세 칸짜리 신청서를 만든다.
// 신청서는 광고에 붙이기 전에는 아무에게도 보이지 않는다.
export function leadFormDraft(get) {
  const name = str(get("name")).replace(/\s+/g, " ").trim();
  const privacy = (() => { try { const u = new URL(str(get("privacy")).trim()); return u.protocol === "https:" ? u.toString() : ""; } catch { return ""; } })();
  if (!name || name.length > 100) return { error: "Enter a form name (up to 100 characters). 신청서 이름을 넣어 주세요." };
  if (!privacy) return { error: "Enter the client's https privacy policy URL. https 처리방침 주소를 넣어 주세요." };
  return { value: { page: digits(get("page")), name, privacy } };
}
export async function createLeadForm(env, d, opts = {}) {
  if (missingKeys(env).length) return { error: "No Meta token. 메타 토큰이 없습니다." };
  let pages;
  try { pages = pageList(await graph(env, "GET", "me/accounts", { fields: "id,name,access_token", limit: "50" }, opts)); }
  catch (e) { return { error: hintOf(e) }; }
  const p = pages.find((x) => x.id === d.page);
  if (!p || !p.token) return { error: "That Page is not managed by our token. 우리 토큰이 관리하는 페이지가 아닙니다." };
  let j;
  try {
    j = await graphWith(env, p.token, "POST", `${p.id}/leadgen_forms`, { name: d.name,
      questions: JSON.stringify([{ type: "FULL_NAME" }, { type: "EMAIL" }, { type: "PHONE" }]),
      privacy_policy: JSON.stringify({ url: d.privacy, link_text: "Privacy Policy" }),
      follow_up_action_url: new URL(d.privacy).origin }, opts);
  } catch (e) { return { error: hintOf(e) }; }
  const id = str(j.id);
  if (!/^\d{5,25}$/.test(id)) return { error: "Meta did not return a form ID. 메타가 신청서 번호를 주지 않았습니다." };
  return { ok: true, id, page: p.id, name: d.name };
}
