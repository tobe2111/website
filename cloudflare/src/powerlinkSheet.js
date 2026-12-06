// 파워링크 광고주 → 구글 시트 직접 쓰기 (powerlink.js · 화면: powerlinkPages.js).
//
// =IMPORTDATA 는 시트가 1시간에 한 번쯤 '가져가는' 방식이라 열쇠가 필요 없지만 늦고, 주소를 아는 누구나 본다.
// 이쪽은 우리 서버가 구글 서비스 계정으로 로그인해 시트에 '써 넣는다'. 시트는 비공개로 둬도 된다
// (서비스 계정 메일 주소에만 편집 권한을 주면 된다).
//
// - 서비스 계정 열쇠(JSON)의 비밀키는 잠가서 저장한다(SESSION_SECRET 파생 AES-GCM, naverAds.js 와 같은 방식 · 다른 이름표).
// - 5분 크론에서 1시간에 한 번 통째로 다시 쓴다(최근에 본 순 SHEET_ROWS 곳). 2,000줄씩 나눠 보낸다.
// - 구글 로그인: RS256 서명한 JWT → oauth2.googleapis.com/token (구글 공식 '서버 간' 방식). 외부 라이브러리 없음.
import * as D from "./db.js";
import { b64uFromBytes, bytesFromB64u } from "./crypto.js";
import { listAds, toCsvRows, mergeSameBiz, contactRows, saveConsents, applyConsentMarks, needConsentRows, footerMode, consentSet, mergeSameEmail, emailFitsSite } from "./powerlink.js";

export const SHEET_ROWS = 10000;     // 시트로 보내는 최대 줄 수 (최근에 본 순)
export const CHUNK = 2000;           // 한 번에 보내는 줄 수 (요청 크기를 작게)
export const SYNC_EVERY_MIN = 60;
// 맨 왼쪽 탭(광고주) 말고 함께 쓰는 탭 — 없으면 만든다. 이 탭들도 매번 통째로 다시 쓰니 메모는 다른 탭에.
// 2026-12-06 대표 "페이지만 늘어나 복잡해" → 탭 최소화. 연락 목록 한 장 + (계약 모드 꺼졌을 때만) 동의 탭.
export const CONTACT_TAB = "연락 가능 업체";
export const EXTRA_TABS = { needConsent: "동의 요청 대상" };
// 사람이 쓰는 탭 — 우리는 읽기만 하고(머리줄은 처음 한 번만 쓴다) 지우지 않는다.
// 홈페이지 하단 이메일 수집에 동의한 업체를 한 줄씩 적는다. 여기 있는 곳만 하단 이메일 주소를 읽는다(powerlink.js saveConsents).
export const CONSENT_TAB = "수집 동의";
export const CONSENT_HEAD = ["홈페이지", "사업자등록번호", "동의일", "동의 근거(메모)"];
const K = { cfg: "powerlink_sheet_cfg", state: "powerlink_sheet_state" };
const enc = new TextEncoder();
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

// ---------- 설정 저장 (비밀키는 잠가서) ----------
async function lockKey(env) {
  const secret = String((env && (env.ADS_CREDS_SECRET || env.SESSION_SECRET)) || "");
  if (!secret) throw new Error("잠금 열쇠가 없습니다(SESSION_SECRET).");
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("powerlink-sheet|" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await lockKey(env), enc.encode(text)));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return b64uFromBytes(out);
}
async function unseal(env, sealed) {
  try {
    const buf = bytesFromB64u(String(sealed || ""));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, await lockKey(env), buf.slice(12)));
  } catch { return null; }
}

