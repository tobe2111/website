// 블로그 조회수 창구 (Cloudflare Pages) + homepage.ur-team.com 다리.
// _routes.json 이 정적 페이지 폴더(/blog/*, /marketing/* …)는 빼고 나머지만 이 파일을 거치게 한다.
// 다리는 주소(호스트)로 갈라야 해서 경로만으로는 못 가르지만, 홈페이지 제작 엔진이 쓰지 않는 폴더는 빼도 된다.
// 그래야 방문 대부분(블로그 · 사업 페이지)이 이 프로그램을 거치지 않아 무료 한도(하루 10만 번)를 아낀다.
// 엔진이 쓰는 경로(/, /service, /apply, /login, /css, /js, /img, /api …)는 빼면 안 된다.
// ur-team.com 의 /api/views 외 요청은 곧바로 정적 파일(env.ASSETS)로 넘긴다.
// 저장소: Pages 프로젝트 설정 → 바인딩에 KV 이름 공간을 'VIEWS' 로 연결해야 실제로 센다(연결 전엔 0으로 답한다).
//   GET  /api/views        → { "글주소": 실제조회수, ... }  (5분 동안 가장자리 캐시)
//   POST /api/views?s=글주소 → 그 글 조회수 +1
const OK = (s) => /^(en\/)?[0-9a-z-]{5,120}$/.test(s);
const J = (o, cache) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache || "no-store" } });

// ── homepage.ur-team.com → 홈페이지 제작 서비스 사이트(결제가 일어나는 엔진)로 이어 주는 다리
// 결제대행사(카드사) 심사는 주소에 dev · test 가 들어가면 반려한다. 엔진의 기본 주소가 *.workers.dev 라서,
// 이 Pages 프로젝트에 homepage.ur-team.com 을 연결하고 그 주소로 온 요청만 엔진으로 넘긴다.
// ur-team.com 본 사이트는 이 분기를 타지 않는다(주소가 다르면 아래 원래 흐름 그대로).
const BRIDGE_HOST = "homepage.ur-team.com";
const UPSTREAM = "https://website.tobe211167.workers.dev";
const BRIDGE_MAP = { "/": "/service", "/terms": "/service/terms", "/refund": "/service/refund", "/privacy": "/service/privacy", "/order": "/service/order" };
async function bridge(req, url) {
  const here = url.origin;
  const path = BRIDGE_MAP[url.pathname] || url.pathname;
  const headers = new Headers(req.headers);
  headers.delete("host");
  const init = { method: req.method, headers, redirect: "manual" };
  if (req.method !== "GET" && req.method !== "HEAD") init.body = await req.arrayBuffer();
  const res = await fetch(UPSTREAM + path + url.search, init);
  const out = new Headers(res.headers);
  const loc = out.get("location");
  if (loc) out.set("location", loc.split(UPSTREAM).join(here));
  if ((out.get("content-type") || "").includes("text/html")) {
    const html = (await res.text()).split(UPSTREAM).join(here);
    out.delete("content-length");
    return new Response(html, { status: res.status, headers: out });
  }
  return new Response(res.body, { status: res.status, headers: out });
}

