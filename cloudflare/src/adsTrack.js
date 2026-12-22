// 문의 추적, 네이버 광고로 들어온 손님이 전화 · 카톡 · 상담 신청 · 결제까지 했는지 우리가 직접 셉니다.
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
export const IP_DAILY_MAX = 400;        // 한 주소(IP)에서 하루에 받는 신호 수 상한, 장난 · 봇 막기
export const IP_LEADS_PER_DAY = 3;      // 한 주소에서 한 고객에게 하루 문의 수 상한
export const CLIENT_LEADS_PER_DAY = 300;
// IPv6 는 한 집 · 한 회선이 /64 덩어리를 통째로 받아 끝자리를 마음대로 바꿀 수 있음 → 앞 4칸으로 묶어 셈
export function ipKey(ip) {
  const s = String(ip || "?").trim().toLowerCase();
  if (s.includes(":")) return s.split(":").slice(0, 4).join(":");
  return cap(s, 45);
}
// 주소는 그대로 남기지 않음, 고객마다 다른 짧은 지문만 (같은 주소인지 견주는 데만 씀)
// 같은 날 같은 주소인지 견주는 데만 씀, 비밀값 · 날짜를 섞은 HMAC 이라, 고객 번호를 알아도 주소를 거꾸로 찾을 수 없고 날이 바뀌면 이어지지 않음
// (예전: 고정된 소금만 섞은 SHA-256 이라 IPv4 전체를 몇 분이면 맞춰 볼 수 있었음)
async function ipHash(cid, ipk, day = "", secret = "") {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret || "ytct-fallback")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const d = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${cid}|${ipk}|${day}`));
  return Array.from(new Uint8Array(d).slice(0, 6), (x) => x.toString(16).padStart(2, "0")).join("");
}
export const CLIENT_VISITS_PER_DAY = 5000;   // 고객 한 곳이 하루에 받는 방문 신호 상한, 여러 주소로 가짜 방문을 쏟아붓지 못하게
export const BUY_VALUE_MAX = 10_000_000;     // 결제 금액 한 건 상한 (판단에는 안 쓰고 보여 주기만, 그래도 터무니없는 값은 자름)
const Q_KEEP_DAYS = 90;                      // 손님이 실제로 검색한 말(q)은 90일만 보관 (그 뒤엔 지움, 개인 정보가 섞일 수 있어서)
export const KEEP_DAYS = 400;
export const REPEAT_MIN = 3;            // 같은 주소에서 하루 광고 방문이 이만큼이면 '반복 클릭 의심' (그날 문의가 없을 때)
const DAY = 86400000;
const kstDay = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const dayBefore = (ymd, n) => new Date(Date.parse(ymd + "T00:00:00Z") - n * DAY).toISOString().slice(0, 10);

export function newTrackKey() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return "ct" + Array.from(b, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 20);
}

// 완료 페이지 주소, 줄바꿈 · 쉼표로 여러 개. 경로만 남김 (/thanks, /order/complete)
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
  return `/* 유어팀 문의 추적, 이름 · 전화번호 · 입력 내용은 보내지 않습니다 */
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
if(a)a.dv=/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent||"")?"m":"p";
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

// /ct/열쇠.js, 스크립트 / /ct/e, 신호 받기
export async function handleTrack({ env, db, url, request, ip }) {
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
    await collect(db, b, ip, Date.now(), { env, origin: url.origin }).catch((e) => console.error("ct collect:", e && e.message));
    return noContent();   // 무엇이 와도 같은 답, 바깥에서 열쇠가 맞는지 떠볼 수 없게
  }
  return new Response("Not Found", { status: 404, headers: CORS });
}

