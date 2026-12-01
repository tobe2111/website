// 문의 추적 — 네이버 광고로 들어온 손님이 전화 · 카톡 · 상담 신청 · 결제까지 했는지 우리가 직접 셉니다.
//
// 흐름:
//   ① 고객 홈페이지에 <script src="https://우리주소/ct/열쇠.js" async></script> 한 줄
//   ② 손님이 네이버 광고를 누르고 들어오면, 네이버가 주소에 붙여 주는 꼬리표(n_keyword_id · n_ad_group · n_query …)를
//      읽어 '어떤 키워드로 왔는지' 를 서버에 남깁니다 (visit)
//   ③ 그 손님이 전화번호 · 카톡 · 톡톡 · 예약 버튼을 누르거나 상담 신청서를 내거나 완료 페이지에 닿으면 그 행동을 남깁니다.
//      어느 키워드 덕분인지는 브라우저가 아니라 서버가 앞서 남긴 방문 기록으로 정합니다 (가짜 신호를 막기 쉽게)
//   ④ 매일 아침 자동 실행이 GET /ads/api/leads/:id 로 키워드별 '문의 수' 를 받아 판단에 씁니다
//
// 개인정보: 이름 · 전화번호 · 입력 내용은 받지 않습니다. 브라우저마다 무작위 번호(vid) 하나만 씁니다.
// ⚠️ 로그(console.*)에 고객사 이름 · 번호를 남기지 않습니다.
import { cap } from "./util.js";
import * as D from "./db.js";

export const LEAD_TYPES = { call: "전화 버튼", kakao: "카카오톡 상담", talk: "네이버 톡톡", book: "네이버 예약", form: "상담 신청서", done: "완료 페이지", buy: "결제" };
const TYPES = new Set(["visit", "ping", ...Object.keys(LEAD_TYPES)]);
export const TRACK_KEY_RE = /^[A-Za-z0-9_-]{12,40}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;
export const ATTR_DAYS = 30;            // 광고로 온 뒤 이 기간 안의 문의까지 광고 덕분으로 봄
export const IP_DAILY_MAX = 400;        // 한 주소(IP)에서 하루에 받는 신호 수 상한 — 장난 · 봇 막기
export const KEEP_DAYS = 400;
const DAY = 86400000;
const kstDay = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const dayBefore = (ymd, n) => new Date(Date.parse(ymd + "T00:00:00Z") - n * DAY).toISOString().slice(0, 10);

export function newTrackKey() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return "ct" + Array.from(b, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 20);
}