// ── 관리자(매입 · 매출 장부) — https://ur-team.com/admin/
// 비밀번호는 저장소에 원문으로 두지 않는다. 소금(salt)을 친 PBKDF2 결과의 해시만 둔다.
// 장부 · 바뀐 비밀번호는 KV(ADMIN, 없으면 VIEWS)에 저장. KV 가 연결되지 않으면 장부는 브라우저에만 남는다.
const ADMIN_ID = "tobe2111";
const ADMIN_SALT = "0030348a2960434f806c2607d32c97a0";
const ADMIN_VERIFY = "5ca0586fe750820ec9ef1f07fc52fbc9986ce49d7ab802e636232c16ae9159da";
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function derive(pw, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations: 100000 }, k, 256);
}
const sha = async (b) => hex(await crypto.subtle.digest("SHA-256", b));
async function hmac(keyBytes, msg) {
  const k = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const store = (env) => env.ADMIN || env.VIEWS || null;
async function creds(env) {
  const kv = store(env);
  if (kv) { try { const c = await kv.get("admin:cred", "json"); if (c && c.salt && c.verify) return c; } catch {} }
  return { salt: ADMIN_SALT, verify: ADMIN_VERIFY };
}
// 쿠키 = 서명 열쇠(비밀번호에서 나온 값의 해시) 로 만든 서명. 비밀번호가 바뀌면 이전 쿠키는 모두 무효가 된다.
async function sessKey(env) { const c = await creds(env); return unhex(c.verify); }
async function authed(req, env) {
  const m = /(?:^|;\s*)ut_admin=([^;]+)/.exec(req.headers.get("cookie") || "");
  if (!m) return false;
  const [exp, sig] = m[1].split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  return same(sig, await hmac(await sessKey(env), "admin|" + exp));
}
const tries = new Map();
const HTML_HEAD = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "x-frame-options": "DENY", "referrer-policy": "same-origin" };
const loginPage = (msg) => new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>관리자 로그인 | 유어팀</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f5f7;font:15px/1.5 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#0f1216}
form{width:min(360px,calc(100% - 32px));background:#fff;border:1px solid #dfe3e8;padding:28px}h1{font-size:19px;margin:0 0 18px}label{display:grid;gap:4px;font-size:13px;font-weight:600;margin-bottom:12px;color:#353b44}
input{min-height:44px;padding:0 12px;border:1px solid #c9ced6;border-radius:4px;font:inherit}button{width:100%;min-height:46px;border:0;border-radius:4px;background:#1747e6;color:#fff;font:inherit;font-weight:700;cursor:pointer}
p{color:#a32020;font-size:14px;margin:0 0 12px}</style></head><body><form method="post" action="/admin/login"><h1>유어팀 관리자</h1>${msg ? `<p role="alert">${msg}</p>` : ""}
<label>아이디<input name="id" autocomplete="username" required autofocus></label><label>비밀번호<input name="pw" type="password" autocomplete="current-password" required></label><button>로그인</button></form></body></html>`,
  { status: msg ? 401 : 200, headers: HTML_HEAD });
async function admin(req, env, url) {
  const kv = store(env), p = url.pathname, ip = req.headers.get("cf-connecting-ip") || "0";
  if (p === "/admin/login" && req.method === "POST") {
    const now = Date.now(), t = (tries.get(ip) || []).filter((x) => now - x < 15 * 60e3);
    let kvFails = 0;
    if (kv) { try { kvFails = parseInt(await kv.get("admin:fail:" + ip), 10) || 0; } catch {} }
    if (t.length >= 8 || kvFails >= 8) return loginPage("로그인 시도가 너무 많습니다. 15분 뒤 다시 시도해 주세요.");
    const f = await req.formData().catch(() => null);
    const id = String((f && f.get("id")) || "").trim(), pw = String((f && f.get("pw")) || "");
    const c = await creds(env);
    const ok = same(id, ADMIN_ID) && pw.length > 0 && pw.length < 200 && same(await sha(await derive(pw, c.salt)), c.verify);
    if (!ok) {
      t.push(now); tries.set(ip, t);
      if (kv) { try { await kv.put("admin:fail:" + ip, String(kvFails + 1), { expirationTtl: 900 }); } catch {} }
      return loginPage("아이디 또는 비밀번호가 맞지 않습니다.");
    }
    tries.delete(ip);
    const exp = String(now + 12 * 3600e3);
    const sig = await hmac(unhex(c.verify), "admin|" + exp);
    return new Response(null, { status: 303, headers: { location: "/admin/", "set-cookie": `ut_admin=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`, "cache-control": "no-store" } });
  }
  if (p === "/admin/logout") return new Response(null, { status: 303, headers: { location: "/admin/", "set-cookie": "ut_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0", "cache-control": "no-store" } });
  if (!(await authed(req, env))) return p.startsWith("/api/") ? new Response('{"error":"login"}', { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } }) : loginPage("");
  if (p === "/api/admin/data") {
    if (req.method === "GET") {
      if (!kv) return J({ kv: false });
      return J({ kv: true, data: await kv.get("admin:ledger", "json") });
    }
    if (req.method === "PUT") {
      if (!kv) return J({ kv: false });
      const body = await req.text();
      if (body.length > 5e6) return new Response('{"error":"big"}', { status: 413 });
      let d; try { d = JSON.parse(body); } catch { return new Response('{"error":"json"}', { status: 400 }); }
      if (!d || !Array.isArray(d.rows)) return new Response('{"error":"json"}', { status: 400 });
      const prev = await kv.get("admin:ledger");
      if (prev) await kv.put("admin:ledger:prev", prev);
      await kv.put("admin:ledger", body);
      return J({ ok: true });
    }
    return new Response("", { status: 405 });
  }
  if (p === "/api/admin/stats") { // 무료 도구 사용 기록 (달별)
    if (!kv) return J({ kv: false });
    const m = /^\d{4}-\d\d$/.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : month(), out = {};
    let cursor;
    do { const pg = await kv.list({ prefix: "t:" + m + ":", cursor }); for (const k of pg.keys) out[k.name.slice(10)] = (k.metadata && k.metadata.n) || 0; cursor = pg.list_complete ? null : pg.cursor; } while (cursor);
    return J({ kv: true, month: m, stats: out });
  }
  if (p === "/api/admin/price") { // 그램당 단가 (무게 계산기에 예상 금액으로 보인다)
    if (!kv) return J({ kv: false });
    if (req.method === "GET") return J({ kv: true, price: (await kv.get("admin:price", "json")) || {} });
    if (req.method === "PUT") {
      const b = await req.json().catch(() => ({})), out = {};
      for (const k of ["pla", "petg", "abs", "asa", "tpu", "resin", "min"]) { const n = Math.round(Number(b[k])); if (n > 0 && n < 1e7) out[k] = n; }
      await kv.put("admin:price", JSON.stringify(out));
      return J({ ok: true, price: out });
    }
  }
  if (p === "/api/admin/quote") { // 즉시 견적 설정
    if (!kv) return J({ kv: false });
    if (req.method === "PUT") {
      const b = await req.json().catch(() => ({})), o = { ...QDEF };
      o.on = !!b.on; o.margin = Math.max(1.5, Math.min(10, +b.margin || 1.5)); o.customs = Math.max(0, Math.min(100, +b.customs || 0));
      o.ship = Math.max(0, Math.min(1000, +b.ship || 0)); o.min = Math.max(0, Math.min(1e7, Math.round(+b.min || 0))); o.fx = Math.max(0, Math.min(5000, +b.fx || 0));
      o.days = String(b.days || QDEF.days).slice(0, 20);
      await kv.put("admin:quote", JSON.stringify(o));
    }
    const cfg = await quoteCfg(env);
    return J({ kv: true, cfg, fx: await fxRate(env, cfg), keys: !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY) });
  }
  if (p === "/api/admin/quotes") { // 즉시 견적 기록 (최근 순)
    if (!kv) return J({ kv: false });
    const out = []; let cursor;
    do { const pg = await kv.list({ prefix: "q:", cursor }); for (const k of pg.keys) out.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && out.length < 2000);
    const last = out.sort().reverse().slice(0, 200), rows = [];
    for (const k of last) { try { const v = await kv.get(k, "json"); if (v) rows.push(v); } catch {} }
    return J({ kv: true, rows });
  }
  if (p === "/api/admin/jlc/orders") { // JLC 3D 주문 목록 (읽기만)
    if (!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY)) return J({ error: "keys" });
    const b = await req.json().catch(() => ({}));
    return J(await jlc(env, TDP.orders, { currentPage: Math.max(1, +b.page || 1), pageRows: 20 }));
  }
  if (p === "/api/admin/jlc" && req.method === "POST") { // JLC 연결 확인 (관리자만): { path, body } 를 서명해 보내고 답을 그대로 보여 준다
    const b = await req.json().catch(() => ({}));
    const ready = !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY);
    if (!b.path) return J({ configured: ready, base: jlcBase(env) });
    if (!ready) return J({ configured: false, error: "Cloudflare 에 JLC_APP_ID · JLC_ACCESS_KEY · JLC_SECRET_KEY 가 없습니다." });
    if (!/^\/[\w\/.?=&-]{1,200}$/.test(b.path)) return J({ error: "주소 형식이 맞지 않습니다." });
    try { return J(await jlc(env, b.path, b.body ?? {})); } catch (e) { return J({ error: String(e && e.message || e) }); }
  }
  if (p === "/api/admin/password" && req.method === "POST") {
    if (!kv) return new Response('{"error":"kv"}', { status: 400, headers: { "content-type": "application/json" } });
    const b = await req.json().catch(() => ({}));
    const c = await creds(env);
    if (!same(await sha(await derive(String(b.current || ""), c.salt)), c.verify)) return new Response('{"error":"current"}', { status: 400, headers: { "content-type": "application/json" } });
    const next = String(b.next || "");
    if (next.length < 10 || next.length > 200) return new Response('{"error":"short"}', { status: 400, headers: { "content-type": "application/json" } });
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    await kv.put("admin:cred", JSON.stringify({ salt, verify: await sha(await derive(next, salt)) }));
    return J({ ok: true });
  }
  if (p.startsWith("/api/")) return new Response("", { status: 404 });
  const page = await env.ASSETS.fetch(new Request(new URL("/admin/", url.origin), { headers: req.headers }));
  const h = new Headers(page.headers);
  for (const [k, v] of Object.entries(HTML_HEAD)) h.set(k, v);
  h.delete("content-length");
  return new Response(page.body, { status: page.status, headers: h });
}

// ── JLCPCB 오픈 API (JLC3DP 3D프린팅 견적 · 주문) ─────────────────────────
// 서명: "POST\n경로\n유닉스초\n32자 무작위\n본문\n" 을 SecretKey 로 HMAC-SHA256 → Base64.
// Authorization: JOP appid="…",accesskey="…",nonce="…",timestamp="…",signature="…"
// 열쇠는 Cloudflare Pages 의 Secret(JLC_APP_ID · JLC_ACCESS_KEY · JLC_SECRET_KEY)에만 둔다. 주소는 JLC_BASE 로 바꿀 수 있다.
const jlcBase = (env) => (env.JLC_BASE || "https://open.jlcpcb.com").replace(/\/+$/, "");
const NONCE_CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
async function jlcSign(secret, method, path, ts, nonce, body) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`${method}\n${path}\n${ts}\n${nonce}\n${body}\n`)));
  return btoa(String.fromCharCode(...sig));
}
// body: 객체면 JSON 으로, { file, meta } 면 파일 업로드(multipart, 서명에는 meta JSON)
async function jlc(env, path, body) {
  const ts = Math.floor(Date.now() / 1000), nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => NONCE_CH[b % 62]).join("");
  let payload, signed, headers = {};
  if (body && body.file instanceof Blob) {
    signed = JSON.stringify(body.meta || {});
    payload = new FormData(); payload.append("file", body.file, body.name || "model.stl"); if (body.meta) payload.append("meta", signed);
  } else { signed = JSON.stringify(body || {}); payload = signed; headers["content-type"] = "application/json"; }
  const signature = await jlcSign(env.JLC_SECRET_KEY, "POST", path, ts, nonce, signed);
  headers.authorization = `JOP appid="${env.JLC_APP_ID}",accesskey="${env.JLC_ACCESS_KEY}",nonce="${nonce}",timestamp="${ts}",signature="${signature}"`;
  const r = await fetch(jlcBase(env) + path, { method: "POST", headers, body: payload });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text.slice(0, 2000); }
  return { status: r.status, trace: r.headers.get("j-trace-id"), data };
}


// ── 즉시 견적 (/api/quote/*) ─────────────────────────────────────
// 유어팀 장비(FDM · SLA)는 관리자가 정한 그램당 단가로 화면에서 계산하고,
// 장비에 없는 소재는 JLC(제휴 생산) 가격을 받아 (원가 + 배송) × (1 + 관부가세) × 환율 × 마진 으로 원화 견적을 만든다.
// 고객에게는 JLC 이름 · 달러 원가를 보내지 않는다. 마진은 1.5배 밑으로 내려가지 않는다.
const TDP = { upload: "/overseas/openapi/tdp/api/upload", result: "/overseas/openapi/tdp/api/file/result", price: "/overseas/openapi/tdp/api/calculate",
  orders: "/overseas/openapi/tdp/api/order/list", detail: "/overseas/openapi/tdp/api/order/detail", progress: "/overseas/openapi/tdp/api/order/process" };
const QDEF = { on: false, margin: 1.5, customs: 18, ship: 25, min: 10000, fx: 0, days: "10~18" };
async function quoteCfg(env) {
  const kv = store(env); let c = {};
  if (kv) { try { c = (await kv.get("admin:quote", "json")) || {}; } catch {} }
  const o = { ...QDEF, ...c }; o.margin = Math.max(1.5, +o.margin || 1.5); return o;
}
async function fxRate(env, cfg) {
  if (cfg && cfg.fx > 0) return { rate: +cfg.fx, src: "manual" };
  const kv = store(env); let cached = null;
  if (kv) { try { cached = await kv.get("fx:usdkrw", "json"); } catch {} }
  if (cached && Date.now() - cached.at < 12 * 3600e3) return { rate: cached.rate, src: "auto", at: cached.at };
  try {
    const j = await (await fetch("https://open.er-api.com/v6/latest/USD")).json(), rate = j && j.rates && j.rates.KRW;
    if (rate > 500 && rate < 5000) { const v = { rate, at: Date.now() }; if (kv) await kv.put("fx:usdkrw", JSON.stringify(v)); return { rate, src: "auto", at: v.at }; }
  } catch {}
  return { rate: (cached && cached.rate) || 1450, src: cached ? "stale" : "fallback" };
}
const toKrw = (usd, shipUsd, cfg, fx) => Math.max(cfg.min, Math.ceil(((usd + shipUsd) * (1 + cfg.customs / 100) * fx * cfg.margin) / 100) * 100);
// JLC 응답에서 값 찾기 (응답 모양이 확정되면 여기만 고친다)
const dataOf = (r) => (r && r.data && typeof r.data === "object" && "data" in r.data ? r.data.data : r && r.data);
const okOf = (r) => r && r.status === 200 && r.data && (r.data.code === 200 || r.data.success === true || r.data.code === undefined);
function pick(o, re, depth = 0) {
  if (!o || typeof o !== "object" || depth > 5) return undefined;
  for (const [k, v] of Object.entries(o)) if (re.test(k) && (typeof v === "string" || typeof v === "number")) return v;
  for (const v of Object.values(o)) { const x = pick(v, re, depth + 1); if (x !== undefined) return x; }
}
function findList(o, re, depth = 0) {
  if (!o || typeof o !== "object" || depth > 5) return null;
  if (Array.isArray(o) && o.length && typeof o[0] === "object" && Object.keys(o[0]).some((k) => re.test(k))) return o;
  for (const v of Object.values(o)) { const x = findList(v, re, depth + 1); if (x) return x; }
  return null;
}
function normOptions(raw) {
  const d = dataOf(raw) || {}, mats = findList(d, /material/i) || [];
  const status = String(pick(d, /status|state/i) ?? "");
  const opts = mats.map((m) => {
    const colors = findList(m, /color/i) || [];
    const c0 = colors[0] || {};
    const reason = m.reason || m.unavailableReason || m.disableReason || m.notSupportReason || "";
    const usable = m.available ?? m.usable ?? m.enable ?? m.isAvailable ?? !reason;
    return { mat: String(m.materialAccessId ?? m.accessId ?? m.materialId ?? m.id ?? ""), name: String(m.materialName ?? m.name ?? m.material ?? ""),
      process: String(m.processName ?? m.process ?? m.craft ?? ""), color: String(c0.materialColorAccessId ?? c0.colorAccessId ?? c0.accessId ?? c0.id ?? ""),
      colorName: String(c0.colorName ?? c0.name ?? ""), ok: !!usable, reason: String(reason || "") };
  }).filter((o) => o.mat && o.name);
  const done = opts.length > 0 || /fail|error|success|finish|done|complete/i.test(status);
  return { done, failed: /fail|error/i.test(status) && !opts.length, options: opts };
}
const qhits = new Map();
function quoteLimit(req, n) { // 같은 곳에서 한 시간에 n 번까지
  const ip = req.headers.get("cf-connecting-ip") || "0", now = Date.now(), t = (qhits.get(ip) || []).filter((x) => now - x < 3600e3);
  if (t.length >= n) return false; t.push(now); qhits.set(ip, t); if (qhits.size > 5000) qhits.clear(); return true;
}
const QJ = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
async function quote(req, env, url) {
  const p = url.pathname, cfg = await quoteCfg(env), keys = !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY);
  if (p === "/api/quote/status") return QJ({ jlc: cfg.on && keys, days: cfg.days });
  if (req.method !== "POST") return QJ({ error: "method" }, 405);
  if (!(cfg.on && keys)) return QJ({ error: "off" }, 503);
  if (p === "/api/quote/upload") {
    if (!quoteLimit(req, 30)) return QJ({ error: "busy" }, 429);
    const f = await req.formData().catch(() => null), file = f && f.get("file");
    if (!(file instanceof Blob) || file.size > 30 * 1024 * 1024) return QJ({ error: "file" }, 400);
    const r = await jlc(env, TDP.upload, { file, name: (f.get("name") || "model.stl").toString().slice(0, 80), meta: {} });
    const id = pick(dataOf(r) || {}, /fileAccessId|accessId|fileId/i);
    return id ? QJ({ id: String(id) }) : QJ({ error: "upload", trace: r.trace }, 502);
  }
  const b = await req.json().catch(() => ({})), id = String(b.id || "").slice(0, 120);
  if (!id) return QJ({ error: "id" }, 400);
  if (p === "/api/quote/options") {
    const r = await jlc(env, TDP.result, { fileAccessId: id });
    if (!okOf(r)) return QJ({ error: "options", trace: r.trace }, 502);
    return QJ(normOptions(r));
  }
  if (p === "/api/quote/price") {
    if (!quoteLimit(req, 200)) return QJ({ error: "busy" }, 429);
    const qty = Math.min(1000, Math.max(1, Math.round(+b.qty || 1)));
    const body = { fileAccessId: id, materialAccessId: String(b.mat || ""), itemCount: qty };
    if (b.color) body.materialColorAccessId = String(b.color);
    const r = await jlc(env, TDP.price, body), d = dataOf(r) || {};
    if (!okOf(r)) return QJ({ error: "price", trace: r.trace }, 502);
    const usd = +(pick(d, /^(totalPrice|totalAmount|price|amount|orderAmount)$/i) ?? pick(d, /price|amount/i)) || 0;
    const ship = +(pick(d, /freight|shipping/i) ?? 0) || cfg.ship;
    if (!(usd > 0)) return QJ({ error: "price", trace: r.trace }, 502);
    const fx = await fxRate(env, cfg), krw = toKrw(usd, ship, cfg, fx.rate);
    const kv = store(env);
    if (kv) { try { await kv.put(`q:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`, JSON.stringify({ at: Date.now(), name: String(b.name || "").slice(0, 80), mat: String(b.matName || "").slice(0, 80), qty, usd, ship, fx: fx.rate, krw, page: String(b.page || "").slice(0, 90) }), { expirationTtl: 180 * 86400 }); } catch {} }
    return QJ({ krw, qty, days: cfg.days });
  }
  return QJ({ error: "path" }, 404);
}

const month = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7); // 한국 시간 기준 달
// 무료 도구 사용 기록: POST /api/t?e=open|export|quote|lead&p=/3d-tools/stl-check/
// 같은 곳에서 같은 일은 10분에 한 번만 센다 (KV 쓰기 한도 아끼기)
const seen = new Map();
async function track(req, env, url) {
  const kv = store(env), e = url.searchParams.get("e") || "", path = url.searchParams.get("p") || "";
  if (req.method !== "POST" || !kv || !["open", "export", "quote", "lead"].includes(e) || !/^\/[\w\/-]{1,90}$/.test(path)) return new Response(null, { status: 204 });
  const ip = req.headers.get("cf-connecting-ip") || "0", k = ip + e + path, now = Date.now();
  if (now - (seen.get(k) || 0) < 600e3) return new Response(null, { status: 204 });
  seen.set(k, now); if (seen.size > 5000) seen.clear();
  try {
    const key = `t:${month()}:${e}|${path}`, n = (parseInt(await kv.get(key), 10) || 0) + 1;
    await kv.put(key, String(n), { metadata: { n } });
  } catch {}
  return new Response(null, { status: 204 });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.hostname === BRIDGE_HOST) {
      try { return await bridge(req, url); }
      catch { return new Response("잠시 후 다시 시도해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } }); }
    }
    if (url.pathname === "/admin") return Response.redirect(url.origin + "/admin/", 301);
    if (url.pathname.startsWith("/admin/") || url.pathname.startsWith("/api/admin/")) return admin(req, env, url);
    if (url.pathname === "/api/t") return track(req, env, url);
    if (url.pathname.startsWith("/api/quote/")) { try { return await quote(req, env, url); } catch (e) { return QJ({ error: "server" }, 500); } }
    if (url.pathname === "/api/price") { // 무게 계산기가 읽는 그램당 단가 (관리자가 정한 값)
      const kv = store(env); let pr = {};
      if (kv) { try { pr = (await kv.get("admin:price", "json")) || {}; } catch {} }
      return J(pr, "public, max-age=300");
    }
    if (url.pathname !== "/api/views") return env.ASSETS.fetch(req);
    const kv = env.VIEWS;
    if (req.method === "POST") {
      const s = url.searchParams.get("s") || "";
      if (!OK(s)) return J({}, null);
      if (!kv) return J({ [s]: 0 });
      const n = (parseInt(await kv.get("v:" + s), 10) || 0) + 1;
      await kv.put("v:" + s, String(n), { metadata: { n } });
      return J({ [s]: n });
    }
    if (req.method !== "GET") return new Response("", { status: 405 });
    if (!kv) return J({}, "public, max-age=300");
    const cache = caches.default, key = new Request(url.origin + "/api/views");
    const hit = await cache.match(key);
    if (hit) return hit;
    const out = {};
    let cursor;
    do {
      const page = await kv.list({ prefix: "v:", cursor });
      for (const k of page.keys) out[k.name.slice(2)] = (k.metadata && k.metadata.n) || 0;
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    const res = J(out, "public, max-age=300");
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};
