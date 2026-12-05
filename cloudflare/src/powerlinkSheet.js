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
import { listAds, toCsvRows } from "./powerlink.js";

export const SHEET_ROWS = 10000;     // 시트로 보내는 최대 줄 수 (최근에 본 순)
export const CHUNK = 2000;           // 한 번에 보내는 줄 수 (요청 크기를 작게)
export const SYNC_EVERY_MIN = 60;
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
  const values = toCsvRows(await listAds(db, { limit: SHEET_ROWS }));
  // 첫 시트(맨 왼쪽 탭)에 쓴다 — 범위에 탭 이름을 안 붙이면 첫 탭이다
  for (let i = 0; i < values.length; i += CHUNK) {
    const r = await call(fetchImpl, `${SHEETS}/${cfg.id}/values/A${i + 1}?valueInputOption=RAW`,
      { method: "PUT", headers: auth, body: JSON.stringify({ values: values.slice(i, i + CHUNK) }) }, cfg.email);
    if (r.error) return fail(r.error);
  }
  // 쓴 줄 아래는 끝까지 지운다. 지난번 줄 수만 믿으면, 처음 연결했을 때 시트에 원래 있던 줄(손으로 넣은 것 등)이
  // 새 머리줄 아래에 그대로 남아 칸이 어긋난 채로 섞인다 — 실제로 그렇게 났다.
  {
    const r = await call(fetchImpl, `${SHEETS}/${cfg.id}/values/A${values.length + 1}:AZ:clear`, { method: "POST", headers: auth, body: "{}" }, cfg.email);
    if (r.error) return fail(r.error);
  }
  await setState(db, { at: new Date().toISOString(), rows: values.length, error: "" });
  return { rows: values.length };
}

/** 5분 크론 — 연결돼 있고 지난번 뒤로 1시간이 지났으면 보낸다. 보냈으면 true(그 차례엔 다른 바깥 요청을 줄인다). */
export async function syncIfDue(env, { fetchImpl, nowMs = Date.now() } = {}) {
  const db = env.DB;
  if (!(await D.getSetting(db, K.cfg))) return { skipped: "not-configured" };
  const st = await getState(db);
  if (st.at && nowMs - Date.parse(st.at) < SYNC_EVERY_MIN * 60e3) return { skipped: "not-due" };
  return pushToSheet(env, db, { fetchImpl });
}