// 완료 페이지 주소 — 줄바꿈 · 쉼표로 여러 개. 경로만 남김 (/thanks, /order/complete)
export function cleanDone(raw) {
  const out = [];
  for (let s of String(raw || "").split(/[\n,]+/)) {
    s = s.trim();
    if (!s) continue;
    try { if (/^https?:\/\//i.test(s)) s = new URL(s).pathname; } catch { continue; }
    if (!s.startsWith("/")) s = "/" + s;
    s = s.replace(/[^A-Za-z0-9/_\-.%~]/g, "").slice(0, 120);
    if (s.length > 1 && !out.includes(s)) out.push(s);
    if (out.length >= 5) break;
  }
  return out;
}

// 고객 홈페이지에 붙는 스크립트. 오래된 브라우저에서도 돌게 ES5 로 씁니다.
export function trackerJs(key, origin, done = []) {
  const cfg = JSON.stringify({ k: key, e: origin + "/ct/e", d: done }).replace(/</g, "\\u003c");
  return `/* 유어팀 문의 추적 — 이름 · 전화번호 · 입력 내용은 보내지 않습니다 */
(function(){
var C=${cfg};
if(window.__ytct)return;window.__ytct=1;
var ls=null;try{ls=window.localStorage;ls.getItem("_ytct_v");}catch(e){ls=null;}
function g(k){try{return ls?ls.getItem(k):null;}catch(e){return null;}}
function s(k,v){try{if(ls)ls.setItem(k,v);}catch(e){}}
var vid=g("_ytct_v");if(!vid){vid=(new Date().getTime()).toString(36)+Math.random().toString(36).slice(2,12);s("_ytct_v",vid);}
function send(o){o.k=C.k;o.v=vid;var b=JSON.stringify(o);
try{if(navigator.sendBeacon&&navigator.sendBeacon(C.e,new Blob([b],{type:"text/plain"})))return;}catch(e){}
try{var x=new XMLHttpRequest();x.open("POST",C.e,true);x.setRequestHeader("Content-Type","text/plain");x.send(b);}catch(e){}}
function qp(n){var m=new RegExp("[?&]"+n+"=([^&#]*)").exec(location.search);if(!m)return "";try{return decodeURIComponent(m[1].replace(/\\+/g," "));}catch(e){return m[1];}}
var kid=qp("n_keyword_id"),gid=qp("n_ad_group"),kw=qp("n_keyword"),q=qp("n_query"),med=qp("n_media"),ref=document.referrer||"",a=null;
if(kid||gid||kw||med)a={s:"ad",kid:kid,gid:gid,kw:kw,q:q};
else if(qp("NaPm")||/^https?:\\/\\/([a-z0-9-]+\\.)*(ader|search)\\.naver\\.com/i.test(ref))a={s:"naver"};
if(a){send({t:"visit",a:a});}
else{var td=new Date().toISOString().slice(0,10);if(g("_ytct_p")!==td){s("_ytct_p",td);send({t:"ping"});}}
var last={};
function ev(t,val){var now=new Date().getTime();if(t!=="buy"&&last[t]&&now-last[t]<30000)return;last[t]=now;send({t:t,val:Number(val)||0});}
document.addEventListener("click",function(e){var el=e.target;while(el&&el.tagName!=="A")el=el.parentNode;if(!el||!el.getAttribute)return;
var h=(el.getAttribute("href")||"").toLowerCase();
if(h.indexOf("tel:")===0)ev("call");
else if(/(pf\\.kakao\\.com|open\\.kakao\\.com|talk\\.kakao|qr\\.kakao\\.com)/.test(h))ev("kakao");
else if(/talk\\.naver\\.com/.test(h))ev("talk");
else if(/booking\\.naver\\.com|m\\.booking\\.naver\\.com/.test(h))ev("book");},true);
document.addEventListener("submit",function(e){var f=e.target;if(!f||f.tagName!=="FORM")return;
if(f.getAttribute("role")==="search"||f.querySelector("input[type=password]"))return;
var n=f.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=search]),textarea,select").length;if(n<2)return;
if(/search|login|signin|newsletter/i.test((f.getAttribute("action")||"")+" "+(f.id||"")+" "+(f.className||"")))return;
ev("form");},true);
for(var i=0;i<C.d.length;i++){if(location.pathname.indexOf(C.d[i])===0){ev("done");break;}}
var Q=window.ytct&&window.ytct.q||[];
window.ytct=function(t,val){if(/^(buy|done|form|call|kakao|talk|book)$/.test(String(t)))ev(String(t),val);};
for(var j=0;j<Q.length;j++)window.ytct.apply(null,Q[j]);
})();
`;
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" };
const noContent = () => new Response(null, { status: 204, headers: { ...CORS, "cache-control": "no-store" } });

// /ct/열쇠.js — 스크립트 / /ct/e — 신호 받기
export async function handleTrack({ db, url, request, ip }) {
  const path = url.pathname;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const jm = /^\/ct\/([A-Za-z0-9_-]{12,40})\.js$/.exec(path);
  if (jm && request.method === "GET") {
    const c = await D.first(db, "SELECT track_done FROM ads_clients WHERE track_key=?", jm[1]);
    if (!c) return new Response("/* 문의 추적: 등록되지 않은 열쇠 */", { status: 404, headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
    return new Response(trackerJs(jm[1], url.origin, cleanDone(c.track_done)), { headers: {
      "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=600", ...CORS, "x-content-type-options": "nosniff" } });
  }
  if (path === "/ct/e" && request.method === "POST") {
    const raw = await request.text().catch(() => "");
    if (raw.length > 2000) return noContent();
    let b;
    try { b = JSON.parse(raw); } catch { return noContent(); }
    await collect(db, b, ip).catch((e) => console.error("ct collect:", e && e.message));
    return noContent();   // 무엇이 와도 같은 답 — 바깥에서 열쇠가 맞는지 떠볼 수 없게
  }
  return new Response("Not Found", { status: 404, headers: CORS });
}

export async function collect(db, b, ip = "?", now = Date.now()) {
  if (!b || typeof b !== "object") return { ok: false, why: "shape" };
  const key = String(b.k || ""), vid = String(b.v || ""), type = String(b.t || "");
  if (!TRACK_KEY_RE.test(key) || !/^[a-z0-9]{6,40}$/.test(vid) || !TYPES.has(type)) return { ok: false, why: "shape" };
  const c = await D.first(db, "SELECT customer_id, track_seen FROM ads_clients WHERE track_key=?", key);
  if (!c) return { ok: false, why: "key" };
  const at = new Date(now).toISOString(), day = kstDay(now);
  // 설치 확인 신호 — 한 시간에 한 번만 기록
  if (!c.track_seen || Date.parse(c.track_seen) < now - 3600000) await D.run(db, "UPDATE ads_clients SET track_seen=? WHERE customer_id=?", at, c.customer_id);
  if (type === "ping") return { ok: true, type };
  const { takeQuota } = await import("./ads.js");
  if (!(await takeQuota(db, "ct:" + cap(String(ip), 60), IP_DAILY_MAX, day))) return { ok: false, why: "quota" };
  if (type === "visit") {
    const a = b.a && typeof b.a === "object" ? b.a : {};
    const src = a.s === "ad" ? "ad" : a.s === "naver" ? "naver" : "";
    if (!src) return { ok: false, why: "src" };
    const kid = ID_RE.test(String(a.kid || "")) ? String(a.kid) : "", gid = ID_RE.test(String(a.gid || "")) ? String(a.gid) : "";
    await D.run(db, `INSERT OR IGNORE INTO ads_track (customer_id, day, vid, type, src, kw_id, ag_id, kw, q, value, at) VALUES (?,?,?,?,?,?,?,?,?,0,?)`,
      c.customer_id, day, vid, "visit", src, kid, gid, cap(String(a.kw || "").trim(), 80), cap(String(a.q || "").trim(), 80), at);
  } else {
    // 어느 광고 덕분인지는 서버에 남은 방문 기록으로 (최근 30일 중 가장 마지막 방문)
    const v = await D.first(db, `SELECT src, kw_id, ag_id, kw, q FROM ads_track WHERE customer_id=? AND vid=? AND type='visit' AND day>=?
      ORDER BY day DESC LIMIT 1`, c.customer_id, vid, dayBefore(day, ATTR_DAYS));
    const val = type === "buy" ? Math.max(0, Math.min(100_000_000, Math.round(Number(b.val) || 0))) : 0;
    await D.run(db, `INSERT INTO ads_track (customer_id, day, vid, type, src, kw_id, ag_id, kw, q, value, at) VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(customer_id, day, vid, type) DO UPDATE SET value=MAX(ads_track.value, excluded.value)`,
      c.customer_id, day, vid, type, v ? v.src : "other", v ? v.kw_id : "", v ? v.ag_id : "", v ? v.kw : "", v ? v.q : "", val, at);
  }
  if (Math.random() < 0.002) await D.run(db, "DELETE FROM ads_track WHERE day < ?", dayBefore(day, KEEP_DAYS)).catch(() => {});
  return { ok: true, type };
}

// 기간 요약 — 자동 실행(판단) · 운영사 콘솔 · 리포트가 함께 씀
export async function leadSummary(db, cid, since, until) {
  const rows = await D.all(db, `SELECT type, src, kw_id, ag_id, kw, q, day, COUNT(*) AS n, SUM(value) AS v FROM ads_track
    WHERE customer_id=? AND day>=? AND day<=? GROUP BY type, src, kw_id, ag_id, kw, q, day LIMIT 50000`, String(cid), since, until);
  const total = { visits: 0, adVisits: 0, naverVisits: 0, leads: 0, adLeads: 0, naverLeads: 0, otherLeads: 0, value: 0, adValue: 0, byType: {} };
  const kws = new Map(), qs = new Map(), days = new Map();
  for (const r of rows) {
    const n = Number(r.n) || 0, v = Number(r.v) || 0, isLead = r.type in LEAD_TYPES;
    const d = days.get(r.day) || { date: r.day, visits: 0, leads: 0, adLeads: 0 };
    days.set(r.day, d);
    if (r.type === "visit") {
      total.visits += n;
      d.visits += n;
      if (r.src === "ad") total.adVisits += n; else total.naverVisits += n;
    } else if (isLead) {
      total.leads += n;
      total.value += v;
      total.byType[r.type] = (total.byType[r.type] || 0) + n;
      d.leads += n;
      if (r.src === "ad") { total.adLeads += n; total.adValue += v; d.adLeads += n; } else if (r.src === "naver") total.naverLeads += n; else total.otherLeads += n;
    }
    if (r.src === "ad" && (r.kw_id || r.kw)) {
      const k = r.kw_id || "name:" + r.kw;
      const x = kws.get(k) || { id: r.kw_id, adgroupId: r.ag_id, name: r.kw, visits: 0, leads: 0, value: 0, byType: {} };
      kws.set(k, x);
      if (!x.name && r.kw) x.name = r.kw;
      if (r.type === "visit") x.visits += n;
      else if (isLead) { x.leads += n; x.value += v; x.byType[r.type] = (x.byType[r.type] || 0) + n; }
    }
    if (r.src === "ad" && r.q) {
      const x = qs.get(r.q) || { q: r.q, visits: 0, leads: 0 };
      qs.set(r.q, x);
      if (r.type === "visit") x.visits += n; else if (isLead) x.leads += n;
    }
  }
  const c = await D.first(db, "SELECT track_seen, lead_value FROM ads_clients WHERE customer_id=?", String(cid));
  return {
    since, until, lastSeen: (c && c.track_seen) || "", leadValue: Number(c && c.lead_value) || 0, total,
    keywords: [...kws.values()].sort((a, b) => b.leads - a.leads || b.visits - a.visits).slice(0, 2000),
    queries: [...qs.values()].sort((a, b) => b.visits - a.visits).slice(0, 200),
    daily: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

// 우리 랜딩페이지(조직)에 자동으로 붙일 열쇠 — 5분 기억
const ORG_CACHE = new Map();
export async function trackKeyForOrg(db, assocId, now = Date.now()) {
  const k = String(assocId);
  const hit = ORG_CACHE.get(k);
  if (hit && now - hit.at < 300000) return hit.key;
  let key = "";
  try { key = ((await D.first(db, "SELECT track_key FROM ads_clients WHERE track_org=? AND track_key != '' LIMIT 1", k)) || {}).track_key || ""; } catch { key = ""; }
  ORG_CACHE.set(k, { key, at: now });
  if (ORG_CACHE.size > 500) ORG_CACHE.clear();
  return key;
}
export const forgetOrgKeys = () => ORG_CACHE.clear();

// 운영사 화면에서 보는 설치 상태
export function trackStatus(c, now = Date.now()) {
  if (!c.track_key) return { key: "none", label: "아직 안 만듦" };
  if (!c.track_seen) return { key: "wait", label: "설치 신호 없음" };
  const h = (now - Date.parse(c.track_seen)) / 3600000;
  if (h > 72) return { key: "stale", label: "3일 넘게 신호 없음 — 코드가 빠졌는지 확인" };
  return { key: "ok", label: "작동 중" };
}