/** 시트 주소(또는 ID)에서 ID 만 */
export function sheetIdOf(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/) || s.match(/^([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : "";
}

/** 서비스 계정 JSON 을 검사해 필요한 두 값만 꺼낸다 */
export function parseServiceAccount(jsonText) {
  let j;
  try { j = JSON.parse(String(jsonText || "")); } catch { return { error: "JSON 형식이 아닙니다. 구글에서 받은 열쇠 파일 내용을 통째로 붙여 넣으세요." }; }
  const email = String(j.client_email || "");
  const key = String(j.private_key || "");
  if (j.type !== "service_account" || !/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(email) || !key.includes("PRIVATE KEY"))
    return { error: "서비스 계정 열쇠가 아닙니다(type · client_email · private_key 가 있어야 합니다)." };
  return { email, key };
}

export async function getConfig(env, db) {
  const raw = await D.getSetting(db, K.cfg);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
export async function getState(db) {
  try { return JSON.parse((await D.getSetting(db, K.state)) || "{}"); } catch { return {}; }
}
const setState = (db, st) => D.setSetting(db, K.state, JSON.stringify(st));

export async function saveConfig(env, db, { sheet, json }) {
  const id = sheetIdOf(sheet);
  if (!id) return { error: "구글 시트 주소를 확인해 주세요 (https://docs.google.com/spreadsheets/d/…)." };
  const prev = await getConfig(env, db);
  let email = prev && prev.email, sealedKey = prev && prev.key;
  if (String(json || "").trim()) {
    const sa = parseServiceAccount(json);
    if (sa.error) return sa;
    email = sa.email; sealedKey = await seal(env, sa.key);
  }
  if (!email || !sealedKey) return { error: "서비스 계정 열쇠(JSON)를 붙여 넣어 주세요." };
  await D.setSetting(db, K.cfg, JSON.stringify({ id, email, key: sealedKey }));
  await setState(db, {}); // 새 시트면 처음부터 다시 쓴다
  return { id, email };
}
export const clearConfig = async (db) => { await D.delSetting(db, K.cfg); await D.delSetting(db, K.state); };

// ---------- 구글 로그인 ----------
function pemToPkcs8(pem) {
  const b64 = String(pem).replace(/-----[^-]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
const b64uJson = (o) => b64uFromBytes(enc.encode(JSON.stringify(o)));
export async function signJwt(email, pem, nowSec = Math.floor(Date.now() / 1000)) {
  const head = b64uJson({ alg: "RS256", typ: "JWT" });
  const body = b64uJson({ iss: email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 });
  const key = await crypto.subtle.importKey("pkcs8", pemToPkcs8(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64uFromBytes(new Uint8Array(sig))}`;
}

function googleError(status, data, email) {
  const msg = String((data && data.error && (data.error.message || data.error_description)) || (data && data.error_description) || "").slice(0, 160);
  if (status === 403 || status === 404)
    return `구글 시트가 서비스 계정을 받아 주지 않았습니다. 시트 오른쪽 위 [공유] 에서 ${email} 을 '편집자'로 추가했는지 확인하세요.${msg ? ` (${msg})` : ""}`;
  if (status === 400 && !/invalid_grant|invalid_client|jwt|signature|token/i.test(msg)) return `구글이 요청을 거절했습니다${msg ? `: ${msg}` : ""}`;
  if (status === 400 || status === 401) return `구글 로그인이 거절됐습니다 — 열쇠가 지워졌거나 틀렸을 수 있습니다.${msg ? ` (${msg})` : ""}`;
  if (status === 429) return "구글 요청이 잠시 몰렸습니다. 다음 차례에 다시 보냅니다.";
  return `구글 응답 ${status}${msg ? `: ${msg}` : ""}`;
}

async function call(fetchImpl, url, init, email) {
  let res;
  try { res = await fetchImpl(url, init); } catch { return { error: "구글 서버에 연결하지 못했습니다." }; }
  let data = null; try { data = await res.json(); } catch {}
  return res.ok ? { data } : { error: googleError(res.status, data, email) };
}

// ---------- 시트에 쓰기 ----------
/** 표를 통째로 다시 쓴다. 지난번보다 줄이 줄었으면 남은 꼬리를 지운다. */
export async function pushToSheet(env, db, { fetchImpl = fetch, nowSec } = {}) {
  const cfg = await getConfig(env, db);
  if (!cfg) return { skipped: "not-configured" };
  const pem = await unseal(env, cfg.key);
  if (!pem) return { error: "저장한 열쇠를 열지 못했습니다(서버 비밀값이 바뀌었을 수 있음). 열쇠를 다시 넣어 주세요." };
  const st = await getState(db);
  const tok = await call(fetchImpl, TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: await signJwt(cfg.email, pem, nowSec) }) }, cfg.email);
  const fail = async (error) => { await setState(db, { ...st, at: new Date().toISOString(), error }); return { error }; };
  if (tok.error) return fail(tok.error);
  const auth = { authorization: `Bearer ${tok.data && tok.data.access_token}`, "content-type": "application/json" };
  // 탭 하나를 통째로 다시 쓴다 — 2,000줄씩 보내고, 쓴 줄 아래는 끝까지 지운다(처음 연결한 시트에 원래 있던 줄이 남지 않게).
  // tab 이 없으면 맨 왼쪽 탭.
  // 쓰기 전에 탭의 칸(줄 · 열) 수를 늘려 둔다 — 구글은 '시트 밖에서 시작하는 범위' 에는 쓰지 못한다.
  // (2026-12-06 실측: 광고주가 2,000곳을 넘자 2,001번째 줄부터 보내는 두 번째 묶음이 'exceeds grid limits' 로 거절돼 시트가 다시 멈춤)
  const ensureGrid = async (tab, rows, cols) => {
    const meta = await call(fetchImpl, `${SHEETS}/${cfg.id}?fields=sheets.properties(sheetId,title,index,gridProperties)`, { headers: auth }, cfg.email);
    if (meta.error) return meta.error;
    const sheets = ((meta.data && meta.data.sheets) || []).map((x) => x.properties || {});
    const sh = tab ? sheets.find((p) => p.title === tab) : sheets.slice().sort((a, b) => (a.index | 0) - (b.index | 0))[0];
    const g = sh && sh.gridProperties;
    if (!g) return "";
    const requests = [];
    if ((g.rowCount | 0) < rows) requests.push({ appendDimension: { sheetId: sh.sheetId, dimension: "ROWS", length: rows - (g.rowCount | 0) + 500 } });
    if ((g.columnCount | 0) < cols) requests.push({ appendDimension: { sheetId: sh.sheetId, dimension: "COLUMNS", length: cols - (g.columnCount | 0) } });
    if (!requests.length) return "";
    const r = await call(fetchImpl, `${SHEETS}/${cfg.id}:batchUpdate`, { method: "POST", headers: auth, body: JSON.stringify({ requests }) }, cfg.email);
    return r.error || "";
  };
  const writeTab = async (tab, values) => {
    const pre = tab ? `${encodeURIComponent(`'${tab}'`)}!` : "";
    const grown = await ensureGrid(tab, values.length, Math.max(1, ...values.map((r) => r.length)));
    if (grown) return grown;
    for (let i = 0; i < values.length; i += CHUNK) {
      const r = await call(fetchImpl, `${SHEETS}/${cfg.id}/values/${pre}A${i + 1}?valueInputOption=RAW`,
        { method: "PUT", headers: auth, body: JSON.stringify({ values: values.slice(i, i + CHUNK) }) }, cfg.email);
      if (r.error) return r.error;
    }
    const r = await call(fetchImpl, `${SHEETS}/${cfg.id}/values/${pre}A${values.length + 1}:AZ:clear`, { method: "POST", headers: auth, body: "{}" }, cfg.email);
    // 표가 시트 끝까지 꽉 찼으면 아래에 지울 줄이 없다 — 구글은 이걸 '범위가 시트 밖' 오류로 돌려준다(2026-12-06 시트가 1,130줄에서 멈춘 원인)
    if (r.error && /exceeds grid limits/i.test(r.error)) return "";
    return r.error || "";
  };
  // 같은 사업자번호(한 회사의 여러 홈페이지)는 한 줄로 — 맨 끝 열에 나머지 주소를 적는다
  // 광고주 표는 **한 번만** 읽고, 다른 탭(이메일 있는 곳 · 동의 요청 대상)은 여기서 걸러 쓴다 — 예전엔 세 번 통째로 읽었다(D1 무료 한도)
  const raw = await listAds(db, { limit: SHEET_ROWS });
  const allRows = mergeSameBiz(raw);
  const values = toCsvRows(allRows);
  const err = await writeTab(null, values);
  if (err) return fail(err);
  // 함께 쓰는 탭 — 없으면 만든다
  const meta = await call(fetchImpl, `${SHEETS}/${cfg.id}?fields=sheets.properties.title`, { headers: auth }, cfg.email);
  if (meta.error) return fail(meta.error);
  const have = new Set(((meta.data && meta.data.sheets) || []).map((x) => x.properties && x.properties.title));
  const fm = await footerMode(db); // 계약 모드가 켜져 있으면 동의 탭(요청 대상·수집 동의)은 필요 없어 안 만든다
  const wantConsentTabs = !fm.on;
  // '연락 가능 업체' 탭은 계약/동의 모드와 무관하게 늘 유지(이메일 있는 곳만 추린 뷰) + 동의 탭은 계약 모드 꺼졌을 때만.
  const want = [CONTACT_TAB, ...(wantConsentTabs ? [EXTRA_TABS.needConsent, CONSENT_TAB] : [])];
  const missing = want.filter((t) => !have.has(t));
  if (missing.length) {
    const r = await call(fetchImpl, `${SHEETS}/${cfg.id}:batchUpdate`, { method: "POST", headers: auth,
      body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }) }, cfg.email);
    if (r.error) return fail(r.error);
  }
  let consents = 0, marks = 0;
  if (wantConsentTabs) {
    // '수집 동의' 탭 — 사람이 올린 동의 목록을 읽어 반영(사람이 쓴 줄은 안 지운다)
    const cpre = `${encodeURIComponent(`'${CONSENT_TAB}'`)}!`;
    if (missing.includes(CONSENT_TAB)) {
      await call(fetchImpl, `${SHEETS}/${cfg.id}/values/${cpre}A1?valueInputOption=RAW`, { method: "PUT", headers: auth, body: JSON.stringify({ values: [CONSENT_HEAD] }) }, cfg.email);
    } else {
      const got = await call(fetchImpl, `${SHEETS}/${cfg.id}/values/${cpre}A2:D5000`, { headers: auth }, cfg.email);
      if (!got.error) consents = await saveConsents(db, ((got.data && got.data.values) || []).map((r) => ({ url: r[0], biz_no: r[1], date: r[2], note: r[3] })));
    }
    // '동의 요청 대상' 탭 — 다시 쓰기 전에 A열 표시(범위 드래그)를 읽어 한 번에 처리
    const npre = `${encodeURIComponent(`'${EXTRA_TABS.needConsent}'`)}!`;
    if (!missing.includes(EXTRA_TABS.needConsent)) {
      const got = await call(fetchImpl, `${SHEETS}/${cfg.id}/values/${npre}A2:D${SHEET_ROWS + 1}`, { headers: auth }, cfg.email);
      if (!got.error) {
        const picked = ((got.data && got.data.values) || []).filter((r) => String(r[0] || "").trim()).map((r) => ({ url: r[2], biz_no: r[3] }));
        if (picked.length) marks = await applyConsentMarks(db, picked, { note: "시트 동의 표시" });
      }
    }
    // listAds({needConsent}) 와 같은 조건 — 하단에 이메일은 있는데 주소가 없고, 사업자번호로 아직 동의 처리 안 된 곳(위에서 방금 반영한 동의까지)
    const agreed = (await consentSet(db)).biz;
    const needRows = needConsentRows(raw.filter((r) => Number(r.footer_has_email) === 1 && !r.email
      && (!r.biz_no || !agreed.has(String(r.biz_no).replace(/[-\s]/g, "")))));
    const e = await writeTab(EXTRA_TABS.needConsent, needRows);
    if (e) return fail(e);
  }
  // 2026-12-06 — 구조 정리(대표 지시): 탭 둘로 고정한다.
  //   ① '광고주'(맨 왼쪽) = 원본 전체 — 모든 광고주·모든 열.
  //   ② '연락 가능 업체' = ①에서 **이메일이 실제로 있는 곳만** 추린 좁은 뷰(영업에 바로 쓰는 한 장).
  // 처음(2026-12-06 오전)엔 ②가 ①의 이메일 열을 통째로 복사하는 중복이라 껐었는데, 대표가 '이메일 있는 곳만
  // 모인 한 장'을 원해 **걸러낸 뷰**로 되살린다(중복 아님 — hasEmail 로 줄 수가 줄고 열도 영업용으로 좁다).
  // 매시간 통째로 다시 쓰므로 ①과 늘 맞는다. (동의 탭은 사람이 입력하는 장치라 footer 모드 off 일 때만 — 위 블록.)
  // 예전에 잘못 저장된 남의 큰 회사 주소(emailFitsSite)는 연락 목록에 올리지 않는다
  const contacts = mergeSameEmail(mergeSameBiz(raw.filter((r) => String(r.email || "") !== "" && emailFitsSite(r.email, r.url))));   // 같은 회사 · 같은 메일은 한 줄로
  const ce = await writeTab(CONTACT_TAB, contactRows(contacts));
  if (ce) return fail(ce);
  const emails = contacts.length;
  await setState(db, { at: new Date().toISOString(), rows: values.length, emails, contacts: contacts.length, consents: consents + marks, error: "" });
  return { rows: values.length };
}

/** 5분 크론 — 연결돼 있고 지난번 뒤로 1시간이 지났으면 보낸다. 보냈으면 true(그 차례엔 다른 바깥 요청을 줄인다). */
export async function syncIfDue(env, { fetchImpl, nowMs = Date.now() } = {}) {
  const db = env.DB;
  if (!(await D.getSetting(db, K.cfg))) return { skipped: "not-configured" };
  const st = await getState(db);
  if (st.at && nowMs - Date.parse(st.at) < SYNC_EVERY_MIN * 60e3) return { skipped: "not-due" };
  // 한국시간 01~08시는 키워드 수집이 쉬어 바뀌는 게 적다 — 한 번 보낼 때 광고주 표를 통째로 읽으므로 밤에는 쉰다(D1 무료 한도)
  const h = new Date(nowMs + 9 * 3600e3).getUTCHours();
  if (st.at && h >= 1 && h < 9) return { skipped: "night" };
  return pushToSheet(env, db, { fetchImpl });
}
