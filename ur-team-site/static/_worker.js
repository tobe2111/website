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
const UPSTREAM = "https://app.ur-team.com"; // 2026-12-14 계정 이전 뒤 엔진 주소. 옛 workers.dev 는 301 로 넘기기만 해서 상담창 · 저장 요청(POST)이 끊긴다
const BRIDGE_MAP = { "/": "/service", "/terms": "/service/terms", "/refund": "/service/refund", "/privacy": "/service/privacy", "/order": "/service/order" };
// ads.ur-team.com → 같은 엔진의 광고 실마진 리포트(/ads · /super/ads). 첫 화면(/)은 /ads 로 보낸다.
// homepage.ur-team.com 은 토스 결제 심사에 등록한 주소라 광고 화면을 보이지 않는다 — /ads · /super/ads 는 ads 주소로 옮긴다.
const ADS_HOST = "ads.ur-team.com";
const ADS_PATH = /^\/(ads|super\/ads)(\/|$)/;
let ENG = UPSTREAM; // 지금 쓰는 엔진 주소. 엔진이 '다른 주소로 이사했다'고 하면 아래 engFetch 가 따라가서 바꾼다
// 엔진에 묻는 길은 모두 여기로. 같은 화면을 다른 주소로 넘기는 답(이사 안내)이 오면 손님 브라우저에 돌려보내지 않고 서버가 직접 새 주소로 다시 보낸다
// (브라우저에 돌려보내면 상담창은 막히고, 저장 요청은 내용이 사라진다 — 2026-12-14 ~ 30 상담창 고장의 원인). 우리 주소(*.ur-team.com)로만 따라간다.
async function engFetch(path, init) {
  for (let i = 0; ; i++) {
    const base = ENG, res = await fetch(base + path, { ...init, redirect: "manual" }), loc = res.status >= 301 && res.status <= 308 && res.headers.get("location");
    let to = null; try { to = loc ? new URL(loc, base) : null; } catch {}
    if (!to || i >= 2 || to.origin === base || to.protocol !== "https:" || !/^[a-z0-9-]+\.ur-team\.com$/.test(to.hostname) || [ADS_HOST, BRIDGE_HOST, SHOP_HOST].includes(to.hostname) || to.pathname + to.search !== new URL(base + path).pathname + new URL(base + path).search) return res;
    ENG = to.origin; const h = new Headers(init && init.headers);
    for (const k of ["origin", "referer"]) { const v = h.get(k); if (v && (v === base || v.startsWith(base + "/"))) h.set(k, ENG + v.slice(base.length)); }
    init = { ...init, headers: h };
  }
}
// 2시간마다(shop-track) 엔진과 이어지는 세 길을 실제로 열어 본다: 상담창 · 광고 화면 · 관리자 창구(입장권까지). 안 되면 사장님께 한 번, 다시 되면 한 번 알린다.
async function engWatch(env, now = Date.now()) {
  const kv = store(env), bad = [], one = async (name, fn) => { for (let i = 0; i < 2; i++) { try { if (await fn()) return; } catch {} if (!i) await new Promise((ok) => setTimeout(ok, env.ENG_WAIT ?? 4000)); } bad.push(name); };
  const get = (p, headers = {}) => engFetch(p, { headers, signal: AbortSignal.timeout(15000) });
  await Promise.all([
    one("홈페이지 상담창", async () => { const r = await get("/chat/config?site=urteam"); return r.status === 200 && "enabled" in (await r.json()); }),
    one("고객 광고 리포트", async () => { const r = await get("/ads/demo"); return r.status === 200 && /<\/html>/i.test(await r.text()); }),
    one("관리자의 광고 대행 · 홈페이지 제작", async () => { const r = await get("/super/bridge", { "x-ur-ticket": await adsTicket(env), "x-ur-origin": "https://" + ADS_HOST }); return r.status === 200 && (await r.json()).ok === true; }),
  ]);
  const old = kv ? await kv.get("eng:bad", "json").catch(() => null) : null, moved = ENG !== UPSTREAM ? ENG : "";
  if (bad.length && (!old || now - old.at > 24 * 36e5)) { if (kv) await kv.put("eng:bad", JSON.stringify({ at: now, bad })); await ownerAlert(env, `🚨 지금 안 열려요: ${bad.join(", ")}. 클로드에게 '광고 서버 연결 고쳐줘'라고 말해 주세요`, "set").catch(() => {}); }
  if (!bad.length && old) { await kv.delete("eng:bad"); await ownerAlert(env, `🚨 다시 잘 열려요: ${(old.bad || []).join(", ")}`, "set").catch(() => {}); }
  if (moved && kv && (await kv.get("eng:moved")) !== moved) { await kv.put("eng:moved", moved); await ownerLater(env, "광고 서버 주소가 바뀌어 저절로 따라갔어요. 클로드에게 '엔진 주소 고정해줘'라고 말해 주세요", "set").catch(() => {}); }
  return bad.length ? "안 열림: " + bad.join(", ") : moved ? "정상(주소 이사 따라감)" : "정상";
}

async function bridge(req, url, map, sameSite) {
  const here = url.origin;
  const path = (map && map[url.pathname]) || url.pathname;
  const headers = new Headers(req.headers);
  headers.delete("host");
  // 상담 챗봇: 엔진이 하루 질문 수를 방문자마다 센다 — 다리를 거치면 다리의 주소로 보일 수 있어 방문자 주소를 따로 실어 보낸다
  if (url.pathname.startsWith("/chat/")) headers.set("x-chat-visitor", req.headers.get("cf-connecting-ip") || "");
  // (ads 주소만) 엔진은 폼 · 버튼 요청의 Origin 이 자기 주소와 같은지 본다(다른 사이트 요청 차단). 다리를 거친 같은 사이트 요청은 엔진 주소로 바꿔 넘긴다.
  if (sameSite) {
    if (headers.get("origin") === here) headers.set("origin", ENG);
    const ref = headers.get("referer");
    if (ref && ref.startsWith(here + "/")) headers.set("referer", ENG + ref.slice(here.length));
  }
  const init = { method: req.method, headers };
  if (req.method !== "GET" && req.method !== "HEAD") init.body = await req.arrayBuffer();
  const res = await engFetch(path + url.search, init);
  const out = new Headers(res.headers);
  const loc = out.get("location");
  if (loc) out.set("location", loc.split(ENG).join(here));
  if ((out.get("content-type") || "").includes("text/html")) {
    const html = (await res.text()).split(ENG).join(here);
    out.delete("content-length");
    return new Response(html, { status: res.status, headers: out });
  }
  return new Response(res.body, { status: res.status, headers: out });
}

// ── 관리자(매입 · 매출 장부) — https://ur-team.com/admin/
// 비밀번호는 저장소에 원문으로 두지 않는다. 소금(salt)을 친 PBKDF2 결과의 해시만 둔다.
// 장부 · 바뀐 비밀번호는 KV(ADMIN, 없으면 VIEWS)에 저장. KV 가 연결되지 않으면 장부는 브라우저에만 남는다.
const ADMIN_ID = "tobe2111";
const ADMIN_SALT = "3e502ae09446820386b7da02f6ba6941";
const ADMIN_VERIFY = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c";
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
const store = (env) => env.ADMIN || env.VIEWS || env.ACCOUNTS || null; // 관리자 · 문의함 · 견적서 · 통계 저장소. 따로 없으면 구독용 ACCOUNTS 를 같이 쓴다(키 앞머리가 달라 섞이지 않음)
async function creds(env) {
  const kv = store(env);
  if (kv) { try { const c = await kv.get("admin:cred", "json"); if (c && c.salt && c.verify) return c; } catch {} }
  return { salt: ADMIN_SALT, verify: ADMIN_VERIFY };
}
// 쿠키 = 서명 열쇠(비밀번호에서 나온 값의 해시) 로 만든 서명. 비밀번호가 바뀌면 이전 쿠키는 모두 무효가 된다.
// 서명 열쇠 = 서버에만 있는 비밀값 + 비밀번호 확인 값. 확인 값만으로는 로그인 표시를 만들 수 없다.
// 서버 비밀값이 하나도 없으면 KV 에 저장된(= 저장소에 없는) 확인 값만 쓰고, 그것도 없으면 아무도 통과시키지 않는다.
async function sessKey(env) {
  if (env.adminSignKey) return env.adminSignKey; // 점검용 열쇠로 볼 때: 비밀값은 못 보게 하고, 여기서 만든 서명 열쇠만 건넨다 (adminLook)
  const c = await creds(env), secret = env.SESSION_SECRET || env.TOSS_SECRET_KEY || "";
  if (secret) return unb64u(await hmac(enc.encode("ut-admin-sign|" + secret), c.verify));
  if (c.verify === ADMIN_VERIFY) throw new Error("admin sign key missing");
  return unhex(c.verify);
}
// 추가 관리자 계정 (KV admin:users). 계정마다 쓸 수 있는 메뉴(perms)를 사장님 계정이 정한다.
// 서버가 주소마다 권한을 확인하므로, 화면에서 메뉴를 숨기는 것만으로 끝나지 않는다.
// 사장님 계정만: 관리자 계정 · 모델 보관함(온등 · 아득 원본) · JLC 연결 시험. perms 가 없는 계정은 DEFAULT_PERMS.
const PERMS = { dash: "오늘", inbox: "문의함 · 견적서 · 배송", p3: "문의함 · 3D프린팅 문의만", stats: "3D 도구 통계", quote: "3D 가격 설정, 견적 기록", subs: "3D 도구 구독, 출력소", ledger: "장부 · 세금 · 백업", settings: "단가 설정" };
const DEFAULT_PERMS = ["dash", "inbox", "stats"];
const ACCOUNT_DEFAULT = {}; // 계정별 기본 권한 (지금은 없음)
const permsOf = (u) => (u && ACCOUNT_DEFAULT[u.id] && !u.custom ? ACCOUNT_DEFAULT[u.id] : u && Array.isArray(u.perms) ? u.perms.filter((k) => k in PERMS) : DEFAULT_PERMS);
// 2026-12-14 사장님 요청: 김성균(mechanic) 권한 끊음 — 로그인 · 이미 열린 화면 · 3D 도구 무제한 모두 막힌다. 다시 열려면 이 목록에서 빼고 사장님이 계정을 새로 만든다.
const ADMIN_BLOCKED = ["mechanic"];
async function adminUsers(env) { const kv = store(env); if (!kv) return [];
  try { const all = ((await kv.get("admin:users", "json")) || {}).list || [], list = all.filter((u) => u && !ADMIN_BLOCKED.includes(u.id));
    if (list.length !== all.length) await kv.put("admin:users", JSON.stringify({ list })).catch(() => {}); // 막은 계정은 저장된 목록에서도 지운다
    return list; } catch { return []; } }
const ADMIN_UID = /^[a-z0-9][a-z0-9_.-]{2,29}$/;
// 돌려주는 값: 로그인한 아이디(사장님이면 ADMIN_ID) 또는 false
async function authed(req, env) {
  const m = /(?:^|;\s*)ut_admin=([^;]+)/.exec(req.headers.get("cookie") || "");
  if (!m) return false;
  const parts = m[1].split(".");
  const [exp] = parts, sig = parts[parts.length - 1], uid = parts.length === 3 ? parts[1] : "";
  if (!exp || !sig || !(Number(exp) > Date.now()) || parts.length > 3) return false;
  try { if (!same(sig, await hmac(await sessKey(env), "admin|" + exp + (uid ? "|" + uid : "")))) return false; } catch { return false; }
  if (!uid) return ADMIN_ID;
  return (await adminUsers(env)).some((u) => u.id === uid) ? uid : false; // 지운 계정은 바로 막힌다
}
// 사장님 3D 도구 무제한 이용권: 사장님 계정으로 로그인한 기기에 1년짜리 쿠키(ut_owner)를 남긴다.
// 비밀번호를 바꾸면 서명 열쇠가 바뀌어 모든 기기에서 풀린다. www · 본 주소 모두에서 쓰이게 도메인을 넓힌다.
const OWNER_DAYS = 365;
async function ownerPassCookie(env, url, on = true, uid = "") {
  const dom = /(^|\.)ur-team\.com$/.test(url.hostname) ? "; Domain=ur-team.com" : "";
  if (!on) return `ut_owner=; Path=/${dom}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const exp = String(Date.now() + OWNER_DAYS * 86400e3), sig = await hmac(await sessKey(env), "owner|" + exp + (uid ? "|" + uid : ""));
  return `ut_owner=${exp}.${uid ? uid + "." : ""}${sig}; Path=/${dom}; HttpOnly; Secure; SameSite=Lax; Max-Age=${OWNER_DAYS * 86400}`;
}
async function ownerPass(req, env) {
  // 값: exp.sig (사장님) 또는 exp.uid.sig (추가 관리자 — 계정을 지우면 바로 풀림)
  const m = /(?:^|;\s*)ut_owner=([^;]+)/.exec(req.headers.get("cookie") || ""); if (!m) return false;
  const pt = m[1].split("."), exp = pt[0], sig = pt[pt.length - 1], uid = pt.length === 3 ? pt[1] : "";
  if (pt.length < 2 || pt.length > 3 || !(Number(exp) > Date.now())) return false;
  try { if (!same(sig, await hmac(await sessKey(env), "owner|" + exp + (uid ? "|" + uid : "")))) return false; } catch { return false; }
  return !uid || (await adminUsers(env)).some((u) => u.id === uid);
}
// 광고 서버로 들고 가는 1분짜리 일회용 입장권 (사장님 확인을 마친 뒤에만 만든다)
async function adsTicket(env) { const exp = String(Date.now() + 60e3), nonce = hex(crypto.getRandomValues(new Uint8Array(16))); return exp + "." + nonce + "." + (await hmac(await sessKey(env), "adsgo|" + exp + "|" + nonce)); }
// 광고 콘솔(엔진)이 되묻는 곳: '이 입장권, 유어팀 관리자(사장님)가 1분 안에 만든 게 맞나?' — 맞으면 사장님 아이디만 돌려준다
async function ssoCheck(env, url) {
  const t = String(url.searchParams.get("t") || ""), m = /^(\d{13})\.([0-9a-f]{32})\.([A-Za-z0-9_-]{40,50})$/.exec(t);
  const H = { "content-type": "application/json", "cache-control": "no-store" };
  if (!m || !(Number(m[1]) > Date.now()) || Number(m[1]) > Date.now() + 120e3) return new Response('{"ok":false}', { status: 400, headers: H });
  let good = false;
  try { good = same(m[3], await hmac(await sessKey(env), "adsgo|" + m[1] + "|" + m[2])); } catch { good = false; }
  return new Response(JSON.stringify(good ? { ok: true, id: ADMIN_ID } : { ok: false }), { status: good ? 200 : 403, headers: H });
}
const tries = new Map();
const HTML_HEAD = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "x-frame-options": "DENY", "referrer-policy": "same-origin" };
const ADM_NEXT = /^\/admin\/(?:mk|archive|slice|naver(?:\/[\w-]+)*)\/?$/; // 로그인한 뒤 되돌아갈 수 있는 관리자 화면 (그 밖의 주소로는 보내지 않는다)
// 로그인 화면: 주소의 # 뒤(예: #inbox/문의 번호)는 서버가 못 보니 이 탭에 잠깐 적어 두고, 로그인한 뒤 관리자 화면이 읽는다.
// 다른 앱(텔레그램 등)에서 눌러 들어오면 로그인 쿠키(SameSite=Strict)가 처음 한 번 안 실린다 → 같은 사이트에서 다시 확인해 로그인돼 있으면 바로 연다 (?in=1 은 되풀이 막기)
const LOGIN_JS = `(function(){try{if(location.hash)sessionStorage.setItem("adm-go",location.hash.slice(1));else if(location.pathname!=="/admin/login")sessionStorage.removeItem("adm-go")}catch(e){}
if(location.pathname==="/admin/login"||location.search.indexOf("in=1")>=0)return;
fetch("/api/admin/me",{credentials:"same-origin",cache:"no-store"}).then(function(r){if(r.ok)location.replace(location.pathname+"?in=1"+location.hash)}).catch(function(){})})()`;
const loginPage = (msg, next = "") => new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>관리자 로그인 | 유어팀</title><link rel="icon" href="/assets/img/favicon-96.png" type="image/png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f5f7;font:15px/1.5 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#0f1216}
form{width:min(360px,calc(100% - 32px));background:#fff;border:1px solid #dfe3e8;padding:28px}h1{display:flex;align-items:center;gap:10px;font-size:14px;color:#646b75;margin:0 0 20px}label{display:grid;gap:4px;font-size:13px;font-weight:600;margin-bottom:12px;color:#353b44}
input{min-height:44px;padding:0 12px;border:1px solid #c9ced6;border-radius:4px;font:inherit}button{width:100%;min-height:46px;border:0;border-radius:4px;background:#1747e6;color:#fff;font:inherit;font-weight:700;cursor:pointer}
p{color:#a32020;font-size:14px;margin:0 0 12px}</style></head><body><form method="post" action="/admin/login"><h1><img src="/assets/img/urteam_black.webp" alt="유어팀" width="137" height="26">관리자</h1>${msg ? `<p role="alert">${msg}</p>` : ""}
<label>아이디<input name="id" autocomplete="username" required autofocus></label><label>비밀번호<input name="pw" type="password" autocomplete="current-password" required></label>${ADM_NEXT.test(next) ? `<input type="hidden" name="next" value="${next}">` : ""}<button>로그인</button></form><script>${LOGIN_JS}</script></body></html>`,
  { status: msg ? 401 : 200, headers: HTML_HEAD });
// ── 점검용 열쇠: 사장님이 만들어 준 7일짜리 '보기 전용' 출입증 (머리글 X-Check-Token) ──────────
// 비밀번호 대신 쓴다. 아래 목록에 있는 화면 자료를 보기(GET)만 되고, 서버가 저장 기능과 바깥 열쇠(결제 · 문자 · JLC)를 아예 못 보는 env 로 돌린다.
// 답에서는 연락처 · 주소 · 계좌 · 긴 열쇠(링크)를 가린다. 파일 · 백업 내려받기 · 광고 서버 입장(ads-go)은 목록에 없다.
// KV admin:look 에는 열쇠 자체가 아니라 서명만 둔다. 비밀번호를 바꾸거나 '끄기'를 누르면 못 쓴다. 새 주소를 목록에 넣을 때는 보기만 하는지 꼭 확인할 것.
const LOOK_DAYS = 7, LOOK_KEY = /^utlook_[0-9a-f]{48}$/;
const LOOK_GET = new Set(["/api/admin/me", "/api/admin/users", "/api/admin/look", "/api/admin/data", "/api/admin/leads", "/api/admin/stats", "/api/admin/flow", "/api/admin/price", "/api/admin/p3reviews", "/api/admin/qdocs", "/api/admin/bank", "/api/admin/quote", "/api/admin/quotes", "/api/admin/qdigest", "/api/admin/subs", "/api/admin/products", "/api/admin/vault", "/api/admin/brands", "/api/admin/shop", "/api/admin/shop/partners", "/api/admin/shop/settle", "/api/admin/vendors", "/api/admin/mk", "/api/admin/models", "/api/admin/ai3d", "/api/admin/mailleads", "/api/admin/leadkakao", "/api/admin/alert", "/api/admin/backup", "/api/admin/eng", "/api/admin/tosskey", "/api/admin/jlc/balance", "/api/admin/jlcorder"]);
const lookSig = async (env, key) => hmac(unhex((await creds(env)).verify), "look|" + key); // 여기만 확인 값으로 서명한다: KV 에 적힌 서명과 맞아야 해서 이 값만 알아서는 열쇠를 못 만들고, 이미 만들어 둔 열쇠도 그대로 쓴다
async function lookOk(req, env) {
  const key = req.headers.get("x-check-token") || "", kv = store(env); if (!kv || !LOOK_KEY.test(key)) return false;
  const c = await kv.get("admin:look", "json").catch(() => null); if (!c || !c.h || !(c.exp > Date.now()) || !same(c.h, await lookSig(env, key))) return false;
  const seen = +((await kv.get("admin:look:seen").catch(() => 0)) || 0); if (Date.now() - seen > 10 * 60e3) await kv.put("admin:look:seen", String(Date.now()), { expirationTtl: 30 * 86400 }).catch(() => {});
  return true;
}
const lookKV = (kv) => kv && { get: (...a) => kv.get(...a), getWithMetadata: (...a) => kv.getWithMetadata(...a), list: (...a) => kv.list(...a), put: async () => {}, delete: async () => {} };
const lookEnv = (env) => ({ ADMIN: lookKV(env.ADMIN), VIEWS: lookKV(env.VIEWS), ACCOUNTS: lookKV(env.ACCOUNTS), ASSETS: env.ASSETS });
const LOOK_HIDE = /phone|tel$|mobile|addr|street|postcode|zip$|bank|holder|account(?:no|num)|acctno|paymentkey|secret|token|passw|verify|salt|taxvat/i;
const lookTag = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }; // 가린 번호끼리 서로 다르게 보이게 (같아지면 다른 문의가 열린다). 되돌릴 수 없는 짧은 표시
const lookText = (s) => s.replace(/([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g, "$1***@$2")
  .replace(/(?<!\d)((?:\+?82[-. ]?)?0?1[016789])[-. ]?\d{3,4}[-. ]?(\d{2})\d{2}(?!\d)/g, "$1-****-$2**").replace(/(?<!\d)(0(?:2|[3-7]\d|50\d))[-. ]\d{3,4}[-. ]\d{4}(?!\d)/g, "$1-****-****")
  .replace(/(?<!\d)\d{2,6}-\d{2,6}-\d{4,8}(?!\d)/g, "***-***").replace(/[A-Za-z0-9_-]{20,}/g, (x) => (/\d/.test(x) && (/[A-Z]/.test(x) && /[a-z]/.test(x) || !/[-_]/.test(x) || /^[0-9a-f-]{32,36}$/.test(x)) ? x.slice(0, 4) + "…" + lookTag(x) : x));
const lookMask = (v, k) => (typeof v === "string" ? (v && k && LOOK_HIDE.test(k) ? v.slice(0, 2) + "***" : lookText(v)) : Array.isArray(v) ? v.map((x) => lookMask(x, k)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([a, b]) => [lookText(a), lookMask(b, a)])) : typeof v === "number" && k && LOOK_HIDE.test(k) && v > 99999 ? 0 : v);
async function adminLook(req, env, url) {
  const p = url.pathname, no = () => new Response('{"error":"look"}', { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (req.method !== "GET" || !(p === "/admin/" || LOOK_GET.has(p))) return no();
  const r = await admin(new Request(url, { headers: { accept: req.headers.get("accept") || "*/*" } }), { ...lookEnv(env), adminSignKey: await sessKey(env).catch(() => null) }, url, true); if (p === "/admin/") return r;
  if (r.headers.get("content-disposition") || !/json/.test(r.headers.get("content-type") || "")) return no();
  const j = await r.json().catch(() => null); return new Response(JSON.stringify(lookMask(j)), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
async function admin(req, env, url, look) {
  const kv = store(env), p = url.pathname, ip = req.headers.get("cf-connecting-ip") || "0";
  if (p === "/admin/login" && req.method === "POST") {
    const now = Date.now(), t = (tries.get(ip) || []).filter((x) => now - x < 15 * 60e3);
    let kvFails = 0;
    if (kv) { try { kvFails = parseInt(await kv.get("admin:fail:" + ip), 10) || 0; } catch {} }
    if (t.length >= 8 || kvFails >= 8) return loginPage("로그인 시도가 너무 많습니다. 15분 뒤 다시 시도해 주세요.");
    const f = await req.formData().catch(() => null);
    const id = String((f && f.get("id")) || "").trim(), pw = String((f && f.get("pw")) || ""), next = String((f && f.get("next")) || "");
    const c = await creds(env);
    let ok = same(id, ADMIN_ID) && pw.length > 0 && pw.length < 200 && same(await sha(await derive(pw, c.salt)), c.verify), uid = "";
    if (!ok && id !== ADMIN_ID && pw.length > 0 && pw.length < 200) {
      const u = (await adminUsers(env)).find((x) => x.id === id.toLowerCase());
      if (u && same(await sha(await derive(pw, u.salt)), u.verify)) { ok = true; uid = u.id; }
    }
    if (!ok) {
      t.push(now); tries.set(ip, t);
      if (kv) { try { await kv.put("admin:fail:" + ip, String(kvFails + 1), { expirationTtl: 900 }); } catch {} }
      return loginPage("아이디 또는 비밀번호가 맞지 않습니다.", next);
    }
    tries.delete(ip);
    const exp = String(now + 12 * 3600e3);
    const sig = await hmac(await sessKey(env), "admin|" + exp + (uid ? "|" + uid : ""));
    const h = new Headers({ location: ADM_NEXT.test(next) ? next : "/admin/", "cache-control": "no-store" });
    h.append("set-cookie", `ut_admin=${exp}.${uid ? uid + "." : ""}${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`);
    h.append("set-cookie", await ownerPassCookie(env, url, true, uid)); // 관리자 계정(사장님 · 추가 계정): 이 기기 3D 도구 무제한
    return new Response(null, { status: 303, headers: h });
  }
  if (p === "/admin/logout") return new Response(null, { status: 303, headers: { location: "/admin/", "set-cookie": "ut_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0", "cache-control": "no-store" } });
  const who = look ? ADMIN_ID : await authed(req, env), owner = who === ADMIN_ID;
  if (!who && await lookOk(req, env)) return adminLook(req, env, url);
  if (!who) return p.startsWith("/api/") ? new Response('{"error":"login"}', { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } }) : loginPage("", p);
  const perms = owner ? Object.keys(PERMS) : permsOf((await adminUsers(env)).find((u) => u.id === who));
  { // 주소별로 필요한 권한. "owner" 는 사장님 계정만
    const read = req.method === "GET";
    const NEED = { "/api/admin/data": ["ledger"], "/api/admin/leads": read ? ["inbox", "dash", "p3"] : ["inbox", "p3"], "/api/admin/p3board": ["inbox", "p3"], "/api/admin/lead-file": ["inbox", "p3"], "/api/admin/leadmailfile": ["inbox", "p3"], "/api/admin/leadmailatt": ["inbox", "p3"], "/api/admin/leadquote": ["inbox", "p3"], "/api/admin/qdocs": ["inbox", "p3"], "/api/admin/bank": read ? ["inbox", "p3"] : ["inbox"],
      "/api/admin/stats": ["stats", "dash"], "/api/admin/flow": ["stats", "dash"], "/api/admin/quote": read ? ["quote", "inbox", "p3"] : ["quote"], "/api/admin/quotes": ["quote"], "/api/admin/qdigest": ["quote"], "/api/admin/jlc/orders": ["quote"], "/api/admin/subs": ["subs"], "/api/admin/price": ["settings"],
      "/api/admin/jlc": "owner", "/api/admin/eng": "owner", "/api/admin/tosskey": "owner", "/api/admin/jlcorder": "owner", "/api/admin/vendors": "owner", "/api/admin/rfq": ["inbox", "p3"], "/api/admin/users": "owner", "/api/admin/look": "owner", "/api/admin/models": "owner", "/api/admin/mk": "owner", "/api/admin/mk-file": "owner", "/api/admin/leadkakao": "owner", "/api/admin/mailleads": "owner", "/api/admin/ai3d": "owner", "/api/admin/vault": "owner", "/api/admin/vault-file": "owner", "/api/admin/products": "owner", "/api/admin/archive": "owner", "/api/admin/shop": "owner", "/api/admin/jlczip": "owner", "/api/admin/shop/refund": "owner", "/api/admin/shop/partners": "owner", "/api/admin/shop/settle": "owner", "/api/admin/jlc/balance": "owner", "/api/admin/jlc/model": "owner", "/api/admin/jlc/materials": "owner", "/api/admin/jlc/cost": "owner", "/api/admin/jlc/kitpart": "owner", "/api/admin/kitcost/refresh": "owner", "/api/admin/pcb": "owner", "/api/admin/parts": "owner", "/api/admin/brands": "owner", "/api/admin/backup": "owner", "/api/admin/recon": ["ledger"], "/api/admin/p3reviews": read ? ["inbox", "p3"] : "owner" };
    const need = NEED[p] || (p.startsWith("/api/admin/subs") ? ["subs"] : null);
    if (need && !owner && (need === "owner" || !need.some((k) => perms.includes(k)))) return new Response('{"error":"perm"}', { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  if (p === "/admin/archive" || p === "/admin/archive/") { // 온등 · 아득 모델 아카이브 — 사장님 계정만. 목록은 KV archive:data (아래 /api/admin/archive)
    if (!owner) return new Response("사장님 계정만 쓸 수 있습니다.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    const page = await env.ASSETS.fetch(new Request(new URL("/admin/archive/", url.origin), { headers: req.headers }));
    const h = new Headers(page.headers); for (const [k, v] of Object.entries(HTML_HEAD)) h.set(k, v); h.delete("content-length");
    return new Response(page.body, { status: page.status, headers: h });
  }
  if (p === "/admin/mk" || p === "/admin/mk/") { // 작가 입점 · 파일 판매 관리 — 사장님 계정만 (계좌번호가 보인다)
    if (!owner) return new Response("사장님 계정만 쓸 수 있습니다.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    const page = await env.ASSETS.fetch(new Request(new URL("/admin/mk/", url.origin), { headers: req.headers }));
    const h = new Headers(page.headers); for (const [k, v] of Object.entries(HTML_HEAD)) h.set(k, v); h.delete("content-length");
    return new Response(page.body, { status: page.status, headers: h });
  }
  if (p === "/admin/naver" || p.startsWith("/admin/naver/") || p === "/admin/slice" || p === "/admin/slice/") { // 네이버 블로그 올리기 도우미(static/admin/naver/**, tools/naver-kit.mjs 가 만듦) · 출력 경로 보기(static/admin/slice) — 로그인한 관리자 누구나
    const page = await env.ASSETS.fetch(new Request(new URL(p.endsWith("/") ? p : p + "/", url.origin), { headers: req.headers }));
    const h = new Headers(page.headers); for (const [k, v] of Object.entries(HTML_HEAD)) h.set(k, v); h.delete("content-length");
    return new Response(page.body, { status: page.status, headers: h });
  }
  if (p === "/admin/mail/inbox.txt") { // 메일 문의 자동 등록 스크립트 글 (비밀값 없음) — '스크립트 복사' 단추가 읽는다 [mail]
    const f = await env.ASSETS.fetch(new Request(new URL(p, url.origin)));
    return new Response(f.body, { status: f.status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" } });
  }
  if (p === "/admin/ads-go") { // 광고 서버 화면으로 한 번에 들어가기 — 사장님 계정만. 1분짜리 일회용 입장권을 서명해 엔진으로 보낸다(엔진이 /api/sso-check 로 되묻는다). to = 바로 열 화면(엔진이 다시 거른다)
    if (!owner) return new Response("사장님 계정만 쓸 수 있습니다.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    const to = url.searchParams.get("to") || "";
    return new Response(null, { status: 303, headers: { location: "https://" + ADS_HOST + "/super/sso?t=" + (await adsTicket(env)) + (/^\/super[\w/?#=&.-]*$/.test(to) ? "&to=" + encodeURIComponent(to) : ""), "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  if (p === "/api/admin/eng") { // 광고 대행 · 홈페이지 제작 자료 (광고 서버의 관리자 창구 /super/bridge). GET = 요약(part=pick: 추가 창에서 고를 광고 계정), POST = 보고서 보냄 표시 · 메일 · 고객 주소 · 고객사 추가
    const post = req.method === "POST"; if (!post && req.method !== "GET") return new Response('{"error":"method"}', { status: 405 });
    try {
      const r = await engFetch("/super/bridge" + (post ? "" : url.searchParams.get("part") === "pick" ? "?part=pick" : url.searchParams.get("fresh") === "1" ? "?fresh=1" : ""), { method: req.method, signal: AbortSignal.timeout(20000), redirect: "manual",
        headers: { "x-ur-ticket": await adsTicket(env), "x-ur-origin": "https://" + ADS_HOST, ...(post ? { "content-type": "application/json" } : {}) }, ...(post ? { body: (await req.text()).slice(0, 2000) } : {}) });
      const j = await r.json(); if (r.ok ? j.ok !== true : r.status !== 400) throw new Error("engine " + r.status);
      return new Response(JSON.stringify(j), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    } catch (e) { console.error("eng", e && e.message); return new Response('{"error":"engine"}', { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  }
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
      const prev = await kv.get("admin:ledger"); let added = 0;
      if (prev) await kv.put("admin:ledger:prev", prev);
      if (prev && !d.replace) { // 서버가 따로 적은 줄(카드 결제 · 환불 · 토스 수수료 · JLC 매입)을 열려 있던 화면이 덮어쓰지 않게: 지운 줄(del)만 빼고 합친다
        const have = new Set(d.rows.map((r) => r.id)), del = new Set(Array.isArray(d.del) ? d.del : []);
        for (const r of (JSON.parse(prev).rows || [])) if (!have.has(r.id) && !del.has(r.id)) { d.rows.push(r); added++; } }
      delete d.replace; if (Array.isArray(d.del)) d.del = d.del.slice(-2000);
      await kv.put("admin:ledger", JSON.stringify(d));
      return J({ ok: true, added });
    }
    return new Response("", { status: 405 });
  }
  if (p === "/api/admin/backup") { // 매주 자동 백업 — 목록 · 내려받기 · 장부 되살리기 · 지금 백업 (사장님 계정만)
    if (!kv) return J({ kv: false });
    const d = String(url.searchParams.get("d") || "");
    if (req.method === "GET" && /^\d{4}-\d\d-\d\d$/.test(d)) { const v = await kv.get("bk:" + d); if (!v) return J({ error: "none" });
      return new Response(v, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="ur-team-backup-${d}.json"`, "cache-control": "no-store" } }); }
    if (req.method === "GET") { const rows = []; let cursor;
      do { const pg = await kv.list({ prefix: "bk:", cursor }); for (const k of pg.keys) if (/^bk:\d{4}-/.test(k.name)) rows.push({ d: k.name.slice(3), ...(k.metadata || {}) }); cursor = pg.list_complete ? null : pg.cursor; } while (cursor);
      return J({ kv: true, rows: rows.sort((a, b) => b.d.localeCompare(a.d)), last: +((await kv.get("bk:last")) || 0) }); }
    if (req.method === "POST") { const b = await req.json().catch(() => ({}));
      if (b.run) return J({ ok: true, ...(await bkAuto(env, Date.now(), true)) });
      if (b.restore === "ledger" && /^\d{4}-\d\d-\d\d$/.test(String(b.d || ""))) { const S = await kv.get("bk:" + b.d, "json"), L = S && S.k && S.k["admin:ledger"];
        if (!L || !Array.isArray(L.rows)) return J({ error: "none", message: "그 백업에 장부가 없습니다." });
        const prev = await kv.get("admin:ledger"); if (prev) await kv.put("admin:ledger:prev", prev); await kv.put("admin:ledger", JSON.stringify(L)); return J({ ok: true, rows: L.rows.length }); }
      return J({ error: "bad" }); }
    return new Response("", { status: 405 });
  }
  if (p === "/api/admin/recon") { // 토스 정산 ↔ 장부 대조 (?ym=YYYY-MM · POST {ym, fix:true} = 장부에 빠진 결제를 매출로 채움)
    if (!kv) return J({ kv: false });
    const b = req.method === "POST" ? await req.json().catch(() => ({})) : {}, ym = String(b.ym || url.searchParams.get("ym") || "");
    if (!/^\d{4}-\d\d$/.test(ym)) return J({ error: "ym" });
    return J(await tossRecon(env, ym, req.method === "POST" && !!b.fix));
  }
  if (p === "/api/admin/stats") { // 무료 도구 사용 기록 (달별)
    if (!kv) return J({ kv: false });
    const m = /^\d{4}-\d\d$/.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : month(), out = {};
    let cursor;
    do { const pg = await kv.list({ prefix: "t:" + m + ":", cursor }); for (const k of pg.keys) out[k.name.slice(10)] = (k.metadata && k.metadata.n) || 0; cursor = pg.list_complete ? null : pg.cursor; } while (cursor);
    return J({ kv: true, month: m, stats: out });
  }
  if (p === "/api/admin/flow") { // '흐름' 그래프: ?days=YYYY-MM → 그 달 날짜별, ?months=YYYY-MM → 그 달까지 12달. 도구 기록(파일 열기 · 견적 버튼 · 문의 단추) 합계
    if (!kv) return J({ kv: false });
    const list = async (prefix, fn) => { let cursor; do { const pg = await kv.list({ prefix, cursor }); for (const k of pg.keys) fn(k.name, (k.metadata && k.metadata.n) || 0); cursor = pg.list_complete ? null : pg.cursor; } while (cursor); };
    const out = {}, ev = (o, e, n) => { if (["open", "quote", "lead"].includes(e)) (out[o] = out[o] || { open: 0, quote: 0, lead: 0 })[e] += n; };
    const dm = url.searchParams.get("days") || "", mm = url.searchParams.get("months") || "";
    if (/^\d{4}-\d\d$/.test(dm)) { await list("d:" + dm + "-", (k, n) => ev(k.slice(2, 12), k.slice(13), n)); return J({ kv: true, by: out }); }
    if (/^\d{4}-\d\d$/.test(mm)) {
      const ms = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(+mm.slice(0, 4), +mm.slice(5, 7) - 12 + i, 1)).toISOString().slice(0, 7));
      await Promise.all(ms.map((m) => list("t:" + m + ":", (k, n) => ev(m, k.slice(10).split("|")[0], n)))); return J({ kv: true, by: out });
    }
    return J({ error: "range" });
  }
  if (p === "/api/admin/subs") return tgAdminSubs(env); // 3D 도구 구독자 · 매출 [tools-sub]
  if (p === "/api/admin/price") { // 그램당 단가 (무게 계산기에 예상 금액으로 보인다)
    if (!kv) return J({ kv: false });
    if (req.method === "GET") return J({ kv: true, price: (await kv.get("admin:price", "json")) || {} });
    if (req.method === "PUT") {
      const b = await req.json().catch(() => ({})), out = {};
      for (const k of ["pla", "petg", "abs", "asa", "tpu", "resin", "min"]) { const n = Math.round(Number(b[k])); if (n > 0 && n < 1e7) out[k] = n; }
      for (const k of ["hour", "base", "clean"]) { const n = Math.round(Number(b[k])); if (n > 0 && n < 1e6) out[k] = n; } // 자동견적: 1시간 장비비 · 모델 1개 기본비 · 받침 떼기
      if (b.auto === true) out.auto = true; // 자동견적 화면에 FDM 금액 보이기 (기본 꺼짐)
      if (b.ship !== "" && b.ship != null && Number.isFinite(Number(b.ship)) && Number(b.ship) >= 0 && Number(b.ship) < 1e6) out.ship = Math.round(Number(b.ship)); // 국내 택배비 (0 = 무료, 비우면 기본값)
      await kv.put("admin:price", JSON.stringify(out));
      return J({ ok: true, price: out });
    }
  }
  // '문의함 · 3D프린팅 문의만' 권한(p3)만 있는 계정: 3D프린팅 문의 · 그 견적서만 보고 고칠 수 있다
  const only3d = !owner && !perms.includes("inbox") && perms.includes("p3");
  const NOPERM = () => new Response('{"error":"perm"}', { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (p === "/api/admin/p3reviews") return p3Admin(req, env, url, owner); // 3D 의뢰 후기: 보기는 문의함 권한, 공개 · 숨기기는 사장님만 [p3-review]
  if (p === "/api/admin/leads") { // 문의함
    if (!kv) return J({ kv: false });
    if (req.method === "GET" && url.searchParams.get("q")) { // 문의 하나의 견적서 상태 (문의 상세를 열 때)
      const id = url.searchParams.get("q"), l = /^[\w-]{6,40}$/.test(id) ? await kv.get("lead:" + id, "json") : null; if (l && only3d && !is3dLead(l)) return NOPERM();
      const q = l && l.qdoc ? await kv.get("qdoc:" + l.qdoc, "json") : null; return J({ q: q ? qInfo(q) : null, mail: l ? l.mail : undefined, mails: l ? l.mails : undefined, gd: l ? mailDraftOf(await kv.get("mailead:drafts", "json").catch(() => null), l, id) : undefined, att: l && l.mail && (l.mail.att || []).length ? await mailAttSt(kv, id) : undefined }); }
    if (req.method === "GET") { const rows = await listJson(kv, "lead:", 500), cfg = (await shopPubGet(kv).catch(() => ({ cfg: SHOP_CFG0 }))).cfg; // 답장 초안은 볼 때마다 지금 설정으로 만든다
      const scans = (await kv.get("p3scan:all", "json").catch(() => null)) || {}, mc = await kv.get("mailead:cfg", "json").catch(() => null), gd = await kv.get("mailead:drafts", "json").catch(() => null), board = url.searchParams.get("board") === "1" ? await p3bInfo(env, kv, rows, owner || perms.includes("quote")) : undefined; return J({ board, kv: true, sms: custSmsOn(env), gmail: mailOn(mc), gmail2: mailOn(mc) && (mc.v || 1) >= MAIL_V2, rows: (only3d ? rows.filter(is3dLead) : rows).map((r) => ({ ...r, scan: scans[r.id], draft: replyDraft(r, cfg), gd: gd ? mailDraftOf(gd, r, r.id) : undefined })) }); }
    const b = await req.json().catch(() => ({})), id = String(b.id || "");
    if (req.method === "POST") { // 관리자가 직접 추가하는 문의 (전화 · 카톡으로 받은 손님) — 바로 계산기 · 견적서를 쓸 수 있게
      const now = Date.now(), s = (v, n) => String(v || "").trim().slice(0, n);
      const kind = only3d ? "3d" : ({ "3d": 1, mkt: 1, dist: 1, etc: 1 }[b.kind] ? b.kind : "etc");
      const KIND = { "3d": ["/3d-printing/", "3D프린팅 제작"], mkt: ["/marketing/", "마케팅"], dist: ["/distribution/", "국내 유통 · 해외 수출"], etc: ["", "기타"] }[kind];
      const L = { status: "new", at: now, notes: "", manual: true, name: s(b.name, 120), phone: s(b.phone, 40), email: s(b.email, 120),
        page: KIND[0] ? KIND[0] + " (관리자 직접 추가)" : "관리자 직접 추가", message: `관심 분야: ${KIND[1]}` + (s(b.message, 4000) ? "\n" + s(b.message, 4000) : "") };
      if (!L.name && !L.phone) return J({ error: "name" });
      L.no = await leadNo(kv, now);
      const nid = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6);
      await kv.put("lead:" + nid, JSON.stringify(L), { expirationTtl: LEAD_TTL });
      return J({ ok: true, lead: { id: nid, ...L } });
    }
    if (!/^[\w-]{6,40}$/.test(id)) return J({ error: "id" });
    if (only3d && !is3dLead(await kv.get("lead:" + id, "json"))) return NOPERM();
    if (req.method === "DELETE") { const old = await kv.get("lead:" + id, "json").catch(() => null); await kv.delete("lead:" + id); await vfDel(env, kv, "leadfile:" + id);
      for (const x of [...((old && old.files) || []), ...((old && old.mail && old.mail.att) || [])]) await vfDel(env, kv, "leadfile:" + id + "-" + x.n).catch(() => {}); await kv.delete("mailead:a:" + id).catch(() => {}); await kv.delete("leadjlc:" + id).catch(() => {}); await kv.delete("mailead:g:" + id).catch(() => {}); return J({ ok: true }); }
    if (b.scan) { const r = await p3ScanPut(kv, id, b.scan); return J(r ? { ok: true, scan: r } : { error: "bad" }); } // 접수 파일 자동 검사 결과 (문의 기록은 건드리지 않는다)
    const L = await kv.get("lead:" + id, "json"); if (!L) return J({ error: "none" });
    if (b.reply) { // 답장을 문자로 보내기 (사람이 확인하고 누른 것만)
      const t = String(b.reply).replace(/\r/g, "").trim().slice(0, 1000); if (t.length < 5) return J({ error: "short" });
      if (!custSmsOn(env)) return J({ error: "nosms" });
      const ok = await shopSms(env, L.phone, t, "유어팀 답변"); if (!ok) return J({ error: "fail" });
      L.replies = [...(L.replies || []), { at: Date.now(), t, by: who }].slice(-20); L.updatedAt = Date.now();
      await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); return J({ ok: true, lead: L });
    }
    if (b.mail) return leadMailQueue(kv, id, L, b.mail, who); // 답장을 회사 Gmail 로 보내기 (사람이 확인하고 누른 것만) [mail]
    const was = L.status;
    for (const k of ["status", "notes", "amount", "doneAt", "ledgerId"]) if (k in b) L[k] = typeof b[k] === "string" ? b[k].slice(0, 4000) : b[k];
    if (L.status === "quoted" && was !== "quoted" && !L.quotedAt) L.quotedAt = Date.now(); // 견적 후속 연락 알림의 기준
    if (L.status !== was && ["accepted", "paid", "making", "shipped", "done"].includes(L.status) && !L.acceptedAt) L.acceptedAt = Date.now(); // '흐름' 일별 그래프: 주문 확정 · 결제된 날
    if (L.status !== was && ["paid", "making", "shipped", "done"].includes(L.status) && !L.paidAt) L.paidAt = Date.now();
    if (L.status !== was && L.status === "shipped" && !L.shipAt) L.shipAt = Date.now(); // 3D 의뢰 후기 부탁 문자의 기준 (발송 · 완료 5일 뒤)
    if (L.status !== was && L.status === "done" && !(+L.doneAt > 0)) L.doneAt = Date.now();
    if ("work" in b) L.work = ["model", "print"].includes(b.work) ? b.work : ""; // 3D 의뢰 종류: 모델링부터 · 출력만 (비우면 화면이 글과 파일로 짐작)
    if ("md" in b) { const v = P3B_MD[b.md] ? b.md : ""; if (v !== (L.md || "")) { L.md = v; L.mdAt = Date.now(); } } // 3D 업무 현황: 모델링 진행
    if ("pdue" in b) L.pdue = /^20\d{2}-\d{2}-\d{2}$/.test(b.pdue || "") ? b.pdue : ""; // 3D 업무 현황: 손님과 약속한 날
    if ("sub" in b) { // 3D 업무 현황: 맡긴 곳 (JLC 가 아닌 하청 업체, 손님 화면에는 안 나감). 맡기면 결제된 건은 '제작 중'으로
      const x = b.sub && typeof b.sub === "object" ? b.sub : {}, v = String(x.v || "").replace(/[\r\n<>]/g, " ").trim().slice(0, 40), st = P3B_SUB[x.st] ? x.st : "send", o = L.sub || {};
      L.sub = v ? { v, st, at: o.v === v && o.st === st ? o.at : Date.now(), due: /^\d{4}-\d{2}-\d{2}$/.test(x.due || "") ? x.due : "", ...subJob(x, o, v, st), ...subCost("cost" in x ? x : o.v === v ? o : {}) } : null;
      if (L.sub && st !== "send" && L.status === "paid") L.status = "making";
      if (o.cost || (L.sub && L.sub.cost)) await subBook(kv, id, L); }
    if ("cat" in b && !only3d) { if (LEAD_CATS.includes(b.cat)) L.cat = b.cat; else delete L.cat; } // 문의 종류를 사장님이 직접 고른 것 (화면이 글로 짐작한 것보다 먼저)
    if ("followAt" in b) L.followAt = Math.min(Date.now(), Math.max(0, +b.followAt || 0)) || null;
    if ("ansAt" in b) L.ansAt = Math.min(Date.now(), Math.max(0, +b.ansAt || 0)) || null; // '답장했어요' (카톡 · 전화로 답한 것)
    if (b.ext && typeof b.ext === "object") { // 외주 생산(JLC) 주문: 원가 · 배송비(USD) · 주문 번호 — 장부 매입 · JLC 외주 합계에 쓴다
      const n = (v) => Math.max(0, Math.min(100000, Math.round((+v || 0) * 100) / 100)), e = { usd: n(b.ext.usd), ship: n(b.ext.ship), no: String(b.ext.no || "").replace(/[^\w-]/g, "").slice(0, 40),
        stage: EXT_STAGE[b.ext.stage] ? b.ext.stage : "", carrier: INTL[b.ext.carrier] ? b.ext.carrier : "", track: String(b.ext.track || "").replace(/[^\w-]/g, "").slice(0, 40), eta: /^\d{4}-\d{2}-\d{2}$/.test(b.ext.eta || "") ? b.ext.eta : "" };
      const j = jlcClean(b.ext); if (j.krw) e.krw = j.krw; if (j.duty) e.duty = j.duty; if (j.cvat) e.cvat = j.cvat; e.v = j.v; if (j.dom) { e.dom = 1; e.ev = j.ev; }
      const o = L.ext || {}; if (o.no && o.no === e.no) for (const k of ["jst", "jstAt", "sent", "sent2", "lateTold", "gone", "auto"]) if (o[k]) e[k] = o[k]; // 자동 추적이 적은 값은 지키기
      L.ext = e.usd || e.ship || e.no || e.stage || e.track ? e : null;
      if (L.ext && e.no) L.book = await jlcBook(env, kv, "lead:" + id, { ...j, no: e.no }, { biz: "3D프린팅", what: "문의 " + (L.name || "") }).catch(() => null) || L.book; // 장부 매입 자동 기록
    }
    if (b.ship && typeof b.ship === "object") L.ship = SHIP[b.ship.carrier] && String(b.ship.no || "").trim() ? { carrier: b.ship.carrier, no: String(b.ship.no).replace(/[^\w-]/g, "").slice(0, 40) } : null;
    L.updatedAt = Date.now();
    await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL });
    return J({ ok: true, lead: L });
  }
  if (p === "/api/admin/p3board" && req.method === "POST") return J(await p3Board(env, kv, await req.json().catch(() => ({})), only3d, Date.now(), owner || perms.includes("quote"))); // 3D 업무 현황: JLC · 택배 새로 확인 · 입금 확인
  if (p === "/api/admin/leadmailfile" && req.method === "POST") return kv ? leadMailFile(req, kv, url, only3d) : J({ kv: false }); // 답장에 붙일 파일 올리기 [mail]
  if (p === "/api/admin/leadmailatt" && req.method === "POST") { // 메일에 붙어 온 파일을 Gmail 에서 가져와 달라고 부탁 (스크립트가 1분마다 본다) [mail]
    const b = await req.json().catch(() => ({})), id = String(b.id || ""), L = kv && /^[\w-]{6,40}$/.test(id) ? await kv.get("lead:" + id, "json") : null; if (!L) return J({ error: "none" }); if (only3d && !is3dLead(L)) return NOPERM();
    const c = await kv.get("mailead:cfg", "json"); if (!mailOn(c)) return J({ error: "nolink" }); if ((c.v || 1) < MAIL_V7) return J({ error: "oldscript" }); if (L.mail && L.mail.spam) return J({ error: "spam" }); if (!((L.mail && L.mail.att) || []).length) return J({ error: "none" });
    await kv.put("mailead:g:" + id, JSON.stringify({ at: Date.now(), all: 1 }), { expirationTtl: 86400 }); await kv.put("mailead:oflag", String(Date.now())); return J({ ok: true });
  }
  if (p === "/api/admin/lead-file") {
    const id = url.searchParams.get("id") || ""; if (!kv || !/^[\w-]{6,40}$/.test(id)) return new Response("", { status: 404 });
    if (only3d && !is3dLead(await kv.get("lead:" + id, "json"))) return NOPERM();
    if (req.method === "POST") { // 우리가 만든 파일(최종 모델 등)을 의뢰에 붙이기: 맡기는 곳에 보낼 때
      const max = vfMax(env); if (+(req.headers.get("content-length") || 0) > Math.max(max, 95 * 1048576)) return J({ error: "big", message: `파일이 너무 큽니다. ${Math.round(max / 1048576)}MB 까지 올릴 수 있어요.` });
      const fd = /multipart/i.test(req.headers.get("content-type") || "") ? await req.formData().catch(() => null) : null, F = [];
      for (const f of (fd ? fd.getAll("file") : []).filter((f) => f && typeof f === "object").slice(0, 20)) F.push([f.name, await f.arrayBuffer()]);
      if (!F.length) return J({ error: "form", message: "파일을 받지 못했습니다. 다시 골라 주세요." }); const bad = F.find(([, b]) => !b.byteLength || b.byteLength > max); if (bad) return J({ error: "size", message: `${String(bad[0]).slice(0, 60)}: ${bad[1].byteLength ? `파일이 너무 큽니다. 하나에 ${Math.round(max / 1048576)}MB 까지 올릴 수 있어요. 압축(zip)해서 올려 보세요.` : "빈 파일입니다."}` });
      const L = await kv.get("lead:" + id, "json"); if (!L) return J({ error: "none", message: "문의를 찾지 못했습니다." });
      const used = [1, Math.min(200, +url.searchParams.get("min") || 1), ...[...(L.files || []), ...((L.mail && L.mail.att) || [])].map((x) => +x.n || 1)], n0 = Math.max(100, ...used) + 1, ns = F.map((_, i) => n0 + i); if (ns.at(-1) > 299) return J({ error: "many", message: "파일이 너무 많습니다." }); // 101부터는 우리가 올린 파일 (손님 2~, 메일 51~ 과 안 겹치게)
      const at = Date.now(), add = []; for (const [i, [nm, buf]] of F.entries()) { const meta = { name: String(nm || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 120) || "file", size: buf.byteLength, type: "" }; await vfPut(env, kv, "leadfile:" + id + "-" + ns[i], buf, meta, { expirationTtl: LEAD_TTL }); add.push({ n: ns[i], ...meta, own: 1, at }); }
      L.files = [...(L.files || []), ...add]; L.updatedAt = at; await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); return J({ ok: true, ns, lead: L }); }
    const fn = Math.max(1, Math.min(299, Math.round(+url.searchParams.get("n") || 1))); // 51부터는 메일에 붙어 온 파일
    if (url.searchParams.has("e")) { const m = await leadModel(env, kv, id, fn, +url.searchParams.get("e")).catch(() => null); // zip 안의 모델 하나
      return m && m.buf ? new Response(m.buf, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(m.name)}`, "cache-control": "no-store", "x-content-type-options": "nosniff" } }) : new Response("", { status: 404 }); }
    const r = await vfGet(env, kv, "leadfile:" + id + (fn > 1 ? "-" + fn : "")); if (!r) return new Response("", { status: 404 });
    const name = (r.metadata && r.metadata.name) || "file";
    if (url.searchParams.get("show") === "1") { // 사진 · PDF · 글은 화면에서 바로 연다. 이름이 아니라 파일 속을 보고 정하고, 그 밖의 것(웹 페이지, SVG 등)은 늘 내려받기만 된다
      const buf = r.value || (await new Response(r.body).arrayBuffer()), v = fileView(buf, name);
      return new Response(v ? v.body : buf, { headers: { "content-type": v ? v.type : "application/octet-stream", "content-disposition": `${v ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "no-store", "x-content-type-options": "nosniff", ...(v && v.type !== "application/pdf" ? { "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}) } }); }
    return new Response(r.body, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "no-store", "x-file-name": encodeURIComponent(name) } });
  }
  if (p === "/api/admin/leadquote" && req.method === "POST") { // 손님 3D 파일로 견적서 채우기 (문의 상세 '견적서' 칸)
    const b = await req.json().catch(() => ({})), id = String(b.id || ""), L = kv && /^[\w-]{6,40}$/.test(id) ? await kv.get("lead:" + id, "json").catch(() => null) : null;
    if (!L) return J({ error: "lead" }); if (only3d && !is3dLead(L)) return NOPERM();
    return J(await leadQuote(env, kv, id, L, b)); }
  if (p === "/api/admin/qdocs") { // 견적서
    if (!kv) return J({ kv: false });
    if (req.method === "GET") {
      if (url.searchParams.get("pl")) { // 단독 결제 링크: 만든 차례를 적어 둔 목록(qdoclinks)에서 최근 것만 읽는다
        const ids = only3d ? [] : (await kv.get("qdoclinks", "json")) || [], R = await Promise.all(ids.slice(0, 12).map((id) => kv.get("qdoc:" + id, "json").catch(() => null)));
        return J({ kv: true, rows: R.map((q, i) => { if (!q) return null; const { payment, ...o } = q; return { id: ids[i], ...o }; }).filter(Boolean) });
      }
      const rows = await listJson(kv, "qdoc:", 300);
      if (!only3d) return J({ kv: true, rows });
      const ok = new Set((await listJson(kv, "lead:", 500)).filter(is3dLead).map((l) => l.id));
      return J({ kv: true, rows: rows.filter((q) => q.lead && ok.has(q.lead)) });
    }
    if (req.method === "DELETE") { // 아직 결제 안 한 단독 결제 링크만 없앤다 (금액을 잘못 적었을 때). 견적서 · 결제된 것은 지우지 않는다
      const id = url.searchParams.get("id") || "", q = !only3d && /^[A-Za-z0-9]{12,40}$/.test(id) ? await kv.get("qdoc:" + id, "json") : null;
      if (!q || !q.pl) return J({ error: "none" }); if (q.paidAt) return J({ error: "paid" });
      await kv.delete("qdoc:" + id); await kv.delete("qno:" + q.no); await kv.put("qdoclinks", JSON.stringify(((await kv.get("qdoclinks", "json")) || []).filter((x) => x !== id))); return J({ ok: true });
    }
    const b = await req.json().catch(() => ({}));
    if (only3d && !is3dLead(await kv.get("lead:" + String(b.lead || ""), "json").catch(() => null))) return NOPERM();
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30).map((it) => ({ name: String(it.name || "").slice(0, 120), qty: Math.max(0, Math.round(+it.qty || 0)), price: Math.max(0, Math.round(+it.price || 0)) })).filter((it) => it.name && it.qty);
    if (!items.length) return J({ error: "items" });
    const id = rid(20), now = Date.now();
    const q = { no: new Date(now + 9 * 3600e3).toISOString().slice(2, 10).replace(/-/g, "") + "-" + rid(4).toUpperCase(), at: now, customer: String(b.customer || "").slice(0, 120), items, vatIncluded: !!b.vatIncluded,
      validDays: Math.min(90, Math.max(1, Math.round(+b.validDays || 14))), memo: String(b.memo || "").slice(0, 2000), lead: /^[\w-]{6,40}$/.test(b.lead || "") ? b.lead : "" };
    if (!q.lead && Object.hasOwn(PL_BIZ, String(b.pl || ""))) { if (!qPayable(env)) return J({ error: "nopay" }); if (qdocSum(q).total < 100) return J({ error: "items" }); q.pl = String(b.pl); } // 문의와 상관없는 카드 결제 링크
    await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL }); await kv.put("qno:" + q.no, id, { expirationTtl: LEAD_TTL });
    if (q.pl) await kv.put("qdoclinks", JSON.stringify([id, ...((await kv.get("qdoclinks", "json")) || [])].slice(0, 50)));
    if (q.lead) { const L = await kv.get("lead:" + q.lead, "json"); if (L) { L.status = L.status === "new" ? "quoted" : L.status; L.qdoc = id; L.quotedAt = now; L.amount = qdocSum(q).total; await kv.put("lead:" + q.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL }); } }
    return J({ ok: true, id, url: url.origin + "/q/" + id, sum: qdocSum(q) });
  }
  if (p === "/api/admin/bank") { // 견적서에서 주문 확정 뒤 보여 줄 입금 안내
    if (!kv) return J({ kv: false });
    if (req.method === "PUT") { const b = await req.json().catch(() => ({})); await kv.put("admin:bank", String(b.text || "").slice(0, 500)); }
    return J({ kv: true, text: (await kv.get("admin:bank")) || "" });
  }
  if (p === "/api/admin/quote") { // 즉시 견적 설정
    if (!kv) return J({ kv: false });
    if (req.method === "PUT") {
      const b = await req.json().catch(() => ({})), o = { ...QDEF };
      o.on = !!b.on; o.margin = Math.max(1.5, Math.min(10, +b.margin || 1.5)); o.customs = Math.max(0, Math.min(100, +b.customs || 0));
      o.ship = Math.max(0, Math.min(1000, +b.ship || 0)); o.min = Math.max(0, Math.min(1e7, Math.round(+b.min || 0))); o.fx = Math.max(0, Math.min(5000, +b.fx || 0));
      o.days = String(b.days || QDEF.days).slice(0, 20); o.fxPad = Math.max(0, Math.min(10, +b.fxPad || 0)); o.jlcBase = Math.max(0, Math.min(1e6, +b.jlcBase || 0)); o.jlcLow = Math.max(0, Math.min(1e5, +b.jlcLow || 50));
      o.own = b.own === true; o.pcb = b.pcb === true; o.from = b.from !== false;
      if (b.auto === undefined) { const c = await quoteCfg(env); for (const k of ["auto", "autoUp", "autoBase", "autoMax"]) b[k] = c[k]; } // 예전에 열어 둔 관리자 화면에서 저장해도 자동 견적이 꺼지지 않게
      o.auto = b.auto === true; o.autoUp = Math.max(0, Math.min(300, +b.autoUp || 0)); o.autoBase = Math.max(0, Math.min(1e6, Math.round(+b.autoBase || 0))); o.autoMax = Math.max(10000, Math.min(1e7, Math.round(+b.autoMax || QDEF.autoMax)));
      o.mg = {}; for (const k of MG_KEYS) { const v = +((b.mg || {})[k]) || 0; if (v > 0) o.mg[k] = Math.max(1.5, Math.min(10, v)); }
      await kv.put("admin:quote", JSON.stringify(o));
    }
    const cfg = await quoteCfg(env);
    const U = (await kv.get("jlc:usd", "json")) || {}; cfg.jlcShop = Object.entries(U).filter(([k]) => k.startsWith("shop:")).reduce((t, [, v]) => t + v, 0); // 한눈에 JLC 외주 합계: 쇼핑몰 공장 주문분
    return J({ kv: true, cfg, fx: await fxRate(env, cfg), keys: !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY) });
  }
  if (p === "/api/admin/tvcheck") { // Thingiverse 연결 확인 (사장님만): 응답 번호 · 앞부분 · 라이선스 표본. 열쇠 값은 내보내지 않는다
    if (!owner) return QJ({ error: "owner" }, 403);
    const tok = env.THINGIVERSE_TOKEN; if (!tok) return J({ token: false });
    const H = { authorization: "Bearer " + String(tok).trim(), accept: "application/json", "user-agent": MM_UA }, out = { token: true, len: String(tok).length, trimmed: String(tok) !== String(tok).trim() };
    const one = async (u) => { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(8000) }); const t = await r.text(); return { status: r.status, type: r.headers.get("content-type") || "", head: t.slice(0, 300), t }; } catch (e) { return { status: 0, err: String(e && e.message || e).slice(0, 200) }; } };
    const s1 = await one("https://api.thingiverse.com/search/" + encodeURIComponent(url.searchParams.get("q") || "planter") + "/?type=things&per_page=10&page=1&sort=relevant");
    let j = null; try { j = JSON.parse(s1.t || ""); } catch {} const hits = j ? (Array.isArray(j) ? j : j.hits || []) : [];
    out.search = { status: s1.status, type: s1.type, err: s1.err, head: hits.length ? undefined : s1.head, hits: hits.length, total: j && j.total };
    out.sample = await Promise.all(hits.slice(0, 6).map(async (h) => { const d = await one("https://api.thingiverse.com/things/" + h.id); let lic = ""; try { lic = JSON.parse(d.t).license || ""; } catch {} return { id: h.id, name: String(h.name || "").slice(0, 50), status: d.status, license: lic || h.license || "", ok: !!mmTvLic(lic || h.license) }; }));
    return J(out);
  }
  if (p === "/api/admin/qdigest") { // 즉시 견적 아침 요약 메일: GET = 설정 상태, POST = 지금 보내 보기 (어제 기록, 없으면 오늘 지금까지)
    if (req.method !== "POST") { const ac = alertCfg(env); return J({ alert: !!(ac.sms || ac.tg), mail: !!env.RESEND_API_KEY, to: mailTo(env) }); }
    return J(await quoteDigest(env, Date.now(), true));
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
  if (p === "/api/admin/jlc/balance") return J(await jlcBalance(env)); // JLC 선불 잔액 (JPay)
  // ── 브랜드 제품 원가: 모델 파일을 JLC 에 올려 소재별 단가 · 실제 원가(마진 없음)를 받는다 ──
  if (p === "/api/admin/jlc/model" && req.method === "POST") { // 내 컴퓨터 파일(multipart file) 또는 보관함 파일({ vault: id })
    let file = null, name = "model.stl";
    if ((req.headers.get("content-type") || "").includes("multipart")) { const f = await req.formData().catch(() => null); file = f && f.get("file"); name = String((file && file.name) || name); }
    else { const b = await req.json().catch(() => ({})), vid = String(b.vault || ""); if (kv && /^[\w-]{6,60}$/.test(vid)) { const r = await vfBuf(env, kv, "vaultf:" + vid); if (r && r.value) { name = (r.metadata && r.metadata.name) || name; file = new Blob([r.value]); } } }
    if (!(file instanceof Blob) || !file.size) return J({ error: "file", msg: "파일을 찾지 못했습니다." });
    if (file.size > 30 * 1024 * 1024) return J({ error: "big", msg: "30MB 가 넘는 파일은 JLC 에 올릴 수 없습니다." });
    const r = await jlc(env, TDP.upload, { file, name: name.slice(0, 80), meta: {} }), dd = dataOf(r), msg = r && r.data && r.data.message;
    const id = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : null);
    return id ? J({ ok: true, id: String(id), name }) : J({ error: "upload", ...jlcWhy(r) });
  }
  if (p === "/api/admin/jlc/materials" && req.method === "POST") { // 소재 전부 + 그램당 단가 · 최소 금액 · 납기 (분석이 끝날 때까지 done:false)
    const b = await req.json().catch(() => ({})), r = await jlc(env, TDP.result, { fileAccessId: String(b.id || "") }), d = dataOf(r) || {};
    if (!okOf(r)) return J({ error: "jlc", ...jlcWhy(r) });
    if (d.finishFlag === false || !Array.isArray(d.threeDimensionsMaterials)) return J({ done: false });
    const mats = d.threeDimensionsMaterials.map((m) => { const dl = (m.materialDeliveryVOList || []).filter((x) => x.openFlag !== false), dv = dl.find((x) => x.deliveryType === 2) || dl[0] || {};
      return { mat: m.materialAccessId, name: m.materialName, tech: m.materialTechnicsName || "", colors: (m.materialColorList || []).map((c) => ({ id: c.materialColorAccessId, name: c.materialColor })),
        perG: +dv.price || 0, min: +dv.startPrice || 0, hours: +dv.deliveryDate || 0, density: +m.materialDensity || 0, ok: m.enableFlag !== false && !m.unableReason, reason: m.unableReason || "" }; });
    return J({ done: true, size: [d.sizeX, d.sizeY, d.sizeZ], volume: +d.modelVolume || 0, area: +d.modelSurfaceArea || 0, materials: mats });
  }
  if (p === "/api/admin/jlc/cost" && req.method === "POST") { // 실제 원가(마진 없음): 수량만큼 한 번에 맡길 때
    const b = await req.json().catch(() => ({})), qty = Math.min(5000, Math.max(1, Math.round(+b.qty || 1)));
    const jp = await jlcPrice(env, String(b.id || ""), b.mat, b.color, qty);
    if (!jp.ok) return J({ error: "price", ...(jp.why || { msg: jp.msg }) });
    return J({ ok: true, ...(await jlcCostKrw(env, jp, qty)) });
  }
  if (p === "/api/admin/kitcost/refresh") { // 키트 원가 다시 계산: dino-kits 의 GitHub Actions(kit-cost.yml)를 지금 돌린다. POST = 시작, GET = 마지막 실행 상태
    const tok = String(env.GH_DISPATCH_TOKEN || "").trim(), repo = String(env.KITCOST_REPO || "tobe2111/dino-kits").replace(/[^\w./-]/g, "");
    if (!tok) return J({ error: "token", msg: "Cloudflare 에 GH_DISPATCH_TOKEN(GitHub 열쇠)이 없어 버튼을 쓸 수 없어요. 넣는 방법은 아래 안내를 봐 주세요." });
    const gh = (path, init = {}) => fetch("https://api.github.com/repos/" + repo + "/actions/workflows/kit-cost.yml" + path, { ...init, headers: { authorization: "Bearer " + tok, accept: "application/vnd.github+json", "user-agent": "ur-team-admin", "x-github-api-version": "2022-11-28", ...(init.body ? { "content-type": "application/json" } : {}) } });
    if (req.method === "POST") { const r = await gh("/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
      return r.status === 204 ? J({ ok: true, at: Date.now() }) : J({ error: "github", http: r.status, msg: r.status === 401 || r.status === 403 || r.status === 404 ? "GitHub 열쇠가 맞지 않거나 권한(Actions 쓰기)이 없어요." : "GitHub 이 요청을 받지 못했어요." }); }
    const r = await gh("/runs?per_page=1"), j = await r.json().catch(() => ({})), x = (j.workflow_runs || [])[0];
    return J(x ? { ok: true, status: x.status, conclusion: x.conclusion, at: Date.parse(x.created_at) || 0, url: x.html_url } : { ok: r.ok, none: true });
  }
  if (p === "/api/admin/jlc/kitpart" && req.method === "POST") { // 아득 키트 실시간 견적: JLC 에 이미 올린 뼈 파일 몇 개씩 { parts:[{f,n}], mat: JLC 소재 이름, qty: 세트 수 } → 부품마다 지금 제작비(주문 아님)
    if (!jlcKeys(env)) return J({ error: "keys", msg: "Cloudflare 에 JLC 열쇠가 없습니다." });
    const b = await req.json().catch(() => ({})), qty = Math.min(50, Math.max(1, Math.round(+b.qty || 1))), mat = String(b.mat || "9600 Resin").slice(0, 40), rows = [];
    for (const x of (Array.isArray(b.parts) ? b.parts : []).slice(0, 8)) {
      const f = String((x && x.f) || "").replace(/\D/g, "").slice(0, 25), n = Math.min(50, Math.max(1, Math.round(+(x && x.n) || 1)));
      if (f.length < 6) { rows.push({ f, ok: false, why: "파일 번호가 없습니다." }); continue; }
      const fr = await tdpResult(env, f), fd = dataOf(fr) || {};
      if (!okOf(fr)) { rows.push({ f, ok: false, why: jlcWhy(fr).msg || "JLC 가 파일을 찾지 못했습니다." }); continue; }
      if (fd.finishFlag === false) { rows.push({ f, ok: false, why: "JLC 가 아직 파일을 살펴보는 중입니다." }); continue; }
      const m = (fd.threeDimensionsMaterials || []).find((y) => y.materialName === mat);
      const dl = m ? (m.materialDeliveryVOList || []).filter((y) => y.openFlag !== false) : [], dv = dl.find((y) => y.deliveryType === 2) || dl[0] || {};
      if (!m) { rows.push({ f, ok: false, why: "이 소재가 없습니다." }); continue; }
      if (m.enableFlag === false || m.unableReason) { rows.push({ f, ok: false, why: String(m.unableReason || "너무 작거나 커서 이 소재로 따로 견적이 나오지 않습니다.").slice(0, 120), min: +dv.startPrice || 0 }); continue; }
      const jp = await jlcPrice(env, f, m.materialAccessId, "", n * qty);
      rows.push(jp.ok ? { f, ok: true, usd: jp.usd, hours: jp.del ? +jp.del.deliveryDate || 0 : 0 } : { f, ok: false, why: String((jp.why && jp.why.msg) || jp.msg || "견적이 나오지 않았습니다.").slice(0, 120), min: +dv.startPrice || 0 });
    }
    const cfg = await quoteCfg(env), fx = await fxRate(env, cfg);
    return J({ ok: true, rows, fx: Math.round(fx.rate * (1 + (cfg.fxPad || 0) / 100) * 10) / 10, customs: cfg.customs, at: Date.now() });
  }
  if (p === "/api/admin/pcb" && req.method === "POST") return J(await pcbAdmin(req, env)); // PCB · 스텐실: 거버 올리기 · 실제 원가(마진 없음) · 단가표 · 주문 조회
  if (p === "/api/admin/parts" && req.method === "POST") { // 전자 부품(LCSC 번호) 단가 · 재고
    const b = await req.json().catch(() => ({})); return J(await partsLookup(env, b.codes, b.qty));
  }
  if (p === "/api/admin/mk" || p === "/api/admin/mk-file") return mkAdmin(req, env, url); // 작가 입점 · 파일 판매 (사장님만)
  if (p === "/api/admin/models") { // 모델 몰에서 숨긴 모델 (사장님만) — { uid, hide: true|false } · 검색어 기록 ?op=q · 인기 검색어에서 빼기 { qhide }
    if (!kv) return J({ list: [] }); let list = JSON.parse(await kv.get("mm:hide") || "[]");
    if (url.searchParams.get("op") === "q") { const st = await mmQStats(env, Math.min(35, +url.searchParams.get("days") || 14)), rows = Object.entries(st).map(([w, [n, z]]) => ({ w, n, z }));
      return J({ top: rows.sort((a, b) => b.n - a.n).slice(0, 60), miss: rows.filter((r) => r.z > 0).sort((a, b) => b.z - a.z).slice(0, 60), hide: JSON.parse(await kv.get("mm:qhide") || "[]") }); }
    if (req.method === "PUT") { const b = await req.json().catch(() => ({})), uid = String(b.uid || "").replace(/[^a-z0-9-]/gi, "").slice(0, 44);
      if (b.qhide !== undefined) { const w = String(b.qhide).toLowerCase().slice(0, 40); let h = JSON.parse(await kv.get("mm:qhide") || "[]").filter((x) => x !== w); if (b.on !== false) h.push(w); await kv.put("mm:qhide", JSON.stringify(h.slice(-300))); return J({ ok: true }); }
      if (uid) { list = list.filter((x) => x !== uid); if (b.hide !== false) list.push(uid); await kv.put("mm:hide", JSON.stringify(list.slice(-2000))); } }
    return J({ list });
  }
  if (p === "/api/admin/brands") { // 브랜드 목록 (온등 · 아득 + 새 브랜드) — 원가표 · 보관함이 함께 쓴다
    if (!kv) return J({ list: BRAND_DEF });
    if (req.method === "PUT") { const b = await req.json().catch(() => ({}));
      const list = (Array.isArray(b.list) ? b.list : []).map((x) => ({ id: String(x.id || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 20), name: String(x.name || "").trim().slice(0, 30) })).filter((x) => /^[a-z][a-z0-9-]{1,19}$/.test(x.id) && x.name).slice(0, 30);
      await kv.put("admin:brands", JSON.stringify(list.length ? list : BRAND_DEF)); }
    return J({ list: await brandList(env) });
  }
  if (p === "/api/admin/jlc" && req.method === "POST") { // JLC 연결 확인 (관리자만): { path, body } 를 서명해 보내고 답을 그대로 보여 준다
    const b = await req.json().catch(() => ({}));
    const ready = !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY);
    if (!b.path) return J({ configured: ready, base: jlcBase(env) });
    if (!ready) return J({ configured: false, error: "Cloudflare 에 JLC_APP_ID · JLC_ACCESS_KEY · JLC_SECRET_KEY 가 없습니다." });
    if (!/^\/[\w\/.?=&-]{1,200}$/.test(b.path)) return J({ error: "주소 형식이 맞지 않습니다." });
    try { return J(await jlc(env, b.path, b.body ?? {}, b.method === "GET" ? "GET" : "POST")); } catch (e) { return J({ error: String(e && e.message || e) }); }
  }
  if (p === "/api/admin/tosskey") return J({ keys: await tossKeyCheck(env) }); // 토스 시크릿 키 확인 (사장님만)
  if (p === "/api/admin/jlcorder") return jlcOrderApi(req, env, store(env));
  if (p === "/api/admin/vendors") return venAdmin(req, env); // 출력소 입점 목록 · 멈추기 · 알림톡 코드 [ven]
  if (p === "/api/admin/rfq" && req.method === "POST") { // 문의를 입점 출력소들에 견적 요청으로 보내기 (손님 동의를 받은 문의만)
    const b = await req.json().catch(() => ({})), id = String(b.lead || ""), K = store(env), L = /^[\w-]{6,40}$/.test(id) && (await K.get("lead:" + id, "json"));
    if (!L) return J({ error: "문의를 찾지 못했습니다." });
    if (L.rfq && L.rfq.id) return J({ error: "이미 보낸 문의입니다.", url: `/rfq/${L.rfq.id}-${L.rfq.tk}` });
    const text = String(b.text || "").trim().slice(0, 300); if (!text) return J({ error: "출력소에 보여 줄 요청 내용을 적어 주세요." });
    if (/01\d[\s-]?\d{3,4}[\s-]?\d{4}|@/.test(text)) return J({ error: "요청 내용에 연락처 · 이메일을 넣지 마세요 (손님이 고른 출력소에만 전달됩니다)." });
    const R = await rfqOpen(env, K, id, L, [{ item: text, qty: Math.max(0, Math.round(+b.qty || 0)) }], String(b.msg || "").slice(0, 1000));
    await K.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL });
    if (L.phone) await shopSms(env, L.phone, `[유어팀] 요청하신 3D 출력을 입점 출력소들에도 보냈어요. 견적이 오면 알려 드려요. 비교하기: ur-team.com/rfq/${R.id}-${R.tk}`, "출력소 견적 요청").catch(() => {});
    return J({ ok: true, url: `/rfq/${R.id}-${R.tk}`, sent: L.rfq.sent || 0 });
  }
  if (p === "/api/admin/ai3d") { // 사진 · 글 → 3D: 켜기 · 횟수 · 엔진 (사장님 계정만)
    if (!owner) return new Response('{"error":"owner"}', { status: 403, headers: { "content-type": "application/json" } });
    return ai3dAdmin(req, env);
  }
  if (p === "/api/admin/mailleads") return mailLeadAdmin(req, env); // 메일 문의 자동 등록: 연결 상태 · 연결 허용 · 끊기 (사장님 계정만) [mail]
  if (p === "/api/admin/leadkakao") { // 3D 문의 접수 알림톡: GET 상태 · PUT {code, on} · POST {phone} 시험 발송 (사장님 계정만)
    if (!owner) return new Response('{"error":"owner"}', { status: 403, headers: { "content-type": "application/json" } });
    if (!kv) return J({ kv: false });
    const c = (await kv.get("lead:kakao", "json").catch(() => null)) || {};
    if (req.method === "PUT") { const b = await req.json().catch(() => ({})), n = { code: String(b.code || "").replace(/[^\w-]/g, "").slice(0, 30), on: !!b.on };
      if (n.on && !n.code) return J({ error: "code" }); await kv.put("lead:kakao", JSON.stringify(n)); return J({ ok: true, ...n, keys: sensKakaoOn(env) }); }
    if (req.method === "POST") { const b = await req.json().catch(() => ({}));
      const L = { name: "홍길동", phone: String(b.phone || ""), no: "1216-0042", at: Date.now(), message: "만들 물건: 브래킷 부품\n수량: 2개\n필요한 날짜: 다음 주 금요일" };
      return J(await leadKakao(env, kv, L, true)); }
    return J({ ...c, keys: sensKakaoOn(env), tpl: LEAD_TPL });
  }
  if (p === "/api/admin/alert") { // 휴대폰 알림 설정 상태 · 시험 발송 (사장님 계정만)
    if (!owner) return new Response('{"error":"owner"}', { status: 403, headers: { "content-type": "application/json" } });
    const c = alertCfg(env);
    if (req.method === "POST" && url.searchParams.get("brief")) { const r = await briefAlert(env, Date.now(), true); return J({ ...c, sent: Array.isArray(r) ? r.length : 0, ok: Array.isArray(r) && r.some(Boolean) }); }
    if (req.method === "POST") { const r = await ownerAlert(env, "알림 시험 발송입니다. 이 메시지가 보이면 설정이 끝났습니다. 아래를 누르면 관리자의 알림 설정이 열립니다.", "set/alert"); return J({ ...c, sent: r.length, ok: r.every(Boolean) }); }
    return J(c);
  }
  if (p === "/api/admin/me") return J({ id: who, owner, perms, all: PERMS, toolPass: await ownerPass(req, env) });
  if (p === "/api/admin/tool-pass" && req.method === "POST") { // 이 기기 3D 도구 무제한 켜기 · 끄기 (모든 관리자 계정)
    const on = (await req.json().catch(() => ({}))).on !== false;
    return new Response(JSON.stringify({ ok: true, on }), { headers: { "content-type": "application/json", "cache-control": "no-store", "set-cookie": await ownerPassCookie(env, url, on, owner ? "" : who) } });
  }
  // ── 모델 보관함: 온등 · 아득 원본 모델 파일 (사장님 계정만 — 위에서 막음) ─────────────
  if (p === "/api/admin/vault") {
    if (!kv) return J({ kv: false, rows: [] });
    if (req.method === "POST") { const r = await vaultPut(env, kv, await req.formData().catch(() => null), who); for (const x of (r.rows || []).slice(0, 3)) await costAuto(env, 1, Date.now(), x.id).catch(() => {}); return J(r); }
    if (req.method === "DELETE") { const id = url.searchParams.get("id") || ""; if (/^[\w-]{6,60}$/.test(id)) { await kv.delete("vault:" + id); await vfDel(env, kv, "vaultf:" + id); await kv.delete("ca:" + id); const a = await kv.get("prod:auto-" + id, "json"); if (a && !a.price) await kv.delete("prod:auto-" + id); } }
    return J({ kv: true, rows: await vaultList(kv), ingest: !!String(env.VAULT_KEY || "").trim() });
  }
  // ── 브랜드 제품 원가표 (온등 · 아득, 사장님 계정만): 자체 출력 · 외주(JLC) · 부품 · 포장 줄을 더해 개당 원가 ──
  if (p === "/api/admin/products") {
    if (!kv) return J({ kv: false, rows: [] });
    let saved = "";
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({})), id = saved = /^[\w-]{6,40}$/.test(b.id || "") ? b.id : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "") + "-" + rid(6);
      const num = (v, max = 1e9) => Math.max(0, Math.min(max, Math.round((+v || 0) * 100) / 100));
      const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 40).map((l) => ({ kind: ["print", "jlc", "item"].includes(l.kind) ? l.kind : "item", name: String(l.name || "").slice(0, 80), a: num(l.a), b: num(l.b), qty: num(l.qty || 1, 1e5) || 1, nd: l.nd ? 1 : 0, src: String(l.src || "").slice(0, 120) }));
      await kv.put("prod:" + id, JSON.stringify(prodClean(b, lines)));
    }
    if (req.method === "DELETE") { const id = url.searchParams.get("id") || ""; if (/^[\w-]{6,40}$/.test(id)) await kv.delete("prod:" + id); }
    if (req.method === "GET") await costAuto(env, 4).catch(() => {}); // 자동 원가: 열 때마다 조금씩 진행
    const cfg = await quoteCfg(env), ca = {}; for (const r of await listJson(kv, "ca:", 300)) ca[r.id] = r;
    return J({ kv: true, saved, ca, rows: await listJson(kv, "prod:", 300), fx: (await fxRate(env, cfg)).rate * (1 + (cfg.fxPad || 0) / 100), customs: cfg.customs, ship: cfg.ship, brands: await brandList(env) });
  }
  // ── 모델 아카이브 목록 (사장님 계정만): 비공개 dino-kits 의 make_archive.py 가 만든 archive-data.json 을 통째로 보관 ──
  // 3D 파일은 구글 드라이브에 두고 여기엔 제품 정보 · 드라이브 주소 · 업체 주문 사양만. 공개 저장소에는 이 목록을 넣지 않는다.
  if (p === "/api/admin/archive") {
    if (!kv) return J({ kv: false });
    if (req.method === "PUT") return archiveSave(kv, await req.text(), who);
    const r = await kv.getWithMetadata("archive:data", "text");
    return new Response(`{"kv":true,"auto":${!!String(env.ARCHIVE_KEY || "").trim()},"meta":${JSON.stringify(r.metadata || null)},"data":${r.value || "null"}}`, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  // ── 쇼핑몰(shop.ur-team.com 등) 주문 · 상품: 쇼핑몰 서버가 /api/shop/ingest 로 보낸 것을 보고, 상태 · 송장을 바꾼다 ──
  // ── 쇼핑몰 주문 환불: 토스 결제 취소 → 주문 '환불' → 쇼핑몰이 상태를 가져가 손님 주문 내역에 반영 ──
  if (p === "/api/admin/shop/refund" && req.method === "POST") { // 관리자 환불 단추 — 실제 일은 [shop] 구역의 shopRefund
    if (!kv) return J({ error: "kv" });
    const b = await req.json().catch(() => ({})), id = String(b.id || "");
    const o = /^[\w-]{3,60}$/.test(id) && (await kv.get("shop:o:" + id, "json"));
    if (!o) return J({ error: "none", message: "주문을 찾지 못했습니다." });
    return J(await shopRefund(env, kv, id, o, +b.amount || 0, String(b.reason || "고객 요청 환불").slice(0, 200), { fee: +b.fee || 0 }));
  }
  if (p === "/api/admin/jlczip") return jlcZip(env, kv, url); // 판매판 JLC zip 한 번에 받기 (드라이브 조각 → 브라우저가 이어 붙임)
  if (p === "/api/admin/shop") return shopAdmin(req, env, kv, url); // 쇼핑몰 탭 — 아래 [shop] 구역
  if (p === "/api/admin/shop/partners") return partnerAdmin(req, env, kv); // 입점 브랜드 · 신청서 [shop-partner]
  if (p === "/api/admin/shop/settle") return partnerSettle(req, env, kv, url); // 입점 브랜드 월 정산 [shop-partner]
  if (p === "/api/admin/vault-file") {
    const id = url.searchParams.get("id") || ""; if (!kv || !/^[\w-]{6,60}$/.test(id)) return new Response("", { status: 404 });
    const r = await vfGet(env, kv, "vaultf:" + id); if (!r) return new Response("", { status: 404 });
    const name = (r.metadata && r.metadata.name) || "model";
    return new Response(r.body, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "no-store", "x-file-name": encodeURIComponent(name) } });
  }
  if (p === "/api/admin/users") { // 관리자 계정 목록 · 추가 · 삭제 (사장님 계정만)
    if (!owner) return new Response('{"error":"owner"}', { status: 403, headers: { "content-type": "application/json" } });
    if (!kv) return J({ kv: false, list: [] });
    let list = await adminUsers(env);
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({})), id = String(b.id || "").trim().toLowerCase(), pw = String(b.pw || ""), name = String(b.name || "").trim().slice(0, 30);
      if (!ADMIN_UID.test(id) || id === ADMIN_ID) return J({ error: "id" });
      if (list.some((u) => u.id === id)) return J({ error: "dup" });
      if (pw.length < 10 || pw.length > 200) return J({ error: "short" });
      if (list.length >= 10) return J({ error: "max" });
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      const pm = Array.isArray(b.perms) ? b.perms.filter((k) => k in PERMS) : DEFAULT_PERMS;
      list = [...list, { id, name, salt, verify: await sha(await derive(pw, salt)), at: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), perms: pm }];
      await kv.put("admin:users", JSON.stringify({ list }));
    } else if (req.method === "PUT") { // 권한 바꾸기
      const b = await req.json().catch(() => ({})), u = list.find((x) => x.id === String(b.id || ""));
      if (!u) return J({ error: "none" });
      u.perms = (Array.isArray(b.perms) ? b.perms : []).filter((k) => k in PERMS); u.custom = true; // 사장님이 직접 정한 권한 — 계정별 기본값보다 우선
      await kv.put("admin:users", JSON.stringify({ list }));
    } else if (req.method === "DELETE") {
      const id = url.searchParams.get("id") || ""; list = list.filter((u) => u.id !== id);
      await kv.put("admin:users", JSON.stringify({ list }));
    }
    return J({ kv: true, owner: ADMIN_ID, all: PERMS, list: list.map((u) => ({ id: u.id, name: u.name || "", at: u.at || "", perms: permsOf(u) })) });
  }
  if (p === "/api/admin/look") { // 점검용 열쇠: GET 상태 · POST 만들기(열쇠는 이때 한 번만 보인다, 예전 열쇠는 못 쓴다) · DELETE 끄기 (사장님만)
    if (!kv) return J({ kv: false });
    let key; if (req.method === "POST") { key = "utlook_" + hex(crypto.getRandomValues(new Uint8Array(24))); await kv.put("admin:look", JSON.stringify({ h: await lookSig(env, key), exp: Date.now() + LOOK_DAYS * 86400e3 }), { expirationTtl: LOOK_DAYS * 86400 }); await kv.delete("admin:look:seen"); return J({ kv: true, key, exp: Date.now() + LOOK_DAYS * 86400e3, seen: 0 }); }
    if (req.method === "DELETE") { await kv.delete("admin:look"); return J({ kv: true, exp: 0, seen: 0 }); }
    const c = (await kv.get("admin:look", "json").catch(() => null)) || {}; return J({ kv: true, exp: c.exp > Date.now() ? c.exp : 0, seen: +((await kv.get("admin:look:seen")) || 0) });
  }
  if (p === "/api/admin/password" && req.method === "POST") {
    if (!kv) return new Response('{"error":"kv"}', { status: 400, headers: { "content-type": "application/json" } });
    const b = await req.json().catch(() => ({}));
    if (!owner) { // 추가 계정은 자기 비밀번호만 바꾼다
      const list = await adminUsers(env), u = list.find((x) => x.id === who);
      if (!u || !same(await sha(await derive(String(b.current || ""), u.salt)), u.verify)) return new Response('{"error":"current"}', { status: 400, headers: { "content-type": "application/json" } });
      const nx = String(b.next || ""); if (nx.length < 10 || nx.length > 200) return new Response('{"error":"short"}', { status: 400, headers: { "content-type": "application/json" } });
      u.salt = hex(crypto.getRandomValues(new Uint8Array(16))); u.verify = await sha(await derive(nx, u.salt));
      await kv.put("admin:users", JSON.stringify({ list })); return J({ ok: true });
    }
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
  h.delete("content-length"); h.set("cache-control", "private, no-cache"); // 화면 틀만(손님 자료 없음): 매번 로그인을 확인하고, 바뀐 게 없으면 304 로 다시 받지 않는다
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
async function jlc(env, path, body, method = "POST") {
  const ts = Math.floor(Date.now() / 1000), nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => NONCE_CH[b % 62]).join("");
  let payload, signed, headers = {};
  if (body && body.file instanceof Blob) {
    signed = JSON.stringify(body.meta || {});
    payload = new FormData(); payload.append("file", body.file, body.name || "model.stl"); if (body.meta) payload.append("meta", signed);
  } else if (method === "GET") { signed = ""; payload = undefined; headers["content-type"] = "application/json"; } // GET 은 몸통 없이 서명(머리글은 필요)
  else { signed = JSON.stringify(body || {}); payload = signed; headers["content-type"] = "application/json"; }
  const signature = await jlcSign(env.JLC_SECRET_KEY, method, path, ts, nonce, signed);
  headers.authorization = `JOP appid="${env.JLC_APP_ID}",accesskey="${env.JLC_ACCESS_KEY}",nonce="${nonce}",timestamp="${ts}",signature="${signature}"`;
  const r = await fetch(jlcBase(env) + path, { method, headers, body: payload });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text.slice(0, 2000); }
  return { status: r.status, trace: r.headers.get("j-trace-id"), data };
}


// ── 즉시 견적 (/api/quote/*) ─────────────────────────────────────
// 유어팀 장비(FDM · SLA)는 관리자가 정한 그램당 단가로 화면에서 계산하고,
// 장비에 없는 소재는 JLC(제휴 생산) 가격을 받아 (원가 + 배송) × (1 + 관부가세) × 환율 × 마진 으로 원화 견적을 만든다.
// 고객에게는 JLC 이름 · 달러 원가를 보내지 않는다. 마진은 1.5배 밑으로 내려가지 않는다.
const TDP = { upload: "/overseas/openapi/tdp/api/upload", result: "/overseas/openapi/tdp/api/file/result", price: "/overseas/openapi/tdp/api/calculate",
  orders: "/overseas/openapi/tdp/api/order/list", detail: "/overseas/openapi/tdp/api/order/detail", progress: "/overseas/openapi/tdp/api/order/process", create: "/overseas/openapi/tdp/api/order/create" };
// ── PCB · 스텐실 · 전자 부품 (2026-12-08 권한 승인) ─────────────────────
// 주소는 JLC Java SDK 를 분석한 공개 코드(i2cjak/jlcpcb_api) 기준. 응답 모양은 실제 답을 보고 pcbCalc · partsLookup 의 pick 만 고치면 된다.
// 주문 만들기(/pcb/create)는 실제 돈이 나가므로 여기서 만들지 않는다(사장님 허락 전).
const PCBAPI = { upload: "/overseas/openapi/pcb/uploadGerber", calc: "/overseas/openapi/pcb/calculate", stencil: "/overseas/openapi/pcb/getSteelPriceConfig",
  detail: "/overseas/openapi/pcb/order/detail", wip: "/overseas/openapi/pcb/wip/get", parts: "/overseas/openapi/component/getComponentDetailByCode" };
const numOr = (v, d, lo, hi) => { const n = +v; return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : d; };
// 손님 · 관리자 입력 → pcbParam (층수 · 가로 · 세로 mm · 수량 · 두께 mm). 그 밖의 값은 JLC 기본값을 쓴다
const pcbSpec = (b) => ({ layer: [1, 2, 4, 6].includes(+b.layer) ? +b.layer : 2, width: numOr(b.width, 100, 5, 600), length: numOr(b.length, 100, 5, 600),
  qty: Math.round(numOr(b.qty, 5, 1, 10000)), thickness: [0.6, 0.8, 1.0, 1.2, 1.6, 2.0].includes(+b.thickness) ? +b.thickness : 1.6 });
async function pcbUpload(env, file, name) {
  const r = await jlc(env, PCBAPI.upload, { file, name: name.slice(0, 80), meta: {} }), dd = dataOf(r), msg = r && r.data && r.data.message;
  const key = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileKey|fileStoreId|key|fileId|accessId/i) ?? (/^[\w-]{8,}$/.test(String(msg || "")) && !/success/i.test(msg) ? msg : null);
  return key && okOf(r) ? { ok: true, key: String(key) } : { ok: false, why: jlcWhy(r), raw: r && r.data };
}
// 가격 계산. extra = 관리자가 넣는 JSON(orderType · pcbParam 추가 값 · smtStencilParam · 배송지 등) — 값의 뜻이 확인되면 기본값으로 옮긴다
async function pcbCalc(env, o, extra) {
  const kv = store(env), ship = (kv && (await kv.get("jlc:ship", "json").catch(() => null))) || {};
  const { fileKey, layer, width, length, qty, thickness } = o, ex = extra && typeof extra === "object" ? extra : {};
  const body = { orderType: 1, fileKey, country: ship.country || "KR", postCode: ship.postcode || ship.postCode || undefined, city: ship.city || undefined, ...ex,
    pcbParam: { layer, width, length, qty, thickness, ...(ex.pcbParam || {}) } };
  const r = await jlc(env, PCBAPI.calc, body), d = dataOf(r);
  if (!okOf(r) || !d) return { ok: false, why: jlcWhy(r), raw: r && r.data, body };
  // 값 찾기: 합계 → 아니면 기판값 + 스텐실값. 배송은 가장 싼 것
  const usd = +(pick(d, /^(totalPrice|totalMoney|totalAmount|orderAmount|orderTotalPrice|goodsTotalPrice)$/i) ?? 0) || ((+(pick(d, /^(pcbPrice|pcbTotalPrice|pcbMoney|price)$/i) ?? 0)) + (+(pick(d, /^(steelPrice|stencilPrice|smtStencilPrice)$/i) ?? 0)));
  const sl = findList(d, /express|ship|freight|logistics/i), ships = (sl || []).map((x) => +(pick(x, /^(expressPrice|shippingPrice|freight|shipPrice|price|money|totalPrice)$/i) ?? NaN)).filter((n) => n >= 0);
  const shipUsd = ships.length ? Math.min(...ships) : +(pick(d, /^(expressPrice|shippingPrice|freight|shipFee|shippingFee)$/i) ?? NaN);
  const days = pick(d, /^(buildTime|achieveDate|deliveryDays|productionDays|leadTime)$/i);
  return { ok: true, usd: Math.round(usd * 100) / 100, ship: Number.isFinite(shipUsd) ? shipUsd : undefined, days: days != null ? String(days) : "", raw: d, body };
}
async function pcbAdmin(req, env) {
  if (!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY)) return { error: "keys", msg: "JLC 열쇠가 없습니다." };
  if ((req.headers.get("content-type") || "").includes("multipart")) { // 거버 zip 올리기
    const f = await req.formData().catch(() => null), file = f && f.get("file");
    if (!(file instanceof Blob) || !file.size) return { error: "file", msg: "파일을 찾지 못했습니다." };
    if (file.size > 20 * 1024 * 1024) return { error: "big", msg: "20MB 가 넘는 파일은 올릴 수 없습니다." };
    const up = await pcbUpload(env, file, String(file.name || "gerber.zip"));
    return up.ok ? { ok: true, key: up.key } : { error: "upload", ...up.why, raw: up.raw };
  }
  const b = await req.json().catch(() => ({}));
  if (b.op === "calc") {
    if (!b.fileKey) return { error: "file", msg: "먼저 거버 파일을 올려 주세요." };
    const q = await pcbCalc(env, { fileKey: String(b.fileKey), ...pcbSpec(b) }, b.extra);
    if (!q.ok) return { error: "jlc", ...(q.why || {}), raw: q.raw, sent: q.body };
    const cfg = await quoteCfg(env), { rate } = await fxRate(env, cfg);
    return { ok: true, usd: q.usd, ship: q.ship, days: q.days, rate, cost: q.usd > 0 ? Math.round(((q.usd + (q.ship ?? cfg.ship)) * (1 + cfg.customs / 100)) * rate) : 0,
      cust: q.usd > 0 ? custKrw(cfg, { usd: q.usd, ship: q.ship, tech: "PCB" }, rate) : 0, customs: cfg.customs, raw: q.raw, sent: q.body };
  }
  if (b.op === "stencil") { const r = await jlc(env, PCBAPI.stencil, null, "GET"); return okOf(r) ? { ok: true, raw: dataOf(r) } : { error: "jlc", ...jlcWhy(r) }; }
  if (b.op === "detail") { const r = await jlc(env, PCBAPI.detail, { batchNum: String(b.batchNum || "") }); return okOf(r) ? { ok: true, raw: dataOf(r) } : { error: "jlc", ...jlcWhy(r) }; }
  if (b.op === "wip") { const r = await jlc(env, PCBAPI.wip, { orderUUID: String(b.orderUUID || "") }); return okOf(r) ? { ok: true, raw: dataOf(r) } : { error: "jlc", ...jlcWhy(r) }; }
  return { error: "op" };
}
// LCSC 부품 번호(C1234 …) → 이름 · 재고 · 수량별 단가. qty 에 맞는 개당 값(usd)도 골라 준다
async function partsLookup(env, codes, qty) {
  if (!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY)) return { error: "keys", msg: "JLC 열쇠가 없습니다." };
  const list = [...new Set((Array.isArray(codes) ? codes : String(codes || "").split(/[\s,]+/)).map((c) => String(c).trim().toUpperCase()).filter((c) => /^C\d{1,10}$/.test(c)))].slice(0, 50);
  if (!list.length) return { error: "codes", msg: "C 로 시작하는 부품 번호(예: C25804)를 넣어 주세요." };
  const r = await jlc(env, PCBAPI.parts, { componentCodes: list }), d = dataOf(r);
  if (!okOf(r)) return { error: "jlc", ...jlcWhy(r) };
  const q = Math.max(1, Math.round(+qty || 1)), arr = Array.isArray(d) ? d : findList(d, /code/i) || [];
  const rows = arr.map((x) => {
    const tl = findList(x, /price/i) || [], tiers = tl.map((t) => ({ min: +(pick(t, /^(startNumber|startQty|minQty|min|qty|ladder|number)$/i) ?? 1) || 1, usd: +(pick(t, /^(productPrice|unitPrice|price|usdPrice)$/i) ?? NaN) })).filter((t) => t.usd >= 0).sort((a, b) => a.min - b.min);
    const one = tiers.filter((t) => t.min <= q).pop() || tiers[0], flat = +(pick(x, /^(price|unitPrice|productPrice)$/i) ?? NaN);
    return { code: String(pick(x, /^(componentCode|lcscPart|lcscCode|productCode|code)$/i) ?? ""), name: String(pick(x, /^(componentName|productName|describe|description|name)$/i) ?? ""),
      model: String(pick(x, /^(componentModel|componentModelEn|mpn|manufacturerPartNumber|model)$/i) ?? ""), brand: String(pick(x, /^(componentBrand|brandName|manufacturer|brand)$/i) ?? ""),
      stock: +(pick(x, /^(stockCount|stock|stockNumber|inventory|qty)$/i) ?? NaN), tiers, usd: one ? one.usd : (Number.isFinite(flat) ? flat : null) };
  });
  return { ok: true, qty: q, rows, raw: d };
}
const QDEF = { on: false, margin: 1.5, customs: 18, ship: 25, min: 10000, fx: 0, days: "10~18", jlcBase: 0, fxPad: 2, jlcLow: 50, mg: {}, own: false, pcb: false, from: true, auto: false, autoUp: 0, autoBase: 0, autoMax: 1000000 }; // auto: 견적 요청이 오면 공장 소재(FDM 빼고)는 견적서를 만들어 바로 보낸다 (2026-12-31 사용자). autoUp(%) · autoBase(원)를 더해 평소 견적보다 낮지 않게, autoMax(원, 부가세 별도)보다 크면 사람이 // from: 손님에게는 레진 시작 금액만 보이고 정확한 견적은 연락처를 받은 뒤 사람이 보낸다 (2026-12-30 사용자: "시작 금액만 보이기". 바로 결제 · 소재별 금액은 막음) // pcb: 손님 PCB 즉시 견적 (기본 꺼짐 — 관리자 카드로 실제 가격을 확인한 뒤 켠다) // own: 손님 견적에 유어팀 직접 출력 가격도 보이기 (2026-12-07 사용자: 끔 — 모든 견적을 JLC 가격으로)
// 소재별 마진: 방식(materialTechnicsName) → 묶음. 비워 두면 기본 마진. 모두 최소 1.5배(사용자 결정)
const MG_GROUP = [[/^(SLS|MJF)/i, "nylon"], [/^(SLM|BJ)/i, "metal"], [/^WJP/i, "color"], [/^SLA/i, "resin"], [/^FDM/i, "eng"], [/^PCB/i, "pcb"]];
const MG_KEYS = ["nylon", "metal", "color", "resin", "eng", "pcb"];
const mgOf = (cfg, tech) => { const g = (MG_GROUP.find(([re]) => re.test(String(tech || ""))) || [])[1], v = g && cfg.mg ? +cfg.mg[g] : 0; return v >= 1.5 ? v : cfg.margin; };
const custKrw = (cfg, jp, rate) => toKrw(jp.usd, jp.ship ?? cfg.ship, { ...cfg, customs: jp.dutyIn ? 0 : cfg.customs, margin: mgOf(cfg, jp.tech) }, rate);
async function quoteCfg(env) {
  const kv = store(env); let c = {};
  if (kv) { try { c = (await kv.get("admin:quote", "json")) || {}; } catch {} }
  const o = { ...QDEF, ...c }; o.margin = Math.max(1.5, +o.margin || 1.5); o.mg = o.mg && typeof o.mg === "object" ? o.mg : {}; o.fxPad = +o.fxPad || QDEF.fxPad; return o; // 환율 여유: 비워 두면 2% (카드 해외결제 수수료 몫)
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
const toKrw = (usd, shipUsd, cfg, fx) => Math.max(cfg.min, Math.ceil(((usd + shipUsd) * (1 + cfg.customs / 100) * fx * (1 + (cfg.fxPad || 0) / 100) * cfg.margin) / 100) * 100); // fxPad = 카드 해외결제 수수료 몫
// JLC 응답에서 값 찾기 (응답 모양이 확정되면 여기만 고친다)
// JLC 가 거절한 이유(코드 · 메시지 · 추적 번호). 502 로 돌려주면 Cloudflare 가 자기 오류 화면으로 덮어써서 424 로 보낸다
const jlcWhy = (r) => { const d = r && r.data, o = d && typeof d === "object" ? d : {}; return { http: r && r.status, trace: r && r.trace, code: o.code ?? o.errorCode ?? null, msg: String(o.message ?? o.msg ?? o.errorMessage ?? (typeof d === "string" ? d : "")).slice(0, 300) }; };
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
// 제작 방식(materialTechnicsName) → 손님에게 보일 이름 · 순서. 유어팀 장비로 하는 일반 FDM(PLA · ABS · ASA · TPU) · 일반 레진은 뺀다
const JLC_TECH = [[/^SLS/i, "SLS 나일론", 1], [/^MJF/i, "MJF 나일론", 2], [/^SLM/i, "금속 (SLM)", 3], [/^BJ/i, "금속 (바인더젯)", 4], [/^WJP/i, "풀컬러 레진", 5], [/^SLA/i, "SLA 레진", 6], [/^FDM/i, "FDM 플라스틱", 7]];
const JLC_SKIP = /^(PLA-|ABS$|ASA$|TPU|9600|Black Resin|Imagine Black|8228|LEDO|CBY|X Resin|JLC Black|Grey Resin|9000HE|JLC Temp|8001)/i; // 8001 = 투명 레진 → 유어팀 SLA 직접 출력(2026-12-07)
const JLC_COLOR = { white: "흰색", black: "검정", grey: "회색", gray: "회색", "natural gray": "회색", "grayish black": "진회색", "grayish white": "연회색", "stainless steel": "스테인리스", "silver gray": "은회색", natural: "기본색", transparent: "투명", translucent: "반투명", multicolor: "풀컬러", brown: "갈색", "faint yellow": "연노랑", green: "초록", red: "빨강", blue: "파랑", yellow: "노랑", orange: "주황", pink: "분홍", purple: "보라", random: "색 무작위", "natural white": "자연 흰색", violet: "보라", beige: "베이지", ivory: "아이보리", gold: "금색", silver: "은색", khaki: "카키", cyan: "하늘색", "sky blue": "하늘색", navy: "남색", skin: "살구색", wood: "나무색", bronze: "청동색", copper: "구리색", teal: "청록" };
// 표에 없는 색 이름: "Light Green" → "연초록", "Dark Blue" → "진파랑" (손님 화면에 영어 색 이름이 그대로 나가지 않게)
const jlcColorKo = (cn) => { const k = String(cn || "").trim().toLowerCase(); if (JLC_COLOR[k]) return JLC_COLOR[k];
  const m = k.match(/^(light|pale|dark|deep)\s+(.+)$/); if (m && JLC_COLOR[m[2]]) { const b = JLC_COLOR[m[2]]; return /^[연진]/.test(b) ? b : (/light|pale/.test(m[1]) ? "연" : "진") + b; } return cn; };
// 손님에게 보이는 소재 이름: 공장 상품명(공장 이름 · 고유 제품 번호)이 드러나지 않게 일반 이름으로 (사용자: 제휴 공장 이름을 드러내지 않는다)
const PUB_MAT = [[/316L|stainless/i, "스테인리스 316L"], [/Ti6Al4V|titanium|\bTC4\b/i, "티타늄"], [/AlSi10Mg|alumin/i, "알루미늄"], [/18Ni300|maraging|mold steel|die steel/i, "공구강"],
  [/-CF\b|carbon/i, "탄소섬유 강화 플라스틱"], [/PA ?12.*(GF|glass)|glass.*PA ?12/i, "유리섬유 나일론 PA12"], [/PA ?12/i, "나일론 PA12"], [/PA ?11/i, "나일론 PA11"], [/TPU|TPE/i, "TPU (말랑한 소재)"], [/PA ?6|nylon/i, "나일론"],
  [/PETG/i, "PETG"], [/PLA/i, "PLA"], [/\bABS\b/i, "ABS"], [/\bASA\b/i, "ASA"], [/\bPC\b|polycarbonate/i, "PC (폴리카보네이트)"], [/\bPP\b|polypropylene/i, "PP"],
  [/8001|transparent|clear|translucent/i, "투명 레진"], [/high ?temp|9000HE|temp/i, "내열 레진"], [/tough|ABS-like|8228|LEDO/i, "고강도 레진"], [/black/i, "검정 레진"], [/grey|gray/i, "회색 레진"]];
function pubMatName(name, tech) {
  const hit = PUB_MAT.find(([re]) => re.test(name));
  if (hit) return hit[1];
  if (/^WJP/i.test(tech)) return "풀컬러 레진";
  if (/^SLA/i.test(tech)) return "레진";
  if (/^(SLM|BJ)/i.test(tech)) return "금속";
  if (/^(SLS|MJF)/i.test(tech)) return "나일론";
  return "엔지니어링 플라스틱";
}
function normOptions(raw, all) { // all = 유어팀 직접 출력을 안 보일 때: 일반 FDM · 레진 · 투명 레진도 JLC 에서
  const dd = dataOf(raw) || {};
  if (Array.isArray(dd.threeDimensionsMaterials)) { // 실제 응답 (2026-12-07 확인)
    const opts = [];
    for (const m of dd.threeDimensionsMaterials) {
      const name = String(m.materialName || ""), tech = JLC_TECH.find(([re]) => re.test(String(m.materialTechnicsName || "")));
      if (!name || !tech || (!all && JLC_SKIP.test(name))) continue;
      if (m.enableFlag === false || m.unableReason) continue; // 지금 못 만드는 소재(생산량 초과 · 모델 크기 등)는 손님에게 보이지 않는다
      const c = (Array.isArray(m.materialColorList) ? m.materialColorList : [])[0] || {}, cn = String(c.materialColor || "");
      opts.push({ mat: String(m.materialAccessId), name: pubMatName(name, String(m.materialTechnicsName || "")), process: tech[1], rank: tech[2], color: String(c.materialColorAccessId || ""), colorName: jlcColorKo(cn), ok: true, reason: "" });
    }
    // 제작 방식마다 몇 개씩만 — 나일론만 줄줄이 나오지 않게 (금속 · 풀컬러 · 투명 레진까지 한 화면에)
    const CAP = all ? { 1: 2, 2: 2, 3: 2, 4: 1, 5: 1, 6: 4, 7: 5 } : { 1: 2, 2: 2, 3: 3, 4: 1, 5: 1, 6: 2, 7: 2 }, seen = {};
    const picked = opts.sort((a, b) => a.rank - b.rank).filter((o) => (seen[o.rank] = (seen[o.rank] || 0) + 1) <= (CAP[o.rank] || 2));
    const dup = {}; for (const o of picked) { const k = o.name + "|" + o.colorName; dup[k] = (dup[k] || 0) + 1; if (dup[k] > 1) o.name += ` (${String.fromCharCode(64 + dup[k])}형)`; } // 같은 일반 이름이 겹치면 B형 · C형
    return { done: dd.finishFlag !== false, failed: false, options: picked.map(({ rank, ...o }) => o) };
  }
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
// JLC 받는 곳: 한국은 세금 번호(taxVat)가 꼭 필요 — 회사로 받으므로 사업자등록번호(공개 정보). 바꾸려면 Pages 변수 JLC_TAX_ID
const jlcShipTo = (env) => ({ country: "KR", state: "Seoul", city: "Seoul", postcode: "06307", street: "14, Nambusunhwan-ro 359-gil, Gangnam-gu", companyName: "UrTeam",
  taxVat: String(env.JLC_TAX_ID || "4790902930").replace(/[^\w]/g, "") });
// ── JLC 3D 가격 한 번 계산: 소재 · 색 · 수량 → { usd 제작비(전체), ship 배송 + 수수료 + DDP 관세, dutyIn, del 납기, express } ──
const JLC_ODD_SHIP = /^CAUPS$/i;
// 공장 분석 결과(소재 목록)는 끝나면 바뀌지 않는다 → 같은 워커 안에서 10분 기억해, 소재마다 가격을 물을 때 분석을 다시 부르지 않는다(견적이 빨라짐)
const TDPR = new Map();
async function tdpResult(env, id) {
  const c = TDPR.get(id); if (c && Date.now() - c.at < 6e5) return c.r;
  const r = await jlc(env, TDP.result, { fileAccessId: id }), d = dataOf(r) || {};
  if (okOf(r) && d.finishFlag !== false && Array.isArray(d.threeDimensionsMaterials) && d.threeDimensionsMaterials.length) { if (TDPR.size > 300) TDPR.clear(); TDPR.set(id, { at: Date.now(), r }); }
  return r;
}
async function jlcPrice(env, id, matId, colorId, qty, fast = false) {
  const fr = await tdpResult(env, id), fd = dataOf(fr) || {};
  const mat = (fd.threeDimensionsMaterials || []).find((m) => String(m.materialAccessId) === String(matId || ""));
  if (!mat) return { ok: false, msg: "material" };
  const dels = (mat.materialDeliveryVOList || []).filter((x) => x.openFlag !== false);
  const norm = dels.find((x) => x.deliveryType === 2) || [...dels].sort((a, c) => (a.price || 0) - (c.price || 0))[0]; // 보통 납기(가장 싼 쪽)
  const quick = [...dels].filter((x) => +x.deliveryDate > 0 && norm && +x.deliveryDate < +norm.deliveryDate).sort((a, c) => a.deliveryDate - c.deliveryDate)[0]; // 빠른 제작(급행)
  if (fast && !quick) return { ok: false, msg: "fast" };
  const del = fast ? quick : norm;
  const color = String(colorId || "") || String(((mat.materialColorList || [])[0] || {}).materialColorAccessId || "");
  const body = { fileAccessId: id, fileName: String(fd.fileName || "model.stl"), itemName: String(fd.fileName || "model").slice(0, 80), itemCount: qty,
    materialAccessId: String(mat.materialAccessId), materialColorAccessId: color, materialDeliveryAccessId: String((del && del.materialDeliveryAccessId) || ""), modelAccessId: String(fd.modelAccessId || ""),
    shippingAddress: jlcShipTo(env) };
  const r = await jlc(env, TDP.price, body), d = dataOf(r) || {};
  if (!okOf(r)) return { ok: false, why: jlcWhy(r) };
  const usd = +d.tdpTotalMoney || +(pick(d, /^(totalPrice|totalAmount|price|amount|orderAmount)$/i) ?? 0) || 0;
  const ok = (d.expressDetailResults || []).filter((e) => e.support !== false && !e.prohibitFlag);
  const real = ok.filter((e) => e.expressDate && !JLC_ODD_SHIP.test(String(e.expressName || ""))), ex = real.length ? real : ok; // 날짜 없는 특수 배송(CAUPS 등 $2)은 실제로 고를 수 없어 원가가 싸게 잡힌다 → 뺀다
  const cost = (e) => (+e.shippingMoney || 0) + (+e.serviceChargeMoney || 0) + (e.taxIncluded ? +e.taxIncludedMoney || 0 : 0) + (+e.remoteAreaShippingFee || 0);
  const best = ex.sort((a, c) => cost(a) - cost(c))[0];
  if (!(usd > 0)) return { ok: false, why: jlcWhy(r) };
  return { ok: true, usd, ship: best ? cost(best) : null, dutyIn: !!(best && best.taxIncluded), tax: best && best.taxIncluded ? +best.taxIncludedMoney || 0 : 0, del, fastOk: !!quick, tech: String(mat.materialTechnicsName || ""), freight: best ? String(best.expressName || "") : "", trade: best ? +best.typeOfTrade || 1 : 1, express: best ? `${best.expressFullName || best.expressName || ""} ${best.expressDate || ""}`.trim() : "", weight: +d.tdpTotalWeight || 0, name: mat.materialName };
}
// 실제 원가(마진 없음) 원화로: 관리자 '원가 받기' · 자동 원가 계산 공용
async function jlcCostKrw(env, jp, qty) {
  const cfg = await quoteCfg(env), fx = await fxRate(env, cfg), rate = fx.rate * (1 + (cfg.fxPad || 0) / 100), ship = jp.ship ?? cfg.ship;
  const krw = Math.round((jp.usd + ship) * (jp.dutyIn ? 1 : 1 + cfg.customs / 100) * rate);
  return { qty, usd: jp.usd, ship, dutyIn: jp.dutyIn, express: jp.express, hours: jp.del ? +jp.del.deliveryDate || 0 : 0, weight: jp.weight, fx: rate, customs: cfg.customs, krw, perUnit: Math.round(krw / qty), name: jp.name };
}
// ── 브랜드 원가 자동 계산 (사람 손 없이) ──────────────────────────────────────────
// 모델 보관함 파일마다: JLC 에 올림 → 분석이 끝나면 소재 단가표 저장 → 방식별 가장 싼 소재로 CA_QTY 개 실제 원가(마진 없음)
// → 원가표에 '자동' 줄(prod:auto-<보관함 번호>)을 만들거나 고친다. 사람이 넣은 판매가 · 수수료 · 다른 줄은 그대로 둔다.
// 상태 KV ca:<보관함 번호>. 7일마다 다시 계산(환율 · JLC 가격 변동). 정기 작업 · 보관함 저장 · 원가표 열기 때 조금씩 진행한다.
const CA_QTY = 10, CA_AGE = 7 * 864e5, CA_TECH = { SLA: "레진", SLS: "나일론", MJF: "나일론", SLM: "금속", WJP: "풀컬러", BJ: "풀컬러", FDM: "FDM" };
const jlcKeys = (env) => !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY);
// zip 안의 모델 하나 꺼내기 (온등 원본은 …_obj.zip): 가장 큰 STL · OBJ · 3MF · STEP (전구 뚜껑 cap 파일 · __MACOSX 제외)
async function unzipModel(buf) {
  const best = zipModels(buf).filter((x) => !/(^|[\/_-])cap[_.-]/i.test(x.path)).sort((a, b) => b.size - a.size)[0];
  if (!best || best.size > 30 * 1024 * 1024) return best ? { big: true, name: best.name } : null;
  return { name: best.name, buf: await zipTake(buf, best) };
}
// zip 안의 모델 목록 [{ name, path, size, … }] · 하나 꺼내기. 한글 파일 이름은 UTF-8 표시가 없으면 윈도우 한글(euc-kr)로도 읽어 본다
function zipModels(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf), out = []; let e = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) return out;
  const n = dv.getUint16(e + 10, true); let o = dv.getUint32(e + 16, true);
  for (let k = 0; k < n && o + 46 <= u.length; k++) {
    if (dv.getUint32(o, true) !== 0x02014b50) break;
    const method = dv.getUint16(o + 10, true), csize = dv.getUint32(o + 20, true), size = dv.getUint32(o + 24, true), fl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    const nb = u.subarray(o + 46, o + 46 + fl); let path; try { path = new TextDecoder("utf-8", { fatal: true }).decode(nb); } catch { path = new TextDecoder("euc-kr").decode(nb); } o += 46 + fl + xl + cl;
    if (!/\.(stl|obj|3mf|step|stp)$/i.test(path) || /(^|\/)(__MACOSX\/|\._)/i.test(path) || (method !== 0 && method !== 8)) continue;
    out.push({ name: path.split("/").pop(), path, method, csize, size, lo });
  }
  return out;
}
async function zipTake(buf, x) {
  const dv = new DataView(buf), start = x.lo + 30 + dv.getUint16(x.lo + 26, true) + dv.getUint16(x.lo + 28, true), raw = new Uint8Array(buf).slice(start, start + x.csize);
  return x.method === 0 ? raw.buffer : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
}
// ── 문의에 온 3D 파일로 견적서 채우기 ──────────────────────────────────
// 2026-12-30 사용자: 자동 금액은 JLC 에 맡기는 것(레진 · 나일론 · 금속 · 풀컬러)만. FDM 은 출력해 주시는 분께 사람이 물어본다 → 여기서는 FDM 가격을 내지 않는다.
// 손님 파일은 관리자가 '금액 받기'를 눌렀을 때만 JLC 에 올라간다(문의를 열기만 해서는 올라가지 않음). 올린 번호는 KV leadjlc:<문의> 에 20일 기억한다.
const LQ_KIND = { resin: /^SLA/i, nylon: /^(SLS|MJF)/i, metal: /^(SLM|BJ)/i, color: /^WJP/i };
async function leadModel(env, kv, id, n, e) { // 파일 하나 → { name, buf }. e 가 있으면 zip 안의 그 차례 모델
  const r = await vfBuf(env, kv, "leadfile:" + id + (n > 1 ? "-" + n : "")); if (!r || !r.value) return null;
  const name = String((r.metadata && r.metadata.name) || "model.stl"); if (!(e >= 0)) return { name, buf: r.value };
  if (!/\.zip$/i.test(name)) return null;
  const x = zipModels(r.value)[Math.round(e)]; return x ? (x.size > 30 * 1048576 ? { name: x.name, big: 1 } : { name: x.name, buf: await zipTake(r.value, x) }) : null;
}
async function leadQuote(env, kv, id, L, b) {
  const n = Math.max(1, Math.min(299, Math.round(+b.n || 1))), e = b.e === undefined || b.e === null || b.e === "" ? -1 : Math.max(0, Math.min(99, Math.round(+b.e))), key = (a, c) => a + (c >= 0 ? "." + c : "");
  if (b.op === "zip") { const r = await vfBuf(env, kv, "leadfile:" + id + (n > 1 ? "-" + n : "")); if (!r || !r.value) return { error: "file" }; return { ok: true, files: zipModels(r.value).slice(0, 20).map((x) => ({ name: x.name.slice(0, 120), size: x.size })) }; }
  if (!jlcKeys(env)) return { error: "keys" };
  const mk = "leadjlc:" + id, J0 = (await kv.get(mk, "json").catch(() => null)) || {};
  if (b.op === "up") { // 파일을 JLC 에 올리고, 만들 수 있는 소재를 돌려준다 (분석이 끝날 때까지 done:false)
    const k = key(n, e); let fid = J0[k] && Date.now() - J0[k].at < 20 * 864e5 ? J0[k].f : "";
    if (!fid) {
      const m = await leadModel(env, kv, id, n, e).catch(() => null); if (!m) return { error: "file" }; if (m.big || m.buf.byteLength > 30 * 1048576) return { error: "big" };
      if (!/\.(stl|obj|3mf|step|stp)$/i.test(m.name)) return { error: "ext" };
      let r = null; for (const w of [0, 1500, 3500]) { if (w) await new Promise((ok) => setTimeout(ok, w)); // 잠깐 거절하면 쉬고 다시 (손님 즉시 견적과 같음)
        r = await jlc(env, TDP.upload, { file: new Blob([m.buf]), name: "model" + (m.name.match(/\.[a-z0-9]+$/i) || [".stl"])[0].toLowerCase(), meta: {} }).catch(() => null); // 손님이 지은 파일 이름은 보내지 않는다
        const dd = dataOf(r), msg = r && r.data && r.data.message; fid = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : "");
        if (fid || (r && (r.status === 401 || r.status === 403))) break; }
      if (!fid) return { error: "upload" };
      const now = (await kv.get(mk, "json").catch(() => null)) || {}; now[k] = { f: String(fid), at: Date.now() }; await kv.put(mk, JSON.stringify(now), { expirationTtl: 30 * 86400 });
    }
    const r = await tdpResult(env, String(fid)), d = dataOf(r) || {}; if (!okOf(r)) return { error: "jlc" };
    if (d.finishFlag === false || !Array.isArray(d.threeDimensionsMaterials) || !d.threeDimensionsMaterials.length) return { ok: true, done: false };
    const mats = []; for (const m of d.threeDimensionsMaterials) { const kind = Object.keys(LQ_KIND).find((q) => LQ_KIND[q].test(String(m.materialTechnicsName || ""))); if (!kind || m.enableFlag === false || m.unableReason) continue;
      const dl = (m.materialDeliveryVOList || []).filter((x) => x.openFlag !== false), dv = dl.find((x) => x.deliveryType === 2) || dl[0] || {}, c = (m.materialColorList || [])[0] || {};
      mats.push({ kind, mat: String(m.materialAccessId), color: String(c.materialColorAccessId || ""), name: pubMatName(String(m.materialName || ""), String(m.materialTechnicsName || "")), cn: jlcColorKo(String(c.materialColor || "")), perG: +dv.price || 0, min: +dv.startPrice || 0 }); }
    const any = (m) => (m.cn === "색 무작위" ? 1 : 0); mats.sort((a, c) => any(a) - any(c) || (a.min + a.perG * 20) - (c.min + c.perG * 20)); // 싼 것부터. 색을 고를 수 없는 소재는 맨 뒤
    const dup = {}; for (const m of mats) { const k = m.kind + m.name + "|" + m.cn; dup[k] = (dup[k] || 0) + 1; if (dup[k] > 1) m.name += ` (${String.fromCharCode(64 + dup[k])}형)`; } // 이름과 색이 같으면 B형 · C형 (손님 즉시 견적과 같음)
    return { ok: true, done: true, mats: mats.map(({ perG, min, ...m }) => m) };
  }
  if (b.op === "price") { // 여러 파일을 한 번에: 손님 즉시 견적과 같은 공식. 국제 배송비는 한 번만(가장 비싼 것) 넣는다
    const P = (Array.isArray(b.lines) ? b.lines : []).slice(0, 12).map((x) => ({ k: key(Math.round(+x.n || 1), x.e === undefined || x.e === null || x.e === "" ? -1 : Math.round(+x.e)), mat: String(x.mat || "").slice(0, 60), color: String(x.color || "").slice(0, 60), qty: Math.min(1000, Math.max(1, Math.round(+x.qty || 1))) }));
    if (!P.length) return { error: "lines" }; const cfg = await quoteCfg(env), fx = await fxRate(env, cfg);
    await Promise.all(P.map(async (x) => { x.jp = J0[x.k] ? await jlcPrice(env, J0[x.k].f, x.mat, x.color, x.qty).catch(() => ({ ok: false })) : { ok: false }; }));
    const good = P.filter((x) => x.jp.ok), raw = leadQuoteKrw(cfg, good, fx.rate), out = cfg.auto ? autoLevel(cfg, raw, good.map((x) => x.qty), 1.1) : raw, hrs = Math.max(0, ...good.map((x) => (x.jp.del && +x.jp.del.deliveryDate) || 0));
    return { ok: true, lines: P.map((x) => (x.jp.ok ? { k: x.k, unit: out[good.indexOf(x)], qty: x.qty } : { k: x.k, fail: 1 })), days: hrs ? `${Math.ceil(hrs / 24) + 5}~${Math.ceil(hrs / 24) + 10}` : cfg.days };
  }
  return { error: "op" };
}
function leadQuoteKrw(cfg, P, rate) { // → 줄마다 단가(원, 부가세 포함)
  if (!P.length) return []; const U = P.reduce((s, x) => s + x.jp.usd, 0), tax = P.map((x) => (x.jp.dutyIn ? x.jp.tax || 0 : 0)), base = Math.max(...P.map((x, i) => (x.jp.ship ?? cfg.ship) - tax[i]));
  const raw = P.map((x, i) => (x.jp.usd + base * (x.jp.usd / U) + tax[i]) * (x.jp.dutyIn ? 1 : 1 + cfg.customs / 100) * rate * (1 + (cfg.fxPad || 0) / 100) * mgOf(cfg, x.jp.tech)), up = Math.max(1, cfg.min / raw.reduce((s, v) => s + v, 0));
  return P.map((x, i) => { const st = x.qty >= 10 ? 10 : 100; return Math.ceil(raw[i] * up / x.qty / st - 1e-6) * st; });
}
// ── 견적 자동 보내기 (2026-12-31 사용자: "JLC로 하여금 내가 보통 내는 견적의 그 이상들로 해서 자동 견적 보내주는걸로") ──
// 손님이 견적을 부탁한 바로 그 모델만, 레진 · 나일론 · 금속 · 풀컬러만. FDM · 추천 · 큰 금액 · 고칠 곳이 있는 파일은 지금처럼 사람이 보낸다. 공장 주문은 만들지 않는다.
// 줄마다 단가를 평소 견적 수준으로 올린다: 합계 × (1 + autoUp%) + autoBase. vat = 1.1 이면 부가세 포함 값
function autoLevel(cfg, unit, qty, vat = 1) {
  const S = unit.reduce((s, u, i) => s + u * qty[i], 0); if (!(S > 0)) return unit;
  const k = (S * (1 + (+cfg.autoUp || 0) / 100) + (+cfg.autoBase || 0)) / S * vat;
  return unit.map((u, i) => { const st = qty[i] >= 10 ? 10 : 100; return Math.ceil(u * k / st - 1e-6) * st; });
}
const AQ_COLOR = { 흰색: /^(흰색|자연 흰색|기본색)$/, 검정: /^검정$/, 회색: /회색$/ };
function autoMats(d, kind, color) { // 고른 소재에 맞는 공장 소재 (싼 것부터 둘). 금속은 스테인리스 316L, 나일론은 섬유가 안 든 PA12 만
  const out = []; for (const m of d.threeDimensionsMaterials || []) {
    if (!LQ_KIND[kind].test(String(m.materialTechnicsName || "")) || m.enableFlag === false || m.unableReason) continue;
    const raw = String(m.materialName || ""), name = pubMatName(raw, String(m.materialTechnicsName || ""));
    if ((kind === "resin" && /투명|내열/.test(name)) || (kind === "nylon" && name !== "나일론 PA12") || (kind === "metal" && name !== "스테인리스 316L")) continue;
    const dl = (m.materialDeliveryVOList || []).filter((x) => x.openFlag !== false), dv = dl.find((x) => x.deliveryType === 2) || dl[0] || {}, want = (kind === "resin" || kind === "nylon") && AQ_COLOR[color];
    const cs = (m.materialColorList || []).map((x) => ({ id: String(x.materialColorAccessId || ""), n: jlcColorKo(String(x.materialColor || "")) })).filter((x) => x.n !== "색 무작위"), hit = cs.find((x) => !want || want.test(x.n)), c = hit || (kind === "nylon" && cs[0]); // 나일론은 색이 몇 가지뿐이라 없으면 있는 색으로 내고 견적서에 색을 적는다
    if (c) out.push({ mat: String(m.materialAccessId), color: c.id, cn: c.n, name, far: hit ? 0 : 1, full: `${name}${name.includes(c.n.replace(/^자연 /, "")) || kind === "color" || kind === "metal" ? "" : ` (${c.n})`}`, p: (+dv.startPrice || 0) + (+dv.price || 0) * 20 }); }
  const near = out.filter((x) => !x.far); return (near.length ? near : out).sort((a, b) => a.p - b.p).slice(0, 2);
}
const AQ_WHY = { mat: "맞는 소재나 색이 없음", price: "공장 금액을 못 받음", max: "금액이 큼", fix: "파일에 고칠 곳이 있음", file: "파일이 안 붙음" };
async function autoQuote(req, env) {
  const kv = store(env), cfg = await quoteCfg(env); if (!kv || !cfg.auto || !cfg.on || !jlcKeys(env)) return QJ({ off: 1 });
  const b = await req.json().catch(() => ({})), id = String(b.lead || ""), key = String(b.key || ""), now = Date.now(); if (!/^\d{14}-\w{6}$/.test(id) || key.length < 16) return QJ({ error: "lead" }, 400);
  let L = null; for (const w of [0, 1500, 3000]) { if (w) await new Promise((ok) => setTimeout(ok, w)); L = await kv.get("lead:" + id, "json").catch(() => null); if (L) break; }
  if (!L || L.aqk !== key || now - L.at > 30 * 6e4) return QJ({ error: "lead" }, 403);
  if (L.qdoc) return QJ({ error: "done" }); if (L.aqAt) return QJ({ error: "busy" }); // 한 문의에 한 번
  const P = (Array.isArray(b.lines) ? b.lines : []).map((x) => ({ fid: String((x && x.fid) || ""), kind: String((x && x.kind) || ""), color: String((x && x.color) || ""), name: String((x && x.name) || "모델").replace(/[<>\r\n]/g, " ").trim().slice(0, 60) || "모델", qty: Math.min(1000, Math.max(1, Math.round(+(x && x.qty) || 1))) }));
  if (!P.length || P.length > 5 || P.some((x) => !/^\d{6,}$/.test(x.fid) || !Object.hasOwn(LQ_KIND, x.kind) || (x.color && !AQ_COLOR[x.color] && x.kind !== "metal" && x.kind !== "color"))) return QJ({ person: 1 });
  const dk = "aq:day:" + new Date(now + 9 * 3600e3).toISOString().slice(0, 10), dn = parseInt(await kv.get(dk), 10) || 0; if (dn >= 40) return QJ({ person: 1 }); await kv.put(dk, String(dn + 1), { expirationTtl: 2 * 86400 }); // 하루 40통까지 (남의 주소로 마구 보내지 못하게. 메일에는 손님이 적은 글을 넣지 않는다)
  L.aqAt = now; const save =() => kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }), person = async (w) => { L.notes = `${L.notes ? L.notes + "\n" : ""}[자동 견적 안 보냄] ${AQ_WHY[w]}`; await save().catch(() => {}); return QJ({ person: 1 }); };
  if (b.fix) return person("fix"); if (!L.file) return person("file");
  const fx = await fxRate(env, cfg); let miss = "";
  await Promise.all(P.map(async (x) => { const r = await tdpResult(env, x.fid).catch(() => null), ms = r && okOf(r) ? autoMats(dataOf(r) || {}, x.kind, x.color) : []; if (!ms.length) { miss = miss || "mat"; return; }
    const g = (await Promise.all(ms.map(async (m) => { const jp = await jlcPrice(env, x.fid, m.mat, m.color, x.qty).catch(() => ({ ok: false })); return jp.ok ? { m, jp, krw: custKrw(cfg, jp, fx.rate) } : null; }))).filter(Boolean).sort((a, c) => a.krw - c.krw)[0];
    if (!g) { miss = miss || "price"; return; } x.jp = g.jp; x.m = g.m; }));
  if (miss) return person(miss);
  const unit = autoLevel(cfg, leadQuoteKrw(cfg, P, fx.rate), P.map((x) => x.qty)), sup = P.reduce((s, x, i) => s + unit[i] * x.qty, 0); if (sup > cfg.autoMax) return person("max");
  const hrs = Math.max(0, ...P.map((x) => (x.jp.del && +x.jp.del.deliveryDate) || 0)), days = hrs ? `${Math.ceil(hrs / 24) + 5}~${Math.ceil(hrs / 24) + 10}` : cfg.days, qid = rid(20), who = String(L.name || L.email || "").trim();
  const q = { no: new Date(now + 9 * 3600e3).toISOString().slice(2, 10).replace(/-/g, "") + "-" + rid(4).toUpperCase(), at: now, customer: L.name ? who : "고객", items: P.map((x, i) => ({ name: `${x.name} · ${x.m.full}`, qty: x.qty, price: unit[i] })), vatIncluded: false, validDays: 7, lead: id, auto: 1,
    memo: `보내 주신 파일 그대로 만드는 금액이며 배송비가 들어 있습니다.\n받으시기까지 결제 뒤 보통 ${days}일입니다.\n결제 뒤 담당자가 파일을 확인하고 만들기 시작합니다. 금액이 달라지거나 고칠 곳이 있으면 먼저 연락드리고, 원치 않으시면 전액 환불해 드립니다.\n도색, 후가공, 모델 수정은 들어 있지 않습니다. 필요하시면 말씀해 주세요.` };
  const total = qdocSum(q).total, url = "https://ur-team.com/q/" + qid; Object.assign(L, { qdoc: qid, quotedAt: now, amount: total, status: "quoted", aqs: 1, jlc: P.map((x) => ({ item: x.name, qty: x.qty, fid: x.fid, mat: x.m.mat, color: x.m.color, fast: false })) });
  await kv.put("qdoc:" + qid, JSON.stringify(q), { expirationTtl: LEAD_TTL }); await kv.put("qno:" + q.no, qid, { expirationTtl: LEAD_TTL }); await save();
  let via = ""; // 보내기: 이메일은 회사 Gmail, 휴대폰은 문자. 못 보내면 사장님 알림에 적고 화면의 견적서만 남는다
  if (L.email) { const body = `안녕하세요, 유어팀입니다.\n견적을 부탁해 주셔서 감사합니다. 보내 주신 모델의 견적서를 보내 드립니다.\n\n${P.map((x, i) => `- ${P.length > 1 ? `모델 ${i + 1}, ` : ""}${x.m.full}, ${x.qty}개`).join("\n")}\n\n총액: ${won0(total)}원 (부가세, 배송비 포함)\n받으시기까지: 결제 뒤 보통 ${days}일\n견적서 유효 기간: 7일\n\n견적서 보기, 결제:\n${url}\n\n결제 뒤 담당자가 파일을 확인하고 만들기 시작합니다. 고칠 곳이 있으면 먼저 연락드립니다.\n소재나 수량을 바꾸고 싶거나 궁금한 점은 카카오톡 채팅으로 편하게 물어봐 주세요.\nhttps://pf.kakao.com/_AITdn/chat\n\n감사합니다.\n유어팀 드림\n카카오톡 채팅: https://pf.kakao.com/_AITdn/chat`;
    const r = await leadMailQueue(kv, id, L, { subject: "[유어팀] 3D프린팅 견적서를 보내 드립니다", body, later: 1 }, "자동 견적", now).then((x) => x.json()).catch(() => ({})); if (r.ok) via = "메일"; }
  else if (L.phone && (await shopSms(env, L.phone, `[유어팀] 부탁하신 3D프린팅 견적서입니다. 총 ${won0(total)}원 (부가세, 배송비 포함)\n견적서: ${url}\n궁금한 점은 카카오톡으로 물어봐 주세요: https://pf.kakao.com/_AITdn/chat`, "3D프린팅 견적서").catch(() => false))) { via = "문자"; L.replies = [...(L.replies || []), { at: now, t: `자동 견적서 ${won0(total)}원 ${url}`, by: "자동 견적" }].slice(-20); await save().catch(() => {}); }
  await ownerAlert(env, `💬 자동 견적 보냄 · ${who || L.phone || ""}\n${won0(total)}원 · ${P.length > 1 ? `모델 ${P.length}개` : q.items[0].name.slice(0, 60)}\n\n${via ? via + "로 보냄" : "화면에만 보임, 직접 보내 주세요"} · 번호 ${q.no}`, "inbox/" + id, 500).catch(() => {});
  return QJ({ ok: true, url: "/q/" + qid, total, days, via: via === "메일" ? "mail" : via ? "sms" : "" });
}
async function costAuto(env, budget = 12, now = Date.now(), only = "") {
  const kv = store(env); if (!kv || !jlcKeys(env)) return "off";
  let calls = 0; const out = { up: 0, done: 0, wait: 0, fail: 0, skip: { ext: 0, ok: 0, paused: 0, nofile: 0 }, n: 0, ond: 0, ex: [] }; // skip · ex: 정기 작업 기록에서 왜 건너뛰었는지 보이게 (파일 이름 · 열쇠 값은 넣지 않음)
  const VL = await vaultList(kv); out.n = VL.length; out.ond = VL.filter((v) => v.brand === "ondeung").length;
  for (const v of VL) {
    if (calls >= budget) break;
    if (only && v.id !== only) continue;
    if (!/\.(stl|step|stp|obj|3mf|igs|iges|zip)$/i.test(v.name || "")) { out.skip.ext++; const e = (String(v.name || "").match(/\.[A-Za-z0-9]{1,5}$/) || ["(없음)"])[0]; if (!out.ex.includes(e) && out.ex.length < 6) out.ex.push(e); continue; }
    const k = "ca:" + v.id, s = (await kv.get(k, "json")) || {};
    if (s.st === "ok" && now - (s.at || 0) < CA_AGE) { out.skip.ok++; continue; }
    if (s.st === "fail" && (s.tries || 0) >= 3 && now - (s.at || 0) < 30 * 864e5) { out.skip.paused++; continue; }
    if (s.st !== "up" || now - (s.upAt || 0) > 864e5) { // 올리기 (처음 · 다시 계산 · 하루 넘게 분석이 안 끝남)
      if (s.st === "up") { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, ...s, st: "fail", at: now, tries: (s.tries || 0) + 1, msg: "JLC 가 하루가 지나도 분석을 끝내지 못했습니다." })); out.fail++; continue; }
      if (/\.zip$/i.test(v.name || "") && +v.size > 36 * 1024 * 1024) { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, st: "fail", at: now, tries: 9, msg: "zip 이 36MB 가 넘어 서버에서 풀 수 없습니다. 안의 STL 을 따로 올려 주세요." })); out.fail++; continue; } // 서버 메모리(128MB)를 넘겨 정기 작업 전체가 죽지 않게
      const f = await vfBuf(env, kv, "vaultf:" + v.id); calls++;
      if (!f || !f.value) { out.skip.nofile++; await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, ...s, st: "fail", at: now, tries: (s.tries || 0) + 1, msg: "보관함에서 파일 내용을 읽지 못했습니다." })); continue; }
      let fb = f.value, fname = String(v.name);
      if (/\.zip$/i.test(fname)) { const z = await unzipModel(fb).catch(() => null); // zip 이면 안의 모델 하나만 올린다
        if (!z || z.big) { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, st: "fail", at: now, tries: 9, msg: z ? `zip 안의 ${z.name} 이 30MB 가 넘습니다.` : "zip 안에서 STL · OBJ · 3MF 모델을 찾지 못했습니다." })); out.fail++; continue; }
        fb = z.buf; fname = z.name; }
      if (fb.byteLength > 30 * 1024 * 1024) { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, st: "fail", at: now, tries: 9, msg: "30MB 가 넘어 JLC 에 올릴 수 없습니다." })); out.fail++; continue; }
      const r = await jlc(env, TDP.upload, { file: new Blob([fb]), name: fname.slice(0, 80), meta: {} }), dd = dataOf(r), msg = r && r.data && r.data.message;
      const id = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : null);
      if (!id) { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, ...s, st: "fail", at: now, tries: (s.tries || 0) + 1, msg: "올리기 실패: " + (jlcWhy(r).msg || "") })); out.fail++; continue; }
      await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, ...s, st: "up", fid: String(id), upAt: now, tries: s.tries || 0 })); out.up++; continue;
    }
    // 분석 결과 → 소재 단가표
    const r = await jlc(env, TDP.result, { fileAccessId: s.fid }), d = dataOf(r) || {}; calls++;
    if (!okOf(r)) { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, ...s, st: "fail", at: now, tries: (s.tries || 0) + 1, msg: "분석 실패: " + (jlcWhy(r).msg || "") })); out.fail++; continue; }
    if (d.finishFlag === false || !Array.isArray(d.threeDimensionsMaterials)) { out.wait++; continue; }
    const mats = d.threeDimensionsMaterials.map((m) => { const dl = (m.materialDeliveryVOList || []).filter((x) => x.openFlag !== false), dv = dl.find((x) => x.deliveryType === 2) || dl[0] || {};
      return { mat: String(m.materialAccessId), name: m.materialName, tech: m.materialTechnicsName || "", perG: +dv.price || 0, min: +dv.startPrice || 0, hours: +dv.deliveryDate || 0, density: +m.materialDensity || 0, ok: m.enableFlag !== false && !m.unableReason }; });
    const best = {}; // 방식(레진 · 나일론 · 금속 · 풀컬러)마다 그램당 가장 싼 소재 하나
    for (const m of mats) { const g = CA_TECH[m.tech]; if (!m.ok || !g || g === "FDM" || !(m.perG > 0)) continue; if (!best[g] || m.perG < best[g].perG) best[g] = m; }
    if (v.brand === "ondeung") { // 온등 갓은 설계대로 SLS PA12 흰색 — 있으면 그 소재로 나일론 값을 받는다
      const pa = mats.filter((m) => m.ok && m.perG > 0 && /^SLS/i.test(m.tech) && /PA ?12/i.test(m.name || "")).sort((a, b) => a.perG - b.perG)[0]; if (pa) best["나일론"] = pa; }
    const picks = [];
    for (const [g, m] of Object.entries(best)) {
      if (calls >= budget + 4) break;
      const jp = await jlcPrice(env, s.fid, m.mat, "", CA_QTY); calls += 2;
      if (jp.ok) picks.push({ group: g, mat: m.mat, tech: m.tech, ...(await jlcCostKrw(env, jp, CA_QTY)) });
    }
    if (!picks.length) { await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, ...s, st: "fail", at: now, tries: (s.tries || 0) + 1, msg: "이 모델로 만들 수 있는 소재의 가격을 받지 못했습니다.", mats })); out.fail++; continue; }
    picks.sort((a, b) => a.perUnit - b.perUnit);
    if (v.brand === "ondeung") { const i = picks.findIndex((x) => x.group === "나일론"); if (i > 0) picks.unshift(picks.splice(i, 1)[0]); } // 온등 원가 = 나일론(SLS) 줄
    const was = s.picks && s.picks[0] && s.picks[0].perUnit; // 지난번보다 10% 넘게 오르면 사장님 알림 (판매가 다시 볼 때)
    if (was && picks[0].perUnit > was * 1.1) await ownerLater(env, `원가 상승: ${String(v.name).slice(0, 40)} 개당 ${Math.round(was).toLocaleString("ko-KR")}원 → ${picks[0].perUnit.toLocaleString("ko-KR")}원 (+${Math.round((picks[0].perUnit / was - 1) * 100)}%, ${picks[0].name}) · 판매가를 확인해 주세요 · ur-team.com/admin/#vault`).catch(() => {});
    const size = [d.sizeX, d.sizeY, d.sizeZ].map((x) => Math.round((+x || 0) * 10) / 10);
    await kv.put(k, JSON.stringify({ name: v.name, brand: v.brand, st: "ok", at: now, fid: s.fid, qty: CA_QTY, size, picks, mats: mats.filter((m) => m.ok).sort((a, b) => a.perG - b.perG).slice(0, 40) }));
    await costAutoRow(kv, v, picks[0], now); out.done++;
  }
  return out;
}
// ── 소재 페이지 '예상 가격 예시' 자동 갱신 (매주): 30mm 정육면체 1개를 JLC 에 올려 나일론 · 금속의 손님 가격(마진 · 배송 · 관부가세 포함)을 받는다 ──
// 투명 레진은 유어팀 직접 출력이라 관리자 그램당 단가로 같은 정육면체를 계산. 결과 KV p3:from → GET /api/p3/from → 페이지의 [data-from] 칸.
const FROM_MM = 30, FROM_AGE = 7 * 864e5, FROM_TECH = { nylon: /^(SLS|MJF)/i, metal: /^SLM/i };
function cubeStl(a) { // 정육면체 바이너리 STL (삼각형 12개)
  const v = [[0,0,0],[a,0,0],[a,a,0],[0,a,0],[0,0,a],[a,0,a],[a,a,a],[0,a,a]], f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  const buf = new ArrayBuffer(84 + f.length * 50), dv = new DataView(buf); dv.setUint32(80, f.length, true);
  f.forEach((t, i) => { let o = 84 + i * 50 + 12; for (const k of t) for (const c of v[k]) { dv.setFloat32(o, c, true); o += 4; } });
  return buf;
}
async function p3FromAuto(env, now = Date.now()) {
  const kv = store(env); if (!kv || !jlcKeys(env)) return "off";
  const s = (await kv.get("p3:from", "json")) || {};
  if (s.st === "ok" && now - (s.at || 0) < FROM_AGE) return "fresh";
  if (s.st !== "up" || now - (s.upAt || 0) > 864e5) {
    const r = await jlc(env, TDP.upload, { file: new Blob([cubeStl(FROM_MM)]), name: `cube-${FROM_MM}mm.stl`, meta: {} }), dd = dataOf(r), msg = r && r.data && r.data.message;
    const id = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : null);
    if (!id) return { error: "upload " + (jlcWhy(r).msg || "") };
    await kv.put("p3:from", JSON.stringify({ ...s, st: "up", fid: String(id), upAt: now })); return "up";
  }
  const r = await jlc(env, TDP.result, { fileAccessId: s.fid }), d = dataOf(r) || {};
  if (!okOf(r)) return { error: "result " + (jlcWhy(r).msg || "") };
  if (d.finishFlag === false || !Array.isArray(d.threeDimensionsMaterials)) return "wait";
  const cfg = await quoteCfg(env), fx = await fxRate(env, cfg), out = { st: "ok", at: now, fid: s.fid, mm: FROM_MM };
  for (const [g, re] of Object.entries(FROM_TECH)) {
    const ms = d.threeDimensionsMaterials.filter((m) => re.test(String(m.materialTechnicsName || "")) && m.enableFlag !== false && !m.unableReason && !JLC_SKIP.test(String(m.materialName || "")));
    let best = null;
    for (const m of ms.slice(0, 6)) { const jp = await jlcPrice(env, s.fid, m.materialAccessId, "", 1).catch(() => ({ ok: false })); if (!jp.ok) continue;
      const krw = custKrw(cfg, jp, fx.rate); if (!best || krw < best.krw) best = { krw, name: m.materialName }; }
    if (best) out[g] = best; else if (s[g]) out[g] = s[g];
  }
  await kv.put("p3:from", JSON.stringify(out)); return { nylon: out.nylon && out.nylon.krw, metal: out.metal && out.metal.krw };
}
// ── 견적 자동 점검 (2시간마다 shop-track): 손님 대신 30mm 정육면체를 공장에 올려 '가격이 실제로 나오는지 · 몇 초 걸리는지' 본다 ──
// 손님 화면은 공장 분석을 90초까지 기다린다. 실패하거나 60초를 넘기면 사장님 알림(6시간에 한 번). 결과는 KV qprobe 에 남는다.
async function quoteProbe(env, now = Date.now()) {
  const kv = store(env); if (!kv || !jlcKeys(env)) return "off";
  const t0 = Date.now(), res = { at: now, ok: false, sec: 0, why: "" };
  try {
    const r = await jlc(env, TDP.upload, { file: new Blob([cubeStl(30)]), name: "probe-30mm.stl", meta: {} }), dd = dataOf(r), msg = r && r.data && r.data.message;
    const id = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : null);
    if (!id) res.why = "공장 업로드 실패 " + (jlcWhy(r).msg || "");
    else {
      let d = null;
      while (Date.now() - t0 < 85e3) { const fr = await jlc(env, TDP.result, { fileAccessId: String(id) }), fd = dataOf(fr) || {};
        if (!okOf(fr)) { res.why = "공장 분석 오류 " + (jlcWhy(fr).msg || ""); break; }
        if (fd.finishFlag !== false && Array.isArray(fd.threeDimensionsMaterials) && fd.threeDimensionsMaterials.length) { d = fd; break; }
        await new Promise((ok) => setTimeout(ok, 3000)); }
      res.sec = Math.round((Date.now() - t0) / 1000);
      if (d) { const m = d.threeDimensionsMaterials.find((x) => x.enableFlag !== false && !x.unableReason);
        const jp = m ? await jlcPrice(env, String(id), m.materialAccessId, "", 1).catch(() => ({ ok: false })) : { ok: false };
        if (jp.ok) res.ok = true; else res.why = "가격 계산 실패"; }
      else if (!res.why) res.why = `공장 분석이 ${res.sec}초 안에 안 끝남`;
    }
  } catch (e) { res.why = "점검 오류 " + String(e && e.message || e).slice(0, 60); }
  res.sec = res.sec || Math.round((Date.now() - t0) / 1000);
  await kv.put("qprobe", JSON.stringify(res)).catch(() => {});
  const bad = !res.ok || res.sec > 60;
  if (bad && !(await kv.get("qprobe:alert"))) {
    await kv.put("qprobe:alert", "1", { expirationTtl: 6 * 3600 });
    await (res.ok ? ownerLater : ownerAlert)(env, res.ok ? `3D 즉시 견적이 느립니다: 공장 분석 ${res.sec}초 (손님 화면은 90초까지 기다림). 계속되면 손님이 가격을 못 볼 수 있어요.` : `🚨 3D 즉시 견적 점검 실패: ${res.why}. 지금 손님 화면에 가격이 안 나오고 '견적 요청'만 보일 수 있어요.`, "quote");
  }
  return res.ok ? `ok ${res.sec}s` : { error: res.why, sec: res.sec };
}
// ── 아득 색상 확인 (매일): 작은 정육면체 STL 을 새로 올려 JLC 가 지금 받는 소재 · 색(materialColorList)을 본다 ──
// 결과 KV shop:colorst { at, c: { 색키: { ok, why, usd } } } → 손님 화면 '일시 품절' · 주문 막기 · 관리자 'JLC 넣기 전 색 재확인'.
// 색이 빠지거나 돌아오면 사장님 알림. 값이 10% 넘게 바뀌면 알림만 하고 판매가는 절대 저절로 바꾸지 않는다.
const COLOR_AGE = 20 * 3600e3;
async function colorCheck(env, now = Date.now(), force = false) {
  const kv = store(env); if (!kv || !jlcKeys(env)) return "off";
  const s = (await kv.get("shop:colorst", "json")) || {};
  if (!force && s.at && now - s.at < COLOR_AGE) return "fresh";
  if (!s.fid || !s.upAt || now - s.upAt > COLOR_AGE) { // 1단계: 새 파일 올리기 (다음 정기 작업에서 결과를 읽는다)
    const r = await jlc(env, TDP.upload, { file: new Blob([cubeStl(20)]), name: `color-check-${kday(now)}.stl`, meta: {} }), dd = dataOf(r), msg = r && r.data && r.data.message;
    const id = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : null);
    if (!id) return { error: "upload " + (jlcWhy(r).msg || "") };
    await kv.put("shop:colorst", JSON.stringify({ ...s, fid: String(id), upAt: now })); return "up";
  }
  const r = await jlc(env, TDP.result, { fileAccessId: s.fid }), d = dataOf(r) || {};
  if (!okOf(r)) return { error: "result " + (jlcWhy(r).msg || "") };
  if (d.finishFlag === false || !Array.isArray(d.threeDimensionsMaterials)) return "wait";
  const c = {}, old = s.c || {}, gone = [], back = [], moved = [];
  for (const C of ADEUK_COLORS) {
    const [code, cname] = C.jlc, m = d.threeDimensionsMaterials.find((x) => x.materialCode === code);
    const col = m && (m.materialColorList || []).find((x) => String(x.materialColor || "").toLowerCase() === cname.toLowerCase());
    const why = !m ? "JLC 소재 목록에 없음" : m.enableFlag === false || m.unableReason ? String(m.unableReason || "JLC 에서 지금 안 됨").slice(0, 80) : !col ? `${cname} 색이 목록에 없음` : "";
    let usd = old[C.k] && old[C.k].usd;
    if (!why) { const jp = await jlcPrice(env, s.fid, m.materialAccessId, col.materialColorAccessId, 1).catch(() => ({ ok: false })); if (jp.ok) usd = Math.round(jp.usd * 100) / 100; }
    c[C.k] = { ok: !why, ...(why ? { why } : {}), ...(usd ? { usd } : {}) };
    if (old[C.k] && old[C.k].ok !== false && why) gone.push(`${C.n}(${why})`);
    if (old[C.k] && old[C.k].ok === false && !why) back.push(C.n);
    const was = old[C.k] && old[C.k].usd; if (was && usd && Math.abs(usd / was - 1) > 0.1) moved.push(`${C.n} $${was} → $${usd}`);
  }
  await kv.put("shop:colorst", JSON.stringify({ at: now, fid: s.fid, upAt: s.upAt, c }));
  await shopPub(kv).catch(() => {});
  const msg = [gone.length && `JLC 에서 지금 안 되는 색: ${gone.join(", ")} — 손님 화면에 '일시 품절'로 바꿨어요. 이 색 주문이 있으면 색 변경 또는 환불을 안내해 주세요.`,
    back.length && `다시 되는 색: ${back.join(", ")} — 손님 화면에서 다시 고를 수 있어요.`,
    moved.length && `JLC 색상별 값이 바뀌었어요(20mm 시험 조각 기준): ${moved.join(", ")} — 판매가는 그대로예요. 필요하면 관리자에서 바꿔 주세요.`].filter(Boolean);
  if (msg.length) await ownerLater(env, "아득 색상 확인 · " + msg.join(" / "), "shop/deco", 900).catch(() => {});
  return { ok: Object.values(c).filter((x) => x.ok).length, off: Object.values(c).filter((x) => !x.ok).length };
}
// JLC 선불 잔액이 기준($, 즉시 견적 설정 jlcLow · 기본 50) 아래로 내려가는 순간 한 번 알림 (매일 정기 작업)
async function jlcBalWatch(env) {
  const kv = store(env); if (!kv || !jlcKeys(env)) return "off";
  const b = await jlcBalance(env); if (!b.ok) return "error";
  const low = (await quoteCfg(env)).jlcLow || 50, last = +(await kv.get("jlc:balLast")) || 0;
  await kv.put("jlc:balLast", String(b.balance));
  if (last >= low && b.balance < low) { await ownerLater(env, `JLC 선불 잔액이 $${b.balance.toFixed(2)} 로 기준($${low}) 아래입니다. 충전이 필요하면 JLC 에서 충전해 주세요.`, "p3b").catch(() => {}); return "alert"; }
  return b.balance;
}
async function costAutoRow(kv, v, p, now) { // 원가표 '자동' 줄: 가장 싼 방식. 사람이 고친 판매가 · 다른 줄은 지킨다
  const key = "prod:auto-" + v.id, old = (await kv.get(key, "json")) || null;
  const line = { kind: "jlc", name: p.name, a: Math.round(p.usd / p.qty * 100) / 100, b: Math.round(p.ship / p.qty * 100) / 100, qty: 1, nd: p.dutyIn ? 1 : 0,
    src: `자동 · ${String(v.name).slice(0, 40)} · ${p.name} · ${p.qty}개 기준 · ${new Date(now + 9 * 3600e3).toISOString().slice(0, 10)}` };
  const keep = old ? (old.lines || []).filter((l) => !(l.kind === "jlc" && /^자동 · /.test(l.src || ""))) : [];
  const row = prodClean({ ...(old || {}), brand: (old && old.brand) || v.brand, name: (old && old.name) || String(v.name).replace(/\.[^.]+$/, ""), batch: (old && old.batch) || p.qty, model: v.id }, [line, ...keep]);
  if (!row.sku) { const m = String(v.name || "").match(/ondeung[_\s-]*(H)?(\d{1,3})(?!\d)/i) || String(v.name || "").match(/(?:^|[^A-Za-z0-9])([SH])(\d{2})(?![0-9])/); if (m) row.sku = "ONDEUNG-" + (m[1] ? m[1].toUpperCase() : "S") + String(+m[2]).padStart(2, "0"); }
  row.auto = 1; await kv.put(key, JSON.stringify(row));
}
// JLC 선불 잔액(JPay): { ok, balance, frozen, active } (달러)
async function jlcBalance(env) {
  if (!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY)) return { ok: false, error: "nokey" };
  try { const r = await jlc(env, "/overseas/openapi/jpay/customerJpayAccount/getAccountDetail", null, "GET"), d = dataOf(r) || {};
    if (!okOf(r) || d.accountBalance == null) return { ok: false, error: "jlc", ...jlcWhy(r) };
    return { ok: true, balance: +d.accountBalance || 0, frozen: +d.freezeAmount || 0, active: d.jpayAccountStatus === 1 };
  } catch { return { ok: false, error: "network" }; }
}
const QJ = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
// 레진 시작 금액: 이 모델을 만들 수 있는 SLA 레진(색 무작위 · 투명 · 내열 빼고) 가운데 가장 싼 값. 같은 모델 · 수량은 10분 기억
const STARTP = new Map();
async function startPrice(env, cfg, id, qty) {
  const k = id + "|" + qty, c = STARTP.get(k); if (c && Date.now() - c.at < 6e5) return c.v && { ...c.v, hit: 1 };
  const r = await tdpResult(env, id); if (!okOf(r)) return null;
  const os = normOptions(r, true).options.filter((o) => o.ok && /^SLA/.test(o.process) && !/투명|내열/.test(o.name) && !/무작위/.test(o.colorName)).slice(0, 4), fx = await fxRate(env, cfg);
  const ps = (await Promise.all(os.map(async (o) => { const jp = await jlcPrice(env, id, o.mat, o.color, qty).catch(() => ({ ok: false })); return jp.ok ? { krw: custKrw(cfg, jp, fx.rate), name: o.name, usd: jp.usd, ship: jp.ship ?? cfg.ship, fx: fx.rate, del: jp.del } : null; }))).filter(Boolean);
  if (!ps.length) return null; // 실패는 기억하지 않는다
  const { del, ...v } = ps.reduce((a, b) => (b.krw < a.krw ? b : a)); v.days = del && del.deliveryDate ? `${Math.ceil(del.deliveryDate / 24) + 5}~${Math.ceil(del.deliveryDate / 24) + 10}` : cfg.days;
  STARTP.set(k, { at: Date.now(), v }); if (STARTP.size > 500) STARTP.clear(); return { ...v };
}
async function quote(req, env, url) {
  const p = url.pathname, cfg = await quoteCfg(env), keys = !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY);
  if (p === "/api/quote/status") return QJ({ on: cfg.on && keys, days: cfg.days, own: !cfg.from && (!!cfg.own || !(cfg.on && keys)), pcb: !!(cfg.pcb && keys), from: !!cfg.from, auto: !!(cfg.auto && cfg.on && keys) }); // JLC 가 꺼져 있으면 유어팀 가격으로 대신
  if (req.method !== "POST") return QJ({ error: "method" }, 405);
  if (p === "/api/quote/pcb") { // 손님 PCB 즉시 견적 — 관리자가 켜야만 (공장 이름 · 달러 원가는 보내지 않음)
    if (!(cfg.pcb && keys)) return QJ({ error: "off" }, 503);
    if (!quoteLimit(req, 12)) return QJ({ error: "busy" }, 429);
    const f = await req.formData().catch(() => null), file = f && f.get("file");
    if (!(file instanceof Blob) || !file.size || file.size > 20 * 1024 * 1024) return QJ({ error: "file" }, 400);
    const up = await pcbUpload(env, file, String(file.name || "gerber.zip"));
    if (!up.ok) { console.log("pcb upload", JSON.stringify(up.why)); return QJ({ error: "upload" }, 424); }
    const q = await pcbCalc(env, { fileKey: up.key, ...pcbSpec(Object.fromEntries(f)) });
    if (!q.ok || !(q.usd > 0)) { console.log("pcb calc", JSON.stringify(q.why || q.raw)); return QJ({ error: "price" }, 424); }
    const { rate } = await fxRate(env, cfg);
    return QJ({ ok: true, krw: custKrw(cfg, { usd: q.usd, ship: q.ship, tech: "PCB" }, rate), days: q.days || cfg.days });
  }
  if (!(cfg.on && keys)) return QJ({ error: "off" }, 503);
  if (p === "/api/quote/upload") {
    if (!quoteLimit(req, 30)) return QJ({ error: "busy" }, 429);
    const f = await req.formData().catch(() => null), file = f && f.get("file");
    if (!(file instanceof Blob) || file.size > 30 * 1024 * 1024) return QJ({ error: "file" }, 400);
    let r, id = null;
    for (const wait of [0, 1500, 3500]) { // 여러 손님이 한꺼번에 올리면 공장이 잠깐 거절한다 (2026-12-28 확인) → 조금 쉬고 두 번까지 다시
      if (wait) await new Promise((ok) => setTimeout(ok, wait));
      r = await jlc(env, TDP.upload, { file, name: (f.get("name") || "model.stl").toString().slice(0, 80), meta: {} }).catch(() => null);
      const dd = dataOf(r), msg = r && r.data && r.data.message;
      id = (typeof dd === "string" || typeof dd === "number") ? dd : pick(dd || {}, /fileAccessId|accessId|fileId/i) ?? (/^\d{6,}$/.test(String(msg || "")) ? msg : null);
      if (id || (r && (r.status === 401 || r.status === 403))) break; // 열쇠 문제는 다시 해도 같다
    }
    if (!id) console.log("quote upload fail", JSON.stringify(jlcWhy(r)).slice(0, 300));
    return id ? QJ({ id: String(id) }) : QJ({ error: "upload" }, 424);
  }
  if (p === "/api/quote/auto") return quoteLimit(req, 200) ? autoQuote(req, env) : QJ({ error: "busy" }, 429); // 받은 견적 요청에 견적서를 만들어 보낸다
  const b = await req.json().catch(() => ({})), id = String(b.id || "").slice(0, 120);
  if (!id) return QJ({ error: "id" }, 400);
  if (p === "/api/quote/options") {
    const r = await tdpResult(env, id);
    if (!okOf(r)) { console.log("quote options fail", JSON.stringify(jlcWhy(r)).slice(0, 300)); return QJ({ error: "options" }, 424); }
    const o = normOptions(r, !cfg.own || cfg.from);
    return QJ(cfg.from ? { ...o, options: o.options.map(({ name, process, ok, reason }) => ({ name, process, ok, reason })) } : o); // 시작 금액만 보일 때는 소재 번호를 내보내지 않는다
  }
  if (p === "/api/quote/from") { // 시작 금액: 레진 가운데 가장 싼 값 하나만 (FDM · 나일론 · 금속은 '견적 요청'이라 금액을 주지 않는다)
    if (!quoteLimit(req, 200)) return QJ({ error: "busy" }, 429);
    const qty = Math.min(1000, Math.max(1, Math.round(+b.qty || 1))), v = await startPrice(env, cfg, id, qty);
    if (!v) return QJ({ krw: 0, qty });
    if (cfg.auto) v.krw = autoLevel(cfg, [v.krw], [1], 1.1)[0]; // 보내는 견적서(부가세 포함 총액)와 같은 기준으로 보인다. v 는 기억해 둔 값의 사본이어야 한다
    const kv = store(env);
    if (kv && !v.hit) { try { await kv.put(`q:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`, JSON.stringify({ at: Date.now(), name: String(b.name || "").slice(0, 80), size: String(b.size || "").slice(0, 40), mat: `${v.name} (시작 금액)`, qty, fast: false, usd: v.usd, ship: v.ship, fx: v.fx, krw: v.krw, page: String(b.page || "").slice(0, 90) }), { expirationTtl: 180 * 86400 }); } catch {} }
    return QJ({ krw: v.krw, qty, days: v.days });
  }
  if (p === "/api/quote/price" && cfg.from) return QJ({ error: "ask" }, 403); // 소재별 금액은 연락처를 받은 뒤 사람이 보낸다
  if (p === "/api/quote/price") {
    if (!quoteLimit(req, 200)) return QJ({ error: "busy" }, 429);
    const qty = Math.min(1000, Math.max(1, Math.round(+b.qty || 1))), fast = !!b.fast, fx = await fxRate(env, cfg);
    const won = (jp) => custKrw(cfg, jp, fx.rate);
    if (Array.isArray(b.tiers)) { // 수량별 개당 가격 (1 · 10 · 50 등, 최대 4개) — 같은 소재로 수량만 바꿔 계산
      const qs = [...new Set(b.tiers.map((n) => Math.min(1000, Math.max(1, Math.round(+n || 1)))))].slice(0, 4);
      const out = await Promise.all(qs.map(async (n) => { const jp = await jlcPrice(env, id, b.mat, b.color, n, fast).catch(() => ({ ok: false })); if (!jp.ok) return null; const k = won(jp); return { qty: n, krw: k, unit: Math.round(k / n) }; }));
      return QJ({ tiers: out.filter(Boolean) });
    }
    const jp = await jlcPrice(env, id, b.mat, b.color, qty, fast);
    if (!jp.ok) { console.log("quote price fail", JSON.stringify(jp.why || { msg: jp.msg }).slice(0, 300)); return QJ({ error: "price" }, 424); }
    const { usd, dutyIn, del } = jp, ship = jp.ship ?? cfg.ship, krw = won(jp);
    const kv = store(env);
    if (kv) { try { await kv.put(`q:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`, JSON.stringify({ at: Date.now(), name: String(b.name || "").slice(0, 80), size: String(b.size || "").slice(0, 40), mat: String(b.matName || "").slice(0, 80), qty, fast, usd, ship, fx: fx.rate, krw, page: String(b.page || "").slice(0, 90) }), { expirationTtl: 180 * 86400 }); } catch {} }
    const days = del && del.deliveryDate ? `${Math.ceil(del.deliveryDate / 24) + 5}~${Math.ceil(del.deliveryDate / 24) + 10}` : cfg.days; // 제작 시간 + 국제 배송 · 통관 여유
    return QJ({ krw, qty, days, fast, fastOk: jp.fastOk });
  }
  return QJ({ error: "path" }, 404);
}


// ── 문의함 · 견적서 ───────────────────────────────────────────────
// 상담 · 견적 신청서는 메일(FormSubmit)과 함께 여기에도 쌓인다 → 관리자 '문의함'. 첨부 파일도 함께 보관(5MB 까지).
// 보관 기간은 개인정보처리방침의 보유 기간(365일)과 같게 KV 자동 만료로 지운다.
const LEAD_TTL = 365 * 86400;
// 접수 파일 자동 검사 결과: 관리자 문의함이 손님 파일을 3D 뷰어의 '하자 찾기'로 검사해 돌려준다. {문의: {파일 번호: 결과}} 한 묶음(최근 300건).
// 문의 기록(lead:)에 같이 쓰면 그 사이 바꾼 상태 · 메모를 덮어쓸 수 있어 따로 둔다
async function p3ScanPut(kv, id, x) {
  const n = Math.round(+x.n), r = x.r; if (!(n >= 1 && n <= 10) || !r || typeof r !== "object") return null;
  const L = (a) => (Array.isArray(a) ? a : []).slice(0, 8).map((v) => String(v).replace(/[<>]/g, "").slice(0, 120)), M = (o) => ({ all: L(o && o.all), fix: L(o && o.fix) });
  const v = { at: Date.now(), ...(r.fail ? { fail: 1 } : r.big ? { big: 1 } : { fdm: M(r.fdm), resin: M(r.resin), over: Math.max(0, Math.min(100, +r.over || 0)), size: (Array.isArray(r.size) ? r.size : []).slice(0, 3).map((k) => Math.max(0, Math.min(1e6, +k || 0))), ...(r.unit ? { unit: 1 } : {}) }) };
  const all = (await kv.get("p3scan:all", "json").catch(() => null)) || {}; all[id] = { ...(all[id] || {}), [n]: v };
  const last = (o) => Math.max(...Object.values(o).map((k) => +k.at || 0)), keep = Object.entries(all).sort((a, b) => last(b[1]) - last(a[1])).slice(0, 300);
  await kv.put("p3scan:all", JSON.stringify(Object.fromEntries(keep))); return all[id];
}
const ORG = { name: "유어팀", ceo: "정지원", biz: "479-09-02930", addr: "서울특별시 강남구 남부순환로359길 14, 3F", phone: "0503-7151-4726", email: "jiwon@ur-team.com", kakao: "https://pf.kakao.com/_AITdn/chat" };
// 3D프린팅 문의인지: 문의를 남긴 페이지 · 내용 · 첨부 파일 · 외주(JLC) 기록으로 가른다
const LEAD_CATS = ["3d", "dist", "mkt", "shop", "etc"];
function is3dLead(L) {
  if (!L) return false;
  if (L.ext) return true;
  if (L.cat) return L.cat === "3d"; // 관리자에서 직접 고른 종류
  if (L.file && /\.(stl|step|stp|iges|igs|3mf|obj|glb|gltf|ply|amf|zip|skp|3dm|max|blend|fbx|f3d|sldprt)$/i.test(L.file.name || "")) return true;
  return /\/3d-|3D ?프린팅|3D ?출력|3D ?모델링|STL|STEP|IGES|필라멘트|레진/i.test((L.page || "") + " " + (L.message || ""));
}
const LEAD_KEYS = ["name", "phone", "email", "message", "budget", "funnel", "utm_source", "utm_medium", "utm_campaign", "referrer", "page", "lang", "ab", "country", "addr1", "addr2", "city", "state", "zip"]; // country 부터는 쇼핑몰 출시 알림(해외 손님 포함)
const rid = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => NONCE_CH[b % 62]).join("");
const lhits = new Map();
// 새 문의 · 결제가 생기면 사장님 휴대폰으로 짧게 알린다. 열쇠가 없으면 조용히 건너뛴다(사이트 동작에 영향 없음).
//   문자: 알리고 ALIGO_API_KEY · ALIGO_USER_ID · ALIGO_SENDER(등록한 발신번호) · ALERT_PHONE(받을 번호, 쉼표로 여럿)
//   또는 네이버 클라우드 SENS(아래 sensSmsOn) · ALERT_PHONE
//   텔레그램(무료): TELEGRAM_BOT_TOKEN · TELEGRAM_CHAT_ID
// ── 네이버 클라우드 SENS (문자 · 카카오 알림톡) ──
// Secret NCP_ACCESS_KEY · NCP_SECRET_KEY (네이버 클라우드 → 마이페이지 → 인증키 관리)
//   문자: SENS_SMS_ID(SMS 서비스 ID, ncp:sms:kr:… ) · SENS_FROM(SENS 에 등록한 발신번호)
//   알림톡: SENS_KAKAO_ID(알림톡 서비스 ID, ncp:kkobizmsg:kr:… ) · SENS_KAKAO_CH(카카오톡 채널 ID, @ 포함)
// 알리고 열쇠도 있으면 SENS 를 먼저 쓴다.
const sv = (env, k) => String(env[k] || "").trim();
const sensKeys = (env) => !!(sv(env, "NCP_ACCESS_KEY") && sv(env, "NCP_SECRET_KEY"));
const sensSmsOn = (env) => sensKeys(env) && !!(sv(env, "SENS_SMS_ID") && sv(env, "SENS_FROM"));
const sensKakaoOn = (env) => sensKeys(env) && !!(sv(env, "SENS_KAKAO_ID") && sv(env, "SENS_KAKAO_CH"));
const aligoOn = (env) => !!(sv(env, "ALIGO_API_KEY") && sv(env, "ALIGO_USER_ID") && sv(env, "ALIGO_SENDER"));
const custSmsOn = (env) => sensSmsOn(env) || aligoOn(env); // 손님에게 문자를 보낼 수 있나
async function sensCall(env, path, body) { // → { ok, status, j }
  const ts = String(Date.now()), ak = sv(env, "NCP_ACCESS_KEY"), enc = new TextEncoder();
  try {
    const key = await crypto.subtle.importKey("raw", enc.encode(sv(env, "NCP_SECRET_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`POST ${path}\n${ts}\n${ak}`)))));
    const r = await fetch("https://sens.apigw.ntruss.com" + path, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(6000),
      headers: { "content-type": "application/json; charset=utf-8", "x-ncp-apigw-timestamp": ts, "x-ncp-iam-access-key": ak, "x-ncp-apigw-signature-v2": sig } });
    const j = await r.json().catch(() => ({}));
    return { ok: r.status === 202 || (r.ok && String(j.statusCode) === "202"), status: r.status, j };
  } catch { return { ok: false, status: 0, j: {} }; }
}
async function smsSend(env, to, msg, title = "유어팀 알림") { // to: 번호 배열. SENS → 알리고 순서. → true/false
  to = to.map((x) => String(x).replace(/\D/g, "")).filter((x) => /^0\d{8,10}$/.test(x)); if (!to.length) return false;
  const lms = new TextEncoder().encode(msg).length > 90;
  if (sensSmsOn(env)) {
    const r = await sensCall(env, `/sms/v2/services/${sv(env, "SENS_SMS_ID")}/messages`, { type: lms ? "LMS" : "SMS", contentType: "COMM", countryCode: "82", from: sv(env, "SENS_FROM").replace(/\D/g, ""),
      ...(lms ? { subject: title.slice(0, 40) } : {}), content: msg.slice(0, 1900), messages: to.slice(0, 100).map((t) => ({ to: t })) });
    if (r.ok || !aligoOn(env)) return r.ok;
  }
  if (!aligoOn(env)) return false;
  const b = new URLSearchParams({ key: sv(env, "ALIGO_API_KEY"), user_id: sv(env, "ALIGO_USER_ID"), sender: sv(env, "ALIGO_SENDER").replace(/\D/g, ""), receiver: to.join(","), msg, msg_type: lms ? "LMS" : "SMS" });
  if (lms) b.set("title", title.slice(0, 40));
  return fetch("https://apis.aligo.in/send/", { method: "POST", body: b, signal: AbortSignal.timeout(5000) }).then((r) => r.ok).catch(() => false);
}
const alertCfg = (env) => ({
  sms: custSmsOn(env) && !!sv(env, "ALERT_PHONE"),
  tg: !!(String(env.TELEGRAM_BOT_TOKEN || "").trim() && String(env.TELEGRAM_CHAT_ID || "").trim()),
  via: sensSmsOn(env) ? "SENS" : aligoOn(env) ? "알리고" : "",
});
// ── 즉시 견적 아침 요약 메일 (사용자 결정 2026-12-13: 이메일, 받는 곳 = 문의 알림을 받는 주소) ──
// 메일은 Resend(Pages Secret RESEND_API_KEY)로 보낸다. 열쇠가 없으면 아무것도 하지 않는다.
// 보내는 주소는 MAIL_FROM(도메인 인증 뒤) 또는 Resend 기본 주소 — 기본 주소는 Resend 가입 메일로만 보낼 수 있다.
const mailTo = (env) => String(env.REPORT_EMAIL || "jiwon@ur-team.com").trim();
async function mailSend(env, subject, html, to) { // to: 받는 주소(쉼표로 여럿) — 없으면 mailTo(env)
  if (!env.RESEND_API_KEY) return { ok: false, why: "nokey" };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(10000),
    headers: { authorization: "Bearer " + String(env.RESEND_API_KEY).trim(), "content-type": "application/json" },
    body: JSON.stringify({ from: String(env.MAIL_FROM || "유어팀 알림 <onboarding@resend.dev>"), to: String(to || mailTo(env)).split(",").map((x) => x.trim()).filter(Boolean), subject, html }) }).catch(() => null);
  if (!r) return { ok: false, why: "network" };
  if (!r.ok) { const t = await r.text().catch(() => ""); console.log("mail fail", r.status, t.slice(0, 300)); return { ok: false, why: "status " + r.status, msg: t.slice(0, 200) }; }
  return { ok: true };
}
const hEsc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// 기록(q:)은 소재마다 한 줄 → 같은 파일 · 수량 · 페이지를 30분 안에 본 것을 '모델 1개'로 묶는다
function quoteGroups(rows) {
  const out = [], open = new Map();
  for (const r of rows.sort((a, b) => a.at - b.at)) {
    const k = [r.name, r.qty, r.page, r.size || ""].join("|"), g = open.get(k);
    if (g && r.at - g.last < 30 * 60e3) { g.rows.push(r); g.last = r.at; continue; }
    const n = { at: r.at, last: r.at, name: r.name, size: r.size || "", qty: r.qty, page: r.page, rows: [r] }; open.set(k, n); out.push(n);
  }
  return out.map((g) => { const ok = g.rows.filter((r) => r.krw > 0).sort((a, b) => a.krw - b.krw);
    return { ...g, mats: new Set(g.rows.map((r) => String(r.mat).replace(/ \(fast\)$/, ""))).size, min: ok[0], max: ok[ok.length - 1] }; });
}
async function quoteDigest(env, now = Date.now(), force = false) {
  const kv = store(env); if (!kv) return { ok: false, why: "kv" };
  const ac = alertCfg(env); if (!(ac.sms || ac.tg) && !env.RESEND_API_KEY) return { ok: false, why: "nokey" };
  const K = new Date(now + 9 * 3600e3), day = K.toISOString().slice(0, 10);
  if (!force && (K.getUTCHours() < 8 || (await kv.get("qdig:" + day)))) return { ok: true, skip: true };
  const dOf = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10), y = new Date(now + 9 * 3600e3 - 864e5).toISOString().slice(0, 10);
  const keys = []; let cursor;
  do { const pg = await kv.list({ prefix: "q:", cursor }); for (const k of pg.keys) keys.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && keys.length < 3000);
  const t0 = Date.parse(y + "T00:00:00+09:00"), pick = (d0) => keys.filter((k) => { const t = +k.split(":")[1]; return t >= d0 && t < d0 + 864e5; });
  let want = pick(t0), label = "어제 (" + y.slice(5).replace("-", "/") + ")";
  if (force && !want.length) { want = pick(Date.parse(day + "T00:00:00+09:00")); label = "오늘 지금까지 (" + day.slice(5).replace("-", "/") + ")"; }
  if (!force) await kv.put("qdig:" + day, "1", { expirationTtl: 3 * 86400 });
  const rows = []; for (const k of want.slice(0, 1500)) { try { const v = await kv.get(k, "json"); if (v) rows.push(v); } catch {} }
  if (!rows.length && !force) return { ok: true, empty: true };
  const gs = quoteGroups(rows), from = rows.length ? Math.min(...rows.map((r) => r.at)) : t0;
  const leads = (await listJson(kv, "lead:", 500)).filter((l) => /^(quote-gate|instant-)/.test(l.funnel || "") && l.at >= from - 60e3);
  for (const g of gs) g.lead = leads.find((l) => g.name && String(l.message || "").includes(g.name) && l.at >= g.at - 60e3 && l.at < g.at + 864e5);
  const nLead = gs.filter((g) => g.lead).length;
  const td = 'style="padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top"', th = 'style="padding:6px 8px;border-bottom:2px solid #333;text-align:left;font-size:12px;color:#555"';
  const body = gs.map((g) => `<tr><td ${td}>${hEsc(new Date(g.at + 9 * 3600e3).toISOString().slice(11, 16))}</td><td ${td}><b>${hEsc(g.name || "(이름 없음)")}</b>${g.size ? `<br><span style="color:#777">${hEsc(g.size)}</span>` : ""}</td><td ${td};text-align:right">${g.qty}</td><td ${td};text-align:right">${g.mats}</td>`
    + `<td ${td};text-align:right">${g.min ? won0(g.min.krw) + "원<br><span style=\"color:#777\">" + hEsc(g.min.mat) + "</span>" : "-"}</td><td ${td};text-align:right">${g.max && g.max !== g.min ? won0(g.max.krw) + "원" : "-"}</td>`
    + `<td ${td}>${g.lead ? '<b style="color:#bc4210">남김</b>' : '<span style="color:#999">안 남김</span>'}</td><td ${td};color:#777">${hEsc(g.page)}</td></tr>`).join("");
  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:14px;color:#111;max-width:760px">
<h2 style="font-size:18px;margin:0 0 6px">즉시 견적 요약 · ${hEsc(label)}</h2>
<p style="margin:0 0 14px;color:#444">손님이 모델을 올려 견적을 본 것 <b>${gs.length}건</b> · 그중 연락처를 남긴 것 <b>${nLead}건</b></p>
${gs.length ? `<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th ${th}>시각</th><th ${th}>파일 · 크기</th><th ${th}>수량</th><th ${th}>소재 수</th><th ${th}>가장 싼 견적</th><th ${th}>가장 비싼 견적</th><th ${th}>연락처</th><th ${th}>페이지</th></tr>${body}</table>` : "<p>기록이 없습니다.</p>"}
<p style="margin:16px 0 0;font-size:12px;color:#777">연락처를 남긴 손님은 관리자 &gt; 문의함에서 보실 수 있어요(이 메일에는 연락처를 넣지 않습니다). 소재별 자세한 기록: 관리자 &gt; 즉시 견적 &gt; 즉시 견적 기록.<br>가격은 손님 화면에 계산된 금액이에요. 연락처를 안 남긴 손님은 누구인지 알 수 없습니다.</p>
<p style="margin:8px 0 0"><a href="https://ur-team.com/admin/">관리자 열기</a></p></div>`;
  // 사용자 결정(2026-12-14 '1번'): 지금 쓰는 사장님 알림(텔레그램 · 문자)으로 보낸다. 메일 열쇠가 있으면 메일도 같이.
  const line = (g) => `${new Date(g.at + 9 * 3600e3).toISOString().slice(11, 16)} ${String(g.name || "이름 없음").slice(0, 24)}${g.size ? " " + g.size.replace(/ /g, "") : ""} ${g.qty}개 ${g.min ? won0(g.min.krw) + "원~" : "가격 없음"}${g.lead ? " [연락처 남김]" : ""}`;
  const text = `즉시 견적 ${label}: ${gs.length}건, 연락처 남김 ${nLead}건\n` + gs.slice(0, 15).map(line).join("\n") + (gs.length > 15 ? `\n외 ${gs.length - 15}건` : "") + "\n자세히: 관리자 > 즉시 견적 > 즉시 견적 기록";
  const sent = (ac.sms || ac.tg) ? (await (force ? ownerAlert(env, "📊 " + text, "quote/log", 1500) : ownerLater(env, `3D 즉시 견적 ${label}: ${gs.length}건, 연락처 남김 ${nLead}건`, "quote/log")).catch(() => [])).some(Boolean) : false;
  const r = env.RESEND_API_KEY ? await mailSend(env, `[유어팀] 즉시 견적 ${label} ${gs.length}건 · 연락처 ${nLead}건`, html) : { ok: false, why: "nokey" };
  return { ok: sent || r.ok, alert: sent, mail: r.ok, n: gs.length, lead: nLead, label };
}
// ── 쇼핑몰 주문 · 환불 메일 (사용자 결정 2026-12-13: "아득 메일 알림 준비해") ──
// 결제가 끝나거나 환불이 될 때마다 사장님 메일로 한 통. 사업 통합 상황판이 이 메일 제목을 읽어 아득 매출 · 주문 수를 센다.
// 받는 곳: Pages Secret ORDER_EMAIL(상황판이 읽는 Gmail) → 없으면 REPORT_EMAIL → jiwon@ur-team.com. 열쇠(RESEND_API_KEY)가 없으면 보내지 않는다.
// 제목 모양을 바꾸면 상황판도 같이 고쳐야 한다: "[유어팀 쇼핑몰] 새 주문 261213-AB12 · 아득 12,000원 · 합계 15,000원" / "[유어팀 쇼핑몰] 환불 261213-AB12 · 아득 12,000원 · 환불 12,000원"
// 손님 이름 · 연락처 · 주소는 넣지 않는다.
const orderMailTo = (env) => String(env.ORDER_EMAIL || "").trim() || mailTo(env);
function shopBrandAmt(items) { // 주문 상품 금액(판매가 × 수량)을 브랜드별로 — 세트는 구성품 수 비율로 나눈다. 배송비 · 할인은 넣지 않는다
  const out = { adeuk: 0, ondeung: 0, etc: 0 }, br = (sku, name) => /^ADEUK-/.test(String(sku || "")) || /^아득 /.test(String(name || "")) ? "adeuk" : /^ONDEUNG-/.test(String(sku || "")) || /^온등 /.test(String(name || "")) ? "ondeung" : "etc";
  for (const it of items || []) {
    const line = Math.round((+it.price || 0) * (+it.qty || 0));
    if (Array.isArray(it.parts) && it.parts.length) { const tot = it.parts.reduce((a, p) => a + (+p.q || 1), 0) || 1; let left = line;
      it.parts.forEach((p, i) => { const v = i === it.parts.length - 1 ? left : Math.round((line * (+p.q || 1)) / tot); left -= v; out[br(p.sku, p.name)] += v; }); continue; }
    out[br(it.sku, it.name)] += line;
  }
  return out;
}
async function orderMail(env, kind, id, o, amt = 0) {
  if (!env.RESEND_API_KEY) return { ok: false, why: "nokey" };
  const b = shopBrandAmt(o.items), sub = b.adeuk + b.ondeung + b.etc || 1, refund = kind === "refund";
  const part = (v) => refund ? Math.round((amt * v) / sub) : v, ad = part(b.adeuk), od = part(b.ondeung);
  const brands = [ad || !od ? "아득 " + won0(ad) + "원" : "", od ? "온등 " + won0(od) + "원" : ""].filter(Boolean).join(" · ");
  const subject = refund ? `[유어팀 쇼핑몰] 환불 ${id} · ${brands} · 환불 ${won0(amt)}원` : `[유어팀 쇼핑몰] 새 주문 ${id} · ${brands} · 합계 ${won0(o.total)}원`;
  const td = 'style="padding:6px 8px;border-bottom:1px solid #eee"', when = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  const rows = (o.items || []).map((i) => `<tr><td ${td}>${hEsc(i.name)}${optTxt(i) ? " (" + hEsc(optTxt(i)) + ")" : ""}</td><td ${td};text-align:right">${+i.qty || 0}</td><td ${td};text-align:right">${won0(Math.round((+i.price || 0) * (+i.qty || 0)))}원</td></tr>`).join("");
  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:14px;color:#111;max-width:640px">
<h2 style="font-size:18px;margin:0 0 6px">${refund ? "쇼핑몰 환불" : "쇼핑몰 새 주문"} · ${hEsc(id)}</h2>
<p style="margin:0 0 12px;color:#444">${hEsc(when)} (한국 시간) · ${refund ? `환불 <b>${won0(amt)}원</b> (주문 합계 ${won0(o.total)}원)` : `결제 <b>${won0(o.total)}원</b> (배송비 ${won0(+o.ship || 0)}원 포함)`}<br>브랜드별 상품 금액${refund ? "(환불 몫)" : ""}: ${hEsc(brands)}</p>
<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #333">상품</th><th style="text-align:right;padding:6px 8px;border-bottom:2px solid #333">수량</th><th style="text-align:right;padding:6px 8px;border-bottom:2px solid #333">금액</th></tr>${rows}</table>
<p style="margin:14px 0 0;font-size:12px;color:#777">손님 이름 · 연락처 · 주소는 이 메일에 넣지 않아요. 관리자 쇼핑몰 탭에서 보세요. 이 메일 제목은 사업 통합 상황판이 매출을 세는 데 써요.</p>
<p style="margin:8px 0 0"><a href="https://ur-team.com/admin/#shop">관리자 쇼핑몰 탭 열기</a></p></div>`;
  return mailSend(env, subject, html, orderMailTo(env));
}
// 알림 끝에 붙는 관리자 주소. to = "화면" 또는 "화면/자세히" (예: inbox/문의 번호, shop/주문 번호, set/mail, mk = 작가 입점 화면). 자세히에 쓸 수 있는 말은 admin/index.html 의 GO_SUB.
// 화면 이름과 번호만 넣는다: 열쇠 · 서명 · 로그인 값은 넣지 않는다 (로그인은 그 화면이 따로 확인)
const admUrl = (to) => /^gm\/[\w-]{6,40}$/.test(to || "") ? `https://mail.google.com/mail/?authuser=jiwon@ur-team.com#all/${to.slice(3)}` : "https://ur-team.com/admin/" + (to === "mk" ? "mk/" : to ? "#" + String(to).replace(/[^\w/-]/g, "").replace(/\/+$/, "") : "");
const ADM_TAIL = /[\s·—]*(?:(?:문의함|자세히|신고 자료): )?(?:https:\/\/)?ur-team\.com\/admin\/(?:#([\w/-]+))?\s*$/; // 글 끝에 이미 적힌 관리자 주소 → 떼어서 맨 아랫줄 하나로
function cutText(s, n) { // 글만 자른다. 글 속 주소가 중간에서 잘리면 그 주소는 통째로 뺀다
  if (s.length <= n) return s; let c = s.slice(0, n - 1); if (/\S/.test(s[n - 1])) c = c.replace(/https?:\/\/\S*$/, "");
  return c.replace(/[\ud800-\udbff]$/, "").trimEnd() + "…"; }
const smsFit = (s, max) => { let b = 0, i = 0; for (const ch of s) { b += ch.charCodeAt(0) > 127 ? 2 : 1; if (b > max) return cutText(s, i); i += ch.length; } return s; }; // 긴 문자(LMS)는 한글 2바이트로 쳐서 2,000바이트까지
// 텔레그램 모양(사장님 2026-12-30 '정신없어'): 굵은 제목 한 줄 + 내용, 긴 주소 대신 아래 단추. 한 줄로 온 글은 첫 구분(' · ' ': ' ' — ')에서 제목과 내용을 나누고, ' — ' 뒤 안내는 다음 줄로 내린다
const tgLook = (t) => { if (!t.includes("\n")) { const m = t.match(/^(.{2,40}?)(?: · |: | — |\. )(?=\S)/); if (m) t = m[1] + "\n" + t.slice(m[0].length); t = t.replace(/ — /g, "\n"); }
  return { text: t, entities: [...t.matchAll(/^.+|\n(■ .+)/g)].map((m) => ({ type: "bold", offset: m.index + (m[1] ? 1 : 0), length: (m[1] || m[0]).length })) }; };
const tgBtn = (to) => (/^gm\//.test(to) ? "메일 열기" : /^inbox\/\d/.test(to) ? "문의 열기" : /^inbox\//.test(to) ? "목록 보기" : /^shop\/[A-Z0-9-]{6,}$/.test(to) ? "주문 열기" : "관리자에서 보기");
async function ownerAlert(env, text, to = "", max = 300, btns = []) { // to: 눌렀을 때 열 관리자 화면(위 admUrl) · max: 긴 보고(주간 · 월간)는 더 길게 · btns: 텔레그램에만 붙는 단추 [[글, 주소]] (한 줄에 하나, 한 줄에 둘이면 [[[글, 주소], [글, 주소]]])
  // 글은 종류 표시로 시작한다: 💬 문의 · 💳 결제와 주문 · 🚨 고장과 급한 것 · 📋 아침 정리 · 📊 보고. 이 넷이 아니면 ownerLater 로 아침 정리에 모은다. 밤 10시 ~ 아침 8시에는 소리 없이 온다
  let t = String(text); const m = t.match(ADM_TAIL); if (m) { t = t.slice(0, m.index); to = to || m[1] || ""; }
  const c = alertCfg(env), out = [], url = "\n" + admUrl(to);
  const main = cutText(t.replace(/[ \t]+/g, " ").replace(max > 300 ? /\n{3,}/g : /\s+/g, max > 300 ? "\n\n" : " ").trim(), max), body = "[유어팀] " + main.replace(/^(?:💬|💳|🚨|📋|📊) /u, ""), hr = new Date(Date.now() + 9 * 3600e3).getUTCHours();
  const tg = (b) => fetch(`https://api.telegram.org/bot${String(env.TELEGRAM_BOT_TOKEN).trim()}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({ chat_id: String(env.TELEGRAM_CHAT_ID).trim(), link_preview_options: { is_disabled: true }, ...(hr < 8 || hr >= 22 ? { disable_notification: true } : {}), ...b }) }).then((r) => r.status).catch(() => 0); // 미리 보기를 끈다: 텔레그램이 '한 번 누르기' 주소를 먼저 열지 않게
  if (c.sms) out.push(smsSend(env, String(env.ALERT_PHONE).split(","), smsFit(body, 1880 - url.length) + url, "유어팀 알림"));
  if (c.tg) out.push(tg({ ...tgLook(main), reply_markup: { inline_keyboard: [...btns.map((row) => (Array.isArray(row[0]) ? row : [row]).map(([text, url]) => ({ text, url }))), [{ text: tgBtn(to), url: admUrl(to) }]] } })
    .then((st) => (st === 400 ? tg({ text: main + url }) : st)).then((st) => st >= 200 && st < 300)); // 모양이나 단추를 텔레그램이 받지 않으면(400) 글과 주소만이라도 보낸다
  return Promise.all(out);
}
const leadsTo = (rows, list) => "inbox/" + (rows.length === 1 && rows[0].id ? rows[0].id : list); // 한 건이면 그 문의, 여럿이면 그 목록 (need · stale · quoted)
// 견적을 보내고 3일 넘게 답이 없는 손님 · 답을 기다리는 문의 → 아래 briefAlert(아침 정리)가 하루 한 번 모아 알린다
const FOLLOW_DAYS = 3;
// 문의의 마지막 '손님 말'(in)과 마지막 '우리 답'(out). 관리자 화면의 leadIO · needAns · stale 과 같은 기준이다 — 한쪽을 고치면 같이 고친다.
const leadIO = (l) => { const m = l.mail || {}, last = (a) => Math.max(0, ...(a || []).map((x) => +x.at || 0)), said = Math.max(+m.out || 0, last(l.replies));
  return { in: Math.max((l.at || 0) - 1, +m.in || 0, last(l.asks)), said, out: Math.max(said, l.ansAt || 0, l.quotedAt || 0, l.followAt || 0) }; };
const NO_ANS = (l) => l.funnel === "shop-notify" || l.funnel === "ai3d" || /^\[소개서 다운로드\]/.test(l.message || ""); // 답장이 필요 없는 것 (알림 신청 · 구독 기록 · 소개서)
const needAns = (l) => { if (l.status !== "new" && l.status !== "quoted") return false; if (NO_ANS(l)) return false; const t = leadIO(l); return t.in >= t.out; };
// 답 없는 손님: 견적을 보냈거나(상태 '견적 보냄'), 메일 · 문자로 답장한 뒤(14일까지) 3일 넘게 조용한 문의
const staleLead = (l, now) => { const t = leadIO(l), D = FOLLOW_DAYS * 864e5; if (needAns(l) || (l.followAt && now - l.followAt < D)) return false;
  if (l.status === "quoted") return now - Math.max(l.quotedAt || l.updatedAt || l.at || now, t.said) > D;
  return l.status === "new" && t.said > t.in && !(l.ansAt > t.said) && now - t.said > D && now - t.said < 14 * 864e5; };
// ── 아침 정리: 급하지 않은 알림은 바로 울리지 않고 모았다가 하루 한 번, 오늘 할 일과 함께 한 통으로 (사장님 2026-12-30 '더 체계적으로') ──
// 알림 하나 = KV later:<때>-<임의> 하나(7일 뒤 저절로 지워짐). KV 목록에는 방금 쓴 것이 늦게 보일 수 있어 이 실행에서 모은 것은 laterMem 에도 둔다.
const laterMem = new Map();
async function ownerLater(env, text, to = "") {
  const kv = store(env), c = alertCfg(env); if (!(c.sms || c.tg)) return []; if (!kv) return ownerAlert(env, text, to);
  let t = String(text); const m = t.match(ADM_TAIL); if (m) { t = t.slice(0, m.index); to = to || m[1] || ""; }
  const k = "later:" + Date.now() + "-" + rid(6), v = { t: cutText(t.split(" — ")[0].replace(/\s+/g, " ").trim(), 160), to }; // ' — ' 뒤는 어디를 누르라는 안내라 뺀다 (단추가 대신한다)
  try { await kv.put(k, JSON.stringify(v), { expirationTtl: 7 * 86400 }); } catch { return ownerAlert(env, text, to); }
  if (laterMem.size > 50) laterMem.clear(); laterMem.set(k, v); return [true];
}
const LATER_SEC = [["쇼핑몰", /^shop/, "shop"], ["돈 · 장부", /^(?:tax|list|p3b|subs|mk|vault)/, "list"], ["사이트 · 자동 작업", /^(?:quote|stats|set)/, "stats"], ["그 밖의 소식", /^/, "inbox"]];
// 매일 정기 작업(오전 9시 17분) 끝에 보낸다. 그 작업이 안 돌았으면 10시 넘어 도는 2시간마다 작업이 대신 보낸다. test = 지금 보내 보기(모은 것을 지우지 않는다)
async function briefAlert(env, now = Date.now(), test = false) {
  const kv = store(env), c = alertCfg(env); if (!kv || !(c.sms || c.tg)) return "off";
  const K = new Date(now + 9 * 3600e3), day = K.toISOString().slice(0, 10); if (!test && (K.getUTCHours() < 8 || (await kv.get("alert:brief")) === day)) return "skip";
  const leads = await listJson(kv, "lead:", 500), nm = (g) => String(g[0].name || "이름 없음").slice(0, 20) + (g.length > 1 ? `(${g.length}건)` : ""), out = [], btns = [];
  const names = (a) => a.slice(0, 5).map(nm).join(", ") + (a.length > 5 ? ` 외 ${a.length - 5}명` : "");
  const need = mates(leads.filter((l) => needAns(l) && now - leadIO(l).in < 14 * 864e5).sort((a, b) => leadIO(b).in - leadIO(a).in)), old = need.filter((g) => g.some((l) => now - leadIO(l).in >= 864e5)).length;
  if (need.length) { out.push(`■ 답할 문의 ${need.length}명${old ? ` (하루 넘은 분 ${old}명)` : ""}\n${names(need)}`); btns.push(["답할 문의", admUrl(leadsTo(need.flat(), "need"))]); }
  const did = []; if (env.SESSION_SECRET) for (const l of need.map((g) => g.find((l) => now - leadIO(l).in >= 864e5)).filter(Boolean).slice(0, 3)) did.push([[`${String(l.name || l.no || "이름 없음").slice(0, 20)} · 이미 답했어요`, await lqLink(env, l.id, "ans", now)]]); // 전화 · 카톡으로 답한 문의를 한 번에 정리
  // 답 없는 손님: 새로 조용해진 분이 있을 때만 (이미 알린 분은 다시 적지 않는다)
  const who = mates(leads.filter((l) => staleLead(l, now))), told = (await kv.get("alert:followed", "json").catch(() => null)) || {}, next = {};
  const fresh = who.filter((g) => { const f = g.some((l) => told[l.id] !== leadIO(l).out); for (const l of g) next[l.id] = leadIO(l).out; return f; });
  if (fresh.length) { out.push(`■ 연락해 볼 손님 ${fresh.length}명\n답장이나 견적을 보낸 지 ${FOLLOW_DAYS}일이 넘었어요\n${names(fresh)}`); btns.push(["연락할 손님", admUrl(leadsTo(fresh.flat(), "stale"))]); }
  const all = new Map([...laterMem].filter(([k]) => now - +k.split(":")[1].split("-")[0] < 3e5)); for (const k of (await kv.list({ prefix: "later:" })).keys) if (!all.has(k.name)) { const v = await kv.get(k.name, "json").catch(() => null); if (v && v.t) all.set(k.name, v); }
  const rows = [...all.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x[1]), left = new Set(rows);
  for (const [name, re, home] of LATER_SEC) { const a = [...left].filter((x) => re.test(x.to)); if (!a.length) continue; a.forEach((x) => left.delete(x)); const tos = new Set(a.map((x) => x.to));
    out.push(`■ ${name}\n${a.slice(-5).map((x) => "· " + x.t).join("\n")}${a.length > 5 ? `\n외 ${a.length - 5}건` : ""}`); btns.push([name.replace("사이트 · ", "").replace("그 밖의 ", ""), admUrl(tos.size === 1 ? a[0].to : home)]); }
  if (!out.length && !test) { await kv.put("alert:brief", day, { expirationTtl: 3 * 86400 }); return 0; }
  const pair = []; for (let i = 0; i < btns.length; i += 3) pair.push(btns.slice(i, i + 3)); // 한 줄에 셋까지
  const ok = await ownerAlert(env, `📋 아침 정리 ${+day.slice(5, 7)}월 ${+day.slice(8)}일\n\n${out.join("\n\n") || "오늘 챙길 것이 없어요."}`, "dash", 3000, [...pair, ...did]);
  if (test || !ok.some(Boolean)) return test ? ok : "fail"; // 못 보냈으면 다음 번에 다시
  await kv.put("alert:brief", day, { expirationTtl: 3 * 86400 }); if (fresh.length) await kv.put("alert:followed", JSON.stringify(next)).catch(() => {});
  for (const k of all.keys()) { laterMem.delete(k); await kv.delete(k).catch(() => {}); }
  return out.length;
}
// 같은 손님 묶기: 관리자 화면의 mateKeys · mateMap 과 같은 기준 (메일 주소 · 전화번호, 이름만 같으면 묶지 않음)
const telKey = (v) => { const d = String(v || "").replace(/\D/g, "").replace(/^82(?=1)/, "0").replace(/^820/, "0"); return d.length < 9 || /^(\d)\1+$|^0100000|^01012345678$/.test(d) ? "" : "t" + d; };
const mateKeys = (l) => [telKey(l.phone), /@/.test(l.email || "") ? "m" + l.email.trim().toLowerCase() : ""].filter(Boolean);
function mates(rows) { const out = []; for (const l of rows) { const ks = mateKeys(l), hit = out.filter((g) => ks.some((k) => g.ks.has(k))), g = hit[0] || { ks: new Set(), a: [] }; if (!hit.length) out.push(g);
  for (const h of hit.slice(1)) { h.ks.forEach((k) => g.ks.add(k)); g.a.push(...h.a); out.splice(out.indexOf(h), 1); } ks.forEach((k) => g.ks.add(k)); g.a.push(l); } return out.map((g) => g.a); }
// 알림 속 '한 번 누르기' 주소: 계약됨(주문 확정) · 연락 중(3일 뒤 다시 알림) · 안 함(보류 · 취소)
const LQ_ACT = { won: "계약됨 (주문 확정)", talk: "연락 중 (3일 뒤 다시 알림)", lost: "안 함 (보류 · 취소)", ans: "답장함 (또는 답장 안 해도 됨)" };
const lqSig = (env, id, a, e) => hmac(enc.encode("lq|" + env.SESSION_SECRET), `${id}|${a}|${e}`);
async function lqLink(env, id, a, now = Date.now()) {
  const e = Math.floor(now / 1000) + 14 * 86400;
  return `https://ur-team.com/api/lq?i=${encodeURIComponent(id)}&a=${a}&e=${e}&t=${await lqSig(env, id, a, e)}`;
}
async function leadQuick(req, env, url) {
  const q = url.searchParams, id = String(q.get("i") || "").slice(0, 80), a = q.get("a") || "", e = +q.get("e") || 0, t = q.get("t") || "";
  const page = (h, b) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>문의 정리</title><body style="font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;max-width:420px;margin:40px auto;padding:0 20px;line-height:1.6"><h1 style="font-size:20px">${h}</h1>${b}</body>`, { headers: HTML_HEAD });
  if (!env.SESSION_SECRET || !LQ_ACT[a] || !id || e * 1000 < Date.now() || !same(t, await lqSig(env, id, a, e))) return page("주소가 맞지 않거나 기한이 지났어요", "<p>관리자 > 문의함에서 직접 바꿔 주세요.</p>");
  const kv = store(env), L = kv && await kv.get("lead:" + id, "json"); if (!L) return page("문의를 찾지 못했어요", "<p>이미 지워진 문의일 수 있어요.</p>");
  const who = `${L.name || "이름 없음"}${L.no ? " (" + L.no + ")" : ""}`;
  // 링크 미리보기(텔레그램 등)가 주소를 열어도 바뀌지 않게, 실제 변경은 확인 단추(POST)로만
  if (req.method !== "POST") return page(`${who}`, `<p>지금 상태를 <b>${LQ_ACT[a]}</b>(으)로 바꿀까요?</p><form method="post"><button style="font-size:17px;padding:12px 22px;border:0;border-radius:8px;background:#1747e6;color:#fff">네, 바꿀게요</button></form>`);
  const now = Date.now(), d = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  if (a === "won") L.status = "accepted"; else if (a === "lost") L.status = "lost"; else if (a === "ans") L.ansAt = now; else L.followAt = now;
  L.notes = ((L.notes || "") + `\n${d} 알림에서 '${LQ_ACT[a]}'(으)로 정리`).trim().slice(0, 4000); L.updatedAt = now;
  await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL });
  return page("정리했어요", `<p>${who} → <b>${LQ_ACT[a]}</b></p><p><a href="${admUrl("inbox/" + id)}">관리자 문의함 열기</a></p>`);
}
// ── 메일로 온 문의 자동 등록 [mail] ──
// Gmail 안의 구글 앱스 스크립트(static/admin/mail/inbox.txt, 비밀값 없음)가 10분마다 POST /api/lead/mail 로 부른다.
// 연결: 스크립트의 setup 이 열쇠를 스스로 만들어 스크립트 속성에만 두고 {op:"pair"} 로 연결을 요청한다 → KV mailead:req 에 지문과 6자리 확인 번호만 30분 남는다
// → 로그인한 사장님이 관리자에서 같은 번호를 보고 '연결 허용'을 눌러야 지문이 mailead:cfg 로 옮겨져 켜진다. 허용 전에는 등록도 답장 꺼내기도 막는다(403 wait).
// 열쇠 원문은 서버 · 화면 · 기록 어디에도 남기지 않는다. 요청은 누구나 보낼 수 있으니 번호가 다르면 허용하지 않는다. 대화 ↔ 문의 짝은 KV mailead:t:<대화 번호> (앞머리를 lead: 로 하면 문의 목록에 섞이니 바꾸지 않는다).
// 무엇을 문의로 볼지(MAIL_RULES)는 서버가 정해 스크립트에 내려 준다 → 규칙을 고쳐도 스크립트를 다시 붙여넣지 않아도 된다.
const MAIL_RULES = {
  own: "@ur-team\\.com$|^urteam\\.corp@gmail\\.com$",
  skip: "^(no-?reply|do-?not-?reply|noti(fication|ce|fy)?s?|mailer-daemon|postmaster|bounces?|newsletters?|news|alerts?|billing|receipts?|invoices?|security)([.+_-][^@]*)?@|[._-]no-?reply@|@([\\w-]+\\.)*(formsubmit\\.co|framer\\.com|resend\\.dev|google\\.com|youtube\\.com|github\\.com|cloudflare\\.com|anthropic\\.com|openai\\.com|notion\\.so|makenotion\\.com|canva\\.com|figma\\.com|jlcpcb\\.com|jlc3dp\\.com|jlcmc\\.com|lcsc\\.com|tosspayments\\.com|toss\\.im|navercorp\\.com|kakaocorp\\.com|facebookmail\\.com|instagram\\.com|linkedin\\.com|paypal\\.com|ups\\.com|fedex\\.com|dhl\\.com|cgtrader\\.com|tripo3d\\.ai)$",
  ad: "^\\s*[\\[(<【]?\\s*광\\s*고\\s*[\\])>】]|수신\\s*거부|웨비나|뉴스레터",
  want: "견적|문의|의뢰|제작|주문|가공|출력|프린팅|3D|모델링|도면|시제품|피규어|키링|입점|유통|납품|매입|수출|위탁|공급|협업|제휴|협찬|제안|상담|단가|quot(e|ation)|inquir|enquir|wholesale|distribut|collaborat|partnership|prototype",
  // 거르기 (스크립트 2판부터): want 에 걸렸어도 아래면 문의함에 넣지 않고 Gmail 라벨 '문의-걸러짐' + 관리자 '거른 메일' 목록에 남긴다. 애매하면 남긴다: 계산서는 제목에 keep 이, 영업 제안은 제목 · 본문에 need 가 있으면 거르지 않는다
  keep: "견적|문의|의뢰|제작|주문|출력|가공|시안|도면|부탁|가능|유통|수출|입점|납품|발(행|급)\\s*(요청|해\\s*주)|quot(e|ation)|inquir|enquir",
  ask: "(발행|발급|보내|송부)\\s*(을|를)?\\s*(해\\s*)?(부탁|주세요|주실|주시|요청)", // 손님이 계산서를 달라는 말
  need: "견적\\s*(을|를|서|서를)?\\s*(요청|부탁|문의|받|주시|보내)|(제작|출력|가공|주문|모델링)\\s*(을|를|이|도)?\\s*(의뢰|문의|가능|요청|부탁|하고|맡기|드리|원)|도면|시안|시제품|납기|수량|STL|만들(어\\s*주|고\\s*싶)|유통|수출|입점|총판|위탁|납품|매입|request (a|for) quot|need a quot|prototype|wholesale|distribut",
  bill: "@([\\w-]+\\.)*(hometax\\.go\\.kr|nts\\.go\\.kr|popbill\\.com|smartbill\\.co\\.kr|sendbill\\.co\\.kr|barobill\\.co\\.kr|bill36524\\.com)$", // 계산서만 보내는 곳
  tax: "세금\\s*계산서|거래\\s*명세|계산서\\s*(발행|발급|도착|승인)|현금\\s*영수증|입금\\s*확인증|tax\\s*invoice",
  pitch: ["무료\\s*(진단|컨설팅|체험|상담|분석)", "(광고|마케팅|홍보|상위\\s*노출|블로그|체험단|인플루언서|SEO|보험|대출|채용|정책\\s*자금|지원금).{0,25}(제안|소개|안내|서비스|상품|대행)", "(저희|당사)[^\\n]{0,60}(전문|대행|솔루션|플랫폼|서비스)", "(소개서|제안서)[^\\n]{0,20}(첨부|송부|보내|드립)", "(매출|방문자|유입|예약)[^\\n]{0,15}(상승|증대|올려|늘려|증가)", "(프로모션|특가|할인\\s*혜택|선착순)", "(미팅|통화|화상)[^\\n]{0,20}(제안|요청|가능하신|일정)", "보낸\\s*\\[\\s*전자\\s*\\(?\\s*세금\\s*\\)?\\s*계산서\\s*\\]", "이카운트에서\\s*보낸\\s*메일", "guest\\s*post|backlink|SEO\\s*(service|agency|package)|(increase|boost)[^\\n]{0,30}(traffic|sales|ranking)"], // 영업 제안: 두 가지 이상 겹칠 때만. 이카운트 계산서도 여기서 거른다: 제목이 회사 이름뿐이라 tax 로는 못 잡고, 주소로 막으면(bill) 같은 주소로 오는 발주서 · 견적서까지 사라진다
};
MAIL_RULES.back = { // 우리가 먼저 보낸 메일에 온 답장 중 사람이 쓴 것만 알린다 (스크립트 9판 human_). bot 보낸 주소 · auto 제목 · robo 본문의 자동 메일 안내 · bye 200자 안의 수신거부(발송 쪽 revate/outreach 가 따로 모아 다시 보내지 않는다)
  bot: "^(no-?reply|do-?not-?reply|noti(fication|ce|fy)?s?|mailer-daemon|postmaster|bounces?|newsletters?|auto-?(reply|response|responder)?)([.+_-][^@]*)?@|[._-]no-?reply@",
  auto: "자동\\s*(응답|회신|답장|발송)|부재\\s*중|out\\s*of\\s*(the\\s*)?office|auto(matic|mated)?[\\s-]*(reply|response|respond)|delivery\\s*status|undeliver|반송|전송\\s*실패|접수\\s*(되었|됐|완료)",
  robo: "자동\\s*(응답|회신|답장|발송)\\s*(된\\s*)?(메일|메시지|이메일|되)|발신\\s*전용|회신(이|은)?\\s*(되지\\s*않|불가)|정상적으로\\s*접수|automat(ic|ically|ed)\\s*(reply|response|generated)|out\\s*of\\s*(the\\s*)?office",
  bye: "수신\\s*거부|거부\\s*합니다|(보내|발송하|연락하)지\\s*(마|말)|unsubscribe|remove\\s*me|stop\\s*(sending|emailing)",
};
const skipHi = (v) => { const a = v.replace(/\s+/g, " ").trim(), b = a.replace(/^[^.!?]{0,30}안녕(?:하세요|하십니까)[.,!?~ ]*(?:[^.!?]{0,40}(?:입니다|라고 합니다)[.!?~ ]+)?/, ""); return b.length < 5 ? a : b; }; // 알림에는 인사말과 자기소개 한 문장을 건너뛰고 용건부터
const mailTell = (what, a) => (a.length === 1 ? `💬 ${what} · ${a[0].name.slice(0, 40)}\n${a[0].t.slice(0, 120)}` : `💬 ${what} ${a.length}건\n${a.slice(0, 5).map((x) => `· ${x.name.slice(0, 30)}: ${x.t.slice(0, 50)}`).join("\n")}${a.length > 5 ? `\n외 ${a.length - 5}건` : ""}`); // 한 분이면 제목에 이름, 여럿이면 한 줄씩
const MAIL_TELL_MS = 6 * 3600e3; // 이보다 오래된 메일은 휴대폰으로 알리지 않는다 (지난 메일을 한꺼번에 볼 때 쏟아지지 않게)
MAIL_RULES.spam = { // 스팸함 메일은 topic · ask 가 모두 있고 bad · files 가 없을 때만 (그 밖의 확인은 스크립트 spamOk_)
  topic: "3D|프린팅|출력물|시제품|피규어|모형|모델링|도면|STL|STEP|키링|목업|흉상|금형|부품|prototype",
  ask: "(견적|제작|의뢰|출력|주문|가공|모델링|문의)[^\\n]{0,30}(부탁|요청|드립|드려|가능|원합|싶|주세요|주실|주시|할까요|될까요|하나요)|(need|request|get)[^\\n]{0,30}(quote|quotation|print)",
  bad: "비트코인|코인|가상\\s*(화폐|자산)|대출|카지노|토토|당첨|상금|비밀번호|계정[^\\n]{0,15}(정지|잠|만료|확인)|본인\\s*확인|미납|연체|압류|소환|벌금|과태료|환급|결제\\s*(실패|오류)|송금|링크를\\s*(클릭|눌러)|첨부\\s*파일을\\s*(열|실행)|성인|bitcoin|crypto|wallet|password|verify|account\\s*(suspend|lock)|lottery|inheritance|loan|wire\\s*transfer|click\\s*here|payment\\s*(overdue|failed)|remittance",
  files: "\\.(html?|shtml|svg|js|jar|exe|scr|bat|cmd|com|pif|lnk|iso|img|vhd|vbs?|wsf|hta|ps1|msi|docm|xlsm|pptm|xlam|one|rar|7z|ace|gz|apk|url)$",
};
const MAIL_V = 10; // inbox.txt 의 VER 와 같게 (낮으면 관리자에 '새 스크립트' 안내). 초안 · 첨부 · 거르기는 2판(MAIL_V2)부터 된다
const MAIL_V2 = 2, MAIL_V7 = 7; // 7판부터: 손님이 메일에 붙인 파일도 문의함에서 연다
// 스팸함 의심 목록(4판부터) KV mailead:spam: 제목 · 보낸 사람 · 받은 때만. 문의가 아니라서 알림 · 답장 필요 수에 들어가지 않는다. Gmail 이 스팸을 30일 뒤 지우므로 목록도 30일까지만
const SPAM_MS = 30 * 864e5, mailSpam = async (kv, now) => ((await kv.get("mailead:spam", "json").catch(() => null)) || []).filter((x) => now - x.at < SPAM_MS);
const spamPut = (kv, d) => kv.put("mailead:spam", JSON.stringify(d), { expirationTtl: SPAM_MS / 1000 });
async function mailLeadWatch(env, kv, now) { // 스크립트가 하루 넘게 조용하면 한 번 알린다 — 조용히 멈추면 문의를 놓치니까
  const c = await kv.get("mailead:cfg", "json"); if (!c || !c.hash || !c.seen || c.down || now - c.seen < 864e5) return;
  const ok = await ownerAlert(env, "🚨 메일 문의 자동 등록이 하루 넘게 멈춰 있어요. 관리자 > 설정 '메일 문의 자동 등록'에서 다시 연결해 주세요. 그동안 메일 문의는 메일함에서 직접 봐 주세요.", "set/mail");
  if (ok.some(Boolean)) { c.down = now; await kv.put("mailead:cfg", JSON.stringify(c)); }
}
const MAIL_PAIR_MS = 30 * 6e4, MAIL_PAIR_MAX = 5;
const mailReqs = async (kv, now) => ((await kv.get("mailead:req", "json").catch(() => null)) || []).filter((r) => r && r.exp > now);
async function mailPair(kv, hash, now) { // 연결 요청 받기: 지문 · 확인 번호만 남긴다. 이미 기다리는 요청을 밀어내지 않는다
  const list = await mailReqs(kv, now); let r = list.find((x) => x.hash === hash);
  if (!r) {
    if (list.length >= MAIL_PAIR_MAX) return QJ({ error: "busy" }, 429);
    let code; do code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0"); while (list.some((x) => x.code === code));
    r = { id: rid(12), hash, code, at: now, exp: now + MAIL_PAIR_MS }; list.push(r);
    await kv.put("mailead:req", JSON.stringify(list), { expirationTtl: MAIL_PAIR_MS / 1000 });
  }
  return QJ({ ok: true, code: r.code, min: Math.ceil((r.exp - now) / 6e4) });
}
async function mailLeadAdmin(req, env) {
  const kv = store(env), now = Date.now(); if (!kv) return J({ kv: false });
  const c = (await kv.get("mailead:cfg", "json").catch(() => null)) || {};
  if (req.method === "DELETE") { await kv.delete("mailead:cfg"); return J({ ok: true }); }
  const reqs = await mailReqs(kv, now);
  if (req.method === "POST") { // {op:"allow", id} = 그 요청만 연결 (예전 연결은 끊긴다) · {op:"deny"} = 기다리는 요청 모두 지우기
    const b = (await req.json().catch(() => null)) || {};
    if (b.op === "deny") { await kv.delete("mailead:req"); return J({ ok: true }); }
    if (b.op === "revive") { // 잘못 거른 메일 되살리기: 표시만 해 두면 스크립트가 다음 번(10분 안)에 문의함에 넣는다
      const d = (await kv.get("mailead:drop", "json").catch(() => null)) || [], x = d.find((v) => v.tid === b.tid);
      if (!x) { const s = await mailSpam(kv, now), y = s.find((v) => v.tid === b.tid); if (!y) return J({ error: "gone" }); y.rv = now; await spamPut(kv, s); return J({ ok: true }); }
      x.rv = now; await kv.put("mailead:drop", JSON.stringify(d), { expirationTtl: MAIL_DROP_MS / 1000 }); return J({ ok: true }); }
    if (b.op === "go") { // 바로 보내기 주소 (빈 값 = 끄기). 불러 봐서 답이 올 때만 저장한다
      if (!mailOn(c)) return J({ error: "nolink" }); if (!String(b.url || "").trim()) { delete c.go; await kv.put("mailead:cfg", JSON.stringify(c)); return J({ ok: true }); }
      const g = mailGoId(b.url); if (!g) return J({ error: "url" }); const t = await mailGo(g, { t: 1 }, 25e3); if (!t || !t.ok) return J({ error: t ? "unlinked" : "access" });
      c.go = g; await kv.put("mailead:cfg", JSON.stringify(c)); return J({ ok: true }); }
    if (b.op !== "allow") return J({ error: "op" });
    const r = reqs.find((x) => x.id === b.id); if (!r) return J({ error: "gone" });
    await kv.put("mailead:cfg", JSON.stringify({ hash: r.hash, at: now, n: 0 })); await kv.delete("mailead:req");
    return J({ ok: true });
  }
  const drop = ((await kv.get("mailead:drop", "json").catch(() => null)) || []).filter((x) => now - x.seen < MAIL_DROP_MS);
  return J({ drop, spam: await mailSpam(kv, now), old: !!c.hash && !!c.seen && (c.v || 1) < MAIL_V, on: !!c.hash, go: !!c.go, at: c.at, seen: c.seen, n: c.n || 0, last: c.last, reqs: reqs.map(({ id, code, at, exp }) => ({ id, code, at, exp })) });
}
// 관리자 문의함 '메일로 보내기' [mail]: 보낼 글을 KV mailead:o:<번호> 에 넣고 mailead:oflag 를 바꾸면, Gmail 스크립트(outbox)가 1분마다 가져가 보내고 결과를 알려 준다.
// 두 번 보내지 않는 책임은 스크립트의 표시(s:<번호>)에 있다 — 여기서 같은 글을 여러 번 내줘도 한 번만 나간다. 하루 넘게 못 보낸 글은 뒤늦게 나가지 않게 실패로 바꾼다.
const mailOn = (c) => !!(c && c.hash && c.seen && Date.now() - c.seen < 864e5);
const MAIL_DROP_MS = 60 * 864e5;
// 답장에 붙이는 파일: KV mailead:f:<번호>(파일, 이틀) · mailead:fm:<번호>(이름 · 크기 · 어느 문의). Gmail 은 모두 합쳐 25MB(부풀린 크기)까지라 원본 18MB 로 막는다
const MAIL_FMAX = 18 * 1048576, MAIL_FBAD = /\.(ade|adp|apk|appx|bat|cab|chm|cmd|com|cpl|dll|dmg|exe|hta|img|ins|iso|isp|jar|jse?|lib|lnk|mde|ms[cipx]|msix|mst|nsh|pif|ps1|scr|sct|shb|sys|vb[es]?|vhd|vxd|ws[cfh]|xll)$/i;
async function leadMailFile(req, kv, url, only3d) { // 관리자에서 고른 파일 받아 두기 (보내기를 누를 때까지 아무 데도 가지 않는다)
  const id = url.searchParams.get("id") || "", name = String(url.searchParams.get("name") || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 150);
  const L = /^[\w-]{6,40}$/.test(id) ? await kv.get("lead:" + id, "json") : null; if (!L) return J({ error: "none" }); if (only3d && !is3dLead(L)) return J({ error: "perm" });
  if (!name || MAIL_FBAD.test(name)) return J({ error: "type" }); if (+(req.headers.get("content-length") || 0) > MAIL_FMAX) return J({ error: "big" });
  const buf = await req.arrayBuffer(); if (!buf.byteLength) return J({ error: "empty" }); if (buf.byteLength > MAIL_FMAX) return J({ error: "big" });
  const dk = "mailead:fday:" + new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), sum = (parseInt(await kv.get(dk), 10) || 0) + buf.byteLength; if (sum > LEAD_BIG_DAY) return J({ error: "day" });
  const f = rid(16), meta = { lead: id, name, size: buf.byteLength }; await kv.put(dk, String(sum), { expirationTtl: 2 * 86400 });
  await kv.put("mailead:f:" + f, buf, { expirationTtl: 2 * 86400 }); await kv.put("mailead:fm:" + f, JSON.stringify(meta), { expirationTtl: 2 * 86400 });
  return J({ ok: true, f, name, size: meta.size });
}
// ── 손님이 메일에 붙인 파일(7판부터) ── 스크립트가 이름 · 크기를 알려 주면 lead.mail.att [{n(51~90), k(메일 번호.차례), t(대화), name, size, at}] 에 적고, 파일은 가져온 뒤 leadfile:<문의>-<n> 에 90일 둔다 (원본은 Gmail 에 그대로).
// 가져오기 부탁 KV mailead:g:<문의> → outbox 답의 get 으로 스크립트에 건넨다. 가져온 결과 KV mailead:a:<문의> {f: {n: 때}, e: {n: 까닭}}. 스팸함 메일의 파일은 가져오지 않는다.
const ATT_MAX = 20 * 1048576, ATT_TTL = 90 * 86400, ATT_DAY = 200 * 1048576;
const attBad = (a) => (MAIL_FBAD.test(a.name) ? "type" : a.size > ATT_MAX ? "big" : "");
async function mailAttSt(kv, id) { const [a, g] = await Promise.all([kv.get("mailead:a:" + id, "json").catch(() => null), kv.get("mailead:g:" + id).catch(() => null)]); return { f: (a && a.f) || {}, e: (a && a.e) || {}, wait: !!g }; }
function mailAttPut(L, tid, list) { // 새로 알게 된 파일만 더한다. 달라졌으면 true
  if (!Array.isArray(list) || (L.mail && L.mail.spam)) return false;
  const old = (L.mail && L.mail.att) || [], out = old.slice(); let n = Math.max(50, ...old.map((a) => a.n));
  for (const x of list.slice(0, 20)) { const k = String((x && x.k) || ""), name = String((x && x.name) || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 150) || "이름 없는 파일";
    if (!/^[\w-]{4,40}\.\d{1,2}$/.test(k) || out.length >= 30 || n >= 90 || out.some((a) => a.k === k)) continue; out.push({ n: ++n, k, t: tid, name, size: Math.max(0, Math.round(+x.size || 0)), at: Math.max(0, Math.round(+x.at || 0)) }); }
  if (out.length === old.length) return false; L.mail = { ...(L.mail || {}), att: out }; return true;
}
async function mailAttAsk(kv, ids, now) { for (const id of new Set(ids)) await kv.put("mailead:g:" + id, JSON.stringify({ at: now }), { expirationTtl: 86400 }); if (ids.length) await kv.put("mailead:oflag", String(now)); }
async function mailAttWant(kv) { // 스크립트에 건넬 '가져올 파일' (한 번에 문의 5건)
  const all = await listJson(kv, "mailead:g:", 100), get = [];
  for (const g of all.slice(0, 5)) { const L = await kv.get("lead:" + g.id, "json"), st = await mailAttSt(kv, g.id), files = ((L && L.mail && !L.mail.spam && L.mail.att) || []).filter((a) => !st.f[a.n] && (g.all || !st.e[a.n]) && !attBad(a)).map(({ n, k, t, name, size }) => ({ n, k, t, name, size }));
    if (files.length) get.push({ id: g.id, files }); else await kv.delete("mailead:g:" + g.id); }
  return { get, more: all.length > 5 };
}
async function mailAttIn(req, env, kv, now) { // 스크립트가 보낸 파일 하나: 문의에 적힌 그 파일일 때만 받는다
  const q = new URL(req.url).searchParams, id = q.get("id") || "", n = +q.get("n"), L = /^[\w-]{6,40}$/.test(id) ? await kv.get("lead:" + id, "json") : null, a = L && L.mail && !L.mail.spam && (L.mail.att || []).find((x) => x.n === n && x.k === q.get("k"));
  if (!a || attBad(a)) return QJ({ error: "none" }, 404); if (+(req.headers.get("content-length") || 0) > ATT_MAX) return QJ({ error: "big" }, 413);
  const buf = await req.arrayBuffer(); if (!buf.byteLength || buf.byteLength > ATT_MAX) return QJ({ error: "size" }, 413);
  const dk = "mailead:aday:" + new Date(now + 9 * 3600e3).toISOString().slice(0, 10), sum = (parseInt(await kv.get(dk), 10) || 0) + buf.byteLength; if (sum > ATT_DAY) return QJ({ error: "day" }, 429);
  await vfPut(env, kv, "leadfile:" + id + "-" + n, buf, { name: a.name, size: buf.byteLength, type: "" }, { expirationTtl: ATT_TTL }); await kv.put(dk, String(sum), { expirationTtl: 2 * 86400 }).catch(() => {});
  return QJ({ ok: true });
}
async function mailAttDone(kv, b, now) { const id = String(b.id || ""); if (!/^[\w-]{6,40}$/.test(id) || !(await kv.get("lead:" + id))) return QJ({ ok: true });
  const st = await mailAttSt(kv, id), N = (v) => (Array.isArray(v) ? v : []).map(Number).filter((n) => n > 50 && n <= 90); for (const n of N(b.ok)) { st.f[n] = now; delete st.e[n]; } for (const n of N(b.bad)) if (!st.f[n]) st.e[n] = 1;
  await kv.put("mailead:a:" + id, JSON.stringify({ f: st.f, e: st.e }), { expirationTtl: ATT_TTL }); if (!b.part) await kv.delete("mailead:g:" + id); return QJ({ ok: true }); }
// 화면에서 바로 열어도 되는 파일인지 파일 속을 보고 정한다: 사진(JPG · PNG · GIF · WEBP), PDF, 글(TXT · CSV)
function fileView(buf, name) {
  const h = new Uint8Array(buf.slice(0, 16)), t = String.fromCharCode(...h);
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return { type: "image/jpeg", body: buf }; if (t.startsWith("\x89PNG")) return { type: "image/png", body: buf }; if (t.startsWith("GIF8")) return { type: "image/gif", body: buf };
  if (t.startsWith("RIFF") && t.slice(8, 12) === "WEBP") return { type: "image/webp", body: buf }; if (t.startsWith("%PDF-")) return { type: "application/pdf", body: buf };
  if (!/\.(txt|csv)$/i.test(name) || buf.byteLength > 3e6) return null;
  let s; try { s = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { s = new TextDecoder("euc-kr").decode(buf); } return { type: "text/plain; charset=utf-8", body: s };
}
// Gmail 초안: 스크립트가 10분마다 알려 주는 초안 가운데 문의와 확실히 짝이 맞는 것만 KV mailead:drafts {<초안 번호>: {lead, mid, at, cc?, subject, body, files, inl, rich}} 에 둔다.
// 짝: 답장 초안은 같은 대화 + 받는 사람이 그 손님 한 명, 새 메일 초안은 받는 주소의 문의가 딱 하나일 때. 참조 · 받는 사람이 더 있으면 내용을 받지 않고 표시만(cc).
async function mailDrafts(kv, b) {
  const all = (await kv.get("mailead:drafts", "json").catch(() => null)) || {}, was = JSON.stringify(all), S = (v, n) => String(v ?? "").replace(/\u0000/g, "").slice(0, n), okId = (v) => /^[\w:-]{4,60}$/.test(v || "");
  if (b.op === "draftput") { // 짝이 맞은 초안의 글
    for (const r of (Array.isArray(b.items) ? b.items : []).slice(0, 20)) { const x = r && all[r.id]; if (!x || x.mid !== r.mid) continue;
      x.subject = S(r.subject, 150).replace(/\s+/g, " ").trim(); x.body = S(r.body, 8001).trim(); if (x.body.length > 8000) { x.body = x.body.slice(0, 8000); x.long = 1; } else delete x.long;
      x.files = (Array.isArray(r.files) ? r.files : []).slice(0, 30).map((f) => ({ name: S(f && f.name, 150), size: Math.max(0, Math.round(+(f && f.size) || 0)) })); x.inl = Math.min(99, Math.max(0, +r.inl || 0)); x.rich = r.rich ? 1 : 0; }
    if (JSON.stringify(all) !== was) await kv.put("mailead:drafts", JSON.stringify(all)); return QJ({ ok: true }); }
  const next = {}, want = []; let open;
  for (const r of (Array.isArray(b.items) ? b.items : []).slice(0, 60)) {
    if (!r || !okId(r.id) || !okId(r.mid)) continue; const to = (Array.isArray(r.to) ? r.to : []).slice(0, 10).map((a) => S(a, 120).toLowerCase()), one = to.length === 1 && !r.cc; if (!to.length) continue;
    let lead = "";
    if (r.nw) { open = open || (await listJson(kv, "lead:", 500)).filter((l) => l.email && l.status !== "lost" && !NO_ANS(l)); const hit = open.filter((l) => to.includes(l.email.trim().toLowerCase())); if (hit.length === 1) lead = hit[0].id; }
    else if (/^[\w-]{6,40}$/.test(r.tid || "")) { const m = await kv.get("mailead:t:" + r.tid, "json"), L = m && (await kv.get("lead:" + m.id, "json")); if (L && to.includes(String(L.email || "").trim().toLowerCase())) lead = m.id; }
    if (!lead) continue; const o = all[r.id], x = { lead, mid: r.mid, at: Math.round(+r.at || 0), ...(r.nw ? { nw: 1 } : {}) };
    if (!one) x.cc = 1; else if (o && o.mid === r.mid && typeof o.body === "string") Object.assign(x, { subject: o.subject, body: o.body, files: o.files, inl: o.inl, rich: o.rich, ...(o.long ? { long: 1 } : {}) }); else want.push(r.id);
    next[r.id] = x;
  }
  if (JSON.stringify(next) !== was) await kv.put("mailead:drafts", JSON.stringify(next));
  return QJ({ ok: true, want });
}
// Gmail 초안의 링크는 https://www.google.com/url?q=<원래 주소>&source=gmail&… 로 감싸여 온다 → q 가 https 로 시작할 때만 원래 주소로 되돌린다. "주소 <같은 주소>"가 되면 하나만 남긴다. 나머지 글은 그대로.
// 불러올 때(mailDraftOf)와 보낼 때(leadMailQueue) 두 번 한다. 저장된 초안(mailead:drafts)과 Gmail 의 초안은 바꾸지 않는다.
function unGoogle(text) {
  const one = (s) => { // 감싼 주소 하나 → 원래 주소. 뒤에 붙은 문장 부호 · 조사는 남긴다. 풀 수 없으면 null
    const m = s.match(/[?&](?:amp;)?q=([^&#]*)/i); if (!m || !/^https?:\/\/(?:www\.)?google\.com\/url\?/i.test(s)) return null;
    const last = m.index + m[0].length === s.length, tail = (s.match(last ? /[)\].,;!?']+$/ : /(?:[^\x00-\x7f]|[)\].,;!?'])+$/) || [""])[0];
    let u; try { u = decodeURIComponent(last && tail ? m[1].slice(0, -tail.length) : m[1]); } catch { return null; }
    if (!/^https:\/\/[^/\s]/i.test(u)) return null; u = u.replace(/[\s<>"]/g, encodeURIComponent); const in2 = one(u);
    return in2 ? [in2[0] + in2[1], tail] : [u, tail]; };
  const key = (u) => { let k = u; try { k = decodeURIComponent(u); } catch { /* 그대로 */ } return k.replace(/^https?:\/\//i, "").replace(/\/+$/, ""); };
  let out = "", at = 0; text = String(text);
  for (const m of text.matchAll(/(<)?(https?:\/\/(?:www\.)?google\.com\/url\?[^\s<>"]+)(>)?/gi)) {
    const r = one(m[2]), box = m[1] && m[3]; out += text.slice(at, m.index); at = m.index + m[0].length;
    if (!r) { out += m[0]; continue; }
    const see = box ? out.slice(-2100).match(/(\S+)([ \t]*\n?[ \t]*)$/) : null, a = see && see[1].match(/(?:https?:\/\/|(?<![\w.-])[\w-][\w.-]*\.[a-z]{2,}).*$/i); // 바로 앞에 보이는 주소
    if (a && key(a[0]) === key(r[0])) out = out.slice(0, -(a[0].length + see[2].length)) + r[0]; else out += (m[1] || "") + r[0] + r[1] + (m[3] || ""); }
  return out + text.slice(at);
}
// 한 문의에 띄울 초안: 우리 마지막 답장보다 뒤에 쓴 것이 딱 하나일 때만 글을 준다. 여럿이면 many, 답장보다 옛 것이면 old, 참조가 있으면 cc 로 알리기만
function mailDraftOf(all, L, id) {
  const out = leadIO(L).said, a = Object.entries(all || {}).filter(([, x]) => x.lead === id && (x.cc || typeof x.body === "string")), live = a.filter(([, x]) => x.at > out);
  if (!live.length) return a.length ? { old: Math.max(...a.map(([, x]) => x.at)) } : undefined;
  if (live.length > 1) return { many: live.length }; const [did, x] = live[0]; if (x.cc) return { cc: 1, at: x.at }; if (x.long) return { long: 1, at: x.at }; if (x.body.length < 5 && !(x.files || []).length) return undefined;
  return { id: did, mid: x.mid, at: x.at, t: unGoogle(x.body), s: x.subject, files: x.files || [], inl: x.inl || 0, rich: x.rich || 0, ...(x.nw ? { nw: 1 } : {}), ...(out && out > leadIO(L).in ? { fu: 1 } : {}) }; // fu = 마지막 말이 우리 것인데 그 뒤에 쓴 초안 = 다시 여쭙는 글
}
// 손님의 마지막 말 뒤에 우리가 이미 답한 때 (없으면 0). 보내기 전에 한 번 더 확인하는 기준
const mailSaid = (L) => { const t = leadIO(L), at = Math.max(t.said, L.ansAt || 0); return at > t.in ? at : 0; };
async function leadMailQueue(kv, id, L, m, who, now = Date.now()) {
  const to = String(L.email || "").trim().toLowerCase(), body = unGoogle(String(m.body || "").replace(/\r/g, "").slice(0, 40000)).trim().slice(0, 8000), subject = String(m.subject || "").replace(/\s+/g, " ").trim().slice(0, 150) || "유어팀입니다. 문의 주신 내용 답변드립니다";
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(to)) return J({ error: "email" });
  if (body.length < 5) return J({ error: "short" });
  if (/\[[^\]\n]*\/[^\]\n]*\]/.test(subject + "\n" + body)) return J({ error: "blank" }); // '[별도/포함]' 처럼 고르지 않은 빈칸이 남은 글
  const c = await kv.get("mailead:cfg", "json"); if (!mailOn(c)) return J({ error: "nolink" });
  if ((L.mails || []).some((x) => x.st === "wait" && now - x.at < 864e5)) return J({ error: "wait" });
  const said = mailSaid(L); if (said && +m.again !== said) return J({ error: "again", at: said }); // 이미 답한 손님: 그 답을 보고 다시 눌렀을 때만(again = 그 답의 때)
  const files = [], fs = Array.isArray(m.files) ? m.files.slice(0, 10) : []; let draft = null, size = 0;
  if ((fs.length || m.draft) && (c.v || 1) < MAIL_V2) return J({ error: "oldscript" }); // 옛 스크립트는 파일을 빼고 보내므로 아예 막는다
  for (const f of fs) { const x = /^\w{16}$/.test(f) && (await kv.get("mailead:fm:" + f, "json")); if (!x || x.lead !== id) return J({ error: "file" }); files.push({ f, name: x.name, size: x.size }); size += x.size; }
  if (m.draft) { const all = (await kv.get("mailead:drafts", "json").catch(() => null)) || {}, x = all[m.draft.id]; if (!x || x.lead !== id || x.mid !== m.draft.mid) return J({ error: "draft" });
    draft = { id: String(m.draft.id), mid: x.mid, files: x.files || [], ...(x.nw ? { nw: 1 } : {}) }; // nw = 새 메일로 쓴 초안: 손님 메일에 이어 붙이지 않고 그 제목으로 새로 보낸다
 for (const f of draft.files) size += f.size; }
  if (size > MAIL_FMAX) return J({ error: "big" });
  const oid = rid(16), names = [...(draft ? draft.files : []), ...files].map((f) => f.name);
  await kv.put("mailead:o:" + oid, JSON.stringify({ lead: id, to, subject, body, tid: (!(draft && draft.nw) && L.mail && L.mail.tid) || "", at: now, base: Math.max(leadIO(L).said, leadIO(L).in), ...(files.length ? { files } : {}), ...(draft ? { draft } : {}) }), { expirationTtl: 7 * 86400 });
  L.mails = [...(L.mails || []), { id: oid, at: now, t: body, by: who, st: "wait", ...(names.length ? { files: names } : {}) }].slice(-20); L.updatedAt = now;
  await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); await kv.put("mailead:oflag", String(now));
  const r = c.go && !m.later ? await mailGo(c.go, { id: oid }, 25e3) : null, h = L.mails[L.mails.length - 1]; // 바로 보내기: 실패하면 1분마다 도는 쪽이 보낸다
  if (r && r.done) { h.st = r.ok ? "sent" : "fail"; if (r.ok) h.sentAt = Date.now(); else h.err = String(r.err || "").slice(0, 200);
    const out = r.ok ? h.sentAt : Math.min(Date.now(), Math.max(0, Math.round(+r.said || 0))); if (out) L.mail = { ...(L.mail || {}), out: Math.max((L.mail && L.mail.out) || 0, out) };
    // 결과는 mailDone 도 적지만, KV 는 다른 곳에서 쓴 값이 1분쯤 늦게 보여서 여기서도 적는다 (같은 이름은 1초에 한 번만 쓸 수 있어 한 번 더 해 본다)
    const put = () => kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); await put().catch(() => new Promise((ok) => setTimeout(ok, 1200)).then(put)).catch(() => {}); }
  return J({ ok: true, lead: L, fast: !!(r && r.done) });
}
// 구글 앱스 스크립트 웹 앱 부르기 (8판부터). 주소 전체가 아니라 배포 번호만 저장해, script.google.com 말고는 부르지 않는다
const mailGoId = (u) => (String(u || "").trim().match(/^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|a\/[\w.-]+\/macros|macros)\/s\/([\w-]{20,200})\/exec$/) || [])[1] || "";
async function mailGo(id, body, ms) {
  try { const r = await fetch(`https://script.google.com/macros/s/${id}/exec`, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return r.ok ? JSON.parse((await r.text()).slice(0, 2000)) : null; } catch { return null; }
}
async function mailOut(env, kv, b, now) {
  if (b.op === "outbox") {
    if (b.go) { const g = String(b.go), x = /^\w{16}$/.test(g) && (await kv.get("mailead:o:" + g, "json")), ok = x && now - x.at < 36e5; // 바로 보내기: 그 글 하나만
      return QJ({ ok: true, items: ok ? [{ id: g, to: x.to, subject: x.subject, body: x.body, tid: x.tid, base: x.base || 0, files: x.files || [], draft: x.draft || null }] : [], own: MAIL_RULES.own }); }
    const flag = (await kv.get("mailead:oflag")) || ""; if (!flag || (flag === String(b.seen || "") && now - +flag > 5 * 6e4 && Math.floor(now / 6e4) % 30)) return QJ({ ok: true, flag, items: [] }); // 새로 보낼 게 없으면 목록을 읽지 않는다 (KV 목록 읽기 한도). 5분은 KV 가 늦게 보일 때를 위한 여유, 30분마다 한 번은 놓친 것이 없는지 다시 본다
    const items = []; for (const { id, ...x } of await listJson(kv, "mailead:o:", 20)) { if (now - x.at > 864e5) await mailDone(env, kv, id, x, false, "하루 넘게 Gmail 연결이 멈춰 보내지 못했습니다.", now); else if (!((x.files || x.draft) && (+b.v || 1) < MAIL_V2)) items.push({ id, to: x.to, subject: x.subject, body: x.body, tid: x.tid, base: x.base || 0, files: x.files || [], draft: x.draft || null }); }
    return QJ({ ok: true, flag, items, own: MAIL_RULES.own, ...((+b.v || 1) >= MAIL_V7 ? await mailAttWant(kv) : {}) });
  }
  const id = String(b.id || ""), x = /^\w{16}$/.test(id) && (await kv.get("mailead:o:" + id, "json"));
  if (b.op === "mfile") { const f = x && (x.files || []).find((v) => v.f === b.f), v = f && (await kv.get("mailead:f:" + f.f, "arrayBuffer")); // 보낼 글에 붙은 파일만 내준다
    return v ? new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } }) : QJ({ error: "none" }, 404); }
  if (x) await mailDone(env, kv, id, x, !!b.ok, String(b.err || "").slice(0, 200), now, Math.min(now, Math.max(0, Math.round(+b.said || 0))));
  return QJ({ ok: true });
}
async function mailDone(env, kv, oid, x, ok, err, now, said = 0) { // said = Gmail 에서 찾은, 우리가 이미 답한 때 (그래서 보내지 않고 멈춤)
  if (ok) { for (const f of x.files || []) await Promise.all([kv.delete("mailead:f:" + f.f), kv.delete("mailead:fm:" + f.f)]).catch(() => {}); // 실패하면 다시 보낼 수 있게 이틀 동안 둔다
    if (x.draft) { const all = (await kv.get("mailead:drafts", "json").catch(() => null)) || {}; if (all[x.draft.id]) { delete all[x.draft.id]; await kv.put("mailead:drafts", JSON.stringify(all)); } } }
  const L = await kv.get("lead:" + x.lead, "json"); if (L && said) L.mail = { ...(L.mail || {}), out: Math.max((L.mail && L.mail.out) || 0, said) };
  if (L) { const h = (L.mails || []).find((v) => v.id === oid); if (h) { h.st = ok ? "sent" : "fail"; if (ok) h.sentAt = now; else h.err = err; }
    if (ok) L.mail = { ...(L.mail || {}), out: Math.max((L.mail && L.mail.out) || 0, now) }; L.updatedAt = now;
    await kv.put("lead:" + x.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL }); }
  await kv.delete("mailead:o:" + oid);
  if (!ok) await ownerAlert(env, `🚨 메일이 나가지 않았어요 · ${(L && L.name) || "손님"}님: ${err || "알 수 없는 오류"}`, "inbox/" + x.lead).catch(() => {});
}
// 5판 스크립트가 한 번 보내는 바로잡기: 다른 분께 전달만 한 메일을 답장(mail.out)으로 센 문의를 고친다. rows = [{tid, out: 손님께 마지막으로 답한 때, who: 손님 주소}]
// 상태 · ansAt(답장했어요) · followAt(연락했어요) · 고친 때는 건드리지 않고, 알림도 보내지 않는다(다음 미답변 알림이 모아서 한 통). 관리자에서 보낸 답장으로 적힌 때는 지킨다.
async function mailFix(kv, rows, now) {
  const list = (Array.isArray(rows) ? rows : []).slice(0, 250).filter((r) => r && /^[\w-]{6,40}$/.test(r.tid || "")), by = new Map();
  const ms = await Promise.all(list.map((r) => kv.get("mailead:t:" + r.tid, "json").catch(() => null)));
  list.forEach((r, i) => { const m = ms[i]; if (m && m.id) by.set(m.id, [...(by.get(m.id) || []), { tid: r.tid, m, out: Math.min(now, Math.max(0, Math.round(+r.out || 0))), who: Array.isArray(r.who) ? r.who.map(String) : [] }]); });
  let n = 0;
  for (const [id, g] of by) {
    const L = await kv.get("lead:" + id, "json"); if (!L || !L.mail) continue; // 관리자에서 지운 문의
    const em = String(L.email || "").trim().toLowerCase();
    for (const x of g) if (em && !x.who.includes(em)) x.out = Math.max(x.out, x.m.out || 0); // 문의함의 손님 주소가 안 보이는 대화는 누가 손님인지 모르니 그대로 둔다
    const was = L.mail.out || 0, right = Math.max(0, ...g.map((x) => x.out), ...(L.mails || []).filter((v) => v.st === "sent").map((v) => v.sentAt || v.at || 0));
    const out = was > Math.max(...g.map((x) => x.m.out || 0)) ? Math.max(was, right) : right;
    if (out !== was) { L.mail = { ...L.mail, out }; await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); n++; }
    for (const x of g) if (x.out !== (x.m.out || 0)) await kv.put("mailead:t:" + x.tid, JSON.stringify({ ...x.m, out: x.out }), { expirationTtl: LEAD_TTL });
  }
  return QJ({ ok: true, n });
}
async function leadMail(req, env, now = Date.now()) {
  const kv = store(env); if (!kv) return QJ({ error: "kv" }, 503);
  const key = (String(req.headers.get("authorization") || "").match(/^Bearer (\w{20,80})$/) || [])[1], c = key && (await kv.get("mailead:cfg", "json"));
  if (!key) return QJ({ error: "key" }, 401);
  const hash = await sha(enc.encode(key));
  if (!c || !c.hash || !same(hash, c.hash)) { // 아직 허용되지 않은 열쇠: 연결 요청만 받고, 나머지는 모두 막는다
    if (+(req.headers.get("content-length") || 0) > 300) return QJ({ error: "key" }, 401);
    let q; try { q = JSON.parse((await req.text()).slice(0, 300)); } catch { q = null; }
    if (q && q.op === "pair" && /^[0-9a-f]{64}$/.test(key)) return mailPair(kv, hash, now);
    return (await mailReqs(kv, now)).some((r) => r.hash === hash) ? QJ({ error: "wait" }, 403) : QJ({ error: "key" }, 401);
  }
  if (new URL(req.url).pathname.endsWith("/file")) return mailAttIn(req, env, kv, now);
  const raw = await req.text(); if (raw.length > 5e5) return QJ({ error: "big" }, 413);
  let b; try { b = JSON.parse(raw); } catch { return QJ({ error: "json" }, 400); }
  if (!b || typeof b !== "object") return QJ({ error: "json" }, 400);
  if (b.op === "hello") { const v = Math.max(1, Math.min(99, Math.round(+b.v || 1))); if (!c.seen || c.down || now - c.seen > 3 * 3600e3 || (c.v || 1) !== v) { c.seen = now; c.v = v; delete c.down; await kv.put("mailead:cfg", JSON.stringify(c)); } // 살아 있다는 표시는 3시간에 한 번만 쓴다
    return QJ({ ok: true, rules: MAIL_RULES, revive: v >= 2 ? [...(await mailSpam(kv, now)), ...((await kv.get("mailead:drop", "json").catch(() => null)) || [])].filter((x) => x.rv && !x.gone).map((x) => x.tid).slice(0, 20) : [] }); }
  if (b.op === "outbox" || b.op === "outdone" || b.op === "mfile") return mailOut(env, kv, b, now);
  if (b.op === "drafts" || b.op === "draftput") return mailDrafts(kv, b);
  if (b.op === "fix") return mailFix(kv, b.rows, now);
  if (b.op === "attdone") return mailAttDone(kv, b, now);
  if (!["sync", "outs", "atts"].includes(b.op)) return QJ({ error: "op" }, 400);
  const S = (v, n) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n), T = (v) => { const t = Math.round(+v || 0); return t > 0 && t <= now + 6e5 ? Math.min(t, now) : 0; };
  const hideL = (v) => v.replace(/(?:https?:\/\/|www\.)([^\s\/<>"')]+)[^\s<>"')]*/gi, (_, h) => `[링크 숨김: ${h.replace(/\./g, "(.)")}]`);
  const tidOk = (t) => /^[\w-]{6,40}$/.test(t), link = (u) => (/^https:\/\/mail\.google\.com\//.test(u || "") ? S(u, 300) : ""), save = (id, L) => kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL });
  const mapPut = (tid, m) => kv.put("mailead:t:" + tid, JSON.stringify(m), { expirationTtl: LEAD_TTL });
  // Gmail 에서 직접 보낸 답장의 글(6판부터) → L.mail.outs [{id, at, t, f}] 최근 10통. 손님이 시작한 대화(base)이거나 받는 사람에 손님 주소가 있는 것만 받는다.
  // 문의함에서 보낸 글(mails)과 겹치는 것은 화면(gmOuts)이 뺀다
  const outsOf = (r) => (Array.isArray(r && r.outs) ? r.outs : []).slice(-10).map((o) => ({ id: S(o && o.id, 40), at: T(o && o.at), t: unGoogle(S(o && o.t, 4100)), f: (Array.isArray(o && o.files) ? o.files : []).slice(0, 10).map((f) => S(f, 120)).filter(Boolean), to: (Array.isArray(o && o.to) ? o.to : []).map((a) => S(a, 120).toLowerCase()) })).filter((o) => /^[\w-]{4,40}$/.test(o.id) && o.at && (o.t || o.f.length));
  const outsAt = (r) => Math.max(0, ...outsOf(r).map((o) => o.at));
  const outsPut = (L, r) => { const em = String(L.email || "").trim().toLowerCase(), all = em && Array.isArray(r && r.base) && r.base.some((a) => S(a, 120).toLowerCase() === em), ok = outsOf(r).filter((o) => em && (all || o.to.includes(em))); if (!ok.length) return false;
    const by = new Map(((L.mail && L.mail.outs) || []).map((o) => [o.id, o])); for (const { id, at, t, f } of ok) by.set(id, { id, at, t, ...(f.length ? { f } : {}) });
    L.mail = { ...(L.mail || {}), outs: [...by.values()].sort((a, z) => a.at - z.at).slice(-10) }; return true; };
  if (b.op === "outs") { let n = 0; // 이미 문의와 이어진 대화의 답장 글만 채운다. 때 · 상태 · 고친 때는 건드리지 않는다
    for (const r of (Array.isArray(b.rows) ? b.rows : []).slice(0, 40)) { const tid = S(r && r.tid, 60), at = outsAt(r), m = at && tidOk(tid) && (await kv.get("mailead:t:" + tid, "json")); if (!m || at <= (m.t || 0)) continue;
      const L = await kv.get("lead:" + m.id, "json"); if (L && outsPut(L, r)) { await save(m.id, L); n++; } await mapPut(tid, { ...m, t: at }); }
    return QJ({ ok: true, n }); }
  const want = []; // 새로 알게 된 첨부가 있어 파일을 가져올 문의
  if (b.op === "atts") { // 이미 등록된 문의의 첨부 이름을 한 번 채운다. 진행 중이고 30일 안의 문의만 파일도 바로 가져온다 (나머지는 관리자에서 누를 때)
    for (const r of (Array.isArray(b.rows) ? b.rows : []).slice(0, 40)) { const tid = S(r && r.tid, 60), m = tidOk(tid) && (await kv.get("mailead:t:" + tid, "json")), L = m && (await kv.get("lead:" + m.id, "json")); if (!L || !mailAttPut(L, tid, r.atts)) continue;
      await save(m.id, L); if (!["done", "lost"].includes(L.status) && now - Math.max(L.at || 0, (L.mail && L.mail.in) || 0) < 30 * 864e5) want.push(m.id); }
    await mailAttAsk(kv, want, now); return QJ({ ok: true, n: want.length }); }
  const tellOwner = async (text, to) => { for (let i = 0; i < 2; i++) { const ok = await ownerAlert(env, text, to, 500).catch(() => []); if (!ok.length || ok.some(Boolean)) return; } }; // 못 보냈으면 바로 한 번 더
  let open; // 같은 이메일의 진행 중 문의 (홈페이지로 먼저 문의한 손님) — 필요할 때 한 번만 읽는다
  const find = async (mails, before) => { open = open || (await listJson(kv, "lead:", 200)).filter((l) => l.email && ["new", "quoted"].includes(l.status) && !NO_ANS(l) && now - l.at < 60 * 864e5);
    return open.find((l) => mails.includes(l.email.toLowerCase()) && l.at <= before); };
  const touch = (L, tid, x, more) => { const m = L.mail || {}; L.mail = { ...m, tid, url: x.url || m.url || "", in: Math.max(m.in || 0, x.in), out: Math.max(m.out || 0, x.out), ...more }; L.updatedAt = now; };
  // 이미 등록된 문의에 온 답장도 알린다: 새 메일이 있고(prev 뒤), 그 뒤로 우리가 답하지 않았고, 6시간 안에 온 것만. 한 메일은 한 번만(mapPut 의 in 이 앞으로 가므로)
  const hits = [], back = [], again = (id, L, x, prev) => { if (b.backfill || x.in <= prev || now - x.in >= MAIL_TELL_MS || leadIO(L).out >= x.in) return; const o = back.find((y) => y.id === id);
    const t = skipHi(hideL(S((x.more && x.more.last) || (x.r && x.r.subject), 300))).slice(0, 120), row = { id, name: L.name || L.email || "이름 없음", t, at: x.in }; if (!o) back.push(row); else if (o.at < x.in) Object.assign(o, row); };
  const ids = [], fresh = [], known = async (tid, x) => { // 이미 아는 대화 → 달라진 때만 고친다. 관리자가 지운 문의는 다시 만들지 않는다
    const m = await kv.get("mailead:t:" + tid, "json"); if (!m) return false; ids.push(tid);
    const t = outsAt(x.r), moved = x.in > (m.in || 0) || x.out > (m.out || 0), said = t > (m.t || 0); if (!moved && !said) return true;
    const L = await kv.get("lead:" + m.id, "json"); if (L) { if (moved) touch(L, tid, x, x.more); if (said) outsPut(L, x.r); if (mailAttPut(L, tid, x.r && x.r.atts)) want.push(m.id); await save(m.id, L); again(m.id, L, x, m.in || 0); }
    await mapPut(tid, { id: m.id, in: Math.max(m.in || 0, x.in), out: Math.max(m.out || 0, x.out), t: Math.max(m.t || 0, t) }); return true; };
  const join = async (l, tid, x, more) => { const { id, ...L } = l; touch(L, tid, x, more); outsPut(L, x.r); if (mailAttPut(L, tid, x.r && x.r.atts)) want.push(id); Object.assign(l, L); await save(id, L); again(id, L, x, 0); await mapPut(tid, { id, in: x.in, out: x.out, t: outsAt(x.r) }); ids.push(tid); };
  for (const r of (Array.isArray(b.threads) ? b.threads : []).slice(0, 20)) {
    const tid = S(r && r.tid, 60); if (!tidOk(tid)) continue;
    const spam = r.spam === true, off = (v) => (spam ? hideL(v) : v); // 스팸함 메일의 주소는 눌러도 열리지 않게 바꾼다
    const email = S(r.email, 120).toLowerCase(), text = off(S(r.text, 3500)), subject = off(S(r.subject, 200)), at = T(r.at) || now, last = off(S(r.last, 300));
    const x = { in: T(r.in), out: T(r.out), url: link(r.url), more: last ? { last } : {}, r };
    if (await known(tid, x)) continue;
    const same1 = email && !spam && (await find([email], at)); /* 스팸함 메일은 남의 주소를 흉내 냈을 수 있어 다른 문의에 섞지 않는다 */ if (same1) { await join(same1, tid, x, { last: last || S(subject + " — " + text, 300) }); continue; }
    const files = (Array.isArray(r.files) ? r.files : []).slice(0, 10).map((f) => S(f, 120)).filter(Boolean);
    fresh.push({ tid, x, L: { status: "new", at, notes: "", name: S(r.name, 80) || email, email, phone: ((text + "\n" + last).match(/(?<!\d)01[016-9][\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)/) || [""])[0], funnel: "mail", page: "메일로 온 문의",
      message: `[메일 문의] ${subject}\n${text}${files.length ? `\n\n${spam ? "[첨부 파일: 스팸함 메일이라 열기 전에 확인]" : "[첨부 파일: 메일에서 받기]"} ` + files.join(", ") : ""}`, mail: { tid, url: x.url, in: x.in || at, out: x.out, ...x.more, ...(spam ? { spam: 1 } : {}) } } });
  }
  if (fresh.length) { // 문의 번호는 한 번에 받아 둔다 (KV 는 같은 이름을 1초에 한 번만 쓸 수 있음)
    const first = await leadNo(kv, now, fresh.length), [d, n0] = first.split("-");
    for (let i = 0; i < fresh.length; i++) { const { tid, x, L } = fresh[i]; L.no = `${d}-${String(+n0 + i).padStart(4, "0")}`;
      const id = new Date(L.at + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6);
      fresh[i].id = id; outsPut(L, x.r); if (mailAttPut(L, tid, x.r && x.r.atts)) want.push(id); await save(id, L); await mapPut(tid, { id, in: x.in, out: x.out, t: outsAt(x.r) }); ids.push(tid); if (open) open.push({ id, ...L }); }
    c.n = (c.n || 0) + fresh.length; c.last = now; c.seen = now; delete c.down; await kv.put("mailead:cfg", JSON.stringify(c)).catch(() => {});
    const rv = new Set((await mailSpam(kv, now)).filter((s) => s.rv).map((s) => s.tid)); // 스팸함 의심 목록에서 직접 되살린 것은 이미 아시니 알리지 않는다
    const tell = b.backfill ? [] : fresh.filter(({ tid, x, L }) => !rv.has(tid) && (!x.out || x.in > x.out) && now - L.at < MAIL_TELL_MS);
    if (tell.length) await tellOwner(mailTell("새 메일 문의", tell.map(({ L }) => ({ name: L.name, t: (L.mail.spam ? "(스팸함에서 찾음) " : "") + L.message.split("\n")[0].replace("[메일 문의] ", "") }))), leadsTo(tell, "need"));
  }
  for (const r of (Array.isArray(b.sent) ? b.sent : []).slice(0, 100)) { // 홈페이지 문의에 메일로 답한 것 찾기 (받는 주소가 같은 진행 중 문의)
    const tid = S(r && r.tid, 60), to = (Array.isArray(r && r.to) ? r.to : []).slice(0, 10).map((a) => S(a, 120).toLowerCase()), x = { in: T(r && r.in), out: T(r && r.out), url: link(r && r.url) };
    if (!tidOk(tid) || !to.length || !x.out || (await known(tid, x))) continue;
    const l = await find(to, x.out); if (l) await join(l, tid, x, {}); else if (r.re && !b.backfill && x.in > x.out && now - x.in < MAIL_TELL_MS) hits.push({ tid, at: x.in, name: S(r.re.name, 60) || to[0], t: skipHi(hideL(S(r.re.text, 150))) });
  }
  if (hits.length) { // 우리가 먼저 보낸 메일(제안 등)에 온 답장: 문의함에 넣지 않고 알리기만 한다. 알린 때만 KV 에 남겨(글 · 주소는 남기지 않음) 같은 메일을 두 번 알리지 않는다
    const told = (await kv.get("mailead:back", "json").catch(() => null)) || {}, now30 = now - 30 * 864e5; let did = 0;
    for (const h of hits.slice(0, 10)) { if ((told[h.tid] || 0) >= h.at) continue; await tellOwner(mailTell("보낸 메일에 답장이 왔어요", [h]), "gm/" + h.tid); told[h.tid] = h.at; did = 1; }
    if (did) await kv.put("mailead:back", JSON.stringify(Object.fromEntries(Object.entries(told).filter(([, v]) => v > now30))), { expirationTtl: 30 * 86400 }); }
  if (back.length) await tellOwner(mailTell("메일 문의에 답장이 왔어요", back), leadsTo(back, "need"));
  const cut = (Array.isArray(b.drop) ? b.drop : []).slice(0, 30); // 거른 메일: 보낸 사람 · 제목만 남겨 관리자에서 되살릴 수 있게 한다 (내용은 받지 않음)
  if (cut.length || ids.length) { const old = (await kv.get("mailead:drop", "json").catch(() => null)) || []; let d = old.filter((x) => !ids.includes(x.tid) && now - x.seen < MAIL_DROP_MS);
    for (const r of cut) { const tid = S(r && r.tid, 60); if (tidOk(tid) && !d.some((x) => x.tid === tid)) d.unshift({ tid, url: link(r.url), from: S(r.from, 80), subject: S(r.subject, 120), why: r.why === "tax" ? "tax" : "sales", at: T(r.at) || now, seen: now }); }
    d = d.slice(0, 100); if (JSON.stringify(d) !== JSON.stringify(old)) await kv.put("mailead:drop", JSON.stringify(d), { expirationTtl: MAIL_DROP_MS / 1000 }); }
  const susp = (Array.isArray(b.susp) ? b.susp : []).slice(0, 60), gone = (Array.isArray(b.gone) ? b.gone : []).slice(0, 20).map((t) => S(t, 60)); // gone = 되살리려는데 Gmail 에서 이미 지워진 것
  if (susp.length || gone.length || ids.length) { const old = await mailSpam(kv, now); let d = old.filter((x) => !ids.includes(x.tid)).map((x) => (gone.includes(x.tid) ? { ...x, gone: 1 } : x));
    for (const r of susp) { const tid = S(r && r.tid, 60), at = T(r && r.at) || now; if (!tidOk(tid) || now - at >= SPAM_MS || d.some((x) => x.tid === tid)) continue;
      const nm = S(r.name, 80), em = S(r.email, 120).toLowerCase(); d.push({ tid, from: hideL(nm && nm.toLowerCase() !== em ? `${nm} (${em})` : em), subject: hideL(S(r.subject, 120)), at }); }
    d = d.sort((a, z) => z.at - a.at).slice(0, 200); if (JSON.stringify(d) !== JSON.stringify(old)) await spamPut(kv, d); }
  await mailAttAsk(kv, want, now); return QJ({ ok: true, ids, made: fresh.length });
}
// ── 문의 답장 초안: 자주 묻는 질문을 찾아 사장님이 확인 · 고쳐서 보낼 글을 만든다 (저절로 보내지 않음) ──
// 답은 쇼핑몰 설정 · 정해진 규칙(반품 7일 · 파손 90일 등)에서만 가져온다 — 모르는 것은 '확인 후 연락'으로 둔다.
const hasFile = (L) => !!(L && (L.file || (L.files || []).some((x) => !x.shot) || ((L.mail || {}).att || []).length)); // 이미 파일을 보낸 손님에게 파일을 또 달라고 하지 않는다 (2026-12-31)
const REPLY_RULES = [
  ["ship", /배송|발송|언제|며칠|도착|받을 수|오래 걸/, (c, d) => (d ? "3D프린팅 제작은 파일과 소재를 확인한 뒤 정확한 완성 · 발송 날짜를 알려 드려요. 급하시면 원하시는 날짜를 알려 주세요." : `쇼핑몰 상품 발송 안내: ${String(c.days?.adeuk || "결제 후 준비되는 대로 보내 드려요").replace(/\.?$/, ".")} 보낸 날 송장 번호를 알려 드리고, 주문 조회(${SHOP_HOST}/order/)에서 주문 번호와 휴대폰 뒷자리로 진행 상황을 보실 수 있어요.`)],
  ["fee", /배송비|택배비|무료 ?배송/, (c) => `배송비는 ${won0(c.ship ?? 3000)}원이고, ${c.free ? won0(c.free) + "원 이상 주문하시면 무료예요." : "주문 금액과 상관없이 같아요."}`],
  ["return", /교환|반품|환불|취소|파손|깨져|부러|불량/, (c, d, m) => !/온등|조명|램프|무드등/.test(m) ? (/이름|새긴|새김|각인/.test(m) ? "이름을 새긴 키트는 새기기 시작한 뒤에는 마음이 바뀌어도 취소하거나 반품할 수 없고, 새기기 전에는 전액 취소할 수 있어요. 글자가 틀렸거나 상품에 문제가 있으면 교환하거나 환불해 드려요. 이름을 새기지 않은 키트는 " : "") + `발송 전에는 언제든 취소할 수 있고 결제한 금액을 모두 돌려 드려요. 받으신 뒤 마음이 바뀌면 받은 날부터 7일 안에 주문 조회의 '교환과 반품 신청'으로 알려 주세요(반품 택배비는 실제 금액만, 최대 10,000원). 상품에 문제가 있으면 받은 날부터 3개월 안에 알려 주시면 배송비 없이 부품 다시 보내기, 전체 교환, 환불 가운데 원하시는 대로 해 드려요. 사진을 같이 보내 주시면 더 빨리 도와드릴 수 있어요.` : `결제 완료 뒤 제작 전이면 주문 조회 화면에서 바로 취소 · 전액 환불할 수 있어요. 받으신 뒤 단순 변심은 받은 날부터 7일 안에, 파손 · 불량은 90일 안에 주문 조회의 '교환 · 반품 신청'으로 알려 주시면 확인 후 처리해 드려요. 파손이면 사진을 같이 보내 주세요.`],
  ["gift", /선물|포장|메시지 ?카드/, (c) => `주문서에서 '선물로 보내요'를 고르시면 받는 분 주소로 보내 드리고 메시지 카드도 넣어 드려요.${c.gift?.wrap ? ` 선물 포장은 ${won0(c.gift.wrap)}원이에요.` : ""}`],
  ["build", /조립|만들기 어렵|난이도|설명서|부품/, () => "부품마다 번호가 있고, 상자에 든 QR 코드를 찍으면 부품 목록 · 조립 그림 페이지가 열려요. 막히는 부분은 사진을 보내 주시면 알려 드릴게요."],
  ["stock", /재입고|품절|언제 ?(나와|판매|출시)|출시/, () => "상품 페이지의 '재입고 알림 받기' · '출시 알림 받기'로 신청하시면 판매를 시작할 때 한 번 알려 드려요."],
  ["track", /주문 ?조회|송장|어디쯤|배송 ?조회/, () => `주문 조회(${SHOP_HOST}/order/)에서 주문 번호와 휴대폰 뒷자리 4자리로 배송 현황까지 보실 수 있어요.`],
  ["price3d", /견적|가격|비용|얼마|단가/, (c, d, m, L) => (d ? (hasFile(L) ? "보내 주신 파일과 내용은 잘 받았어요. 파일을 확인해서 영업일 1일 안에 총 금액(부가세와 배송비 포함), 받으실 수 있는 날짜, 만들 때 주의할 점을 보내 드릴게요.\n\n어디에 쓰시는지, 꼭 받으셔야 하는 날짜가 있는지 알려 주시면 더 정확하게 견적을 드릴 수 있어요." : "3D 파일이 있으면 이 메시지에 답장으로 보내 주세요. 파일이 없으면 사진이나 그림에 크기와 필요한 개수를 적어 보내 주셔도 돼요. 확인해서 정확한 견적서를 드릴게요.") : "")],
  ["file3d", /파일|STL|stl|도면|모델링/, (c, d, m, L) => (d && !hasFile(L) && !/견적|가격|비용|얼마|단가/.test(m) ?"3D 파일(STL 등)을 보내 주시면 출력 가능 여부 · 크기 · 소재를 확인해서 알려 드려요. 파일이 없으면 사진이나 치수만으로도 상담할 수 있어요." : "")],
];
const SHOP_ONLY = ["ship", "fee", "return", "gift", "build", "stock", "track"]; // 쇼핑몰 상품 안내라서 쇼핑몰 문의에만 쓴다 (마케팅 문의의 '환불' 에 반품 안내가 붙던 일을 막는다)
const isShopLead = (L) => /^shop/.test(L.funnel || "") || /^\[쇼핑몰/.test(L.message || "") || /^\/shop\//.test(L.page || "") || (!is3dLead(L) && /아득|온등|키트/.test(L.message || ""));
function replyDraft(L, cfg) {
  const m = String(L.message || ""), shop = isShopLead(L), d = !shop && (is3dLead(L) || /3d|3D|프린팅|출력/.test(m)), hit = [], body = [];
  for (const [k, re, f] of REPLY_RULES) if (re.test(m) && (shop || !SHOP_ONLY.includes(k) || (d && k === "ship"))) { const t = f(cfg || SHOP_CFG0, d, m, L); if (t) { hit.push(k); body.push(t); } }
  const name = String(L.name || "").trim();
  const t = [`안녕하세요, 유어팀입니다. ${name ? name + "님, " : ""}문의 주셔서 고맙습니다.`, ...(body.length ? body.slice(0, 4) : ["말씀하신 내용을 확인하고 바로 연락드리겠습니다."]), "더 궁금하신 점은 이 메시지에 답장 주시거나 카카오톡으로 물어봐 주세요.\n카카오톡 채팅: https://pf.kakao.com/_AITdn/chat"].join("\n\n");
  return { t, hit };
}
// ── 3D프린팅 문의 접수 알림톡 (SENS) ──
// 3D프린팅 문의(is3dLead)에만 보낸다 — 다른 종류 문의는 광고가 많아 보내지 않는다(사장님 결정 2026-12-16).
// 템플릿은 카카오 검수를 받은 문구와 글자 하나까지 같아야 한다. 코드 · 켜기는 관리자 → 설정 · 백업 '3D 문의 알림톡'(KV lead:kakao {code, on}).
// 검수 통과 전에는 꺼 둔다. 알림톡이 실패해도 문자로 대신 보내지 않는다(돈 · 광고 오해 방지). 메시지는 유어팀 카톡 채널 채팅방에 들어가 손님이 그 방에서 바로 답한다.
const LEAD_TPL = { name: "3D프린팅 문의 접수 안내",
  body: "[유어팀] 3D프린팅 문의 접수 안내\n\n#{이름}님, 남겨 주신 3D프린팅 문의를 받았습니다.\n\n■ 문의 번호: #{문의번호}\n■ 접수 일시: #{접수일시}\n■ 문의 내용: #{문의요약}\n\n담당자가 내용을 확인한 뒤 영업일 기준 1일 안에 연락드립니다.\n더 전할 내용이나 파일이 있으면 이 채팅방에 남겨 주세요.\n\n이 메시지는 유어팀 홈페이지에서 3D프린팅 문의를 남기신 분께 보내는 접수 안내입니다." };
function leadKakaoVars(L) {
  const one = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  // 문의서는 '항목: 값' 줄로 오므로 내용 줄만 골라 짧게. 연락처 · 링크처럼 보이는 것은 뺀다
  const msg = String(L.message || "").split("\n").map((x) => x.replace(/^[^:：]{1,20}[:：]\s*/, "")).filter((x) => x && !/https?:|01\d[\s-]?\d{3,4}|@/.test(x)).join(" / ");
  return { 이름: one(L.name, 20) || "고객", 문의번호: L.no || "-", 접수일시: new Date((L.at || Date.now()) + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " "),
    문의요약: one(msg || (L.file ? "파일 " + L.file.name : "3D프린팅 상담"), 60) };
}
async function leadKakao(env, kv, L, force) { // → { ok, why }
  const to = String(L.phone || "").replace(/\D/g, "");
  if (!sensKakaoOn(env)) return { ok: false, why: "nokey" };
  const c = (await kv.get("lead:kakao", "json").catch(() => null)) || {};
  if (!c.code) return { ok: false, why: "nocode" };
  if (!c.on && !force) return { ok: false, why: "off" };
  if (!/^01\d{8,9}$/.test(to)) return { ok: false, why: "phone" };
  const r = await sensCall(env, `/alimtalk/v2/services/${sv(env, "SENS_KAKAO_ID")}/messages`, { plusFriendId: sv(env, "SENS_KAKAO_CH"), templateCode: c.code,
    messages: [{ countryCode: "82", to, content: tplFill(LEAD_TPL.body, leadKakaoVars(L)), useSmsFailover: false }] }).catch(() => ({ ok: false, j: {} }));
  const bad = (r.j && r.j.messages || []).find((m) => m.requestStatusCode && m.requestStatusCode !== "A000");
  return r.ok && !bad ? { ok: true } : { ok: false, why: "send", msg: String((bad && bad.requestStatusDesc) || (r.j && (r.j.statusName || r.j.errorMessage)) || r.status || "").slice(0, 120) };
}
// 문의 번호: 손님이 카톡 채팅에 붙여 넣으면 관리자 문의함에서 바로 찾는다. 날짜 4자리 + 그날 순번 (예: 1216-0042)
async function leadNo(kv, now, cnt = 1) { // cnt: 한 번에 여러 개를 받을 때(첫 번호를 돌려줌)
  const d = new Date(now + 9 * 3600e3).toISOString(), k = "leadno:" + d.slice(0, 10);
  const n = (parseInt(await kv.get(k).catch(() => null), 10) || 0) + 1; await kv.put(k, String(n + cnt - 1), { expirationTtl: 3 * 86400 }).catch(() => {});
  return d.slice(5, 7) + d.slice(8, 10) + "-" + String(n).padStart(4, "0");
}
// 문의에 붙은 파일 저장. 24MB(R2 를 붙이면 95MB)까지 받는다. 저장에 실패해도 문의 자체는 남아야 하므로 오류를 던지지 않고 false 를 돌려준다.
// KV 저장 공간을 지키려고 5MB 넘는 파일은 하루 합계 150MB 까지, 90일만 보관한다 (5MB 이하는 예전처럼 1년)
const LEAD_BIG = 5 * 1024 * 1024, LEAD_BIG_DAY = 150 * 1024 * 1024;
async function leadPut(env, kv, key, file, meta) {
  if (file.size > vfMax(env)) return false;
  const big = !env.FILES && file.size > LEAD_BIG, dk = "leadbig:" + new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  try {
    if (big) { const sum = (parseInt(await kv.get(dk), 10) || 0) + file.size; if (sum > LEAD_BIG_DAY) return false; await kv.put(dk, String(sum), { expirationTtl: 2 * 86400 }); }
    await vfPut(env, kv, key, await file.arrayBuffer(), meta, { expirationTtl: big ? 90 * 86400 : LEAD_TTL }); return true;
  } catch { return false; }
}
async function leadIn(req, env) {
  const kv = store(env); if (!kv) return new Response(null, { status: 204 });
  const ip = req.headers.get("cf-connecting-ip") || "0", now = Date.now(), t = (lhits.get(ip) || []).filter((x) => now - x < 3600e3);
  if (t.length >= 10) return new Response(null, { status: 429 }); t.push(now); lhits.set(ip, t);
  const f = await req.formData().catch(() => null); if (!f) return new Response(null, { status: 400 });
  if (String(f.get("website") || "")) return new Response(null, { status: 204 }); // 로봇
  const lead = { status: "new", at: now, notes: "" };
  for (const k of LEAD_KEYS) { const v = String(f.get(k) || "").trim(); if (v) lead[k] = v.slice(0, k === "message" ? 4000 : 300); }
  if (!lead.name && !lead.phone && !lead.email) return new Response(null, { status: 400 });
  if (lead.funnel !== "shop-notify" && !/^\[소개서 다운로드\]/.test(lead.message || "")) { // 문의는 휴대폰 필수 · 이메일 선택 (2026-12-23 사장님, 그 전에는 둘 다 필수)
    const one = lead.funnel === "quote-gate" && !lead.phone && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email || ""); // 시작 금액 화면의 견적 요청은 이메일만 적어도 받는다 (2026-12-30 사장님)
    if (!one && String(lead.phone || "").replace(/\D/g, "").length < 8) return new Response(null, { status: 400 });
    if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) { // 잘못 적은 이메일 때문에 문의를 잃지 않는다: 적은 글자는 내용에 남긴다
      lead.message = ((lead.message ? lead.message + "\n" : "") + "[이메일 확인 필요] " + lead.email).slice(0, 4300); delete lead.email;
    }
  }
  if (lead.funnel === "shop-notify") { // 출시 · 재입고 알림: 이메일이나 휴대폰 하나는 있어야 하고, 개인정보 동의를 받아야 한다
    for (const k of ["name", "country", "addr1", "addr2", "city", "state", "zip"]) delete lead[k]; // 2026-12-23 사장님: 연락처 한 가지만 모은다 (예전 화면이 보내도 저장하지 않음)
    if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) delete lead.email;
    if (lead.phone && lead.phone.replace(/\D/g, "").length < 8) delete lead.phone;
    if (!lead.email && !lead.phone) return new Response(null, { status: 400 });
    if (String(f.get("agree") || "") !== "1") return new Response(null, { status: 400 });
    lead.agreeAt = now; if (lead.country && !/^[A-Z]{2}$/.test(lead.country)) delete lead.country;
    if (lead.lang && lead.lang !== "en") delete lead.lang;
  }
  lead.no = await leadNo(kv, now);
  const id = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6);
  const file = f.get("attachment");
  if (file instanceof Blob && file.size > 0) {
    const meta = { name: String(file.name || "file").slice(0, 120), size: file.size, type: file.type || "" };
    if (await leadPut(env, kv, "leadfile:" + id, file, meta)) lead.file = meta; else lead.fileDrop = { name: meta.name, size: meta.size }; // 못 받음 → 관리자 화면 · 알림에 보인다
  }
  const shot = f.get("shot"); // 3D 뷰어에서 모델에 번호로 표시한 그림 (JPEG 만, 3MB 까지) → 두 번째 파일로 남긴다
  if (shot instanceof Blob && shot.size > 3 && shot.size <= 3 * 1024 * 1024) {
    const b = await shot.arrayBuffer(), h = new Uint8Array(b, 0, 3);
    if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) { const meta = { name: "표시한 그림.jpg", size: shot.size, type: "image/jpeg" };
      try { await vfPut(env, kv, "leadfile:" + id + "-2", b, meta, { expirationTtl: LEAD_TTL }); lead.files = [{ n: 2, ...meta, shot: 1 }]; } catch {} } // 그림을 못 남겨도 문의는 남긴다
  }
  if (lead.funnel === "quote-gate" && lead.lang !== "en") lead.aqk = rid(20); // 이 요청을 보낸 화면만 자동 견적을 부를 수 있게 (/api/quote/auto)
  const put = () => kv.put("lead:" + id, JSON.stringify(lead), { expirationTtl: LEAD_TTL });
  if (!(await put().catch(() => new Promise((ok) => setTimeout(ok, 1200)).then(put)).then(() => true, () => false))) { // 저장이 막히면(하루 한도 등) 문의를 잃지 않게 알림에 전부 담아 보내고, 알림도 못 가면 손님께 오류를 보인다 (2026-12-31)
    const a = await ownerAlert(env, `🚨 문의함 저장 실패, 이 알림에만 남은 문의예요\n${lead.name || "이름 없음"} · ${[lead.phone, lead.email].filter(Boolean).join(" · ")}\n\n${lead.message || ""}${file instanceof Blob && file.size > 0 ? `\n\n손님이 붙인 파일 ${String(file.name || "").slice(0, 80)} 은 다시 받아 주세요` : ""}`, "inbox", 1800).catch(() => []);
    return a.some(Boolean) ? new Response(JSON.stringify({ ok: true, no: lead.no }), { headers: { "content-type": "application/json" } }) : new Response(null, { status: 500 });
  }
  if (lead.phone && lead.lang !== "en" && lead.funnel !== "shop-notify" && is3dLead(lead)) { // 3D프린팅 문의만 접수 알림톡 (꺼져 있으면 아무것도 안 함)
    const k = await leadKakao(env, kv, lead).catch(() => ({ ok: false, why: "err" }));
    if (k.ok || k.why === "send") { lead.kakao = k.ok ? { at: now } : { at: now, err: k.msg || "실패" }; await put().catch(() => {}); }
  }
  // 상담 챗봇 엔진에도 넘긴다 — 손님에게 '카톡으로 상담하기' 알림톡을 보내고(답은 카카오톡 채널에서 한다),
  // 엔진 상담함에서 '카톡 안내 다시 보내기' 를 누를 수 있게. 엔진이 멈춰 있어도 여기 문의함 저장은 이미 끝났다.
  if (lead.phone && lead.lang !== "en" && lead.funnel !== "shop-notify" && !(lead.kakao && !lead.kakao.err)) { // 접수 알림톡이 이미 갔으면 또 보내지 않는다. 출시 알림 신청자에게 '카톡 상담' 안내가 가지 않게
    await engFetch("/chat/lead", { method: "POST", signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json", origin: ENG, "x-chat-visitor": ip },
      body: JSON.stringify({ name: lead.name || "", phone: lead.phone, email: lead.email || "", message: lead.message || "", page: "https://ur-team.com" + (lead.page || "/contact/"), source: "contact" }) }).catch(() => {});
  }
  const dr = replyDraft(lead, (await shopPubGet(kv).catch(() => ({ cfg: SHOP_CFG0 }))).cfg);
  await ownerAlert(env, `💬 새 문의 · ${lead.name || "이름 없음"}\n${String(lead.message || "").replace(/\s+/g, " ").trim().slice(0, 120)}\n\n${[lead.phone || lead.email, dr.hit.length ? "답장 초안 준비됨" : "", lead.file ? "첨부 " + lead.file.name : ""].filter(Boolean).join(" · ")}${lead.fileDrop ? `\n⚠ 첨부 ${lead.fileDrop.name}(${Math.round(lead.fileDrop.size / 1048576)}MB) 너무 커서 못 받음, 다시 받아 주세요` : ""}`, "inbox/" + id, 500).catch(() => {});
  return new Response(JSON.stringify({ ok: true, no: lead.no, ...(lead.aqk ? { lead: id, key: lead.aqk } : {}) }), { headers: { "content-type": "application/json" } });
}
// ── 견적 비교에서 바로 결제: 손님이 고른 선택지로 문의 + 주문서(견적서)를 만들고 /q/<id> 카드 결제로 보낸다 ──
// 제휴 생산(JLC) 가격은 서버가 다시 계산한다. 유어팀 직접 출력은 브라우저 계산값(최소 금액 이상)을 받고,
// 결제 뒤 사람이 파일을 검토해 금액이 다르면 제작 전에 연락 · 원치 않으면 전액 환불(주문서 안내문에 적힘).
const ihits = new Map();
async function p3Instant(req, env, url) {
  const kv = store(env); if (!kv) return J({ ok: false, message: "지금은 바로 결제를 쓸 수 없어요. 상담으로 문의해 주세요." });
  const ip = req.headers.get("cf-connecting-ip") || "0", now = Date.now(), t = (ihits.get(ip) || []).filter((x) => now - x < 3600e3);
  if (t.length >= 8) return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." }); t.push(now); ihits.set(ip, t);
  const f = await req.formData().catch(() => null); if (!f) return J({ ok: false, message: "입력을 읽지 못했어요." });
  if (String(f.get("website") || "")) return J({ ok: false });
  const S = (k, m) => String(f.get(k) || "").trim().slice(0, m), quote = S("mode", 8) === "quote"; // quote = 결제 없이 견적서만 받기
  const name = S("name", 40), phone = S("phone", 30), email = S("email", 80), company = S("company", 60), ask = S("msg", 1000); // ask = 견적서와 함께 보낸 질문
  if (!name || String(phone).replace(/\D/g, "").length < 9) return J({ ok: false, message: "이름과 휴대폰 번호를 넣어 주세요." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) return J({ ok: false, message: "이메일 주소를 정확히 넣어 주세요." });
  if (S("agree", 5) !== "1") return J({ ok: false, message: "안내 사항에 동의해 주세요." });
  // 줄: 여러 모델을 한 번에(견적 바구니, 10줄까지) — 예전 한 줄 방식(item · qty · krw …)도 받는다
  let raw = []; try { raw = JSON.parse(S("lines", 20000) || "[]"); } catch {}
  if (!Array.isArray(raw) || !raw.length) raw = [{ item: S("item", 160), qty: f.get("qty"), krw: f.get("krw"), kind: S("kind", 8), fid: S("fid", 60), mat: S("mat", 60), color: S("color", 60), fast: S("fast", 2) === "1" }];
  if (raw.length > 10) return J({ ok: false, message: "한 번에 10개까지 담을 수 있어요." });
  const cfg = await quoteCfg(env); if (cfg.from) return J({ ok: false, ask: 1, message: "지금은 견적 요청으로 받고 있어요. 새로고침한 뒤 연락처를 남겨 주시면 정확한 견적을 보내 드려요." });
  const fx = await fxRate(env, cfg); let pr = {}; try { pr = (await kv.get("admin:price", "json")) || {}; } catch {}
  const lines = [];
  for (const r of raw) {
    const x = { item: String(r.item || "3D프린팅").replace(/[<>]/g, "").slice(0, 160), qty: Math.min(1000, Math.max(1, Math.round(+r.qty || 1))), kind: r.kind === "jlc" ? "jlc" : "own",
      fid: String(r.fid || "").slice(0, 60), mat: String(r.mat || "").slice(0, 60), color: String(r.color || "").slice(0, 60), fast: !!r.fast && r.fast !== "0", krw: Math.round(+r.krw || 0) };
    if (x.kind === "jlc") { // 제휴 생산: 서버가 다시 계산 (브라우저 값을 믿지 않음)
      if (!(cfg.on && jlcKeys(env))) return J({ ok: false, message: "공장 생산 주문은 지금 쓸 수 없어요. 상담으로 문의해 주세요." });
      const jp = await jlcPrice(env, x.fid, x.mat, x.color, x.qty, x.fast);
      if (!jp.ok) return J({ ok: false, message: `'${x.item.slice(0, 30)}' 가격을 다시 확인하지 못했어요. 상담으로 문의해 주세요.` });
      x.krw = custKrw(cfg, jp, fx.rate);
    } else return J({ ok: false, ask: 1, message: "직접 출력은 금액을 확인한 뒤 안내해 드려요. 견적 요청으로 접수할게요." }); // 서버가 다시 계산할 수 없는 금액이라 주문서를 만들지 않는다
    lines.push(x);
  }
  const shipW = lines.some((x) => x.kind === "own") ? ownShip(pr) : 0; // 유어팀 직접 출력 줄이 있으면 국내 택배비 한 번 (제휴 생산은 국제 배송비가 이미 들어 있음)
  const krw = lines.reduce((s2, x) => s2 + x.krw, 0) + shipW;
  if (krw > 2e7) return J({ ok: false, message: "금액이 커서 상담으로 진행해 주세요." });
  const id = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6), tag = quote ? "[견적서 요청]" : "[바로 결제]";
  const desc = (x) => `${x.item} · ${x.qty}개 · ${won0(x.krw)}원 (${x.kind === "jlc" ? "공장 생산, 서버 재계산" : "유어팀 직접 출력, 자동 견적"}${x.fast ? " · 빠른 제작" : ""})`;
  const lead = { status: "new", at: now, notes: "", name, phone, email, funnel: quote ? "instant-quote" : "instant-pay", page: S("page", 120) || "/3d-printing/", referrer: S("referrer", 280) || undefined, utm_source: S("utm_source", 80) || undefined, utm_medium: S("utm_medium", 80) || undefined, utm_campaign: S("utm_campaign", 80) || undefined, ab: /^(open|gate)$/.test(S("ab", 5)) ? S("ab", 5) : undefined,
    message: `${tag}${company ? ` ${company}` : ""}\n` + lines.map((x, k) => (lines.length > 1 ? `${k + 1}. ` : "") + desc(x)).join("\n") + (shipW ? `\n국내 택배비 ${won0(shipW)}원` : "") + (lines.length > 1 || shipW ? `\n합계 ${won0(krw)}원` : "") + (ask ? `\n\n[손님 질문]\n${ask}` : "") };
  if (ask) { lead.asks = [{ at: now, msg: ask }]; lead.askAt = now; } // 질문이 있으면 결제 독촉 문자를 보내지 않는다
  const jl = lines.filter((x) => x.kind === "jlc" && x.fid && x.mat); // 결제 뒤 JLC 주문을 만들 재료 (p3JlcOrder)
  if (jl.length) lead.jlc = jl.map(({ item, qty, fid, mat, color, fast }) => ({ item, qty, fid, mat, color, fast }));
  const checks = [], pcheck = [];
  for (const x of lines) { const fid = x.fid || (x.kind === "own" ? String(raw[lines.indexOf(x)].cfid || "").slice(0, 60) : ""); // 직접 출력 줄도 견적 때 올린 파일로 자동 파일 검사
    const c = await jlcFileCheck(env, fid, x.kind === "jlc" ? x.mat : "").catch(() => null); if (c) checks.push((lines.length > 1 ? `${lines.indexOf(x) + 1}. ` : "") + c.text); if (c && !c.ok) lead.checkBad = 1;
    const gr = raw[lines.indexOf(x)].geo, G = gr && typeof gr === "object" ? { s: (Array.isArray(gr.s) ? gr.s : []).slice(0, 3).map((v) => Math.max(0, Math.min(1e5, +v || 0))), v: Math.max(0, +gr.v || 0), g: Math.max(0, +gr.g || 0), open: Math.max(0, Math.min(1e7, Math.round(+gr.open || 0))) } : null;
    pcheck.push({ item: x.item.slice(0, 80), geo: G && G.s.length === 3 ? G : null, fab: c ? (c.ok ? 1 : 0) : -1 }); } // 손님에게 보여 줄 '출력 전 파일 점검' (공장 응답 글은 싣지 않음)
  if (checks.length) { lead.check = { ok: !lead.checkBad, n: checks.length }; lead.notes = `[자동 파일 검사]\n${checks.join("\n")}`; }
  const slim = raw.map((r, k) => (+r.slim > 0 ? k + 1 : 0)).filter(Boolean); // 30MB 가 넘어 용량을 줄인 사본으로 견적을 낸 줄
  if (slim.length) lead.notes = `${lead.notes ? lead.notes + "\n" : ""}[큰 파일] ${lines.length > 1 ? slim.join(", ") + "번 모델은 " : ""}용량을 줄인 사본으로 견적을 냈습니다. 공장에 맡기기 전에 원본 파일로 확인하세요.`;
  lead.files = [];
  for (let k = 0; k < Math.min(10, lines.length); k++) { // 모델 파일: 첫 번째는 leadfile:<id>, 다음부터 leadfile:<id>-2 …
    const file = f.get(k ? "file" + k : "file") || (k === 0 ? f.get("file0") : null);
    if (!(file instanceof Blob) || !file.size) continue;
    const meta = { name: String(file.name || `model-${k + 1}.3mf`).slice(0, 120), size: file.size, type: file.type || "" };
    if (!(await leadPut(env, kv, "leadfile:" + id + (k ? "-" + (k + 1) : ""), file, meta))) { (lead.fileDrops = lead.fileDrops || []).push(meta); if (!k) lead.fileDrop = meta; continue; }
    if (!k) lead.file = meta; else lead.files.push({ n: k + 1, ...meta });
  }
  if (!lead.files.length) delete lead.files;
  const qid = rid(20), drop = lead.fileDrops && lead.fileDrops.length;
  const q = { no: new Date(now + 9 * 3600e3).toISOString().slice(2, 10).replace(/-/g, "") + "-" + rid(4).toUpperCase(), at: now, customer: company ? `${company} ${name}` : name,
    items: lines.map((x) => ({ name: `${x.item} (${x.qty}개${x.fast ? " · 빠른 제작" : ""})`, qty: 1, price: x.krw })).concat(shipW ? [{ name: "국내 배송비 (택배)", qty: 1, price: shipW }] : []), vatIncluded: true, validDays: quote ? 7 : 3, pcheck: pcheck.some((c) => c.geo || c.fab >= 0) ? pcheck : undefined,
    memo: (quote ? "견적 비교에서 만든 견적서입니다. 유효 기간 안에 이 화면에서 바로 카드 결제할 수 있습니다.\n결제 뒤 파일을 검토해 출력 가능 여부와 금액을 확인합니다. 금액이 달라지면 제작 전에 먼저 연락드리고, 원치 않으시면 전액 환불해 드립니다."
      : "견적 비교에서 바로 만든 주문서입니다.\n결제 뒤 파일을 검토해 출력 가능 여부와 금액을 확인합니다. 금액이 달라지면 제작 전에 먼저 연락드리고, 원치 않으시면 전액 환불해 드립니다.") + (drop ? "\n파일이 커서 함께 받지 못한 것이 있습니다. 카카오톡 · 메일로 보내 주세요." : ""), lead: id, auto: 1 };
  lead.qdoc = qid; lead.quotedAt = now; lead.amount = krw; lead.status = "quoted";
  if (S("rfq", 2) === "1") { // 손님이 '다른 출력소 견적도 받기'에 동의 → 입점 출력소 모두에게 (연락처는 고른 곳에만) [ven]
    const R = await rfqOpen(env, kv, id, lead, lines.map((x) => ({ item: x.item.replace(/\s*\([^)]*\)\s*$/, ""), qty: x.qty })), ask).catch(() => null);
    if (R) { q.rfq = R.id + "-" + R.tk; lead.message += `\n\n[출력소 견적 요청] 입점 출력소 ${lead.rfq.sent || 0}곳에 보냄`; }
  }
  await kv.put("lead:" + id, JSON.stringify(lead), { expirationTtl: LEAD_TTL });
  await kv.put("qdoc:" + qid, JSON.stringify(q), { expirationTtl: LEAD_TTL }); await kv.put("qno:" + q.no, qid, { expirationTtl: LEAD_TTL });
  await ownerAlert(env, `💬 ${quote ? "견적서 요청" : "바로 결제 주문서"} · ${company ? company + " " : ""}${name}\n${won0(krw)}원 (결제 전) · ${lines.length > 1 ? `모델 ${lines.length}개` : lines[0].item.slice(0, 50)}${checks.length ? ` · 파일 ${lead.checkBad ? "확인 필요" : "이상 없음"}` : ""}${ask ? `\n질문: ${ask.replace(/\s+/g, " ").slice(0, 120)}` : ""}\n\n번호 ${q.no}`, "inbox/" + id, 500).catch(() => {});
  return J({ ok: true, url: "/q/" + qid, no: q.no });
}
// ── 3D 의뢰 → JLC 주문 자동 만들기 ───────────────────────────────────────
// 손님이 바로 결제한 제휴 생산 줄(lead.jlc)을 같은 소재 · 색 · 수량 · 납기로 JLC 에 주문한다. JLC 에는 '결제 대기'로 생기고
// 실제 결제는 사장님이 JLC 사이트에서 한다(돈이 저절로 나가지 않음). 자동은 'JLC 자동 주문' 카드의 '3D 의뢰 자동 주문'(jlc:auto.p3, 기본 꺼짐)이 켜졌을 때만,
// 꺼져 있으면 사장님께 알리고 관리자 문의함의 'JLC 에 주문 넣기'(manual)로 넣는다. 같은 문의는 한 번만(lead.jlcOrd).
// 받는 곳은 쇼핑몰과 같은 jlc:ship(유어팀). 주문 번호(batch)는 lead.ext.no 로 들어가 자동 추적(jlcLeadSync)이 이어받는다.
async function p3JlcOrder(env, kv, leadId, manual) {
  const L = await kv.get("lead:" + leadId, "json"); if (!L || !L.jlc || !L.jlc.length) return { error: "이 문의에는 제휴 생산 줄이 없습니다." };
  if (L.jlcOrd && L.jlcOrd.batch) return { error: "dup", batch: L.jlcOrd.batch };
  const cfg = { p3: false, ...((await kv.get("jlc:auto", "json")) || {}) }, ship = (await kv.get("jlc:ship", "json")) || {};
  const shipOk = ["country", "state", "city", "postcode", "street", "firstName", "lastName", "phone"].every((k) => ship[k]);
  const tell = (m, to = "inbox/" + leadId) => ownerAlert(env, (/못 만들|못했어요|실패/.test(m) ? "🚨 " : "💳 ") + m, to).catch(() => {});
  if (!manual && !cfg.p3) { await tell(`3D 의뢰 ${L.name || ""} 결제 완료 — 제휴 생산 ${L.jlc.length}줄. 관리자 > 문의함에서 'JLC 에 주문 넣기'를 눌러 주세요 (자동 주문은 꺼져 있음)`); return { off: true }; }
  if (!jlcKeys(env)) return { error: "JLC 열쇠가 없습니다." };
  if (!shipOk) { await tell("JLC 배송지(받는 곳)가 비어 있어 3D 의뢰 JLC 주문을 못 만들었어요. 관리자 > 쇼핑몰 > 'JLC 자동 주문' 카드에서 넣어 주세요.", "shop/jlc"); return { error: "JLC 배송지(받는 곳)가 비어 있습니다. 쇼핑몰 탭 'JLC 자동 주문' 카드에서 넣어 주세요." }; }
  const shipTo = { ...ship, taxVat: ship.taxVat || jlcShipTo(env).taxVat };
  L.jlcOrd = { at: Date.now(), batch: "" }; await kv.put("lead:" + leadId, JSON.stringify(L), { expirationTtl: LEAD_TTL }); // 두 번 넣기 막기 (먼저 표시)
  let batch = "", done = 0, err = "";
  for (const x of L.jlc) {
    const fr = await jlc(env, TDP.result, { fileAccessId: x.fid }), fd = dataOf(fr) || {};
    if (!okOf(fr) || !fd.modelAccessId) { err = `'${x.item.slice(0, 30)}' 파일이 JLC 에서 만료됐어요. 손님 파일로 JLC 사이트에서 직접 주문해 주세요.`; break; }
    const mat = (fd.threeDimensionsMaterials || []).find((m) => String(m.materialAccessId) === String(x.mat)); if (!mat) { err = `'${x.item.slice(0, 30)}' 소재를 JLC 에서 찾지 못했어요.`; break; }
    const jp = await jlcPrice(env, x.fid, x.mat, x.color, x.qty, x.fast); if (!jp.ok || !jp.freight) { err = `'${x.item.slice(0, 30)}' JLC 가격 · 배송을 받지 못했어요.`; break; }
    const cl = JSON.stringify(fd.clearanceParamTreeDTOS || []), gct = /"value":\s*"?80\b/.test(cl) ? 80 : +((cl.match(/"value":\s*"?(\d+)/) || [])[1]) || 80;
    const body = { fileAccessId: x.fid, fileName: String(fd.fileName || "model.stl"), itemCount: x.qty, itemName: String(fd.fileName || x.item).slice(0, 60), materialAccessId: String(mat.materialAccessId),
      materialColorAccessId: String(x.color || ((mat.materialColorList || [])[0] || {}).materialColorAccessId || ""), materialDeliveryAccessId: String((jp.del && jp.del.materialDeliveryAccessId) || ""), modelAccessId: String(fd.modelAccessId),
      customerRemarks: `UR 3D ${leadId}`.slice(0, 255), goodsCustomsType: gct, freightMode: jp.freight, typeOfTrade: jp.trade || 1, shippingAddress: shipTo, billingUseShippingAddressFlag: true };
    if (batch) body.batchNum = batch;
    const r = await jlc(env, TDP.create, body);
    if (!r.data || r.data.code !== 200) { err = `JLC 주문 실패: ${String((r.data && (r.data.message || r.data.msg)) || r.status).slice(0, 150)}`; break; }
    batch = batch || String(r.data.data || ""); done++;
  }
  const N = await kv.get("lead:" + leadId, "json") || L;
  N.jlcOrd = { at: Date.now(), batch, done, of: L.jlc.length, err: err || undefined };
  if (batch) { N.ext = { ...(N.ext || {}), v: "JLC", no: batch.replace(/[^\w-]/g, "").slice(0, 40), usd: (N.ext && N.ext.usd) || 0, ship: (N.ext && N.ext.ship) || 0 }; if (N.status === "paid") N.status = "making"; }
  if (!batch) delete N.jlcOrd.batch;
  await kv.put("lead:" + leadId, JSON.stringify(N), { expirationTtl: LEAD_TTL });
  await tell(batch ? `JLC 주문 ${batch} 만들었어요 (3D 의뢰 ${N.name || ""} · ${done}/${L.jlc.length}줄)${err ? " — 일부 실패: " + err : ""}. JLC 사이트에서 결제해 주세요. 금액 · 진행은 저절로 채워져요` : `3D 의뢰 ${N.name || ""} JLC 주문을 만들지 못했어요: ${err}`);
  return batch ? { ok: !err, batch, done, error: err || undefined } : { error: err || "실패" };
}
// ── 결제 안 한 주문서 · 견적서 다시 알림 (매일 정기 작업 · 2시간마다) ──
// 바로 결제 · 견적서 요청으로 만든 주문서를 20~70시간 동안 결제하지 않았으면 한 번: 알리고 열쇠가 있으면 손님 문자(주문서 주소),
// 없으면 사장님께 '전화 · 카톡 해 볼 손님' 목록. 한국 시간 9~21시에만. 문의마다 한 번(lead.payAsk).
async function p3PayRemind(env, now = Date.now()) {
  const kv = store(env); if (!kv) return "off";
  const hr = new Date(now + 9 * 3600e3).getUTCHours(); if (hr < 9 || hr >= 21) return "night";
  const rows = (await listJson(kv, "lead:", 500)).filter((l) => /^instant-/.test(l.funnel || "") && l.status === "quoted" && l.qdoc && !l.payAsk && !l.askAt && now - (l.quotedAt || l.at) > 20 * 3600e3 && now - (l.quotedAt || l.at) < 70 * 3600e3);
  let sms = 0; const call = [], who = [];
  for (const L of rows) {
    const q = await kv.get("qdoc:" + L.qdoc, "json"); if (!q || q.paidAt) continue;
    const ok = await shopSms(env, L.phone, `[유어팀] ${L.name || "고객"}님, 3D프린팅 ${L.funnel === "instant-quote" ? "견적서" : "주문서"}(${won0(L.amount)}원)가 준비돼 있어요. 확인 · 결제: https://ur-team.com/q/${L.qdoc} 궁금한 점은 카카오톡으로 물어봐 주세요: https://pf.kakao.com/_AITdn/chat`).catch(() => false);
    if (ok) sms++; else { who.push(L); call.push(`${L.name || "이름 없음"} ${L.phone || ""} ${won0(L.amount)}원`); }
    const { id, ...v } = L; v.payAsk = now; v.payAskBy = ok ? "sms" : "call"; await kv.put("lead:" + id, JSON.stringify(v), { expirationTtl: LEAD_TTL });
  }
  if (call.length) await ownerLater(env, `주문서를 만들고 결제하지 않은 손님 ${call.length}명: ${call.slice(0, 5).join(", ")}${call.length > 5 ? " 외" : ""} — 전화 · 카톡으로 한 번 물어봐 주세요`, leadsTo(who, "quoted")).catch(() => {});
  return { sms, call: call.length };
}
// 바로 결제 주문에 붙이는 자동 파일 검사: 견적 때 JLC 에 올린 모델의 분석 결과(크기 · 만들 수 있는 소재 수 · 고른 소재가 안 되는 이유)
// 결제 뒤 사장님이 파일을 열기 전에 '그대로 만들 수 있는지'를 먼저 본다. 읽기만 한다(돈이 나가지 않음).
async function jlcFileCheck(env, fid, matId) {
  if (!fid || !jlcKeys(env)) return null;
  const r = await jlc(env, TDP.result, { fileAccessId: fid }), d = dataOf(r) || {}; if (!okOf(r) || !Array.isArray(d.threeDimensionsMaterials)) return null;
  const ms = d.threeDimensionsMaterials, ok = ms.filter((m) => m.enableFlag !== false && !m.unableReason), mine = matId ? ms.find((m) => String(m.materialAccessId) === String(matId)) : null;
  const mm = (v) => Math.round((+v || 0) * 10) / 10, size = d.sizeX ? `${mm(d.sizeX)}×${mm(d.sizeY)}×${mm(d.sizeZ)}mm` : "";
  const why = mine && (mine.enableFlag === false || mine.unableReason) ? String(mine.unableReason || "만들 수 없음").slice(0, 120) : "";
  const fine = mine ? !why : ok.length > 0;
  return { ok: fine, size, mats: ok.length, of: ms.length, why, file: String(d.fileName || "").slice(0, 80),
    text: `${fine ? "이상 없음" : "확인 필요"}${size ? ` · 크기 ${size}` : ""} · 만들 수 있는 소재 ${ok.length}/${ms.length}가지${mine ? ` · 고른 소재 ${mine.materialName}${why ? ` 안 됨(${why})` : " 가능"}` : ""}` };
}
const won0 = (n) => Math.round(n || 0).toLocaleString("ko-KR");
const h = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// 단독 카드 결제 링크(q.pl): 관리자 '카드 결제'에서 문의 없이 만든 것. 견적 · 제작 · 계좌이체 이야기 없이 카드 결제만 보인다. 값 = 장부의 '사업' 칸
const PL_BIZ = { "3d": "3D프린팅", mkt: "마케팅", dist: "유통 · 수출", web: "홈페이지 제작", etc: "공통" };
function qdocSum(q) {
  const sub = (q.items || []).reduce((s, it) => s + (+it.qty || 0) * (+it.price || 0), 0);
  const supply = q.vatIncluded ? Math.round(sub / 1.1) : sub, vat = q.vatIncluded ? sub - supply : Math.round(sub * 0.1);
  return { supply, vat, total: supply + vat };
}
const SHIP = { cj: ["CJ대한통운", "https://trace.cjlogistics.com/next/tracking.html?wblNo="], epost: ["우체국택배", "https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1="],
  hanjin: ["한진택배", "https://www.hanjin.com/kor/CMS/DeliveryMgr/WaybillResult.do?mCode=MN038&schLang=KR&wblnumText2="], lotte: ["롯데택배", "https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo="],
  logen: ["로젠택배", "https://www.ilogen.com/web/personal/trace/"], quick: ["퀵 · 직접 전달", ""] };
const payable = (env) => !!(String(env.TOSS_CLIENT_KEY || "").trim() && String(env.TOSS_SECRET_KEY || "").trim());
// 견적서 · 카드 결제 링크(/q/)는 쇼핑몰과 같은 결제위젯(카드 + 간편결제 한 화면)으로 결제한다. TOSS_CLIENT_KEY 는 월 자동결제용 상점이라 카드번호를 직접 적는 창만 뜬다(2026-12-30 사장님 확인).
// 위젯 열쇠가 없거나 위젯을 못 그리면 그 창으로 연다. 위젯 주문은 주문 번호에 '-W' 가 붙고 승인도 위젯 시크릿 키로 한다(shopTossEnv)
const qPayable = (env) => payable(env) || !!shopWidget(env);
const nim = (n) => (/님$/.test(String(n).trim()) ? String(n).trim() : String(n).trim() + " 님"); // '홍길동 고객님' 에 또 님을 붙이지 않는다
// 관리자 '입금 안내' 글에서 은행 · 계좌번호 · 예금주를 나눈다(손님 화면의 '복사' 단추용). 못 나누면 null → 적은 글을 그대로 보여 준다. 계좌번호는 공개 저장소에 적지 않는다
function bankOf(t) {
  const s = String(t || "").replace(/\s+/g, " ").trim(), no = (s.match(/\d[\d-]{8,}\d/g) || []); if (no.length !== 1) return null;
  const rest = s.replace(no[0], " "), bk = (rest.match(/[가-힣A-Za-z]+(?:은행|뱅크)|농협|신협|수협|새마을금고|우체국/) || [""])[0];
  const who = rest.replace(bk, " ").replace(/예금주|계좌번호|계좌|은행/g, " ").replace(/^[\s:,·/|(]+|[\s:,·/|]+$/g, "").replace(/\s+/g, " ").trim(), w = /\)$/.test(who) && !who.includes("(") ? who.slice(0, -1).trim() : who;
  return w.length > 24 ? null : { bank: bk, no: no[0], who: w };
}
// 견적서 화면 (2026-12-27 사장님이 고른 '밝은 버전' 시안): 왼쪽 금액 · 오른쪽 결제, 휴대폰은 위아래. PDF · 인쇄는 화면과 다른 A4 서류(.pr)로 나온다
const QDOC_CSS = `*{box-sizing:border-box}:root{--e:cubic-bezier(.22,.8,.2,1);--m:#646b75;--ln:#dfe3e8}body{margin:0;background:#fff;color:#0f1216;font:15px/1.6 "Pretendard Variable",Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;letter-spacing:-.01em;word-break:keep-all;overflow-wrap:anywhere}
h1,h2,p,ul{margin:0;padding:0}ul{list-style:none}a{color:inherit;text-underline-offset:4px}button{font:inherit;letter-spacing:inherit;cursor:pointer;color:inherit}:focus-visible{outline:2px solid #1747e6;outline-offset:3px}.num{font-variant-numeric:tabular-nums}.vh,.hp{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.w{display:grid;grid-template-columns:44% 56%;min-height:100vh}.l{background:#f4f5f7;padding:40px 56px 40px 40px;display:flex;justify-content:flex-end}.l>div{width:100%;max-width:420px}.r{padding:40px 40px 56px 72px}.r>div{max-width:440px;margin-top:64px}
.top{display:flex;justify-content:space-between;align-items:center}.top img{display:block;height:20px;width:auto}.lk{border:0;background:none;padding:6px 0;font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:4px}
.who{margin-top:76px;font-size:16px;font-weight:400;color:var(--m)}.amt{display:flex;align-items:baseline;font-size:60px;font-weight:700;letter-spacing:-.045em;line-height:1.2;white-space:nowrap}.amt>span:not(.vh){display:inline-block;overflow:hidden;padding-right:.045em;margin-right:-.045em}.amt i{display:inline-block;font-style:normal;animation:up .7s var(--e) both;animation-delay:calc(var(--i)*45ms + 80ms)}.amt small{font-size:.54em;font-weight:500;margin-left:4px;animation:fd .5s .5s both}@keyframes up{from{transform:translateY(105%)}}@keyframes fd{from{opacity:0}}
.til{font-size:14px;color:var(--m);margin-top:6px}.item{display:none}.x{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:0fr;transition:grid-template-rows .38s var(--e)}.x>div{overflow:hidden;visibility:hidden;opacity:0;transition:opacity .25s,visibility .38s}.x.on{grid-template-rows:1fr}.x.on>div{visibility:visible;opacity:1}
.its{margin-top:36px;border-top:1px solid #d5dae1}.its li{display:flex;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:1px solid #d5dae1}.its b{display:block;font-weight:600}.its div span{font-size:13px;color:var(--m)}.its li>span{white-space:nowrap}.sum{padding:12px 0}.sum div{display:flex;justify-content:space-between;font-size:14px;color:var(--m);padding:3px 0}.vin{font-size:13px;color:var(--m)}.no{margin-top:14px;font-size:13px;color:var(--m)}
h2{font-size:24px;line-height:1.35;letter-spacing:-.03em}.seg{position:relative;display:grid;grid-template-columns:1fr 1fr;margin-top:20px;padding:4px;background:#eef0f3;border-radius:6px}.seg:before{content:"";position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);background:#fff;border-radius:4px;box-shadow:0 1px 3px rgba(15,18,22,.16);transition:transform .34s var(--e)}.bank .seg:before{transform:translateX(100%)}.seg button{position:relative;height:50px;border:0;background:none;font-weight:600;font-size:16px;color:#5a616b;transition:color .2s}.seg [aria-pressed=true]{color:#0f1216}
.hint{margin-top:12px;font-size:14px;color:var(--m)}.ck{display:flex;gap:10px;align-items:center;margin-top:14px;cursor:pointer}.ck input{appearance:none;flex:none;width:22px;height:22px;margin:0;border:1.5px solid #8a919b;border-radius:4px;background:#fff center/100% no-repeat;transition:background-color .2s,border-color .2s}.ck input:checked{border-color:#1747e6;background-color:#1747e6;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='white' stroke-width='2'%3E%3Cpath d='M5 10.4l3.3 3.3L15 7'/%3E%3C/svg%3E")}
.f{display:block;font-size:13px;color:var(--m);margin-top:14px}.ln{display:block;width:100%;border:0;background:linear-gradient(#1747e6,#1747e6) 0 100%/0 2px no-repeat,linear-gradient(#8a919b,#8a919b) 0 100%/100% 1px no-repeat;padding:7px 0 9px;font:inherit;font-size:16px;color:#0f1216;border-radius:0;outline:0;resize:none;transition:background-size .35s var(--e)}.ln:focus{background-size:100% 2px,100% 1px}.ln::placeholder{color:#6f7680}
.pay{position:relative;width:100%;height:58px;margin-top:20px;border:0;border-radius:4px;background:#1747e6;color:#fff;font-size:17px;font-weight:700;transition:transform .15s,background .2s;overflow:hidden}.pay:hover{background:#0f36b8}.pay:active,.sec:active{transform:scale(.985)}.pay.ld{pointer-events:none}.pay span{display:inline-block}.sw,.v{animation:sw .4s var(--e)}@keyframes sw{from{transform:translateY(12px);opacity:0}}.pay.ld:after{content:"";position:absolute;left:0;bottom:0;height:3px;width:100%;background:rgba(255,255,255,.75);transform-origin:0;animation:bar 2.4s var(--e) both}@keyframes bar{from{transform:scaleX(0)}}
#tw{margin:16px -8px 0;min-height:120px}#tw[hidden],.bank #tw{display:none}.pmsg{font-size:14px;color:#a32020}.pmsg:not(:empty){margin-top:10px}.sec{display:flex;justify-content:center;align-items:center;width:100%;min-height:52px;margin-top:10px;border:0;border-radius:4px;background:#eef0f3;font-weight:600;text-decoration:none;transition:transform .15s,background .2s}.sec:hover{background:#e3e6eb}.warn{margin-bottom:18px;color:#a32020;font-weight:600}.note{margin-bottom:18px;color:#11683a;font-weight:600}.memo{margin-top:24px;font-size:14px;color:#353b44;white-space:pre-line}.help{margin-top:26px;padding-top:18px;border-top:1px solid var(--ln);font-size:14px;color:var(--m)}.help a{display:inline-block;color:#0f1216;font-weight:600;margin-left:12px}
.okm{width:52px;height:52px;display:block;margin-bottom:16px}.okm circle{fill:#1747e6;transform-origin:26px 26px;animation:pop .5s var(--e) both}.okm path{fill:none;stroke:#fff;stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:32;animation:dr .45s .3s var(--e) both}@keyframes pop{from{transform:scale(.4);opacity:0}}@keyframes dr{from{stroke-dashoffset:32}}
.acc{margin-top:22px;border-top:2px solid #0f1216;margin-bottom:18px}.acc div{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:13px 0;border-bottom:1px solid var(--ln)}.acc span{flex:none;font-size:14px;color:var(--m)}.acc b{font-size:16px;font-weight:600;text-align:right}.raw{padding:14px 0;border-bottom:1px solid var(--ln);white-space:pre-line;font-weight:600}.cp{display:inline-block;border:0;background:none;color:#1747e6;font-weight:600;font-size:14px;min-width:52px;padding:4px 0 4px 10px;text-align:right}.cp.y{color:#11683a}
.flow{margin-top:28px;margin-bottom:8px}.flow li{position:relative;padding:0 0 20px 30px}.flow li:before{content:"";position:absolute;left:0;top:6px;width:11px;height:11px;border-radius:50%;background:#fff;border:2px solid #c9ced6;z-index:1}.flow li:not(:last-child):after{content:"";position:absolute;left:5px;top:12px;bottom:-6px;width:1px;background:#c9ced6}.flow .on:before{border-color:#1747e6;background:#1747e6;animation:ring .9s .8s 2}.flow b{font-weight:600}.flow p{font-size:14px;color:var(--m)}@keyframes ring{from{box-shadow:0 0 0 0 rgba(23,71,230,.4)}to{box-shadow:0 0 0 11px rgba(23,71,230,0)}}
.fold{margin-top:22px}.fold>.lk{color:#353b44}.sm{font-size:13px;color:var(--m);margin-top:12px}.chk{margin-top:18px;border-top:1px solid #d5dae1;padding-top:12px;font-size:14px}.chk summary{cursor:pointer;font-weight:600}.chk li{padding:10px 0}.chk li b{display:block;font-weight:600}.good{color:#11683a;font-weight:600}.bad{color:#8f4a00;font-weight:600}
.pr{position:absolute;left:-9999px;top:0;width:680px}.pt{display:flex;justify-content:space-between;align-items:flex-end}.pt>b{font-size:38px;line-height:1.1;letter-spacing:-.04em}.pm{margin-top:20px;font-size:13px}.pm span{color:var(--m);margin:0 8px 0 24px}.pm span:first-child{margin-left:0}.pp{display:grid;grid-template-columns:1fr 1.4fr;gap:24px;margin-top:32px;padding-top:16px;border-top:2px solid #0f1216;font-size:13px}.pp span{color:var(--m)}.pp b{display:block;font-size:17px;margin:2px 0 4px}.pr table{width:100%;border-collapse:collapse;margin-top:36px;font-size:14px}.pr th{font-size:13px;color:var(--m);font-weight:500;text-align:left;padding:0 0 9px;border-bottom:1px solid #0f1216}.pr td{padding:13px 0;border-bottom:1px solid var(--ln)}.pr .n{text-align:right;white-space:nowrap;padding-left:14px}.pr tr{break-inside:avoid}.ps{width:310px;margin:18px 0 0 auto;font-size:14px;break-inside:avoid}.ps div{display:flex;justify-content:space-between;padding:4px 0}.ps .pg{margin-top:10px;padding-top:12px;border-top:1px solid #0f1216;align-items:baseline;font-weight:700}.pg b{font-size:23px;letter-spacing:-.02em}
@media(min-width:801px){.wide{grid-template-rows:1fr}.wide>div{visibility:visible;opacity:1}}
@media(max-width:800px){.w{display:block;min-height:0}.l{display:block;padding:20px 20px 8px}.l>div,.r>div{max-width:none}.top img{height:18px}.who{margin-top:30px;font-size:15px}.amt{font-size:min(46px,12vw)}.item{display:flex;justify-content:space-between;align-items:center;gap:14px;width:100%;border:0;border-top:1px solid #d5dae1;background:none;text-align:left;margin-top:20px;padding:14px 0;font-weight:600;font-size:16px;line-height:1.45}.item em{font-style:normal;font-weight:400;font-size:14px;color:var(--m);margin-left:8px;white-space:nowrap}.chev{flex:none;width:8px;height:8px;border-right:1.6px solid;border-bottom:1.6px solid;transform:translateY(-2px) rotate(45deg);margin:0 5px;transition:transform .3s var(--e)}[aria-expanded=true] .chev{transform:translateY(2px) rotate(225deg)}.its{margin-top:0}.no{padding-bottom:10px}.chk{margin:0;padding-bottom:12px}.r{padding:28px 20px 40px}.r>div{margin-top:0}h2{font-size:21px}.seg{margin-top:16px}}
@media print{@page{size:A4;margin:16mm 15mm}.w{display:none}.pr{position:static;width:auto}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;animation-delay:0s!important;transition-duration:.01ms!important}}`;
function qdocPage(q, id, bank, msg, env, asked, bizMsg, againMsg) {
  const sm = qdocSum(q), exp = q.at + (q.validDays || 14) * 86400e3, expired = Date.now() > exp && !q.acceptedAt, tot = won0(sm.total), items = q.items || [], b = q.biz;
  const d = (ms) => { const t = new Date(ms + 9 * 3600e3); return `${t.getUTCFullYear()}년 ${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일`; };
  const wck = env ? shopWidget(env) : "", canPay = env && qPayable(env) && !q.paidAt && !expired && sm.total >= 100, open = !q.paidAt && !q.acceptedAt && !expired, js = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  const who = q.pl ? `${q.customer ? h(nim(q.customer)) + "이 " : ""}결제하실 금액` : b ? `${h(b.name)} 견적 금액` : q.customer ? `${h(nim(q.customer))}의 견적 금액` : "견적 금액";
  const memo = q.memo ? `<p class="memo">${h(q.memo)}</p>` : "", vin = q.vatIncluded ? `<p class="vin">품목 금액은 부가세를 포함한 값입니다.</p>` : "";
  const track = `<a class="sec" href="/order/?no=${encodeURIComponent(q.no)}">주문 진행 상황 보기</a><p class="hint">견적 번호와 연락처 뒷자리 4자리로 언제든 확인하실 수 있어요.</p>`;
  const flow = (a, t) => `<ul class="flow"><li class="on"><b>${a}</b><p>${t}</p></li><li><b>제작</b><p>시작할 때 연락드려요</p></li><li><b>택배 발송</b><p>보내기 전에 사진으로 확인해요</p></li></ul>`;
  const ok = `<svg class="okm" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="26"/><path d="M16 27l7 7 13-15"/></svg>`, row = (a, v) => `<div><span>${a}</span><b class="num">${v}</b></div>`, cp = (v) => `<button type="button" class="cp" data-cp="${h(v)}">복사</button>`;
  const A = bankOf(bank), P = q.payment || {};
  const taxOn = b && b.tax, tv = (k) => h((b && b[k]) || "");
  const tw = canPay && wck ? `<div id="tw"${q.acceptedAt ? " hidden" : ""}><div id="twm"></div><div id="twa"></div></div>` : "";
  const body = q.pl ? (q.paidAt ? `${ok}<h2>결제가 끝났어요.<br>고맙습니다</h2><div class="acc">${row("결제일", d(q.paidAt))}${row("결제 방법", h(P.method || "카드"))}${P.receipt ? row("영수증", `<a class="cp" href="${h(P.receipt)}" target="_blank" rel="noopener">보기</a>`) : ""}</div>`
      : expired ? `<h2>결제할 수 있는 기간이 지났어요</h2><p class="hint">새 결제 링크가 필요하면 아래로 연락해 주세요.</p>`
      : canPay ? `<h2>결제 방법을 골라 주세요</h2><p class="hint" id="hint">한 번만 결제돼요. 끝나면 영수증을 바로 볼 수 있어요</p>${tw}<button type="button" class="pay" id="pay"><span>${tot}원 결제하기</span></button><p class="pmsg" id="payMsg" role="status"></p>`
      : `<h2>지금은 카드로 결제할 수 없어요</h2><p class="hint">아래로 연락해 주시면 바로 도와드릴게요.</p>`)
    : q.paidAt ? `${ok}<h2>결제가 끝났어요.<br>이제 제작을 준비할게요</h2><div class="acc">${row("결제일", d(q.paidAt))}${row("결제 방법", h(P.method || "카드"))}${P.receipt ? row("영수증", `<a class="cp" href="${h(P.receipt)}" target="_blank" rel="noopener">보기</a>`) : ""}</div>${track}${flow("파일 확인", "담당자가 한 번 더 봐요")}`
    : q.acceptedAt ? `${ok}<h2>주문이 확정됐어요.${bank ? "<br>아래 계좌로 입금해 주세요" : "<br>입금 계좌를 연락드릴게요"}</h2><div class="acc">${A ? (A.bank ? row("은행", h(A.bank)) : "") + row("계좌번호", h(A.no) + cp(A.no)) + (A.who ? row("예금주", h(A.who)) : "") : bank ? `<p class="raw">${h(bank)}</p>` : ""}${row("금액", tot + "원" + cp(String(sm.total)))}</div>${canPay ? `${tw}<button type="button" class="sec" data-card>카드로 결제할게요</button><p class="pmsg" id="payMsg" role="status"></p>` : ""}${flow("입금 확인", "확인하면 연락드려요")}${track}`
    : expired ? qdocAgainBox(id, q, againMsg)
    : `<h2>${canPay ? "결제 방법을 골라 주세요" : "이대로 진행할까요?"}</h2>${canPay ? `<div class="seg"><button type="button" data-m="0" aria-pressed="true">카드</button><button type="button" data-m="1" aria-pressed="false">계좌이체</button></div>` : ""}<p class="hint" id="hint">${canPay ? "결제하면 바로 주문이 확정돼요" : "주문하면 입금 계좌를 바로 알려 드려요"}</p>${tw}
<div class="x${canPay ? "" : " on"}" id="bankx"><div><form id="bankf" method="post" action="/q/${h(id)}/accept"><label class="ck"><input type="checkbox" name="tax" value="1" id="tax"${taxOn ? " checked" : ""}>세금계산서가 필요해요</label><div class="x${taxOn ? " on" : ""}" id="taxx"><div><label class="f">상호<input class="ln" name="name" maxlength="60" value="${tv("name")}" autocomplete="organization"></label><label class="f">사업자등록번호<input class="ln" name="no" maxlength="14" inputmode="numeric" placeholder="000-00-00000" value="${h(b ? bizNoFmt(b.no) : "")}"></label><label class="f">세금계산서 받을 이메일<input class="ln" type="email" name="email" maxlength="80" value="${tv("email")}" autocomplete="email"></label></div></div></form></div></div>
<button type="button" class="pay" id="pay"><span>${canPay ? `${tot}원 결제하기` : "이 견적으로 주문 확정"}</span></button><p class="pmsg" id="payMsg" role="status"></p>`;
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${q.pl ? "카드 결제" : "견적서 " + h(q.no)} | ${ORG.name}</title>
<link rel="stylesheet" href="/assets/fonts/pretendard/pretendard.css"><style>${QDOC_CSS}</style></head>
<body${open && !canPay ? ' class="bank"' : ""}><main class="w"><section class="l"><div><div class="top"><img src="/assets/img/urteam_black.webp" alt="유어팀" width="106" height="20">${q.pl ? "" : `<button type="button" class="lk" onclick="print()">PDF 저장</button>`}</div>
<h1 class="who">${q.paidAt ? "결제하신 금액" : q.acceptedAt ? "입금하실 금액" : who}</h1><p class="amt"><span class="vh">${tot}원</span>${[...tot].map((c, i) => `<span aria-hidden="true"><i style="--i:${i}">${c}</i></span>`).join("")}<small aria-hidden="true">원</small></p>
<p class="til">부가세 포함${open ? `, ${d(exp)}까지` : expired ? `, ${d(exp)}에 유효 기간이 지났어요` : ""}</p>
<button type="button" class="item" data-x="items" aria-expanded="false"><span>${h((items[0] && items[0].name) || "견적 내용")}${items.length > 1 ? `<em>외 ${items.length - 1}가지</em>` : items[0] && +items[0].qty > 1 ? `<em>${won0(items[0].qty)}개</em>` : ""}</span><i class="chev"></i></button>
<div class="x wide" id="items"><div><ul class="its num">${items.map((it) => `<li><div><b>${h(it.name)}</b>${+it.qty > 1 ? `<span>${won0(it.qty)}개, 개당 ${won0(it.price)}원</span>` : ""}</div><span>${won0(it.qty * it.price)}원</span></li>`).join("")}</ul><div class="sum num"><div><span>공급가액</span><span>${won0(sm.supply)}원</span></div><div><span>부가세 10%</span><span>${won0(sm.vat)}원</span></div></div>${vin}<p class="no">${q.pl ? "번호" : "견적 번호"} ${h(q.no)}<br>작성일 ${d(q.at)}</p></div></div>${qdocCheckBox(q)}</div></section>
<section class="r"><div class="v">${msg ? `<p class="warn" role="alert">${h(msg)}</p>` : ""}${(asked || q.askAt) && !q.paidAt && !expired ? `<p class="note">문의를 받았어요. 답을 드릴 때까지 결제하지 않으셔도 돼요.</p>` : ""}${body}${q.g3 && !expired ? `<p class="hint">불량이나 배송 파손은 <a href="/refund/#p3" target="_blank" rel="noopener">무료로 다시 만들어 드려요</a></p>` : ""}${memo}${q.rfq ? `<p class="memo">입점 출력소들의 견적도 받고 있어요. 견적이 오면 알림톡(또는 문자)으로 알려 드려요. <a href="/rfq/${h(q.rfq)}">출력소 견적 비교 보기</a></p>` : ""}${expired || q.pl ? "" : qdocAgainBox(id, q, againMsg) + qdocBizBox(id, q, bizMsg)}
<p class="help">궁금한 점이 있나요?<a href="${ORG.kakao}" target="_blank" rel="noopener">카카오톡</a><a href="tel:${ORG.phone.replace(/[^0-9]/g, "")}">전화 ${ORG.phone}</a></p></div></section></main>
<div class="pr" aria-hidden="true"><div class="pt"><b>${q.pl ? "결제 내역" : "견적서"}</b><img src="/assets/img/urteam_black.webp" alt="" width="116" height="22"></div><p class="pm"><span>${q.pl ? "번호" : "견적 번호"}</span>${h(q.no)}<span>작성일</span>${d(q.at)}<span>유효 기간</span>${d(exp)}까지</p>
<div class="pp"><div><span>받는 분</span>${b ? `<b>${h(b.name)}</b>${b.ceo ? `대표 ${h(b.ceo)}<br>` : ""}사업자등록번호 ${h(bizNoFmt(b.no))}${b.who ? `<br>담당 ${h(b.who)}` : ""}${b.email ? `<br>${h(b.email)}` : ""}` : `<b>${h(q.customer || "")}</b>`}</div><div><span>공급자</span><b>${ORG.name}</b>대표 ${ORG.ceo}, 사업자등록번호 ${ORG.biz}<br>${ORG.addr}<br>${ORG.phone}, ${ORG.email}</div></div>
<table class="num"><thead><tr><th>품목</th><th class="n">수량</th><th class="n">단가</th><th class="n">금액</th></tr></thead><tbody>${items.map((it) => `<tr><td>${h(it.name)}</td><td class="n">${won0(it.qty)}</td><td class="n">${won0(it.price)}원</td><td class="n">${won0(it.qty * it.price)}원</td></tr>`).join("")}</tbody></table>
<div class="ps num"><div><span>공급가액</span><span>${won0(sm.supply)}원</span></div><div><span>부가세 10%</span><span>${won0(sm.vat)}원</span></div><div class="pg"><span>합계</span><b>${tot}원</b></div></div>${vin}${memo}${q.paidAt ? `<p class="memo">${d(q.paidAt)} ${h(P.method || "카드")} 결제 완료</p>` : ""}</div>
${canPay ? `<script src="https://js.tosspayments.com/v2/standard"></script>` : ""}<script>(function(){var $=function(i){return document.getElementById(i)},D=document,B=D.body,pay=$("pay"),bank=B.classList.contains("bank"),busy=false;
function lab(t){var s=D.createElement("span");s.className="sw";s.textContent=t;pay.replaceChildren(s)}
function idle(){busy=false;if(pay){pay.classList.remove("ld");lab(${canPay ? `bank?"계좌이체로 주문하기":${js(tot + "원 결제하기")}` : `"이 견적으로 주문 확정"`})}}
function mode(v){bank=v;B.classList.toggle("bank",v);D.querySelectorAll("[data-m]").forEach(function(x){x.setAttribute("aria-pressed",String((x.dataset.m==="1")===v))});$("bankx").classList.toggle("on",v);$("hint").textContent=v?"주문하면 입금 계좌를 바로 알려 드려요":"결제하면 바로 주문이 확정돼요";$("payMsg").textContent="";idle()}
D.querySelectorAll("[data-m]").forEach(function(x){x.onclick=function(){if(!busy)mode(x.dataset.m==="1")}});
D.querySelectorAll("[data-x]").forEach(function(x){x.onclick=function(){var o=$(x.dataset.x).classList.toggle("on");x.setAttribute("aria-expanded",String(o))}});
var tax=$("tax"),bf=$("bankf"),need=function(){$("taxx").classList.toggle("on",tax.checked);["name","no","email"].forEach(function(k){bf.elements[k].required=tax.checked})};if(tax){tax.onchange=need;need()}
var K="ut_biz",F=["name","no","ceo","who","email"],fs=[bf,D.querySelector("#biz form")].filter(Boolean);try{var o=JSON.parse(localStorage.getItem(K)||"null");if(o)fs.forEach(function(f){if(!f.elements.name.value)F.forEach(function(k){if(o[k]&&f.elements[k])f.elements[k].value=o[k]})})}catch(e){}
function keep(f){try{var o=JSON.parse(localStorage.getItem(K)||"null")||{};F.forEach(function(k){if(f.elements[k])o[k]=f.elements[k].value});localStorage.setItem(K,JSON.stringify(o))}catch(e){}}
fs.forEach(function(f){f.addEventListener("submit",function(){if(f!==bf||tax.checked)keep(f)})});
${canPay ? `var W=null,WR=null,box=$("tw"),AMT={currency:"KRW",value:${sm.total}},OK={orderName:${js((q.pl ? "유어팀 " + ((items[0] || {}).name || "결제") : "유어팀 견적 " + q.no).slice(0, 90))},customerName:${js(String(q.customer || "").slice(0, 40))},successUrl:location.origin+"/q/${h(id)}/paid",failUrl:location.origin+"/q/${h(id)}?fail=1"},OID=${js("Q" + id.slice(0, 20) + "-")};
function draw(){if(!box)return Promise.resolve();if(WR)return WR;box.hidden=false;return WR=Promise.race([(async function(){var w=TossPayments(${js(wck)}).widgets({customerKey:TossPayments.ANONYMOUS});await w.setAmount(AMT);await w.renderPaymentMethods({selector:"#twm",variantKey:${js(String(env.SHOP_TOSS_WIDGET_VARIANT || "").trim().replace(/[^\w.-]/g, "").slice(0, 60) || "widget_Adeuk")}});
await w.renderAgreement({selector:"#twa",variantKey:${js(String(env.SHOP_TOSS_WIDGET_AGREE || "").trim().replace(/[^\w.-]/g, "").slice(0, 60) || "AGREEMENT")}});if(box)W=w})(),new Promise(function(a,b){setTimeout(function(){b(new Error("timeout"))},15000)})]).catch(function(e){W=null;if(box)box.remove();box=null;if(window.console)console.error("결제 위젯 오류",e&&e.code,e&&e.message);
try{fetch("/api/shop/fail",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code:"WIDGET_Q_"+String(e&&e.code||"UNKNOWN").replace(/[^\\w]/g,"").slice(0,30),msg:String(e&&e.message||"").slice(0,120)})}).catch(function(){})}catch(x){}})}
async function card(ev){var m=$("payMsg"),b=ev&&ev.currentTarget;if(busy)return;if(box&&box.hidden){busy=true;m.textContent="결제 방법을 불러오는 중이에요";await draw();busy=false;m.textContent="";if(W&&b){b.className="pay";b.textContent=${js(tot + "원 결제하기")};return}}
busy=true;m.textContent=pay?"":"결제 창을 여는 중이에요";if(pay){pay.classList.add("ld");lab("결제 창을 여는 중")}try{await draw();var t=Date.now().toString(36);
if(W)await W.requestPayment(Object.assign({orderId:OID+"W"+t},OK));else ${payable(env) ? `await TossPayments(${js(String(env.TOSS_CLIENT_KEY).trim())}).payment({customerKey:TossPayments.ANONYMOUS}).requestPayment(Object.assign({method:"CARD",amount:AMT,orderId:OID+t},OK))` : `throw new Error("결제 화면을 불러오지 못했어요. 새로 고친 뒤 다시 눌러 주세요.")`};idle();if(!pay)m.textContent=""}
catch(e){idle();m.textContent=/CANCEL/.test(e&&e.code||"")||/취소되었/.test(e&&e.message||"")?"결제 창을 닫으셨어요. 다시 누르면 이어서 결제할 수 있어요.":(e&&e.name!=="ReferenceError"&&e.message)||"결제 창을 열지 못했어요. 새로 고친 뒤 다시 눌러 주세요."}}
if(pay&&box)draw();
D.querySelectorAll("[data-card]").forEach(function(x){x.onclick=card});` : ""}
if(pay)pay.onclick=function(){if(busy)return;if(!bank)return ${canPay ? "card()" : "0"};if(!bf.reportValidity())return;busy=true;pay.classList.add("ld");lab("주문을 확정하는 중");bf.requestSubmit()};
D.querySelectorAll("[data-cp]").forEach(function(x){x.onclick=function(){navigator.clipboard.writeText(x.dataset.cp).then(function(){x.textContent="복사됨";x.classList.add("y");setTimeout(function(){x.textContent="복사";x.classList.remove("y")},1500)}).catch(function(){})}});
addEventListener("pageshow",function(e){if(e.persisted)idle()});if(pay&&$("bankx")&&/[?&]taxerr=/.test(location.search)&&!bank)mode(true)})();</script></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } });
}
// 유어팀 직접 출력의 국내 택배비 (관리자 '그램당 단가' 카드에서 정함, 0 = 무료, 비우면 3,500원)
const ownShip = (pr) => (pr && pr.ship != null && Number.isFinite(+pr.ship) ? Math.max(0, Math.round(+pr.ship)) : 3500);
// 견적서 '출력 전 파일 점검': 견적 때 브라우저가 잰 모양(크기 · 무게 · 열린 모서리)과 서버의 출력 가능 확인을 손님에게 그대로 보여 준다
function qdocCheckBox(q) {
  const P = q.pcheck; if (!Array.isArray(P) || !P.length) return "";
  const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString("ko-KR"), bad = P.some((c) => (c.geo && c.geo.open) || c.fab === 0);
  const rows = P.map((c, k) => { const g = c.geo, cell = [];
    if (g) cell.push(`크기 ${f1(g.s[0])} × ${f1(g.s[1])} × ${f1(g.s[2])} mm`, `예상 무게 약 ${f1(g.g)} g`,
      g.open ? `<span class="bad">구멍 · 열린 모서리 ${won0(g.open)}곳</span> → 출력 전에 저희가 메워서 뽑습니다` : `<span class="good">구멍 · 열린 모서리 없음</span>`);
    if (c.fab === 1) cell.push(`<span class="good">고른 소재로 출력 가능</span>`); else if (c.fab === 0) cell.push(`<span class="bad">고른 소재로는 확인이 필요해요</span> → 담당자가 보고 맞는 방법을 연락드립니다`);
    return `<li><b>${P.length > 1 ? k + 1 + ". " : ""}${h(c.item)}</b>${cell.join("<br>")}</li>`; }).join("");
  return `<details class="chk"${bad ? " open" : ""}><summary>파일 점검 결과 ${bad ? `<span class="bad">확인할 것이 있어요</span>` : `<span class="good">이상 없음</span>`}</summary>
<ul>${rows}</ul><p class="sm">올리신 파일을 자동으로 잰 결과입니다. 결제나 주문 확정 뒤에 담당자가 한 번 더 확인하고, 고칠 곳은 출력 전에 손봐서 뽑습니다. 금액이 달라지면 제작 전에 먼저 연락드립니다.</p></details>`;
}
// 사업자등록번호 검사 (끝자리 검증 숫자)
function bizNoOk(v) { const d = String(v || "").replace(/\D/g, ""); if (d.length !== 10) return false; const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0; for (let i = 0; i < 9; i++) sum += +d[i] * w[i]; sum += Math.floor((+d[8] * 5) / 10); return (10 - (sum % 10)) % 10 === +d[9]; }
const bizNoFmt = (v) => { const d = String(v || "").replace(/\D/g, ""); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : d; };
// 견적서 '회사 · 기관 정보 · 세금계산서': 사업자 정보를 넣으면 견적서(PDF)에 찍히고, 세금계산서 요청이 문의함 · 사장님 알림으로 간다
function qdocBizBox(id, q, bizMsg) {
  const b = q.biz || {}, card = q.paidAt && !/계좌|이체|transfer/i.test((q.payment && q.payment.method) || "카드");
  const v = (k) => h(b[k] || "");
  return `<div class="fold" id="biz"><button type="button" class="lk" data-x="bizx" aria-expanded="${bizMsg ? "true" : "false"}">${b.at ? "회사 정보 고치기" : "회사 이름으로 견적서 받기"}</button><div class="x${bizMsg ? " on" : ""}" id="bizx"><div>
<form method="post" action="/q/${h(id)}/biz">${bizMsg ? `<p class="${/받았/.test(bizMsg) ? "note" : "warn"}" style="margin:12px 0 0">${h(bizMsg)}</p>` : ""}
<p class="sm">넣은 정보는 이 견적서의 '받는 분'에 찍혀 PDF로 저장할 수 있습니다.</p>
<label class="f">상호 (법인, 기관 이름)<input class="ln" type="text" name="name" maxlength="60" required value="${v("name")}" autocomplete="organization"></label><label class="f">사업자등록번호<input class="ln" type="text" name="no" maxlength="14" required inputmode="numeric" placeholder="000-00-00000" value="${h(bizNoFmt(b.no))}"></label>
<label class="f">대표자 (선택)<input class="ln" type="text" name="ceo" maxlength="30" value="${v("ceo")}"></label><label class="f">담당자, 부서 (선택)<input class="ln" type="text" name="who" maxlength="40" value="${v("who")}"></label>
<label class="f">세금계산서 받을 이메일<input class="ln" type="email" name="email" maxlength="80" value="${v("email")}" autocomplete="email"></label>
<label class="ck"><input type="checkbox" name="tax" value="1"${b.tax ? " checked" : ""}><span>세금계산서 발행을 요청합니다</span></label>
<p class="sm">${card ? "카드로 결제하셨어요. 카드 결제는 카드 전표가 증빙이 되어 세금계산서를 따로 발행하지 않습니다(부가가치세법). 필요하면 카드 영수증을 이용해 주세요." : "세금계산서는 <b>계좌이체로 주문 확정 · 입금</b>하신 경우 입금 확인 뒤 발행해 이메일로 보내 드립니다. 카드 결제는 카드 전표가 증빙이 되어 세금계산서를 따로 발행하지 않습니다."}</p>
<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px"><button type="submit" class="sec">회사 정보 저장</button></form></div></div></div>`;
}
// 견적서 '같은 걸로 다시 주문': 결제 · 주문 확정한 견적에서 단추 하나로 같은 내용의 새 문의를 만든다(파일은 지난 문의에 있음, 새 견적서는 사람이 확인 뒤 보냄)
// 유효 기간이 지난(아직 확정 · 결제 안 한) 견적서에서는 같은 단추가 '새 견적 받기'가 된다 — 예전에는 글 한 줄만 나와 손님이 할 수 있는 일이 없었다 (2026-12-24)
const qdocOld = (q) => !q.paidAt && !q.acceptedAt && Date.now() > q.at + (q.validDays || 14) * 86400e3;
function qdocAgainBox(id, q, msg) {
  const old = qdocOld(q); if (!q.paidAt && !q.acceptedAt && !old) return "";
  const ok = /받았/.test(msg || "") || (old && !!q.againAt);
  if (old) return `<div id="again"><h2>${ok ? "새 견적 요청을 받았습니다" : "유효 기간이 지났습니다.<br>새 견적을 보내 드릴까요?"}</h2>${msg && !/받았/.test(msg) ? `<p class="warn" style="margin:10px 0 0">${h(msg)}</p>` : ""}
${ok ? `<p class="hint">담당자가 확인한 뒤 영업일 기준 1일 안에 연락드립니다.</p>` : `<p class="hint">같은 내용으로 다시 계산해 드립니다. 파일을 또 올리지 않으셔도 됩니다. 재료값이나 환율이 바뀌었으면 금액이 조금 다를 수 있습니다.</p>
<form method="post" action="/q/${h(id)}/again"><label class="f">바꿀 점 (선택)<input class="ln" type="text" name="memo" maxlength="300" placeholder="예: 수량을 20개로, 색은 검은색으로"></label>
<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit" class="pay">새 견적 받기</button></form>`}</div>`;
  return `<div class="fold" id="again"><button type="button" class="lk" data-x="againx" aria-expanded="${msg ? "true" : "false"}">같은 걸로 다시 주문</button><div class="x${msg ? " on" : ""}" id="againx"><div>${msg ? `<p class="${ok ? "note" : "warn"}" style="margin:12px 0 0">${h(msg)}</p>` : ""}
${ok ? "" : `<p class="sm">지난번과 같은 파일 · 소재로 다시 만들고 싶으면 눌러 주세요. 파일을 다시 올리지 않아도 됩니다. 담당자가 확인한 뒤 새 견적서를 보내 드립니다(재료값 · 환율이 바뀌었으면 금액이 조금 다를 수 있어요).</p>
<form method="post" action="/q/${h(id)}/again"><label class="f">수량 (비우면 지난번과 같게)<input class="ln" type="text" name="qty" maxlength="60" placeholder="예: 50개로"></label><label class="f">바꿀 점 (선택)<input class="ln" type="text" name="memo" maxlength="300" placeholder="예: 색만 흰색으로"></label>
<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit" class="sec">다시 주문 요청하기</button></form>`}</div></div></div>`;
}
async function qdocAgain(req, env, kv, id, q) {
  const back = (m) => new Response(null, { status: 303, headers: { location: "/q/" + id + "?again=" + encodeURIComponent(m) + "#again" } });
  const old = qdocOld(q); if (!q.paidAt && !q.acceptedAt && !old) return back("결제하거나 주문을 확정한 견적에서만 쓸 수 있어요.");
  if (shopBusy(req, 4)) return back("잠시 뒤 다시 보내 주세요.");
  const f = await req.formData().catch(() => null); if (!f) return back("내용을 읽지 못했습니다.");
  if (String(f.get("website") || "")) return back("받았습니다.");
  const now = Date.now(); if (q.againAt && now - q.againAt < 10 * 60e3) return back("받았습니다. 방금 보내 주신 요청을 확인하고 있어요.");
  const S = (k, m) => String(f.get(k) || "").replace(/[<>]/g, "").trim().slice(0, m), qty = S("qty", 60), memo = S("memo", 300);
  const prev = q.lead ? await kv.get("lead:" + q.lead, "json").catch(() => null) : null;
  const nid = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6);
  const lead = { status: "new", at: now, notes: "", name: (prev && prev.name) || q.customer || "", phone: (prev && prev.phone) || "", email: (prev && prev.email) || "", funnel: "reorder", page: old ? (prev && prev.page) || "/3d-printing/" : "/3d-printing/",
    reorderOf: q.lead || "", message: `${old ? `[유효 기간 지난 견적 · 새 견적 요청] 지난 견적 ${q.no}` : `[3D프린팅 같은 걸로 다시 주문] 지난 견적 ${q.no}`}\n` + (q.items || []).map((it) => `- ${it.name}${it.qty > 1 ? ` × ${it.qty}` : ""}`).join("\n") + `\n원하는 수량: ${qty || "지난번과 같게"}` + (memo ? `\n바꿀 점: ${memo}` : "") + (q.lead ? `\n모델 파일 · 사업자 정보는 지난 문의(${q.lead})에 있습니다` : "") };
  if (q.biz) lead.biz = q.biz;
  await kv.put("lead:" + nid, JSON.stringify(lead), { expirationTtl: LEAD_TTL });
  q.againAt = now; await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL });
  await ownerAlert(env, `💬 ${old ? "새 견적 요청(유효 기간 지남)" : "다시 주문 요청"} · 지난 견적 ${q.no} ${lead.name}${qty ? " · 수량 " + qty : ""}${memo ? " · " + memo : ""} — 관리자 > 문의함에서 새 견적서를 보내 주세요`, "inbox/" + nid).catch(() => {});
  return back("받았습니다. 담당자가 확인한 뒤 새 견적서를 보내 드립니다.");
}
async function qdocBiz(req, env, kv, id, q) {
  const back = (m) => new Response(null, { status: 303, headers: { location: "/q/" + id + "?biz=" + encodeURIComponent(m) + "#biz" } });
  if (shopBusy(req, 6)) return back("잠시 뒤 다시 보내 주세요.");
  const f = await req.formData().catch(() => null); if (!f) return back("내용을 읽지 못했습니다.");
  if (String(f.get("website") || "")) return back("받았습니다.");
  const e = await qdocBizSave(env, kv, q, id, f); if (e) return back(e);
  return back("받았습니다. 견적서의 받는 분에 반영했어요." + (q.biz.tax ? " 세금계산서는 입금 확인 뒤 이메일로 보내 드립니다." : ""));
}
// 사업자 정보 저장 (회사 정보 칸 · 계좌이체 주문의 세금계산서 칸 공용). 잘못된 값이면 손님에게 보일 글을, 저장했으면 "" 를 돌려준다
async function qdocBizSave(env, kv, q, id, f) {
  const S = (k, m) => String(f.get(k) || "").replace(/[<>]/g, "").trim().slice(0, m), old = q.biz || {};
  const b = { name: S("name", 60), no: S("no", 14).replace(/\D/g, ""), ceo: f.has("ceo") ? S("ceo", 30) : old.ceo || "", who: f.has("who") ? S("who", 40) : old.who || "", email: S("email", 80), tax: S("tax", 2) === "1" };
  if (!b.name) return "상호를 넣어 주세요.";
  if (!bizNoOk(b.no)) return "사업자등록번호 10자리를 다시 확인해 주세요.";
  if (b.tax && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return "세금계산서를 받을 이메일을 넣어 주세요.";
  const first = !q.biz || q.biz.tax !== b.tax || q.biz.no !== b.no, now = Date.now(); b.at = now; q.biz = b;
  await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL });
  const line = `[사업자 정보${b.tax ? " · 세금계산서 요청" : ""}] ${b.name} · ${bizNoFmt(b.no)}${b.ceo ? " · 대표 " + b.ceo : ""}${b.who ? " · 담당 " + b.who : ""}${b.email ? " · " + b.email : ""}`;
  if (q.lead) { const L = await kv.get("lead:" + q.lead, "json").catch(() => null); if (L) { L.biz = b; L.asks = [...(L.asks || []), { at: now, msg: line }].slice(-20); await kv.put("lead:" + q.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL }); } }
  if (first) await ownerAlert(env, `💬 견적 ${q.no} ${line}${q.paidAt ? " (카드 결제 — 세금계산서 대신 카드 전표)" : ""}`, "inbox/" + (q.lead || "")).catch(() => {});
  return "";
}
const oidQW = (oid) => /-W[a-z0-9]+$/.test(oid); // 견적서 · 결제 링크를 위젯으로 낸 주문 번호
const qdocPay = (dt, pk, oid) => ({ key: pk, orderId: oid, ...(oidQW(oid) ? { w: 1 } : {}), method: String((dt.easyPay && dt.easyPay.provider) || dt.method || "카드"), approvedAt: String(dt.approvedAt || ""), receipt: String((dt.receipt && dt.receipt.url) || ""), card: String((dt.card && dt.card.issuerCode) || "") });
// 결제 승인 뒤 할 일 (결제 완료 표시, 장부, 알림, 문의 상태): 손님 창이 돌아올 때와 토스 웹훅 둘 다 부른다. 견적서마다 한 번만
async function qdocFinalize(env, kv, id, dt, pk, oid) {
  const lock = "qfin:" + id; if (await kv.get(lock)) return false; await kv.put(lock, "1", { expirationTtl: 600 });
  const q = await kv.get("qdoc:" + id, "json"); if (!q || q.paidAt) return false;
  const now = Date.now(), sm = qdocSum(q);
  q.paidAt = now; q.acceptedAt = q.acceptedAt || now;
  q.payment = qdocPay(dt, pk, oid);
  await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL });
  await kv.put("qpaid:" + id, JSON.stringify({ paidAt: q.paidAt, acceptedAt: q.acceptedAt, payment: q.payment }), { expirationTtl: LEAD_TTL }); // 늦게 읽힌 옛 사본이 조회 수를 적으며 결제 표시를 지우지 못하게 따로 둔다
  // 장부에 카드 매출 기록 (관리자 장부와 같은 저장 공간)
  let ledgerId = "";
  // 장부의 '사업' 칸: 견적에 이어진 문의가 어느 분야인지로 정한다 (3D · 마케팅 · 유통 · 수출 · 그 밖은 공통)
  const QL = q.lead ? await kv.get("lead:" + q.lead, "json").catch(() => null) : null;
  const biz = q.pl ? PL_BIZ[q.pl] || "공통" : !QL || is3dLead(QL) ? "3D프린팅" : /\/marketing\/|마케팅/.test((QL.page || "") + (QL.message || "")) ? "마케팅" : /\/distribution\/|유통|수출/.test((QL.page || "") + (QL.message || "")) ? "유통 · 수출" : "공통";
  try { const L = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] }; ledgerId = crypto.randomUUID();
    L.rows.push({ id: ledgerId, date: new Date(now + 9 * 3600e3).toISOString().slice(0, 10), kind: "sale", biz, partner: String(q.customer || ""), item: q.pl ? `${((q.items || [])[0] || {}).name || "결제"} (카드 결제 링크 ${q.no})` : "견적 " + q.no + " 카드 결제", supply: sm.supply, vat: sm.vat, evidence: "card", nodeduct: false, memo: "토스 결제 " + oid, at: now });
    await kv.put("admin:ledger", JSON.stringify(L)); } catch { ledgerId = ""; }
  await ownerAlert(env, `💳 카드 결제 완료 ${won0(sm.total)}원\n${[q.customer, q.pl ? ((q.items || [])[0] || {}).name : "견적 " + q.no].filter(Boolean).join(" · ")}`, q.pl ? "list" : "inbox/" + (q.lead || ""), 400).catch(() => {});
  if (q.lead) { const L = await kv.get("lead:" + q.lead, "json"); if (L) { L.status = "paid"; L.paidAt = L.paidAt || now; L.acceptedAt = L.acceptedAt || now; L.amount = sm.total; if (ledgerId) L.ledgerId = ledgerId; await kv.put("lead:" + q.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL });
    if (L.jlc && L.jlc.length) await p3JlcOrder(env, kv, q.lead, false).catch(() => {}); } } // 제휴 생산 줄: 설정이 켜져 있으면 JLC 에 주문(결제 대기)을 만든다
  return true;
}
async function qdocPublic(req, env, url) {
  const kv = store(env), m = url.pathname.match(/^\/q\/([A-Za-z0-9]{12,40})(\/accept|\/paid|\/ask|\/biz|\/again)?\/?$/);
  if (!kv || !m) return new Response("견적서를 찾을 수 없습니다.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const id = m[1], q = await kv.get("qdoc:" + id, "json"), paid = url.pathname.endsWith("/paid");
  if (!q) return new Response("견적서를 찾을 수 없습니다. 주소를 다시 확인해 주세요.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (!q.paidAt) { const P = await kv.get("qpaid:" + id, "json"); if (P && P.paidAt) Object.assign(q, P); }
  const bank = (await kv.get("admin:bank")) || "";
  if (paid) { // 토스 결제창에서 돌아옴: 금액 · 주문번호를 맞춰 본 뒤 승인
    const pk = url.searchParams.get("paymentKey") || "", oid = url.searchParams.get("orderId") || "", amt = Math.round(+url.searchParams.get("amount") || 0), sm = qdocSum(q);
    if (q.paidAt) return new Response(null, { status: 303, headers: { location: "/q/" + id } });
    if (!pk || !oid.startsWith("Q" + id.slice(0, 20) + "-") || amt !== sm.total) return qdocPage(q, id, bank, "결제 정보가 견적 금액과 맞지 않아 승인하지 않았습니다. 다시 시도하거나 연락 주세요.", env);
    const penv = shopTossEnv(env, { w: oidQW(oid) });
    const r = await tgToss(penv, "/v1/payments/confirm", { paymentKey: pk, orderId: oid, amount: amt }, "qpay-" + oid);
    if (!r.ok) return qdocPage(q, id, bank, r.unknown ? "결제 결과를 확인하지 못했습니다. 잠시 뒤 이 페이지를 새로 고치거나 연락 주세요." : "결제가 승인되지 않았습니다: " + tgWhy(r), env);
    const now = Date.now(), dt = r.data || {};
    if (dt.status && dt.status !== "DONE") { // 가상계좌처럼 아직 돈이 들어오지 않은 결제는 '결제 완료'로 적지 않는다
      const va = dt.virtualAccount || {}; await ownerAlert(env, `💳 결제 링크 ${q.no} ${won0(sm.total)}원, 아직 입금 전(${String(dt.method || dt.status).slice(0, 20)}). 토스 상점관리자에서 입금을 확인해 주세요`, "list").catch(() => {});
      return qdocPage(q, id, bank, va.accountNumber ? `아직 입금 전이에요. 안내받은 계좌(${String(va.accountNumber).slice(0, 30)})로 입금해 주시면 확인한 뒤 연락드릴게요.` : "결제가 아직 끝나지 않았어요. 잠시 뒤 확인해서 연락드릴게요.", env);
    }
    if (!(await qdocFinalize(env, kv, id, dt, pk, oid))) return qdocPage({ ...q, paidAt: now, acceptedAt: q.acceptedAt || now, payment: qdocPay(dt, pk, oid) }, id, bank, "", env); // 웹훅이 먼저 적는 중: 결제 단추를 다시 보이지 않는다
    return new Response(null, { status: 303, headers: { location: "/q/" + id } });
  }
  if (q.pl && m[2]) return new Response(null, { status: 303, headers: { location: "/q/" + id } });
  if (m[2] === "/ask") return req.method === "POST" ? qdocAsk(req, env, kv, id, q) : new Response(null, { status: 303, headers: { location: "/q/" + id } });
  if (m[2] === "/again") return req.method === "POST" ? qdocAgain(req, env, kv, id, q) : new Response(null, { status: 303, headers: { location: "/q/" + id } });
  if (m[2] === "/biz") return req.method === "POST" ? qdocBiz(req, env, kv, id, q) : new Response(null, { status: 303, headers: { location: "/q/" + id } });
  if (m[2] && req.method === "POST") {
    const exp = q.at + (q.validDays || 14) * 86400e3;
    if (!q.acceptedAt && Date.now() <= exp) {
      const f = await req.formData().catch(() => null), e = f && f.get("tax") === "1" ? await qdocBizSave(env, kv, q, id, f) : "";
      if (e) return new Response(null, { status: 303, headers: { location: "/q/" + id + "?taxerr=" + encodeURIComponent(e) } });
      q.acceptedAt = Date.now(); await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL });
      if (q.lead) { const L = await kv.get("lead:" + q.lead, "json"); if (L) { L.status = "accepted"; L.acceptedAt = L.acceptedAt || Date.now(); await kv.put("lead:" + q.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL }); } }
    }
    return new Response(null, { status: 303, headers: { location: "/q/" + id } });
  }
  if (!req.headers.get("cookie")?.includes("ut_admin=")) { q.views = (q.views || 0) + 1; q.viewedAt = q.viewedAt || Date.now(); await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL }); }
  const g3 = !!q.lead && is3dLead(await kv.get("lead:" + q.lead, "json").catch(() => null)); // 3D 견적서에만 재제작 기준 한 줄(/refund/#p3). 저장하지 않는다
  return qdocPage({ ...q, g3 }, id, bank, url.searchParams.get("fail") ? "결제가 취소되었거나 완료되지 않았습니다. 다시 시도해 주세요." : url.searchParams.get("taxerr") ? "세금계산서 정보를 확인해 주세요: " + String(url.searchParams.get("taxerr")).slice(0, 80) : url.searchParams.get("askerr") ? "문의를 보내지 못했습니다: " + String(url.searchParams.get("askerr")).slice(0, 80) : "", env, url.searchParams.get("asked") === "1", String(url.searchParams.get("biz") || "").slice(0, 120), String(url.searchParams.get("again") || "").slice(0, 120));
}
// ── 견적서에서 '추가 문의 · 모델 수정 요청' ─────────────────────────────────────────
// 2026-12-27 사장님 요청으로 견적서 화면의 문의 단추는 뺐다(카카오톡 · 전화로 안내). 이미 열어 둔 예전 화면에서 보내는 것만 받으려고 남겨 둔다.
// 결제 전에 손님이 질문이나 고친 모델 파일을 보낸다 → 문의(lead)에 asks · files 로 붙고 사장님 알림. 결제 독촉 문자(p3PayRemind)는 이 문의에 더 보내지 않는다.
// 금액이 바뀌면 사장님이 관리자에서 견적서를 새로 만들어 보낸다(이 견적서는 그대로 둠).
async function qdocAsk(req, env, kv, id, q) {
  const back = (p) => new Response(null, { status: 303, headers: { location: "/q/" + id + p } });
  if (q.paidAt) return back("");
  if (shopBusy(req, 6)) return back("?askerr=" + encodeURIComponent("잠시 뒤 다시 보내 주세요."));
  const f = await req.formData().catch(() => null); if (!f) return back("?askerr=" + encodeURIComponent("내용을 읽지 못했습니다."));
  if (String(f.get("website") || "")) return back("?asked=1");
  const msg = String(f.get("msg") || "").trim().slice(0, 2000), file = f.get("file"), now = Date.now();
  const hasFile = file instanceof Blob && file.size > 0;
  if (!msg && !hasFile) return back("?askerr=" + encodeURIComponent("궁금한 점을 적거나 파일을 골라 주세요."));
  if (hasFile && file.size > (env.FILES ? vfMax(env) : 5 * 1024 * 1024)) return back("?askerr=" + encodeURIComponent("파일이 너무 큽니다. 카카오톡이나 이메일로 보내 주세요."));
  let fname = "";
  const L = q.lead ? await kv.get("lead:" + q.lead, "json") : null;
  if (L) {
    if (hasFile) {
      const n = Math.max(1, ...(L.files || []).map((x) => +x.n || 1)) + 1, meta = { name: String(file.name || "model").slice(0, 120), size: file.size, type: file.type || "" };
      await vfPut(env, kv, "leadfile:" + q.lead + "-" + n, await file.arrayBuffer(), meta, { expirationTtl: LEAD_TTL });
      L.files = [...(L.files || []), { n, ...meta, ask: 1 }].slice(-20); fname = meta.name;
    }
    L.asks = [...(L.asks || []), { at: now, msg, file: fname || undefined }].slice(-20); L.askAt = now;
    await kv.put("lead:" + q.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL });
  } else if (hasFile) fname = String(file.name || "model").slice(0, 120) + " (파일은 문의에 붙지 않아 저장 못 함 — 손님께 다시 받기)";
  q.askAt = now; q.asks = (q.asks || 0) + 1; await kv.put("qdoc:" + id, JSON.stringify(q), { expirationTtl: LEAD_TTL });
  await ownerAlert(env, `💬 추가 문의 · ${q.customer || "이름 없음"}\n${msg.replace(/\s+/g, " ").slice(0, 200) || "(글 없음)"}\n\n견적 ${q.no}${fname ? " · 새 파일 " + fname : ""}`, "inbox/" + (q.lead || ""), 500).catch(() => {});
  return back("?asked=1");
}
// ── 주문 조회 (/order/ 페이지가 부른다): 견적 번호 + 연락처 뒷자리 4자리 ───────────────
const ORDER_STEPS = [["accepted", "주문 확정"], ["paid", "결제 완료"], ["making", "제작 중"], ["shipped", "발송"], ["done", "완료"]];
// 해외 제휴 생산(외주) 주문: 제작 중을 '해외 공장 제작 → 국제 배송 · 통관'으로 나눠 보여 준다
const EXT_STAGE = { factory: "해외 공장 제작 중", intl: "국제 배송 중", customs: "통관 중" };
const INTL = { dhl: ["DHL", "https://www.dhl.com/kr-ko/home/tracking/tracking-express.html?submit=1&tracking-id="], fedex: ["FedEx", "https://www.fedex.com/fedextrack/?trknbr="],
  ups: ["UPS", "https://www.ups.com/track?loc=ko_KR&tracknum="], ems: ["EMS(우체국)", "https://service.epost.go.kr/trace.RetrieveEmsRigiTraceList.comm?POST_CODE="], other: ["기타 국제 배송", ""] };
const EXT_STEPS = ["주문 확정", "결제 완료", "해외 공장 제작", "국제 배송 · 통관", "국내 발송", "완료"];
const ohits = new Map();
async function orderStatus(req, env) {
  const kv = store(env); if (!kv) return QJ({ error: "off" }, 503);
  const ip = req.headers.get("cf-connecting-ip") || "0", now = Date.now(), t = (ohits.get(ip) || []).filter((x) => now - x < 3600e3);
  if (t.length >= 20) return QJ({ error: "busy" }, 429); t.push(now); ohits.set(ip, t);
  const b = await req.json().catch(() => ({})), no = String(b.no || "").trim().toUpperCase(), p4 = String(b.phone || "").replace(/\D/g, "").slice(-4);
  if (!/^\d{6}-[A-Z0-9]{4}$/.test(no) || p4.length !== 4) return QJ({ error: "input" }, 400);
  const qid = await kv.get("qno:" + no); const q = qid && (await kv.get("qdoc:" + qid, "json"));
  const L = q && q.lead ? await kv.get("lead:" + q.lead, "json") : null;
  if (!q || !L || String(L.phone || "").replace(/\D/g, "").slice(-4) !== p4) return QJ({ error: "none" }, 404);
  const st = L.status === "quoted" || L.status === "new" ? (q.paidAt ? "paid" : q.acceptedAt ? "accepted" : "quoted") : L.status;
  const idx = ORDER_STEPS.findIndex(([k]) => k === st), sh = L.ship && SHIP[L.ship.carrier], x = L.ext && (L.ext.no || L.ext.stage || L.ext.track) ? L.ext : null;
  let label = (ORDER_STEPS.find(([k]) => k === st) || [0, st === "quoted" ? "견적 보냄" : st === "lost" ? "보류 · 취소" : "접수"])[1], step = idx, steps = ORDER_STEPS.map(([, l]) => l), intl = null;
  if (x) { // 외주 주문 단계: accepted 0 · paid 1 · making(factory 2 / intl · customs 3) · shipped 4 · done 5
    steps = EXT_STEPS; step = { accepted: 0, paid: 1, making: x.stage === "intl" || x.stage === "customs" ? 3 : 2, shipped: 4, done: 5 }[st] ?? -1;
    if (st === "making") label = EXT_STAGE[x.stage] || "해외 공장 제작 중";
    const ic = INTL[x.carrier]; if (x.track || x.eta) intl = { carrier: ic ? ic[0] : "", no: x.track || "", url: ic && ic[1] && x.track ? ic[1] + encodeURIComponent(x.track) : "", eta: x.eta || "" };
  }
  const rv = p3CanReview(L) ? p3Mine(await kv.get("p3:r:" + no, "json")) : null; // 3D 의뢰 후기 (발송 · 완료된 3D 주문만)
  return QJ({ no, status: st, label, step, steps, ext: !!x, intl, rv, total: qdocSum(q).total, paid: !!q.paidAt, quote: "/q/" + qid,
    ship: L.ship ? { carrier: sh ? sh[0] : L.ship.carrier, no: L.ship.no || "", url: sh && sh[1] && L.ship.no ? sh[1] + encodeURIComponent(L.ship.no) : "" } : null, updated: L.updatedAt || q.paidAt || q.acceptedAt || q.at });
}
async function listJson(kv, prefix, max) {
  const names = []; let cursor;
  do { const pg = await kv.list({ prefix, cursor }); for (const k of pg.keys) names.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && names.length < 5000);
  const out = [], ks = names.sort().reverse().slice(0, max); // 한 번에 25개씩 함께 읽는다 (12-21: 하나씩 기다리면 관리자 쇼핑몰 탭이 수 초 걸림)
  for (let i = 0; i < ks.length; i += 25) { const vs = await Promise.all(ks.slice(i, i + 25).map((k) => kv.get(k, "json").catch(() => null)));
    vs.forEach((v, j) => { if (v && !(prefix === "lead:" && !v.at)) out.push({ id: ks[i + j].slice(prefix.length), ...v }); }); } // lead:kakao 같은 설정값은 문의가 아니다 (섞이면 문의함 화면이 멈춤)
  return out;
}

// ── 모델 보관함 저장 · 목록 (KV: vault:<id> = 정보, vaultf:<id> = 파일, 한 파일 24MB 까지) ─────────
const VAULT_BRANDS = { ondeung: "온등", adeuk: "아득", etc: "기타" };
const BRAND_DEF = [{ id: "ondeung", name: "온등" }, { id: "adeuk", name: "아득" }];
const brandOk = (b) => (VAULT_BRANDS[b] || /^[a-z][a-z0-9-]{1,19}$/.test(String(b || "")) ? String(b) : "etc"); // 새 브랜드는 관리자 '브랜드 목록'에서 이름을 붙인다
async function brandList(env) { const kv = store(env); try { const l = kv && (await kv.get("admin:brands", "json")); if (Array.isArray(l) && l.length) return l; } catch {} return BRAND_DEF; }
// 큰 파일: Cloudflare R2 묶음(이름 FILES)을 붙이면 R2 에(파일 하나 95MB 까지), 없으면 지금처럼 KV 에(24MB 까지). 읽을 때는 R2 → KV 순서로 찾는다
const vfMax = (env) => (env && env.FILES ? 95 : 24) * 1024 * 1024;
async function vfPut(env, kv, key, buf, meta, opt = {}) {
  if (env && env.FILES) { await env.FILES.put(key, buf, { customMetadata: Object.fromEntries(Object.entries(meta || {}).map(([k, v]) => [k, String(v)])) }); return "r2"; }
  await kv.put(key, buf, { ...opt, metadata: meta }); return "kv";
}
async function vfGet(env, kv, key) {
  if (env && env.FILES) { const o = await env.FILES.get(key).catch(() => null); if (o) return { body: o.body, metadata: o.customMetadata || {} }; }
  const r = await kv.getWithMetadata(key, "arrayBuffer"); return r && r.value ? { value: r.value, body: r.value, metadata: r.metadata || {} } : null;
}
async function vfBuf(env, kv, key) { const r = await vfGet(env, kv, key); if (!r) return null; return { value: r.value || (await new Response(r.body).arrayBuffer()), metadata: r.metadata }; }
async function vfDel(env, kv, key) { if (env && env.FILES) await env.FILES.delete(key).catch(() => {}); await kv.delete(key); }
async function vaultPut(env, kv, f, by) {
  if (!f) return { error: "form" };
  const brand = brandOk(String(f.get("brand") || "")), note = String(f.get("note") || "").slice(0, 300), out = [], bad = [];
  for (const file of f.getAll("file")) {
    if (!(file instanceof Blob) || !file.size) continue;
    if (file.size > vfMax(env)) { bad.push(String(file.name || "")); continue; }
    const now = Date.now(), id = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(8);
    const meta = { name: String(file.name || "model").slice(0, 150), size: file.size, brand, note, at: now, by: String(by || "").slice(0, 40) };
    meta.at2 = await vfPut(env, kv, "vaultf:" + id, await file.arrayBuffer(), { name: meta.name }); // at2 = 어디에 넣었나(r2 · kv)
    await kv.put("vault:" + id, JSON.stringify(meta), { metadata: meta });
    out.push({ id, ...meta });
  }
  return { ok: true, saved: out.length, rows: out, tooBig: bad };
}
// [gdv] 구글 드라이브 → 모델 보관함 자동 가져오기: 사장님이 드라이브의 온등 폴더를 서비스 계정 메일과 '공유'(보기)하면,
// 정기 작업이 이름이 ondeung_ 로 시작하는 zip · stl · obj · 3mf 를 찾아 보관함에 넣는다(브랜드 온등). 한 번 가져온 파일은 KV gdv:<드라이브 번호> 로 기억, 드라이브에서 고치면 다시 가져온다.
// 열쇠: GDRIVE_SA(없으면 구글 쇼핑용 GMC_SA 를 같이 씀). 파일은 서버 보관함에만 — 공개 저장소에는 절대 넣지 않는다.
const gdvSa = (env) => { try { const j = JSON.parse(String(env.GDRIVE_SA || "")); if (j && j.client_email && j.private_key) return j; } catch {} return gmcSa(env); };
async function gdvSync(env, max = 6) {
  const sa = gdvSa(env), kv = store(env); if (!sa || !kv) return "off";
  const tok = await gmcToken(env, "https://www.googleapis.com/auth/drive.readonly", sa), H = { authorization: "Bearer " + tok };
  const q = "name contains 'ondeung_' and trashed = false and mimeType != 'application/vnd.google-apps.folder'", files = []; let pt = "";
  for (let i = 0; i < 10; i++) {
    const r = await fetch("https://www.googleapis.com/drive/v3/files?pageSize=500&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=" + encodeURIComponent("nextPageToken,files(id,name,size,modifiedTime)") + "&q=" + encodeURIComponent(q) + (pt ? "&pageToken=" + encodeURIComponent(pt) : ""), { headers: H, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("드라이브 목록을 읽지 못했어요: " + String((j.error && j.error.message) || r.status).slice(0, 160));
    files.push(...(j.files || [])); pt = j.nextPageToken; if (!pt) break;
  }
  const want = files.filter((f) => /\.(zip|stl|obj|3mf|step|stp)$/i.test(f.name || "") && !/^ondeung_.*(manual|guide|설명)/i.test(f.name || ""));
  const out = { seen: want.length, got: 0, skip: 0, big: 0, err: 0, left: 0 }, lim = vfMax(env);
  for (const f of want) {
    const k = "gdv:" + f.id, old = await kv.get(k, "json");
    if (old && old.m === f.modifiedTime) { out.skip++; continue; }
    if (out.got >= max) { out.left++; continue; }
    const size = +f.size || 0; if (size > lim) { out.big++; await kv.put(k, JSON.stringify({ m: f.modifiedTime, big: size })); continue; }
    try {
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media&supportsAllDrives=true`, { headers: H, signal: AbortSignal.timeout(60000) });
      if (!r.ok || !r.body) { out.err++; continue; }
      const now = Date.now(), id = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(8);
      const meta = { name: String(f.name).slice(0, 150), size, brand: "ondeung", note: "구글 드라이브에서 자동으로 가져옴", at: now, by: "drive" };
      if (env.FILES && size) { await env.FILES.put("vaultf:" + id, r.headers.get("content-length") ? r.body : await r.arrayBuffer(), { customMetadata: { name: meta.name } }); meta.at2 = "r2"; } // R2 는 메모리에 다 올리지 않고 흘려 넣는다
      else meta.at2 = await vfPut(env, kv, "vaultf:" + id, await r.arrayBuffer(), { name: meta.name });
      if (old && old.v) { await kv.delete("vault:" + old.v); await vfDel(env, kv, "vaultf:" + old.v); await kv.delete("ca:" + old.v); } // 드라이브에서 고친 파일은 예전 것을 바꾼다
      await kv.put("vault:" + id, JSON.stringify(meta), { metadata: meta });
      await kv.put(k, JSON.stringify({ m: f.modifiedTime, v: id })); out.got++;
    } catch { out.err++; }
  }
  await kv.put("gdv:st", JSON.stringify({ at: Date.now(), ...out, sa: sa.client_email }));
  return out;
}
async function vaultList(kv) {
  const rows = []; let cursor;
  do { const pg = await kv.list({ prefix: "vault:", cursor }); for (const k of pg.keys) rows.push({ id: k.name.slice(6), ...(k.metadata || {}) }); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && rows.length < 5000);
  return rows.sort((a, b) => (b.at || 0) - (a.at || 0));
}
// 자동 보관: 다른 작업(작업 세션 · 스크립트)이 열쇠(VAULT_KEY, Cloudflare Secret)를 들고 파일을 넣는다. 열쇠가 없으면 꺼져 있다
// ── 모델 아카이브 목록 저장 (관리자 화면의 '목록 파일 올리기' · 자동 갱신 공용) ──
// 포장표 CSV: 이름이 정해진 파일만, 한 파일 200KB 까지 (표 내용은 관리자 화면이 읽어서 그린다)
const PACK_FILES = ["금속_키트별.csv", "금속_규격별_합계.csv", "표준_받침봉_배정.csv", "받침봉_길이목록.csv", "상자_배정.csv", "부자재_원가.csv"];
const packClean = (P) => Object.fromEntries(Object.entries(P || {}).map(([k, v]) => [String(k).split("/").pop(), v]).filter(([k, v]) => PACK_FILES.includes(k) && typeof v === "string" && v.length < 2e5).map(([k, v]) => [k, v.replace(/^\uFEFF/, "")]));
async function archiveSave(kv, t, by) {
  const bad = (e, st) => new Response(`{"error":"${e}"}`, { status: st, headers: { "content-type": "application/json" } });
  if (t.length > 8e6) return bad("big", 413);
  let d; try { d = JSON.parse(t); } catch { d = null; }
  if (!d || d.v !== 1 || !d.ondeung || !Array.isArray(d.ondeung.items) || !d.adeuk || !Array.isArray(d.adeuk.items)) return bad("shape", 400);
  if (d.jlc && typeof d.jlc === "object") { // JLC 자동 주문용 키트 부품 목록 → 따로 (사장님만 쓰는 주문 기능이 읽는다)
    await kv.put("jlc:kits", JSON.stringify({ at: Date.now(), made: String(d.made || "").slice(0, 10), kits: d.jlc })); delete d.jlc; t = JSON.stringify(d);
  }
  if (d.pack && typeof d.pack === "object") { // 포장표 CSV (dino-kits 공통/운영/포장표/) → 관리자 '공룡별 부속품'이 읽는다
    const f = packClean(d.pack); if (Object.keys(f).length) await kv.put("pack:csv", JSON.stringify({ at: Date.now(), made: String(d.made || "").slice(0, 10), by: "archive", files: f })); delete d.pack; t = JSON.stringify(d);
  }
  await kv.put("archive:data", t, { metadata: { at: Date.now(), by, made: String(d.made || "").slice(0, 10), n: d.ondeung.items.length + d.adeuk.items.length } });
  return J({ ok: true, n: d.ondeung.items.length + d.adeuk.items.length });
}
// ── JLC 3D 자동 주문 (아득 키트, 사장님만) ──────────────────────────
// 키트 부품 파일 ID 는 비공개 dino-kits 의 견적 결과가 모델 아카이브 자동 갱신으로 들어온다(KV jlc:kits). 이 공개 저장소에는 없다.
// 관리자 '공장 주문 준비' → 'JLC 견적 받기'(calc, 부품 8개씩) → 'JLC 에 주문 넣기'(create, 10개씩 같은 batch 로 이어 붙임).
// 실제 주문은 돈이 나가므로 jlc:auto.order 가 켜져 있을 때만(기본 꺼짐). JLC 에서는 '결제 대기'로 만들어지고 결제는 JLC 화면에서 한다.
// 아득 색상 7가지 (손님 화면 · 주문 option 이름 = n). jlc = [JLC 소재 코드, JLC 색 이름]. build-shop.mjs 의 ADEUK_COLORS 와 이름 · 순서가 같아야 한다.
// 기본(9600 화이트) 말고는 사장님이 관리자에서 추가 금액을 정해야(0원 포함) 팔린다 — 정하기 전에는 손님 화면에 '준비 중'.
const ADEUK_COLORS = [
  { k: "w9600", n: "화이트", jlc: ["WR9", "White"] }, { k: "natural", n: "내추럴 화이트", jlc: ["LC6", "Natural White"] },
  { k: "ivory", n: "상아 옐로", jlc: ["CBY", "Faint Yellow"] }, { k: "grey", n: "스톤 그레이", jlc: ["GY", "Grey"] },
  { k: "black", n: "블랙", jlc: ["BR9", "Black"] }, { k: "clear", n: "투명", jlc: ["DJT", "Transparent"] },
  { k: "fossil", n: "화석 브라운", jlc: ["FC", "Multicolor"], mto: 1 },
];
const ACOL = Object.fromEntries(ADEUK_COLORS.map((c) => [c.k, c]));
const acolOf = (name) => { const s = String(name || "").trim(); const c = ADEUK_COLORS.find((x) => x.n === s) || (s === "9600 화이트" ? ACOL.w9600 : null); return c ? c.k : ""; }; // 옛 주문의 '화이트'는 9600 화이트
const JLC_MATS = { "9600": ["WR9", "White"], LEDO: ["LC6", "Natural White"], PLATE: ["PLAP", "Black"], ...Object.fromEntries(ADEUK_COLORS.map((c) => [c.k, c.jlc])) }; // PLATE = 받침판 PLA-P 검정 (dino-kits jlc_order.py --with-plates 와 같음)
const JLC_RESIN = (m) => (m === "LEDO" ? "LEDO" : ACOL[m] ? m : "9600");
const JLC_TDP = "/overseas/openapi/tdp/api";
const JLC_SHIPK = ["country", "state", "city", "postcode", "street", "street2", "firstName", "lastName", "phone", "taxVat", "companyName"];
const jlcOk = (env) => !!(env.JLC_APP_ID && env.JLC_ACCESS_KEY && env.JLC_SECRET_KEY);
async function jlcLine(env, fid, name, qty, mat, addr) { // 부품 하나 → 주문 줄 (재질 · 색 · 납기 ID 는 매번 새로 받는다)
  const r = await jlc(env, JLC_TDP + "/file/result", { fileAccessId: fid }), d = (r.data && r.data.data) || {};
  if (!d.finishFlag || !d.modelAccessId) return { err: "expired" };
  const [code, color] = JLC_MATS[mat] || JLC_MATS["9600"], m = (d.threeDimensionsMaterials || []).find((x) => x.materialCode === code);
  if (!m) return { err: "mat" };
  const cols = m.materialColorList || [], c = cols.find((x) => x.materialColor === color) || cols[0];
  const dl = (m.materialDeliveryVOList || []).slice().sort((a, b) => ((a.deliveryType !== 2) - (b.deliveryType !== 2)) || ((a.price ?? 9) - (b.price ?? 9)))[0];
  if (!c || !dl) return { err: "mat" };
  return { body: { fileAccessId: fid, fileName: d.fileName || name, itemCount: qty, itemName: String(name).slice(0, 60), materialAccessId: m.materialAccessId, materialColorAccessId: c.materialColorAccessId,
    materialDeliveryAccessId: dl.materialDeliveryAccessId, modelAccessId: d.modelAccessId, shippingAddress: addr } };
}
// 키트 견적 한 조각(부품 n개씩): 줄 만들기 + 가격. 관리자 'JLC 견적 받기'와 결제 뒤 자동 견적(jlcAutoQuote)이 같이 쓴다.
async function jlcKitCalc(env, kit, qty, mat, plates, from, addr, n = 8) {
  // 받침판 포함이면 레진 부품 뒤에 받침판(PLA-P 검정)을 붙인다
  const all = (kit.parts || []).concat(plates ? (kit.plate || []).map((x) => ({ ...x, p: 1 })) : []);
  qty = Math.max(1, Math.min(50, Math.round(+qty || 1))); from = Math.max(0, +from || 0); const parts = all.slice(from, from + n);
  const lines = [], bad = []; let opts = null;
  for (const pt of parts) {
    const L = await jlcLine(env, pt.f, pt.n, qty, pt.p ? "PLATE" : mat, addr); if (L.err) { bad.push({ n: pt.n, err: L.err }); continue; }
    const r = await jlc(env, JLC_TDP + "/calculate", L.body), dd = (r.data && r.data.data) || {};
    if (!r.data || r.data.code !== 200 || dd.tdpTotalMoney == null) { bad.push({ n: pt.n, err: "price", msg: String((r.data && r.data.message) || dd.errorMessage || "").slice(0, 120) }); continue; }
    lines.push({ n: pt.n, usd: +dd.tdpTotalMoney, g: +dd.tdpTotalWeight || 0, p: pt.p ? 1 : 0, body: L.body });
    const o = (dd.expressDetailResults || []).filter((e) => e.support && !e.prohibitFlag && e.shippingMoney != null && e.expressDate && !String(e.expressName || "").startsWith("CA"))
      .map((e) => ({ name: e.expressName, usd: +e.shippingMoney, days: e.expressDate, trade: e.typeOfTrade || 1 })).sort((a, b) => a.usd - b.usd);
    if (o.length) opts = o.slice(0, 6);
  }
  return { total: all.length, next: from + parts.length < all.length ? from + parts.length : 0, lines, bad, opts };
}
// ── 결제 뒤 JLC 견적 자동으로 받아 두기 (정기 작업 jlcAuto 가 부른다, 돈은 안 나감) ──
// 결제됐지만 아직 공장 주문이 없는 아득 주문을 하나씩, 한 번에 부품 JQ_STEP 개까지 견적 → KV jlc:q:<주문> (관리자 화면이 그대로 불러 'JLC 에 주문 넣기' 한 번만 누르면 됨)
// 다 받으면 사장님께 'JLC 견적 약 $X — 버튼 한 번' 알림. 쇼핑몰 설정 jlcQuote:false 면 끈다. 파일 만료 · 실패는 알림에 적는다.
const JQ_STEP = 10;
const jqKit = (sku) => { const m = String(sku).match(/^ADEUK-([A-Z]{2})-.*?(-140)?$/); return m ? m[1] + (m[2] || "") : null; }; // 관리자 jkKit 과 같다
async function jlcAutoQuote(env, kv, orders, now = Date.now()) {
  const K = (await kv.get("jlc:kits", "json")) || { kits: {} }; if (!Object.keys(K.kits || {}).length) return { q: 0 };
  const cfg = { mat: "9600", plates: true, ...((await kv.get("jlc:auto", "json")) || {}) }, ship = (await kv.get("jlc:ship", "json")) || {};
  const shipOk = ["country", "state", "city", "postcode", "street", "firstName", "lastName", "phone"].every((k) => ship[k]), addr = shipOk ? { ...ship, taxVat: ship.taxVat || jlcShipTo(env).taxVat } : jlcShipTo(env);
  const wait = orders.filter((o) => o.src === "shop" && o.paidAt && ["paid", "making"].includes(o.status) && !(o.fabs && o.fabs.length) && !o.fab && !o.track && now - o.paidAt < 30 * 864e5)
    .filter((o) => shopFlat(o.items).some((i) => jqKit(i.sku))).sort((a, b) => a.paidAt - b.paidAt);
  for (const o of wait) {
    const key = "jlc:q:" + o.id, Q = (await kv.get(key, "json")) || null; if (Q && (Q.done || Q.fail >= 3)) continue;
    const want = shopFlat(o.items).map((i) => ({ kit: jqKit(i.sku), qty: i.qty, ...(i.np ? { np: 1 } : {}), ...(acolOf(i.option) && acolOf(i.option) !== "w9600" ? { mat: acolOf(i.option) } : {}) })).filter((x) => x.kit);
    const q = Q || { kits: want.map((w) => ({ ...w, lines: [] })), bad: [], opts: [], sel: "", plates: cfg.plates !== false, mat: JLC_RESIN(cfg.mat), cur: 0, from: 0, at: now, fail: 0 };
    let budget = JQ_STEP;
    while (budget > 0 && q.cur < q.kits.length) {
      const k = q.kits[q.cur], kit = (K.kits || {})[k.kit];
      if (!kit) { q.bad.push({ n: k.kit, err: "nokit" }); q.cur++; q.from = 0; continue; }
      let r; try { r = await jlcKitCalc(env, kit, k.qty, k.mat || q.mat, q.plates && !k.np, q.from, addr, budget); } catch { r = null; } // 받침판 없이 산 키트는 받침판을 빼고
      if (!r) { q.fail++; break; }
      k.lines.push(...r.lines); q.bad.push(...r.bad); if (r.opts) q.opts = r.opts; budget -= Math.max(1, r.lines.length + r.bad.length);
      if (r.next) q.from = r.next; else { q.cur++; q.from = 0; }
    }
    if (q.cur >= q.kits.length) {
      q.done = now; const parts = q.kits.reduce((s, k) => s + k.lines.reduce((a, l) => a + l.usd, 0), 0), sh = q.opts[0];
      q.sel = sh ? sh.name : ""; q.usd = Math.round((parts + (sh ? sh.usd : 0)) * 100) / 100;
      const exp = q.bad.filter((b) => b.err === "expired").length, nl = q.kits.reduce((s, k) => s + k.lines.length, 0);
      await ownerLater(env, nl ? `JLC 견적 받아 뒀어요 · 주문 ${o.id} (${want.map((w) => w.kit + (w.qty > 1 ? "×" + w.qty : "")).join(", ")}) 약 $${q.usd} (부품 ${nl}줄${sh ? ` + ${sh.name} 배송` : ""})${q.bad.length ? ` · 빠진 부품 ${q.bad.length}개${exp ? "(파일 만료 → dino-kits 에서 견적 다시 만들기)" : ""}` : ""} — 관리자 > 쇼핑몰 > 그 주문 '공장 주문 준비'에서 'JLC 에 주문 넣기' 한 번만 누르세요`
        : `JLC 견적을 받지 못했어요 · 주문 ${o.id}: ${q.bad.slice(0, 3).map((b) => b.n + (b.err === "expired" ? " 파일 만료" : b.err === "nokit" ? " 부품 목록 없음" : " 실패")).join(", ")} — 관리자에서 직접 'JLC 견적 받기'를 눌러 보세요`, "shop/" + o.id).catch(() => {});
    }
    await kv.put(key, JSON.stringify(q), { expirationTtl: 20 * 86400 });
    return { q: 1, id: o.id, done: !!q.done }; // 한 번에 주문 하나만 (요청 수 제한)
  }
  return { q: 0 };
}
async function jlcOrderApi(req, env, kv) {
  if (!kv) return J({ error: "kv" });
  const cfg = { order: false, mat: "9600", plates: true, p3: false, ...((await kv.get("jlc:auto", "json")) || {}) }, ship = (await kv.get("jlc:ship", "json")) || {}, K = (await kv.get("jlc:kits", "json")) || { kits: {} };
  const shipOk = ["country", "state", "city", "postcode", "street", "firstName", "lastName", "phone"].every((k) => ship[k]);
  const shipTo = { ...ship, taxVat: ship.taxVat || jlcShipTo(env).taxVat }; // 한국은 세금 번호가 꼭 필요 — 비우면 사업자등록번호
  if (req.method === "GET") return J({ keys: jlcOk(env), cfg, ship, shipOk, at: K.at || 0, made: K.made || "",
    kits: Object.fromEntries(Object.entries(K.kits || {}).map(([k, v]) => [k, { name: v.name, ver: v.ver, n: (v.parts || []).length, plates: (v.plate || []).length, usd: v.usd9600 || 0, box: v.box || "", made: v.made || "" }])) });
  const b = await req.json().catch(() => ({}));
  if (req.method === "PUT") {
    if (b.cfg) await kv.put("jlc:auto", JSON.stringify({ order: b.cfg.order === true, mat: JLC_RESIN(b.cfg.mat), plates: b.cfg.plates !== false, p3: b.cfg.p3 === true }));
    if (b.ship) await kv.put("jlc:ship", JSON.stringify(Object.fromEntries(JLC_SHIPK.map((k) => [k, String(b.ship[k] || "").trim().slice(0, 120)]))));
    return J({ ok: true });
  }
  if (!jlcOk(env)) return J({ error: "Cloudflare 에 JLC 열쇠(JLC_APP_ID · JLC_ACCESS_KEY · JLC_SECRET_KEY)가 없습니다." });
  if (b.op === "lead") return J(await p3JlcOrder(env, kv, String(b.lead || "").slice(0, 40), true)); // 3D 의뢰 문의 → JLC 주문 (사장님이 누름)
  const kit = (K.kits || {})[String(b.kit || "")];
  if (b.op === "calc") { // 부품 8개씩: 줄 만들기 + 가격
    if (!kit) return J({ error: `키트 ${b.kit} 의 JLC 부품 목록이 없습니다. dino-kits 에서 견적(jlc_kitquote.py)을 만들고 모델 아카이브를 다시 보내 주세요.` });
    return J({ ok: true, ...(await jlcKitCalc(env, kit, b.qty, JLC_RESIN(b.mat || cfg.mat), !!b.plates, b.from, shipOk ? shipTo : jlcShipTo(env))) });
  }
  if (b.op === "create") { // 10줄씩 실제 주문 (같은 batch 로)
    if (!cfg.order) return J({ error: "JLC 자동 주문이 꺼져 있습니다. 쇼핑몰 탭 'JLC 자동 주문' 카드에서 켜 주세요." });
    if (!shipOk) return J({ error: "JLC 배송지(받는 곳)가 비어 있습니다. 'JLC 자동 주문' 카드에서 넣어 주세요." });
    const id = String(b.id || "").slice(0, 40), sh = b.ship || {}, lines = Array.isArray(b.lines) ? b.lines.slice(0, 10) : [];
    if (!id || !sh.name || !lines.length) return J({ error: "주문 내용이 비어 있습니다." });
    if (!b.batch && !b.colorOk) { const so = await kv.get("shop:o:" + id, "json"), cst = ((await kv.get("shop:colorst", "json")) || {}).c || {}; // JLC 넣기 전 색 재확인
      const bad = [...new Set(shopFlat((so && so.items) || []).map((i) => i.option).filter((o) => { const k = acolOf(o); return k && cst[k] && cst[k].ok === false; }))];
      if (bad.length) return J({ error: "color", colors: bad, message: `${bad.join(", ")} 색이 지금 JLC 에서 안 돼요. 손님께 색 변경 또는 환불을 안내해 주세요. 그래도 넣으려면 '색 확인 없이 넣기'를 눌러 주세요.` }); }
    const known = new Set(Object.values(K.kits || {}).flatMap((k) => (k.parts || []).concat(k.plate || []).map((x) => x.f)));
    if (lines.some((l) => !l || !known.has(String(l.fileAccessId)))) return J({ error: "모르는 부품 파일이 섞여 있습니다. 견적을 다시 받아 주세요." });
    const mk = "jlc:ord:" + id, prev = await kv.get(mk, "json");
    if (prev && prev.batch && b.batch !== prev.batch && !b.again) return J({ error: "dup", prev });
    let batch = b.batch || null, done = 0, err = "";
    for (const l of lines) {
      const body = { fileAccessId: String(l.fileAccessId), fileName: String(l.fileName || "").slice(0, 120), itemCount: Math.max(1, Math.min(50, Math.round(+l.itemCount || 1))), itemName: String(l.itemName || "").slice(0, 60),
        materialAccessId: String(l.materialAccessId || ""), materialColorAccessId: String(l.materialColorAccessId || ""), materialDeliveryAccessId: String(l.materialDeliveryAccessId || ""), modelAccessId: String(l.modelAccessId || ""),
        customerRemarks: `ADEUK ${String(b.kit || "").slice(0, 10)} · UR ${id} · same batch, keep part numbers`, goodsCustomsType: 80, freightMode: String(sh.name).slice(0, 40), typeOfTrade: +sh.trade || 1,
        shippingAddress: shipTo, billingUseShippingAddressFlag: true };
      if (batch) body.batchNum = batch;
      const r = await jlc(env, JLC_TDP + "/order/create", body);
      if (!r.data || r.data.code !== 200) { err = String((r.data && r.data.message) || r.status).slice(0, 200); break; }
      batch = batch || r.data.data; done++;
    }
    if (batch) await kv.put(mk, JSON.stringify({ batch, at: Date.now(), n: (prev && prev.batch === batch ? prev.n : 0) + done }));
    return J({ ok: !err, batch, done, error: err || undefined });
  }
  return J({ error: "op" });
}
// 자동 갱신: 비공개 dino-kits 의 GitHub Actions 가 목록을 새로 만들어 PUT /api/archive/ingest (Authorization: Bearer = Secret ARCHIVE_KEY).
// 열쇠가 없으면 꺼짐(503). 이 열쇠로는 목록만 바꿀 수 있고, 다른 관리자 기능은 못 쓴다.
// 키트 원가 · 제안가: dino-kits 의 GitHub Actions(kit-cost.yml)가 매주 PUT /api/archive/kitcost (열쇠 ARCHIVE_KEY 같은 것).
// 받으면 shop:kitcost 에 두고(관리자 쇼핑몰 > 상품 표 'JLC 제안가'), 판매 중 상품 값이 원가에 너무 가까우면 사장님께 알린다.
const KIT_MIN_MARGIN = 15; // %: 판매가에서 부가세(1/11) · 결제 수수료 · 원가(1세트씩 주문 기준)를 빼고 판매가의 이만큼도 안 남으면 알림
const KIT_FEE = 3.3; // 결제 수수료 % (관리자 화면 마진 계산과 같은 값을 기본으로)
const kitLeft = (price, cost, fee = KIT_FEE) => price - Math.round(price / 11) - Math.round((price * fee) / 100) - cost; // 관리자 화면 pcMarginOf 와 같은 식
// 사장님이 키트마다 직접 넣는 원가 (원, 1세트): KV shop:kitin = { "AK": { plate 받침판, parts 핀 · 봉 · 상자 · 속포장 }, "AK_140": … }
// JLC 키트 원가는 뼈만 센다(받침판 제외). 자료가 받침판을 포함한 옛 모양(bonesOnly 없음)이면 달러 비율로 뼈 몫만 쓴다.
const kitBones = (kr, q) => { const c = +(kr && kr.cost && kr.cost[q]) || 0; if (!c || kr.bonesOnly || !(+kr.plate > 0) || !(+kr.usd1 > 0)) return c; return Math.round((c * kr.usd1) / (kr.usd1 + +kr.plate)); };
const kitInClean = (b = {}) => { const n = (v) => (v === "" || v == null ? null : Math.max(0, Math.min(1e7, Math.round(+String(v).replace(/[^\d.]/g, "") || 0)))); return { plate: n(b.plate), parts: n(b.parts), memo: String(b.memo || "").slice(0, 200), at: Date.now() }; };
const kitKey = (sku) => { const c = shopCode(sku); return c && c.brand === "adeuk" ? c.code + (c.big ? "_140" : "") : ""; };
// 판매판 JLC 바로가기 (12-21): dino-kits 공통/jlc_주문패키지/판매판_JLC_바로가기.csv 를 자동 작업이 그대로 보냄 → KV shop:jlclinks → 관리자 '공룡별 부속품, 원가' 카드
// 드라이브 주소는 비공개 자료라 이 공개 저장소에는 넣지 않는다(KV 에만, 관리자 화면에만).
function csvSplit(t) { const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some((x) => x !== "")) rows.push(row); row = []; } else f += c; }
  row.push(f); if (row.some((x) => x !== "")) rows.push(row); return rows; }
async function jlcLinksIngest(req, env) {
  const key = String(env.ARCHIVE_KEY || "").trim(), kv = store(env), got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const R = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { "content-type": "application/json" } });
  if (!key || !kv) return R({ error: "off" }, 503);
  if (req.method !== "PUT" || got.length !== key.length || !same(got, key)) return R({ error: "key" }, 401);
  const t = (await req.text()).replace(/^\uFEFF/, ""); if (t.length > 3e5) return R({ error: "big" }, 413);
  const rows = csvSplit(t); if (rows.length < 2) return R({ error: "shape" }, 400);
  const H = rows[0].map((h) => h.trim()), col = (r, ...ns) => { for (const n of ns) { const i = H.indexOf(n); if (i >= 0) return String(r[i] || "").trim(); } return ""; };
  const out = [];
  for (const r of rows.slice(1, 400)) { const code = col(r, "코드").replace(/[^A-Z]/g, "").slice(0, 2); if (code.length !== 2) continue;
    const url = col(r, "드라이브 zip조각 폴더", "드라이브"), ok = /^https:\/\/drive\.google\.com\/[\w/?=&.-]+$/.test(url);
    out.push({ code, big: /140/.test(col(r, "크기")), name: col(r, "공룡").slice(0, 30), ver: col(r, "판매판").slice(0, 30), st: col(r, "상태").slice(0, 40), url: ok ? url : "",
      n: Math.min(9999, Math.round(+col(r, "조각 수") || 0)), mb: Math.round((+col(r, "합친 크기 MB") || 0) * 10) / 10, zip: col(r, "zip 파일").replace(/[^\w.-]/g, "").slice(0, 80), bytes: Math.max(0, Math.round(+col(r, "합친 크기 바이트") || 0)), sha: (col(r, "sha256(목록 기록)", "sha256").match(/^[0-9a-f]{64}$/i) || [""])[0].toLowerCase(), memo: col(r, "메모").slice(0, 160) }); }
  if (!out.length) return R({ error: "empty" }, 400);
  await kv.put("shop:jlclinks", JSON.stringify({ at: Date.now(), rows: out })); return R({ ok: true, n: out.length });
}
// 판매판 JLC zip 한 번에 받기 (12-21): 바로가기 표의 드라이브 폴더(조각 .part000…)를 서비스 계정(gdvSa)으로 읽는다.
// ?code=AK&big=0 → 조각 목록, &i=N → N번째 조각 그대로(브라우저가 차례로 받아 zip 한 개로 저장). 사장님만.
async function jlcZip(env, kv, url) {
  const code = String(url.searchParams.get("code") || "").replace(/[^A-Z]/g, "").slice(0, 2), big = url.searchParams.get("big") === "1", sa = gdvSa(env);
  const row = (((await kv.get("shop:jlclinks", "json")) || {}).rows || []).find((r) => r.code === code && !!r.big === big), fid = row && (String(row.url || "").match(/folders\/([\w-]{10,})/) || [])[1];
  if (!row || !fid) return J({ ok: false, message: "이 공룡, 크기의 드라이브 폴더가 바로가기 표에 없어요." });
  if (!sa) return J({ ok: false, sa: "", message: "구글 드라이브 서비스 계정이 아직 연결되지 않았어요." });
  let tok; try { tok = await gmcToken(env, "https://www.googleapis.com/auth/drive.readonly", sa); } catch { return J({ ok: false, sa: sa.client_email, message: "드라이브 로그인에 실패했어요." }); }
  const H = { authorization: "Bearer " + tok }, ck = "jlczip:" + fid; let parts = await kv.get(ck, "json");
  if (!parts) { parts = []; let pt = "";
    for (let n = 0; n < 5; n++) { const q = `'${fid}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
      const r = await fetch("https://www.googleapis.com/drive/v3/files?pageSize=1000&orderBy=name&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=" + encodeURIComponent("nextPageToken,files(id,name,size)") + "&q=" + encodeURIComponent(q) + (pt ? "&pageToken=" + encodeURIComponent(pt) : ""), { headers: H });
      const j = await r.json().catch(() => ({})); if (!r.ok) return J({ ok: false, sa: sa.client_email, message: r.status === 404 || r.status === 403 ? "드라이브 폴더를 열 수 없어요. 폴더를 서비스 계정 메일과 '뷰어'로 공유해 주세요." : "드라이브 목록을 읽지 못했어요 (" + r.status + ")." });
      parts.push(...(j.files || []).map((f) => ({ id: f.id, name: String(f.name || ""), size: +f.size || 0 }))); pt = j.nextPageToken; if (!pt) break; }
    parts = parts.filter((f) => /\.(part\d+|\d{3})$/i.test(f.name) || /\.zip$/i.test(f.name)); const pp = parts.filter((f) => !/\.zip$/i.test(f.name)); if (pp.length) parts = pp; // 조각이 있으면 조각만, 없으면 zip 그대로
    parts.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    if (!parts.length) return J({ ok: false, sa: sa.client_email, message: "폴더에 조각 파일이 없어요. 폴더가 서비스 계정과 공유됐는지 확인해 주세요." });
    await kv.put(ck, JSON.stringify(parts), { expirationTtl: 600 }); }
  const i = url.searchParams.get("i");
  if (i == null) return J({ ok: true, sa: sa.client_email, zip: row.zip || `JLC_${code}${big ? "_140" : ""}.zip`, ver: row.ver, bytes: row.bytes || 0, sha: row.sha || "", parts: parts.map(({ name, size }) => ({ name, size })) });
  const f = parts[+i]; if (!f || !/^\d+$/.test(i)) return new Response("no", { status: 404 });
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media&supportsAllDrives=true`, { headers: H });
  if (!r.ok) return new Response("drive " + r.status, { status: 502 });
  return new Response(r.body, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store", "x-part-size": String(f.size) } });
}
async function kitCostIngest(req, env) {
  const key = String(env.ARCHIVE_KEY || "").trim(), kv = store(env), got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const R = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { "content-type": "application/json" } });
  if (!key || !kv) return R({ error: "off" }, 503);
  if (!["PUT", "GET"].includes(req.method) || got.length !== key.length || !same(got, key)) return R({ error: "key" }, 401);
  if (req.method === "GET") return R({ v: 1, actual: (await kv.get("jlc:actual", "json")) || {} }); // 실제 JLC 금액 (원가 계산 맞추기)
  const t = await req.text(); if (t.length > 2e5) return R({ error: "big" }, 413);
  let d; try { d = JSON.parse(t); } catch { d = null; }
  if (!d || ![1, 2].includes(d.v) || !Array.isArray(d.rows)) return R({ error: "shape" }, 400); // v2 (12-21): basis "bones_only", plate_est_usd · parts_krw_est 는 참고 어림
  const n = (v) => Math.max(0, Math.min(1e8, Math.round(+v || 0))), qtys = (Array.isArray(d.qtys) ? d.qtys : [1, 5, 10]).map((q) => String(n(q))).filter((q) => +q > 0).slice(0, 5);
  const mid = (x) => String(x || "").replace(/[^\w.-]/g, "").slice(0, 20), usd = (v) => Math.round((+v || 0) * 100) / 100, obj = (v) => (v && typeof v === "object" ? v : {});
  const mList = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.entries(v).map(([id, x]) => (x && typeof x === "object" ? { id, ...x } : { id, v: x })) : []);
  // 소재 (12-21, 있을 때만): 문서 materials = [{id, name, default, factor}] · 줄 materials = {id: {usd1, cost:{수량:원}, plate}} — 없으면 지금처럼 기본 소재 값만
  const mats = mList(d.materials).slice(0, 20).map((m) => ({ id: mid(m.id || m.code), name: String(m.name || m.label || m.id || m.code || "").slice(0, 40), ...(m.default || m.def ? { def: true } : {}), ...(+m.factor > 0 && +m.factor < 20 ? { factor: Math.round(+m.factor * 1000) / 1000 } : {}) })).filter((m) => m.id);
  const rMats = (v) => Object.fromEntries(mList(v).slice(0, 20).map((m) => [mid(m.id || m.code), m]).filter(([id]) => id).map(([id, m]) => [id, { usd1: usd(m.usd1 ?? m.usd ?? m.v), ...(m.plate != null ? { plate: usd(m.plate) } : {}), cost: Object.fromEntries(qtys.map((q) => [q, n(obj(m.cost)[q])])) }]));
  const rows = {}; for (const r of d.rows.slice(0, 200)) { const code = String(r.code || "").replace(/[^A-Z]/g, "").slice(0, 2); if (code.length !== 2) continue;
    rows[code + (r.big ? "_140" : "")] = { ver: String(r.ver || "").slice(0, 20), note: String(r.note || "").slice(0, 60), parts: n(r.parts), usd1: Math.round((+r.usd1 || 0) * 100) / 100, plate: Math.round((+(r.plate ?? r.plate_est_usd) || 0) * 100) / 100, partsEst: n(r.parts_krw_est),
      cost: Object.fromEntries(qtys.map((q) => [q, n((r.cost || {})[q])])), sale: Object.fromEntries(qtys.map((q) => [q, n((r.sale || {})[q])])), ...(d.bonesOnly || r.bonesOnly || d.basis === "bones_only" ? { bonesOnly: true } : {}), ...(r.materials ? { mats: rMats(r.materials) } : {}),
      ...(r.ship && typeof r.ship === "object" ? { ship: Object.fromEntries(qtys.map((q) => [q, usd(r.ship[q])])) } : {}),
      ...(Array.isArray(r.files) ? { files: r.files.slice(0, 80).map((x) => ({ p: String((x && x.p) || "").replace(/[^\w-]/g, "").slice(0, 10), f: String((x && x.f) || "").replace(/\D/g, "").slice(0, 25), n: Math.min(50, Math.max(1, Math.round(+(x && x.n) || 1))), ...(+(x && x.s) > 0 && +x.s < 10 && +x.s !== 1 ? { s: Math.round(+x.s * 1000) / 1000 } : {}) })).filter((x) => x.f.length >= 6), filesVer: String(r.files_ver || "").slice(0, 20) } : {}) }; } // files: JLC 에 올려 둔 판매판 뼈 파일 (관리자 '지금 JLC 견적') // bonesOnly: cost 가 받침판을 뺀 뼈만 값
  const doc = { at: Date.now(), made: String(d.at || "").slice(0, 20), fx: +d.fx || 0, margin: +d.margin || 0, fee: +d.fee || 0, qtys, rows, ...(mats.length ? { materials: mats } : {}) };
  await kv.put("shop:kitcost", JSON.stringify(doc));
  const low = await kitMarginCheck(env, kv, doc).catch(() => []);
  return R({ ok: true, n: Object.keys(rows).length, low, auto: "off" }); // auto: 판매가 자동은 없앰
}
// 판매가는 저절로 바뀌지 않는다 (2026-12-22 사장님: '판매가는 웬만해선 고정해줘. 수정은 내가 할거야'). 원가 · 환율이 바뀌어도 원가와 제안가만 바뀌고, 판매가는 관리자가 저장할 때만 바뀐다. '판매가 자동'을 다시 만들지 말 것.
// ── SNS 자동 올리기 (인스타그램 · 스레드) [sns] ──
// 정기 작업이 글 초안을 만든다: 새 상품 판매 시작 · 좋은 후기(별 5개 · 15자 이상) · 매주 월요일 상품 하나 소개.
// 저절로 올리지는 않는다 — 사장님 휴대폰에 알림이 가고, 관리자 > 쇼핑몰 > 'SNS 올리기'에서 글을 고쳐 '올리기'를 눌러야 올라간다.
// 토큰: 워커 비밀 값 IG_TOKEN_ADEUK · TH_TOKEN_ADEUK · IG_TOKEN_ONDEUNG · TH_TOKEN_ONDEUNG (브랜드별 계정). 하나로 다 쓰려면 IG_TOKEN · TH_TOKEN.
// 토큰은 60일이면 끝나므로 20일마다 새로 받아 KV(sns:tok:*)에 둔다. 비밀 값을 새로 넣으면 그 값이 다시 우선.
const SNS_BR = { adeuk: "ADEUK", ondeung: "ONDEUNG" };
const SNS_TAG = { adeuk: "#아득 #공룡 #공룡화석 #화석키트 #공룡골격 #조립키트 #공룡덕후", ondeung: "#온등 #무드등 #조명 #수면등 #인테리어조명 #집꾸미기" };
const SNS_KIND = { new: "새 상품", review: "좋은 후기", week: "이번 주 소개" };
const SNS_API = { ig: "https://graph.instagram.com/v21.0", th: "https://graph.threads.net/v1.0" };
const snsEnvTok = (env, plat, brand) => { const P = plat === "ig" ? "IG_TOKEN" : "TH_TOKEN"; return String(env[`${P}_${SNS_BR[brand] || String(brand).toUpperCase()}`] || env[P] || "").trim(); };
async function snsTok(env, kv, plat, brand) {
  const e = snsEnvTok(env, plat, brand); if (!e) return "";
  const s = await kv.get(`sns:tok:${plat}:${brand}`, "json").catch(() => null);
  return s && s.t && s.from === e.slice(-8) ? s.t : e; // 비밀 값이 바뀌었으면 새 값
}
async function snsRefresh(env, kv, now = Date.now()) { // 토큰 기한 늘리기 (20일마다)
  const out = {};
  for (const brand of Object.keys(SNS_BR)) for (const plat of ["ig", "th"]) {
    const e = snsEnvTok(env, plat, brand); if (!e) continue;
    const k = `sns:tok:${plat}:${brand}`, s = await kv.get(k, "json").catch(() => null);
    if (s && s.from === e.slice(-8) && now - s.at < 20 * 864e5) continue;
    const t = s && s.from === e.slice(-8) ? s.t : e;
    const u = plat === "ig" ? `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(t)}` : `https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(t)}`;
    const j = await fetch(u, { signal: AbortSignal.timeout(10000) }).then((r) => r.json()).catch(() => ({}));
    if (j.access_token) { await kv.put(k, JSON.stringify({ t: j.access_token, from: e.slice(-8), at: now })); out[k] = "ok"; } else out[k] = "fail";
  }
  return out;
}
const snsCut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); if (s.length <= n) return s; const c = s.slice(0, n), i = Math.max(c.lastIndexOf(". "), c.lastIndexOf("요. "), c.lastIndexOf("다. ")); return (i > n * 0.5 ? c.slice(0, i + 1) : c.slice(0, n - 1) + "…"); };
function snsText(kind, p, f, r) { // p: 상품(KV) · f: 빌드 상품 자료 · r: 후기
  const name = (p && p.name) || (f && f.t) || "", url = `https://${SHOP_HOST}${(f && f.u) || "/"}`, tags = SNS_TAG[(p && p.brand) || (f && f.b)] || "";
  const price = p && p.price > 0 ? `${won0(p.price)}원 · ` : "";
  if (kind === "review") return `"${snsCut(r.t, 220)}"\n— ${r.n || "구매하신 분"} 님의 ${name} 후기 ★★★★★\n\n직접 만들어 보신 이야기라 더 고마워요.\n\n${price}${url}\n\n${tags}`;
  const head = kind === "new" ? `${name} 판매를 시작했어요.` : `이번 주에 소개할 키트: ${name}`;
  return `${head}\n\n${snsCut(f && f.d, 260)}\n\n${price}주문은 프로필 링크 또는 ${url}\n\n${tags}`;
}
const snsImg = (f) => { const im = f && f.im && f.im[0]; if (!im) return ""; const m = im.match(/^\/assets\/shop\/(adeuk|ondeung)\/(.+?)(\/\d+)?(-1600)?\.webp$/); return "https://ur-team.com" + (m ? `/assets/shop/og/${m[1]}-${m[2]}.jpg` : im); }; // 인스타그램은 JPG 만 받는다
const snsWeek = (now) => { const d = new Date(now + 9 * 3600e3), y = d.getUTCFullYear(), j = Math.floor((d - Date.UTC(y, 0, 1)) / 864e5); return `${y}-${Math.floor((j + new Date(Date.UTC(y, 0, 1)).getUTCDay()) / 7)}`; };
async function snsAuto(env, origin, now = Date.now()) {
  const kv = store(env); if (!kv) return "off";
  const cfg = (await shopPubGet(kv)).cfg || {}; if (cfg.sns === false) return "off";
  const F = await shopProducts(env, origin); if (!Object.keys(F).length) return "nocat";
  const P = (await listJson(kv, "shop:p:", 2000)).map((p) => ({ ...p, sku: p.sku || p.id })), on = P.filter((p) => p.active && p.price > 0 && F[p.sku]);
  const R = (await listJson(kv, "shop:r:", 300)).filter((r) => !r.hide && r.s >= 5 && String(r.t || "").trim().length >= 15);
  const seen = await kv.get("sns:seen", "json"), first = !seen, S = seen || { new: {}, rv: {}, feat: {}, wk: "" };
  const mk = [], add = async (kind, p, r) => { const f = F[p.sku], img = snsImg(f); if (!img) return;
    const id = `${now}-${Math.random().toString(36).slice(2, 6)}`, d = { id, kind, brand: p.brand || f.b, sku: p.sku, name: p.name || f.t, text: snsText(kind, p, f, r), img, at: now, st: "wait" };
    await kv.put("sns:d:" + id, JSON.stringify(d), { expirationTtl: 60 * 86400 }); mk.push(`${SNS_KIND[kind]} ${d.name}`); };
  for (const p of on) if (!S.new[p.sku]) { S.new[p.sku] = now; if (!first) await add("new", p); }
  for (const r of R) if (!S.rv[r.id]) { S.rv[r.id] = now; const p = on.find((x) => x.sku === r.id.split(":")[0]); if (!first && p) await add("review", p, r); }
  const kst = new Date(now + 9 * 3600e3), wk = snsWeek(now);
  if (kst.getUTCDay() === 1 && kst.getUTCHours() >= 10 && S.wk !== wk && on.length) { S.wk = wk;
    const p = on.slice().sort((a, b) => (S.feat[a.sku] || 0) - (S.feat[b.sku] || 0) || (S.new[a.sku] || 0) - (S.new[b.sku] || 0))[0]; S.feat[p.sku] = now; await add("week", p); }
  await kv.put("sns:seen", JSON.stringify(S));
  if (mk.length) await ownerLater(env, `SNS 에 올릴 글 초안 ${mk.length}개: ${mk.slice(0, 4).join(", ")}${mk.length > 4 ? " 외" : ""} — 관리자 > 쇼핑몰 > 'SNS 올리기'에서 글을 보고 '올리기'를 누르면 인스타그램 · 스레드에 올라가요`, "shop/sns").catch(() => {});
  let tok = "skip"; try { tok = await snsRefresh(env, kv, now); } catch { tok = "error"; }
  return { n: mk.length, first, tok };
}
// 재고 미리 만들기 추천: 매주 월요일 한 번, 지난 30일 2개 넘게 팔린 상품 중 재고가 2주치보다 적은 것 → 사장님 알림 (주문은 하지 않음)
async function stockSuggest(env, now = Date.now()) {
  const kv = store(env); if (!kv) return "off";
  const kst = new Date(now + 9 * 3600e3), wk = snsWeek(now); if (kst.getUTCDay() !== 1 || kst.getUTCHours() < 10 || (await kv.get("shop:stkSug")) === wk) return "skip";
  await kv.put("shop:stkSug", wk);
  const sold = {}, names = {};
  for (const o of await listJson(kv, "shop:o:", 1000)) { if (o.src !== "shop" || !o.paidAt || now - o.paidAt > 30 * 864e5 || ["canceled", "refunded"].includes(o.status)) continue;
    for (const it of shopFlat(o.items || [])) { sold[it.sku] = (sold[it.sku] || 0) + (+it.qty || 0); names[it.sku] = names[it.sku] || it.name; } }
  const kc = await kv.get("shop:kitcost", "json"), out = [];
  for (const [sku, n] of Object.entries(sold).sort((a, b) => b[1] - a[1])) { if (n < 2) continue;
    const P = (await kv.get("shop:p:" + sku, "json")) || {}, have = P.stock == null ? 0 : +P.stock || 0, want = Math.ceil(n / 2) - have; if (want <= 0) continue;
    const k = kitKey(sku), r = k && kc && kc.rows && kc.rows[k], c = r && r.cost && (r.cost["1"] || 0);
    out.push(`${P.name || names[sku] || sku} ${want}개 (30일 ${n}개 팔림 · 재고 ${P.stock == null ? "관리 안 함" : have + "개"}${c ? ` · 약 ${won0(c * want)}원` : ""})`); }
  if (out.length) await ownerLater(env, `재고 미리 만들기 추천 (2주치): ${out.slice(0, 6).join(", ")} — 미리 만들어 두면 손님이 기다리지 않아요. 만들면 관리자 > 쇼핑몰 > 상품에서 재고 수를 넣어 주세요`, "shop/goods").catch(() => {});
  return { n: out.length };
}
async function snsWait(fetchJson, url, ok, n = 10, ms = 3000) { for (let i = 0; i < n; i++) { const j = await fetchJson(url); if (ok(j)) return j; if (j && /ERROR|EXPIRED/.test(j.status_code || j.status || "")) return j; await new Promise((r) => setTimeout(r, ms)); } return null; }
async function snsPost(env, kv, d, to) { // 사장님이 '올리기'를 눌렀을 때만 부른다
  const res = {}, why = (j) => String((j && j.error && (j.error.error_user_msg || j.error.message)) || "응답 없음").slice(0, 160);
  const post = (u, b) => fetch(u, { method: "POST", body: new URLSearchParams(b), signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => ({}));
  const get = (u) => fetch(u, { signal: AbortSignal.timeout(10000) }).then((r) => r.json()).catch(() => ({}));
  if (to.ig) { const t = await snsTok(env, kv, "ig", d.brand);
    if (!t) res.ig = { error: "인스타그램 토큰이 없어요" };
    else { const c = await post(`${SNS_API.ig}/me/media`, { image_url: d.img, caption: d.text.slice(0, 2200), access_token: t });
      if (!c.id) res.ig = { error: why(c) };
      else { await snsWait(get, `${SNS_API.ig}/${c.id}?fields=status_code&access_token=${encodeURIComponent(t)}`, (j) => j && j.status_code === "FINISHED", 8, 2000);
        const p = await post(`${SNS_API.ig}/me/media_publish`, { creation_id: c.id, access_token: t });
        res.ig = p.id ? { id: p.id, link: (await get(`${SNS_API.ig}/${p.id}?fields=permalink&access_token=${encodeURIComponent(t)}`)).permalink || "" } : { error: why(p) }; } } }
  if (to.th) { const t = await snsTok(env, kv, "th", d.brand);
    if (!t) res.th = { error: "스레드 토큰이 없어요" };
    else { const c = await post(`${SNS_API.th}/me/threads`, { media_type: "IMAGE", image_url: d.img, text: ((x) => (x.length > 500 ? x.slice(0, 499) + "…" : x))(d.text.replace(/\n\n(#\S+)(?: #\S+)*\s*$/, "\n\n$1")), access_token: t });
      if (!c.id) res.th = { error: why(c) };
      else { await snsWait(get, `${SNS_API.th}/${c.id}?fields=status&access_token=${encodeURIComponent(t)}`, (j) => j && j.status === "FINISHED", 10, 3000);
        const p = await post(`${SNS_API.th}/me/threads_publish`, { creation_id: c.id, access_token: t });
        res.th = p.id ? { id: p.id, link: (await get(`${SNS_API.th}/${p.id}?fields=permalink&access_token=${encodeURIComponent(t)}`)).permalink || "" } : { error: why(p) }; } } }
  return res;
}
async function snsAdmin(env, kv, b) { // PUT { sns: { id, act: "post" | "skip" | "save", text, ig, th } }
  const id = String(b.id || ""); if (!/^\d{13}-[a-z0-9]{1,6}$/.test(id)) return { error: "none" };
  const d = await kv.get("sns:d:" + id, "json"); if (!d) return { error: "none" };
  if (typeof b.text === "string" && b.text.trim()) d.text = b.text.slice(0, 2200);
  if (b.act === "skip") d.st = "skip";
  if (b.act === "post") { if (d.st === "posted") return { error: "done" };
    const r = await snsPost(env, kv, d, { ig: b.ig !== false, th: b.th !== false }); d.res = { ...(d.res || {}), ...r }; d.postAt = Date.now();
    if (Object.values(r).some((x) => x.id)) d.st = "posted"; }
  await kv.put("sns:d:" + id, JSON.stringify(d), { expirationTtl: 60 * 86400 });
  return { ok: true, d };
}
async function snsList(env, kv) {
  const rows = (await listJson(kv, "sns:d:", 60)).map(({ id, ...d }) => ({ ...d, id: d.id || id }));
  const tok = {}; for (const b of Object.keys(SNS_BR)) tok[b] = { ig: !!snsEnvTok(env, "ig", b), th: !!snsEnvTok(env, "th", b) };
  return { rows, tok };
}
// ── [sns 끝] ──
async function kitMarginCheck(env, kv, doc) { // 판매 중 · 값이 있는 아득 상품 중 남는 돈이 KIT_MIN_MARGIN% 밑인 것 → 바뀌었을 때만 알림
  doc = doc || (await kv.get("shop:kitcost", "json")); if (!doc) return [];
  const low = [], M = await matGet(kv), KI = (await kv.get("shop:kitin", "json")) || {};
  for (const p of await listJson(kv, "shop:p:", 2000)) { const k = kitKey(p.id), r = k && doc.rows[k], ki = (k && KI[k]) || {}, c = r && r.cost["1"] && kitBones(r, "1") + (+ki.plate || 0) + (ki.parts != null ? +ki.parts : +r.partsEst || matPer(M, p.id)); // 뼈 + 받침판 값 + 부품값(없으면 어림)
    if (!p.active || !(p.price > 0) || !c) continue;
    const left = kitLeft(p.price, c), rate = Math.round((left / p.price) * 1000) / 10; if (rate < KIT_MIN_MARGIN) low.push(`${p.name || p.id} ${won0(p.price)}원 (원가 ${won0(c)}원 · 부가세 · 수수료 빼고 남는 돈 ${won0(left)}원 · ${rate}%)`); }
  const sig = low.join("|"), prev = (await kv.get("shop:kitlow")) || "";
  if (sig !== prev) { await kv.put("shop:kitlow", sig); if (low.length) await ownerLater(env, `쇼핑몰 마진 경고 (환율 ${Math.round(doc.fx)}원 기준): ${low.join(", ")} — 관리자 > 쇼핑몰 > 상품 'JLC 제안가'에서 값을 확인하세요`, "shop/goods").catch(() => {}); }
  return low;
}
async function archiveIngest(req, env) {
  const key = String(env.ARCHIVE_KEY || "").trim(), kv = store(env), got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!key || !kv) return new Response('{"error":"off"}', { status: 503, headers: { "content-type": "application/json" } });
  if (req.method !== "PUT" || got.length !== key.length || !same(got, key)) return new Response('{"error":"key"}', { status: 401, headers: { "content-type": "application/json" } });
  return archiveSave(kv, await req.text(), "자동 갱신");
}
// ── 브랜드 제품 원가표 한 장 (관리자 화면 · 쇼핑몰 쪽 자동 전송이 같이 쓴다) ──
function prodClean(b, lines) {
  const n = (v, max = 1e9) => Math.max(0, Math.min(max, Math.round((+v || 0) * 100) / 100));
  lines = lines || (Array.isArray(b.lines) ? b.lines : []).slice(0, 40).map((l) => ({ kind: ["print", "jlc", "item"].includes(l.kind) ? l.kind : "item", name: String(l.name || "").slice(0, 80), a: n(l.a), b: n(l.b), qty: n(l.qty || 1, 1e5) || 1, nd: l.nd ? 1 : 0, src: String(l.src || "").slice(0, 120) }));
  return { brand: brandOk(b.brand), name: String(b.name || "").slice(0, 80) || "이름 없는 제품", memo: String(b.memo || "").slice(0, 500), batch: Math.max(1, Math.round(+b.batch || 1)), lines,
    price: n(b.price), fee: n(b.fee, 30), shipCost: n(b.shipCost), sku: String(b.sku || "").replace(/[^\w-]/g, "").slice(0, 40), model: /^[\w-]{6,60}$/.test(b.model || "") ? b.model : "", at: Date.now() };
}
// ── 쇼핑몰 연결: 쇼핑몰 서버가 열쇠(SHOP_KEY, Cloudflare Secret)를 들고 주문 · 상품 · 원가를 보낸다 ─────────────
// POST {type:"order"|"product"|"cost", data:{…}} 또는 {items:[{type,data},…]}  ·  GET ?since=밀리초 → 관리자가 바꾼 상태 · 송장
const SHOP_ST = { pending: "결제 대기", paid: "결제 완료", making: "제작 중", shipped: "발송", done: "완료", canceled: "취소", refunded: "환불" };
function shopOrder(d) {
  const s = (v, m) => String(v ?? "").slice(0, m), n = (v) => Math.max(0, Math.min(1e9, Math.round(+v || 0)));
  return { brand: VAULT_BRANDS[d.brand] ? d.brand : "etc", at: +d.at || Date.now(), status: SHOP_ST[d.status] ? d.status : "paid",
    buyer: { name: s(d.buyer?.name, 40), phone: s(d.buyer?.phone, 30), email: s(d.buyer?.email, 80) }, addr: s(d.addr, 200), memo: s(d.memo, 300),
    items: (Array.isArray(d.items) ? d.items : []).slice(0, 50).map((i) => ({ name: s(i.name, 80), option: s(i.option, 80), sku: s(i.sku, 40), qty: Math.max(1, n(i.qty)), price: n(i.price) })),
    total: n(d.total), ship: n(d.ship), pay: s(d.pay, 200), paymentKey: shopPayKey(d), carrier: s(d.carrier, 20), track: s(d.track, 40).replace(/[^\w-]/g, "") };
}
// 토스 결제 번호: data.paymentKey 가 있으면 그것, 없으면 pay("카드 · tgen_…")의 마지막 조각
function shopPayKey(d) {
  const k = String(d.paymentKey || String(d.pay || "").split("·").pop() || "").trim();
  return /^[\w-]{10,200}$/.test(k) ? k : "";
}
function shopProduct(d) {
  const s = (v, m) => String(v ?? "").slice(0, m);
  return { brand: VAULT_BRANDS[d.brand] ? d.brand : "etc", name: s(d.name, 80) || "이름 없는 상품", sku: s(d.sku, 40), price: Math.max(0, Math.round(+d.price || 0)),
    stock: d.stock == null || d.stock === "" ? null : Math.max(0, Math.round(+d.stock || 0)), options: s(d.options, 200), active: d.active !== false, at: Date.now() };
}
async function shopIngest(req, env, url) {
  const key = String(env.SHOP_KEY || "").trim(), kv = store(env), got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!key || !kv) return new Response('{"error":"off"}', { status: 503, headers: { "content-type": "application/json" } });
  if (got.length !== key.length || !same(got, key)) return new Response('{"error":"key"}', { status: 401, headers: { "content-type": "application/json" } });
  if (req.method === "GET") { // 쇼핑몰이 관리자에서 바뀐 상태 · 송장을 가져간다
    const since = +url.searchParams.get("since") || 0, rows = (await listJson(kv, "shop:o:", 1000)).filter((o) => (o.adminAt || 0) > since);
    return J({ now: Date.now(), orders: rows.map((o) => ({ id: o.id, status: o.status, carrier: o.carrier || "", track: o.track || "", adminAt: o.adminAt })) });
  }
  if (req.method !== "POST") return new Response('{"error":"method"}', { status: 405, headers: { "content-type": "application/json" } });
  const b = await req.json().catch(() => null); if (!b) return J({ error: "json" });
  const items = Array.isArray(b.items) ? b.items.slice(0, 200) : [b], done = { order: 0, product: 0, cost: 0, bad: 0 };
  for (const it of items) {
    const d = it && it.data, id = String((d && (d.id || d.sku)) || "").replace(/[^\w-]/g, "").slice(0, 60);
    if (!d || !id || id.length < 3) { done.bad++; continue; }
    if (it.type === "order") { const old = await kv.get("shop:o:" + id, "json"), o = shopOrder(d);
      if (old && old.adminAt) { o.status = old.status; o.carrier = old.carrier || o.carrier; o.track = old.track || o.track; o.adminAt = old.adminAt; o.adminMemo = old.adminMemo; }
      if (old && old.refund) { o.refund = old.refund; if (old.status === "refunded") o.status = "refunded"; } // 관리자가 바꾼 상태는 지키되, 쇼핑몰의 취소 · 환불은 받는다
      if (old && old.adminAt && ["canceled", "refunded"].includes(d.status) && old.status !== "refunded") o.status = d.status; // 관리자 환불 뒤 토스 웹훅으로 오는 취소 알림은 '환불' 그대로
      await kv.put("shop:o:" + id, JSON.stringify(o), { metadata: { at: o.at, adminAt: o.adminAt || 0 } }); done.order++; }
    else if (it.type === "product") { const old = await kv.get("shop:p:" + id, "json"), P = { ...(old || {}), ...shopProduct(d), price: (old && old.price) || 0, active: !!(old && old.active) }; // 판매가와 판매 켜기는 관리자에서만 정한다
      await kv.put("shop:p:" + id, JSON.stringify(P)); done.product++; }
    else if (it.type === "cost") { await kv.put("prod:" + id, JSON.stringify(prodClean(d))); done.cost++; }
    else done.bad++;
  }
  return J({ ok: true, ...done });
}
async function vaultIngest(req, env) {
  const key = String(env.VAULT_KEY || "").trim(), kv = store(env), got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!key || !kv) return new Response('{"error":"off"}', { status: 503, headers: { "content-type": "application/json" } });
  if (req.method !== "POST" || got.length !== key.length || !same(got, key)) return new Response('{"error":"key"}', { status: 401, headers: { "content-type": "application/json" } });
  const r = await vaultPut(env, kv, await req.formData().catch(() => null), "자동 보관");
  for (const x of (r.rows || []).slice(0, 3)) await costAuto(env, 1, Date.now(), x.id).catch(() => {}); // 자동 원가: 바로 JLC 에 올려 둔다
  return J(r);
}

const month = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7); // 한국 시간 기준 달
// 무료 도구 사용 기록: POST /api/t?e=open|export|quote|lead&p=/3d-tools/stl-check/
// 같은 곳에서 같은 일은 10분에 한 번만 센다 (KV 쓰기 한도 아끼기)
const seen = new Map();
async function track(req, env, url) {
  const kv = store(env), e = url.searchParams.get("e") || "", path = url.searchParams.get("p") || "";
  if (req.method !== "POST" || !kv || !["open", "export", "quote", "lead", "gate", "gprint", "qfail", "jserr", "ab"].includes(e) || !/^\/[\w\/-]{1,90}$/.test(path)) return new Response(null, { status: 204 });
  if (e === "qfail" || e === "jserr") { // 손님 화면에서 일어난 고장: 세고, 사장님께 알린다 (종류마다 3시간에 한 번)
    const why = String(url.searchParams.get("w") || "").replace(/[^\p{L}\p{N} .:_()/-]/gu, " ").slice(0, 120);
    try { const key = `t:${month()}:${e}|${path}`, n = (parseInt(await kv.get(key), 10) || 0) + 1; await kv.put(key, String(n), { metadata: { n } }); } catch {}
    const sig = e === "jserr" ? "alert:js:" + `${path}|${why}`.slice(0, 200) : ""; // 같은 화면의 같은 오류는 7일에 한 번만
    if (!(await kv.get("alert:" + e).catch(() => "1")) && !(sig && (await kv.get(sig).catch(() => "1")))) {
      await kv.put("alert:" + e, "1", { expirationTtl: 3 * 3600 }).catch(() => {}); if (sig) await kv.put(sig, "1", { expirationTtl: 7 * 86400 }).catch(() => {});
      await ownerLater(env, e === "qfail" ? `손님 화면에 3D 견적 가격이 안 나왔어요: ${path} ${why}` : `사이트 화면 오류 (Claude 에게 붙여 주세요): ${path} ${why}`, e === "qfail" ? "quote" : "stats").catch(() => {});
    }
    return new Response(null, { status: 204 });
  }
  const ip = req.headers.get("cf-connecting-ip") || "0", k = ip + e + path, now = Date.now();
  if (now - (seen.get(k) || 0) < 600e3) return new Response(null, { status: 204 });
  seen.set(k, now); if (seen.size > 5000) seen.clear();
  // KV 무료 한도(하루 쓰기 1,000번)를 아끼려고 자주 일어나는 open · export 는 4번 중 1번만 적고 4를 더한다 — 합계는 추정치
  const step = e === "open" || e === "export" ? 4 : 1;
  if (step > 1 && Math.random() >= 1 / step) return new Response(null, { status: 204 });
  try {
    const key = `t:${month()}:${e}|${path}`, n = (parseInt(await kv.get(key), 10) || 0) + step;
    await kv.put(key, String(n), { metadata: { n } });
    if (e === "open" || e === "quote" || e === "lead") { // 관리자 '흐름' 일별 그래프용: 날마다 종류별 합계 (도구 구분 없이, 400일 보관)
      const dk = `d:${new Date(now + 9 * 3600e3).toISOString().slice(0, 10)}:${e}`, dn = (parseInt(await kv.get(dk), 10) || 0) + step;
      await kv.put(dk, String(dn), { metadata: { n: dn }, expirationTtl: 400 * 86400 });
    }
  } catch {}
  return new Response(null, { status: 204 });
}

// ══════════════════════════════════════════════════════════════════════════════
// ── 무료 3D 도구: 이용 횟수 · 로그인(구글 · 카카오) · 월 구독(토스 자동결제) ── [tools-sub 시작]
// 이 구역은 한 덩어리다. 바깥과 닿는 곳은 아래 export default 안의 한 줄(toolGate 부르기)뿐이다.
//
// 규칙(사장님이 정함)
//   · 누구나 무료 3번. 4번째부터는 로그인 + 월 9,900원 구독(매달 자동결제)이어야 쓴다. 구독자는 무제한.
//   · 해지하면 그 즉시 이용이 멈춘다(이번 달 남은 기간 일할 환불 없음). 7일 안 · 미사용 환불은 문의로.
//   · 페이지는 막지 않는다. 도구가 '일을 하는 순간'(모델 열기 · 내려받기 · 계산)만 이 창구에 묻는다.
// 사람 구분
//   · 로그인 전: 서명한 쿠키(ut_free, SESSION_SECRET 으로 HMAC)에 센 수 + 브라우저 저장소 사본 중 큰 값.
//     시크릿 창 · 쿠키 삭제면 처음부터 다시 센다(받아들인 한계).
//   · 로그인 뒤: KV 의 계정(acct:g:… / acct:k:…)에 센다. 로그인할 때 로그인 전 수와 큰 값으로 합친다.
//   · 구글 · 카카오 액세스 토큰은 사용자 정보를 한 번 읽고 버린다(저장 안 함).
// 저장: KV (ACCOUNTS, 없으면 VIEWS). KV · SESSION_SECRET 이 없으면 로그인 · 구독은 '준비 중', 셈은 브라우저 쪽만.
// 결제: 토스페이먼츠 자동결제(빌링) — 엔진(cloudflare/src/billing.js)과 같은 방식.
//   카드 등록(requestBillingAuth) → /api/sub/success 에서 빌링키 발급 → AES-GCM 으로 잠가 저장 → 첫 달 바로 결제.
//   매달 결제는 Pages 에 정기 작업이 없어서 GitHub Actions(tools-sub-renew.yml)가 매일 /api/sub/renew 를 부른다.
//   주문번호(t3d-…)를 Idempotency-Key 로 함께 보내 같은 달이 두 번 빠지지 않는다.
// ══════════════════════════════════════════════════════════════════════════════
// 2026-12-08 사장님 결정: 3D 도구 구독제를 접고 모두 무제한 무료. 새 결제 · 매달 자동결제를 받지 않는다(코드는 남겨 둠).
const TG_ALLFREE = true;
const TG = { FREE: 3, PRICE: 5900, PASS: 9900, PASS_DAYS: 30, ITEM: "유어팀 3D 도구 월 구독", PASS_ITEM: "유어팀 3D 도구 30일 이용권", PREFIX: "t3d-", PPREFIX: "t3p-", MAX_TRIES: 3, RETRY_DAYS: 3, GRACE_DAYS: 10, SESSION_DAYS: 90 };
const TG_TOSS = "https://api.tosspayments.com";
const TG_WHY = { price: "가격이 부담돼요", pass: "30일 이용권으로 바꿀래요", rarely: "자주 안 써요", feature: "필요한 기능이 없어요", other: "다른 도구를 써요", etc: "기타" }; // 해지 이유
const tgKV = (env) => env.ACCOUNTS || env.VIEWS || null;
const tgKakaoKey = (env) => String(env.KAKAO_REST_API_KEY || env.KAKAO_REST_KEY || "").trim(); // 유어딜과 같은 카카오 앱
function tgCfg(env) {
  const base = !!(env.SESSION_SECRET && tgKV(env));
  const google = base && !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), kakao = base && !!tgKakaoKey(env);
  return { secret: !!env.SESSION_SECRET, kv: !!tgKV(env), google, kakao, billing: base && !!(env.TOSS_CLIENT_KEY && env.TOSS_SECRET_KEY) };
}
const tgToday = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
const tgDaysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function tgNextMonth(dateStr, day) { // 31일에 시작했으면 30일까지인 달은 30일, 2월은 말일
  const [y, m] = dateStr.split("-").map(Number), ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(Math.max(1, day || 1), tgDaysIn(ny, nm))).padStart(2, "0")}`;
}
const tgAddDays = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 86400e3).toISOString().slice(0, 10);
const tgRand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const tgSig = (env, msg) => hmac(enc.encode("tools|" + env.SESSION_SECRET), msg);
function tgCookie(req, name) {
  const m = new RegExp("(?:^|;\\s*)" + name + "=([^;]+)").exec(req.headers.get("cookie") || "");
  return m ? m[1] : "";
}
const tgSet = (name, val, age, path = "/") => `${name}=${val}; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
function tgJ(o, status = 200, cookies = []) {
  const h = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(JSON.stringify(o), { status, headers: h });
}
function tgGo(to, cookies = []) {
  const h = new Headers({ location: to, "cache-control": "no-store" });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 302, headers: h });
}
const tgNext = (s, fb = "/3d-tools/") => (/^\/(?!\/)[\w\-\/.%]*$/.test(String(s || "")) && String(s).length < 200 ? String(s) : fb);
const tgPage = (en) => (en ? "/en/3d-tools/subscription/" : "/3d-tools/subscription/");

// ── 쿠키: 로그인 전 횟수(ut_free) · 로그인(ut_sess) ──
async function tgAnon(req, env) {
  if (!env.SESSION_SECRET) return null;
  const [n, id, sig] = tgCookie(req, "ut_free").split(".");
  if (!sig || !/^\d{1,4}$/.test(n) || !/^[0-9a-f]{16}$/.test(id)) return null;
  return same(sig, await tgSig(env, `free|${n}|${id}`)) ? { n: +n, id } : null;
}
async function tgAnonCookie(env, n, id) {
  id = id || tgRand(8);
  return tgSet("ut_free", `${n}.${id}.${await tgSig(env, `free|${n}|${id}`)}`, 400 * 86400);
}
async function tgSession(req, env) {
  if (!env.SESSION_SECRET) return null;
  const [data, sig] = tgCookie(req, "ut_sess").split(".");
  if (!data || !sig || !same(sig, await tgSig(env, "sess|" + data))) return null;
  try { const o = JSON.parse(new TextDecoder().decode(unb64u(data))); return o && o.a && o.e > Date.now() ? o.a : null; } catch { return null; }
}
async function tgSessCookie(env, id) {
  const data = b64u(enc.encode(JSON.stringify({ a: id, e: Date.now() + TG.SESSION_DAYS * 86400e3 })));
  return tgSet("ut_sess", `${data}.${await tgSig(env, "sess|" + data)}`, TG.SESSION_DAYS * 86400);
}

// ── 계정 (KV: acct:<id>) · 매달 결제 목록 (KV: tsub:<id>, metadata.d = 다음에 결제할 날) ──
async function tgLoad(env, id) { const kv = tgKV(env); if (!kv || !id) return null; try { return await kv.get("acct:" + id, "json"); } catch { return null; } }
async function tgSave(env, a) {
  const kv = tgKV(env); await kv.put("acct:" + a.id, JSON.stringify(a));
  const s = a.sub;
  if (s && (s.status === "active" || s.status === "past_due") && s.key) await kv.put("tsub:" + a.id, "", { metadata: { d: s.status === "past_due" ? s.retryOn : s.next } });
  else await kv.delete("tsub:" + a.id);
}
function tgAuto(a, now = Date.now()) { // 이용 중(또는 결제 재시도 중) — 정기 작업이 멈춰도 결제일 + 10일이 지나면 막는다
  const s = a && a.sub;
  return !!(s && (s.status === "active" || s.status === "past_due") && s.next && tgToday(now) < tgAddDays(s.next, TG.GRACE_DAYS));
}
const tgPassOn = (a, now = Date.now()) => !!(a && a.pass && a.pass.until && tgToday(now) < a.pass.until); // 30일 이용권: until 날짜 전날까지
const tgSubscribed = (a, now = Date.now()) => tgAuto(a, now) || tgPassOn(a, now);

// ── 빌링키 잠금 (AES-GCM, 열쇠 = BILLING_SECRET || SESSION_SECRET) ──
async function tgLock(env) {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("billing-key|" + String(env.BILLING_SECRET || env.SESSION_SECRET || "")));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function tgSeal(env, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tgLock(env), enc.encode(key)));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return "v1." + b64u(out);
}
async function tgOpen(env, sealed) {
  if (!String(sealed || "").startsWith("v1.")) return "";
  const b = unb64u(sealed.slice(3));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, await tgLock(env), b.slice(12)));
}

// ── 토스 API: { ok, data } | { ok:false, code, message, unknown } — unknown 은 '결과를 모름'(실패로 치지 않는다) ──
// 손님 카드가 아니라 우리 시크릿 키가 틀렸을 때의 답 (키를 새로 발급받고 서버 값을 안 바꾼 경우)
const tossKeyBad = (status, code) => status === 401 || /^(INVALID_API_KEY|UNAUTHORIZED_KEY|INCORRECT_BASIC_AUTH_FORMAT)$/.test(String(code || ""));
// 서버에 들어 있는 토스 시크릿 키를 토스가 받아 주는지: 없는 주문 번호를 조회만 한다(돈 · 주문 기록 없음). 키 값은 뒤 4글자만 돌려준다.
const TOSS_KEYS = [["TOSS_SECRET_KEY", "견적서 결제 · 구독 · 정산"], ["SHOP_TOSS_WIDGET_SECRET_KEY", "쇼핑몰 결제 · 환불"], ["SHOP_TOSS_SECRET_KEY", "쇼핑몰 환불 (선택)"]];
async function tossKeyProbe(k) { // 키 하나 → { st: ok · bad · unknown, code }
    try {
      const r = await fetch(TG_TOSS + "/v1/payments/orders/keycheck-" + crypto.randomUUID(), { headers: { authorization: "Basic " + btoa(k + ":") }, signal: AbortSignal.timeout(8000) });
      const d = await r.json().catch(() => ({})), code = String((d && d.code) || "");
      if (r.ok || /^NOT_FOUND/.test(code)) return { st: "ok" }; // 키는 맞고 그런 주문이 없다는 답
      return { st: tossKeyBad(r.status, code) ? "bad" : "unknown", code: code || "HTTP_" + r.status };
    } catch { return { st: "unknown", code: "NETWORK" }; }
}
async function tossKeyCheck(env) {
  return Promise.all(TOSS_KEYS.map(async ([name, use]) => {
    const k = String(env[name] || "").trim(), o = { name, use }; if (!k) return { ...o, st: "none" };
    return { ...o, tail: k.length > 16 ? k.slice(-4) : "", test: k.startsWith("test_"), ...(await tossKeyProbe(k)) };
  }));
}
async function tossKeyNow(env, sk) { // 결제 · 환불 도중 토스가 키를 거절함: 그 키만 다시 물어보고, 정말 안 맞으면 바로 사장님께 (6시간에 한 번)
  const kv = store(env); if (!kv || (await kv.get("toss:keybad"))) return;
  if ((await tossKeyProbe(sk)).st !== "bad") return;
  await kv.put("toss:keybad", String(Date.now()), { expirationTtl: 6 * 3600 });
  await ownerAlert(env, "🚨 방금 결제나 환불 요청에서 토스가 우리 키를 거절했어요. 지금 결제 · 환불이 안 될 수 있으니 관리자 설정의 '토스 키 확인'을 봐 주세요.", "set/toss");
}
async function tossKeyDaily(env) { // 매일 정기 작업: 안 맞는 키가 있으면 사장님께
  const bad = (await tossKeyCheck(env)).filter((x) => x.st === "bad"); if (!bad.length) return "ok";
  await ownerAlert(env, `🚨 토스 시크릿 키를 토스가 받아 주지 않아요: ${bad.map((x) => x.name).join(", ")}. 결제 · 환불이 안 될 수 있으니 관리자 설정의 '토스 키 확인'을 봐 주세요.`, "set/toss").catch(() => {}); return "bad";
}
async function tgToss(env, path, body, idem) {
  const sk = String(env.TOSS_SECRET_KEY || "").trim();
  if (!sk) return { ok: false, code: "NO_KEY", message: "결제 준비 중입니다." };
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 10000);
  try {
    const r = await fetch(TG_TOSS + path, { method: "POST", signal: ac.signal, body: JSON.stringify(body),
      headers: { authorization: "Basic " + btoa(sk + ":"), "content-type": "application/json", ...(idem ? { "idempotency-key": idem } : {}) } });
    let data = null; try { data = await r.json(); } catch {}
    if (r.ok && data) return { ok: true, data };
    if (r.status >= 500 || !data) return { ok: false, unknown: true, code: "HTTP_" + r.status, message: "토스 서버가 응답하지 않았습니다." };
    if (tossKeyBad(r.status, data.code)) await tossKeyNow(env, sk).catch(() => {});
    return { ok: false, code: String(data.code || "HTTP_" + r.status), message: String(data.message || "결제가 거절되었습니다.").slice(0, 200), ...(tossKeyBad(r.status, data.code) ? { keyBad: true } : {}) };
  } catch { return { ok: false, unknown: true, code: "NETWORK", message: "토스에 닿지 못했습니다." }; } finally { clearTimeout(t); }
}
const TG_ERR = {
  REJECT_CARD_PAYMENT: "카드사가 결제를 거절했습니다. 한도 · 정지 여부를 카드사에 확인해 주세요.", EXCEED_MAX_PAYMENT_AMOUNT: "카드 한도를 넘었습니다.",
  INVALID_CARD_EXPIRATION: "카드 유효기간이 지났습니다. 새 카드로 다시 구독해 주세요.", INVALID_STOPPED_CARD: "정지된 카드입니다. 다른 카드로 다시 구독해 주세요.",
  NOT_SUPPORTED_CARD_TYPE: "자동결제를 지원하지 않는 카드입니다.", NO_CARD: "등록된 카드를 열 수 없습니다. 다시 구독해 주세요.", NO_KEY: "결제 준비 중입니다.",
};
const tgWhy = (r) => TG_ERR[r.code] || r.message || "결제에 실패했습니다.";
const tgLabel = (company, num) => [String(company || "").trim(), String(num || "").replace(/[^0-9*]/g, "").slice(0, 4) + "****"].filter((x) => x && x !== "****").join(" ") || "등록된 카드";
async function tgCharge(env, a, billingKey, orderId, label, amount = TG.PRICE, item = TG.ITEM) { // amount · item: 출력소 입점(VEN)도 같이 쓴다
  const body = { customerKey: a.ck, amount, orderId, orderName: `${item}(${label})` };
  if (a.email) body.customerEmail = a.email;
  if (a.name) body.customerName = String(a.name).slice(0, 100);
  const r = await tgToss(env, "/v1/billing/" + encodeURIComponent(billingKey), body, orderId);
  if (r.keyBad) return { ...r, unknown: true }; // 우리 키 문제: 손님 카드 실패로 세지 않는다 (키를 고치면 다음 날 저절로 다시 결제)
  if (r.ok && r.data.status !== "DONE") return { ok: false, code: String(r.data.status || "NOT_DONE"), message: "결제가 완료 상태가 아닙니다." };
  return r.ok ? { ok: true, receipt: String((r.data.receipt && r.data.receipt.url) || ""), paymentKey: String(r.data.paymentKey || "") } : r;
}
const tgLog = (s, p) => { s.pays = [p, ...(s.pays || [])].slice(0, 24); };
const tgMD = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

// ── 매달 결제 한 건 ──
async function tgRenewOne(env, a, now) {
  const s = a.sub, today = tgToday(now), tries = s.tries || 0, due = s.next;
  const orderId = `${TG.PREFIX}${a.uid}-m${due.replace(/-/g, "")}-${tries + 1}`;
  const key = await tgOpen(env, s.key).catch(() => "");
  const r = key ? await tgCharge(env, a, key, orderId, `${tgMD(due)}~${tgMD(tgAddDays(tgNextMonth(due, s.day), -1))}`) : { ok: false, code: "NO_CARD" };
  if (r.unknown) return "unknown"; // 내일 같은 주문번호로 다시 묻는다 → 두 번 빠지지 않는다
  tgLog(s, { o: orderId, a: TG.PRICE, d: today, ok: r.ok, r: r.receipt || "", e: r.ok ? "" : tgWhy(r) });
  if (r.ok) { Object.assign(s, { status: "active", next: tgNextMonth(due, s.day), tries: 0, retryOn: "", lastError: "" }); await tgSave(env, a); return "charged"; }
  s.tries = tries + 1; s.lastError = tgWhy(r);
  if (s.tries >= TG.MAX_TRIES) { Object.assign(s, { status: "expired", key: "", retryOn: "", endedAt: today }); await tgSave(env, a); return "expired"; }
  Object.assign(s, { status: "past_due", retryOn: tgAddDays(today, TG.RETRY_DAYS) }); await tgSave(env, a); return "failed";
}

// ── 구글 · 카카오 ──
const TG_OAUTH = {
  google: {
    auth: (env, ru, state) => "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: ru, response_type: "code", scope: "openid email profile", state, prompt: "select_account" }),
    async me(env, code, ru) {
      const t = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: ru, grant_type: "authorization_code" }) });
      const tj = await t.json().catch(() => ({})); if (!t.ok || !tj.access_token) return null;
      const u = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: "Bearer " + tj.access_token } });
      const uj = await u.json().catch(() => ({})); // 토큰은 여기서 버린다
      return u.ok && uj.sub ? { id: "g:" + uj.sub, email: uj.email_verified === false ? "" : String(uj.email || ""), name: String(uj.name || "") } : null;
    },
  },
  kakao: { // scope 는 보내지 않는다 — 유어딜 앱의 동의항목 설정을 그대로 쓴다(닉네임 · 이메일은 동의한 경우만)
    auth: (env, ru, state) => "https://kauth.kakao.com/oauth/authorize?" + new URLSearchParams({ client_id: tgKakaoKey(env), redirect_uri: ru, response_type: "code", state }),
    async me(env, code, ru) {
      const body = new URLSearchParams({ grant_type: "authorization_code", client_id: tgKakaoKey(env), redirect_uri: ru, code });
      if (env.KAKAO_CLIENT_SECRET) body.set("client_secret", env.KAKAO_CLIENT_SECRET);
      const t = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body });
      const tj = await t.json().catch(() => ({})); if (!t.ok || !tj.access_token) return null;
      const u = await fetch("https://kapi.kakao.com/v2/user/me", { headers: { authorization: "Bearer " + tj.access_token } });
      const uj = await u.json().catch(() => ({})), acc = uj.kakao_account || {};
      return u.ok && uj.id ? { id: "k:" + uj.id, email: String(acc.email || ""), name: String((acc.profile && acc.profile.nickname) || (uj.properties && uj.properties.nickname) || "") } : null;
    },
  },
};

function tgMe(a, now) {
  const s = a && a.sub;
  const pass = a && a.pass ? { on: tgPassOn(a, now), until: a.pass.until, pays: (a.pass.pays || []).slice(0, 12).map((p) => ({ d: p.d, a: p.a, ok: p.ok, r: p.r, k: "pass" })) } : null;
  const out = s ? { status: tgAuto(a, now) ? s.status : s.status === "past_due" || s.status === "active" ? "expired" : s.status, card: s.card || "", next: s.next || "", started: s.started || "",
    canceledAt: s.canceledAt || "", lastError: s.lastError || "", retryOn: s.retryOn || "", pays: (s.pays || []).slice(0, 12).map((p) => ({ d: p.d, a: p.a, ok: p.ok, r: p.r, k: "auto" })) } : null;
  return out || pass ? { ...(out || { status: "none" }), pass, auto: tgAuto(a, now) } : null;
}
const tgSameOrigin = (req, url) => { const o = req.headers.get("origin"); return !o || o === url.origin; };

async function toolGate(req, env, url) {
  const p = url.pathname, cfg = tgCfg(env), now = Date.now();
  // www.ur-team.com 에서 로그인 · 결제를 시작하면 구글 · 카카오에 등록한 주소(ur-team.com)와 달라져 KOE006 등이 난다 → 본 주소로 넘긴다
  if (url.hostname === "www.ur-team.com" && req.method === "GET" && /^\/api\/(auth|sub)\//.test(p)) return Response.redirect("https://ur-team.com" + p + url.search, 302);
  try {
    if (p === "/api/me") {
      const id = await tgSession(req, env), a = cfg.kv ? await tgLoad(env, id) : null, anon = await tgAnon(req, env), boss = await ownerPass(req, env);
      return tgJ({ owner: boss, free: TG.FREE, price: TG.PRICE, passPrice: TG.PASS, passDays: TG.PASS_DAYS, login: { google: cfg.google, kakao: cfg.kakao }, billing: cfg.billing, ready: cfg.secret && cfg.kv,
        user: a ? { provider: a.id[0] === "g" ? "google" : "kakao", email: a.email || "", name: a.name || "" } : null,
        uses: a ? a.uses || 0 : (anon && anon.n) || 0, subscribed: boss || tgSubscribed(a, now), sub: tgMe(a, now), subError: (a && a.subError) || "" });
    }

    if (p === "/api/tools/use") {
      if (req.method !== "POST") return tgJ({ error: "method" }, 405);
      if (TG_ALLFREE) return tgJ({ allowed: true, subscribed: true, remaining: null, needLogin: false, needSub: false }); // 모두 무제한 무료
      if (!tgSameOrigin(req, url)) return tgJ({ error: "origin" }, 403);
      if ((await ownerPass(req, env)) || (await authed(req, env))) return tgJ({ allowed: true, subscribed: true, remaining: null, needLogin: false, needSub: false }); // 관리자(사장님)는 횟수 제한 없이 — 문의함 파일 확인용
      const b = await req.json().catch(() => ({})), local = Math.min(1000, Math.max(0, parseInt(b.local, 10) || 0));
      const id = await tgSession(req, env), a = cfg.kv ? await tgLoad(env, id) : null, anon = await tgAnon(req, env);
      if (a && tgSubscribed(a, now)) return tgJ({ allowed: true, subscribed: true, remaining: null, needLogin: false, needSub: false, passUntil: !tgAuto(a, now) && tgPassOn(a, now) ? a.pass.until : "" });
      const n = Math.max(local, (anon && anon.n) || 0, a ? a.uses || 0 : 0);
      if (n >= TG.FREE) return tgJ({ allowed: false, subscribed: false, remaining: 0, uses: n, needLogin: !a, needSub: true });
      const cookies = cfg.secret ? [await tgAnonCookie(env, n + 1, anon && anon.id)] : [];
      if (a) { a.uses = n + 1; await tgSave(env, a); }
      return tgJ({ allowed: true, subscribed: false, remaining: TG.FREE - n - 1, uses: n + 1, needLogin: false, needSub: false }, 200, cookies);
    }

    const m = /^\/api\/auth\/(google|kakao)\/(start|callback)$/.exec(p);
    if (m) {
      const [, pv, step] = m, ru = `${url.origin}/api/auth/${pv}/callback`;
      if (step === "start") {
        const next = tgNext(url.searchParams.get("next"));
        if (!cfg[pv]) return tgGo(next + (next.includes("?") ? "&" : "?") + "login=off");
        const x = tgRand(12), data = b64u(enc.encode(JSON.stringify({ p: pv, n: next, x, t: now })));
        return tgGo(TG_OAUTH[pv].auth(env, ru, `${data}.${await tgSig(env, "state|" + data)}`), [tgSet("ut_oauth", x, 600, "/api/auth/")]);
      }
      // callback: 우리가 서명한 state 가 · 이 브라우저(ut_oauth)에서 · 10분 안에 돌아왔을 때만 받는다 (남의 로그인 끼워 넣기 막기)
      const [data, sig] = String(url.searchParams.get("state") || "").split(".");
      let st = null;
      if (cfg[pv] && data && sig && same(sig, await tgSig(env, "state|" + data))) { try { st = JSON.parse(new TextDecoder().decode(unb64u(data))); } catch {} }
      const back = (st && tgNext(st.n)) || "/3d-tools/", fail = back.startsWith("/shop/") ? back.split("?")[0] + "?login=fail" : tgPage(back.startsWith("/en/")) + "?msg=login"; // 쇼핑몰 주문서에서 시작했으면 주문서로
      const clear = tgSet("ut_oauth", "", 0, "/api/auth/");
      if (!st || st.p !== pv || now - st.t > 600e3 || !same(String(st.x || ""), tgCookie(req, "ut_oauth")) || !url.searchParams.get("code")) return tgGo(fail, [clear]);
      const prof = await TG_OAUTH[pv].me(env, url.searchParams.get("code"), ru).catch(() => null);
      if (!prof) return tgGo(fail, [clear]);
      const anon = await tgAnon(req, env);
      const a = (await tgLoad(env, prof.id)) || { id: prof.id, uid: tgRand(6), ck: "c_" + tgRand(12), uses: 0, created: tgToday(now) };
      if (prof.email) a.email = prof.email.slice(0, 120);
      if (prof.name) a.name = prof.name.slice(0, 60);
      a.uses = Math.max(a.uses || 0, (anon && anon.n) || 0);
      await tgSave(env, a);
      return tgGo(back, [clear, await tgSessCookie(env, a.id), await tgAnonCookie(env, a.uses, anon && anon.id)]);
    }
    if (p === "/api/auth/logout") return tgGo(tgNext(url.searchParams.get("next")), [tgSet("ut_sess", "", 0)]);

    if (p === "/api/sub/start") {
      if (req.method !== "POST") return tgJ({ error: "method" }, 405);
      if (TG_ALLFREE) return tgJ({ error: "off", message: "3D 도구는 이제 모두 무료입니다. 결제할 필요가 없습니다." }, 410);
      if (!tgSameOrigin(req, url)) return tgJ({ error: "origin" }, 403);
      if (!cfg.billing) return tgJ({ error: "off", message: "결제 준비 중입니다." }, 503);
      const a = await tgLoad(env, await tgSession(req, env));
      if (!a) return tgJ({ error: "login", message: "먼저 로그인해 주세요." }, 401);
      if (tgAuto(a, now)) return tgJ({ already: true });
      const r = (await req.json().catch(() => ({}))).lang === "en" ? "?r=en" : "";
      return tgJ({ clientKey: String(env.TOSS_CLIENT_KEY).trim(), customerKey: a.ck, amount: TG.PRICE, orderName: TG.ITEM,
        successUrl: url.origin + "/api/sub/success" + r, failUrl: url.origin + "/api/sub/fail" + r, customerEmail: a.email || "", customerName: a.name || "" });
    }
    if (p === "/api/sub/fail") {
      const c = url.searchParams.get("code") || "";
      return tgGo(tgPage(url.searchParams.get("r") === "en") + "?msg=" + (/CANCEL/.test(c) ? "canceled" : "cardfail"));
    }
    if (p === "/api/sub/success") {
      const page = tgPage(url.searchParams.get("r") === "en");
      if (!cfg.billing) return tgGo(page + "?msg=off");
      const a = await tgLoad(env, await tgSession(req, env)), authKey = url.searchParams.get("authKey") || "";
      if (!a || !authKey || url.searchParams.get("customerKey") !== a.ck) return tgGo(page + "?msg=mismatch");
      if (tgAuto(a, now)) return tgGo(page + "?msg=ok");
      const iss = await tgToss(env, "/v1/billing/authorizations/issue", { authKey, customerKey: a.ck });
      if (!iss.ok || !iss.data.billingKey) { a.subError = tgWhy(iss); await tgSave(env, a); return tgGo(page + "?msg=cardfail"); }
      const today = tgToday(now), day = +today.slice(8, 10), next = tgNextMonth(today, day), seq = a.seq || 1;
      const orderId = `${TG.PREFIX}${a.uid}-s${seq}-${today.replace(/-/g, "")}`; // 같은 날 새로고침해도 같은 번호 → 두 번 안 빠진다
      const r = await tgCharge(env, a, String(iss.data.billingKey), orderId, `${tgMD(today)}~${tgMD(tgAddDays(next, -1))}`);
      if (r.unknown) return tgGo(page + "?msg=unknown");
      a.seq = seq + 1;
      const card = tgLabel(iss.data.cardCompany, (iss.data.card && iss.data.card.number) || iss.data.cardNumber);
      if (!r.ok) { a.subError = tgWhy(r); await tgSave(env, a); return tgGo(page + "?msg=payfail"); }
      const pays = (a.sub && a.sub.pays) || [];
      a.sub = { price: TG.PRICE, status: "active", key: await tgSeal(env, String(iss.data.billingKey)), card, day, started: today, next, tries: 0, retryOn: "", lastError: "", pays };
      tgLog(a.sub, { o: orderId, a: TG.PRICE, d: today, ok: true, r: r.receipt, e: "" });
      a.subError = "";
      await tgSave(env, a);
      await ownerAlert(env, `💳 3D 도구 자동결제 구독 시작 ${TG.PRICE.toLocaleString("ko-KR")}원 · ${a.name || a.email || ""}`, "subs").catch(() => {});
      return tgGo(page + "?msg=ok");
    }
    // ── 30일 이용권 (자동결제 아님 · 일반 결제창: 카드 · 간편결제 등 계약된 수단) ──
    if (p === "/api/sub/pass/start") {
      if (req.method !== "POST") return tgJ({ error: "method" }, 405);
      if (TG_ALLFREE) return tgJ({ error: "off", message: "3D 도구는 이제 모두 무료입니다. 결제할 필요가 없습니다." }, 410);
      if (!tgSameOrigin(req, url)) return tgJ({ error: "origin" }, 403);
      if (!cfg.billing) return tgJ({ error: "off", message: "결제 준비 중입니다." }, 503);
      const a = await tgLoad(env, await tgSession(req, env));
      if (!a) return tgJ({ error: "login", message: "먼저 로그인해 주세요." }, 401);
      if (tgAuto(a, now)) return tgJ({ already: true });
      const orderId = `${TG.PPREFIX}${a.uid}-${Date.now().toString(36)}${tgRand(2)}`;
      await tgKV(env).put("tpass:" + orderId, JSON.stringify({ id: a.id, amount: TG.PASS }), { expirationTtl: 86400 });
      const r = (await req.json().catch(() => ({}))).lang === "en" ? "?r=en" : "";
      return tgJ({ clientKey: String(env.TOSS_CLIENT_KEY).trim(), customerKey: a.ck, amount: TG.PASS, orderId, orderName: TG.PASS_ITEM,
        successUrl: url.origin + "/api/sub/pass/success" + r, failUrl: url.origin + "/api/sub/fail" + r, customerEmail: a.email || "", customerName: a.name || "" });
    }
    if (p === "/api/sub/pass/success") {
      const page = tgPage(url.searchParams.get("r") === "en");
      if (!cfg.billing) return tgGo(page + "?msg=off");
      const a = await tgLoad(env, await tgSession(req, env));
      const pk = url.searchParams.get("paymentKey") || "", oid = url.searchParams.get("orderId") || "", amt = Number(url.searchParams.get("amount"));
      if (!a || !pk || !oid.startsWith(TG.PPREFIX)) return tgGo(page + "?msg=mismatch");
      if (((a.pass && a.pass.pays) || []).some((x) => x.o === oid && x.ok)) return tgGo(page + "?msg=passok"); // 새로고침
      const pend = await tgKV(env).get("tpass:" + oid, "json");
      if (!pend || pend.id !== a.id || pend.amount !== amt || amt !== TG.PASS) return tgGo(page + "?msg=mismatch");
      const r = await tgToss(env, "/v1/payments/confirm", { paymentKey: pk, orderId: oid, amount: amt }, oid);
      if (!r.ok) { if (r.unknown) return tgGo(page + "?msg=unknown"); a.subError = tgWhy(r); await tgSave(env, a); return tgGo(page + "?msg=payfail"); }
      const today = tgToday(now), from = a.pass && a.pass.until && a.pass.until > today ? a.pass.until : today; // 남은 기간이 있으면 이어 붙인다
      a.pass = { until: tgAddDays(from, TG.PASS_DAYS), pays: [{ o: oid, a: amt, d: today, ok: true, r: String((r.data.receipt && r.data.receipt.url) || ""), m: String(r.data.method || "") }, ...((a.pass && a.pass.pays) || [])].slice(0, 24) };
      a.subError = "";
      await tgSave(env, a); await tgKV(env).delete("tpass:" + oid).catch(() => {});
      await ownerAlert(env, `💳 3D 도구 30일 이용권 결제 ${amt.toLocaleString("ko-KR")}원 · ${a.name || a.email || ""}`, "subs").catch(() => {});
      return tgGo(page + "?msg=passok");
    }
    if (p === "/api/sub/cancel") { // 해지 = 그 즉시 이용 중지 · 빌링키 삭제 · 다음 결제 없음
      if (req.method !== "POST") return tgJ({ error: "method" }, 405);
      if (!tgSameOrigin(req, url)) return tgJ({ error: "origin" }, 403);
      const a = await tgLoad(env, await tgSession(req, env));
      if (!a) return tgJ({ error: "login" }, 401);
      if (a.sub && (a.sub.status === "active" || a.sub.status === "past_due")) {
        const b = await req.json().catch(() => ({})), why = TG_WHY[b.reason] ? b.reason : "etc";
        Object.assign(a.sub, { status: "canceled", key: "", canceledAt: tgToday(now), retryOn: "", cancelReason: why, cancelNote: String(b.note || "").trim().slice(0, 200) });
        await tgSave(env, a);
      }
      return tgJ({ ok: true, sub: tgMe(a, now), subscribed: tgSubscribed(a, now) });
    }
    if (p === "/api/sub/renew") { // GitHub Actions 가 매일 부른다 (머리글 X-Cron-Key = CRON_KEY)
      if (req.method !== "POST") return tgJ({ error: "method" }, 405);
      if (!env.CRON_KEY) return tgJ({ error: "CRON_KEY 가 설정되지 않았습니다." }, 503);
      if (!same(String(req.headers.get("x-cron-key") || ""), String(env.CRON_KEY))) return tgJ({ error: "key" }, 401);
      const out = { charged: 0, failed: 0, expired: 0, unknown: 0, skipped: !cfg.billing, today: tgToday(now) };
      try { out.mailWatch = await mailLeadWatch(env, store(env), now); } catch { out.mailWatch = "error"; } // 메일 문의 자동 등록이 멈췄는지
      try { out.shopTrack = await shopTrackAll(env, now); } catch { out.shopTrack = "error"; } // 쇼핑몰 배송 조회 · 배송 완료 알림
      try { out.shopReview = await shopReviewAsk(env, now); } catch { out.shopReview = "error"; } // 배송 완료 7일 뒤 후기 부탁
      try { out.p3Review = await p3ReviewAsk(env, now); } catch { out.p3Review = "error"; } // 3D 의뢰 발송 · 완료 5~30일 뒤 후기 부탁 문자 [p3-review]
      try { out.gmc = await gmcSync(env); } catch { out.gmc = "error"; } // 구글 쇼핑 자동 연동 (바뀐 상품 올리기, 상태 받기)
      try { out.shopAuto = await shopAuto(env, now); } catch { out.shopAuto = "error"; } try { out.qdigest = await quoteDigest(env, now); } catch { out.qdigest = "error"; } // 제작 중 전환 · 발송 지연 안내 · 아침 보고
      try { out.jlcAuto = await jlcAuto(env, now); } catch { out.jlcAuto = "error"; } // JLC 발주 준비 알림 · JLC 금액 · 진행 반영
      try { out.tax = await taxAuto(env, now); } catch { out.tax = "error"; } // 세금 마감 알림 · 토스 수수료 장부 기록 · 토스 ↔ 장부 대조
      try { out.backup = await bkAuto(env, now); } catch { out.backup = "error"; } // 매주 자동 백업
      try { out.gdv = await gdvSync(env); } catch (e) { out.gdv = "error: " + String(e.message || "").slice(0, 120); } // 드라이브 → 모델 보관함 (온등)
      try { out.costAuto = await costAuto(env, 12, now); } catch { out.costAuto = "error"; } try { out.p3From = await p3FromAuto(env, now); } catch { out.p3From = "error"; } try { out.payRemind = await p3PayRemind(env, now); } catch { out.payRemind = "error"; } // 소재 페이지 예상 가격 예시 (매주)
      try { out.jlcBal = await jlcBalWatch(env); } catch { out.jlcBal = "error"; } try { out.colors = await colorCheck(env, now); } catch { out.colors = "error"; } // 아득 색상 확인 // JLC 잔액 부족 알림 // 브랜드 원가 자동 계산 (보관함 모델 · 7일마다)
      try { out.brief = await briefAlert(env, now); } catch { out.brief = "error"; } // 아침 정리: 위 작업들이 모은 것까지 한 통으로 (늘 마지막에)
      await cronWatch(env, out, now).catch(() => {}); // 2번 연속 실패하면 알림
      if (out.skipped) return tgJ(out);
      const kv = tgKV(env), today = tgToday(now);
      let cursor;
      if (TG_ALLFREE) out.toolsSub = "stopped"; // 3D 도구 구독 자동결제 멈춤 (모두 무료)
      else do {
        const pg = await kv.list({ prefix: "tsub:", cursor });
        for (const k of pg.keys) {
          if (!(k.metadata && k.metadata.d && k.metadata.d <= today)) continue;
          const a = await tgLoad(env, k.name.slice(5)), s = a && a.sub;
          if (!s || !s.key) continue;
          const due = s.status === "active" ? s.next <= today : s.status === "past_due" && s.retryOn && s.retryOn <= today;
          if (!due) { await tgSave(env, a); continue; }
          const r = await tgRenewOne(env, a, now).catch(() => "unknown");
          out[r]++;
        }
        cursor = pg.list_complete ? null : pg.cursor;
      } while (cursor);
      try { out.tossKey = await tossKeyDaily(env); } catch { out.tossKey = "error"; }
      try { out.ven = await venRenewAll(env, now); } catch { out.ven = "error"; }
      try { out.mkpay = await mkPayRemind(env, now); } catch { out.mkpay = "error"; } // 작가 정산 알림 [mk] // 출력소 입점 월 이용료 [ven]
      try { out.ai3d = await ai3dRenewAll(env, now); } catch { out.ai3d = "error"; } // AI 3D 만들기 월 구독 [ai3d]
      try { out.rfq = await rfqCare(env, now); } catch { out.rfq = "error"; } // 견적 0건 마감 알림 · 고른 손님 후기 부탁
      return tgJ(out);
    }
    return tgJ({ error: "not found" }, 404);
  } catch (e) {
    return tgJ({ error: "server", message: "잠시 뒤 다시 시도해 주세요." }, 500);
  }
}
// ══════════════════════════════════════════════════════════════════════════════
// [ven] 출력소 입점 — 3D프린팅 출력소가 월 10,000원(카드 자동결제)을 내고 손님 견적 요청을 받아 견적을 넣는다.
//   손님이 '다른 출력소 견적도 받기'에 동의하면(또는 사장님이 문의함에서 보내면) 견적 요청(rfq:<번호>)이 생기고
//   이용 중인 모든 입점 출력소에 알림톡(네이버 SENS, 안 되면 문자)이 간다. 출력소는 /partners/ 에서 모델 파일을 받고 금액 · 기간을 넣는다.
//   손님은 /rfq/<번호>-<열쇠> 에서 견적을 비교하고 한 곳을 고른다 → 그때 처음으로 손님 이름 · 연락처가 그 출력소에만 간다.
//   계정 = 3D 도구 로그인과 같은 acct:<id> (+ ven 정보 · vsub 결제). 결제는 3D 도구 구독과 같은 토스 빌링, 주문번호 앞머리 ven-.
//   해지하면 다음 결제일 전날까지 쓰고 끝난다(이미 낸 달은 쓰게 한다). 사장님은 관리자 '구독' 탭에서 출력소를 멈출 수 있다.
//   유어팀은 연결만 한다: 계약 · 결제 · 제작 책임은 손님과 출력소 사이(화면에 적음).
// ══════════════════════════════════════════════════════════════════════════════
const VEN = { PRICE: 10000, ITEM: "유어팀 출력소 입점 월 이용료", PREFIX: "ven-", DUE_H: 48, KEEP_D: 14, NOTE_H: 6 };
const VEN_PAGE = "/partners/";
const VEN_TPL = { // 알림톡 템플릿 — SENS 에 이 문구 그대로 등록하고 검수 뒤 템플릿 코드를 관리자 '구독' 탭 '출력소 입점' 카드에 넣는다
  new: { title: "새 견적 요청", btn: ["요청 보기", "https://ur-team.com" + VEN_PAGE],
    body: "[유어팀 출력소] 새 견적 요청\n\n#{업체}님, 새 3D 출력 견적 요청이 들어왔어요.\n\n■ 요청: #{요약}\n■ 견적 마감: #{마감}\n\n아래 '요청 보기'에서 모델 파일을 받고 금액과 제작 기간을 넣어 주세요.",
    sms: "[유어팀 출력소] 새 3D 출력 견적 요청: #{요약} (마감 #{마감}) ur-team.com" + VEN_PAGE },
  bid: { title: "출력소 견적 도착", btn: ["견적 비교하기", "https://ur-team.com/rfq/#{코드}"],
    body: "[유어팀] 출력소 견적 도착\n\n#{이름}님, 요청하신 3D 출력에 출력소 견적이 #{건수}건 도착했어요.\n\n■ 가장 낮은 견적: #{최저}원\n\n아래 '견적 비교하기'에서 금액 · 제작 기간을 비교하고 마음에 드는 곳을 고르세요.",
    sms: "[유어팀] 출력소 견적 #{건수}건 도착 (최저 #{최저}원). 비교하고 고르기: ur-team.com/rfq/#{코드}" },
  pick: { title: "견적 선택 안내", btn: ["요청 보기", "https://ur-team.com" + VEN_PAGE],
    body: "[유어팀 출력소] 견적 선택 안내\n\n#{업체}님, 손님이 #{업체}님의 견적을 골랐어요.\n\n■ 요청: #{요약}\n■ 견적 금액: #{금액}원\n■ 손님: #{이름}\n■ 연락처: #{연락처}\n\n손님께 먼저 연락해 주세요.",
    sms: "[유어팀 출력소] 손님이 견적(#{금액}원)을 골랐어요. #{이름} #{연락처} — 먼저 연락해 주세요. (#{요약})" },
};
const venPaid = (a, now = Date.now()) => { // 이용료를 낸 기간인가 (해지해도 다음 결제일 전날까지)
  const s = a && a.vsub, t = tgToday(now); if (!s) return false;
  if (s.status === "active" || s.status === "past_due") return !!(s.next && t < tgAddDays(s.next, TG.GRACE_DAYS));
  return s.status === "canceled" && !!s.until && t < s.until;
};
const venOn = (a, now = Date.now()) => !!(a && a.ven && a.ven.status !== "off" && venPaid(a, now));
const venPhone = (s) => String(s || "").replace(/\D/g, "");
// 받을 소재 (출력소가 고름, 비우면 전부) — 요청 글에서 소재를 읽어 맞는 출력소에만 보낸다. 소재를 못 읽은 요청은 모두에게
const VEN_KINDS = { fdm: "FDM 플라스틱 (PLA · PETG · ABS 등)", resin: "레진 (SLA · DLP)", nylon: "나일론 · TPU (SLS · MJF)", metal: "금속", color: "풀컬러" };
const RFQ_KIND = [["metal", /금속|스테인리스|티타늄|알루미늄|공구강|SLM|metal/i], ["nylon", /나일론|PA ?1[12]|TPU|SLS|MJF|nylon/i], ["color", /풀컬러|full ?colou?r/i], ["resin", /레진|SLA|DLP|resin/i], ["fdm", /PLA|PETG|ABS|ASA|FDM|\bPC\b|\bPP\b|플라스틱/i]];
const rfqKinds = (items, msg) => { const t = items.map((x) => x.item).join(" ") + " " + (msg || ""); return RFQ_KIND.filter(([, re]) => re.test(t)).map(([k]) => k); };
const venWants = (a, kinds) => { const w = (a.ven && a.ven.kinds) || []; return !w.length || !(kinds || []).length || kinds.some((k) => w.includes(k)); };
const venStar = (v) => (v && v.rv && v.rv.n ? { avg: Math.round((v.rv.sum / v.rv.n) * 10) / 10, n: v.rv.n } : null);
async function venSave(env, a) {
  const kv = tgKV(env); await tgSave(env, a);
  const s = a.vsub;
  if (s && (s.status === "active" || s.status === "past_due") && s.key) await kv.put("vsub:" + a.id, "", { metadata: { d: s.status === "past_due" ? s.retryOn : s.next } });
  else await kv.delete("vsub:" + a.id);
  if (a.ven) await kv.put("ven:" + a.id, "", { metadata: { n: String(a.ven.name || "").slice(0, 40) } });
}
async function venAll(env) { // 입점 신청한 계정 모두 (출력소 수는 많지 않다)
  const kv = tgKV(env), ids = []; if (!kv) return [];
  let cursor; do { const pg = await kv.list({ prefix: "ven:", cursor }); for (const k of pg.keys) ids.push(k.name.slice(4)); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && ids.length < 2000);
  const out = [];
  for (let i = 0; i < ids.length; i += 20) out.push(...(await Promise.all(ids.slice(i, i + 20).map((id) => tgLoad(env, id)))).filter((a) => a && a.ven));
  return out;
}
// 알림 — 알림톡(코드가 있고 SENS 알림톡 열쇠가 있을 때) → 안 되면 문자. 출력소 여러 곳은 한 번에(SENS 는 100명씩)
async function venSend(env, kind, list) { // list = [{to, v}] → { kakao, sms, fail }
  const T = VEN_TPL[kind], kv = store(env), out = { kakao: 0, sms: 0, fail: 0 };
  const codes = (kv && (await kv.get("ven:kakao", "json").catch(() => null))) || {};
  const rows = list.map((x) => ({ ...x, to: venPhone(x.to) })).filter((x) => /^01\d{8,9}$/.test(x.to));
  let rest = rows;
  if (codes[kind] && sensKakaoOn(env)) {
    rest = [];
    for (let i = 0; i < rows.length; i += 100) {
      const part = rows.slice(i, i + 100);
      const msgs = part.map((x) => { const btn = T.btn.map((s) => tplFill(s, x.v)); return { countryCode: "82", to: x.to, content: tplFill(T.body, x.v), buttons: [{ type: "WL", name: btn[0], linkMobile: btn[1], linkPc: btn[1] }], useSmsFailover: false }; });
      const r = await sensCall(env, `/alimtalk/v2/services/${sv(env, "SENS_KAKAO_ID")}/messages`, { plusFriendId: sv(env, "SENS_KAKAO_CH"), templateCode: codes[kind], messages: msgs }).catch(() => ({ ok: false, j: {} }));
      const st = (r.j && r.j.messages) || [];
      part.forEach((x, k) => { const m = st[k]; if (r.ok && (!m || !m.requestStatusCode || m.requestStatusCode === "A000")) out.kakao++; else rest.push(x); });
    }
  }
  for (const x of rest) { if (custSmsOn(env) && (await smsSend(env, [x.to], tplFill(T.sms, x.v), T.title).catch(() => false))) out.sms++; else out.fail++; }
  return out;
}
const venDue = (ms) => { const d = new Date(ms + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
const rfqSum = (R) => ((R.items || []).map((x) => x.item + (x.qty ? ` ${x.qty}개` : "")).join(", ") || "3D 출력").slice(0, 60);

// ── 견적 요청 열기: 리드(문의)의 모델 파일 · 요청 내용으로 rfq 를 만들고 이용 중인 출력소에 알린다 ──
// items = [{item, qty}] — 손님 연락처는 넣지 않는다(고른 뒤에만). L.rfq 에 번호 · 열쇠를 남긴다(저장은 부르는 쪽이).
async function rfqOpen(env, kv, leadId, L, items, msg) {
  if (L.rfq && L.rfq.id) return null;
  const now = Date.now(), R = { id: rid(12), tk: rid(16), lead: leadId, at: now, due: now + VEN.DUE_H * 3600e3,
    items: items.slice(0, 10).map((x) => ({ item: String(x.item || "").slice(0, 120), qty: Math.max(0, Math.round(+x.qty || 0)) })), msg: String(msg || "").slice(0, 1000),
    files: [...(L.file ? [{ n: 1, name: L.file.name, size: L.file.size }] : []), ...(L.files || []).filter((x) => !x.ask).map((x) => ({ n: x.n, name: x.name, size: x.size }))].slice(0, 10), bids: {} };
  R.kinds = rfqKinds(R.items, R.msg);
  await kv.put("rfq:" + R.id, JSON.stringify(R), { expirationTtl: 60 * 86400, metadata: { at: now } });
  L.rfq = { id: R.id, tk: R.tk, at: now, n: 0 };
  const vs = (await venAll(env)).filter((a) => venOn(a, now) && venWants(a, R.kinds));
  const sent = vs.length ? await venSend(env, "new", vs.map((a) => ({ to: a.ven.phone, v: { 업체: a.ven.name, 요약: rfqSum(R), 마감: venDue(R.due) } }))) : { kakao: 0, sms: 0, fail: 0 };
  L.rfq.sent = vs.length;
  R.sent = { at: now, n: vs.length, ...sent }; await kv.put("rfq:" + R.id, JSON.stringify(R), { expirationTtl: 60 * 86400, metadata: { at: now } });
  return R;
}
async function rfqLeadSync(kv, R) { // 문의함에서 견적 수 · 최저가 · 고른 곳이 보이게
  const L = await kv.get("lead:" + R.lead, "json"); if (!L) return;
  const bs = Object.values(R.bids || {});
  L.rfq = { ...(L.rfq || { id: R.id, tk: R.tk }), n: bs.length, min: bs.length ? Math.min(...bs.map((b) => b.price)) : 0, pick: R.pick ? { name: R.bids[R.pick] && R.bids[R.pick].name, price: R.bids[R.pick] && R.bids[R.pick].price, at: R.pickAt } : undefined };
  await kv.put("lead:" + R.lead, JSON.stringify(L), { expirationTtl: LEAD_TTL });
}

// ── 매달 이용료 한 건 (3D 도구 tgRenewOne 과 같은 방식) ──
async function venRenewOne(env, a, now) {
  const s = a.vsub, today = tgToday(now), tries = s.tries || 0, due = s.next;
  const orderId = `${VEN.PREFIX}${a.uid}-m${due.replace(/-/g, "")}-${tries + 1}`;
  const key = await tgOpen(env, s.key).catch(() => "");
  const r = key ? await tgCharge(env, a, key, orderId, `${tgMD(due)}~${tgMD(tgAddDays(tgNextMonth(due, s.day), -1))}`, VEN.PRICE, VEN.ITEM) : { ok: false, code: "NO_CARD" };
  if (r.unknown) return "unknown";
  tgLog(s, { o: orderId, a: VEN.PRICE, d: today, ok: r.ok, r: r.receipt || "", e: r.ok ? "" : tgWhy(r) });
  if (r.ok) { Object.assign(s, { status: "active", next: tgNextMonth(due, s.day), tries: 0, retryOn: "", lastError: "" }); await venSave(env, a); return "charged"; }
  s.tries = tries + 1; s.lastError = tgWhy(r);
  if (s.tries >= TG.MAX_TRIES) { Object.assign(s, { status: "expired", key: "", retryOn: "", endedAt: today }); await venSave(env, a); await ownerLater(env, `출력소 입점 이용료 3번 실패로 끝남 · ${a.ven.name}`, "subs/ven").catch(() => {}); return "expired"; }
  Object.assign(s, { status: "past_due", retryOn: tgAddDays(today, TG.RETRY_DAYS) }); await venSave(env, a); return "failed";
}
async function venRenewAll(env, now) {
  const kv = tgKV(env), today = tgToday(now), out = { charged: 0, failed: 0, expired: 0, unknown: 0 };
  let cursor;
  do {
    const pg = await kv.list({ prefix: "vsub:", cursor });
    for (const k of pg.keys) {
      if (!(k.metadata && k.metadata.d && k.metadata.d <= today)) continue;
      const a = await tgLoad(env, k.name.slice(5)), s = a && a.vsub;
      if (!s || !s.key) continue;
      if (a.ven && a.ven.status === "off") { // 멈춘 출력소는 결제하지 않고 날짜만 민다(다시 켜면 그다음 결제일부터)
        if (!s.next || (s.status !== "active" && s.status !== "past_due")) continue;
        while (s.next <= today) s.next = tgNextMonth(s.next, s.day);
        Object.assign(s, { status: "active", tries: 0, retryOn: "", lastError: "" }); await venSave(env, a); out.paused = (out.paused || 0) + 1; continue;
      }
      const due = s.status === "active" ? s.next <= today : s.status === "past_due" && s.retryOn && s.retryOn <= today;
      if (!due) { await venSave(env, a); continue; }
      out[await venRenewOne(env, a, now).catch(() => "unknown")]++;
    }
    cursor = pg.list_complete ? null : pg.cursor;
  } while (cursor);
  return out;
}
function venMe(a, now) {
  const s = a && a.vsub;
  return { ven: a && a.ven ? { ...a.ven } : null, on: venOn(a, now), paid: venPaid(a, now),
    vsub: s ? { status: venPaid(a, now) ? s.status : s.status === "canceled" ? "ended" : s.status === "active" || s.status === "past_due" ? "expired" : s.status, card: s.card || "", next: s.next || "", until: s.until || "", started: s.started || "",
      lastError: s.lastError || "", retryOn: s.retryOn || "", pays: (s.pays || []).slice(0, 12).map((p) => ({ d: p.d, a: p.a, ok: p.ok, r: p.r })) } : null, err: (a && a.venError) || "" };
}

// ── 출력소 주소 /api/ven/* ──
async function venGate(req, env, url) {
  const p = url.pathname, cfg = tgCfg(env), now = Date.now(), kv = store(env);
  if (url.hostname === "www.ur-team.com" && req.method === "GET") return Response.redirect("https://ur-team.com" + p + url.search, 302);
  const post = req.method === "POST";
  if (post && !tgSameOrigin(req, url)) return tgJ({ error: "origin" }, 403);
  try {
    const a = cfg.kv ? await tgLoad(env, await tgSession(req, env)) : null;
    if (p === "/api/ven/me") return tgJ({ kinds: VEN_KINDS, star: a && a.ven ? venStar(a.ven) : null, price: VEN.PRICE, login: { google: cfg.google, kakao: cfg.kakao }, billing: cfg.billing, ready: cfg.secret && cfg.kv,
      user: a ? { provider: a.id[0] === "g" ? "google" : "kakao", email: a.email || "", name: a.name || "" } : null, ...venMe(a, now) });
    if (p === "/api/ven/fail") { const c = url.searchParams.get("code") || ""; return tgGo(VEN_PAGE + "?msg=" + (/CANCEL/.test(c) ? "canceled" : "cardfail") + "#app"); }
    if (!a) return p === "/api/ven/success" ? tgGo(VEN_PAGE + "?msg=login#app") : tgJ({ error: "login", message: "먼저 로그인해 주세요." }, 401);

    if (p === "/api/ven/apply") { // 입점 신청서 (처음 · 고치기)
      if (!post) return tgJ({ error: "method" }, 405);
      const b = await req.json().catch(() => ({})), S = (k, n) => String(b[k] || "").trim().slice(0, n);
      const v = { name: S("name", 40), ceo: S("ceo", 30), biz: S("biz", 20).replace(/[^0-9-]/g, ""), phone: venPhone(b.phone).slice(0, 11), email: S("email", 80), region: S("region", 40),
        equip: S("equip", 300), mats: S("mats", 200), intro: S("intro", 600), web: S("web", 120), kinds: (Array.isArray(b.kinds) ? b.kinds : []).filter((k) => VEN_KINDS[k]).slice(0, 5) };
      if (v.name.length < 2) return tgJ({ error: "name", message: "출력소(상호) 이름을 적어 주세요." }, 400);
      if (!/^01\d{8,9}$/.test(v.phone)) return tgJ({ error: "phone", message: "알림을 받을 휴대폰 번호를 적어 주세요." }, 400);
      if (!v.region || !v.equip) return tgJ({ error: "equip", message: "지역과 갖춘 장비를 적어 주세요." }, 400);
      if (b.agree !== true && !a.ven) return tgJ({ error: "agree", message: "입점 약관에 동의해 주세요." }, 400);
      if (v.web && !/^https?:\/\//.test(v.web)) v.web = "https://" + v.web;
      const first = !a.ven;
      a.ven = { ...(a.ven || {}), ...v, status: (a.ven && a.ven.status) || "new", at: (a.ven && a.ven.at) || now, upd: now };
      await venSave(env, a);
      if (first) await ownerAlert(env, `💬 출력소 입점 신청 · ${v.name} (${v.region}) · 장비 ${v.equip.slice(0, 60)} — 결제하면 바로 견적 요청을 받기 시작해요. 관리자 > 3D 도구 > 출력소 입점에서 멈출 수 있어요`, "subs/ven").catch(() => {});
      return tgJ({ ok: true, ...venMe(a, now) });
    }
    if (p === "/api/ven/start") { // 카드 등록 (토스 빌링) 준비
      if (!post) return tgJ({ error: "method" }, 405);
      if (!cfg.billing) return tgJ({ error: "off", message: "결제 준비 중입니다." }, 503);
      if (!a.ven) return tgJ({ error: "apply", message: "먼저 입점 신청서를 써 주세요." }, 400);
      if (a.ven.status === "off") return tgJ({ error: "off", message: "이용이 멈춘 출력소입니다. 유어팀에 문의해 주세요." }, 403);
      if (a.vsub && (a.vsub.status === "active" || a.vsub.status === "past_due") && venPaid(a, now)) return tgJ({ already: true });
      return tgJ({ clientKey: String(env.TOSS_CLIENT_KEY).trim(), customerKey: a.ck, amount: VEN.PRICE, orderName: VEN.ITEM,
        successUrl: url.origin + "/api/ven/success", failUrl: url.origin + "/api/ven/fail", customerEmail: a.email || a.ven.email || "", customerName: a.ven.name || a.name || "" });
    }
    if (p === "/api/ven/success") { // 카드 등록 → 첫 달 결제 → 바로 이용 시작. 해지 후 남은 기간이 있으면 그 기간 뒤부터 결제
      if (!cfg.billing) return tgGo(VEN_PAGE + "?msg=off#app");
      const authKey = url.searchParams.get("authKey") || "";
      if (!a.ven || !authKey || url.searchParams.get("customerKey") !== a.ck) return tgGo(VEN_PAGE + "?msg=mismatch#app");
      if (a.vsub && (a.vsub.status === "active" || a.vsub.status === "past_due") && venPaid(a, now)) return tgGo(VEN_PAGE + "?msg=ok#app");
      const iss = await tgToss(env, "/v1/billing/authorizations/issue", { authKey, customerKey: a.ck });
      if (!iss.ok || !iss.data.billingKey) { a.venError = tgWhy(iss); await venSave(env, a); return tgGo(VEN_PAGE + "?msg=cardfail#app"); }
      const card = tgLabel(iss.data.cardCompany, (iss.data.card && iss.data.card.number) || iss.data.cardNumber), key = await tgSeal(env, String(iss.data.billingKey));
      const today = tgToday(now), pays = (a.vsub && a.vsub.pays) || [];
      if (a.vsub && a.vsub.status === "canceled" && a.vsub.until && a.vsub.until > today) { // 해지했지만 아직 이용 기간 → 그날부터 다시 매달
        a.vsub = { ...a.vsub, status: "active", key, card, day: +a.vsub.until.slice(8, 10), next: a.vsub.until, tries: 0, retryOn: "", lastError: "", until: "", canceledAt: "" };
        a.venError = ""; await venSave(env, a); return tgGo(VEN_PAGE + "?msg=ok#app");
      }
      const day = +today.slice(8, 10), next = tgNextMonth(today, day), seq = a.vseq || 1;
      const orderId = `${VEN.PREFIX}${a.uid}-s${seq}-${today.replace(/-/g, "")}`;
      const r = await tgCharge(env, a, String(iss.data.billingKey), orderId, `${tgMD(today)}~${tgMD(tgAddDays(next, -1))}`, VEN.PRICE, VEN.ITEM);
      if (r.unknown) return tgGo(VEN_PAGE + "?msg=unknown#app");
      a.vseq = seq + 1;
      if (!r.ok) { a.venError = tgWhy(r); await venSave(env, a); return tgGo(VEN_PAGE + "?msg=payfail#app"); }
      a.vsub = { price: VEN.PRICE, status: "active", key, card, day, started: today, next, tries: 0, retryOn: "", lastError: "", pays };
      tgLog(a.vsub, { o: orderId, a: VEN.PRICE, d: today, ok: true, r: r.receipt, e: "" });
      a.venError = ""; await venSave(env, a);
      await ownerAlert(env, `💳 출력소 입점 결제 ${won0(VEN.PRICE)}원 · ${a.ven.name} (${a.ven.region}) — 이제 견적 요청을 받아요`, "subs/ven").catch(() => {});
      return tgGo(VEN_PAGE + "?msg=ok#app");
    }
    if (p === "/api/ven/cancel") { // 해지: 다음 결제 없음, 다음 결제일 전날까지는 계속 받는다
      if (!post) return tgJ({ error: "method" }, 405);
      const s = a.vsub;
      if (s && (s.status === "active" || s.status === "past_due")) {
        Object.assign(s, { status: "canceled", key: "", canceledAt: tgToday(now), until: s.status === "active" ? s.next : tgToday(now), retryOn: "" });
        await venSave(env, a); await ownerLater(env, `출력소 입점 해지 · ${a.ven && a.ven.name}`, "subs/ven").catch(() => {});
      }
      return tgJ({ ok: true, ...venMe(a, now) });
    }
    if (!venOn(a, now)) return tgJ({ error: "paid", message: a.ven && a.ven.status === "off" ? "이용이 멈춘 출력소입니다. 유어팀에 문의해 주세요." : "입점 이용료를 결제하면 견적 요청을 볼 수 있어요." }, 403);

    if (p === "/api/ven/rfqs") { // 받은 견적 요청 (최근 14일 · 내가 고른 받은 건 손님 연락처까지)
      const keys = []; let cursor;
      do { const pg = await kv.list({ prefix: "rfq:", cursor }); for (const k of pg.keys) if (!k.metadata || now - (k.metadata.at || 0) < VEN.KEEP_D * 86400e3) keys.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && keys.length < 300);
      const rows = [];
      for (let i = 0; i < keys.length; i += 20) {
        for (const R of await Promise.all(keys.slice(i, i + 20).map((k) => kv.get(k, "json").catch(() => null)))) {
          if (!R || now - R.at > VEN.KEEP_D * 86400e3) continue;
          const mine = R.bids && R.bids[a.id], won = R.pick === a.id, bs = Object.values(R.bids || {});
          if (!mine && !won && !venWants(a, R.kinds)) continue;
          let cust = null;
          if (won) { const L = await kv.get("lead:" + R.lead, "json").catch(() => null); cust = L ? { name: L.name || "", phone: L.phone || "", email: L.email || "" } : null; }
          rows.push({ id: R.id, at: R.at, due: R.due, open: now < R.due && !R.pick, items: R.items, msg: R.msg, files: R.files, nb: bs.length, picked: !!R.pick, won, cust,
            mine: mine ? { price: mine.price, days: mine.days, memo: mine.memo, at: mine.at } : null });
        }
      }
      rows.sort((x, y) => y.at - x.at);
      return tgJ({ rows: rows.slice(0, 60) });
    }
    if (p === "/api/ven/file") { // 모델 파일 내려받기 (이용 중인 출력소만, 마감 뒤에는 고른 곳만)
      const R = await kv.get("rfq:" + String(url.searchParams.get("r") || "").replace(/[^A-Za-z0-9]/g, ""), "json"), n = Math.round(+url.searchParams.get("n") || 1);
      if (!R || !(R.files || []).some((x) => x.n === n) || (!(now < R.due && !R.pick) && R.pick !== a.id && !(R.bids && R.bids[a.id]))) return new Response("", { status: 404 });
      const f = await vfGet(env, kv, "leadfile:" + R.lead + (n > 1 ? "-" + n : "")); if (!f) return new Response("", { status: 404 });
      const name = (f.metadata && f.metadata.name) || "model";
      return new Response(f.body, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }
    if (p === "/api/ven/bid") { // 견적 넣기 · 고치기 (마감 전 · 손님이 고르기 전)
      if (!post) return tgJ({ error: "method" }, 405);
      const b = await req.json().catch(() => ({})), id = String(b.r || "").replace(/[^A-Za-z0-9]/g, "");
      const R = id && (await kv.get("rfq:" + id, "json"));
      if (!R) return tgJ({ error: "nf", message: "견적 요청을 찾지 못했어요." }, 404);
      if (R.pick || now >= R.due) return tgJ({ error: "closed", message: "마감된 요청이에요." }, 409);
      const price = Math.round(+b.price), days = Math.round(+b.days), memo = String(b.memo || "").trim().slice(0, 500);
      if (!(price >= 1000 && price <= 5e7)) return tgJ({ error: "price", message: "금액은 1,000원 ~ 5,000만 원 사이로 넣어 주세요 (부가세 포함)." }, 400);
      if (!(days >= 1 && days <= 90)) return tgJ({ error: "days", message: "제작 기간은 1~90일로 넣어 주세요." }, 400);
      if (/01\d[\s-]?\d{3,4}[\s-]?\d{4}|@|https?:|kakao|카톡|오픈채팅/i.test(memo)) return tgJ({ error: "memo", message: "메모에는 연락처 · 주소를 적을 수 없어요. 손님이 고르면 연락처가 전달돼요." }, 400);
      const first = !(R.bids && R.bids[a.id]);
      R.bids = { ...(R.bids || {}), [a.id]: { at: now, price, days, memo, name: a.ven.name, region: a.ven.region, equip: a.ven.equip, mats: a.ven.mats || "", intro: a.ven.intro || "", web: a.ven.web || "" } };
      const bs = Object.values(R.bids), min = Math.min(...bs.map((x) => x.price));
      let told = "";
      if (first && (!R.cn || now - R.cn > VEN.NOTE_H * 3600e3)) { // 손님 알림: 처음 견적 · 그 뒤로는 6시간에 한 번
        const L = await kv.get("lead:" + R.lead, "json").catch(() => null);
        if (L && L.phone) { const r = await venSend(env, "bid", [{ to: L.phone, v: { 이름: L.name || "고객", 건수: bs.length, 최저: won0(min), 코드: R.id + "-" + R.tk } }]); told = r.kakao ? "kakao" : r.sms ? "sms" : ""; if (told) R.cn = now; }
      }
      await kv.put("rfq:" + R.id, JSON.stringify(R), { expirationTtl: 60 * 86400, metadata: { at: R.at } });
      await rfqLeadSync(kv, R).catch(() => {});
      return tgJ({ ok: true, told });
    }
    return tgJ({ error: "not found" }, 404);
  } catch (e) {
    return tgJ({ error: "server", message: "잠시 뒤 다시 시도해 주세요." }, 500);
  }
}

// ── 맡긴 곳 화면 /w/<문의>-<열쇠> : 작업 요청서 (손님 이름 · 연락처 · 금액은 나가지 않는다) ──
async function workPublic(req, env, url) {
  const kv = store(env), m = url.pathname.match(/^\/w\/([\w-]{6,40})-([A-Za-z0-9]{23})(?:\/(did)|\/f\/(\d{1,3}))?\/?$/), HD = { "x-robots-tag": "noindex, nofollow", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
  const NF = () => new Response("요청서를 찾지 못했습니다. 보내 드린 링크를 다시 확인해 주세요.", { status: 404, headers: { ...HD, "content-type": "text/plain; charset=utf-8" } });
  if (!kv || !m) return NF(); const id = m[1], L = await kv.get("lead:" + id, "json"), s = L && L.sub;
  if (!s || !s.key || !same(s.key, m[2]) || L.status === "lost") return NF();
  const base = `/w/${id}-${s.key}`, ka = /KAKAOTALK/i.test(req.headers.get("user-agent") || ""), /* 카톡 안 화면은 파일을 못 받는 일이 있어 휴대폰 브라우저로 연다 */ over = s.st === "got" || ["shipped", "done"].includes(L.status), files = over ? [] : (s.fl || []).map((n) => [n, leadFileOf(L, n)]).filter(([, f]) => f);
  if (m[4]) { const n = +m[4]; if (!files.some(([k]) => k === n)) return NF(); const f = await vfGet(env, kv, "leadfile:" + id + (n > 1 ? "-" + n : "")); if (!f) return NF();
    if (url.searchParams.get("show") === "1") { const buf = f.value || (await new Response(f.body).arrayBuffer()), v = fileView(buf, ""); if (v && v.type.startsWith("image/")) return new Response(v.body, { headers: { ...HD, "content-type": v.type, "content-security-policy": "default-src 'none'; sandbox" } }); return new Response(buf, { headers: { ...HD, "content-type": "application/octet-stream", "content-disposition": "attachment" } }); }
    return new Response(f.body, { headers: { ...HD, "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8\'\'${encodeURIComponent((leadFileOf(L, n) || {}).name || "file")}` } }); }
  if (m[3]) { const back = (q) => new Response(null, { status: 303, headers: { ...HD, location: base + q } });
    if (req.method !== "POST" || over) return back(""); if (shopBusy(req, 20)) return back("?e=1");
    const f = await req.formData().catch(() => null), go = String((f && f.get("go")) || ""), say = String((f && f.get("say")) || "").replace(/[<>]/g, " ").trim().slice(0, 500), now = Date.now(), who = `${s.v} · ${L.no || ""}`; if (!["ack", "fin", "un", "say"].includes(go) || (go === "say" && !say)) return back("?e=2");
    if (go === "ack") s.ack = s.ack || now; if (go === "fin") { s.fin = now; s.ack = s.ack || now; } if (go === "un") delete s.fin; if (say) s.say = [...(s.say || []), { at: now, t: say }].slice(-20);
    L.updatedAt = now; await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL });
    if (go === "fin") await ownerAlert(env, `📋 다 만들었대요 · ${who}${say ? " · " + say.slice(0, 120) : ""}`, "p3b").catch(() => {}); else if (say) await ownerAlert(env, `💬 맡긴 곳에서 온 말 · ${who} · ${say.slice(0, 160)}`, "p3b").catch(() => {}); else if (go === "ack") await ownerLater(env, `작업을 맡았대요 · ${who}`, "p3b").catch(() => {});
    return back("?ok=" + go); }
  const ok = { ack: "맡으신 것으로 적었습니다. 고맙습니다.", fin: "다 만드신 것으로 적었습니다. 유어팀이 곧 연락드리겠습니다.", un: "되돌렸습니다.", say: "보냈습니다." }[url.searchParams.get("ok")] || "", e = url.searchParams.get("e") ? "보내지 못했습니다. 잠시 뒤 다시 눌러 주세요." : "", sz = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round((n || 0) / 1024)) + "KB"), due = s.due ? `${+s.due.slice(5, 7)}월 ${+s.due.slice(8)}일` : "";
  const pic = ([, f]) => /\.(jpe?g|png|gif|webp)$/i.test(f.name) && (f.size || 0) < 12e6;
  const btn = (go, t, c) => `<form method="post" action="${base}/did"><input type="hidden" name="go" value="${go}"><button class="${c}">${t}</button></form>`;
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>작업 요청서 | ${ORG.name}</title><meta property="og:title" content="작업 요청서"><meta property="og:description" content="유어팀에서 보낸 3D프린팅 제작 요청입니다. 눌러서 내용과 파일을 확인해 주세요."><link rel="stylesheet" href="/assets/fonts/pretendard/pretendard.css"><style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f9;color:#161c2a;font:16px/1.65 Pretendard,system-ui,sans-serif;word-break:keep-all}main{max-width:560px;margin:0 auto;padding:28px 20px 56px}img{display:block}h1{margin:26px 0 4px;font-size:24px;line-height:1.35;letter-spacing:-.02em}h2{margin:26px 0 8px;font-size:15px}.no{margin:0;color:#5b6472;font-size:14px}.due{margin:14px 0 0;font-weight:600}.box{margin-top:18px;padding:18px;border-radius:12px;background:#fff;white-space:pre-wrap;overflow-wrap:anywhere}ul{margin:0;padding:0;list-style:none}.f a{display:flex;justify-content:space-between;gap:14px;padding:13px 16px;margin-bottom:6px;border-radius:10px;background:#fff;color:#1747e6;text-decoration:none;font-weight:600;overflow-wrap:anywhere}.pic{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-bottom:6px}.pic a{display:block;aspect-ratio:4/3;border-radius:10px;overflow:hidden;background:#fff}.pic img{width:100%;height:100%;object-fit:contain}.f small{flex:none;color:#5b6472;font-weight:400}button{width:100%;min-height:52px;border:1px solid #cbd2dc;border-radius:10px;background:#fff;color:#161c2a;font:600 16px Pretendard,sans-serif;cursor:pointer}button.p{border-color:#1747e6;background:#1747e6;color:#fff}form{margin:10px 0 0}textarea{width:100%;min-height:84px;padding:12px;border:1px solid #cbd2dc;border-radius:10px;font:16px/1.6 Pretendard,sans-serif;margin-bottom:8px}.msg{margin:18px 0 0;padding:12px 16px;border-radius:10px;background:#e6f4ea;color:#17603a;font-weight:600}.msg.no2{background:#fdeceb;color:#a32020}.say li{padding:8px 0;border-bottom:1px solid #e1e6ed;font-size:15px}.say small{color:#5b6472}.help{margin-top:30px;color:#5b6472;font-size:14px}.help a{color:#1747e6}
</style></head><body><main><img src="/assets/img/urteam_black.webp" alt="유어팀" width="106" height="20"><h1>${over ? "끝난 작업입니다" : s.fin ? "다 만드신 작업입니다" : "작업 요청서"}</h1><p class="no">${h(s.v)}, 요청 번호 ${h(L.no || id.slice(0, 8))}</p>${ok || e ? `<p class="msg${e ? " no2" : ""}" role="status">${ok || e}</p>` : ""}
${due && !over ? `<p class="due">${due}까지 받고 싶습니다</p>` : ""}<div class="box">${h(s.req || "자세한 내용은 따로 말씀드리겠습니다.")}</div>
${files.length ? `<h2>파일 ${files.length}개</h2>${files.some(pic) ? `<div class="pic">${files.filter(pic).map(([n, f]) => `<a href="${base}/f/${n}?show=1"><img src="${base}/f/${n}?show=1" alt="${h(f.name)}" loading="lazy"></a>`).join("")}</div>` : ""}<ul class="f">${files.map(([n, f]) => `<li><a ${ka ? `href="kakaotalk://web/openExternal?url=${encodeURIComponent(url.origin + base + "/f/" + n)}"` : `href="${base}/f/${n}" download`}>${h(f.name)}<small>${f.at ? new Date(f.at + 9 * 3600e3).toISOString().slice(5, 10).replace("-", "/") + ", " : ""}${sz(f.size)}</small></a></li>`).join("")}</ul>` : ""}
${over ? "" : s.fin ? btn("un", "아직 덜 만들었어요 (되돌리기)", "") : `${s.ack ? "" : btn("ack", "제가 맡겠습니다", "p")}${btn("fin", "다 만들었습니다", s.ack ? "p" : "")}`}
${over ? "" : `<h2>유어팀에 전할 말</h2>${(s.say || []).length ? `<ul class="say">${s.say.map((x) => `<li>${h(x.t)} <small>${new Date(x.at + 9 * 3600e3).toISOString().slice(5, 10).replace("-", "/")}</small></li>`).join("")}</ul>` : ""}<form method="post" action="${base}/did"><input type="hidden" name="go" value="say"><textarea name="say" maxlength="500" required aria-label="유어팀에 전할 말" placeholder="예: 비용은 8만 원, 금요일까지 됩니다. 색은 어떤 것으로 할까요?"></textarea><button>보내기</button></form>`}
<p class="help">바로 통화하려면 <a href="tel:${ORG.phone.replace(/[^0-9]/g, "")}">${ORG.phone}</a></p></main></body></html>`, { headers: { ...HD, "content-type": "text/html; charset=utf-8" } });
}

// ── 손님 화면 /rfq/<번호>-<열쇠> : 출력소 견적 비교 · 한 곳 고르기 ──
async function rfqPublic(req, env, url) {
  const kv = store(env), m = url.pathname.match(/^\/rfq\/([A-Za-z0-9]{12})-([A-Za-z0-9]{16})(\/pick|\/review)?\/?$/);
  const NF = () => new Response("견적 요청을 찾지 못했습니다.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" } });
  if (!kv || !m) return NF();
  const R = await kv.get("rfq:" + m[1], "json"); if (!R || !same(R.tk, m[2])) return NF();
  const base = `/rfq/${R.id}-${R.tk}`, now = Date.now();
  if (m[3] === "/review") { // 고른 출력소 별점 · 후기 (한 번만)
    if (req.method !== "POST" || !R.pick || R.rv) return new Response(null, { status: 303, headers: { location: base } });
    const f = await req.formData().catch(() => null), star = Math.round(+((f && f.get("star")) || 0)), text = String((f && f.get("text")) || "").trim().slice(0, 500);
    if (!(star >= 1 && star <= 5)) return new Response(null, { status: 303, headers: { location: base + "?rverr=1#rv" } });
    R.rv = { at: now, star, text }; await kv.put("rfq:" + R.id, JSON.stringify(R), { expirationTtl: 60 * 86400, metadata: { at: R.at } });
    const V = await tgLoad(env, R.pick);
    if (V && V.ven) { V.ven.rv = { n: ((V.ven.rv && V.ven.rv.n) || 0) + 1, sum: ((V.ven.rv && V.ven.rv.sum) || 0) + star }; V.ven.rvs = [{ at: now, star, text: text.slice(0, 200) }, ...(V.ven.rvs || [])].slice(0, 5); await venSave(env, V); }
    await ownerLater(env, `출력소 후기 ${"★".repeat(star)} · ${(R.bids[R.pick] || {}).name || ""}${text ? " · " + text.slice(0, 100) : ""}`, "inbox/" + (R.lead || "")).catch(() => {});
    return new Response(null, { status: 303, headers: { location: base + "?rv=1#rv" } });
  }
  if (m[3]) {
    if (req.method !== "POST") return new Response(null, { status: 303, headers: { location: base } });
    const f = await req.formData().catch(() => null), vid = String((f && f.get("v")) || "");
    if (R.pick) return new Response(null, { status: 303, headers: { location: base } });
    if (!R.bids || !R.bids[vid]) return new Response(null, { status: 303, headers: { location: base + "?err=1" } });
    R.pick = vid; R.pickAt = now; await kv.put("rfq:" + R.id, JSON.stringify(R), { expirationTtl: 60 * 86400, metadata: { at: R.at } });
    await rfqLeadSync(kv, R).catch(() => {});
    const L = await kv.get("lead:" + R.lead, "json").catch(() => null), V = await tgLoad(env, vid), B = R.bids[vid];
    if (V && V.ven) await venSend(env, "pick", [{ to: V.ven.phone, v: { 업체: V.ven.name, 요약: rfqSum(R), 금액: won0(B.price), 이름: (L && L.name) || "고객", 연락처: (L && L.phone) || "" } }]).catch(() => {});
    await ownerAlert(env, `💬 출력소 견적 선택 · ${(L && L.name) || ""} → ${B.name} ${won0(B.price)}원 (${rfqSum(R)})`, "inbox/" + (R.lead || "")).catch(() => {});
    return new Response(null, { status: 303, headers: { location: base + "?ok=1" } });
  }
  const bids = Object.entries(R.bids || {}).map(([vid, b]) => ({ vid, ...b })).sort((x, y) => x.price - y.price || x.days - y.days);
  const VS = Object.fromEntries(await Promise.all(bids.map(async (b) => [b.vid, await tgLoad(env, b.vid).catch(() => null)])));
  const starOf = (vid) => { const s = VS[vid] && venStar(VS[vid].ven); return s ? `<span class="st">★ ${s.avg} (후기 ${s.n})</span>` : `<span class="st n">후기 없음</span>`; };
  const rvsOf = (vid) => { const r = ((VS[vid] && VS[vid].ven && VS[vid].ven.rvs) || []).filter((x) => x.text).slice(0, 3); return r.length ? `<details><summary>손님 후기 보기</summary>${r.map((x) => `<p>${"★".repeat(x.star)} ${h(x.text)}</p>`).join("")}</details>` : ""; };
  const open = now < R.due && !R.pick, d = (ms) => venDue(ms);
  let picked = "";
  if (R.pick) {
    const V = await tgLoad(env, R.pick), B = R.bids[R.pick] || {};
    picked = `<div class="ok"><b>${h(B.name)} 견적을 고르셨어요 (${won0(B.price)}원 · ${B.days}일)</b><p>출력소에 손님 이름 · 연락처를 보냈어요. 곧 연락이 갑니다. 먼저 연락하시려면:</p>
<p>${V && V.ven ? `전화 <a href="tel:${h(V.ven.phone)}">${h(V.ven.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3"))}</a>${V.ven.email ? ` · 이메일 ${h(V.ven.email)}` : ""}${V.ven.web ? ` · <a href="${h(V.ven.web)}" target="_blank" rel="noopener nofollow">홈페이지</a>` : ""}` : "출력소 정보를 불러오지 못했어요. 유어팀에 문의해 주세요."}</p></div>`;
  }
  const list = bids.length ? bids.map((b, i) => `<li class="b${R.pick === b.vid ? " me" : ""}"><div class="t"><b>${h(b.name)}</b><span>${h(b.region || "")}</span>${starOf(b.vid)}${i === 0 && bids.length > 1 ? '<em>가장 낮은 금액</em>' : ""}</div>
<p class="pr">${won0(b.price)}원 <small>부가세 포함 · 제작 ${b.days}일</small></p>${b.memo ? `<p class="mm">${h(b.memo)}</p>` : ""}<p class="eq">장비: ${h(b.equip || "-")}${b.mats ? ` · 소재: ${h(b.mats)}` : ""}</p>${b.intro ? `<details><summary>출력소 소개</summary><p>${h(b.intro)}</p></details>` : ""}${rvsOf(b.vid)}
${open ? `<form method="post" action="${base}/pick" onsubmit="return confirm('${h(b.name).replace(/'/g, "")} 견적(${won0(b.price)}원)으로 진행할까요? 이 출력소에 이름 · 연락처가 전달됩니다.')"><input type="hidden" name="v" value="${h(b.vid)}"><button>이 출력소로 진행</button></form>` : ""}</li>`).join("")
    : `<li class="none">${open ? "아직 도착한 견적이 없어요. 출력소에서 견적을 넣으면 알림톡(또는 문자)으로 알려 드려요." : "도착한 견적이 없어요."}</li>`;
  const ourQ = await (async () => { const L = await kv.get("lead:" + R.lead, "json").catch(() => null); return L && L.qdoc ? `<p class="s">유어팀 견적서도 함께 비교해 보세요: <a href="/q/${h(L.qdoc)}">유어팀 견적서 보기</a></p>` : ""; })();
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>출력소 견적 비교 | ${ORG.name}</title>
<style>body{margin:0;background:#f4f5f7;color:#0f1216;font:15px/1.6 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}main{max-width:760px;margin:24px auto;background:#fff;border:1px solid #dfe3e8;padding:28px}
@media(max-width:640px){main{margin:0;border:0;padding:20px 16px}}h1{font-size:23px;margin:0 0 4px}.s{font-size:13px;color:#646b75}.req{margin:16px 0;padding:14px;background:#f4f5f7;font-size:14px}.req p{margin:4px 0}
ul{list-style:none;padding:0;margin:18px 0 0}.b{border:1px solid #dfe3e8;border-radius:6px;padding:16px;margin-bottom:12px}.b.me{border-color:#11683a;background:#f3faf6}.t{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.t span{color:#646b75;font-size:13px}
.t em{font-style:normal;font-size:12px;background:#1747e6;color:#fff;padding:1px 8px;border-radius:10px}.pr{font-size:22px;font-weight:700;margin:6px 0 0}.pr small{font-size:13px;font-weight:400;color:#646b75}.mm{margin:6px 0 0;white-space:pre-wrap}.eq{margin:6px 0 0;font-size:13px;color:#3d434b}
details{margin-top:6px;font-size:14px}button{margin-top:12px;width:100%;min-height:48px;border:0;border-radius:4px;background:#1747e6;color:#fff;font:inherit;font-weight:700;cursor:pointer}.none{padding:20px;text-align:center;color:#646b75;border:1px dashed #c9cfd8;border-radius:6px}
.ok{margin-top:16px;padding:16px;background:#eaf6ef;border-left:3px solid #11683a}.ok p{margin:6px 0 0}.warn{color:#a32020;font-weight:600}.note{margin-top:22px;font-size:13px;color:#646b75;border-top:1px solid #dfe3e8;padding-top:14px}.st{font-size:13px;color:#a35a00;font-weight:600}.st.n{color:#8a9099;font-weight:400}.rv{margin-top:16px;padding:16px;border:1px solid #dfe3e8;border-radius:6px}.rv .s{margin:2px 0 8px}.stars{display:flex;flex-wrap:wrap;gap:6px 14px;color:#a35a00}.rv textarea{width:100%;box-sizing:border-box;min-height:70px;margin-top:10px;padding:10px;border:1px solid #c9cfd8;border-radius:4px;font:inherit}</style></head>
<body><main><h1>출력소 견적 비교</h1><p class="s">요청 ${d(R.at)} · ${open ? `견적 마감 ${d(R.due)}` : R.pick ? "출력소를 골랐어요" : "견적 마감"} · 견적 ${bids.length}건</p>
${url.searchParams.get("err") ? '<p class="warn">고르지 못했어요. 다시 시도해 주세요.</p>' : ""}${picked}${R.pick ? (R.rv ? `<p class="ok" id="rv">후기를 남겨 주셔서 고맙습니다 (${"★".repeat(R.rv.star)}).</p>`
  : `<form class="rv" id="rv" method="post" action="${base}/review"><b>받아 보셨나요? 출력소 후기를 남겨 주세요</b><p class="s">다음 손님이 출력소를 고를 때 별점과 후기가 보입니다.</p>${url.searchParams.get("rverr") ? '<p class="warn">별점을 골라 주세요.</p>' : ""}
<div class="stars">${[5, 4, 3, 2, 1].map((n) => `<label><input type="radio" name="star" value="${n}"${n === 5 ? " required" : ""}> ${"★".repeat(n)}</label>`).join("")}</div><textarea name="text" maxlength="500" placeholder="품질 · 연락 · 기간은 어땠나요? (선택)" aria-label="후기"></textarea><button>후기 남기기</button></form>`) : ""}
<div class="req"><p><b>요청 내용</b></p>${(R.items || []).map((x) => `<p>${h(x.item)}${x.qty ? ` · ${x.qty}개` : ""}</p>`).join("")}${R.msg ? `<p>${h(R.msg)}</p>` : ""}<p class="s">모델 파일 ${(R.files || []).length}개 · 출력소에는 이름 · 연락처를 보내지 않았어요 (고른 곳에만 전달)</p></div>
<ul>${list}</ul>${ourQ}
<p class="note">유어팀에 입점한 출력소들이 손님 요청을 보고 직접 넣은 견적입니다. 유어팀은 손님과 출력소를 이어 드리기만 하며, 고르신 뒤의 계약 · 결제 · 제작 · 배송은 손님과 출력소가 직접 진행합니다(유어팀은 거래 당사자가 아닙니다).
금액은 출력소가 넣은 부가세 포함 금액이며, 파일 확인 뒤 달라질 수 있습니다. 문의: ${ORG.phone} · <a href="${ORG.kakao}" target="_blank" rel="noopener">카카오톡</a></p></main></body></html>`,
    { headers: { ...HTML_HEAD, "referrer-policy": "no-referrer" } });
}
// 매일: 마감까지 견적이 0건인 요청은 사장님께(유어팀이 직접 연락), 출력소를 고른 지 5~30일 된 손님에게 후기 부탁 문자 1번
async function rfqCare(env, now) {
  const kv = store(env), out = { zero: 0, ask: 0 }; if (!kv) return out;
  let cursor; const keys = [];
  do { const pg = await kv.list({ prefix: "rfq:", cursor }); for (const k of pg.keys) if (!k.metadata || now - (k.metadata.at || 0) < 40 * 86400e3) keys.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && keys.length < 500);
  for (const k of keys) {
    const R = await kv.get(k, "json").catch(() => null); if (!R) continue; let ch = false;
    if (now >= R.due && !Object.keys(R.bids || {}).length && !R.zeroAt) {
      const L = await kv.get("lead:" + R.lead, "json").catch(() => null);
      await ownerAlert(env, `💬 출력소 견적 0건으로 마감 · ${(L && L.name) || ""} ${(L && L.phone) || ""} · ${rfqSum(R)} — 유어팀이 직접 연락해 주세요 (관리자 > 문의함)`, "inbox/" + (R.lead || "")).catch(() => {});
      R.zeroAt = now; ch = true; out.zero++;
    }
    if (R.pick && !R.rv && !R.rvAsk && now - R.pickAt > 5 * 86400e3 && now - R.pickAt < 30 * 86400e3) {
      const L = await kv.get("lead:" + R.lead, "json").catch(() => null), B = (R.bids || {})[R.pick] || {};
      if (L && L.phone && (await shopSms(env, L.phone, `[유어팀] ${B.name || "출력소"}에서 잘 받으셨나요? 별점 · 짧은 후기를 남겨 주시면 다음 손님께 도움이 됩니다: ur-team.com/rfq/${R.id}-${R.tk}#rv`, "출력소 후기").catch(() => false))) out.ask++;
      R.rvAsk = now; ch = true;
    }
    if (ch) await kv.put(k, JSON.stringify(R), { expirationTtl: 60 * 86400, metadata: { at: R.at } });
  }
  return out;
}
// 관리자 '구독' 탭 '출력소 입점' 카드 (사장님만)
async function venAdmin(req, env) {
  const kv = store(env), now = Date.now();
  if (req.method === "PUT") {
    const b = await req.json().catch(() => ({}));
    if (b.tpl && typeof b.tpl === "object") { const o = {}; for (const k of Object.keys(VEN_TPL)) { const c = String(b.tpl[k] || "").trim().slice(0, 60); if (c) o[k] = c; } await kv.put("ven:kakao", JSON.stringify(o)); }
    if (b.id) { const a = await tgLoad(env, String(b.id)); if (!a || !a.ven) return J({ error: "nf" }); a.ven.status = b.off ? "off" : "ok"; await venSave(env, a); }
  }
  const vs = await venAll(env), mon = tgToday(now).slice(0, 7);
  const st = { req: 0, bids: 0, zero: 0, pick: 0, rv: 0, star: 0 }; { // 이번 달 견적 요청 현황
    let cursor; const keys = [];
    do { const pg = await kv.list({ prefix: "rfq:", cursor }); for (const k of pg.keys) if (k.metadata && tgToday(k.metadata.at || 0).slice(0, 7) === mon) keys.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && keys.length < 1000);
    for (let i = 0; i < keys.length; i += 20) for (const R of await Promise.all(keys.slice(i, i + 20).map((k) => kv.get(k, "json").catch(() => null)))) {
      if (!R) continue; const n = Object.keys(R.bids || {}).length; st.req++; st.bids += n; if (!n && now >= R.due) st.zero++; if (R.pick) st.pick++; if (R.rv) { st.rv++; st.star += R.rv.star; }
    }
  }
  let rev = 0; const rows = vs.map((a) => { const s = a.vsub || {}; for (const p of s.pays || []) if (p.ok && String(p.d).startsWith(mon)) rev += p.a;
    return { id: a.id, ...a.ven, star: venStar(a.ven), login: a.id[0] === "g" ? "구글" : "카카오", on: venOn(a, now), sub: s.status || "", next: s.next || "", until: s.until || "", pays: (s.pays || []).filter((p) => p.ok).length, err: s.lastError || "" }; });
  rows.sort((x, y) => (y.at || 0) - (x.at || 0));
  return J({ st, rows, active: rows.filter((r) => r.on).length, rev, price: VEN.PRICE, tpl: (await kv.get("ven:kakao", "json").catch(() => null)) || {}, kakao: sensKakaoOn(env), sms: custSmsOn(env),
    texts: Object.fromEntries(Object.entries(VEN_TPL).map(([k, t]) => [k, { body: t.body, btn: t.btn }])) });
}
// 관리자 '구독' 탭: 계정을 모두 읽어 구독 상태 · 이번 달 매출 · 결제 기록을 모은다 (관리자 로그인 뒤에만 불림)
async function tgAdminSubs(env) {
  const kv = tgKV(env), cfg = tgCfg(env);
  const base = { kv: !!kv, ready: { login: cfg.google || cfg.kakao, google: cfg.google, kakao: cfg.kakao, billing: cfg.billing, cron: !!env.CRON_KEY }, price: TG.PRICE, passPrice: TG.PASS };
  if (!kv) return J(base);
  const names = []; let cursor;
  do { const pg = await kv.list({ prefix: "acct:", cursor }); for (const k of pg.keys) names.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && names.length < 3000);
  const now = Date.now(), mon = tgToday(now).slice(0, 7), rows = [], pays = [];
  const cnt = { accounts: 0, active: 0, past_due: 0, pass: 0, canceled: 0, expired: 0, never: 0, google: 0, kakao: 0, newMonth: 0, cancelMonth: 0 };
  let revMonth = 0, revTotal = 0, failMonth = 0; const why = {};
  for (let i = 0; i < names.length; i += 20) {
    const got = await Promise.all(names.slice(i, i + 20).map((n) => kv.get(n, "json").catch(() => null)));
    for (const a of got) {
      if (!a || !a.id) continue;
      cnt.accounts++; cnt[a.id[0] === "g" ? "google" : "kakao"]++;
      const s = a.sub, st = tgAuto(a, now) ? s.status : tgPassOn(a, now) ? "pass" : !s && !a.pass ? "never" : s && s.status === "canceled" ? "canceled" : "expired";
      cnt[st]++;
      if (s && s.started && s.started.slice(0, 7) === mon) cnt.newMonth++;
      if (s && s.canceledAt && s.canceledAt.slice(0, 7) === mon) { cnt.cancelMonth++; const w = TG_WHY[s.cancelReason] ? s.cancelReason : "etc"; why[w] = (why[w] || 0) + 1; }
      for (const p of [...((s && s.pays) || []), ...((a.pass && a.pass.pays) || [])]) {
        if (p.ok) { revTotal += p.a || 0; if ((p.d || "").slice(0, 7) === mon) revMonth += p.a || 0; } else if ((p.d || "").slice(0, 7) === mon) failMonth++;
        pays.push({ d: p.d || "", a: p.a || 0, ok: !!p.ok, e: p.e || "", kind: String(p.o || "").startsWith(TG.PPREFIX) ? "pass" : "auto", who: a.email || a.name || a.uid || "" });
      }
      rows.push({ who: a.email || "", name: a.name || "", via: a.id[0] === "g" ? "구글" : "카카오", joined: a.created || "", uses: a.uses || 0, status: st,
        started: (s && s.started) || "", next: (s && s.next) || "", passUntil: (a.pass && a.pass.until) || "", canceledAt: (s && s.canceledAt) || "", card: (s && s.card) || "", why: s && s.cancelReason ? (TG_WHY[s.cancelReason] || "기타") + (s.cancelNote ? " · " + s.cancelNote : "") : "", paid: ((s && s.pays) || []).filter((p) => p.ok).length + ((a.pass && a.pass.pays) || []).filter((p) => p.ok).length, err: (s && s.lastError) || "" });
    }
  }
  const order = { active: 0, past_due: 1, pass: 2, canceled: 3, expired: 4, never: 5 };
  rows.sort((x, y) => order[x.status] - order[y.status] || String(y.started || y.joined).localeCompare(String(x.started || x.joined)));
  pays.sort((x, y) => y.d.localeCompare(x.d));
  const funnel = { gate: 0, gprint: 0 }, tk = store(env); // 안내 창이 뜬 수 · 거기서 출력 견적을 누른 수 (도구 통계와 같은 기록)
  if (tk) for (const ev of ["gate", "gprint"]) { let c; do { const pg = await tk.list({ prefix: `t:${mon}:${ev}|`, cursor: c }); for (const k of pg.keys) funnel[ev] += (k.metadata && k.metadata.n) || 0; c = pg.list_complete ? null : pg.cursor; } while (c); }
  return J({ ...base, month: mon, funnel, why: Object.entries(why).map(([k, n]) => ({ k, label: TG_WHY[k], n })).sort((x, y) => y.n - x.n), count: cnt, mrr: (cnt.active + cnt.past_due) * TG.PRICE, revMonth, revTotal, failMonth, rows: rows.slice(0, 500), pays: pays.slice(0, 100), capped: names.length >= 3000 });
}
// ── [tools-sub 끝] ═════════════════════════════════════════════════════════════

// ── 계약서 양식 (/forms/) ─────────────────────────────────────────────────────
// 구글 드라이브의 양식을 Apps Script 다리(ur-team-site/tools/forms-apps-script.gs)로 받아 와 누구나 내려받게 한다.
// 웹 앱 주소는 아래 FORMS_DEFAULT_URL(비어 있으면 꺼짐). Pages 변수 FORMS_URL 이 있으면 그쪽이 먼저다.
// 스크립트에 TOKEN 을 정해 두었으면 Pages 시크릿 FORMS_TOKEN 에 같은 값을 넣는다(없으면 열쇠 없이 부른다).
//   GET /api/forms           → { ready, updated, items: [{ name, files: [{ id, ext, size }] }] }  (6시간 보관)
//   GET /api/forms/dl?id=…   → 파일 그대로, 이름은 '양식이름.hwp' (목록에 있는 파일만, 7일 보관)
const FORMS_EXT = { hwp: "application/x-hwp", hwpx: "application/hwp+zip", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pdf: "application/pdf", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
const FORMS_DEFAULT_URL = "";
const formsUrl = (env) => String(env.FORMS_URL || FORMS_DEFAULT_URL || "");
const formsReady = (env) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(formsUrl(env));
async function formsCall(env, params) {
  const r = await fetch(formsUrl(env) + "?" + new URLSearchParams(env.FORMS_TOKEN ? { ...params, token: env.FORMS_TOKEN } : params), { redirect: "follow" });
  if (!r.ok) throw new Error("forms " + r.status);
  return r.json();
}
async function formsIndex(env, ctx, origin) {
  const cache = typeof caches !== "undefined" ? caches.default : null, key = new Request(origin + "/__forms/index"), kv = store(env);
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  try {
    const j = await formsCall(env, { action: "index" });
    if (!j || !Array.isArray(j.items)) throw new Error("index");
    const items = j.items.slice(0, 5000).map((it) => ({ name: String(it.name || "").slice(0, 120),
      files: (Array.isArray(it.files) ? it.files : []).filter((f) => f && /^[\w-]{10,80}$/.test(f.id) && FORMS_EXT[f.ext]).slice(0, 6).map((f) => ({ id: f.id, ext: f.ext, size: Math.max(0, +f.size || 0) })) }))
      .filter((it) => it.name && it.files.length);
    const data = { updated: String(j.updated || "").slice(0, 40), items };
    if (cache) ctx.waitUntil(cache.put(key, new Response(JSON.stringify(data), { headers: { "content-type": "application/json", "cache-control": "public, max-age=21600" } })));
    if (kv) ctx.waitUntil(kv.put("forms:index", JSON.stringify(data)).catch(() => {}));
    return data;
  } catch {
    if (kv) { try { const v = await kv.get("forms:index", "json"); if (v) return v; } catch {} } // 다리가 잠시 안 되면 마지막으로 받은 목록
    return null;
  }
}
async function forms(req, env, ctx, url) {
  if (req.method !== "GET") return new Response("", { status: 405 });
  if (!formsReady(env)) return url.pathname === "/api/forms" ? J({ ready: false, items: [] }, "public, max-age=60") : new Response("양식 내려받기를 준비하고 있습니다. 잠시 뒤 다시 시도해 주세요.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" } });
  const idx = await formsIndex(env, ctx, url.origin);
  if (url.pathname === "/api/forms") return idx ? J({ ready: true, ...idx }, "public, max-age=600") : J({ ready: true, error: "upstream", items: [] });
  if (url.pathname !== "/api/forms/dl") return new Response("", { status: 404 });
  const id = url.searchParams.get("id") || "";
  let hitItem = null, hitFile = null;
  if (idx && /^[\w-]{10,80}$/.test(id)) for (const it of idx.items) { const f = it.files.find((x) => x.id === id); if (f) { hitItem = it; hitFile = f; break; } }
  if (!hitFile) return new Response("양식을 찾지 못했습니다. 목록을 새로 고친 뒤 다시 눌러 주세요.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const name = hitItem.name.replace(/[\\/:*?"<>|]+/g, " ").trim() + "." + hitFile.ext;
  const head = { "content-type": FORMS_EXT[hitFile.ext], "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "public, max-age=604800", "x-robots-tag": "noindex" };
  const cache = typeof caches !== "undefined" ? caches.default : null, key = new Request(url.origin + "/__forms/file/" + id);
  if (cache) { const hit = await cache.match(key); if (hit) return new Response(hit.body, { headers: head }); }
  let j;
  try { j = await formsCall(env, { action: "file", id }); } catch { j = null; }
  if (!j || typeof j.data !== "string") return new Response("잠시 후 다시 시도해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
  const bin = atob(j.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (cache) ctx.waitUntil(cache.put(key, new Response(bytes, { headers: head })));
  return new Response(bytes, { headers: head });
}


// ══════════════════════════════════════════════════════════════════════════════
// ── 쇼핑몰 shop.ur-team.com (아득 · 온등) ── [shop 시작]
// 페이지: shop/build-shop.mjs 가 dist/shop/ 에 만든다. shop 주소로 오면 /shop 아래 파일을 보여 주고 링크의 /shop 머리를 뗀다.
//   (ur-team.com/shop/… 은 _routes.json 에서 빼 두어 이 프로그램을 거치지 않고 그대로 뜬다 — 도메인 연결 전 미리 보기)
// 가격 · 재고 · 판매 여부: KV shop:p:<sku> (관리자 → 쇼핑몰 탭에서 정함). 손님 화면은 묶음 하나(shop:pub)만 읽는다.
// 주문: POST /api/shop/order → shop:o:<번호>(결제 대기, 2일 뒤 저절로 지워짐) → 토스 결제창 → GET /api/shop/paid 에서 금액을 맞춰 승인 →
//   결제 완료 · 재고 차감 · 장부 매출 · 사장님 알림(공장 주문 파일 이름 포함) · 손님 문자.
//   관리자가 송장을 넣고 '발송'으로 바꾸면 손님에게 문자(알리고 열쇠가 있을 때).
// JLC 자동 주문(2단계)은 3D API 승인 뒤 shopPaid 의 '공장 주문' 자리에서 이어 붙인다 — 실제 돈이 나가므로 관리자 설정으로 켜고 끈다.
const SHOP_HOST = "shop.ur-team.com";
const noDot = (t) => String(t || "").replace(/\s*·\s*/g, " ").replace(/\s+/g, " ").trim(); // 사장님 규칙: 손님이 보는 주문명 · 상품명에 가운뎃점 금지 (결제창 · 알림 · 주문 조회)
const SHOP_BRAND = { adeuk: "아득", ondeung: "온등", etc: "아득 · 온등" }; // 기본값 — 관리자 '브랜드 목록'(admin:brands)이 있으면 shopBrandsLoad 가 덮어쓴다
let shopBrandAt = 0;
async function shopBrandsLoad(env) { // 새 브랜드를 관리자 화면에서 더하면 쇼핑몰 알림 · 장부 · 상품 피드 이름표에 저절로 들어간다 (5분마다 한 번 읽음)
  if (Date.now() - shopBrandAt < 300e3) return; shopBrandAt = Date.now();
  const list = (await brandList(env)).filter((b) => b && b.id && b.name && b.id !== "etc");
  for (const b of list) SHOP_BRAND[b.id] = b.name;
  const order = (b) => ({ adeuk: 0, ondeung: 1 })[b.id] ?? 2; // 예전과 같은 순서(아득 · 온등)를 먼저
  if (list.length) SHOP_BRAND.etc = list.slice().sort((a, b) => order(a) - order(b)).map((b) => b.name).join(" · ");
  const kv = store(env), pb = kv ? (await kv.get("shop:brands", "json").catch(() => null)) || {} : {}; // 입점 브랜드 이름 (주문 상품 이름 앞에 붙는다) [shop-partner]
  for (const [k, B] of Object.entries(pb)) if (B && B.name && !PA_OWN[k]) SHOP_BRAND[k] = B.name;
}
// make: 결제 뒤 몇 시간이 지나면 저절로 '제작 중'(그 전까지 손님이 직접 취소 가능) · late: 며칠 안에 송장이 없으면 손님께 지연 안내 · low: 재고 부족 알림 기준 · report: 사장님 아침 보고
const SHOP_CFG0 = { ship: 0, free: 0, days: { adeuk: "주문 제작, 결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고)", ondeung: "" }, make: 24, late: 14, lateA: 21, low: 2, report: true, bundle: { n: 0, pct: 0 }, remind: true,
  mtoDays: "재고가 없을 때는 주문을 받고 만들어요. 결제 후 약 2주 뒤 도착해요 (주말, 공휴일 빼고)", gift: { on: true, wrap: 0 }, rvCpn: { type: "won", v: 0, days: 60 },
  intl: { on: false, card: true, paypal: false, usd: 0, ship: {}, days: "" } };
// intl: 해외 판매(기본 꺼짐). on 이 켜지고 ship 에 나라(ISO 2자리)별 배송비(원)가 있어야 주문서에 '해외 배송'이 보인다. card: 토스 해외카드(원화 결제), paypal: 토스 페이팔(달러 결제, usd = 1달러에 몇 원으로 계산할지)
// late 는 온등과 입점 브랜드, lateA 는 아득(도착까지 영업일 10~15일 = 약 3주, 2026-12-22 사장님). 아득이 하나라도 든 주문은 lateA.
const hasAdeuk = (items) => shopFlat(items || []).some((i) => /^ADEUK-/.test(i.sku || ""));
const lateOf = (cfg, o) => (hasAdeuk(o.items) ? (cfg && cfg.lateA) ?? SHOP_CFG0.lateA : (cfg && cfg.late) ?? SHOP_CFG0.late);
// mtoDays (아득은 days.adeuk 를 그대로 쓴다): '주문 제작'을 켠 상품이 품절일 때 보일 발송 안내 · gift: 선물 주문(보내는 분 · 메시지 카드 · 포장비 wrap 원) · rvCpn: 후기 감사 쿠폰(v 0 이면 끔, days 쓸 수 있는 날)
// bundle: 한 주문에 n개 이상이면 상품 금액의 pct% 할인(0 이면 끔) · remind: 주문서를 쓰고 결제하지 않은 손님께 몇 시간 뒤 한 번 알림
const SHOP_NO = /^\d{6}-[A-Z2-9]{4}$/;
const shopId = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(2, 10).replace(/-/g, "") + "-" + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
const shopHits = new Map();
function shopBusy(req, max) {
  // 한 시간에 몇 번까지 — 주소(기능)마다 따로 센다 (주문 조회를 여러 번 했다고 교환 · 반품 신청이 막히지 않게)
  const ip = (req.headers.get("cf-connecting-ip") || "0") + "|" + new URL(req.url).pathname, now = Date.now(), t = (shopHits.get(ip) || []).filter((x) => now - x < 3600e3);
  if (t.length >= max) return true; t.push(now); shopHits.set(ip, t); if (shopHits.size > 5000) shopHits.clear(); return false;
}
let shopSeenAt = 0;
// 쇼핑몰 사이트맵에 '마지막으로 바뀐 날'을 붙인다. 구글은 IndexNow 를 받지 않아 이 날짜로 바뀐 페이지를 알아챈다.
// 빌드가 만든 페이지별 내용 지문(shop/hash.json)이 KV shop:lm {주소: [지문, 날짜]} 와 다르면 그 페이지만 오늘 날짜로 고친다 (글 · 사진이 그대로면 날짜도 그대로)
async function shopSitemap(req, env, url) {
  const get = (f) => env.ASSETS.fetch(new Request(url.origin + "/shop/" + f)), r = await get("sitemap.xml");
  if (!r.ok) return r;
  let xml = await r.text();
  try {
    const kv = store(env), [hr, old] = await Promise.all([get("hash.json"), kv.get("shop:lm", "json")]), H = await hr.json(), day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), lm = {};
    for (const [u, h] of Object.entries(H)) lm[u] = old && old[u] && old[u][0] === h ? old[u] : [h, day];
    if (JSON.stringify(lm) !== JSON.stringify(old)) await kv.put("shop:lm", JSON.stringify(lm));
    xml = xml.replace(/<loc>([^<]+)<\/loc>/g, (m, u) => (lm[u] ? `${m}<lastmod>${lm[u][1]}</lastmod>` : m));
  } catch { /* 날짜를 못 붙여도 목록은 나간다 */ }
  return new Response(req.method === "HEAD" ? null : xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600", "x-content-type-options": "nosniff" } });
}
async function shopHostServe(req, env, url) {
  const p = url.pathname;
  if (Date.now() - shopSeenAt > 3600e3) { shopSeenAt = Date.now(); const kv = store(env); if (kv) await kv.put("shop:seen", String(shopSeenAt)).catch(() => {}); } // 출시 점검표: shop 주소가 연결돼 손님이 들어오는가
  if (p === "/robots.txt") { // 검색엔진과 AI 검색 로봇은 상품 페이지를 읽어도 된다 (장바구니 · 주문 조회 · API 는 빼고)
    const no = "Allow: /\nDisallow: /cart/\nDisallow: /order/\nDisallow: /api/\nDisallow: /admin/\n";
    const bots = ["Googlebot", "Yeti", "Daumoa", "Bingbot", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Google-Extended", "Applebot", "Applebot-Extended"];
    return new Response(`${bots.map((b) => `User-agent: ${b}\n${no}`).join("\n")}\nUser-agent: *\n${no}\nSitemap: https://${SHOP_HOST}/sitemap.xml\n# AI 검색용 요약: https://${SHOP_HOST}/llms.txt\n`, { headers: { "content-type": "text/plain; charset=utf-8" } }); }
  if (p.startsWith("/admin")) return Response.redirect("https://ur-team.com" + p + url.search, 302);
  if (p === "/22fa6e8084f0e8334006d608e6ce3266.txt") return env.ASSETS.fetch(new Request(url.origin + p)); // IndexNow 소유 확인 (shop-indexnow.yml 이 바뀐 상품 페이지를 네이버 · 빙에 알린다)
  if (p === "/sitemap.xml") return shopSitemap(req, env, url);
  if (p === "/feed.xml") return shopFeed(env, url);
  if (p === "/naver.tsv") return shopNaver(env, url);
  const r = await env.ASSETS.fetch(new Request(url.origin + "/shop" + p + url.search, { method: req.method === "HEAD" ? "HEAD" : "GET", headers: req.headers }));
  const h = new Headers(r.headers), loc = h.get("location");
  if (loc) h.set("location", loc.replace(/^((?:https?:\/\/[^/]+)?)\/shop(\/|$)/, "$1/"));
  if (!(h.get("content-type") || "").includes("text/html")) return new Response(r.body, { status: r.status, headers: h });
  const fix = (a) => ({ element(e) { const v = e.getAttribute(a); if (v && /^\/shop(\/|$)/.test(v)) e.setAttribute(a, v.slice(5) || "/"); } });
  h.delete("content-length");
  let rw = new HTMLRewriter().on("a[href]", fix("href")).on("form[action]", fix("action"));
  if (/^\/(adeuk|ondeung)\/[\w-]+\/$/.test(p)) { const kv = store(env); if (kv) { const [pub, rv] = await Promise.all([shopPubGet(kv), kv.get("shop:rv", "json")]); rw = rw.on('script[type="application/ld+json"]', shopLdFix(pub, rv || {})); } }
  return rw.transform(new Response(r.body, { status: r.status, headers: h }));
}
async function shopLite(env, origin) { // 상품 이름 · 사진 · 색상 목록 (빌드가 만든 정적 파일)
  try { const r = await env.ASSETS.fetch(new Request(origin + "/shop/catalog.json")); return r.ok ? await r.json() : {}; } catch { return {}; }
}
let SHOP_FEED = null, SHOP_FEED_AT = 0;
async function shopProducts(env, origin) { // 빌드가 만든 상품 자료(이름 · 설명 · 사진 · 주소) — 10분 동안 기억
  if (SHOP_FEED && Date.now() - SHOP_FEED_AT < 600e3) return SHOP_FEED;
  try { const r = await env.ASSETS.fetch(new Request(origin + "/shop/products.json")); if (r.ok) { SHOP_FEED = await r.json(); SHOP_FEED_AT = Date.now(); } } catch {}
  return SHOP_FEED || {};
}
const xmlEsc = (v) => String(v ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
// 구글 머천트 센터 상품 피드 (shop.ur-team.com/feed.xml): 판매 중(가격 있음 · 판매 켬)인 상품만. 가격 · 재고는 관리자 설정 그대로.
async function shopFeed(env, url) {
  const kv = store(env), P = await shopProducts(env, url.origin), pub = kv ? await shopPubGet(kv) : { cfg: SHOP_CFG0, p: {} }, base = "https://" + SHOP_HOST;
  const items = Object.entries(P).filter(([sku]) => pub.p[sku] && pub.p[sku].on && pub.p[sku].price > 0).map(([sku, x]) => {
    const q = pub.p[sku], ship = pub.cfg.free && q.price >= pub.cfg.free ? 0 : pub.cfg.ship || 0;
    return `<item><g:id>${xmlEsc(sku)}</g:id><g:title>${xmlEsc(x.t.slice(0, 150))}</g:title><g:description>${xmlEsc(x.d)}</g:description><g:link>${base}${xmlEsc(x.u)}</g:link>`
      + (x.im[0] ? `<g:image_link>${base}${xmlEsc(x.im[0])}</g:image_link>` : "") + x.im.slice(1, 10).map((i) => `<g:additional_image_link>${base}${xmlEsc(i)}</g:additional_image_link>`).join("")
      + `<g:availability>${q.stock === 0 && !q.mto ? "out_of_stock" : "in_stock"}</g:availability><g:price>${q.price} KRW</g:price><g:brand>${xmlEsc(SHOP_BRAND[x.b] || "유어팀")}</g:brand><g:condition>new</g:condition><g:identifier_exists>no</g:identifier_exists>`
      + `<g:product_type>${xmlEsc((SHOP_BRAND[x.b] || "") + " > " + x.cat)}</g:product_type><g:shipping><g:country>KR</g:country><g:price>${ship} KRW</g:price></g:shipping></item>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>아득 · 온등 (유어팀 쇼핑몰)</title><link>${base}/</link><description>아득 화석 골격 조립 키트 · 온등 한국 무늬 조명</description>\n${items.join("\n")}\n</channel></rss>`,
    { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600" } });
}
// 네이버 쇼핑 상품 목록(EP 3.0: 첫 줄 항목 이름, 탭으로 나눈 UTF-8 글) — shop.ur-team.com/naver.tsv. 판매 중이고 품절이 아닌 것만.
async function shopNaver(env, url) {
  const kv = store(env), P = await shopProducts(env, url.origin), pub = kv ? await shopPubGet(kv) : { cfg: SHOP_CFG0, p: {} }, base = "https://" + SHOP_HOST;
  const rv = kv ? (await kv.get("shop:rv", "json")) || {} : {}, c = (v) => String(v ?? "").replace(/[\t\r\n]+/g, " ").trim();
  const head = ["id", "title", "price_pc", "price_mobile", "normal_price", "link", "mobile_link", "image_link", "add_image_link", "category_name1", "category_name2", "brand", "maker", "origin", "shipping", "review_count", "event_words"];
  const rows = Object.entries(P).filter(([sku]) => { const q = pub.p[sku]; return q && q.on && q.price > 0 && (q.stock !== 0 || q.mto); }).map(([sku, x]) => {
    const q = pub.p[sku], ship = pub.cfg.free && q.price >= pub.cfg.free ? 0 : pub.cfg.ship || 0, B = pub.cfg.bundle || {};
    return [sku, x.t.slice(0, 100), q.price, q.price, q.price, base + x.u, base + x.u, x.im[0] ? base + x.im[0] : "", x.im.slice(1, 10).map((i) => base + i).join("|"),
      x.b === "adeuk" ? "취미" : "가구/인테리어", x.b === "adeuk" ? "조립 키트" : "조명", SHOP_BRAND[x.b] || "유어팀", "유어팀", "국산", ship, (rv[sku] && rv[sku].n) || 0,
      B.n > 1 && B.pct > 0 ? `${B.n}개 이상 ${B.pct}% 할인` : ""].map(c).join("\t");
  });
  return new Response([head.join("\t"), ...rows].join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=600" } });
}
// [gmc] 구글 머천트 API 자동 연동 — 판매 중인 상품을 구글에 직접 올리고(가격, 재고가 바뀌면 다시), 판매를 끄면 내리고, 승인 상태와 문제를 받아 온다.
// 열쇠: Pages Secret GMC_SA(서비스 계정 JSON 통째로), 변수 GMC_ID(머천트 센터 계정 번호). 둘 중 하나라도 없으면 꺼짐. 데이터 소스는 처음 한 번 저절로 만든다(KV gmc:ds, 변수 GMC_DS 로 바꿀 수 있음).
// 위 feed.xml 과 함께 쓰면 상품이 두 번 올라가니, 자동 연동을 켜면 머천트 센터의 피드 주소 등록은 하지 않는다. 판매가, 판매 켜기는 절대 바꾸지 않는다(읽기만).
const GMC_API = "https://merchantapi.googleapis.com";
const gmcB64 = (u8) => { let s = ""; for (const c of u8) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const gmcSa = (env) => { try { const j = JSON.parse(String(env.GMC_SA || "")); return j && j.client_email && j.private_key ? j : null; } catch { return null; } };
const gmcId = (env) => String(env.GMC_ID || "").replace(/\D/g, "");
const gmcOn = (env) => !!(gmcSa(env) && gmcId(env));
const GTOK = {};
async function gmcToken(env, scope = "https://www.googleapis.com/auth/content", sa = gmcSa(env)) { // 구글 서비스 계정 로그인 (머천트 · 드라이브 공용)
  const ck = scope + (sa ? sa.client_email : ""); if (GTOK[ck] && GTOK[ck].exp > Date.now() + 120e3) return GTOK[ck].t;
  if (!sa) throw new Error("GMC_SA 열쇠가 서비스 계정 JSON 이 아니에요");
  const te = new TextEncoder(), now = Math.floor(Date.now() / 1000);
  const head = gmcB64(te.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const body = gmcB64(te.encode(JSON.stringify({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })));
  const der = Uint8Array.from(atob(String(sa.private_key).replace(/-----[^-]+-----/g, "").replace(/\\n|\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = gmcB64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, te.encode(head + "." + body))));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + head + "." + body + "." + sig, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error("구글 로그인 실패: " + String(j.error_description || j.error || r.status).slice(0, 160));
  GTOK[ck] = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return GTOK[ck].t;
}
async function gmcCall(env, method, path, body) {
  const r = await fetch(GMC_API + path, { method, headers: { authorization: "Bearer " + (await gmcToken(env)), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j, msg: r.ok ? "" : String((j.error && j.error.message) || r.status).slice(0, 200) };
}
async function gmcDs(env, kv) { // 상품을 넣을 'API 데이터 소스' 이름 (accounts/<계정>/dataSources/<번호>)
  const id = gmcId(env), fix = String(env.GMC_DS || "").trim();
  if (fix) return /^accounts\//.test(fix) ? fix : `accounts/${id}/dataSources/${fix.replace(/\D/g, "")}`;
  const saved = await kv.get("gmc:ds"); if (saved && saved.startsWith(`accounts/${id}/`)) return saved;
  const r = await gmcCall(env, "POST", `/datasources/v1/accounts/${id}/dataSources`, { displayName: "유어팀 쇼핑몰 자동 연동", primaryProductDataSource: { countries: ["KR"] } });
  if (!r.ok || !r.j.name) throw new Error("데이터 소스를 만들지 못했어요: " + r.msg);
  await kv.put("gmc:ds", r.j.name); return r.j.name;
}
const gmcMoney = (won) => ({ amountMicros: String(Math.round(won) * 1e6), currencyCode: "KRW" });
function gmcBody(sku, x, q, cfg) { // 피드(feed.xml)와 같은 내용
  const base = "https://" + SHOP_HOST, ship = cfg.free && q.price >= cfg.free ? 0 : cfg.ship || 0;
  return { offerId: sku, contentLanguage: "ko", feedLabel: "KR", productAttributes: {
    title: String(x.t || sku).slice(0, 150), description: String(x.d || x.t || "").slice(0, 5000), link: base + x.u,
    ...(x.im && x.im[0] ? { imageLink: base + x.im[0], additionalImageLinks: x.im.slice(1, 10).map((i) => base + i) } : {}),
    availability: q.stock === 0 && !q.mto ? "OUT_OF_STOCK" : "IN_STOCK", price: gmcMoney(q.price), condition: "NEW",
    brand: SHOP_BRAND[x.b] || "유어팀", identifierExists: false, productTypes: [(SHOP_BRAND[x.b] || "") + " > " + (x.cat || "")],
    shipping: [{ country: "KR", price: gmcMoney(ship) }] } };
}
async function gmcHash(o) { const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(o)))); return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
// opt.force: 바뀐 것이 없어도 상태를 다시 받아 옴, opt.quick: 관리자 저장 직후(올리기만, 상태는 다음 정기 작업에서)
async function gmcSync(env, origin = "https://ur-team.com", opt = {}) {
  if (!gmcOn(env)) return "off";
  const kv = store(env); if (!kv) return "nokv";
  const now = Date.now(), id = gmcId(env), st = (await kv.get("gmc:st", "json")) || { sent: {} }; st.sent = st.sent || {};
  const done = async (o) => { Object.assign(st, o, { at: now }); await kv.put("gmc:st", JSON.stringify(st)); return o; };
  let ds;
  try { ds = await gmcDs(env, kv); } catch (e) { return gmcFail(env, kv, st, now, e.message, done); }
  const P = await shopProducts(env, origin), pub = await shopPubGet(kv), want = {};
  if (!Object.keys(P).length) return "noproducts"; // 상품 자료를 못 읽으면 아무것도 내리지 않는다
  for (const [sku, x] of Object.entries(P)) { const q = pub.p[sku]; if (q && q.on && q.price > 0) want[sku] = gmcBody(sku, x, q, pub.cfg || {}); }
  const max = opt.quick ? 6 : 60, err = []; let calls = 0, ins = 0, del = 0;
  try {
    for (const [sku, b] of Object.entries(want)) { // 바뀌었거나 20일이 지난 것만 (구글은 30일 동안 안 고친 상품을 내린다)
      const h = await gmcHash(b), s = st.sent[sku]; if (s && s.h === h && now - s.at < 20 * 864e5) continue;
      if (calls++ >= max) break;
      const r = await gmcCall(env, "POST", `/products/v1/accounts/${id}/productInputs:insert?dataSource=${encodeURIComponent(ds)}`, b);
      if (r.ok) { st.sent[sku] = { h, at: now }; ins++; } else err.push(sku + ": " + r.msg);
    }
    for (const sku of Object.keys(st.sent)) { if (want[sku]) continue; // 판매를 끄거나 가격을 지운 상품은 구글에서 내린다
      if (calls++ >= max) break;
      const r = await gmcCall(env, "DELETE", `/products/v1/accounts/${id}/productInputs/${encodeURIComponent("ko~KR~" + sku)}?dataSource=${encodeURIComponent(ds)}`);
      if (r.ok || r.status === 404) { delete st.sent[sku]; del++; } else err.push(sku + ": " + r.msg);
    }
  } catch (e) { return gmcFail(env, kv, st, now, e.message, done); }
  let stat = null;
  if (!opt.quick && (opt.force || ins || del || !st.chkAt || now - st.chkAt > 6 * 3600e3)) stat = await gmcStatus(env, kv, st, now).catch((e) => ({ error: e.message }));
  if (err.length && (!st.errAlert || now - st.errAlert > 864e5)) { st.errAlert = now; await ownerLater(env, `구글 쇼핑 자동 연동: ${err.length}개 상품을 올리지 못했어요. 관리자 쇼핑몰 탭 '구글 쇼핑'에서 이유를 보세요. (${err[0]})`, "shop/gmc").catch(() => {}); }
  return done({ ds, n: Object.keys(want).length, last: { at: now, ins, del, err: err.slice(0, 10) }, fail: null, ...(stat && stat.error ? { statErr: stat.error } : { statErr: null }) });
}
async function gmcFail(env, kv, st, now, msg, done) {
  if (!st.errAlert || now - st.errAlert > 864e5) { st.errAlert = now; await ownerLater(env, "구글 쇼핑 자동 연동이 멈췄어요: " + msg, "shop/gmc").catch(() => {}); }
  await done({ fail: String(msg).slice(0, 300) }); return "error";
}
// 구글이 본 상품 상태: 승인 · 검토 중 · 거절과 이유 (6시간마다, 새로 거절된 상품이 생기면 사장님 알림 한 번)
async function gmcStatus(env, kv, st, now) {
  const id = gmcId(env), items = {}; let tok = "";
  for (let i = 0; i < 5; i++) {
    const r = await gmcCall(env, "GET", `/products/v1/accounts/${id}/products?pageSize=1000${tok ? "&pageToken=" + encodeURIComponent(tok) : ""}`);
    if (!r.ok) throw new Error("상태를 받지 못했어요: " + r.msg);
    for (const p of r.j.products || []) {
      const ps = p.productStatus || {}, D = ps.destinationStatuses || [], has = (k) => D.some((d) => (d[k] || []).includes("KR"));
      const rank = { DISAPPROVED: 0, DEMOTED: 1 }, iss = (ps.itemLevelIssues || []).slice().sort((a, b) => (rank[a.severity] ?? 2) - (rank[b.severity] ?? 2)).slice(0, 6)
        .map((x) => ({ s: x.severity === "DISAPPROVED" ? "dis" : x.severity === "DEMOTED" ? "low" : "info", d: String(x.description || x.code || "").slice(0, 160), m: String(x.detail || "").slice(0, 240), a: x.attribute || "", u: x.documentation || "" }));
      items[p.offerId] = { st: has("disapprovedCountries") ? "dis" : has("approvedCountries") ? "ok" : "pend", iss };
    }
    tok = r.j.nextPageToken; if (!tok) break;
  }
  const before = new Set(Object.entries((st.items) || {}).filter(([, v]) => v.st === "dis").map(([k]) => k));
  const newDis = Object.entries(items).filter(([k, v]) => v.st === "dis" && !before.has(k)).map(([k]) => k);
  st.items = items; st.chkAt = now;
  if (newDis.length) await ownerLater(env, `구글 쇼핑: ${newDis.length}개 상품이 승인되지 않았어요(${newDis.slice(0, 3).join(", ")}). 관리자 쇼핑몰 탭 '구글 쇼핑'에서 이유를 보세요.`, "shop/gmc").catch(() => {});
  return { n: Object.keys(items).length, newDis };
}
async function gmcView(env, kv) { // 관리자 화면용 (열쇠 값은 보내지 않음)
  const st = (await kv.get("gmc:st", "json")) || {}, sa = gmcSa(env);
  return { on: gmcOn(env), hasSa: !!env.GMC_SA, saOk: !!sa, saEmail: sa ? sa.client_email : "", id: gmcId(env), ds: st.ds || (await kv.get("gmc:ds")) || "", n: st.n || 0, sent: Object.keys(st.sent || {}).length,
    at: st.at || 0, chkAt: st.chkAt || 0, last: st.last || null, fail: st.fail || null, statErr: st.statErr || null, items: st.items || {}, reg: (await kv.get("gmc:reg", "json")) || null };
}
// 상품 페이지의 검색엔진용 상품 정보(JSON-LD)에 지금 가격 · 재고 · 배송비 · 반품 정책 · 후기 별점을 채워 넣는다 (shop 주소로 볼 때)
function shopLdFix(pub, rv) {
  let buf = "";
  return { text(t) { buf += t.text; if (!t.lastInTextNode) { t.remove(); return; }
    let out = buf; buf = "";
    try { const j = JSON.parse(out), g = j["@graph"] || [], pr = g.find((n) => (n["@type"] === "Product" || n["@type"] === "Thing") && n.sku);
      if (pr && pr.sku) { pr["@type"] = "Thing"; const ad = /^ADEUK-/.test(pr.sku), q = pub.p[pr.sku], a = rv[pr.sku]; // 가격 · 별점이 붙을 때만 Product (없으면 구글 '제품 스니펫' 오류)
        if (q && q.on && q.price > 0) pr.offers = { "@type": "Offer", price: q.price, priceCurrency: "KRW", availability: "https://schema.org/" + (q.stock === 0 ? (q.mto ? "BackOrder" : "OutOfStock") : "InStock"), itemCondition: "https://schema.org/NewCondition",
          seller: { "@id": "https://ur-team.com/#organization" },
          shippingDetails: { "@type": "OfferShippingDetails", shippingRate: { "@type": "MonetaryAmount", value: pub.cfg.free && q.price >= pub.cfg.free ? 0 : pub.cfg.ship || 0, currency: "KRW" }, shippingDestination: { "@type": "DefinedRegion", addressCountry: "KR" }, ...(ad ? { deliveryTime: { "@type": "ShippingDeliveryTime", businessDays: { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => "https://schema.org/" + d) },
            handlingTime: { "@type": "QuantitativeValue", minValue: 9, maxValue: 13, unitCode: "DAY" }, transitTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 2, unitCode: "DAY" } } } : {}) }, // 아득: 도착까지 영업일 10~15일 (만들기 9~13 + 택배 1~2)
          hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: "KR", returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow", merchantReturnDays: 7, returnMethod: "https://schema.org/ReturnByMail", ...(ad ? { returnFees: "https://schema.org/ReturnFeesCustomerResponsibility", customerRemorseReturnFees: "https://schema.org/ReturnFeesCustomerResponsibility", itemDefectReturnFees: "https://schema.org/FreeReturn", refundType: "https://schema.org/FullRefund" } : { returnFees: "https://schema.org/ReturnShippingFees" }) } };
        if (a && a.n) pr.aggregateRating = { "@type": "AggregateRating", ratingValue: Math.round((a.sum / a.n) * 10) / 10, reviewCount: a.n, bestRating: 5, worstRating: 1 };
        if (pr.offers || pr.aggregateRating) pr["@type"] = "Product";
        out = JSON.stringify(j).replace(/</g, "\\u003c"); } } catch {}
    t.replace(out, { html: true }); } };
}
// 판매 켜기 · 재고는 그대로, 사람이 정한 값(자동 가격에서 뺌). 한 번 넣으면 KV 표시로 다시 하지 않는다 — 그 뒤 관리자에서 바꾼 값은 지킨다.
// 2026-12-22 사장님 승인: 저장된 아득 발송 안내의 '약 2주 뒤'를 '약 2~3주 뒤'로 한 번만 바꾼다(다른 문구 · 온등 · 가격은 그대로). 옛 값은 표시 줄에 남긴다.
async function shopTidy(env, kv) { const mark = "shop:fix:20261222b"; if (await kv.get(mark)) return 0;
  const cfg = await kv.get("shop:cfg", "json"), was = cfg && cfg.days && cfg.days.adeuk, k = {};
  if (was && /약 2주 뒤/.test(was)) { k.days = was; await kv.put("shop:cfg", JSON.stringify({ ...cfg, days: { ...cfg.days, adeuk: was.replace("약 2주 뒤", "약 2~3주 뒤") } })); }
  await kv.put(mark, JSON.stringify({ at: Date.now(), ...k })); await shopPub(kv); return 1;
}
async function shopFixOnce(env, kv, origin) { return shopTidy(env, kv).catch(() => 0); } // 옛 '한 번만 가격 넣기'는 끝나서 없앰: 배포로 판매가가 바뀌지 않는다
// 아득 키트 코드: ADEUK-TR-v0-9-3-140 → "TR-140" (관리자 jkKit 와 같음)
const akit = (sku) => { const m = String(sku || "").match(/^ADEUK-([A-Z]{2})-.*?(-140)?$/); return m ? m[1] + (m[2] || "") : ""; };
// 색 추가 금액: 키트별 값(pub.colk) → 없으면 색 공통 값(pub.col[k].fee). 둘 다 없으면 null = '준비 중'
const acFee = (pub, sku, k) => { if (k === "w9600") return 0; const v = (((pub && pub.colk) || {})[akit(sku)] || {})[k]; return v != null ? v : (((pub && pub.col) || {})[k] || {}).fee ?? null; };
// ── 해외 판매 [shop-intl] ── 나라 코드 · 영어 이름(주문서 고르기 칸과 주문 주소에 쓴다)
const INTL_CC = { US: "United States", CA: "Canada", JP: "Japan", CN: "China", TW: "Taiwan", HK: "Hong Kong", MO: "Macau", SG: "Singapore", MY: "Malaysia", TH: "Thailand", VN: "Vietnam", PH: "Philippines", ID: "Indonesia", IN: "India",
  AU: "Australia", NZ: "New Zealand", GB: "United Kingdom", IE: "Ireland", DE: "Germany", FR: "France", NL: "Netherlands", BE: "Belgium", ES: "Spain", IT: "Italy", PT: "Portugal", AT: "Austria", CH: "Switzerland", SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", PL: "Poland", CZ: "Czechia",
  AE: "United Arab Emirates", SA: "Saudi Arabia", IL: "Israel", TR: "Turkey", MX: "Mexico", BR: "Brazil", CL: "Chile", AR: "Argentina", ZA: "South Africa" };
function intlCfg(c) { // 저장된 해외 판매 설정을 정리 (모르는 나라 · 0원 미만 배송비는 뺀다)
  c = c && typeof c === "object" ? c : {}; const ship = {};
  for (const [k, v] of Object.entries(c.ship || {})) { const cc = String(k).toUpperCase(), fee = Math.round(+v); if (INTL_CC[cc] && v !== "" && v != null && fee >= 0 && fee <= 1e6) ship[cc] = fee; }
  const usd = Math.max(0, Math.min(1e5, +c.usd || 0));
  return { on: !!c.on && Object.keys(ship).length > 0, card: c.card !== false, paypal: !!c.paypal && usd > 0, usd, ship, days: String(c.days || "").slice(0, 160) };
}
const intlUsd = (krw, usd) => Math.ceil((krw / usd) * 100) / 100; // 원 → 달러 (센트 올림)
async function shopPub(kv) { // 손님 화면용 묶음: { cfg, p: { sku: { price, stock, on } } } — 상품 · 설정을 바꿀 때마다 다시 만든다
  const cfg = (await kv.get("shop:cfg", "json")) || {}, p = {};
  for (const r of await listJson(kv, "shop:p:", 2000)) p[r.id] = { price: r.price || 0, stock: r.stock ?? null, on: !!r.active, ...(r.mto ? { mto: 1 } : {}), ...(r.np > 0 && r.np < (r.price || 0) ? { np: r.np } : {}) }; // np = 받침판 없이 살 때 빼 주는 금액 (없으면 손님은 받침판 포함만)
  const sets = {}; for (const [id, S] of Object.entries((await kv.get("shop:set", "json")) || {})) if (S.on && S.price > 0) sets[id] = { n: S.n, d: S.d || "", price: S.price, b: S.b, c: S.c || [], items: S.items };
  const cst = ((await kv.get("shop:colorst", "json")) || {}).c || {}, fee = (await kv.get("shop:cfee", "json")) || {};
  const col = Object.fromEntries(ADEUK_COLORS.map((C) => [C.k, { ...(cst[C.k] && cst[C.k].ok === false ? { off: 1 } : {}), ...(C.k === "w9600" ? { fee: 0 } : fee[C.k] != null ? { fee: fee[C.k] } : {}) }]));
  const hm = (await kv.get("shop:home", "json")) || {}, bn = ((await kv.get("shop:banner", "json")) || []).filter((x) => x && x.on).map(({ t, s, img, href }) => ({ t, s, img, href })); // 첫 화면: 베스트 · 후기 띠 · 관리자 배너
  const pub = { cfg: { ...SHOP_CFG0, ...cfg, days: { ...SHOP_CFG0.days, ...(cfg.days || {}) }, intl: intlCfg(cfg.intl) }, p, sets, col, colk: fee.kit || {}, best: hm.best || {}, rvs: hm.rvs || [], banners: bn, at: Date.now() };
  await kv.put("shop:pub", JSON.stringify(pub));
  return pub;
}
const shopPubGet = async (kv) => { const p = await kv.get("shop:pub", "json"); return p && p.col && p.colk ? p : shopPub(kv); }; // col(아득 색상) 없는 옛 묶음은 다시 만든다
async function shopSms(env, phone, msg, title = "주문 안내") { // 손님 문자 — SENS 또는 알리고 열쇠가 있을 때만
  const to = String(phone || "").replace(/\D/g, "");
  if (!custSmsOn(env) || !/^01\d{8,9}$/.test(to)) return false;
  return smsSend(env, [to], msg, title);
}
// ── 손님 알림 (카카오 알림톡 → 안 되면 문자) ──
// 알림톡: 알리고 열쇠(ALIGO_API_KEY · ALIGO_USER_ID · ALIGO_SENDER) + Secret ALIGO_KAKAO_SENDERKEY(카카오 채널 발신 프로필 키)
//   + 관리자 → 쇼핑몰 탭에 카카오 검수를 마친 템플릿 코드(KV shop:kakao). 템플릿 문구는 아래 SHOP_TPL 과 글자 하나까지 같아야 한다.
//   코드가 없거나 알림톡이 실패하면 같은 내용을 문자로 보낸다. 같은 알림은 주문마다 한 번만(o.nt).
const SHOP_TPL = {
  paid: { title: "주문 완료 안내", body: "[#{브랜드}] 주문 완료 안내\n\n#{이름}님, 주문해 주셔서 고맙습니다.\n\n■ 주문 번호: #{주문번호}\n■ 상품: #{상품}\n■ 결제 금액: #{금액}원\n\n#{발송안내}\n\n진행 상황은 아래 '주문 조회' 단추에서 주문 번호와 휴대폰 뒷자리 4자리로 확인하실 수 있어요.",
    sms: "[#{브랜드}] 주문이 완료되었어요. 주문 번호 #{주문번호}, 결제 #{금액}원. 진행 상황은 #{주소} 에서 주문 번호와 휴대폰 뒷자리로 볼 수 있어요." },
  ship: { title: "상품 발송 안내", body: "[#{브랜드}] 상품 발송 안내\n\n#{이름}님, 주문하신 상품을 보냈어요.\n\n■ 주문 번호: #{주문번호}\n■ 택배: #{택배사} #{송장번호}\n\n배송 현황은 아래 '주문 조회' 단추에서 실시간으로 보실 수 있어요.",
    sms: "[#{브랜드}] 주문 #{주문번호} 상품을 보냈어요. #{택배사} #{송장번호}. 배송 현황: #{주소}" },
  open: { title: "판매 시작 안내", btn: ["쇼핑몰 가기", "https://" + SHOP_HOST + "/"],
    body: "[#{브랜드}] 판매 시작 안내\n\n#{이름}님, 출시 알림을 신청하신 #{상품} 판매를 시작했어요.\n\n■ 상품 보기: #{링크}\n\n이 안내는 출시 알림을 신청하신 분께 한 번만 보내요.",
    sms: "[#{브랜드}] 출시 알림을 신청하신 #{상품} 판매를 시작했어요. #{링크}" },
  cancel: { title: "주문 취소 안내",
    body: "[#{브랜드}] 주문 취소 안내\n\n#{이름}님, 주문 #{주문번호} 취소와 환불을 마쳤어요.\n\n■ 환불 금액: #{금액}원\n\n카드사 사정에 따라 환불이 보이기까지 며칠 걸릴 수 있어요. 궁금한 점은 #{전화} 로 연락 주세요.",
    sms: "[#{브랜드}] 주문 #{주문번호} 취소 · 환불(#{금액}원)을 마쳤어요. 카드사에 따라 반영까지 며칠 걸릴 수 있어요." },
  review: { title: "구매 후기 안내", btn: ["후기 쓰기", "https://" + SHOP_HOST + "/order/"],
    body: "[#{브랜드}] 구매 후기 안내\n\n#{이름}님, 주문하신 #{상품} 잘 받으셨나요?\n\n아래 '후기 쓰기' 단추를 누르고 주문 번호 #{주문번호}와 휴대폰 뒷자리 4자리를 넣으면 별점과 짧은 후기를 남길 수 있어요.",
    sms: "[#{브랜드}] #{상품} 잘 받으셨나요? #{주소} 에서 주문 번호 #{주문번호}와 휴대폰 뒷자리로 짧은 후기를 남겨 주세요." },
  late: { title: "발송 지연 안내",
    body: "[#{브랜드}] 발송 지연 안내\n\n#{이름}님, 주문 #{주문번호}(#{상품})을 만드는 데 예상보다 시간이 걸리고 있어요. 기다리시게 해서 죄송합니다.\n\n보내는 날 송장 번호를 바로 알려 드릴게요. 기다리기 어려우시면 #{전화} 로 연락 주세요. 바로 취소 · 환불해 드려요.",
    sms: "[#{브랜드}] 주문 #{주문번호} 제작이 늦어지고 있어요. 죄송합니다. 보내는 날 송장 번호를 알려 드릴게요. 취소를 원하시면 #{전화} 로 연락 주세요." },
  remind: { title: "주문 결제 안내", btn: ["장바구니 보기", "https://" + SHOP_HOST + "/cart/"],
    body: "[#{브랜드}] 주문 결제 안내\n\n#{이름}님, 주문서를 써 주셨는데 결제가 끝나지 않았어요.\n\n■ 상품: #{상품}\n■ 금액: #{금액}원\n\n이어서 주문하시려면 아래 주소를 눌러 주세요. 장바구니와 받는 분 정보가 그대로 채워져요.\n#{링크}\n\n이 안내는 한 번만 보내요.",
    sms: "[#{브랜드}] 주문서를 써 주셨는데 결제가 끝나지 않았어요(#{상품}). 이어서 주문하기: #{링크}" },
  restock: { title: "재입고 안내", btn: ["쇼핑몰 가기", "https://" + SHOP_HOST + "/"],
    body: "[#{브랜드}] 재입고 안내\n\n#{이름}님, 재입고 알림을 신청하신 #{상품}이(가) 다시 들어왔어요.\n\n■ 상품 보기: #{링크}\n\n수량이 많지 않을 수 있어요. 이 안내는 신청하신 분께 한 번만 보내요.",
    sms: "[#{브랜드}] 재입고 알림을 신청하신 #{상품}이(가) 다시 들어왔어요. #{링크}" },
  done: { title: "배송 완료 안내", body: "[#{브랜드}] 배송 완료 안내\n\n#{이름}님, 주문하신 상품이 도착했어요.\n\n■ 주문 번호: #{주문번호}\n■ 상품: #{상품}\n\n받으신 상품에 문제가 있으면 #{전화} 로 연락 주세요. 고맙습니다.",
    sms: "[#{브랜드}] 주문 #{주문번호} 상품이 도착했어요. 문제가 있으면 #{전화} 로 연락 주세요. 고맙습니다." },
};
const SHOP_ORDER_URL = "https://" + SHOP_HOST + "/order/";
const kakaoOn = (env) => sensKakaoOn(env) || (aligoOn(env) && !!String(env.ALIGO_KAKAO_SENDERKEY || "").trim());
const tplFill = (t, v) => t.replace(/#\{([^}]+)\}/g, (_, k) => String(v[k] ?? ""));
async function shopKakao(env, code, to, title, msg, btn = ["주문 조회", SHOP_ORDER_URL]) {
  if (sensKakaoOn(env)) { // 네이버 SENS 알림톡 — 템플릿 내용 · 단추가 검수받은 것과 같아야 한다
    const r = await sensCall(env, `/alimtalk/v2/services/${sv(env, "SENS_KAKAO_ID")}/messages`, { plusFriendId: sv(env, "SENS_KAKAO_CH"), templateCode: code,
      messages: [{ countryCode: "82", to, content: msg, buttons: [{ type: "WL", name: btn[0], linkMobile: btn[1], linkPc: btn[1] }], useSmsFailover: false }] });
    return r.ok && !(r.j.messages || []).some((m) => m.requestStatusCode && m.requestStatusCode !== "A000");
  }
  const b = new URLSearchParams({ apikey: String(env.ALIGO_API_KEY).trim(), userid: String(env.ALIGO_USER_ID).trim(), senderkey: String(env.ALIGO_KAKAO_SENDERKEY).trim(), tpl_code: code,
    sender: String(env.ALIGO_SENDER).replace(/\D/g, ""), receiver_1: to, subject_1: title, message_1: msg,
    button_1: JSON.stringify({ button: [{ name: btn[0], linkType: "WL", linkTypeName: "웹링크", linkMo: btn[1], linkPc: btn[1] }] }) });
  try { const r = await fetch("https://kakaoapi.aligo.in/akv10/alimtalk/send/", { method: "POST", body: b, signal: AbortSignal.timeout(6000) }); const j = await r.json().catch(() => ({}));
    return r.ok && String(j.code) === "0"; } catch { return false; }
}
async function shopSend(env, kv, kind, phone, v) { // 알림톡(코드 · 열쇠 있을 때) → 안 되면 문자. → "kakao" | "sms" | "fail" | "off"
  const to = String(phone || "").replace(/\D/g, ""); if (!(custSmsOn(env) || kakaoOn(env)) || !/^01\d{8,9}$/.test(to)) return "off";
  const T = SHOP_TPL[kind], vv = { 전화: ORG.phone, 주소: SHOP_HOST + "/order/", ...v };
  const codes = (kv && (await kv.get("shop:kakao", "json").catch(() => null))) || {};
  if (kakaoOn(env) && codes[kind] && (await shopKakao(env, codes[kind], to, T.title, tplFill(T.body, vv), T.btn))) return "kakao";
  return (await shopSms(env, to, tplFill(T.sms, vv))) ? "sms" : "fail";
}
async function shopNotify(env, kv, id, o, kind, extra = {}) { // 주문 알림 → "kakao" | "sms" | "fail" | "off" | "" (이미 보냄)
  o.nt = o.nt || {}; if (kind === "ship" && o.shipSms && !o.nt.ship) o.nt.ship = o.shipSms;
  if (o.nt[kind] || o.src !== "shop") return "";
  if (o.intl) { const how = await intlMail(env, id, o, kind); if (how === "mail") o.nt[kind] = Date.now(); return how; } // 해외 주문: 한국 문자 · 알림톡 대신 영어 메일 [shop-intl]
  const sh = SHIP[o.carrier] || INTL[o.carrier], pub = kv ? await shopPubGet(kv).catch(() => null) : null;
  const how = await shopSend(env, kv, kind, o.buyer?.phone, { 브랜드: SHOP_BRAND[o.brand] || SHOP_BRAND.etc, 이름: o.buyer?.name || "고객", 주문번호: id, 금액: won0(o.total),
    상품: (o.items[0]?.name || "") + (o.items.length > 1 ? ` 외 ${o.items.length - 1}건` : ""), 발송안내: (pub && pub.cfg.days[o.brand]) || "준비되는 대로 보내 드릴게요.",
    택배사: sh ? sh[0] : "", 송장번호: o.track || "", ...extra });
  if (how === "kakao" || how === "sms") { o.nt[kind] = Date.now(); if (kind === "ship") o.shipSms = o.nt.ship; }
  return how;
}
// 해외 손님 영어 메일 (결제 완료 · 발송 · 늦어짐 · 취소). RESEND_API_KEY 와 보내는 주소 MAIL_FROM 이 있어야 보낸다 → "mail" | "fail" | "off"
async function intlMail(env, id, o, kind) {
  const to = String(o.buyer?.email || "").trim(), T = { paid: "Thank you for your order", ship: "Your order is on its way", late: "Your order is taking a little longer", cancel: "Your order has been cancelled" }[kind];
  if (!T || !to || !env.RESEND_API_KEY || !env.MAIL_FROM) return "off";
  const sh = SHIP[o.carrier] || INTL[o.carrier], amt = o.currency === "USD" ? `US$${o.usd}` : `KRW ${won0(o.total)}`, link = `${SHOP_ORDER_URL}?o=${encodeURIComponent(id)}&t=${encodeURIComponent(o.tok || "")}`;
  const body = { paid: `We received your payment of <b>${hEsc(amt)}</b>. We will send you another email when your parcel ships.`,
    ship: `Your parcel has shipped${sh ? ` with <b>${hEsc(sh[0].replace(/\(.*\)/, ""))}</b>` : ""}${o.track ? `. Tracking number: <b>${hEsc(o.track)}</b>` : ""}. International delivery usually takes 1 to 3 weeks, depending on customs.`,
    late: "Your order is taking longer than planned. We are sorry for the wait and will email you as soon as it ships.",
    cancel: `Your order has been cancelled and <b>${hEsc(amt)}</b> will be returned to your original payment method.` }[kind];
  const html = `<div style="font:15px/1.7 system-ui,sans-serif;max-width:560px;color:#222"><p>Hi ${hEsc(o.buyer?.name || "there")},</p><p>${body}</p>
<p>Order number: <b>${hEsc(id)}</b><br>${o.items.map((i) => hEsc(i.name + (i.option ? ` (${i.option})` : "") + (i.np ? " (no base plate)" : "") + (i.en ? " (name plate: " + i.en + ")" : "") + " x " + i.qty)).join("<br>")}</p>
${kind === "paid" && o.enOk ? `<p style="color:#555;font-size:14px">A kit engraved with your name is made only for you. Once we start engraving, you can't cancel or return any part of that kit for a change of mind. Before engraving starts, you can cancel at any time for a full refund. If the lettering is wrong or the item is faulty, we will exchange or refund it.</p>\n` : ""}<p><a href="${hEsc(link)}">See your order</a></p><p style="color:#777;font-size:13px">ADEUK and ONDEUNG by UR TEAM, Seoul, Korea. Questions? Just reply to this email.</p></div>`;
  const r = await mailSend(env, `[${T}] Order ${id}`, html, to).catch(() => null);
  return r && r.ok ? "mail" : "fail";
}
// ── 환불 · 취소 (관리자 환불 단추와 손님 '주문 취소'가 같이 쓴다) ──
// 토스 결제 취소(키 = SHOP_TOSS_SECRET_KEY 있으면 그것, 없으면 TOSS_SECRET_KEY · Idempotency-Key 로 두 번 환불 방지)
// → 전액이면 상태 '환불'(손님 직접 취소는 '취소') · 재고 되돌림 · 장부에 마이너스 매출 · 손님 취소 알림
async function shopRefund(env, kv, id, o, amount, reason, opt = {}) {
  const key = o.paymentKey || shopPayKey(o), st0 = o.status;
  if (!key) return { error: "nokey", message: "이 주문에는 토스 결제 번호가 없어 자동 환불을 할 수 없습니다. 토스 상점관리자에서 취소해 주세요." };
  const done = (o.refund && o.refund.total) || 0, left = Math.max(0, o.total - done);
  if (["refunded", "canceled"].includes(o.status) || left <= 0) return { error: "done", message: "이미 전액 환불된 주문입니다." };
  const fee = o.ret && o.ret.k === "change" && o.ret.st === "req" && opt.fee > 0 ? Math.round(opt.fee) : 0; // 단순 변심 반품: 실제로 든 택배비만 뺀다 (최대 10,000원)
  if (fee && enLock(o)) return { error: "named", message: "이름을 새긴 키트가 들어 있는 주문입니다. 이름을 새기지 않은 상품 금액만 직접 적어서 환불해 주세요." };
  if (fee > RET_FEE) return { error: "fee", message: "반품 택배비는 실제로 든 금액만, 10,000원까지 뺄 수 있습니다." };
  if (fee && fee >= left) return { error: "fee", message: "반품 택배비가 남은 결제 금액보다 큽니다." };
  const amt = fee ? left - fee : amount ? Math.min(left, Math.max(1, Math.round(amount))) : left;
  if (o.currency === "USD" && amt < left) return { error: "usd", message: "페이팔(달러) 결제는 여기서 전액 환불만 할 수 있습니다. 부분 환불은 토스 상점관리자에서 해 주세요." };
  const tossEnv = { ...env, TOSS_SECRET_KEY: String((o.w && env.SHOP_TOSS_WIDGET_SECRET_KEY) || env.SHOP_TOSS_SECRET_KEY || env.TOSS_SECRET_KEY || "") }; // 위젯 결제는 위젯 시크릿 키로
  const body = { cancelReason: reason }; if (amt < left || done) body.cancelAmount = amt;
  const r = await tgToss(tossEnv, "/v1/payments/" + encodeURIComponent(key) + "/cancel", body, `shop-refund-${id}-${done}-${amt}`);
  const now = Date.now(), log = (o.refund && o.refund.log) || [];
  if (!r.ok) {
    log.push({ at: now, amount: amt, ok: false, code: r.code, message: r.message, unknown: !!r.unknown });
    o.refund = { ...(o.refund || {}), total: done, log: log.slice(-20) }; await shopSave(kv, id, o);
    return { error: r.unknown ? "unknown" : "toss", code: r.code, message: r.unknown ? "토스 응답을 받지 못했습니다. 잠시 뒤 토스 상점관리자에서 취소됐는지 확인해 주세요(같은 단추를 다시 눌러도 두 번 환불되지 않습니다)." : "토스가 환불을 거절했습니다: " + r.message, order: { id, ...o } };
  }
  const st = r.data && r.data.status, total = done + amt, full = total + fee >= o.total || st === "CANCELED";
  log.push({ at: now, amount: amt, ok: true, reason, ...(fee ? { fee } : {}), tossStatus: st || "", by: opt.by || "admin" });
  o.refund = { total, at: now, log: log.slice(-20) };
  if (full) { o.status = opt.status || "refunded"; if (o.ret) { o.ret.st = "done"; if (fee) o.ret.fee = fee; } }
  o.adminAt = now; o.adminMemo = ((o.adminMemo || "") + ` [${new Date(now + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ")} ${opt.by === "buyer" ? "손님 직접 취소" : "환불"} ${fee ? `반품 택배비 ${fee.toLocaleString("ko-KR")}원 빼고` : full ? "전액" : "부분"} ${amt.toLocaleString("ko-KR")}원: ${reason}]`).slice(-500);
  if (o.src === "shop") {
    if (full && !o.restocked && !(o.ret && o.ret.k === "defect" && ["shipped", "done"].includes(st0))) { // 파손으로 돌아온 것은 다시 팔 수 없어 재고에 더하지 않는다
      let ch = false; for (const it of shopFlat(o.items)) { const k = "shop:p:" + it.sku, P = await kv.get(k, "json"); if (P && P.stock != null) { P.stock += it.qty; await kv.put(k, JSON.stringify(P)); ch = true; } } o.restocked = now; if (ch) await shopPub(kv); }
    if (full && o.mat && st0 === "paid" && !o.matBack) { await matBack(kv, o.mat).catch(() => {}); o.matBack = now; } // 제작 시작 전 취소만 부자재를 되돌린다
    try { const Lg = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] }, supply = Math.round(amt / 1.1); // 장부: 환불만큼 마이너스 매출
      Lg.rows.push({ id: crypto.randomUUID(), date: new Date(now + 9 * 3600e3).toISOString().slice(0, 10), kind: "sale", biz: "쇼핑몰 " + (SHOP_BRAND[o.brand] || SHOP_BRAND.etc), partner: o.buyer?.name || "", item: "쇼핑몰 주문 " + id + " 환불",
        supply: -supply, vat: -(amt - supply), evidence: "card", nodeduct: false, memo: "토스 결제 취소 " + (o.oid || ""), at: now });
      await kv.put("admin:ledger", JSON.stringify(Lg)); } catch {}
    if (full) await shopNotify(env, kv, id, o, "cancel", { 금액: won0(total) }).catch(() => {});
    await orderMail(env, "refund", id, o, amt).catch(() => {}); // 사장님 메일(상황판 매출에서 빼기)
  }
  await shopSave(kv, id, o);
  return { ok: true, amount: amt, full, order: { id, ...o } };
}
// ── 배송 조회 (Delivery Tracker · tracker.delivery) ──
// Secret TRACKER_CLIENT_ID · TRACKER_CLIENT_SECRET 이 있으면 택배사 기록을 받아 주문 조회 화면에 보이고,
// '배송 완료'가 되면 주문을 '완료'로 바꾸고 손님에게 배송 완료 알림을 보낸다. 열쇠가 없으면 택배사 조회 링크만 보인다.
const TRK_ID = { cj: "kr.cjlogistics", epost: "kr.epost", hanjin: "kr.hanjin", lotte: "kr.lotte", logen: "kr.logen" };
const TRK_INTL = { dhl: "de.dhl", fedex: "us.fedex", ups: "us.ups", ems: "un.upu.ems" }; // 국제 배송 (3D 업무 현황, Delivery Tracker 열쇠가 있을 때)
const TRK_ST = { INFORMATION_RECEIVED: "송장 접수", AT_PICKUP: "택배사가 받음", IN_TRANSIT: "이동 중", OUT_FOR_DELIVERY: "배송 출발", ATTEMPT_FAIL: "배달 못 함", DELIVERED: "배송 완료", AVAILABLE_FOR_PICKUP: "찾아가실 곳에 보관 중", EXCEPTION: "확인 필요", UNKNOWN: "" };
const trkDT = (env) => !!(String(env.TRACKER_CLIENT_ID || "").trim() && String(env.TRACKER_CLIENT_SECRET || "").trim());
const epostOn = (env) => !!String(env.EPOST_KEY || "").trim();
const trkOn = (env) => trkDT(env) || epostOn(env);
// 우체국택배: 공공데이터포털 '국내우편물 종적조회'(무료, Secret EPOST_KEY = 일반 인증키). 주소는 Pages 변수 EPOST_URL 로 바꿀 수 있다.
// 응답 XML 에서 날짜(dlvyDate) · 시간(dlvyTime) · 현재 위치(nowLc) · 처리 현황(processSttus) · 상세(detailDc) 를 읽는다.
const EPOST_URL = "http://openapi.epost.go.kr/trace/retrieveLongitudinalService/retrieveLongitudinalService/getLongitudinalDomesticList";
function epostCode(s) { s = String(s || ""); return /배달완료|배달 완료/.test(s) ? "DELIVERED" : /미배달|반송/.test(s) ? "ATTEMPT_FAIL" : /배달준비|배달 준비|배달중/.test(s) ? "OUT_FOR_DELIVERY" : /접수/.test(s) ? "AT_PICKUP" : s ? "IN_TRANSIT" : ""; }
function epostParse(xml) { // 시험에서도 쓴다
  const tag = (b, t) => ((b.match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1] || "").trim();
  const err = tag(xml, "returnAuthMsg") || tag(xml, "errMsg") || tag(xml, "cmmMsgHeader");
  const blocks = xml.split(/<\/?longitudinalDomesticList>/).filter((b) => /<dlvyDate>/.test(b));
  const ev = blocks.map((b) => { const d = tag(b, "dlvyDate").replace(/\./g, "-"), tm = tag(b, "dlvyTime"), st = tag(b, "processSttus");
    return { t: (d + (tm ? "T" + tm + (tm.length === 5 ? ":00" : "") + "+09:00" : "")), c: epostCode(st), d: (st + (tag(b, "detailDc") ? " · " + tag(b, "detailDc") : "")).slice(0, 120), l: tag(b, "nowLc").slice(0, 40) }; })
    .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)).slice(-30);
  const top = tag(xml, "dlvySttus");
  if (!ev.length && !top) return err && !/정상|NORMAL|조회결과가 없/i.test(err) ? null : { code: "", ev: [] }; // '조회결과가 없습니다' = 아직 우체국 기록 없음 (열쇠는 정상)
  return { code: /배달완료/.test(top) ? "DELIVERED" : ev.length ? ev[ev.length - 1].c : epostCode(top), ev };
}
async function epostFetch(env, no) {
  const k = String(env.EPOST_KEY).trim(), key = /%/.test(k) ? k : encodeURIComponent(k);
  try { const r = await fetch(`${env.EPOST_URL || EPOST_URL}?ServiceKey=${key}&rgist=${encodeURIComponent(String(no).replace(/\D/g, ""))}`, { signal: AbortSignal.timeout(8000) });
    return r.ok ? epostParse(await r.text()) : null; } catch { return null; }
}
async function trackFetch(env, carrier, no) { // null = 확인 못 함(열쇠 · 네트워크), { code:"", ev:[] } = 아직 택배사 기록 없음
  if (carrier === "epost" && no && epostOn(env)) return epostFetch(env, no);
  const cid = TRK_ID[carrier] || TRK_INTL[carrier]; if (!cid || !no || !trkDT(env)) return null;
  const query = "query T($c: ID!, $n: String!) { track(carrierId: $c, trackingNumber: $n) { lastEvent { time status { code } } events(last: 30) { edges { node { time status { code name } description location { name } } } } } }";
  try {
    const r = await fetch("https://apis.tracker.delivery/graphql", { method: "POST", signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json", authorization: `TRACKQL-API-KEY ${String(env.TRACKER_CLIENT_ID).trim()}:${String(env.TRACKER_CLIENT_SECRET).trim()}` },
      body: JSON.stringify({ query, variables: { c: cid, n: String(no) } }) });
    if (!r.ok) return null; const j = await r.json(), t = j && j.data && j.data.track;
    if (!t) return (j.errors || []).some((e) => e.extensions && e.extensions.code === "NOT_FOUND") ? { code: "", ev: [] } : null;
    const ev = ((t.events && t.events.edges) || []).map((e) => e && e.node).filter(Boolean)
      .map((n) => ({ t: String(n.time || ""), c: String(n.status?.code || ""), d: String(n.description || n.status?.name || "").slice(0, 120), l: String(n.location?.name || "").slice(0, 40) }))
      .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)).slice(-30);
    return { code: String(t.lastEvent?.status?.code || (ev.length ? ev[ev.length - 1].c : "")), ev };
  } catch { return null; }
}
// 아득 맞춤 이름표: 받침판 앞 학명 자리에 손님 글자 두 줄을 흰색으로 새긴다 (2026-12-21 사장님 결정 5,000원). 글자 규칙은 dino-kits 공통/맞춤이름표 와 같다
const EN_FEE = 5000, EN = { l1: 7, l2: 13, l1All: 10, l2All: 18 }, EN_CH = /^[가-힣A-Za-z0-9 .,!?'\-&~()/·]*$/;
const enTidy = (v) => String(v ?? "").normalize("NFC").replace(/\s+/g, " ").trim(), enCnt = (v) => [...v.replace(/ /g, "")].length;
function enCheck(e) { // 손님이 넣은 두 줄 → { a, b } · { error } · null(안 새김)
  if (!e || typeof e !== "object") return null; const a = enTidy(e.a).slice(0, 40), b = enTidy(e.b).slice(0, 40);
  if (!a && !b) return null; if (!a) return { error: "이름표 첫 줄을 넣어 주세요." };
  if (!EN_CH.test(a + b)) return { error: "이름표에는 한글, 영문, 숫자와 . , ! ? ' - & ~ ( ) / 만 쓸 수 있어요." };
  if (enCnt(a) > EN.l1 || a.length > EN.l1All) return { error: `이름표 첫 줄은 띄어쓰기 빼고 ${EN.l1}자까지예요.` };
  if (enCnt(b) > EN.l2 || b.length > EN.l2All) return { error: `이름표 둘째 줄은 띄어쓰기 빼고 ${EN.l2}자까지예요.` };
  return { a, b };
}
const enTxt = (e) => (e ? e.a + (e.b ? " / " + e.b : "") : "");
const optTxt = (i) => [i.option, i.np && "받침판 없이", i.en && "이름표: " + i.en].filter(Boolean).join(", "); // 주문 줄 옵션 글자 (색상, 받침판 없이)
const shopFlat = (items) => items.flatMap((i) => (i.parts ? i.parts.map((p) => ({ sku: p.sku, qty: p.q * i.qty, option: i.option, name: p.n || p.sku })) : [i])); // i.np = 받침판 없이 산 줄 // 세트 → 구성품
const shopSave = (kv, id, o) => kv.put("shop:o:" + id, JSON.stringify(o), { metadata: { at: o.at, adminAt: o.adminAt || 0 } });
async function shopTrackOne(env, kv, id, o, now = Date.now()) { // 송장이 있는 발송 주문 하나를 새로 조회 → 바뀐 게 있으면 저장 · 알림
  if (!o.track || !TRK_ID[o.carrier] || !["paid", "making", "shipped"].includes(o.status)) return o;
  const r = await trackFetch(env, o.carrier, o.track); o.trkAt = now;
  if (r) { o.trk = r;
    if (r.code === "DELIVERED") { o.status = "done"; o.doneAt = now; await shopNotify(env, kv, id, o, "done").catch(() => {}); }
    else if (r.ev.length && o.status !== "shipped") { o.status = "shipped"; await shopNotify(env, kv, id, o, "ship").catch(() => {}); } }
  await shopSave(kv, id, o); return o;
}
async function shopTrackAll(env, now = Date.now(), minAge = 50 * 60e3, max = 60) { // 정기 작업 · 관리자 화면이 부른다
  const kv = store(env); if (!kv || !trkOn(env)) return { on: false };
  const due = (await listJson(kv, "shop:o:", 500)).filter((o) => o.status === "shipped" && o.track && TRK_ID[o.carrier] && now - (o.trkAt || 0) > minAge).slice(0, max);
  let done = 0; for (const { id, ...o } of due) { const x = await shopTrackOne(env, kv, id, o, now).catch(() => o); if (x.status === "done") done++; }
  return { on: true, checked: due.length, done };
}
// 주문서의 주문 제작 안내 동의 문구. 손님이 동의한 그때의 문구와 판 번호를 주문에 같이 남긴다(o.mtoTx · o.mtoV). adeuk = 아득(2026-12-22 새 환불 규정), etc = 온등 · 입점 브랜드.
//   주문서(build-shop.mjs mtoAgree · mtoAgree2)와 글자 · 판 번호가 같아야 하고, 다르면 check.mjs 가 멈춘다. 아득 문구를 고치면 판 번호도 바꾼다.
// 이름 새긴 키트 (2026-12-22 사장님 결정 "새기면 반품 안돼"): 새기기 시작한 뒤(관리자 '새김 시작' o.enAt)에는 마음이 바뀐 취소 · 교환 · 반품을 그 키트 전체에 대해 받지 않는다. 상품 문제와 관리자 수동 환불은 언제나 된다.
//   주문서의 따로 된 동의(o.enOk 시각 · o.enTx 문구 · o.enV 판 번호)가 있는 주문만. 문구는 build-shop.mjs · shop.js 와 글자가 같아야 하고(check.mjs), 고치면 판 번호도 바꾼다.
const EN_V = "2026-12-22";
const EN_TX = {
  ko: "이름을 새긴 키트는 손님만을 위해 만드는 상품이에요. 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 키트 전체를 취소하거나 반품할 수 없어요. 새기기 전에는 언제든 전액 취소할 수 있어요. 글자가 틀렸거나 상품에 문제가 있으면 교환하거나 환불해 드려요. [필수] 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 키트 전체를 취소하거나 반품할 수 없다는 것을 확인했고 동의해요.",
  en: "A kit engraved with your name is made only for you. Once we start engraving, you can't cancel or return any part of that kit for a change of mind. Before engraving starts, you can cancel at any time for a full refund. If the lettering is wrong or the item is faulty, we will exchange or refund it. [Required] I understand and agree that once engraving starts, I can't cancel or return any part of the engraved kit for a change of mind.",
};
const enLock = (o) => !!(o.enAt && o.enOk && (o.items || []).some((i) => i.en)), enAll = (o) => (o.items || []).every((i) => i.en); // 새기기 시작함 · 주문 전체가 이름 새긴 키트
const MTO_V = "2026-12-22";
const MTO_TX = {
  adeuk: { ko: "주문을 받은 뒤 만드는 상품이라 받기까지 약 2~3주 걸려요. 핀을 끼우거나 조립한 뒤에는 마음이 바뀌어도 교환과 반품이 어려워요. 상품에 문제가 있으면 조립한 뒤에도 교환하거나 환불해 드려요. 위 내용을 확인했어요", en: "We make this kit after you order. It takes about 2 to 3 weeks, plus international shipping time. Once pins are inserted or the kit is assembled, we can't accept an exchange or return for a change of mind. If the item is faulty, we will exchange or refund it even after assembly. Import duties and taxes in your country, if any, are paid by you. I have read and understood this." },
  etc: { ko: "주문 제작 상품이라 제작을 시작한 뒤(결제 뒤 보통 하루)에는 단순 변심에 의한 취소와 반품이 제한될 수 있다는 것을 확인했어요. 불량이나 파손은 언제나 교환, 환불돼요.", en: "Made to order. Once we start making your item (usually one day after payment), we can't accept cancellations or returns for a change of mind. Damaged or faulty items are always replaced or refunded. Import duties and taxes in your country, if any, are paid by you." },
};
async function shopOrderNew(req, env, url) {
  const kv = store(env), no = (message) => J({ ok: false, message });
  if (!kv) return no("주문을 받을 준비가 아직 안 됐어요. 연락 주세요.");
  if (!payable(env)) return no("결제 준비 중이에요. 잠시 뒤 다시 와 주세요.");
  if (shopBusy(req, 20)) return no("잠시 뒤 다시 시도해 주세요.");
  const b = await req.json().catch(() => null); if (!b) return no("주문서를 읽지 못했어요.");
  const s = (v, m) => String(v ?? "").trim().slice(0, m), I = b.intl && typeof b.intl === "object" ? b.intl : null; // I: 해외 배송 주문서 [shop-intl]
  const name = s(b.buyer?.name, 40), phone = s(b.buyer?.phone, 20).replace(/[^\d-]/g, ""), email = s(b.buyer?.email, 80), zip = s(b.zip, 10), addr1 = s(b.addr1, 150), addr2 = s(b.addr2, 80);
  if (!b.agree) return no("주문 내용 확인과 개인정보 수집에 동의해 주세요.");
  if (!name) return no("받는 분 이름을 넣어 주세요.");
  if (!I && !/^01\d{8,9}$/.test(phone.replace(/\D/g, ""))) return no("휴대폰 번호를 다시 확인해 주세요.");
  if (I && !/^\d{6,15}$/.test(phone.replace(/\D/g, ""))) return no("Please check your phone number, including the country code.");
  if (I && !email) return no("Please enter your email. We send order updates by email.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return no("이메일 주소를 다시 확인해 주세요.");
  if (!addr1) return no("주소를 넣어 주세요.");
  const pub = await shopPubGet(kv), L = await shopLite(env, url.origin), merged = new Map();
  const IC = intlCfg(pub.cfg.intl), cc = I ? s(I.country, 2).toUpperCase() : "", ipm = I && I.pm === "PAYPAL" ? "PAYPAL" : I ? "CARD" : "", city = I ? s(I.city, 60) : "", state = I ? s(I.state, 60) : "";
  if (I) {
    if (!IC.on) return no("Sorry, we are not taking overseas orders yet.");
    if (IC.ship[cc] == null) return no("Sorry, we don't ship to this country yet.");
    if (ipm === "PAYPAL" ? !IC.paypal : !IC.card) return no("This payment method is not available right now.");
    if (!city || !zip) return no("Please enter your city and postal code.");
  }
  for (const it of (Array.isArray(b.items) ? b.items : []).slice(0, 30)) {
    const sku = s(it.sku, 60), o = s(it.o, 30), np = it.np ? 1 : 0, en = it.en && typeof it.en === "object" ? { a: s(it.en.a, 40), b: s(it.en.b, 40) } : null, k = sku + "|" + o + "|" + np + "|" + (en ? en.a + "\n" + en.b : ""), q = Math.max(1, Math.min(20, Math.round(+it.q || 1)));
    merged.set(k, { sku, o, np, en, q: Math.min(20, (merged.get(k)?.q || 0) + q) });
  }
  if (!merged.size) return no("장바구니가 비어 있어요.");
  const items = [], brands = new Set(), need = {};
  for (const { sku, o, np, en, q } of merged.values()) {
    if (sku.startsWith("SET-")) { // 세트: 구성품마다 재고를 본다 (주문 제작 구성품은 모자라도 받음)
      const S = (pub.sets || {})[sku]; if (!S) return no("이 세트는 지금 살 수 없어요. 장바구니에서 빼 주세요.");
      if (S.c.length && !S.c.includes(o)) return no(`${S.n}의 색상을 다시 골라 주세요.`);
      let short = false;
      for (const part of S.items) { const x = pub.p[part.sku]; need[part.sku] = (need[part.sku] || 0) + part.q * q;
        if (!x || !x.on) return no(`${S.n}의 구성품 ${part.n}을(를) 지금 살 수 없어요.`);
        if (x.stock != null && x.stock < need[part.sku]) { if (!x.mto) return no(`${S.n}의 구성품 ${part.n}이(가) 모자라요.`); short = true; } }
      brands.add(S.b); items.push({ name: noDot((SHOP_BRAND[S.b] || SHOP_BRAND.etc) + " " + S.n), option: o, sku, qty: q, price: S.price, parts: S.items.map((x) => ({ sku: x.sku, q: x.q, n: x.n })), ...(short ? { mto: 1 } : {}) });
      continue;
    }
    const l = L[sku], x = pub.p[sku];
    if (!l || !x || !x.on || !(x.price > 0)) return no(`${l ? l.n : "상품"}은(는) 지금 살 수 없어요. 장바구니에서 빼 주세요.`);
    if ((l.c || []).length && !l.c.includes(o)) return no(`${l.n}의 색상을 다시 골라 주세요.`);
    let cfee = 0;
    if (l.b === "adeuk" && o) { const ck = acolOf(o), cs = (pub.col || {})[ck] || {}; // 아득 색상: JLC 에서 지금 되는 색 · 추가 금액이 정해진 색만
      if (!ck) return no(`${l.n}의 색상을 다시 골라 주세요.`);
      if (cs.off) return no(`${o} 색은 제작처 사정으로 잠시 품절이에요. 다른 색을 골라 주세요.`);
      const fv = acFee(pub, sku, ck); if (fv == null) return no(`${o} 색은 가격을 정하는 중이에요. 다른 색을 골라 주세요.`);
      cfee = Math.max(0, Math.round(+fv || 0)); }
    const npd = np ? x.np || 0 : 0; // 받침판 없이: 관리자가 정해 둔 금액만큼 뺀다 (정해 두지 않았으면 받지 않음)
    if (np && !(npd > 0 && npd < x.price)) return no(`${l.n}은(는) 지금 받침판 없이 살 수 없어요. 장바구니에서 빼고 다시 담아 주세요.`);
    const ev = en ? enCheck(en) : null; // 맞춤 이름표 (아득만, 받침판에 새기므로 '받침판 없이'와 함께 못 고름)
    if (ev && ev.error) return no(`${l.n}: ${ev.error}`);
    if (ev && l.b !== "adeuk") return no(`${l.n}에는 이름표를 새길 수 없어요. 장바구니에서 빼고 다시 담아 주세요.`);
    if (ev && np) return no(`${l.n}은(는) 받침판 없이 고르면 이름표를 새길 수 없어요.`);
    const ef = ev ? EN_FEE : 0;
    need[sku] = (need[sku] || 0) + q;
    const short = x.stock != null && x.stock < need[sku]; // 재고보다 많이: '주문 제작'을 켠 상품만 받는다
    if (short && !x.mto) return no(`${l.n}의 남은 수량이 ${x.stock}개예요.`);
    brands.add(l.b); items.push({ name: noDot((SHOP_BRAND[l.b] || "") + " " + l.n), option: o, sku, qty: q, price: x.price + cfee - npd + ef, ...(cfee ? { cfee } : {}), ...(ev ? { en: enTxt(ev), enx: ev, enFee: ef } : {}), ...(npd ? { np: npd } : {}), ...(short || (l.b === "adeuk" && ACOL[acolOf(o)] && ACOL[acolOf(o)].mto) ? { mto: 1 } : {}) });
  }
  const mA = hasAdeuk(items), mE = [...brands].some((x) => x !== "adeuk"); // 주문 제작 안내 동의: 값이 없거나 옛 문구(판 번호가 다름)면 받지 않는다
  if ((mA && b.mtoOk !== true) || (mE && b.mtoOk2 !== true)) return no(I ? "Please read and check the made to order notice." : "주문 제작 상품 안내를 확인하고 체크해 주세요.");
  if (mA && b.mtoV !== MTO_V) return no(I ? "This page has been updated. Please refresh and try again." : "안내 문구가 바뀌었어요. 화면을 새로 고친 뒤 다시 확인해 주세요.");
  const named = items.some((i) => i.en); // 이름 새긴 키트: 따로 된 동의가 없으면 받지 않는다
  if (named && b.enOk !== true) return no(I ? "Please read and check the notice about engraved kits." : "이름을 새긴 키트 안내를 확인하고 체크해 주세요.");
  if (named && b.enV !== EN_V) return no(I ? "This page has been updated. Please refresh and try again." : "안내 문구가 바뀌었어요. 화면을 새로 고친 뒤 다시 확인해 주세요.");
  const mtoTx = [mA && MTO_TX.adeuk, mE && MTO_TX.etc].filter(Boolean).map((t) => (I ? t.en : t.ko)).join(" / ");
  const sub = items.reduce((a, i) => a + i.price * i.qty, 0), cfg = pub.cfg, ship = I ? IC.ship[cc] : cfg.free && sub >= cfg.free ? 0 : Math.max(0, Math.round(cfg.ship || 0)); // 해외: 나라별 배송비 (무료 배송 기준은 국내만)
  const bdisc = bundleDisc(cfg, items.reduce((a, i) => a + i.qty, 0), sub); // 묶음 할인 (n개 이상)
  let disc = bdisc, coupon = ""; // 할인 쿠폰 (무료 배송 기준은 할인 전 상품 금액으로)
  if (b.coupon) { coupon = cpnNorm(b.coupon); const r = cpnDisc(((await kv.get("shop:cpn", "json")) || {})[coupon], sub); if (r.error) return no(r.error); disc = Math.min(sub, bdisc + r.disc); }
  const G = cfg.gift || {}, gift = !I && b.gift && G.on !== false ? { msg: s(b.gift.msg, 100), wrap: !!b.gift.wrap, from: s(b.gift.from, 40), phone: s(b.gift.phone, 20).replace(/[^\d-]/g, "") } : null;
  // 선물: 알림 · 주문 조회는 보내는 분 휴대폰으로, 배송은 받는 분에게 (받는 분에게 주문 · 금액 알림이 가지 않게)
  if (gift && !gift.from) return no("보내는 분 이름을 넣어 주세요.");
  if (gift && !/^01\d{8,9}$/.test(gift.phone.replace(/\D/g, ""))) return no("보내는 분 휴대폰 번호를 다시 확인해 주세요.");
  const wrapFee = gift && gift.wrap ? Math.max(0, Math.round(G.wrap || 0)) : 0, total = sub - disc + ship + wrapFee;
  if (total < 100) return no("결제 금액이 너무 적어요.");
  const usd = ipm === "PAYPAL" ? intlUsd(total, IC.usd) : 0; // 페이팔은 달러로만 (토스 해외간편결제)
  if (ipm === "PAYPAL" && usd < 1) return no("The order total is too small for PayPal.");
  const id = shopId(), now = Date.now(), t = rid(20), oid = "SHOP-" + id + "-" + rid(4), acct = await tgSession(req, env).catch(() => null), w = !I && b.widget && shopWidget(env) ? 1 : 0;
  const ref = String(b.ref || "").toLowerCase().replace(/[^\w.-]/g, "").slice(0, 30); // 손님이 어디서 왔나 (인스타 · 네이버 · 상자 QR …)
  const order = { brand: brands.size === 1 ? [...brands][0] : "etc", ...(ref ? { ref } : {}), ...(b.mkt ? { mkt: Date.now() } : {}), mtoOk: now, mtoTx, ...(mA ? { mtoV: MTO_V } : {}), ...(named ? { enOk: now, enTx: I ? EN_TX.en : EN_TX.ko, enV: EN_V } : {}), at: now, status: "pending", buyer: gift ? { name: gift.from, phone: gift.phone, email } : { name, phone: I ? "+" + phone.replace(/\D/g, "") : phone, email },
    addr: I ? `${addr1}${addr2 ? ", " + addr2 : ""}, ${city}${state ? ", " + state : ""} ${zip}, ${INTL_CC[cc]}` : `(${zip}) ${addr1} ${addr2}`.trim(),
    ...(I ? { intl: { cc, country: INTL_CC[cc], city, state, pm: ipm } } : {}), ...(usd ? { currency: "USD", usd } : {}), memo: s(b.memo, 200),
    items, total, ship, ...(disc ? { coupon, disc, bdisc } : {}), ...(gift ? { to: { name, phone }, gift: { msg: gift.msg, wrap: gift.wrap }, wrapFee } : {}), ...(items.some((i) => i.mto) ? { mto: 1 } : {}),
    zip, addr1, addr2, pay: "", carrier: "", track: "", tok: t, oid, src: "shop", ...(w ? { w } : {}), ...(acct ? { acct } : {}) };
  await kv.put("shop:o:" + id, JSON.stringify(order), { expirationTtl: 2 * 86400, metadata: { at: now, adminAt: 0 } });
  return J({ ok: true, id, t, orderId: oid, amount: usd || total, ...(w ? { w: 1 } : {}), currency: usd ? "USD" : "KRW", ...(I ? { country: cc, krw: total } : {}), clientKey: String(env.TOSS_CLIENT_KEY).trim(),
    orderName: noDot(items[0].name + (items.length > 1 ? ` 외 ${items.length - 1}건` : "")).slice(0, 90) });
}
async function shopPaid(req, env, url) {
  const kv = store(env), q = url.searchParams, id = q.get("o") || "", t = q.get("t") || "", pk = q.get("paymentKey") || "", oid = q.get("orderId") || "", amt0 = +q.get("amount") || 0;
  const base = url.hostname === SHOP_HOST ? "" : "/shop", go = (to) => new Response(null, { status: 303, headers: { location: base + to, "cache-control": "no-store" } });
  const o = kv && SHOP_NO.test(id) ? await kv.get("shop:o:" + id, "json") : null;
  if (!o || !t || o.tok !== t) return go("/cart/?fail=1");
  if (o.status !== "pending") return go(`/order/?o=${id}&t=${t}&paid=1`);
  const amt = o.currency === "USD" ? o.usd : o.total; // 페이팔 주문은 달러(센트까지)로 맞춘다 [shop-intl]
  if (!pk || oid !== o.oid || !(Math.abs(amt0 - amt) < 0.005)) return go("/cart/?fail=1");
  const r = await tgToss(shopTossEnv(env, o), "/v1/payments/confirm", { paymentKey: pk, orderId: oid, amount: amt }, "shop-" + oid);
  if (!r.ok && r.unknown) return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>결제 확인 중</title><body style="font:16px/1.7 system-ui;max-width:560px;margin:60px auto;padding:0 20px"><h1>결제 결과를 아직 확인하지 못했어요</h1><p>두 번 결제되지 않으니 안심하세요. 아래 단추를 눌러 다시 확인해 주세요.</p><p><a href="${h(url.pathname + url.search)}">다시 확인하기</a></p><p>계속 이 화면이 나오면 ${ORG.phone} 으로 연락 주세요.</p></body>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  if (!r.ok) { await shopFailLog(env, r.code, r.message).catch(() => {}); return go("/cart/?fail=1"); }
  if (r.data && r.data.status && r.data.status !== "DONE") { // 가상계좌처럼 아직 입금 전: 주문은 '결제 대기' 그대로 두고, 입금되면 토스 웹훅이 확정한다
    const va = r.data.virtualAccount || {}; await kv.put("shop:o:" + id, JSON.stringify(o), { expirationTtl: 10 * 86400, metadata: { at: o.at } });
    await ownerLater(env, `쇼핑몰 주문 ${id} ${won0(o.total)}원, 아직 입금 전이에요. 입금되면 저절로 확정됩니다`, "shop/" + id).catch(() => {});
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>입금을 기다리고 있어요</title><body style="font:16px/1.7 system-ui;max-width:560px;margin:60px auto;padding:0 20px"><h1>입금을 기다리고 있어요</h1><p>${va.accountNumber ? `안내받은 계좌(${h(String(va.accountNumber).slice(0, 30))})로 ` : ""}입금하시면 주문이 확정돼요.</p><p>주문 번호 ${h(id)}</p><p><a href="${base}/order/?o=${h(id)}&t=${h(t)}">주문 조회</a></p>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }); }
  await shopFinalize(env, kv, id, r.data || {}, pk, oid);
  return go(`/order/?o=${id}&t=${t}&paid=1`);
}
// 결제 승인 뒤 할 일 (재고, 쿠폰, 부자재, 장부, 알림) — 손님 창이 돌아올 때(shopPaid)와 토스 웹훅(shopTossHook) 둘 다 부른다. 한 주문에 한 번만.
async function shopFinalize(env, kv, id, dt, pk, oid) {
  const lock = "shop:fin:" + id; if (await kv.get(lock)) return false; await kv.put(lock, "1", { expirationTtl: 600 }); // 둘이 거의 같이 와도 한 번만 (KV 는 완전한 잠금이 아니라 짧은 표시)
  const o = await kv.get("shop:o:" + id, "json"); if (!o || o.status !== "pending") return false;
  const now = Date.now();
  o.status = "paid"; o.paidAt = now; o.pay = `${dt.easyPay && dt.easyPay.provider ? dt.easyPay.provider : dt.method || "카드"} · ${pk}`.slice(0, 200); o.paymentKey = pk; // 관리자 환불 단추가 쓴다
  o.payment = { key: pk, orderId: oid, method: String((dt.easyPay && dt.easyPay.provider) || dt.method || "카드"), approvedAt: String(dt.approvedAt || ""), receipt: String((dt.receipt && dt.receipt.url) || "") };
  await kv.put("shop:o:" + id, JSON.stringify(o), { metadata: { at: o.at, adminAt: 0 } }); // 결제 대기 때의 자동 삭제 기한을 지운다
  let restock = false; const lowAt = (await shopPubGet(kv)).cfg.low ?? SHOP_CFG0.low, lows = []; // 재고 차감 (재고를 적지 않은 상품은 그대로)
  for (const it of shopFlat(o.items)) { const k = "shop:p:" + it.sku, P = await kv.get(k, "json"); if (P && P.stock != null) { const was = P.stock; P.stock = Math.max(0, P.stock - it.qty); await kv.put(k, JSON.stringify(P)); restock = true;
    if (was > lowAt && P.stock <= lowAt) lows.push(`${P.name || it.name} ${P.stock ? P.stock + "개 남음" : "품절"}`); } }
  if (restock) await shopPub(kv);
  if (lows.length) await ownerLater(env, `쇼핑몰 재고 부족: ${lows.join(", ")} — 관리자 쇼핑몰 탭에서 재고를 채우면 재입고 알림 신청자에게 저절로 알려요`, "shop/goods").catch(() => {});
  if (o.coupon) { try { const C = (await kv.get("shop:cpn", "json")) || {}; if (C[o.coupon]) { C[o.coupon].used = (C[o.coupon].used || 0) + 1; await kv.put("shop:cpn", JSON.stringify(C)); } } catch {} }
  const mats = await matTake(kv, o, now).catch(() => []); if (o.mat) await shopSave(kv, id, o).catch(() => {}); // 부자재 저절로 빼기
  if (mats.length) await ownerLater(env, `부자재 주문할 때: ${mats.join(" / ")}`, "shop/mat").catch(() => {});
  try { const Lg = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] }, supply = Math.round(o.total / 1.1); // 장부 카드 매출
    Lg.rows.push({ id: crypto.randomUUID(), date: new Date(now + 9 * 3600e3).toISOString().slice(0, 10), kind: "sale", biz: "쇼핑몰 " + (SHOP_BRAND[o.brand] || SHOP_BRAND.etc), partner: o.buyer.name, item: "쇼핑몰 주문 " + id,
      supply, vat: o.total - supply, evidence: "card", nodeduct: false, memo: "토스 결제 " + oid + (o.intl ? ` · 해외 주문(${o.intl.country}${o.currency === "USD" ? `, 페이팔 US$${o.usd}, 원화 입금액은 정산 때 달라질 수 있음` : ", 해외카드"}) · 수출 영세율 해당 여부 세무사 확인` : ""), at: now });
    await kv.put("admin:ledger", JSON.stringify(Lg)); } catch {}
  if (o.acct && !o.intl) { const to = o.to || o.buyer || {}; await kv.put("shop:me:" + o.acct, JSON.stringify({ name: to.name || "", phone: to.phone || "", email: (o.buyer || {}).email || "", zip: o.zip || "", addr1: o.addr1 || "", addr2: o.addr2 || "", at: now })).catch(() => {}); } // 로그인 손님의 지난 배송지 (다음 주문서 채우기)
  const make = await shopMakeNotes(kv, o).catch(() => []); // 공장 주문 준비: 모델 아카이브에서 이 상품의 업체용 파일 이름을 찾아 알림에 붙인다
  await ownerAlert(env, `💳 쇼핑몰 새 주문 ${won0(o.total)}원\n${o.items.map((i) => i.name + (optTxt(i) ? "(" + optTxt(i) + ")" : "") + "×" + i.qty).join(", ")}\n\n${o.buyer.name} · 주문 ${id}${o.intl ? ` · 해외 ${o.intl.country}${o.currency === "USD" ? ` 페이팔 US$${o.usd}` : " 해외카드"}` : ""}${o.gift ? ` · 선물${o.gift.wrap ? "(포장)" : ""} → ${o.to?.name || ""}` : ""}${o.mto ? " · 주문 제작(재고 없음)" : ""}${make.length ? " · 공장 파일 " + make.join(", ") : ""}`, "shop/" + id, 500).catch(() => {});
  await orderMail(env, "paid", id, o).catch(() => {}); // 사장님 메일(상황판 매출) — 열쇠가 없으면 보내지 않음
  if (await shopNotify(env, kv, id, o, "paid").catch(() => "")) await shopSave(kv, id, o).catch(() => {}); // 손님 주문 완료 알림톡(→ 문자)
  if (await partnerOrderNotify(env, kv, id, o).catch(() => 0)) await shopSave(kv, id, o).catch(() => {}); // 입점 브랜드 상품이 있으면 그 브랜드에 알림 [shop-partner]
  return true;
}
// ── 토스 웹훅 (PAYMENT_STATUS_CHANGED) ── 손님이 카드 인증 뒤 창을 닫아 돌아오지 않아도 주문을 확정한다.
// 상점관리자 > 개발자센터 > 웹훅 에 https://ur-team.com/api/shop/toss-hook 를 'PAYMENT_STATUS_CHANGED' 로 등록. 열쇠는 따로 없음(TOSS_SECRET_KEY 그대로).
// 웹훅 본문은 믿지 않는다: paymentKey 로 토스에 직접 물어(결제 조회) 주문 번호 · 금액이 우리 주문과 같을 때만 승인 · 확정한다. 토스가 다시 보내지 않게 늘 200 으로 답한다.
// 토스 결제위젯 (12-21 사장님 요청: 한 화면에 카드 + 간편결제 목록). 열쇠 2개(SHOP_TOSS_WIDGET_CLIENT_KEY gck · SHOP_TOSS_WIDGET_SECRET_KEY gsk)가 다 있을 때만 켠다.
// 위젯으로 결제한 주문(o.w)은 승인 · 조회 · 환불을 위젯 시크릿 키로 한다 (결제창 주문은 원래 열쇠 그대로).
const shopWidget = (env) => { const ck = String(env.SHOP_TOSS_WIDGET_CLIENT_KEY || "").trim(), sk = String(env.SHOP_TOSS_WIDGET_SECRET_KEY || "").trim(); return ck && sk ? ck : ""; };
const tossW = (env) => { const ck = shopWidget(env); return ck ? { w: { ck, v: String(env.SHOP_TOSS_WIDGET_VARIANT || "").trim().replace(/[^\w.-]/g, "").slice(0, 60) || "widget_Adeuk", a: String(env.SHOP_TOSS_WIDGET_AGREE || "").trim().replace(/[^\w.-]/g, "").slice(0, 60) || "AGREEMENT" } } : {}; }; // 화면(assets/js/toss-pay.js)에 주는 위젯 정보
const oidW = (s) => { const w = /-W$/.test(s); return { w, oid: w ? s.slice(0, -2) : s }; }; // 위젯으로 낸 한 번짜리 결제는 주문 번호 끝이 -W (토스에는 -W 까지가 주문 번호)
const shopTossEnv = (env, o) => (o && o.w && String(env.SHOP_TOSS_WIDGET_SECRET_KEY || "").trim() ? { ...env, TOSS_SECRET_KEY: String(env.SHOP_TOSS_WIDGET_SECRET_KEY).trim() } : env);
async function tossGet(env, path) {
  const sk = String(env.TOSS_SECRET_KEY || "").trim(); if (!sk) return null;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 10000);
  try { const r = await fetch(TG_TOSS + path, { signal: ac.signal, headers: { authorization: "Basic " + btoa(sk + ":") } }); if (r.status === 401) await tossKeyNow(env, sk).catch(() => {}); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}
async function qdocHook(env, kv, pk, oid) { // 견적서 · 결제 링크: 손님이 결제 뒤 창을 닫았거나 나중에 입금한 것을 확정한다. 본문은 믿지 않고 토스에 다시 묻는다
  const ks = (await kv.list({ prefix: "qdoc:" + oid.slice(1, 21), limit: 2 })).keys; if (ks.length !== 1) return;
  const id = ks[0].name.slice(5), q = await kv.get("qdoc:" + id, "json"); if (!q || q.paidAt || (await kv.get("qpaid:" + id))) return;
  const penv = shopTossEnv(env, { w: oidQW(oid) }), P = await tossGet(penv, "/v1/payments/" + encodeURIComponent(pk)); if (!P || P.orderId !== oid || Math.round(+P.totalAmount || 0) !== qdocSum(q).total) return;
  let dt = P; if (P.status === "IN_PROGRESS") { const r = await tgToss(penv, "/v1/payments/confirm", { paymentKey: pk, orderId: oid, amount: +P.totalAmount }, "qpay-" + oid); if (!r.ok) return; dt = r.data || P; }
  if (dt.status === "DONE") await qdocFinalize(env, kv, id, dt, pk, oid);
}
async function shopTossHook(req, env) {
  const ok = () => new Response("ok", { headers: { "content-type": "text/plain" } }), kv = store(env);
  let e; try { e = await req.json(); } catch { return ok(); }
  const d = (e && e.data) || {}, pk = String(d.paymentKey || "").slice(0, 200), oid = String(d.orderId || "");
  if (kv) { try { const L = (await kv.get("shop:hooklog", "json")) || []; L.unshift({ at: Date.now(), ev: String(e.eventType || "").slice(0, 40), st: String(d.status || "").slice(0, 30), oid: oid.slice(0, 40) }); await kv.put("shop:hooklog", JSON.stringify(L.slice(0, 30))); } catch {} } // 받은 기록 (관리자 쇼핑몰 탭, 최근 30건)
  if (!kv || e.eventType !== "PAYMENT_STATUS_CHANGED" || !pk) return ok();
  if (/^Q[\w-]{20}-/.test(oid)) { await qdocHook(env, kv, pk, oid); return ok(); } // 견적서 · 카드 결제 링크
  if (!/^SHOP-/.test(oid)) return ok(); // 구독은 원래대로
  const id = oid.slice(5, oid.lastIndexOf("-")), o = SHOP_NO.test(id) ? await kv.get("shop:o:" + id, "json") : null;
  if (!o || o.status !== "pending" || o.oid !== oid) return ok();
  const P = await tossGet(shopTossEnv(env, o), "/v1/payments/" + encodeURIComponent(pk)); if (!P || P.orderId !== oid) return ok();
  const amt = o.currency === "USD" ? o.usd : o.total; if (!(Math.abs((+P.totalAmount || 0) - amt) < 0.005)) { await shopFailLog(env, "HOOK_AMOUNT", `웹훅 금액이 주문과 달라요 ${id}`).catch(() => {}); return ok(); }
  let dt = P;
  if (P.status === "IN_PROGRESS") { // 인증은 끝났고 승인만 남음 (손님 창이 돌아오지 않은 경우)
    const r = await tgToss(shopTossEnv(env, o), "/v1/payments/confirm", { paymentKey: pk, orderId: oid, amount: amt }, "shop-" + oid); // 돌아오는 길과 같은 열쇠: 토스가 두 번 승인하지 않는다
    if (!r.ok) { if (!r.unknown) await shopFailLog(env, r.code, r.message).catch(() => {}); return ok(); }
    dt = r.data || P;
  } else if (P.status !== "DONE") return ok();
  if (await shopFinalize(env, kv, id, dt, pk, oid)) await ownerLater(env, `쇼핑몰 주문 ${id} 는 손님 창이 결제 뒤 닫혀서 토스 웹훅으로 확정했어요.`, "shop/" + id).catch(() => {});
  return ok();
}
const shopCode = (sku) => { const m = String(sku).match(/^ADEUK-([A-Z]{2})-.*?(-140)?$/) || String(sku).match(/^ONDEUNG-([SH]\d+)$/); return m ? { code: m[1], big: !!m[2], brand: sku.startsWith("ADEUK") ? "adeuk" : "ondeung" } : null; };
async function shopMakeNotes(kv, o) {
  const A = await kv.get("archive:data", "json"); if (!A) return [];
  return shopFlat(o.items).map((it) => { const c = shopCode(it.sku); if (!c) return "";
    const hit = ((A[c.brand] || {}).items || []).find((x) => x.code === c.code && (c.brand !== "adeuk" || /_140/.test(x.ver || "") === c.big));
    return hit ? (hit.zip || hit.file || "") : ""; }).filter(Boolean);
}
async function shopFind(kv, b) { // 손님 확인: 결제 직후 링크(o + t) 또는 주문 번호 + 휴대폰 뒷자리 4자리
  let id, o;
  if (b.o && b.t) { id = String(b.o); o = SHOP_NO.test(id) ? await kv.get("shop:o:" + id, "json") : null; if (o && !same(String(o.tok || ""), String(b.t))) o = null; }
  else { id = String(b.no || "").trim().toUpperCase(); const p4 = String(b.p4 || "").replace(/\D/g, "");
    o = SHOP_NO.test(id) && p4.length === 4 ? await kv.get("shop:o:" + id, "json") : null; if (o && String(o.buyer?.phone || "").replace(/\D/g, "").slice(-4) !== p4) o = null; }
  return o && o.status !== "pending" ? { id, o } : null;
}
const shopCanCancel = (o) => o.src === "shop" && o.status === "paid" && !o.track && !enLock(o) && !(o.refund && o.refund.total) && !!(o.paymentKey || shopPayKey(o));
const shopCanReview = (o) => o.src === "shop" && o.status === "done" && !o.review;
async function shopCancel(req, env) { // 손님 '주문 취소' — 제작 시작 전(결제 완료 상태)에만 전액 환불
  const kv = store(env); if (!kv) return J({ ok: false, message: "지금은 취소할 수 없어요. 연락 주세요." });
  if (shopBusy(req, 10)) return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." });
  const b = await req.json().catch(() => ({})), f = await shopFind(kv, b);
  if (!f) return J({ ok: false, message: "주문을 찾지 못했어요." });
  if (["canceled", "refunded"].includes(f.o.status)) return J({ ok: false, message: "이미 취소 · 환불된 주문이에요." });
  if (enLock(f.o)) return J({ ok: false, message: `이름을 새기기 시작해서 마음이 바뀐 취소는 받을 수 없어요. ${enAll(f.o) ? "" : "이름을 새기지 않은 다른 상품은 발송 전에 취소할 수 있어요. "}글자가 틀렸거나 상품에 문제가 있으면 고객센터 ${ORG.phone} 로 알려 주세요.` });
  if (!shopCanCancel(f.o) && hasAdeuk(f.o.items) && ["paid", "making"].includes(f.o.status) && !f.o.track) return J({ ok: false, message: `여기서는 바로 취소할 수 없어요. 발송 전에는 언제든 취소해 드리니 고객센터 ${ORG.phone} 로 알려 주세요.` });
  if (!shopCanCancel(f.o)) return J({ ok: false, message: `이미 제작이나 발송이 시작돼서 여기서는 취소할 수 없어요. ${ORG.phone} 로 연락 주세요.` });
  const r = await shopRefund(env, kv, f.id, f.o, 0, "손님 직접 취소" + (b.reason ? ": " + String(b.reason).slice(0, 100) : ""), { by: "buyer", status: "canceled" });
  if (!r.ok) return J({ ok: false, message: r.error === "unknown" ? "취소 결과를 아직 확인하지 못했어요. 두 번 환불되지 않으니 잠시 뒤 다시 확인해 주세요." : `취소하지 못했어요. ${ORG.phone} 로 연락 주세요.` });
  await ownerAlert(env, `💳 쇼핑몰 취소 · 환불 ${won0(r.amount)}원\n${f.o.buyer?.name || ""} · 주문 ${f.id} · 손님이 직접 취소`, "shop/" + f.id, 400).catch(() => {});
  return J({ ok: true, amount: r.amount });
}
// ── 부자재 (상자 · 완충재 · 핀 · 필라멘트 · LED …) ──
// KV shop:mat = { id: { name, unit, stock, low 알림 기준, lead 주문하면 며칠, vendor, url 주문 주소, pack 한 번 살 때 양, price 그 가격, memo,
//                       per: { order 주문 1건마다, item 상품 1개마다, adeuk, ondeung 브랜드 상품 1개마다, sku: { SKU: 양 } }, u: { 날짜: 쓴 양 }, ins 들어온 기록, alertAt, at0, at } }
// 결제될 때 주문에 맞춰 저절로 빼고(주문 o.mat 에 적음), 제작 전에 전액 취소되면 되돌린다.
// 최근 쓴 양으로 '며칠치 남았나'를 내고, 남은 양이 알림 기준 이하이거나 '며칠치 ≤ 주문하면 걸리는 날 + 3일'이면 사장님께 한 번 알린다('들어옴'을 누르면 다시 알릴 수 있게 됨).
const matGet = async (kv) => (await kv.get("shop:mat", "json")) || {};
// ── 부속품 구매처 (사장님 메모장, 손님 화면에는 안 나옴) — KV shop:buy = [{ id, cat, item, spec, vendor, price, st, url, memo, at }]
const BUY_ST = ["후보", "샘플 주문", "확정", "안 씀"];
const buyGet = async (kv) => { const B = await kv.get("shop:buy", "json"); return Array.isArray(B) ? B : []; };
function buyClean(b = {}) { const s = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n), url = s(b.url, 500);
  return { id: /^[\w-]{4,40}$/.test(b.id || "") ? b.id : rid(10), cat: s(b.cat, 30) || "기타", item: s(b.item, 80) || "이름 없는 품목", spec: s(b.spec, 120), vendor: s(b.vendor, 60),
    price: s(b.price, 120), st: BUY_ST.includes(b.st) ? b.st : "후보", url: /^https?:\/\/\S+$/.test(url) ? url : "", memo: s(b.memo, 300), at: Date.now() }; }
const kday = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
// ══ 외주 생산 주문 → 장부 매입 (문의함 · 쇼핑몰 공용, JLC · 그 밖의 해외 · 국내 업체) ═══════════════
// 주문 번호 하나에 장부 1줄(auto "fab:<번호>").
//   해외(dom 아님): 카드 청구 원화가 있으면 그 값, 없으면 (금액 + 배송) USD × 오늘 환율(추정). 부가세 0 · 증빙 카드.
//     관세 · 수입 부가세(세관 수입세금계산서)를 넣으면 한 줄 더(auto "fabv:<번호>").
//   국내(dom): 원화 합계(부가세 포함)를 공급가액 + 부가세로 나누고 고른 증빙(세금계산서 · 카드 · 현금영수증)으로 → 매입세액 공제. 증빙 없음이면 부가세 0.
// 같은 번호로 다시 저장하면 그 줄을 고친다(날짜는 처음 그대로).
// JLC 만: 외주 주문 합계(jlc:usd). 2026-12-07 3D API 승인으로 $400 재신청 알림은 없앰.
const FAB_EV = { tax_invoice: 1, card: 1, cash_receipt: 1, none: 1 };
const jlcClean = (x) => { const n = (v, hi = 1e5) => Math.max(0, Math.min(hi, Math.round((+v || 0) * 100) / 100));
  return { v: String(x.v || "JLC").replace(/[<>"]/g, "").trim().slice(0, 40) || "JLC", dom: !!x.dom, ev: FAB_EV[x.ev] ? x.ev : "tax_invoice",
    no: String(x.no || "").replace(/[^\w-]/g, "").slice(0, 40), usd: n(x.usd), ship: n(x.ship), krw: Math.round(n(x.krw, 1e9)), duty: Math.round(n(x.duty, 1e9)), cvat: Math.round(n(x.cvat, 1e9)) }; };
const isJlc = (v) => /^jlc/i.test(String(v || "JLC"));
// 하청비 (3D 업무 현황의 맡긴 곳): 부가세 포함 금액 · 증빙 · 준 날 → 장부 1줄(auto "sub:<문의>"). 맡기기 전이면 아직 안 적고, 금액을 지우거나 맡긴 곳을 빼면 줄도 지운다
const SUB_EV = { ...FAB_EV, payroll: 1 }; // payroll = 개인에게 지급(원천징수): 매입이 아니라 비용
const subCost = (x) => { const c = Math.max(0, Math.min(1e9, Math.round(+x.cost || 0))); return c ? { cost: c, ev: SUB_EV[x.ev] ? x.ev : "tax_invoice", paid: /^20\d{2}-\d{2}-\d{2}$/.test(x.paid || "") ? x.paid : "" } : {}; };
// 작업 요청서: 맡긴 곳에 보내는 링크 /w/<문의>-<열쇠>. 요청 글(req) · 보여 줄 파일(fl) · 확인함(ack) · 다 만들었음(fin) · 남긴 말(say). 맡긴 곳이 바뀌면 열쇠가 바뀌어 옛 링크는 안 열린다
function subJob(x, o, v, st) {
  const k = o.v === v ? o : {}, req = String("req" in x ? x.req || "" : k.req || "").replace(/\r/g, "").replace(/[<>]/g, " ").trim().slice(0, 2000), fl = (Array.isArray(x.fl) ? x.fl : k.fl || []).map(Number).filter((n) => n >= 1 && n <= 299).slice(0, 30);
  return { key: k.key || crypto.randomUUID().replace(/-/g, "").slice(0, 20) + "xK7", req, fl, ...(k.ack ? { ack: k.ack } : {}), ...(k.fin && !(o.st === "got" && st !== "got") ? { fin: k.fin } : {}), ...(k.say ? { say: k.say } : {}) };
}
const leadFileOf = (L, n) => (n === 1 ? L.file : (L.files || []).find((f) => +f.n === n) || ((L.mail && L.mail.att) || []).find((f) => +f.n === n)) || null;
async function subBook(kv, id, l, now = Date.now()) {
  const x = l.sub, on = !!(x && x.cost && (x.st !== "send" || x.paid)), auto = "sub:" + id, raw = await kv.get("admin:ledger"), L = raw ? JSON.parse(raw) : { version: 1, rows: [] }, i = L.rows.findIndex((r) => r.auto === auto);
  if (x && x.cost) x.bk = on ? 1 : 0;
  if (!on && i < 0) return;
  if (!on) L.rows.splice(i, 1);
  else { const vat = ["tax_invoice", "card", "cash_receipt"].includes(x.ev) ? x.cost - Math.round(x.cost / 1.1) : 0;
    const row = { kind: x.ev === "payroll" ? "cost" : "buy", biz: "3D프린팅", partner: x.v, item: `하청 제작비 · 문의 ${l.name || ""}`, supply: x.cost - vat, vat, evidence: x.ev, nodeduct: false, memo: x.paid ? `${x.paid} 지급` : "아직 지급 안 함" };
    if (i >= 0) L.rows[i] = { ...L.rows[i], ...row, date: x.paid || L.rows[i].date }; else L.rows.push({ id: crypto.randomUUID(), at: now, auto, date: x.paid || kday(now), ...row }); }
  if (raw) await kv.put("admin:ledger:prev", raw); await kv.put("admin:ledger", JSON.stringify(L));
}
async function fabUnbook(kv, key, no) { // 업체 주문 하나를 지울 때: 장부 매입 줄 · JLC 누적에서 뺀다
  const L = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] }, n0 = L.rows.length;
  L.rows = L.rows.filter((r) => r.auto !== "fab:" + no && r.auto !== "fabv:" + no);
  if (L.rows.length !== n0) { const prev = await kv.get("admin:ledger"); if (prev) await kv.put("admin:ledger:prev", prev); await kv.put("admin:ledger", JSON.stringify(L)); }
  const U = (await kv.get("jlc:usd", "json")) || {}; if (key in U) { delete U[key]; await kv.put("jlc:usd", JSON.stringify(U)); }
}
async function jlcBook(env, kv, key, x, label, now = Date.now()) {
  if (!kv || !x || !x.no || !(x.dom ? x.krw > 0 : x.usd + x.ship > 0 || x.krw > 0)) return null;
  const fx = x.dom || x.krw ? 0 : (await fxRate(env, await quoteCfg(env))).rate, krw = x.krw || Math.round((x.usd + x.ship) * fx);
  const L = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] };
  const up = (auto, row) => { const i = L.rows.findIndex((r) => r.auto === auto);
    if (!row) { if (i >= 0) L.rows.splice(i, 1); return; }
    if (i >= 0) L.rows[i] = { ...L.rows[i], ...row, date: L.rows[i].date }; else L.rows.push({ id: crypto.randomUUID(), at: now, auto, date: kday(now), ...row }); };
  const vName = isJlc(x.v) ? "JLC (JLCPCB · JLC3DP)" : x.v, vat = x.dom && x.ev !== "none" ? krw - Math.round(krw / 1.1) : 0;
  up("fab:" + x.no, x.dom ? { kind: "buy", biz: label.biz, partner: vName, item: `외주 생산 ${x.no} · ${label.what}`, supply: krw - vat, vat, evidence: x.ev, nodeduct: false, memo: "국내 업체 · 부가세 포함 금액으로 넣음" }
    : { kind: "buy", biz: label.biz, partner: vName, item: `외주 생산 ${x.no} · ${label.what}${x.usd + x.ship ? ` · $${(x.usd + x.ship).toFixed(2)}` : ""}${x.krw ? "" : ` × ${Math.round(fx)}원 (환율로 낸 추정)`}`,
    supply: krw, vat: 0, evidence: "card", nodeduct: false, memo: x.krw ? "카드 청구 원화 · 해외 구매라 부가세 없음" : "카드 명세서의 원화 금액을 넣으면 그 값으로 바뀜 · 해외 구매라 부가세 없음" });
  up("fabv:" + x.no, !x.dom && (x.duty || x.cvat) ? { kind: "buy", biz: label.biz, partner: "세관", item: `수입 관세 · 부가세 ${x.no}`, supply: x.duty, vat: x.cvat, evidence: x.cvat ? "tax_invoice" : "none", nodeduct: false,
    memo: "관세는 경비, 수입 부가세는 수입세금계산서(사업자 통관)가 있으면 매입세액 공제" } : null);
  const prev = await kv.get("admin:ledger"); if (prev) await kv.put("admin:ledger:prev", prev); await kv.put("admin:ledger", JSON.stringify(L));
  const U = (await kv.get("jlc:usd", "json")) || {}; if (isJlc(x.v) && !x.dom) U[key] = x.usd + x.ship; else delete U[key]; await kv.put("jlc:usd", JSON.stringify(U)); // JLC 누적 주문액
  const sum = Object.values(U).reduce((t, v) => t + v, 0); // JLC 외주 주문 합계 (한눈에 표시용)

  return { krw, fx: Math.round(fx), sum: Math.round(sum * 100) / 100 };
}

// ══ JLC 자동 (정기 작업 · 몇 시간마다) ═════════════════════════════════════════
// ② 발주 준비: 결제된 쇼핑몰 주문 중 아직 공장 주문(o.fabs)이 없는 것을 모아 '무엇을 몇 개 · 보낼 파일'을 사장님께 한 번에 알린다.
//    새 주문이 생겼을 때만, 6시간에 한 번까지. 쇼핑몰 설정 fabPrep:false 면 끈다.
//    돈이 나가는 JLC 주문은 여기서 만들지 않는다 — 사장님이 JLC 에 올려 결제하고, 주문 번호만 관리자 화면 '공장 주문 준비'에 넣는다.
// ③ 반영: 넣어 둔 JLC 번호(D… 주문 또는 W… 묶음)를 JLC 주문 목록에서 찾아 실제 금액(제작비 · 배송 · 관세)과 진행 단계를 적고,
//    장부 매입 · JLC 누적을 그 금액으로 고친다. 인쇄가 시작되면 주문을 '제작 중'으로, JLC 에서 출발하면 사장님께 알린다.
// ── 정기 작업 지킴이: 같은 작업이 2번 연속 실패하면 사장님께 한 번 알리고, 다시 되면 '복구' 알림 ──
const CRON_NAME = { brief: "아침 정리 알림", mailWatch: "메일 문의 확인", shopTrack: "쇼핑몰 배송 조회", track: "쇼핑몰 배송 조회", shopReview: "후기 부탁", review: "후기 부탁", p3Review: "3D 후기 부탁", shopAuto: "쇼핑몰 자동 처리", auto: "쇼핑몰 자동 처리",
  jlcAuto: "JLC 발주 · 자동 반영", jlc: "JLC 발주 · 자동 반영", sns: "SNS 글 초안", stock: "재고 추천", tax: "세금 자동화", backup: "자동 백업", costAuto: "원가 자동 계산" };
async function cronWatch(env, res, now = Date.now()) {
  const kv = store(env); if (!kv || !res || typeof res !== "object") return;
  const F = (await kv.get("cron:fail", "json")) || {}, bad = [], back = []; let ch = false;
  for (const [k, v] of Object.entries(res)) { if (!CRON_NAME[k]) continue;
    const err = v === "error" ? "멈춤" : v && typeof v === "object" && v.error ? String(v.error).slice(0, 80) : "";
    const name = CRON_NAME[k], f = F[name] || { n: 0 };
    if (err) { f.n++; f.at = now; f.msg = err; if (f.n === 2) bad.push(`${name}(${err})`); F[name] = f; ch = true; }
    else if (f.n) { if (f.n >= 2) back.push(name); delete F[name]; ch = true; } }
  if (ch) await kv.put("cron:fail", JSON.stringify(F));
  if (bad.length) await ownerLater(env, `자동 작업이 2번 연속 실패했어요: ${bad.join(", ")} — 키 · 연결 상태를 확인해 주세요. 다시 되면 알려 드려요`, "set/toss").catch(() => {});
  if (back.length) await ownerLater(env, `자동 작업 복구됐어요: ${back.join(", ")}`, "set/toss").catch(() => {});
}
const jlcStepT = (x) => jlcTime(pick(x, /time|date/i));
const jlcDone = (steps) => { const a = Array.isArray(steps) ? steps : [], t = a.filter((x) => jlcStepT(x)); return t.length ? t : a; }; // 앞으로 할 단계까지 함께 오면 날짜가 적힌 지난 단계만
const jlcLast = (steps) => { const a = jlcDone(steps); return a.length ? a.reduce((x, y) => (+y.progress > +x.progress ? y : x)) : null; };
const JLC_GO = 32; // JLC 진행 단계 번호: 32 = Delivery(출발)
// 모아 주문: JLC 는 만들고(2~3일) 한국까지 오는 데(5~8일) 약 9일 → 결제 후 '늦음 기준(쇼핑몰 설정 late 기본 14일, 아득은 lateA 기본 21일)' − 9일 안에 주문해야 약속을 지킨다
// 아득 늦어짐 알림은 21일이지만 주문 마감은 결제 뒤 5일을 넘기지 않는다: JLC 주문부터 도착까지 영업일 9~16일이라 더 기다리면 2~3주 약속을 넘긴다.
const JLC_LEAD_DAYS = 9;
const jlcDue = (o, cfg) => (o.paidAt || o.at) + Math.max(1, Math.min(14, lateOf(cfg, o) || 14) - JLC_LEAD_DAYS) * 864e5;
async function jlcBatchSave(kv, wait) { // 기다리는 아득 키트들: 1세트씩 vs 5세트 모아 주문의 세트당 원가 차이 중 가장 큰 값(원)
  const kc = await kv.get("shop:kitcost", "json"); if (!kc || !kc.rows) return 0; let m = 0;
  for (const o of wait) for (const it of shopFlat(o.items)) { const k = kitKey(it.sku), r = k && kc.rows[k]; if (r && r.cost["1"] && r.cost["5"]) m = Math.max(m, r.cost["1"] - r.cost["5"]); }
  return Math.round(m / 100) * 100;
}
// 실제 JLC 금액 기록(원가 계산 맞추기용): 키트 파일(DN-01… · JLC_DN_…)이 든 JLC 묶음마다 제작비 · 배송비 · 관세 · 키트별 세트 수 → KV jlc:actual (최근 100개)
// dino-kits 의 kit-cost.yml 이 GET /api/archive/kitcost 로 받아 관세율 · 추정 오차를 맞춘다.
async function jlcActualSave(kv, batches) {
  const A = (await kv.get("jlc:actual", "json")) || {}; let ch = false;
  const codeOf = (x) => (String(x.fileName || (x.productInfo || {}).fileName || "").match(/^(?:JLC_)?([A-Z]{2})[-_]/) || [])[1];
  for (const B of batches) {
    const xs = B.xs.filter((x) => x.payStatus === "paySuccess" && !x.closeReason); if (!xs.length || A[B.no]) continue;
    const sets = {}; for (const x of xs) { const c = codeOf(x); if (!c) continue; const q = +((x.productInfo || {}).quantity) || 0; sets[c] = Math.min(sets[c] ?? 1e9, q); }
    if (!Object.keys(sets).length) continue;
    const r2 = (v) => Math.round(v * 100) / 100, sum = (k) => r2(xs.reduce((t, x) => t + (+x[k] || 0), 0));
    A[B.no] = { at: String(xs[0].createTime || "").slice(0, 10), usd: sum("productFee"), ship: sum("shippingCharge"), tax: sum("tariffChargesMoney"), sets, parts: xs.length }; ch = true;
  }
  if (ch) { const keep = Object.entries(A).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 100); await kv.put("jlc:actual", JSON.stringify(Object.fromEntries(keep))); }
}
async function jlcOrderMap(env) { // JLC 3D 주문 목록(최근 100줄, 읽기만) → 번호별로 찾기 쉽게
  const map = {}, batches = [], all = []; // all = 결제 전 주문까지 (3D 업무 현황용). map · batches 는 결제한 주문만
  for (let pg = 1; pg <= 5; pg++) {
    const r = await jlc(env, TDP.orders, { currentPage: pg, pageRows: 20 }), d = dataOf(r) || {};
    if (!okOf(r)) return { error: jlcWhy(r).msg || "list", map, batches, all };
    for (const b of d.list || []) { const xs = b.paidOrderList || [], no = (x) => String(b.batchNum || x.batchNum || x.orderNo || "");
      for (const [L, wait] of [[xs, 0], [b.noPayOrderList || [], 1]]) for (const x of L) { const n = no(x); if (!n) continue; const g = all.find((y) => y.no === n && y.wait === wait); if (g) g.xs.push(x); else all.push({ no: n, wait, xs: [x] }); }
      if (b.batchNum && xs.length) batches.push({ no: b.batchNum, xs });
      for (const x of xs) { (map[x.orderNo] = map[x.orderNo] || []).push(x); if (b.batchNum) (map[b.batchNum] = map[b.batchNum] || []).push(x); } }
    if (!d.pages || pg >= d.pages) break;
  }
  return { map, batches, all };
}
async function jlcAuto(env, now = Date.now()) {
  const kv = store(env); if (!kv) return { on: false };
  const out = { wait: 0, told: 0, synced: 0, sent: 0 }, orders = await listJson(kv, "shop:o:", 500), cfg = (await shopPubGet(kv)).cfg;
  if (cfg.fabPrep !== false) { // ② 발주 준비 알림
    const wait = orders.filter((o) => o.src === "shop" && ["paid", "making"].includes(o.status) && !(o.fabs && o.fabs.length) && !o.fab && !o.track);
    out.wait = wait.length;
    const fresh = wait.filter((o) => !o.prepAt), last = +(await kv.get("jlc:prepAt")) || 0;
    if (fresh.length && now - last > 6 * 3600e3) {
      const A = (await kv.get("archive:data", "json")) || {}, sum = {};
      for (const o of wait) for (const it of shopFlat(o.items)) {
        const c = shopCode(it.sku), hit = c && ((A[c.brand] || {}).items || []).find((x) => x.code === c.code && (c.brand !== "adeuk" || /_140/.test(x.ver || "") === c.big));
        const k = c ? c.brand + c.code + (c.big ? "_140" : "") : it.sku, r = sum[k] || (sum[k] = { n: 0, name: String(it.name || it.sku).replace(/^(아득|온등)\s*/, ""), file: hit ? hit.zip || hit.file || "" : "" });
        r.n += it.qty; }
      const lines = Object.values(sum).map((r) => `${r.name}${r.n > 1 ? " ×" + r.n : ""}${r.file ? " [" + r.file + "]" : ""}`);
      const due = Math.min(...wait.map((o) => jlcDue(o, cfg))), save = await jlcBatchSave(kv, wait);
      const tip = ` · 늦어도 ${kday(due).slice(5).replace("-", "/")}까지 주문하면 발송 약속을 지켜요${save ? `. 그때까지 모아 한 번에 주문하면 배송비를 나눠 세트당 최대 약 ${won0(save)}원 아껴요` : ""}`;
      await ownerLater(env, `JLC 발주할 것 (결제 주문 ${wait.length}건): ${lines.join(", ")}${tip} — JLC 에 올려 결제한 뒤 주문 번호만 관리자 > 쇼핑몰 > 주문 '공장 주문 준비'에 넣으면 금액 · 진행이 저절로 채워져요 · ur-team.com/admin/#shop`).catch(() => {});
      await kv.put("jlc:prepAt", String(now));
      for (const o of fresh) { o.prepAt = now; const { id, ...v } = o; await shopSave(kv, id, v); }
      out.told = fresh.length; }
    const urgent = wait.filter((o) => !o.dueTold && now > jlcDue(o, cfg) - 864e5); // 주문 마감 하루 전 · 지남 → 한 번 더
    if (urgent.length) {
      await ownerAlert(env, `🚨 오늘 JLC 주문해야 발송 약속을 지켜요: 주문 ${urgent.map((o) => o.id).join(", ")}${wait.length > urgent.length ? ` (기다리는 다른 주문 ${wait.length - urgent.length}건도 같이 넣으면 배송비 절약)` : ""} · ur-team.com/admin/#shop`).catch(() => {});
      for (const o of urgent) { o.dueTold = now; const { id, ...v } = o; await shopSave(kv, id, v); }
      out.urgent = urgent.length; }
  }
  if (!env.JLC_APP_ID || !env.JLC_SECRET_KEY) return out;
  if (cfg.jlcQuote !== false) { try { out.quote = await jlcAutoQuote(env, kv, orders.map((o) => ({ ...o, id: o.id })), now); } catch { out.quote = "error"; } }
  const want = []; for (const o of orders) for (const f of o.fabs || []) if (isJlc(f.v) && !f.dom && f.no && !f.gone) want.push([o, f]);
  const waiting = orders.filter((o) => o.src === "shop" && o.paidAt && ["paid", "making"].includes(o.status) && !(o.fabs && o.fabs.length) && !o.fab && !o.track);
  const leads = (await listJson(kv, "lead:", 500)).filter(jlcLeadWant);
  if (!want.length && !waiting.length && !leads.length) return out;
  const jl = await jlcOrderMap(env); if (jl.error) { out.error = jl.error; return out; }
  const { map, batches } = jl; // JLC 주문 번호 · 묶음 번호 → 주문들
  await jlcActualSave(kv, batches).catch(() => {});
  const touched = new Map();
  if (cfg.fabPrep !== false && waiting.length) { // ④ JLC 주문 자동 연결 — 사장님이 JLC 에서 결제만 하면, 파일 이름(DN-01… · JLC_DN_…)과 수량으로 어느 쇼핑몰 주문인지 찾아 붙인다
    const used = new Set(), no = new Set(JSON.parse((await kv.get("jlc:nolink")) || "[]"));
    for (const o of orders) for (const f of o.fabs || []) { used.add(f.jno || f.no); (map[f.jno || f.no] || []).forEach((x) => used.add(x.orderNo)); }
    const tChina = (t) => Date.parse(String(t || "").replace(" ", "T") + "+08:00") || 0, codeOf = (x) => (String(x.fileName || (x.productInfo || {}).fileName || "").match(/^(?:JLC_)?([A-Z]{2})[-_]/) || [])[1];
    for (const B of batches) {
      if (used.has(B.no) || no.has(B.no) || B.xs.some((x) => used.has(x.orderNo) || x.payStatus !== "paySuccess" || x.closeReason)) continue;
      const bt = Math.min(...B.xs.map((x) => tChina(x.createTime || x.payTime))); if (!bt || now - bt > 30 * 864e5) continue;
      const sets = {}, fee = {}; // 키트 코드 → 이 묶음으로 만들 세트 수(그 코드 부품 중 가장 적은 수량) · 제작비
      for (const x of B.xs) { const c = codeOf(x); if (!c) continue; const q = +((x.productInfo || {}).quantity) || 0; sets[c] = Math.min(sets[c] ?? 1e9, q); fee[c] = (fee[c] || 0) + (+x.productFee || 0); }
      if (!Object.keys(sets).length) continue;
      const left = { ...sets }, got = [];
      for (const o of waiting.filter((o) => !touched.has(o.id) && o.paidAt <= bt + 36e5).sort((a, b) => a.paidAt - b.paidAt)) {
        const need = {}; let ok = true;
        for (const it of shopFlat(o.items)) { const c = shopCode(it.sku); if (!c || c.brand !== "adeuk") { ok = false; break; } need[c.code] = (need[c.code] || 0) + it.qty; }
        if (!ok || !Object.keys(need).length || Object.entries(need).some(([c, q]) => !(left[c] >= q))) continue;
        for (const [c, q] of Object.entries(need)) left[c] -= q;
        got.push([o, Object.entries(need).reduce((t, [c, q]) => t + (fee[c] / sets[c]) * q, 0)]);
      }
      if (!got.length) continue;
      const total = B.xs.reduce((t, x) => t + (+x.productFee || 0), 0) || 1;
      for (const [o, u] of got) { const f = { v: "JLC", no: (B.no + "-" + o.id).slice(0, 40), jno: B.no, share: Math.round((u / total) * 1e4) / 1e4, usd: 0, ship: 0, k: "shop:" + o.id, link: "auto", at: now };
        o.fabs = [f]; touched.set(o.id, o); want.push([o, f]); }
      const stockUsd = Object.entries(left).reduce((t, [c, q]) => t + (q > 0 && sets[c] ? (fee[c] / sets[c]) * q : 0), 0), share = Math.round((stockUsd / total) * 1e4) / 1e4, shipAll = B.xs.reduce((t, x) => t + (+x.shippingCharge || 0) + (+x.tariffChargesMoney || 0), 0);
      if (share > 0) await jlcBook(env, kv, "stock:" + B.no, { v: "JLC", no: (B.no + "-STOCK").slice(0, 40), usd: Math.round(total * share * 100) / 100, ship: Math.round(shipAll * share * 100) / 100 }, { biz: "쇼핑몰 " + SHOP_BRAND.adeuk, what: "재고 생산 " + Object.entries(left).filter(([, q]) => q > 0).map(([c, q]) => c + "×" + q).join(" ") }).catch(() => null);
      out.linked = (out.linked || 0) + got.length;
      await ownerLater(env, `JLC ${B.no} 을(를) 쇼핑몰 주문 ${got.map(([o]) => o.id).join(", ")} 에 저절로 연결했어요${share > 0 ? ` (남는 ${Object.entries(left).filter(([, q]) => q > 0).map(([c, q]) => c + "×" + q).join(" ")} 는 장부에 '재고 생산'으로)` : ""}. 틀렸으면 관리자 > 쇼핑몰 > 주문에서 그 번호를 지우세요`, got.length === 1 ? "shop/" + got[0][0].id : "shop").catch(() => {});
    }
  }
  let calls = 0;
  for (const [o, f] of want) {
    const rows = map[f.jno || f.no]; if (!rows || !rows.length) continue;
    const sh = f.share > 0 ? f.share : 1; // 한 JLC 묶음을 여러 주문이 나눠 쓰면 그 몫만
    const r2 = (v) => Math.round(v * 100) / 100, usd = r2(sh * rows.reduce((t, x) => t + (+x.productFee || 0), 0)), ship = r2(sh * rows.reduce((t, x) => t + (+x.shippingCharge || 0) + (+x.tariffChargesMoney || 0), 0));
    let ch = false;
    if (usd > 0 && (Math.abs((f.usd || 0) - usd) > 0.009 || Math.abs((f.ship || 0) - ship) > 0.009)) {
      f.usd = usd; f.ship = ship; f.auto = now; ch = true; out.synced++;
      const book = await jlcBook(env, kv, f.k || "shop:" + o.id, f, { biz: "쇼핑몰 " + (SHOP_BRAND[o.brand] || SHOP_BRAND.etc), what: "쇼핑몰 주문 " + o.id }).catch(() => null); if (book) f.book = book; }
    if (rows.some((x) => x.payStatus && x.payStatus !== "paySuccess" || x.closeReason)) { f.st = "JLC 취소 · 환불 확인 필요"; f.gone = 1; ch = true; }
    else if (!f.sent && calls < 20) { // 진행 단계 (묶음이면 가장 늦은 주문 기준)
      let low = 99, name = "";
      for (const x of rows) { const pr = await jlc(env, TDP.progress, { orderNo: x.orderNo }), steps = dataOf(pr); calls++;
        const lastStep = jlcLast(steps);
        const p = lastStep ? +lastStep.progress : -1; if (p < low) { low = p; name = lastStep ? lastStep.progressName : "접수"; } }
      const st = low >= JLC_GO ? "JLC 출발" : name ? "JLC " + name : f.st;
      if (st && st !== f.st) { f.st = st; f.stAt = now; ch = true; }
      if (low >= 1 && o.status === "paid") { o.status = "making"; o.makingAt = now; ch = true; }
      if (low >= JLC_GO) { f.sent = now; ch = true; out.sent++;
        await ownerLater(env, `JLC ${f.jno || f.no} 출발했어요 (쇼핑몰 주문 ${o.id} · ${o.buyer?.name || ""}) — 도착하면 검수 후 손님께 발송`, "shop/" + o.id).catch(() => {}); }
    }
    if (ch) touched.set(o.id, o);
  }
  for (const [id, o] of touched) { const { id: _, ...v } = o; await shopSave(kv, id, v); }
  if (leads.length) out.leads = await jlcLeadSync(env, kv, leads, map, now, calls).catch(() => "error");
  await p3bSnap(env, kv, orders, jl.all, now, 38 - calls - ((out.leads && out.leads.calls) || 0)).catch(() => {});
  return out;
}
// ⑤ 3D 의뢰(문의함) 외주 주문 자동 추적: 사장님이 문의의 '외주 생산 (JLC)'에 JLC 주문 번호(D… 또는 W…)만 넣으면
//    실제 금액 → 장부 매입 · JLC 주문 합계, 진행 단계 → 손님 주문 조회 '해외 공장 제작 중', JLC 출발 → 국제 송장 · 도착 예정일 '국제 배송 중',
//    JLC 가 약속한 제작 시간보다 2일 넘게 늦으면 사장님께 한 번 알린다. 돈이 나가는 일은 하지 않는다(읽기만).
const INTL_OF = (s) => (/dhl/i.test(s) ? "dhl" : /fedex/i.test(s) ? "fedex" : /ups/i.test(s) ? "ups" : /ems|post/i.test(s) ? "ems" : s ? "other" : "");
const jlcLeadWant = (l) => l.ext && l.ext.no && isJlc(l.ext.v) && !l.ext.dom && !l.ext.gone && !l.ext.sent2 && !["done", "lost", "canceled"].includes(l.status);
async function jlcLeadSync(env, kv, leads, map, now = Date.now(), calls = 0) {
  const out = { n: 0, synced: 0, sent: 0, late: 0 }, calls0 = calls;
  for (const L of leads) {
    const x = L.ext, rows = map[x.no], st0 = L.status; if (!rows || !rows.length) continue; out.n++;
    let ch = false; const r2 = (v) => Math.round(v * 100) / 100;
    const usd = r2(rows.reduce((t, r) => t + (+r.productFee || 0), 0)), ship = r2(rows.reduce((t, r) => t + (+r.shippingCharge || 0) + (+r.tariffChargesMoney || 0), 0));
    if (usd > 0 && (Math.abs((x.usd || 0) - usd) > 0.009 || Math.abs((x.ship || 0) - ship) > 0.009)) {
      x.usd = usd; x.ship = ship; x.auto = now; ch = true; out.synced++;
      L.book = await jlcBook(env, kv, "lead:" + L.id, { ...jlcClean(x), no: x.no }, { biz: "3D프린팅", what: "문의 " + (L.name || "") }).catch(() => null) || L.book; }
    if (rows.some((r) => r.payStatus && r.payStatus !== "paySuccess" || r.closeReason)) { x.jst = "JLC 취소 · 환불 확인 필요"; x.gone = 1; ch = true; }
    else if (!x.sent && calls < 30) {
      let low = 99, name = "";
      for (const r of rows) { const pr = await jlc(env, TDP.progress, { orderNo: r.orderNo }), steps = dataOf(pr); calls++;
        const last = jlcLast(steps);
        const p = last ? +last.progress : -1; if (p < low) { low = p; name = last ? last.progressName : ""; } }
      const jst = low >= JLC_GO ? "JLC 출발" : name ? "JLC " + name : "JLC 접수";
      if (jst !== x.jst) { x.jst = jst; x.jstAt = now; ch = true; }
      if (low < JLC_GO && x.stage !== "factory" && !x.stage) { x.stage = "factory"; ch = true; }
      if (["quoted", "paid"].includes(L.status) && low >= 0) { L.status = "making"; ch = true; }
      if (low >= JLC_GO) { // 출발: 국제 송장 · 배송사 · 도착 예정일
        x.sent = now; x.stage = "intl"; ch = true; out.sent++;
        const bn = rows[0].batchNum, dr = bn ? await jlc(env, TDP.detail, { batchNum: bn }) : null, d = dataOf(dr) || {}; calls++;
        const t = (d.tdpOrderDetail || []).find((r) => r.expressNo) || (d.tdpOrderDetail || [])[0] || {};
        if (t.expressNo && !x.track) x.track = String(t.expressNo).replace(/[^\w-]/g, "").slice(0, 40);
        if (!x.carrier) x.carrier = INTL_OF(t.freightModeName || "");
        if (!x.eta) x.eta = kday(now + 6 * 864e5); // JLC → 한국 보통 4~7일
        await ownerLater(env, `JLC ${x.no} 출발했어요 (3D 의뢰 · ${L.name || ""})${x.track ? ` 국제 송장 ${x.track}` : ""} — 손님 주문 조회에 '국제 배송 중'으로 저절로 보여요`, "inbox/" + L.id).catch(() => {});
      }
      const due = Math.max(...rows.map((r) => +r.deliveryTime || 0)); // JLC 가 약속한 출발 시각
      if (low < JLC_GO && due > 0 && now > due + 2 * 864e5 && !x.lateTold) { x.lateTold = now; ch = true; out.late++;
        await ownerLater(env, `JLC ${x.no} 이(가) 약속보다 2일 넘게 늦어요 (3D 의뢰 · ${L.name || ""}, 지금 '${name || "접수"}') — 손님께 미리 연락하면 좋아요`, "inbox/" + L.id).catch(() => {}); }
    }
    if (x.sent && !x.sent2 && L.ship && L.ship.no) { x.sent2 = now; ch = true; } // 국내 송장까지 들어가면 추적 끝
    if (ch) { L.ext = x; L.updatedAt = now; const { id, ...v } = L, c = (await kv.get("lead:" + id, "json").catch(() => null)) || v; // 확인하는 몇 초 사이 사람이 고친 것(입금 확인 · 모델링 · 메모)은 지킨다
      if (c.ext && c.ext.no !== x.no) continue;
      c.ext = x; if (v.book) c.book = v.book; if (L.status !== st0 && c.status === st0) c.status = L.status; c.updatedAt = now; L.status = c.status;
      await kv.put("lead:" + id, JSON.stringify(c), { expirationTtl: LEAD_TTL }); }
  }
  out.calls = Math.max(0, calls - calls0);
  return out;
}

// ── 3D 업무 현황 (관리자 '3D 업무 현황' 탭) ─────────────────────────────
// 문의함의 3D 의뢰만 모아 결제 · 모델링 · JLC 제작 · 배송을 한 화면에. 단계 나누기는 화면(admin/index.html 의 b3Stage)이 하고,
// 서버는 ① 견적서의 결제 기록 붙이기 ② JLC · 택배 새로 확인(읽기만, 돈이 나가는 주문은 안 함) ③ 계좌이체 입금 확인 · 되돌리기만 한다.
const P3B_MD = { todo: "모델링 필요", doing: "모델링 중", check: "손님 확인 중", done: "모델링 끝" };
const P3B_BANK = "계좌이체";
const P3B_SUB = { send: "맡기기 전", make: "제작 중", got: "받음" }; // 하청 업체 목록은 KV p3b:shops [{name, fdm}] — 업체 · 담당자 이름은 공개 저장소에 적지 않는다
// JLC 3D 주문 전부를 한 장으로 (KV p3b:jlc): 결제 전 · 제작 중 · 출발까지. 문의에 이어진 것은 jlcLeadSync 가 따로 보므로 여기서는 묻지 않고, 화면이 번호로 찾아 문의 줄 하나로 보여 준다
// 한 번에 JLC 에 묻는 횟수(budget)를 넘으면 오래 안 물어본 주문부터 다음 번에 이어서 묻는다. 읽기만 한다
const P3B_KIT = /^(?:JLC_)?[A-Z]{2}-\d{2}|^JLC_([A-Z]{2})_/;
const jlcTime = (v) => { if (v == null || v === "") return 0; const n = +v; if (n > 1e12) return n; if (n > 1e9) return n * 1000; return Date.parse(String(v).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? "" : "+08:00")) || 0; };
async function p3bSnap(env, kv, orders, all, now, budget = 30) {
  const prev = {}, link = {}, r2 = (v) => Math.round(v * 100) / 100, name = (x) => String(x.fileName || (x.productInfo || {}).fileName || "").slice(0, 80);
  for (const r of ((await kv.get("p3b:jlc", "json").catch(() => null)) || {}).rows || []) prev[r.no] = r;
  for (const o of orders) for (const f of [...(o.fabs || []), o.fab].filter(Boolean)) for (const n of [f.jno, f.no]) if (n) (link[n] = link[n] || new Set()).add(o.id);
  const own = new Set((await listJson(kv, "lead:", 500)).filter((l) => l.ext && l.ext.no && l.status !== "lost").map((l) => l.ext.no));
  const rows = [], parts = {};
  for (const B of all) {
    const at = Math.min(...B.xs.map((x) => jlcTime(x.createTime || x.payTime) || now)), nos = B.xs.map((x) => String(x.orderNo || "")).filter(Boolean), p = prev[B.no] || {};
    if (now - at > (B.wait ? 14 : 90) * 864e5) continue; // 담아 두고 결제하지 않은 오래된 것 · 석 달 지난 것은 뺀다
    const shop = [...new Set([B.no, ...nos].flatMap((n) => [...(link[n] || [])]))].slice(0, 5), kit = [...new Set(B.xs.map((x) => (P3B_KIT.test(name(x)) ? name(x).replace(/^JLC_/, "").slice(0, 2) : "")).filter(Boolean))];
    parts[B.no] = B.xs.slice(0, 60).map((x) => { const i = x.productInfo || {}, w = [x.resolveList || i.resolveList || []].flat().map((v) => String(typeof v === "string" ? v : pick(v || {}, /desc|msg|message|content|name/i) || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")).filter(Boolean).join(", ").slice(0, 160);
      return { o: String(x.orderNo || ""), f: name(x), m: String(i.materialName || "").slice(0, 40), c: String(i.materialColor || "").slice(0, 30), q: +i.quantity || 0, v: +i.modelVolume || 0, usd: +x.productFee || 0, ship: +x.shippingCharge || 0, tax: +x.tariffChargesMoney || 0, paid: jlcTime(x.payTime), ...(w ? { w } : {}) }; });
    rows.push({ no: B.no, nos, at, files: B.xs.slice(0, 3).map(name), n: B.xs.length, qty: B.xs.reduce((t, x) => t + (+(x.productInfo || {}).quantity || 0), 0), mat: String((B.xs[0].productInfo || {}).materialName || "").slice(0, 40), shop, kit,
      warn: parts[B.no].filter((x) => x.w).length, paid: Math.max(0, ...parts[B.no].map((x) => x.paid)), usd: r2(B.xs.reduce((t, x) => t + (+x.productFee || 0) + (+x.shippingCharge || 0) + (+x.tariffChargesMoney || 0), 0)), due: Math.max(0, ...B.xs.map((x) => jlcTime(x.deliveryTime))),
      pay: B.xs.every((x) => x.closeReason) ? "closed" : B.wait || B.xs.some((x) => x.payStatus && x.payStatus !== "paySuccess") ? "wait" : "paid", mine: own.has(B.no) || nos.some((n) => own.has(n)) ? 1 : 0,
      pg: p.pg || {}, jst: p.jst || "", jstAt: p.jstAt || 0, sent: p.sent || 0, sentAt: p.sentAt || 0, track: p.track || "", carrier: p.carrier || "", eta: p.eta || "", dAt: p.dAt || 0 });
  }
  const ask = async (path, body) => { budget--; try { const r = await jlc(env, path, body); return okOf(r) ? dataOf(r) : null; } catch { return null; } };
  const oldest = (r) => Math.min(...r.nos.map((n) => (r.pg[n] || [])[2] || 0));
  for (const r of rows.filter((r) => r.pay === "paid" && !r.mine && !r.sent && r.nos.length).sort((a, b) => oldest(a) - oldest(b) || b.at - a.at)) {
    const todo = r.nos.filter((n) => !((r.pg[n] || [])[0] >= JLC_GO)).sort((a, b) => ((r.pg[a] || [])[2] || 0) - ((r.pg[b] || [])[2] || 0)).slice(0, Math.max(0, budget));
    for (let i = 0; i < todo.length; i += 5) await Promise.all(todo.slice(i, i + 5).map(async (n) => { const st = await ask(TDP.progress, { orderNo: n }); if (!Array.isArray(st)) return;
      const last = jlcLast(st); r.pg[n] = [last ? +last.progress : -1, last ? String(last.progressName || "") : "", now, last ? jlcStepT(last) : 0]; }));
    const seen = r.nos.map((n) => r.pg[n]).filter(Boolean); if (!seen.length) continue;
    const low = seen.reduce((a, b) => (b[0] < a[0] ? b : a)), go = seen.length === r.nos.length && low[0] >= JLC_GO, jst = go ? "JLC 출발" : low[0] >= JLC_GO ? r.jst || "JLC 확인 중" : low[1] ? "JLC " + low[1] : "JLC 접수";
    if (jst !== r.jst) { const first = !r.jst; r.jst = jst; r.jstAt = first ? 0 : now; } // 처음 본 단계는 언제부터인지 모르므로 날짜를 적지 않는다
    if (go) { const t = Math.max(...seen.map((x) => x[3] || 0)); r.sent = 1; r.sentAt = t && t <= now ? t : r.jstAt; if (r.sentAt) r.eta = kday(r.sentAt + 6 * 864e5); }
  }
  for (const r of rows.filter((r) => r.sent && !r.track && !r.mine && now - r.dAt > 6 * 3600e3 && now - (r.sentAt || r.at) < 30 * 864e5)) { if (budget <= 0) break; // 출발했으면 국제 송장
    r.dAt = now; const d = (await ask(TDP.detail, { batchNum: r.no })) || {}, t = (d.tdpOrderDetail || []).find((x) => x.expressNo) || (d.tdpOrderDetail || [])[0] || {};
    r.track = String(t.expressNo || "").replace(/[^\w-]/g, "").slice(0, 40); r.carrier = INTL_OF(t.freightModeName || ""); }
  await kv.put("p3b:jlc", JSON.stringify({ at: now, cnt: all.length, rows: rows.sort((a, b) => b.at - a.at).slice(0, 80) }));
  await kv.put("p3b:jp", JSON.stringify(Object.fromEntries(rows.slice(0, 80).map((r) => [r.no, parts[r.no]]))));
}
// 줄을 펼쳤을 때: 그 JLC 주문의 부품마다 지금 단계 · 지나온 단계와 날짜 · 국제 배송 기록 (10분 안에 다시 펼치면 저장해 둔 것)
async function p3bDetail(env, kv, no, money, now) {
  const row = (((await kv.get("p3b:jlc", "json").catch(() => null)) || {}).rows || []).find((r) => r.no === no || (r.nos || []).includes(no)); if (!row) return { error: "이 JLC 주문을 아직 찾지 못했습니다. '새로 확인'을 누른 뒤 다시 펼쳐 주세요." };
  const key = "p3b:jd:" + row.no, old = (await kv.get(key, "json").catch(() => null)) || {}, parts = ((await kv.get("p3b:jp", "json").catch(() => null)) || {})[row.no] || [];
  let D = old;
  if (now - (old.at || 0) > 10 * 60e3 && row.pay === "paid" && jlcKeys(env)) {
    const st = { ...(old.st || {}) }, todo = parts.filter((p) => p.o && !((st[p.o] || [])[0] >= JLC_GO)).slice(0, 36); let steps = old.steps || [], low = 1e9, bad = 0, raw = old.raw || {};
    for (let i = 0; i < todo.length; i += 6) await Promise.all(todo.slice(i, i + 6).map(async (p) => { let a = null; try { const r = await jlc(env, TDP.progress, { orderNo: p.o }); a = okOf(r) ? dataOf(r) : null; if (!raw.step || a) raw.step = JSON.stringify(a || r.data).slice(0, 1500); } catch {}
      if (!Array.isArray(a)) { bad++; return; } const l = jlcLast(a), g = l ? +l.progress : -1; st[p.o] = [g, l ? String(l.progressName || "") : "", l ? jlcStepT(l) : 0];
      if (g < low) { low = g; steps = jlcDone(a).map((x) => ({ p: +x.progress || 0, n: String(x.progressName || ""), t: jlcStepT(x) })).sort((x, y) => x.p - y.p).slice(-15); } }));
    D = { at: now, st, steps, bad, raw };
    try { const r = await jlc(env, TDP.detail, { batchNum: row.no }), d = okOf(r) ? dataOf(r) : null; if (d) { const ds = d.tdpOrderDetail || [], t = ds.find((x) => x.expressNo) || ds[0] || {};
      D.track = String(t.expressNo || "").replace(/[^\w-]/g, "").slice(0, 40); D.mode = String(t.freightModeName || "").slice(0, 60); D.raw = { ...raw, detail: Object.keys(d).join(", ") + " / " + Object.keys(t).join(", ") }; } } catch {} // 원본 답에는 주소 · 이름이 있어 항목 이름만 남긴다
    await kv.put(key, JSON.stringify(D), { expirationTtl: 60 * 86400 });
  }
  const track = D.track || row.track || "", carrier = INTL_OF(D.mode || "") || row.carrier || "", it = ((await kv.get("p3b:itrk", "json").catch(() => null)) || {})[track], pg = row.pg || {};
  return { ok: true, no: row.no, at: D.at || 0, steps: D.steps || [], bad: D.bad || 0, track, carrier, mode: D.mode || "", ev: (it && it.ev) || [], raw: D.raw || {},
    parts: parts.map(({ usd, ship, tax, paid, ...p }) => { const s = (D.st || {})[p.o] || (pg[p.o] ? [pg[p.o][0], pg[p.o][1], pg[p.o][3]] : null); return { ...p, st: s ? s[1] || "접수" : "", go: s && s[0] >= JLC_GO ? 1 : 0, stAt: s ? s[2] : 0, ...(money ? { usd } : {}) }; }),
    ...(money ? { cost: { make: parts.reduce((t, p) => t + p.usd, 0), ship: parts.reduce((t, p) => t + p.ship, 0), tax: parts.reduce((t, p) => t + p.tax, 0), all: row.usd } } : {}) };
}
// 국제 배송 기록 (송장 번호마다 3시간에 한 번, KV p3b:itrk)
async function p3bIntl(env, kv, leads, now) {
  if (!trkDT(env)) return; const T = (await kv.get("p3b:itrk", "json").catch(() => null)) || {}, got = (await kv.get("p3b:jgot", "json").catch(() => null)) || {}, want = new Map();
  for (const l of leads) if (l.status === "making" && l.ext && l.ext.track && TRK_INTL[l.ext.carrier]) want.set(l.ext.track, l.ext.carrier);
  for (const r of ((await kv.get("p3b:jlc", "json").catch(() => null)) || {}).rows || []) if (r.track && TRK_INTL[r.carrier] && !got[r.no] && now - r.at < 60 * 864e5) want.set(r.track, r.carrier);
  const due = [...want].filter(([n]) => (T[n] || {}).code !== "DELIVERED" && now - ((T[n] || {}).at || 0) > 3 * 3600e3).slice(0, 8); if (!due.length) return;
  await Promise.all(due.map(async ([n, c]) => { const r = await trackFetch(env, c, n); T[n] = r ? { at: now, code: r.code, name: TRK_ST[r.code] || "", ev: r.ev.slice(-12) } : { ...(T[n] || {}), at: now }; }));
  await kv.put("p3b:itrk", JSON.stringify(Object.fromEntries(Object.entries(T).sort((a, b) => b[1].at - a[1].at).slice(0, 80))));
}
const qInfo = (q) => { const p = q.payment || {}; return { no: q.no, item: (q.items || [])[0] ? q.items[0].name + (q.items.length > 1 ? ` 외 ${q.items.length - 1}개` : "") : "", total: qdocSum(q).total, acceptedAt: q.acceptedAt || 0, paidAt: q.paidAt || 0, viewedAt: q.viewedAt || 0, method: q.paidAt ? p.method || "카드" : "", bank: !!(q.paidAt && !p.key), receipt: p.receipt || "", end: q.at + (q.validDays || 14) * 864e5 }; }; // 관리자에 보여 줄 견적서 상태 (본 때 · 결제 · 기한)
async function p3bInfo(env, kv, rows, money) { // 문의 줄에 견적서 결제 기록(q)을 붙이고 JLC 마지막 확인 시각을 준다
  const want = rows.filter((l) => l.qdoc && is3dLead(l) && l.status !== "lost");
  for (let i = 0; i < want.length; i += 25) await Promise.all(want.slice(i, i + 25).map(async (l) => { const q = await kv.get("qdoc:" + l.qdoc, "json").catch(() => null); if (q) l.q = qInfo(q); }));
  const s = (await kv.get("p3b:jlc", "json").catch(() => null)) || { at: 0, rows: [] }, got = (await kv.get("p3b:jgot", "json").catch(() => null)) || {};
  s.rows = s.rows.map(({ pg, dAt, usd, ...r }) => ({ ...r, ...(money ? { usd } : {}), ask: pg ? Object.keys(pg).length : 0, got: got[r.no] || 0, done: got[r.no] || (r.sent && Date.now() - (r.sentAt || r.at) > 30 * 864e5) ? 1 : 0 }));
  return { shops: (await kv.get("p3b:shops", "json").catch(() => null)) || [], at: s.at, cnt: s.cnt, jlc: s.rows, on: jlcKeys(env), trk: trkOn(env), itrk: Object.fromEntries(Object.entries((await kv.get("p3b:itrk", "json").catch(() => null)) || {}).map(([n, x]) => { const e = (x.ev || [])[(x.ev || []).length - 1] || {}; return [n, { code: x.code || "", name: x.name || "", t: e.t || "", d: e.d || "", l: e.l || "" }]; })), dt: trkDT(env), err: s.err || "" };
}
async function p3Board(env, kv, b, only3d, now = Date.now(), money = false) {
  if (!kv) return { error: "저장 공간이 없습니다." };
  if (b.op === "jd") return /^[\w-]{2,40}$/.test(String(b.no || "")) ? p3bDetail(env, kv, String(b.no), money, now) : { error: "JLC 주문을 찾지 못했습니다." };
  if (b.op === "sync") { // 지금 확인: 1분에 한 번만 (여러 기기에서 열어 두어도 JLC 를 자주 부르지 않게)
    const last = (await kv.get("p3b:jlc", "json").catch(() => null)) || { at: 0, rows: [] };
    if (now - (+(await kv.get("p3b:lock")) || 0) < (b.now ? 5e3 : 60e3)) return { ok: true, skip: true, at: last.at };
    await kv.put("p3b:lock", String(now), { expirationTtl: 120 });
    const all = await listJson(kv, "lead:", 500), out = { ok: true, at: now };
    if (jlcKeys(env)) { const jl = await jlcOrderMap(env);
      if (jl.error) { out.error = "JLC 에서 주문을 받아 오지 못했습니다: " + jl.error; out.at = last.at; await kv.put("p3b:jlc", JSON.stringify({ ...last, err: out.error })); }
      else { out.leads = await jlcLeadSync(env, kv, all.filter(jlcLeadWant), jl.map, now).catch(() => "error"); await p3bSnap(env, kv, await listJson(kv, "shop:o:", 500), jl.all, now, 38 - ((out.leads && out.leads.calls) || 0)); } }
    await p3bIntl(env, kv, all, now).catch(() => {});
    if (trkOn(env)) for (const l of all.filter((l) => l.status === "shipped" && is3dLead(l) && l.ship && TRK_ID[l.ship.carrier] && l.ship.no && (l.trk || {}).code !== "DELIVERED" && now - (l.trkAt || 0) > 10 * 60e3).slice(0, 15)) {
      const r = await trackFetch(env, l.ship.carrier, l.ship.no); if (!r) continue;
      const c = await kv.get("lead:" + l.id, "json"); if (!c || !c.ship || c.ship.no !== l.ship.no) continue;
      const e = r.ev[r.ev.length - 1]; c.trkAt = now; c.trk = { code: r.code, name: TRK_ST[r.code] || "", at: e ? e.t : "", d: e ? e.d : "" }; await kv.put("lead:" + l.id, JSON.stringify(c), { expirationTtl: LEAD_TTL }); }
    return out;
  }
  if (b.op === "jgot") { // JLC 물건 받음 · 되돌리기 (문의에 이어지지 않은 주문)
    const no = String(b.no || ""); if (!/^[\w-]{2,40}$/.test(no)) return { error: "JLC 주문을 찾지 못했습니다." };
    const g = (await kv.get("p3b:jgot", "json").catch(() => null)) || {}; if (b.un) delete g[no]; else g[no] = now;
    await kv.put("p3b:jgot", JSON.stringify(Object.fromEntries(Object.entries(g).sort((a, c) => c[1] - a[1]).slice(0, 300)))); return { ok: true };
  }
  if (b.op === "shop") { // 맡기는 곳 넣기 · 고치기 · 빼기 (del)
    const name = String(b.name || "").replace(/[\r\n<>]/g, " ").trim().slice(0, 40); if (!name) return { error: "업체 이름을 넣어 주세요." };
    let list = ((await kv.get("p3b:shops", "json").catch(() => null)) || []).filter((x) => x.name !== name);
    if (!b.del) { if (b.fdm) list = list.map((x) => ({ ...x, fdm: 0 })); list = [...list, { name, fdm: b.fdm ? 1 : 0, phone: String(b.phone || "").replace(/[^\d+-]/g, "").slice(0, 20), email: /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(String(b.email || "").trim()) ? String(b.email).trim().slice(0, 80) : "" }].slice(-20); }
    await kv.put("p3b:shops", JSON.stringify(list)); return { ok: true, shops: list };
  }
  const id = String(b.id || ""); if (!/^[\w-]{6,40}$/.test(id)) return { error: "문의를 찾지 못했습니다." };
  const L = await kv.get("lead:" + id, "json"); if (!L || (only3d && !is3dLead(L))) return { error: "문의를 찾지 못했습니다." };
  const q = L.qdoc ? await kv.get("qdoc:" + L.qdoc, "json").catch(() => null) : null;
  const save = async () => { L.updatedAt = now; await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); if (q) await kv.put("qdoc:" + L.qdoc, JSON.stringify(q), { expirationTtl: LEAD_TTL }); return { ok: true, lead: { id, ...L } }; };
  if (b.op === "bank") { // 계좌이체 입금 확인: 견적서도 '결제 완료'로 바꿔 손님이 카드로 한 번 더 결제하지 못하게 한다
    if (q && q.paidAt) return { error: "이미 결제가 확인된 견적입니다. 화면을 새로 고쳐 주세요." };
    if (!["new", "quoted", "accepted"].includes(L.status)) return { error: "이미 결제 다음 단계입니다. 화면을 새로 고쳐 주세요." };
    L.bankFrom = L.status; L.status = "paid"; L.payHow = "bank"; L.paidAt = now; L.acceptedAt = L.acceptedAt || now;
    if (q) { q.bankAcc = q.acceptedAt || 0; q.acceptedAt = q.acceptedAt || now; q.paidAt = now; q.payment = { method: P3B_BANK, approvedAt: new Date(now).toISOString() }; if (!L.amount) L.amount = qdocSum(q).total; }
    return save();
  }
  if (b.op === "unbank") { // 잘못 눌렀을 때 되돌리기 (카드 결제는 여기서 못 되돌린다)
    if (L.payHow !== "bank" || L.status !== "paid" || (q && q.payment && q.payment.key)) return { error: "되돌릴 수 있는 입금 확인이 아닙니다." };
    L.status = L.bankFrom || "accepted"; delete L.payHow; delete L.paidAt; if (L.status !== "accepted") delete L.acceptedAt; delete L.bankFrom;
    if (q) { q.acceptedAt = q.bankAcc || 0; if (!q.acceptedAt) delete q.acceptedAt; delete q.paidAt; delete q.payment; delete q.bankAcc; }
    return save();
  }
  return { error: "모르는 요청입니다." };
}

// ══ 세금 자동화 (매일 정기 작업) ══════════════════════════════════════════════
// 1) 신고 · 납부 마감 14일 · 3일 전과 당일에 사장님 휴대폰 알림 (장부로 낸 대략의 금액과 함께)
// 2) 매달 2일부터: 지난달 토스 결제 수수료(결제 금액 − 실제 입금액)를 장부 '매입'으로 한 줄 기록 (토스가 매달 수수료 세금계산서를 발행)
// 과세 유형 · 켜고 끄기는 관리자 → 세금 계산 탭에서 정하고 장부(admin:ledger)의 tax 에 함께 저장된다.
function taxDue(y, type) { // [마감일, 이름, 대상 기간 시작, 끝, 종류]
  const D = [[`${y}-01-25`, type === "simple" ? `${y - 1}년 부가세 신고 · 납부 (간이과세자, 1년치)` : `${y - 1}년 2기 부가세 확정 신고 · 납부 (7~12월)`, type === "simple" ? `${y - 1}-01-01` : `${y - 1}-07-01`, `${y - 1}-12-31`, "vat"],
    [`${y}-05-31`, `${y - 1}년 종합소득세 신고 · 납부`, `${y - 1}-01-01`, `${y - 1}-12-31`, "inc"]];
  if (type !== "simple") D.push([`${y}-04-25`, `${y}년 1기 부가세 예정고지 납부 (세무서 고지서가 왔을 때만)`, "", "", "pre"], [`${y}-07-25`, `${y}년 1기 부가세 확정 신고 · 납부 (1~6월)`, `${y}-01-01`, `${y}-06-30`, "vat"],
    [`${y}-10-25`, `${y}년 2기 부가세 예정고지 납부 (세무서 고지서가 왔을 때만)`, "", "", "pre"]);
  return D.sort((a, b) => a[0].localeCompare(b[0]));
}
function taxEst(rows, from, to, T, kind) { // 장부만으로 낸 대략의 금액 (세무 신고서가 아님)
  const rs = (rows || []).filter((r) => r.date >= from && r.date <= to), sum = (f, g) => rs.filter(f).reduce((t, r) => t + g(r), 0);
  const proof = (r) => ["tax_invoice", "card", "cash_receipt"].includes(r.evidence), sale = (r) => r.kind === "sale";
  if (kind === "inc") { const rev = sum(sale, (r) => r.supply), exp = sum((r) => !sale(r), (r) => r.supply); return `장부 기준 매출 ${won0(rev)}원 · 경비 ${won0(exp)}원 · 남은 돈 ${won0(rev - exp)}원`; }
  if (T.type === "simple") { const all = sum(sale, (r) => r.supply + r.vat), due = Math.max(0, all * ((+T.rate || 20) / 100) * 0.1 - sum((r) => r.kind === "buy" && proof(r), (r) => r.supply + r.vat) * 0.005);
    return `장부 기준 매출 ${won0(all)}원 · 낼 부가세 약 ${won0(due)}원${all < 48e6 ? " (연 매출 4,800만 원 미만이면 납부 면제일 수 있음)" : ""}`; }
  const sv = sum(sale, (r) => r.vat), bv = sum((r) => r.kind === "buy" && !r.nodeduct && proof(r), (r) => r.vat), card = T.card === false ? 0 : Math.min(sum((r) => sale(r) && ["card", "cash_receipt", "platform"].includes(r.evidence), (r) => r.supply + r.vat) * 0.013, Math.max(0, sv - bv));
  return `장부 기준 받은 부가세 ${won0(sv)}원 − 낸 부가세 ${won0(bv)}원${card ? ` − 카드 매출 공제 ${won0(card)}원` : ""} = 낼 부가세 약 ${won0(sv - bv - card)}원`;
}
const ymEnd = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
async function tossSettle(env, from, to) { // 토스 정산 내역 (매출일 기준, 실제 키만 · 시험 키는 건너뜀) → { rows } · { none } · null(실패 → 다음에 다시)
  const keys = [...new Set([env.SHOP_TOSS_SECRET_KEY, env.TOSS_SECRET_KEY, env.SHOP_TOSS_WIDGET_SECRET_KEY].map((k) => String(k || "").trim()).filter((k) => k && !k.startsWith("test_")))];
  if (!keys.length) return { none: true, rows: [] };
  const rows = [];
  for (const k of keys) for (let page = 1; page <= 20; page++) {
    const r = await fetch(`${TG_TOSS}/v1/settlements?startDate=${from}&endDate=${to}&page=${page}&size=5000`, { headers: { authorization: "Basic " + btoa(k + ":") } });
    if (!r.ok) return null;
    const a = await r.json().catch(() => null); if (!Array.isArray(a)) return null;
    rows.push(...a); if (a.length < 5000) break;
  }
  return { rows };
}
async function tossFees(env, ym) { // 지난달 토스 정산 — 수수료 = 결제 금액 − 입금액
  const S = await tossSettle(env, ym + "-01", ymEnd(ym)); if (!S) return null; if (S.none) return { ym, none: true };
  let fee = 0, n = 0, amt = 0;
  for (const s of S.rows) { const A = +s.amount; if (!isFinite(A)) continue;
    const f = isFinite(+s.payOutAmount) && s.payOutAmount != null ? A - +s.payOutAmount : isFinite(+s.fee) ? +s.fee : NaN; if (!isFinite(f)) continue;
    fee += f; amt += A; n++; }
  return { ym, fee: Math.round(fee), amt: Math.round(amt), n };
}
// 토스 ↔ 장부 대조: 그달 토스가 받은 결제(주문 번호별)마다 장부 카드 매출(메모 '토스 결제 <주문 번호>')이 있는지 본다.
// 없으면 '빠진 돈'(예: 3D 도구 구독 결제처럼 장부에 저절로 안 적히던 것), 있는데 금액이 다르면 '금액 다름'. 취소 · 환불은 대조하지 않는다.
// fix 면 빠진 것을 매출로 채운다(auto "rec:<주문 번호>", 50건 넘으면 이상한 일이라 채우지 않고 알리기만).
const RECON_BIZ = (oid) => (/^SHOP-/.test(oid) ? "쇼핑몰 아득 · 온등" : /^Q/.test(oid) ? "3D 프린팅 견적" : "3D 도구 구독");
async function tossRecon(env, ym, fix = false, now = Date.now()) {
  const kv = store(env), end = ymEnd(ym); if (!kv) return { ym, error: "kv" };
  const S = await tossSettle(env, ym + "-01", end).catch(() => null);
  if (!S) return { ym, error: "toss", message: "토스에서 정산 내역을 받지 못했습니다. 잠시 뒤 다시 해 보고, 그래도 같으면 설정 · 백업의 '토스 키 확인'을 눌러 보세요." };
  if (S.none) return { ym, none: true, message: "실제 토스 결제 열쇠가 없어 대조할 수 없습니다(시험 키는 건너뜁니다)." };
  const pay = new Map(); let amt = 0;
  for (const s of S.rows) { const A = +s.amount, o = String(s.orderId || ""); if (!o || !isFinite(A) || A <= 0) continue;
    const g = pay.get(o) || { oid: o, amt: 0, date: String(s.approvedAt || s.soldDate || "").slice(0, 10) || end, method: String(s.method || "") }; g.amt += A; pay.set(o, g); amt += A; }
  const L = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] }, got = new Map();
  for (const r of L.rows) { const m = r.kind === "sale" && String(r.memo || "").match(/^토스 결제 ([\w-]+)/); if (m) got.set(m[1], (got.get(m[1]) || 0) + (+r.supply || 0) + (+r.vat || 0)); }
  const missing = [], diff = [];
  for (const g of pay.values()) { const have = got.get(g.oid) || 0; if (!have) missing.push(g); else if (Math.abs(have - g.amt) >= 1) diff.push({ ...g, ledger: have }); }
  let fixed = 0;
  if (fix && missing.length && missing.length <= 50) {
    for (const g of missing) { if (L.rows.some((r) => r.auto === "rec:" + g.oid)) continue; const supply = Math.round(g.amt / 1.1);
      L.rows.push({ id: crypto.randomUUID(), date: /^\d{4}-\d\d-\d\d$/.test(g.date) ? g.date : end, kind: "sale", biz: RECON_BIZ(g.oid), partner: "", item: `토스 결제 ${g.oid} (장부에 빠져 있던 것)`, supply, vat: g.amt - supply,
        evidence: "card", nodeduct: false, memo: "토스 결제 " + g.oid + " · 토스 정산 대조로 채움", at: now, auto: "rec:" + g.oid }); fixed++; }
    if (fixed) { const prev = await kv.get("admin:ledger"); if (prev) await kv.put("admin:ledger:prev", prev); await kv.put("admin:ledger", JSON.stringify(L)); } }
  return { ym, n: pay.size, amt: Math.round(amt), missing: missing.map((g) => ({ ...g, biz: RECON_BIZ(g.oid) })), diff, fixed, many: missing.length > 50 };
}
// ══ 매주 자동 백업 (정기 작업이 6.5일마다 한 번, KV bk:<날짜> 91일 보관) ══════════════════════
// 장부 · 문의함 · 견적서 · 쇼핑몰 주문 · 상품 · 원가표 · 후기 · 설정을 JSON 하나로. 사진 · 모델 파일 같은 큰 파일은 담지 않는다.
const BK_ONE = ["admin:ledger", "admin:bank", "admin:price", "admin:quote", "shop:cfg", "shop:cpn", "shop:set", "shop:mat", "shop:buy", "shop:kitin", "shop:actual", "shop:kakao", "shop:ptime", "jlc:usd"];
const BK_PRE = ["lead:", "qdoc:", "shop:o:", "shop:p:", "prod:", "shop:r:", "p3:r:"], BK_MAX = 700;
async function bkAuto(env, now = Date.now(), force = false) {
  const kv = store(env); if (!kv) return { on: false };
  if (!force && now - +((await kv.get("bk:last")) || 0) < 6.5 * 864e5) return { skip: true };
  const S = { v: 1, at: now, k: {} }; let n = 0, partial = false;
  for (const k of BK_ONE) { const v = await kv.get(k, "json").catch(() => null); if (v != null) { S.k[k] = v; n++; } }
  for (const pre of BK_PRE) { const names = []; let c;
    do { const pg = await kv.list({ prefix: pre, cursor: c }); for (const x of pg.keys) names.push(x.name); c = pg.list_complete ? null : pg.cursor; } while (c && names.length < 5000);
    for (const nm of names.sort().reverse()) { if (n >= BK_MAX) { partial = true; break; } const v = await kv.get(nm, "json").catch(() => null); if (v != null) { S.k[nm] = v; n++; } } }
  const body = JSON.stringify(S); if (body.length > 20e6) return { error: "big" };
  const d = kday(now); await kv.put("bk:" + d, body, { expirationTtl: 91 * 86400, metadata: { n, size: body.length, partial } }); await kv.put("bk:last", String(now));
  if (partial) await ownerLater(env, `주간 백업: 자료가 많아 ${n}건까지만 담았어요. 관리자 → 설정 → '백업'에서 내려받아 따로 보관하세요.`, "set/backup").catch(() => {});
  return { d, n, size: body.length, partial };
}
async function taxAuto(env, now = Date.now()) {
  const kv = store(env); if (!kv) return { on: false };
  const L = (await kv.get("admin:ledger", "json")) || null, T = (L && L.tax) || {}, type = T.type === "simple" ? "simple" : "general", today = kday(now), y = +today.slice(0, 4), out = { sent: [] };
  if (T.remind !== false) for (const yy of [y, y + 1]) for (const [due, name, from, to, kind] of taxDue(yy, type)) {
    const d = Math.round((Date.parse(due) - Date.parse(today)) / 864e5); if (![14, 3, 0].includes(d)) continue;
    const k = `tax:rem:${due}:${d}`; if (await kv.get(k)) continue; await kv.put(k, "1", { expirationTtl: 40 * 86400 });
    const est = from && L ? " · " + taxEst(L.rows, from, to, T, kind) : "";
    await (d ? ownerLater : ownerAlert)(env, `${d ? "" : "🚨 "}세금 ${d ? `마감 ${d}일 전` : "오늘 마감"} · ${name} · ${+due.slice(5, 7)}월 ${+due.slice(8)}일까지(주말 · 공휴일이면 다음 평일)${est}. 카드 · 토스 결제 매출은 홈택스에 이미 들어가 있어요. 신고 자료는 아래를 누르면 열려요.`, "tax/doc").catch(() => {});
    out.sent.push(k);
  }
  if (L && T.fee !== false && +today.slice(8) >= 2) { // 지난달 토스 수수료 → 장부 매입 1줄
    const pm = new Date(Date.UTC(y, +today.slice(5, 7) - 2, 1)).toISOString().slice(0, 7), k = "tax:fee:" + pm;
    if (!(await kv.get(k))) { const f = await tossFees(env, pm).catch(() => null);
      if (f) { await kv.put(k, JSON.stringify(f), { expirationTtl: 400 * 86400 }); out.fee = f;
        if (f.fee > 0) { const L2 = (await kv.get("admin:ledger", "json")) || L, supply = Math.round(f.fee / 1.1), last = new Date(Date.UTC(+pm.slice(0, 4), +pm.slice(5), 0)).toISOString().slice(0, 10);
          if (!L2.rows.some((r) => r.auto === "fee:" + pm)) { L2.rows.push({ id: crypto.randomUUID(), date: last, kind: "buy", biz: "공통", partner: "토스페이먼츠", item: `${+pm.slice(5)}월 카드 · 간편결제 수수료 (${f.n}건, 결제 ${won0(f.amt)}원)`, supply, vat: f.fee - supply, evidence: "tax_invoice", nodeduct: false, memo: "정기 작업이 토스 정산 자료로 자동 기록 — 토스가 보내는 수수료 세금계산서 금액과 같은지 확인", auto: "fee:" + pm, at: now });
            const prev = await kv.get("admin:ledger"); if (prev) await kv.put("admin:ledger:prev", prev); await kv.put("admin:ledger", JSON.stringify(L2));
            await ownerLater(env, `장부: ${+pm.slice(5)}월 토스 결제 수수료 ${won0(f.fee)}원(부가세 ${won0(f.fee - supply)}원 포함, ${f.n}건)을 매입으로 적었어요. 토스가 보낸 수수료 세금계산서와 금액이 같은지만 봐 주세요.`, "list").catch(() => {}); } } } }
  }
  if (L && T.recon !== false && +today.slice(8) >= 3) { // 지난달 토스 ↔ 장부 대조 (한 달에 한 번)
    const pm = new Date(Date.UTC(y, +today.slice(5, 7) - 2, 1)).toISOString().slice(0, 7), k = "tax:rec:" + pm;
    if (!(await kv.get(k))) { const R = await tossRecon(env, pm, true, now).catch(() => null);
      if (R && !R.error) { await kv.put(k, JSON.stringify({ n: R.n || 0, miss: (R.missing || []).length, diff: (R.diff || []).length, fixed: R.fixed || 0 }), { expirationTtl: 400 * 86400 }); out.recon = { n: R.n, miss: (R.missing || []).length, fixed: R.fixed };
        if ((R.missing || []).length || (R.diff || []).length) await ownerLater(env, `장부 대조 ${+pm.slice(5)}월: 토스 결제 ${R.n}건 중 장부에 없던 ${R.missing.length}건${R.fixed ? `(${R.fixed}건은 매출로 채웠어요)` : R.many ? "(너무 많아 채우지 않았어요)" : ""}${R.diff.length ? ` · 금액이 다른 ${R.diff.length}건` : ""} — 관리자 → 장부 → '토스 대조'에서 확인하세요.`, "tax/recon").catch(() => {}); } }
  }
  return out;
}

const r2 = (v) => Math.round(v * 100) / 100;
// 상품 1개를 팔 때 드는 부자재 값(원): 값 ÷ 묶음 양 × 쓰는 양 (주문마다 쓰는 것도 1개 주문으로 보고 넣음)
const matPer = (M, sku) => Math.round(Object.values(M || {}).reduce((t, m) => t + (m.pack > 0 && m.price > 0 ? (m.price / m.pack) * matUse(m, [{ sku, qty: 1 }]) : 0), 0));
function matUse(m, items) {
  const P = m.per || {}, S = P.sku || {}; let q = +P.order || 0;
  for (const i of shopFlat(items)) q += i.qty * ((+P.item || 0) + (+P[/^ADEUK/.test(i.sku) ? "adeuk" : /^ONDEUNG/.test(i.sku) ? "ondeung" : "-"] || 0) + (+S[i.sku] || 0));
  return r2(q);
}
function matStat(m, now = Date.now()) { // → { daily 하루 평균, days 며칠치(null = 아직 모름), need 주문할 때인가, buy 권하는 양 }
  const cut = kday(now - 30 * 864e5), used = Object.entries(m.u || {}).filter(([d]) => d > cut).reduce((t, [, q]) => t + q, 0);
  const span = Math.min(30, Math.max(7, (now - (m.at0 || now)) / 864e5)), daily = used / span, days = daily > 0 ? Math.floor(m.stock / daily) : null;
  const need = m.nc ? false : m.stock <= (m.low || 0) || (days != null && days <= (m.lead || 0) + 3), pack = m.pack > 0 ? m.pack : 1;
  const want = daily * ((m.lead || 0) + 30) + (m.low || 0) - m.stock; // 주문해서 받을 때까지 + 30일 쓸 양
  return { daily: r2(daily), days, need, buy: need ? Math.max(pack, Math.ceil(Math.max(0, want) / pack) * pack) : 0 };
}
const matList = (M, now = Date.now()) => Object.entries(M).map(([id, m]) => ({ id, ...m, ...matStat(m, now) })).sort((a, b) => b.need - a.need || String(a.name).localeCompare(String(b.name), "ko"));
async function matTake(kv, o, now = Date.now()) { // 결제된 주문 하나 → 부자재를 빼고, 새로 '주문할 때'가 된 것의 알림 문구를 돌려준다
  const M = await matGet(kv), out = [], used = {}, d = kday(now), cut = kday(now - 40 * 864e5);
  for (const [id, m] of Object.entries(M)) {
    const q = matUse(m, o.items); if (!(q > 0)) continue; // matUse 가 세트를 펼친다
    m.stock = r2(Math.max(0, m.stock - q)); m.u = m.u || {}; m.u[d] = r2((m.u[d] || 0) + q); for (const k of Object.keys(m.u)) if (k < cut) delete m.u[k];
    used[id] = q;
    const s = matStat(m, now);
    if (s.need && !m.alertAt) { m.alertAt = now; out.push(`${m.name} ${m.stock}${m.unit || ""} 남음${s.days != null ? ` (약 ${s.days}일치${m.lead ? `, 주문하면 ${m.lead}일` : ""})` : ""}${s.buy ? ` · ${s.buy}${m.unit || ""} 사면 한 달 넉넉` : ""}${m.url ? " " + m.url : ""}`); }
  }
  if (Object.keys(used).length) { await kv.put("shop:mat", JSON.stringify(M)); o.mat = used; }
  return out;
}
async function matBack(kv, used) { // 제작 전 전액 취소 → 뺀 부자재를 되돌린다
  const M = await matGet(kv), d = kday(Date.now());
  for (const [id, q] of Object.entries(used || {})) { const m = M[id]; if (!m) continue; m.stock = r2(m.stock + q); if (m.u && m.u[d]) m.u[d] = r2(Math.max(0, m.u[d] - q)); }
  await kv.put("shop:mat", JSON.stringify(M));
}
function matClean(b, old = {}) {
  const n = (v, hi = 1e7) => r2(Math.max(0, Math.min(hi, +v || 0))), s = (v, m) => String(v ?? "").trim().slice(0, m), sku = {}, url = s(b.url, 400);
  for (const [k, v] of Object.entries((b.per && b.per.sku) || {}).slice(0, 300)) { const kk = String(k).replace(/[^\w-]/g, "").slice(0, 60); if (kk && +v > 0) sku[kk] = n(v, 1e5); }
  const m = { name: s(b.name, 60) || "이름 없는 부자재", unit: s(b.unit, 8) || "개", stock: n(b.stock), low: n(b.low), lead: Math.round(n(b.lead, 90)), vendor: s(b.vendor, 40), url: /^https:\/\/\S+$/.test(url) ? url : "",
    pack: n(b.pack), price: Math.round(n(b.price, 1e8)), memo: s(b.memo, 200),
    per: { order: n(b.per?.order, 1e4), item: n(b.per?.item, 1e4), adeuk: n(b.per?.adeuk, 1e5), ondeung: n(b.per?.ondeung, 1e5), sku }, u: old.u || {}, ins: old.ins || [], at0: old.at0 || Date.now(), at: Date.now() };
  m.alertAt = old.alertAt && matStat(m).need ? old.alertAt : 0; // 넉넉해지면 다음에 다시 알릴 수 있게
  return { id: /^[\w-]{4,30}$/.test(b.id || "") ? b.id : "m" + Date.now().toString(36) + rid(4).toLowerCase(), m };
}
// ── 후기 감사 쿠폰: 후기를 남기면 한 번 쓰는 코드를 만들어 바로 보여 준다 (설정에서 금액이 0 이면 안 만듦) ──
const rvCpnOut = (code, c) => ({ code, until: c.until, label: c.type === "pct" ? c.v + "% 할인" : won0(c.v) + "원 할인", used: (c.used || 0) > 0 });
async function rvCpnMake(kv, oid, now = Date.now()) {
  const R = ((await shopPubGet(kv)).cfg || {}).rvCpn || {}; if (!(R.v > 0)) return null;
  const C = (await kv.get("shop:cpn", "json")) || {}, cut = kday(now - 30 * 864e5);
  for (const [k, c] of Object.entries(C)) if (c.auto && c.until && c.until < cut) delete C[k]; // 기한이 한 달 넘게 지난 자동 쿠폰은 치운다
  let code; do code = "THX" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join(""); while (C[code]);
  C[code] = { type: R.type === "pct" ? "pct" : "won", v: R.v, min: 0, until: kday(now + (R.days || 60) * 864e5), max: 1, on: true, used: 0, at: now, memo: "후기 감사 · " + oid, auto: 1 };
  await kv.put("shop:cpn", JSON.stringify(C));
  return rvCpnOut(code, C[code]);
}
// ── 할인 쿠폰: KV shop:cpn = { CODE: { type "won"|"pct", v, min 최소 주문, until 마지막 날, max 최대 사용(0=무제한), used, on } } ──
const cpnNorm = (c) => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
const bundleDisc = (cfg, qty, sub) => { const B = cfg.bundle || {}; return B.n > 1 && B.pct > 0 && qty >= B.n ? Math.floor((sub * B.pct) / 1000) * 10 : 0; };
function cpnDisc(c, sub, now = Date.now()) { // → { disc } 또는 { error: 손님에게 보일 말 }
  if (!c || !c.on) return { error: "쓸 수 없는 쿠폰 코드예요." };
  if (c.until && new Date(now + 9 * 3600e3).toISOString().slice(0, 10) > c.until) return { error: "기간이 끝난 쿠폰이에요." };
  if (c.max && (c.used || 0) >= c.max) return { error: "모두 쓰인 쿠폰이에요." };
  if (c.min && sub < c.min) return { error: `상품 금액 ${won0(c.min)}원 이상일 때 쓸 수 있어요.` };
  const d = c.type === "pct" ? Math.floor((sub * c.v) / 1000) * 10 : c.v; // 퍼센트 할인은 10원 단위로 내림
  return { disc: Math.max(0, Math.min(sub, Math.round(d))) };
}
async function shopResume(req, env, url) { // 결제 안 한 주문 알림의 '이어서 주문하기' — 장바구니와 받는 분 정보를 돌려준다 (주문 열쇠가 맞을 때만)
  const kv = store(env), id = url.searchParams.get("o") || "", t = url.searchParams.get("t") || "";
  if (!kv || shopBusy(req, 20) || !SHOP_NO.test(id)) return J({ ok: false });
  const o = await kv.get("shop:o:" + id, "json"); if (!o || o.status !== "pending" || !t || !same(String(o.tok || ""), t)) return J({ ok: false });
  return J({ ok: true, items: o.items.map((i) => ({ sku: i.sku, o: i.option || "", q: i.qty, ...(i.np ? { np: 1 } : {}), ...(i.enx ? { en: i.enx } : {}) })), buyer: o.to ? { ...o.to, email: o.buyer.email || "" } : o.buyer, gift: o.gift ? { ...o.gift, from: o.buyer.name, phone: o.buyer.phone } : null, zip: o.zip || "", addr1: o.addr1 || "", addr2: o.addr2 || "", memo: o.memo || "", coupon: o.coupon || "" });
}
async function shopCoupon(req, env, url) { // 장바구니 '적용' 단추 — 쿠폰 규칙만 알려 주고 할인 금액은 화면이 같은 식으로 계산한다
  const kv = store(env); if (!kv) return J({ ok: false, message: "지금은 쿠폰을 쓸 수 없어요." });
  if (shopBusy(req, 20)) return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." });
  const code = cpnNorm(url.searchParams.get("code")), c = ((await kv.get("shop:cpn", "json")) || {})[code], r = cpnDisc(c, 1e9);
  if (r.error) return J({ ok: false, message: r.error });
  return J({ ok: true, code, type: c.type, v: c.v, min: c.min || 0 });
}
// ── 교환 · 반품 신청 (주문 조회 화면) — 받은 날부터: 단순 변심 7일 · 파손 · 누락 · 다른 상품 3개월 (마지막 날은 한국 시간 밤 12시까지) ──
const SHOP_RET = { defect: "파손 · 누락 · 다른 상품", exchange: "교환", change: "단순 변심 반품" };
const SHOP_WANT = { parts: "부품만 새로 받기", swap: "전체 교환", refund: "환불" }; // 아득: 상품에 문제가 있을 때 손님이 고르는 해결 방법
const retEnd = (t, days, months = 0) => { const d = new Date((t || 0) + 9 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate() + days + 1) - 9 * 3600e3; };
const RET_FEE = 10000; // 단순 변심 반품에서 뺄 수 있는 택배비 한도 (실제 낸 금액만)
const shopCanReturn = (o, now = Date.now()) => o.src === "shop" && !o.ret && !["canceled", "refunded"].includes(o.status) && (o.status === "shipped" || (o.status === "done" && now < retEnd(o.doneAt, 0, 3)));
async function shopReturn(req, env) {
  const kv = store(env); if (!kv) return J({ ok: false, message: "지금은 신청할 수 없어요. 연락 주세요." });
  if (shopBusy(req, 10)) return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." });
  const b = await req.json().catch(() => ({})), f = await shopFind(kv, b), now = Date.now();
  if (!f) return J({ ok: false, message: "주문을 찾지 못했어요." });
  if (f.o.ret) return J({ ok: false, message: "이미 신청을 받았어요. 곧 연락드릴게요." });
  if (!shopCanReturn(f.o, now)) return J({ ok: false, message: `이 주문은 여기서 신청할 수 없어요. ${ORG.phone} 로 연락 주세요.` });
  const k = SHOP_RET[b.kind] ? b.kind : "defect", why = String(b.reason || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (k !== "defect" && enLock(f.o) && enAll(f.o)) return J({ ok: false, message: "이름을 새긴 키트는 마음이 바뀐 교환과 반품을 받을 수 없어요. 글자가 틀렸거나 상품에 문제가 있으면 '부품이 깨졌거나 빠졌거나 다른 상품이 왔어요'로 신청해 주세요." });
  if (k === "change" && f.o.status === "done" && now >= retEnd(f.o.doneAt, 7)) return J({ ok: false, message: "단순 변심 반품은 받은 날부터 7일 안에만 신청할 수 있어요." });
  if (why.length < 5) return J({ ok: false, message: "사유를 다섯 글자 넘게 적어 주세요." });
  const want = k === "defect" && hasAdeuk(f.o.items) && SHOP_WANT[b.want] ? b.want : ""; const part = k !== "defect" && enLock(f.o); f.o.ret = { k, why, at: now, st: "req", ...(want ? { want } : {}), ...(part ? { part: 1 } : {}) }; await shopSave(kv, f.id, f.o);
  await ownerAlert(env, `💬 쇼핑몰 ${SHOP_RET[k]} 신청${want ? ` (${SHOP_WANT[want]})` : ""}${part ? " (이름 새긴 키트는 빼고)" : ""} ${f.id} ${f.o.buyer?.name || ""} ${f.o.buyer?.phone || ""}: ${why.slice(0, 80)}`, "shop/" + f.id).catch(() => {});
  return J({ ok: true });
}
// ── 저절로 하는 일 (2시간마다 shop-track.yml · 매일 정기 작업이 부른다) ──
//   ① 결제 뒤 cfg.make 시간이 지난 주문 → '제작 중' (그 전까지는 손님이 직접 취소 가능)
//   ② 결제 뒤 cfg.late 일이 지나도 송장이 없는 주문 → 손님께 발송 지연 안내 한 번 + 사장님 알림
//   ③ 매일 아침(한국 시간 8시 뒤 첫 실행) 사장님 보고: 어제 주문 · 발송 기다리는 주문 · 교환/반품 신청 · 재고 부족 · 새 후기
async function shopAuto(env, now = Date.now()) {
  const kv = store(env); if (!kv) return { on: false };
  await kv.put("shop:autoAt", String(now)).catch(() => {});
  const cfg = (await shopPubGet(kv)).cfg, orders = await listJson(kv, "shop:o:", 500), out = { making: 0, late: 0, report: false }, lateIds = [];
  const make = cfg.make ?? SHOP_CFG0.make;
  for (const { id, ...o } of orders) {
    if (o.src !== "shop" || !o.paidAt || o.track) continue; let ch = false; const late = lateOf(cfg, o);
    if (make > 0 && o.status === "paid" && now - o.paidAt > make * 3600e3) {
      o.status = "making"; o.makingAt = now; o.adminMemo = ((o.adminMemo || "") + ` [${new Date(now + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ")} 저절로 제작 중]`).slice(-500); ch = true; out.making++; }
    if (late > 0 && ["paid", "making"].includes(o.status) && now - o.paidAt > late * 864e5 && !(o.nt && o.nt.late)) {
      const how = await shopNotify(env, kv, id, o, "late").catch(() => "fail");
      if (how === "off") { o.nt = o.nt || {}; o.nt.late = -1; }
      if (how !== "fail") { ch = true; out.late++; lateIds.push(id); } }
    if (ch) await shopSave(kv, id, o);
  }
  const H = new Date(now + 9 * 3600e3).getUTCHours(); // 결제 안 한 주문: 주문서를 쓰고 3시간 ~ 하루 사이, 낮(9~21시)에만, 같은 번호로 그 뒤에 결제한 주문이 없을 때 한 번
  if (cfg.remind !== false && H >= 9 && H < 21) for (const { id, ...o } of orders) {
    if (o.src !== "shop" || o.status !== "pending" || o.intl || (o.nt && o.nt.remind) || now - o.at < 3 * 3600e3 || now - o.at > 22 * 3600e3) continue;
    const ph = String(o.buyer?.phone || "").replace(/\D/g, ""); if (orders.some((x) => x.id !== id && x.at > o.at && (x.paidAt || x.status === "pending") && String(x.buyer?.phone || "").replace(/\D/g, "") === ph)) continue; // 그 뒤에 결제했거나 더 새 주문서가 있으면 (가장 새 것 하나만)
    o.nt = o.nt || {}; const how = await shopSend(env, kv, "remind", o.buyer?.phone, { 브랜드: SHOP_BRAND[o.brand] || SHOP_BRAND.etc, 이름: o.buyer?.name || "고객", 금액: won0(o.total),
      상품: (o.items[0]?.name || "") + (o.items.length > 1 ? ` 외 ${o.items.length - 1}건` : ""), 링크: `https://${SHOP_HOST}/cart/?re=${id}&t=${o.tok}` }).catch(() => "fail");
    if (how === "fail") continue; o.nt.remind = how === "off" ? -1 : now; if (how !== "off") out.remind = (out.remind || 0) + 1;
    await kv.put("shop:o:" + id, JSON.stringify(o), { expirationTtl: Math.max(120, Math.round((o.at + 2 * 864e5 - now) / 1000)), metadata: { at: o.at, adminAt: 0 } }); // 결제 대기 자동 삭제 기한은 그대로
  }
  await shopHome(kv, orders, now).then((ch) => { if (ch) out.home = true; }).catch(() => {}); // 첫 화면 베스트 · 후기 띠
  const quiet = cfg.quiet ?? 7, lastPaid = orders.reduce((m, o) => (o.src === "shop" && o.paidAt > m ? o.paidAt : m), 0); // 며칠째 결제가 없으면 (사이트 · 결제 고장일 수 있어) 한 번 알림
  if (quiet > 0 && lastPaid && now - lastPaid > quiet * 864e5 && +((await kv.get("shop:quiet")) || 0) !== lastPaid) { await kv.put("shop:quiet", String(lastPaid)); out.quiet = true;
    await ownerLater(env, `쇼핑몰에 ${Math.floor((now - lastPaid) / 864e5)}일째 결제가 없어요. 사이트 · 결제가 잘 되는지 한 번 확인해 보세요 (관리자 → 쇼핑몰 → 설정 → 출시 점검표).`, "shop/check").catch(() => {}); }
  if (lateIds.length) await ownerLater(env, `쇼핑몰 발송 지연 ${lateIds.length}건 (${lateIds.slice(0, 5).join(", ")}) — 약속한 기간(아득 ${lateOf(cfg, { items: [{ sku: "ADEUK-" }] })}일, 그 밖 ${lateOf(cfg, {})}일)이 지나 손님께 지연 안내를 보냈어요`, lateIds.length === 1 ? "shop/" + lateIds[0] : "shop").catch(() => {});
  const K = new Date(now + 9 * 3600e3), day = K.toISOString().slice(0, 10);
  if (cfg.report !== false && K.getUTCHours() >= 8 && (await kv.get("shop:daily")) !== day) {
    await kv.put("shop:daily", day, { expirationTtl: 3 * 86400 });
    const y = new Date(now + 9 * 3600e3 - 864e5).toISOString().slice(0, 10), dOf = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10), mine = orders.filter((o) => o.src === "shop");
    const paid = mine.filter((o) => o.paidAt && dOf(o.paidAt) === y), wait = mine.filter((o) => ["paid", "making"].includes(o.status) && !o.track), rets = mine.filter((o) => o.ret && o.ret.st === "req");
    const old = wait.reduce((m, o) => Math.max(m, Math.floor((now - (o.paidAt || o.at)) / 864e5)), 0), lowAt = cfg.low ?? SHOP_CFG0.low;
    const low = (await listJson(kv, "shop:p:", 2000)).filter((p) => p.active && p.stock != null && p.stock <= lowAt).map((p) => `${p.name || p.id} ${p.stock}`);
    const rv = (await listJson(kv, "shop:r:", 500)).filter((r) => r.at && dOf(r.at) === y).length, mats = matList(await matGet(kv), now).filter((m) => m.need);
    const slow = wait.filter((o) => { const n = lateOf(cfg, o); return n > 0 && now - o.paidAt > (n - 4) * 864e5; }); // 약속한 날이 4일 안으로 남았거나 지난 주문
    if (paid.length || wait.length || rets.length || low.length || rv || mats.length) {
      await ownerLater(env, `어제 쇼핑몰 주문 ${paid.length}건 ${won0(paid.reduce((t, o) => t + o.total, 0))}원 · 발송 기다림 ${wait.length}건${wait.length ? ` (가장 오래된 것 ${old}일째)` : ""}${slow.length ? ` · 늦어질 주문 ${slow.length}건: ${slow.slice(0, 3).map((o) => o.id).join(", ")}` : ""}${rets.length ? ` · 교환·반품 신청 ${rets.length}건` : ""}${low.length ? ` · 재고 부족 ${low.slice(0, 4).join(", ")}` : ""}${rv ? ` · 새 후기 ${rv}개` : ""}${mats.length ? ` · 부자재 주문할 것 ${mats.slice(0, 4).map((m) => `${m.name}(${m.stock}${m.unit})`).join(", ")}` : ""} · ur-team.com/admin/#shop`).catch(() => {});
      out.report = true; }
  }
  if (cfg.weekly !== false && K.getUTCHours() >= 8) { // 주간(월요일) · 월간(1일) 보고
    if (K.getUTCDay() === 1 && !(await kv.get("rep:wk:" + day))) { await kv.put("rep:wk:" + day, "1", { expirationTtl: 20 * 86400 });
      const to = Date.parse(day + "T00:00:00+09:00"); await ownerAlert(env, "📊 " + await bizReport(kv, orders, to - 7 * 864e5, to, "지난주", to - 14 * 864e5, now), "dash", 1500).catch(() => {}); out.weekly = true; }
    if (K.getUTCDate() === 1 && !(await kv.get("rep:mo:" + day.slice(0, 7)))) { await kv.put("rep:mo:" + day.slice(0, 7), "1", { expirationTtl: 40 * 86400 });
      const to = Date.parse(day + "T00:00:00+09:00"), pm = new Date(to + 9 * 3600e3 - 864e5).toISOString().slice(0, 7), from = Date.parse(pm + "-01T00:00:00+09:00");
      const ppm = new Date(from + 9 * 3600e3 - 864e5).toISOString().slice(0, 7); await ownerAlert(env, "📊 " + await bizReport(kv, orders, from, to, pm.replace("-", "년 ") + "월", Date.parse(ppm + "-01T00:00:00+09:00"), now), "dash", 1500).catch(() => {}); out.monthly = true; }
  }
  return out;
}
// 주간 · 월간 보고 한 장 (장부 = 쇼핑몰 · 3D 의뢰 · 구독 매출 전부, 쇼핑몰 주문, 문의함). 화면에서 고친 장부 값 그대로 쓴다.
async function bizReport(kv, orders, from, to, label, prevFrom, now = Date.now()) {
  const dOf = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10), d0 = dOf(from), d1 = dOf(to - 1), pd0 = dOf(prevFrom);
  const rows = ((await kv.get("admin:ledger", "json")) || { rows: [] }).rows || [], amt = (r) => (+r.supply || 0) + (+r.vat || 0);
  const inR = (r, a, b) => r.date >= a && r.date <= b, sales = rows.filter((r) => r.kind === "sale" && inR(r, d0, d1)), buys = rows.filter((r) => r.kind !== "sale" && inR(r, d0, d1));
  const sum = (xs, f) => xs.reduce((t, r) => t + f(r), 0), sale = sum(sales, amt), prev = sum(rows.filter((r) => r.kind === "sale" && r.date >= pd0 && r.date < d0), amt);
  const left = sum(sales, (r) => +r.supply || 0) - sum(buys, (r) => +r.supply || 0), biz = {};
  for (const r of sales) biz[r.biz || "기타"] = (biz[r.biz || "기타"] || 0) + amt(r);
  const pct = prev ? Math.round(((sale - prev) / prev) * 100) : null;
  const shop = orders.filter((o) => o.src === "shop" && o.paidAt >= from && o.paidAt < to && !["refunded", "canceled"].includes(o.status)), qty = {};
  for (const o of shop) for (const it of o.items || []) qty[it.name || it.sku] = (qty[it.name || it.sku] || 0) + (it.qty || 1);
  const top = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, q]) => `${String(n).replace(/^(아득|온등)\s*/, "")} ${q}개`);
  const leads = await listJson(kv, "lead:", 500), nl = leads.filter((l) => l.at >= from && l.at < to && !l.manual), unans = leads.filter((l) => needAns(l) && now - leadIO(l).in > 864e5 && now - leadIO(l).in < 30 * 864e5);
  const wait = orders.filter((o) => o.src === "shop" && ["paid", "making"].includes(o.status) && !o.track).length, rets = orders.filter((o) => o.ret && o.ret.st === "req").length;
  return [`${label} 보고 (${d0.slice(5).replace("-", "/")} ~ ${d1.slice(5).replace("-", "/")})`,
    `매출 ${won0(sale)}원${pct == null ? "" : ` (그 전 기간보다 ${pct >= 0 ? "+" : ""}${pct}%)`}${Object.keys(biz).length > 1 ? " — " + Object.entries(biz).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${won0(v)}`).join(" · ") : ""}`,
    `남는 돈(장부 대략, 부가세 뺀 매출 − 매입) ${won0(left)}원 · 매입 ${buys.length}건`,
    `쇼핑몰 주문 ${shop.length}건${top.length ? " · 많이 팔린 것: " + top.join(", ") : ""}`,
    `새 문의 ${nl.length}건${unans.length ? ` · 답 안 한 문의 ${unans.length}건` : ""}${wait ? ` · 발송 기다림 ${wait}건` : ""}${rets ? ` · 교환·반품 신청 ${rets}건` : ""}`].join("\n");
}
// 결제 실패 · 오류: 하루 단위로 센다(KV shop:fail:<날짜>) → 그날 3번째에 사장님 알림 1번. 손님이 스스로 결제창을 닫은 것은 세지 않는다.
async function shopFailLog(env, code, msg) {
  const kv = store(env); if (!kv) return; const c = String(code || "").replace(/[^\w]/g, "").slice(0, 40) || "UNKNOWN";
  if (/^(PAY_PROCESS_CANCELED|USER_CANCEL|PAY_PROCESS_ABORTED_BY_USER)$/.test(c)) return;
  const k = "shop:fail:" + kday(Date.now()), F = (await kv.get(k, "json")) || { n: 0, c: {} }; F.n++; F.c[c] = (F.c[c] || 0) + 1; F.m = String(msg || "").replace(/[<>]/g, "").slice(0, 120);
  await kv.put(k, JSON.stringify(F), { expirationTtl: 8 * 86400 });
  if (F.n === 3) await ownerAlert(env, `🚨 쇼핑몰 결제 실패가 오늘 ${F.n}번 났어요 (${Object.entries(F.c).map(([a, b]) => a + " " + b + "번").join(", ")}). 마지막 안내: ${F.m || "-"} — 토스 상점관리자와 관리자 쇼핑몰 탭 점검표를 확인하세요.`, "shop/check").catch(() => {});
}
// 후기 사진: 손님 브라우저가 줄인 JPEG · WebP(한 장 약 400KB 까지, 3장) → KV shop:rp:<주문번호>-<1~3> (그림 그대로, metadata ct · rk 후기 열쇠)
function rvPhotos(list) {
  const out = [];
  for (const u of (Array.isArray(list) ? list : []).slice(0, 3)) { const m = String(u || "").match(/^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/=]+)$/); if (!m || m[2].length > 560000) continue;
    let bin; try { bin = Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0)); } catch { continue; }
    const ok = m[1] === "jpeg" ? bin[0] === 0xff && bin[1] === 0xd8 : String.fromCharCode(...bin.slice(8, 12)) === "WEBP"; if (ok) out.push({ ct: "image/" + m[1], bin }); }
  return out;
}
// 구매 후기: KV shop:r:<sku>:<주문번호> = { s 별점, t 글, n 가린 이름, opt, at, hide } · 묶음 shop:rv = { sku: { n, sum } } (검색엔진 별점 · 목록용)
const shopMask = (n) => { const x = String(n || "").trim(); return x ? x[0] + "*".repeat(Math.max(1, Math.min(3, x.length - 1))) : "구매자"; };
async function shopRvAgg(kv, sku) {
  const rows = (await listJson(kv, "shop:r:" + sku + ":", 2000)).filter((r) => !r.hide), A = (await kv.get("shop:rv", "json")) || {};
  if (rows.length) A[sku] = { n: rows.length, sum: rows.reduce((t, r) => t + r.s, 0) }; else delete A[sku];
  await kv.put("shop:rv", JSON.stringify(A)); return A;
}
// 쇼핑몰 첫 화면 자료 KV shop:home = { best: { sku: 점수 }, rvs: [ 후기 띠 ] } → shopPub 가 공개 묶음에 싣는다 (개인정보 없음)
//   best = 최근 30일 결제된 쇼핑몰 주문 수량(취소 · 환불 빼고, 세트는 구성품으로) + 보이는 후기 수. orders 를 안 주면 지난 best 를 그대로 두고 후기만 다시 본다.
//   rvs = 별점 4 이상 · 글 있는 최근 후기 12개: 이름은 첫 글자만, 글은 90자, 사진은 첫 장 주소만. 후기 열쇠의 주문번호(앞 6자리 = 날짜)로 최근 것부터 40개만 읽는다.
const rvName = (n) => { const f = String(n || "").trim()[0]; return !f || f === "*" || n === "구매자" ? "구매자" : f + "**"; }; // 첫 글자만 (김**)
async function shopHome(kv, orders, now = Date.now()) {
  const old = (await kv.get("shop:home", "json")) || {}, rv = (await kv.get("shop:rv", "json")) || {};
  let best = old.best || {};
  if (orders) { best = {};
    for (const o of orders) { if (o.src !== "shop" || !o.paidAt || now - o.paidAt > 30 * 864e5 || ["canceled", "refunded"].includes(o.status)) continue;
      for (const it of shopFlat(o.items || [])) if (/^[\w-]{1,60}$/.test(it.sku || "")) best[it.sku] = (best[it.sku] || 0) + Math.max(0, Math.min(99, +it.qty || 0)); }
    for (const [sku, a] of Object.entries(rv)) if (a && a.n > 0 && /^[\w-]{1,60}$/.test(sku)) best[sku] = (best[sku] || 0) + a.n; }
  const names = []; let cursor;
  do { const pg = await kv.list({ prefix: "shop:r:", cursor }); for (const k of pg.keys) names.push(k.name); cursor = pg.list_complete ? null : pg.cursor; } while (cursor && names.length < 5000);
  const rvs = [];
  for (const k of names.sort((a, b) => (b.split(":").pop() > a.split(":").pop() ? 1 : -1)).slice(0, 40)) {
    const r = await kv.get(k, "json").catch(() => null), t = r && String(r.t || "").replace(/\s+/g, " ").trim();
    if (!r || r.hide || !(r.s >= 4) || !t) continue;
    rvs.push({ sku: k.split(":")[2], s: r.s, t: t.length > 90 ? t.slice(0, 88) + "…" : t, n: rvName(r.n), ...(r.ph && r.ph[0] ? { ph: "/api/shop/rphoto?id=" + r.ph[0] } : {}) });
    if (rvs.length >= 12) break; }
  const H = { best, rvs };
  if (JSON.stringify(H) === JSON.stringify({ best: old.best || {}, rvs: old.rvs || [] })) return false;
  await kv.put("shop:home", JSON.stringify({ ...H, at: now })); await shopPub(kv); return true;
}
// 첫 화면 배너 (관리자 → 쇼핑몰 탭 '첫 화면 배너'): KV shop:banner = [{ t 제목, s 한 줄, img 그림 주소, href 누르면 갈 곳, on }]
//   주소는 사이트 안 경로(/로 시작, //는 안 됨) 또는 https 만. 8개까지.
const bnUrl = (u) => { const v = String(u || "").trim(); return v.length <= 500 && (/^\/(?!\/)[^\s"'<>\\]*$/.test(v) || /^https:\/\/[^\s"'<>\\]+$/.test(v)) ? v : null; };
function bnClean(list) {
  const out = [], txt = (v, n) => String(v || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  for (const [i, b] of (Array.isArray(list) ? list : []).slice(0, 8).entries()) {
    if (!b || typeof b !== "object") continue;
    const t = txt(b.t, 40); if (!t) return { error: "t", message: `${i + 1}번째 배너의 제목을 넣어 주세요.` };
    const href = b.href ? bnUrl(b.href) : "/"; if (href == null) return { error: "href", message: `${i + 1}번째 배너의 '누르면 갈 곳'은 /로 시작하는 사이트 안 주소나 https:// 주소여야 해요.` };
    const img = b.img ? bnUrl(b.img) : ""; if (img == null) return { error: "img", message: `${i + 1}번째 배너의 그림 주소는 /로 시작하는 사이트 안 주소나 https:// 주소여야 해요.` };
    out.push({ t, s: txt(b.s, 80), img, href, on: b.on !== false }); }
  return { list: out };
}
async function shopReview(req, env) {
  const kv = store(env); if (!kv) return J({ ok: false, message: "지금은 후기를 받을 수 없어요." });
  if (shopBusy(req, 10)) return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." });
  const b = await req.json().catch(() => ({})), f = await shopFind(kv, b);
  if (!f) return J({ ok: false, message: "주문을 찾지 못했어요." });
  if (!shopCanReview(f.o)) return J({ ok: false, message: f.o.review ? "이미 후기를 남겨 주셨어요. 고맙습니다." : "배송이 끝난 주문에만 후기를 쓸 수 있어요." });
  const st = Math.round(+b.stars), t = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!(st >= 1 && st <= 5)) return J({ ok: false, message: "별점을 골라 주세요." });
  if (t.length < 5) return J({ ok: false, message: "후기를 다섯 글자 넘게 적어 주세요." });
  const now = Date.now(), skus = [...new Set(shopFlat(f.o.items).map((i) => i.sku).filter(Boolean))], ph = [];
  for (const [k, p] of rvPhotos(b.photos).entries()) { const pid = `${f.id}-${k + 1}`; await kv.put("shop:rp:" + pid, p.bin, { metadata: { ct: p.ct, rk: `shop:r:${skus[0]}:${f.id}` } }); ph.push(pid); }
  for (const sku of skus) { const it = shopFlat(f.o.items).find((i) => i.sku === sku);
    await kv.put(`shop:r:${sku}:${f.id}`, JSON.stringify({ s: st, t, n: shopMask(f.o.buyer?.name), opt: it.option || "", at: now, ...(ph.length ? { ph } : {}) })); await shopRvAgg(kv, sku); }
  f.o.review = now; const cp = await rvCpnMake(kv, f.id, now).catch(() => null); if (cp) f.o.rvCpn = cp.code; await shopSave(kv, f.id, f.o);
  await ownerLater(env, `쇼핑몰 새 후기 ★${st}${ph.length ? ` · 사진 ${ph.length}장` : ""} ${f.o.items[0]?.name || ""}: ${t.slice(0, 60)}`, "shop/review").catch(() => {});
  return J({ ok: true, coupon: cp });
}
async function shopReviews(env, url) { // 상품 페이지가 읽는다 (5분 캐시)
  const kv = store(env), sku = String(url.searchParams.get("sku") || "").replace(/[^\w-]/g, "").slice(0, 60);
  if (!kv || !sku) return J({ n: 0, avg: 0, rows: [] }, "public, max-age=300");
  const rows = (await listJson(kv, "shop:r:" + sku + ":", 200)).filter((r) => !r.hide).sort((a, b) => b.at - a.at);
  const avg = rows.length ? Math.round((rows.reduce((t, r) => t + r.s, 0) / rows.length) * 10) / 10 : 0;
  return J({ n: rows.length, avg, rows: rows.slice(0, 50).map((r) => ({ s: r.s, t: r.t, n: r.n, opt: r.opt, ph: r.ph || [], d: new Date(r.at + 9 * 3600e3).toISOString().slice(0, 10) })) }, "public, max-age=300");
}
async function shopReviewAsk(env, now = Date.now()) { // 배송 완료 7일 뒤 후기 부탁 (정기 작업 · 주문마다 한 번)
  const kv = store(env); if (!kv) return 0; let n = 0;
  for (const { id, ...o } of await listJson(kv, "shop:o:", 500)) {
    if (o.src !== "shop" || o.status !== "done" || o.review || o.ret || (o.nt && o.nt.review) || !o.doneAt || now - o.doneAt < 7 * 864e5 || now - o.doneAt > 30 * 864e5) continue;
    const how = await shopNotify(env, kv, id, o, "review").catch(() => "fail");
    if (how === "kakao" || how === "sms" || how === "off") { if (how === "off") { o.nt = o.nt || {}; o.nt.review = -1; } await shopSave(kv, id, o); n++; }
  }
  return n;
}
async function shopLookup(req, env) {
  const kv = store(env); if (!kv) return J({ ok: false, error: "off" });
  if (shopBusy(req, 30)) return J({ ok: false, error: "busy" });
  const b = await req.json().catch(() => ({})), f = await shopFind(kv, b);
  if (!f) return J({ ok: false, error: "none" });
  const { id, o } = f;
  if (o.status === "shipped" && trkOn(env) && Date.now() - (o.trkAt || 0) > 20 * 60e3) await shopTrackOne(env, kv, id, o).catch(() => {}); // 손님이 볼 때 20분 넘었으면 새로 조회
  const pub = await shopPubGet(kv), sh = SHIP[o.carrier] || INTL[o.carrier], tk = o.trk || null, rc = o.rvCpn ? ((await kv.get("shop:cpn", "json")) || {})[o.rvCpn] : null;
  return J({ ok: true, no: id, fresh: !!b.t && o.status === "paid" && Date.now() - (o.paidAt || 0) < 3600e3, date: new Date((o.paidAt || o.at) + 9 * 3600e3).toISOString().slice(0, 10), status: o.status, label: SHOP_ST[o.status] || "",
    items: o.items.map((i) => ({ name: i.name, option: [i.option, i.en && "이름표 " + i.en].filter(Boolean).join(", "), qty: i.qty, price: i.price })), ship: o.ship, total: o.total, disc: o.disc || 0, bdisc: o.bdisc || 0, coupon: o.coupon || "", receipt: (o.payment && o.payment.receipt) || "",
    gift: o.gift ? { msg: o.gift.msg, wrap: !!o.gift.wrap, to: o.to?.name || "" } : null, wrapFee: o.wrapFee || 0, mto: !!o.mto, rvCpn: rc ? rvCpnOut(o.rvCpn, rc) : null,
    carrier: sh ? sh[0] : "", track: o.track || "", trackUrl: sh && sh[1] && o.track ? sh[1] + encodeURIComponent(o.track) : "",
    trk: tk ? { code: tk.code, label: TRK_ST[tk.code] || "", at: o.trkAt || 0, ev: tk.ev.slice().reverse().map((e) => ({ t: e.t, s: TRK_ST[e.c] || "", d: e.d, l: e.l })) } : null, days: o.status === "paid" ? (hasAdeuk(o.items) && pub.cfg.days.adeuk) || (o.mto && pub.cfg.mtoDays) || pub.cfg.days[o.brand] || "" : "", phone: ORG.phone,
    canCancel: shopCanCancel(o), cancelBy: shopCanCancel(o) && (pub.cfg.make ?? SHOP_CFG0.make) > 0 ? (o.paidAt || o.at) + (pub.cfg.make ?? SHOP_CFG0.make) * 3600e3 : 0, canReview: shopCanReview(o), reviewed: !!o.review, refunded: (o.refund && o.refund.total) || 0,
    canReturn: shopCanReturn(o), change7: o.status === "shipped" || Date.now() < retEnd(o.doneAt, 7), ad: hasAdeuk(o.items), en: !!o.enOk && o.items.some((i) => i.en), enAt: enLock(o) ? o.enAt : 0, enAll: enAll(o), ret: o.ret ? { k: o.ret.k, st: o.ret.st, d: new Date(o.ret.at + 9 * 3600e3).toISOString().slice(0, 10) } : null });
}
// 출시 알림: 상품 판매를 켜는 순간, '출시 알림 받기'를 신청한 손님(문의함 funnel=shop-notify)에게 한 번 알린다.
//   상품별 신청(메시지 끝 "(SKU)")은 그 상품이 켜질 때, 브랜드 전체 신청("… 전체")은 그 브랜드 상품이 처음 켜질 때.
//   재입고 알림(kind "restock"): 품절(재고 0) 상품 화면의 '재입고 알림 받기' 신청자에게, 관리자가 재고를 다시 채울 때 한 번.
const SHOP_RE = "[쇼핑몰 재입고 알림]";
async function shopLaunch(env, kv, sku, l, kind = "open") {
  const brandKo = SHOP_BRAND[l.b] || "", out = { sent: 0, fail: 0, off: 0, kind }, now = Date.now(), re = kind === "restock";
  for (const lead of await listJson(kv, "lead:", 3000)) {
    if (lead.funnel !== "shop-notify" || lead.launchedAt || !(lead.phone || lead.email)) continue;
    const m = String(lead.message || ""); if (m.startsWith(SHOP_RE) !== re) continue;
    const mine = m.includes(`(${sku})`), whole = !re && !/\([\w-]+\)\s*$/.test(m) && m.includes("전체") && (m.includes(brandKo) || m.includes("쇼핑몰 전체"));
    if (!mine && !whole) continue;
    const link = `https://${SHOP_HOST}/${l.b}/${mine ? l.s + "/" : ""}`, kr = krMobile(lead.phone);
    let how = kr ? await shopSend(env, kv, kind, kr, { 브랜드: brandKo, 이름: lead.name || "고객", 상품: mine ? l.n : brandKo + " 상품", 링크: link }).catch(() => "fail") : "off";
    if ((how === "off" || how === "fail") && lead.email) { const r = await notifyMail(env, lead, re, mine ? l.n : brandKo + " 상품", l.b, link); if (r !== "off" || how === "off") how = r; } // 해외 번호 · 이메일만 남긴 분은 메일로
    if (how === "off") { out.off++; continue; }
    if (how === "fail") { out.fail++; continue; }
    const { id, ...rest } = lead; rest.launchedAt = now; rest.notes = ((rest.notes || "") + `\n[${new Date(now + 9 * 3600e3).toISOString().slice(0, 10)}] ${re ? "재입고" : "출시"} 알림 보냄 (${how === "kakao" ? "알림톡" : how === "mail" ? "메일" : "문자"}): ${l.n}`).trim().slice(-2000);
    await kv.put("lead:" + id, JSON.stringify(rest), { expirationTtl: LEAD_TTL }); out.sent++;
  }
  return out;
}
// 한국 휴대폰이면 010… 꼴로 (+82 10…도), 아니면 "" → 문자 · 알림톡은 한국 번호에만 간다
function krMobile(p) { let d = String(p || "").replace(/\D/g, ""); if (/^8210\d{7,8}$/.test(d) || /^821[16789]\d{7,8}$/.test(d)) d = "0" + d.slice(2); return /^01\d{8,9}$/.test(d) ? d : ""; }
// 출시 · 재입고 알림 메일 (해외 손님은 영어). RESEND_API_KEY 와 보내는 주소 MAIL_FROM 이 있어야 보낸다 → "mail" | "fail" | "off"
async function notifyMail(env, lead, re, prod, brand, link) {
  const to = String(lead.email || "").trim(); if (!to || !env.RESEND_API_KEY || !env.MAIL_FROM) return "off";
  const en = lead.lang === "en" || (lead.country && lead.country !== "KR"), bn = { adeuk: "ADEUK", ondeung: "ONDEUNG" }[brand] || "UR TEAM";
  const subject = en ? (re ? `[${bn}] Back in stock` : `[${bn}] Now on sale`) : (re ? `[${SHOP_BRAND[brand] || "유어팀"}] 다시 들어왔어요` : `[${SHOP_BRAND[brand] || "유어팀"}] 판매를 시작했어요`);
  const body = en ? `<p>Hi ${hEsc(lead.name || "there")},</p><p>${re ? "Good news: it is back in stock." : "Good news: it is now on sale."}<br><b>${hEsc(prod)}</b></p><p><a href="${hEsc(link)}">See it in the shop</a></p><p style="color:#777;font-size:13px">You asked us for this one-time alert. ADEUK and ONDEUNG by UR TEAM, Seoul, Korea.</p>`
    : `<p>${hEsc(lead.name || "고객")}님, 신청하신 알림이에요.</p><p>${re ? "다시 들어왔어요." : "판매를 시작했어요."}<br><b>${hEsc(prod)}</b></p><p><a href="${hEsc(link)}">쇼핑몰에서 보기</a></p><p style="color:#777;font-size:13px">신청하신 한 번만 보내는 알림이에요. 유어팀(아득과 온등)</p>`;
  const r = await mailSend(env, subject, `<div style="font:15px/1.7 system-ui,sans-serif;max-width:560px;color:#222">${body}</div>`, to).catch(() => null);
  return r && r.ok ? "mail" : "fail";
}
const SHOP_TODO = ["parts", "plate", "inspect", "pack"]; // 사람이 체크하는 단계 (부속품, 받침판, 입고 검수, 포장)
async function shopOrderSet(env, kv, id, b) { // 관리자가 주문 한 건의 상태 · 송장 · 메모를 바꾼다 (한 건 저장 · 한꺼번에 넣기가 같이 쓴다)
  const o = /^[\w-]{3,60}$/.test(id) && (await kv.get("shop:o:" + id, "json"));
  if (!o) return { error: "none" };
  if (b.todo || b.real) { // 주문별 할 일 체크, 실제로 쓴 돈: 관리자만 보는 값. 상태와 손님 알림은 건드리지 않는다
    if (b.todo) { o.todo = o.todo || {}; for (const k of SHOP_TODO) if (k in b.todo) { if (b.todo[k]) o.todo[k] = Date.now(); else delete o.todo[k]; } }
    if (b.real) { const n = (v) => (v === "" || v == null ? null : Math.max(0, Math.min(1e8, Math.round(+v || 0)))); o.real = {}; for (const k of ["parcel", "parts", "etc"]) { const v = n(b.real[k]); if (v != null) o.real[k] = v; } }
    await shopSave(kv, id, o); const { tok, ...safe } = o; return { ok: true, sms: "", order: { id, ...safe } }; }
  if ("engr" in b) { // 이름 '새김 시작' (되돌리기 0): 시각이 남아야 마음이 바뀐 취소와 반품을 막을 수 있다. 발송 전 주문에만
    if (!o.items.some((i) => i.en)) return { error: "noname", message: "이름을 새기는 상품이 없는 주문입니다." };
    if (!["paid", "making"].includes(o.status) || o.track) return { error: "state", message: `지금은 바꿀 수 없습니다. 이 주문은 '${SHOP_ST[o.status] || o.status}' 상태입니다.` };
    const now = Date.now(), was = !!o.enAt; if (b.engr && !was) o.enAt = now; else if (!b.engr) delete o.enAt;
    if (was !== !!o.enAt) { o.adminMemo = ((o.adminMemo || "") + ` [${new Date(now + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ")} 이름 새김 ${b.engr ? "시작" : "시작 되돌림"}]`).slice(-500); await shopSave(kv, id, o); }
    const { tok, ...safe } = o; return { ok: true, sms: "", order: { id, ...safe } }; }
  if (SHOP_ST[b.status]) o.status = b.status;
  if ("track" in b) { o.carrier = SHIP[b.carrier] || INTL[b.carrier] ? b.carrier : ""; o.track = String(b.track || "").replace(/[^\w-]/g, "").slice(0, 40); }
  if ("memo" in b) o.adminMemo = String(b.memo || "").slice(0, 500);
  if (b.retDone && o.ret) o.ret.st = "done";
  if (o.track && o.carrier && ["paid", "making"].includes(o.status)) o.status = "shipped"; // 송장만 넣어도 '발송'
  o.adminAt = Date.now();
  let sms = "";
  if (o.src === "shop" && o.status === "shipped" && o.track) { const how = await shopNotify(env, kv, id, o, "ship").catch(() => "fail"); sms = how === "kakao" || how === "sms" ? "sent" : how; } // 발송 알림 (한 번만)
  if (o.status === "done" && !o.doneAt) { o.doneAt = Date.now(); await shopNotify(env, kv, id, o, "done").catch(() => {}); } // 손으로 '완료'로 바꿔도 배송 완료 알림
  await shopSave(kv, id, o);
  if (o.status === "shipped" && trkOn(env) && !o.trk) await shopTrackOne(env, kv, id, o).catch(() => {});
  const { tok, ...safe } = o;
  return { ok: true, sms, order: { id, ...safe } };
}
// 관리자 → 쇼핑몰 탭 (사장님 계정만): 주문 · 상품(가격 · 재고 · 판매) · 설정
// 실제 제작 기록 (관리자 전용): KV shop:actual = [{ id, k 키트, date, n 세트 수, 금액(원, 이번 묶음 전체) …, min 작업 시간(분), wage 시급, price 판매가, memo }]
const ACT_F = ["jlc", "ship", "duty", "pin", "rod", "box", "plate", "parcel"];
function actualClean(x) { x = x && typeof x === "object" ? x : {}; const n = (v, max) => Math.max(0, Math.min(max, Math.round(+v || 0))), k = String(x.k || ""), r = { id: /^[\w-]{8,40}$/.test(x.id || "") ? x.id : crypto.randomUUID(), k, date: /^\d{4}-\d\d-\d\d$/.test(x.date || "") ? x.date : kday(Date.now()), n: n(x.n, 999) };
  for (const f of ACT_F) r[f] = n(x[f], 1e8); r.min = n(x.min, 1e5); r.wage = n(x.wage, 1e6); r.price = n(x.price, 1e8); r.memo = String(x.memo || "").trim().slice(0, 200); r.at = Date.now();
  return /^[A-Z]{2}(_140)?$/.test(k) && r.n > 0 && ACT_F.some((f) => r[f] > 0) ? r : null; }
// 여러 값을 먼저 한꺼번에 읽어 두는 KV: 이어지는 코드가 하나씩 기다리며 읽어도 이미 와 있다 (읽기 전용 화면에서만)
function kvWarm(kv, keys) { const m = new Map(keys.map((k) => { const p = Promise.resolve(kv.get(k)); p.catch(() => {}); return [k, p]; }));
  return { get: async (k, t) => { if (!m.has(k)) return kv.get(k, t); const v = await m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, put: (...a) => kv.put(...a), delete: (...a) => kv.delete(...a), list: (o) => kv.list(o), getWithMetadata: (...a) => kv.getWithMetadata(...a) }; }
async function shopAdmin(req, env, kv, url) {
  if (!kv) return J({ kv: false });
  if (req.method === "GET" && url.searchParams.get("todo")) { // 한눈에 '지금 할 일': 건수만
    const L = await listJson(kv, "shop:o:", 1000), n = (f) => L.filter(f).length;
    return J({ kv: true, todo: { paid: n((o) => o.status === "paid" && !o.track), making: n((o) => o.status === "making" && !o.track), ret: n((o) => o.ret && o.ret.st === "req") } }); }
  if (req.method === "PUT") {
    const b = await req.json().catch(() => ({}));
    if (b.gmc === "sync") { const r = await gmcSync(env, url.origin, { force: true }).catch((e) => e.message); return J({ ok: true, r, gmc: await gmcView(env, kv) }); } // 구글 쇼핑 '지금 보내기'
    if (b.gmc === "register") { // 구글 머천트 API 개발자 등록 (처음 한 번)
      const email = String(b.email || "").trim().slice(0, 120); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return J({ error: "email" });
      if (!gmcOn(env)) return J({ error: "off" });
      const r = await gmcCall(env, "POST", `/accounts/v1/accounts/${gmcId(env)}/developerRegistration:registerGcp`, { developerEmail: email }).catch((e) => ({ ok: false, msg: e.message }));
      if (r.ok) await kv.put("gmc:reg", JSON.stringify({ at: Date.now() }));
      return J({ ok: r.ok, message: r.msg || "", gmc: await gmcView(env, kv) }); }
    if (b.product) { // 가격 · 재고 · 판매 켜기
      const L = await shopLite(env, url.origin), sku = String(b.product.sku || "").replace(/[^\w-]/g, "").slice(0, 60), old = (await kv.get("shop:p:" + sku, "json")) || {}, l = L[sku];
      if (!l && !old.name) return J({ error: "none" });
      const stock = b.product.stock === "" || b.product.stock == null ? null : Math.max(0, Math.round(+b.product.stock || 0));
      const P = { ...old, brand: l ? l.b : old.brand, name: l ? l.n : old.name, sku, price: Math.max(0, Math.min(1e8, Math.round(+b.product.price || 0))), stock, active: !!b.product.active && +b.product.price > 0, mto: !!b.product.mto, at: Date.now() };
      if ("np" in b.product) { const np = Math.max(0, Math.min(1e7, Math.round(+b.product.np || 0))); if (np) P.np = np; else delete P.np; } // 받침판 없이: 빼 주는 금액 (비우면 옵션 없음)
      delete P.priceAuto; delete P.priceCost; // 옛 '판매가 자동' 표시 지우기
      await kv.put("shop:p:" + sku, JSON.stringify(P)); await shopPub(kv); await kitMarginCheck(env, kv).catch(() => {});
      const launch = P.active && !old.active && l ? await shopLaunch(env, kv, sku, l).catch(() => null) // 처음 판매를 켜면 출시 알림 신청자에게
        : P.active && old.active && old.stock === 0 && P.stock !== 0 && l ? await shopLaunch(env, kv, sku, l, "restock").catch(() => null) : null; // 품절 → 재고를 채우면 재입고 알림 신청자에게
      const gmc = gmcOn(env) ? await gmcSync(env, url.origin, { quick: true }).catch(() => "error") : undefined; // 구글 쇼핑에도 바로 반영
      return J({ ok: true, launch, gmc, product: { id: sku, ...P } });
    }
    if (b.cfee && typeof b.cfee === "object") { const F = {}; // 아득 색상별 추가 금액 (비우면 '준비 중' = 손님이 못 고름, 0 = 추가 금액 없이 판매)
      for (const C of ADEUK_COLORS) { const v = b.cfee[C.k]; if (C.k !== "w9600" && v !== "" && v != null && isFinite(+v)) F[C.k] = Math.max(0, Math.min(1e7, Math.round(+v))); }
      if (b.cfee.kit && typeof b.cfee.kit === "object") { const K = {}; // 키트별 추가 금액 { "TR-140": { natural: 90000, … } }
        for (const [kit, m] of Object.entries(b.cfee.kit)) { if (!/^[A-Z]{2}(-140)?$/.test(kit) || !m || typeof m !== "object") continue; const r = {};
          for (const C of ADEUK_COLORS) { const v = m[C.k]; if (C.k !== "w9600" && v !== "" && v != null && isFinite(+v)) r[C.k] = Math.max(0, Math.min(1e7, Math.round(+v))); }
          if (Object.keys(r).length) K[kit] = r; }
        if (Object.keys(K).length) F.kit = K; }
      await kv.put("shop:cfee", JSON.stringify(F)); await shopPub(kv); return J({ ok: true, cfee: F }); }
    if (b.colorCheck) { let r; try { r = await colorCheck(env, Date.now(), true); if (r === "up") r = await colorCheck(env, Date.now(), true); } catch { r = "error"; }
      return J({ ok: true, r, colorst: (await kv.get("shop:colorst", "json")) || {} }); }
    if (b.sender) { const s = (v, n) => String(v || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n); // 우체국 접수용 보내는 사람 (공개 묶음에 넣지 않음)
      const S = { name: s(b.sender.name, 40), phone: s(b.sender.phone, 20).replace(/[^\d-]/g, ""), zip: s(b.sender.zip, 10).replace(/[^\d]/g, ""), addr: s(b.sender.addr, 150), addr2: s(b.sender.addr2, 80) };
      await kv.put("shop:sender", JSON.stringify(S)); return J({ ok: true, sender: S }); }
    if (b.kakaoTest) { const T = b.kakaoTest, kind = String(T.kind || ""), ph = String(T.phone || "").replace(/\D/g, ""); // 시험 보내기: 예시 값으로 한 통
      if (!SHOP_TPL[kind] || !/^01\d{8,9}$/.test(ph)) return J({ ok: false, message: "종류와 휴대폰 번호를 확인해 주세요." });
      const how = await shopSend(env, kv, kind, ph, { 브랜드: SHOP_BRAND.adeuk, 이름: "홍길동", 주문번호: "261207-TEST", 금액: "52,400", 상품: "아득 시험 상품", 발송안내: "준비되는 대로 보내 드릴게요.", 택배사: "우체국택배", 송장번호: "6000000000000", 링크: "https://" + SHOP_HOST + "/" });
      return J({ ok: how === "kakao" || how === "sms", how }); }
    if (b.kakao) { const k = {}; for (const x of Object.keys(SHOP_TPL)) k[x] = String(b.kakao[x] || "").replace(/[^\w-]/g, "").slice(0, 30); await kv.put("shop:kakao", JSON.stringify(k)); return J({ ok: true, kakao: k }); }
    if (b.track === "all") return J({ ok: true, track: await shopTrackAll(env, Date.now(), 0) });
    if (b.coupon) { // 할인 쿠폰 만들기 · 고치기
      const c = b.coupon, code = cpnNorm(c.code), C = (await kv.get("shop:cpn", "json")) || {};
      if (code.length < 3) return J({ error: "code", message: "쿠폰 코드는 영문 · 숫자 3자 이상으로 정해 주세요." });
      const type = c.type === "pct" ? "pct" : "won", v = Math.round(+c.v || 0);
      if (type === "pct" ? !(v >= 1 && v <= 90) : !(v >= 100 && v <= 1e7)) return J({ error: "v", message: type === "pct" ? "할인율은 1~90% 사이로 넣어 주세요." : "할인 금액은 100원 이상으로 넣어 주세요." });
      C[code] = { type, v, min: Math.max(0, Math.round(+c.min || 0)), until: /^\d{4}-\d{2}-\d{2}$/.test(c.until || "") ? c.until : "", max: Math.max(0, Math.round(+c.max || 0)), on: c.on !== false, used: (C[code] && C[code].used) || 0, at: (C[code] && C[code].at) || Date.now(), memo: String(c.memo || "").slice(0, 60) };
      await kv.put("shop:cpn", JSON.stringify(C)); return J({ ok: true, coupons: C });
    }
    if (b.couponDel) { const C = (await kv.get("shop:cpn", "json")) || {}; delete C[cpnNorm(b.couponDel)]; await kv.put("shop:cpn", JSON.stringify(C)); return J({ ok: true, coupons: C }); }
    if (b.set) { // 세트 상품: 구성 { sku, q } · 세트 가격 · 판매
      const L = await shopLite(env, url.origin), x = b.set, C = (await kv.get("shop:set", "json")) || {}, items = [];
      for (const it of (Array.isArray(x.items) ? x.items : []).slice(0, 12)) { const sku = String(it.sku || "").replace(/[^\w-]/g, ""), l = L[sku], q = Math.max(1, Math.min(10, Math.round(+it.q || 1)));
        if (!l) return J({ error: "sku", message: `상품 코드 ${sku} 를 찾지 못했습니다.` }); items.push({ sku, q, n: l.n, i: l.i }); }
      if (items.length < 2 && !(items[0] && items[0].q > 1)) return J({ error: "items", message: "구성품을 두 개 이상 넣어 주세요." });
      const brands = [...new Set(items.map((i) => L[i.sku].b))], cs = items.map((i) => L[i.sku].c || []).filter((c) => c.length);
      const id = /^SET-[A-Z0-9]{4,12}$/.test(x.id || "") ? x.id : "SET-" + rid(6).toUpperCase().replace(/[^A-Z0-9]/g, "X");
      C[id] = { n: String(x.n || "").trim().slice(0, 60) || "세트", d: String(x.d || "").trim().slice(0, 200), price: Math.max(0, Math.min(1e8, Math.round(+x.price || 0))), on: !!x.on && +x.price > 0, items,
        b: brands.length === 1 ? brands[0] : "etc", c: cs.length ? cs.reduce((a, c) => a.filter((v) => c.includes(v))) : [], at: Date.now() };
      await kv.put("shop:set", JSON.stringify(C)); await shopPub(kv); return J({ ok: true, sets: C });
    }
    if (b.setDel) { const C = (await kv.get("shop:set", "json")) || {}; delete C[String(b.setDel)]; await kv.put("shop:set", JSON.stringify(C)); await shopPub(kv); return J({ ok: true, sets: C }); }
    if (b.mat) { const M = await matGet(kv), r = matClean(b.mat, M[b.mat.id] || {}); M[r.id] = r.m; await kv.put("shop:mat", JSON.stringify(M)); return J({ ok: true, mats: matList(M) }); }
    if (b.matSeed) { // 포장표(핀, 받침봉, 상자)로 부자재 줄 만들기: 있는 줄은 상품별 쓰는 양만 새로 고친다 (남은 양, 판매처, 값은 그대로)
      const M = await matGet(kv); let add = 0, upd = 0;
      for (const x of (Array.isArray(b.matSeed) ? b.matSeed : []).slice(0, 80)) { const id = String(x.id || ""); if (!/^pk-[\w-]{1,27}$/.test(id)) continue; const c = matClean({ id, name: x.name, unit: "개", per: { sku: x.sku } }).m; if (!Object.keys(c.per.sku).length) continue;
        if (M[id]) { M[id].per = { ...M[id].per, sku: c.per.sku }; upd++; } else { M[id] = { ...c, nc: 1 }; add++; } } // nc: 아직 안 셈 → 남은 양을 넣기 전에는 알리지 않는다
      await kv.put("shop:mat", JSON.stringify(M)); return J({ ok: true, add, upd, mats: matList(M) }); }
    if (b.matDel) { const M = await matGet(kv); delete M[String(b.matDel)]; await kv.put("shop:mat", JSON.stringify(M)); return J({ ok: true, mats: matList(M) }); }
    if (b.buy) { const B = await buyGet(kv), r = buyClean(b.buy), i = B.findIndex((x) => x.id === r.id); // 부속품 구매처 한 줄 넣기, 고치기
      if (i >= 0) B[i] = r; else if (B.length >= 500) return J({ error: "many", message: "500줄까지 적을 수 있어요." }); else B.push(r);
      await kv.put("shop:buy", JSON.stringify(B)); return J({ ok: true, buys: B }); }
    if (b.actual) { const r = actualClean(b.actual); if (!r) return J({ error: "actual", message: "공룡, 세트 수와 금액을 하나 이상 넣어 주세요." }); // 실제 제작 기록 한 줄 넣기, 고치기
      const A = (await kv.get("shop:actual", "json")) || [], i = A.findIndex((x) => x.id === r.id); if (i >= 0) A[i] = r; else A.push(r);
      if (A.length > 500) return J({ error: "full", message: "기록이 500개를 넘었어요. 오래된 줄을 지워 주세요." });
      await kv.put("shop:actual", JSON.stringify(A)); return J({ ok: true, actual: A, id: r.id }); }
    if (b.actualDel) { const A = ((await kv.get("shop:actual", "json")) || []).filter((x) => x.id !== String(b.actualDel)); await kv.put("shop:actual", JSON.stringify(A)); return J({ ok: true, actual: A }); }
    if (b.kitin) { const k = String(b.kitin.k || ""); if (!/^[A-Z]{2}(_140)?$/.test(k)) return J({ error: "kit", message: "키트 코드가 이상해요." }); // 키트 원가 직접 입력
      const KI = (await kv.get("shop:kitin", "json")) || {}, r = kitInClean(b.kitin); if (r.plate == null && r.parts == null && !r.memo) delete KI[k]; else KI[k] = r;
      await kv.put("shop:kitin", JSON.stringify(KI)); return J({ ok: true, kitin: KI }); }
    if (b.packCsv) { const f = packClean(b.packCsv); if (!Object.keys(f).length) return J({ error: "pack", message: `포장표 CSV 파일이 아니에요. (${PACK_FILES.join(", ")})` }); // 포장표 손으로 올리기
      const old = (await kv.get("pack:csv", "json")) || { files: {} }; const P = { at: Date.now(), made: kday(Date.now()), by: "admin", files: { ...(old.files || {}), ...f } }; await kv.put("pack:csv", JSON.stringify(P)); return J({ ok: true, pack: P }); }
    if (b.buyDel) { const B = (await buyGet(kv)).filter((x) => x.id !== String(b.buyDel)); await kv.put("shop:buy", JSON.stringify(B)); return J({ ok: true, buys: B }); }
    if (b.buySeed) { const B = await buyGet(kv); if (B.length) return J({ ok: true, buys: B }); // 처음 목록: 비어 있을 때만 (이미 적은 것은 덮지 않음)
      const S = (Array.isArray(b.buySeed) ? b.buySeed : []).slice(0, 200).map(buyClean); await kv.put("shop:buy", JSON.stringify(S)); return J({ ok: true, buys: S }); }
    if (b.matIn) { // 부자재가 들어옴: 남은 양에 더하고(알림 다시 켬), 원하면 장부에 매입(카드)으로 남긴다
      const M = await matGet(kv), x = b.matIn, m = M[String(x.id || "")]; if (!m) return J({ error: "none" });
      const q = r2(Math.max(0, Math.min(1e7, +x.qty || 0))), cost = Math.max(0, Math.min(1e8, Math.round(+x.cost || 0))), now = Date.now();
      if (!q) return J({ error: "qty", message: "들어온 양을 넣어 주세요." });
      m.stock = r2(m.stock + q); delete m.nc; m.alertAt = 0; m.ins = [...(m.ins || []), { at: now, q, cost }].slice(-30); await kv.put("shop:mat", JSON.stringify(M));
      if (cost && x.ledger) { try { const Lg = (await kv.get("admin:ledger", "json")) || { version: 1, rows: [] }, supply = Math.round(cost / 1.1);
        Lg.rows.push({ id: crypto.randomUUID(), date: kday(now), kind: "buy", biz: "쇼핑몰 아득 · 온등", partner: m.vendor || "", item: `부자재 ${m.name} ${q}${m.unit}`, supply, vat: cost - supply, evidence: "card", nodeduct: false, memo: "쇼핑몰 부자재 들어옴", at: now });
        await kv.put("admin:ledger", JSON.stringify(Lg)); } catch {} }
      return J({ ok: true, mats: matList(M) });
    }
    if (b.cfg) { const c = b.cfg, n = (v, d, hi) => (v === "" || v == null ? d : Math.max(0, Math.min(hi, Math.round(+v || 0))));
      const cfg = { ship: Math.max(0, Math.round(+c.ship || 0)), free: Math.max(0, Math.round(+c.free || 0)), days: { adeuk: String(c.days?.adeuk || "").slice(0, 120), ondeung: String(c.days?.ondeung || "").slice(0, 120) },
        make: n(c.make, SHOP_CFG0.make, 240), late: n(c.late, SHOP_CFG0.late, 90), lateA: n(c.lateA, SHOP_CFG0.lateA, 90), low: n(c.low, SHOP_CFG0.low, 99), report: c.report !== false,
        bundle: { n: n(c.bundle?.n, 0, 20), pct: n(c.bundle?.pct, 0, 50) }, remind: c.remind !== false, fabPrep: c.fabPrep !== false, jlcQuote: c.jlcQuote !== false, weekly: c.weekly !== false, sns: c.sns !== false,
        mtoDays: String(c.mtoDays ?? SHOP_CFG0.mtoDays).slice(0, 120), gift: { on: c.gift?.on !== false, wrap: n(c.gift?.wrap, 0, 20000) },
        rvCpn: { type: c.rvCpn?.type === "pct" ? "pct" : "won", v: n(c.rvCpn?.v, 0, c.rvCpn?.type === "pct" ? 50 : 100000), days: n(c.rvCpn?.days, 60, 365) || 60 }, intl: intlCfg(c.intl) };
      await kv.put("shop:cfg", JSON.stringify(cfg)); return J({ ok: true, cfg: (await shopPub(kv)).cfg }); }
    if (Array.isArray(b.bulk)) { // 송장 한꺼번에 넣기: [{ id, carrier, track }]
      const res = [];
      for (const x of b.bulk.slice(0, 300)) { const r = await shopOrderSet(env, kv, String(x.id || ""), { carrier: x.carrier, track: x.track }).catch(() => ({ error: "server" }));
        res.push({ id: x.id, ok: !!r.ok, sms: r.sms || "", order: r.order }); }
      return J({ ok: true, res });
    }
    if (Array.isArray(b.banners)) { const r = bnClean(b.banners); if (r.error) return J({ ok: false, ...r }); // 첫 화면 배너
      await kv.put("shop:banner", JSON.stringify(r.list)); await shopPub(kv); return J({ ok: true, banners: r.list }); }
    if (b.sns) return J(await snsAdmin(env, kv, b.sns)); // SNS 글 초안 올리기 · 건너뛰기 [sns]
    if (b.review) { // 후기 가리기 · 보이기
      const k = String(b.review.key || ""); if (!/^shop:r:[\w-]+:\d{6}-[A-Z2-9]{4}$/.test(k)) return J({ error: "none" });
      const r = await kv.get(k, "json"); if (!r) return J({ error: "none" });
      r.hide = !!b.review.hide; await kv.put(k, JSON.stringify(r)); await shopRvAgg(kv, k.split(":")[2]); await shopHome(kv).catch(() => {}); return J({ ok: true }); // 가린 후기는 첫 화면 띠에서도 바로 뺀다
    }
    if (b.ptime && typeof b.ptime === "object") { // 상품 1개 출력 시간(시간) — '오늘 만들 것' 출력 계획이 쓴다
      const P = {}; for (const [k, v] of Object.entries(b.ptime).slice(0, 3000)) { const h = Math.round((+v || 0) * 100) / 100; if (/^[\w-]{1,60}$/.test(k) && h > 0 && h < 1000) P[k] = h; }
      await kv.put("shop:ptime", JSON.stringify(P)); return J({ ok: true, ptime: P });
    }
    if (b.fab && b.id) { // 외주 생산 주문(업체 여러 곳 가능, o.fabs) → 주문에 남기고 장부 매입 자동 기록 · del = 그 번호 지우기
      const id = String(b.id).replace(/[^\w-]/g, ""), o = await kv.get("shop:o:" + id, "json"); if (!o) return J({ error: "none" });
      const fabs = o.fabs || (o.fab ? [o.fab] : []);
      if (b.fab.del) { const no = String(b.fab.del).replace(/[^\w-]/g, ""), i = fabs.findIndex((f) => f.no === no); if (i < 0) return J({ error: "none" });
        await fabUnbook(kv, fabs[i].k || "shop:" + id, no);
        if (fabs[i].link === "auto" && fabs[i].jno) { const L = JSON.parse((await kv.get("jlc:nolink")) || "[]"); if (!L.includes(fabs[i].jno)) { L.push(fabs[i].jno); await kv.put("jlc:nolink", JSON.stringify(L.slice(-200))); } }
        fabs.splice(i, 1); o.fabs = fabs; delete o.fab; await shopSave(kv, id, o); return J({ ok: true, fabs }); }
      const x = jlcClean(b.fab); if (!x.no) return J({ error: "no", message: "업체 주문 번호를 넣어 주세요." });
      const i = fabs.findIndex((f) => f.no === x.no); if (i < 0 && fabs.length >= 10) return J({ error: "many", message: "주문 하나에 업체 주문은 10개까지예요." });
      x.k = i >= 0 ? fabs[i].k || "shop:" + id : fabs.length ? `shop:${id}:${x.no}` : "shop:" + id; // jlc:usd 누적의 열쇠
      const book = await jlcBook(env, kv, x.k, x, { biz: "쇼핑몰 " + (SHOP_BRAND[o.brand] || SHOP_BRAND.etc), what: "쇼핑몰 주문 " + id }); if (book) x.book = book;
      if (i >= 0) fabs[i] = x; else fabs.push(x); o.fabs = fabs; delete o.fab;
      await shopSave(kv, id, o); return J({ ok: true, fabs, fab: x });
    }
    return J(await shopOrderSet(env, kv, String(b.id || ""), b));
  }
  kv = kvWarm(kv, ["shop:actual", "shop:jlclinks", "shop:hooklog", "gmc:st", "gmc:ds", "gmc:reg", "shop:banner", "shop:colorst", "shop:cfee", "shop:sender", "shop:cpn", "shop:kakao", "shop:pub", "shop:kitcost", "shop:mat", "shop:buy", "shop:kitin", "pack:csv", "shop:set", "shop:seen", "shop:autoAt", "shop:ptime", "shop:fail:" + kday(Date.now())]); // 2026-12-31: 하나씩 기다려 4초 걸리던 것
  const [L, kvp, ol0, rv0, ld0, jq0, costs, sns] = await Promise.all([shopLite(env, url.origin), listJson(kv, "shop:p:", 2000), listJson(kv, "shop:o:", 500), listJson(kv, "shop:r:", 300), listJson(kv, "lead:", 800), listJson(kv, "jlc:q:", 60), listJson(kv, "prod:", 300), snsList(env, kv).catch(() => ({ rows: [], tok: {} }))]), byId = new Map(kvp.map((p) => [p.id, p])), products = [];
  for (const [sku, l] of Object.entries(L)) { const p = byId.get(sku); byId.delete(sku); products.push({ id: sku, sku, brand: l.b, name: l.n, slug: l.s, img: l.i, sci: l.sc || "", price: p?.price || 0, stock: p ? p.stock ?? null : null, active: !!p?.active, mto: !!p?.mto, np: p?.np || 0, options: (l.c || []).join(" · ") }); }
  products.push(...byId.values()); // 쇼핑몰 목록에 없는(밖에서 들어온) 상품
  if (trkOn(env)) { const now = Date.now(), due = ol0.filter((o) => o.status === "shipped" && o.track && TRK_ID[o.carrier] && now - (o.trkAt || 0) > 30 * 60e3).slice(0, 15); // 볼 때마다 30분 넘은 발송 주문을 새로 조회 (함께, 4초까지만 기다림)
    if (due.length) await Promise.race([Promise.all(due.map(async (d) => { const { id, ...o } = d; const x = await shopTrackOne(env, kv, id, o, now).catch(() => o); Object.assign(d, x, { id }); })), new Promise((r) => setTimeout(r, 4000))]); }
  const orders = ol0.map(({ tok, ...o }) => ({ ...o, trkLabel: o.trk ? TRK_ST[o.trk.code] || (o.trk.ev.length ? "" : "아직 택배사 기록 없음") : "" })); // 손님용 열쇠(tok)는 관리자 화면에도 내보내지 않는다
  const reviews = rv0.map((r) => ({ key: "shop:r:" + r.id, sku: r.id.split(":")[0], order: r.id.split(":")[1], s: r.s, t: r.t, n: r.n, at: r.at, hide: !!r.hide, ph: r.ph || [] })).sort((a, b) => b.at - a.at);
  const wait = {}, nlist = []; for (const l of ld0) { if (l.funnel !== "shop-notify") continue;
    { const m = String(l.message || "").match(/\(([\w-]+)\)\s*$/), re = String(l.message || "").startsWith(SHOP_RE); nlist.push({ id: l.id, at: l.at, name: l.name || "", phone: l.phone || "", email: l.email || "", country: l.country || "", lang: l.lang || "", addr: [l.addr1, l.addr2, l.city, l.state].filter(Boolean).join(", "), zip: l.zip || "", sku: m ? m[1] : /쇼핑몰 전체/.test(l.message || "") ? "쇼핑몰 전체" : /온등/.test(l.message || "") ? "온등 전체" : "아득 전체", kind: re ? "재입고" : "출시", sent: l.launchedAt || l.restockAt || 0 }); }
    if (l.launchedAt) continue; const m = String(l.message || "").match(/\(([\w-]+)\)\s*$/); const k = (String(l.message || "").startsWith(SHOP_RE) ? "re:" : "") + (m ? m[1] : /쇼핑몰 전체/.test(l.message || "") ? "쇼핑몰 전체" : /온등/.test(l.message || "") ? "온등 전체" : "아득 전체"); wait[k] = (wait[k] || 0) + 1; }
  return J({ kv: true, linked: true, actual: (await kv.get("shop:actual", "json")) || [], jlclinks: (await kv.get("shop:jlclinks", "json")) || null, hooklog: (await kv.get("shop:hooklog", "json")) || [], gmc: await gmcView(env, kv).catch(() => null), banners: (await kv.get("shop:banner", "json")) || [], colors: ADEUK_COLORS.map(({ k, n }) => ({ k, n })), colorst: (await kv.get("shop:colorst", "json")) || {}, cfee: (await kv.get("shop:cfee", "json")) || {}, sender: (await kv.get("shop:sender", "json")) || {}, reviews, notifyWait: wait, notifyList: nlist.sort((a, b) => b.at - a.at).slice(0, 500), coupons: (await kv.get("shop:cpn", "json")) || {}, pay: payable(env), jq: Object.fromEntries(jq0.map(({ id, ...q }) => [id, q])), osms: alertCfg(env).sms, sms: custSmsOn(env), smsVia: sensSmsOn(env) ? "SENS" : aligoOn(env) ? "알리고" : "", tg: alertCfg(env).tg, kakao: kakaoOn(env), kakaoVia: sensKakaoOn(env) ? "SENS" : kakaoOn(env) ? "알리고" : "", trk: trkOn(env), kakaoCodes: (await kv.get("shop:kakao", "json")) || {}, tpl: SHOP_TPL, phone: ORG.phone, orderUrl: SHOP_ORDER_URL, st: SHOP_ST, orders, products, cfg: (await shopPubGet(kv)).cfg, sns, kitcost: await kv.get("shop:kitcost", "json"), costs, mats: matList(await matGet(kv)), buys: await buyGet(kv), kitin: (await kv.get("shop:kitin", "json")) || {}, pack: await kv.get("pack:csv", "json"),
    sets: (await kv.get("shop:set", "json")) || {}, seenAt: +((await kv.get("shop:seen")) || 0), autoAt: +((await kv.get("shop:autoAt")) || 0), ptime: (await kv.get("shop:ptime", "json")) || {}, fail: (await kv.get("shop:fail:" + kday(Date.now()), "json")) || null });
}
// ── 입점 브랜드 (위탁판매) [shop-partner] ──────────────────────────────
// 다른 브랜드의 물건을 이 쇼핑몰에서 '위탁판매'로 판다: 손님에게 파는 사람(판매자)은 유어팀, 결제 · 주문 · CS 창구도 유어팀(기존 결제 그대로).
//   매달 브랜드에 (판매액 − 환불 − 판매 수수료)를 보낸다. 결제 대행사의 '나눠 정산'은 쓰지 않는다.
// KV
//   shop:pa:<번호>        입점 신청서 { at, st: new|review|ok|no, memo, brand, person, phone, email, web, cat, summary, price } — 1년 뒤 저절로 지움
//   shop:brands           입점 브랜드 { <열쇠>: { name, line, logo, rate 수수료 %, status on|off, contact, phone, email, bank 지급 계좌(글), skus [..], ships, shipFee, at } }
//                         skus: 'SKU' 그대로 또는 끝에 * 를 붙인 앞머리(예: 'MOOD-*'). 아득 · 온등은 유어팀 브랜드라 여기에 넣지 않는다(수수료 없음).
//                         ships: 브랜드가 직접 보냄 → 결제 알림에 받는 분 이름 · 연락처 · 주소를 넣는다. 아니면(유어팀 창고 입고) 주문 번호 · 상품 · 수량만.
//                         shipFee: 손님이 낸 배송비를 그 브랜드 몫으로 (끄면 배송비는 유어팀 몫 — 기본)
//   shop:settle:<YYYY-MM> 달마다 정산 완료 표시 { <열쇠>: { done, at, payout, memo } }
// 주소: POST /api/shop/partner-apply (공개) · /api/admin/shop/partners · /api/admin/shop/settle (사장님만)
const PARTNER_RATE0 = 10; // 새 브랜드 기본 판매 수수료 % (결제 수수료 포함) — shop/partners.json 의 rate 와 같게
const PA_ST = { new: "신규", review: "검토", ok: "승인", no: "반려" };
const PA_OWN = { adeuk: 1, ondeung: 1, etc: 1 }; // 유어팀 자체 브랜드 — 입점 브랜드 열쇠로 쓸 수 없다
const kmon = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 7);
// sku 가 어느 입점 브랜드의 것인가 → 브랜드 열쇠 또는 "" (유어팀 자체 상품)
function partnerOf(brands, sku) {
  sku = String(sku || "");
  for (const [k, B] of Object.entries(brands || {})) for (const x of (B && B.skus) || []) { const s = String(x || "").trim(); if (!s) continue;
    if (s.endsWith("*") ? sku.startsWith(s.slice(0, -1)) : sku === s) return k; }
  return "";
}
// 한 달 정산 계산 (서버 안에서만 쓰는 순수 계산 — 시험 스크립트도 이 함수를 그대로 부른다)
//   판매액: 그 달(한국 시간)에 결제된 주문의 그 브랜드 상품 금액(판매가 × 수량). 쿠폰 · 묶음 할인은 유어팀 부담이라 빼지 않는다.
//   환불: 그 달에 실제로 돌려준 환불 중 그 브랜드 몫(주문 상품 금액에서 차지하는 비율, 주문을 다 돌려준 환불이면 남은 몫 전부). 지난달 주문의 환불도 이번 달에 뺀다.
//   수수료 = (판매액 − 환불) × 수수료율, 지급액 = 판매액 − 환불 − 수수료 (+ 배송비가 브랜드 몫이면 배송비, 수수료 없이)
//   세트 상품: 구성품이 한 브랜드면 세트 값 전부, 여러 브랜드가 섞이면 구성품 수량 비율로 나누고 줄에 '섞인 세트'를 적는다.
function settleCalc(orders, brands, ym) {
  const out = {};
  for (const [k, B] of Object.entries(brands || {})) out[k] = { key: k, name: B.name || k, rate: +B.rate >= 0 ? +B.rate : PARTNER_RATE0, orders: 0, qty: 0, sales: 0, refund: 0, ship: 0, commission: 0, payout: 0, rows: [] };
  const share = (o) => { // 주문 한 건에서 브랜드마다 { amt 상품 금액, qty, names, mixed }
    const m = {};
    for (const it of o.items || []) {
      const line = Math.round((+it.price || 0) * (+it.qty || 0));
      if (Array.isArray(it.parts) && it.parts.length) {
        const tot = it.parts.reduce((a, p) => a + (+p.q || 1), 0), by = {};
        for (const p of it.parts) { const k = partnerOf(brands, p.sku); if (k) by[k] = (by[k] || 0) + (+p.q || 1); }
        const ks = Object.keys(by);
        for (const k of ks) { const x = (m[k] = m[k] || { amt: 0, qty: 0, names: [], mixed: false }); x.amt += Math.round((line * by[k]) / tot); x.qty += by[k] * (+it.qty || 0); x.names.push(`${it.name}×${it.qty}`); if (by[k] < tot) x.mixed = true; }
        continue;
      }
      const k = partnerOf(brands, it.sku); if (!k) continue;
      const x = (m[k] = m[k] || { amt: 0, qty: 0, names: [], mixed: false }); x.amt += line; x.qty += +it.qty || 0; x.names.push(`${it.name}${it.option ? "(" + it.option + ")" : ""}×${it.qty}`);
    }
    return m;
  };
  for (const o of orders || []) {
    if (!o || !o.paidAt) continue;
    const m = share(o), ks = Object.keys(m).filter((k) => out[k]); if (!ks.length) continue;
    const sub = (o.items || []).reduce((a, it) => a + Math.round((+it.price || 0) * (+it.qty || 0)), 0) || 1;
    const log = ((o.refund && o.refund.log) || []).filter((e) => e && e.ok).sort((a, b) => a.at - b.at);
    if (!log.length && o.refund && o.refund.total > 0) log.push({ at: o.refund.at || o.paidAt, amount: o.refund.total, ok: true }); // 옛 주문(기록 없이 합계만)
    for (const k of ks) {
      const x = m[k], R = out[k], paidIn = kmon(o.paidAt) === ym;
      let cum = 0, run = 0, ref = 0;
      for (const e of log) { run += +e.amount || 0; const last = run >= (o.total || 0);
        const part = Math.max(0, Math.min(x.amt - cum, last ? x.amt - cum : Math.round(((+e.amount || 0) * x.amt) / sub))); cum += part;
        if (kmon(e.at) === ym) ref += part; }
      const shipShare = brands[k] && brands[k].shipFee && paidIn ? Math.round(((+o.ship || 0) * x.amt) / sub) : 0;
      if (!paidIn && !ref) continue;
      if (paidIn) { R.orders++; R.qty += x.qty; R.sales += x.amt; R.ship += shipShare; }
      R.refund += ref;
      R.rows.push({ id: o.id || "", paidAt: o.paidAt, status: o.status || "", items: x.names.join(", "), qty: paidIn ? x.qty : 0, sales: paidIn ? x.amt : 0, refund: ref, ship: shipShare, mixed: x.mixed, late: !paidIn });
    }
  }
  for (const R of Object.values(out)) { R.commission = Math.round(((R.sales - R.refund) * R.rate) / 100); R.payout = R.sales - R.refund - R.commission + R.ship; R.rows.sort((a, b) => a.paidAt - b.paidAt); }
  return out;
}
const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function settleCsv(ym, res, done) { // 엑셀에서 한글이 깨지지 않게 UTF-8 BOM
  const L = [["정산월", "브랜드", "구분", "주문 번호", "결제일", "상품", "수량", "판매액", "환불", "브랜드 배송비", "수수료율(%)", "수수료", "지급액", "정산 상태"]];
  for (const R of Object.values(res)) {
    L.push([ym, R.name, "합계", `${R.orders}건`, "", "", R.qty, R.sales, R.refund, R.ship, R.rate, R.commission, R.payout, done[R.key] && done[R.key].done ? "정산 완료" : "정산 전"]);
    for (const r of R.rows) L.push([ym, R.name, r.late ? "지난 주문 환불" : "주문", r.id, kday(r.paidAt), r.items + (r.mixed ? " (섞인 세트)" : ""), r.qty, r.sales, r.refund, r.ship, "", "", "", SHOP_ST[r.status] || r.status]);
  }
  return "﻿" + L.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
const paClean = (v, n) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, " ").trim().slice(0, n);
async function partnerApply(req, env) { // 공개 입점 신청서 (JSON) — 주소마다 한 시간 5번, 로봇 칸(website)을 채우면 조용히 버림
  const kv = store(env), no = (message, status = 200) => new Response(JSON.stringify({ ok: false, message }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  if (!kv) return no("신청을 받을 준비가 아직 안 됐어요. 이메일로 보내 주세요.");
  if (+(req.headers.get("content-length") || 0) > 16000) return no("내용이 너무 길어요.", 413);
  if (shopBusy(req, 5)) return no("잠시 뒤 다시 시도해 주세요.", 429);
  const raw = await req.text().catch(() => ""); if (raw.length > 16000) return no("내용이 너무 길어요.", 413);
  let b; try { b = JSON.parse(raw); } catch { return no("신청서를 읽지 못했어요."); }
  if (!b || typeof b !== "object") return no("신청서를 읽지 못했어요.");
  if (paClean(b.website, 200)) return J({ ok: true }); // 로봇
  const A = { brand: paClean(b.brand, 60), person: paClean(b.person, 40), phone: paClean(b.phone, 20).replace(/[^\d-]/g, ""), email: paClean(b.email, 100), web: paClean(b.web, 200),
    cat: paClean(b.cat, 40), summary: paClean(b.summary, 1500), price: paClean(b.price, 60) };
  if (!b.agree) return no("개인정보 수집 · 이용에 동의해 주세요.");
  if (!A.brand) return no("브랜드 이름을 넣어 주세요.");
  if (!A.person) return no("담당자 이름을 넣어 주세요.");
  if (!/^0\d{8,10}$/.test(A.phone.replace(/\D/g, ""))) return no("연락받을 전화번호를 다시 확인해 주세요.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(A.email)) return no("이메일 주소를 다시 확인해 주세요.");
  if (A.summary.length < 10) return no("어떤 상품인지 10자 이상 적어 주세요.");
  const now = Date.now(), id = new Date(now + 9 * 3600e3).toISOString().slice(2, 19).replace(/[-:T]/g, "") + "-" + rid(4);
  await kv.put("shop:pa:" + id, JSON.stringify({ at: now, st: "new", memo: "", ...A }), { expirationTtl: 365 * 86400 });
  await ownerAlert(env, `💬 쇼핑몰 입점 신청: ${A.brand} (${A.cat || "분류 없음"}) · ${A.person} ${A.phone} · ${A.summary.slice(0, 50)}`, "shop/partner").catch(() => {});
  return J({ ok: true });
}
function partnerBrandClean(k, x, old = {}) {
  const s = paClean, n = (v, d) => (v === "" || v == null || !isFinite(+v) ? d : Math.max(0, Math.min(100, Math.round(+v * 10) / 10)));
  const skus = (Array.isArray(x.skus) ? x.skus : String(x.skus || "").split(/[\s,]+/)).map((v) => String(v).trim().replace(/[^\w*-]/g, "").slice(0, 60)).filter(Boolean).slice(0, 500);
  return { name: s(x.name, 40) || old.name || k, line: s(x.line, 80), logo: s(x.logo, 200).replace(/^(?!\/|https:\/\/).*/, ""), rate: n(x.rate, old.rate ?? PARTNER_RATE0),
    status: x.status === "off" ? "off" : "on", contact: s(x.contact, 40), phone: s(x.phone, 20).replace(/[^\d-]/g, ""), email: s(x.email, 100), bank: s(x.bank, 120),
    skus, ships: !!x.ships, shipFee: !!x.shipFee, memo: s(x.memo, 500), at: Date.now() };
}
async function partnerAdmin(req, env, kv) { // 사장님만 (NEED 표) — 신청서 목록 · 상태 · 메모, 입점 브랜드 고치기
  if (!kv) return J({ kv: false });
  if (req.method === "PUT") {
    const b = await req.json().catch(() => ({}));
    if (b.app) { const id = String(b.app.id || ""); if (!/^[\w-]{6,40}$/.test(id)) return J({ error: "id" });
      const k = "shop:pa:" + id, A = await kv.get(k, "json"); if (!A) return J({ error: "none" });
      if (b.app.del) { await kv.delete(k); return J({ ok: true }); }
      if (PA_ST[b.app.st]) A.st = b.app.st; if (b.app.memo != null) A.memo = paClean(b.app.memo, 1000); A.upd = Date.now();
      await kv.put(k, JSON.stringify(A), { expirationTtl: 365 * 86400 }); return J({ ok: true, app: { id, ...A } }); }
    if (b.brand) { const key = String(b.brand.key || "").toLowerCase();
      if (!/^[a-z][a-z0-9]{1,19}$/.test(key) || PA_OWN[key]) return J({ error: "key", message: "브랜드 열쇠는 영문 소문자 · 숫자 2~20자로, 아득 · 온등과 다르게 정해 주세요." });
      const M = (await kv.get("shop:brands", "json")) || {};
      if (b.brand.del) delete M[key]; else M[key] = partnerBrandClean(key, b.brand, M[key]);
      await kv.put("shop:brands", JSON.stringify(M)); shopBrandAt = 0; return J({ ok: true, brands: M }); }
    return J({ error: "what" });
  }
  const apps = (await listJson(kv, "shop:pa:", 300)).sort((a, b) => b.at - a.at);
  return J({ kv: true, apps, st: PA_ST, brands: (await kv.get("shop:brands", "json")) || {}, rate0: PARTNER_RATE0, sms: custSmsOn(env) });
}
async function partnerSettle(req, env, kv, url) { // 사장님만 — GET ?m=YYYY-MM[&csv=1] · PUT { m, key, done, memo }
  if (!kv) return J({ kv: false });
  if (req.method === "PUT") {
    const b = await req.json().catch(() => ({})), m = String(b.m || ""), key = String(b.key || "");
    if (!/^\d{4}-\d{2}$/.test(m) || !/^[a-z][a-z0-9]{1,19}$/.test(key)) return J({ error: "m" });
    const D = (await kv.get("shop:settle:" + m, "json")) || {};
    D[key] = { done: !!b.done, at: Date.now(), payout: Math.round(+b.payout || 0), memo: paClean(b.memo, 300) };
    await kv.put("shop:settle:" + m, JSON.stringify(D)); return J({ ok: true, done: D });
  }
  const m = /^\d{4}-\d{2}$/.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : kmon(Date.now() - 15 * 864e5);
  const brands = (await kv.get("shop:brands", "json")) || {}, orders = await listJson(kv, "shop:o:", 3000);
  const res = settleCalc(orders, brands, m), done = (await kv.get("shop:settle:" + m, "json")) || {};
  if (url.searchParams.get("csv")) return new Response(settleCsv(m, res, done), { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "content-disposition": `attachment; filename="settle-${m}.csv"` } });
  return J({ kv: true, m, res, done, many: orders.length >= 3000 });
}
async function partnerOrderNotify(env, kv, id, o) { // 결제된 주문에 입점 브랜드 상품이 있으면 그 브랜드에 알림 (문자 열쇠가 없으면 기록만). 실패해도 주문은 그대로.
  const brands = (await kv.get("shop:brands", "json")) || {}; if (!Object.keys(brands).length) return 0;
  const by = {};
  for (const it of o.items || []) {
    const ks = Array.isArray(it.parts) && it.parts.length ? [...new Set(it.parts.map((p) => partnerOf(brands, p.sku)).filter(Boolean))] : [partnerOf(brands, it.sku)].filter(Boolean);
    for (const k of ks) (by[k] = by[k] || []).push(`${it.name}${it.option ? "(" + it.option + ")" : ""} ${it.qty}개`);
  }
  o.pn = o.pn || {}; let n = 0;
  for (const [k, lines] of Object.entries(by)) {
    const B = brands[k]; if (!B || B.status === "off" || o.pn[k]) continue;
    const to = o.to || o.buyer || {}; // 선물이면 받는 분
    const msg = `[유어팀 쇼핑몰] ${B.name} 새 주문 ${id}\n${lines.join("\n")}` + (B.ships ? `\n\n받는 분: ${to.name || ""} ${to.phone || ""}\n주소: ${o.addr || ""}${o.memo ? "\n배송 메모: " + o.memo : ""}${o.gift ? "\n선물 주문 — 가격이 적힌 종이를 넣지 말아 주세요" + (o.gift.msg ? "\n메시지 카드: " + o.gift.msg : "") + (o.gift.wrap ? " · 선물 포장" : "") : ""}\n보내신 뒤 택배사 · 송장 번호를 유어팀에 알려 주세요.` : "\n\n유어팀 창고에서 보냅니다(알림용).");
    const ok = B.phone ? await smsSend(env, [B.phone], msg, "입점 브랜드 주문 알림").catch(() => false) : false;
    o.pn[k] = { at: Date.now(), how: ok ? "sms" : "off" }; n++;
  }
  return n;
}
// ── [shop 끝] ──

// ── 3D프린팅 의뢰 후기 [p3-review] ──
// 손님: 주문 조회(/order/)에서 발송 · 완료된 3D 주문에 후기(별점 · 글 · 사진 3장까지 · '홈페이지에 공개해도 좋아요' 동의).
//   견적 번호 하나에 후기 하나. 다시 쓰면 고치고, 고친 후기는 다시 '숨김'이 된다(사장님이 다시 공개를 눌러야 실린다).
// KV p3:r:<견적 번호> = { s 별점, t 글, n 가린 이름, ok 공개 동의, pub 공개한 때(0 = 숨김), lead, at 처음 쓴 때, ed 고친 때, wd · wn 그날 쓴 횟수, ph [사진 번호] }
//   사진 p3:rp:<무작위 12자>(그림 그대로, metadata ct · rk 후기 열쇠) · 공개 묶음 p3:rv = { n, sum, rows } — 사장님이 공개한 것(동의한 것)만.
//   3D 메인 페이지(워커가 FAQ 앞에 HTML 로 끼움) · GET /api/p3/reviews 는 이 묶음만 읽는다. 검색엔진용 별점(aggregateRating)은 넣지 않는다(자기 서비스 후기라 구글 정책상 표시 안 됨).
// 후기 부탁: 매일 정기 작업(/api/sub/renew)이 발송 · 완료 뒤 5~30일 된 3D 주문에 문자 한 번(lead.p3ask). 알리고 열쇠가 없으면 보내지 않는다.
const P3_PH = /^[A-Za-z0-9]{12}$/;
const p3Mask = (n) => { const x = [...String(n || "").replace(/\s+/g, "")]; return x.length ? x[0] + "○".repeat(Math.max(1, Math.min(2, x.length - 1))) : "의뢰 고객"; };
const p3CanReview = (L) => !!L && (L.status === "shipped" || L.status === "done") && is3dLead(L);
const p3Mine = (R) => (R ? { s: R.s, t: R.t, ok: !!R.ok, pub: !!R.pub, ph: (R.ph || []).length, at: R.ed || R.at } : {});
async function p3Find(kv, b) { // 주문 조회와 같은 확인: 견적 번호 + 연락처 뒷자리 4자리
  const no = String(b.no || "").trim().toUpperCase(), p4 = String(b.phone || "").replace(/\D/g, "").slice(-4);
  if (!/^\d{6}-[A-Z0-9]{4}$/.test(no) || p4.length !== 4) return null;
  const qid = await kv.get("qno:" + no), q = qid && (await kv.get("qdoc:" + qid, "json")), L = q && q.lead ? await kv.get("lead:" + q.lead, "json") : null;
  if (!q || !L || String(L.phone || "").replace(/\D/g, "").slice(-4) !== p4) return null;
  return { no, q, L, lid: q.lead };
}
let P3RV = null, P3RV_AT = 0;
async function p3RvGet(kv) { // 공개 묶음 (같은 서버 안에서 1분 기억)
  if (P3RV && Date.now() - P3RV_AT < 60e3) return P3RV;
  P3RV = (await kv.get("p3:rv", "json")) || { n: 0, sum: 0, rows: [] }; P3RV_AT = Date.now(); return P3RV;
}
async function p3Agg(kv) { // 공개 묶음을 다시 만든다 (공개 · 숨기기 · 손님이 공개된 후기를 고쳤을 때)
  const rows = (await listJson(kv, "p3:r:", 2000)).filter((r) => r.pub && r.ok).sort((a, b) => b.at - a.at);
  const A = { n: rows.length, sum: rows.reduce((t, r) => t + r.s, 0), rows: rows.slice(0, 30).map((r) => ({ s: r.s, t: r.t, n: r.n, d: kday(r.at), ph: r.ph || [] })), at: Date.now() };
  await kv.put("p3:rv", JSON.stringify(A)); P3RV = A; P3RV_AT = Date.now(); return A;
}
async function p3Review(req, env) {
  const kv = store(env); if (!kv) return J({ ok: false, message: "지금은 후기를 받을 수 없어요." });
  if (shopBusy(req, 10)) return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." });
  const b = await req.json().catch(() => ({})), f = await p3Find(kv, b);
  if (!f) return J({ ok: false, message: "주문을 찾지 못했어요. 견적 번호와 연락처 뒷자리를 확인해 주세요." });
  if (!p3CanReview(f.L)) return J({ ok: false, message: "발송이 끝난 주문에만 후기를 쓸 수 있어요." });
  const st = Math.round(+b.stars), t = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!(st >= 1 && st <= 5)) return J({ ok: false, message: "별점을 골라 주세요." });
  if (t.length < 5) return J({ ok: false, message: "후기를 다섯 글자 넘게 적어 주세요." });
  const key = "p3:r:" + f.no, old = await kv.get(key, "json"), now = Date.now(), day = kday(now), wn = old && old.wd === day ? old.wn || 0 : 0;
  if (wn >= 5) return J({ ok: false, message: "오늘은 더 고칠 수 없어요. 내일 다시 해 주세요." });
  let ph = (old && old.ph) || [];
  const np = rvPhotos(b.photos);
  if (np.length || b.dropPhotos) { // 새 사진을 올리면 예전 사진은 지우고 바꾼다 (사진 없이 고치면 예전 사진 그대로)
    for (const id of ph) await kv.delete("p3:rp:" + id).catch(() => {});
    ph = []; for (const p of np) { const id = rid(12); await kv.put("p3:rp:" + id, p.bin, { metadata: { ct: p.ct, rk: key } }); ph.push(id); } }
  const R = { s: st, t, n: p3Mask(f.L.name), ok: !!b.agree, pub: 0, lead: f.lid, at: (old && old.at) || now, ed: now, wd: day, wn: wn + 1, ...(ph.length ? { ph } : {}) };
  await kv.put(key, JSON.stringify(R));
  if (old && old.pub) await p3Agg(kv); // 공개돼 있던 후기를 고치면 다시 숨김 → 공개 묶음에서 뺀다
  f.L.p3rv = now; await kv.put("lead:" + f.lid, JSON.stringify(f.L), { expirationTtl: LEAD_TTL });
  await ownerLater(env, `3D 의뢰 ${old ? "후기 수정" : "새 후기"} ★${st}${ph.length ? ` · 사진 ${ph.length}장` : ""} ${f.no}${R.ok ? "" : " (공개 동의 안 함)"}: ${t.slice(0, 60)} · 공개할지는 아래를 눌러 정해 주세요`, "inbox/review").catch(() => {});
  return J({ ok: true, review: p3Mine(R) });
}
async function p3ReviewAsk(env, now = Date.now()) { // 발송 · 완료 5~30일 뒤 후기 부탁 문자 (정기 작업 · 주문마다 한 번)
  const kv = store(env); if (!kv) return { on: false };
  if (!custSmsOn(env)) return { sms: false };
  let sent = 0, fail = 0;
  for (const { id, ...L } of await listJson(kv, "lead:", 500)) {
    if (sent + fail >= 20) break;
    if ([...(L.replies || []), ...(L.mails || [])].some((r) => r.st !== "fail" && /#review/.test(r.t || ""))) continue; // 문의함에서 사람이 이미 부탁했다
    if (!p3CanReview(L) || L.p3rv || L.p3ask || !L.qdoc || !/^01\d{8,9}$/.test(String(L.phone || "").replace(/\D/g, ""))) continue;
    const base = L.doneAt || L.shipAt || L.updatedAt || 0; if (!base || now - base < 5 * 864e5 || now - base > 30 * 864e5) continue;
    const q = await kv.get("qdoc:" + L.qdoc, "json"); if (!q || !q.no || q.lead !== id) continue;
    if (await kv.get("p3:r:" + q.no)) { L.p3rv = L.p3rv || now; await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); continue; }
    const ok = await shopSms(env, L.phone, `[유어팀] 맡겨 주신 3D프린팅 작업(견적 번호 ${q.no})은 마음에 드셨나요? 별점과 짧은 후기를 남겨 주시면 큰 힘이 됩니다. 1분이면 되고 사진은 선택이에요. https://ur-team.com/order/?no=${q.no}#review (연락처 뒷자리 4자리로 들어가요)`).catch(() => false);
    L.p3ask = now; if (!ok) L.p3askFail = 1; ok ? sent++ : fail++; // 실패해도 다시 보내지 않는다 (한 번만)
    await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL });
  }
  return { sent, fail };
}
function p3Html(A) { // 3D 메인 페이지 FAQ 앞에 끼울 '실제 의뢰 후기' 구역 (공개 후기가 없으면 아무것도 넣지 않는다)
  if (!A || !A.n || !(A.rows || []).length) return "";
  const avg = Math.round((A.sum / A.n) * 10) / 10, star = (s) => "★".repeat(s) + "☆".repeat(5 - s), e = xmlEsc;
  const li = A.rows.slice(0, 9).map((r) => `<li><p class="p3rv__s"><span aria-hidden="true">${star(r.s)}</span><span class="sr-only">별점 5점 만점에 ${r.s}점</span></p><p class="p3rv__t">${e(r.t)}</p>`
    + (r.ph && r.ph.length ? `<p class="p3rv__ph">${r.ph.filter((p) => P3_PH.test(p)).map((p, i) => `<a href="/api/p3/rphoto?id=${p}" target="_blank" rel="noopener"><img src="/api/p3/rphoto?id=${p}" alt="후기 사진 ${i + 1}" width="88" height="88" loading="lazy" decoding="async"></a>`).join("")}</p>` : "")
    + `<p class="p3rv__m">${e(r.n)} · ${e(r.d)}</p></li>`).join("");
  return `<section class="sec" id="reviews" aria-labelledby="p3rv-h"><style>.p3rv__sum{margin:0 0 18px;font-size:17px}.p3rv__sum b{font-size:22px}.p3rv__sum .p3rv__s{color:#b7791f;margin-right:6px}`
    + `.p3rv{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}.p3rv li{display:grid;gap:8px;align-content:start;padding:20px;border:1px solid var(--line-2);border-radius:var(--r);background:#fff}`
    + `.p3rv p{margin:0}.p3rv .p3rv__s{color:#b7791f;letter-spacing:2px}.p3rv__t{line-height:1.7;overflow-wrap:anywhere}.p3rv__m{color:var(--muted);font-size:14px}.p3rv__ph{display:flex;gap:8px;flex-wrap:wrap}.p3rv__ph img{width:88px;height:88px;object-fit:cover;border-radius:var(--r);border:1px solid var(--line)}.p3rv__note{margin-top:14px;color:var(--muted);font-size:14px}</style>`
    + `<div class="wrap"><div class="head"><p class="eyebrow">실제 의뢰 후기</p><h2 class="h2" id="p3rv-h">맡겨 주신 분들이 남긴 후기</h2></div>`
    + `<p class="p3rv__sum"><span class="p3rv__s" aria-hidden="true">${star(Math.round(avg))}</span>평균 <b>${avg}</b> / 5 · 후기 <b>${A.n}</b>개</p><ul class="p3rv">${li}</ul>`
    + `<p class="p3rv__note">물건을 받은 분이 주문 조회 화면에서 직접 남기고 홈페이지 공개에 동의한 후기입니다. 이름은 가렸고, 평균 별점과 개수는 여기 실린 후기로 계산했습니다.</p></div></section>`;
}
async function p3Page(req, env, url) { // /3d-printing/ 을 내보낼 때 공개 후기를 HTML 로 끼운다 (검색엔진 · AI 가 읽을 수 있게)
  const h0 = new Headers(req.headers); h0.delete("if-none-match"); h0.delete("if-modified-since"); // 후기가 바뀌어도 옛 화면(304)이 남지 않게
  const r = await env.ASSETS.fetch(new Request(url.toString(), { method: req.method, headers: h0 }));
  const kv = store(env); if (!kv || req.method !== "GET" || r.status !== 200 || !(r.headers.get("content-type") || "").includes("text/html")) return r;
  let html = ""; try { html = p3Html(await p3RvGet(kv)); } catch {}
  if (!html) return r;
  const h = new Headers(r.headers); h.delete("content-length"); h.delete("etag");
  return new HTMLRewriter().on("section#faq", { element(el) { el.before(html, { html: true }); } }).transform(new Response(r.body, { status: r.status, headers: h }));
}
async function p3Admin(req, env, url, owner) { // 관리자: 목록(GET) · 사진(GET ?photo=) · 공개 · 숨기기 · 지우기(PUT, 사장님만)
  const kv = store(env); if (!kv) return J({ kv: false });
  if (req.method === "GET") {
    const pid = String(url.searchParams.get("photo") || "");
    if (pid) { if (!P3_PH.test(pid)) return new Response("", { status: 404 }); const g = await kv.getWithMetadata("p3:rp:" + pid, "arrayBuffer"); if (!g || !g.value) return new Response("", { status: 404 });
      return new Response(g.value, { headers: { "content-type": (g.metadata && g.metadata.ct) || "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" } }); }
    const rows = (await listJson(kv, "p3:r:", 300)).map((r) => ({ no: r.id, s: r.s, t: r.t, n: r.n, ok: !!r.ok, pub: r.pub || 0, at: r.at, ed: r.ed || r.at, ph: r.ph || [], lead: r.lead })).sort((a, b) => b.ed - a.ed);
    return J({ kv: true, rows, owner, sms: custSmsOn(env) });
  }
  if (req.method !== "PUT") return new Response("", { status: 405 });
  if (!owner) return J({ error: "perm" });
  const b = await req.json().catch(() => ({})), no = String(b.no || "").toUpperCase(); if (!/^\d{6}-[A-Z0-9]{4}$/.test(no)) return J({ error: "none" });
  const key = "p3:r:" + no, R = await kv.get(key, "json"); if (!R) return J({ error: "none" });
  if (b.del) { for (const id of R.ph || []) await kv.delete("p3:rp:" + id).catch(() => {}); await kv.delete(key); if (R.pub) await p3Agg(kv); return J({ ok: true }); }
  if (b.pub && !R.ok) return J({ error: "agree", message: "손님이 공개에 동의하지 않은 후기는 공개할 수 없습니다." });
  R.pub = b.pub ? Date.now() : 0; await kv.put(key, JSON.stringify(R)); const A = await p3Agg(kv);
  return J({ ok: true, pub: R.pub, n: A.n });
}
// ── [p3-review 끝] ──

// ══════════════════════════════════════════════════════════════════════════════
// [ai3d] 사진 · 글 → 3D 모델 (AI 3D 만들기, 2026-12-17 사장님 결정)
//   엔진 3곳: Tripo(Secret TRIPO_API_KEY) · Meshy(MESHY_API_KEY) · 텐센트 Hunyuan3D(TENCENT_SECRET_ID · TENCENT_SECRET_KEY, 지역 변수 HY3D_REGION 기본 ap-singapore).
//   열쇠가 있는 엔진만 손님 화면에 보인다. 한 번 만들 때마다 엔진 회사에 돈이 나가므로
//   로그인(3D 도구의 구글 · 카카오)한 손님만, 한 사람 하루 cfg.per 번 · 사이트 전체 하루 cfg.daily 번까지(관리자 설정 KV ai3d:cfg).
//   사장님 · 관리자 기기(ut_owner · ut_admin)는 횟수 제한 없음(전체 횟수에는 센다).
//   작업 기록 KV ai3d:job:<번호>(8일) — 만든 사람만 진행 상황 · 파일을 받는다. 파일은 엔진 회사 주소에서 그대로 받아 넘긴다(저장하지 않음).
//   응답 모양은 각 회사 설명서(2026-12-17 확인) 기준 — 실제 첫 응답이 다르면 ai3dPoll 의 읽는 곳만 고친다.
// ══════════════════════════════════════════════════════════════════════════════
// 2026-12-17 사장님 결정: AI 3D 만들기는 유료 — 매달 카드 자동결제 구독(월 price 원 · quota 번) + 다 쓰면 추가 횟수(xn 번 xprice 원, 일반 결제창). 무료 체험 없음.
// daily = 사이트 전체 하루 안전 한도(엔진 비용 폭주 막기). 사장님 · 관리자 기기는 횟수 · 결제 없이.
const AI3D_DEF = { on: true, daily: 100, price: 9900, quota: 10, xn: 5, xprice: 4900, eng: { tripo: true, meshy: true, hy3d: true } };
// 2026-12-31 사장님 결정: 페이지를 내리고 보관. 새 구독 · 추가 결제 · 만들기 · 매달 자동결제를 모두 멈춘다(해지와 완성 파일 받기는 됨). 다시 열기: 이 값을 true 로, src/archive/image-to-3d.html 을 src/pages/3d-tools/ 로, site.json "hold" 에서 그 줄을 지운다
const AI3D_OPEN = false;
const AI3D_SUB = { ITEM: "유어팀 AI 3D 만들기 월 구독", XITEM: "유어팀 AI 3D 만들기 추가 횟수", PREFIX: "ai3-", XPREFIX: "ai3x-", PAGE: "/3d-tools/image-to-3d/" };
const AI3D_ENG = {
  tripo: { name: "Tripo3D", modes: ["image", "multi", "text"] },
  meshy: { name: "Meshy", modes: ["image", "multi"] },
  hy3d: { name: "Hunyuan3D", modes: ["image", "multi", "text"] },
};
const AI3D_USE = { print: "3D 프린팅용 (색 입힘)", shape: "모양만 (색 없음)", low: "단순한 모양 (로우폴리)" };
const AI3D_VIEWS = ["front", "left", "back", "right"];
const ai3dKey = (env, e) => e === "tripo" ? !!String(env.TRIPO_API_KEY || "").trim() : e === "meshy" ? !!String(env.MESHY_API_KEY || "").trim() : e === "hy3d" ? !!(String(env.TENCENT_SECRET_ID || "").trim() && String(env.TENCENT_SECRET_KEY || "").trim()) : false;
async function ai3dCfg(env) { const kv = store(env); let c = {}; if (kv) { try { c = (await kv.get("ai3d:cfg", "json")) || {}; } catch {} }
  if (!c.v2 && c.quota === 15) c.quota = 10; // 2026-12-17 요금 변경(15번 → 10번) 전에 저장된 설정
  return { ...AI3D_DEF, ...c, eng: { ...AI3D_DEF.eng, ...(c.eng || {}) } }; }
const ai3dEngines = (env, cfg) => Object.keys(AI3D_ENG).filter((e) => cfg.eng[e] !== false && ai3dKey(env, e));
const ai3dMonth = (now = Date.now()) => tgToday(now).slice(0, 7);
async function ai3dCount(kv, key) { try { return parseInt(await kv.get(key), 10) || 0; } catch { return 0; } }
async function ai3dBump(kv, key, ttl) { const n = (await ai3dCount(kv, key)) + 1; await kv.put(key, String(n), ttl ? { expirationTtl: ttl } : undefined); return n; }
async function ai3dWho(req, env) { // { uid, boss } — 로그인 손님 또는 사장님 · 관리자 기기
  const boss = (await ownerPass(req, env)) || !!(await authed(req, env));
  const uid = await tgSession(req, env);
  return { uid: uid || (boss ? "owner" : ""), boss };
}
// ── 구독 (계정 a.ai: status · key · card · day · next · from(이번 기간 시작) · used(이번 기간 쓴 횟수) · extra(추가 횟수, 기간과 상관없이 남음) · pays) ──
const ai3dPaid = (a, now = Date.now()) => { // 구독 기간인가 (해지해도 다음 결제일 전날까지)
  const s = a && a.ai, t = tgToday(now); if (!s || !s.next && !s.until) return false;
  if (s.status === "active" || s.status === "past_due") return !!(s.next && t < tgAddDays(s.next, TG.GRACE_DAYS));
  return s.status === "canceled" && !!s.until && t < s.until;
};
const ai3dLeft = (a, cfg, now = Date.now()) => { const s = a && a.ai; if (!s) return { q: 0, x: 0 };
  return { q: ai3dPaid(a, now) ? Math.max(0, (s.quota || cfg.quota) - (s.used || 0)) : 0, x: Math.max(0, s.extra || 0) }; };
async function ai3dSave(env, a) {
  const kv = tgKV(env); await tgSave(env, a);
  const s = a.ai;
  if (s && (s.status === "active" || s.status === "past_due") && s.key) await kv.put("aisub:" + a.id, "", { metadata: { d: s.status === "past_due" ? s.retryOn : s.next } });
  else await kv.delete("aisub:" + a.id);
}
function ai3dMe(a, cfg, now) {
  const s = a && a.ai, L = ai3dLeft(a, cfg, now);
  return { paid: ai3dPaid(a, now), left: L.q + L.x, leftQ: L.q, extra: L.x,
    sub: s ? { status: ai3dPaid(a, now) ? s.status : s.status === "canceled" ? "ended" : s.status === "active" || s.status === "past_due" ? "expired" : s.status, card: s.card || "", next: s.next || "", until: s.until || "",
      quota: s.quota || cfg.quota, used: s.used || 0, lastError: s.lastError || "", pays: (s.pays || []).slice(0, 6).map((p) => ({ d: p.d, a: p.a, ok: p.ok, r: p.r, x: p.x ? 1 : 0 })) } : null, err: (a && a.aiError) || "" };
}
async function ai3dRenewOne(env, a, now, cfg) { // 매달 결제 한 건 (출력소 입점 venRenewOne 과 같은 방식) — 성공하면 이번 기간 횟수를 새로 채운다
  const s = a.ai, today = tgToday(now), tries = s.tries || 0, due = s.next, price = s.price || cfg.price;
  const orderId = `${AI3D_SUB.PREFIX}${a.uid}-m${due.replace(/-/g, "")}-${tries + 1}`;
  const key = await tgOpen(env, s.key).catch(() => "");
  const r = key ? await tgCharge(env, a, key, orderId, `${tgMD(due)}~${tgMD(tgAddDays(tgNextMonth(due, s.day), -1))}`, price, AI3D_SUB.ITEM) : { ok: false, code: "NO_CARD" };
  if (r.unknown) return "unknown";
  tgLog(s, { o: orderId, a: price, d: today, ok: r.ok, r: r.receipt || "", e: r.ok ? "" : tgWhy(r) });
  if (r.ok) { Object.assign(s, { status: "active", next: tgNextMonth(due, s.day), tries: 0, retryOn: "", lastError: "", from: due, used: 0, quota: s.quota || cfg.quota, price }); await ai3dSave(env, a); return "charged"; } // 가입 때 요금 · 횟수 그대로
  s.tries = tries + 1; s.lastError = tgWhy(r);
  if (s.tries >= TG.MAX_TRIES) { Object.assign(s, { status: "expired", key: "", retryOn: "", endedAt: today }); await ai3dSave(env, a); await ownerLater(env, `AI 3D 구독 결제 3번 실패로 끝남 · ${a.name || a.email || ""}`, "set/ai3d").catch(() => {}); return "expired"; }
  Object.assign(s, { status: "past_due", retryOn: tgAddDays(today, TG.RETRY_DAYS) }); await ai3dSave(env, a); return "failed";
}
async function ai3dRenewAll(env, now) { // 매일 정기 작업(/api/sub/renew)이 부른다
  const kv = tgKV(env), today = tgToday(now), cfg = await ai3dCfg(env), out = { charged: 0, failed: 0, expired: 0, unknown: 0 };
  if (!kv) return out;
  if (!AI3D_OPEN) { // 서비스를 내린 동안에는 결제하지 않는다. 남은 구독이 있으면 사장님께 한 번 알린다(남은 기간 환불은 사람이)
    const n = (await kv.list({ prefix: "aisub:" })).keys.length;
    if (n && !(await kv.get("ai3d:closed"))) { await ownerAlert(env, `🚨 AI 3D 만들기를 내렸는데 구독 중인 손님이 ${n}명 있습니다\n매달 결제는 멈췄습니다. 이번 달 요금을 돌려드릴지 확인해 주세요.`, "set/ai3d").catch(() => {}); await kv.put("ai3d:closed", String(now)); }
    return out;
  }
  let cursor;
  do {
    const pg = await kv.list({ prefix: "aisub:", cursor });
    for (const k of pg.keys) {
      if (!(k.metadata && k.metadata.d && k.metadata.d <= today)) continue;
      const a = await tgLoad(env, k.name.slice(6)), s = a && a.ai;
      if (!s || !s.key) continue;
      const due = s.status === "active" ? s.next <= today : s.status === "past_due" && s.retryOn && s.retryOn <= today;
      if (!due) { await ai3dSave(env, a); continue; }
      out[await ai3dRenewOne(env, a, now, cfg).catch(() => "unknown")]++;
    }
    cursor = pg.list_complete ? null : pg.cursor;
  } while (cursor);
  return out;
}
async function ai3dTake(env, uid, cfg, now) { // 1번 빼기: 이번 기간 횟수 먼저, 없으면 추가 횟수 → "q" | "x" | ""
  const a = await tgLoad(env, uid); if (!a) return "";
  const L = ai3dLeft(a, cfg, now);
  if (L.q > 0) a.ai.used = (a.ai.used || 0) + 1; else if (L.x > 0) a.ai.extra = L.x - 1; else return "";
  await tgSave(env, a); return L.q > 0 ? "q" : "x";
}
async function ai3dGive(env, uid, how, from) { // 엔진이 실패하면 1번 돌려준다 (기간이 바뀌었으면 추가 횟수로)
  const a = await tgLoad(env, uid); if (!a || !a.ai) return;
  if (how === "q" && a.ai.from === from && (a.ai.used || 0) > 0) a.ai.used--; else a.ai.extra = (a.ai.extra || 0) + 1;
  await tgSave(env, a);
}
// AI 3D 손님을 문의함으로: 계정마다 문의 1개(KV ailead:<계정>)를 만들어 두고, 결제 · 모델 완성 때마다 한 줄씩 붙인다.
// 결제는 상태를 '새 문의'로 다시 올리고(사장님이 연락할 때), 모델 완성은 줄만 붙인다(한 달 15번이라 시끄럽지 않게). 문의 종류는 페이지(/3d-tools/)로 '3D 견적'.
async function ai3dLead(env, a, line, opt = {}, now = Date.now()) {
  const kv = store(env); if (!kv || !a) return;
  const lk = "ailead:" + (a.id || a.uid); let id = await kv.get(lk).catch(() => null), L = id ? await kv.get("lead:" + id, "json").catch(() => null) : null;
  if (!L) { id = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6);
    L = { status: "new", at: now, notes: "", name: String(a.name || "").slice(0, 80), email: String(a.email || "").slice(0, 120), funnel: "ai3d", page: AI3D_SUB.PAGE, no: await leadNo(kv, now), ai3d: [] }; }
  const t = new Date(now + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
  L.ai3d = [...(L.ai3d || []), `${t} ${line}`].slice(-40);
  const s = a.ai || {};
  L.message = `[AI 3D 만들기] ${s.status === "active" || s.status === "past_due" ? `구독 중 (다음 결제 ${s.next || "-"})` : s.status === "canceled" ? `해지함 (${s.until || "-"}까지 사용)` : "구독 전"}\n` + L.ai3d.slice().reverse().join("\n");
  if (opt.renew && L.status !== "new") L.status = "new";
  L.updatedAt = now;
  await kv.put("lead:" + id, JSON.stringify(L), { expirationTtl: LEAD_TTL }); await kv.put(lk, id, { expirationTtl: LEAD_TTL });
}
const b64std = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };

// ── 엔진별 요청 ──
async function ai3dFetch(url, init, ms = 25000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { ...init, signal: ac.signal }); const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch {} return { ok: r.ok, status: r.status, j, txt: txt.slice(0, 400) }; }
  catch (e) { return { ok: false, status: 0, j: null, txt: String(e && e.message || e).slice(0, 200) }; }
  finally { clearTimeout(t); }
}
const TRIPO = "https://openapi.tripo3d.ai/v3";
async function tripoUpload(env, img) {
  const fd = new FormData(); fd.append("file", new File([img.bytes], "view.jpg", { type: img.type || "image/jpeg" }));
  const r = await ai3dFetch(TRIPO + "/files", { method: "POST", headers: { authorization: "Bearer " + String(env.TRIPO_API_KEY).trim() }, body: fd }, 40000);
  const t = r.j && r.j.data && r.j.data.file_token; if (!t) throw new Error("tripo upload " + r.status + " " + r.txt); return t;
}
const AI3D_FACES = 300000; // 출력용으로 충분히 고운 면 수 · STL 약 15MB
async function tripoStart(env, mode, use, imgs, prompt) {
  const body = { model: "v3.1-20260211" };
  if (use === "shape") { body.texture = false; body.pbr = false; } else { body.texture = true; body.pbr = false; body.texture_alignment = "original_image"; }
  if (use === "low") body.smart_low_poly = true;
  else body.face_limit = AI3D_FACES; // 그냥 두면 150만 개까지 나와 STL 이 75MB → 공장 견적(30MB 까지)이 안 나온다
  let path;
  if (mode === "text") { path = "/generation/text-to-model"; body.prompt = prompt; }
  else if (mode === "multi") { path = "/generation/multiview-to-model"; body.inputs = []; for (const v of AI3D_VIEWS) if (imgs[v]) body.inputs.push({ [v]: await tripoUpload(env, imgs[v]) }); }
  else { path = "/generation/image-to-model"; body.input = await tripoUpload(env, imgs.front); }
  const r = await ai3dFetch(TRIPO + path, { method: "POST", headers: { authorization: "Bearer " + String(env.TRIPO_API_KEY).trim(), "content-type": "application/json" }, body: JSON.stringify(body) });
  const id = r.j && r.j.data && r.j.data.task_id; if (!id) throw new Error("tripo start " + r.status + " " + r.txt); return id;
}
async function tripoPoll(env, task) {
  const r = await ai3dFetch(TRIPO + "/tasks/" + encodeURIComponent(task), { headers: { authorization: "Bearer " + String(env.TRIPO_API_KEY).trim() } });
  const d = r.j && r.j.data; if (!d) return { st: "running", why: "조회 " + r.status };
  const s = String(d.status || ""), o = d.output || {};
  const url = o.model_url || o.pbr_model_url || o.base_model_url || o.model || "";
  if (s === "success") return url ? { st: "done", url, prev: o.rendered_image_url || "", cost: d.cost_amount ? "$" + d.cost_amount : "" } : { st: "failed", why: d.files_expired ? "파일 보관 기간(7일)이 지났습니다" : "결과 파일이 없습니다" };
  if (/failed|cancel|banned|expired/.test(s)) return { st: "failed", why: d.error_message || s };
  return { st: s === "queued" ? "queued" : "running", pct: +d.progress || 0 };
}
const MESHY = "https://api.meshy.ai/openapi/v1";
const dataUri = (img) => `data:${img.type || "image/jpeg"};base64,${b64std(img.bytes)}`;
async function meshyStart(env, mode, use, imgs) {
  const body = { should_texture: use !== "shape", enable_pbr: false, target_formats: ["glb"] };
  if (use === "low") { body.should_remesh = true; body.target_polycount = 20000; }
  let path;
  if (mode === "multi") { path = "/multi-image-to-3d"; body.image_urls = AI3D_VIEWS.filter((v) => imgs[v]).map((v) => dataUri(imgs[v])); }
  else { path = "/image-to-3d"; body.image_url = dataUri(imgs.front); }
  const r = await ai3dFetch(MESHY + path, { method: "POST", headers: { authorization: "Bearer " + String(env.MESHY_API_KEY).trim(), "content-type": "application/json" }, body: JSON.stringify(body) }, 40000);
  const id = r.j && r.j.result; if (!id) throw new Error("meshy start " + r.status + " " + r.txt); return path.slice(1) + "/" + id;
}
async function meshyPoll(env, task) {
  const r = await ai3dFetch(MESHY + "/" + task, { headers: { authorization: "Bearer " + String(env.MESHY_API_KEY).trim() } });
  const d = r.j; if (!d || !d.status) return { st: "running", why: "조회 " + r.status };
  const s = String(d.status), u = d.model_urls || {};
  if (s === "SUCCEEDED") return u.glb ? { st: "done", url: u.glb, prev: d.thumbnail_url || "" } : { st: "failed", why: "결과 파일이 없습니다" };
  if (s === "FAILED" || s === "CANCELED" || s === "EXPIRED") return { st: "failed", why: (d.task_error && d.task_error.message) || s };
  return { st: s === "PENDING" ? "queued" : "running", pct: +d.progress || 0 };
}
// 텐센트 클라우드 API 3.0 서명 (TC3-HMAC-SHA256)
async function tcCall(env, action, payload) {
  const host = "hunyuan.intl.tencentcloudapi.com", service = "hunyuan", ts = Math.floor(Date.now() / 1000), date = new Date(ts * 1000).toISOString().slice(0, 10);
  const body = JSON.stringify(payload), ct = "application/json; charset=utf-8";
  const H = async (k, m) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(m)));
  const canon = `POST\n/\n\ncontent-type:${ct}\nhost:${host}\n\ncontent-type;host\n${await sha(enc.encode(body))}`;
  const scope = `${date}/${service}/tc3_request`, sts = `TC3-HMAC-SHA256\n${ts}\n${scope}\n${await sha(enc.encode(canon))}`;
  const kSign = await H(await H(await H(enc.encode("TC3" + String(env.TENCENT_SECRET_KEY).trim()), date), service), "tc3_request");
  const auth = `TC3-HMAC-SHA256 Credential=${String(env.TENCENT_SECRET_ID).trim()}/${scope}, SignedHeaders=content-type;host, Signature=${hex(await H(kSign, sts))}`;
  const r = await ai3dFetch("https://" + host, { method: "POST", body, headers: { authorization: auth, "content-type": ct, host, "x-tc-action": action, "x-tc-timestamp": String(ts), "x-tc-version": "2023-09-01", "x-tc-region": String(env.HY3D_REGION || "ap-singapore").trim() } }, 40000);
  const R = (r.j && r.j.Response) || {}; if (R.Error) throw new Error("hy3d " + R.Error.Code + " " + R.Error.Message); if (!r.ok) throw new Error("hy3d " + r.status + " " + r.txt); return R;
}
async function hy3dStart(env, mode, use, imgs, prompt) {
  const p = { Model: "3.0", GenerateType: use === "shape" ? "Geometry" : use === "low" ? "LowPoly" : "Normal" };
  if (use !== "low") p.FaceCount = AI3D_FACES;
  if (mode === "text") p.Prompt = prompt; else p.ImageBase64 = b64std(imgs.front.bytes);
  if (mode === "multi") p.MultiViewImages = AI3D_VIEWS.slice(1).filter((v) => imgs[v]).map((v) => ({ ViewType: v, ViewImageBase64: b64std(imgs[v].bytes) }));
  const R = await tcCall(env, "SubmitHunyuanTo3DProJob", p); if (!R.JobId) throw new Error("hy3d no job"); return String(R.JobId);
}
async function hy3dPoll(env, task) {
  let R; try { R = await tcCall(env, "QueryHunyuanTo3DProJob", { JobId: task }); } catch (e) { return { st: "running", why: String(e.message || e).slice(0, 120) }; }
  const s = String(R.Status || "").toUpperCase(), files = R.ResultFile3Ds || [];
  if (s === "DONE") { const f = files.find((x) => /glb/i.test(x.Type || "") || /\.glb(\?|$)/i.test(x.Url || "")) || files[0];
    return f && f.Url ? { st: "done", url: f.Url, prev: f.PreviewImageUrl || "" } : { st: "failed", why: "결과 파일이 없습니다" }; }
  if (s === "FAIL") return { st: "failed", why: R.ErrorMessage || R.ErrorCode || "실패" };
  return { st: s === "WAIT" ? "queued" : "running" };
}

// ── 출력 가능한 3D 모델 몰 (/3d-printing/models/): Sketchfab 공개 검색에서 '출력물을 팔아도 되는' 라이선스만 ──
// CC0 · CC BY · CC BY-SA 이고 내려받기가 열린 모델만. 상표 · 캐릭터 낱말이 든 것은 자동으로 빼고, 사장님이 숨긴 것(KV mm:hide)도 뺀다.
// 파일은 여기서 받지 않는다(손님 화면은 보기만). 주문이 오면 사람이 라이선스를 다시 보고 받는다. 가격은 견적.
// 두 곳에서 가져온다: Sketchfab(3D 프린트용 태그가 달린 것만, 움직이는 모델 제외) + Thingiverse(원래 3D 프린팅 모델 사이트, Pages Secret THINGIVERSE_TOKEN 이 있을 때만).
const MM_LIC = { cc0: "CC0 Public Domain", by: "CC Attribution", "by-sa": "CC Attribution-ShareAlike" };
const MM_LIC_KO = { cc0: "CC0 (조건 없음)", by: "CC BY (만든 사람 표시)", "by-sa": "CC BY-SA (만든 사람 표시 · 같은 조건)" };
// 3D 프린팅에 맞춘 우리 분류 (큰 분류 → 작은 분류). sf = Sketchfab 분류, 작은 분류의 둘째 값 = 두 사이트에서 찾는 말, tv = Thingiverse 에서 큰 분류로 찾을 때의 말
const MM_CATS = {
  figure: { ko: "피규어", sf: "characters-creatures", tv: "figurine", subs: { dino: ["공룡", "dinosaur"], dragon: ["드래곤", "dragon"], fantasy: ["판타지", "fantasy"], robot: ["로봇", "robot"], bust: ["흉상 · 사람", "bust"], mini: ["미니어처", "miniature"] } },
  animal: { ko: "동물", sf: "animals-pets", tv: "animal", subs: { cat: ["고양이", "cat"], dog: ["강아지", "dog"], bird: ["새", "bird"], sea: ["바다 생물", "ocean"], insect: ["곤충", "insect"], wild: ["야생 동물", "wildlife"] } },
  decor: { ko: "인테리어", sf: "", tv: "home decor", subs: { vase: ["화병", "vase"], planter: ["화분", "planter"], lamp: ["조명 · 무드등", "lamp"], wall: ["벽 장식", "wall art"], sculpt: ["오브제 · 조각", "sculpture"], season: ["시즌 장식", "christmas ornament"] } },
  home: { ko: "생활 · 수납", sf: "furniture-home", tv: "organizer", subs: { kitchen: ["주방", "kitchen"], bath: ["욕실", "bathroom"], desk: ["책상 정리", "desk organizer"], cable: ["케이블 정리", "cable organizer"], hook: ["후크 · 걸이", "hook"], box: ["상자 · 서랍", "storage box"] } },
  toy: { ko: "장난감 · 게임", sf: "", tv: "toy", subs: { puzzle: ["퍼즐", "puzzle"], board: ["보드게임", "board game"], fidget: ["피젯 · 손장난감", "fidget"], flexi: ["관절 인형", "articulated"], dice: ["주사위", "dice"], keychain: ["키링", "keychain"] } },
  edu: { ko: "교육 · 과학", sf: "science-technology", tv: "educational", subs: { anatomy: ["인체 해부", "anatomy"], space: ["우주 · 행성", "planet"], fossil: ["화석 · 뼈", "fossil"], gear: ["기어 · 기계", "gear mechanism"], math: ["수학 · 도형", "math"], map: ["지형 · 지도", "terrain map"] } },
  arch: { ko: "건축 · 문화재", sf: "architecture", tv: "architecture", subs: { building: ["건물", "building"], castle: ["성", "castle"], temple: ["사원 · 탑", "temple"], statue: ["조각상 · 유물", "statue"], bridge: ["다리 · 등대", "lighthouse"] } },
  vehicle: { ko: "탈것 모형", sf: "cars-vehicles", tv: "vehicle", subs: { car: ["자동차", "car"], plane: ["비행기", "airplane"], ship: ["배", "ship"], space: ["우주선 · 로켓", "spaceship"], train: ["기차", "train"], tank: ["탱크 · 군용", "tank"] } },
  wear: { ko: "코스프레 · 장신구", sf: "fashion-style", tv: "cosplay", subs: { mask: ["가면", "mask"], helmet: ["헬멧", "helmet"], jewelry: ["반지 · 장신구", "jewelry"], crown: ["왕관", "crown"], prop: ["소품", "prop"] } },
  tool: { ko: "거치대 · 공구", sf: "", tv: "holder", subs: { phone: ["휴대폰 거치대", "phone stand"], headphone: ["헤드폰 걸이", "headphone stand"], tool: ["공구 정리", "tool holder"], clamp: ["클램프 · 지그", "clamp"], cookie: ["쿠키틀 · 도장", "cookie cutter"] } },
};
function mmCat(key) { const [a, b] = String(key || "").split("."), m = MM_CATS[a]; if (!m) return null;
  const s = b && m.subs[b]; return s ? { sf: m.sf, q: s[1], tv: s[1], key: a + "." + b } : { sf: m.sf, q: m.sf ? "" : m.tv, tv: m.tv, key: a }; }
const MM_CATLIST = Object.entries(MM_CATS).map(([k, v]) => ({ k, ko: v.ko, subs: Object.entries(v.subs).map(([sk, sv]) => ({ k: k + "." + sk, ko: sv[0] })) }));
// 한글 ↔ 영어 낱말 사전: 한글 검색어를 영어로 바꿔 찾고, 모델 이름을 한글로 풀어 보여 준다(모델 페이지 제목)
const MM_DICT = "새우:shrimp|랍스터:lobster|가재:crayfish|달팽이:snail|부엉이:owl|공룡:dinosaur|티라노:t-rex|티라노사우루스:tyrannosaurus|트리케라톱스:triceratops|랩터:raptor|화석:fossil|해골:skull|뼈:skeleton|드래곤:dragon|용:dragon|유니콘:unicorn|요정:fairy|마법사:wizard|기사:knight|전사:warrior|괴물:monster|몬스터:monster|로봇:robot|외계인:alien|천사:angel|악마:demon|해적:pirate|닌자:ninja|사무라이:samurai|바이킹:viking|좀비:zombie|유령:ghost|마녀:witch|엘프:elf|고블린:goblin|오크:orc|골렘:golem|판타지:fantasy|신화:mythology|피규어:figure|인형:doll|조각상:statue|동상:statue|흉상:bust|조각:sculpture|미니어처:miniature|캐릭터:character|사람:human|남자:man|여자:woman|아이:child|얼굴:face|머리:head|손:hand|동물:animal|고양이:cat|강아지:dog|개:dog|새:bird|부엉이:owl|올빼미:owl|독수리:eagle|펭귄:penguin|앵무새:parrot|닭:chicken|오리:duck|물고기:fish|상어:shark|고래:whale|돌고래:dolphin|문어:octopus|거북이:turtle|거북:turtle|개구리:frog|뱀:snake|도마뱀:lizard|악어:crocodile|사자:lion|호랑이:tiger|곰:bear|판다:panda|여우:fox|늑대:wolf|토끼:rabbit|사슴:deer|말:horse|소:cow|돼지:pig|양:sheep|염소:goat|코끼리:elephant|기린:giraffe|원숭이:monkey|고릴라:gorilla|하마:hippo|코뿔소:rhino|쥐:mouse|다람쥐:squirrel|고슴도치:hedgehog|나비:butterfly|벌:bee|곤충:insect|거미:spider|딱정벌레:beetle|게:crab|해마:seahorse|해파리:jellyfish|화병:vase|꽃병:vase|화분:planter|식물:plant|꽃:flower|나무:tree|선인장:cactus|잎:leaf|조명:lamp|램프:lamp|무드등:lamp|등:lamp|전등갓:lampshade|촛대:candle|양초:candle|시계:clock|액자:frame|거울:mirror|장식:decor|장식품:ornament|오너먼트:ornament|크리스마스:christmas|트리:tree|할로윈:halloween|호박:pumpkin|벽:wall|벽걸이:wall|주방:kitchen|컵:cup|머그:mug|그릇:bowl|접시:plate|숟가락:spoon|포크:fork|병따개:bottle opener|컵받침:coaster|코스터:coaster|욕실:bathroom|비누:soap|칫솔:toothbrush|수납:storage|정리:organizer|정리함:organizer|상자:box|박스:box|서랍:drawer|선반:shelf|후크:hook|걸이:hook|옷걸이:hanger|케이블:cable|선정리:cable organizer|책상:desk|펜:pen|연필꽂이:pencil holder|필통:pencil case|거치대:stand|받침대:stand|스탠드:stand|홀더:holder|휴대폰:phone|핸드폰:phone|스마트폰:phone|태블릿:tablet|노트북:laptop|헤드폰:headphone|이어폰:earphone|키보드:keyboard|마우스:mouse|모니터:monitor|컨트롤러:controller|충전기:charger|장난감:toy|퍼즐:puzzle|보드게임:board game|게임:game|주사위:dice|체스:chess|피젯:fidget|팽이:spinner|자동차:car|차:car|비행기:airplane|헬리콥터:helicopter|배:ship|보트:boat|기차:train|탱크:tank|우주선:spaceship|로켓:rocket|오토바이:motorcycle|자전거:bicycle|트럭:truck|버스:bus|건축:architecture|건물:building|집:house|성:castle|탑:tower|다리:bridge|교회:church|사원:temple|성당:cathedral|피라미드:pyramid|등대:lighthouse|문화재:heritage|유물:artifact|박물관:museum|교육:educational|과학:science|해부:anatomy|심장:heart|뇌:brain|치아:teeth|지구:earth|지구본:globe|행성:planet|우주:space|달:moon|태양계:solar system|별:star|분자:molecule|수학:math|도형:geometry|기어:gear|톱니:gear|기계:mechanism|지도:map|가면:mask|마스크:mask|헬멧:helmet|갑옷:armor|왕관:crown|반지:ring|목걸이:necklace|팔찌:bracelet|귀걸이:earring|펜던트:pendant|장신구:jewelry|액세서리:accessory|코스프레:cosplay|소품:prop|안경:glasses|공구:tool|렌치:wrench|드라이버:screwdriver|망치:hammer|클램프:clamp|지그:jig|부품:part|나사:screw|볼트:bolt|너트:nut|키링:keychain|열쇠고리:keychain|명패:nameplate|이름표:name tag|쿠키틀:cookie cutter|쿠키커터:cookie cutter|도장:stamp|작은:small|큰:large|귀여운:cute|귀여움:cute|미니:mini|로우폴리:low poly|저폴리:low poly|움직이는:articulated|관절:articulated|플렉시:flexi|바다:ocean|생물:creature|인테리어:home decor|오브제:sculpture|생활:household|지형:terrain|탈것:vehicle|군용:military|펜꽂이:pen holder|명함꽂이:business card holder|에어팟:airpods case|케이스:case|고리:hook|문패:name plate|간판:sign|트로피:trophy|메달:medal|투구:helmet|칼:sword|검:sword|방패:shield|활:bow|지팡이:staff|햄스터:hamster|익룡:pterosaur|매머드:mammoth|두개골:skull|발:foot|캔들:candle|산타:santa|부활절:easter|풍차:windmill|드론:drone|잠수함:submarine|변신:transforming|요요:yoyo|큐브:cube|미로:maze|쿠키:cookie cutter|커터:cutter|스탬프:stamp|몰드:mold|브래킷:bracket|클립:clip|손잡이:handle|노브:knob|경첩:hinge|태양:sun|산:mountain|도시:city".split("|").map((x) => x.split(":"));
const MM_K2E = new Map(MM_DICT), MM_KOKEYS = [...MM_K2E.keys()].sort((a, b) => b.length - a.length);
const MM_E2K = new Map(); for (const [k, e] of MM_DICT) if (!MM_E2K.has(e)) MM_E2K.set(e, k);
for (const [e, k] of Object.entries({ dragon: "드래곤", dog: "강아지", statue: "조각상", stand: "거치대", phone: "휴대폰", car: "자동차", turtle: "거북이", mask: "가면", gear: "기어", owl: "부엉이", organizer: "정리함", lamp: "조명", tree: "나무", monster: "몬스터", box: "상자", hook: "후크", figure: "피규어", ornament: "오너먼트", tool: "공구", cat: "고양이", skull: "해골", mouse: "쥐", "cable organizer": "케이블 정리함", articulated: "관절이 움직이는", "low poly": "로우폴리", "t-rex": "티라노사우루스" })) MM_E2K.set(e, k);
function mmKo2En(q) { // '공룡피규어' → 'dinosaur figure'. 한 글자 낱말(새 · 개 · 배 …)은 그 낱말만 따로 쓸 때만 바꾼다
  if (!/[가-힣]/.test(q)) return q; const out = [];
  for (const tok of q.split(/\s+/).filter(Boolean)) {
    if (!/[가-힣]/.test(tok)) { out.push(tok); continue; }
    if (MM_K2E.has(tok)) { out.push(MM_K2E.get(tok)); continue; }
    const t = tok.replace(/(으로|에서|용|의|을|를|이|가|은|는)$/, "");
    if (MM_K2E.has(t)) { out.push(MM_K2E.get(t)); continue; }
    let i = 0; while (i < t.length) { const k = MM_KOKEYS.find((k) => k.length > 1 && t.startsWith(k, i)); if (k) { out.push(MM_K2E.get(k)); i += k.length; } else i++; }
  }
  return [...new Set(out)].join(" ");
}
// 영어 → 한글 이름: 마지막 낱말(무엇인지)을 알고, 낱말의 절반 넘게 알 때만 옮긴다. 일부만 옮기면 뜻이 틀어진다(sea lion → 사자, fighting ring → 반지, flower pot → 꽃).
// 뜻이 없는 말(3d · print · model · stl · free · 크기 숫자)은 빼고 세고, 'A of B' 는 'B A' 로 옮긴다. 모르는 낱말은 빼고, 조건이 안 맞으면 빈 문자열 → 화면은 영어 이름만.
const MM_E2K_MORE = "바다사자:sea lion|화분:flower pot|화분:plant pot|화분:pot|꽃병:flower vase|콘크리트:concrete|육각:hexagon|육각:hexagonal|야외:outdoor|암탉:hen|수탉:rooster|카피바라:capybara|하마:hippopotamus|코뿔소:rhinoceros|새끼 고양이:kitten|부적:talisman|저먼 셰퍼드:german shepherd|골든 리트리버:golden retriever|프렌치 불도그:french bulldog|도미:red snapper|꽃사슴:sika deer|다육 화분:succulent planter|계단식:tiered|간단한:simple|쥐:rat|모카포트:moka pot|갠트리 플레이트:gantry plate|귀여운 고양이:cute kitten|검은 고양이:black cat".split("|").map((x) => x.split(":"));
for (const [k, e] of MM_E2K_MORE) MM_E2K.set(e, k);
const MM_NOISE = /^(3d|3dprint|3dprints|print|prints|printing|printable|printed|printready|model|models|stl|obj|3mf|free|for|the|a|an|and|version|file|files|ready|to|by|in|on|new|v\d+)$/;
function mmEn2Ko(name, strict) { // 'Dragon Head Sculpture' → '드래곤 머리 조각'
  const raw = String(name || "").toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/[^a-z0-9 -]/g, " ").replace(/-/g, " ");
  const of = raw.split(/\s+of\s+/); if (of.length === 2) { const A = mmEn2Ko(of[0], 1), B = mmEn2Ko(of[1], 1); return A && B ? B + " " + A : ""; } else if (of.length > 2) return "";
  const w = raw.split(/\s+/).filter((x) => x && !MM_NOISE.test(x) && !/^\d+(x\d+)*(mm|cm)?$/.test(x)), out = []; let unk = 0;
  if (!w.length) return "";
  for (let i = 0; i < w.length; i++) {
    const two = w[i] + " " + (w[i + 1] || ""); if (MM_E2K.has(two)) { out.push(MM_E2K.get(two)); i++; continue; }
    const one = MM_E2K.get(w[i]) || MM_E2K.get(w[i].replace(/es$/, "")) || MM_E2K.get(w[i].replace(/s$/, ""));
    if (one) out.push(one); else if (strict || i === w.length - 1) return ""; else unk++;
  }
  return unk * 2 > w.length || !out.length ? "" : [...new Set(out)].join(" ");
}
const MM_BLOCK = /porsche|ferrari|lamborghini|bmw|mercedes|\baudi\b|toyota|honda|nissan|hyundai|\bkia\b|tesla|\bford\b|chevrolet|bugatti|mclaren|bentley|rolls ?royce|jeep|volkswagen|\bvw\b|subaru|mazda|lexus|pokemon|pok[eé]mon|pikachu|nintendo|\bmario\b|zelda|\bsonic\b|disney|pixar|marvel|avengers|spider-?man|iron ?man|batman|superman|\bdc\b|star ?wars|mandalorian|yoda|darth|stormtrooper|\blegos?\b|transformers|gundam|naruto|one ?piece|dragon ?ball|goku|sailor|evangelion|harry ?potter|hogwarts|minecraft|fortnite|overwatch|league of legends|valorant|genshin|warhammer|\bhalo\b|master ?chief|call of duty|kirby|hello ?kitty|sanrio|totoro|ghibli|shrek|\bminions?\b|simpsons|spongebob|barbie|hot ?wheels|nike|adidas|\bapple ?(logo|watch|airpods?)\b|iphone|samsung|coca|mcdonald|starbucks|gucci|louis|chanel|rolex|f1\b|formula ?1|nfl|nba|fifa|olympic|godzilla|jurassic|\baliens?\b|predator|terminator|\btron\b|the matrix|witcher|cyberpunk|elden|dark ?souls|metroid|skyrim|fallout|\bdoom\b|resident evil|final fantasy|kingdom hearts|\bpersona\b|digimon|yu-?gi-?oh|bandai|hasbro|mattel|funko|labubu|popmart|kakao|line friends|pororo|pengsoo|kpop|\bbts\b|blackpink|gun\b|rifle|pistol|weapon|firearm|ar-?15|ak-?47|glock|nsfw|nude|sexy|fan ?art|fan-?made|fanmade|\bnier\b|automata|\b2b\b|helluva|hazbin|anime|manga|waifu|hentai|ecchi|lewd|bikini|lingerie|\bboobs?\b|honkai|hololive|vtuber|jujutsu|demon slayer|kimetsu|attack on titan|chainsaw ?man|my hero academia|spy ?x ?family|frieren|bleach|jojo|undertale|five nights|\bfnaf\b|among us|hollow knight|cuphead|deadpool|wolverine|x-?men|\bjoker\b|harley quinn|\bvenom\b|groot|thanos|\bhulk\b|\bthor\b|captain america|\bstitch\b|\belsa\b|mickey|winnie|\bpooh\b|toy story|bluey|paw patrol|peppa|garfield|snoopy|peanuts|\btmnt\b|ninja turtles|power rangers|ultraman|kamen rider|my little pony|roblox|pac-?man|chibi|\bsquid game\b|stranger things|arcane|\bjinx\b|\bsanrio\b|kuromi|cinnamoroll|pochacco|my melody|\bgrogu\b|baby yoda|\bjordan\b|air ?jordan|\bpuma\b|supreme|under ?armou?r|new ?balance|\bnba\b|rick and morty|\bmorty\b|plumbus|michael myers|freddy krueger|jason voorhees|ghostface|chucky|pennywise|\bloki\b|king crimson|metallica|ac ?\/ ?dc|nirvana|daft punk|boykisser|\bmeme\b|steam ?deck|playstation|\bps5\b|\bxbox\b|gameboy|game ?boy|lego|ikea|pusheen|futurama|planet express|animal ?crossing|dead ?by ?daylight|deathstroke|hellraiser|battletech|pandemic board|quoridor|blokus|\bcatan\b|monopoly|\broot\W{1,3}board ?game|zookins|sharukh|shah ?rukh|\bmessi\b|\bronaldo\b|\btrump\b|elon ?musk|\b50 ?bmg\b|\bammo\b|ammunition/i;
const MM_RECHECK = Date.parse("2026-12-26T18:00:00Z"); // 금지 낱말을 늘린 때: 그 전에 통과한 모델은 사이트맵이 한 번 더 확인한다
const mmBad = (o) => MM_BLOCK.test([o.name, o.by, ...(o.tags || [])].join(" "));
// Sketchfab: 3D 프린트용 태그(작가가 직접 단 것) + 움직이는 모델(애니메이션) 제외 + 판매 가능 라이선스 3가지
// 작은 분류의 비슷한 말 (이 말이 이름 · 태그에 있으면 그 분류 모델로 본다)
const MM_SYN = { dino: "dinosaur dino t-rex raptor triceratops stegosaur brachiosaur spinosaur ankylosaur pterodactyl", dragon: "dragon wyvern drake", robot: "robot mech droid", bust: "bust head portrait", mini: "miniature 28mm 32mm tabletop dnd",
  cat: "cat kitten kitty", dog: "dog puppy pup", bird: "bird owl parrot penguin eagle", sea: "fish octopus shark whale turtle crab jellyfish ocean sea", insect: "insect beetle butterfly spider ladybug dragonfly", wild: "animal wild bear fox lion tiger elephant wolf deer",
  vase: "vase", planter: "planter succulent flowerpot plant", lamp: "lamp shade lantern", wall: "wall", sculpt: "sculpture statue", season: "christmas ornament halloween easter",
  kitchen: "kitchen", bath: "bath soap toothbrush", desk: "desk organizer pen", cable: "cable cord", hook: "hook hanger", box: "box drawer storage container",
  puzzle: "puzzle", board: "board game token meeple", fidget: "fidget spinner", flexi: "flexi articulated", dice: "dice d20", keychain: "keychain keyring key chain",
  anatomy: "anatomy anatomical heart skull brain organ", space: "planet moon space solar", fossil: "fossil skull skeleton bone", gear: "gear mechanism", math: "math geometry polyhedron", map: "terrain map topographic",
  building: "building house", castle: "castle", temple: "temple pagoda shrine", statue: "statue sculpture", bridge: "bridge lighthouse",
  car: "car", plane: "plane airplane aircraft jet", ship: "ship boat", train: "train locomotive", tank: "tank",
  mask: "mask", helmet: "helmet", jewelry: "jewelry jewellery pendant earring bracelet necklace", crown: "crown tiara", prop: "prop sword staff wand shield",
  phone: "phone", "vehicle.space": "spaceship rocket shuttle starship", headphone: "headphone headset", tool: "tool", clamp: "clamp jig", cookie: "cookie cutter stamp" };
async function mmSketchfab(q, c, page) {
  const out = [];
  const one = async (lic) => { const u = new URL("https://api.sketchfab.com/v3/search");
    const qs = { type: "models", downloadable: "true", animated: "false", license: lic, tags: "3dprint", count: "24", cursor: String(page * 24) };
    if (!q) qs.sort_by = "-likeCount"; const qq = [q, c && c.q].filter(Boolean).join(" "); if (qq) qs.q = qq; if (c && c.sf) qs.categories = c.sf;
    u.search = new URLSearchParams(qs).toString();
    const r = await fetch(u, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => null) : null;
    for (const m of (j && j.results) || []) {
      const lab = m.license && m.license.label; if (lab !== MM_LIC[lic] || !m.isDownloadable || m.isAgeRestricted) continue;
      const imgs = (m.thumbnails && m.thumbnails.images) || [], th = imgs.filter((i) => i.width >= 400).sort((a, b) => a.width - b.width)[0] || imgs[0];
      out.push({ id: "sf-" + m.uid, src: "sf", uid: m.uid, name: String(m.name || "").slice(0, 80), img: th ? th.url : "", by: m.user ? m.user.displayName || m.user.username : "",
        byUrl: m.user ? "https://sketchfab.com/" + encodeURIComponent(m.user.username) : "", url: "https://sketchfab.com/3d-models/" + m.uid, lic, likes: m.likeCount || 0,
        words: [m.name, ...(m.tags || []).map((t) => t.name), m.user && m.user.username].join(" ") });
    }
    return j ? (j.results || []).length : -1; };
  const n = await Promise.all(Object.keys(MM_LIC).map(one));
  return { items: out, more: n.some((x) => x === 24), ok: n.some((x) => x >= 0) };
}
// Thingiverse: 검색 결과에 라이선스가 안 올 때가 있어 모델마다 한 번 물어보고 KV 에 30일 기억한다
function mmTvLic(t) { t = String(t || "").toLowerCase();
  if (/non-?commercial|no ?deriv|\bnc\b|\bnd\b/.test(t)) return "";
  if (/public domain|cc0/.test(t)) return "cc0"; if (/share ?alike/.test(t)) return "by-sa"; if (/attribution/.test(t)) return "by"; return ""; }
const MM_UA = "UrTeam-ModelMall/1.0 (+https://ur-team.com/3d-printing/models/)";
async function mmThingiverse(env, kv, q, c, page) {
  const tok = env.THINGIVERSE_TOKEN; if (!tok) return { items: [], more: false, ok: false };
  const H = { authorization: "Bearer " + String(tok).trim(), accept: "application/json", "user-agent": MM_UA }, term = [q, c && c.tv].filter(Boolean).join(" ");
  const u = "https://api.thingiverse.com/search/" + encodeURIComponent(term) + "/?type=things&per_page=24&page=" + (page + 1) + "&sort=" + (term ? "relevant" : "popular");
  const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const j = r && r.ok ? await r.json().catch(() => null) : null; if (!j) return { items: [], more: false, ok: false };
  const hits = Array.isArray(j) ? j : j.hits || [];
  const items = await Promise.all(hits.slice(0, 24).map(async (h) => {
    let lic = h.license ? mmTvLic(h.license) : null;
    if (lic === null) { const k = "mm:tvlic:" + h.id; lic = kv ? await kv.get(k) : null;
      if (lic === null) { const d = await fetch("https://api.thingiverse.com/things/" + h.id, { headers: H, signal: AbortSignal.timeout(6000) }).then((x) => x.ok ? x.json() : null).catch(() => null);
        if (!d) return null; lic = mmTvLic(d.license); if (kv) await kv.put(k, lic, { expirationTtl: 30 * 86400 }).catch(() => {}); } }
    if (!lic) return null; const cr = h.creator || {};
    return { id: "tv-" + h.id, src: "tv", uid: String(h.id), name: String(h.name || "").slice(0, 80), img: h.preview_image || h.thumbnail || "", by: cr.name || "", byUrl: cr.public_url || "",
      url: h.public_url || "https://www.thingiverse.com/thing:" + h.id, lic, likes: h.like_count || 0, words: [h.name, cr.name, ...(h.tags || []).map((t) => t.name || t)].join(" ") };
  }));
  return { items: items.filter(Boolean), more: hits.length >= 24, ok: true };
}
async function modelMall(req, env, url) {
  const kv = store(env), raw = String(url.searchParams.get("q") || "").trim().slice(0, 60);
  let q = mmKo2En(raw).slice(0, 80), c = mmCat(url.searchParams.get("cat"));
  // 검색어가 분류 이름 그대로면('화분', 'planter') 그 분류 버튼을 누른 것과 같게 — 그냥 낱말로 찾으면 조각상 · 저폴리 같은 엉뚱한 모델이 섞인다
  if (!c && raw) { const lw = q.toLowerCase(), rw = raw.replace(/\s+/g, "");
    for (const [k, m] of Object.entries(MM_CATS)) for (const [sk, sv] of Object.entries(m.subs)) if (!c && (sv[1].toLowerCase() === lw || sv[0].replace(/\s+/g, "") === rw)) c = mmCat(k + "." + sk);
    if (c) q = ""; }
  const ck = c ? c.key : "";
  if (raw && !q && !c) { const mine = await mkForMall(env, raw, ck).catch(() => []); return J({ ok: true, items: mine, next: null, q: "", noWord: !mine.length, cats: MM_CATLIST }); } // 한글 낱말을 하나도 못 알아들음 (작가 모델 이름에는 있을 수 있음)
  const page = Math.min(40, Math.max(0, Math.floor(+url.searchParams.get("page") || 0)));
  const hide = kv ? new Set(JSON.parse(await kv.get("mm:hide") || "[]")) : new Set();
  const cache = typeof caches !== "undefined" ? caches.default : null, key = new Request(url.origin + `/__mm4?q=${encodeURIComponent(q.toLowerCase())}&c=${c ? ck : ""}&p=${page}&h=${hide.size}&t=${env.THINGIVERSE_TOKEN ? 1 : 0}`);
  const hit = cache && await cache.match(key); if (hit) return hit;
  const [a, b] = await Promise.all([mmSketchfab(q, c, page).catch(() => ({ items: [], ok: false })), mmThingiverse(env, kv, q, c, page).catch(() => ({ items: [], ok: false }))]);
  if (!a.ok && !b.ok) { const mine = page ? [] : await mkForMall(env, raw, ck).catch(() => []); return J(mine.length ? { ok: true, items: mine, next: null, q, cats: MM_CATLIST } : { ok: false, items: [], cats: MM_CATLIST }); } // 바깥 모델을 못 받아도 작가 모델은 보인다
  const stem = c && c.q && c.key.includes(".") ? c.q.toLowerCase().slice(0, Math.max(4, c.q.length - 2)) : ""; // 작은 분류: 그 낱말이 이름 · 태그에 있는 모델을 앞에
  const syn = stem ? (MM_SYN[ck] || MM_SYN[ck.split(".")[1]] || "").split(" ").filter(Boolean).concat(stem) : [];
  const isRel = (w) => { w = String(w || "").toLowerCase(); const n = w.replace(/[\s_-]+/g, ""); return syn.some((x) => w.includes(x) || n.includes(x)); }, relN = (L) => L.filter((m) => isRel(m.words)).length; // "flower pot" = "flowerpot"
  const alt = c && (c.sf ? { ...c, sf: "" } : { ...c, q: syn.find((x) => x.length > 4 && !c.q.toLowerCase().includes(x)) || "" }); // 큰 분류 밖, 또는 같은 뜻의 다른 낱말로
  if (stem && !page && !q && relN(a.items) + relN(b.items) < 8 && alt.q) { const more = await mmSketchfab("", alt, 0).catch(() => null); if (more && more.ok) a.items.push(...more.items); } // 모델이 적은 작은 분류는 큰 분류 밖에서도 찾는다
  const seen = new Set(), pick = (m) => { if (!m.uid || seen.has(m.id) || hide.has(m.id) || hide.has(m.uid) || MM_BLOCK.test(m.words)) return null; seen.add(m.id); m.rel = isRel(m.words) ? 1 : 0; delete m.words; m.licKo = MM_LIC_KO[m.lic]; return m; };
  const A = a.items.map(pick).filter(Boolean), B = b.items.map(pick).filter(Boolean);
  if (!q) { A.sort((x, y) => y.likes - x.likes); B.sort((x, y) => y.likes - x.likes); }
  if (stem) { A.sort((x, y) => y.rel - x.rel); B.sort((x, y) => y.rel - x.rel); }
  if (stem && !q && A.concat(B).filter((m) => m.rel).length >= 4) for (const L of [A, B]) for (let k = L.length - 1; k >= 0; k--) if (!L[k].rel) L.splice(k, 1); // 맞는 모델이 넉넉하면 엉뚱한 것은 뺀다
  for (const m of [...A, ...B]) delete m.rel;
  const items = page ? [] : await mkForMall(env, raw, ck).catch(() => []); // 작가 판매 모델은 첫 쪽 맨 앞에 (한글 이름 그대로, 또는 바꾼 영어 낱말로)
  if (!page && q && q !== raw) items.push(...(await mkForMall(env, q, ck).catch(() => [])).filter((x) => !items.some((y) => y.id === x.id)));
  for (let k = 0; k < Math.max(A.length, B.length); k++) { if (B[k]) items.push(B[k]); if (A[k]) items.push(A[k]); } // 두 곳을 번갈아 섞는다
  for (const m of items) { if (m.src !== "mk") { m.ko = mmEn2Ko(m.name); m.page = "/3d-printing/model/" + m.id + "/"; } }
  if (kv && items.length) await mmIndex(kv, items).catch(() => {}); // 모델 페이지 사이트맵에 넣을 목록
  const out = J({ ok: true, items, next: a.more || b.more ? page + 1 : null, q: raw !== q ? q : "", cats: page ? undefined : MM_CATLIST }, "public, max-age=600");
  if (cache && items.length) await cache.put(key, out.clone()).catch(() => {});
  return out;
}

// 사이트맵용 목록: 몰에서 보여 준 모델(최근 5000개)을 한 열쇠에 모은다. 새 모델이 있을 때만 다시 쓴다
async function mmIndex(kv, items) {
  // 모델 사이트맵 목록: [번호, 처음 본 때, 대표 사진] — 사진은 사이트맵의 image 태그(구글 이미지)에 쓴다. 옛 줄은 다시 보일 때 사진을 채운다
  const cur = JSON.parse(await kv.get("mm:idx") || "[]"), at = new Map(cur.map((x, i) => [x[0], i])); let ch = 0;
  for (const m of items) { if (m.src === "mk") continue; const img = /^https:\/\//.test(m.img || "") ? m.img : "", i = at.get(m.id);
    if (i === undefined) { at.set(m.id, cur.length); cur.push(img ? [m.id, Date.now(), img] : [m.id, Date.now()]); ch++; } else if (img && cur[i][2] !== img) { cur[i][2] = img; ch++; } }
  if (ch) await kv.put("mm:idx", JSON.stringify(cur.slice(-5000)));
}
// 모델 한 개의 정보 (두 사이트에서 직접 다시 확인: 라이선스 · 내려받기 · 금지 낱말 · 숨김). 7일마다 새로 확인, 45일 기억
// null = 정말 없는 모델(지워짐 · 라이선스 · 금지 낱말). 원래 사이트가 잠깐 답을 못 한 것은 MM_BUSY 오류로 알린다 — '없는 페이지(404)'로 하루 동안 굳어 구글이 지워진 줄 알던 것(2026-12-24)
const MM_BUSY = "mm-busy";
const mmFetch = async (u, h) => { const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (r && r.ok) { const d = await r.json().catch(() => null); if (d) return d; } else if (r && (r.status === 404 || r.status === 410)) return null;
  throw new Error(MM_BUSY); };
async function mmOne(env, id, bg) { // bg = 사이트맵 점검: 구글에 알릴 모델(한글 이름)만 저장해 두고, 나머지는 읽기만
  const kv = store(env), m = /^(sf|tv)-([a-z0-9]{1,40})$/i.exec(id); if (!m) return null;
  if (kv && JSON.parse(await kv.get("mm:hide") || "[]").some((x) => x === id || x === m[2])) return null;
  const ck = "mm:one2:" + id, old = JSON.parse((kv && await kv.get(ck)) || "null"); if (old && old.o && mmBad(old.o)) return null; if (old && Date.now() - old.at < (old.o ? 7 : 1) * 86400e3) return old.o || null; // 원래 사이트의 조회 한도를 아끼려고 있는 모델은 7일에 한 번만 다시 묻는다
  let o = null;
  try { o = await mmLoad(env, id, m); } catch (e) { if (old && old.o) return old.o; throw e; } // 잠깐 막히면 지난번 정보로 보여 준다
  if (kv && (!bg || (o && mmEn2Ko(o.name)))) await kv.put(ck, JSON.stringify({ at: Date.now(), o }), { expirationTtl: 45 * 86400 }).catch(() => {});
  return o;
}
async function mmLoad(env, id, m) {
  let o = null;
  if (m[1] === "sf") {
    const d = await mmFetch("https://api.sketchfab.com/v3/models/" + m[2], { accept: "application/json" });
    const lab = d && (typeof d.license === "string" ? d.license : d.license && (d.license.label || d.license.slug)) || "";
    const lic = Object.keys(MM_LIC).find((k) => MM_LIC[k] === lab || k === lab) || (/cc0|public/i.test(lab) ? "cc0" : /share/i.test(lab) ? "by-sa" : /^cc attribution$|^by$/i.test(lab) ? "by" : "");
    if (d && lic && d.isDownloadable !== false && !d.isAgeRestricted) { const imgs = (d.thumbnails && d.thumbnails.images) || [], th = imgs.filter((i) => i.width >= 600).sort((a, b) => a.width - b.width)[0] || imgs[0];
      o = { id, src: "sf", uid: m[2], name: String(d.name || "").slice(0, 100), desc: String(d.description || "").slice(0, 1200), tags: (d.tags || []).map((t) => t.name || t).slice(0, 20), img: th ? th.url : "",
        by: d.user ? d.user.displayName || d.user.username : "", byUrl: d.user ? "https://sketchfab.com/" + encodeURIComponent(d.user.username) : "", url: "https://sketchfab.com/3d-models/" + m[2], lic, faces: d.faceCount || 0 }; }
  } else if (env.THINGIVERSE_TOKEN) {
    const d = await mmFetch("https://api.thingiverse.com/things/" + m[2], { authorization: "Bearer " + String(env.THINGIVERSE_TOKEN).trim(), accept: "application/json", "user-agent": MM_UA });
    const lic = d ? mmTvLic(d.license) : "";
    if (d && lic) { const im = d.default_image && (d.default_image.sizes || []).find((x) => x.type === "display" && x.size === "large");
      o = { id, src: "tv", uid: m[2], name: String(d.name || "").slice(0, 100), desc: String(d.description || "").replace(/<[^>]+>/g, " ").slice(0, 1200), tags: (d.tags || []).map((t) => t.name || t).slice(0, 20),
        img: im ? im.url : d.thumbnail || "", by: d.creator ? d.creator.name : "", byUrl: d.creator ? d.creator.public_url : "", url: d.public_url || "https://www.thingiverse.com/thing:" + m[2], lic }; }
  }
  return o && mmBad(o) ? null : o;
}
const MM_ONE_CSS = ".mm-crumb{font-size:14px;color:var(--ink-2);margin-bottom:10px}.mm-crumb a{color:inherit}.mm-one{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:24px;margin-top:20px}.mm-one__v{position:relative;aspect-ratio:4/3;background:#111;border-radius:14px;overflow:hidden}.mm-one__v iframe,.mm-one__v img{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:contain}.mm-one__b{display:grid;gap:14px;align-content:start}.mm-tags{display:flex;flex-wrap:wrap;gap:6px}.mm-desc{margin-top:18px}.mm-desc p{white-space:pre-line;color:var(--ink-2);font-size:14px}@media (max-width:760px){.mm-one{grid-template-columns:minmax(0,1fr)}}";
const mmEsc = (t) => String(t || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MM_SRC = { sf: "공개 3D 모델", tv: "공개 3D 모델" }, MM_LICURL = { cc0: "https://creativecommons.org/publicdomain/zero/1.0/", by: "https://creativecommons.org/licenses/by/4.0/", "by-sa": "https://creativecommons.org/licenses/by-sa/4.0/" };
// 모델 한 개 페이지 /3d-printing/model/<id>/ — 몰 페이지를 틀로 써서 제목 · 설명 · 본문 · 구조화 데이터를 이 모델 것으로 바꾼다
// 모델 페이지 검색 노출(SEO) · AI 검색 답변(GEO) 공통 구역: 한 줄 정의 · 핵심 정보 · 추천 출력 방식 · 자주 묻는 질문(+FAQPage) · 관련 링크
// 이름으로 분류 찾기: 위에서부터 먼저 맞는 것. '무엇에 쓰는 물건인지'(키링 · 조명 · 홀더)를 '무엇을 닮았는지'(고양이 · 해골)보다 먼저 보고, 낱말 전체가 맞을 때만 센다
// (2026-12-27: 태그 · 글자 일부로 고르던 때 card holder 가 자동차, 쥐 부적 · 해골 연필꽂이가 강아지로 들어가 엉뚱한 안내가 나갔다)
const MM_RULES = [["toy.keychain", "key ?chain|key ?ring"], ["tool.cookie", "cookie cutter|stamp"], ["animal.bird", "bird ?house|bird ?feeder"], ["home.cable", "cable|cord|wire organizer"], ["tool.headphone", "headphone|headset"], ["tool.phone", "phone|smartphone"],
  ["decor.season", "christmas|xmas|halloween|easter|ornament|pumpkin"], ["toy.dice", "dice|d20"], ["toy.puzzle", "puzzle|maze"], ["figure.robot", "robot|robo|mech|droid"], ["toy.fidget", "fidget|spinner"], ["toy.board", "board ?game|chess|meeple|game"], ["toy.flexi", "flexi|articulated|jointed"],
  ["decor.lamp", "lamp|lampshade|lantern|lithophane"], ["decor.planter", "planter|flower ?pot|plant pot|succulent"], ["decor.vase", "vase"], ["home.bath", "bath|bathroom|toothbrush|soap"], ["tool", "gantry"], ["home.kitchen", "kitchen|moka pot|spoon|fork|mug|cup(?! sculpture)|bowl|plate|coaster|napkin|bottle opener"],
  ["home.desk", "desk organizer|pen holder|cosmetics pen|pencil|desk"], ["home.hook", "hook|hanger"], ["tool.clamp", "clamp|jig"], ["tool.tool", "tool|screw|wrench|screwdriver"], ["edu.anatomy", "anatomy|brain|human heart|eyeball|torso"], ["edu.gear", "gear|gearbox|mechanism"], ["edu.map", "map|terrain|topographic"], ["edu.math", "math|fibonacci|arithmetic|polyhedron|geometry"],
  ["home.box", "box|drawer|tray|storage|container|organizer"], ["wear.crown", "crown|tiara"], ["wear.helmet", "helmet"], ["wear.mask", "mask"], ["wear.jewelry", "jewelry|jewellery|pendant|earring|necklace|bracelet|ring(?! toy)"], ["decor", "candle|frame|clock"], ["tool", "holder|stand|bracket|mount"], ["home", "hinge|shelf"],
  ["vehicle.space", "spaceship|space ship|rocket|rocketship|space shuttle|starship"], ["edu.space", "planet|moon|solar system|globe"], ["arch.bridge", "lighthouse|bridge"], ["vehicle.train", "train|locomotive"], ["vehicle.tank", "tank"], ["vehicle.plane", "airplane|aeroplane|aircraft|plane|helicopter"], ["vehicle.ship", "ship|boat"], ["vehicle.car", "car|truck|bus"], ["arch.castle", "castle"], ["arch.temple", "temple|pagoda|shrine"], ["arch.building", "building|house|apartment|tower|architecture|city"],
  ["figure.dino", "dinosaur|dino|t-?rex|triceratops|velociraptor|raptor|stegosaurus|brachiosaurus|spinosaurus"], ["figure.dragon", "dragon|wyvern"], ["edu.fossil", "fossil|skeleton|skull|bone"], ["figure.bust", "bust"], ["figure.mini", "miniature|28mm|32mm"],
  ["animal.cat", "cat|kitten|kitty"], ["animal.dog", "dog|puppy|retriever|shepherd|bulldog|pitbull|poodle|corgi"], ["animal.bird", "bird|hen|rooster|chicken|duck|owl|penguin|eagle|parrot"], ["animal.sea", "fish|snapper|salmon|octopus|shark|whale|dolphin|turtle|crab|lobster|crayfish|jellyfish|seahorse|sea lion"], ["animal.insect", "insect|bee|beetle|butterfly|spider|ant|dragonfly|ladybug"],
  ["animal.wild", "animal|monkey|pig|sheep|rat|mouse|horse|rabbit|bunny|giraffe|rhino|rhinoceros|capybara|frog|deer|elephant|hippo|hippopotamus|hedgehog|fox|lion|tiger|bear|wolf|cow|bull|goat|snake|lizard|crocodile|panda"],
  ["figure.fantasy", "fantasy|witch|goblin|elf|wizard|knight|orc|viking|fairy|unicorn|samurai|cthulhu"], ["wear.prop", "sword|shield|wand|prop|cosplay"], ["arch.statue", "statue"], ["decor.sculpt", "sculpture"], ["decor.wall", "wall"], ["figure", "figure|figurine|character|warrior"], ["toy", "toy"], ["edu", "educational"]].map(([k, w]) => [k, new RegExp("(?:^| )(?:" + w + ")(?:e?s)?(?= |$)")]);
const mmCatObj = (key) => { const [a, b] = key.split("."), m = MM_CATS[a]; return m ? { k: a, ko: m.ko, sub: b && m.subs[b] ? m.subs[b][0] : "", key } : null; };
function mmGuessCat(name, key, tags) {
  if (key && mmCatObj(key)) return mmCatObj(key);
  const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9-]+/g, " ").trim(), hit = MM_RULES.find(([, re]) => re.test(plain(name))); if (hit) return mmCatObj(hit[0]);
  // 이름으로 모르면 태그: 가리키는 분류가 하나일 때만 믿고, 여럿이면 큰 분류가 같을 때 그 큰 분류까지만
  const ks = [...new Set((tags || []).flatMap((t) => { const r = MM_RULES.find(([k, re]) => k.includes(".") && re.test(plain(t))); return r ? [r[0]] : []; }))], main = new Set(ks.map((k) => k.split(".")[0]));
  return ks.length === 1 ? mmCatObj(ks[0]) : main.size === 1 ? mmCatObj([...main][0]) : null;
}
const MM_HOW = { figure: ["SLA 레진", "얼굴 · 비늘 같은 작은 결이 살아나는 SLA 레진을 먼저 권합니다. 크게 키우거나 튼튼해야 하면 FDM(PLA)으로도 뽑습니다.", "/3d-printing/figure-goods/"],
  animal: ["SLA 레진 또는 FDM", "손바닥 크기 이하는 SLA 레진, 그보다 크면 FDM(PLA)이 값과 튼튼함에서 유리합니다.", "/3d-printing/figure-goods/"],
  edu: ["FDM 또는 SLA", "수업용 여러 개는 FDM(PLA), 세밀한 표본은 SLA 레진으로 뽑습니다.", "/3d-printing/"], arch: ["SLA 레진 또는 FDM", "창틀 · 장식처럼 가는 부분이 많으면 SLA, 큰 모형은 FDM 으로 나눠 뽑아 붙입니다.", "/3d-printing/"],
  wear: ["FDM", "가면 · 헬멧처럼 큰 소품은 FDM(PLA · PETG)으로 나눠 뽑고, 작은 장신구는 SLA 레진으로 뽑습니다.", "/3d-printing/large/"] };
const MM_HOW_DEF = ["FDM (PLA · PETG)", "생활용품 · 거치대 · 수납처럼 쓰는 물건은 튼튼하고 값이 합리적인 FDM(PLA · PETG)을 먼저 권합니다. 열이나 힘을 받는 곳이면 소재를 바꿔 드립니다.", "/3d-printing/"];
// 분류 → 맞는 제작 안내 페이지(모델을 보다가 '내 것으로 만들고 싶은' 손님이 바로 가게)
const MM_SVC = { figure: ["/3d-printing/figure-goods/", "피규어 제작"], animal: ["/3d-printing/figure-goods/", "피규어 제작"], "toy.keychain": ["/3d-printing/keyring/", "키링 제작"],
  arch: ["/3d-printing/architecture/", "건축 모형 제작"], "edu.gear": ["/3d-printing/parts/", "플라스틱 부품 제작"], "tool.clamp": ["/3d-printing/parts/", "플라스틱 부품 제작"], wear: ["/3d-printing/large/", "대형 · 분할 출력"] };
const mmJo = (w, a, b) => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 ? ((c - 0xac00) % 28 ? a : b) : a + "(" + b + ")"; }; // 받침 따라 은/는 · 을/를
function mmGeo(o) { // o: { name, en, by, cat, licKo, sell, kind: "mall"|"mk", price }
  const nm = o.name, how = (o.cat && MM_HOW[o.cat.k]) || MM_HOW_DEF, catTxt = o.cat ? o.cat.ko + (o.cat.sub ? " › " + o.cat.sub : "") : "3D 프린팅 모델";
  const def = o.kind === "mk" ? `${nm}${mmJo(nm, "은", "는")} 작가 ${o.by}가 만든 3D 프린팅용 모델 파일로, 유어팀 3D 모델 출력 몰에서 ${won0(o.price)}원에 파일을 사고 유어팀 3D프린팅에 출력까지 맡길 수 있습니다.`
    : `${nm}${o.en && o.en !== nm ? `(${o.en})` : ""}${mmJo(nm, "은", "는")} 작가 ${o.by}가 공개한 3D 프린팅용 모델로, ${o.licKo} 라이선스라 출력물을 만들어 받을 수 있고 유어팀 3D프린팅이 원하는 크기 · 색 · 소재로 출력해 택배로 보내 드립니다.`;
  // 질문은 모델마다 답이 달라지는 것만 둔다(분류 · 면 수 · 라이선스). 모든 쪽에 똑같던 질문 셋은 뺐다 — 구글이 모델 페이지끼리 '같은 글'로 보고 색인하지 않던 까닭(2026-12-26)
  const tip = (o.cat && (MM_TIP[o.cat.key] || MM_TIP[o.cat.k])) || how[1], N = o.faces > 0 ? Number(o.faces).toLocaleString("ko-KR") : "";
  const size = !N ? "" : o.faces < 5000 ? `이 모델은 면이 약 ${N}개로 단순합니다. 작게 뽑을 때는 깔끔하지만, 크게 키우면 둥근 부분이 각져 보일 수 있습니다.`
    : o.faces < 100000 ? `이 모델은 면이 약 ${N}개입니다. 손바닥 크기에서는 둥근 면이 부드러운 편이고, 아주 크게 키우면 각이 조금 보일 수 있습니다.`
      : `이 모델은 면이 약 ${N}개로 촘촘합니다. 크게 키워도 둥근 면이 부드러운 편이지만, 너무 작게 줄이면 잔무늬가 뭉개질 수 있습니다.`;
  const sell = o.lic === "cc0" ? `네. ${o.by} 작가가 조건 없이(CC0) 공개한 모델이라 출력물을 선물하거나 팔 수 있고, 작가 이름을 적을 의무도 없습니다.`
    : o.lic === "by-sa" ? `네. 다만 작가 이름(${o.by})을 적어야 하고, 모양을 고쳐 다시 공개할 때는 같은 라이선스(CC BY-SA)를 써야 합니다.` : `네. 작가 이름(${o.by})과 원본 주소, CC BY 라이선스를 함께 적으면 출력물을 팔아도 됩니다.`;
  const qa = [
    ...(o.kind === "mk" ? [[`${nm}${mmJo(nm, "을", "를")} 3D프린팅으로 출력해 받을 수 있나요?`, `네. 파일을 산 뒤 이 페이지의 '유어팀에서 바로 출력하기'에 크기 · 색 · 수량을 적으면 유어팀 3D프린팅이 견적을 보내 드리고, 확정되면 출력해 택배로 보내 드립니다. 파일을 다시 올릴 필요는 없습니다.`]] : []),
    [`${nm}${mmJo(nm, "은", "는")} 어떤 방식 · 소재로 뽑는 게 좋나요?`, `${tip} 정확한 방식은 크기와 쓰임을 보고 견적 때 함께 정합니다.`],
    [`${nm} 크기를 키우거나 줄일 수 있나요?`, `네. 원하는 높이나 가로 길이(cm)를 알려 주시면 비율을 맞춰 드립니다.${size ? " " + size : ""}`],
    [`${nm} 출력물을 팔아도 되나요?`, o.kind === "mk" ? `작가가 정한 쓰는 범위를 따릅니다. 이 모델은 '${o.licKo}'입니다.` : sell],
  ];
  const html = `<div class="mm-geo"><h2 class="h3">${mmEsc(nm)} 3D프린팅 출력, 한눈에</h2><p class="mm-def">${mmEsc(def)}</p>
<dl class="spec"><div><dt>분류</dt><dd>${o.cat ? `<a href="${mmCatPath(o.cat.key)}">${mmEsc(catTxt)}</a>` : mmEsc(catTxt)}</dd></div><div><dt>추천 출력 방식</dt><dd>${mmEsc(how[0])}</dd></div>${N ? `<div><dt>모델 면 수</dt><dd>약 ${N}개</dd></div>` : ""}<div><dt>진행 순서</dt><dd>견적 요청 → 파일 · 라이선스 확인 → 견적 · 결제 → 출력 → 택배</dd></div></dl>
<p class="mm-links">더 알아보기: <a href="${how[2]}">유어팀 3D프린팅 서비스</a> · <a href="/3d-printing/price/">3D프린팅 가격 기준</a> · <a href="/3d-printing/models/">3D 모델 출력 몰</a> · <a href="/3d-printing/creators/">3D 모델 작가 입점</a></p></div>
<section class="mm-faq" aria-labelledby="mm-faq-h"><h2 class="h3" id="mm-faq-h">${mmEsc(nm)} 출력, 자주 묻는 질문</h2>${qa.map(([q, a]) => `<details><summary>${mmEsc(q)}</summary><p>${mmEsc(a)}</p></details>`).join("")}</section>`;
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return { html, faq, def, how: how[0] };
}
const MM_GEO_CSS = "#inq{margin:36px 0}.mm-geo{margin:28px 0 8px;padding:20px;border:1px solid var(--line);border-radius:16px;background:var(--bg)}.mm-def{font-size:16px;line-height:1.7}.mm-links{font-size:14px;color:var(--ink-2)}.mm-links a{color:inherit}.mm-faq{margin:18px 0}.mm-faq details{border-bottom:1px solid var(--line);padding:12px 0}.mm-faq summary{font-weight:700;cursor:pointer}.mm-faq p{margin:8px 0 0;color:var(--ink-2);line-height:1.7}";
// 모델 페이지 안의 짧은 문의 칸: 빌드가 몰 페이지(#mm-ask)에 만들어 둔 칸을 그대로 가져와 고른 모델 이름 · 주소를 숨은 칸으로 넣는다.
// 예전에는 3D 첫 페이지의 긴 문의서로 넘어가야 했다(2026-12-28). 칸을 못 찾으면 빈 글 → 예전 단추 그대로
function mmAsk(html, name, pre) {
  const m = /<aside class="post__cta post__cta--p3" id="inq">[\s\S]*?<\/aside>/.exec(html); if (!m) return "";
  return m[0].replace(/<b>[\s\S]*?<\/b>/, () => `<b>${mmEsc(name)}, 어떤 크기로 만들어 드릴까요?</b>`)
    .replace(/<p>[\s\S]*?<\/p>/, () => "<p>크기와 색, 개수만 적어 주세요. 파일은 저희가 원본에서 확인하니 따로 안 보내셔도 됩니다. 영업일 기준 1일 안에 연락드려요.</p>")
    .replace(/<p class="qform__file">[\s\S]*?<\/p>/, () => `<p class="qform__file">대략 얼마인지 먼저 보려면 <a href="/3d-tools/size-quote/">크기로 예상 금액 보기</a></p>`)
    .replace(/<label><span>[^<]*<\/span><textarea[\s\S]*?<\/textarea><\/label>/, () => `<input type="hidden" data-msg-part="고른 모델" value="${mmEsc(pre)}"><label><span>크기, 색, 개수</span><textarea rows="2" maxlength="600" data-msg-part="원하는 크기 · 색 · 개수" placeholder="예: 높이 10cm, 흰색, 1개. 선물용이라 언제까지 필요한지도 적어 주세요"></textarea></label>`);
}
async function mmPage(req, env, url) {
  const id = url.pathname.split("/")[3] || "", base = "https://ur-team.com";
  if (!url.pathname.endsWith("/")) return Response.redirect(url.origin + url.pathname + "/", 301);
  if (id.startsWith("mk-")) return mkPage(req, env, url, id.slice(3));
  let busy = false; const o = await mmOne(env, id).catch(() => { busy = true; return null; });
  const tpl = await env.ASSETS.fetch(new Request(new URL("/3d-printing/models/", url.origin), { headers: req.headers }));
  if (busy) return new Response(tpl.body, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "retry-after": "3600", "cache-control": "no-store" } }); // 지워진 게 아니라 잠깐 못 읽은 것: 구글은 나중에 다시 온다
  if (!o) return new Response(tpl.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  const ko = mmEn2Ko(o.name), name = ko ? `${ko} (${o.name})` : o.name, licKo = MM_LIC_KO[o.lic], src = MM_SRC[o.src], canon = base + "/3d-printing/model/" + id + "/";
  const title = `${ko || o.name} 3D프린팅 출력 · ${o.name} 3D 모델 | 유어팀 3D프린팅`;
  const desc = `${name} 3D 모델을 유어팀 3D프린팅이 원하는 크기와 소재로 출력해 보내 드립니다. 작가 ${o.by}, ${licKo} 라이선스, 출력물 판매가 허락된 모델입니다. 파일 확인 뒤 견적.`;
  const tagsKo = [...new Set(o.tags.filter((t) => !/^(3d-?print(ing|ed|able)?|printable|stl|3d|model|free)$/i.test(t)).map((t) => mmEn2Ko(t) || t))].slice(0, 12);
  const viewer = o.src === "sf" ? `<iframe title="${mmEsc(o.name)} 3D 미리보기" src="https://sketchfab.com/models/${mmEsc(o.uid)}/embed?ui_hint=0&ui_infos=0&ui_watermark_link=0" allow="autoplay; fullscreen; xr-spatial-tracking" loading="lazy"></iframe>`
    : `<img src="${mmEsc(o.img)}" alt="${mmEsc(name)} 3D 모델 사진" referrerpolicy="no-referrer">`;
  const cat = mmGuessCat(o.name, "", o.tags), geo = mmGeo({ name: ko || o.name, en: o.name, by: o.by, cat, licKo, lic: o.lic, faces: o.faces, kind: "mall" });
  const pre = `[모델 출력 몰] ${o.name} (작가 ${o.by}, ${licKo}) ${o.url}`, rel = await mmRelated(req, env, url, cat, id).catch(() => ""), html = await tpl.text(), ask = mmAsk(html, ko || o.name, pre);
  const body = `<section class="sec mm-hero"><div class="wrap">
<nav class="mm-crumb" aria-label="현재 위치"><a href="/3d-printing/">유어팀 3D프린팅</a> › <a href="/3d-printing/models/">3D 모델 출력 몰</a> › <span>${mmEsc(ko || o.name)}</span></nav>
<h1 class="h1">${mmEsc(ko || o.name)} 3D프린팅 출력</h1>
<p class="lead">${mmEsc(o.name)} · 작가 <a href="${mmEsc(o.byUrl || o.url)}" target="_blank" rel="noopener nofollow">${mmEsc(o.by)}</a> · <a href="${MM_LICURL[o.lic]}" target="_blank" rel="noopener license">${mmEsc(licKo)}</a></p>
<div class="mm-one"><div class="mm-one__v">${viewer}</div><div class="mm-one__b">
<p>이 3D 모델은 출력물 판매가 허락된 라이선스라 유어팀 3D프린팅에서 그대로 출력해 드릴 수 있습니다. 원하는 크기(cm) · 색 · 수량을 알려 주시면 파일을 확인하고 견적을 보내 드려요.</p>
<div class="mm-dlg__btns">${ask ? `<a class="btn btn--blue btn--lg" href="#inq">이 모델로 출력 견적 받기</a>` : `<a class="btn btn--blue btn--lg" href="/3d-printing/#quote" data-prefill="${mmEsc(pre)}">이 모델로 출력 견적 받기</a>`}<a class="btn btn--ghost" href="${mmEsc(o.url)}" target="_blank" rel="noopener nofollow">원본 페이지 보기</a><button class="btn btn--ghost" type="button" data-mm-share>공유하기</button></div>
<dl class="spec"><div><dt>모델 이름</dt><dd>${mmEsc(o.name)}</dd></div><div><dt>만든 사람</dt><dd>${mmEsc(o.by)}</dd></div><div><dt>라이선스</dt><dd>${mmEsc(licKo)}</dd></div><div><dt>출력</dt><dd>유어팀 3D프린팅 (크기 · 소재 · 색은 견적 때 정함)</dd></div></dl>
${tagsKo.length ? `<p class="mm-tags">${tagsKo.map((t) => `<span class="mm-lic">${mmEsc(t)}</span>`).join(" ")}</p>` : ""}
</div></div>
${o.desc ? `<details class="mm-desc"><summary>작가 설명 (원문)</summary><p>${mmEsc(o.desc)}</p></details>` : ""}
${ask}
${rel}
${geo.html}
<p class="mm-note">공개 라이선스로 올라온 모델입니다. 저작권은 작가에게 있고, 출력물에는 라이선스 조건(작가 표시 등)을 지킵니다. 주문 전에 사람이 라이선스를 한 번 더 확인합니다. <a href="/3d-printing/models/">다른 모델 더 보기</a></p>
</div></section>${ask ? `<nav class="rf-mbar" aria-label="빠른 견적"><a class="btn btn--blue" href="#inq">이 모델로 견적 받기</a><a class="btn btn--kakao" href="${ORG.kakao}" target="_blank" rel="noopener">카톡 상담</a></nav>` : ""}<script defer src="/assets/js/mm-share.js"></script>`;
  const ld = JSON.stringify([{ "@context": "https://schema.org", "@type": "3DModel", name: o.name, alternateName: ko || undefined, image: o.img || undefined, url: canon, license: MM_LICURL[o.lic], isBasedOn: o.url,
      author: { "@type": "Person", name: o.by, url: o.byUrl || undefined }, keywords: [ko && ko + " 3D프린팅", o.name + " 3D print", "유어팀 3D프린팅", ...tagsKo].filter(Boolean).join(", "),
      description: geo.def, inLanguage: "ko", genre: cat ? cat.ko : undefined, provider: { "@type": "Organization", "@id": base + "/#organization", name: "유어팀 UrTeam", url: base + "/3d-printing/" } },
    { "@context": "https://schema.org", "@type": "Service", name: (ko || o.name) + " 3D프린팅 출력", serviceType: "3D프린팅 출력 대행", description: geo.def, areaServed: { "@type": "Country", name: "대한민국" }, url: canon,
      provider: { "@type": "Organization", "@id": base + "/#organization", name: "유어팀 UrTeam", url: base + "/" }, offers: { "@type": "Offer", url: canon, availability: "https://schema.org/InStock", description: "파일 확인 뒤 크기 · 소재 · 수량에 맞춰 견적" } }, geo.faq,
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "유어팀 3D프린팅", item: base + "/3d-printing/" }, { "@type": "ListItem", position: 2, name: "3D 모델 출력 몰", item: base + "/3d-printing/models/" }, { "@type": "ListItem", position: 3, name: ko || o.name, item: canon }] }]).replace(/</g, "\\u003c");
  const set = (v) => ({ element(el) { el.setAttribute("content", v); } });
  const res = new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc)).on('meta[property="og:title"]', set(title)).on('meta[property="og:description"]', set(desc)).on('meta[property="og:url"]', set(canon))
    .on('meta[property="og:image"]', set(o.img || base + "/assets/img/p3/adeuk-tx.webp")).on('meta[property="og:image:width"]', { element(el) { el.remove(); } }).on('meta[property="og:image:height"]', { element(el) { el.remove(); } })
    .on('link[rel="canonical"]', { element(el) { el.setAttribute("href", canon); } }).on('link[rel="alternate"]', { element(el) { el.setAttribute("href", canon); } })
    .on('script[type="application/ld+json"]', { element(el) { el.remove(); } })
    .on("head", { element(el) { el.append(`<script type="application/ld+json">${ld}</script><style>${MM_ONE_CSS}${MM_GEO_CSS}${MM_REL_CSS}</style>`, { html: true }); } })
    .on("main#main", { element(el) { el.setInnerContent(body, { html: true }); } })
    // 한글 이름이 없는 모델은 한국어로 찾을 말이 없는 얇은 페이지라 검색에서만 뺀다(손님은 그대로 본다). 구글이 본 모델 페이지의 절반 넘게가 '색인 안 됨'이었다
    .transform(new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600", ...(ko ? {} : { "x-robots-tag": "noindex, follow" }) } }));
  return res;
}
// 작가 판매 모델 페이지 /3d-printing/model/mk-<id>/ — 사진 · 가격 · 사기(결제) · 산 뒤 내려받기와 '유어팀에서 출력하기'
async function mkPage(req, env, url, mid) {
  const kv = store(env), base = "https://ur-team.com", m = kv ? await mkGet(kv, mid) : null;
  const tpl = await env.ASSETS.fetch(new Request(new URL("/3d-printing/models/", url.origin), { headers: req.headers }));
  if (!m || m.status !== "on") return new Response(tpl.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  const canon = base + "/3d-printing/model/mk-" + m.id + "/", cat = m.cat ? MM_CATLIST.find((c) => c.k === m.cat.split(".")[0]) : null;
  const title = `${m.name} 3D 모델 파일 · 3D프린팅 출력 | 유어팀 3D프린팅`;
  const desc = `${m.name} 3D 프린팅용 모델 파일(${m.files.map((f) => f.name.split(".").pop().toUpperCase()).filter((v, i, a) => a.indexOf(v) === i).join(" · ")})을 작가 ${m.by}에게서 바로 구입하고, 유어팀 3D프린팅에 출력까지 맡길 수 있습니다. 파일 ${won0(m.price)}원.`;
  const imgs = m.imgs.map((k) => "/api/mk/img/" + k);
  const mcat = m.cat ? mmGuessCat("", m.cat) : null, geo = mmGeo({ name: m.name, by: m.by, cat: mcat, licKo: MK_LIC[m.lic], kind: "mk", price: m.price }), rel = await mmRelated(req, env, url, mcat, "mk-" + m.id).catch(() => "");
  const body = `<section class="sec mm-hero"><div class="wrap">
<nav class="mm-crumb" aria-label="현재 위치"><a href="/3d-printing/">유어팀 3D프린팅</a> › <a href="/3d-printing/models/">3D 모델 출력 몰</a>${cat ? ` › <a href="${mmCatPath(cat.k)}">${mmEsc(cat.ko)}</a>` : ""} › <span>${mmEsc(m.name)}</span></nav>
<h1 class="h1">${mmEsc(m.name)} 3D 모델 파일</h1>
<p class="lead">작가 ${mmEsc(m.by)} · ${mmEsc(MK_LIC[m.lic])} · 유어팀 3D프린팅 작가 입점 모델</p>
<div class="mm-one"><div><div class="mm-one__v"><img src="${mmEsc(imgs[0] || "")}" alt="${mmEsc(m.name)} 3D 프린팅 모델 사진" data-mk-main></div>
${imgs.length > 1 ? `<div class="mk-thumbs">${imgs.map((u, i) => `<button type="button" data-mk-img="${mmEsc(u)}" aria-label="사진 ${i + 1}"><img src="${mmEsc(u)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}</div>
<div class="mm-one__b" data-mk="${mmEsc(m.id)}" data-price="${m.price}">
<p class="mk-price"><b>${won0(m.price)}원</b> <span>모델 파일 (${m.files.length}개)</span></p>
<div data-mk-box><p class="mm-note">결제 창을 준비하는 중…</p></div>
<p><button class="btn btn--ghost" type="button" data-mm-share>공유하기</button></p>
<dl class="spec"><div><dt>파일</dt><dd>${m.files.map((f) => mmEsc(f.name) + " (" + (f.size / 1048576).toFixed(1) + "MB)").join("<br>")}</dd></div><div><dt>쓰는 범위</dt><dd>${mmEsc(MK_LIC[m.lic])}</dd></div><div><dt>만든 사람</dt><dd>${mmEsc(m.by)}</dd></div><div><dt>출력</dt><dd>파일을 산 뒤 '유어팀에서 출력하기'로 바로 맡길 수 있어요 (파일을 다시 올리지 않아도 됩니다)</dd></div></dl>
</div></div>
${m.desc ? `<div class="mk-desc"><h2 class="h3">작가 설명</h2><p>${mmEsc(m.desc)}</p></div>` : ""}
${rel}
${geo.html}
<p class="mm-note">유어팀은 통신판매중개자로, 모델 파일의 판매자는 작가 ${mmEsc(m.by)}입니다. 디지털 파일은 내려받은 뒤에는 청약철회(환불)가 제한됩니다(전자상거래법 제17조). 내려받기 전에는 유어팀에 문의하면 환불해 드립니다. <a href="/3d-printing/creators/">3D 모델 작가 입점 안내</a></p>
</div></section><script defer src="/assets/js/mk-buy.js"></script><script defer src="/assets/js/mm-share.js"></script>`;
  const ld = JSON.stringify([{ "@context": "https://schema.org", "@type": "Product", name: m.name, description: (m.desc || desc).slice(0, 500), image: imgs.map((u) => base + u), url: canon, category: "3D 프린팅 모델 파일", brand: { "@type": "Brand", name: m.by },
      offers: { "@type": "Offer", price: m.price, priceCurrency: "KRW", availability: "https://schema.org/InStock", url: canon, seller: { "@type": "Person", name: m.by } }, keywords: [m.name + " 3D 모델", m.name + " STL", m.name + " 3D프린팅", "유어팀 3D프린팅"].join(", "), isRelatedTo: { "@type": "Service", name: m.name + " 3D프린팅 출력", provider: { "@type": "Organization", "@id": base + "/#organization", name: "유어팀 UrTeam" } } },
    geo.faq,
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "유어팀 3D프린팅", item: base + "/3d-printing/" }, { "@type": "ListItem", position: 2, name: "3D 모델 출력 몰", item: base + "/3d-printing/models/" }, { "@type": "ListItem", position: 3, name: m.name, item: canon }] }]).replace(/</g, "\\u003c");
  const set = (v) => ({ element(el) { el.setAttribute("content", v); } });
  return new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc)).on('meta[property="og:title"]', set(title)).on('meta[property="og:description"]', set(desc)).on('meta[property="og:url"]', set(canon))
    .on('meta[property="og:image"]', set(imgs[0] ? base + imgs[0] : base + "/assets/img/p3/adeuk-tx.webp")).on('meta[property="og:image:width"]', { element(el) { el.remove(); } }).on('meta[property="og:image:height"]', { element(el) { el.remove(); } })
    .on('link[rel="canonical"]', { element(el) { el.setAttribute("href", canon); } }).on('link[rel="alternate"]', { element(el) { el.setAttribute("href", canon); } })
    .on('script[type="application/ld+json"]', { element(el) { el.remove(); } })
    .on("head", { element(el) { el.append(`<script type="application/ld+json">${ld}</script><style>${MM_ONE_CSS}${MM_GEO_CSS}${MM_REL_CSS}.mk-thumbs{display:flex;gap:8px;margin-top:8px}.mk-thumbs button{border:1px solid var(--line);border-radius:8px;padding:0;width:64px;height:64px;overflow:hidden;cursor:pointer;background:var(--bg-2)}.mk-thumbs img{width:100%;height:100%;object-fit:cover}.mk-price b{font-size:28px}.mk-price span{color:var(--ink-2);margin-left:6px}.mk-desc{margin-top:22px}.mk-desc p{white-space:pre-line;color:var(--ink-2)}.mk-form{display:grid;gap:10px}.mk-form label{display:grid;gap:4px;font-size:14px}.mk-form input,.mk-form textarea{padding:10px 12px;border:1px solid var(--line-2);border-radius:10px;font:inherit}.mk-form .mk-ag{display:flex;gap:8px;align-items:flex-start}.mk-ok{background:#e7f6ee;border-radius:12px;padding:14px;display:grid;gap:8px}</style>`, { html: true }); } })
    .on("main#main", { element(el) { el.setInnerContent(body, { html: true }); } })
    .transform(new Response(tpl.body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
}

// ── 분류 페이지 /3d-printing/models/<큰 분류>/(<작은 분류>/) — 검색에 걸리는 입구. 몰 페이지를 틀로 써서 제목 · 소개 · 첫 모델 목록 · 질문을 그 분류 것으로 ──
const mmCatPath = (key) => "/3d-printing/models/" + (key ? String(key).replace(".", "/") + "/" : "");
// 분류 페이지마다 다른 출력 안내(같은 틀의 페이지가 69개라 검색엔진이 '비슷한 페이지'로 보지 않게, 분류마다 실제로 다른 도움말을 둔다)
const MM_TIP = {
  figure: "피규어는 얼굴 · 손가락처럼 작은 부분이 많아 결이 고운 SLA 레진이 잘 맞습니다. 손바닥 크기(10cm 안팎)가 가장 흔하고, 크게 키울 때는 부품을 나눠 뽑아 붙이기도 합니다.",
  "figure.dino": "공룡 모델은 꼬리 · 목처럼 길게 뻗은 부분이 있어 받침을 함께 출력하면 잘 서 있습니다. 비늘 결을 살리려면 레진, 아이 장난감처럼 튼튼해야 하면 PLA(FDM)가 낫습니다.",
  "figure.dragon": "드래곤은 날개가 얇아 너무 작게 줄이면 부러지기 쉽습니다. 날개 두께가 1mm 아래로 내려가지 않는 크기를 권합니다.",
  "figure.fantasy": "판타지 캐릭터는 무기 · 장신구가 가늘어 레진 출력 뒤 지지대를 조심해서 떼야 합니다. 도색을 할 거라면 회색 레진이 결을 보기 좋습니다.",
  "figure.robot": "로봇 모델은 면이 반듯한 것이 많아 FDM으로도 깔끔하게 나옵니다. 관절이 움직이는 모델은 부품 사이 틈(공차)을 보고 크기를 정합니다.",
  "figure.bust": "흉상은 얼굴 표정이 중요해 레진을 권합니다. 속을 비워(속 빈 출력) 재료를 줄이면 가격이 내려갑니다.",
  "figure.mini": "미니어처(28~32mm 보드게임 말)는 아주 작아 고해상도 레진이 아니면 얼굴이 뭉개집니다. 여러 개를 한 판에 같이 뽑으면 개당 가격이 내려갑니다.",
  animal: "동물 모델은 털 · 깃털 결을 살리느냐에 따라 방식이 갈립니다. 장식용은 레진, 아이가 만지는 것은 PLA로 많이 뽑습니다.",
  "animal.cat": "고양이 모델은 귀 · 수염이 얇아 너무 작으면 잘 부러집니다. 반려묘 기념품이라면 색을 정해 도색까지 함께 문의하셔도 됩니다.",
  "animal.dog": "강아지 모델은 견종마다 털 표현이 달라 크기를 조금 키우면 결이 더 잘 보입니다. 열쇠고리로 작게 만들 때는 고리 구멍 위치를 같이 알려 주세요.",
  "animal.bird": "새 모델은 다리가 가늘어 받침이나 나뭇가지와 한 몸으로 된 모델이 잘 서 있습니다.",
  "animal.sea": "바다 생물은 촉수 · 지느러미가 가늘어 레진이 잘 맞습니다. 물에 넣을 용도라면 재료를 먼저 상담해 주세요.",
  "animal.insect": "곤충 모델은 다리 · 더듬이가 아주 가늘어 실물보다 크게 키워 뽑는 경우가 많습니다. 교구용 확대 모형으로도 많이 씁니다.",
  "animal.wild": "야생 동물 모델은 크기 차이가 커서 같은 줄에 놓을 때 비율(축척)을 맞춰 달라고 하시면 맞춰 드립니다.",
  decor: "인테리어 소품은 눈에 보이는 겉면이 중요해 결이 덜 보이는 방향으로 놓고 출력합니다. 색 있는 PLA로 뽑으면 도색 없이 바로 쓸 수 있습니다.",
  "decor.vase": "화병은 한 줄로 쌓아 올리는 '나선 출력'으로 매끈하게 뽑을 수 있습니다. 생화를 꽂으려면 물이 새지 않도록 벽을 두껍게 하거나 안쪽 코팅을 문의해 주세요.",
  "decor.planter": "화분은 물 빠짐 구멍이 있는지 먼저 보세요. 실내 장식용은 PLA, 햇빛 드는 곳에 오래 두면 PETG 같은 소재가 더 오래갑니다.",
  "decor.lamp": "조명 갓은 빛이 비쳐야 해서 흰색 · 반투명 소재로 얇게 뽑습니다. 전구 · 전선은 따로 준비하거나 상담 때 함께 말씀해 주세요.",
  "decor.wall": "벽 장식은 넓고 얇아 휘기 쉬워 조각을 나눠 뽑아 붙이기도 합니다. 뒷면 걸이 구멍 위치를 확인해 주세요.",
  "decor.sculpt": "오브제는 크기가 커질수록 재료비가 크게 늘어 속을 비워 출력하면 가격을 줄일 수 있습니다.",
  "decor.season": "시즌 장식(크리스마스 오너먼트 등)은 여러 개를 한 번에 뽑는 일이 많아 수량을 늘리면 개당 가격이 내려갑니다.",
  home: "생활 · 수납 용품은 모양보다 튼튼함과 치수가 중요해 PLA · PETG(FDM)로 많이 뽑습니다. 끼울 자리가 있다면 실제 치수를 함께 알려 주세요.",
  "home.kitchen": "주방 용품은 음식에 직접 닿는 용도라면 소재를 먼저 상담해 주세요. 3D 출력물은 겹 사이 틈이 있어 그릇보다는 정리 · 거치 용도가 잘 맞습니다.",
  "home.bath": "욕실 용품은 물기와 열에 닿아 PETG처럼 물에 강한 소재를 권합니다.",
  "home.desk": "책상 정리함은 넣을 물건의 크기에 맞춰 칸을 조절할 수 있는 모델이 많습니다. 펜 · 메모지 치수를 알려 주시면 맞춰 키워 드립니다.",
  "home.cable": "케이블 정리 용품은 작고 개수가 많아 한 판에 여러 개 뽑으면 개당 가격이 많이 내려갑니다.",
  "home.hook": "후크 · 걸이는 무게를 버텨야 해서 출력 방향과 채움 정도가 중요합니다. 걸 물건의 무게를 알려 주시면 맞춰 뽑습니다.",
  "home.box": "상자 · 서랍은 뚜껑과 몸통이 잘 맞아야 해서 크기를 바꿀 때 틈을 함께 맞춥니다.",
  toy: "장난감 · 게임 용품은 손으로 자주 만져 튼튼한 PLA · PETG로 많이 뽑습니다. 아주 작은 부품은 어린아이가 삼킬 수 있으니 쓰는 나이를 생각해 주세요.",
  "toy.puzzle": "퍼즐은 조각끼리 잘 맞물려야 해서 원래 크기 그대로 뽑는 것을 권합니다. 크기를 바꾸면 맞물림 틈이 달라질 수 있습니다.",
  "toy.board": "보드게임 부품은 개수가 많아 같은 판에 몰아 뽑으면 가격이 내려갑니다. 말 색을 여러 가지로 나눠 뽑을 수 있습니다.",
  "toy.fidget": "피젯 장난감은 돌아가거나 눌리는 부분이 있어 출력 뒤 바로 움직이게 만든 모델(한 번에 출력)이 많습니다. 크기를 바꾸면 움직임이 뻑뻑해질 수 있습니다.",
  "toy.flexi": "관절 인형(플렉시)은 마디가 한 번에 출력되며 움직이게 설계돼 있어 FDM으로 뽑습니다. 크기를 너무 줄이면 마디가 붙어 버립니다.",
  "toy.dice": "주사위는 모서리 · 숫자 결이 또렷해야 해서 레진이 잘 맞습니다. 여러 세트를 한 번에 뽑으면 개당 가격이 내려갑니다.",
  "toy.keychain": "키링은 작고 얇아 여러 개를 한 판에 뽑기 좋습니다. 이름 · 글자를 넣고 싶으면 모델링 상담으로 바꿔 드립니다.",
  edu: "교육 · 과학 모형은 손에 들고 설명하기 좋은 크기로 키워 뽑는 경우가 많습니다. 수업용으로 여러 개가 필요하면 수량을 함께 알려 주세요.",
  "edu.anatomy": "인체 해부 모형은 부위별로 색을 나눠 뽑으면 구분이 쉽습니다. 실제 크기 비율이 중요하면 원하는 크기를 cm로 알려 주세요.",
  "edu.space": "행성 · 우주 모형은 둥근 면이 많아 레진이나 고운 FDM으로 뽑고, 크기 비율(축척)을 맞춰 여러 행성을 한 세트로 만들 수 있습니다.",
  "edu.fossil": "화석 · 뼈 모형은 실제 표본을 스캔한 공개 모델이 많아 박물관 교구처럼 쓸 수 있습니다. 결을 살리려면 레진, 아이들이 만지면 PLA가 낫습니다.",
  "edu.gear": "기어 · 기계 모형은 톱니가 잘 맞물려야 해서 원래 크기 그대로 뽑는 것을 권합니다. 축(봉)이 따로 필요한 모델도 있어 확인해 드립니다.",
  "edu.math": "수학 · 도형 모형은 면이 반듯해 FDM으로도 깔끔합니다. 같은 도형을 여러 색으로 뽑아 비교 교구로 쓰기 좋습니다.",
  "edu.map": "지형 · 지도 모형은 높이를 과장(수직 배율)해서 뽑으면 산과 골짜기가 더 잘 보입니다. 넓은 지역은 조각으로 나눠 뽑아 이어 붙입니다.",
  arch: "건축 · 문화재 모형은 창문 · 기둥 같은 작은 결이 많아 축척(몇 분의 1)을 먼저 정하는 것이 좋습니다. 작게 줄일수록 레진이 유리합니다.",
  "arch.building": "건물 모형은 층 · 부분별로 나눠 뽑으면 큰 크기도 만들 수 있습니다. 설계 발표용이면 흰색으로 뽑아 깔끔하게 보이게 합니다.",
  "arch.castle": "성 모형은 탑 · 성벽이 가늘어 너무 작게 줄이면 부서지기 쉽습니다. 크게 키울 때는 부분으로 나눠 뽑습니다.",
  "arch.temple": "사원 · 탑 모형은 지붕 장식이 섬세해 레진을 권합니다. 기념품으로 여러 개 뽑을 때는 수량을 알려 주세요.",
  "arch.statue": "조각상 · 유물은 박물관이 공개한 스캔 모델이 많습니다. 실물처럼 보이게 돌 · 금속 색 도색을 따로 문의하실 수 있습니다.",
  "arch.bridge": "다리 · 등대 모형은 가늘고 긴 부분이 많아 출력 방향을 보고 지지대를 정합니다. 등대에 불을 넣으려면 속이 빈 모델을 고르세요.",
  vehicle: "탈것 모형은 바퀴 · 날개 · 안테나 같은 가는 부품이 많아 부품을 나눠 뽑아 조립하는 모델이 흔합니다. 축척(1/24, 1/72 등)을 정해 주시면 맞춰 뽑습니다.",
  "vehicle.car": "자동차 모형은 매끈한 차체가 중요해 레진으로 뽑고 사포 · 도색으로 마무리하는 경우가 많습니다. 후가공도 따로 문의하시면 맡아 드립니다.",
  "vehicle.plane": "비행기 모형은 날개가 얇고 넓어 날개를 따로 뽑아 붙이는 모델이 출력이 잘 됩니다.",
  "vehicle.ship": "배 모형은 돛대 · 밧줄 같은 아주 가는 부분은 너무 작은 크기에서 표현이 어렵습니다. 물에 띄울 용도면 속을 막은 모델을 고르세요.",
  "vehicle.space": "우주선 · 로켓 모형은 면이 반듯하고 매끈해 FDM으로도 잘 나옵니다. 받침대가 함께 있는 모델이 전시에 좋습니다.",
  "vehicle.train": "기차 모형은 철도 모형 축척(HO, N 등)에 맞춰 크기를 정하면 기존 레일과 맞출 수 있습니다.",
  "vehicle.tank": "탱크 · 군용 모형은 무한궤도 · 포신 같은 부품이 나뉘어 있는 모델이 많습니다. 도색할 거라면 회색으로 뽑는 것이 편합니다.",
  wear: "코스프레 · 장신구는 몸에 맞는 크기가 가장 중요합니다. 머리 둘레 · 손가락 치수 같은 실제 치수를 알려 주시면 맞춰 키워 드립니다.",
  "wear.mask": "가면은 얼굴에 맞춰야 해서 얼굴 폭 치수를 알려 주세요. 오래 쓰려면 가볍게 속을 얇게 뽑고 안쪽을 다듬습니다.",
  "wear.helmet": "헬멧은 크기가 커서 조각으로 나눠 뽑아 붙이는 경우가 많고, 그만큼 재료비가 큽니다. 머리 둘레를 꼭 알려 주세요.",
  "wear.jewelry": "반지 · 장신구는 크기가 작고 결이 중요해 고해상도 레진이 잘 맞습니다. 반지는 호수(안지름)를 알려 주세요.",
  "wear.crown": "왕관은 머리 둘레에 맞춰 키우고, 금 · 은색 도색이나 코팅을 따로 문의하실 수 있습니다.",
  "wear.prop": "소품(검 · 지팡이 등)은 길어서 나눠 뽑아 이어 붙입니다. 행사장 규정상 소품 길이 제한이 있다면 함께 알려 주세요.",
  tool: "거치대 · 공구 정리 용품은 실제로 끼우거나 올려야 해서 치수가 가장 중요합니다. 쓰려는 물건의 치수를 함께 알려 주세요.",
  "tool.phone": "휴대폰 거치대는 케이스를 낀 두께에 맞춰야 합니다. 휴대폰 이름과 케이스 두께를 알려 주시면 맞춰 뽑습니다.",
  "tool.headphone": "헤드폰 걸이는 무게를 받치는 부분이 있어 채움을 단단하게 뽑습니다. 책상 두께에 끼우는 모델은 책상 두께를 알려 주세요.",
  "tool.tool": "공구 정리대는 공구마다 자리가 정해진 모델이 많습니다. 가진 공구 치수에 맞춰 바꾸고 싶으면 모델링 상담으로 도와 드립니다.",
  "tool.clamp": "클램프 · 지그는 힘을 받는 부품이라 출력 방향과 소재가 중요합니다. PETG 같은 질긴 소재를 권합니다.",
  "tool.cookie": "쿠키틀 · 도장은 반죽에 닿아 식품용으로 쓰기 전에 소재를 상담해 주세요. 가게 로고 도장처럼 원하는 모양은 모델링부터 만들어 드립니다.",
};
// 분류마다 [고를 때 볼 것, 그 분류에서만 나오는 질문, 답] — 이름만 바꾼 똑같은 질문이 67쪽에 되풀이돼 구글이 '읽고도 안 올림'으로 둔 것을 고친다(2026-12-27)
const MM_PICK = {
  figure: ["서 있는 모델이면 발바닥이나 받침이 넓은지, 머리카락 · 손가락 끝이 너무 뾰족하지 않은지 먼저 보세요.", "피규어 모델은 몇 cm로 뽑는 것이 좋나요?", "책상 위에 두려면 10~15cm가 무난합니다. 5cm 아래로 줄이면 표정이 흐려지고, 20cm를 넘기면 나눠 뽑아 붙이는 편이 받침 자국이 적습니다. 높이를 두 배로 키우면 재료는 여덟 배쯤 듭니다."],
  "figure.dino": ["입을 벌린 모델은 이빨이, 네 발 공룡은 꼬리 끝이 가장 약합니다. 받침이 붙은 모델이면 두 발 공룡도 넘어지지 않습니다.", "공룡 모델 여러 마리를 같은 비율로 맞출 수 있나요?", "됩니다. 모델마다 파일 크기가 제각각이라 그대로 뽑으면 비율이 안 맞습니다. 기준이 될 한 마리의 몸길이를 cm로 정해 주시면 나머지를 같은 축척으로 계산해 드립니다."],
  "figure.dragon": ["날개가 몸에 붙은 자세가 펼친 자세보다 튼튼합니다. 몸통과 날개가 따로 나뉜 파일이면 큰 크기도 깔끔합니다.", "날개를 편 드래곤은 통째로 뽑나요, 나눠 뽑나요?", "날개 폭이 15cm를 넘으면 나눠 뽑는 편이 낫습니다. 통째로 뽑으면 날개 아래를 받치는 지지대가 많아져 자국이 늘어납니다. 나눈 자리는 붙인 뒤 비늘 무늬에 묻혀 잘 보이지 않습니다."],
  "figure.fantasy": ["칼 · 지팡이를 손에 든 모델은 무기가 몸이나 바닥에 한 번 더 닿아 있는지 보세요. 닿아 있으면 배송 때 덜 부러집니다.", "무기만 부러지면 무기만 다시 뽑을 수 있나요?", "무기가 따로 나뉜 파일이면 그 부품만 다시 뽑으면 됩니다. 한 덩어리 파일이라면 주문 전에 무기를 분리해 달라고 적어 주세요. 가는 무기는 처음부터 여분을 하나 더 뽑아 두는 방법도 있습니다."],
  "figure.robot": ["관절이 움직이는 모델은 부품 목록과 조립 순서가 설명에 있는지, 나사나 축이 따로 드는지 확인하세요.", "로봇 부품마다 색을 다르게 뽑을 수 있나요?", "부품이 나뉜 모델이면 몸통은 흰색, 관절은 검정처럼 부품별로 색을 정할 수 있습니다. 칠하지 않아도 색이 나뉘어 보입니다. 어느 부품을 무슨 색으로 할지 적어 주세요."],
  "figure.bust": ["어깨 아래가 평평하게 잘려 바로 서는 모델인지 보세요. 코끝과 귀가 또렷한 파일이 작게 뽑아도 닮아 보입니다.", "가족이나 제 얼굴로도 흉상을 만들 수 있나요?", "네. 정면과 양옆 사진을 보내 주시면 모델링부터 맡아 만듭니다. 이 분류의 공개 모델은 역사 인물이나 조각상이 많으니, 실제 사람은 본인이나 가족의 동의를 받은 사진으로 부탁드립니다."],
  "figure.mini": ["칼과 창이 두껍게 과장된 '게임용' 모델이 실제 비율 모델보다 덜 부러집니다. 받침 지름이 게임 판의 칸에 맞는지도 보세요.", "미니어처를 32mm보다 크게 뽑아도 되나요?", "됩니다. 75mm 안팎으로 키우면 얼굴이 살아 색칠 연습용이나 전시용으로 좋습니다. 게임에 쓸 말이라면 같은 편끼리 크기를 맞춰야 하니 기준 높이를 하나로 정해 주세요."],
  animal: ["네 발이 모두 바닥에 닿는지, 꼬리와 귀가 몸에서 길게 떨어져 있지 않은지 보면 튼튼한 모델을 고를 수 있습니다.", "우리 집 반려동물과 똑같이 만들 수도 있나요?", "공개 모델은 견종이나 묘종의 일반적인 모습입니다. 우리 아이를 닮게 하려면 여러 방향 사진으로 새로 모델링해야 합니다. 털 색까지 원하시면 색이 함께 나오는 풀컬러 출력이 맞습니다."],
  "animal.cat": ["웅크리거나 앉은 자세가 가장 튼튼합니다. 꼬리를 세운 모델은 꼬리 끝이 1.5mm보다 굵은 크기로 고르세요.", "고양이 모델을 화분이나 문 고정 장치로 쓸 수 있나요?", "속이 빈 모델에 모래나 구슬을 넣어 무게를 더하면 문 고정이나 책 받침으로 쓸 수 있습니다. 쓰임을 적어 주시면 벽을 두껍게 하고 바닥에 넣을 구멍을 낼 수 있는지 봐 드립니다."],
  "animal.dog": ["털이 긴 견종은 털 뭉치가 크게 표현된 모델이, 털이 짧은 견종은 근육 선이 매끈한 모델이 닮아 보입니다.", "강아지 이름을 받침에 새길 수 있나요?", "네. 받침에 이름이나 날짜를 넣을 수 있습니다. 글자는 높이 8mm 이상이 또렷합니다. 넣을 글과 위치를 적어 주시면 화면으로 먼저 보여 드리고 뽑습니다."],
  "animal.bird": ["날개를 접은 모델이 펼친 모델보다 튼튼하고, 부리가 아래를 보는 자세는 지지대가 부리에 닿아 자국이 남을 수 있습니다.", "천장에 매다는 새 모빌로 만들 수 있나요?", "됩니다. 실을 걸 고리나 구멍을 등 쪽에 넣으면 됩니다. 매달 것이라면 가볍게 속을 비우고, 수평이 맞도록 고리 위치를 무게 중심 위에 두는 것이 중요합니다."],
  "animal.sea": ["지느러미와 촉수가 바닥이나 바위에 닿아 있는 모델이 덜 부러집니다. 납작한 가오리 · 거북은 FDM으로도 잘 나옵니다.", "물고기가 있는 어항에 넣어도 되나요?", "권하지 않습니다. 레진은 완전히 굳지 않은 성분이 남을 수 있고, 층 사이에 이끼가 끼기 쉽습니다. 어항 밖 장식으로 쓰거나, 어항용으로 만든 제품을 고르시는 것이 안전합니다."],
  "animal.insect": ["다리가 바닥판에 붙어 있는 모델을 고르면 여섯 다리가 모두 살아 있습니다. 더듬이가 따로 나뉜 파일도 좋습니다.", "실제 크기 곤충도 뽑을 수 있나요?", "몸통은 되지만 다리와 더듬이는 실제 크기로 뽑기 어렵습니다. 1mm보다 가는 부분은 뽑는 중이나 배송 중에 끊어집니다. 장수풍뎅이만 한 곤충도 두세 배로 키우는 것을 권합니다."],
  "animal.wild": ["사슴뿔 · 상아 · 기린 목처럼 길게 나온 부분이 약합니다. 뿔이 따로 나뉜 모델이면 뿔만 질긴 재료로 뽑을 수도 있습니다.", "동물 머리만 있는 벽걸이 모델은 얼마나 크게 할 수 있나요?", "한 번에 뽑는 크기는 FDM 장비 기준 가로세로 30cm, 높이 45cm 안쪽입니다. 그보다 크면 뿔 · 귀 · 얼굴을 나눠 뽑아 붙입니다. 벽에 걸 못 구멍과 무게도 함께 정해 드립니다."],
  decor: ["놓을 자리의 가로 · 세로 · 높이를 먼저 재고, 뒤쪽이 벽에 붙는 물건이면 뒷면이 평평한 모델을 고르세요.", "인테리어 소품은 어떤 색이 가능한가요?", "흰색 · 검정 · 회색 같은 기본색은 재료 색 그대로 뽑습니다. 벽지나 가구에 맞는 특정 색이 필요하면 그 색 사진이나 색 번호를 보내 주세요. 재료로 맞출지 도색으로 맞출지 알려 드립니다."],
  "decor.vase": ["입구가 좁고 바닥이 넓은 모양이 잘 넘어지지 않습니다. 겉이 물결이나 다이아 무늬인 모델은 층 결이 덜 보입니다.", "화병에 물을 바로 담아도 되나요?", "출력한 그대로는 층 사이로 조금씩 스밀 수 있습니다. 가장 쉬운 방법은 안에 유리컵이나 시험관을 넣는 것입니다. 안지름을 그 컵에 맞춰 키워 드리니 넣을 컵의 지름과 높이를 알려 주세요."],
  "decor.planter": ["물받이가 함께 있는 모델인지, 화분 안쪽에 플라스틱 포트가 그대로 들어가는지 보면 분갈이가 쉽습니다.", "몇 호 화분에 맞춰 뽑을 수 있나요?", "넣을 포트의 윗지름과 높이를 재서 알려 주시면 안쪽을 그보다 5mm쯤 크게 맞춥니다. 흙을 바로 채울 화분은 벽을 2mm 이상으로 두껍게 하고 바닥에 물 빠짐 구멍을 둡니다."],
  "decor.lamp": ["전구가 갓에 닿지 않는 넓이인지, 전선이 빠질 구멍이 있는지가 가장 중요합니다. 무늬가 뚫린 모델은 벽에 그림자가 생깁니다.", "무드등에는 어떤 전구를 써야 하나요?", "열이 적은 LED만 쓰세요. PLA는 60도 가까이 되면 물러져 백열전구나 할로겐은 갓이 휩니다. 건전지로 켜는 LED 초나 USB LED 받침에 맞춘 모델이 가장 간단합니다."],
  "decor.wall": ["걸이 구멍이 있는지, 양면테이프로 붙일 만큼 뒷면이 넓은지 보세요. 여러 조각을 이어 무늬를 만드는 타일형도 있습니다.", "벽 장식을 1m 넘게 만들 수 있나요?", "한 조각을 30cm 안쪽으로 나눠 뽑으면 이어 붙여 크게 만들 수 있습니다. 붙일 벽의 가로세로를 알려 주시면 몇 조각이 필요한지, 이음매가 어디에 오는지 견적 때 알려 드립니다."],
  "decor.sculpt": ["곡면이 많은 추상 모양은 층 결이 등고선처럼 보일 수 있습니다. 매끈한 면을 원하면 레진이나 표면 연마를 함께 생각하세요.", "돌이나 금속처럼 보이게 할 수 있나요?", "출력한 뒤 돌 느낌이나 금속 색으로 칠하는 후가공을 따로 맡길 수 있습니다. 원하는 느낌의 사진을 보내 주세요. 실제 금속으로 뽑는 방법도 있지만 비용이 크게 올라갑니다."],
  "decor.season": ["나무에 걸 장식은 고리 구멍이 있는지, 매달았을 때 앞면이 보이는지 확인하세요. 눈꽃처럼 얇은 모양은 두께 2mm 이상이 안전합니다.", "행사 날짜에 맞추려면 언제 주문해야 하나요?", "보통 받기까지 8~15일이 걸리니 행사 3주 전에 모델과 수량을 정하는 것이 안전합니다. 연말처럼 몰리는 때는 더 일찍 주세요. 받아야 하는 날을 적어 주시면 맞출 수 있는지 먼저 답해 드립니다."],
  home: ["사진만 보고 고르지 말고 설명에 적힌 치수를 꼭 보세요. 만든 사람이 자기 집 물건에 맞춘 모델이 많습니다.", "우리 집 치수에 맞게 가로만 늘릴 수 있나요?", "단순한 상자나 선반은 한 방향만 늘려도 되지만, 나사 구멍이나 끼우는 자리가 있으면 그 모양까지 늘어납니다. 필요한 치수를 알려 주시면 늘려도 되는 모델인지, 고쳐 그려야 하는지 봐 드립니다."],
  "home.kitchen": ["음식에 닿지 않는 자리에 쓰는 모델을 고르세요. 봉지 집게, 행주 걸이, 양념통 선반, 뚜껑 정리대가 잘 맞습니다.", "식기세척기에 넣어도 되나요?", "넣지 마세요. 세척기 안의 뜨거운 물은 PLA가 물러지는 온도와 비슷해 모양이 휩니다. 미지근한 물에 손으로 씻는 것이 안전하고, 가스레인지나 오븐 가까이에도 두지 않는 것이 좋습니다."],
  "home.bath": ["물이 고이지 않게 바닥에 구멍이나 홈이 있는 모델을 고르면 물때가 덜 낍니다.", "욕실 벽에 어떻게 붙이나요?", "타일에는 방수 양면테이프나 흡착판을 쓰는 모델이 편합니다. 붙는 면이 넓고 평평해야 잘 버팁니다. 샴푸처럼 무거운 것을 올릴 선반이면 올릴 무게를 적어 주세요."],
  "home.desk": ["칸을 이어 붙이는 조립식이면 나중에 늘리기 쉽습니다. 서랍 안에 넣을 거라면 서랍 안쪽 높이부터 재세요.", "책상 정리함에 회사 로고를 넣을 수 있나요?", "네. 앞면에 로고나 부서 이름을 돋을새김으로 넣을 수 있습니다. 로고 파일을 보내 주시면 모델에 얹어 화면으로 먼저 보여 드립니다. 여러 개를 맡기면 개당 금액이 내려갑니다."],
  "home.cable": ["케이블 굵기에 맞는 홈 폭인지가 전부입니다. 충전 케이블은 3~5mm, 멀티탭 전선은 7mm 안팎이 많습니다.", "케이블 집게가 헐겁거나 뻑뻑하면 어떻게 하나요?", "홈이 0.5mm만 달라도 느낌이 바뀝니다. 케이블 지름을 자로 재서 알려 주시면 맞춰 뽑고, 개수가 많다면 1개를 먼저 받아 보고 나머지를 뽑는 순서를 권합니다."],
  "home.hook": ["못 박는 것, 문 위에 거는 것, 붙이는 것 가운데 어느 방식인지 먼저 보세요. 문 걸이는 문 두께가 맞아야 합니다.", "3D프린팅 후크는 무게를 얼마나 버티나요?", "두께와 뽑는 방향에 따라 크게 달라 숫자로 약속하기는 어렵습니다. 층이 벌어지는 방향으로 힘이 걸리면 쉽게 부러지므로 눕혀서 뽑습니다. 가방처럼 무거운 것이면 두께 5mm 이상인 모델을 고르세요."],
  "home.box": ["뚜껑이 돌려 여는지, 끼우는지, 경첩인지에 따라 튼튼함이 다릅니다. 자주 여닫는다면 돌려 여는 뚜껑이 오래갑니다.", "상자를 크게 키우면 뚜껑이 안 맞지 않나요?", "크기를 키우면 틈도 같은 비율로 커져 헐거워지고, 줄이면 뻑뻑해집니다. 그래서 크기를 바꿀 때는 뚜껑 틈을 0.5mm 안팎으로 다시 맞춥니다. 안에 넣을 물건의 크기를 알려 주세요."],
  toy: ["움직이는 부분이 있는 모델이면 '조립 없이 한 번에 출력'인지, 따로 조립하는지 설명에서 확인하세요.", "아이 장난감으로 줘도 안전한가요?", "부러지면 날카로워질 수 있어 아주 어린 아이에게는 권하지 않습니다. 모서리가 둥글고 작은 부품이 없는 모델을 고르세요. 판매용 어린이 제품은 따로 안전 인증(KC)이 필요합니다."],
  "toy.puzzle": ["조각 수와 완성 크기를 함께 보세요. 조각 하나가 2cm보다 작아지면 잡기도 맞추기도 어렵습니다.", "퍼즐에 사진이나 그림을 넣을 수 있나요?", "모양이 입체인 퍼즐은 색을 나눠 뽑을 수 있고, 사진을 그대로 넣으려면 색까지 함께 나오는 풀컬러 출력이 맞습니다. 단체 선물이라면 회사 로고 모양 퍼즐도 모델링해 드립니다."],
  "toy.board": ["게임 상자에 넣는 정리함이라면 상자 안쪽 치수와 카드에 비닐을 씌웠는지까지 맞아야 합니다.", "잃어버린 보드게임 말 하나만 다시 만들 수 있나요?", "네, 1개도 됩니다. 비슷한 공개 모델을 고르거나, 남은 말의 사진과 높이를 보내 주시면 비슷한 모양으로 만들어 드립니다. 상표나 캐릭터가 있는 말을 똑같이 만들어 파는 것은 권리자의 허락이 필요합니다."],
  "toy.fidget": ["딸깍거림을 자석이나 베어링으로 내는 모델은 그 부품을 따로 사야 합니다. 설명에 적힌 규격을 확인하세요.", "피젯이 처음부터 뻑뻑하면 고장인가요?", "움직이는 틈에 남은 얇은 막 때문일 때가 많습니다. 살살 여러 번 움직이면 풀립니다. 억지로 돌리면 축이 부러지니, 풀리지 않으면 사진을 찍어 보내 주세요."],
  "toy.flexi": ["마디 수가 많을수록 부드럽게 움직입니다. 꼬리 끝 마디가 가장 작으니 그 마디가 5mm보다 큰 크기로 고르세요.", "관절 인형을 두 가지 색으로 뽑을 수 있나요?", "마디마다 색이 바뀌는 무지개색 재료나, 부분별로 색을 바꿔 뽑는 방법이 있습니다. 한 덩어리로 나오는 모델이라 나중에 칠하면 마디가 붙을 수 있어 재료 색으로 정하는 편이 낫습니다."],
  "toy.dice": ["숫자 홈 깊이가 0.5mm 이상인 모델이어야 색을 채워 넣기 쉽습니다. 6면체는 한 변 16mm가 흔한 크기입니다.", "3D프린팅 주사위는 고르게 굴러가나요?", "모임이나 장식용으로는 충분하지만, 지지대 자국과 속 채움 때문에 완전히 고르다고 말하기는 어렵습니다. 속을 꽉 채워 뽑고 면을 갈면 치우침이 줄어듭니다."],
  "toy.keychain": ["고리 구멍 둘레가 2mm 이상 두꺼운지 보세요. 키링은 거의 이 자리가 먼저 끊어집니다.", "키링 고리(금속)도 달아 주나요?", "금속 고리와 줄은 달아 드리지 않습니다. 구멍을 뚫어 보내 드리니 시중에서 파는 O링이나 군번줄을 끼우시면 됩니다. 쓰실 고리의 굵기를 알려 주시면 구멍 크기를 맞춥니다."],
  edu: ["수업 인원과 돌려 볼 시간에 맞춰 크기를 정하세요. 모둠마다 하나면 손바닥만 한 크기, 앞에서 보여 줄 거라면 20cm 이상이 좋습니다.", "학교나 기관에서 세금계산서로 주문할 수 있나요?", "네. 견적서를 먼저 보내 드리고, 계좌이체는 입금 뒤 세금계산서를 발행하며 카드 결제도 됩니다. 학년 · 과목 · 쓰는 날짜를 적어 주시면 맞는 크기와 재료를 함께 제안합니다."],
  "edu.anatomy": ["속이 보이게 반으로 갈라진 모델인지, 부위가 분리되는지에 따라 쓰임이 다릅니다. 자석으로 붙는 모델은 자석이 따로 듭니다.", "의료용이나 수술 연습용으로 쓸 수 있나요?", "이 분류의 모델은 설명과 전시를 위한 교육용입니다. 진단이나 수술 계획에는 쓸 수 없습니다. 환자 상담용 모형처럼 보여 주는 용도라면 크기와 색을 정해 만들어 드립니다."],
  "edu.space": ["달 · 화성처럼 겉면이 울퉁불퉁한 모델은 실제 높낮이를 과장한 것이 많습니다. 지름이 클수록 분화구가 잘 보입니다.", "태양계 행성을 실제 비율로 만들 수 있나요?", "크기 비율은 맞출 수 있지만, 지구를 1cm로 하면 목성은 11cm쯤, 태양은 1m가 넘습니다. 그래서 태양은 빼거나 일부만 만들고, 행성 사이 거리는 따로 표시하는 경우가 많습니다."],
  "edu.fossil": ["받침대가 함께 있는지, 뼈가 부위별로 나뉘어 조립하는 모델인지 보세요. 두개골은 통째로 뽑아도 잘 나옵니다.", "진짜 화석처럼 색을 낼 수 있나요?", "상아색이나 모래색 재료로 뽑고 갈색 물감을 홈에 스며들게 닦으면 오래된 느낌이 납니다. 도색까지 맡기시려면 참고할 화석 사진을 함께 보내 주세요. 발굴 체험용으로 석고에 묻을 작은 뼈도 뽑아 드립니다."],
  "edu.gear": ["톱니 크기(모듈)와 축 구멍 지름이 적힌 모델을 고르면 다른 부품과 맞추기 쉽습니다.", "기계에 실제로 끼워 쓰는 기어도 되나요?", "천천히 도는 가벼운 기계라면 나일론이나 PETG로 쓸 수 있습니다. 빠르게 돌거나 열이 나는 곳은 금방 닳습니다. 갈아 끼울 기어라면 톱니 수, 바깥지름, 축 구멍, 두께를 재서 알려 주세요."],
  "edu.math": ["얇은 면만 있는 곡면 모델은 두께가 없는 경우가 있습니다. 설명에 '출력 가능(printable)'이라고 적힌 것을 고르세요.", "수식으로 그린 곡면도 출력할 수 있나요?", "네. 수학 프로그램에서 STL로 내보낸 파일이면 됩니다. 면에 두께가 없으면 뽑히지 않으니 1.5~2mm 두께를 주어야 합니다. 식이나 그림만 있어도 모델링부터 상담해 드립니다."],
  "edu.map": ["원하는 지역이 없으면 비슷한 모델 대신 새로 만드는 편이 낫습니다. 높이 자료가 공개된 곳이 많습니다.", "우리 동네나 특정 산을 지형 모형으로 만들 수 있나요?", "네. 지도에서 원하는 범위를 네모로 표시한 그림을 보내 주시면 높이 자료로 모델을 만듭니다. 가로세로 크기와, 높이를 실제보다 몇 배 키울지(보통 1.5~3배)를 함께 정합니다."],
  arch: ["사진을 스캔한 모델은 뒷면이나 지붕이 비어 있을 수 있습니다. 미리보기를 돌려 뒤쪽까지 확인하세요.", "건축 모형은 어떤 축척을 많이 쓰나요?", "건물 하나는 1/100~1/200, 단지나 거리는 1/500 안팎이 다루기 좋습니다. 20m 건물이 1/100이면 20cm입니다. 실제 높이와 놓을 자리의 크기를 알려 주시면 축척을 제안해 드립니다."],
  "arch.building": ["창문이 뚫린 모델인지, 홈만 파인 모델인지에 따라 느낌이 다릅니다. 불을 넣으려면 창문이 뚫리고 속이 비어야 합니다.", "우리 회사 건물이나 우리 집도 만들 수 있나요?", "네. 도면이 있으면 가장 정확하고, 없으면 여러 방향 사진과 층수로 모델링합니다. 개관 기념품이나 준공 선물처럼 여러 개를 만들 거라면 창틀 같은 작은 부분은 단순하게 줄이는 것이 좋습니다."],
  "arch.castle": ["탑이 따로 나뉜 모델이면 크게 뽑기 쉽고, 부러져도 탑만 바꿀 수 있습니다.", "성 모형을 보드게임 지형으로 쓸 수 있나요?", "됩니다. 28~32mm 말이 문을 지나고 성벽 위에 설 수 있는지가 기준입니다. 문 높이가 4cm쯤 되도록 키우면 맞습니다. 자주 만지는 지형이라면 레진보다 FDM이 튼튼합니다."],
  "arch.temple": ["처마 끝과 탑 꼭대기가 가장 약합니다. 층마다 나뉜 탑은 속을 비워 가볍게 만들 수 있습니다.", "우리나라 탑이나 절도 있나요?", "공개된 모델은 해외 사원이 더 많습니다. 원하는 탑이 없으면 사진과 높이를 보내 주시면 모델링부터 만들 수 있습니다. 문화재를 본뜬 상품을 팔 계획이면 관리 기관의 이용 조건을 먼저 확인하세요."],
  "arch.statue": ["박물관 스캔 모델은 깨진 자국까지 그대로입니다. 팔이나 코가 없는 것이 원래 모습인 경우가 많습니다.", "석고상처럼 하얗게 뽑을 수 있나요?", "네. 흰색 레진으로 뽑으면 석고상과 비슷한 느낌이 납니다. 미술 연습용이면 명암이 잘 보이도록 20cm 이상을 권합니다. 큰 것은 속을 비워 무게와 재료를 줄입니다."],
  "arch.bridge": ["다리는 바닥판이 있는 모델이 휘지 않습니다. 케이블이 많은 현수교는 줄이 너무 가늘어 실로 대신하는 방법도 있습니다.", "등대 모형에 불이 들어오게 할 수 있나요?", "꼭대기 방이 비어 있고 바닥까지 전선 구멍이 있는 모델이면 작은 LED를 넣을 수 있습니다. LED와 건전지 통은 직접 준비하셔야 하고, 크기를 알려 주시면 들어갈 자리를 맞춰 드립니다."],
  vehicle: ["바퀴가 굴러가야 하는지, 전시만 할 것인지 먼저 정하세요. 굴러가는 모델은 금속 축이 따로 필요한 경우가 있습니다.", "타던 차나 회사 차량을 모형으로 만들 수 있나요?", "비슷한 차종의 공개 모델을 고르거나, 앞 · 옆 · 뒤 사진으로 새로 모델링할 수 있습니다. 실제 회사 로고나 차 이름이 들어간 모형을 파는 것은 상표권자의 허락이 필요합니다."],
  "vehicle.car": ["차체와 바퀴, 유리가 나뉜 모델이면 색을 다르게 하기 쉽습니다. 사이드미러는 가장 먼저 부러지는 곳입니다.", "1/24와 1/64는 크기가 얼마나 다른가요?", "길이 4.5m 승용차라면 1/24는 약 19cm, 1/64는 약 7cm입니다. 작은 쪽은 문틈이나 휠 무늬가 뭉개질 수 있어 레진을 권합니다. 가진 미니카와 나란히 둘 거라면 같은 축척으로 맞춰 드립니다."],
  "vehicle.plane": ["프로펠러와 바퀴 다리가 따로 나뉘어 있는지 보세요. 받침대에 꽂는 구멍이 있으면 나는 모습으로 세울 수 있습니다.", "날릴 수 있는 비행기도 되나요?", "이 분류의 모델은 대부분 전시용이라 무거워서 날지 못합니다. 무선 조종용으로 설계된 모델은 벽 두께와 재료가 정해져 있으니 설명을 그대로 보내 주세요. 가능한지 확인해 답해 드립니다."],
  "vehicle.ship": ["물에 잠기는 아래쪽까지 있는 모델인지, 바닥이 평평하게 잘린 모델인지 보세요. 평평한 쪽이 책상에 두기 쉽습니다.", "3D프린팅 배가 물에 뜨나요?", "속이 비고 무게 중심이 낮으면 뜹니다. 다만 층 사이로 물이 스며들 수 있어 겉면 코팅이 필요합니다. 욕조에서 잠깐 띄울 용도인지, 연못에 오래 둘 것인지 적어 주세요."],
  "vehicle.space": ["로켓은 단이 나뉘는 모델이 많습니다. 끼우는 자리가 있으면 분리 장면을 보여 주는 교구로 쓸 수 있습니다.", "로켓 모형을 1m 높이로 만들 수 있나요?", "단마다 나눠 뽑아 쌓으면 됩니다. 한 조각은 높이 45cm 안쪽입니다. 높을수록 아래가 무거워야 넘어지지 않으니 받침 지름을 높이의 4분의 1쯤으로 잡고, 안쪽에 심을 넣는 방법도 있습니다."],
  "vehicle.train": ["객차 수를 늘릴 수 있게 연결 고리가 따로 있는 모델인지 보세요. 레일까지 함께 있는 모델도 있습니다.", "HO와 N 가운데 어느 크기가 뽑기 좋나요?", "HO(1/87)가 낫습니다. 20m 객차가 약 23cm라 창틀과 손잡이가 살아납니다. N(1/160)은 약 12.5cm로 작아 레진으로 뽑아야 합니다. 바퀴와 모터는 시중 철도 모형 부품을 쓰는 모델이 많습니다."],
  "vehicle.tank": ["궤도가 한 덩어리인지, 마디가 하나씩 움직이는지 보세요. 움직이는 궤도는 손이 많이 가지만 실감이 납니다.", "보드게임용과 전시용은 크기가 다른가요?", "게임용은 1/56이나 1/72, 전시용 조립 모형은 1/35를 많이 씁니다. 길이 7m 차체라면 1/72는 약 10cm, 1/35는 20cm입니다. 가진 모형과 섞을 거라면 그 축척을 알려 주세요."],
  wear: ["설명에 '몇 cm 머리 기준'인지 적힌 모델이 맞추기 쉽습니다. 몸에 닿는 안쪽이 매끈한지도 보세요.", "행사 때 하루 종일 써도 괜찮나요?", "무게와 눌리는 자리가 문제입니다. 벽을 얇게 하고 안쪽에 폼을 붙일 자리를 두면 편해집니다. 여름 야외나 차 안에서는 PLA가 휠 수 있어 PETG나 ABS를 권합니다."],
  "wear.mask": ["눈구멍 간격과 코 자리가 얼굴에 맞아야 합니다. 끈 구멍이 관자놀이 높이에 있는 모델이 흘러내리지 않습니다.", "안경을 쓰고도 쓸 수 있는 가면이 있나요?", "얼굴과 가면 사이가 3cm 이상 뜨는 모델이면 됩니다. 안경 폭과 얼굴 폭을 함께 재서 알려 주세요. 얼굴 절반만 가리는 모델은 안경 위에 걸치기 어려워 권하지 않습니다."],
  "wear.helmet": ["뒤통수가 열리거나 앞뒤로 나뉘는 모델이라야 머리가 들어갑니다. 유리(바이저)는 보통 따로 준비합니다.", "오토바이나 자전거 탈 때 써도 되나요?", "안 됩니다. 3D프린팅 헬멧은 충격을 막지 못하는 장식용입니다. 코스프레나 전시에만 쓰세요. 머리둘레를 재고, 안쪽에 붙일 폼 두께까지 더해 크기를 정합니다."],
  "wear.jewelry": ["반지는 띠 두께가 1.5mm 이상이어야 끼다가 부러지지 않습니다. 보석 자리가 있는 모델은 알 크기를 확인하세요.", "진짜 금속 반지로도 만들 수 있나요?", "스테인리스 같은 금속 3D프린팅으로 만들 수 있습니다. 은이나 금 반지는 유어팀이 하지 않으니, 레진 견본으로 모양과 호수를 확인한 뒤 귀금속 공방에 맡기는 방법을 권합니다."],
  "wear.crown": ["뒤가 트인 모양이면 머리둘레가 조금 달라도 맞습니다. 뾰족한 끝이 둥글게 다듬어진 모델이 안전합니다.", "아이 머리에 맞게 줄일 수 있나요?", "네. 머리둘레를 재서 알려 주시면 거기에 맞춥니다. 줄이면 두께도 함께 얇아지므로 벽이 2mm 아래로 내려가지 않게 따로 맞춥니다. 돌잔치나 생일이면 받아야 하는 날도 적어 주세요."],
  "wear.prop": ["긴 소품은 속에 파이프나 나무 봉을 넣을 구멍이 있는 모델이 튼튼합니다. 날은 뭉툭한지 확인하세요.", "검이나 지팡이는 어떻게 배송되나요?", "긴 것은 조각으로 나눠 보내 드리고, 받으신 뒤 끼워 붙이는 방식이 부러질 걱정이 적습니다. 이어 붙일 자리에 핀 구멍을 넣어 두면 곧게 맞습니다. 다 붙여서 받고 싶으면 견적 때 말씀해 주세요."],
  tool: ["나사 구멍 지름과 간격, 책상이나 선반 두께가 설명에 적혀 있는지 확인하세요.", "올릴 물건의 치수를 어떻게 재면 되나요?", "물건의 가장 두꺼운 곳을 재고, 닿는 자리는 0.5mm쯤 여유를 둡니다. 자로 잰 값과 함께 옆모습 사진을 보내 주시면 맞춰 드립니다. 비싼 장비를 올릴 거라면 1개를 먼저 받아 끼워 보세요."],
  "tool.phone": ["충전하면서 쓸 거라면 아래에 케이블 구멍이 있는지, 가로로도 놓을 수 있는지 보세요.", "차 안에 둘 거치대도 되나요?", "여름 차 안은 PLA가 휠 만큼 뜨거워집니다. 차에서 쓸 거라면 PETG나 ABS, ASA로 뽑아야 합니다. 송풍구나 대시보드 모양이 차마다 달라 붙일 자리 사진과 치수를 함께 보내 주세요."],
  "tool.headphone": ["머리띠가 닿는 곳이 둥글고 넓어야 헤드폰 쿠션에 자국이 남지 않습니다. 세우는 것은 바닥이 넓은지 보세요.", "책상 옆에 끼우는 걸이와 세우는 거치대 중 무엇이 나은가요?", "자리가 좁으면 끼우는 걸이가, 책상 두께가 3cm를 넘거나 모서리가 둥글면 세우는 거치대가 낫습니다. 끼우는 쪽은 나사로 조이는 모델이 책상 두께에 맞추기 쉽습니다."],
  "tool.tool": ["타공판에 거는 것, 벽에 나사로 다는 것, 서랍에 넣는 것이 섞여 있습니다. 타공판은 구멍 간격을 먼저 재세요.", "전동 드릴처럼 무거운 공구도 걸 수 있나요?", "공구 무게를 받는 자리가 두껍고 나사로 고정하는 모델이면 됩니다. PETG로 뽑고 채움을 높입니다. 떨어지면 다칠 수 있으니 공구 무게를 알려 주시고, 처음에는 낮은 곳에 달아 확인하세요."],
  "tool.clamp": ["조이는 힘을 금속 볼트가 받는 모델이 오래갑니다. 볼트까지 플라스틱인 모델은 가벼운 고정에만 쓰세요.", "공장에서 쓸 지그도 맡길 수 있나요?", "네. 제품을 받치거나 위치를 잡는 보조 도구를 1개부터 만듭니다. 고정할 제품의 3D 파일이나 치수, 하루에 쓰는 횟수, 기름이나 열이 닿는지를 적어 주시면 재료를 정해 드립니다."],
  "tool.cookie": ["자르는 날이 얇고 손잡이 쪽이 넓은 모델이 반죽이 깔끔하게 떨어집니다. 가는 글자는 반죽에서 뭉개집니다.", "지점토나 비누에 찍는 도장으로 써도 되나요?", "네, 그 용도가 3D프린팅에 잘 맞습니다. 도장은 글자가 뒤집혀 있어야 찍었을 때 바로 보입니다. 홈 깊이는 2mm 안팎, 선 굵기는 1mm 이상이 또렷합니다. 원하는 무늬 그림을 보내 주세요."],
};
// 분류 페이지 → 그 분류를 다룬 블로그 글 (글 → 분류 링크와 서로 잇기)
const MM_POST = { "arch": ["건축 모형 3D프린팅, 축척을 정할 때 확인할 것", "2025-07-10-architecture-scale-model-3d-printing"], "arch.building": ["건축 모형 3D프린팅, 축척을 정할 때 확인할 것", "2025-07-10-architecture-scale-model-3d-printing"], "edu.map": ["지형 모형 3D프린팅, 높낮이를 입체로 만들 때 정할 것", "2025-06-27-terrain-model-3d-printing"], "edu.gear": ["3D프린팅 기구 부품, 브래킷 · 기어를 출력할 때 따질 것", "2025-11-17-3d-printed-mechanical-parts"], "tool.clamp": ["지그와 픽스처 3D프린팅, 현장 보조 도구 만드는 법", "2026-01-28-3d-printed-jigs-and-fixtures"], "tool.tool": ["지그와 픽스처 3D프린팅, 현장 보조 도구 만드는 법", "2026-01-28-3d-printed-jigs-and-fixtures"], "vehicle": ["장난감 · 자동차 모형 · 아이디어 상품 3D프린팅", "2026-12-08-toy-model-idea-prototype-3d-printing"], "vehicle.car": ["장난감 · 자동차 모형 · 아이디어 상품 3D프린팅", "2026-12-08-toy-model-idea-prototype-3d-printing"], "toy": ["장난감 · 자동차 모형 · 아이디어 상품 3D프린팅", "2026-12-08-toy-model-idea-prototype-3d-printing"], "toy.puzzle": ["3D프린팅 교구 제작, 오래 쓰는 교구 만드는 법", "2025-05-05-3d-printed-educational-teaching-aids"], "decor.sculpt": ["트로피 · 기념패 3D프린팅, 맞춤 모양으로 만드는 법", "2026-01-07-custom-trophy-plaque-3d-printing"], "figure.dino": ["공룡 3D프린팅, 공룡 피규어 출력하는 법", "2026-12-20-dinosaur-3d-printing-models"], "edu.fossil": ["공룡 3D프린팅, 화석 모형 출력하는 법", "2026-12-20-dinosaur-3d-printing-models"],
  "decor.planter": ["3D프린팅 화분 · 화병, 물 새지 않게 출력하는 법", "2026-12-20-3d-printed-planter-vase"], "decor.vase": ["3D프린팅 화분 · 화병, 물 새지 않게 출력하는 법", "2026-12-20-3d-printed-planter-vase"],
  "decor.lamp": ["3D프린팅 무드등, 조명 갓 출력하는 법", "2026-12-20-3d-printed-mood-lamp-models"], "tool.phone": ["3D프린팅 휴대폰 거치대, 내 폰에 맞게 출력하는 법", "2026-12-20-3d-printed-phone-stand"],
  wear: ["코스프레 가면 · 헬멧 3D프린팅, 내 머리에 맞게 출력하는 법", "2026-12-20-cosplay-mask-helmet-3d-printing"], "wear.mask": ["코스프레 가면 · 헬멧 3D프린팅, 내 머리에 맞게 출력하는 법", "2026-12-20-cosplay-mask-helmet-3d-printing"],
  "wear.helmet": ["코스프레 가면 · 헬멧 3D프린팅, 내 머리에 맞게 출력하는 법", "2026-12-20-cosplay-mask-helmet-3d-printing"], "wear.crown": ["코스프레 가면 · 헬멧 3D프린팅, 내 머리에 맞게 출력하는 법", "2026-12-20-cosplay-mask-helmet-3d-printing"], "wear.prop": ["코스프레 가면 · 헬멧 3D프린팅, 내 머리에 맞게 출력하는 법", "2026-12-20-cosplay-mask-helmet-3d-printing"],
  "figure.mini": ["보드게임 미니어처 · 디오라마 3D프린팅", "2026-12-20-miniature-diorama-3d-printing"], "toy.board": ["보드게임 미니어처 · 디오라마 3D프린팅", "2026-12-20-miniature-diorama-3d-printing"], "toy.dice": ["보드게임 미니어처 · 디오라마 3D프린팅", "2026-12-20-miniature-diorama-3d-printing"],
  figure: ["피규어 3D프린팅, SLA와 FDM 중 무엇으로 뽑아야 할까", "2025-09-16-figure-3d-printing-sla-vs-fdm"], "figure.fantasy": ["피규어 3D프린팅, SLA와 FDM 중 무엇으로 뽑아야 할까", "2025-09-16-figure-3d-printing-sla-vs-fdm"], "figure.bust": ["피규어 3D프린팅, SLA와 FDM 중 무엇으로 뽑아야 할까", "2025-09-16-figure-3d-printing-sla-vs-fdm"],
  edu: ["3D프린팅 교구 제작, 수업에서 오래 쓰는 교구를 만드는 기준", "2025-05-05-3d-printed-educational-teaching-aids"], "edu.anatomy": ["3D프린팅 교구 제작, 수업에서 오래 쓰는 교구를 만드는 기준", "2025-05-05-3d-printed-educational-teaching-aids"], "edu.space": ["3D프린팅 교구 제작, 수업에서 오래 쓰는 교구를 만드는 기준", "2025-05-05-3d-printed-educational-teaching-aids"], "edu.math": ["3D프린팅 교구 제작, 수업에서 오래 쓰는 교구를 만드는 기준", "2025-05-05-3d-printed-educational-teaching-aids"],
  "toy.keychain": ["3D 키링 만들기, 이름 · 상호를 넣어 키링 만드는 법", "2026-02-05-name-keychain-3d-maker"], decor: ["3D프린팅 화분 · 화병, 물 새지 않게 출력하는 법", "2026-12-20-3d-printed-planter-vase"] };
// 메뉴에서는 짧은 이름, 페이지 제목 · 본문에서는 뜻이 하나로 읽히는 이름('새 3D 모델'이 '새로운 모델'로 읽히던 것, 2026-12-27)
const MM_NAME = { "animal.bird": "조류(새)", "vehicle.ship": "배 모형", "arch.castle": "성 모형", "wear.prop": "코스프레 소품", "home.kitchen": "주방 용품" };
function mmCatInfo(key) { const [a, b] = String(key || "").split("."), m = MM_CATS[a]; if (!m) return null; const s = b ? m.subs[b] : null; if (b && !s) return null;
  return { k: a, sk: b || "", key: s ? a + "." + b : a, ko: s ? s[0] : m.ko, main: m.ko, en: s ? s[1] : (m.tv || m.sf || a), subs: Object.entries(m.subs).map(([sk, sv]) => ({ key: a + "." + sk, ko: sv[0] })) }; }
async function mmItemsFor(req, env, url, key, n) { // 몰과 같은 목록 (10분 캐시를 같이 씀)
  const u = new URL("/api/models", url.origin); if (key) u.searchParams.set("cat", key);
  const r = await modelMall(new Request(u, { headers: req.headers }), env, u).then((x) => x.json()).catch(() => null);
  return r && r.ok ? r.items.slice(0, n) : []; }
const mmCardHtml = (m) => `<li class="mm-card"><a class="mm-open" href="${mmEsc(m.page)}"><img src="${mmEsc(m.img)}" alt="${mmEsc((m.ko || m.name) + " 3D 모델")}" loading="lazy" width="400" height="300" referrerpolicy="no-referrer"><div class="mm-card__b"><span class="mm-card__n">${mmEsc(m.ko || m.name)}</span>${m.ko ? `<span class="mm-card__m">${mmEsc(m.name)}</span>` : ""}<span class="mm-card__m">작가 ${mmEsc(m.by)}</span><span class="${m.src === "mk" ? "mm-lic mm-price" : "mm-lic"}">${mmEsc(m.licKo || "")}</span></div></a></li>`;
async function mmCatPage(req, env, url) {
  if (!url.pathname.endsWith("/")) return Response.redirect(url.origin + url.pathname + "/", 301);
  const seg = url.pathname.split("/").filter(Boolean).slice(2), c = mmCatInfo(seg.join(".")), base = "https://ur-team.com";
  const tpl = await env.ASSETS.fetch(new Request(new URL("/3d-printing/models/", url.origin), { headers: req.headers }));
  if (!c || seg.length > 2) return new Response(tpl.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  const tip = MM_TIP[c.key] || (c.sk ? MM_TIP[c.k] : "") || "", canon = base + mmCatPath(c.key), how = MM_HOW[c.k] || MM_HOW_DEF, svc = MM_SVC[c.key] || MM_SVC[c.k], ko = MM_NAME[c.key] || c.ko, full = c.sk ? `${c.main} › ${c.ko}` : ko;
  const items = await mmItemsFor(req, env, url, c.key, 24).catch(() => []);
  const title = `${ko} 3D 모델 · ${ko} STL 3D프린팅 출력 | 유어팀 3D 모델 몰`;
  const pick = MM_PICK[c.key];
  const desc = `${ko} 3D 모델(STL)을 고르면 유어팀이 원하는 크기 · 색으로 출력해 택배로 보내 드립니다. ${pick ? pick[0] : "출력물 판매가 허락된 공개 모델과 유어팀 작가 모델만 모았습니다."}`;
  const lead = `출력해도 되는 ${ko} 3D 모델만 모았습니다. 고른 뒤 크기를 알려 주시면 견적을 드리고 뽑아 보내 드려요.`;
  const qa = [ // 이름만 바꾼 같은 질문을 늘리지 않는다: 그 분류만의 질문 하나 + 모델이 없을 때
    ...(pick ? [[pick[1], pick[2]]] : [[`${ko} 모델은 어떤 방식으로 출력하나요?`, how[1]]]),
    [`찾는 ${ko} 모델이 없으면요?`, `가진 3D 파일(STL · OBJ · 3MF)을 올려 견적을 받거나, 사진 · 그림을 보내 주시면 모델링부터 상담해 드립니다.`]];
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const crumbs = [["유어팀 3D프린팅", "/3d-printing/"], ["3D 모델 출력 몰", "/3d-printing/models/"], ...(c.sk ? [[c.main, mmCatPath(c.k)]] : []), [ko, mmCatPath(c.key)]];
  const ld = JSON.stringify([{ "@context": "https://schema.org", "@type": "CollectionPage", name: `${ko} 3D 모델 출력`, description: desc, url: canon, inLanguage: "ko",
      isPartOf: { "@type": "WebSite", "@id": base + "/#website", url: base + "/" }, about: { "@type": "Thing", name: ko + " 3D 모델" },
      mainEntity: { "@type": "ItemList", itemListElement: items.slice(0, 12).map((m, i) => ({ "@type": "ListItem", position: i + 1, url: base + m.page, name: m.ko || m.name })) } }, faq,
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: base + u })) }]).replace(/</g, "\\u003c");
  const subs = `<nav class="mm-catsubs" aria-label="${mmEsc(c.main)} 작은 분류"><a href="${mmCatPath(c.k)}"${c.sk ? "" : ' aria-current="page"'}>${mmEsc(c.main)} 전체</a>${c.subs.map((x) => `<a href="${mmCatPath(x.key)}"${x.key === c.key ? ' aria-current="page"' : ""}>${mmEsc(x.ko)}</a>`).join("")}</nav>`;
  const after = `<section class="sec sec--tight"><div class="wrap"><div class="mm-geo"><h2 class="h3">${mmEsc(ko)} 3D 모델 출력, 한눈에</h2>${tip ? `<p class="mm-def">${mmEsc(tip)}</p>` : ""}${pick ? `<p><b>모델 고를 때 볼 것</b> ${mmEsc(pick[0])}</p>` : ""}
<dl class="spec"><div><dt>분류</dt><dd>${mmEsc(full)}</dd></div><div><dt>추천 출력 방식</dt><dd>${mmEsc(how[0])}</dd></div><div><dt>출력하는 곳</dt><dd>유어팀 3D프린팅 (출력 뒤 택배 발송)</dd></div></dl>
${MM_POST[c.key] ? `<p class="mm-links">읽어 보기: <a href="/blog/${MM_POST[c.key][1]}/">${mmEsc(MM_POST[c.key][0])}</a></p>` : ""}<p class="mm-links">더 알아보기: ${svc ? `<a href="${svc[0]}">${svc[1]}</a> · ` : ""}<a href="/3d-printing/">3D프린팅 출력 대행</a> · <a href="/3d-printing/price/">3D프린팅 가격 기준</a> · <a href="/3d-printing/models/">전체 3D 모델</a> · <a href="/3d-printing/creators/">3D 모델 작가 입점</a></p></div>
<section class="mm-faq" aria-labelledby="mm-faq-h"><h2 class="h3" id="mm-faq-h">${mmEsc(ko)} 3D 모델, 자주 묻는 질문</h2>${qa.map(([q, a]) => `<details><summary>${mmEsc(q)}</summary><p>${mmEsc(a)}</p></details>`).join("")}</section><nav class="mm-catsubs" aria-label="다른 분류" style="margin-top:18px"><b style="align-self:center;font-size:14px;margin-right:4px">다른 분류</b>${MM_CATLIST.filter((x) => x.k !== c.k).map((x) => `<a href="${mmCatPath(x.k)}">${mmEsc(x.ko)} 3D 모델</a>`).join("")}</nav></div></section>`;
  const set = (v) => ({ element(el) { el.setAttribute("content", v); } });
  let lead1 = true;
  return new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc)).on('meta[property="og:title"]', set(title)).on('meta[property="og:description"]', set(desc)).on('meta[property="og:url"]', set(canon))
    .on('meta[property="og:image"]', set(items[0] && /^https:/.test(items[0].img) ? items[0].img : base + "/assets/img/p3/adeuk-tx.webp"))
    .on('link[rel="canonical"]', { element(el) { el.setAttribute("href", canon); } }).on('link[rel="alternate"]', { element(el) { el.setAttribute("href", canon); } })
    .on('script[type="application/ld+json"]', { element(el) { el.remove(); } })
    .on("head", { element(el) { el.append(`<script type="application/ld+json">${ld}</script><style>${MM_GEO_CSS}.mm-catsubs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 0}.mm-catsubs a{border:1px solid var(--line-2);border-radius:999px;padding:5px 12px;font-size:14px;color:var(--ink-2);text-decoration:none;background:var(--bg)}.mm-catsubs a[aria-current]{background:var(--ink);color:#fff;border-color:var(--ink)}</style>`, { html: true }); } })
    .on(".mm-hero .eyebrow", { element(el) { el.setInnerContent(`<a href="/3d-printing/models/" style="color:inherit">3D 모델 출력 몰</a>${c.sk ? ` › <a href="${mmCatPath(c.k)}" style="color:inherit">${mmEsc(c.main)}</a>` : ""}`, { html: true }); } })
    .on(".mm-hero h1", { element(el) { el.setInnerContent(`${mmEsc(ko)} 3D 모델 · STL 출력`, { html: true }); } })
    .on(".mm-hero p.lead", { element(el) { if (!lead1) return; lead1 = false; el.setInnerContent(lead); el.after(subs, { html: true }); } })
    .on("[data-mm]", { element(el) { el.setAttribute("data-mm-init", c.key); } })
    .on("[data-mm-grid]", { element(el) { if (items.length) el.setInnerContent(items.filter((m) => m.src !== "mk").map(mmCardHtml).join(""), { html: true }); } })
    .on("[data-mm-cur]", { element(el) { el.setInnerContent(full); } }).on("[data-mm-crumb]", { element(el) { el.setInnerContent(full); } })
    .on("section#mm", { element(el) { el.after(after, { html: true }); } })
    .on('section[aria-labelledby="mm-all-h"]', { element(el) { el.remove(); } }) // 67쪽에 똑같이 붙던 전체 분류 목록(몰 첫 페이지에 있고, 위아래 분류 단추로도 오간다)
    .transform(new Response(tpl.body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" } }));
}
// 모델 페이지 아래 '비슷한 모델' (같은 분류 몰 목록에서 6개)
async function mmRelated(req, env, url, cat, selfId) {
  if (!cat) return ""; const items = (await mmItemsFor(req, env, url, cat.key, 14).catch(() => [])).filter((m) => m.id !== selfId).slice(0, 6); if (!items.length) return "";
  const nm = cat.sub || cat.ko;
  return `<section class="mm-rel" aria-labelledby="mm-rel-h"><div class="mm-rel__h"><h2 class="h3" id="mm-rel-h">비슷한 ${mmEsc(nm)} 3D 모델</h2><a href="${mmCatPath(cat.key)}">${mmEsc(nm)} 모델 더 보기 →</a></div><ul class="mm-grid">${items.map(mmCardHtml).join("")}</ul></section>`; }
const MM_REL_CSS = ".mm-rel{margin:28px 0}.mm-rel__h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:12px}.mm-rel__h .h3{margin:0}.mm-rel__h a{font-size:14px;font-weight:700}.mm-rel .mm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:14px;list-style:none;padding:0;margin:0}.mm-rel .mm-card{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--bg)}.mm-rel .mm-open{display:block;color:inherit;text-decoration:none}.mm-rel img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:var(--bg-2)}.mm-rel .mm-card__b{padding:9px 11px 11px;display:grid;gap:3px}.mm-rel .mm-card__n{font-weight:700;line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.mm-rel .mm-card__m{font-size:12px;color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mm-rel .mm-lic{display:inline-block;font-size:11px;padding:2px 8px;border-radius:999px;background:var(--bg-2);color:var(--ink-2);width:max-content}.mm-rel .mm-price{font-weight:800}@media (max-width:640px){.mm-rel .mm-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}}";
// 손님 검색어 기록: 날마다 한 열쇠 { 말: [찾은 수, 결과 없음 수] } (35일 보관). 사장님 화면 · 인기 검색어에 쓴다
async function mmQLog(env, raw, found) { const kv = store(env), w = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40); if (!kv || w.length < 1 || MM_BLOCK.test(w)) return;
  const key = "mmq:" + new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), d = JSON.parse(await kv.get(key) || "{}"), e = d[w] || [0, 0]; e[0]++; if (!found) e[1]++; d[w] = e;
  const ks = Object.keys(d); if (ks.length > 1500) for (const k of ks.sort((x, y) => d[x][0] - d[y][0]).slice(0, ks.length - 1500)) delete d[k];
  await kv.put(key, JSON.stringify(d), { expirationTtl: 86400 * 35 }); }
async function mmQStats(env, days) { const kv = store(env), all = {}; if (!kv) return all;
  for (let i = 0; i < days; i++) { const d = JSON.parse(await kv.get("mmq:" + new Date(Date.now() + 9 * 3600e3 - i * 86400e3).toISOString().slice(0, 10)) || "{}");
    for (const [w, [n, z]] of Object.entries(d)) { const e = all[w] || (all[w] = [0, 0]); e[0] += n; e[1] += z; } } return all; }
const MM_POP_DEF = ["공룡", "화분", "휴대폰 거치대", "무드등", "피규어", "가면"];
async function mmPopular(env) { const kv = store(env), hide = kv ? new Set(JSON.parse(await kv.get("mm:qhide") || "[]")) : new Set();
  const st = await mmQStats(env, 14), top = Object.entries(st).filter(([w, [n, z]]) => n >= 3 && z * 2 < n && !hide.has(w)).sort((a, b) => b[1][0] - a[1][0]).map(([w]) => (/[가-힣]/.test(w) ? w : mmEn2Ko(w) || w)).filter((w, i, a) => a.indexOf(w) === i).slice(0, 8); // 'planter' 와 '화분'이 나란히 보이지 않게 한글로 모은다
  for (const w of MM_POP_DEF) if (top.length < 6 && !top.includes(w)) top.push(w); return top; }
// 구글에 알릴 만큼 내용이 있는 모델: 한글 이름이 있고, 작가 설명이 주소 · 메일을 빼고 80자 넘는 것. 나머지도 손님은 그대로 보고, 몰에서 이어진 링크로 구글도 갈 수 있다
const mmSolid = (o) => !!o && !!mmEn2Ko(o.name) && String(o.desc || "").replace(/https?:\/\/\S+|\S+@\S+/g, " ").replace(/\s+/g, " ").trim().length >= 80;
async function mmSitemap(env) {
  const kv = store(env); let list = kv ? JSON.parse(await kv.get("mm:idx") || "[]") : [];
  if (kv) { // 줄 = [번호, 처음 본 때, 사진, 확인한 때, 2 = 알림 · 0 = 뺌 (1 = 옛 기준으로 통과, 다시 확인할 때까지 알림), 한글 이름]. 부를 때마다 20개씩 실제로 열어 확인하고, 내용이 충실한 모델(mmSolid)만 구글에 알린다. 30일마다 다시, 잠깐 못 읽은 것은 1시간 뒤 다시
    const now = Date.now(), due = list.filter((x) => (x[4] === 2 && x[3] < MM_RECHECK) || now - (x[3] || 0) > (x[4] == null || x[4] === 1 ? 3600e3 : 30 * 86400e3)).slice(0, 20), got = new Map();
    await Promise.all(due.map(async (x) => { try { const o = await mmOne(env, x[0], 1); got.set(x[0], [o && /^https:\/\//.test(o.img || "") ? o.img : "", mmSolid(o) ? 2 : 0, o ? mmEn2Ko(o.name) : ""]); } catch (e) { got.set(x[0], null); } }));
    if (due.length) { list = JSON.parse(await kv.get("mm:idx") || "[]"); // 확인하는 사이 새로 들어온 줄을 지우지 않게 다시 읽는다
      for (const x of list) if (got.has(x[0])) { const g = got.get(x[0]); x[2] = (g && g[0]) || x[2] || ""; x[3] = now; if (g) { x[4] = g[1]; x[5] = g[2]; } }
      await kv.put("mm:idx", JSON.stringify(list)).catch(() => {}); } }
  const koSeen = new Set(); list = list.filter((x) => x[4] === 1 || (x[4] === 2 && !koSeen.has(x[5]) && koSeen.add(x[5]))); // 한글 이름이 같은 모델(드래곤 · 조명 …)은 제목이 같아 서로 밀어내므로 먼저 본 하나만
  if (kv) for (const x of await mkList(kv, (x) => x.s === "on").catch(() => [])) list.unshift(["mk-" + x.id, x.t || Date.now(), x.i ? "https://ur-team.com/api/mk/img/" + x.i : ""]);
  const xe = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const cats = MM_CATLIST.flatMap((c) => [c.k, ...c.subs.map((s) => s.k)]).map((k) => `<url><loc>https://ur-team.com${mmCatPath(k)}</loc><changefreq>daily</changefreq></url>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` + cats + "\n" +
    list.map(([id, t, img]) => `<url><loc>https://ur-team.com/3d-printing/model/${id}/</loc><lastmod>${new Date(t).toISOString().slice(0, 10)}</lastmod>${img ? `<image:image><image:loc>${xe(img)}</image:loc></image:image>` : ""}</url>`).join("\n") + `\n</urlset>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

// ══════════════════════════════════════════════════════════════════════════════
// [mk] 3D 모델 작가 입점 · 파일 판매 (/3d-printing/creators/) — 2026-12-19 사장님 결정
//   작가가 자기 모델 파일을 올려 팔고, 유어팀은 판매 금액의 10%(KV mk:cfg.fee)를 수수료로 받는다. 정산은 한 달에 한 번 계좌이체(사람이 이체 → 관리자 '지급 완료').
//   작가 계정 = 3D 도구 로그인과 같은 acct:<id> (+ a.mk 정보, 계좌번호는 잠가서 저장). 모델은 사장님 확인(승인) 뒤에만 몰에 보인다.
//   손님은 로그인 없이 카드 결제(주문번호 mk-) → 내려받기 주소(30일 · 10번). 내려받기 전까지만 환불(전자상거래법: 디지털 콘텐츠는 내려받으면 청약철회 제한 — 화면에 미리 알림).
//   손님에게 '유어팀에서 출력하기'를 늘 함께 보여 준다(파일은 유어팀에 이미 있어 다시 올리지 않아도 됨).
// ══════════════════════════════════════════════════════════════════════════════
const MK = { PAGE: "/3d-printing/creators/", PREFIX: "mk-", MIN: 1000, MAX: 1000000, FILES: 5, IMGS: 4, DL_N: 10, DL_D: 30 };
const MK_LIC = { personal: "개인 소장 · 출력용 (출력물 판매 불가)", commercial: "출력물 판매 가능" };
async function mkCfg(env) { const kv = store(env); const c = kv ? await kv.get("mk:cfg", "json").catch(() => null) : null; return { fee: 10, wh: 3.3, on: true, ...(c || {}) }; }
const mkMonth = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 7);
async function mkGet(kv, id) { return /^[a-z0-9]{6,16}$/.test(id || "") ? await kv.get("mkm:" + id, "json").catch(() => null) : null; }
async function mkPutModel(kv, m) { await kv.put("mkm:" + m.id, JSON.stringify(m), { metadata: { s: m.status, o: m.owner, n: m.name.slice(0, 60), p: m.price, c: m.cat || "", i: m.imgs[0] || "", b: (m.by || "").slice(0, 30), t: m.at } }); }
async function mkList(kv, f = () => true) { // 모델 수는 많지 않다(수천 개까지 metadata 만으로)
  const out = []; let cursor; do { const pg = await kv.list({ prefix: "mkm:", cursor }); for (const k of pg.keys) { const x = { id: k.name.slice(4), ...(k.metadata || {}) }; if (f(x)) out.push(x); } cursor = pg.list_complete ? null : pg.cursor; } while (cursor);
  return out.sort((a, b) => (b.t || 0) - (a.t || 0));
}
const mkCard = (x) => ({ id: "mk-" + x.id, src: "mk", uid: x.id, name: x.n, ko: "", img: x.i ? "/api/mk/img/" + x.i : "", by: x.b, price: x.p, page: "/3d-printing/model/mk-" + x.id + "/", lic: "mk", licKo: "작가 판매 " + won0(x.p) + "원" });
async function mkForMall(env, q, cat) { // 모델 몰(/api/models) 맨 앞에 붙는 판매 중 작가 모델
  const kv = store(env); if (!kv) return [];
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean), main = String(cat || "").split(".")[0];
  return (await mkList(kv, (x) => x.s === "on")).filter((x) => (!cat || x.c === cat || x.c === main || String(x.c).startsWith(main + ".")) && words.every((w) => String(x.n).toLowerCase().includes(w))).slice(0, 24).map(mkCard);
}
// 작가에게 문자 (판매 · 승인 · 거절 · 지급 · 환불). 번호가 없거나 문자 열쇠가 없으면 조용히 넘어간다
async function mkTell(env, owner, msg) { try { const a = typeof owner === "object" ? owner : await tgLoad(env, String(owner || "")); if (!a || !a.mk || !a.mk.phone) return false;
  return await smsSend(env, [a.mk.phone], `[유어팀 작가] ${msg}\n내 정산 · 모델: https://ur-team.com/3d-printing/creators/`, "유어팀 작가 알림"); } catch { return false; } }
// 작가 계정 목록 (입점 신청한 사람 + 모델을 올린 사람)
async function mkOwners(kv) { const ids = new Set((await mkList(kv)).map((x) => x.o)); let cursor;
  do { const pg = await kv.list({ prefix: "mkc:", cursor }); for (const k of pg.keys) ids.add(k.name.slice(4)); cursor = pg.list_complete ? null : pg.cursor; } while (cursor); return [...ids]; }
// 매달 정산 알림 (매일 정기 작업): 지난달 보낼 돈이 있는데 '지급 완료'가 안 된 작가를 모아 1일 · 10일에 사장님께 한 번씩
async function mkPayRemind(env, now) { const kv = store(env); if (!kv) return "kv";
  const k = new Date(now + 9 * 3600e3), day = k.getUTCDate(); k.setUTCDate(1); k.setUTCMonth(k.getUTCMonth() - 1); const mo = k.toISOString().slice(0, 7);
  const tag = day >= 10 ? "b" : "a", key = `mk:rem:${mo}:${tag}`; if (await kv.get(key)) return "done";
  const cfg = await mkCfg(env), due = []; for (const id of await mkOwners(kv)) { const a = await tgLoad(env, id); if (!a || !a.mk) continue;
    const s = await mkSales(kv, mo, id); if (!mkHas(s) || await kv.get(`mkp:${mo}:${id}`)) continue; const st = mkSettle(s, cfg, a.mk.biz); if (st.pay > 0) due.push([a.mk.name, st.pay]); }
  await kv.put(key, "1", { expirationTtl: 86400 * 60 }); if (!due.length) return "none";
  await ownerLater(env, `작가 정산 ${tag === "b" ? "(아직 안 보냄) " : ""}${mo} · ${due.length}명 · 합계 ${won0(due.reduce((t, x) => t + x[1], 0))}원 — ${due.slice(0, 5).map((x) => x[0] + " " + won0(x[1]) + "원").join(", ")}${due.length > 5 ? " 외" : ""}. 관리자 '작가 입점 · 모델 파일 판매'에서 보내고 '지급 완료'를 눌러 주세요.`, "mk").catch(() => {});
  return due.length; }
async function mkSales(kv, month, owner) { return (await kv.get(`mks:${month}:${owner}`, "json").catch(() => null)) || { gross: 0, n: 0, list: [] }; }
// 정산: 판매액(환불 뺀 뒤) − 수수료 − 지난달 지급 뒤 환불분(adj, 작가 몫) − 원천징수. 지급 뒤 환불은 그다음 정산에서 뺀다
function mkSettle(s, cfg, biz) { const fee = Math.round(s.gross * cfg.fee / 100), net = s.gross - fee, adj = s.adj || 0, base = net - adj, wh = biz ? 0 : Math.floor(Math.max(0, base) * cfg.wh / 100 / 10) * 10;
  return { gross: s.gross, n: s.n, fee, net, ref: s.ref || 0, refN: s.refN || 0, adj, wh, pay: base - wh }; }
const mkHas = (s) => s.n || s.ref || s.adj;
// 환불: 토스 결제 취소 → 주문 막기 → 그 달 판매에서 빼기(이미 지급한 달이면 아직 지급 안 한 다음 정산에서 작가 몫을 뺀다)
async function mkRefund(env, kv, cfg, o, why) {
  const r = await tgToss(shopTossEnv(env, o), `/v1/payments/${encodeURIComponent(o.pk)}/cancel`, { cancelReason: String(why || "작가 모델 파일 환불").slice(0, 200) }, "mkref-" + o.oid);
  if (!r.ok && r.code !== "ALREADY_CANCELED_PAYMENT") return { ok: false, message: tgWhy(r) };
  const now = Date.now(); o.refunded = now; o.refWhy = String(why || "").slice(0, 200); await kv.put("mko:" + o.oid, JSON.stringify(o));
  const s = await mkSales(kv, o.month, o.owner), e = s.list.find((x) => x.o === o.oid); if (e) e.r = now;
  const paid = await kv.get(`mkp:${o.month}:${o.owner}`);
  if (!paid) { s.gross -= o.amount; s.n = Math.max(0, s.n - 1); s.ref = (s.ref || 0) + o.amount; s.refN = (s.refN || 0) + 1; await kv.put(`mks:${o.month}:${o.owner}`, JSON.stringify(s)); return { ok: true, later: "" }; }
  let t = mkMonth(now); for (let i = 0; i < 24 && (t <= o.month || await kv.get(`mkp:${t}:${o.owner}`)); i++) { const [y, m] = t.split("-").map(Number); t = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; }
  if (e) e.adjTo = t; await kv.put(`mks:${o.month}:${o.owner}`, JSON.stringify(s));
  const st = await mkSales(kv, t, o.owner), cut = o.amount - Math.round(o.amount * cfg.fee / 100);
  st.adj = (st.adj || 0) + cut; (st.adjL = st.adjL || []).push({ o: o.oid, from: o.month, a: o.amount, cut, t: now }); await kv.put(`mks:${t}:${o.owner}`, JSON.stringify(st));
  return { ok: true, later: t };
}
async function mkGate(req, env, url) {
  const p = url.pathname, kv = store(env), cfg = await mkCfg(env), tcfg = tgCfg(env), now = Date.now(), post = req.method === "POST";
  if (!kv) return J({ error: "off", message: "준비 중입니다." });
  // ── 손님: 사진 · 결제 · 내려받기 (로그인 없음)
  if (p.startsWith("/api/mk/img/")) { const k = p.slice(12); if (!/^[a-z0-9]{6,16}-\d$/.test(k)) return new Response("", { status: 404 });
    const r = await vfGet(env, kv, "mki:" + k); if (!r) return new Response("", { status: 404 });
    return new Response(r.body, { headers: { "content-type": (r.metadata && r.metadata.type) || "image/jpeg", "cache-control": "public, max-age=86400" } }); }
  if (p === "/api/mk/buy") {
    if (!post || !tgSameOrigin(req, url)) return J({ error: "method" });
    if (!env.TOSS_CLIENT_KEY || !env.TOSS_SECRET_KEY) return J({ ok: false, message: "결제 준비 중입니다." });
    const b = await req.json().catch(() => ({})), m = await mkGet(kv, String(b.id || "").replace(/^mk-/, ""));
    if (!m || m.status !== "on") return J({ ok: false, message: "지금은 살 수 없는 모델입니다." });
    const name = String(b.name || "").trim().slice(0, 40), phone = String(b.phone || "").replace(/\D/g, "").slice(0, 11), email = String(b.email || "").trim().slice(0, 80);
    if (!name || !/^01\d{8,9}$/.test(phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return J({ ok: false, message: "이름 · 휴대폰 · 이메일을 정확히 적어 주세요." });
    if (b.agree !== true) return J({ ok: false, message: "디지털 파일 청약철회 안내에 동의해 주세요." });
    const oid = MK.PREFIX + m.id + "-" + Date.now().toString(36) + tgRand(3);
    await kv.put("mko:" + oid, JSON.stringify({ oid, mid: m.id, owner: m.owner, name, phone, email, amount: m.price, item: m.name, at: now, paid: 0 }), { expirationTtl: 2 * 86400 });
    return J({ ok: true, clientKey: String(env.TOSS_CLIENT_KEY).trim(), ...tossW(env), orderId: oid, amount: m.price, orderName: ("3D 모델 파일 " + m.name).slice(0, 90), customerName: name, customerEmail: email,
      successUrl: url.origin + "/api/mk/paid", failUrl: url.origin + "/3d-printing/model/mk-" + m.id + "/?msg=fail" });
  }
  if (p === "/api/mk/paid") {
    const pk = url.searchParams.get("paymentKey") || "", raw = url.searchParams.get("orderId") || "", { w, oid } = oidW(raw), amt = Number(url.searchParams.get("amount"));
    const o = oid.startsWith(MK.PREFIX) ? await kv.get("mko:" + oid, "json") : null;
    if (!o) return tgGo(MK.PAGE + "?msg=mismatch");
    const back = (q) => tgGo(`/3d-printing/model/mk-${o.mid}/?${q}`);
    if (o.paid) return back("o=" + oid + "." + o.tok);
    if (!pk || o.amount !== amt) return back("msg=mismatch");
    const r = await tgToss(shopTossEnv(env, { w }), "/v1/payments/confirm", { paymentKey: pk, orderId: raw, amount: amt }, raw);
    if (!r.ok) return back("msg=" + (r.unknown ? "unknown" : "payfail"));
    if (r.data.status && r.data.status !== "DONE") { await ownerAlert(env, `💳 작가 모델 파일 ${won0(amt)}원, 아직 입금 전이에요 (${raw}). 토스 상점관리자에서 확인해 주세요`, "mk").catch(() => {}); return back("msg=unknown"); }
    if (w) o.w = 1; o.paid = now; o.pk = pk; o.tok = tgRand(10); o.dl = 0; o.month = mkMonth(now); o.receipt = String((r.data.receipt && r.data.receipt.url) || "");
    await kv.put("mko:" + oid, JSON.stringify(o)); // 결제된 주문은 지우지 않는다(정산 · 환불 근거)
    const s = await mkSales(kv, o.month, o.owner); s.gross += amt; s.n++; s.list.push({ o: oid, m: o.mid, a: amt, t: now }); await kv.put(`mks:${o.month}:${o.owner}`, JSON.stringify(s));
    const m = await mkGet(kv, o.mid); if (m) { m.sold = (m.sold || 0) + 1; await mkPutModel(kv, m); }
    await ownerAlert(env, `💳 작가 모델 파일 판매 ${won0(amt)}원 · ${o.item} (작가 ${m ? m.by : ""}) · 손님 ${o.name}`, "mk").catch(() => {});
    await mkTell(env, o.owner, `'${o.item}' 파일이 ${won0(amt)}원에 팔렸어요. 수수료를 뺀 금액은 다음 달 정산 때 보내 드립니다.`);
    return back("o=" + oid + "." + o.tok);
  }
  if (p.startsWith("/api/mk/order/")) { // 산 손님이 보는 주문 (내려받기 목록 · 출력 맡기기)
    const [oid, tok] = p.slice(14).split("."); const o = await kv.get("mko:" + oid, "json");
    if (!o || !o.paid || o.tok !== tok) return J({ ok: false });
    if (o.refunded) return J({ ok: false, refunded: true, item: o.item });
    const m = await mkGet(kv, o.mid);
    return J({ ok: true, item: o.item, amount: o.amount, left: Math.max(0, MK.DL_N - (o.dl || 0)), until: o.paid + MK.DL_D * 86400e3, receipt: o.receipt, files: m ? m.files.map((f, i) => ({ n: i, name: f.name, size: f.size })) : [] });
  }
  if (p.startsWith("/api/mk/dl/")) {
    const [oid, tok, n] = p.slice(11).split("/"); const o = await kv.get("mko:" + oid, "json");
    if (!o || !o.paid || o.tok !== tok) return new Response("주문을 찾지 못했습니다.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    if (o.refunded) return new Response("환불된 주문이라 내려받을 수 없습니다.", { status: 410, headers: { "content-type": "text/plain; charset=utf-8" } });
    if ((o.dl || 0) >= MK.DL_N || now > o.paid + MK.DL_D * 86400e3) return new Response("내려받기 횟수(10번) 또는 기간(30일)이 지났습니다. 유어팀에 문의해 주세요.", { status: 410, headers: { "content-type": "text/plain; charset=utf-8" } });
    const m = await mkGet(kv, o.mid), f = m && m.files[+n || 0]; if (!f) return new Response("", { status: 404 });
    const r = await vfGet(env, kv, f.k); if (!r) return new Response("", { status: 404 });
    o.dl = (o.dl || 0) + 1; o.dlAt = o.dlAt || now; await kv.put("mko:" + oid, JSON.stringify(o));
    return new Response(r.body, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "cache-control": "no-store" } });
  }
  if (p === "/api/mk/print") { // 산 손님 → 유어팀 출력 견적 (파일은 이미 있으니 문의에 주문 번호만)
    if (!post || !tgSameOrigin(req, url)) return J({ error: "method" });
    const b = await req.json().catch(() => ({})), [oid, tok] = String(b.o || "").split("."), o = await kv.get("mko:" + oid, "json");
    if (!o || !o.paid || o.tok !== tok) return J({ ok: false, message: "주문을 찾지 못했습니다." });
    if (o.refunded) return J({ ok: false, message: "환불된 주문이라 출력 의뢰를 받을 수 없습니다. 새로 문의해 주세요." });
    const lead = { status: "new", at: now, notes: "", name: o.name, phone: o.phone, email: o.email, funnel: "mk-print", page: "/3d-printing/model/mk-" + o.mid + "/",
      message: `[작가 모델 출력 의뢰] ${o.item} (파일 판매 주문 ${oid}, 파일은 관리자 '작가 모델'에서 받기)\n크기 · 소재 · 수량: ${String(b.msg || "").slice(0, 800)}` };
    lead.no = await leadNo(kv, now); const id = new Date(now + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "") + "-" + rid(6);
    await kv.put("lead:" + id, JSON.stringify(lead), { expirationTtl: LEAD_TTL });
    await ownerAlert(env, `💬 작가 모델 출력 의뢰 · ${o.item} · ${o.name} ${o.phone}`, "inbox/" + id).catch(() => {});
    return J({ ok: true, no: lead.no });
  }
  // ── 작가 (로그인)
  const a = tcfg.kv ? await tgLoad(env, await tgSession(req, env)) : null;
  if (post && !tgSameOrigin(req, url)) return J({ error: "origin" });
  if (p === "/api/mk/me") {
    const out = { fee: cfg.fee, wh: cfg.wh, lic: MK_LIC, cats: MM_CATLIST, login: { google: tcfg.google, kakao: tcfg.kakao }, user: a ? { name: a.name || "", email: a.email || "" } : null };
    if (!a || !a.mk) return J(out);
    const mine = await mkList(kv, (x) => x.o === a.id), months = [];
    for (let k = 0; k < 6; k++) { const d = new Date(now + 9 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); const mo = d.toISOString().slice(0, 7);
      const s = await mkSales(kv, mo, a.id); if (!mkHas(s) && k) continue; const pd = await kv.get(`mkp:${mo}:${a.id}`, "json"); months.push({ month: mo, ...mkSettle(s, cfg, a.mk.biz), paid: pd ? pd.at : 0 }); }
    return J({ ...out, mk: { ...a.mk, acct: a.mk.acct ? "••••" + a.mk.acct4 : "" }, models: await Promise.all(mine.slice(0, 100).map(async (x) => { const f = await mkGet(kv, x.id) || {}; return { id: x.id, name: x.n, price: x.p, status: x.s, img: x.i ? "/api/mk/img/" + x.i : "", desc: f.desc || "", cat: f.cat || "", lic: f.lic || "personal", rej: f.rej || "" }; })), months });
  }
  if (!a) return J({ error: "login", message: "먼저 로그인해 주세요." });
  if (p === "/api/mk/apply") {
    if (!post) return J({ error: "method" });
    const b = await req.json().catch(() => ({})), S = (k, n) => String(b[k] || "").trim().slice(0, n);
    const v = { name: S("name", 30), real: S("real", 30), phone: String(b.phone || "").replace(/\D/g, "").slice(0, 11), email: S("email", 80), biz: S("biz", 12).replace(/[^0-9]/g, ""), bank: S("bank", 20), holder: S("holder", 30) };
    if (v.name.length < 2 || !v.real) return J({ error: "name", message: "활동 이름과 실명(또는 상호)을 적어 주세요." });
    if (!/^01\d{8,9}$/.test(v.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return J({ error: "contact", message: "휴대폰 번호와 이메일을 정확히 적어 주세요." });
    const acct = String(b.acct || "").replace(/[^0-9]/g, "");
    if (!a.mk && (!v.bank || !v.holder || acct.length < 8)) return J({ error: "bank", message: "정산받을 은행 · 예금주 · 계좌번호를 적어 주세요." });
    if (!a.mk && b.agree !== true) return J({ error: "agree", message: "작가 입점 약관에 동의해 주세요." });
    const first = !a.mk;
    a.mk = { ...(a.mk || {}), ...v, status: (a.mk && a.mk.status) || "ok", at: (a.mk && a.mk.at) || now, upd: now };
    if (acct.length >= 8) { a.mk.acct = await tgSeal(env, acct); a.mk.acct4 = acct.slice(-4); }
    await tgSave(env, a); await kv.put("mkc:" + a.id, "", { metadata: { n: v.name } });
    if (first) await ownerLater(env, `3D 모델 작가 입점 · ${v.name} (${v.real}) — 모델을 올리면 관리자 '작가 모델'에서 확인 · 승인해 주세요`, "mk").catch(() => {});
    return J({ ok: true });
  }
  if (!a.mk) return J({ error: "apply", message: "먼저 작가 정보를 적어 주세요." });
  if (a.mk.status === "off") return J({ error: "off", message: "판매가 멈춘 계정입니다. 유어팀에 문의해 주세요." });
  if (p === "/api/mk/model") { // 새로 올리기 · 고치기 (multipart). 고치면 다시 확인 대기
    if (!post) return J({ error: "method" });
    const f = await req.formData().catch(() => null); if (!f) return J({ error: "form", message: "입력을 읽지 못했어요." });
    const S = (k, n) => String(f.get(k) || "").trim().slice(0, n), old = f.get("id") ? await mkGet(kv, S("id", 16)) : null;
    if (old && old.owner !== a.id) return J({ error: "perm" });
    const price = Math.round(+S("price", 9) / 100) * 100, cat = mmCat(S("cat", 30)) ? S("cat", 30) : "", lic = MK_LIC[S("lic", 12)] ? S("lic", 12) : "personal";
    const m = old || { id: tgRand(4).toLowerCase().replace(/[^a-z0-9]/g, "") + Date.now().toString(36).slice(-6), owner: a.id, at: now, files: [], imgs: [], sold: 0 };
    Object.assign(m, { name: S("name", 80), desc: S("desc", 3000) || (old && old.desc) || "", cat: cat || (old && old.cat) || "", price, lic, by: a.mk.name, status: "pending", upd: now, rej: "" });
    if (m.name.length < 2) return J({ error: "name", message: "모델 이름을 적어 주세요." });
    if (!(price >= MK.MIN && price <= MK.MAX)) return J({ error: "price", message: `판매 가격은 ${won0(MK.MIN)}원 ~ ${won0(MK.MAX)}원 사이로 적어 주세요.` });
    if (!old && f.get("own") !== "1") return J({ error: "own", message: "직접 만들었거나 판매할 권리가 있는 모델인지 확인해 주세요." });
    const files = f.getAll("file").filter((x) => x instanceof Blob && x.size > 0), imgs = f.getAll("img").filter((x) => x instanceof Blob && x.size > 0);
    if (files.length) { if (files.length > MK.FILES) return J({ error: "files", message: `파일은 ${MK.FILES}개까지 올릴 수 있어요.` });
      for (const x of files) { if (x.size > vfMax(env)) return J({ error: "big", message: `파일 하나가 ${Math.round(vfMax(env) / 1048576)}MB 를 넘어요.` });
        if (!/\.(stl|3mf|obj|step|stp|zip|ply|amf)$/i.test(x.name || "")) return J({ error: "type", message: "STL · 3MF · OBJ · STEP · PLY · ZIP 파일만 올릴 수 있어요." }); }
      for (const old1 of m.files) await vfDel(env, kv, old1.k).catch(() => {});
      m.files = []; for (const [i, x] of files.entries()) { const k = `mkf:${m.id}-${i}`; await vfPut(env, kv, k, await x.arrayBuffer(), { name: String(x.name).slice(0, 120) }); m.files.push({ k, name: String(x.name).slice(0, 120), size: x.size }); } }
    if (!m.files.length) return J({ error: "files", message: "판매할 모델 파일을 올려 주세요." });
    if (imgs.length) { for (const x of imgs.slice(0, MK.IMGS)) if (!/^image\/(jpeg|png|webp)$/.test(x.type) || x.size > 3 * 1048576) return J({ error: "img", message: "사진은 JPG · PNG · WEBP, 3MB 까지예요." });
      m.imgs = []; for (const [i, x] of imgs.slice(0, MK.IMGS).entries()) { const k = `${m.id}-${i}`; await vfPut(env, kv, "mki:" + k, await x.arrayBuffer(), { type: x.type }); m.imgs.push(k); } }
    if (!m.imgs.length) return J({ error: "img", message: "모델 사진을 한 장 이상 올려 주세요(출력물 · 렌더 사진)." });
    await mkPutModel(kv, m);
    await ownerLater(env, `작가 모델 ${old ? "수정" : "새로 올림"} · ${m.name} · ${won0(price)}원 · 작가 ${a.mk.name} — 관리자 '작가 모델'에서 확인 · 승인`, "mk").catch(() => {});
    return J({ ok: true, id: m.id });
  }
  if (p === "/api/mk/model/off") { // 작가가 판매 멈추기 · 다시 확인 받기
    const b = await req.json().catch(() => ({})), m = await mkGet(kv, String(b.id || "")); if (!m || m.owner !== a.id) return J({ error: "perm" });
    m.status = b.on ? "pending" : "off"; await mkPutModel(kv, m); return J({ ok: true });
  }
  return J({ error: "path" });
}
// 관리자 (사장님만): 확인 대기 · 승인 · 거절 · 멈춤, 작가 목록, 달별 정산(계좌번호는 여기서만 풀어 보여 줌) · 지급 완료, 확인용 파일 받기
async function mkAdmin(req, env, url) {
  const kv = store(env), cfg = await mkCfg(env), now = Date.now(); if (!kv) return J({ error: "kv" });
  if (url.pathname === "/api/admin/mk-file") { const m = await mkGet(kv, url.searchParams.get("id")), f = m && m.files[+url.searchParams.get("n") || 0]; if (!f) return new Response("", { status: 404 });
    const r = await vfGet(env, kv, f.k); return r ? new Response(r.body, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` } }) : new Response("", { status: 404 }); }
  if (req.method === "PUT") {
    const b = await req.json().catch(() => ({}));
    if (b.op === "cfg") { const c = { fee: Math.min(50, Math.max(0, +b.fee || 10)), wh: Math.min(20, Math.max(0, +b.wh || 0)) }; await kv.put("mk:cfg", JSON.stringify(c)); return J({ ok: true }); }
    if (b.op === "paid") { if (!/^\d{4}-\d{2}$/.test(b.month || "") || !b.owner) return J({ error: "bad" }); await kv.put(`mkp:${b.month}:${b.owner}`, JSON.stringify({ at: now, pay: +b.pay || 0 }));
      if (+b.pay > 0) await mkTell(env, b.owner, `${b.month} 정산 ${won0(+b.pay)}원을 등록하신 계좌로 보냈어요.`); return J({ ok: true }); }
    if (b.op === "creator") { const a = await tgLoad(env, String(b.owner || "")); if (!a || !a.mk) return J({ error: "bad" }); a.mk.status = b.on ? "ok" : "off"; await tgSave(env, a); return J({ ok: true }); }
    if (b.op === "refund") { const o = await kv.get("mko:" + String(b.oid || ""), "json");
      if (!o || !o.paid) return J({ ok: false, message: "주문을 찾지 못했습니다." }); if (o.refunded) return J({ ok: false, message: "이미 환불한 주문입니다." });
      if ((o.dl || 0) > 0 && b.force !== true) return J({ ok: false, warn: "dl", dl: o.dl, message: `손님이 이미 ${o.dl}번 내려받은 주문입니다.` });
      const r = await mkRefund(env, kv, cfg, o, b.why);
      if (r.ok) await mkTell(env, o.owner, `'${o.item}' 주문(${won0(o.amount)}원)이 손님 요청으로 환불됐어요. ${r.later ? r.later + " 정산에서 그만큼 뺍니다." : "이번 달 판매액에서 뺐어요."}`); return J(r); }
    const m = await mkGet(kv, String(b.id || "")); if (!m) return J({ error: "bad" });
    if (b.op === "approve") { m.status = "on"; m.okAt = now; m.rej = ""; } else if (b.op === "reject") { m.status = "rejected"; m.rej = String(b.why || "").slice(0, 300); } else if (b.op === "off") m.status = "off"; else return J({ error: "op" });
    await mkPutModel(kv, m);
    if (b.op === "approve") await mkTell(env, m.o || m.owner, `'${m.name}' 모델이 승인되어 판매를 시작했어요.`);
    else if (b.op === "reject") await mkTell(env, m.o || m.owner, `'${m.name}' 모델이 판매 승인되지 않았어요.${m.rej ? " 이유: " + m.rej.slice(0, 80) : ""} 고쳐서 다시 올릴 수 있어요.`);
    return J({ ok: true });
  }
  const models = await mkList(kv), owners = [...new Set(models.map((x) => x.o))];
  const ck = []; let cursor; do { const pg = await kv.list({ prefix: "mkc:", cursor }); for (const k of pg.keys) ck.push(k.name.slice(4)); cursor = pg.list_complete ? null : pg.cursor; } while (cursor);
  const creators = [], orders = [];
  for (const id of new Set([...ck, ...owners])) { const a = await tgLoad(env, id); if (!a || !a.mk) continue;
    const months = []; for (let k = 0; k < 3; k++) { const d = new Date(now + 9 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); const mo = d.toISOString().slice(0, 7);
      const s = await mkSales(kv, mo, id); if (!mkHas(s)) continue; for (const e of s.list) orders.push({ oid: e.o, mid: e.m, a: e.a, t: e.t, r: e.r || 0, adjTo: e.adjTo || "", month: mo, owner: id, by: a.mk.name }); const pd = await kv.get(`mkp:${mo}:${id}`, "json"); months.push({ month: mo, ...mkSettle(s, cfg, a.mk.biz), paid: pd ? pd.at : 0 }); }
    creators.push({ id, name: a.mk.name, real: a.mk.real, phone: a.mk.phone, email: a.mk.email, biz: a.mk.biz || "", bank: a.mk.bank, holder: a.mk.holder, acct: a.mk.acct ? await tgOpen(env, a.mk.acct).catch(() => "") : "", status: a.mk.status, months }); }
  const pend = []; for (const x of models.filter((x) => x.s === "pending").slice(0, 50)) { const m = await mkGet(kv, x.id); if (m) pend.push({ ...m, imgs: m.imgs.map((k) => "/api/mk/img/" + k) }); }
  orders.sort((x, y) => y.t - x.t); const ol = [];
  for (const x of orders.slice(0, 150)) { const o = await kv.get("mko:" + x.oid, "json") || {}; ol.push({ ...x, item: o.item || "", name: o.name ? o.name.slice(0, 1) + "*".repeat(Math.max(1, o.name.length - 1)) : "", dl: o.dl || 0, r: o.refunded || x.r, why: o.refWhy || "" }); }
  return J({ cfg, orders: ol, pending: pend, models: models.map((x) => ({ id: x.id, name: x.n, price: x.p, status: x.s, by: x.b, owner: x.o })), creators });
}

// ── 손님 창구 ──
async function ai3dGate(req, env, url) {
  const p = url.pathname, kv = store(env), cfg = await ai3dCfg(env), now = Date.now(), day = tgToday(now);
  if (!kv) return J({ on: false, why: "준비 중입니다." });
  const engines = ai3dEngines(env, cfg), who = await ai3dWho(req, env);
  const usedAll = await ai3dCount(kv, "ai3d:d:" + day), tg = tgCfg(env);
  const acct = who.uid && !who.boss ? await tgLoad(env, who.uid) : null, me = ai3dMe(acct, cfg, now);
  const left = who.boss ? null : me.left;
  const pg = AI3D_SUB.PAGE, go = (m) => tgGo(pg + "?msg=" + m + "#ai");
  if (p === "/api/ai3d/status") {
    return J({ on: AI3D_OPEN && !!cfg.on && engines.length > 0, modes: [...new Set(engines.flatMap((e) => AI3D_ENG[e].modes))], uses: AI3D_USE, // 손님 화면에는 AI 회사 이름 · 엔진을 내보내지 않는다(사용자 결정)
      login: !!who.uid, boss: who.boss, left, full: !who.boss && usedAll >= cfg.daily, providers: { google: tg.google, kakao: tg.kakao },
      billing: tg.billing, plan: { price: cfg.price, quota: cfg.quota, xn: cfg.xn, xprice: cfg.xprice }, ...(who.boss ? {} : me) });
  }
  if (!AI3D_OPEN && (p === "/api/ai3d/start" || (/^\/api\/ai3d\/(sub|extra)\//.test(p) && p !== "/api/ai3d/sub/cancel"))) return req.method === "POST" ? J({ error: "off", message: "지금은 운영하지 않는 서비스입니다." }) : Response.redirect(url.origin + "/3d-printing/modeling/", 302);
  // ── 결제: 구독 시작(카드 등록 → 첫 달 결제) · 해지 · 추가 횟수(일반 결제창) ──
  if (p === "/api/ai3d/sub/fail") { const c = url.searchParams.get("code") || ""; return go(/CANCEL/.test(c) ? "canceled" : "cardfail"); }
  if (p.startsWith("/api/ai3d/sub/") || p.startsWith("/api/ai3d/extra/")) {
    const post = req.method === "POST";
    if (post && !tgSameOrigin(req, url)) return J({ error: "origin" });
    const a = acct || (who.uid && who.uid !== "owner" ? await tgLoad(env, who.uid) : null);
    if (!a) return post ? J({ error: "login", message: "먼저 로그인해 주세요." }) : go("login");
    if (!tg.billing) return post ? J({ error: "off", message: "결제를 준비하고 있습니다." }) : go("off");
    if (p === "/api/ai3d/sub/start") {
      if (!post) return J({ error: "method" });
      if (a.ai && (a.ai.status === "active" || a.ai.status === "past_due") && ai3dPaid(a, now)) return J({ already: true });
      return J({ clientKey: String(env.TOSS_CLIENT_KEY).trim(), customerKey: a.ck, successUrl: url.origin + "/api/ai3d/sub/success", failUrl: url.origin + "/api/ai3d/sub/fail", customerEmail: a.email || "", customerName: a.name || "" });
    }
    if (p === "/api/ai3d/sub/success") { // 카드 등록 → 첫 달 결제 → 바로 이번 기간 횟수. 해지 뒤 남은 기간이 있으면 그날부터 다시 매달
      const authKey = url.searchParams.get("authKey") || "";
      if (!authKey || url.searchParams.get("customerKey") !== a.ck) return go("mismatch");
      if (a.ai && (a.ai.status === "active" || a.ai.status === "past_due") && ai3dPaid(a, now)) return go("ok");
      const iss = await tgToss(env, "/v1/billing/authorizations/issue", { authKey, customerKey: a.ck });
      if (!iss.ok || !iss.data.billingKey) { a.aiError = tgWhy(iss); await ai3dSave(env, a); return go("cardfail"); }
      const card = tgLabel(iss.data.cardCompany, (iss.data.card && iss.data.card.number) || iss.data.cardNumber), key = await tgSeal(env, String(iss.data.billingKey));
      const today = tgToday(now), old = a.ai || {};
      if (old.status === "canceled" && old.until && old.until > today) {
        a.ai = { ...old, status: "active", key, card, day: +old.until.slice(8, 10), next: old.until, tries: 0, retryOn: "", lastError: "", until: "", canceledAt: "" };
        a.aiError = ""; await ai3dSave(env, a); await ai3dLead(env, a, "자동결제 다시 켬", { renew: 1 }, now).catch(() => {}); return go("ok");
      }
      const dd = +today.slice(8, 10), next = tgNextMonth(today, dd), seq = a.aiseq || 1;
      const orderId = `${AI3D_SUB.PREFIX}${a.uid}-s${seq}-${today.replace(/-/g, "")}`;
      const r = await tgCharge(env, a, String(iss.data.billingKey), orderId, `${tgMD(today)}~${tgMD(tgAddDays(next, -1))}`, cfg.price, AI3D_SUB.ITEM);
      if (r.unknown) return go("unknown");
      a.aiseq = seq + 1;
      if (!r.ok) { a.aiError = tgWhy(r); await ai3dSave(env, a); return go("payfail"); }
      a.ai = { price: cfg.price, quota: cfg.quota, status: "active", key, card, day: dd, started: today, next, from: today, used: 0, extra: old.extra || 0, tries: 0, retryOn: "", lastError: "", pays: old.pays || [] };
      tgLog(a.ai, { o: orderId, a: cfg.price, d: today, ok: true, r: r.receipt, e: "" });
      a.aiError = ""; await ai3dSave(env, a);
      await ownerAlert(env, `💳 AI 3D 만들기 구독 시작 ${won0(cfg.price)}원 · ${a.name || a.email || ""}`, "inbox").catch(() => {});
      await ai3dLead(env, a, `구독 시작 · ${won0(cfg.price)}원 결제 (한 달 ${cfg.quota}번)`, { renew: 1 }, now).catch(() => {});
      return go("ok");
    }
    if (p === "/api/ai3d/sub/cancel") { // 해지: 다음 결제 없음, 다음 결제일 전날까지는 남은 횟수를 쓸 수 있다
      if (!post) return J({ error: "method" });
      const s2 = a.ai;
      if (s2 && (s2.status === "active" || s2.status === "past_due")) {
        Object.assign(s2, { status: "canceled", key: "", canceledAt: tgToday(now), until: s2.status === "active" ? s2.next : tgToday(now), retryOn: "" });
        await ai3dSave(env, a); await ownerLater(env, `AI 3D 만들기 구독 해지 · ${a.name || a.email || ""}`, "inbox").catch(() => {}); await ai3dLead(env, a, `구독 해지 (${s2.until}까지 사용)`, {}, now).catch(() => {});
      }
      return J({ ok: true, ...ai3dMe(a, cfg, now) });
    }
    if (p === "/api/ai3d/extra/start") { // 추가 횟수는 구독 중인 손님만 산다
      if (!post) return J({ error: "method" });
      if (!ai3dPaid(a, now)) return J({ error: "sub", message: "구독 중일 때 추가 횟수를 살 수 있습니다." });
      const orderId = `${AI3D_SUB.XPREFIX}${a.uid}-${Date.now().toString(36)}${tgRand(2)}`;
      await tgKV(env).put("aix:" + orderId, JSON.stringify({ id: a.id, amount: cfg.xprice, n: cfg.xn }), { expirationTtl: 86400 });
      return J({ clientKey: String(env.TOSS_CLIENT_KEY).trim(), ...tossW(env), customerKey: a.ck, amount: cfg.xprice, orderId, orderName: `${AI3D_SUB.XITEM} ${cfg.xn}번`,
        successUrl: url.origin + "/api/ai3d/extra/success", failUrl: url.origin + "/api/ai3d/sub/fail", customerEmail: a.email || "", customerName: a.name || "" });
    }
    if (p === "/api/ai3d/extra/success") {
      const pk = url.searchParams.get("paymentKey") || "", raw = url.searchParams.get("orderId") || "", { w, oid } = oidW(raw), amt = Number(url.searchParams.get("amount"));
      if (!pk || !oid.startsWith(AI3D_SUB.XPREFIX)) return go("mismatch");
      if (((a.ai && a.ai.pays) || []).some((x) => x.o === oid && x.ok)) return go("xok"); // 새로고침
      const pend = await tgKV(env).get("aix:" + oid, "json");
      if (!pend || pend.id !== a.id || pend.amount !== amt) return go("mismatch");
      const r = await tgToss(shopTossEnv(env, { w }), "/v1/payments/confirm", { paymentKey: pk, orderId: raw, amount: amt }, raw);
      if (!r.ok) { if (r.unknown) return go("unknown"); a.aiError = tgWhy(r); await ai3dSave(env, a); return go("payfail"); }
      if (r.data.status && r.data.status !== "DONE") { await ownerAlert(env, `💳 AI 3D 추가 횟수 ${won0(amt)}원, 아직 입금 전이에요 (${raw}). 토스 상점관리자에서 확인해 주세요`, "inbox").catch(() => {}); return go("unknown"); }
      a.ai = a.ai || { status: "none", pays: [] };
      a.ai.extra = (a.ai.extra || 0) + pend.n;
      tgLog(a.ai, { o: oid, a: amt, d: tgToday(now), ok: true, r: String((r.data.receipt && r.data.receipt.url) || ""), e: "", x: 1 });
      a.aiError = ""; await ai3dSave(env, a); await tgKV(env).delete("aix:" + oid).catch(() => {});
      await ownerAlert(env, `💳 AI 3D 추가 횟수 ${pend.n}번 결제 ${won0(amt)}원 · ${a.name || a.email || ""}`, "inbox").catch(() => {});
      await ai3dLead(env, a, `추가 ${pend.n}번 결제 · ${won0(amt)}원`, { renew: 1 }, now).catch(() => {});
      return go("xok");
    }
    return J({ error: "path" });
  }
  if (p === "/api/ai3d/start") {
    if (req.method !== "POST") return J({ error: "method" });
    if (!tgSameOrigin(req, url)) return J({ error: "origin" });
    if (!cfg.on || !engines.length) return J({ error: "off", message: "지금은 AI 3D 만들기를 쉬고 있습니다." });
    if (!who.uid) return J({ error: "login", message: "로그인한 뒤 구독하면 만들 수 있습니다." });
    if (!who.boss && usedAll >= cfg.daily) return J({ error: "full", message: "오늘 사이트 전체 처리량이 가득 찼습니다. 내일 다시 시도해 주세요. (횟수는 빠지지 않았습니다)" });
    if (!who.boss && !me.left) return J({ error: "pay", message: me.paid ? "이번 달 횟수를 모두 쓰셨습니다. 추가 횟수를 사거나 다음 결제일을 기다려 주세요." : "AI 3D 만들기는 구독하면 쓸 수 있습니다." });
    const fd = await req.formData().catch(() => null); if (!fd) return J({ error: "form", message: "보낸 내용을 읽지 못했습니다." });
    if (fd.get("agree") !== "1") return J({ error: "agree", message: "사진 권리 확인에 동의해 주세요." });
    const mode = ["image", "multi", "text"].includes(String(fd.get("mode"))) ? String(fd.get("mode")) : "image";
    const use = AI3D_USE[String(fd.get("use"))] ? String(fd.get("use")) : "print";
    const eng = engines.find((e) => AI3D_ENG[e].modes.includes(mode)) || ""; // 엔진은 서버가 고른다 (손님은 모름)
    if (!eng || !AI3D_ENG[eng].modes.includes(mode)) return J({ error: "engine", message: "이 방식은 지금 준비 중입니다. 다른 방식을 골라 주세요." });
    const imgs = {}; let prompt = "";
    if (mode === "text") { prompt = String(fd.get("prompt") || "").trim().slice(0, 500); if (prompt.length < 2) return J({ error: "prompt", message: "만들 물건을 글로 적어 주세요." }); }
    else {
      for (const v of mode === "multi" ? AI3D_VIEWS : ["front"]) { const f = fd.get(v);
        if (f && typeof f === "object" && f.size) { if (f.size > 8 * 1048576) return J({ error: "big", message: "사진 한 장은 8MB 이하로 올려 주세요." });
          if (!/^image\/(jpeg|png|webp)$/.test(f.type || "")) return J({ error: "type", message: "사진은 JPG · PNG · WebP 만 됩니다." });
          imgs[v] = { bytes: new Uint8Array(await f.arrayBuffer()), type: f.type }; } }
      if (!imgs.front) return J({ error: "front", message: "앞에서 찍은 사진(정면)을 올려 주세요." });
      if (mode === "multi" && Object.keys(imgs).length < 2) return J({ error: "few", message: "여러 각도 방식은 정면 + 한 장 이상이 필요합니다." });
    }
    let task;
    try { task = eng === "tripo" ? await tripoStart(env, mode, use, imgs, prompt) : eng === "meshy" ? await meshyStart(env, mode, use, imgs) : await hy3dStart(env, mode, use, imgs, prompt); }
    catch (e) { console.log("ai3d start", eng, String(e && e.message || e)); return J({ error: "engine_fail", message: "AI가 요청을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요. (횟수는 빠지지 않았습니다)" }); }
    const id = tgRand(10);
    const pay = who.boss ? "" : await ai3dTake(env, who.uid, cfg, now); // 엔진이 받은 뒤에 뺀다(거절되면 안 빠짐)
    await kv.put("ai3d:job:" + id, JSON.stringify({ id, uid: who.uid, eng, task, mode, use, at: now, st: "queued", pay, from: (acct && acct.ai && acct.ai.from) || "", prompt: prompt ? prompt.slice(0, 120) : "" }), { expirationTtl: 8 * 86400 });
    await ai3dBump(kv, "ai3d:d:" + day, 3 * 86400); await ai3dBump(kv, "ai3d:m:" + ai3dMonth(now), 400 * 86400);
    try { const L = (await kv.get("ai3d:log", "json")) || []; L.unshift({ id, at: now, eng, mode, use, boss: who.boss ? 1 : 0, st: "queued" }); await kv.put("ai3d:log", JSON.stringify(L.slice(0, 60))); } catch {}
    return J({ ok: true, id, left: who.boss ? null : Math.max(0, left - 1) });
  }
  const id = String(url.searchParams.get("id") || ""); if (!/^[0-9a-f]{20}$/.test(id)) return J({ error: "id" });
  const job = await kv.get("ai3d:job:" + id, "json").catch(() => null);
  if (!job || (job.uid !== who.uid && !who.boss)) return J({ error: "nojob", message: "작업을 찾지 못했습니다." });
  if (p === "/api/ai3d/job") {
    if (job.st === "done" || job.st === "failed") return J({ st: job.st, why: job.why || "", prev: job.prev ? 1 : 0 });
    const r = job.eng === "tripo" ? await tripoPoll(env, job.task) : job.eng === "meshy" ? await meshyPoll(env, job.task) : await hy3dPoll(env, job.task);
    if (r.st !== "done" && r.st !== "failed" && now - job.at > 30 * 60e3) { r.st = "failed"; r.why = "30분이 지나도 끝나지 않았습니다"; }
    if (r.st === "done" || r.st === "failed") {
      Object.assign(job, { st: r.st, url: r.url || "", prev: r.prev || "", why: r.why || "", cost: r.cost || "", end: now });
      await kv.put("ai3d:job:" + id, JSON.stringify(job), { expirationTtl: 8 * 86400 });
      try { const L = (await kv.get("ai3d:log", "json")) || []; const x = L.find((l) => l.id === id); if (x) { x.st = r.st; x.why = r.why || ""; x.cost = r.cost || ""; await kv.put("ai3d:log", JSON.stringify(L)); } } catch {}
      if (r.st === "done" && job.uid && job.pay) { const a2 = await tgLoad(env, job.uid).catch(() => null); // 손님이 만든 모델 → 문의함 줄 (사장님 · 관리자 기기 작업은 빼고)
        if (a2) await ai3dLead(env, a2, `모델 완성 (${{ image: "사진", multi: "여러 각도", text: "글" }[job.mode] || job.mode}${job.prompt ? ": " + job.prompt : ""}) · 받기 ur-team.com/api/ai3d/file?id=${id}`, {}, now).catch(() => {}); }
      if (r.st === "failed") { console.log("ai3d failed", job.eng, r.why); if (job.pay && !job.back) { await ai3dGive(env, job.uid, job.pay, job.from); job.back = 1; await kv.put("ai3d:job:" + id, JSON.stringify(job), { expirationTtl: 8 * 86400 }); } } // 실패한 작업은 횟수를 돌려준다
    }
    return J({ st: r.st, pct: r.pct || 0, prev: r.prev ? 1 : 0, why: r.st === "failed" ? "만들지 못했습니다. 배경이 단순하고 물체가 크게 나온 사진으로 다시 해 보세요. (쓴 횟수는 돌려드렸습니다)" : "" });
  }
  if (p === "/api/ai3d/file" || p === "/api/ai3d/preview") {
    const src = p === "/api/ai3d/file" ? job.url : job.prev; if (job.st !== "done" || !/^https:\/\//.test(src || "")) return new Response("", { status: 404 });
    const r = await fetch(src).catch(() => null); if (!r || !r.ok) return new Response("파일 보관 기간이 지났거나 받을 수 없습니다.", { status: 410 });
    const body = p === "/api/ai3d/file" ? glbClean(new Uint8Array(await r.arrayBuffer())) : r.body;
    return new Response(body, { headers: { "content-type": p === "/api/ai3d/file" ? "model/gltf-binary" : r.headers.get("content-type") || "image/png", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff",
      ...(p === "/api/ai3d/file" ? { "content-disposition": `attachment; filename="ai-3d-${id.slice(0, 6)}.glb"` } : {}) } });
  }
  return J({ error: "path" });
}
// 받은 GLB 의 머리말(asset.generator · copyright · extras)에 남은 AI 회사 이름을 지운다. 모양 · 색 데이터는 건드리지 않는다.
function glbClean(u8) {
  try {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) return u8; // 'glTF' · 'JSON'
    const jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl)));
    j.asset = { version: (j.asset && j.asset.version) || "2.0", generator: "UR TEAM" }; delete j.extras;
    let t = new TextEncoder().encode(JSON.stringify(j)); const pad = (4 - t.length % 4) % 4;
    if (pad) { const t2 = new Uint8Array(t.length + pad).fill(0x20); t2.set(t); t = t2; }
    const rest = u8.subarray(20 + jl), out = new Uint8Array(20 + t.length + rest.length), o = new DataView(out.buffer);
    out.set(u8.subarray(0, 20)); out.set(t, 20); out.set(rest, 20 + t.length);
    o.setUint32(8, out.length, true); o.setUint32(12, t.length, true); return out;
  } catch { return u8; }
}
async function ai3dSubCount(env) { const kv = tgKV(env); if (!kv) return 0; let n = 0, cursor; do { const pg = await kv.list({ prefix: "aisub:", cursor }); n += pg.keys.length; cursor = pg.list_complete ? null : pg.cursor; } while (cursor && n < 5000); return n; }
// 관리자: GET 상태 · PUT 설정 (사장님만)
async function ai3dAdmin(req, env) {
  const kv = store(env); if (!kv) return J({ kv: false });
  if (req.method === "PUT") { const b = await req.json().catch(() => ({})), c = await ai3dCfg(env);
    const I = (k, lo, hi) => Math.min(hi, Math.max(lo, parseInt(b[k], 10) || 0));
    const n = { on: !!b.on, daily: I("daily", 0, 5000), price: I("price", 1000, 1000000), quota: I("quota", 1, 1000), xn: I("xn", 1, 1000), xprice: I("xprice", 500, 1000000), eng: {}, v2: 1 };
    for (const e of Object.keys(AI3D_ENG)) n.eng[e] = b.eng && e in b.eng ? !!b.eng[e] : c.eng[e];
    await kv.put("ai3d:cfg", JSON.stringify(n)); return J({ ok: true }); }
  const c = await ai3dCfg(env), now = Date.now();
  return J({ ...c, keys: Object.fromEntries(Object.keys(AI3D_ENG).map((e) => [e, ai3dKey(env, e)])), names: Object.fromEntries(Object.keys(AI3D_ENG).map((e) => [e, AI3D_ENG[e].name])),
    today: await ai3dCount(kv, "ai3d:d:" + tgToday(now)), month: await ai3dCount(kv, "ai3d:m:" + ai3dMonth(now)), subs: await ai3dSubCount(env), log: ((await kv.get("ai3d:log", "json").catch(() => null)) || []).slice(0, 30) });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    await shopBrandsLoad(env).catch(() => {});
    if (url.hostname === ADS_HOST) {
      if (url.pathname === "/") return new Response(null, { status: 302, headers: { location: "/ads" + url.search, "cache-control": "no-store" } });
      try {
        const res = await bridge(req, url, null, true);
        // 예시 리포트(가짜 숫자, 로그인 없음)만 ur-team.com 화면 안 팝업에 띄울 수 있게 연다. 다른 화면은 엔진 설정 그대로(남의 사이트에 못 띄움).
        if (url.pathname === "/ads/demo" && req.method === "GET") {
          const h = new Headers(res.headers); h.delete("x-frame-options");
          const csp = h.get("content-security-policy");
          if (csp) h.set("content-security-policy", csp.replace(/frame-ancestors[^;]*/, "frame-ancestors 'self' https://ur-team.com https://www.ur-team.com"));
          return new Response(res.body, { status: res.status, headers: h });
        }
        return res;
      }
      catch { return new Response("잠시 후 다시 시도해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } }); }
    }
    if (url.hostname === SHOP_HOST && !url.pathname.startsWith("/api/")) { // 쇼핑몰 (아득 · 온등) [shop]
      try { return await shopHostServe(req, env, url); } catch { return new Response("잠시 후 다시 시도해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } }); }
    }
    if (url.hostname === BRIDGE_HOST) {
      if (ADS_PATH.test(url.pathname)) return new Response(null, { status: 308, headers: { location: "https://" + ADS_HOST + url.pathname + url.search, "cache-control": "no-store" } });
      try { return await bridge(req, url, BRIDGE_MAP); }
      catch { return new Response("잠시 후 다시 시도해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } }); }
    }
    // 상담 챗봇 — 대화창 · 질문 · 답은 홈페이지 제작 엔진이 맡는다. 같은 주소(/chat/…)로 받아 엔진에 넘긴다.
    // (같은 사이트 요청인지는 엔진이 Origin 으로 본다 — 다리가 ads 주소와 같은 방식으로 엔진 주소로 바꿔 넘긴다)
    if (url.pathname.startsWith("/chat/")) {
      try { return await bridge(req, url, null, true); }
      catch { return new Response('{"error":"잠시 후 다시 시도해 주세요."}', { status: 502, headers: { "content-type": "application/json; charset=utf-8" } }); }
    }
    if (url.pathname === "/api/sso-check") return ssoCheck(env, url);
    if (url.pathname === "/admin") return Response.redirect(url.origin + "/admin/", 301);
    if (url.pathname.startsWith("/admin/") || url.pathname.startsWith("/api/admin/")) return admin(req, env, url);
    if (url.pathname === "/api/t") return track(req, env, url);
    if (url.pathname === "/api/archive/jlclinks") { try { return await jlcLinksIngest(req, env); } catch { return new Response('{"error":"server"}', { status: 500 }); } }
    if (url.pathname === "/api/archive/kitcost") { try { return await kitCostIngest(req, env); } catch { return new Response('{"error":"server"}', { status: 500 }); } }
    if (url.pathname === "/api/archive/ingest") { try { return await archiveIngest(req, env); } catch { return new Response('{"error":"server"}', { status: 500 }); } }
    if (url.pathname === "/api/shop/epost-check") { // 우체국 열쇠가 우체국 서버에서 받아들여지는지만 본다 (열쇠 값은 보이지 않음, 10분에 한 번만 실제 조회)
      const kv = store(env), c = kv && (await kv.get("shop:epostChk", "json"));
      if (c && Date.now() - c.at < 600e3) return J(c);
      let r = { at: Date.now(), key: epostOn(env), http: 0, auth: "", reason: "", sample: "" };
      if (r.key) { const k = String(env.EPOST_KEY).trim(), key = /%/.test(k) ? k : encodeURIComponent(k);
        try { const x = await fetch(`${env.EPOST_URL || EPOST_URL}?ServiceKey=${key}&rgist=6000000000000`, { signal: AbortSignal.timeout(8000) }); r.http = x.status; const t = await x.text();
          const tag = (n) => ((t.match(new RegExp(`<${n}>([^<]*)</${n}>`)) || [])[1] || "").trim();
          r.auth = tag("returnAuthMsg"); r.reason = tag("returnReasonCode") || tag("errMsg") || tag("resultMsg"); r.sample = t.replace(/\s+/g, " ").slice(0, 300).replace(k, "***"); } catch (e) { r.reason = "fetch: " + String(e.message || e).slice(0, 80); } }
      if (kv) await kv.put("shop:epostChk", JSON.stringify(r), { expirationTtl: 3600 }); return J(r);
    }
    if (url.pathname === "/api/shop/catalog") { const kv0 = store(env); if (kv0) await shopFixOnce(env, kv0, url.origin).catch(() => 0);
      const kv = kv0, pub = kv ? await shopPubGet(kv) : { cfg: SHOP_CFG0, p: {} }; return J({ cfg: pub.cfg, en: EN_FEE, p: pub.p, sets: pub.sets || {}, col: pub.col || {}, colk: pub.colk || {}, best: pub.best || {}, rvs: pub.rvs || [], banners: pub.banners || [], pay: payable(env), wck: shopWidget(env), wv: String(env.SHOP_TOSS_WIDGET_VARIANT || "").trim().replace(/[^\w.-]/g, "").slice(0, 60) || "widget_Adeuk", wa: String(env.SHOP_TOSS_WIDGET_AGREE || "").trim().replace(/[^\w.-]/g, "").slice(0, 60) || "AGREEMENT", login: { kakao: !!tgCfg(env).kakao, google: !!tgCfg(env).google } }, "public, max-age=30"); }
    if (url.pathname === "/api/shop/partner-apply" && req.method === "POST") { try { return await partnerApply(req, env); } catch { return J({ ok: false, message: "신청하지 못했어요. 이메일로 보내 주세요." }); } }
    if (url.pathname === "/api/shop/geo") return new Response(JSON.stringify({ cc: String((req.cf && req.cf.country) || "").replace(/[^A-Z]/g, "").slice(0, 2) }), { headers: { "content-type": "application/json", "cache-control": "private, no-store" } }); // 해외 IP 손님은 주문서를 해외 주문으로 (12-21)
    if (url.pathname === "/api/shop/me") { // 로그인한 손님(카카오 · 구글, 3D 도구와 같은 계정)의 이름 · 이메일 · 지난 배송지. 쿠키가 ur-team.com 에만 있어 shop 주소에서는 늘 비로그인
      const id = await tgSession(req, env).catch(() => null), a = id ? await tgLoad(env, id) : null, kv = store(env), last = id && kv ? await kv.get("shop:me:" + id, "json").catch(() => null) : null;
      return new Response(JSON.stringify(a ? { login: true, name: a.name || "", email: a.email || "", last: last ? { name: last.name, phone: last.phone, email: last.email, zip: last.zip, addr1: last.addr1, addr2: last.addr2 } : null } : { login: false }), { headers: { "content-type": "application/json", "cache-control": "private, no-store" } }); }
    if (url.pathname === "/api/shop/order" && req.method === "POST") { try { return await shopOrderNew(req, env, url); } catch { return J({ ok: false, message: "주문서를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요." }); } }
    if (url.pathname === "/api/shop/toss-hook" && req.method === "POST") { try { return await shopTossHook(req, env); } catch { return new Response("ok"); } }
    if (url.pathname === "/api/shop/paid") { try { return await shopPaid(req, env, url); } catch { return new Response("결제를 확인하지 못했습니다. 이 페이지를 새로 고치거나 연락 주세요.", { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } }); } }
    if (url.pathname === "/api/shop/track" && req.method === "POST") { // GitHub Actions(shop-track.yml)가 몇 시간마다 부른다 (머리글 X-Cron-Key = CRON_KEY)
      const R = (o, status) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      if (!env.CRON_KEY) return R({ error: "CRON_KEY 가 설정되지 않았습니다." }, 503);
      if (!same(String(req.headers.get("x-cron-key") || ""), String(env.CRON_KEY))) return R({ error: "key" }, 401);
      try { const t = await shopTrackAll(env); t.review = await shopReviewAsk(env).catch(() => "error"); t.auto = await shopAuto(env).catch(() => "error"); t.gmc = await gmcSync(env).catch(() => "error"); t.jlc = await jlcAuto(env).catch(() => "error"); t.backup = await bkAuto(env).catch(() => "error"); t.gdv = await gdvSync(env).catch((e) => "error: " + String(e.message || "").slice(0, 120)); t.costAuto = await costAuto(env, 12).catch(() => "error"); t.p3From = await p3FromAuto(env).catch(() => "error"); t.colors = await colorCheck(env).catch(() => "error"); t.eng = await engWatch(env).catch(() => "error"); t.qprobe = await quoteProbe(env).catch(() => "error"); t.qdigest = await quoteDigest(env).catch(() => "error"); t.payRemind = await p3PayRemind(env).catch(() => "error"); t.mailWatch = await mailLeadWatch(env, store(env), Date.now()).catch(() => "error"); t.sns = await snsAuto(env, url.origin).catch(() => "error"); t.stock = await stockSuggest(env).catch(() => "error"); if (new Date(Date.now() + 9 * 3600e3).getUTCHours() >= 10) t.brief = await briefAlert(env).catch(() => "error"); /* 매일 작업이 안 돈 날만 */ await cronWatch(env, { track: t.error ? "error" : "ok", ...t }).catch(() => {}); return R(t, 200); } catch { return R({ error: "server" }, 500); } }
    if (url.pathname === "/api/shop/resume") { try { return await shopResume(req, env, url); } catch { return J({ ok: false }); } }
    if (url.pathname === "/api/shop/naver.tsv") { try { return await shopNaver(env, url); } catch { return new Response("feed error", { status: 500 }); } }
    if (url.pathname === "/api/shop/coupon") { try { return await shopCoupon(req, env, url); } catch { return J({ ok: false, message: "쿠폰을 확인하지 못했어요." }); } }
    if (url.pathname === "/api/shop/return" && req.method === "POST") { try { return await shopReturn(req, env); } catch { return J({ ok: false, message: "신청하지 못했어요. 연락 주세요." }); } }
    if (url.pathname === "/api/shop/cancel" && req.method === "POST") { try { return await shopCancel(req, env); } catch { return J({ ok: false, message: "취소하지 못했어요. 연락 주세요." }); } }
    if (url.pathname === "/api/shop/review" && req.method === "POST") { try { return await shopReview(req, env); } catch { return J({ ok: false, message: "후기를 저장하지 못했어요." }); } }
    if (url.pathname === "/api/shop/fail" && req.method === "POST") { if (!shopBusy(req, 20)) { const b = await req.json().catch(() => ({})); await shopFailLog(env, b.code, b.msg).catch(() => {}); } return new Response(null, { status: 204 }); }
    if (url.pathname === "/api/shop/rphoto") { // 후기 사진 (가린 후기의 사진은 보이지 않음)
      const kv = store(env), id = String(url.searchParams.get("id") || ""), NF = () => new Response("", { status: 404 });
      if (!kv || !/^\d{6}-[A-Z2-9]{4}-[1-3]$/.test(id)) return NF();
      const g = await kv.getWithMetadata("shop:rp:" + id, "arrayBuffer"); if (!g || !g.value) return NF();
      const rk = g.metadata && g.metadata.rk, R = rk ? await kv.get(rk, "json") : null; if (!R || R.hide) return NF();
      return new Response(g.value, { headers: { "content-type": (g.metadata && g.metadata.ct) || "image/jpeg", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
    }
    if (url.pathname === "/api/shop/reviews") { try { return await shopReviews(env, url); } catch { return J({ n: 0, avg: 0, rows: [] }); } }
    if (url.pathname === "/api/shop/feed.xml") { try { return await shopFeed(env, url); } catch { return new Response("feed error", { status: 500 }); } }
    if (url.pathname === "/api/shop/lookup" && req.method === "POST") { try { return await shopLookup(req, env); } catch { return J({ ok: false, error: "server" }); } }
    if (url.pathname === "/api/shop/ingest") { try { return await shopIngest(req, env, url); } catch { return new Response('{"error":"server"}', { status: 500 }); } }
    if (url.pathname === "/api/vault/ingest") { try { return await vaultIngest(req, env); } catch { return new Response('{"error":"server"}', { status: 500 }); } }
    if (url.pathname.startsWith("/api/mk/")) { try { return await mkGate(req, env, url); } catch (e) { return J({ ok: false, message: "잠시 뒤 다시 시도해 주세요." }); } } // 작가 입점 · 파일 판매 [mk]
    if (url.pathname === "/3d-printing/model-sitemap.xml") return await mmSitemap(env);
    if (url.pathname.startsWith("/3d-printing/model/") && req.method === "GET") { try { return await mmPage(req, env, url); } catch { return new Response("", { status: 500 }); } }
    if (/^\/3d-printing\/models\/[a-z]+(\/[a-z]+)?\/?$/.test(url.pathname) && req.method === "GET") { try { return await mmCatPage(req, env, url); } catch { return new Response("", { status: 500 }); } }
    if (url.pathname === "/api/models/popular" && req.method === "GET") return J({ ok: true, list: await mmPopular(env).catch(() => MM_POP_DEF) }, "public, max-age=1800");
    if (url.pathname === "/api/models" && req.method === "GET") { try { const r = await modelMall(req, env, url), qq = url.searchParams.get("q");
      if (qq && !+url.searchParams.get("page") && ctx && ctx.waitUntil) ctx.waitUntil(r.clone().json().then((j) => mmQLog(env, qq, j && j.items && j.items.length)).catch(() => {})); return r; } catch { return J({ ok: false, items: [] }); } }
    if (url.pathname === "/api/lq") { try { return await leadQuick(req, env, url); } catch { return new Response("잠시 후 다시 시도해 주세요.", { status: 500 }); } }
    if ((url.pathname === "/api/lead/mail" || url.pathname === "/api/lead/mail/file") && req.method === "POST") { try { return await leadMail(req, env); } catch { return new Response(null, { status: 500 }); } } // Gmail 스크립트 [mail]
    if (url.pathname === "/api/lead" && req.method === "POST") { try { return await leadIn(req, env); } catch { return new Response(null, { status: 500 }); } }
    if (url.pathname.startsWith("/q/")) return qdocPublic(req, env, url);
    if (url.pathname.startsWith("/w/")) { try { return await workPublic(req, env, url); } catch { return new Response("잠시 뒤 다시 시도해 주세요.", { status: 500 }); } } // 맡긴 곳이 보는 작업 요청서
    if (url.pathname.startsWith("/rfq/")) { try { return await rfqPublic(req, env, url); } catch { return new Response("잠시 뒤 다시 시도해 주세요.", { status: 500 }); } } // 출력소 견적 비교 [ven]
    if (url.pathname.startsWith("/api/ven/")) return venGate(req, env, url); // 출력소 입점 [ven]
    if (url.pathname === "/api/order-status" && req.method === "POST") { try { return await orderStatus(req, env); } catch { return QJ({ error: "server" }, 500); } }
    if (url.pathname.startsWith("/api/quote/")) { try { return await quote(req, env, url); } catch (e) { return QJ({ error: "server" }, 500); } }
    if (url.pathname.startsWith("/api/ai3d/")) { try { return await ai3dGate(req, env, url); } catch (e) { console.log("ai3d", String(e && e.message || e)); return J({ error: "server", message: "잠시 뒤 다시 시도해 주세요." }); } } // 사진 · 글 → 3D [ai3d]
    if (/^\/api\/(me|tools\/use|auth\/|sub\/)/.test(url.pathname)) return toolGate(req, env, url); // 무료 3D 도구 이용 횟수 · 구독 [tools-sub]
    if (url.pathname === "/api/forms" || url.pathname.startsWith("/api/forms/")) { try { return await forms(req, env, ctx, url); } catch { return J({ ready: true, error: "server", items: [] }); } } // 계약서 양식
    if (url.pathname === "/api/price") { // 무게 계산기가 읽는 그램당 단가 (관리자가 정한 값)
      const kv = store(env); let pr = {};
      if (kv) { try { pr = (await kv.get("admin:price", "json")) || {}; } catch {} }
      if (!pr.auto) for (const k of ["hour", "base", "clean"]) delete pr[k]; // 자동견적 금액을 끈 동안에는 그 단가를 밖에 내보내지 않는다
      return J({ ...pr, ship: ownShip(pr) }, "public, max-age=300");
    }
    if (url.pathname === "/api/p3/from") { // 소재 페이지 예상 가격 예시 (30mm 정육면체 1개, 매주 자동 갱신)
      const kv = store(env); let F = {}, pr = {}; const cfg = await quoteCfg(env);
      if (kv) { try { F = (await kv.get("p3:from", "json")) || {}; pr = (await kv.get("admin:price", "json")) || {}; } catch {} }
      const a = FROM_MM, shell = Math.min(a ** 3, 6 * a * a * 2) / 1000, rp = +pr.resin || 0; // 레진: 겉 2mm 껍데기 무게 × 관리자 단가 (견적 계산기와 같은 식)
      const resin = rp > 0 ? Math.max(+pr.min || 0, Math.round((shell * 1.12 * rp) / 100) * 100) : 0, on = cfg.on && jlcKeys(env);
      return J({ mm: a, at: F.at || 0, nylon: on && F.nylon ? F.nylon.krw : 0, metal: on && F.metal ? F.metal.krw : 0, resin }, "public, max-age=600");
    }
    if (url.pathname === "/api/p3/instant" && req.method === "POST") { try { return await p3Instant(req, env, url); } catch { return J({ ok: false, message: "주문서를 만들지 못했어요. 잠시 뒤 다시 시도하거나 상담으로 문의해 주세요." }); } }
    if (url.pathname === "/api/p3/review" && req.method === "POST") { try { return await p3Review(req, env); } catch { return J({ ok: false, message: "후기를 저장하지 못했어요." }); } } // 3D 의뢰 후기 [p3-review]
    if (url.pathname === "/api/p3/reviews") { try { const kv = store(env), A = kv ? await p3RvGet(kv) : { n: 0, sum: 0, rows: [] };
      return J({ n: A.n || 0, avg: A.n ? Math.round((A.sum / A.n) * 10) / 10 : 0, rows: (A.rows || []).map((r) => ({ s: r.s, t: r.t, n: r.n, d: r.d, ph: (r.ph || []).map((p) => "/api/p3/rphoto?id=" + p) })) }, "public, max-age=300"); } catch { return J({ n: 0, avg: 0, rows: [] }); } }
    if (url.pathname === "/api/p3/rphoto") { // 공개된 후기의 사진만
      const kv = store(env), id = String(url.searchParams.get("id") || ""), NF = () => new Response("", { status: 404 });
      if (!kv || !P3_PH.test(id)) return NF();
      const g = await kv.getWithMetadata("p3:rp:" + id, "arrayBuffer"); if (!g || !g.value) return NF();
      const rk = g.metadata && g.metadata.rk, R = rk ? await kv.get(rk, "json") : null; if (!R || !R.pub || !R.ok || !(R.ph || []).includes(id)) return NF();
      return new Response(g.value, { headers: { "content-type": (g.metadata && g.metadata.ct) || "image/jpeg", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
    }
    if (url.pathname === "/3d-printing/" && (req.method === "GET" || req.method === "HEAD")) { try { return await p3Page(req, env, url); } catch { return env.ASSETS.fetch(req); } }
    if (url.pathname !== "/api/views") return env.ASSETS.fetch(req);
    const kv = env.VIEWS || store(env), step = env.VIEWS ? 1 : 3; // 따로 연결된 VIEWS 가 없으면 3번 중 1번만 적고 3을 더한다(무료 쓰기 한도 아끼기)
    if (req.method === "POST") {
      const s = url.searchParams.get("s") || "";
      if (!OK(s)) return J({}, null);
      if (!kv) return J({ [s]: 0 });
      if (step > 1 && Math.random() >= 1 / step) return J({}, null);
      const n = (parseInt(await kv.get("v:" + s), 10) || 0) + step;
      await kv.put("v:" + s, String(n), { metadata: { n } });
      return J({ [s]: n });
    }
    if (req.method !== "GET") return new Response("", { status: 405 });
    if (!kv) return J({}, "public, max-age=300");
    const cache = typeof caches !== "undefined" ? caches.default : null, key = new Request(url.origin + "/api/views");
    const hit = cache && await cache.match(key);
    if (hit) return hit;
    const out = {};
    let cursor;
    do {
      const page = await kv.list({ prefix: "v:", cursor });
      for (const k of page.keys) out[k.name.slice(2)] = (k.metadata && k.metadata.n) || 0;
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    const res = J(out, "public, max-age=300");
    if (cache) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};