export async function collect(db, b, ip = "?", now = Date.now(), opts = {}) {
  if (!b || typeof b !== "object") return { ok: false, why: "shape" };
  const key = String(b.k || ""), vid = String(b.v || ""), type = String(b.t || "");
  if (!TRACK_KEY_RE.test(key) || !/^[a-z0-9]{6,40}$/.test(vid) || !TYPES.has(type)) return { ok: false, why: "shape" };
  const c = await D.first(db, "SELECT customer_id, track_seen FROM ads_clients WHERE track_key=?", key);
  if (!c) return { ok: false, why: "key" };
  const at = new Date(now).toISOString(), day = kstDay(now);
  // 설치 확인 신호, 한 시간에 한 번만 기록
  if (!c.track_seen || Date.parse(c.track_seen) < now - 3600000) await D.run(db, "UPDATE ads_clients SET track_seen=? WHERE customer_id=?", at, c.customer_id);
  if (type === "ping") return { ok: true, type };
  const { takeQuota } = await import("./ads.js");
  const ipk = ipKey(ip);
  if (!(await takeQuota(db, "ct:" + ipk, IP_DAILY_MAX, day))) return { ok: false, why: "quota" };
  const env = opts.env || {};
  const iph = await ipHash(c.customer_id, ipk, day, env.ADS_TRACK_SECRET || env.SESSION_SECRET || "");
  if (type === "visit") {
    const a = b.a && typeof b.a === "object" ? b.a : {};
    const src = a.s === "ad" ? "ad" : a.s === "naver" ? "naver" : "";
    if (!src) return { ok: false, why: "src" };
    if (!(await takeQuota(db, `ctv:${c.customer_id}`, CLIENT_VISITS_PER_DAY, day))) return { ok: false, why: "quota" };
    const kid = ID_RE.test(String(a.kid || "")) ? String(a.kid) : "", gid = ID_RE.test(String(a.gid || "")) ? String(a.gid) : "";
    // 같은 날 다시 오면: 광고로 온 방문이 그 전 방문(자연 검색 등)을 덮음, 마지막 광고 클릭이 그 손님의 출처
    await D.run(db, `INSERT INTO ads_track (customer_id, day, vid, type, src, kw_id, ag_id, kw, q, value, at, dev, iph) VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?)
      ON CONFLICT(customer_id, day, vid, type) DO UPDATE SET src=excluded.src, kw_id=excluded.kw_id, ag_id=excluded.ag_id, kw=excluded.kw, q=excluded.q,
        at=excluded.at, dev=excluded.dev, iph=excluded.iph WHERE excluded.src='ad' OR ads_track.src!='ad'`,
      c.customer_id, day, vid, "visit", src, kid, gid, cap(String(a.kw || "").trim(), 80), cap(String(a.q || "").trim(), 80), at,
      a.dv === "m" ? "m" : a.dv === "p" ? "p" : "", iph);
  } else {
    const val = type === "buy" ? Math.max(0, Math.min(BUY_VALUE_MAX, Math.round(Number(b.val) || 0))) : 0;
    // 한 손님의 하루 문의는 한 건, 신청서를 내고 완료 페이지로 넘어가도 두 번 세지 않음 (결제 금액만 보탬)
    const dup = await D.first(db, `SELECT rowid AS id FROM ads_track WHERE customer_id=? AND day=? AND vid=? AND type IN ${LEAD_IN} LIMIT 1`, c.customer_id, day, vid);
    if (dup) {
      if (val) await D.run(db, "UPDATE ads_track SET value=MAX(value, ?) WHERE rowid=?", val, dup.id);
      return { ok: true, type, dup: true };
    }
    // 가짜 신호 막기, 한 주소(IP)에서 이 고객에게 하루 문의 3건 · 고객당 하루 300건까지
    if (!(await takeQuota(db, `ctl:${c.customer_id}:${ipk}`, IP_LEADS_PER_DAY, day))) return { ok: false, why: "quota" };
    if (!(await takeQuota(db, `ctc:${c.customer_id}`, CLIENT_LEADS_PER_DAY, day))) return { ok: false, why: "quota" };
    // 어느 광고 덕분인지는 서버에 남은 방문 기록으로 (최근 30일 중 가장 마지막 방문).
    // 같은 날 문의는 방문과 같은 주소(IP)에서 왔을 때만 그 키워드 덕분으로 침, 남의 열쇠로 가짜 문의를 붙이기 어렵게
    const v0 = await D.first(db, `SELECT src, kw_id, ag_id, kw, q, dev, iph, day FROM ads_track WHERE customer_id=? AND vid=? AND type='visit' AND day>=?
      ORDER BY day DESC, at DESC LIMIT 1`, c.customer_id, vid, dayBefore(day, ATTR_DAYS));
    const v = v0 && (v0.day !== day || !v0.iph || v0.iph === iph) ? v0 : null;
    const ins = await D.run(db, `INSERT OR IGNORE INTO ads_track (customer_id, day, vid, type, src, kw_id, ag_id, kw, q, value, at, dev, iph) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      c.customer_id, day, vid, type, v ? v.src : "other", v ? v.kw_id : "", v ? v.ag_id : "", v ? v.kw : "", v ? v.q : "", val, at, v ? v.dev || "" : "", iph);
    const fresh = !!(ins && ins.meta && ins.meta.changes);
    if (fresh && opts.env && v && v.src === "ad") await leadAlert(opts.env, db, c.customer_id, { type, kw: v.kw, q: v.q, at }, opts.origin || "").catch(() => {});
  }
  if (Math.random() < 0.002) {
    await D.run(db, "DELETE FROM ads_track WHERE day < ?", dayBefore(day, KEEP_DAYS)).catch(() => {});
    await D.run(db, "UPDATE ads_track SET q='' WHERE day < ? AND q != ''", dayBefore(day, Q_KEEP_DAYS)).catch(() => {});
  }
  return { ok: true, type };
}

// 기간 요약, 자동 실행(판단) · 운영사 콘솔 · 리포트가 함께 씀
export async function leadSummary(db, cid, since, until) {
  // 합계 · 키워드 · 검색어 · 날짜를 따로 묶어 셈 (한 번에 묶으면 줄이 많아져 잘릴 수 있음)
  const A = [String(cid), since, until];
  const LEADSUM = `SUM(CASE WHEN type IN ${LEAD_IN} THEN 1 ELSE 0 END)`;
  const [tot, kwRows, qRows, dayRows] = await Promise.all([
    D.all(db, "SELECT type, src, COUNT(*) AS n, SUM(value) AS v FROM ads_track WHERE customer_id=? AND day>=? AND day<=? GROUP BY type, src", ...A),
    D.all(db, `SELECT kw_id, ag_id, kw, SUM(CASE WHEN type='visit' THEN 1 ELSE 0 END) AS visits, ${LEADSUM} AS leads,
        SUM(CASE WHEN type IN ${LEAD_IN} THEN value ELSE 0 END) AS value FROM ads_track
      WHERE customer_id=? AND day>=? AND day<=? AND src='ad' AND (kw_id != '' OR kw != '') GROUP BY kw_id, ag_id, kw ORDER BY leads DESC, visits DESC LIMIT 3000`, ...A),
    D.all(db, `SELECT q, ag_id, SUM(CASE WHEN type='visit' THEN 1 ELSE 0 END) AS visits, ${LEADSUM} AS leads FROM ads_track
      WHERE customer_id=? AND day>=? AND day<=? AND src='ad' AND q != '' GROUP BY q, ag_id ORDER BY visits DESC LIMIT 300`, ...A),
    D.all(db, `SELECT day, SUM(CASE WHEN type='visit' THEN 1 ELSE 0 END) AS visits, ${LEADSUM} AS leads,
        SUM(CASE WHEN type IN ${LEAD_IN} AND src='ad' THEN 1 ELSE 0 END) AS adLeads FROM ads_track
      WHERE customer_id=? AND day>=? AND day<=? GROUP BY day ORDER BY day`, ...A),
  ]);
  const total = { visits: 0, adVisits: 0, naverVisits: 0, leads: 0, adLeads: 0, naverLeads: 0, otherLeads: 0, value: 0, adValue: 0, byType: {} };
  for (const r of tot) {
    const n = Number(r.n) || 0, v = Number(r.v) || 0;
    if (r.type === "visit") { total.visits += n; if (r.src === "ad") total.adVisits += n; else total.naverVisits += n; }
    else if (r.type in LEAD_TYPES) {
      total.leads += n; total.value += v;
      total.byType[r.type] = (total.byType[r.type] || 0) + n;
      if (r.src === "ad") { total.adLeads += n; total.adValue += v; } else if (r.src === "naver") total.naverLeads += n; else total.otherLeads += n;
    }
  }
  const kws = new Map();
  for (const r of kwRows) {
    const k = r.kw_id || "name:" + r.kw;
    const x = kws.get(k) || { id: r.kw_id, adgroupId: r.ag_id, name: r.kw, visits: 0, leads: 0, value: 0 };
    kws.set(k, x);
    if (!x.name && r.kw) x.name = r.kw;
    x.visits += Number(r.visits) || 0; x.leads += Number(r.leads) || 0; x.value += Number(r.value) || 0;
  }
  const qs = new Map(qRows.map((r) => [r.q + "|" + (r.ag_id || ""), { q: r.q, adgroupId: r.ag_id || "", visits: Number(r.visits) || 0, leads: Number(r.leads) || 0 }]));
  const days = new Map(dayRows.map((r) => [r.day, { date: r.day, visits: Number(r.visits) || 0, leads: Number(r.leads) || 0, adLeads: Number(r.adLeads) || 0 }]));
  // 시간대(KST) · 기기별, 광고로 온 손님만. 시간대는 문의가 난 시각, 기기는 광고로 들어온 기기
  // 반복 클릭 의심, 같은 주소(고객별 지문)에서 하루 광고 방문 3번 이상인데 그날 문의는 0
  const [rep, repLead] = await Promise.all([
    D.all(db, `SELECT day, iph, COUNT(*) AS n FROM ads_track WHERE customer_id=? AND day>=? AND day<=? AND src='ad' AND type='visit' AND iph != ''
      GROUP BY day, iph HAVING COUNT(*) >= ? LIMIT 500`, String(cid), since, until, REPEAT_MIN),
    D.all(db, `SELECT DISTINCT day, iph FROM ads_track WHERE customer_id=? AND day>=? AND day<=? AND type IN ${LEAD_IN} AND iph != ''`, String(cid), since, until),
  ]);
  const leadSet = new Set(repLead.map((r) => r.day + "|" + r.iph));
  const sus = rep.filter((r) => !leadSet.has(r.day + "|" + r.iph));
  const repeat = { visits: sus.reduce((a, r) => a + (Number(r.n) || 0), 0), sources: sus.length,
    days: [...new Set(sus.map((r) => r.day))].sort().slice(-7) };
  const [hours, devs, unm] = await Promise.all([
    D.all(db, `SELECT (CAST(substr(at, 12, 2) AS INTEGER) + 9) % 24 AS h, COUNT(*) AS n FROM ads_track
      WHERE customer_id=? AND day>=? AND day<=? AND src='ad' AND type IN ${LEAD_IN} GROUP BY h`, String(cid), since, until),
    D.all(db, `SELECT dev, SUM(CASE WHEN type='visit' THEN 1 ELSE 0 END) AS visits, SUM(CASE WHEN type IN ${LEAD_IN} THEN 1 ELSE 0 END) AS leads
      FROM ads_track WHERE customer_id=? AND day>=? AND day<=? AND src='ad' AND dev != '' GROUP BY dev`, String(cid), since, until),
    D.first(db, `SELECT COUNT(*) AS n FROM ads_track WHERE customer_id=? AND day>=? AND outcome='' AND type IN ${LEAD_IN}`, String(cid), dayBefore(until, 30)),
  ]);
  const byHour = Array(24).fill(0);
  for (const h of hours) if (h.h >= 0 && h.h < 24) byHour[h.h] = Number(h.n) || 0;
  const byDevice = {};
  for (const d of devs) byDevice[d.dev] = { visits: Number(d.visits) || 0, leads: Number(d.leads) || 0 };
  const c = await D.first(db, "SELECT track_seen, lead_value FROM ads_clients WHERE customer_id=?", String(cid));
  return {
    since, until, lastSeen: (c && c.track_seen) || "", leadValue: Number(c && c.lead_value) || 0, total, byHour, byDevice,
    unmarked: Number(unm && unm.n) || 0, repeat,
    keywords: [...kws.values()].sort((a, b) => b.leads - a.leads || b.visits - a.visits).slice(0, 2000),
    queries: [...qs.values()].sort((a, b) => b.visits - a.visits).slice(0, 200),
    daily: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

// 우리 랜딩페이지(조직)에 자동으로 붙일 열쇠, 5분 기억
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
  if (h > 72) return { key: "stale", label: "3일 넘게 신호 없음, 코드가 빠졌는지 확인" };
  return { key: "ok", label: "작동 중" };
}


// ---------- 계약 표시, 사장님이 '이 문의는 계약됐다(얼마)' 를 남김 → 문의 1건 가치를 실제 기록으로 ----------
export const OUTCOMES = { won: "계약됨", lost: "계약 안 됨", "": "표시 안 함" };
export const LEAD_LIST_DAYS = 45;
export const WIN_DAYS = 90;
const LEAD_IN = `(${Object.keys(LEAD_TYPES).map((t) => `'${t}'`).join(",")})`;

export async function leadList(db, cid, now = Date.now()) {
  const since = dayBefore(kstDay(now), LEAD_LIST_DAYS);
  return D.all(db, `SELECT rowid AS id, day, at, type, src, kw, q, outcome, won FROM ads_track
    WHERE customer_id=? AND day>=? AND type IN ${LEAD_IN} ORDER BY at DESC LIMIT 150`, String(cid), since);
}

export async function markLead(db, cid, id, outcome, amount) {
  if (!/^\d{1,15}$/.test(String(id))) return { error: "없는 문의입니다." };
  if (!(outcome in OUTCOMES)) return { error: "표시가 맞지 않습니다." };
  const won = outcome === "won" ? Math.max(0, Math.min(1_000_000_000, Math.round(Number(String(amount ?? "").replace(/[^\d.]/g, "")) || 0))) : 0;
  const r = await D.run(db, `UPDATE ads_track SET outcome=?, won=?, won_at=? WHERE rowid=? AND customer_id=? AND type IN ${LEAD_IN}`,
    outcome, won, outcome ? new Date().toISOString() : "", Number(id), String(cid));
  if (!r || !r.meta || !r.meta.changes) return { error: "없는 문의입니다." };
  return { ok: true, outcome, won };
}

// 최근 90일 광고 문의 중 계약 기록, 자동 실행이 문의 1건 가치 · 키워드별 계약률을 계산
export const WIN_FRESH_DAYS = 14;   // 최근 2주 문의는 아직 계약이 안 끝났을 수 있어 빼고 셈
export async function winsSummary(db, cid, until) {
  const rows = await D.all(db, `SELECT kw_id, kw, COUNT(*) AS leads, SUM(CASE WHEN outcome!='' THEN 1 ELSE 0 END) AS marked,
      SUM(CASE WHEN outcome='won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN outcome='won' AND won>0 THEN 1 ELSE 0 END) AS priced,
      SUM(CASE WHEN outcome='won' THEN won ELSE 0 END) AS value
    FROM ads_track WHERE customer_id=? AND day>? AND day<=? AND src='ad' AND type IN ${LEAD_IN} GROUP BY kw_id, kw`,
    String(cid), dayBefore(until, WIN_DAYS), dayBefore(until, WIN_FRESH_DAYS));
  const out = { leads: 0, marked: 0, won: 0, priced: 0, value: 0, keywords: {} };
  for (const r of rows) {
    const x0 = { leads: Number(r.leads) || 0, marked: Number(r.marked) || 0, won: Number(r.won) || 0, priced: Number(r.priced) || 0, value: Number(r.value) || 0 };
    for (const f of Object.keys(x0)) out[f] += x0[f];
    const k = r.kw_id || (r.kw ? "name:" + r.kw : "");
    if (!k) continue;
    const x = out.keywords[k] || (out.keywords[k] = { leads: 0, marked: 0, won: 0, priced: 0, value: 0 });
    for (const f of Object.keys(x0)) x[f] += x0[f];
  }
  // 표시를 하나도 안 한 계정은 '계약 0' 이 아니라 '모름', 판단에 쓰지 않게 비움
  return out.marked ? out : { leads: 0, marked: 0, won: 0, priced: 0, value: 0, keywords: {} };
}

// ---------- 주간 성적표, 주마다 광고비 · 광고 문의 · 문의당 비용 · 계약 · 네이버에 바꾼 것 ----------
export async function weeklyScore(db, cid, now = Date.now(), weeks = 8) {
  const today = kstDay(now);
  const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;          // 월요일 = 0
  const thisMon = dayBefore(today, dow);
  const start = dayBefore(thisMon, (weeks - 1) * 7);
  const wk = (day) => dayBefore(day, (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7);
  const [cost, leads, acts] = await Promise.all([
    D.all(db, "SELECT date, cost FROM ads_history WHERE customer_id=? AND date>=?", String(cid), start),
    D.all(db, `SELECT day, src, outcome, won FROM ads_track WHERE customer_id=? AND day>=? AND type IN ${LEAD_IN}`, String(cid), start).catch(() => []),
    D.all(db, "SELECT done_at FROM ads_actions WHERE customer_id=? AND applied=1 AND undone_at='' AND done_at>=?", String(cid), start).catch(() => []),
  ]);
  const map = new Map();
  for (let i = 0; i < weeks; i++) {
    const w = dayBefore(thisMon, 7 * i);
    map.set(w, { week: w, cost: 0, costDays: 0, adLeads: 0, leads: 0, won: 0, wonValue: 0, applied: 0 });
  }
  const get = (day) => map.get(wk(day));
  for (const r of cost) { const x = get(r.date); if (x) { x.cost += Number(r.cost) || 0; x.costDays++; } }
  for (const r of leads) {
    const x = get(r.day); if (!x) continue;
    x.leads++; if (r.src === "ad") x.adLeads++;
    if (r.outcome === "won") { x.won++; x.wonValue += Number(r.won) || 0; }
  }
  for (const r of acts) { const x = get(new Date(Date.parse(r.done_at) + 9 * 3600000).toISOString().slice(0, 10)); if (x) x.applied++; }
  const rows = [...map.values()].filter((x) => x.week >= start && x.week <= thisMon).sort((a, b) => (a.week < b.week ? -1 : 1))
    .map((x) => ({ ...x, cpl: x.adLeads ? Math.round(x.cost / x.adLeads) : 0, partial: x.week === thisMon }));
  return rows.some((x) => x.costDays || x.leads) ? rows : [];
}


// ---------- 새 문의 즉시 알림, 광고로 온 손님이 전화 · 카톡 · 신청을 하면 사장님 메일로 바로 ----------
// 빨리 연락할수록 계약률이 오른다. 고객마다 켜야 보냄 · 하루 상한. 보내는 길은 adsOutbox.js (몇 분 안에 감).
export const LEAD_ALERT_DAILY_MAX = 30;
export async function leadAlert(env, db, cid, lead, origin) {
  const { mailShell } = await import("./email.js"), { sendAdsMail } = await import("./adsOutbox.js");
  const c = await D.first(db, "SELECT name, email, token, lead_alert FROM ads_clients WHERE customer_id=?", String(cid));
  if (!c || !Number(c.lead_alert) || !String(c.email || "").trim()) return { skipped: "off" };
  const { takeQuota } = await import("./ads.js");
  if (!(await takeQuota(db, "leadalert:" + cid, LEAD_ALERT_DAILY_MAX))) return { skipped: "quota" };
  const esc = (x) => String(x || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  const when = new Date(Date.parse(lead.at) + 9 * 3600000).toISOString().slice(11, 16);
  const what = LEAD_TYPES[lead.type] || "문의";
  const link = origin && c.token ? `${origin}/ads/r/${c.token}#leads` : "";
  const html = mailShell(`광고로 새 문의가 왔습니다, ${esc(what)}`,
    `<p><b>${esc(when)}</b> · ${esc(what)}</p>
     ${lead.kw ? `<p>광고 키워드: <b>${esc(lead.kw)}</b></p>` : ""}${lead.q ? `<p>손님이 검색한 말: ${esc(lead.q)}</p>` : ""}
     <p>빨리 연락할수록 계약으로 이어질 확률이 높습니다.${lead.type === "call" ? " (전화 버튼을 누른 것까지 셉니다, 부재중 전화가 있는지 확인해 보세요)" : ""}</p>
     ${link ? `<p><a href="${esc(link)}">계약이 되면 리포트에서 '계약됨'을 눌러 주세요 ↗</a>, 어떤 키워드가 실제 매출을 내는지 알 수 있습니다.</p>
     <p style="font-size:12px"><a href="${esc(`${origin}/ads/r/${c.token}/mail`)}">메일 그만 받기</a></p>` : ""}`,
    "유어팀 광고 리포트");
  for (const to of String(c.email).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 3))
    await sendAdsMail(env, db, { cid, kind: "lead", to, subject: `[광고 문의] ${c.name}, ${what} ${when}`, html });
  return { sent: true };
}


// ---------- 추적 코드는 '바로 가는 주소'로 ----------
// ads.ur-team.com 은 회사 사이트(Pages)를 한 번 거쳐 이 서비스로 온다. 그 길로 문의 신호가 오면 손님의 실제 주소가
// 가려져(모두 같은 주소로 보임) 주소당 상한이 진짜 손님까지 막는다. 그래서 고객 홈페이지에 붙이는 코드는
// 이 서비스에 바로 닿는 주소(*.workers.dev)로 만든다. 그 주소는 거기로 직접 온 요청(자동 실행 등)을 보고 기억한다.
export const DIRECT_KEY = "ads_direct_origin";
let directMem = "";
export async function rememberDirect(db, url, request) {
  if (!/\.workers\.dev$/i.test(url.hostname) || request.headers.get("cf-worker")) return;
  // 배포 미리보기 주소(<버전>-이름.계정.workers.dev)는 곧 사라짐, 기억하지 않음
  if (/^[0-9a-f]{8}-/i.test(url.hostname)) return;
  if (directMem === url.origin) return;
  directMem = url.origin;
  if ((await D.getSetting(db, DIRECT_KEY).catch(() => "")) !== url.origin) await D.setSetting(db, DIRECT_KEY, url.origin).catch(() => {});
}
export async function trackOrigin(db, fallback) {
  return directMem || (await D.getSetting(db, DIRECT_KEY).catch(() => "")) || fallback;
}
